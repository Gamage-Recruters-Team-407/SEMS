import { useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Trash2,
  UserRound,
} from "lucide-react";

const localDateKey = (value) => {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const formatDate = (value) => {
  const key = localDateKey(value);
  if (!key) return "No deadline";
  const [year, month, day] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-LK", {
    day: "2-digit",
    month: "short",
  }).format(new Date(year, month - 1, day));
};

const TaskCard = ({ task, onView, onEdit, onDelete }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const assignee = typeof task.assignedTo === "object" ? task.assignedTo : null;
  const assigneeName = assignee
    ? `${assignee.firstName || ""} ${assignee.lastName || ""}`.trim() || assignee.employeeId
    : "Employee";
  const initials = assigneeName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const dueDateKey = localDateKey(task.dueDate);
  const overdue = task.status !== "Completed" && dueDateKey && dueDateKey < localDateKey(new Date());
  const progress = Math.min(100, Math.max(0, Number(task.progress) || 0));
  const priority = task.priority;
  const priorityClass = {
    High: "tw-chip-high",
    Medium: "tw-chip-medium",
    Low: "tw-chip-low",
  }[priority] || "";

  const closeMenu = (event, action) => {
    event.currentTarget.closest("details").open = false;
    setMenuOpen(false);
    action();
  };

  return (
    <article className="tw-task-card">
      <div className="tw-task-heading">
        <button type="button" className="tw-task-title" onClick={() => onView(task)}>
          {task.title}
        </button>
        <details className="tw-task-menu" open={menuOpen} onToggle={(event) => setMenuOpen(event.currentTarget.open)}>
          <summary aria-label={`Actions for ${task.title}`}>
            <MoreHorizontal size={18} />
          </summary>
          <div className="tw-task-menu-items">
            <button type="button" onClick={(event) => closeMenu(event, () => onView(task))}>View details</button>
            <button type="button" onClick={(event) => closeMenu(event, () => onEdit(task))}>
              <Pencil size={13} /> Edit task
            </button>
            <button type="button" onClick={(event) => closeMenu(event, () => onDelete(task._id))}>
              <Trash2 size={13} /> Delete task
            </button>
          </div>
        </details>
      </div>

      <div className="tw-task-assignee">
        <span className="tw-avatar" aria-hidden="true">{initials || <UserRound size={14} />}</span>
        <span className="tw-assignee-copy">
          {assigneeName}{assignee?.employeeId ? ` · ${assignee.employeeId}` : ""}
        </span>
      </div>

      <div className="tw-card-meta">
        <span className={`tw-chip ${priorityClass}`}>{priority || "Priority not set"}</span>
        {dueDateKey && (
          <span className={`tw-chip ${overdue ? "tw-chip-overdue" : ""}`}>
            {overdue && <AlertCircle size={11} />}
            <CalendarDays size={11} />
            {formatDate(task.dueDate)}
          </span>
        )}
      </div>

      <div className="tw-progress">
        <div className="tw-progress-label">
          <span>Progress</span>
          <strong>{progress}%</strong>
        </div>
        <div className="tw-progress-track" role="progressbar" aria-valuemin="0"
          aria-valuemax="100" aria-valuenow={progress} aria-label={`${task.title} progress`}>
          <span style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="tw-card-footer">
        <span>Assigned {formatDate(task.createdAt)}</span>
        <button type="button" onClick={() => onView(task)} aria-label={`${task.comments?.length || 0} comments, view ${task.title}`}>
          <MessageSquare size={12} />
          {task.comments?.length || 0}
        </button>
      </div>
    </article>
  );
};

export default TaskCard;
