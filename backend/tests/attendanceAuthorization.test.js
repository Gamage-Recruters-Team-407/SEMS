import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomBytes } from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectToIsolatedMongo } from "./helpers/isolatedMongo.js";

process.env.NODE_ENV = "test";
process.env.APP_TIMEZONE = "Asia/Colombo";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.EMAIL_ENABLED = "false";

const [{ registerRoutes }, UserModule, EmployeeModule, AttendanceModule] = await Promise.all([
  import("../routes/registerRoutes.js"),
  import("../models/User.js"),
  import("../models/Employee.js"),
  import("../models/Attendance.js"),
]);
const { runScheduledAttendanceCheckout } = await import("../services/attendanceLifecycleService.js");
const User = UserModule.default;
const Employee = EmployeeModule.default;
const Attendance = AttendanceModule.default;

let mongo;
let server;
let baseUrl;

const request = (path, { token, body, ...options } = {}) =>
  fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const createAccount = async (role, department) => {
  const suffix = randomBytes(5).toString("hex");
  const email = `${role.toLowerCase()}-${suffix}@example.test`;
  const user = await User.create({
    name: `Attendance ${role}`,
    email,
    password: await bcrypt.hash("safe-test-password", 4),
    role,
    approvalStatus: "approved",
  });
  const employee = await Employee.create({
    userId: user._id,
    employeeId: `ATT-${suffix}`,
    firstName: "Attendance",
    lastName: role,
    email,
    role,
    department,
    designation: "Tester",
    status: "Active",
  });

  return {
    user,
    employee,
    token: jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "10d" }),
  };
};

const createAttendance = (employee, date, fields = {}) =>
  Attendance.create({ employee: employee._id, date, ...fields });

const fixedDate = (t, iso) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(iso) });
};

const setFixedDate = (t, iso) => {
  t.mock.timers.setTime(new Date(iso).getTime());
};

const getZonedToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

before(async () => {
  mongo = await MongoMemoryServer.create();
  await connectToIsolatedMongo(mongo);

  const app = express();
  app.use(express.json());
  registerRoutes(app);
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
  await mongoose.disconnect();
  await mongo?.stop();
});

test("check-in/out use authenticated identity and server time, not body IDs or mock headers", async (t) => {
  fixedDate(t, "2024-06-11T03:00:00.000Z");
  const owner = await createAccount("Employee", "Engineering");
  const other = await createAccount("Employee", "Finance");
  const otherRecord = await createAttendance(other.employee, "2024-06-11", {
    checkInTime: "08:00",
    onlineStatus: "Online",
  });

  const checkInResponse = await request("/api/attendance/check-in", {
    token: owner.token,
    method: "POST",
    body: {
      employeeId: other.employee.employeeId,
      date: "2000-01-01",
      checkInTime: "00:01",
      location: "Untrusted location",
    },
    headers: { "X-Mock-Employee-Id": String(other.employee._id) },
  });
  assert.equal(checkInResponse.status, 200);
  const checkedIn = (await checkInResponse.json()).data;
  assert.equal(String(checkedIn.employee._id || checkedIn.employee), String(owner.employee._id));
  assert.equal(checkedIn.date, "2024-06-11");
  assert.equal(checkedIn.checkInTime, "08:30");
  assert.equal(checkedIn.location, "Office");
  const todayResponse = await request("/api/attendance/today", { token: owner.token });
  assert.equal((await todayResponse.json()).serverTime, "2024-06-11T03:00:00.000Z");

  setFixedDate(t, "2024-06-11T03:05:00.000Z");
  const checkOutResponse = await request("/api/attendance/check-out", {
    token: owner.token,
    method: "POST",
    body: { employeeId: String(other.employee._id), date: "2000-01-01", checkOutTime: "23:59" },
  });
  assert.equal(checkOutResponse.status, 200);
  const checkedOut = (await checkOutResponse.json()).data;
  assert.equal(checkedOut.date, "2024-06-11");
  assert.equal(checkedOut.checkOutTime, "08:35");
  assert.equal(checkedOut.status, "Half-Day");
  assert.equal(checkedOut.arrivalStatus, "Present");
  assert.equal(String((await Attendance.findById(otherRecord._id)).employee), String(other.employee._id));

  const historyResponse = await request("/api/attendance/my-history", { token: owner.token });
  assert.equal(historyResponse.status, 403);
  assert.equal(
    await Attendance.countDocuments({ employee: owner.employee._id, date: "2024-06-11" }),
    1
  );
});

test("existing 9:30 AM late-arrival threshold is unchanged", async (t) => {
  fixedDate(t, "2024-06-11T04:00:00.000Z");
  const admin = await createAccount("Admin", "Leadership");
  const onTime = await createAccount("Employee", "Operations");
  const onTimeResponse = await request("/api/attendance/check-in", {
    token: onTime.token,
    method: "POST",
    body: {},
  });
  assert.equal((await onTimeResponse.json()).data.status, "Present");

  const late = await createAccount("Employee", "Operations");
  setFixedDate(t, "2024-06-11T04:01:00.000Z");
  const lateResponse = await request("/api/attendance/check-in", {
    token: late.token,
    method: "POST",
    body: {},
  });
  assert.equal((await lateResponse.json()).data.status, "Late");

  const oneSecondLate = await createAccount("Employee", "Operations");
  setFixedDate(t, "2024-06-11T04:00:01.000Z");
  const secondLateResponse = await request("/api/attendance/check-in", {
    token: oneSecondLate.token,
    method: "POST",
    body: {},
  });
  assert.equal((await secondLateResponse.json()).data.status, "Late");

  const summaryResponse = await request("/api/attendance/admin/summary?date=2024-06-11", {
    token: admin.token,
  });
  const summary = (await summaryResponse.json()).data;
  assert.equal(
    summary.find((record) => record.employeeMongoId === String(late.employee._id)).status,
    "Late"
  );
});

test("check-in boundaries use exact seconds and reject the 5:30 PM cutoff", async (t) => {
  fixedDate(t, "2024-06-11T02:59:59.000Z");
  const early = await createAccount("Employee", "Operations");
  const beforeWindow = await request("/api/attendance/check-in", {
    token: early.token,
    method: "POST",
    body: {},
  });
  assert.equal(beforeWindow.status, 403);
  assert.equal((await beforeWindow.json()).code, "CHECK_IN_TOO_EARLY");

  setFixedDate(t, "2024-06-11T03:00:00.000Z");
  const startWindow = await request("/api/attendance/check-in", {
    token: early.token,
    method: "POST",
    body: {},
  });
  const startBody = await startWindow.json();
  assert.equal(startWindow.status, 200, JSON.stringify(startBody));
  assert.equal(startBody.data.status, "Present");

  setFixedDate(t, "2024-06-11T11:59:59.000Z");
  const lastMinute = await createAccount("Employee", "Operations");
  const lastEligibleSecond = await request("/api/attendance/check-in", {
    token: lastMinute.token,
    method: "POST",
    body: {},
  });
  assert.equal(lastEligibleSecond.status, 200);
  assert.equal((await lastEligibleSecond.json()).data.status, "Late");

  const atCutoff = await createAccount("Employee", "Operations");
  setFixedDate(t, "2024-06-11T12:00:00.000Z");
  const cutoffResponse = await request("/api/attendance/check-in", {
    token: atCutoff.token,
    method: "POST",
    body: {},
  });
  assert.equal(cutoffResponse.status, 403);
  assert.equal((await cutoffResponse.json()).code, "EMPLOYEE_WORKING_HOURS_ENDED");
  assert.equal(await Attendance.countDocuments({ employee: atCutoff.employee._id }), 0);
});

test("check-in is race-safe across simultaneous requests and keeps a single record", async (t) => {
  fixedDate(t, "2024-06-11T03:00:00.000Z");
  const owner = await createAccount("Employee", "Engineering");
  const requests = await Promise.all(
    Array.from({ length: 6 }, () =>
      request("/api/attendance/check-in", {
        token: owner.token,
        method: "POST",
        body: {},
      })
    )
  );
  assert.ok(requests.every((response) => response.status === 200));
  assert.equal(
    await Attendance.countDocuments({ employee: owner.employee._id, date: "2024-06-11" }),
    1
  );
});

test("protected employee sessions stop at cutoff and administrator sessions remain available", async (t) => {
  fixedDate(t, "2024-06-11T12:00:00.000Z");
  const employee = await createAccount("Employee", "Engineering");
  const admin = await createAccount("Admin", "Leadership");
  const employeeResponse = await request("/api/auth/me", { token: employee.token });
  assert.equal(employeeResponse.status, 403);
  assert.equal((await employeeResponse.json()).code, "EMPLOYEE_WORKING_HOURS_ENDED");
  assert.equal((await request("/api/auth/me", { token: admin.token })).status, 200);
  assert.equal(await Attendance.countDocuments({ employee: employee.employee._id }), 0);

  setFixedDate(t, "2024-06-12T02:30:00.000Z");
  const previousSession = await request("/api/auth/me", { token: employee.token });
  assert.equal(previousSession.status, 403);
  assert.equal((await previousSession.json()).code, "EMPLOYEE_SESSION_EXPIRED");
  const nextDayToken = jwt.sign(
    { id: employee.user._id },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );
  const nextDayRequest = await request("/api/auth/me", { token: nextDayToken });
  assert.equal(nextDayRequest.status, 200);
});

test("scheduled checkout is idempotent, recovers overdue sessions, and excludes non-employees", async () => {
  const employee = await createAccount("Employee", "Engineering");
  const admin = await createAccount("Admin", "Leadership");
  const noCheckIn = await createAccount("Employee", "Finance");
  const record = await createAttendance(employee.employee, "2024-06-11", {
    checkInTime: "08:30",
    checkInAt: new Date("2024-06-11T03:00:00.000Z"),
    status: "Late",
    arrivalStatus: "Late",
    onlineStatus: "Lunch",
    breakType: "lunch",
    breakStartTime: new Date("2024-06-11T06:00:00.000Z"),
  });
  const adminRecord = await createAttendance(admin.employee, "2024-06-11", {
    checkInTime: "08:30",
    status: "Present",
  });

  const firstRun = await runScheduledAttendanceCheckout(new Date("2024-06-11T12:00:00.000Z"));
  assert.ok(firstRun.processed >= 1);
  const closed = await Attendance.findById(record._id);
  assert.equal(closed.checkOutTime, "17:30");
  assert.equal(closed.checkOutAt.toISOString(), "2024-06-11T12:00:00.000Z");
  assert.equal(closed.status, "Late");
  assert.equal(closed.arrivalStatus, "Late");
  assert.equal(closed.checkoutType, "Scheduled");
  assert.equal(closed.workingHours, 9);
  assert.equal(closed.breakHistory.length, 1);
  assert.equal(closed.breakHistory[0].endedAt.toISOString(), "2024-06-11T12:00:00.000Z");
  assert.equal((await Attendance.findById(adminRecord._id)).checkOutTime, null);
  assert.equal(
    await Attendance.countDocuments({ employee: noCheckIn.employee._id }),
    0
  );

  const repeatedRun = await runScheduledAttendanceCheckout(new Date("2024-06-11T12:05:00.000Z"));
  assert.equal(repeatedRun.processed, 0);
  assert.equal((await Attendance.findById(record._id)).breakHistory.length, 1);

  const overdue = await createAccount("Employee", "Support");
  const overdueRecord = await createAttendance(overdue.employee, "2024-06-11", {
    checkInTime: "09:00",
    status: "Present",
  });
  const recovery = await runScheduledAttendanceCheckout(new Date("2024-06-12T02:30:00.000Z"));
  assert.equal(recovery.processed, 1);
  const recovered = await Attendance.findById(overdueRecord._id);
  assert.equal(recovered.checkOutAt.toISOString(), "2024-06-11T12:00:00.000Z");
  assert.equal(recovered.checkoutType, "Scheduled");
});

test("missing attendance stays Not Marked until the attendance period ends", async (t) => {
  fixedDate(t, "2024-06-11T02:45:00.000Z");
  const admin = await createAccount("Admin", "Leadership");
  const employee = await createAccount("Employee", "Operations");
  const date = getZonedToday();
  const beforeEnd = await request(`/api/attendance/admin/summary?date=${date}`, {
    token: admin.token,
  });
  const beforeRows = (await beforeEnd.json()).data;
  assert.equal(
    beforeRows.find((row) => row.employeeMongoId === String(employee.employee._id)).status,
    "Not Marked"
  );
  assert.equal(await Attendance.countDocuments({ employee: employee.employee._id }), 0);

  setFixedDate(t, "2024-06-11T12:00:00.000Z");
  const adminToken = jwt.sign(
    { id: admin.user._id },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );
  const afterEnd = await request(`/api/attendance/admin/summary?date=${date}`, {
    token: adminToken,
  });
  const afterRows = (await afterEnd.json()).data;
  assert.equal(
    afterRows.find((row) => row.employeeMongoId === String(employee.employee._id)).status,
    "Absent"
  );
  assert.equal(await Attendance.countDocuments({ employee: employee.employee._id }), 0);
});

test("break status updates remain self-scoped and preserve break history", async (t) => {
  fixedDate(t, "2024-06-11T04:40:00.000Z");
  const owner = await createAccount("Employee", "Support");
  const other = await createAccount("Employee", "Finance");
  const ownRecord = await createAttendance(owner.employee, "2024-06-11", {
    checkInTime: "08:30",
    status: "Present",
    onlineStatus: "Online",
  });
  const otherRecord = await createAttendance(other.employee, "2024-06-11", {
    checkInTime: "08:30",
    status: "Present",
    onlineStatus: "Online",
  });

  const startResponse = await request("/api/attendance/update-status", {
    token: owner.token,
    method: "POST",
    body: {
      employeeId: String(other.employee._id),
      status: "Offline",
      breakType: "breakfast",
      timestamp: "2000-01-01T00:00:00.000Z",
    },
    headers: { "X-Mock-Employee-Id": String(other.employee._id) },
  });
  assert.equal(startResponse.status, 200);
  const ownerAfterStart = await Attendance.findById(ownRecord._id);
  assert.equal(ownerAfterStart.breakType, "breakfast");
  assert.equal((await Attendance.findById(otherRecord._id)).breakType, null);

  const statusResponse = await request("/api/attendance/break/status", { token: owner.token });
  assert.equal((await statusResponse.json()).data.isOnBreak, true);
  const initialRemaining = await request("/api/attendance/break/remaining", { token: owner.token });
  assert.equal(initialRemaining.status, 200);
  assert.equal((await initialRemaining.json()).data.remainingSeconds, 900);

  setFixedDate(t, "2024-06-11T04:50:00.000Z");
  const laterRemaining = await request("/api/attendance/break/remaining", { token: owner.token });
  assert.equal(laterRemaining.status, 200);
  assert.equal((await laterRemaining.json()).data.remainingSeconds, 300);
  const endResponse = await request("/api/attendance/break/end", {
    token: owner.token,
    method: "POST",
    body: {},
  });
  assert.equal(endResponse.status, 200);
  const ownerAfterEnd = await Attendance.findById(ownRecord._id);
  assert.equal(ownerAfterEnd.breakHistory.length, 1);
  assert.equal(ownerAfterEnd.breakHistory[0].type, "breakfast");
  assert.equal(
    ownerAfterEnd.breakHistory[0].endedAt.getTime() -
      ownerAfterEnd.breakHistory[0].startedAt.getTime(),
    10 * 60 * 1000
  );
});

test("break start requires an active check-in and duplicate concurrent starts do not persist twice", async (t) => {
  fixedDate(t, "2024-06-11T04:45:00.000Z");
  const notCheckedIn = await createAccount("Employee", "Operations");
  const beforeCheckInStatus = await request("/api/attendance/break/status", {
    token: notCheckedIn.token,
  });
  const beforeCheckInData = (await beforeCheckInStatus.json()).data;
  assert.equal(beforeCheckInData.attendanceActive, false);
  assert.deepEqual(beforeCheckInData.availableBreaks, []);
  const rejected = await request("/api/attendance/break/start", {
    token: notCheckedIn.token,
    method: "POST",
    body: { breakType: "breakfast" },
  });
  assert.equal(rejected.status, 409);
  assert.equal(
    await Attendance.countDocuments({ employee: notCheckedIn.employee._id }),
    0
  );

  const checkedIn = await createAccount("Employee", "Operations");
  await createAttendance(checkedIn.employee, "2024-06-11", {
    checkInTime: "08:30",
    checkInAt: new Date("2024-06-11T03:00:00.000Z"),
    status: "Present",
  });
  const responses = await Promise.all(
    Array.from({ length: 2 }, () =>
      request("/api/attendance/break/start", {
        token: checkedIn.token,
        method: "POST",
        body: { breakType: "breakfast" },
      })
    )
  );
  assert.equal(responses.filter((response) => response.status === 200).length, 1);
  assert.equal(
    await Attendance.countDocuments({
      employee: checkedIn.employee._id,
      date: "2024-06-11",
      takenBreaks: "breakfast",
    }),
    1
  );
});

test("manual early checkout preserves late arrival, closes one break, and locks all sessions for the day", async (t) => {
  fixedDate(t, "2024-06-11T05:30:00.000Z");
  const employee = await createAccount("Employee", "Operations");
  const attendance = await createAttendance(employee.employee, "2024-06-11", {
    checkInTime: "09:45",
    checkInAt: new Date("2024-06-11T04:15:00.000Z"),
    status: "Late",
    arrivalStatus: "Late",
    breakType: "breakfast",
    breakStartTime: new Date("2024-06-11T04:40:00.000Z"),
    onlineStatus: "Breakfast",
  });

  const responses = await Promise.all(
    Array.from({ length: 2 }, () =>
      request("/api/attendance/check-out", {
        token: employee.token,
        method: "POST",
        body: {},
      })
    )
  );
  assert.equal(responses.filter((response) => response.status === 200).length, 1);
  const closed = await Attendance.findById(attendance._id);
  assert.equal(closed.status, "Half-Day");
  assert.equal(closed.arrivalStatus, "Late");
  assert.equal(closed.checkoutType, "Manual-Early");
  assert.equal(closed.checkOutTime, "11:00");
  assert.equal(closed.breakHistory.length, 1);
  assert.equal(closed.breakHistory[0].endedAt.toISOString(), "2024-06-11T05:30:00.000Z");

  const sameDaySession = await request("/api/auth/me", { token: employee.token });
  assert.equal(sameDaySession.status, 403);
  assert.equal((await sameDaySession.json()).code, "EARLY_CHECKOUT_RESTRICTION");
  setFixedDate(t, "2024-06-12T02:30:00.000Z");
  const previousSession = await request("/api/auth/me", { token: employee.token });
  assert.equal(previousSession.status, 403);
  assert.equal((await previousSession.json()).code, "EMPLOYEE_SESSION_EXPIRED");
  const nextDayToken = jwt.sign(
    { id: employee.user._id },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );
  assert.equal((await request("/api/auth/me", { token: nextDayToken })).status, 200);
});

test("summary and weekly report scopes match each role and department", async (t) => {
  fixedDate(t, "2024-06-11T04:40:00.000Z");
  const admin = await createAccount("Admin", "Leadership");
  const hr = await createAccount("HR", "People");
  const manager = await createAccount("Manager", "Audit Engineering");
  const teammate = await createAccount("Employee", "audit engineering");
  const otherDepartment = await createAccount("Employee", "Audit Finance");
  const date = getZonedToday();
  await createAttendance(teammate.employee, date, { checkInTime: "09:00", status: "Present" });
  await createAttendance(otherDepartment.employee, date, { checkInTime: "09:00", status: "Present" });

  for (const account of [admin, hr]) {
    const response = await request(`/api/attendance/admin/summary?date=${date}`, { token: account.token });
    assert.equal(response.status, 200);
    const records = (await response.json()).data;
    assert.ok(records.some((record) => record.employeeMongoId === String(otherDepartment.employee._id)));
    assert.ok(records[0] && "role" in records[0]);
  }

  const managerResponse = await request(`/api/attendance/admin/summary?date=${date}`, { token: manager.token });
  assert.equal(managerResponse.status, 200);
  const managerRecords = (await managerResponse.json()).data;
  assert.deepEqual(
    managerRecords.map((record) => record.employeeMongoId).sort(),
    [manager.employee._id, teammate.employee._id].map(String).sort()
  );
  for (const record of managerRecords) {
    assert.equal("userId" in record, false);
    assert.equal("role" in record, false);
    assert.equal("designation" in record, false);
  }

  const employeeSummary = await request(`/api/attendance/admin/summary?date=${date}`, {
    token: teammate.token,
  });
  assert.equal(employeeSummary.status, 403);
  const ownWeekly = await request(`/api/attendance/report/weekly/${teammate.employee.employeeId}`, {
    token: teammate.token,
  });
  assert.equal(ownWeekly.status, 200);
  const crossDepartmentWeekly = await request(`/api/attendance/report/weekly/${otherDepartment.employee.employeeId}`, {
    token: manager.token,
  });
  assert.equal(crossDepartmentWeekly.status, 404);

  const employeePdf = await request("/api/notifications/reports/attendance", {
    token: teammate.token,
  });
  assert.equal(employeePdf.status, 403);
  const managerPdf = await request("/api/notifications/reports/attendance", {
    token: manager.token,
  });
  assert.equal(managerPdf.status, 200);
  assert.match(managerPdf.headers.get("content-type"), /application\/pdf/);
});

test("only Admin and HR may make allowlisted attendance corrections", async () => {
  const admin = await createAccount("Admin", "Leadership");
  const hr = await createAccount("HR", "People");
  const manager = await createAccount("Manager", "Engineering");
  const employee = await createAccount("Employee", "Engineering");
  const record = await createAttendance(employee.employee, getZonedToday(), {
    checkInTime: "09:00",
    status: "Present",
  });
  const path = `/api/attendance/admin/records/${record._id}`;

  for (const account of [manager, employee]) {
    const denied = await request(path, {
      token: account.token,
      method: "PATCH",
      body: { status: "Late" },
    });
    assert.equal(denied.status, 403);
  }

  const rejectedField = await request(path, {
    token: admin.token,
    method: "PATCH",
    body: { employee: String(manager.employee._id), status: "Late" },
  });
  assert.equal(rejectedField.status, 400);

  const invalidTime = await request(path, {
    token: hr.token,
    method: "PATCH",
    body: { checkInTime: "yesterday" },
  });
  assert.equal(invalidTime.status, 400);

  const hrCorrection = await request(path, {
    token: hr.token,
    method: "PATCH",
    body: { status: "Late" },
  });
  assert.equal(hrCorrection.status, 200);

  const corrected = await request(path, {
    token: admin.token,
    method: "PATCH",
    body: { checkInTime: "09:45", checkOutTime: "17:00", status: "Late" },
  });
  assert.equal(corrected.status, 200);
  const updated = await Attendance.findById(record._id);
  assert.equal(updated.checkInTime, "09:45");
  assert.equal(updated.checkOutTime, "17:00");
  assert.equal(updated.status, "Late");
});

test("dashboard attendance statistics and activity are scoped by role", async (t) => {
  fixedDate(t, "2024-06-11T04:40:00.000Z");
  const admin = await createAccount("Admin", "Leadership");
  const manager = await createAccount("Manager", "Field Operations");
  const teammate = await createAccount("Employee", "field operations");
  const other = await createAccount("Employee", "Finance");
  const date = getZonedToday();
  await createAttendance(teammate.employee, date, {
    checkInTime: "09:00",
    status: "Present",
  });
  await createAttendance(other.employee, date, {
    checkInTime: "09:00",
    status: "Present",
  });

  const managerStats = await request("/api/dashboard/stats", { token: manager.token });
  const managerStatsData = (await managerStats.json()).data;
  assert.equal(managerStatsData.totalEmployees, 2);
  assert.equal(managerStatsData.presentToday, 1);

  const employeeStats = await request("/api/dashboard/stats", { token: teammate.token });
  const employeeStatsData = (await employeeStats.json()).data;
  assert.equal(employeeStatsData.totalEmployees, 1);
  assert.equal(employeeStatsData.presentToday, 1);

  const managerActivity = await request("/api/dashboard/activity", { token: manager.token });
  const managerActivityData = (await managerActivity.json()).data;
  assert.deepEqual(managerActivityData.map((activity) => activity.name), ["Attendance Employee"]);

  const adminStats = await request("/api/dashboard/stats", { token: admin.token });
  assert.ok((await adminStats.json()).data.totalEmployees >= 4);
});

test("scheduled checkout endpoint requires its dedicated cron secret", async () => {
  const previousSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = randomBytes(32).toString("hex");

  const unauthorized = await request("/api/internal/attendance/auto-checkout");
  assert.equal(unauthorized.status, 401);

  const authorized = await request("/api/internal/attendance/auto-checkout", {
    headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  assert.equal(authorized.status, 200);
  assert.equal((await authorized.json()).success, true);

  if (previousSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = previousSecret;
});
