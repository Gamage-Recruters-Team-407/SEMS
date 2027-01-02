import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { getJwtSecret } from "../utils/jwtSecret.js";
import {
  getCompanyDateKey,
  getEmployeeWorkingAccess,
  getServerNow,
} from "../config/workingHours.js";

export const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    token = req.headers.authorization.split(" ")[1];
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Not authorized. No token provided.",
    });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, getJwtSecret());
  } catch {
    return res.status(401).json({
      success: false,
      message: "Not authorized. Invalid token.",
    });
  }

  // Working-hours restrictions must be evaluated against the latest persisted
  // user state, rather than a potentially stale authentication cache.
  const user = await User.findById(decoded.id).select("-password");

  if (!user) {
    return res.status(401).json({
      success: false,
      message: "Not authorized. User not found.",
    });
  }

  if (user.approvalStatus === "pending") {
    return res.status(403).json({
      success: false,
      message: "Your account is pending admin approval.",
    });
  }

  if (user.approvalStatus === "rejected") {
    return res.status(403).json({
      success: false,
      message: "Your registration request was rejected by an administrator.",
    });
  }

  const now = getServerNow();
  if (
    user.role === "Employee" &&
    (!Number.isFinite(decoded.iat) ||
      getCompanyDateKey(new Date(decoded.iat * 1000)) !== getCompanyDateKey(now))
  ) {
    return res.status(403).json({
      success: false,
      code: "EMPLOYEE_SESSION_EXPIRED",
      message: "Your employee session has ended. Please sign in again.",
    });
  }

  const workingAccess = getEmployeeWorkingAccess(user, now);
  if (!workingAccess.allowed) {
    return res.status(403).json({
      success: false,
      code: workingAccess.code,
      message: workingAccess.message,
    });
  }

  req.user = user;
  next();
};