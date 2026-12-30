import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomBytes } from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.APP_TIMEZONE = "Asia/Colombo";
process.env.JWT_SECRET = randomBytes(32).toString("hex");

const [{ registerRoutes }, UserModule, EmployeeModule, AttendanceModule] = await Promise.all([
  import("../routes/registerRoutes.js"),
  import("../models/User.js"),
  import("../models/Employee.js"),
  import("../models/Attendance.js"),
]);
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
    token: jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "1h" }),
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
  await mongoose.connect(mongo.getUri());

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
  assert.equal(String((await Attendance.findById(otherRecord._id)).employee), String(other.employee._id));

  const historyResponse = await request("/api/attendance/my-history", { token: owner.token });
  const history = (await historyResponse.json()).data;
  assert.equal(history.length, 1);
  assert.equal(String(history[0].employee._id), String(owner.employee._id));
});

test("existing 9:30 AM late-arrival threshold is unchanged", async (t) => {
  const admin = await createAccount("Admin", "Leadership");
  const onTime = await createAccount("Employee", "Operations");
  fixedDate(t, "2024-06-11T04:00:00.000Z");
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

  const summaryResponse = await request("/api/attendance/admin/summary?date=2024-06-11", {
    token: admin.token,
  });
  const summary = (await summaryResponse.json()).data;
  assert.equal(
    summary.find((record) => record.employeeMongoId === String(late.employee._id)).status,
    "Late"
  );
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

  setFixedDate(t, "2024-06-11T04:50:00.000Z");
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

test("summary and weekly report scopes match each role and department", async () => {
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

test("dashboard attendance statistics and activity are scoped by role", async () => {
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
