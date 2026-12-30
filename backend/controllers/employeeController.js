import mongoose from "mongoose";
import fs from "fs";
import path from "path";
import Employee from "../models/Employee.js";
import Task from "../models/Task.js";
import AuditLog from "../models/AuditLog.js";
import User from "../models/User.js";
import Leave from "../models/Leave.js";
import generateEmployeeId from "../utils/generateEmployeeId.js";
import { resolveEmployeeForAuthUser } from "../utils/employeeUserLink.js";
import { userCache } from "../utils/cache.js";
import {
  findEmployeeForUser,
  getEmployeeDirectoryFilter,
  getEmployeeVisibility,
  toEmployeeResponse,
} from "../utils/employeeAccess.js";

// ─── HELPERS & CONFIGURATIONS ───────────────────────────────────────────────

const hasApprovedLeaveToday = async (employee) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);

  return Boolean(await Leave.exists({
    employee: employee._id,
    status: "Approved",
    leaveCategory: { $ne: "Short Leave" },
    startDate: { $lte: todayEnd },
    endDate: { $gte: today },
  }));
};

const SORTABLE_FIELDS = [
  "firstName", "lastName", "email", "department", "designation",
  "salary", "joiningDate", "status", "createdAt", "employeeId",
];
const DIRECTORY_SORTABLE_FIELDS = [
  "firstName", "lastName", "department", "designation", "employeeId",
];
const ADMIN_HR_UPDATE_FIELDS = [
  "firstName", "lastName", "phone", "department", "designation",
  "salary", "joiningDate", "address", "status",
];
const EMPLOYEE_UPDATE_FIELDS = ["phone", "address"];
const EMPLOYEE_CREATE_FIELDS = [
  "firstName", "lastName", "email", "phone", "department",
  "designation", "salary", "joiningDate", "address", "status",
];

/** Fire-and-forget audit log creation — response එක block නොකර පසුබිමෙන් ක්‍රියාත්මක වේ. */
const logAudit = (entry) =>
  AuditLog.create(entry).catch((err) => console.error("Audit log error:", err));

/** වෙනස් කරන ලද fields ඇසුරෙන් summary එකක් ගොඩනගයි. */
const buildSummary = (changes) => {
  if (!changes || changes.length === 0) return "No fields changed.";
  return `Updated ${changes.map((c) => c.field).join(", ")}`;
};

// ─── 1. CREATE EMPLOYEE ───────────────────────────────────────────────────────

export const createEmployee = async (req, res) => {
  try {
    if (
      !["Admin", "HR"].includes(req.user?.role) ||
      Object.keys(req.body || {}).length === 0
    ) {
      const existingProfile = await findEmployeeForUser(req.user);
      const employee = await resolveEmployeeForAuthUser(req.user, {
        createIfMissing: true,
      });
      if (!employee) {
        return res.status(404).json({
          success: false,
          message: "Employee profile could not be created for this account.",
        });
      }

      return res.status(existingProfile ? 200 : 201).json({
        success: true,
        message: existingProfile
          ? "Employee profile already exists."
          : "Employee profile created successfully.",
        data: toEmployeeResponse(employee, "self"),
      });
    }

    if (req.user.role === "HR" && Object.prototype.hasOwnProperty.call(req.body, "role")) {
      return res.status(403).json({
        success: false,
        message: "Only Admin may assign employee roles.",
      });
    }

    const allowedFields = req.user.role === "Admin"
      ? [...EMPLOYEE_CREATE_FIELDS, "role"]
      : EMPLOYEE_CREATE_FIELDS;
    const unsupportedFields = Object.keys(req.body || {}).filter(
      (field) => !allowedFields.includes(field)
    );
    if (unsupportedFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Unsupported employee fields: ${unsupportedFields.join(", ")}`,
      });
    }

    const {
      firstName, lastName, email, phone, department, designation,
      salary, joiningDate, address, status, role,
    } = req.body;

    // අනිවාර්යය Fields පිරික්සීම
    if (!firstName?.trim()) return res.status(400).json({ success: false, message: "First name is required." });
    if (!lastName?.trim()) return res.status(400).json({ success: false, message: "Last name is required." });
    if (!email?.trim()) return res.status(400).json({ success: false, message: "Email address is required." });

    const normalizedEmail = String(email).toLowerCase().trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({ success: false, message: "Please provide a valid email address." });
    }

    // එකම ඊමේල් එකෙන් වෙනත් අයෙක් සිටීදැයි බැලීම
    const existing = await Employee.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ success: false, message: "An employee with this email already exists." });
    }

    // Custom ID එකක් සාදා ගැනීම
    const employeeId = await generateEmployeeId();

    const employee = await Employee.create({
      employeeId,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: normalizedEmail,
      phone,
      department,
      designation,
      salary: salary ? Number(salary) : 0,
      joiningDate: joiningDate || new Date(),
      address,
      status: status || "Active",
      role: req.user.role === "Admin" ? role || "Employee" : "Employee",
    });

    logAudit({
      employeeId: employee._id,
      action: "created",
      performedBy: req.user?.name || "System",
      summary: `Employee ${employee.firstName} ${employee.lastName} (${employee.employeeId}) created.`,
    });

    return res.status(201).json({
      success: true,
      message: "Employee created successfully.",
      data: toEmployeeResponse(employee, "full"),
    });
  } catch (error) {
    console.error("createEmployee error:", error);
    if (error.code === 11000) {
      return res.status(400).json({ success: false, message: "Email already exists." });
    }
    return res.status(500).json({ success: false, message: "Server error while creating employee.", error: error.message });
  }
};

// ─── 2. GET ALL EMPLOYEES (With Server Pagination, Sort & Filters) ────────────

export const getEmployees = async (req, res) => {
  try {
    const {
      search, department, designation, status,
      salaryMin, salaryMax, joiningFrom, joiningTo,
      page: pageStr, limit: limitStr, sortField, sortDir,
    } = req.query;

    const isPrivileged = ["Admin", "HR"].includes(req.user?.role);
    const isDirectoryViewer = !isPrivileged;
    if (
      isDirectoryViewer &&
      ["status", "salaryMin", "salaryMax", "joiningFrom", "joiningTo"]
        .some((field) => Object.prototype.hasOwnProperty.call(req.query, field))
    ) {
      return res.status(403).json({
        success: false,
        message: "Filtering by restricted employee fields is not permitted.",
      });
    }

    const query = {};
    if (req.user.role === "Manager") {
      const managerScope = await getEmployeeDirectoryFilter(req.user);
      if (!managerScope) {
        return res.status(403).json({
          success: false,
          message: "A department-assigned employee profile is required for Manager access.",
        });
      }
      Object.assign(query, managerScope);
    } else if (!["Admin", "HR", "Employee"].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Employee directory access denied." });
    }

    // Dynamic Search Filter
    if (search?.trim()) {
      const searchRegex = new RegExp(search.trim(), "i");
      query.$or = isDirectoryViewer
        ? [
          { firstName: searchRegex },
          { lastName: searchRegex },
          { employeeId: searchRegex },
        ]
        : [
        { firstName: searchRegex },
        { lastName: searchRegex },
        { email: searchRegex },
        { employeeId: searchRegex },
        ];
    }

    // Department multi-select Filter
    if (!isDirectoryViewer && department?.trim()) {
      const departments = department.split(",").map((d) => d.trim()).filter(Boolean);
      query.department = { $in: departments.map((d) => new RegExp(`^${d}$`, "i")) };
    } else if (req.user.role === "Employee" && department?.trim()) {
      const departments = department.split(",").map((d) => d.trim()).filter(Boolean);
      query.department = { $in: departments.map((d) => new RegExp(`^${d}$`, "i")) };
    }

    // Designation multi-select Filter
    if (designation?.trim()) {
      const designations = designation.split(",").map((d) => d.trim()).filter(Boolean);
      query.designation = { $in: designations.map((d) => new RegExp(`^${d}$`, "i")) };
    }

    if (!isDirectoryViewer && status?.trim()) {
      query.status = status.trim();
    }

    // Salary Range Filter
    if (!isDirectoryViewer && (salaryMin || salaryMax)) {
      query.salary = {};
      if (salaryMin) query.salary.$gte = Number(salaryMin);
      if (salaryMax) query.salary.$lte = Number(salaryMax);
    }

    // Date Range Filter
    if (!isDirectoryViewer && (joiningFrom || joiningTo)) {
      query.joiningDate = {};
      if (joiningFrom) query.joiningDate.$gte = new Date(joiningFrom);
      if (joiningTo) query.joiningDate.$lte = new Date(joiningTo);
    }

    // Pagination Calculations
    const page = Math.max(1, parseInt(pageStr, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(limitStr, 10) || 10));
    const skip = (page - 1) * limit;

    const sortableFields = isDirectoryViewer
      ? DIRECTORY_SORTABLE_FIELDS
      : SORTABLE_FIELDS;
    const defaultSortField = isDirectoryViewer ? "firstName" : "createdAt";
    const safeSortField = sortableFields.includes(sortField)
      ? sortField
      : defaultSortField;
    const sortOrder = sortDir === "asc" ? 1 : -1;

    // MongoDB Aggregation Pipeline: Filter, Sort, Tasks-Lookup සහ Pagination එකවර සිදු කරයි
    const pipeline = [{ $match: query }];
    if (isPrivileged) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayEnd = new Date();
      todayEnd.setHours(23, 59, 59, 999);

      pipeline.push(
        {
          $lookup: {
            from: "tasks",
            localField: "_id",
            foreignField: "assignedTo",
            as: "assignedTasks",
          },
        },
        {
          $lookup: {
            from: "leaves",
            let: { empId: "$_id" },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ["$employee", "$$empId"] },
                      { $eq: ["$status", "Approved"] },
                      { $lte: ["$startDate", todayEnd] },
                      { $gte: ["$endDate", today] },
                    ],
                  },
                },
              },
              { $limit: 1 },
            ],
            as: "activeLeaves",
          },
        },
        {
          $addFields: {
            taskCount: { $size: "$assignedTasks" },
            name: { $trim: { input: { $concat: ["$firstName", " ", "$lastName"] } } },
            isOnLeaveToday: { $gt: [{ $size: "$activeLeaves" }, 0] },
          },
        },
        { $project: { assignedTasks: 0, activeLeaves: 0 } }
      );
    } else {
      pipeline.push({
        $project: {
          _id: 1,
          firstName: 1,
          lastName: 1,
          employeeId: 1,
          department: 1,
          designation: 1,
          profilePhoto: 1,
          ...(req.user.role === "Manager" ? { status: 1 } : {}),
        },
      });
    }
    pipeline.push(
      { $sort: { [safeSortField]: sortOrder } },
      { $skip: skip },
      { $limit: limit }
    );

    const [employees, totalCount] = await Promise.all([
      Employee.aggregate(pipeline),
      Employee.countDocuments(query),
    ]);

    // ─── In-memory status patch: reflect leave status in response without writing to DB ──
    // Read endpoints should not trigger writes. The frontend sees correct status immediately.
    if (isPrivileged) {
      employees.forEach((e) => {
        if (e.isOnLeaveToday && e.status !== "On Leave") e.status = "On Leave";
        else if (!e.isOnLeaveToday && e.status === "On Leave") e.status = "Active";
      });
    }

    return res.status(200).json({
      success: true,
      count: employees.length,
      data: employees,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / limit)),
      },
    });
  } catch (error) {
    console.error("getEmployees error:", error);
    return res.status(500).json({ success: false, message: "Server error while fetching employees.", error: error.message });
  }
};

// ─── 3. GET EMPLOYEE BY ID ───────────────────────────────────────────────────

export const getEmployeeById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid employee ID format." });
    }

    const employee = await Employee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ success: false, message: "Employee not found." });
    }

    const visibility = await getEmployeeVisibility(req.user, employee);
    if (!visibility) {
      return res.status(404).json({ success: false, message: "Employee not found." });
    }
    const data = toEmployeeResponse(employee, visibility);
    const hasLeaveStatus = visibility === "full" || visibility === "self";
    const isOnLeaveToday = hasLeaveStatus
      ? await hasApprovedLeaveToday(employee)
      : undefined;
    if (hasLeaveStatus) {
      if (isOnLeaveToday && data.status !== "On Leave") data.status = "On Leave";
      else if (!isOnLeaveToday && data.status === "On Leave") data.status = "Active";
    }

    return res.status(200).json({
      success: true,
      data,
      ...(visibility === "full" ? { isOnLeaveToday } : {}),
    });
  } catch (error) {
    console.error("getEmployeeById error:", error);
    return res.status(500).json({ success: false, message: "Server error while fetching employee.", error: error.message });
  }
};

// ─── 4. GET EMPLOYEE TASKS ───────────────────────────────────────────────────

export const getEmployeeTasks = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid employee ID" });
    }
    const employee = req.employeeTarget || await Employee.findById(req.params.id);
    if (!employee) return res.status(404).json({ message: "Employee not found" });

    const tasks = await Task.find({ assignedTo: req.params.id }).sort({
      dueDate: 1,
      updatedAt: -1,
    });

    return res.status(200).json(tasks);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// ─── 5. UPDATE EMPLOYEE (With Audit Log Diffs - Email Immutable) ───────────────

export const updateEmployee = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, message: "A valid employee update object is required." });
    }

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid employee ID format." });
    }

    const oldEmployee = await Employee.findById(req.params.id);
    if (!oldEmployee) {
      return res.status(404).json({ success: false, message: "Employee not found." });
    }

    const visibility = await getEmployeeVisibility(req.user, oldEmployee);
    if (!visibility) {
      return res.status(404).json({ success: false, message: "Employee not found." });
    }

    const isAdmin = req.user?.role === "Admin";
    const isHr = req.user?.role === "HR";
    if (!isAdmin && !isHr && visibility !== "self") {
      return res.status(403).json({
        success: false,
        message: "You may update only your own permitted profile fields.",
      });
    }

    const allowedFields = isAdmin
      ? [...ADMIN_HR_UPDATE_FIELDS, "role"]
      : isHr
        ? ADMIN_HR_UPDATE_FIELDS
        : EMPLOYEE_UPDATE_FIELDS;
    if (!isAdmin && Object.prototype.hasOwnProperty.call(req.body, "role")) {
      return res.status(403).json({
        success: false,
        message: "Only Admin may change employee roles.",
      });
    }

    const unsupportedFields = Object.keys(req.body || {}).filter(
      (field) => !allowedFields.includes(field)
    );
    if (unsupportedFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Employee fields cannot be updated: ${unsupportedFields.join(", ")}`,
      });
    }

    const updateData = Object.fromEntries(
      Object.entries(req.body || {}).filter(([field]) => allowedFields.includes(field))
    );
    if (updateData.salary !== undefined && updateData.salary !== "") {
      updateData.salary = Number(updateData.salary);
    }

    const updatedEmployee = await Employee.findByIdAndUpdate(
      req.params.id,
      { $set: updateData },
      { returnDocument: "after", runValidators: true }
    );

    // 🔄 Sync linked User name and role if updated
    if (updatedEmployee.userId) {
      const userUpdate = {};
      if (updateData.firstName !== undefined || updateData.lastName !== undefined) {
        userUpdate.name = `${updatedEmployee.firstName} ${updatedEmployee.lastName}`.trim();
      }
      if (updateData.role !== undefined) {
        userUpdate.role = updatedEmployee.role;
      }

      if (Object.keys(userUpdate).length > 0) {
        await User.findByIdAndUpdate(
          updatedEmployee.userId,
          { $set: userUpdate },
          { runValidators: true }
        );
        userCache.delete(`user:${updatedEmployee.userId}`);
      }
    }

    // Track Audit Log changes for the allowed modified parameters
    const changes = [];
    for (const key of Object.keys(updateData)) {
      if (String(oldEmployee[key]) !== String(updatedEmployee[key])) {
        changes.push({
          field: key,
          oldValue: oldEmployee[key],
          newValue: updatedEmployee[key],
        });
      }
    }

    if (changes.length > 0) {
      logAudit({
        employeeId: updatedEmployee._id,
        action: "updated",
        performedBy: req.user?.name || "System",
        changes,
        summary: buildSummary(changes),
      });
    }

    return res.status(200).json({
      success: true,
      message: "Employee profile updated successfully.",
      data: toEmployeeResponse(
        updatedEmployee,
        isAdmin || isHr ? "full" : "self"
      ),
    });
  } catch (error) {
    console.error("updateEmployee error:", error);
    return res.status(500).json({ success: false, message: "Server error while updating employee.", error: error.message });
  }
};

// ─── 6. DELETE EMPLOYEE ───────────────────────────────────────────────────────

export const deleteEmployee = async (req, res) => {
  try {
    const deletedEmployee = await Employee.findByIdAndDelete(req.params.id);
    if (!deletedEmployee) {
      return res.status(404).json({ success: false, message: "Employee not found." });
    }

    // Delete associated User account if it exists
    if (deletedEmployee.userId) {
      await User.findByIdAndDelete(deletedEmployee.userId);
      userCache.delete(`user:${deletedEmployee.userId}`);
    }

    logAudit({
      employeeId: deletedEmployee._id,
      action: "deleted",
      performedBy: req.user?.name || "System",
      summary: `Employee '${deletedEmployee.firstName} ${deletedEmployee.lastName}' (${deletedEmployee.employeeId}) permanently deleted.`,
    });

    return res.status(200).json({ success: true, message: "Employee deleted successfully." });
  } catch (error) {
    console.error("deleteEmployee error:", error);
    return res.status(500).json({ success: false, message: "Server error while deleting employee.", error: error.message });
  }
};

// ─── 7. BULK DELETE EMPLOYEES ─────────────────────────────────────────────────

export const bulkDeleteEmployees = async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: "A non-empty array of employee IDs is required." });
    }

    const invalidIds = ids.filter((id) => !mongoose.Types.ObjectId.isValid(id));
    if (invalidIds.length > 0) {
      return res.status(400).json({ success: false, message: `Invalid IDs format: ${invalidIds.join(", ")}` });
    }

    // Find the employees first to get their userIds
    const employeesToDelete = await Employee.find({ _id: { $in: ids } }, "userId");
    const userIds = employeesToDelete.map((emp) => emp.userId).filter(Boolean);

    const result = await Employee.deleteMany({ _id: { $in: ids } });

    // Delete associated User accounts if any exist
    if (userIds.length > 0) {
      await User.deleteMany({ _id: { $in: userIds } });
      userIds.forEach((userId) => userCache.delete(`user:${userId}`));
    }

    return res.status(200).json({
      success: true,
      deletedCount: result.deletedCount,
      message: `${result.deletedCount} employee(s) bulk deleted successfully.`,
    });
  } catch (error) {
    console.error("bulkDeleteEmployees error:", error);
    return res.status(500).json({ success: false, message: "Server error while bulk deleting employees.", error: error.message });
  }
};

// ─── 8. UPLOAD PROFILE PHOTO ──────────────────────────────────────────────────

export const uploadProfilePhoto = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: "No image file provided." });

    const employee = req.employeeTarget || await Employee.findById(req.params.id);
    if (!employee) return res.status(404).json({ success: false, message: "Employee not found." });

    // පැරණි profile ඡායාරූපය storage එකෙන් මකා දැමීම
    if (employee.profilePhoto) {
      const oldPath = path.join(process.cwd(), employee.profilePhoto);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    const photoPath = `uploads/${req.file.filename}`.replace(/\\/g, "/");
    employee.profilePhoto = photoPath;
    await employee.save();

    logAudit({
      employeeId: employee._id,
      action: "photo_uploaded",
      performedBy: req.user?.name || "System",
      summary: "Profile photo uploaded successfully.",
    });

    return res.status(200).json({
      success: true,
      message: "Profile photo uploaded successfully.",
      data: toEmployeeResponse(
        employee,
        ["Admin", "HR"].includes(req.user?.role) ? "full" : "self"
      ),
    });
  } catch (error) {
    console.error("uploadProfilePhoto error:", error);
    return res.status(500).json({ success: false, message: "Server error while uploading profile photo.", error: error.message });
  }
};

// ─── 9. GET EMPLOYEE LIGHTWEIGHT STATS (For Summary Cards) ───────────────────

export const getEmployeeStats = async (req, res) => {
  try {
    if (!["Admin", "HR"].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: "Employee statistics access denied.",
      });
    }

    // Leave table ෙකෙන් අද approved leave ඇති employees ගේ unique IDs ගනිමු
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const [result, onLeaveTodayDocs] = await Promise.all([
      Employee.aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            active: { $sum: { $cond: [{ $eq: ["$status", "Active"] }, 1, 0] } },
            inactive: { $sum: { $cond: [{ $eq: ["$status", "Inactive"] }, 1, 0] } },
            // DB status "On Leave" ලෙස manually set කළ employees
            onLeaveStatus: { $sum: { $cond: [{ $eq: ["$status", "On Leave"] }, 1, 0] } },
            terminated: { $sum: { $cond: [{ $eq: ["$status", "Terminated"] }, 1, 0] } },
          },
        },
      ]),
      // Leave table ෙකෙන් අද approved leave ඇති unique employees
      Leave.distinct("employee", {
        status: "Approved",
        startDate: { $lte: todayEnd },
        endDate: { $gte: today },
      }),
    ]);

    // aggregate() returns an ARRAY — result[0] ෙකෙ object ගන්නා
    const base = result[0] || { total: 0, onLeaveStatus: 0, active: 0, inactive: 0, terminated: 0 };

    // DB status "On Leave" + Leave table ෙකෙන් on leave — unique ගණනක් ලෙස
    // onLeaveTodayDocs.length = leave table ෙකෙන් ආ count (DB status change නොකළ ඒවා ද ඇතුළු)
    const onLeaveCount = Math.max(base.onLeaveStatus, onLeaveTodayDocs.length);

    return res.status(200).json({
      success: true,
      data: {
        total: base.total,
        active: base.active,
        inactive: base.inactive,
        onLeave: onLeaveCount,
        terminated: base.terminated,
      },
    });
  } catch (error) {
    console.error("getEmployeeStats error:", error);
    return res.status(500).json({ success: false, message: "Server error while fetching stats.", error: error.message });
  }
};

// ─── 10. GET DETAILED STATS (For Analytics Charts) ──────────────────────────

export const getEmployeeStatsDetailed = async (req, res) => {
  try {
    const [result] = await Employee.aggregate([
      {
        $facet: {
          departmentCounts: [
            { $group: { _id: "$department", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
          ],
          statusCounts: [
            { $group: { _id: "$status", count: { $sum: 1 } } },
          ],
          salaryDistribution: [
            {
              $bucket: {
                groupBy: "$salary",
                boundaries: [0, 25000, 50000, 75000, 100000, 10000001],
                default: "Other",
                output: { count: { $sum: 1 } },
              },
            },
          ],
          salaryStats: [
            {
              $group: {
                _id: null,
                avgSalary: { $avg: "$salary" },
                minSalary: { $min: "$salary" },
                maxSalary: { $max: "$salary" },
              },
            },
          ],
        },
      },
    ]);

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error("getEmployeeStatsDetailed error:", error);
    return res.status(500).json({ success: false, message: "Server error while fetching detailed stats.", error: error.message });
  }
};

// ─── 11. CSV BULK IMPORT EMPLOYEES ───────────────────────────────────────────

export const importEmployees = async (req, res) => {
  try {
    const { employees } = req.body;
    if (!Array.isArray(employees) || employees.length === 0) {
      return res.status(400).json({ success: false, message: "A non-empty array of employee data is required." });
    }

    // Pre-generate all IDs and build docs in one pass
    const docs = [];
    const prepErrors = [];

    for (let i = 0; i < employees.length; i++) {
      try {
        const row = employees[i];
        const employeeId = await generateEmployeeId();
        docs.push({
          employeeId,
          firstName: row.firstName,
          lastName: row.lastName,
          email: String(row.email).toLowerCase().trim(),
          phone: row.phone || "",
          department: row.department || "",
          designation: row.designation || "",
          salary: row.salary ? Number(row.salary) : 0,
          joiningDate: row.joiningDate || undefined,
          address: row.address || "",
          status: row.status || "Active",
        });
      } catch (error) {
        prepErrors.push({ index: i, reason: error.message });
      }
    }

    // Bulk insert with ordered:false so one failure doesn't block the rest
    let created = 0;
    const insertErrors = [];

    if (docs.length > 0) {
      try {
        const result = await Employee.insertMany(docs, { ordered: false });
        created = result.length;
      } catch (error) {
        // With ordered:false, partial inserts still succeed
        if (error.insertedDocs) {
          created = error.insertedDocs.length;
        }
        if (error.writeErrors) {
          error.writeErrors.forEach((we) => {
            insertErrors.push({ index: we.index, reason: we.errmsg || we.message });
          });
        }
      }
    }

    const errors = [...prepErrors, ...insertErrors];

    return res.status(200).json({
      success: true,
      data: { created, skipped: employees.length - created, errors },
    });
  } catch (error) {
    console.error("importEmployees error:", error);
    return res.status(500).json({ success: false, message: "Server error while importing employees.", error: error.message });
  }
};

// ─── 12. GET EMPLOYEE AUDIT HISTORY LOGS ─────────────────────────────────────

export const getEmployeeHistory = async (req, res) => {
  try {
    const logs = await AuditLog.find({ employeeId: req.params.id }).sort({ timestamp: -1 });
    return res.status(200).json({ success: true, data: logs });
  } catch (error) {
    console.error("getEmployeeHistory error:", error);
    return res.status(500).json({ success: false, message: "Server error while fetching history.", error: error.message });
  }
};

// ─── 13. GET LOGGED IN EMPLOYEE PROFILE ──────────────────────────────────────

export const getMyProfile = async (req, res) => {
  try {
    const employee = await resolveEmployeeForAuthUser(req.user, { createIfMissing: true });
    if (!employee) {
      return res.status(404).json({ message: "Employee profile not found for this account." });
    }

    const profile = toEmployeeResponse(employee, "self");
    const isOnLeaveToday = await hasApprovedLeaveToday(employee);
    if (isOnLeaveToday && profile.status !== "On Leave") profile.status = "On Leave";
    else if (!isOnLeaveToday && profile.status === "On Leave") profile.status = "Active";

    return res.status(200).json(profile);
  } catch (error) {
    return res.status(500).json({ message: "Error fetching profile", error: error.message });
  }
};