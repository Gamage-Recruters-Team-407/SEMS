import { useState, useEffect, useCallback, useMemo } from "react";
import { RefreshCw, Search, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { Badge } from "../employee/Portal";
import { getEmployeeInitials } from "../../utils/employeeProfileDisplay";
import API from "../../services/api";
import { usePresence } from "../../context/PresenceContext";
import { useAuth } from "../../context/AuthContext";
import { getBreakLabel } from "../../config/breakConfig";
import BreakCountdown from "../common/BreakCountdown";
import { getCompanyDateKey } from "../../utils/companyTime";

const AdminAttendanceTable = () => {
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate] = useState(getCompanyDateKey);
  const [attendance, setAttendance] = useState("");
  const [filter, setFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [error, setError] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(5);

  // Department viewers only see the snapshot returned by their authorized endpoint.
  const { presenceMap, wsStatus } = usePresence();
  const { user } = useAuth();
  const canViewLivePresence = user?.role === "Admin" || user?.role === "HR";

  const connected = wsStatus === "connected";
  const hasStatus = !canViewLivePresence || connected;

  // One local tick drives every break countdown on this screen.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const resetToFirstPage = useCallback(() => setCurrentPage(1), []);

  // ─── MERGE PRESENCE DATA INTO ATTENDANCE RECORDS ─────────────────────────
  // Presence key = employeeId (fallback: userId). Anyone not in presenceState()
  // is offline, even if the database still has an old "Online" value.
  // Sort On break -> Online -> Offline so active employees appear on page 1.
  const mergedRecords = useMemo(() => {
    const mapped = attendanceRecords.map((record) => {
      if (!canViewLivePresence) return record;
      if (!connected) return { ...record, onlineStatus: null, breakType: null, breakStartedAt: null };
      const presence =
        presenceMap.get(String(record.employeeId || '')) ||
        (record.userId && presenceMap.get(String(record.userId))) ||
        presenceMap.get(String(record._id || ''));

      if (!presence) {
        return {
          ...record,
          onlineStatus: 'Offline',
          breakType: null,
          breakStartedAt: null,
        };
      }

      const isOnBreak = presence.status === 'on_break';

      return {
        ...record,
        onlineStatus: isOnBreak ? getBreakLabel(presence.breakType) : 'Online',
        breakType: isOnBreak ? presence.breakType : null,
        breakStartedAt: isOnBreak ? presence.breakStartedAt : null,
      };
    });

    const rank = (r) => (r.breakType ? 0 : r.onlineStatus === 'Online' ? 1 : 2);
    return mapped.sort((a, b) => rank(a) - rank(b));
  }, [attendanceRecords, presenceMap, canViewLivePresence, connected]);

  // ─── FETCH ATTENDANCE RECORDS ────────────────────────────────────────────
  const fetchAttendanceRecords = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError(null);

    try {
      const response = await API.get(`/attendance/admin/summary?date=${selectedDate}`);

      // Extract data from response
      const data = response.data?.data || response.data || [];

      if (Array.isArray(data)) {
        setAttendanceRecords(data);
      } else {
        console.warn('Unexpected response format:', data);
        setAttendanceRecords([]);
        setError('Received invalid data format from server');
      }


    } catch (error) {
      console.error("Failed to fetch attendance records:", error);

      // Get error message from response
      const errorMessage = error.response?.data?.message ||
        error.message ||
        'Failed to load attendance data';

      setError(errorMessage);
      setAttendanceRecords([]);
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  // ─── EFFECT: FETCH ON MOUNT AND POLL ─────────────────────────────────────
  useEffect(() => {
    // Initial fetch
    const timerId = setTimeout(() => {
      fetchAttendanceRecords();
    }, 0);

    // Refresh every 180 seconds (3 minutes) while tab is visible, without flashing spinner.
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchAttendanceRecords(false);
      }
    }, 180000);

    return () => {
      clearTimeout(timerId);
      clearInterval(interval);
    };
  }, [fetchAttendanceRecords]);

  // ─── BREAK HELPERS ────────────────────────────────────────────────────────
  const connection = !canViewLivePresence ? "Department snapshot"
    : connected ? "Live updates"
      : wsStatus === "connecting" ? "Connecting"
        : wsStatus === "reconnecting" ? "Reconnecting"
          : wsStatus === "unavailable" ? "Live presence unavailable"
            : "Live presence unavailable";
  const presenceKey = row => row.breakType || ({
    Breakfast: "breakfast", Lunch: "lunch", Tea: "tea", "Tea Time": "tea", Online: "online",
  }[row.onlineStatus] || "offline");

  const filters = [
    ["all", "All"], ["online", "Online"], ["breakfast", "Breakfast"],
    ["lunch", "Lunch"], ["tea", "Tea time"], ["offline", "Offline"],
  ];
  const selected = hasStatus ? filter : "all";
  const term = searchTerm.trim().toLowerCase();
  const filtered = mergedRecords.filter(row => {
    if (selected !== "all" && presenceKey(row) !== selected) return false;
    if (attendance && row.status !== attendance) return false;
    return [row.employeeName || row.name, row.employeeId, row.department]
      .some(value => String(value || "").toLowerCase().includes(term));
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const page = Math.min(currentPage, totalPages);
  const start = (page - 1) * rowsPerPage;
  const rows = filtered.slice(start, start + rowsPerPage);
  const statuses = [...new Set(mergedRecords.map(row => row.status).filter(Boolean))].sort();
  const pages = [
    ["First page", ChevronsLeft, 1, page === 1],
    ["Previous page", ChevronLeft, page - 1, page === 1],
    ["Next page", ChevronRight, page + 1, page === totalPages],
    ["Last page", ChevronsRight, totalPages, page === totalPages],
  ];

  return (
    <section className="ep-panel admin-team" aria-busy={loading}>
      <div className="ep-row">
        <h2>{canViewLivePresence ? "Workforce overview" : "Department attendance"}</h2>
        <div className="ep-tools">
          <span className="admin-connection" role="status"
            data-state={canViewLivePresence ? wsStatus : "snapshot"}>{connection}</span>
          <button className="ep-btn" aria-label="Refresh attendance" title="Refresh attendance"
            onClick={() => fetchAttendanceRecords()} disabled={loading}>
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      <div className="admin-filter-bar" role="group" aria-label="Filter by presence">
        {filters.map(([key, label]) => {
          const available = key === "all" || hasStatus;
          const count = key === "all" ? mergedRecords.length
            : mergedRecords.filter(row => presenceKey(row) === key).length;
          return (
            <button key={key} type="button" aria-pressed={selected === key}
              disabled={!available} onClick={() => { setFilter(key); resetToFirstPage(); }}>
              {label} <span>{available && !error && (!loading || count) ? count : "—"}</span>
            </button>
          );
        })}
      </div>
      <div className="admin-search">
        <label>
          <Search size={16} aria-hidden="true" />
          <input className="ep-field" type="search" placeholder="Search name, ID or department"
            aria-label="Search name, ID or department" value={searchTerm}
            onChange={event => { setSearchTerm(event.target.value); resetToFirstPage(); }} />
        </label>
        <select className="ep-field" value={attendance} aria-label="Filter daily attendance"
          onChange={event => { setAttendance(event.target.value); resetToFirstPage(); }}>
          <option value="">All attendance</option>
          {statuses.map(status => <option key={status}>{status}</option>)}
        </select>
      </div>

      {error ? <p className="ep-empty" role="alert">{error}</p> : !rows.length ? (
        <div className="ep-empty">
          {loading ? "Loading attendance…" : mergedRecords.length ? "No matching employees" : "No attendance records for today"}
          {!loading && (term || attendance || selected !== "all") && (
            <button className="ep-btn" onClick={() => {
              setSearchTerm(""); setAttendance(""); setFilter("all"); resetToFirstPage();
            }}>Clear filters</button>
          )}
        </div>
      ) : (
        <>
          <div className="admin-roster">
            <table aria-label="Today's attendance and workforce presence">
              <thead>
                <tr><th>Employee</th><th>Department</th><th>Attendance today</th>
                  <th>{canViewLivePresence ? "Live presence" : "Last status"}</th></tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const name = row.employeeName || row.name || "Unknown";
                  const status = row.breakType ? getBreakLabel(row.breakType) : row.onlineStatus || "Offline";
                  return (
                    <tr key={row._id || row.employeeId}>
                      <td>
                        <div className="admin-person">
                          <span aria-hidden="true">{getEmployeeInitials(name)}</span>
                          <div><strong>{name}</strong><small>{row.employeeId || "No ID"}</small></div>
                        </div>
                      </td>
                      <td>{row.department || "—"}</td>
                      <td data-label="Attendance today"><Badge status={row.status || "Absent"} /></td>
                      <td data-label={canViewLivePresence ? "Live presence" : "Last status"}>
                        {hasStatus ? (
                          <div className="admin-live" data-state={presenceKey(row)}>
                            <span>{status}</span>
                            {row.breakType && row.breakStartedAt && (
                              <BreakCountdown breakType={row.breakType} breakStartedAt={row.breakStartedAt} nowMs={nowMs} />
                            )}
                          </div>
                        ) : <span className="ep-sub">{connection}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="ep-row admin-pages">
            <label>Rows
              <select aria-label="Rows per page" className="ep-field" value={rowsPerPage}
                onChange={event => { setRowsPerPage(Number(event.target.value)); resetToFirstPage(); }}>
                {[5, 10, 25].map(size => <option key={size}>{size}</option>)}
              </select>
            </label>
            <span>{start + 1}–{start + rows.length} of {filtered.length}</span>
            <div className="ep-tools">
              {pages.map(([label, Icon, target, disabled]) => (
                <button key={label} type="button" title={label} aria-label={label} disabled={disabled}
                  className="ep-btn" onClick={() => setCurrentPage(target)}>
                  <Icon size={16} />
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
};

export default AdminAttendanceTable;
