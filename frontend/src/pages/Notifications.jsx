import "../components/admin/Management.css";
import { useCallback, useEffect, useMemo, useState, memo } from "react";
import { Empty } from "../components/employee/Portal";
import { parse } from "date-fns";
import {
  Bell,
  CheckCheck,
  Trash2,
  Mail,
  CalendarDays,
  FileText,
  BarChart3,
  AlertCircle,
  CheckCircle2,
  Download,
  Search,
  RefreshCw,
  Wallet,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";

import API from "../services/api";
import { hasAuthToken } from "../utils/authToken";
import { useAuth } from "../context/AuthContext";
import { useBadges } from "../context/BadgeContext";

import {
  downloadPayslipPdf,
  downloadAttendanceReportPdf,
  downloadLeaveReportPdf,
} from "../services/pdfApi";

const TYPE_LABELS = {
  attendance: "Attendance",
  leave: "Leave",
  payroll: "Payroll",
  task: "Task",
  performance: "Performance",
  system: "System",
};

const TYPE_ICONS = {
  attendance: CalendarDays,
  leave: CalendarDays,
  payroll: Wallet,
  performance: BarChart3,
  system: AlertCircle,
  task: CheckCircle2,
};

const getNotificationDestination = (notification, role) => {
  switch (notification.type) {
    case "attendance":
      return { to: "/attendance", label: "Open attendance" };
    case "leave":
      return { to: "/leaves", label: "Open leave requests" };
    case "payroll":
      return { to: "/payroll", label: "Open payroll" };
    case "task":
      return {
        to: ["Admin", "HR", "Manager"].includes(role) ? "/tasks/manage" : "/tasks",
        label: "Open tasks",
      };
    default:
      return null;
  }
};

const formatNotificationDate = (value) => {
  if (!value) return "Time not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time not recorded";
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
};

const normalizeRole = (role) => String(role || "").trim();

const sameId = (a, b) => {
  if (!a || !b) return false;
  return String(a) === String(b);
};

const getUserId = (user) => {
  return user?._id || user?.id || user?.userId || "";
};

const getUserEmployeeId = (user) => {
  return (
    user?.employee?._id ||
    user?.employee ||
    user?.employeeId?._id ||
    user?.employeeId ||
    ""
  );
};

const getPayrollEmployeeId = (payroll) => {
  return payroll?.employee?._id || payroll?.employee || "";
};

const getPayrollEmployeeUserId = (payroll) => {
  return payroll?.employee?.userId?._id || payroll?.employee?.userId || "";
};

const getPayrollEmployeeEmail = (payroll) => {
  return String(payroll?.employee?.email || "").toLowerCase().trim();
};

const getUserEmail = (user) => {
  return String(user?.email || "").toLowerCase().trim();
};

const filterPayrollsForLoggedUser = (payrollList, user) => {
  const list = Array.isArray(payrollList) ? payrollList : [];

  const loggedRole = normalizeRole(user?.role);
  const loggedUserId = getUserId(user);
  const loggedEmployeeId = getUserEmployeeId(user);
  const loggedEmail = getUserEmail(user);

  // ---------------------------------------------------------
  // Admin → See all payslips
  // ---------------------------------------------------------
  if (loggedRole === "Admin") {
    return list;
  }

  // ---------------------------------------------------------
  // HR → See all payslips
  // ---------------------------------------------------------
  if (loggedRole === "HR") {
    return list;
  }

  // ---------------------------------------------------------
  // Manager → See Manager + Employee payslips
  // ---------------------------------------------------------
  if (loggedRole === "Manager") {
    return list.filter((payroll) => {
      const employeeRole = normalizeRole(
        payroll?.employee?.userId?.role ||
        payroll?.employee?.role
      );

      return ["Manager", "Employee"].includes(employeeRole);
    });
  }

  // ---------------------------------------------------------
  // Employee → See own payslip only
  // ---------------------------------------------------------
  if (loggedRole === "Employee") {
    return list.filter((payroll) => {
      const payrollEmployeeId = getPayrollEmployeeId(payroll);
      const payrollEmployeeUserId = getPayrollEmployeeUserId(payroll);
      const payrollEmployeeEmail = getPayrollEmployeeEmail(payroll);

      if (loggedEmployeeId && payrollEmployeeId) {
        return sameId(payrollEmployeeId, loggedEmployeeId);
      }

      if (loggedUserId && payrollEmployeeUserId) {
        return sameId(payrollEmployeeUserId, loggedUserId);
      }

      if (loggedEmail && payrollEmployeeEmail) {
        return payrollEmployeeEmail === loggedEmail;
      }

      return false;
    });
  }

  return [];
};

const NotificationItem = memo(
  ({ notification, role, actionId, handleMarkAsRead, handleDelete }) => {
    const isUnread = !notification.isRead;
    const busy =
      actionId === notification._id || actionId === `delete-${notification._id}`;
    const type = TYPE_LABELS[notification.type] ? notification.type : "system";
    const Icon = TYPE_ICONS[type];
    const destination = getNotificationDestination(notification, role);

    return (
      <article className={`notification-item${isUnread ? " is-unread" : ""}`}>
        <span className={`notification-icon type-${type}`} aria-hidden="true">
          <Icon size={18} />
        </span>
        <div className="notification-content">
          <div className="notification-heading">
            <div className="notification-title-row">
              <h3>{notification.title}</h3>
              {isUnread && <span className="notification-unread-label">Unread</span>}
            </div>
            <time dateTime={notification.createdAt || undefined}>
              {formatNotificationDate(notification.createdAt)}
            </time>
          </div>
          <p className="notification-message">{notification.message}</p>
          <div className="notification-actions">
            <span className={`notification-category type-${type}`}>
              <Icon size={13} aria-hidden="true" />
              {TYPE_LABELS[type]}
            </span>
            {destination && (
              <Link className="notification-action-link" to={destination.to}>
                {destination.label}
              </Link>
            )}
            {isUnread && (
              <button type="button" onClick={() => handleMarkAsRead(notification._id)}
                disabled={busy} aria-label={`Mark ${notification.title} as read`}>
                <CheckCheck size={14} /> Mark read
              </button>
            )}
            <button type="button" className="notification-delete"
              onClick={() => handleDelete(notification._id)} disabled={busy}
              aria-label={`Delete ${notification.title}`}>
              <Trash2 size={14} /> Delete
            </button>
          </div>
        </div>
      </article>
    );
  }
);

function emailStatusLabel(status) {
  if (!status) return "Email configuration status is unavailable.";
  if (status.emailEnabled === false) {
    return "Disabled · notification emails are not sent; SMTP was not checked.";
  }
  if (status.emailEnabled !== true) return "Email configuration status is unavailable.";
  if (!status.smtpConfigured) return "Enabled · Gmail email credentials are not configured.";
  if (status.verification?.checked && status.verification.ok === true) {
    return "Enabled · SMTP connection verified.";
  }
  if (status.verification?.checked && status.verification.ok === false) {
    return "Enabled · SMTP connection could not be verified.";
  }
  return "Enabled · SMTP connection has not been verified.";
}

const Notifications = () => {
  const { user } = useAuth();
  const { refreshBadges } = useBadges();

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionId, setActionId] = useState(null);

  const [payrollError, setPayrollError] = useState(false);
  const [payrolls, setPayrolls] = useState([]);
  const [selectedPayrollId, setSelectedPayrollId] = useState("");
  const [pdfLoading, setPdfLoading] = useState("");
  const [pdfMessage, setPdfMessage] = useState("");

  const [emailStatus, setEmailStatus] = useState(null);
  const [emailActionMsg, setEmailActionMsg] = useState("");
  const [emailLoading, setEmailLoading] = useState("");


  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [readFilter, setReadFilter] = useState("All");

  const canTestEmail = ["Admin", "HR", "Manager"].includes(user?.role);

  const loadPayrolls = useCallback(async () => {
    if (!hasAuthToken()) {
      setPayrolls([]);
      setSelectedPayrollId("");
      return;
    }

    try {
      setPayrollError(false);
      const res = await API.get("/payroll");

      const list = Array.isArray(res.data?.data)
        ? res.data.data
        : Array.isArray(res.data)
          ? res.data
          : [];

      const visiblePayrolls = filterPayrollsForLoggedUser(list, user);

      if (user?.role === "Employee") {
        const period = row => parse(row.month + " " + row.year, "MMMM yyyy", new Date());
        visiblePayrolls.sort((a, b) => period(b) - period(a));
      }
      setPayrolls(visiblePayrolls);

      if (visiblePayrolls.length > 0) {
        setSelectedPayrollId(visiblePayrolls[0]._id);
      } else {
        setSelectedPayrollId("");
      }
    } catch (err) {
      setPayrollError(true);
      console.error("Failed to load payrolls:", err);
      setPayrolls([]);
      setSelectedPayrollId("");
    }
  }, [user]);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [listRes] = await Promise.all([API.get("/notifications"), loadPayrolls()]);
      const list = Array.isArray(listRes.data?.data) ? listRes.data.data : [];
      setNotifications(list);
      setUnreadCount(list.filter((notification) => !notification.isRead).length);
      refreshBadges();
    } catch (err) {
      const status = err.response?.status;
      let message =
        err.response?.data?.message ||
        err.message ||
        "Failed to load notifications";

      if (status === 401 && !hasAuthToken()) {
        message = "Please sign in to view your notifications.";
      } else if (status === 401) {
        message = "Your session has expired. Please sign in again.";
      }

      setError(message);
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, [loadPayrolls, refreshBadges]);

  useEffect(() => {
    const timer = setTimeout(fetchNotifications, 0);
    return () => clearTimeout(timer);
  }, [fetchNotifications]);

  useEffect(() => {
    const loadEmailStatus = async () => {
      if (!hasAuthToken()) {
        setEmailStatus(null);
        return;
      }

      try {
        const res = await API.get("/notifications/email-status");
        setEmailStatus(res.data?.data ?? null);
      } catch (statusError) {
        console.error("Failed to load email configuration status:", statusError);
        setEmailStatus(null);
      }
    };

    loadEmailStatus();
  }, []);

  const handleSendTestEmail = async () => {
    if (emailStatus?.emailEnabled !== true || emailStatus?.smtpConfigured !== true) {
      setEmailActionMsg("Email delivery is not configured; no test email was sent.");
      return;
    }
    setEmailLoading("test");
    setEmailActionMsg("");

    try {
      const res = await API.post("/notifications/test-email");
      setEmailActionMsg(res.data?.message || "Test request completed.");
      await fetchNotifications();
    } catch (err) {
      setEmailActionMsg(
        err.response?.data?.message ||
        err.message ||
        "Failed to send test email"
      );
    } finally {
      setEmailLoading("");
    }
  };

  const handlePdfDownload = async (key, downloadFn) => {
    if (!hasAuthToken()) {
      setPdfMessage("Please sign in to download PDFs.");
      return;
    }

    setPdfLoading(key);
    setPdfMessage("");

    try {
      await downloadFn();
      setPdfMessage("PDF downloaded successfully. A new notification was added.");
      await fetchNotifications();
    } catch (err) {
      const status = err.response?.status;
      let message = err.message || "Failed to download PDF";

      if (status === 401) {
        message = "Session expired. Please sign in again.";
      } else if (status === 403) {
        message = "You are not authorized to download this report.";
      } else if (status === 404) {
        message = "Record not found.";
      }

      setPdfMessage(message);
    } finally {
      setPdfLoading("");
    }
  };

  const handleMarkAsRead = async (id) => {
    setActionId(id);

    try {
      await API.patch(`/notifications/${id}/read`);

      setNotifications((prev) =>
        prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
      );

      setUnreadCount((c) => Math.max(0, c - 1));
      refreshBadges();
    } catch (err) {
      setError(
        err.response?.data?.message || "Failed to mark notification as read"
      );
    } finally {
      setActionId(null);
    }
  };

  const handleMarkAllAsRead = async () => {
    setActionId("all");

    try {
      await API.patch("/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      refreshBadges();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to mark all as read");
    } finally {
      setActionId(null);
    }
  };

  const handleDelete = async (id) => {
    setActionId(`delete-${id}`);

    try {
      await API.delete(`/notifications/${id}`);

      const removed = notifications.find((n) => n._id === id);

      setNotifications((prev) => prev.filter((n) => n._id !== id));

      if (removed && !removed.isRead) {
        setUnreadCount((c) => Math.max(0, c - 1));
        refreshBadges();
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to delete notification");
    } finally {
      setActionId(null);
    }
  };

  const filteredNotifications = useMemo(() => notifications.filter((n) => {
    const title = n.title || "";
    const message = n.message || "";

    const matchesSearch =
      `${title} ${message} ${TYPE_LABELS[n.type] || "System"}`
        .toLowerCase()
        .includes(searchQuery.trim().toLowerCase());

    if (!matchesSearch) return false;
    if (readFilter === "Unread" && n.isRead) return false;
    if (readFilter === "Read" && !n.isRead) return false;
    return categoryFilter === "All" || n.type === categoryFilter.toLowerCase();
  }), [notifications, searchQuery, categoryFilter, readFilter]);

  const isEmployee = user?.role === "Employee";
  const canDownloadReports = ["Admin", "HR", "Manager"].includes(user?.role) && hasAuthToken();
  const ordered = useMemo(
    () => [...filteredNotifications].sort((a, b) =>
      Number(a.isRead) - Number(b.isRead) || new Date(b.createdAt) - new Date(a.createdAt)
    ),
    [filteredNotifications]
  );
  const selected = payrolls.find(row => row._id === selectedPayrollId);
  return (
    <div className={isEmployee ? "ep ep-stack ep-notices" : "am ep ep-stack ep-notices"}>
      <header className="notification-page-header">
        <div>
          <h2><Bell size={20} />Notification Center</h2>
          <p>Updates for your SEMS workspace.</p>
        </div>
        <div className="notification-page-actions">
          {!loading && !error && <span className="notification-unread-count">{unreadCount} unread</span>}
          <button type="button" className="ep-btn" disabled={!unreadCount || !!actionId}
            onClick={handleMarkAllAsRead}>
            <CheckCheck size={16} /> Mark all as read
          </button>
          <button type="button" className="ep-btn notification-refresh" disabled={loading}
            onClick={fetchNotifications} aria-label="Refresh notifications">
            <RefreshCw size={15} className={loading ? "is-spinning" : ""} /> Refresh
          </button>
        </div>
      </header>
      {error && <p className="notification-error" role="alert">{error}</p>}
      {pdfMessage && <p className="notification-feedback" role="status">{pdfMessage}</p>}
      {emailActionMsg && <p className="notification-feedback" role="status">{emailActionMsg}</p>}
      <div className="notification-layout">
        <section className="ep-panel notification-feed-panel" aria-label="Notifications">
          <div className="notification-toolbar">
            <label className="notification-search">
              <Search size={16} aria-hidden="true" />
              <input type="search" aria-label="Search notifications"
                placeholder="Search notifications" value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)} />
            </label>
            <label>
              <span>Category</span>
              <select aria-label="Filter notifications by category" value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}>
                <option value="All">All categories</option>
                {Object.entries(TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Read status</span>
              <select aria-label="Filter notifications by read status" value={readFilter}
                onChange={(event) => setReadFilter(event.target.value)}>
                <option>All</option>
                <option>Unread</option>
                <option>Read</option>
              </select>
            </label>
            {(searchQuery || categoryFilter !== "All" || readFilter !== "All") && (
              <button type="button" className="notification-clear-filters" onClick={() => {
                setSearchQuery("");
                setCategoryFilter("All");
                setReadFilter("All");
              }}>
                <X size={14} /> Clear
              </button>
            )}
          </div>
          {loading ? <Empty icon={Bell}>Loading notifications…</Empty> : ordered.length ? (
            <div className="notification-feed" aria-live="polite">
              {ordered.map((notification) => (
                <NotificationItem key={notification._id} notification={notification} role={user?.role}
                  actionId={actionId} handleMarkAsRead={handleMarkAsRead} handleDelete={handleDelete} />
              ))}
            </div>
          ) : !error ? (
            <Empty icon={Bell}>
              {notifications.length ? "No notifications match these filters." : "You’re all caught up. New updates will appear here."}
            </Empty>
          ) : null}
        </section>
        <aside className="ep-stack notification-aside">
          <section className="ep-panel">
            <h2 className="ep-tools"><FileText size={19} />Document Hub</h2>
            <p className="notification-panel-description">Download documents available to your account.</p>
            {payrollError ? <p role="alert">Unable to load payslips.</p> : payrolls.length ? (
              <>
                <label htmlFor="payslip-period" className="ep-sub">{isEmployee ? "Payslip period" : "Employee and pay period"}</label>
                <select className="ep-field" id="payslip-period" value={selectedPayrollId}
                  onChange={e => setSelectedPayrollId(e.target.value)}>
                  {payrolls.map(row => <option key={row._id} value={row._id}>
                    {!isEmployee && [row.employee?.firstName, row.employee?.lastName, row.employee?.employeeId].filter(Boolean).join(" ") + " · "}
                    {row.month} {row.year}
                  </option>)}
                </select>
                <button className="ep-btn primary" disabled={!selected || !!pdfLoading}
                  onClick={() => handlePdfDownload("payslip", () => downloadPayslipPdf(selected))}>
                  <Download size={16} />{pdfLoading === "payslip" ? "Downloading…" : "Download payslip PDF"}
                </button>
              </>
            ) : <p className="ep-sub">{loading ? "Loading…" : "No payslips available"}</p>}
            {canDownloadReports && [
              ["attendance", "Attendance report", downloadAttendanceReportPdf],
              ["leave", "Leave report", downloadLeaveReportPdf],
            ].map(([key, label, download]) => (
              <button className="ep-btn" key={key} disabled={!!pdfLoading}
                onClick={() => handlePdfDownload(key, download)}>
                <Download size={16} />{pdfLoading === key ? "Downloading…" : label + " PDF"}
              </button>
            ))}
          </section>
          <section className="ep-panel notification-email-panel">
            <h2 className="ep-tools"><Mail size={18} />Email alerts</h2>
            <p className="ep-sub" role="status">{emailStatusLabel(emailStatus)}</p>
            {canTestEmail && emailStatus?.emailEnabled === true && emailStatus?.smtpConfigured === true && (
              <button className="ep-btn" disabled={emailLoading === "test"} onClick={handleSendTestEmail}>
                <Mail size={16} />{emailLoading === "test" ? "Sending…" : "Send test email"}
              </button>
            )}
            {emailActionMsg && <p className="ep-sub" role="status">{emailActionMsg}</p>}
          </section>
        </aside>
      </div>
    </div>
  );
};

export default Notifications;
