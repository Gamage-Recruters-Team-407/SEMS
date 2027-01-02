import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ExternalLink,
  FileText,
  RefreshCw,
  Search,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import API from "../../services/api";
import EmployeeAvatar from "../employee/EmployeeAvatar";
import "./AdminLeaveManagement.css";

const LEAVE_TYPES = [
  "Annual",
  "Medical",
  "Casual",
  "Sick",
  "Maternity",
  "Paternity",
  "Unpaid",
];
const STATUSES = ["Pending", "Approved", "Rejected", "Cancelled"];
const PAGE_SIZE = 8;

const getDateKey = (value) => {
  if (!value) return "";
  const text = String(value);
  const datePart = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (datePart) return datePart[1];
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const localDateKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const formatDate = (value, options = { day: "numeric", month: "short", year: "numeric" }) => {
  const key = getDateKey(value);
  if (!key) return "—";
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day, 12).toLocaleDateString(undefined, options);
};

const formatSubmittedAt = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

const getEmployeeName = (leave) => {
  const employee = leave?.employee;
  return [employee?.firstName, employee?.lastName].filter(Boolean).join(" ").trim()
    || employee?.name
    || "Employee";
};

const getCategory = (leave) =>
  leave?.isHalfDay || leave?.leaveCategory === "Half Day"
    ? "Half Day"
    : leave?.leaveCategory || "Full Day";

const getDuration = (leave) => {
  const category = getCategory(leave);
  if (category === "Short Leave") {
    return `${leave.totalHours ?? "—"} ${Number(leave.totalHours) === 1 ? "hour" : "hours"}`;
  }
  if (category === "Half Day") {
    return `0.5 day · ${leave.halfDaySession || "Session not specified"}`;
  }
  const days = Number(leave.totalDays);
  return Number.isFinite(days) ? `${days} ${days === 1 ? "day" : "days"}` : "—";
};

const getLeaveEndKey = (leave) => getDateKey(leave.endDate) || getDateKey(leave.startDate);

const getAttachmentUrl = (documentPath) => {
  if (!documentPath) return null;
  const normalized = String(documentPath).replace(/\\/g, "/");
  const uploadIndex = normalized.lastIndexOf("uploads/");
  if (uploadIndex < 0) return null;
  const segments = normalized.slice(uploadIndex + "uploads/".length).split("/").filter(Boolean);
  if (!segments.length || segments.some((segment) => segment === "." || segment === "..")) return null;

  const apiBase = API.defaults.baseURL || "/api";
  const origin = new URL(apiBase, window.location.origin).origin;
  const encodedPath = segments.map((segment) => encodeURIComponent(segment)).join("/");
  return new URL(`/uploads/${encodedPath}`, origin).toString();
};

const getCalendarDays = (month) => {
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(firstDay);
  start.setDate(start.getDate() - start.getDay());
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
};

const getMonthLabel = (date) =>
  date.toLocaleDateString(undefined, { month: "long", year: "numeric" });

const LeaveStatus = ({ status }) => (
  <span className="leave-admin__status" data-status={status || "Pending"}>
    {status || "Pending"}
  </span>
);

function LeaveSummary({ leaves }) {
  const now = new Date();
  const month = now.getMonth();
  const year = now.getFullYear();
  const today = localDateKey(now);
  const onLeaveToday = new Set(
    leaves
      .filter((leave) =>
        leave.status === "Approved"
        && getDateKey(leave.startDate) <= today
        && getLeaveEndKey(leave) >= today
      )
      .map((leave) => leave.employee?._id || leave.employee?.employeeId || (typeof leave.employee === "string" ? leave.employee : ""))
      .filter(Boolean)
      .map(String)
  );

  const reviewedThisMonth = (status) =>
    leaves.filter((leave) => {
      if (leave.status !== status || !leave.reviewedAt) return false;
      const reviewedAt = new Date(leave.reviewedAt);
      return reviewedAt.getMonth() === month && reviewedAt.getFullYear() === year;
    }).length;

  const items = [
    { label: "Pending requests", value: leaves.filter((leave) => leave.status === "Pending").length, Icon: Clock3, tone: "amber" },
    { label: "Approved this month", value: reviewedThisMonth("Approved"), Icon: Check, tone: "green" },
    { label: "Employees on leave today", value: onLeaveToday.size, Icon: CalendarDays, tone: "blue" },
    { label: "Rejected this month", value: reviewedThisMonth("Rejected"), Icon: X, tone: "red" },
  ];

  return (
    <dl className="leave-admin__summary">
      {items.map(({ label, value, Icon, tone }) => (
        <div className="leave-admin__summary-card" key={label}>
          <span className={`leave-admin__summary-icon leave-admin__summary-icon--${tone}`}>
            <Icon size={18} aria-hidden="true" />
          </span>
          <div>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

export default function AdminLeaveManagement({ activeView, user }) {
  const [leaves, setLeaves] = useState([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [leaveType, setLeaveType] = useState("");
  const [status, setStatus] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedLeave, setSelectedLeave] = useState(null);
  const [decision, setDecision] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  const fetchLeaves = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError("");
    try {
      const response = await API.get("/leaves/all");
      if (!Array.isArray(response.data)) throw new Error("The server returned an invalid leave request list.");
      setLeaves(response.data);
      setHasLoaded(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Leave requests could not be loaded.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => fetchLeaves(), 0);
    return () => window.clearTimeout(timer);
  }, [fetchLeaves]);

  const departments = useMemo(
    () => [...new Set(leaves.map((leave) => leave.employee?.department).filter(Boolean))].sort(),
    [leaves]
  );

  const filteredLeaves = useMemo(() => {
    const query = search.trim().toLowerCase();
    return leaves
      .filter((leave) => {
        const name = getEmployeeName(leave).toLowerCase();
        const employeeId = String(leave.employee?.employeeId || "").toLowerCase();
        const email = String(leave.employee?.email || "").toLowerCase();
        const matchesSearch = !query || name.includes(query) || employeeId.includes(query) || email.includes(query);
        const matchesDepartment = !department || leave.employee?.department === department;
        const matchesType = !leaveType || leave.leaveType === leaveType;
        const matchesStatus = !status || leave.status === status;
        const start = getDateKey(leave.startDate);
        const end = getLeaveEndKey(leave);
        const matchesDates = (!fromDate || end >= fromDate) && (!toDate || start <= toDate);
        return matchesSearch && matchesDepartment && matchesType && matchesStatus && matchesDates;
      })
      .sort((a, b) => {
        const pendingOrder = Number(b.status === "Pending") - Number(a.status === "Pending");
        if (pendingOrder) return pendingOrder;
        return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
      });
  }, [leaves, search, department, leaveType, status, fromDate, toDate]);

  const totalPages = Math.max(1, Math.ceil(filteredLeaves.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleLeaves = filteredLeaves.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const calendarLeaves = useMemo(
    () => leaves.filter((leave) => ["Approved", "Pending"].includes(leave.status)),
    [leaves]
  );

  const leavesForDate = (dateKey) =>
    calendarLeaves.filter((leave) =>
      getDateKey(leave.startDate) <= dateKey && getLeaveEndKey(leave) >= dateKey
    );

  const coverForDate = (dateKey) =>
    calendarLeaves.filter((leave) =>
      leave.weekendCoverDates?.some((cover) => getDateKey(cover.date) === dateKey)
    );

  const resetFilters = () => {
    setSearch("");
    setDepartment("");
    setLeaveType("");
    setStatus("");
    setFromDate("");
    setToDate("");
    setPage(1);
  };

  const openReview = (leave) => {
    setSelectedLeave(leave);
    setDecision("");
    setActionError("");
    setSelectedDate("");
  };

  const closeReview = () => {
    if (actionLoading) return;
    setSelectedLeave(null);
    setDecision("");
    setActionError("");
  };

  useEffect(() => {
    if (!selectedLeave && !selectedDate) return undefined;
    const handleKeyDown = (event) => {
      if (event.key !== "Escape" || actionLoading) return;
      if (selectedLeave) {
        setSelectedLeave(null);
        setDecision("");
        setActionError("");
      } else {
        setSelectedDate("");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedLeave, selectedDate, actionLoading]);

  const submitAction = async () => {
    if (!selectedLeave || !decision || actionLoading) return;
    setActionLoading(true);
    setActionError("");
    try {
      if (decision === "Deleted") {
        await API.delete(`/leaves/${selectedLeave._id}`);
      } else if (decision === "Reverted") {
        await API.put(`/leaves/revert/${selectedLeave._id}`, {});
      } else {
        await API.put(`/leaves/status/${selectedLeave._id}`, { status: decision });
      }
      toast.success(`Leave request ${decision.toLowerCase()} successfully.`);
      setSelectedLeave(null);
      setDecision("");
      await fetchLeaves(false);
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || "The leave request could not be updated.");
    } finally {
      setActionLoading(false);
    }
  };

  const selectedDateLeaves = selectedDate ? leavesForDate(selectedDate) : [];
  const canRevert = user?.role === "Admin" || user?.role === "HR";
  const selfReview = selectedLeave?.employee?.email
    && user?.email
    && selectedLeave.employee.email.toLowerCase() === user.email.toLowerCase();
  const attachmentUrl = getAttachmentUrl(selectedLeave?.medicalDocument);

  return (
    <section className="leave-admin">
      <div className="leave-admin__heading">
        <div>
          <p className="leave-admin__eyebrow">Workforce overview</p>
          <h2>{activeView === "calendar" ? "Team calendar" : "Leave requests"}</h2>
          <p className="leave-admin__intro">
            {activeView === "calendar"
              ? "Approved leave and pending requests across the team."
              : "Review employee requests while keeping pending items easy to find."}
          </p>
        </div>
        <button
          className="leave-admin__refresh"
          type="button"
          onClick={() => fetchLeaves()}
          disabled={loading}
          aria-label="Refresh leave data"
        >
          <RefreshCw size={16} className={loading && hasLoaded ? "is-spinning" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="leave-admin__error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => fetchLeaves()}>Try again</button>
        </div>
      )}

      {!hasLoaded && loading ? (
        <div className="leave-admin__loading" role="status" aria-label="Loading leave data">
          <span /><span /><span /><span />
        </div>
      ) : error && !hasLoaded ? (
        <div className="leave-admin__empty panel">
          <FileText size={24} aria-hidden="true" />
          <strong>Leave data is unavailable</strong>
          <span>Retry to load requests and team calendar information.</span>
        </div>
      ) : (
        <>
          <LeaveSummary leaves={leaves} />
          {activeView === "calendar" ? (
            <section className="leave-admin__calendar panel" aria-label="Team leave calendar">
              <div className="leave-admin__calendar-heading">
                <div className="leave-admin__calendar-nav">
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() => setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <h3>{getMonthLabel(calendarMonth)}</h3>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() => setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
                <button
                  className="leave-admin__today"
                  type="button"
                  onClick={() => {
                    const today = new Date();
                    setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                  }}
                >
                  Today
                </button>
              </div>
              <div className="leave-admin__legend" aria-label="Calendar status legend">
                <span><i data-status="Approved" />Approved leave</span>
                <span><i data-status="Pending" />Pending request</span>
                <span><i data-status="Cover" />Weekend cover</span>
              </div>
              <div className="leave-admin__calendar-scroll">
                <div className="leave-admin__calendar-grid" role="grid" aria-label={`${getMonthLabel(calendarMonth)} leave dates`}>
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                    <div className="leave-admin__weekday" role="columnheader" key={day}>{day}</div>
                  ))}
                  {getCalendarDays(calendarMonth).map((date) => {
                    const dateKey = localDateKey(date);
                    const dayLeaves = leavesForDate(dateKey);
                    const coverLeaves = coverForDate(dateKey);
                    const currentMonth = date.getMonth() === calendarMonth.getMonth();
                    const isToday = dateKey === localDateKey(new Date());
                    return (
                      <button
                        className="leave-admin__day"
                        data-outside-month={!currentMonth || undefined}
                        data-today={isToday || undefined}
                        type="button"
                        role="gridcell"
                        key={dateKey}
                        aria-label={`${formatDate(dateKey, { weekday: "long", month: "long", day: "numeric" })}: ${dayLeaves.length} leave ${dayLeaves.length === 1 ? "request" : "requests"}${coverLeaves.length ? `, ${coverLeaves.length} weekend cover dates` : ""}`}
                        onClick={() => setSelectedDate(dateKey)}
                      >
                        <span className="leave-admin__day-number">{date.getDate()}</span>
                        <span className="leave-admin__day-events">
                          {dayLeaves.slice(0, 2).map((leave) => (
                            <span className="leave-admin__day-event" data-status={leave.status} key={leave._id}>
                              <i />
                              <span>{getEmployeeName(leave)}</span>
                            </span>
                          ))}
                          {coverLeaves.length > 0 && (
                            <span className="leave-admin__day-cover">
                              {coverLeaves.length} cover
                            </span>
                          )}
                          {dayLeaves.length > 2 && (
                            <span className="leave-admin__day-more">+{dayLeaves.length - 2} more</span>
                          )}
                        </span>
                        {dayLeaves.length > 0 && <span className="leave-admin__mobile-count">{dayLeaves.length}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
              {selectedDate && (
                <div className="leave-admin__overlay" role="presentation" onMouseDown={(event) => {
                  if (event.target === event.currentTarget) setSelectedDate("");
                }}>
                  <section className="leave-admin__day-dialog" role="dialog" aria-modal="true" aria-labelledby="leave-day-title">
                    <div className="leave-admin__dialog-heading">
                      <div>
                        <span className="leave-admin__eyebrow">Team coverage</span>
                        <h3 id="leave-day-title">{formatDate(selectedDate, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</h3>
                      </div>
                      <button type="button" aria-label="Close day details" onClick={() => setSelectedDate("")}><X size={18} /></button>
                    </div>
                    {selectedDateLeaves.length === 0 && coverForDate(selectedDate).length === 0 ? (
                      <p className="leave-admin__empty-day">No approved leave or pending requests for this date.</p>
                    ) : (
                      <div className="leave-admin__day-list">
                        {selectedDateLeaves.map((leave) => (
                          <button
                            type="button"
                            className="leave-admin__day-item"
                            key={leave._id}
                            onClick={() => openReview(leave)}
                          >
                            <EmployeeAvatar employee={leave.employee} size="small" />
                            <span className="leave-admin__day-item-copy">
                              <strong>{getEmployeeName(leave)}</strong>
                              <small>{leave.leaveType} · {getCategory(leave)} · {getDuration(leave)}</small>
                            </span>
                            <LeaveStatus status={leave.status} />
                          </button>
                        ))}
                        {coverForDate(selectedDate).map((leave) => (
                          <button
                            type="button"
                            className="leave-admin__day-item leave-admin__day-item--cover"
                            key={`cover-${leave._id}`}
                            onClick={() => openReview(leave)}
                          >
                            <EmployeeAvatar employee={leave.employee} size="small" />
                            <span className="leave-admin__day-item-copy">
                              <strong>{getEmployeeName(leave)}</strong>
                              <small>Weekend cover · {leave.leaveType}</small>
                            </span>
                            <span className="leave-admin__cover-badge">Cover</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}
            </section>
          ) : (
            <section className="leave-admin__requests panel" aria-label="Employee leave requests">
              <div className="leave-admin__filters">
                <label className="leave-admin__search">
                  <Search size={16} aria-hidden="true" />
                  <span className="sr-only">Search name, employee ID, or email</span>
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                    placeholder="Search employee, ID, email"
                    aria-label="Search employee, ID, or email"
                  />
                </label>
                <label>
                  <span className="sr-only">Filter by department</span>
                  <select aria-label="Filter by department" value={department} onChange={(event) => { setDepartment(event.target.value); setPage(1); }}>
                    <option value="">All departments</option>
                    {departments.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Filter by leave type</span>
                  <select aria-label="Filter by leave type" value={leaveType} onChange={(event) => { setLeaveType(event.target.value); setPage(1); }}>
                    <option value="">All leave types</option>
                    {LEAVE_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Filter by status</span>
                  <select aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
                    <option value="">All statuses</option>
                    {STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label className="leave-admin__date-filter">
                  <span>From</span>
                  <input type="date" aria-label="Leave starts on or after" value={fromDate} onChange={(event) => { setFromDate(event.target.value); setPage(1); }} />
                </label>
                <label className="leave-admin__date-filter">
                  <span>To</span>
                  <input type="date" aria-label="Leave ends on or before" value={toDate} onChange={(event) => { setToDate(event.target.value); setPage(1); }} />
                </label>
                <button className="leave-admin__reset" type="button" onClick={resetFilters}>Clear filters</button>
              </div>

              <div className="leave-admin__result-count" aria-live="polite">
                {filteredLeaves.length} {filteredLeaves.length === 1 ? "request" : "requests"}
                {filteredLeaves.some((leave) => leave.status === "Pending") && <span> · Pending requests first</span>}
              </div>

              {loading && hasLoaded ? (
                <div className="leave-admin__inline-loading" role="status">Refreshing requests…</div>
              ) : visibleLeaves.length === 0 ? (
                <div className="leave-admin__empty">
                  <FileText size={24} aria-hidden="true" />
                  <strong>{leaves.length ? "No requests match these filters" : "No leave requests yet"}</strong>
                  <span>{leaves.length ? "Clear or adjust a filter to see more requests." : "New employee requests will appear here."}</span>
                </div>
              ) : (
                <>
                  <div className="leave-admin__table-scroll">
                    <table className="leave-admin__table">
                      <thead>
                        <tr>
                          <th>Employee</th>
                          <th>Department</th>
                          <th>Leave</th>
                          <th>Dates</th>
                          <th>Duration</th>
                          <th>Submitted</th>
                          <th>Status</th>
                          <th><span className="sr-only">Review</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleLeaves.map((leave) => (
                          <tr key={leave._id}>
                            <td>
                              <span className="leave-admin__employee">
                                <EmployeeAvatar employee={leave.employee} size="small" />
                                <span>
                                  <strong>{getEmployeeName(leave)}</strong>
                                  <small>{leave.employee?.employeeId || leave.employee?.email || "Employee ID unavailable"}</small>
                                </span>
                              </span>
                            </td>
                            <td>{leave.employee?.department || "—"}</td>
                            <td><strong>{leave.leaveType || "—"}</strong><small className="leave-admin__category">{getCategory(leave)}</small></td>
                            <td>{formatDate(leave.startDate)}{getDateKey(leave.endDate) !== getDateKey(leave.startDate) ? ` – ${formatDate(leave.endDate)}` : ""}</td>
                            <td>{getDuration(leave)}</td>
                            <td>{formatSubmittedAt(leave.createdAt)}</td>
                            <td><LeaveStatus status={leave.status} /></td>
                            <td><button className="leave-admin__review-button" type="button" onClick={() => openReview(leave)}>Review</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="leave-admin__mobile-list">
                    {visibleLeaves.map((leave) => (
                      <article className="leave-admin__request-card" key={leave._id}>
                        <div className="leave-admin__request-card-heading">
                          <span className="leave-admin__employee">
                            <EmployeeAvatar employee={leave.employee} size="small" />
                            <span>
                              <strong>{getEmployeeName(leave)}</strong>
                              <small>{leave.employee?.employeeId || "Employee ID unavailable"} · {leave.employee?.department || "Department unavailable"}</small>
                            </span>
                          </span>
                          <LeaveStatus status={leave.status} />
                        </div>
                        <div className="leave-admin__request-meta">
                          <span><strong>{leave.leaveType}</strong> · {getCategory(leave)}</span>
                          <span>{formatDate(leave.startDate)}{getDateKey(leave.endDate) !== getDateKey(leave.startDate) ? ` – ${formatDate(leave.endDate)}` : ""}</span>
                          <span>{getDuration(leave)} · Submitted {formatSubmittedAt(leave.createdAt)}</span>
                        </div>
                        <button className="leave-admin__review-button" type="button" onClick={() => openReview(leave)}>Review request</button>
                      </article>
                    ))}
                  </div>
                  <div className="leave-admin__pagination">
                    <span>Showing {Math.min((currentPage - 1) * PAGE_SIZE + 1, filteredLeaves.length)}–{Math.min(currentPage * PAGE_SIZE, filteredLeaves.length)} of {filteredLeaves.length}</span>
                    <div>
                      <button type="button" aria-label="Previous page" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={17} /></button>
                      <span>Page {currentPage} of {totalPages}</span>
                      <button type="button" aria-label="Next page" disabled={currentPage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}><ChevronRight size={17} /></button>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}
        </>
      )}

      {selectedLeave && (
        <div className="leave-admin__overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeReview();
        }}>
          <section className="leave-admin__review-dialog" role="dialog" aria-modal="true" aria-labelledby="leave-review-title">
            <div className="leave-admin__dialog-heading">
              <div>
                <span className="leave-admin__eyebrow">Request review</span>
                <h3 id="leave-review-title">Leave request details</h3>
              </div>
              <button type="button" aria-label="Close review dialog" disabled={actionLoading} onClick={closeReview}><X size={18} /></button>
            </div>
            <div className="leave-admin__review-content">
              <div className="leave-admin__review-employee">
                <EmployeeAvatar employee={selectedLeave.employee} size="large" />
                <div>
                  <strong>{getEmployeeName(selectedLeave)}</strong>
                  <span>{selectedLeave.employee?.employeeId || "Employee ID unavailable"}</span>
                  <span>{selectedLeave.employee?.department || "Department unavailable"}{selectedLeave.employee?.email ? ` · ${selectedLeave.employee.email}` : ""}</span>
                </div>
                <LeaveStatus status={selectedLeave.status} />
              </div>
              <dl className="leave-admin__review-facts">
                <div><dt>Leave type</dt><dd>{selectedLeave.leaveType || "—"}</dd></div>
                <div><dt>Classification</dt><dd>{getCategory(selectedLeave)}</dd></div>
                <div><dt>Dates</dt><dd>{formatDate(selectedLeave.startDate)}{getDateKey(selectedLeave.endDate) !== getDateKey(selectedLeave.startDate) ? ` – ${formatDate(selectedLeave.endDate)}` : ""}</dd></div>
                <div><dt>Duration</dt><dd>{getDuration(selectedLeave)}</dd></div>
                {selectedLeave.leaveCategory === "Short Leave" && (
                  <div><dt>Time</dt><dd>{selectedLeave.startTime || "—"} – {selectedLeave.endTime || "—"}</dd></div>
                )}
                {selectedLeave.leaveCategory === "Half Day" && (
                  <div><dt>Session</dt><dd>{selectedLeave.halfDaySession || "—"}</dd></div>
                )}
                <div><dt>Submitted</dt><dd>{formatSubmittedAt(selectedLeave.createdAt)}</dd></div>
              </dl>
              <div className="leave-admin__reason">
                <h4>Reason</h4>
                <p>{selectedLeave.reason || "No reason provided."}</p>
              </div>
              <div className="leave-admin__attachment">
                <div>
                  <FileText size={18} aria-hidden="true" />
                  <span><strong>Supporting attachment</strong><small>{selectedLeave.medicalDocument ? "Uploaded with this request" : "No attachment provided"}</small></span>
                </div>
                {attachmentUrl && (
                  <a href={attachmentUrl} target="_blank" rel="noreferrer">
                    View file <ExternalLink size={14} aria-hidden="true" />
                  </a>
                )}
              </div>
              {selectedLeave.status === "Pending" && selfReview && (
                <p className="leave-admin__self-review" role="status">You cannot approve or reject your own leave request.</p>
              )}
              {actionError && <p className="leave-admin__error" role="alert">{actionError}</p>}
              {decision ? (
                <div className="leave-admin__confirm">
                  <p>
                    {decision === "Deleted"
                      ? "Delete this leave request? This cannot be undone."
                      : decision === "Reverted"
                        ? "Return this reviewed request to Pending?"
                        : `${decision} this leave request?`}
                  </p>
                  <div>
                    <button type="button" className="leave-admin__secondary" disabled={actionLoading} onClick={() => setDecision("")}>Go back</button>
                    <button type="button" className={`leave-admin__confirm-action leave-admin__confirm-action--${decision.toLowerCase()}`} disabled={actionLoading} onClick={submitAction}>
                      {actionLoading ? "Saving…" : `Confirm ${decision === "Reverted" ? "revert" : decision.toLowerCase()}`}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="leave-admin__review-actions">
                  {selectedLeave.status === "Pending" && !selfReview && (
                    <>
                      <button className="leave-admin__approve" type="button" onClick={() => setDecision("Approved")}><Check size={16} />Approve</button>
                      <button className="leave-admin__reject" type="button" onClick={() => setDecision("Rejected")}><X size={16} />Reject</button>
                    </>
                  )}
                  {["Approved", "Rejected"].includes(selectedLeave.status) && canRevert && (
                    <button className="leave-admin__secondary" type="button" onClick={() => setDecision("Reverted")}><Undo2 size={16} />Return to Pending</button>
                  )}
                  <button className="leave-admin__delete" type="button" onClick={() => setDecision("Deleted")}><Trash2 size={16} />Delete request</button>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
