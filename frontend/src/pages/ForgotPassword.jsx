import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Key,
  Loader2,
  Lock,
  Mail,
} from "lucide-react";
import AuthLayout from "../components/auth/AuthLayout";
import { authAPI } from "../services/api";
import { togglePasswordVisibilityPreservingSelection } from "../utils/togglePasswordVisibility";

const ForgotPassword = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => setResendCooldown(resendCooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [resendCooldown]);

  const validateEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

  const validatePasswordStrength = (password) => {
    const errors = [];
    if (password.length < 6) errors.push("at least 6 characters");
    if (!/[A-Z]/.test(password)) errors.push("one uppercase letter");
    if (!/[a-z]/.test(password)) errors.push("one lowercase letter");
    if (!/[0-9]/.test(password)) errors.push("one number");
    return errors;
  };

  const getPasswordStrength = (password) => {
    if (!password) return { level: 0, text: "", width: "0%" };
    const strength = 4 - validatePasswordStrength(password).length;
    if (strength <= 1) return { level: 1, text: "Weak", width: "25%" };
    if (strength === 2) return { level: 2, text: "Fair", width: "50%" };
    if (strength === 3) return { level: 3, text: "Good", width: "75%" };
    return { level: 4, text: "Strong", width: "100%" };
  };

  const handleSendCode = async (event) => {
    event.preventDefault();
    setError("");
    setSuccessMessage("");

    if (!email.trim()) {
      setError("Email is required");
      return;
    }
    if (!validateEmail(email)) {
      setError("Please enter a valid email address");
      return;
    }

    setLoading(true);
    try {
      await authAPI.forgotPassword(email);
      setSuccessMessage("If the email is associated with a SEMS account, a reset code will be sent.");
      setStep(2);
    } catch {
      setError("Unable to process request. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (event) => {
    event.preventDefault();
    setError("");
    setFieldErrors({});

    if (!resetCode.trim()) {
      setError("Please enter the reset code");
      return;
    }
    if (resetCode.length !== 6) {
      setError("Reset code must be 6 digits");
      return;
    }

    setLoading(true);
    try {
      await authAPI.verifyResetCode(email, resetCode);
      setStep(3);
      setSuccessMessage("Code verified. Please enter your new password.");
    } catch (err) {
      setError(err.response?.data?.message || "Invalid or expired reset code");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    setError("");
    setFieldErrors({});

    const errors = {};
    if (!newPassword) {
      errors.newPassword = "Password is required";
    } else {
      const strengthErrors = validatePasswordStrength(newPassword);
      if (strengthErrors.length > 0) {
        errors.newPassword = `Password must contain: ${strengthErrors.join(", ")}`;
      }
    }
    if (!confirmPassword) {
      errors.confirmPassword = "Please confirm your password";
    } else if (newPassword !== confirmPassword) {
      errors.confirmPassword = "Passwords do not match";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setLoading(true);
    try {
      await authAPI.resetPasswordWithCode(email, resetCode, newPassword);
      setSuccessMessage("Password reset successful. Redirecting to sign in...");
      setTimeout(() => navigate("/login"), 2000);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to reset password. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (resendCooldown > 0) return;

    setLoading(true);
    setError("");
    try {
      await authAPI.forgotPassword(email);
      setSuccessMessage("If the email is associated with a SEMS account, a new reset code will be sent.");
      setResendCooldown(60);
    } catch {
      setError("Unable to resend the code. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const passwordStrength = getPasswordStrength(newPassword);

  return (
    <AuthLayout variant="recovery">
      <header className="auth-page-heading">
        <h2>
          {step === 1
            ? "Forgot your password?"
            : step === 2
              ? "Verify your email"
              : "Create a new password"}
        </h2>
        <p>
          {step === 1
            ? "Enter your email address to receive a reset code."
            : step === 2
              ? "Enter the verification code sent to your email."
              : "Enter and confirm a new password for your SEMS account."}
        </p>
      </header>

      {successMessage && (
        <div className="auth-message auth-message-success" role="status" aria-live="polite">
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}
      {error && (
        <div className="auth-message auth-message-error" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {step === 1 && (
        <form className="auth-form" onSubmit={handleSendCode} noValidate>
          <div className="auth-field">
            <label className="auth-label" htmlFor="recovery-email">Email Address</label>
            <div className="auth-control">
              <Mail className="auth-field-icon" size={18} aria-hidden="true" />
              <input
                className="auth-input auth-input-with-icon"
                id="recovery-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError("");
                }}
                placeholder="you@company.com"
                aria-invalid={Boolean(error)}
              />
            </div>
          </div>

          <button className="auth-primary-button" type="submit" disabled={loading}>
            {loading && <Loader2 className="auth-spinner" size={18} aria-hidden="true" />}
            {loading ? "Sending reset code..." : "Send Reset Code"}
          </button>

          <div className="auth-form-footer">
            <Link className="auth-text-link" to="/login">
              <ArrowLeft size={16} aria-hidden="true" />
              Back to Sign In
            </Link>
          </div>
        </form>
      )}

      {step === 2 && (
        <form className="auth-form" onSubmit={handleVerifyCode} noValidate>
          <div className="auth-field">
            <label className="auth-label" htmlFor="resetCode">Verification Code</label>
            <div className="auth-control">
              <Key className="auth-field-icon" size={18} aria-hidden="true" />
              <input
                className="auth-input auth-input-with-icon auth-code-input"
                id="resetCode"
                name="one-time-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={resetCode}
                onChange={(event) => {
                  setResetCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                  setError("");
                }}
                placeholder="Enter 6-digit code"
                maxLength={6}
                aria-describedby="recovery-code-help"
                aria-invalid={Boolean(error)}
                disabled={loading}
              />
            </div>
            <p className="auth-help-text" id="recovery-code-help">
              Enter the 6-digit code sent to your email.
            </p>
          </div>

          <button className="auth-primary-button" type="submit" disabled={loading}>
            {loading && <Loader2 className="auth-spinner" size={18} aria-hidden="true" />}
            {loading ? "Verifying code..." : "Verify Code"}
          </button>

          <div className="auth-form-footer auth-form-footer-stack">
            <button
              className="auth-inline-button"
              type="button"
              onClick={() => {
                setStep(1);
                setError("");
                setSuccessMessage("");
              }}
            >
              <ArrowLeft size={15} aria-hidden="true" />
              Back to email
            </button>
            <button
              className="auth-inline-button"
              type="button"
              onClick={handleResendCode}
              disabled={loading || resendCooldown > 0}
            >
              {loading && <Loader2 className="auth-spinner" size={14} aria-hidden="true" />}
              {resendCooldown > 0
                ? `Resend available in ${resendCooldown}s`
                : "Didn't receive a code? Resend"}
            </button>
          </div>
        </form>
      )}

      {step === 3 && (
        <form className="auth-form" onSubmit={handleResetPassword} noValidate>
          <div className="auth-field">
            <label className="auth-label" htmlFor="newPassword">New Password</label>
            <div className="auth-control">
              <Lock className="auth-field-icon" size={18} aria-hidden="true" />
              <input
                className="auth-input auth-input-with-icon auth-input-with-toggle"
                id="newPassword"
                name="new-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  setFieldErrors((previous) => ({ ...previous, newPassword: "" }));
                }}
                placeholder="Enter new password"
                aria-invalid={Boolean(fieldErrors.newPassword)}
                aria-describedby={fieldErrors.newPassword ? "new-password-error" : "new-password-help"}
              />
              <button
                className="auth-visibility-button"
                type="button"
                aria-label={showPassword ? "Hide new password" : "Show new password"}
                aria-pressed={showPassword}
                onClick={(event) => togglePasswordVisibilityPreservingSelection(setShowPassword, event)}
              >
                {showPassword
                  ? <EyeOff size={18} aria-hidden="true" />
                  : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>

            {newPassword && (
              <div className="auth-password-strength-wrap" aria-live="polite">
                <div className="auth-password-strength">
                  <span style={{ width: passwordStrength.width }} />
                </div>
                <span className={`auth-strength-label auth-strength-label-${passwordStrength.level}`}>
                  {passwordStrength.text}
                </span>
              </div>
            )}
            <p className="auth-help-text" id="new-password-help">
              Requirements: 6+ characters, uppercase, lowercase, and a number.
            </p>
            {fieldErrors.newPassword && (
              <p className="auth-field-error" id="new-password-error" aria-live="polite">
                <AlertCircle size={14} aria-hidden="true" />
                {fieldErrors.newPassword}
              </p>
            )}
          </div>

          <div className="auth-field">
            <label className="auth-label" htmlFor="confirmPassword">Confirm Password</label>
            <div className="auth-control">
              <Lock className="auth-field-icon" size={18} aria-hidden="true" />
              <input
                className="auth-input auth-input-with-icon auth-input-with-toggle"
                id="confirmPassword"
                name="confirm-password"
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  setFieldErrors((previous) => ({ ...previous, confirmPassword: "" }));
                }}
                placeholder="Confirm new password"
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                aria-describedby={fieldErrors.confirmPassword ? "confirm-password-error" : undefined}
              />
              <button
                className="auth-visibility-button"
                type="button"
                aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                aria-pressed={showConfirmPassword}
                onClick={(event) => togglePasswordVisibilityPreservingSelection(setShowConfirmPassword, event)}
              >
                {showConfirmPassword
                  ? <EyeOff size={18} aria-hidden="true" />
                  : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
            {fieldErrors.confirmPassword ? (
              <p className="auth-field-error" id="confirm-password-error" aria-live="polite">
                <AlertCircle size={14} aria-hidden="true" />
                {fieldErrors.confirmPassword}
              </p>
            ) : (
              confirmPassword && (
                <p
                  className={
                    newPassword === confirmPassword
                      ? "auth-password-match"
                      : "auth-password-mismatch"
                  }
                  role="status"
                >
                  {newPassword === confirmPassword
                    ? "Passwords match."
                    : "Passwords do not match."}
                </p>
              )
            )}
          </div>

          <button className="auth-primary-button" type="submit" disabled={loading}>
            {loading && <Loader2 className="auth-spinner" size={18} aria-hidden="true" />}
            {loading ? "Resetting password..." : "Reset Password"}
          </button>
          <div className="auth-form-footer">
            <Link className="auth-text-link" to="/login">
              <ArrowLeft size={16} aria-hidden="true" />
              Back to Sign In
            </Link>
          </div>
        </form>
      )}
    </AuthLayout>
  );
};

export default ForgotPassword;
