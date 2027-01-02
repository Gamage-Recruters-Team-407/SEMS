/**
 * app.js — Vercel serverless entry point
 *
 * Mirrors the routes and middleware from server.js so every API endpoint works
 * identically on Vercel. Live presence is handled by Supabase Realtime in the
 * browser, so the backend no longer hosts a WebSocket server.
 */
import express from "express";
import cors from "cors";
import compression from "compression";
import path from "path";
import { fileURLToPath } from "url";
import { connectDB } from "./config/db.js";
import { blockSharedDatabase } from "./config/deployment.js";
import { corsOptions } from "./config/corsConfig.js";
import { registerRoutes } from "./routes/registerRoutes.js";
import { getJwtSecret } from "./utils/jwtSecret.js";
import { runScheduledAttendanceCheckout } from "./services/attendanceLifecycleService.js";

// ── Express app ─────────────────────────────────────────────────────────────
getJwtSecret();
const app = express();
app.set("trust proxy", process.env.VERCEL ? 1 : false);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(cors(corsOptions));
app.use(compression());
app.use(express.json());

// ── Health / root ───────────────────────────────────────────────────────────
app.get(["/favicon.ico", "/favicon.png"], (_req, res) => res.status(204).end());
app.get("/", (_req, res) => res.send("SEMS Backend Running"));
app.get("/api", (_req, res) =>
  res.json({ message: "Smart Employee Management API" })
);

// ── Database connection middleware for Serverless ───────────────────────────
app.use(async (req, res, next) => {
  // Even reads can trigger writes (OAuth, report notifications, break expiry).
  if (blockSharedDatabase()) {
    return res.status(503).json({ success: false, message: "Preview requires an isolated database." });
  }
  if (req.method !== "OPTIONS" && req.path.startsWith("/api")) {
    try {
      await connectDB();
    } catch (err) {
      console.error("Database connection failed in serverless request:", err);
      return res.status(500).json({
        message: "Database connection failed",
        error: err.message,
      });
    }
  }
  next();
});

// ── Register all API & OAuth routes ─────────────────────────────────────────
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
registerRoutes(app);

// ── Connect to MongoDB once on cold start ───────────────────────────────────
if (!blockSharedDatabase()) {
  connectDB()
    .then(() => runScheduledAttendanceCheckout())
    .catch((err) => console.error("Attendance lifecycle recovery failed:", err));
}

// Export the Express app as the serverless handler.
export default app;
