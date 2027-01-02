import { useState, useEffect, useCallback, useRef } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { CheckCircle, AlertCircle, Clock } from "lucide-react";
import AdminWorkspaceLayout from "../components/admin/AdminWorkspaceLayout";
import EmployeeWorkspaceLayout from "../components/employee/EmployeeWorkspaceLayout";
import { useAuth } from "../context/AuthContext";
import { useEmployeeProfile } from "../hooks/useEmployeeProfile";
import API from "../services/api";
import { formatCompanyDate, formatCompanyTime, getCompanySeconds } from "../utils/companyTime";

const Dashboard = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const {
    employee,
    loading: profileLoading,
    error: profileError,
    refetch: refetchProfile,
  } = useEmployeeProfile({
    enabled: user?.role === "Employee",
  });

  // Presence is handled by Supabase Realtime (PresenceContext).

  // ─── ATTENDANCE STATE ──────────────────────────────────────────────────────
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceMessage, setAttendanceMessage] = useState(null);
  const [isAttendanceMarked, setIsAttendanceMarked] = useState(false);
  const [attendanceTime, setAttendanceTime] = useState(null);
  const [attendanceStatusText, setAttendanceStatusText] = useState(null);
  const [arrivalStatus, setArrivalStatus] = useState(null);
  const [hasCheckedOut, setHasCheckedOut] = useState(false);
  const [checkOutTime, setCheckOutTime] = useState(null);
  const [now, setNow] = useState(() => new Date());
  const [serverTimeReady, setServerTimeReady] = useState(false);

  // ─── REFS ──────────────────────────────────────────────────────────────────
  const isMountedRef = useRef(true);
  const fetchAttendanceRef = useRef(null);
  const serverClockOffsetRef = useRef(0);
  const cutoffLogoutStartedRef = useRef(false);
  const [checkoutDialogOpen, setCheckoutDialogOpen] = useState(false);
  const checkoutDialogRef = useRef(null);

  useEffect(() => {
    const dialog = checkoutDialogRef.current;
    if (!dialog) return;
    if (checkoutDialogOpen && !dialog.open) dialog.showModal();
    if (!checkoutDialogOpen && dialog.open) dialog.close();
  }, [checkoutDialogOpen]);

  // Check if user is Employee (not Admin or HR)
  const isEmployee = user?.role === "Employee";

  // ─── STORAGE ─────────────────────────────────
  let storedUser = {};

  try {
    let rawUser = localStorage.getItem("user");
    if (rawUser === "undefined") {
      localStorage.removeItem("user");
      rawUser = null;
    }
    if (!rawUser) {
      rawUser = sessionStorage.getItem("user");
    }
    if (rawUser) {
      storedUser = JSON.parse(rawUser);
    }
  } catch (e) {
    console.error("Failed to parse user data from storage:", e);
  }

  const isLoggedIn = !!(user || storedUser?.email);

  // ─── FETCH TODAY'S ATTENDANCE ──────────────────────────────────────────────
  const fetchTodayAttendance = useCallback(async () => {
    if (!isMountedRef.current) return;

    try {
      const response = await API.get("/attendance/today");
      const data = response.data?.data || response.data || {};
      const serverTimestamp = Date.parse(response.data?.serverTime);
      if (Number.isFinite(serverTimestamp)) {
        serverClockOffsetRef.current = serverTimestamp - Date.now();
        setNow(new Date(serverTimestamp));
        setServerTimeReady(true);
      }

      if (data && data.status) {
        const hasCheckedIn = !!data.checkInTime;
        setIsAttendanceMarked(hasCheckedIn);
        setAttendanceTime(data.checkInTime || null);
        setAttendanceStatusText(data.status || null);
        setArrivalStatus(data.arrivalStatus || null);
        setHasCheckedOut(!!data.checkOutTime);
        setCheckOutTime(data.checkOutTime || null);

      } else {
        setIsAttendanceMarked(false);
        setAttendanceTime(null);
        setAttendanceStatusText(null);
        setArrivalStatus(null);
        setHasCheckedOut(false);
        setCheckOutTime(null);
      }
    } catch (error) {
      console.error("Failed to fetch attendance:", error);
      setAttendanceMessage({
        type: "error",
        text: "Unable to verify your attendance or Sri Lanka time. Please try again.",
      });
    }
  }, []);

  // Store ref to fetchAttendance for use in effects
  useEffect(() => {
    fetchAttendanceRef.current = fetchTodayAttendance;
  }, [fetchTodayAttendance]);

  // ─── CHECK LOGIN TIME RESTRICTIONS ────────────────────────────────────────
  const canLogin = () => {
    const seconds = getCompanySeconds(now);
    return seconds >= 8 * 3600 + 30 * 60 && seconds < 17 * 3600 + 30 * 60;
  };

  // ─── GET TIME STATUS ──────────────────────────────────────────────────────
  const getTimeStatus = () => {
    const timeInSeconds = getCompanySeconds(now);

    if (timeInSeconds < 8 * 3600 + 30 * 60) {
      return { status: "before", message: "Check-in becomes available at 8:30 AM" };
    } else if (timeInSeconds >= 17 * 3600 + 30 * 60) {
      return { status: "after", message: "Working hours ended at 5:30 PM" };
    } else if (timeInSeconds <= 9 * 3600 + 30 * 60) {
      return { status: "on-time", message: "✅ On time" };
    } else {
      return { status: "late", message: "⚠️ Late" };
    }
  };

  // ─── ATTENDANCE MARK FUNCTION ──────────────────────────────────────────────
  const markAttendance = async () => {
    if (!isEmployee) {
      setAttendanceMessage({
        type: "error",
        text: "Attendance marking is only available for Employees."
      });
      return;
    }

    if (!user?.email) {
      setAttendanceMessage({ type: "error", text: "Please login first" });
      return;
    }

    if (isAttendanceMarked) {
      setAttendanceMessage({
        type: "warning",
        text: `✅ Attendance already marked at ${attendanceTime || 'N/A'} (${attendanceStatusText || 'Present'})`
      });
      return;
    }

    setAttendanceLoading(true);
    setAttendanceMessage(null);

    try {
      const current = new Date();
      const timeInSeconds = getCompanySeconds(current);
      const startTime = 8 * 3600 + 30 * 60;
      const endTime = 17 * 3600 + 30 * 60;

      if (timeInSeconds < startTime || timeInSeconds >= endTime) {
        setAttendanceMessage({
          type: "error",
          text: "Attendance can only be marked from 8:30 AM until 5:30 PM Sri Lanka time.",
        });
        setAttendanceLoading(false);
        return;
      }

      const onTimeLimit = 9 * 3600 + 30 * 60;
      const isOnTime = timeInSeconds <= onTimeLimit;
      const statusText = isOnTime ? "Present" : "Late";

      const response = await API.post("/attendance/mark");
      const data = response.data?.data || response.data || response;

      if (data.success || data.status) {
        setIsAttendanceMarked(true);
        setAttendanceTime(data.checkInTime || null);
        setAttendanceStatusText(data.status || statusText);
        setArrivalStatus(data.arrivalStatus || data.status || statusText);
        setHasCheckedOut(false);

        setAttendanceMessage({
          type: (data.arrivalStatus || data.status) === "Late" ? "warning" : "success",
          text: `Attendance marked: ${data.arrivalStatus || data.status || statusText} at ${data.checkInTime || "server time"}`,
        });
        window.dispatchEvent(new Event("sems:attendance-updated"));
        fetchTodayAttendance();
      } else {
        setAttendanceMessage({
          type: "error",
          text: data.message || "Failed to mark attendance",
        });
      }
    } catch (error) {
      console.error("Attendance marking error:", error);

      if (error.response?.data?.message?.includes("already")) {
        setIsAttendanceMarked(true);
        setAttendanceMessage({
          type: "warning",
          text: `✅ Attendance already marked at ${attendanceTime || 'N/A'} (${attendanceStatusText || 'Present'})`,
        });
        fetchTodayAttendance();
      } else {
        setAttendanceMessage({
          type: "error",
          text: error.response?.data?.message || "Failed to mark attendance",
        });
      }
    } finally {
      setAttendanceLoading(false);
    }
  };

  // ─── SERVER-ENFORCED SESSION CHECK ────────────────────────────────────────
  useEffect(() => {
    if (!isEmployee || !isLoggedIn) return undefined;
    const verifySession = () => {
      API.get("/auth/me").catch((error) => {
        if (!error.response) {
          console.error("Could not verify employee session with the server.", error);
        }
      });
    };
    verifySession();
    const timer = setInterval(verifySession, 30 * 1000);
    return () => clearInterval(timer);
  }, [isEmployee, isLoggedIn]);

  // ─── EFFECT: FETCH ATTENDANCE ON MOUNT ─────────────────────────────────────
  useEffect(() => {
    isMountedRef.current = true;

    const timerId = setTimeout(() => {
      if (isMountedRef.current && fetchAttendanceRef.current) {
        fetchAttendanceRef.current();
      }
    }, 0);

    return () => {
      clearTimeout(timerId);
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const clockTimer = setInterval(
      () => setNow(new Date(Date.now() + serverClockOffsetRef.current)),
      1000
    );
    return () => clearInterval(clockTimer);
  }, []);

  useEffect(() => {
    if (!isEmployee || !isLoggedIn || !serverTimeReady) return;
    if (getCompanySeconds(now) < 17 * 3600 + 30 * 60) return;
    if (cutoffLogoutStartedRef.current) return;

    cutoffLogoutStartedRef.current = true;
    logout().finally(() =>
      navigate("/login?error=EMPLOYEE_WORKING_HOURS_ENDED", { replace: true })
    );
  }, [isEmployee, isLoggedIn, serverTimeReady, now, logout, navigate]);

  // ─── EFFECT: REFETCH WHEN LOGIN STATE CHANGES ─────────────────────────────
  useEffect(() => {
    if (isLoggedIn && fetchAttendanceRef.current) {
      const timerId = setTimeout(() => {
        if (isMountedRef.current && fetchAttendanceRef.current) {
          fetchAttendanceRef.current();
        }
      }, 0);

      return () => {
        clearTimeout(timerId);
      };
    }
  }, [isLoggedIn]);

  // ─── LOGOUT HANDLER ────────────────────────────────────────────────────────
  const handleEarlyCheckout = async () => {
    setAttendanceLoading(true);
    try {
      const response = await API.post("/attendance/check-out");
      const data = response.data?.data || response.data;
      setHasCheckedOut(true);
      setAttendanceStatusText("Half-Day");
      setCheckOutTime(data?.checkOutTime || null);
      setAttendanceMessage({
        type: "success",
        text: "Early checkout successful. Attendance marked as half day.",
      });
      await logout({ notifyServer: false });
      navigate("/login?error=EARLY_CHECKOUT_RESTRICTION", { replace: true });
    } catch (error) {
      setAttendanceMessage({
        type: "error",
        text: error.response?.data?.message || "Checkout failed. You remain logged in.",
      });
    } finally {
      setAttendanceLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (logout) {
        await logout();
      }
    } catch (err) {
      console.error("Logout failed:", err);
    } finally {
      localStorage.removeItem("user");
      localStorage.removeItem("token");
      localStorage.removeItem("attendanceId");
      sessionStorage.removeItem("user");
      sessionStorage.removeItem("token");
      navigate("/login", { replace: true });
    }
  };

  // ─── RENDER ATTENDANCE SECTION ────────────────────────────────────────────────
  const renderAttendanceSection = () => {
    if (!isEmployee) return null;

    const timeStatus = getTimeStatus();
    const loginAllowed = canLogin();

    if (getCompanySeconds(now) >= 17 * 3600 + 30 * 60) {
      return (
        <div className="employee-workspace-attendance" aria-label="Attendance status">
          <span className="employee-workspace-attendance__label">Attendance</span>
          <span className="employee-workspace-attendance__hint">
            {serverTimeReady
              ? formatCompanyTime(now)
              : "Verifying Sri Lanka time…"}
          </span>
          <span className="employee-workspace-attendance__state employee-workspace-attendance__state--ended">
            <AlertCircle size={13} aria-hidden="true" />
            Working hours ended
          </span>
        </div>
      );
    }

    const isLate = arrivalStatus === "Late" || attendanceStatusText === "Late";
    const isHalfDay = attendanceStatusText === "Half-Day";

    return (
      <div className="employee-workspace-attendance" aria-label="Attendance status">
        <span className="employee-workspace-attendance__label">Attendance</span>
        <span className="employee-workspace-attendance__hint">
          {serverTimeReady
            ? `${formatCompanyDate(now)} · ${formatCompanyTime(now)}`
            : "Verifying Sri Lanka time…"}
        </span>
        {isAttendanceMarked ? (
          <>
            <span
              className={`employee-workspace-attendance__state ${
                isLate
                  ? "employee-workspace-attendance__state--late"
                  : "employee-workspace-attendance__state--present"
              }`}
            >
              {isLate ? (
                <AlertCircle size={13} aria-hidden="true" />
              ) : (
                <CheckCircle size={13} aria-hidden="true" />
              )}
              <dialog
                ref={checkoutDialogRef}
                className="employee-checkout-dialog"
                aria-labelledby="employee-checkout-title"
                onCancel={(event) => {
                  event.preventDefault();
                  setCheckoutDialogOpen(false);
                }}
                onClose={() => setCheckoutDialogOpen(false)}
              >
                <div className="employee-checkout-dialog__content">
                  <h2 id="employee-checkout-title">Confirm early checkout</h2>
                  <p>
                    Checking out now will mark today as a Half Day, finalize any active
                    break and sign you out. You cannot log in again today; access resumes
                    on the next eligible day at 8:00 AM Sri Lanka time.
                  </p>
                  <div className="employee-checkout-dialog__actions">
                    <button
                      type="button"
                      className="employee-checkout-dialog__cancel"
                      onClick={() => setCheckoutDialogOpen(false)}
                      disabled={attendanceLoading}
                    >
                      Keep working
                    </button>
                    <button
                      type="button"
                      className="employee-checkout-dialog__confirm"
                      onClick={() => {
                        setCheckoutDialogOpen(false);
                        handleEarlyCheckout();
                      }}
                      disabled={attendanceLoading}
                    >
                      {attendanceLoading ? "Signing out…" : "Check out and sign out"}
                    </button>
                  </div>
                </div>
              </dialog>
              {isHalfDay ? "Half Day" : isLate ? "Late" : attendanceStatusText || "Present"}
            </span>
            <span className="employee-workspace-attendance__time">
              <Clock size={13} aria-hidden="true" />
              {attendanceTime || "Not provided"}
            </span>
            {hasCheckedOut && checkOutTime && (
              <span className="employee-workspace-attendance__time">
                <Clock size={13} aria-hidden="true" />
                Checked out {checkOutTime}
                {isLate && isHalfDay ? " · Late arrival" : ""}
              </span>
            )}
          </>
        ) : (
          <>
            <span className="employee-workspace-attendance__state">
              {timeStatus.status === "late" ? (
                <AlertCircle size={13} aria-hidden="true" />
              ) : (
                <Clock size={13} aria-hidden="true" />
              )}
              Not marked
            </span>
            <span className="employee-workspace-attendance__hint">
              {serverTimeReady
                ? timeStatus.message.replace(/^[^A-Za-z]+/, "").trim()
                : "Attendance controls unlock after server time is verified."}
            </span>
          </>
        )}

        <span className="employee-workspace-attendance__hint">
          Login 8:00 AM · Check-in 8:30 AM · On time through 9:30 AM · End 5:30 PM (Sri Lanka)
        </span>

        {!isAttendanceMarked && (
          <button
            onClick={markAttendance}
            disabled={attendanceLoading || !serverTimeReady || !loginAllowed}
            type="button"
            className="employee-workspace-attendance__check-in"
            aria-label="Mark attendance"
          >
            {attendanceLoading ? "Marking..." : "Mark attendance"}
          </button>
        )}

        {isAttendanceMarked && !hasCheckedOut && (
          <button
            onClick={handleEarlyCheckout}
            onClick={() => setCheckoutDialogOpen(true)}
            disabled={attendanceLoading}
            type="button"
            className="employee-workspace-attendance__check-in"
            aria-label="Check out"
          >
            {attendanceLoading ? "Checking out..." : "Check Out"}
          </button>
        )}

        {attendanceMessage && (
          <div
            className={`employee-workspace-attendance__message employee-workspace-attendance__message--${attendanceMessage.type}`}
            role={attendanceMessage.type === "error" ? "alert" : "status"}
            aria-live={attendanceMessage.type === "error" ? "assertive" : "polite"}
          >
            {attendanceMessage.text}
          </div>
        )}
      </div>
    );
  };

  if (isEmployee) {
    return (
      <EmployeeWorkspaceLayout
        user={user}
        employee={employee}
        attendance={renderAttendanceSection()}
        onSignOut={handleLogout}
      >
        <Outlet
          context={{
            employee,
            now,
            serverTimeReady,
            attendance: {
              status: attendanceStatusText,
              arrivalStatus,
              checkInTime: attendanceTime,
              checkOutTime,
            },
            profileLoading,
            profileError,
            refetchProfile,
          }}
        />
      </EmployeeWorkspaceLayout>
    );
  }

  return (
    <AdminWorkspaceLayout user={user} onSignOut={handleLogout}>
      <Outlet />
    </AdminWorkspaceLayout>
  );
};

export default Dashboard;
