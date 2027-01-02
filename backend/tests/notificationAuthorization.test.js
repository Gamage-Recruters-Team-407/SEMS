import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { randomBytes } from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import nodemailer from "nodemailer";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectToIsolatedMongo } from "./helpers/isolatedMongo.js";
import { sendEmail } from "../services/emailService.js";

process.env.NODE_ENV = "test";
process.env.SEMS_TEST_NOW = "2027-01-04T04:30:00.000Z";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.EMAIL_ENABLED = "false";
process.env.EMAIL_USER = "isolated-notifications@example.test";
process.env.EMAIL_PASS = "not-a-real-email-password";
process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";
process.env.GOOGLE_DEV_MOCK = "false";
process.env.CLOUDINARY_CLOUD_NAME = "";
process.env.CLOUDINARY_API_KEY = "";
process.env.CLOUDINARY_API_SECRET = "";

const [{ registerRoutes }, UserModule, NotificationModule] = await Promise.all([
  import("../routes/registerRoutes.js"),
  import("../models/User.js"),
  import("../models/Notification.js"),
]);
const User = UserModule.default;
const Notification = NotificationModule.default;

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
  const user = await User.create({
    name,
    email: `${role.toLowerCase()}-${suffix}@example.test`,
    password: await bcrypt.hash("isolated-notification-password", 4),
    role,
    approvalStatus: "approved",
  });
  const payload = { id: user._id };
  if (role === "Employee") {
    payload.iat = Math.floor(new Date(process.env.SEMS_TEST_NOW).getTime() / 1000);
  }
  return {
    user,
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

test("notification reads, counts, updates, and deletion are scoped to the authenticated owner", async () => {
  const owner = await createAccount("Employee", "Notification Owner");
  const other = await createAccount("Employee", "Other Employee");
  const unread = await Notification.create({
    userId: owner.user._id,
    title: "Task update",
    message: "A task was assigned.",
    type: "task",
  });
  const alreadyRead = await Notification.create({
    userId: owner.user._id,
    title: "Leave update",
    message: "A leave request was reviewed.",
    type: "leave",
    isRead: true,
  });
  const otherNotification = await Notification.create({
    userId: other.user._id,
    title: "Private attendance update",
    message: "Only the other account may access this.",
    type: "attendance",
  });

  const list = await request("/api/notifications", { token: owner.token });
  assert.equal(list.status, 200);
  const ownList = (await list.json()).data;
  assert.deepEqual(
    new Set(ownList.map((notification) => notification._id)),
    new Set([unread.id, alreadyRead.id])
  );

  const count = await request("/api/notifications/unread-count", { token: owner.token });
  assert.equal((await count.json()).data.unreadCount, 1);

  const markOwn = await request(`/api/notifications/${unread.id}/read`, {
    token: owner.token,
    method: "PATCH",
  });
  assert.equal(markOwn.status, 200);

  const crossRead = await request(`/api/notifications/${otherNotification.id}/read`, {
    token: owner.token,
    method: "PATCH",
  });
  assert.equal(crossRead.status, 403);
  const crossDelete = await request(`/api/notifications/${otherNotification.id}`, {
    token: owner.token,
    method: "DELETE",
  });
  assert.equal(crossDelete.status, 403);
  assert.ok(await Notification.findById(otherNotification.id));

  const deleteOwn = await request(`/api/notifications/${alreadyRead.id}`, {
    token: owner.token,
    method: "DELETE",
  });
  assert.equal(deleteOwn.status, 200);
  assert.equal(await Notification.findById(alreadyRead.id), null);
});

test("mark-all and notification creation preserve ownership and role restrictions", async () => {
  const owner = await createAccount("Employee", "Notification Owner");
  const other = await createAccount("Employee", "Other Employee");
  const admin = await createAccount("Admin", "Notification Admin");
  await Notification.create([
    { userId: owner.user._id, title: "One", message: "First.", type: "system" },
    { userId: owner.user._id, title: "Two", message: "Second.", type: "leave" },
    { userId: other.user._id, title: "Private", message: "Other.", type: "system" },
  ]);

  const deniedCreate = await request("/api/notifications", {
    token: owner.token,
    method: "POST",
    body: {
      userId: other.user._id,
      title: "Forged notification",
      message: "Employee cannot create notifications.",
      type: "system",
    },
  });
  assert.equal(deniedCreate.status, 403);

  const markAll = await request("/api/notifications/read-all", {
    token: owner.token,
    method: "PATCH",
  });
  assert.equal(markAll.status, 200);
  assert.equal((await markAll.json()).data.modifiedCount, 2);
  assert.equal(await Notification.countDocuments({ userId: owner.user._id, isRead: false }), 0);
  assert.equal(await Notification.countDocuments({ userId: other.user._id, isRead: false }), 1);

  const created = await request("/api/notifications", {
    token: admin.token,
    method: "POST",
    body: {
      userId: owner.user._id,
      title: "Admin notice",
      message: "Created in the isolated database.",
      type: "system",
    },
  });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).data.userId, String(owner.user._id));
});

test("email status distinguishes disabled simulation from an SMTP connectivity check without exposing credentials", async () => {
  const employee = await createAccount("Employee", "Email Status Employee");
  const response = await request("/api/notifications/email-status", { token: employee.token });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.data.emailEnabled, false);
  assert.equal(payload.data.smtpConfigured, true);
  assert.equal(payload.data.verification.checked, false);
  assert.equal(payload.data.verification.ok, null);
  assert.doesNotMatch(JSON.stringify(payload), /not-a-real-email-password|isolated-notifications@example\.test/);
});

test("email delivery is simulated unless explicitly enabled, even when credentials exist", async () => {
  const previousEnabled = process.env.EMAIL_ENABLED;
  const createTransport = mock.method(nodemailer, "createTransport", () => {
    throw new Error("SMTP must not be contacted by this test");
  });
  process.env.EMAIL_USER = "isolated-notifications@example.test";
  process.env.EMAIL_PASS = "not-a-real-email-password";

  try {
    for (const enabled of [undefined, "false"]) {
      if (enabled === undefined) {
        delete process.env.EMAIL_ENABLED;
      } else {
        process.env.EMAIL_ENABLED = enabled;
      }

      const result = await sendEmail({
        to: "recipient@example.test",
        subject: "Isolated email simulation",
        htmlContent: "<p>Test only.</p>",
      });
      assert.match(result.messageId, /^simulated-/);
    }
    assert.equal(createTransport.mock.callCount(), 0);
  } finally {
    createTransport.mock.restore();
    if (previousEnabled === undefined) {
      delete process.env.EMAIL_ENABLED;
    } else {
      process.env.EMAIL_ENABLED = previousEnabled;
    }
  }
});
