import Employee from "../models/Employee.js";
import Attendance from "../models/Attendance.js";
import Leave from "../models/Leave.js";
import Performance from "../models/Performance.js";
import SimpleCache from "../utils/cache.js";
import {
  getAttendanceAccess,
  getDepartmentAttendanceFilter,
} from "../utils/attendanceAuthorization.js";

const statsCache = new SimpleCache(15000);

const TIMEZONE = process.env.APP_TIMEZONE || process.env.BREAK_TIMEZONE || "Asia/Colombo";

const getToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());

const loadScopedEmployees = async (access) => {
  if (access.scope === "organization") return null;
  if (access.scope === "self") return [access.employee];
  return Employee.find(getDepartmentAttendanceFilter(access.department))
    .select("_id userId status")
    .lean();
};

const getCacheKey = (user, access) => {
  if (access.scope === "organization") return "dashboard_stats:organization";
  if (access.scope === "department") {
    return `dashboard_stats:department:${String(access.department).toLowerCase()}`;
  }
  return `dashboard_stats:self:${user._id}`;
};

export const getDashboardStats = async (req, res) => {
  try {
    const access = await getAttendanceAccess(req.user);
    if (!access) {
      return res.status(404).json({ success: false, message: "Employee profile not found" });
    }

    const cacheKey = getCacheKey(req.user, access);
    const cachedData = statsCache.get(cacheKey);
    if (cachedData) {
      return res.status(200).json({ success: true, data: cachedData });
    }

    const today = getToday();
    const scopedEmployees = await loadScopedEmployees(access);
    const activeFilter = { status: "Active" };
    const scopedIds = scopedEmployees?.map((employee) => employee._id) || [];
    const employeeFilter = scopedEmployees ? { _id: { $in: scopedIds } } : {};
    const attendanceFilter = {
      date: today,
      checkInTime: { $exists: true, $ne: null },
      ...(scopedEmployees ? { employee: { $in: scopedIds } } : {})
    };
    const leaveFilter = {
      status: "Approved",
      startDate: { $lte: new Date(today) },
      endDate: { $gte: new Date(today) },
      ...(scopedEmployees ? { employee: { $in: scopedIds } } : {})
    };

    const [totalEmployees, presentToday, onLeave, perfResult] = await Promise.all([
      access.scope === "self"
        ? Promise.resolve(scopedEmployees[0]?.status === "Active" ? 1 : 0)
        : Employee.countDocuments({ ...employeeFilter, ...activeFilter }),
      Attendance.countDocuments(attendanceFilter),
      Leave.countDocuments(leaveFilter),
      Performance.aggregate([
        ...(scopedEmployees
          ? [{ $match: { employee: { $in: scopedEmployees.map((employee) => employee.userId).filter(Boolean) } } }]
          : []),
        { $group: { _id: null, avg: { $avg: "$overallScore" } } }
      ])
    ]);

    const statsData = {
      totalEmployees,
      presentToday,
      onLeave,
      avgPerformance: perfResult.length > 0
        ? Math.round(perfResult[0].avg * 10) / 10
        : 0
    };
    statsCache.set(cacheKey, statsData);

    return res.status(200).json({ success: true, data: statsData });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getRecentActivity = async (req, res) => {
  try {
    const access = await getAttendanceAccess(req.user);
    if (!access) {
      return res.status(404).json({ success: false, message: "Employee profile not found" });
    }

    const scopedEmployees = await loadScopedEmployees(access);
    const employeeFilter = scopedEmployees
      ? { employee: { $in: scopedEmployees.map((employee) => employee._id) } }
      : {};

    const [recentAttendance, recentLeaves] = await Promise.all([
      Attendance.find({ checkInTime: { $exists: true }, ...employeeFilter })
        .sort({ createdAt: -1 })
        .limit(3)
        .populate("employee", "firstName lastName"),
      Leave.find(employeeFilter)
        .sort({ createdAt: -1 })
        .limit(3)
        .populate("employee", "firstName lastName"),
    ]);

    const activities = [
      ...recentAttendance.map((record) => ({
        type: "attendance",
        name: `${record.employee?.firstName || ""} ${record.employee?.lastName || ""}`.trim(),
        message: `checked in at ${record.checkInTime}`,
        date: record.createdAt,
      })),
      ...recentLeaves.map((record) => ({
        type: "leave",
        name: `${record.employee?.firstName || ""} ${record.employee?.lastName || ""}`.trim(),
        message: `applied for ${record.leaveType} Leave`,
        date: record.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 5);

    return res.status(200).json({ success: true, data: activities });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
