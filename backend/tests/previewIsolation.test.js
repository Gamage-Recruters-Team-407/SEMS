import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { blockSharedDatabase } from "../config/deployment.js";

test("Preview refuses database access, cold starts, API calls and checkout jobs", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test", VERCEL: "1", VERCEL_ENV: "preview",
    MONGO_URI: "mongodb://127.0.0.1:1/blocked",
    EMAIL_ENABLED: "false", JWT_SECRET: randomBytes(32).toString("hex"),
    CRON_SECRET: randomBytes(32).toString("hex"),
  });
  assert.equal(blockSharedDatabase({ VERCEL: "1" }), true);
  assert.equal(blockSharedDatabase({ VERCEL_ENV: "production" }), false);
  assert.equal(blockSharedDatabase({}), false);
  const connect = t.mock.method(mongoose, "connect", () => assert.fail("Unexpected connection"));
  const { default: app } = await import("../app.js");
  const { connectDB } = await import("../config/db.js");
  const lifecycle = await import("../services/attendanceLifecycleService.js");
  await assert.rejects(connectDB(), /disabled/);
  assert.equal(lifecycle.startAttendanceLifecycleScheduler(), null);
  assert.equal((await lifecycle.runScheduledAttendanceCheckout()).skipped, true);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const url = "http://127.0.0.1:" + server.address().port;
  for (const [path, method] of [
    ["/api/internal/attendance/auto-checkout", "GET"],
    ["/api/attendance/today", "GET"],
    ["/api/auth/login", "POST"],
  ]) {
    const response = await fetch(url + path, {
      method, headers: { Authorization: "Bearer " + process.env.CRON_SECRET },
    });
    assert.equal(response.status, 503);
  }
  assert.equal(connect.mock.callCount(), 0);
});
