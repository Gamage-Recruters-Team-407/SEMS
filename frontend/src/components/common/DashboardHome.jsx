// pages/dashboard/DashboardHome.jsx

import { useState, useEffect } from "react";
import { useOutletContext } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { usePresence } from "../../context/PresenceContext";
import { useEmployeeProfile } from "../../hooks/useEmployeeProfile";
import {
  ArrowUpRight, BadgeCheck, BriefcaseBusiness, Building2, CalendarDays,
  CalendarCheck, CalendarPlus, ClipboardList, Clock3, FileText, IdCard,
} from "lucide-react";
import { Link } from "react-router-dom";
import { format, isValid, parseISO } from "date-fns";
import "./DashboardHome.css";
import "../employee/Portal.css";
import DashboardStats from "./DashboardStats";
import RecentActivity from "./RecentActivity";
import BreakTimer from "./BreakTimer";
import AdminAttendanceTable from "../../components/admin/AdminAttendanceTable";
import API from "../../services/api";
import {
  formatCompanyDate,
  formatCompanyTime,
  getCompanySeconds,
} from "../../utils/companyTime";

const actions = [
  [CalendarCheck, "View Attendance", "/attendance"],
  [CalendarPlus, "Apply for Leave", "/leaves"],
  [ClipboardList, "Daily Tasks", "/tasks"],
  [FileText, "View Payslips", "/payroll"],
];

const shiftStart = 8 * 60 + 30;
const shiftEnd = 17 * 60 + 30;

const DashboardHome = () => {
  const { user } = useAuth();
  const outletContext = useOutletContext() || {};
  const serverNow = outletContext.now;
  const serverTimeReady = Boolean(outletContext.serverTimeReady && serverNow);
  const attendance = outletContext.attendance || {};
  const { breakStatus, onlineStatus } = usePresence();
  const { employee, loading, error, displayName } = useEmployeeProfile({
    enabled: user?.role === "Employee",
  });

  const [currentTime, setCurrentTime] = useState(new Date());
  const [isOnLeaveToday, setIsOnLeaveToday] = useState(false);

  // ─── TICKING CLOCK ──────────────────────────────────────────────────────────
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // ─── EFFECT: FETCH LEAVE STATUS ON MOUNT ──────────────────────────────────
  useEffect(() => {
    if (user?.role === 'Employee') {
      // Leave check: අද approved leave ඇද්ද?
      API.get('/leaves/my-leaves').then((res) => {
        const leaves = Array.isArray(res.data) ? res.data : [];
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const todayEnd = new Date();
        todayEnd.setHours(23, 59, 59, 999);
        const onLeave = leaves.some(
          (l) =>
            l.status === 'Approved' &&
            new Date(l.startDate) <= todayEnd &&
            new Date(l.endDate) >= today
        );
        setIsOnLeaveToday(onLeave);
      }).catch(() => { });
    }
  }, [user?._id, user?.role]);

  const getOnlineStatusDisplay = () => {
    if (isOnLeaveToday) return 'On Leave';
    // ── Leave override 2: employee.status DB field ─────────────────────
    // Backend ෙකෙ getEmployeeById ෙකෙ DB status "On Leave" ලෙස set කරනවා
    if (employee?.status === 'On Leave') return 'On Leave';
    if (breakStatus?.isOnBreak && breakStatus?.currentBreak) {
      return breakStatus.currentBreak.label;
    }
    // PresenceContext keeps this in sync on login, break start/end and refresh.
    if (onlineStatus && onlineStatus !== 'Offline') {
      return onlineStatus;
    }
    return onlineStatus || breakStatus?.onlineStatus || 'Offline';
  };

  if (user?.role === "Employee") {
    const presence = getOnlineStatusDisplay();
    const companySeconds = serverTimeReady ? getCompanySeconds(serverNow) : null;
    const hour = companySeconds === null ? null : Math.floor(companySeconds / 3600);
    const greeting = hour === null
      ? "Welcome"
      : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    const companyMinutes = companySeconds === null ? null : Math.floor(companySeconds / 60);
    const phase = companyMinutes === null
      ? "Checking time"
      : companyMinutes < shiftStart ? "Not started"
        : companyMinutes >= shiftEnd ? "Ended" : "In progress";
    const elapsed = companyMinutes === null ? 0 : (companyMinutes - shiftStart) / (shiftEnd - shiftStart);
    const progress = Math.floor(Math.max(0, Math.min(1, elapsed)) * 100);
    const joined = parseISO(employee?.joiningDate || "");
    const details = [
      [Building2, "Department", employee?.department?.trim(), "Not assigned"],
      [BriefcaseBusiness, "Designation", employee?.designation?.trim(), "Not assigned"],
      [BadgeCheck, "Status", isOnLeaveToday ? "On Leave" : employee?.status, "Unavailable"],
      [CalendarDays, "Joining date", isValid(joined) && format(joined, "dd MMM yyyy"), "Not recorded"],
    ];

    return (
      <div className="employee-home">
        <section className="eh-banner">
          <div>
            <h1>{greeting}, {displayName}</h1>
            <div className="eh-identity">
              <IdCard size={18} /> Employee ID
              <strong>{employee?.employeeId || user?.employeeId || (loading ? "Loading..." : "Pending")}</strong>
            </div>
          </div>
          <span className="eh-presence" data-status={presence}>{presence}</span>
        </section>

        {error && <p role="alert">{error}</p>}
        <dl className="eh-grid">
          {details.map(([Icon, label, value, fallback]) => (
            <div key={label} className="eh-card eh-detail">
              <dt><Icon size={19} />{label}</dt>
              <dd>{value || (loading ? "Loading..." : fallback)}</dd>
            </div>
          ))}
        </dl>

        <div className="eh-schedule">
          <section className="eh-card eh-hours">
            <h2><Clock3 />Working hours</h2>
            <div className="eh-clock">
              <time>{serverTimeReady ? formatCompanyTime(serverNow) : "Verifying server time…"}</time>
              <span>{serverTimeReady ? formatCompanyDate(serverNow) : "Attendance time unavailable"}</span>
            </div>
            {attendance.checkInTime && (
              <div className="eh-attendance-time" aria-label="Today's attendance time">
                <span>Check-in</span>
                <strong>{attendance.checkInTime}</strong>
                <span>
                  {attendance.status === "Half-Day" && attendance.arrivalStatus === "Late"
                    ? "Half Day · Late arrival"
                    : attendance.arrivalStatus || attendance.status}
                </span>
              </div>
            )}
            {attendance.checkOutTime && (
              <div className="eh-attendance-time" aria-label="Today's checkout time">
                <span>Check-out</span>
                <strong>{attendance.checkOutTime}</strong>
                {attendance.status === "Half-Day" && <span>Half Day</span>}
              </div>
            )}
            <div>
              <div className="eh-between"><span>{phase}</span><strong>{progress}%</strong></div>
              <div className="eh-track" role="progressbar" aria-label="Working hours elapsed" aria-valuenow={progress}>
                <div style={{ width: progress + "%" }} />
              </div>
              <div className="eh-between"><span>8:30 AM</span><span>5:30 PM</span></div>
            </div>
          </section>
          <BreakTimer />
        </div>

        <section>
          <h2>Quick actions</h2>
          <div className="eh-grid eh-actions">
            {actions.map(([Icon, label, path]) => (
              <Link key={path} className="eh-card" to={path}>
                <Icon size={21} />{label}<ArrowUpRight size={16} />
              </Link>
            ))}
          </div>
        </section>
      </div>
    );
  }

  const hour = currentTime.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return (
    <div className="ep ep-stack admin-home">
      <section className="admin-welcome ep-row">
        <h2>{greeting}{user?.name && `, ${user.name}`}</h2>
        <time dateTime={format(currentTime, "yyyy-MM-dd")}>
          <CalendarDays size={18} />{format(currentTime, "EEEE, dd MMM yyyy")}
        </time>
      </section>
      <DashboardStats />
      <div className="admin-overview">
        <AdminAttendanceTable />
        <RecentActivity />
      </div>
    </div>
  );
};

export default DashboardHome;
