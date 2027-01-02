import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomBytes } from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import nodemailer from "nodemailer";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectToIsolatedMongo } from "./helpers/isolatedMongo.js";

process.env.NODE_ENV = "test";
const makeTestPassword = () => `${randomBytes(32).toString("hex")}A1!`;
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.EMAIL_ENABLED = "true";
process.env.EMAIL_USER = "test-sender@example.com";
process.env.EMAIL_PASS = randomBytes(32).toString("hex");
process.env.GOOGLE_CLIENT_ID = randomBytes(16).toString("hex");
process.env.GOOGLE_CLIENT_SECRET = randomBytes(32).toString("hex");
process.env.GOOGLE_CALLBACK_URL = "http://127.0.0.1/api/auth/google/callback";
process.env.SEMS_TEST_NOW = "2027-01-04T04:30:00.000Z";

const sentMessages = [];
let failEmailDelivery = false;
let lastTransportOptions;
const originalCreateTransport = nodemailer.createTransport;
const originalFetch = globalThis.fetch;
nodemailer.createTransport = (options) => {
  lastTransportOptions = options;
  return {
    sendMail: async (message) => {
      if (failEmailDelivery) {
        throw Object.assign(new Error("Simulated SMTP failure."), { code: "EAUTH" });
      }
      sentMessages.push(message);
      return { messageId: "test-message-id", accepted: [message.to], rejected: [] };
    },
  };
};

const [{ registerRoutes }, UserModule, EmployeeModule, AttendanceModule, getJwtSecretModule] = await Promise.all([
  import("../routes/registerRoutes.js"),
  import("../models/User.js"),
  import("../models/Employee.js"),
  import("../models/Attendance.js"),
  import("../utils/jwtSecret.js"),
]);
const User = UserModule.default;
const Employee = EmployeeModule.default;
const Attendance = AttendanceModule.default;
const { getJwtSecret } = getJwtSecretModule;

let mongo;
let server;
let baseUrl;
let app;

const restoreEnvironmentVariable = (name, value) => {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
};

const request = (path, { ip = "192.0.2.10", ...options } = {}) =>
  originalFetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": ip,
      ...options?.headers,
    },
  });

const setGoogleProfile = (profile) => {
  globalThis.fetch = async (url) => {
    if (String(url).includes("oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "test-access-token" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (String(url).includes("www.googleapis.com/oauth2/v2/userinfo")) {
      return new Response(JSON.stringify(profile), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error("Unexpected URL in OAuth test.");
  };
};

const googleCallback = (profile, ip) => {
  setGoogleProfile(profile);
  const state = jwt.sign(
    { purpose: "google_oauth" },
    getJwtSecret(),
    { expiresIn: "10m" }
  );
  return request(
    `/api/auth/google/callback?code=test-code&state=${encodeURIComponent(state)}`,
    { ip, redirect: "manual" }
  );
};

const createAdmin = async () => {
  const password = await bcrypt.hash(makeTestPassword(), 4);
  const admin = await User.create({
    name: "Test Administrator",
    email: `admin-${Date.now()}@example.com`,
    password,
    role: "Admin",
    approvalStatus: "approved",
  });
  return {
    admin,
    token: jwt.sign({ id: admin._id }, getJwtSecret(), { expiresIn: "10m" }),
  };
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  await connectToIsolatedMongo(mongo);

  app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  registerRoutes(app);

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  globalThis.fetch = originalFetch;
  nodemailer.createTransport = originalCreateTransport;
  if (server) {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
  await mongoose.disconnect();
  await mongo?.stop();
});

test("JWT secret is required and User has no reset TTL index", async () => {
  const savedSecret = process.env.JWT_SECRET;
  delete process.env.JWT_SECRET;
  assert.throws(() => getJwtSecret(), /JWT_SECRET must be configured/);
  process.env.JWT_SECRET = savedSecret;

  await User.init();
  const indexes = await User.collection.indexes();
  assert.equal(
    indexes.some(
      (index) =>
        index.key?.resetPasswordExpire === 1 &&
        index.expireAfterSeconds !== undefined
    ),
    false
  );
});

test("email registration stays pending until an administrator approves it, then login succeeds", async () => {
  const email = "approval-flow@example.com";
  const password = makeTestPassword();
  const registerResponse = await request("/api/auth/register", {
    method: "POST",
    ip: "192.0.2.20",
    body: JSON.stringify({ name: "Approval Test", email, password }),
  });
  assert.equal(registerResponse.status, 201);

  const pendingLogin = await request("/api/auth/login", {
    method: "POST",
    ip: "192.0.2.21",
    body: JSON.stringify({ email, password }),
  });
  assert.equal(pendingLogin.status, 403);

  const pendingUser = await User.findOne({ email });
  const { token } = await createAdmin();
  const approval = await request(`/api/auth/registrations/${pendingUser._id}/approve`, {
    method: "PATCH",
    ip: "192.0.2.22",
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(approval.status, 200);

  const login = await request("/api/auth/login", {
    method: "POST",
    ip: "192.0.2.23",
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  assert.ok((await login.json()).token);
  const employeeProfile = await Employee.findOne({ userId: pendingUser._id });
  assert.ok(employeeProfile);
  assert.equal(
    await Attendance.countDocuments({ employee: employeeProfile._id }),
    0
  );
});

test("password login enforces exact employee boundaries and exempts administrators", async () => {
  const password = makeTestPassword();
  const employee = await User.create({
    name: "Hours Test Employee",
    email: "hours-boundary@example.test",
    password: await bcrypt.hash(password, 4),
    role: "Employee",
    approvalStatus: "approved",
  });
  const adminPassword = makeTestPassword();
  await User.create({
    name: "Hours Test Admin",
    email: "hours-admin@example.test",
    password: await bcrypt.hash(adminPassword, 4),
    role: "Admin",
    approvalStatus: "approved",
  });

  const times = [
    ["2027-01-04T02:29:59.000Z", 403],
    ["2027-01-04T02:30:00.000Z", 200],
    ["2027-01-04T02:45:00.000Z", 200],
    ["2027-01-04T11:59:59.000Z", 200],
    ["2027-01-04T12:00:00.000Z", 403],
    ["2027-01-04T12:00:01.000Z", 403],
  ];
  for (const [now, expectedStatus] of times) {
    process.env.SEMS_TEST_NOW = now;
    const response = await request("/api/auth/login", {
      ip: `192.0.2.${20 + times.indexOf(times.find((item) => item[0] === now))}`,
      method: "POST",
      body: JSON.stringify({ email: employee.email, password }),
    });
    assert.equal(response.status, expectedStatus, `login boundary ${now}`);
    if (expectedStatus === 403) {
      assert.match((await response.json()).code, /EMPLOYEE_/);
    }
  }

  process.env.SEMS_TEST_NOW = "2027-01-04T02:29:59.000Z";
  const adminLogin = await request("/api/auth/login", {
    ip: "192.0.2.50",
    method: "POST",
    body: JSON.stringify({ email: "hours-admin@example.test", password: adminPassword }),
  });
  assert.equal(adminLogin.status, 200);
  process.env.SEMS_TEST_NOW = "2027-01-04T04:30:00.000Z";
});

test("verified Google registration is pending, then the same Google identity can log in", async () => {
  const profile = {
    id: "google-registration-test-id",
    email: "google-registration@example.com",
    verified_email: true,
    name: "Google Test",
  };
  const registration = await googleCallback(profile, "192.0.2.30");
  assert.equal(registration.status, 302);
  assert.match(registration.headers.get("location"), /pending_approval/);

  const created = await User.findOne({ email: profile.email }).select("+googleId");
  assert.equal(created.googleId, profile.id);
  assert.equal(created.approvalStatus, "pending");

  created.approvalStatus = "approved";
  await created.save();
  const login = await googleCallback(profile, "192.0.2.31");
  assert.equal(login.status, 302);
  assert.match(login.headers.get("location"), /auth%2Fgoogle%2Fcallback|auth\/google\/callback/);
  assert.equal(await User.countDocuments({ email: profile.email }), 1);
});

test("Google OAuth applies the same employee boundaries as password login", async () => {
  const profile = {
    id: "google-hours-boundary",
    email: "google-hours-boundary@example.test",
    email_verified: true,
    name: "Google Hours Test",
  };
  await User.create({
    name: profile.name,
    email: profile.email,
    googleId: profile.id,
    role: "Employee",
    approvalStatus: "approved",
  });

  process.env.SEMS_TEST_NOW = "2027-01-04T02:29:59.000Z";
  const tooEarly = await googleCallback(profile, "192.0.2.60");
  assert.match(tooEarly.headers.get("location"), /EMPLOYEE_LOGIN_TOO_EARLY/);

  process.env.SEMS_TEST_NOW = "2027-01-04T02:30:00.000Z";
  const allowed = await googleCallback(profile, "192.0.2.61");
  assert.match(allowed.headers.get("location"), /auth%2Fgoogle%2Fcallback|auth\/google\/callback/);

  process.env.SEMS_TEST_NOW = "2027-01-04T12:00:00.000Z";
  const ended = await googleCallback(profile, "192.0.2.62");
  assert.match(ended.headers.get("location"), /EMPLOYEE_WORKING_HOURS_ENDED/);
  process.env.SEMS_TEST_NOW = "2027-01-04T04:30:00.000Z";
});

test("verified Google email links an existing account but never replaces a different Google identity", async () => {
  const email = "link-existing@example.com";
  const existing = await User.create({
    name: "Existing Account",
    email,
    password: await bcrypt.hash(makeTestPassword(), 4),
    role: "Employee",
    approvalStatus: "approved",
  });

  const linkedResponse = await googleCallback({
    id: "google-link-test-id",
    email,
    email_verified: true,
    name: "Existing Account",
  }, "192.0.2.40");
  assert.equal(linkedResponse.status, 302);
  const linked = await User.findById(existing._id).select("+googleId");
  assert.equal(linked.googleId, "google-link-test-id");

  const conflicting = await User.create({
    name: "Already Linked",
    email: "identity-conflict@example.com",
    password: await bcrypt.hash(makeTestPassword(), 4),
    googleId: "google-original-id",
    role: "Employee",
    approvalStatus: "approved",
  });
  const conflictResponse = await googleCallback({
    id: "google-attacker-id",
    email: conflicting.email,
    email_verified: true,
    name: "Conflicting Identity",
  }, "192.0.2.41");
  assert.match(conflictResponse.headers.get("location"), /google_auth_failed/);
  const unchanged = await User.findById(conflicting._id).select("+googleId");
  assert.equal(unchanged.googleId, "google-original-id");
});

test("unverified Google email cannot link or register an account", async () => {
  const existing = await User.create({
    name: "Unverified Link Target",
    email: "unverified-link@example.com",
    password: await bcrypt.hash(makeTestPassword(), 4),
    role: "Employee",
    approvalStatus: "approved",
  });
  const profile = {
    id: "google-unverified-link",
    email: existing.email,
    email_verified: false,
    verified_email: true,
    name: "Unverified User",
  };
  const linkResponse = await googleCallback(profile, "192.0.2.50");
  assert.match(linkResponse.headers.get("location"), /google_auth_failed/);
  assert.equal(
    (await User.findById(existing._id).select("+googleId")).googleId,
    undefined
  );

  const newProfile = { ...profile, id: "google-unverified-new", email: "unverified-new@example.com" };
  const registrationResponse = await googleCallback(newProfile, "192.0.2.51");
  assert.match(registrationResponse.headers.get("location"), /google_auth_failed/);
  assert.equal(await User.findOne({ email: newProfile.email }), null);
});

test("password recovery uses a one-time HMAC-protected code and sends only through Nodemailer", async () => {
  const email = "recovery-test@example.com";
  const user = await User.create({
    name: "Recovery Test",
    email,
    password: await bcrypt.hash(makeTestPassword(), 4),
    role: "Employee",
    approvalStatus: "approved",
  });
  sentMessages.length = 0;

  const forgot = await request("/api/auth/forgot-password", {
    method: "POST",
    ip: "192.0.2.60",
    body: JSON.stringify({ email }),
  });
  assert.equal(forgot.status, 200);
  assert.equal(sentMessages.length, 1);
  assert.equal(lastTransportOptions.tls.rejectUnauthorized, true);
  const code = sentMessages[0].html.match(/font-family:monospace;[^>]*>\s*(\d{6})\s*</)?.[1];
  assert.ok(code, "email contains a six-digit recovery code");

  const stored = await User.findById(user._id).select("+resetPasswordToken +resetPasswordExpire");
  assert.match(stored.resetPasswordToken, /^[a-f0-9]{64}$/);
  assert.notEqual(stored.resetPasswordToken, code);
  assert.ok(stored.resetPasswordExpire > new Date());
  assert.equal((await User.findById(user._id)).resetPasswordToken, undefined);

  const verify = await request("/api/auth/verify-reset-code", {
    method: "POST",
    ip: "192.0.2.61",
    body: JSON.stringify({ email, code }),
  });
  assert.equal(verify.status, 200);

  const resetPassword = makeTestPassword();
  const reset = await request("/api/auth/reset-password-with-code", {
    method: "POST",
    ip: "192.0.2.62",
    body: JSON.stringify({ email, code, password: resetPassword }),
  });
  assert.equal(reset.status, 200);
  const updated = await User.findById(user._id).select("+password +resetPasswordToken +resetPasswordExpire");
  assert.equal(await bcrypt.compare(resetPassword, updated.password), true);
  assert.equal(updated.resetPasswordToken, undefined);
  assert.equal(updated.resetPasswordExpire, undefined);

  const reusedCode = await request("/api/auth/reset-password-with-code", {
    method: "POST",
    ip: "192.0.2.63",
    body: JSON.stringify({ email, code, password: makeTestPassword() }),
  });
  assert.equal(reusedCode.status, 400);
});

test("password recovery clears its credential when email delivery fails", async () => {
  const email = "recovery-delivery-failure@example.com";
  const user = await User.create({
    name: "Recovery Delivery Failure",
    email,
    password: await bcrypt.hash(makeTestPassword(), 4),
    role: "Employee",
    approvalStatus: "approved",
  });
  failEmailDelivery = true;
  try {
    const response = await request("/api/auth/forgot-password", {
      method: "POST",
      ip: "192.0.2.65",
      body: JSON.stringify({ email }),
    });
    assert.equal(response.status, 200);
  } finally {
    failEmailDelivery = false;
  }
  const unchanged = await User.findById(user._id).select("+resetPasswordToken +resetPasswordExpire");
  assert.equal(unchanged.resetPasswordToken, undefined);
  assert.equal(unchanged.resetPasswordExpire, undefined);
});

test("login endpoint returns 429 after the configured attempt limit", async () => {
  let response;
  for (let attempt = 0; attempt < 11; attempt += 1) {
    response = await request("/api/auth/login", {
      method: "POST",
      ip: "192.0.2.70",
      body: JSON.stringify({ email: "rate-limit@example.com", password: randomBytes(8).toString("hex") }),
    });
  }
  assert.equal(response.status, 429);
});

test("password recovery request endpoint returns 429 after its configured limit", async () => {
  let response;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    response = await request("/api/auth/forgot-password", {
      method: "POST",
      ip: "192.0.2.75",
      body: JSON.stringify({ email: "not-present@example.com" }),
    });
  }
  assert.equal(response.status, 429);
});

test("Google mock authentication remains disabled in production", async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalMock = process.env.GOOGLE_DEV_MOCK;
  const originalClientId = process.env.GOOGLE_CLIENT_ID;
  const originalClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  process.env.NODE_ENV = "production";
  process.env.GOOGLE_DEV_MOCK = "true";
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;

  try {
    const response = await request("/api/auth/google", {
      ip: "192.0.2.80",
      redirect: "manual",
    });
    assert.equal(response.status, 302);
    assert.match(response.headers.get("location"), /google_not_configured/);
  } finally {
    restoreEnvironmentVariable("NODE_ENV", originalNodeEnv);
    restoreEnvironmentVariable("GOOGLE_DEV_MOCK", originalMock);
    restoreEnvironmentVariable("GOOGLE_CLIENT_ID", originalClientId);
    restoreEnvironmentVariable("GOOGLE_CLIENT_SECRET", originalClientSecret);
  }
});
