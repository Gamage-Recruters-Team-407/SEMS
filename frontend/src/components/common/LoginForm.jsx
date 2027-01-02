import { useState } from "react";
import { Link } from "react-router-dom";
import { togglePasswordVisibilityPreservingSelection } from "../../utils/togglePasswordVisibility";
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";

const validatePasswordStrength = (password) => {
  if (!password) {
    return "Password is required.";
  }
  if (password.length < 6) {
    return "Password must be at least 6 characters.";
  }
  if (/^\d+$/.test(password)) {
    return "Password cannot be all numbers. Please include letters or special characters.";
  }
  if (/^(.)\1+$/.test(password)) {
    return "Password cannot consist of repeating characters.";
  }
  if (password.length < 8) {
    const hasLetter = /[a-zA-Z]/.test(password);
    const hasNumberOrSpecial = /[^a-zA-Z]/.test(password);
    if (!hasLetter || !hasNumberOrSpecial) {
      return "Passwords shorter than 8 characters must contain a mix of letters and numbers/special characters.";
    }
  }

  const weakBlacklist = ["123456", "qwerty", "abcdef", "1234567"];
  if (weakBlacklist.includes(password.toLowerCase())) {
    return "This password is too weak and commonly used. Please choose a stronger password.";
  }

  return "";
};

function GoogleLogo() {
  return (
    <svg className="auth-google-logo" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function PasswordRule({ valid, children }) {
  return (
    <li className={valid ? "is-valid" : ""}>
      <span className="auth-rule-icon" aria-hidden="true">
        <Check size={12} />
      </span>
      {children}
    </li>
  );
}

const AuthForm = ({ mode, onSubmit, onGoogleSignUp, loading, error, onClearError }) => {
  const isSignUp = mode === "signup";
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  const validate = () => {
    const errs = {};
    if (isSignUp && !formData.name.trim()) {
      errs.name = "Full Name is required.";
    }
    if (!formData.email.trim()) {
      errs.email = "Email is required.";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errs.email = "Enter a valid email address.";
    }
    if (isSignUp) {
      const passwordError = validatePasswordStrength(formData.password);
      if (passwordError) {
        errs.password = passwordError;
      }
    } else if (!formData.password) {
      errs.password = "Password is required.";
    }
    if (isSignUp && formData.password !== formData.confirmPassword) {
      errs.confirmPassword = "Passwords do not match.";
    }
    return errs;
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((previous) => ({ ...previous, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((previous) => ({ ...previous, [name]: "" }));
    }
    if (error) {
      onClearError();
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    if (isSignUp) {
      onSubmit({
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
      });
    } else {
      onSubmit({ email: formData.email.trim(), password: formData.password });
    }
  };

  const password = formData.password;
  const passwordChecks = [
    { label: "At least 6 characters", valid: password.length >= 6 },
    { label: "Cannot be all numbers", valid: password.length > 0 && /[^0-9]/.test(password) },
    { label: "No repeating-only characters", valid: password.length > 0 && !/^(.)\1+$/.test(password) },
    {
      label: "Letters and numbers/symbols when under 8 characters",
      valid:
        password.length >= 8 ||
        (/[a-zA-Z]/.test(password) && /[^a-zA-Z]/.test(password)),
    },
  ];

  return (
    <form
      className={`auth-form ${isSignUp ? "auth-form-signup" : "auth-form-signin"}`}
      onSubmit={handleSubmit}
      noValidate
    >
      {error && (
        <div className="auth-message auth-message-error" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {isSignUp && (
        <div className="auth-field">
          <label className="auth-label" htmlFor="name">Full Name</label>
          <div className="auth-control">
            <User className="auth-field-icon" size={18} aria-hidden="true" />
            <input
              className="auth-input auth-input-with-icon"
              id="name"
              name="name"
              type="text"
              autoComplete="name"
              value={formData.name}
              onChange={handleChange}
              placeholder="Your full name"
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? "auth-name-error" : undefined}
            />
          </div>
          {fieldErrors.name && (
            <p className="auth-field-error" id="auth-name-error" aria-live="polite">
              <AlertCircle size={14} aria-hidden="true" />
              {fieldErrors.name}
            </p>
          )}
        </div>
      )}

      <div className="auth-field">
        <label className="auth-label" htmlFor="email">Email Address</label>
        <div className="auth-control">
          <Mail className="auth-field-icon" size={18} aria-hidden="true" />
          <input
            className="auth-input auth-input-with-icon"
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            value={formData.email}
            onChange={handleChange}
            placeholder="you@company.com"
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "auth-email-error" : undefined}
          />
        </div>
        {fieldErrors.email && (
          <p className="auth-field-error" id="auth-email-error" aria-live="polite">
            <AlertCircle size={14} aria-hidden="true" />
            {fieldErrors.email}
          </p>
        )}
      </div>

      <div className="auth-field">
        <label className="auth-label" htmlFor="password">Password</label>
        <div className="auth-control">
          <Lock className="auth-field-icon" size={18} aria-hidden="true" />
          <input
            className="auth-input auth-input-with-icon auth-input-with-toggle"
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete={isSignUp ? "new-password" : "current-password"}
            value={formData.password}
            onChange={handleChange}
            placeholder="Enter your password"
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? "auth-password-error" : undefined}
          />
          <button
            className="auth-visibility-button"
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            onClick={(event) => togglePasswordVisibilityPreservingSelection(setShowPassword, event)}
          >
            {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
        {fieldErrors.password && (
          <p className="auth-field-error" id="auth-password-error" aria-live="polite">
            <AlertCircle size={14} aria-hidden="true" />
            {fieldErrors.password}
          </p>
        )}

        {isSignUp && password.length > 0 && (
          <div className="auth-password-guidance" aria-live="polite">
            <p>Password requirements</p>
            <ul>
              {passwordChecks.map(({ label, valid }) => (
                <PasswordRule key={label} valid={valid}>{label}</PasswordRule>
              ))}
            </ul>
          </div>
        )}
      </div>

      {isSignUp && (
        <div className="auth-field">
          <label className="auth-label" htmlFor="confirmPassword">Confirm Password</label>
          <div className="auth-control">
            <Lock className="auth-field-icon" size={18} aria-hidden="true" />
            <input
              className="auth-input auth-input-with-icon auth-input-with-toggle"
              id="confirmPassword"
              name="confirmPassword"
              type={showConfirmPassword ? "text" : "password"}
              autoComplete="new-password"
              value={formData.confirmPassword}
              onChange={handleChange}
              placeholder="Confirm your password"
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              aria-describedby={
                fieldErrors.confirmPassword ? "auth-confirm-password-error" : undefined
              }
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
            <p
              className="auth-field-error"
              id="auth-confirm-password-error"
              aria-live="polite"
            >
              <AlertCircle size={14} aria-hidden="true" />
              {fieldErrors.confirmPassword}
            </p>
          ) : (
            formData.confirmPassword && (
              <p
                className={
                  formData.password === formData.confirmPassword
                    ? "auth-password-match"
                    : "auth-password-mismatch"
                }
                role="status"
              >
                {formData.password === formData.confirmPassword
                  ? "Passwords match."
                  : "Passwords do not match."}
              </p>
            )
          )}
        </div>
      )}

      {!isSignUp && (
        <div className="auth-form-tools">
          <Link className="auth-text-link" to="/forgot-password">
            Forgot password?
          </Link>
        </div>
      )}

      <button className="auth-primary-button" type="submit" disabled={loading}>
        {loading && <Loader2 className="auth-spinner" size={18} aria-hidden="true" />}
        {loading
          ? isSignUp ? "Creating Account..." : "Signing in..."
          : isSignUp ? "Create Account" : "Sign In"}
      </button>

      <div className="auth-divider" aria-hidden="true">Or</div>

      <button
        className="auth-google-button"
        type="button"
        onClick={onGoogleSignUp}
        disabled={loading}
      >
        <GoogleLogo />
        Continue with Google
      </button>
    </form>
  );
};

export default AuthForm;
