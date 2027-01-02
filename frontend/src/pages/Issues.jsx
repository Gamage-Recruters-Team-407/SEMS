import "../components/admin/Management.css";
import "./TaskManagement.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  FileText,
  Filter,
  RefreshCw,
  Search,
  ShieldAlert,
  UserRound,
  X,
} from "lucide-react";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";

const ISSUE_STATUSES = ["Pending", "In Review", "Resolved", "Closed"];
const ISSUE_PRIORITIES = ["Low", "Medium", "High"];

const dateLabel = (date) => {
  if (!date) return "Not recorded";
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? "Not recorded"
    : new Intl.DateTimeFormat("en-LK", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(parsed);
};

const Issues = () => {
  const { user } = useAuth();
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState({ status: "", priority: "", category: "" });
  const [reviewDraft, setReviewDraft] = useState({
    status: "Pending",
    priority: "Medium",
    reviewNote: "",
  });
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const canReview = ["HR", "Admin"].includes(user?.role);

  const fetchIssues = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await API.get("/issues");
      setIssues(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message
          || requestError.message
          || "Could not load issue reports."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canReview) return undefined;
    const timer = setTimeout(() => void fetchIssues(), 0);
    return () => clearTimeout(timer);
  }, [canReview, fetchIssues]);

  const categories = useMemo(
    () => [...new Set(issues.map((issue) => issue.category).filter(Boolean))].sort(),
    [issues]
  );

  const counts = useMemo(() => ({
    total: issues.length,
    pending: issues.filter((issue) => issue.status === "Pending").length,
    inReview: issues.filter((issue) => issue.status === "In Review").length,
    resolved: issues.filter((issue) => issue.status === "Resolved").length,
    closed: issues.filter((issue) => issue.status === "Closed").length,
  }), [issues]);

  const visibleIssues = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return issues.filter((issue) => {
      const reporter = issue.reportedBy || {};
      const searchText = [
        issue.title,
        issue.description,
        issue.reporterName,
        issue.reporterRole,
        reporter.name,
        reporter.email,
        issue.category,
      ].join(" ").toLowerCase();
      return (
        (!normalizedQuery || searchText.includes(normalizedQuery))
        && (!filters.status || issue.status === filters.status)
        && (!filters.priority || issue.priority === filters.priority)
        && (!filters.category || issue.category === filters.category)
      );
    });
  }, [issues, query, filters]);

  const openReview = (issue) => {
    setError("");
    setSelectedIssue(issue);
    setReviewDraft({
      status: issue.status || "Pending",
      priority: issue.priority || "Medium",
      reviewNote: issue.reviewNote || "",
    });
  };

  const handleReview = async (event) => {
    event.preventDefault();
    if (!selectedIssue || saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/issues/${selectedIssue._id}/status`, reviewDraft);
      const updatedIssue = data?.issue;
      if (!updatedIssue) throw new Error("The server did not return the updated issue.");
      setIssues((current) => current.map((issue) =>
        issue._id === updatedIssue._id ? updatedIssue : issue
      ));
      setSelectedIssue(null);
      setNotice("Issue review saved.");
    } catch (requestError) {
      setError(
        requestError.response?.data?.message
          || requestError.message
          || "Could not update this issue."
      );
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const clearFilters = () => {
    setQuery("");
    setFilters({ status: "", priority: "", category: "" });
  };

  if (!canReview) {
    return (
      <div className="am task-workspace">
        <div className="tw-alert" role="alert">
          <ShieldAlert size={18} />
          <div>
            <strong>Access denied</strong>
            <p>Only HR and Admin users can access issue management.</p>
          </div>
        </div>
      </div>
    );
  }

  const hasFilters = query.trim() || Object.values(filters).some(Boolean);

  return (
    <div className="am task-workspace am-issues">
      <header className="tw-header">
        <div>
          <h1>Issues management</h1>
          <p>Review employee-reported issues and record resolution updates.</p>
        </div>
        <button type="button" className="tw-button" onClick={fetchIssues} disabled={loading}>
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </header>

      <div className="tw-overview issue-overview" aria-label="Issue summary">
        {[
          ["Total issues", counts.total],
          ["Pending", counts.pending],
          ["In review", counts.inReview],
          ["Resolved", counts.resolved],
          ["Closed", counts.closed],
        ].map(([label, value]) => (
          <div className="tw-stat" key={label}>
            <span className="tw-stat-label">{label}</span>
            <strong className="tw-stat-value">{value}</strong>
          </div>
        ))}
      </div>

      <div className="tw-toolbar issue-toolbar" aria-label="Issue filters">
        <label className="tw-search">
          <Search size={15} />
          <input type="search" aria-label="Search issues"
            placeholder="Search title, reporter, category…" value={query}
            onChange={(event) => setQuery(event.target.value)} />
        </label>
        <select aria-label="Filter issues by status" value={filters.status}
          onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}>
          <option value="">All statuses</option>
          {ISSUE_STATUSES.map((status) => <option key={status}>{status}</option>)}
        </select>
        <select aria-label="Filter issues by priority" value={filters.priority}
          onChange={(event) => setFilters((current) => ({ ...current, priority: event.target.value }))}>
          <option value="">All priorities</option>
          {ISSUE_PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}
        </select>
        <select aria-label="Filter issues by category" value={filters.category}
          onChange={(event) => setFilters((current) => ({ ...current, category: event.target.value }))}>
          <option value="">All categories</option>
          {categories.map((category) => <option key={category}>{category}</option>)}
        </select>
        <div className="tw-toolbar-actions">
          {hasFilters && (
            <button type="button" className="tw-button" onClick={clearFilters}>
              <X size={14} /> Clear filters
            </button>
          )}
        </div>
      </div>

      {error && !selectedIssue && (
        <div className="tw-alert" role="alert">
          <AlertCircle size={16} /> {error}
          <button type="button" className="tw-button" onClick={fetchIssues}>Retry</button>
        </div>
      )}
      {notice && <div className="tw-notice" role="status">{notice}</div>}

      {loading ? (
        <div className="tw-empty" aria-live="polite">
          <RefreshCw size={22} className="animate-spin" />
          <strong>Loading issues</strong>
          <span>Fetching issue reports.</span>
        </div>
      ) : visibleIssues.length === 0 ? (
        <div className="tw-empty">
          <Filter size={22} />
          <strong>{issues.length ? "No matching issues" : "No issues reported"}</strong>
          <span>{issues.length ? "Change or clear the filters." : "New employee reports will appear here."}</span>
          {hasFilters && <button type="button" className="tw-button" onClick={clearFilters}>Clear filters</button>}
        </div>
      ) : (
        <div className="issue-list">
          {visibleIssues.map((issue) => {
            const reporter = issue.reportedBy || {};
            const reporterName = issue.reporterName || reporter.name || "Unknown reporter";
            return (
              <article className="issue-item" key={issue._id}>
                <div className="issue-item-main">
                  <div className="issue-item-title">
                    <div>
                      <h2>{issue.title}</h2>
                      <p>{issue.description}</p>
                    </div>
                    <span className={`issue-status status-${(issue.status || "Pending").toLowerCase().replace(/\s+/g, "-")}`}>
                      {issue.status || "Pending"}
                    </span>
                  </div>
                  <div className="issue-meta">
                    <span><UserRound size={13} /> {reporterName}</span>
                    <span>{issue.reporterRole || reporter.role || "Employee"}</span>
                    <span><CalendarDays size={13} /> {dateLabel(issue.createdAt)}</span>
                    <span className={`issue-priority priority-${(issue.priority || "").toLowerCase()}`}>
                      {issue.priority || "Priority not set"}
                    </span>
                    <span>{issue.category || "Uncategorized"}</span>
                  </div>
                  {issue.reviewNote && (
                    <div className="issue-resolution">
                      <strong>Resolution note</strong>
                      <p>{issue.reviewNote}</p>
                    </div>
                  )}
                </div>
                <div className="issue-actions">
                  {issue.attachment && (
                    <a href={issue.attachment} target="_blank" rel="noopener noreferrer"
                      className="tw-button" aria-label={`Open attachment for ${issue.title}`}>
                      <FileText size={14} /> Attachment <ArrowUpRight size={13} />
                    </a>
                  )}
                  <button type="button" className="tw-button tw-button-primary"
                    onClick={() => openReview(issue)}>
                    <CheckCircle2 size={14} /> Review
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selectedIssue && (
        <IssueReviewDialog
          key={selectedIssue._id}
          issue={selectedIssue}
          draft={reviewDraft}
          saving={saving}
          error={error}
          onChange={setReviewDraft}
          onClose={() => {
            if (!saving) {
              setSelectedIssue(null);
              setError("");
            }
          }}
          onSubmit={handleReview}
        />
      )}
    </div>
  );
};

const IssueReviewDialog = ({ issue, draft, saving, error, onChange, onClose, onSubmit }) => {
  const dialogRef = useRef(null);
  const reporter = issue.reportedBy || {};

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  return (
    <dialog ref={dialogRef} className="tw-review-dialog" aria-labelledby="issue-review-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="tw-dialog-header">
        <div>
          <h2 id="issue-review-title">Review issue</h2>
          <p>{issue.title}</p>
        </div>
        <button type="button" className="tw-dialog-close" aria-label="Close issue review" onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      <form onSubmit={onSubmit}>
        <div className="tw-dialog-body">
          {error && <div className="tw-alert" role="alert">{error}</div>}
          <div className="tw-detail-grid">
            <div className="tw-detail-field">
              <span>Reporter</span>
              <strong>{issue.reporterName || reporter.name || "Unknown reporter"}</strong>
              <p>{issue.reporterRole || reporter.role || "Employee"}</p>
            </div>
            <div className="tw-detail-field">
              <span>Reported</span>
              <strong>{dateLabel(issue.createdAt)}</strong>
            </div>
            <div className="tw-detail-field">
              <span>Category</span>
              <strong>{issue.category || "Uncategorized"}</strong>
            </div>
            <div className="tw-detail-field">
              <span>Current priority</span>
              <strong>{issue.priority || "Not set"}</strong>
            </div>
          </div>
          <section className="tw-detail-section">
            <h3>Description</h3>
            <div className="tw-detail-field"><p>{issue.description}</p></div>
          </section>
          {issue.reviewNote && (
            <section className="tw-detail-section">
              <h3>Existing resolution details</h3>
              <div className="tw-detail-field"><p>{issue.reviewNote}</p></div>
            </section>
          )}
          {issue.attachment && (
            <a className="tw-button" href={issue.attachment} target="_blank" rel="noopener noreferrer">
              <FileText size={14} /> Open attachment
            </a>
          )}
          <label className="tw-field">
            Status
            <select value={draft.status} onChange={(event) => onChange((current) => ({
              ...current,
              status: event.target.value,
            }))}>
              {ISSUE_STATUSES.map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
          <label className="tw-field">
            Priority
            <select value={draft.priority} onChange={(event) => onChange((current) => ({
              ...current,
              priority: event.target.value,
            }))}>
              {ISSUE_PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}
            </select>
          </label>
          <label className="tw-field">
            Resolution / review details
            <textarea value={draft.reviewNote} rows={4}
              onChange={(event) => onChange((current) => ({
                ...current,
                reviewNote: event.target.value,
              }))}
              placeholder="Optional review note" />
          </label>
        </div>
        <footer className="tw-dialog-footer">
          <button type="button" className="tw-button" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="submit" className="tw-button tw-button-primary" disabled={saving}>
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            {saving ? "Saving…" : "Save review"}
          </button>
        </footer>
      </form>
    </dialog>
  );
};

export default Issues;
