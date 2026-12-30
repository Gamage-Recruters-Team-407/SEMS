import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { authorize } from "../middleware/roleMiddleware.js";
import {
  loginRateLimit,
  registrationRateLimit,
  recoveryRequestRateLimit,
  recoveryVerificationRateLimit,
} from "../middleware/authRateLimit.js";
import {
  registerUser,
  loginUser,
  logoutUser,
  getCurrentUser,
  forgotPassword,
  verifyResetCode,
  resetPasswordWithCode,
  verifyResetToken,
  resetPasswordByToken,
  getRegistrations,
  getPendingRegistrationsCount,
  approveRegistration,
  rejectRegistration,
} from "../controllers/authController.js";

const router = express.Router();

// Public routes
router.post("/register", registrationRateLimit, registerUser);
router.post("/login", loginRateLimit, loginUser);
router.post("/forgot-password", recoveryRequestRateLimit, forgotPassword);

// Password reset routes (JWT based)
router.route("/reset-password/:token")
  .get(recoveryVerificationRateLimit, verifyResetToken)      // GET: Verify token
  .put(recoveryVerificationRateLimit, resetPasswordByToken); // PUT: Reset password

// Password reset routes (Code based - for backward compatibility)
router.post("/verify-reset-code", recoveryVerificationRateLimit, verifyResetCode);
router.post("/reset-password-with-code", recoveryVerificationRateLimit, resetPasswordWithCode);

// Protected routes
router.post("/logout", protect, logoutUser);
router.get("/me", protect, getCurrentUser);

// Admin registration approval routes
router.get("/registrations", protect, authorize("Admin"), getRegistrations);
router.get("/registrations/pending-count", protect, authorize("Admin"), getPendingRegistrationsCount);
router.patch("/registrations/:id/approve", protect, authorize("Admin"), approveRegistration);
router.patch("/registrations/:id/reject", protect, authorize("Admin"), rejectRegistration);

export default router;