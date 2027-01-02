import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import cors from "cors";
import express from "express";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectToIsolatedMongo } from "../tests/helpers/isolatedMongo.js";

process.env.NODE_ENV = "test";
process.env.EMAIL_ENABLED = "false";
process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";
process.env.GOOGLE_DEV_MOCK = "false";
process.env.FRONTEND_URL = "http://127.0.0.1:5174";
process.env.USE_JWT_AUTH = "true";
process.env.VERCEL = "0";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.CRON_SECRET = randomBytes(32).toString("hex");
process.env.CLOUDINARY_CLOUD_NAME = "";
process.env.CLOUDINARY_API_KEY = "";
process.env.CLOUDINARY_API_SECRET = "";
delete process.env.MONGO_URI;

const testDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Colombo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
process.env.SEMS_TEST_NOW = `${testDate}T04:30:00.000Z`;

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const fixtureKey = randomBytes(32).toString("hex");
let mongo;
let server;
let stopping = false;
let fixturesSeeded = false;

const stop = async () => {
  if (stopping) return;
  stopping = true;
  if (server?.listening) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  await mongo?.stop();
};

process.once("SIGINT", async () => {
  await stop();
  process.exit(0);
});
process.once("SIGTERM", async () => {
  await stop();
  process.exit(0);
});

try {
  mongo = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
  await connectToIsolatedMongo(mongo);

  const app = express();
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      try {
        const parsed = new URL(origin);
        const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
        if (parsed.protocol === "http:" && LOOPBACK_HOSTS.has(host)) {
          return callback(null, true);
        }
      } catch {
        return callback(new Error("Invalid browser origin."));
      }
      return callback(new Error("Isolated browser backend accepts loopback origins only."));
    },
  }));
  app.use(express.json());
  app.post("/api/__test/seed-task-management", async (req, res) => {
    if (req.get("x-sems-test-key") !== fixtureKey) {
      return res.status(403).json({ message: "Test fixture authorization required." });
    }
    if (fixturesSeeded) {
      return res.status(409).json({ message: "Task-management fixtures already exist." });
    }

    try {
      const [User, Employee, Task, Issue, DailyReport, Notification] = await Promise.all([
        import("../models/User.js").then((module) => module.default),
        import("../models/Employee.js").then((module) => module.default),
        import("../models/Task.js").then((module) => module.default),
        import("../models/Issue.js").then((module) => module.default),
        import("../models/DailyReport.js").then((module) => module.default),
        import("../models/Notification.js").then((module) => module.default),
      ]);
      const suffix = randomBytes(5).toString("hex");
      const password = `Disposable-${randomBytes(12).toString("hex")}9`;
      const passwordHash = await bcrypt.hash(password, 8);
      const admin = await User.create({
        name: "Test Workspace Admin",
        email: `workspace-admin-${suffix}@example.test`,
        password: passwordHash,
        role: "Admin",
        approvalStatus: "approved",
      });
      const employeeUser = await User.create({
        name: "Test Employee",
        email: `workspace-employee-${suffix}@example.test`,
        password: passwordHash,
        role: "Employee",
        approvalStatus: "approved",
      });
      const employee = await Employee.create({
        userId: employeeUser._id,
        employeeId: `TEST-${suffix}`,
        firstName: "Test",
        lastName: "Employee",
        email: employeeUser.email,
        role: "Employee",
        department: "Engineering",
        designation: "Frontend Developer",
        joiningDate: new Date(`${testDate}T00:00:00.000Z`),
        status: "Active",
      });
      const day = (offset) => {
        const [year, month, date] = testDate.split("-").map(Number);
        return new Date(Date.UTC(year, month - 1, date + offset, 12));
      };
      await Task.create([
        {
          title: "Prepare the release checklist",
          description: "Document release steps and dependencies.",
          assignedTo: employee._id,
          assignedToEmail: employee.email,
          status: "To Do",
          priority: "High",
          startDate: day(0),
          dueDate: day(2),
          additionalInstructions: "Use the disposable test environment.",
          progress: 0,
        },
        {
          title: "Review dashboard accessibility",
          description: "Check keyboard and screen-reader behaviour.",
          assignedTo: employee._id,
          assignedToEmail: employee.email,
          status: "In Progress",
          priority: "Medium",
          startDate: day(-1),
          dueDate: day(1),
          progress: 45,
          comments: [{ text: "Please verify mobile navigation.", author: "Test Workspace Admin" }],
        },
        {
          title: "Verify task workspace states",
          description: "Review the task management empty and populated states.",
          assignedTo: employee._id,
          assignedToEmail: employee.email,
          status: "Review",
          priority: "Low",
          startDate: day(-2),
          dueDate: day(0),
          progress: 100,
        },
        {
          title: "Complete isolated API checks",
          description: "Record results from the isolated authorization checks.",
          assignedTo: employee._id,
          assignedToEmail: employee.email,
          status: "Completed",
          priority: "Medium",
          startDate: day(-3),
          dueDate: day(-1),
          progress: 100,
        },
      ]);
      await Issue.create({
        reportedBy: employeeUser._id,
        reporterName: employeeUser.name,
        reporterEmail: employeeUser.email,
        reporterRole: "Employee",
        title: "Disposable browser test issue",
        description: "Fictional issue record used only for isolated workspace verification.",
        category: "Software",
        priority: "High",
        status: "Pending",
      });
      await DailyReport.create({
        employeeId: employee._id,
        userId: employeeUser._id,
        fullName: employeeUser.name,
        date: testDate,
        startTime: "08:30",
        endTime: "17:00",
        totalHours: "8h 30m",
        teamPosition: "Frontend Developer",
        tasks: [{ description: "Verify isolated task workspace", status: "In Progress" }],
        challengesIssues: "None in this fictional test report.",
        plannedTasksTomorrow: "Continue isolated UI checks.",
      });
      await Notification.create([
        {
          userId: admin._id,
          title: "Task review requested",
          message: "Test Employee submitted the accessibility task for review.",
          type: "task",
        },
        {
          userId: admin._id,
          title: "Leave request update",
          message: "A fictional leave request needs administrator attention.",
          type: "leave",
          isRead: true,
        },
        {
          userId: admin._id,
          title: "System update",
          message: "The isolated notification center is ready for verification.",
          type: "system",
        },
        {
          userId: employeeUser._id,
          title: "Task assigned",
          message: "Prepare the release checklist by the listed deadline.",
          type: "task",
        },
        {
          userId: employeeUser._id,
          title: "Attendance recorded",
          message: "Your test check-in has been recorded.",
          type: "attendance",
          isRead: true,
        },
      ]);
      fixturesSeeded = true;
      return res.json({
        testDate,
        admin: { email: admin.email, password },
        employee: { email: employeeUser.email, password },
      });
    } catch (error) {
      console.error("Could not seed isolated task-management fixtures:", error.message);
      return res.status(500).json({ message: "Could not create isolated browser fixtures." });
    }
  });
  app.get("/api/__test/isolation", (_req, res) => {
    const host = String(mongoose.connection.host || "")
      .toLowerCase()
      .replace(/^\[|\]$/g, "");
    if (mongoose.connection.readyState !== 1 || host !== "127.0.0.1") {
      return res.status(503).json({ isolated: false });
    }
    res.set("Cache-Control", "no-store");
    return res.json({
      isolated: true,
      database: "mongodb-memory-server",
      boundHost: "127.0.0.1",
    });
  });

  const { registerRoutes } = await import("../routes/registerRoutes.js");
  registerRoutes(app);

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  console.log(JSON.stringify({
    apiOrigin: `http://127.0.0.1:${server.address().port}`,
    isolated: true,
    database: "mongodb-memory-server",
    boundHost: "127.0.0.1",
    fixtureKey,
    testDate,
  }));
} catch (error) {
  console.error("Isolated browser backend failed to start:", error.message);
  await stop();
  process.exitCode = 1;
}
