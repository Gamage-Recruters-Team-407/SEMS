export const COMPANY_TIMEZONE = 'Asia/Colombo';
export const COMPANY_UTC_OFFSET_MINUTES = 330;

export const WORKING_HOURS = Object.freeze({
  timezone: COMPANY_TIMEZONE,
  loginStartMinutes: 8 * 60,
  checkInStartMinutes: 8 * 60 + 30,
  onTimeDeadlineMinutes: 9 * 60 + 30,
  workEndMinutes: 17 * 60 + 30,
});

export const getServerNow = (fallback = new Date()) => {
  const testNow = process.env.SEMS_TEST_NOW;
  if (process.env.NODE_ENV === 'test' && testNow) {
    const parsed = new Date(testNow);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return fallback;
};

export const getCompanyDateKey = (date = getServerNow()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPANY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

export const getCompanyMinutes = (date = getServerNow()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: COMPANY_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const hour = Number(parts.find((part) => part.type === 'hour')?.value || 0);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value || 0);
  return hour * 60 + minute;
};

export const getCompanySeconds = (date = getServerNow()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: COMPANY_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const value = (type) => Number(parts.find((part) => part.type === type)?.value || 0);
  return value('hour') * 3600 + value('minute') * 60 + value('second');
};

export const getCompanyTimeString = (date = getServerNow()) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: COMPANY_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);

export const getCompanyDateTimeInstant = (dateKey, time) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return new Date(
    Date.UTC(year, month - 1, day, hour, minute) -
      COMPANY_UTC_OFFSET_MINUTES * 60 * 1000
  );
};

export const isAdministratorRole = (role) =>
  role === 'Admin' || role === 'HR' || role === 'Manager';

export const getEmployeeWorkingAccess = (user, now = getServerNow()) => {
  if (!user || isAdministratorRole(user.role)) {
    return { allowed: true };
  }

  const today = getCompanyDateKey(now);
  if (user.earlyCheckoutRestrictedDate === today) {
    return {
      allowed: false,
      code: 'EARLY_CHECKOUT_RESTRICTION',
      message: 'You checked out early today. Please log in again tomorrow at 8:00 AM.',
    };
  }

  const seconds = getCompanySeconds(now);
  if (seconds < WORKING_HOURS.loginStartMinutes * 60) {
    return {
      allowed: false,
      code: 'EMPLOYEE_LOGIN_TOO_EARLY',
      message: 'Employee login is unavailable before 8:00 AM Sri Lanka time.',
    };
  }
  if (seconds >= WORKING_HOURS.workEndMinutes * 60) {
    return {
      allowed: false,
      code: 'EMPLOYEE_WORKING_HOURS_ENDED',
      message: 'Employee working hours have ended. Login is available again at 8:00 AM.',
    };
  }
  return { allowed: true };
};
