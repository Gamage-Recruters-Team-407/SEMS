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
process.env.SEMS_TEST_NOW = "2027-01-04T04:30:00.000Z";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.EMAIL_ENABLED = "false";
process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";
process.env.GOOGLE_DEV_MOCK = "false";
process.env.CLOUDINARY_CLOUD_NAME = "";
process.env.CLOUDINARY_API_KEY = "";
process.env.CLOUDINARY_API_SECRET = "";

const [{ registerRoutes }, UserModule, EmployeeModule, TaskModule, IssueModule, ReportModule] =
  await Promise.all([
    import("../routes/registerRoutes.js"),
    import("../models/User.js"),
    import("../models/Employee.js"),
    import("../models/Task.js"),
    import("../models/Issue.js"),
    import("../models/DailyReport.js"),
  ]);
const User = UserModule.default;
const Employee = EmployeeModule.default;
const Task = TaskModule.default;
const Issue = IssueModule.default;
const DailyReport = ReportModule.default;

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

const createAccount = async (role, name) => {
  const suffix = randomBytes(5).toString("hex");
  const email = `${role.toLowerCase()}-${suffix}@example.test`;
  const user = await User.create({
    name,
    email,
    password: await bcrypt.hash("disposable-task-test-password", 4),
    role,
    approvalStatus: "approved",
  });
  const employee = await Employee.create({
    userId: user._id,
    employeeId: `TASK-${suffix}`,
    firstName: name.split(" ")[0],
    lastName: name.split(" ").slice(1).join(" "),
    email,
    role,
    department: role === "Admin" ? "HR" : "Engineering",
    designation: role === "Admin" ? "Administrator" : "Developer",
    status: "Active",
    joiningDate: new Date("2026-01-01T00:00:00.000Z"),
  });
  const payload = { id: user._id };
  if (role === "Employee") {
    payload.iat = Math.floor(new Date(process.env.SEMS_TEST_NOW).getTime() / 1000);
  }

  return {
    user,
    employee,
    token: jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "1h" }),
  };
};

before(async () => {
  mongo = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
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

test("task managers can create optional task details while employees remain scoped to assigned work", async () => {
  const admin = await createAccount("Admin", "Task Admin");
  const employee = await createAccount("Employee", "Assigned Employee");
  const otherEmployee = await createAccount("Employee", "Other Employee");

  const created = await request("/api/tasks", {
    token: admin.token,
    method: "POST",
    body: {
      title: "Prepare release plan",
      description: "Document the release checklist.",
      assignedTo: employee.employee._id,
      startDate: "2027-01-05",
      dueDate: "2027-01-12",
      priority: "High",
      additionalInstructions: "Review the deployment dependencies.",
      status: "To Do",
    },
  });
  assert.equal(created.status, 201);
  const task = await created.json();
  assert.equal(task.priority, "High");
  assert.equal(task.startDate.slice(0, 10), "2027-01-05");
  assert.equal(task.additionalInstructions, "Review the deployment dependencies.");

  const invalidPriority = await request("/api/tasks", {
    token: admin.token,
    method: "POST",
    body: {
      title: "Invalid priority test",
      assignedTo: employee.employee._id,
      dueDate: "2027-01-12",
      priority: "Urgent",
    },
  });
  assert.equal(invalidPriority.status, 400);

  const allTasksDenied = await request("/api/tasks", { token: employee.token });
  assert.equal(allTasksDenied.status, 403);
  const detailDenied = await request(`/api/tasks/${task._id}`, { token: employee.token });
  assert.equal(detailDenied.status, 403);
  const myTasks = await request("/api/tasks/my", { token: employee.token });
  assert.equal(myTasks.status, 200);
  assert.deepEqual((await myTasks.json()).map((item) => item._id), [task._id]);

  const otherUpdate = await request(`/api/tasks/${task._id}/progress`, {
    token: otherEmployee.token,
    method: "PATCH",
    body: { progress: 45 },
  });
  assert.equal(otherUpdate.status, 403);
  assert.equal((await Task.findById(task._id)).progress, 0);
});

test("assignees can update their own task and comment authors come from authentication", async () => {
  const admin = await createAccount("Admin", "Task Admin");
  const employee = await createAccount("Employee", "Assigned Employee");
  const task = await Task.create({
    title: "Complete onboarding",
    assignedTo: employee.employee._id,
    assignedToEmail: employee.user.email,
    dueDate: new Date("2027-01-12T00:00:00.000Z"),
  });
  assert.equal(task.priority, undefined);

  const progress = await request(`/api/tasks/${task._id}/progress`, {
    token: employee.token,
    method: "PATCH",
    body: { progress: 35 },
  });
  assert.equal(progress.status, 200);
  assert.equal((await progress.json()).status, "In Progress");

  const status = await request(`/api/tasks/${task._id}/status`, {
    token: employee.token,
    method: "PATCH",
    body: { status: "Review" },
  });
  assert.equal(status.status, 200);

  const comment = await request(`/api/tasks/${task._id}/comments`, {
    token: employee.token,
    method: "POST",
    body: { text: "Ready for review.", author: "Forged Admin" },
  });
  assert.equal(comment.status, 200);
  const updated = await comment.json();
  assert.equal(updated.comments[0].author, employee.user.name);

  const employeeDelete = await request(`/api/tasks/${task._id}`, {
    token: employee.token,
    method: "DELETE",
  });
  assert.equal(employeeDelete.status, 403);

  const managerDelete = await request(`/api/tasks/${task._id}`, {
    token: admin.token,
    method: "DELETE",
  });
  assert.equal(managerDelete.status, 200);
  assert.equal(await Task.findById(task._id), null);
});

test("issues and daily reports retain role and ownership restrictions", async () => {
  const admin = await createAccount("Admin", "Task Admin");
  const employee = await createAccount("Employee", "Issue Reporter");
  const otherEmployee = await createAccount("Employee", "Other Employee");
  const issue = await Issue.create({
    reportedBy: employee.user._id,
    reporterName: employee.user.name,
    reporterEmail: employee.user.email,
    reporterRole: "Employee",
    title: "Test environment access",
    description: "A disposable issue for authorization verification.",
  });

  const issueListDenied = await request("/api/issues", { token: employee.token });
  assert.equal(issueListDenied.status, 403);
  const issueUpdateDenied = await request(`/api/issues/${issue._id}/status`, {
    token: employee.token,
    method: "PATCH",
    body: { status: "Resolved" },
  });
  assert.equal(issueUpdateDenied.status, 403);
  const issueOwnerDenied = await request(`/api/issues/id/${issue._id}`, {
    token: otherEmployee.token,
  });
  assert.equal(issueOwnerDenied.status, 403);
  const issueReviewer = await request(`/api/issues/${issue._id}/status`, {
    token: admin.token,
    method: "PATCH",
    body: { status: "In Review", reviewNote: "Reviewing the report.", priority: "High" },
  });
  assert.equal(issueReviewer.status, 200);
  const reviewedIssue = await Issue.findById(issue._id);
  assert.equal(reviewedIssue.status, "In Review");
  assert.equal(reviewedIssue.reviewNote, "Reviewing the report.");

  const clearReviewNote = await request(`/api/issues/${issue._id}/status`, {
    token: admin.token,
    method: "PATCH",
    body: { status: "In Review", priority: "High", reviewNote: "" },
  });
  assert.equal(clearReviewNote.status, 200);
  assert.equal((await Issue.findById(issue._id)).reviewNote, null);

  const report = await DailyReport.create({
    employeeId: employee.employee._id,
    userId: employee.user._id,
    fullName: employee.user.name,
    date: "2027-01-04",
    startTime: "09:00",
    endTime: "17:00",
    teamPosition: "Frontend Developer",
    tasks: [{ description: "Build task workspace", status: "In Progress" }],
  });
  const allReportsDenied = await request("/api/daily-reports/all", {
    token: employee.token,
  });
  assert.equal(allReportsDenied.status, 403);
  const ownHistory = await request("/api/daily-reports/my-history", {
    token: employee.token,
  });
  assert.equal(ownHistory.status, 200);
  const history = await ownHistory.json();
  assert.deepEqual(history.reports.map((item) => item._id), [report._id.toString()]);
});
