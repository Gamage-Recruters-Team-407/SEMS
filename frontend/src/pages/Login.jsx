import { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import AuthLayout from "../components/auth/AuthLayout";
import AuthForm from "../components/common/LoginForm";
import { useAuth } from "../context/AuthContext";
import { getGoogleAuthStartUrl } from "../utils/googleAuth";

const GOOGLE_ERROR_MESSAGES = {
  google_denied: "Google sign-in was cancelled.",
  google_invalid_state: "Google sign-in session expired. Please try again.",
  google_auth_failed: "Google sign-in failed. Please check Vercel environment variables or Google Cloud credentials.",
  google_not_configured: "Google sign-in is not configured on the server environment variables (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET missing).",
  pending_approval: "Your account is pending admin approval. You can log in once an administrator approves your registration.",
  account_rejected: "Your registration request was rejected by an administrator.",
  EMPLOYEE_LOGIN_TOO_EARLY: "Employee login is unavailable before 8:00 AM Sri Lanka time.",
  EMPLOYEE_WORKING_HOURS_ENDED: "Employee working hours have ended. Login is available again at 8:00 AM.",
  EARLY_CHECKOUT_RESTRICTION: "You checked out early today. Please log in again tomorrow at 8:00 AM.",
  EMPLOYEE_SESSION_EXPIRED: "Your employee session has ended. Please sign in again.",
};

const Login = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("mode") === "signup" ? "signup" : "signin";
  const errorCode = searchParams.get("error");
  const urlError = errorCode
    ? GOOGLE_ERROR_MESSAGES[errorCode] || errorCode
    : null;
  const [pendingNotice, setPendingNotice] = useState(null);

  const { login, register, loading, error, isAuthenticated, clearError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (isAuthenticated) {
      const from = location.state?.from?.pathname || "/";
      navigate(from, { replace: true });
    }
  }, [isAuthenticated, navigate, location]);

  const handleSubmit = async (data) => {
    setPendingNotice(null);
    try {
      if (activeTab === "signup") {
        if (register) {
          const result = await register(data.name, data.email, data.password);
          if (result?.pendingApproval || !result?.token) {
            setPendingNotice(
              result?.message ||
                "Registration submitted! Your account is pending admin approval. You can log in once an administrator approves your request."
            );
            setSearchParams((previous) => {
              const next = new URLSearchParams(previous);
              next.set("mode", "signin");
              next.delete("error");
              return next;
            }, { replace: true });
            return;
          }
        } else {
          console.log("Register function details:", data);
          alert("Register function is not connected to AuthContext yet!");
          return;
        }
      } else {
        await login(data.email, data.password);
      }

      const from = location.state?.from?.pathname || "/";
      navigate(from, { replace: true });
    } catch {
      // Authentication errors are surfaced by AuthContext.
    }
  };

  const handleGoogleSignUp = () => {
    clearError();
    setPendingNotice(null);
    window.location.assign(getGoogleAuthStartUrl());
  };

  const handleTabChange = (tab) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("mode", tab);
      next.delete("error");
      return next;
    }, { replace: true });
    setPendingNotice(null);
    clearError();
  };

  const handleClearError = () => {
    if (searchParams.has("error")) {
      setSearchParams((previous) => {
        const next = new URLSearchParams(previous);
        next.delete("error");
        return next;
      }, { replace: true });
    }
    clearError();
  };

  const isSignUp = activeTab === "signup";

  return (
    <AuthLayout>
      <div className="auth-login-flow">
        <header className={`auth-page-heading auth-mode-${activeTab}`}>
          <h2>{isSignUp ? "Create your account" : "Welcome back"}</h2>
          <p>
            {isSignUp
              ? "Register for your SEMS workspace."
              : "Sign in to your SEMS workspace."}
          </p>
        </header>

        {pendingNotice && (
          <div className="auth-message auth-message-success" role="status" aria-live="polite">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>{pendingNotice}</span>
          </div>
        )}

        <AuthForm
          mode={activeTab}
          onSubmit={handleSubmit}
          onGoogleSignUp={handleGoogleSignUp}
          loading={loading}
          error={urlError || error}
          onClearError={handleClearError}
        />

        <div className="auth-mode-switch">
          <span>{isSignUp ? "Already have an account?" : "Don't have an account?"}</span>
          <button
            className="auth-inline-button"
            type="button"
            onClick={() => handleTabChange(isSignUp ? "signin" : "signup")}
          >
            {isSignUp ? "Sign In" : "Sign Up"}
          </button>
        </div>
      </div>
    </AuthLayout>
  );
};

export default Login;
