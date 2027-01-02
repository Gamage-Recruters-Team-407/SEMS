import "../components/admin/Management.css";
import "./TaskManagement.css";
import { DeleteDialog } from "../components/admin/ManagementDialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CircleHelp,
  FileText,
  LayoutDashboard,
  ListChecks,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import API from "../services/api";
import { fetchEmployees as fetchEmployeesList } from "../services/employeeService";
import TaskBoard from "../components/TaskBoard";
import { useAuth } from "../context/AuthContext";
import EmployeeTasks from "./EmployeeTasks";
import Issues from "./Issues";
import DailyReports from "../components/DailyReports";
import { useBadges } from "../context/BadgeContext";

const TASK_STATUSES = ["To Do", "In Progress", "Review", "Completed"];
const TASK_PRIORITIES = ["Low", "Medium", "High"];
const FILTER_DEFAULTS = {
  department: "",
  employee: "",
  priority: "",
  status: "",
  deadline: "",
};

const initialFormData = {
  title: "",
  description: "",
  assignedTo: "",
  startDate: "",
  dueDate: "",
  status: "To Do",
  priority: "Medium",
  additionalInstructions: "",
};

const localDateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const dateKey = (value) => {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : localDateKey(parsed);
};

const formatDate = (value) => {
  const key = dateKey(value);
  if (!key) return "Not set";
  const [year, month, day] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-LK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
};

const formatDateTime = (value) => {
  if (!value) return "Not recorded";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "Not recorded"
    : new Intl.DateTimeFormat("en-LK", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(parsed);
};

const validateTaskForm = (data, employees, { isEdit = false } = {}) => {
  const errors = {};
  const title = data.title.trim();

  if (!title) errors.title = "Title is required";
  else if (title.length < 3) errors.title = "Title must be at least 3 characters";
  else if (title.length > 100) errors.title = "Title must not exceed 100 characters";

  if (data.description.trim().length > 500) {
    errors.description = "Description must not exceed 500 characters";
  }

  if (!data.assignedTo) {
    errors.assignedTo = "Select an employee to assign";
  } else if (!employees.some((employee) => employee._id === data.assignedTo)) {
    errors.assignedTo = "Select an active employee";
  }

  if (!data.dueDate) {
    errors.dueDate = "Deadline is required";
  } else if (Number.isNaN(new Date(`${data.dueDate}T00:00:00`).getTime())) {
    errors.dueDate = "Enter a valid deadline";
  } else if (!isEdit && data.dueDate < localDateKey()) {
    errors.dueDate = "Deadline cannot be in the past";
  }

  if (data.startDate && Number.isNaN(new Date(`${data.startDate}T00:00:00`).getTime())) {
    errors.startDate = "Enter a valid start date";
  }
  if (data.status && !TASK_STATUSES.includes(data.status)) {
    errors.status = "Select a valid task status";
  }
  if (data.priority && !TASK_PRIORITIES.includes(data.priority)) {
    errors.priority = "Select a valid priority";
  }

  return errors;
};

const getAssignee = (task) =>
  typeof task.assignedTo === "object" ? task.assignedTo : null;

const Tasks = () => {
  const { user } = useAuth();
  const { activeTasks } = useBadges();
  const [tasks, setTasks] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [employeeLoading, setEmployeeLoading] = useState(false);
  const [employeeError, setEmployeeError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState("board");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(FILTER_DEFAULTS);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState("create");
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [formData, setFormData] = useState(initialFormData);
  const [formErrors, setFormErrors] = useState({});
  const [assigneeQuery, setAssigneeQuery] = useState("");
  const [selectedTask, setSelectedTask] = useState(null);
  const [deleteId, setDeleteId] = useState(null);

  const isHrAdmin = ["Admin", "HR"].includes(user?.role);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await API.get("/tasks");
      setTasks(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message
          || requestError.message
          || "Could not load tasks. Try refreshing."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchEmployees = useCallback(async () => {
    setEmployeeLoading(true);
    setEmployeeError("");
    try {
      const result = await fetchEmployeesList({
        page: 1,
        limit: 500,
        sortField: "firstName",
        sortDir: "asc",
      });
      const list = Array.isArray(result?.data) ? result.data : [];
      setEmployees(
        list.filter((employee) => !["Terminated", "Inactive"].includes(employee.status))
      );
    } catch (requestError) {
      setEmployeeError(
        requestError.response?.data?.message
          || requestError.message
          || "Could not load employees."
      );
      setEmployees([]);
    } finally {
      setEmployeeLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchTasks();
      void fetchEmployees();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchTasks, fetchEmployees]);

  const departmentOptions = useMemo(
    () => [...new Set(employees.map((employee) => employee.department).filter(Boolean))].sort(),
    [employees]
  );

  const today = localDateKey();
  const inSevenDays = useMemo(() => {
    const date = new Date(`${today}T00:00:00`);
    date.setDate(date.getDate() + 7);
    return localDateKey(date);
  }, [today]);

  const overdueCount = useMemo(
    () => tasks.filter(
      (task) => task.status !== "Completed" && dateKey(task.dueDate) && dateKey(task.dueDate) < today
    ).length,
    [tasks, today]
  );

  const taskStats = useMemo(() => ({
    total: tasks.length,
    todo: tasks.filter((task) => task.status === "To Do").length,
    inProgress: tasks.filter((task) => task.status === "In Progress").length,
    review: tasks.filter((task) => task.status === "Review").length,
    completed: tasks.filter((task) => task.status === "Completed").length,
    overdue: overdueCount,
  }), [tasks, overdueCount]);

  const visibleTasks = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return tasks.filter((task) => {
      const employee = getAssignee(task);
      const employeeId = employee?._id || task.assignedTo;
      const searchable = [
        task.title,
        task.description,
        task.additionalInstructions,
        employee?.firstName,
        employee?.lastName,
        employee?.employeeId,
      ].join(" ").toLowerCase();
      const due = dateKey(task.dueDate);
      const matchesDeadline = !filters.deadline
        || (filters.deadline === "overdue" && task.status !== "Completed" && due && due < today)
        || (filters.deadline === "today" && due === today)
        || (filters.deadline === "next7" && due >= today && due <= inSevenDays);

      return (
        (!normalizedQuery || searchable.includes(normalizedQuery))
        && (!filters.department || employee?.department === filters.department)
        && (!filters.employee || employeeId?.toString() === filters.employee)
        && (!filters.priority || task.priority === filters.priority)
        && (!filters.status || task.status === filters.status)
        && matchesDeadline
      );
    }).sort((left, right) => {
      const leftDue = dateKey(left.dueDate) || "9999-12-31";
      const rightDue = dateKey(right.dueDate) || "9999-12-31";
      return leftDue.localeCompare(rightDue);
    });
  }, [tasks, query, filters, today, inSevenDays]);

  const hasFilters = query.trim() || Object.values(filters).some(Boolean);

  const resetForm = () => {
    setFormData(initialFormData);
    setFormErrors({});
    setAssigneeQuery("");
    setEmployeeError("");
  };

  const openCreateDialog = () => {
    resetForm();
    setModalMode("create");
    setEditingTaskId(null);
    setIsModalOpen(true);
    if (!employees.length) fetchEmployees();
  };

  const openEditDialog = (task) => {
    setSelectedTask(null);
    const employee = getAssignee(task);
    const employeeId = employee?._id || task.assignedTo || "";
    setFormData({
      title: task.title || "",
      description: task.description || "",
      assignedTo: employeeId.toString(),
      startDate: dateKey(task.startDate),
      dueDate: dateKey(task.dueDate),
      status: task.status || "To Do",
      priority: task.priority || "",
      additionalInstructions: task.additionalInstructions || "",
    });
    setFormErrors({});
    setAssigneeQuery("");
    setModalMode("edit");
    setEditingTaskId(task._id);
    setIsModalOpen(true);
    if (!employees.length) fetchEmployees();
  };

  const closeAssignmentDialog = () => {
    if (submitting) return;
    setIsModalOpen(false);
    setModalMode("create");
    setEditingTaskId(null);
    resetForm();
  };

  const handleFormChange = (event) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
    setFormErrors((current) => {
      const next = { ...current };
      delete next[name];
      return next;
    });
  };

  const handleSubmitTask = async (event) => {
    event.preventDefault();
    if (submitLock.current) return;
    const isEdit = modalMode === "edit";
    const validationErrors = validateTaskForm(formData, employees, { isEdit });
    setFormErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    submitLock.current = true;
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        assignedTo: formData.assignedTo,
        startDate: formData.startDate || null,
        dueDate: formData.dueDate,
        status: formData.status,
        additionalInstructions: formData.additionalInstructions.trim(),
      };
      if (formData.priority) payload.priority = formData.priority;

      if (isEdit) {
        const { data: updated } = await API.put(`/tasks/${editingTaskId}`, payload);
        setTasks((current) => current.map((task) => task._id === editingTaskId ? updated : task));
        setNotice("Task updated.");
      } else {
        const { data: created } = await API.post("/tasks", payload);
        setTasks((current) => [created, ...current]);
        setNotice("Task assigned successfully.");
      }
      setIsModalOpen(false);
      setEditingTaskId(null);
      resetForm();
    } catch (requestError) {
      const responseErrors = requestError.response?.data?.errors;
      if (responseErrors && typeof responseErrors === "object") {
        setFormErrors(responseErrors);
      } else {
        setFormErrors({
          submit:
            requestError.response?.data?.message
            || requestError.message
            || (isEdit ? "Could not update this task." : "Could not assign this task."),
        });
      }
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const updateTaskInState = (updated) => {
    setTasks((current) => current.map((task) => task._id === updated._id ? updated : task));
    setSelectedTask((current) => current?._id === updated._id ? updated : current);
  };

  const handleStatusUpdate = async (taskId, status) => {
    const { data: updated } = await API.patch(`/tasks/${taskId}/status`, { status });
    updateTaskInState(updated);
    return updated;
  };

  const handleAddComment = async (taskId, text) => {
    const { data: updated } = await API.post(`/tasks/${taskId}/comments`, { text });
    updateTaskInState(updated);
    return updated;
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    await API.delete(`/tasks/${deleteId}`);
    setTasks((current) => current.filter((task) => task._id !== deleteId));
    setSelectedTask(null);
    setDeleteId(null);
    setNotice("Task deleted.");
  };

  const refresh = async () => {
    setNotice("");
    await Promise.all([fetchTasks(), fetchEmployees()]);
  };

  const clearFilters = () => {
    setQuery("");
    setFilters(FILTER_DEFAULTS);
  };

  const setFilter = (name, value) => {
    setFilters((current) => ({ ...current, [name]: value }));
  };

  const tabs = [
    { id: "board", label: "Task Board", icon: LayoutDashboard, visible: true },
    { id: "my", label: "My Tasks", icon: ListChecks, visible: true },
    { id: "reports", label: "Daily Reports", icon: FileText, visible: isHrAdmin },
    { id: "issues", label: "Issues", icon: CircleHelp, visible: isHrAdmin },
  ].filter((tab) => tab.visible);

  const filteredEmployees = employees.filter((employee) => {
    const search = assigneeQuery.trim().toLowerCase();
    if (!search) return true;
    return [
      employee.firstName,
      employee.lastName,
      employee.employeeId,
      employee.department,
    ].join(" ").toLowerCase().includes(search);
  });
  const selectedEmployee = employees.find((employee) => employee._id === formData.assignedTo);
  const activeEmployeeMatches = selectedEmployee
    && !filteredEmployees.some((employee) => employee._id === selectedEmployee._id)
    ? [selectedEmployee, ...filteredEmployees]
    : filteredEmployees;

  return (
    <div className="am task-workspace">
      <header className="tw-header">
        <div>
          <h1>Task Management</h1>
          <p>Assign work, review progress, and keep team updates in one place.</p>
        </div>
      </header>

      <nav className="tw-tabs" role="tablist" aria-label="Task management views">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            aria-controls={`task-view-${id}`}
            className="tw-tab"
            onClick={() => setActiveTab(id)}
          >
            <Icon size={16} />
            {label}
            {id === "my" && activeTasks > 0 && (
              <span className="tw-column-count" aria-label={`${activeTasks} active tasks`}>
                {activeTasks > 99 ? "99+" : activeTasks}
              </span>
            )}
          </button>
        ))}
      </nav>

      {activeTab === "board" && (
        <section id="task-view-board" role="tabpanel" aria-label="Task board">
          <div className="tw-overview" aria-label="Task overview">
            {[
              ["Total tasks", taskStats.total],
              ["To Do", taskStats.todo],
              ["In Progress", taskStats.inProgress],
              ["In Review", taskStats.review],
              ["Completed", taskStats.completed],
              ["Overdue", taskStats.overdue],
            ].map(([label, value]) => (
              <div className="tw-stat" key={label}>
                <span className="tw-stat-label">{label}</span>
                <strong className="tw-stat-value">{value}</strong>
              </div>
            ))}
          </div>

          <div className="tw-toolbar" aria-label="Task filters">
            <label className="tw-search">
              <Search size={15} />
              <input
                type="search"
                aria-label="Search tasks and assignees"
                placeholder="Search tasks or assignees"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <select aria-label="Filter by department" value={filters.department}
              onChange={(event) => setFilter("department", event.target.value)}>
              <option value="">All departments</option>
              {departmentOptions.map((department) => (
                <option key={department} value={department}>{department}</option>
              ))}
            </select>
            <select aria-label="Filter by employee" value={filters.employee}
              onChange={(event) => setFilter("employee", event.target.value)}>
              <option value="">All employees</option>
              {employees.map((employee) => (
                <option key={employee._id} value={employee._id}>
                  {employee.firstName} {employee.lastName}
                </option>
              ))}
            </select>
            <select aria-label="Filter by priority" value={filters.priority}
              onChange={(event) => setFilter("priority", event.target.value)}>
              <option value="">All priorities</option>
              {TASK_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>{priority}</option>
              ))}
            </select>
            <select aria-label="Filter by status" value={filters.status}
              onChange={(event) => setFilter("status", event.target.value)}>
              <option value="">All statuses</option>
              {TASK_STATUSES.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
            <select aria-label="Filter by deadline" value={filters.deadline}
              onChange={(event) => setFilter("deadline", event.target.value)}>
              <option value="">Any deadline</option>
              <option value="overdue">Overdue</option>
              <option value="today">Due today</option>
              <option value="next7">Next 7 days</option>
            </select>
            <div className="tw-toolbar-actions">
              {hasFilters && (
                <button type="button" className="tw-button" onClick={clearFilters}>
                  <X size={14} /> Clear filters
                </button>
              )}
              <button type="button" className="tw-button" onClick={refresh} disabled={loading}>
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                Refresh
              </button>
              <button type="button" className="tw-button tw-button-primary" onClick={openCreateDialog}>
                <Plus size={15} /> Assign task
              </button>
            </div>
          </div>

          {error && (
            <div className="tw-alert" role="alert">
              <AlertCircle size={16} /> {error}
              <button type="button" className="tw-button" onClick={fetchTasks}>Retry</button>
            </div>
          )}
          {notice && <div className="tw-notice" role="status">{notice}</div>}

          {loading ? (
            <div className="tw-empty" aria-live="polite">
              <RefreshCw size={22} className="animate-spin" />
              <strong>Loading tasks</strong>
              <span>Fetching the latest assignments.</span>
            </div>
          ) : tasks.length === 0 && !error ? (
            <div className="tw-empty">
              <ListChecks size={24} />
              <strong>No tasks yet</strong>
              <span>Assign the first task to start the team board.</span>
              <button type="button" className="tw-button tw-button-primary" onClick={openCreateDialog}>
                <Plus size={14} /> Assign task
              </button>
            </div>
          ) : visibleTasks.length === 0 ? (
            <div className="tw-empty">
              <Search size={22} />
              <strong>No matching tasks</strong>
              <span>Adjust or clear the current filters.</span>
              <button type="button" className="tw-button" onClick={clearFilters}>Clear filters</button>
            </div>
          ) : (
            <TaskBoard
              tasks={visibleTasks}
              onView={setSelectedTask}
              onEdit={openEditDialog}
              onDelete={(taskId) => setDeleteId(taskId)}
            />
          )}
        </section>
      )}

      {activeTab === "my" && (
        <section id="task-view-my" role="tabpanel" aria-label="My tasks">
          <EmployeeTasks />
        </section>
      )}
      {activeTab === "reports" && isHrAdmin && (
        <section id="task-view-reports" role="tabpanel" aria-label="Daily reports">
          <DailyReports />
        </section>
      )}
      {activeTab === "issues" && isHrAdmin && (
        <section id="task-view-issues" role="tabpanel" aria-label="Issues management">
          <Issues />
        </section>
      )}

      {isModalOpen && (
        <TaskAssignmentDialog
          mode={modalMode}
          open
          submitting={submitting}
          data={formData}
          errors={formErrors}
          employees={activeEmployeeMatches}
          employeeCount={employees.length}
          employeeLoading={employeeLoading}
          employeeError={employeeError}
          assigneeQuery={assigneeQuery}
          setAssigneeQuery={setAssigneeQuery}
          onChange={handleFormChange}
          onSubmit={handleSubmitTask}
          onClose={closeAssignmentDialog}
        />
      )}

      {selectedTask && (
        <TaskDetailsDialog
          key={`${selectedTask._id}-${selectedTask.status}`}
          task={selectedTask}
          onClose={() => setSelectedTask(null)}
          onStatusUpdate={handleStatusUpdate}
          onAddComment={handleAddComment}
          onEdit={openEditDialog}
          onDelete={(taskId) => {
            setSelectedTask(null);
            setDeleteId(taskId);
          }}
        />
      )}

      {deleteId && (
        <DeleteDialog
          title="Delete task?"
          onClose={() => setDeleteId(null)}
          onConfirm={handleDelete}
        >
          Delete “{tasks.find((task) => task._id === deleteId)?.title || "this task"}”?
        </DeleteDialog>
      )}
    </div>
  );
};

const TaskAssignmentDialog = ({
  mode,
  open,
  submitting,
  data,
  errors,
  employees,
  employeeCount,
  employeeLoading,
  employeeError,
  assigneeQuery,
  setAssigneeQuery,
  onChange,
  onSubmit,
  onClose,
}) => {
  const dialogRef = useRef(null);
  const isEdit = mode === "edit";
  const selectedEmployee = employees.find((employee) => employee._id === data.assignedTo);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [open]);

  const fieldError = (name) => errors[name]
    ? <span className="tw-field-error">{errors[name]}</span>
    : null;

  return (
    <dialog
      ref={dialogRef}
      className="tw-dialog"
      aria-labelledby="task-assignment-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="tw-dialog-header">
        <div>
          <h2 id="task-assignment-title">{isEdit ? "Edit task" : "Assign task"}</h2>
          <p>Set the assignment details. Employees update their own progress.</p>
        </div>
        <button type="button" className="tw-dialog-close" aria-label="Close dialog" onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      <form onSubmit={onSubmit} noValidate>
        <div className="tw-dialog-body">
          {errors.submit && <div className="tw-alert" role="alert">{errors.submit}</div>}
          {employeeError && <div className="tw-alert" role="alert">{employeeError}</div>}

          <label className="tw-field tw-field-full">
            Task title <span aria-hidden="true">*</span>
            <input name="title" value={data.title} onChange={onChange} maxLength={100}
              aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? "task-title-error" : undefined}
              placeholder="e.g. Prepare the monthly release plan" />
            {fieldError("title")}
          </label>

          <label className="tw-field tw-field-full">
            Description
            <textarea name="description" value={data.description} onChange={onChange} rows={3}
              maxLength={500} aria-invalid={Boolean(errors.description)}
              placeholder="Add context for the assignee (up to 500 characters)." />
            <small>{data.description.length}/500 characters</small>
            {fieldError("description")}
          </label>

          <label className="tw-field">
            Search employees
            <input type="search" value={assigneeQuery}
              onChange={(event) => setAssigneeQuery(event.target.value)}
              placeholder="Name, ID, department" />
          </label>

          <label className="tw-field">
            Assign to <span aria-hidden="true">*</span>
            <select name="assignedTo" value={data.assignedTo} onChange={onChange}
              disabled={employeeLoading || employeeCount === 0}
              aria-invalid={Boolean(errors.assignedTo)}>
              <option value="">
                {employeeLoading ? "Loading employees…" : employeeCount ? "Select employee" : "No active employees"}
              </option>
              {selectedEmployee && !employees.some((employee) => employee._id === selectedEmployee._id) && (
                <option value={selectedEmployee._id}>
                  {selectedEmployee.firstName} {selectedEmployee.lastName}
                </option>
              )}
              {employees.map((employee) => (
                <option key={employee._id} value={employee._id}>
                  {employee.firstName} {employee.lastName}
                  {employee.employeeId ? ` · ${employee.employeeId}` : ""}
                  {employee.department ? ` · ${employee.department}` : ""}
                </option>
              ))}
            </select>
            {fieldError("assignedTo")}
          </label>

          <label className="tw-field">
            Start date
            <input type="date" name="startDate" value={data.startDate} onChange={onChange}
              aria-invalid={Boolean(errors.startDate)} />
            {fieldError("startDate")}
          </label>

          <label className="tw-field">
            Deadline <span aria-hidden="true">*</span>
            <input type="date" name="dueDate" value={data.dueDate} onChange={onChange}
              min={isEdit ? undefined : localDateKey()} aria-invalid={Boolean(errors.dueDate)} />
            {fieldError("dueDate")}
          </label>

          <label className="tw-field">
            Priority
            <select name="priority" value={data.priority} onChange={onChange}
              aria-invalid={Boolean(errors.priority)}>
              <option value="">Not set</option>
              {TASK_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>{priority}</option>
              ))}
            </select>
            {fieldError("priority")}
          </label>

          <label className="tw-field">
            {isEdit ? "Current status" : "Initial status"}
            <select name="status" value={data.status} onChange={onChange}
              aria-invalid={Boolean(errors.status)}>
              {TASK_STATUSES.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
            {fieldError("status")}
          </label>

          <label className="tw-field tw-field-full">
            Additional instructions
            <textarea name="additionalInstructions" value={data.additionalInstructions}
              onChange={onChange} rows={3}
              placeholder="Optional handover notes or task-specific instructions." />
          </label>
        </div>
        <footer className="tw-dialog-footer">
          <button type="button" className="tw-button" disabled={submitting} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="tw-button tw-button-primary"
            disabled={submitting || employeeLoading || employeeCount === 0}>
            {submitting ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}
            {submitting ? "Saving…" : isEdit ? "Save changes" : "Create task"}
          </button>
        </footer>
      </form>
    </dialog>
  );
};

const TaskDetailsDialog = ({ task, onClose, onStatusUpdate, onAddComment, onEdit, onDelete }) => {
  const dialogRef = useRef(null);
  const [statusDraft, setStatusDraft] = useState(task.status);
  const [statusSaving, setStatusSaving] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentSaving, setCommentSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const employee = getAssignee(task);
  const name = employee
    ? `${employee.firstName || ""} ${employee.lastName || ""}`.trim() || employee.employeeId
    : "Employee";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  const saveStatus = async () => {
    if (statusDraft === task.status || statusSaving) return;
    setStatusSaving(true);
    setError("");
    setNotice("");
    try {
      await onStatusUpdate(task._id, statusDraft);
      setNotice("Task status updated.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Could not update status.");
    } finally {
      setStatusSaving(false);
    }
  };

  const addComment = async (event) => {
    event.preventDefault();
    const text = commentText.trim();
    if (!text || commentSaving) return;
    setCommentSaving(true);
    setError("");
    try {
      await onAddComment(task._id, text);
      setCommentText("");
      setNotice("Comment added.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Could not add comment.");
    } finally {
      setCommentSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="tw-dialog"
      aria-labelledby="task-details-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="tw-dialog-header">
        <div>
          <h2 id="task-details-title">{task.title}</h2>
          <p>Task details and review</p>
        </div>
        <button type="button" className="tw-dialog-close" aria-label="Close task details" onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      <div className="tw-dialog-body">
        {error && <div className="tw-alert" role="alert">{error}</div>}
        {notice && <div className="tw-notice" role="status">{notice}</div>}

        <div className="tw-detail-grid">
          <div className="tw-detail-field">
            <span>Assigned employee</span>
            <strong>{name}{employee?.employeeId ? ` · ${employee.employeeId}` : ""}</strong>
            {employee?.department && <p>{employee.department}</p>}
          </div>
          <div className="tw-detail-field">
            <span>Current status</span>
            <strong>{task.status}</strong>
          </div>
          <div className="tw-detail-field">
            <span>Progress</span>
            <strong>{task.progress ?? 0}%</strong>
          </div>
          <div className="tw-detail-field">
            <span>Priority</span>
            <strong>{task.priority || "Not set"}</strong>
          </div>
          <div className="tw-detail-field">
            <span>Start date</span>
            <strong>{formatDate(task.startDate)}</strong>
          </div>
          <div className="tw-detail-field">
            <span>Deadline</span>
            <strong>{formatDate(task.dueDate)}</strong>
          </div>
          <div className="tw-detail-field">
            <span>Assigned</span>
            <strong>{formatDateTime(task.createdAt)}</strong>
          </div>
          <div className="tw-detail-field">
            <span>Last updated</span>
            <strong>{formatDateTime(task.updatedAt)}</strong>
          </div>
        </div>

        <section className="tw-detail-section">
          <h3>Description</h3>
          <div className="tw-detail-field">
            <p>{task.description || "No description provided."}</p>
          </div>
        </section>

        <section className="tw-detail-section">
          <h3>Additional instructions</h3>
          <div className="tw-detail-field">
            <p>{task.additionalInstructions || "No additional instructions."}</p>
          </div>
        </section>

        <section className="tw-detail-section">
          <h3>Review status</h3>
          <div className="tw-comment-form">
            <select aria-label="Task status" value={statusDraft}
              onChange={(event) => setStatusDraft(event.target.value)}>
              {TASK_STATUSES.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
            <button type="button" className="tw-button tw-button-primary"
              onClick={saveStatus} disabled={statusSaving || statusDraft === task.status}>
              {statusSaving ? "Saving…" : "Save status"}
            </button>
          </div>
        </section>

        <section className="tw-detail-section">
          <h3>Comments ({task.comments?.length || 0})</h3>
          <div className="tw-comment-list">
            {task.comments?.length ? task.comments.map((comment) => (
              <article className="tw-comment" key={comment._id}>
                <p>{comment.text}</p>
                <small>{comment.author || "User"} · {formatDateTime(comment.createdAt)}</small>
              </article>
            )) : (
              <div className="tw-detail-field"><p>No comments have been added.</p></div>
            )}
          </div>
          <form className="tw-comment-form" onSubmit={addComment}>
            <input value={commentText} onChange={(event) => setCommentText(event.target.value)}
              aria-label="Add task comment" placeholder="Write a comment…" />
            <button type="submit" className="tw-button tw-button-primary"
              disabled={commentSaving || !commentText.trim()}>
              <Send size={14} /> {commentSaving ? "Adding…" : "Add comment"}
            </button>
          </form>
        </section>

        <section className="tw-detail-section">
          <h3>Activity history</h3>
          <div className="tw-detail-field">
            <p>Detailed status history is not available for this task.</p>
          </div>
        </section>
      </div>
      <footer className="tw-dialog-footer">
        <button type="button" className="tw-button tw-button-danger" onClick={() => onDelete(task._id)}>
          <Trash2 size={14} /> Delete
        </button>
        <button type="button" className="tw-button" onClick={() => onEdit(task)}>
          <Pencil size={14} /> Edit task
        </button>
        <button type="button" className="tw-button tw-button-primary" onClick={onClose}>Done</button>
      </footer>
    </dialog>
  );
};

export default Tasks;
