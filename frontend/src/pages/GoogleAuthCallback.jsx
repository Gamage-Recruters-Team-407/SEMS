import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import AuthLayout from "../components/auth/AuthLayout";

const ERROR_MESSAGES = {
  google_denied: "Google sign-in was cancelled.",
  google_invalid_state: "Google sign-in session expired. Please try again.",
  google_auth_failed: "Google sign-in failed. Please try again.",
  pending_approval: "Your account is pending admin approval. You can log in once an administrator approves your registration.",
  account_rejected: "Your registration request was rejected by an administrator.",
  EMPLOYEE_LOGIN_TOO_EARLY: "Employee login is unavailable before 8:00 AM Sri Lanka time.",
  EMPLOYEE_WORKING_HOURS_ENDED: "Employee working hours have ended. Login is available again at 8:00 AM.",
  EARLY_CHECKOUT_RESTRICTION: "You checked out early today. Please log in again tomorrow at 8:00 AM.",
  EMPLOYEE_SESSION_EXPIRED: "Your employee session has ended. Please sign in again.",
};

export default function GoogleAuthCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    const error = params.get("error");
    if (error) {
      const message = ERROR_MESSAGES[error] || "Google sign-in failed.";
      navigate(`/login?error=${encodeURIComponent(message)}`, { replace: true });
      return;
    }

    const token = params.get("token");
    const userRaw = params.get("user");

    if (!token || !userRaw) {
      navigate(
        `/login?error=${encodeURIComponent("Missing sign-in data from Google.")}`,
        { replace: true }
      );
      return;
    }

    try {
      const user = JSON.parse(decodeURIComponent(userRaw));
      localStorage.setItem("token", token);
      localStorage.setItem("user", JSON.stringify({ ...user, signedInAt: Date.now() }));
      window.location.replace("/");
    } catch {
      navigate(
        `/login?error=${encodeURIComponent("Could not complete Google sign-in.")}`,
        { replace: true }
      );
    }
  }, [navigate, params]);

  return (
    <AuthLayout variant="recovery">
      <div className="auth-state-page" role="status" aria-live="polite">
        <Loader2 className="auth-spinner auth-state-icon" size={30} aria-hidden="true" />
        <h2>Completing Google sign-in</h2>
        <p>Please wait while we complete your authentication.</p>
      </div>
    </AuthLayout>
  );
}
