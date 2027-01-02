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
process.env.SEMS_TEST_NOW = "2027-01-04T04:30:00.000Z";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.EMAIL_ENABLED = "false";

const [{ registerRoutes }, UserModule, EmployeeModule, TaskModule] = await Promise.all([
  import("../routes/registerRoutes.js"),
  import("../models/User.js"),
  import("../models/Employee.js"),
  import("../models/Task.js"),
]);
const User = UserModule.default;
const Employee = EmployeeModule.default;
const Task = TaskModule.default;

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

const createAccount = async (role, overrides = {}) => {
  const suffix = randomBytes(5).toString("hex");
  const email = overrides.email || `${role.toLowerCase()}-${suffix}@example.test`;
  const user = await User.create({
    name: overrides.name || `Test ${role}`,
    email,
    password: await bcrypt.hash("safe-test-password", 4),
    role,
    approvalStatus: "approved",
  });
  const employee = await Employee.create({
    userId: user._id,
    employeeId: `EMP-${suffix}`,
    firstName: overrides.firstName || "Test",
    lastName: overrides.lastName || role,
    email,
    role,
    phone: "555-0100",
    department: overrides.department || "Engineering",
    designation: "Engineer",
    salary: 95000,
    joiningDate: new Date("2023-01-01T00:00:00.000Z"),
    address: "10 Test Street",
    status: "Active",
    profilePhoto: "uploads/profile.png",
    documents: [{ name: "private.pdf", path: "uploads/private.pdf", mimetype: "application/pdf" }],
  });

  return {
    user,
    employee,
    token: jwt.sign(
      {
        id: user._id,
        iat: Math.floor(new Date(process.env.SEMS_TEST_NOW).getTime() / 1000),
      },
      process.env.JWT_SECRET,
      { expiresIn: "10m" }
    ),
  };
};

const responseJson = async (response) => ({
  response,
  body: await response.json(),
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

test("Admin and HR see employee records; Manager and Employee get restricted directory projections", async () => {
  const admin = await createAccount("Admin");
  const hr = await createAccount("HR", { department: "Human Resources" });
  const manager = await createAccount("Manager", { department: "Engineering" });
  const employee = await createAccount("Employee", { department: "Engineering" });
  const otherDepartmentEmployee = await createAccount("Employee", { department: "Finance" });
  await Task.create([
    { title: "Engineering task", assignedTo: employee.employee._id },
    { title: "Finance task", assignedTo: otherDepartmentEmployee.employee._id },
  ]);

  const adminResult = await responseJson(await request("/api/employees", { token: admin.token }));
  const hrResult = await responseJson(await request("/api/employees", { token: hr.token }));
  assert.equal(adminResult.response.status, 200);
  assert.equal(hrResult.response.status, 200);
  assert.ok(adminResult.body.data.every((record) => "salary" in record && "email" in record));
  assert.ok(hrResult.body.data.every((record) => "salary" in record && "email" in record));

  const managerResult = await responseJson(await request("/api/employees", { token: manager.token }));
  assert.equal(managerResult.response.status, 200);
  assert.ok(managerResult.body.data.every((record) => record.department === "Engineering"));
  for (const record of managerResult.body.data) {
    assert.deepEqual(
      Object.keys(record).sort(),
      ["_id", "firstName", "lastName", "employeeId", "department", "designation", "profilePhoto", "status"].sort()
    );
  }

  const employeeResult = await responseJson(await request("/api/employees", { token: employee.token }));
  assert.equal(employeeResult.response.status, 200);
  assert.ok(employeeResult.body.data.some((record) => record._id === String(otherDepartmentEmployee.employee._id)));
  for (const record of employeeResult.body.data) {
    assert.deepEqual(
      Object.keys(record).sort(),
      ["_id", "firstName", "lastName", "employeeId", "department", "designation", "profilePhoto"].sort()
    );
  }

  const ownProfile = await responseJson(
    await request(`/api/employees/${employee.employee._id}`, { token: employee.token })
  );
  assert.equal(ownProfile.response.status, 200);
  assert.equal(ownProfile.body.data.salary, 95000);
  assert.equal(ownProfile.body.data.phone, "555-0100");
  assert.equal("userId" in ownProfile.body.data, false);
  assert.equal("documents" in ownProfile.body.data, false);

  const directoryProfile = await responseJson(
    await request(`/api/employees/${otherDepartmentEmployee.employee._id}`, { token: employee.token })
  );
  assert.equal(directoryProfile.response.status, 200);
  assert.deepEqual(
    Object.keys(directoryProfile.body.data).sort(),
    ["_id", "firstName", "lastName", "employeeId", "department", "designation", "profilePhoto"].sort()
  );

  const crossDepartmentManagerProfile = await request(
    `/api/employees/${otherDepartmentEmployee.employee._id}`,
    { token: manager.token }
  );
  assert.equal(crossDepartmentManagerProfile.status, 404);
  const crossDepartmentTasks = await request(
    `/api/employees/${otherDepartmentEmployee.employee._id}/tasks`,
    { token: manager.token }
  );
  assert.equal(crossDepartmentTasks.status, 404);
  const teamTasks = await responseJson(await request(
    `/api/employees/${employee.employee._id}/tasks`,
    { token: manager.token }
  ));
  assert.equal(teamTasks.response.status, 200);
  assert.equal(teamTasks.body.length, 1);
  const ownTasks = await responseJson(await request(
    `/api/employees/${employee.employee._id}/tasks`,
    { token: employee.token }
  ));
  assert.equal(ownTasks.response.status, 200);
  assert.equal(ownTasks.body.length, 1);
  const otherTasks = await request(
    `/api/employees/${otherDepartmentEmployee.employee._id}/tasks`,
    { token: employee.token }
  );
  assert.equal(otherTasks.status, 404);
});

test("HR can create and update employees but cannot escalate roles or delete accounts", async () => {
  const hr = await createAccount("HR");
  const employee = await createAccount("Employee");
  const newEmployee = {
    firstName: "Created",
    lastName: "By HR",
    email: `created-${randomBytes(4).toString("hex")}@example.test`,
    department: "Finance",
    designation: "Analyst",
    salary: 70000,
  };

  const roleEscalation = await request("/api/employees", {
    method: "POST",
    token: hr.token,
    body: { ...newEmployee, role: "Admin" },
  });
  assert.equal(roleEscalation.status, 403);

  const createResult = await responseJson(await request("/api/employees", {
    method: "POST",
    token: hr.token,
    body: newEmployee,
  }));
  assert.equal(createResult.response.status, 201);
  assert.equal(createResult.body.data.role, "Employee");

  const updateEscalation = await request(`/api/employees/${employee.employee._id}`, {
    method: "PUT",
    token: hr.token,
    body: { role: "Admin" },
  });
  assert.equal(updateEscalation.status, 403);

  const updateResult = await responseJson(await request(`/api/employees/${employee.employee._id}`, {
    method: "PUT",
    token: hr.token,
    body: { department: "Operations", salary: 80000 },
  }));
  assert.equal(updateResult.response.status, 200);
  assert.equal(updateResult.body.data.department, "Operations");
  assert.equal(updateResult.body.data.salary, 80000);

  const forgedRelationship = await request(`/api/employees/${employee.employee._id}`, {
    method: "PUT",
    token: hr.token,
    body: { userId: hr.user._id },
  });
  assert.equal(forgedRelationship.status, 400);

  const deniedDelete = await request(`/api/employees/${employee.employee._id}`, {
    method: "DELETE",
    token: hr.token,
  });
  assert.equal(deniedDelete.status, 403);
  assert.ok(await User.findById(employee.user._id));
});

test("Employee self-service is ownership-bound and limited to phone and address", async () => {
  const employee = await createAccount("Employee");
  const otherEmployee = await createAccount("Employee", { department: "Finance" });

  const selfUpdate = await responseJson(await request(
    `/api/employees/${employee.employee._id}`,
    {
      method: "PUT",
      token: employee.token,
      body: { phone: "555-0111", address: "Updated address" },
    }
  ));
  assert.equal(selfUpdate.response.status, 200);
  assert.equal(selfUpdate.body.data.phone, "555-0111");
  assert.equal(selfUpdate.body.data.address, "Updated address");

  const roleEscalation = await request(`/api/employees/${employee.employee._id}`, {
    method: "PUT",
    token: employee.token,
    body: { role: "Admin" },
  });
  assert.equal(roleEscalation.status, 403);

  const salaryUpdate = await request(`/api/employees/${employee.employee._id}`, {
    method: "PUT",
    token: employee.token,
    body: { salary: 1 },
  });
  assert.equal(salaryUpdate.status, 400);

  const crossEmployeeUpdate = await request(`/api/employees/${otherEmployee.employee._id}`, {
    method: "PUT",
    token: employee.token,
    body: { phone: "555-9999" },
  });
  assert.equal(crossEmployeeUpdate.status, 403);

  const selfProvision = await request("/api/employees", {
    method: "POST",
    token: employee.token,
    body: { userId: otherEmployee.user._id, role: "Admin", email: otherEmployee.user.email },
  });
  assert.equal(selfProvision.status, 200);
  assert.equal(await Employee.countDocuments({ userId: employee.user._id }), 1);
});

test("Admin controls role changes and deletion while Manager remains read-only", async () => {
  const admin = await createAccount("Admin");
  const manager = await createAccount("Manager");
  const employee = await createAccount("Employee");

  const managerUpdate = await request(`/api/employees/${employee.employee._id}`, {
    method: "PUT",
    token: manager.token,
    body: { department: "Finance" },
  });
  assert.equal(managerUpdate.status, 403);

  const employeeStatsBeforeRoleChange = await request("/api/employees/stats/detailed", {
    token: employee.token,
  });
  assert.equal(employeeStatsBeforeRoleChange.status, 403);

  const roleUpdate = await responseJson(await request(`/api/employees/${employee.employee._id}`, {
    method: "PUT",
    token: admin.token,
    body: { role: "HR" },
  }));
  assert.equal(roleUpdate.response.status, 200);
  assert.equal(roleUpdate.body.data.role, "HR");
  assert.equal((await User.findById(employee.user._id)).role, "HR");

  const refreshedPermission = await request("/api/employees/stats/detailed", {
    token: employee.token,
  });
  assert.equal(refreshedPermission.status, 200);

  const bulkTarget = await createAccount("Employee", { department: "Support" });
  const bulkDelete = await responseJson(await request("/api/employees/bulk", {
    method: "DELETE",
    token: admin.token,
    body: { ids: [bulkTarget.employee._id] },
  }));
  assert.equal(bulkDelete.response.status, 200);
  assert.equal(await Employee.findById(bulkTarget.employee._id), null);
  assert.equal(await User.findById(bulkTarget.user._id), null);
});

test("Sensitive employee document and photo routes enforce role and ownership", async () => {
  const admin = await createAccount("Admin");
  const manager = await createAccount("Manager");
  const employee = await createAccount("Employee");
  const otherEmployee = await createAccount("Employee", { department: "Finance" });

  const deniedDocument = await request(`/api/employees/${employee.employee._id}/documents`, {
    method: "POST",
    token: employee.token,
  });
  assert.equal(deniedDocument.status, 403);

  const deniedManagerPhoto = await request(`/api/employees/${employee.employee._id}/photo`, {
    method: "POST",
    token: manager.token,
  });
  assert.equal(deniedManagerPhoto.status, 404);

  const deniedOtherPhoto = await request(`/api/employees/${otherEmployee.employee._id}/photo`, {
    method: "POST",
    token: employee.token,
  });
  assert.equal(deniedOtherPhoto.status, 404);

  const ownPhotoWithoutFile = await request(`/api/employees/${employee.employee._id}/photo`, {
    method: "POST",
    token: employee.token,
  });
  assert.equal(ownPhotoWithoutFile.status, 400);

  const adminDocumentWithoutFile = await request(`/api/employees/${employee.employee._id}/documents`, {
    method: "POST",
    token: admin.token,
  });
  assert.equal(adminDocumentWithoutFile.status, 400);
});

test("payroll and PDF reads are owner-only except for Admin and HR", async () => {
  const { default: Payroll } = await import("../models/Payroll.js");
  const employee = await createAccount("Employee");
  const manager = await createAccount("Manager");
  const records = await Payroll.insertMany([employee, manager].map(account => ({
    employee: account.employee._id, month: "January", year: 2027, netSalary: 100,
  })));
  const reports = "/api/notifications/reports";
  for (const [index, { token }] of [employee, manager].entries()) {
    const own = records[index];
    const other = records[1 - index];
    for (const path of ["/api/payroll?employeeId=" + other.employee, reports + "/payrolls"]) {
      const response = await request(path, { token });
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).data.map(row => row._id), [String(own._id)]);
    }
    assert.equal((await request("/api/payroll/employees", { token })).status, 403);
    assert.equal((await request("/api/payroll/" + own._id, { token })).status, 200);
    assert.equal((await request("/api/payroll/" + other._id, { token })).status, 403);
    assert.equal((await request(reports + "/payslip/" + other._id, { token })).status, 404);
  }
  for (const role of ["Admin", "HR"]) {
    const { token } = await createAccount(role);
    assert.equal((await request("/api/payroll/employees", { token })).status, 200);
    const list = await request(reports + "/payrolls", { token });
    assert.equal((await list.json()).count, 2);
  }
});
