import Attendance from '../models/Attendance.js';
import { blockSharedDatabase } from '../config/deployment.js';
import Employee from '../models/Employee.js';
import {
  WORKING_HOURS,
  getCompanyDateKey,
  getCompanyDateTimeInstant,
  getCompanySeconds,
  getServerNow,
} from '../config/workingHours.js';

const parseCheckInInstant = (record) => {
  if (record.checkInAt) return record.checkInAt;
  const timeMatch = String(record.checkInTime || '').match(/^(\d{1,2}):(\d{2})/);
  if (!timeMatch) return null;
  return getCompanyDateTimeInstant(
    record.date,
    `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`
  );
};

export const runScheduledAttendanceCheckout = async (now = getServerNow()) => {
  if (blockSharedDatabase()) return { processed: 0, skipped: true };
  const today = getCompanyDateKey(now);
  const currentDayCanClose =
    getCompanySeconds(now) >= WORKING_HOURS.workEndMinutes * 60;

  const employeeIds = await Employee.distinct('_id', { role: 'Employee' });
  const records = await Attendance.find({
    employee: { $in: employeeIds },
    date: { $lte: today },
    checkInTime: { $ne: null },
    checkOutTime: null,
  });

  let processed = 0;
  for (const record of records) {
    if (record.date === today && !currentDayCanClose) continue;

    const checkoutAt = getCompanyDateTimeInstant(record.date, '17:30');
    const checkInAt = parseCheckInInstant(record);
    const update = {
      $set: {
        checkOutTime: '17:30',
        checkOutAt: checkoutAt,
        onlineStatus: 'Offline',
        breakType: null,
        breakStartTime: null,
        breakRemainingSeconds: 0,
        sessionState: 'Checked out',
        checkoutType: 'Scheduled',
        workingHours: checkInAt
          ? Math.max(0, checkoutAt.getTime() - checkInAt.getTime()) / 3600000
          : 0,
      },
    };
    if (record.breakType && record.breakStartTime) {
      update.$push = {
        breakHistory: {
          type: record.breakType,
          startedAt: record.breakStartTime,
          endedAt: checkoutAt,
        },
      };
    }

    const closed = await Attendance.findOneAndUpdate(
      {
        _id: record._id,
        checkInTime: { $ne: null },
        checkOutTime: null,
        breakType: record.breakType ?? null,
        breakStartTime: record.breakStartTime ?? null,
      },
      update,
      { returnDocument: 'after' }
    );
    if (closed) processed += 1;
  }

  return { processed, checkoutTime: '17:30' };
};

export const startAttendanceLifecycleScheduler = () => {
  if (blockSharedDatabase()) return null;
  runScheduledAttendanceCheckout().catch((error) =>
    console.error('Attendance startup recovery failed:', error)
  );

  const timer = setInterval(() => {
    runScheduledAttendanceCheckout().catch((error) =>
      console.error('Scheduled attendance checkout failed:', error)
    );
  }, 30 * 1000);

  timer.unref?.();
  return timer;
};
