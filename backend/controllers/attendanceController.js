import Attendance from '../models/Attendance.js';
import Employee from '../models/Employee.js';
import User from '../models/User.js';
import {
  WORKING_HOURS,
  getCompanyDateKey,
  getCompanyDateTimeInstant,
  getCompanyMinutes,
  getCompanySeconds,
  getCompanyTimeString,
  getServerNow,
} from '../config/workingHours.js';
import {
  findAttendanceEmployeeForUser,
  getAttendanceAccess,
  getDepartmentAttendanceFilter,
} from '../utils/attendanceAuthorization.js';

// Live presence is published by the browser through Supabase Realtime.
// These controllers only persist attendance/break data; they do not emit events.

// ─── BREAK CONFIGURATION ──────────────────────────────────────────────────
const BREAK_CONFIG = {
  breakfast: {
    label: 'Breakfast',
    start: { hours: 10, minutes: 0 },
    end: { hours: 11, minutes: 0 },
    duration: 15
  },
  lunch: {
    label: 'Lunch',
    start: { hours: 12, minutes: 30 },
    end: { hours: 14, minutes: 30 },
    duration: 60
  },
  tea: {
    label: 'Tea Time',
    start: { hours: 15, minutes: 0 },
    end: { hours: 16, minutes: 0 },
    duration: 15
  }
};

/**
 * @desc Record logout time / Mark employee as inactive (Auto logout)
 * @route POST /api/attendance/logout
 */
export const recordLogout = async (req, res) => {
  try {
    const { attendanceId } = req.body;

    // Find the attendance record and update logout time & status
    const attendance = await Attendance.findByIdAndUpdate(
      attendanceId,
      {
        logoutTime: new Date(),
        status: "Inactive", // අනිත් branch එකෙන් ආපු වෙනස්කම
        activityStatus: false,
      },
      { returnDocument: "after" }
    );

    if (!attendance) {
      return res.status(404).json({ message: "Attendance record not found" });
    }

    // Calculate working hours (HEAD එකෙන් ආපු logic එක)
    let workingHours = 0;
    if (attendance.logoutTime && attendance.loginTime) {
      workingHours = (attendance.logoutTime - attendance.loginTime) / (1000 * 60 * 60);
    }

    res.status(200).json({
      message: "Logout recorded successfully (Employee marked as inactive)",
      attendance,
      workingHours: workingHours.toFixed(2),
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

// ─── HELPER FUNCTIONS ──────────────────────────────────────────────────────
const isBreakAvailable = (breakType, now = getServerNow()) => {
  const config = BREAK_CONFIG[breakType];
  if (!config) return false;

  const currentMinutes = getCompanyMinutes(now);
  const startMinutes = config.start.hours * 60 + config.start.minutes;
  const endMinutes = config.end.hours * 60 + config.end.minutes;

  return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
};

const calculateRemainingBreakTime = (breakType, now = getServerNow()) => {
  const config = BREAK_CONFIG[breakType];
  if (!config) return 0;

  const currentMinutes = getCompanyMinutes(now);
  const endMinutes = config.end.hours * 60 + config.end.minutes;
  const remainingUntilEnd = Math.max(0, endMinutes - currentMinutes);

  return Math.min(config.duration, remainingUntilEnd);
};

const getCurrentBreakType = (now = getServerNow()) => {
  const currentMinutes = getCompanyMinutes(now);

  for (const [type, config] of Object.entries(BREAK_CONFIG)) {
    const startMinutes = config.start.hours * 60 + config.start.minutes;
    const endMinutes = config.end.hours * 60 + config.end.minutes;

    if (currentMinutes >= startMinutes && currentMinutes <= endMinutes) {
      return type;
    }
  }

  return null;
};

const requireAttendanceEmployee = async (req, res) => {
  const employee = await findAttendanceEmployeeForUser(req.user);
  if (!employee) {
    res.status(404).json({
      success: false,
      message: 'Employee profile not found'
    });
    return null;
  }
  return employee;
};

const isValidDateString = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

// ─── COMPUTE ONLINE STATUS FROM DB RECORD ────────────────────────────────
// Logic: If checked in and NOT checked out → Online (or Break).
// This is the database fallback so background tab sleep and stale clients
// never cause false "Offline" readings in report endpoints.
const computeOnlineStatus = (record) => {
  if (!record?.checkInTime) return 'Offline';
  if (record?.checkOutTime) return 'Offline';
  // On break?
  if (record.breakType === 'breakfast' || record.onlineStatus === 'Breakfast') return 'Breakfast';
  if (record.breakType === 'lunch'     || record.onlineStatus === 'Lunch')     return 'Lunch';
  if (record.breakType === 'tea'       || record.onlineStatus === 'Tea Time'  || record.onlineStatus === 'Tea') return 'Tea Time';
  return 'Online';
};

// ─── GET TODAY'S ATTENDANCE ──────────────────────────────────────────────
export const getTodayAttendance = async (req, res) => {
  try {
    const employee = await requireAttendanceEmployee(req, res);
    if (!employee) return;
    const now = getServerNow();
    const today = getCompanyDateKey(now);

    let attendance = await Attendance.findOne({
      employee: employee._id,
      date: today
    }).populate('employee', 'firstName lastName employeeId department');

    if (!attendance) {
      return res.status(200).json({
        success: true,
        serverTime: now.toISOString(),
        data: {
          employee: employee._id,
          date: today,
          status: 'Not Marked',
          onlineStatus: 'Offline',
          checkInTime: null,
          checkOutTime: null,
          breakType: null,
          breakStartTime: null,
          breakRemainingSeconds: 0
        }
      });
    }

    // Always compute onlineStatus from DB fields for this report endpoint.
    attendance.onlineStatus = computeOnlineStatus(attendance);

    res.status(200).json({
      success: true,
      serverTime: now.toISOString(),
      data: attendance
    });
  } catch (error) {
    console.error('Get today attendance error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch attendance',
      error: error.message
    });
  }
};

// ─── GET MY HISTORY ──────────────────────────────────────────────────────
export const getMyHistory = async (req, res) => {
  try {
    const employee = await requireAttendanceEmployee(req, res);
    if (!employee) return;
    const limit = req.query.limit === undefined ? 30 : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({
        success: false,
        message: 'limit must be an integer between 1 and 100'
      });
    }

    const records = await Attendance.find({
      employee: employee._id
    })
      .sort({ date: -1 })
      .limit(limit)
      .populate('employee', 'firstName lastName employeeId');

    res.status(200).json({
      success: true,
      data: records
    });
  } catch (error) {
    console.error('Get history error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch history',
      error: error.message
    });
  }
};

// ─── CHECK-IN ─────────────────────────────────────────────────────────────
export const checkIn = async (req, res) => {
  try {
    const employee = await requireAttendanceEmployee(req, res);
    if (!employee) return;
    const now = getServerNow();
    const today = getCompanyDateKey(now);
    const seconds = getCompanySeconds(now);

    if (seconds < WORKING_HOURS.checkInStartMinutes * 60) {
      return res.status(403).json({
        success: false,
        code: 'CHECK_IN_TOO_EARLY',
        message: 'Attendance check-in starts at 8:30 AM Sri Lanka time.',
      });
    }
    if (seconds >= WORKING_HOURS.workEndMinutes * 60) {
      return res.status(403).json({
        success: false,
        code: 'CHECK_IN_CLOSED',
        message: 'Attendance check-in has ended at 5:30 PM Sri Lanka time.',
      });
    }

    const status =
      seconds <= WORKING_HOURS.onTimeDeadlineMinutes * 60 ? 'Present' : 'Late';
    const time = getCompanyTimeString(now);
    const attendance = await Attendance.findOneAndUpdate(
      {
        employee: employee._id,
        date: today,
        checkInTime: null,
      },
      {
        $setOnInsert: {
          employee: employee._id,
          date: today,
          location: 'Office',
        },
        $set: {
          checkInTime: time,
          checkInAt: now,
          status,
          arrivalStatus: status,
          onlineStatus: 'Online',
          sessionState: 'Active',
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    // The unique compound index and null-check make concurrent requests converge
    // on one record. A second winner receives the existing record here.
    if (!attendance.checkInTime) {
      return res.status(409).json({
        success: false,
        code: 'CHECK_IN_CONFLICT',
        message: 'Attendance could not be marked safely.',
      });
    }
    await attendance.populate('employee', 'firstName lastName employeeId');

    res.status(200).json({
      success: true,
      message: 'Check-in successful',
      data: attendance
    });
  } catch (error) {
    if (error?.code !== 11000) {
      console.error('Check-in error:', error);
    }
    if (error?.code === 11000) {
      try {
        const employee = await requireAttendanceEmployee(req, res);
        if (employee) {
          const existing = await Attendance.findOne({
            employee: employee._id,
            date: getCompanyDateKey(getServerNow()),
            checkInTime: { $ne: null },
          });
          if (existing) {
            await existing.populate('employee', 'firstName lastName employeeId');
            return res.status(200).json({
              success: true,
              message: 'Attendance was already marked successfully.',
              data: existing,
            });
          }
        }
      } catch (lookupError) {
        console.error('Concurrent check-in lookup failed:', lookupError);
      }
    }
    res.status(500).json({
      success: false,
      message: 'Failed to check in',
      error: error.message
    });
  }
};

// ─── CHECK-OUT ────────────────────────────────────────────────────────────
export const checkOut = async (req, res) => {
  try {
    const employee = await requireAttendanceEmployee(req, res);
    if (!employee) return;
    const now = getServerNow();
    const today = getCompanyDateKey(now);
    const seconds = getCompanySeconds(now);

    const existing = await Attendance.findOne({
      employee: employee._id,
      date: today,
      checkInTime: { $ne: null },
      checkOutTime: null,
    });
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'No active checked-in attendance session found.',
      });
    }

    const scheduled = seconds >= WORKING_HOURS.workEndMinutes * 60;
    const update = {
      $set: {
        checkOutTime: scheduled ? '17:30' : getCompanyTimeString(now),
        checkOutAt: scheduled
          ? getCompanyDateTimeInstant(today, '17:30')
          : now,
        onlineStatus: 'Offline',
        breakType: null,
        breakStartTime: null,
        breakRemainingSeconds: 0,
        sessionState: 'Checked out',
        checkoutType: scheduled ? 'Scheduled' : 'Manual-Early',
        workingHours: existing.checkInAt
          ? Math.max(
              0,
              (scheduled
                ? getCompanyDateTimeInstant(today, '17:30').getTime()
                : now.getTime()) - existing.checkInAt.getTime()
            ) / 3600000
          : 0,
      },
    };
    if (!scheduled) update.$set.status = 'Half-Day';
    if (existing.breakType && existing.breakStartTime) {
      update.$push = {
        breakHistory: {
          type: existing.breakType,
          startedAt: existing.breakStartTime,
          endedAt: scheduled
            ? getCompanyDateTimeInstant(today, '17:30')
            : now,
        },
      };
    }

    const attendance = await Attendance.findOneAndUpdate(
      {
        _id: existing._id,
        employee: employee._id,
        date: today,
        checkInTime: { $ne: null },
        checkOutTime: null,
        breakType: existing.breakType,
        breakStartTime: existing.breakStartTime,
      },
      update,
      { returnDocument: 'after' }
    );

    if (!attendance) {
      return res.status(404).json({
        success: false,
        message: 'No active checked-in attendance session found.',
      });
    }

    if (!scheduled) {
      await User.findByIdAndUpdate(req.user._id, {
        earlyCheckoutRestrictedDate: today,
      });
    }
    await attendance.populate('employee', 'firstName lastName employeeId');

    res.status(200).json({
      success: true,
      message: scheduled
        ? 'Working hours ended; attendance checked out automatically.'
        : 'Early checkout successful. Attendance has been marked as Half-Day.',
      checkoutType: attendance.checkoutType,
      workingHours: attendance.workingHours,
      data: attendance
    });
  } catch (error) {
    console.error('Check-out error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to check out',
      error: error.message
    });
  }
};

// ─── MARK ATTENDANCE ──────────────────────────────────────────────────────
export const markAttendance = async (req, res) => {
  return checkIn(req, res);
};

// ─── START BREAK ──────────────────────────────────────────────────────────
export const startBreak = async (req, res) => {
  try {
    const { breakType } = req.body;
    const employee = await requireAttendanceEmployee(req, res);
    if (!employee) return;
    const now = getServerNow();
    const today = getCompanyDateKey(now);

    if (!BREAK_CONFIG[breakType]) {
      return res.status(400).json({
        success: false,
        message: 'Invalid break type'
      });
    }

    if (!isBreakAvailable(breakType, now)) {
      return res.status(400).json({
        success: false,
        message: `${BREAK_CONFIG[breakType].label} is not available at this time`
      });
    }

    const remainingMinutes = calculateRemainingBreakTime(breakType, now);
    const remainingSeconds = Math.floor(remainingMinutes * 60);

    if (remainingSeconds <= 0) {
      return res.status(400).json({
        success: false,
        message: 'No break time remaining'
      });
    }

    const attendance = await Attendance.findOne({
      employee: employee._id,
      date: today,
      checkInTime: { $ne: null },
      checkOutTime: null,
    });

    if (!attendance) {
      return res.status(409).json({
        success: false,
        code: 'ATTENDANCE_SESSION_INACTIVE',
        message: 'You need an active attendance session before starting a break.',
      });
    }

    if (attendance.takenBreaks?.includes(breakType)) {
      return res.status(400).json({
        success: false,
        message: `${BREAK_CONFIG[breakType].label} break has already been taken today`
      });
    }

    const breakLabel = BREAK_CONFIG[breakType].label;
    const started = await Attendance.findOneAndUpdate(
      {
        _id: attendance._id,
        checkInTime: { $ne: null },
        checkOutTime: null,
        breakType: null,
        takenBreaks: { $ne: breakType },
      },
      {
        $set: {
          onlineStatus: breakLabel,
          breakType,
          breakStartTime: now,
          breakRemainingSeconds: remainingSeconds,
        },
        $addToSet: { takenBreaks: breakType },
      },
      { returnDocument: 'after' }
    );

    if (!started) {
      return res.status(409).json({
        success: false,
        message: 'An active break exists or this break has already been taken today.',
      });
    }
    await started.populate('employee', 'firstName lastName employeeId');

    res.status(200).json({
      success: true,
      message: `${breakLabel} break started`,
      data: {
        attendance: started,
        breakType,
        remainingSeconds,
        breakLabel
      }
    });
  } catch (error) {
    console.error('Start break error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to start break',
      error: error.message
    });
  }
};

// ─── END BREAK ────────────────────────────────────────────────────────────
export const endBreak = async (req, res) => {
  try {
    const employee = await requireAttendanceEmployee(req, res);
    if (!employee) return;
    const now = getServerNow();
    const today = getCompanyDateKey(now);

    const attendance = await Attendance.findOne({
      employee: employee._id,
      date: today
    });

    if (!attendance) {
      return res.status(404).json({
        success: false,
        message: 'No attendance record found'
      });
    }

    if (!attendance.checkInTime || attendance.checkOutTime) {
      return res.status(409).json({
        success: false,
        message: 'Break actions require an active attendance session.',
      });
    }

    if (!attendance.breakType || attendance.onlineStatus === 'Online') {
      return res.status(400).json({
        success: false,
        message: 'No active break to end'
      });
    }

    const ended = await Attendance.findOneAndUpdate(
      {
        _id: attendance._id,
        checkOutTime: null,
        breakType: attendance.breakType,
        breakStartTime: attendance.breakStartTime,
      },
      {
        $set: {
          onlineStatus: 'Online',
          breakType: null,
          breakStartTime: null,
          breakRemainingSeconds: 0,
        },
        $push: {
          breakHistory: {
            type: attendance.breakType,
            startedAt: attendance.breakStartTime,
            endedAt: now,
          },
        },
      },
      { returnDocument: 'after' }
    );

    if (!ended) {
      return res.status(409).json({
        success: false,
        message: 'This break was already ended or attendance has been checked out.',
      });
    }
    await ended.populate('employee', 'firstName lastName employeeId');

    res.status(200).json({
      success: true,
      message: 'Break ended successfully',
      data: ended
    });
  } catch (error) {
    console.error('End break error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to end break',
      error: error.message
    });
  }
};

// ─── GET BREAK REMAINING TIME ────────────────────────────────────────────
export const getBreakRemaining = async (req, res) => {
  try {
    const employee = await requireAttendanceEmployee(req, res);
    if (!employee) return;
    const now = getServerNow();
    const today = getCompanyDateKey(now);

    const attendance = await Attendance.findOne({
      employee: employee._id,
      date: today,
      checkInTime: { $ne: null },
      checkOutTime: null,
    });

    if (!attendance || !attendance.breakType) {
      return res.status(200).json({
        success: true,
        data: {
          isOnBreak: false,
          remainingSeconds: 0
        }
      });
    }

    const startTime = new Date(attendance.breakStartTime);
    const config = BREAK_CONFIG[attendance.breakType];
    const totalAllowedMinutes = config ? calculateRemainingBreakTime(attendance.breakType, startTime) : 15;
    const totalAllowedSeconds = totalAllowedMinutes * 60;
    const elapsedSeconds = Math.floor((now.getTime() - startTime.getTime()) / 1000);
    const remainingSeconds = Math.max(0, totalAllowedSeconds - elapsedSeconds);

    if (remainingSeconds <= 0) {
      const ended = await Attendance.findOneAndUpdate(
        {
          _id: attendance._id,
          checkOutTime: null,
          breakType: attendance.breakType,
          breakStartTime: attendance.breakStartTime,
        },
        {
          $set: {
            onlineStatus: 'Online',
            breakType: null,
            breakStartTime: null,
            breakRemainingSeconds: 0,
          },
          $push: {
            breakHistory: {
              type: attendance.breakType,
              startedAt: attendance.breakStartTime,
              endedAt: now,
            },
          },
        },
        { returnDocument: 'after' }
      );

      return res.status(200).json({
        success: true,
        data: {
          isOnBreak: false,
          remainingSeconds: 0,
          breakEnded: Boolean(ended)
        }
      });
    }

    await Attendance.findOneAndUpdate(
      {
        _id: attendance._id,
        checkOutTime: null,
        breakType: attendance.breakType,
        breakStartTime: attendance.breakStartTime,
      },
      { $set: { breakRemainingSeconds: remainingSeconds } }
    );

    res.status(200).json({
      success: true,
      data: {
        isOnBreak: true,
        remainingSeconds,
        breakType: attendance.breakType,
        breakLabel: attendance.onlineStatus
      }
    });
  } catch (error) {
    console.error('Get break remaining error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get break time',
      error: error.message
    });
  }
};

// ─── GET BREAK STATUS ────────────────────────────────────────────────────
export const getBreakStatus = async (req, res) => {
  try {
    const employee = await requireAttendanceEmployee(req, res);
    if (!employee) return;
    const now = getServerNow();
    const today = getCompanyDateKey(now);

    const attendance = await Attendance.findOne({
      employee: employee._id,
      date: today
    }).lean();

    const attendanceActive = Boolean(attendance?.checkInTime && !attendance.checkOutTime);
    const availableBreaks = [];
    const takenBreaks = attendance?.takenBreaks || [];

    for (const [type, config] of Object.entries(attendanceActive ? BREAK_CONFIG : {})) {
      if (isBreakAvailable(type, now)) {
        // Exclude if it has already been taken, UNLESS it's the currently active break
        if (takenBreaks.includes(type) && attendance?.breakType !== type) {
          continue;
        }

        const remainingMinutes = calculateRemainingBreakTime(type, now);
        if (remainingMinutes > 0) {
          availableBreaks.push({
            type,
            label: config.label,
            duration: config.duration,
            remainingMinutes: Math.floor(remainingMinutes),
            remainingSeconds: Math.floor(remainingMinutes * 60)
          });
        }
      }
    }

    let currentBreak = null;
    if (attendanceActive && attendance?.breakType && attendance?.onlineStatus !== 'Online') {
      const startTime = new Date(attendance.breakStartTime);
      const config = BREAK_CONFIG[attendance.breakType];
      const totalAllowedMinutes = config ? calculateRemainingBreakTime(attendance.breakType, startTime) : 15;
      const totalAllowedSeconds = totalAllowedMinutes * 60;
      const elapsedSeconds = Math.floor((now.getTime() - startTime.getTime()) / 1000);
      const remainingSeconds = Math.max(0, totalAllowedSeconds - elapsedSeconds);

      currentBreak = {
        type: attendance.breakType,
        label: attendance.onlineStatus,
        remainingMinutes: Math.floor(remainingSeconds / 60),
        remainingSeconds: remainingSeconds,
        startTime: attendance.breakStartTime
      };
    }

    res.status(200).json({
      success: true,
      data: {
        availableBreaks,
        takenBreaks,
        attendanceActive,
        currentBreak,
        isOnBreak: Boolean(attendanceActive && attendance?.breakType && attendance?.onlineStatus !== 'Online'),
        onlineStatus: attendance?.onlineStatus || 'Online'
      }
    });
  } catch (error) {
    console.error('Get break status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get break status',
      error: error.message
    });
  }
};

// ─── UPDATE STATUS ────────────────────────────────────────────────────────
export const updateStatus = async (req, res) => {
  const { status, breakType } = req.body;
  if (status === 'Online' && !breakType) {
    return endBreak(req, res);
  }
  if (status === 'Offline' && BREAK_CONFIG[breakType]) {
    return startBreak(req, res);
  }
  return res.status(400).json({
    success: false,
    message: 'Choose a valid break to start or end the active break.',
  });
};

// ─── ADMIN SUMMARY ────────────────────────────────────────────────────────
export const getAdminSummary = async (req, res) => {
  try {
    const access = await getAttendanceAccess(req.user);
    if (!access || !['organization', 'department'].includes(access.scope)) {
      return res.status(403).json({
        success: false,
        message: 'Attendance summary access denied'
      });
    }

    const targetDate = req.query.date || getCompanyDateKey();
    if (!isValidDateString(targetDate)) {
      return res.status(400).json({
        success: false,
        message: 'date must use YYYY-MM-DD format'
      });
    }
    const now = getServerNow();
    const companyToday = getCompanyDateKey(now);
    const attendancePeriodEnded =
      targetDate < companyToday ||
      (targetDate === companyToday &&
        getCompanySeconds(now) >= WORKING_HOURS.workEndMinutes * 60);
    const employeeFilter = access.scope === 'department'
      ? getDepartmentAttendanceFilter(access.department)
      : {};

    const employees = await Employee.find(employeeFilter)
      .select('_id firstName lastName email employeeId userId department designation role')
      .lean();
    const employeeIds = employees.map((employee) => employee._id);
    const [unapprovedUsers, attendanceRecords] = await Promise.all([
      User.find({ approvalStatus: { $in: ['rejected', 'pending'] } })
        .select('_id email')
        .lean(),
      Attendance.find({
        date: targetDate,
        employee: { $in: employeeIds }
      }).lean()
    ]);

    // Exclude employees whose linked user account is rejected or still pending approval
    const excludedUserIds = new Set(
      unapprovedUsers.map((u) => String(u._id))
    );
    const excludedEmails = new Set(
      unapprovedUsers
        .map((u) => String(u.email || '').toLowerCase().trim())
        .filter(Boolean)
    );

    const eligibleEmployees = employees.filter((emp) => {
      if (emp.userId && excludedUserIds.has(String(emp.userId))) {
        return false;
      }
      const empEmail = String(emp.email || '').toLowerCase().trim();
      if (empEmail && excludedEmails.has(empEmail)) {
        return false;
      }
      return true;
    });

    // Build a Map for O(1) lookup instead of O(N) .find() per employee
    const attendanceMap = new Map();
    for (const att of attendanceRecords) {
      const key = att.employee._id ? att.employee._id.toString() : att.employee.toString();
      attendanceMap.set(key, att);
    }

    const result = eligibleEmployees.map(emp => {
      const record = attendanceMap.get(emp._id.toString()) || null;

      // Compute onlineStatus purely from DB fields (checkIn / checkOut / breakType).
      // The admin UI overrides this with Supabase Presence for the live dashboard.
      const derivedOnlineStatus = computeOnlineStatus(record || {});
      const fullName = `${emp.firstName || ''} ${emp.lastName || ''}`.trim();

      const resultRecord = {
        _id: record?._id || `att_${emp._id}`,
        employeeMongoId: emp._id.toString(),
        employeeId: emp.employeeId,
        firstName: emp.firstName,
        lastName: emp.lastName,
        employeeName: fullName,
        name: fullName,
        department: emp.department || '—',
        date: targetDate,
        status: record?.status && record.status !== 'Not Marked'
          ? record.status
          : attendancePeriodEnded
            ? 'Absent'
            : 'Not Marked',
        arrivalStatus: record?.arrivalStatus || null,
        checkInTime: record?.checkInTime || null,
        checkOutTime: record?.checkOutTime || null,
        onlineStatus: derivedOnlineStatus,
        breakType: record?.breakType || null,
        breakStartedAt: record?.breakStartTime || null,
        isOnLeave: record?.isOnLeave || false,
        leaveType: record?.leaveType || null,
        breakRemainingSeconds: record?.breakRemainingSeconds || 0
      };
      if (access.scope === 'organization') {
        resultRecord.userId = emp.userId ? emp.userId.toString() : null;
        resultRecord.role = emp.role;
        resultRecord.designation = emp.designation;
      }
      return resultRecord;
    });

    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    console.error('Admin summary error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch admin summary',
      error: error.message
    });
  }
};

export const correctAttendance = async (req, res) => {
  try {
    const { attendanceId } = req.params;
    if (!/^[0-9a-fA-F]{24}$/.test(attendanceId || '')) {
      return res.status(400).json({
        success: false,
        message: 'Invalid attendance record ID'
      });
    }

    const allowedFields = ['checkInTime', 'checkOutTime', 'status'];
    const submittedFields = Object.keys(req.body || {});
    if (
      submittedFields.length === 0 ||
      submittedFields.some((field) => !allowedFields.includes(field))
    ) {
      return res.status(400).json({
        success: false,
        message: 'Only checkInTime, checkOutTime, and status may be corrected'
      });
    }

    for (const field of ['checkInTime', 'checkOutTime']) {
      if (
        Object.prototype.hasOwnProperty.call(req.body, field) &&
        req.body[field] !== null &&
        (typeof req.body[field] !== 'string' ||
          !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(req.body[field]))
      ) {
        return res.status(400).json({
          success: false,
          message: `${field} must use HH:mm format or be null`
        });
      }
    }

    const validStatuses = ['Present', 'Absent', 'Late', 'Half-Day', 'Not Marked'];
    if (
      Object.prototype.hasOwnProperty.call(req.body, 'status') &&
      !validStatuses.includes(req.body.status)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid attendance status'
      });
    }

    const attendance = await Attendance.findById(attendanceId);
    if (!attendance) {
      return res.status(404).json({
        success: false,
        message: 'Attendance record not found'
      });
    }

    for (const field of submittedFields) {
      attendance[field] = req.body[field];
    }
    await attendance.save();
    await attendance.populate('employee', 'firstName lastName employeeId department');

    return res.status(200).json({
      success: true,
      message: 'Attendance record corrected',
      data: attendance
    });
  } catch (error) {
    console.error('Attendance correction error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to correct attendance record',
      error: error.message
    });
  }
};

/**
 * @desc Get weekly attendance report for an employee
 * @route GET /api/attendance/report/weekly/:employeeId
 */
export const getWeeklyReport = async (req, res) => {
  try {
    const access = await getAttendanceAccess(req.user);
    if (!access) {
      return res.status(404).json({ message: "Employee not found" });
    }

    const { employeeId } = req.params;
    if (typeof employeeId !== 'string' || employeeId.length > 64) {
      return res.status(400).json({ message: "Invalid employee ID" });
    }

    const employee = await Employee.findOne({ employeeId });
    if (!employee) {
      return res.status(404).json({ message: "Employee not found" });
    }
    if (
      (access.scope === 'department' &&
        String(employee.department || '').trim().toLowerCase() !==
          String(access.department || '').trim().toLowerCase()) ||
      (access.scope === 'self' &&
        String(employee._id) !== String(access.employee._id))
    ) {
      return res.status(404).json({ message: "Employee not found" });
    }

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    // Get all completed sessions from the last 7 days
    const records = await Attendance.find({
      employee: employee._id,
      loginTime: { $gte: sevenDaysAgo },
      logoutTime: { $ne: null }
    });

    if (records.length === 0) {
      return res.status(200).json({ message: "No attendance found for this week." });
    }

    let totalDurationMs = 0;
    records.forEach(record => {
      if (record.loginTime && record.logoutTime) {
        totalDurationMs += (new Date(record.logoutTime).getTime() - new Date(record.loginTime).getTime());
      }
    });

    const totalHours = (totalDurationMs / (1000 * 60 * 60)).toFixed(2);

    res.status(200).json({ totalHours, recordsCount: records.length, records });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};