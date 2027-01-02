import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomBytes } from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";
import { assertIsolatedMongoUri, connectToIsolatedMongo } from "./helpers/isolatedMongo.js";

process.env.NODE_ENV = "test";
process.env.APP_TIMEZONE = "Asia/Colombo";
process.env.SEMS_TEST_NOW = "2027-01-04T04:30:00.000Z";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.EMAIL_ENABLED = "false";

const [{ registerRoutes }, UserModule, EmployeeModule, LeaveModule] = await Promise.all([
  import("../routes/registerRoutes.js"),
  import("../models/User.js"),
  import("../models/Employee.js"),
  import("../models/Leave.js"),
]);
const User = UserModule.default;
const Employee = EmployeeModule.default;
const Leave = LeaveModule.default;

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

const createAccount = async (role) => {
  const suffix = randomBytes(5).toString("hex");
  const email = `${role.toLowerCase()}-${suffix}@example.test`;
  const user = await User.create({
    name: `Leave ${role}`,
    email,
    password: await bcrypt.hash("safe-test-password", 4),
    role,
    approvalStatus: "approved",
  });
  const employee = await Employee.create({
    userId: user._id,
    employeeId: `LV-${suffix}`,
    firstName: "Leave",
    lastName: role,
    email,
    role,
    department: "Engineering",
    designation: "Tester",
    status: "Active",
    profilePhoto: "uploads/leave-test.png",
  });
  const tokenPayload = { id: user._id };
  if (role === "Employee") {
    tokenPayload.iat = Math.floor(new Date(process.env.SEMS_TEST_NOW).getTime() / 1000);
  }

  return {
    user,
    employee,
    token: jwt.sign(tokenPayload, process.env.JWT_SECRET, { expiresIn: "10m" }),
  };
};

const createLeave = (employee) =>
  Leave.create({
    employee: employee._id,
    leaveType: "Annual",
    startDate: new Date("2027-02-01T00:00:00.000Z"),
    endDate: new Date("2027-02-02T00:00:00.000Z"),
    totalDays: 2,
    reason: "Isolated leave management test",
  });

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

test("leave management is role-gated and exposes only the approved employee identity projection", async () => {
  const manager = await createAccount("Manager");
  const employeeAccount = await createAccount("Employee");
  const leave = await createLeave(employeeAccount.employee);

  const denied = await request("/api/leaves/all", { token: employeeAccount.token });
  assert.equal(denied.status, 403);
  const unauthorizedReview = await request(`/api/leaves/status/${leave._id}`, {
    token: employeeAccount.token,
    method: "PUT",
    body: { status: "Rejected" },
  });
  assert.equal(unauthorizedReview.status, 403);
  assert.equal((await Leave.findById(leave._id)).status, "Pending");

  const authorized = await request("/api/leaves/all", { token: manager.token });
  assert.equal(authorized.status, 200);
  const body = await authorized.json();
  const record = body.find((item) => item._id === leave._id.toString());
  assert.ok(record);
  assert.equal(record.employee.employeeId, employeeAccount.employee.employeeId);
  assert.equal(record.employee.profilePhoto, employeeAccount.employee.profilePhoto);
  assert.equal(record.employee.department, employeeAccount.employee.department);
  assert.equal("salary" in record.employee, false);
});

test("authorized reviewers can reject another employee request but cannot review their own", async () => {
  const hr = await createAccount("HR");
  const employee = await createAccount("Employee");
  const ownLeave = await createLeave(hr.employee);
  const otherLeave = await createLeave(employee.employee);

  const selfReview = await request(`/api/leaves/status/${ownLeave._id}`, {
    token: hr.token,
    method: "PUT",
    body: { status: "Rejected" },
  });
  assert.equal(selfReview.status, 403);
  assert.equal((await Leave.findById(ownLeave._id)).status, "Pending");

  const rejected = await request(`/api/leaves/status/${otherLeave._id}`, {
    token: hr.token,
    method: "PUT",
    body: { status: "Rejected" },
  });
  assert.equal(rejected.status, 200);
  assert.equal((await Leave.findById(otherLeave._id)).status, "Rejected");

  const approvalTarget = await createAccount("Employee");
  const approvalLeave = await createLeave(approvalTarget.employee);
  const approved = await request(`/api/leaves/status/${approvalLeave._id}`, {
    token: hr.token,
    method: "PUT",
    body: { status: "Approved" },
  });
  assert.equal(approved.status, 200);
  assert.equal((await Leave.findById(approvalLeave._id)).status, "Approved");
});

test("isolated Mongo URI validation rejects remote database targets", () => {
  assert.deepEqual(
    assertIsolatedMongoUri("mongodb://127.0.0.1:27017/sems-test"),
    { host: "127.0.0.1", port: "27017" }
  );
  assert.throws(
    () => assertIsolatedMongoUri("mongodb+srv://cluster.example/sems"),
    /non-isolated MongoDB target/
  );
  assert.throws(
    () => assertIsolatedMongoUri("mongodb://203.0.113.10:27017/sems"),
    /non-isolated MongoDB target/
  );
});
