import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Key,
  Loader2,
  Lock,
  Mail,
  Shield,
} from "lucide-react";
import AuthLayout from "../components/auth/AuthLayout";
import { authAPI } from "../services/api";
import { togglePasswordVisibilityPreservingSelection } from "../utils/togglePasswordVisibility";

const ResetPassword = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [isTokenValid, setIsTokenValid] = useState(null);
  const [verifying, setVerifying] = useState(true);
  const [resendCooldown, setResendCooldown] = useState(0);
  const isTokenFlow = Boolean(token);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => setResendCooldown(resendCooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    let active = true;
    const verify = async () => {
      if (!token) {
        setVerifying(false);
        return;
      }

      setVerifying(true);
      try {
        await authAPI.verifyResetToken(token);
        if (!active) return;
        setIsTokenValid(true);
        setStep(2);
        setSuccessMessage("Reset link verified. Please enter your new password.");
      } catch (err) {
        if (!active) return;
        setIsTokenValid(false);
        const message = err.response?.data?.message || "";
        if (message.includes("expired")) {
          setError("This reset link has expired. Please request a new one.");
        } else {
          setError("Invalid reset link. Please request a new one.");
        }
      } finally {
        if (active) setVerifying(false);
      }
    };
    verify();
    return () => {
      active = false;
    };
  }, [token]);

  const validatePasswordStrength = (value) => {
    const errors = [];
    if (value.length < 8) errors.push("at least 8 characters");
    if (!/[A-Z]/.test(value)) errors.push("one uppercase letter");
    if (!/[a-z]/.test(value)) errors.push("one lowercase letter");
    if (!/[0-9]/.test(value)) errors.push("one number");
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(value)) errors.push("one special character");
    return errors;
  };

  const getPasswordStrength = (value) => {
    if (!value) return { level: 0, text: "", width: "0%" };
    const strength = 5 - validatePasswordStrength(value).length;
    if (strength <= 2) return { level: 1, text: "Weak", width: "25%" };
    if (strength === 3) return { level: 2, text: "Fair", width: "50%" };
    if (strength === 4) return { level: 3, text: "Good", width: "75%" };
    return { level: 4, text: "Strong", width: "100%" };
  };

  const validateForm = () => {
    const errors = {};
    if (!password) {
      errors.password = "Password is required";
    } else {
      const strengthErrors = validatePasswordStrength(password);
      if (strengthErrors.length > 0) {
        errors.password = `Password must contain: ${strengthErrors.join(", ")}`;
      }
    }
    if (!confirmPassword) {
      errors.confirmPassword = "Please confirm your password";
    } else if (password !== confirmPassword) {
      errors.confirmPassword = "Passwords do not match";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleVerifyCode = async (event) => {
    event.preventDefault();
    setError("");
    setSuccessMessage("");

    if (!email.trim()) {
      setError("Email is required");
      return;
    }
    if (!resetCode.trim() || resetCode.length !== 6) {
      setError("Please enter a valid 6-digit reset code");
      return;
    }

    setLoading(true);
    try {
      await authAPI.verifyResetCode(email, resetCode);
      setStep(2);
      setSuccessMessage("Code verified. Please enter your new password.");
    } catch (err) {
      setError(err.response?.data?.message || "Invalid or expired reset code.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    setError("");
    setSuccessMessage("");

    if (!validateForm()) return;

    setLoading(true);
    try {
      if (isTokenFlow) {
        await authAPI.resetPassword(token, password);
      } else {
        await authAPI.resetPasswordWithCode(email, resetCode, password);
      }

      setSuccess(true);
      setSuccessMessage("Password reset successful. Redirecting to sign in...");
      setTimeout(() => navigate("/login"), 3000);
    } catch (err) {
      const message = err.response?.data?.message || "Failed to reset password. Please try again.";
      if (message.includes("expired")) {
        setError("This reset link has expired. Please request a new one.");
        setIsTokenValid(false);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (!email.trim()) {
      setError("Please enter your email first");
      return;
    }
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

  const passwordStrength = getPasswordStrength(password);

  if (verifying) {
    return (
      <AuthLayout variant="recovery">
        <div className="auth-state-page" role="status" aria-live="polite">
          <Loader2 className="auth-spinner auth-state-icon" size={30} aria-hidden="true" />
          <h2>Verifying reset link</h2>
          <p>Please wait while we verify your reset link.</p>
        </div>
      </AuthLayout>
    );
  }

  if (isTokenFlow && isTokenValid === false && !success) {
    return (
      <AuthLayout variant="recovery">
        <div className="auth-state-page">
          <span className="auth-state-icon" aria-hidden="true">
            <AlertCircle size={24} />
          </span>
          <h2>Reset link unavailable</h2>
          <p>{error || "This password reset link is invalid or has expired."}</p>
          <div className="auth-state-actions">
            <Link className="auth-primary-button" to="/forgot-password">
              Request a new reset code
            </Link>
            <Link className="auth-text-link" to="/login">
              Back to Sign In
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  if (success) {
    return (
      <AuthLayout variant="recovery">
        <div className="auth-state-page" role="status" aria-live="polite">
          <span className="auth-state-icon" aria-hidden="true">
            <CheckCircle2 size={24} />
          </span>
          <h2>Password reset successful</h2>
          <p>Your password has been successfully reset.</p>
          <div className="auth-message auth-message-success" role="status">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
          <Link className="auth-primary-button" to="/login">
            Go to Sign In
          </Link>
        </div>
      </AuthLayout>
    );
  }

  const heading = isTokenFlow || step === 2 ? "Create a new password" : "Verify your email";
  const description = isTokenFlow || step === 2
    ? "Enter and confirm a new password for your SEMS account."
    : "Enter the verification code sent to your email.";

  const requirements = [
    { label: "8+ characters", valid: password.length >= 8 },
    { label: "Uppercase", valid: /[A-Z]/.test(password) },
    { label: "Lowercase", valid: /[a-z]/.test(password) },
    { label: "Number", valid: /[0-9]/.test(password) },
    { label: "Special character", valid: /[!@#$%^&*(),.?":{}|<>]/.test(password) },
  ];

  return (
    <AuthLayout variant="recovery">
      <header className="auth-page-heading">
        <h2>{heading}</h2>
        <p>{description}</p>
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

      {step === 1 && !isTokenFlow && (
        <form className="auth-form" onSubmit={handleVerifyCode} noValidate>
          <div className="auth-field">
            <label className="auth-label" htmlFor="reset-email">Email Address</label>
            <div className="auth-control">
              <Mail className="auth-field-icon" size={18} aria-hidden="true" />
              <input
                className="auth-input auth-input-with-icon"
                id="reset-email"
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
                disabled={loading}
              />
            </div>
          </div>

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
                aria-describedby="reset-code-help"
                aria-invalid={Boolean(error)}
                disabled={loading}
              />
            </div>
            <p className="auth-help-text" id="reset-code-help">
              Enter the 6-digit code sent to your email.
            </p>
          </div>

          <button className="auth-primary-button" type="submit" disabled={loading}>
            {loading && <Loader2 className="auth-spinner" size={18} aria-hidden="true" />}
            {loading ? "Verifying code..." : "Verify Code"}
          </button>

          <div className="auth-form-footer auth-form-footer-stack">
            <Link className="auth-text-link" to="/forgot-password">
              <ArrowLeft size={15} aria-hidden="true" />
              Back to Forgot Password
            </Link>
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

      {(step === 2 || isTokenFlow) && (
        <form className="auth-form" onSubmit={handleResetPassword} noValidate>
          <div className="auth-field">
            <label className="auth-label" htmlFor="password">New Password</label>
            <div className="auth-control">
              <Lock className="auth-field-icon" size={18} aria-hidden="true" />
              <input
                className="auth-input auth-input-with-icon auth-input-with-toggle"
                id="password"
                name="new-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((previous) => ({ ...previous, password: "" }));
                  }
                }}
                placeholder="Enter new password"
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? "password-error" : "password-guidance"}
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

            {password && (
              <div className="auth-password-strength-wrap" aria-live="polite">
                <div className="auth-password-strength">
                  <span style={{ width: passwordStrength.width }} />
                </div>
                <span className={`auth-strength-label auth-strength-label-${passwordStrength.level}`}>
                  {passwordStrength.text}
                </span>
              </div>
            )}
            {password && (
              <ul className="auth-password-guidance auth-reset-requirements" id="password-guidance">
                {requirements.map(({ label, valid }) => (
                  <li className={valid ? "is-valid" : ""} key={label}>
                    <span className="auth-rule-icon" aria-hidden="true">
                      <Check size={11} />
                    </span>
                    {label}
                  </li>
                ))}
              </ul>
            )}
            {fieldErrors.password && (
              <p className="auth-field-error" id="password-error" aria-live="polite">
                <AlertCircle size={14} aria-hidden="true" />
                {fieldErrors.password}
              </p>
            )}
          </div>

          <div className="auth-field">
            <label className="auth-label" htmlFor="confirmPassword">Confirm Password</label>
            <div className="auth-control">
              <Shield className="auth-field-icon" size={18} aria-hidden="true" />
              <input
                className="auth-input auth-input-with-icon auth-input-with-toggle"
                id="confirmPassword"
                name="confirm-password"
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((previous) => ({ ...previous, confirmPassword: "" }));
                  }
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
                    password === confirmPassword
                      ? "auth-password-match"
                      : "auth-password-mismatch"
                  }
                  role="status"
                >
                  {password === confirmPassword
                    ? "Passwords match."
                    : "Passwords do not match."}
                </p>
              )
            )}
          </div>

          <div className="auth-security-note">
            <Shield size={17} aria-hidden="true" />
            <p>
              For security, choose a strong password you haven&apos;t used before.
              {isTokenFlow && " This reset link will expire in 1 hour."}
            </p>
          </div>

          <button className="auth-primary-button" type="submit" disabled={loading}>
            {loading && <Loader2 className="auth-spinner" size={18} aria-hidden="true" />}
            {loading ? "Resetting password..." : "Reset Password"}
          </button>

          {!isTokenFlow && (
            <div className="auth-form-footer">
              <Link className="auth-text-link" to="/login">
                <ArrowLeft size={16} aria-hidden="true" />
                Back to Sign In
              </Link>
            </div>
          )}
        </form>
      )}
    </AuthLayout>
  );
};

export default ResetPassword;
