import "../components/admin/Management.css";
import "./AdminAttendance.css";
import { getEmployeeInitials } from "../utils/employeeProfileDisplay";
import ManagementDialog from "../components/admin/ManagementDialog";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { getCompanyDateKey } from "../utils/companyTime";
import { usePresence } from "../context/PresenceContext";
import { getBreakLabel as getSharedBreakLabel } from "../config/breakConfig";
import BreakCountdown from "../components/common/BreakCountdown";
import API from "../services/api";
import { Badge, Empty, Stats } from "../components/employee/Portal";
import { CalendarDays, LogIn, LogOut, CalendarCheck } from "lucide-react";
import { addDays, format, parseISO, parse } from "date-fns";
import {
  AlertCircle,
  RefreshCw,
  Download,
  Search,
  Users, Clock3, PencilLine,
  Wifi,
  WifiOff,
  Coffee,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Loader2
} from "lucide-react";

const employeeName = row => row.employeeName || row.name ||
  `${row.firstName || ""} ${row.lastName || ""}`.trim();

const showDate = date => format(parseISO(date), "dd MMM yyyy");
const showTime = time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  ? format(parse(time, "HH:mm", new Date()), "h:mm a") : time || "—";

function breakDuration(record) {
  if (!record?.breakHistory?.length) return record?.takenBreaks?.length ? "—" : "0 min";
  let elapsed = 0;
  for (const { startedAt, endedAt } of record.breakHistory) {
    const duration = Date.parse(endedAt) - Date.parse(startedAt);
    if (!Number.isFinite(duration) || duration < 0) return "—";
    elapsed += duration;
  }
  return elapsed && elapsed < 60000 ? "< 1 min" : Math.floor(elapsed / 60000) + " min";
}

function PersonalAttendance({ today, history, loading, busy, error, onAction }) {
  const [date, setDate] = useState("");
  const rows = history.filter(row => !date || date === row.date);
  const checkedIn = today?.checkInTime;
  return (
    <div className="ep ep-stack">
      <div className="ep-row">
        <div><h2>Today’s attendance</h2><p className="ep-sub">{today?.date && showDate(today.date)}</p></div>
        {(!checkedIn || !today.checkOutTime) && (
          <button className="ep-btn primary" disabled={busy || loading}
            onClick={() => onAction(checkedIn ? "check-out" : "check-in")}>
            {checkedIn ? <LogOut size={17} /> : <LogIn size={17} />}
            {checkedIn ? "Check out" : "Check in"}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <Stats items={[
        [CalendarCheck, "Status", loading ? "Loading…" : <Badge status={today?.status} />],
        [LogIn, "Check-in", showTime(checkedIn)],
        [LogOut, "Check-out", showTime(today?.checkOutTime)],
        [Coffee, "Completed breaks", today ? breakDuration(today) : "—"],
      ]} />
      <section className="ep-panel">
        <div className="ep-row">
          <div><h2>Attendance history</h2><p className="ep-sub">Latest 100 records</p></div>
          <div className="ep-tools">
            <input type="date" aria-label="Filter history by date" className="ep-field"
              value={date} onChange={event => setDate(event.target.value)} />
            {date && <button className="ep-btn" onClick={() => setDate("")}>Clear</button>}
          </div>
        </div>
        {rows.length ? (
          <div className="ep-table">
            <table>
              <thead><tr>{["Date", "Status", "Check-in", "Check-out", "Completed breaks"].map(label => <th key={label}>{label}</th>)}</tr></thead>
              <tbody>{rows.map(row => (
                <tr key={row._id || row.date}>
                  <td>{showDate(row.date)}</td><td><Badge status={row.status} /></td>
                  <td>{showTime(row.checkInTime)}</td><td>{showTime(row.checkOutTime)}</td>
                  <td>{breakDuration(row)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty icon={CalendarDays}>{loading ? "Loading…" : date ? "No matching records" : "No attendance history"}</Empty>}
      </section>
    </div>
  );
}

const Attendance = () => {
  const { user } = useAuth();
  const { presenceMap, wsStatus } = usePresence();

  // ─── Shared & Admin States ──────────────────────────────────────────────────
  const [attendanceData, setAttendanceData] = useState([]);
  const [selectedDate, setSelectedDate] = useState(getCompanyDateKey);
  const [searchTerm, setSearchTerm] = useState("");
  const [adminLoading, setAdminLoading] = useState(true);
  const summaryRequest = useRef(null);
  const [correctionError, setCorrectionError] = useState("");
  const [error, setError] = useState(null);
  const [selfLoading, setSelfLoading] = useState(false);
  const [selfError, setSelfError] = useState(null);
  const [selfAttendance, setSelfAttendance] = useState(null);
  const [attendanceHistory, setAttendanceHistory] = useState([]);
  const [selfActionLoading, setSelfActionLoading] = useState(false);
  const [correctionDraft, setCorrectionDraft] = useState(null);
  const [correctionSaving, setCorrectionSaving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Pagination States
  const [requestedPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  const [statusFilter, setStatusFilter] = useState("");
  const filteredRecords = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query && !statusFilter) return attendanceData;
    return attendanceData.filter((item) => {
      const fullName = employeeName(item).toLowerCase();
      return (!statusFilter || (item.status || "Absent") === statusFilter) &&
        [fullName, item.employeeId, item.department].some(value => String(value ?? "").toLowerCase().includes(query));
    });
  }, [attendanceData, searchTerm, statusFilter]);

  const totalPages = Math.ceil(filteredRecords.length / rowsPerPage);
  const currentPage = Math.min(requestedPage, totalPages || 1);
  const paginatedRecords = filteredRecords.slice(
    (currentPage - 1) * rowsPerPage,
    currentPage * rowsPerPage
  );

  const isAdminOrHR = user?.role === "Admin" || user?.role === "HR";
  const isManager = user?.role === "Manager";
  const isEmployee = user?.role === "Employee";
  const canViewDepartmentSummary = isAdminOrHR || isManager;

  // ─── FETCH: Organization or department attendance ────────────────────────────
  const fetchAdminData = useCallback(async () => {
    if (!canViewDepartmentSummary) return;
    summaryRequest.current?.abort();
    const request = new AbortController();
    summaryRequest.current = request;
    setAdminLoading(true);
    setError(null);

    try {
      const attRes = await API.get(`/attendance/admin/summary?date=${selectedDate}`, { signal: request.signal });
      if (request.signal.aborted) return;
      const records = attRes.data?.data || attRes.data || [];
      setAttendanceData(Array.isArray(records) ? records : []);
    } catch (err) {
      if (request.signal.aborted) return;
      setError(err.response?.data?.message || "Failed to load attendance data");
      setAttendanceData([]);
    } finally {
      if (!request.signal.aborted) setAdminLoading(false);
    }
  }, [selectedDate, canViewDepartmentSummary]);

  useEffect(() => {
    const timerId = setTimeout(fetchAdminData, 0);
    return () => { clearTimeout(timerId); summaryRequest.current?.abort(); };
  }, [fetchAdminData]);

  const fetchSelfAttendance = useCallback(async () => {
    if (!isEmployee && !isManager) return;
    setSelfLoading(true);
    setSelfError(null);
    try {
      const [todayResponse, historyResponse] = await Promise.all([
        API.get("/attendance/today"),
        API.get(isEmployee ? "/attendance/my-history?limit=100" : "/attendance/my-history"),
      ]);
      setSelfAttendance(todayResponse.data?.data || todayResponse.data || null);
      const history = historyResponse.data?.data || historyResponse.data || [];
      setAttendanceHistory(Array.isArray(history) ? history : []);
    } catch (err) {
      setSelfError(err.response?.data?.message || "Failed to load your attendance");
      setSelfAttendance(null);
      setAttendanceHistory([]);
    } finally {
      setSelfLoading(false);
    }
  }, [isEmployee, isManager]);

  useEffect(() => {
    const timerId = setTimeout(fetchSelfAttendance, 0);
    return () => clearTimeout(timerId);
  }, [fetchSelfAttendance]);

  const handleSelfAttendanceAction = async (action) => {
    setSelfActionLoading(true);
    setSelfError(null);
    try {
      await API.post(`/attendance/${action}`, {});
      await fetchSelfAttendance();
    } catch (err) {
      setSelfError(err.response?.data?.message || "Attendance action failed");
    } finally {
      setSelfActionLoading(false);
    }
  };

  const handleCorrectionSubmit = async (event) => {
    event.preventDefault();
    if (!correctionDraft || correctionSaving || !isAdminOrHR) return;
    const times = [correctionDraft.checkInTime, correctionDraft.checkOutTime];
    if (times.some(time => time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) {
      setCorrectionError("Enter a valid hour and minute or leave the time blank.");
      return;
    }
    setCorrectionSaving(true);
    setCorrectionError("");
    try {
      await API.patch(`/attendance/admin/records/${correctionDraft.id}`, {
        checkInTime: correctionDraft.checkInTime || null,
        checkOutTime: correctionDraft.checkOutTime || null,
        status: correctionDraft.status,
      });
      setCorrectionDraft(null);
      await fetchAdminData();
    } catch (err) {
      setCorrectionError(err.response?.data?.message || "Failed to correct attendance record");
    } finally {
      setCorrectionSaving(false);
    }
  };

  // Today's online/break columns come from Supabase Presence. Historical dates
  // keep showing the database snapshot, because presence only exists right now.
  const isLiveDate = isAdminOrHR && selectedDate === getCompanyDateKey();

  useEffect(() => {
    if (!isLiveDate) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isLiveDate]);

  const liveUnavailable = isLiveDate && wsStatus !== "connected";
  const getEmployeePresence = (record) =>
    presenceMap.get(String(record.employeeId || "")) ||
    presenceMap.get(String(record.userId || "")) ||
    presenceMap.get(String(record.employeeMongoId || record._id || ""));

  // Both the table and the export use the same live or recorded source.
  const presenceFor = record => {
    const presence = isLiveDate && !liveUnavailable ? getEmployeePresence(record) : null;
    const liveBreak = presence?.status === "on_break" ? presence : null;
    const onlineStatus = liveUnavailable ? "Unavailable" : isLiveDate
      ? (liveBreak ? getSharedBreakLabel(liveBreak.breakType) : presence ? "Online" : "Offline")
      : record.onlineStatus || "Unavailable";
    const type = isLiveDate ? liveBreak?.breakType : record.breakType;
    const breakLabel = type ? getSharedBreakLabel(type)
      : ["Breakfast", "Lunch", "Tea Time", "Tea"].includes(onlineStatus) ? onlineStatus : "—";
    return { onlineStatus, breakLabel, liveBreak };
  };

  // ─── EXPORT CSV ──────────────────────────────────────────────────────────
  const handleExportCSV = () => {
    if (filteredRecords.length === 0) return;

    const headers = ["Employee ID", "Employee Name", "Department", "Status", "Check In", "Check Out", "Online Status", "Break"];

    const rows = filteredRecords.map((record) => {
      const empStatus = record?.status || "Absent";
      const checkIn = record?.checkInTime || "—";
      const checkOut = record?.checkOutTime || "—";
      const { onlineStatus, breakLabel } = presenceFor(record);
      const fullName = employeeName(record);
      const department = record.department || "—";

      return [
        record.employeeId,
        fullName,
        department,
        empStatus,
        checkIn,
        checkOut,
        onlineStatus,
        breakLabel
      ].map(val => `"${String(val).replace(/"/g, '""')}"`);
    });

    const csvContent = [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Attendance_Sheet_${selectedDate}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderOwnAttendance = () => (
    <section className="mb-8 rounded-2xl border border-indigo-100 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-gray-800">My attendance today</h2>
          <p className="mt-1 text-sm text-gray-500">
            {selfAttendance?.date || format(new Date(), "yyyy-MM-dd")}
            {" · "}
            {selfLoading ? "Loading…" : selfAttendance?.status || "Not Marked"}
            {selfAttendance?.checkInTime ? ` · In ${selfAttendance.checkInTime}` : ""}
            {selfAttendance?.checkOutTime ? ` · Out ${selfAttendance.checkOutTime}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          {!selfAttendance?.checkInTime && (
            <button
              type="button"
              onClick={() => handleSelfAttendanceAction("check-in")}
              disabled={selfActionLoading || selfLoading}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Check in
            </button>
          )}
          {selfAttendance?.checkInTime && !selfAttendance?.checkOutTime && (
            <button
              type="button"
              onClick={() => handleSelfAttendanceAction("check-out")}
              disabled={selfActionLoading || selfLoading}
              className="rounded-lg bg-gray-700 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
            >
              Check out
            </button>
          )}
        </div>
      </div>
      {selfError && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{selfError}</p>
      )}
    </section>
  );

  // ─── EMPLOYEE SELF-SERVICE VIEW ─────────────────────────────────────────────
  if (isEmployee) {
    return <PersonalAttendance today={selfAttendance} history={attendanceHistory}
      loading={selfLoading} busy={selfActionLoading} error={selfError} onAction={handleSelfAttendanceAction} />;
  }

  // ─── ADMIN / HR / MANAGER VIEW ──────────────────────────────────────────────
  if (!canViewDepartmentSummary) {
    return null;
  }

  const changeDate = date => {
    if (!date) return;
    setCurrentPage(1);
    setStatusFilter("");
    if (date === selectedDate) return fetchAdminData();
    setAdminLoading(true);
    setSelectedDate(date);
  };

  const start = (currentPage - 1) * rowsPerPage;
  const counts = [
    ["Employees listed", attendanceData.length, Users],
    ["Checked in", attendanceData.filter(row => row.checkInTime).length, LogIn],
    ["Checked out", attendanceData.filter(row => row.checkOutTime).length, LogOut],
    ["Late arrivals", attendanceData.filter(row => row.status === "Late").length, Clock3],
  ];
  const presenceTitle = isLiveDate ? "Live presence" : "Snapshot";
  const statusOptions = [...new Set(attendanceData.map(row => row.status || "Absent"))].sort();
  if (statusFilter && !statusOptions.includes(statusFilter)) statusOptions.push(statusFilter);
  const buttons = [
    ["First page", ChevronsLeft, 1, currentPage === 1],
    ["Previous page", ChevronLeft, currentPage - 1, currentPage === 1],
    ["Next page", ChevronRight, currentPage + 1, currentPage >= totalPages],
    ["Last page", ChevronsRight, totalPages, currentPage >= totalPages],
  ];

  return (
    <div className="am att-sheet">
      {isManager && renderOwnAttendance()}
      <div className="at-heading">
        <div>
          <h1>{isManager ? "Department attendance" : "Attendance sheet"}</h1>
          <span className="at-source" role="status" data-live={isLiveDate && !liveUnavailable}>
            {isLiveDate ? liveUnavailable ? <WifiOff size={14}/> : <Wifi size={14}/> : <CalendarDays size={14}/>}
            {!isLiveDate ? "Recorded snapshot" : !liveUnavailable ? "Live updates" :
              wsStatus === "reconnecting" ? "Reconnecting…" : "Live presence unavailable"}
          </span>
        </div>
        <div className="at-controls">
          <div className="at-date">
            <button aria-label="Previous day" onClick={() => changeDate(format(addDays(parseISO(selectedDate), -1), "yyyy-MM-dd"))}>
              <ChevronLeft size={16}/>
            </button>
            <input type="date" required aria-label="Attendance date" value={selectedDate}
              onChange={event => changeDate(event.target.value)} />
            <button aria-label="Next day" onClick={() => changeDate(format(addDays(parseISO(selectedDate), 1), "yyyy-MM-dd"))}>
              <ChevronRight size={16}/>
            </button>
          </div>
          <button onClick={() => changeDate(format(new Date(), "yyyy-MM-dd"))}>Today</button>
          <button title="Refresh attendance" aria-label="Refresh attendance" disabled={adminLoading}
            onClick={fetchAdminData}><RefreshCw size={16} className={adminLoading ? "animate-spin" : ""}/></button>
          <button className="at-primary" onClick={handleExportCSV}
            disabled={adminLoading || !!error || !filteredRecords.length} title="Export all filtered records">
            <Download size={16}/> Export CSV
          </button>
        </div>
      </div>
      <div className="at-metrics">
        {counts.map(([label, count, Icon]) => (
          <div key={label}>
            <span><Icon size={19}/></span>
            <div>{label}<strong>{adminLoading || error ? "—" : count}</strong></div>
          </div>
        ))}
      </div>
      <section className="at-panel" aria-label="Attendance records" aria-busy={adminLoading}>
        <div className="at-toolbar">
          <div className="at-search">
            <Search size={16}/>
            <input type="search" aria-label="Search attendance" placeholder="Search name, ID or department"
              value={searchTerm} onChange={event => { setSearchTerm(event.target.value); setCurrentPage(1); }} />
          </div>
          <div className="at-tabs" role="group" aria-label="Attendance status filter">
            {["", ...statusOptions].map(status => (
              <button key={status} aria-pressed={statusFilter === status}
                onClick={() => { setStatusFilter(status); setCurrentPage(1); }}>
                {status || "All"}
              </button>
            ))}
          </div>
        </div>
        {adminLoading ? <p role="status" className="at-message"><Loader2 size={18} className="animate-spin"/> Loading attendance…</p>
          : error ? <p role="alert" className="at-message text-red-700"><AlertCircle size={17}/>{error}</p>
          : !filteredRecords.length ? (
            <div className="at-message" role="status">
              {attendanceData.length ? "No matching employees" : "No employee records found"}
              {(searchTerm || statusFilter) && <button onClick={() => { setSearchTerm(""); setStatusFilter(""); setCurrentPage(1); }}>Clear filters</button>}
            </div>
          ) : (
          <>
            <table className="at-table" aria-label={`Attendance for ${showDate(selectedDate)}`}>
              <thead><tr>
                <th scope="col">Employee</th><th scope="col">Department</th><th scope="col">Attendance</th>
                <th scope="col">Check-in</th><th scope="col">Check-out</th>
                <th scope="col">{presenceTitle}</th><th scope="col">Break</th>
                {isAdminOrHR && <th scope="col">Correction</th>}
              </tr></thead>
              <tbody>
                {paginatedRecords.map(record => {
                  const name = employeeName(record);
                  const status = record.status || "Absent";
                  const { onlineStatus, breakLabel, liveBreak } = presenceFor(record);
                  const presence = onlineStatus === "Unavailable" ? onlineStatus :
                    breakLabel !== "—" ? "On break" : onlineStatus;
                  const PresenceIcon = { Online: Wifi, Offline: WifiOff, "On break": Coffee }[presence];
                  return (
                    <tr key={record.employeeMongoId || record._id || record.employeeId}>
                      <td className="at-person">
                        <div><span aria-hidden="true">{getEmployeeInitials(name)}</span>
                          <div><strong>{name || "—"}</strong><small>{record.employeeId || "—"}</small></div>
                        </div>
                      </td>
                      <td className="at-dept">{record.department || "—"}</td>
                      <td className="at-status"><span data-value={status}>{status}</span></td>
                      <td data-label="Check-in">{showTime(record.checkInTime)}</td>
                      <td data-label="Check-out">{showTime(record.checkOutTime)}</td>
                      <td data-label={presenceTitle}><span className="at-presence" data-value={presence}>
                        {PresenceIcon && <PresenceIcon size={14}/>}{presence}
                      </span></td>
                      <td data-label="Break">{breakLabel}
                        {liveBreak?.breakStartedAt && <div><BreakCountdown breakType={liveBreak.breakType}
                          breakStartedAt={liveBreak.breakStartedAt} nowMs={nowMs}/></div>}
                      </td>
                      {isAdminOrHR && <td className="at-correction">
                        {/^[a-f\d]{24}$/i.test(String(record._id || "")) ? (
                          <button aria-label={`Correct attendance for ${name}`} onClick={() => {
                            setCorrectionError("");
                            setCorrectionDraft({ id: record._id, employeeName: name, employeeId: record.employeeId,
                              checkInTime: record.checkInTime || "", checkOutTime: record.checkOutTime || "", status });
                          }}><PencilLine size={14}/>Correct</button>
                        ) : <span title="No record to correct" aria-label="No record to correct">—</span>}
                      </td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="at-pages">
              <label>Rows <select aria-label="Rows per page" value={rowsPerPage}
                onChange={event => { setRowsPerPage(Number(event.target.value)); setCurrentPage(1); }}>
                {[5,10,25,50].map(size => <option key={size}>{size}</option>)}
              </select></label>
              <span aria-live="polite">{start + 1}–{start + paginatedRecords.length} of {filteredRecords.length}</span>
              <div>{buttons.map(([label, Icon, page, disabled]) => (
                <button key={label} title={label} aria-label={label} disabled={disabled}
                  onClick={() => setCurrentPage(page)}><Icon size={16}/></button>
              ))}</div>
            </div>
          </>
        )}
      </section>

      {correctionDraft && (
        <ManagementDialog title="Correct attendance" busy={correctionSaving} onClose={() => setCorrectionDraft(null)}>
          <form onSubmit={handleCorrectionSubmit}>
            <div className="at-summary">
              <strong>{correctionDraft.employeeName}</strong>
              <span>{correctionDraft.employeeId} · {showDate(selectedDate)}</span>
            </div>
            <div className="at-times">
              {["checkInTime", "checkOutTime"].map(key => (
                <label key={key}>{key === "checkInTime" ? "Check in" : "Check out"}
                  <input type="time" value={correctionDraft[key]} disabled={correctionSaving}
                    onChange={event => {
                      setCorrectionError("");
                      setCorrectionDraft({ ...correctionDraft, [key]: event.target.value });
                    }}/>
                </label>
              ))}
            </div>
            <label>Attendance status
              <select value={correctionDraft.status} disabled={correctionSaving} onChange={event => {
                setCorrectionError("");
                setCorrectionDraft({ ...correctionDraft, status: event.target.value });
              }}>
                {["Present", "Absent", "Late", "Half-Day", "Not Marked"].map(status => <option key={status}>{status}</option>)}
              </select>
            </label>
            {correctionError && <p className="at-error" role="alert">{correctionError}</p>}
            <div className="am-actions">
              <button type="button" disabled={correctionSaving} onClick={() => setCorrectionDraft(null)}>Cancel</button>
              <button type="submit" className="at-primary" disabled={correctionSaving}>
                {correctionSaving ? "Saving…" : "Save correction"}
              </button>
            </div>
          </form>
        </ManagementDialog>
      )}
    </div>
  );
};

export default Attendance;
