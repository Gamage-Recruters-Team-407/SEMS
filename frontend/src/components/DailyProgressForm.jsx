import { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";
import {
  ClipboardList,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  CheckCircle,
  Clock,
  Circle,
  History,
  XCircle,
  Calendar,
} from "lucide-react";
import MyDailyReportsHistory from "./MyDailyReportsHistory";

// ─── Constants ───────────────────────────────────────────────────────────────

const TEAM_POSITIONS = [
  "Frontend Developer",
  "Backend Developer",
  "Team Lead",
  "Assistant Team Lead",
  "BA",
  "Quality Assurance",
  "IT",
  "Fullstack",
  "PM",
];

const TASK_STATUSES = ["Pending", "In Progress", "Completed"];

const STATUS_STYLES = {
  Pending:     "bg-slate-100 text-slate-600 border-slate-300",
  "In Progress": "bg-blue-100 text-blue-700 border-blue-300",
  Completed:   "bg-green-100 text-green-700 border-green-300",
};

const STATUS_ICONS = {
  Pending:       <Circle size={13} />,
  "In Progress": <Clock size={13} />,
  Completed:     <CheckCircle size={13} />,
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

const todayStr = () => {
  const today = new Date();
  const offset = today.getTimezoneOffset();
  const localDate = new Date(today.getTime() - offset * 60 * 1000);
  return localDate.toISOString().split("T")[0];
};

const getWorkWeekDays = (refDate = new Date()) => {
  const curr = new Date(refDate);
  const day = curr.getDay(); // 0 is Sun, 1 is Mon, ..., 6 is Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate() + diffToMonday);

  const days = [];
  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const fullNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

  for (let i = 0; i < 5; i++) {
    const target = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const year = target.getFullYear();
    const month = String(target.getMonth() + 1).padStart(2, "0");
    const date = String(target.getDate()).padStart(2, "0");
    const dateStr = `${year}-${month}-${date}`;

    days.push({
      shortName: dayNames[i],
      fullName: fullNames[i],
      dateStr,
      dayNum: target.getDate(),
      monthName: target.toLocaleString("default", { month: "short" }),
    });
  }
  return days;
};

const parseTime = (timeStr) => {
  if (!timeStr) return null;
  timeStr = timeStr.trim();
  
  // Matches "HH:MM" or "HH.MM"
  const match = timeStr.match(/^(\d{1,2})[:.](\d{2})$/);
  if (match) {
    const h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    if (h >= 0 && h < 24 && m >= 0 && m < 60) {
      return { h, m };
    }
  }
  
  // Matches "HH" (e.g. "13" -> 13:00)
  const hhMatch = timeStr.match(/^(\d{1,2})$/);
  if (hhMatch) {
    const h = parseInt(hhMatch[1], 10);
    if (h >= 0 && h < 24) {
      return { h, m: 0 };
    }
  }
  
  return null;
};

const formatTime = (timeObj) => {
  if (!timeObj) return "";
  const hh = String(timeObj.h).padStart(2, "0");
  const mm = String(timeObj.m).padStart(2, "0");
  return `${hh}:${mm}`;
};

const calcTotalHours = (start, end) => {
  const s = parseTime(start);
  const e = parseTime(end);
  if (!s || !e) return "";
  const totalMins = e.h * 60 + e.m - (s.h * 60 + s.m);
  if (totalMins <= 0) return "";
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

const emptyTask = () => ({ description: "", status: "Pending" });

const emptyForm = () => ({
  date: todayStr(),
  startTime: "",
  endTime: "",
  totalHours: "",
  teamPosition: "",
  workedOnTasks: true,
  tasks: [emptyTask()],
  challengesIssues: "",
  dependenciesAssistance: "",
  plannedTasksTomorrow: "",
  additionalNotes: "",
});

// ─── Main Component ───────────────────────────────────────────────────────────

const DailyProgressForm = ({ joiningDate }) => {
  const { user } = useAuth();

  const [collapsed, setCollapsed]   = useState(true);
  const [activeTab, setActiveTab]   = useState("form"); // "form" | "history"
  const [form, setForm]             = useState(emptyForm());
  const [existing, setExisting]     = useState(null); // submitted report for today
  const [editMode, setEditMode]     = useState(false);
  const [loading, setLoading]       = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors]         = useState({});
  const [successMsg, setSuccessMsg] = useState("");
  const [weekReports, setWeekReports] = useState([]);
  const [weekLoading, setWeekLoading] = useState(false);

  // ── Fetch today's existing report ──────────────────────────────────────────
  const fetchTodayReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await API.get(`/daily-reports/my?date=${todayStr()}`);
      const data = res?.data ?? res;
      setExisting(data);
      setEditMode(false);
    } catch (err) {
      // 404 means no report yet — that's fine
      if (err?.response?.status === 404 || err?.status === 404) {
        setExisting(null);
        setEditMode(true); // open the form straight away
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Fetch current work week (Mon-Fri) reports ──────────────────────────────
  const fetchWeekReports = useCallback(async () => {
    setWeekLoading(true);
    try {
      const days = getWorkWeekDays();
      const res = await API.get("/daily-reports/my-history", {
        params: {
          startDate: days[0].dateStr,
          endDate: days[4].dateStr,
          limit: 10,
        },
      });
      const data = res?.data ?? res;
      setWeekReports(Array.isArray(data?.reports) ? data.reports : []);
    } catch (err) {
      console.warn("Could not fetch weekly report history:", err);
    } finally {
      setWeekLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTodayReport();
    fetchWeekReports();
  }, [fetchTodayReport, fetchWeekReports]);

  // Pre-fill form when entering edit mode from an existing report
  useEffect(() => {
    if (editMode && existing) {
      setForm({
        date: existing.date,
        startTime: existing.startTime || "",
        endTime: existing.endTime || "",
        totalHours: existing.totalHours || "",
        teamPosition: existing.teamPosition || "",
        workedOnTasks: existing.workedOnTasks !== false,
        tasks: existing.tasks?.length ? existing.tasks : [emptyTask()],
        challengesIssues: existing.challengesIssues || "",
        dependenciesAssistance: existing.dependenciesAssistance || "",
        plannedTasksTomorrow: existing.plannedTasksTomorrow || "",
        additionalNotes: existing.additionalNotes || "",
      });
    } else if (editMode && !existing) {
      setForm(emptyForm());
    }
  }, [editMode, existing]);

  // Auto-calculate total hours when start time or end time changes
  useEffect(() => {
    if (form.startTime && form.endTime) {
      const hours = calcTotalHours(form.startTime, form.endTime);
      setForm((prev) => ({ ...prev, totalHours: hours }));
      if (hours) {
        setErrors((prev) => {
          const n = { ...prev };
          delete n.totalHours;
          delete n.endTime;
          return n;
        });
      }
    } else {
      setForm((prev) => ({ ...prev, totalHours: "" }));
    }
  }, [form.startTime, form.endTime]);



  // ── Field helpers ──────────────────────────────────────────────────────────
  const setField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => { const n = { ...prev }; delete n[field]; return n; });
  };

  const handleDateChange = async (newDate) => {
    setField("date", newDate);
    setLoading(true);
    try {
      const res = await API.get(`/daily-reports/my?date=${newDate}`);
      const data = res?.data ?? res;
      setExisting(data);
      setEditMode(false);
    } catch (err) {
      if (err?.response?.status === 404 || err?.status === 404) {
        setExisting(null);
        setEditMode(true);
        // Reset the form fields, but keep the newDate and current position selection
        setForm({
          ...emptyForm(),
          date: newDate,
          teamPosition: form.teamPosition || (user?.position || user?.teamPosition || user?.designation || ""),
        });
      }
    } finally {
      setLoading(false);
    }
  };

  // ── Task row helpers ───────────────────────────────────────────────────────
  const addTaskRow = () =>
    setForm((prev) => ({ ...prev, tasks: [...prev.tasks, emptyTask()] }));

  const removeTaskRow = (idx) =>
    setForm((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((_, i) => i !== idx),
    }));

  const updateTaskField = (idx, field, value) =>
    setForm((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t, i) => (i === idx ? { ...t, [field]: value } : t)),
    }));

  // ── Validation ─────────────────────────────────────────────────────────────
  const validate = () => {
    const e = {};
    if (!form.startTime) {
      e.startTime = "Start time is required.";
    } else if (!parseTime(form.startTime)) {
      e.startTime = "Use 24h format (e.g. 09:00).";
    }

    if (!form.endTime) {
      e.endTime = "End time is required.";
    } else if (!parseTime(form.endTime)) {
      e.endTime = "Use 24h format (e.g. 17:30).";
    }

    if (form.startTime && form.endTime && parseTime(form.startTime) && parseTime(form.endTime)) {
      if (!calcTotalHours(form.startTime, form.endTime)) {
        e.endTime = "End time must be after start time.";
      }
    }

    if (!form.totalHours || !form.totalHours.trim()) {
      e.totalHours = "Total hours worked is required.";
    }
    if (!form.teamPosition) e.teamPosition = "Please select your position.";
    if (form.workedOnTasks) {
      const hasBlank = form.tasks.some((t) => !t.description.trim());
      if (hasBlank) e.tasks = "All task entries must have a description.";
      if (!form.tasks.length) e.tasks = "Add at least one task.";
    }
    return e;
  };

  // ── Submit ─────────────────────────────────────────────────────────────────
  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length) { setErrors(errs); return; }

    setSubmitting(true);
    setErrors({});
    try {
      const parsedStart = parseTime(form.startTime);
      const parsedEnd = parseTime(form.endTime);

      const payload = {
        ...form,
        startTime: formatTime(parsedStart),
        endTime: formatTime(parsedEnd),
        tasks: form.workedOnTasks
          ? form.tasks.filter((t) => t.description.trim())
          : [],
      };
      const res = await API.post("/daily-reports", payload);
      const saved = res?.data ?? res;
      setExisting(saved);
      setEditMode(false);
      setSuccessMsg("Report saved successfully!");
      toast.success(`Report for ${saved.date || form.date} saved successfully!`);
      setTimeout(() => setSuccessMsg(""), 4000);
      fetchWeekReports();
    } catch (err) {
      const errMsg = err?.response?.data?.message || err?.message || "Failed to save report.";
      setErrors({ submit: errMsg });
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Read-only summary ────────────────────────────────────────────────────
  const renderReadOnlySummary = () => {
    const isPastReport = Boolean(existing?.date && existing.date < todayStr());

    return (
      <div className="space-y-4">
        {successMsg && (
          <div className="bg-green-50 border border-green-200 text-green-700 rounded-xl px-4 py-3 text-sm">
            ✓ {successMsg}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <SummaryField label="Date"        value={existing.date} />
          <SummaryField label="Name"        value={existing.fullName} />
          <SummaryField label="Start"       value={existing.startTime} />
          <SummaryField label="End"         value={existing.endTime} />
          <SummaryField label="Total Hours" value={existing.totalHours || "—"} />
          <SummaryField label="Position"    value={existing.teamPosition} />
          <SummaryField label="Worked on tasks?" value={existing.workedOnTasks ? "Yes" : "No"} />
        </div>

        {existing.tasks?.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Tasks</p>
            <div className="space-y-2">
              {existing.tasks.map((t, i) => (
                <div key={i} className="flex items-center gap-3 bg-gray-50 rounded-lg px-3 py-2">
                  <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-medium ${STATUS_STYLES[t.status]}`}>
                    {STATUS_ICONS[t.status]} {t.status}
                  </span>
                  <span className="text-sm text-gray-700">{t.description}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {existing.challengesIssues && (
          <SummaryBlock label="Challenges / Issues" value={existing.challengesIssues} />
        )}
        {existing.dependenciesAssistance && (
          <SummaryBlock label="Dependencies / Assistance" value={existing.dependenciesAssistance} />
        )}
        {existing.plannedTasksTomorrow && (
          <SummaryBlock label="Planned for Tomorrow" value={existing.plannedTasksTomorrow} />
        )}
        {existing.additionalNotes && (
          <SummaryBlock label="Additional Notes" value={existing.additionalNotes} />
        )}

        <div className="flex items-center gap-3 mt-2 flex-wrap">
          {!isPastReport && (
            <button
              onClick={() => { setEditMode(true); setSuccessMsg(""); }}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition"
            >
              Edit Report
            </button>
          )}
          <button
            onClick={() => {
              setExisting(null);
              setEditMode(true);
              setForm(emptyForm());
              setSuccessMsg("");
            }}
            className="px-5 py-2.5 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 text-sm font-semibold rounded-xl transition shadow-sm"
          >
            Submit for Another Day
          </button>
        </div>
      </div>
    );
  };

  // ─── Form ─────────────────────────────────────────────────────────────────
  const renderForm = () => (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      {errors.submit && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
          {errors.submit}
        </div>
      )}

      {/* Missed / Past date banner */}
      {form.date !== todayStr() && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="text-base">📅</span>
            <span>
              Report date: <strong className="font-bold underline">{form.date}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleDateChange(todayStr())}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 underline shrink-0"
          >
            Switch to Today
          </button>
        </div>
      )}

      <fieldset className="report-section report-details">
        <legend>Report details</legend>
        <div className="report-section-fields">
          {/* Row 1 — Date / Name (locked) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Date">
              <input
                type="date"
                value={form.date}
                onChange={(e) => handleDateChange(e.target.value)}
                max={todayStr()}
                className={`${inputCls()} bg-white`}
              />
            </Field>
            <Field label="Full Name">
              <input
                type="text"
                value={
                  user?.name ||
                  `${user?.firstName || ""} ${user?.lastName || ""}`.trim() ||
                  "—"
                }
                disabled
                className="w-full border border-gray-200 rounded-xl px-4 py-2.5 bg-gray-50 text-gray-500 text-sm"
              />
            </Field>
          </div>

          {/* Row 2 — Times */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Start Time *" error={errors.startTime}>
              <div className="flex gap-2 items-center mt-1">
                <select
                  value={form.startTime && form.startTime.includes(":") ? form.startTime.split(":")[0] : ""}
                  onChange={(e) => {
                    const hour = e.target.value;
                    const min = form.startTime && form.startTime.includes(":") ? form.startTime.split(":")[1] : "00";
                    setField("startTime", hour ? `${hour}:${min}` : "");
                  }}
                  className={`${inputCls(errors.startTime)} bg-white`}
                >
                  <option value="">Hour</option>
                  {Array.from({ length: 24 }, (_, i) => {
                    const h = String(i).padStart(2, "0");
                    return (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    );
                  })}
                </select>
                <span className="text-gray-500 font-bold">:</span>
                <select
                  value={form.startTime && form.startTime.includes(":") ? form.startTime.split(":")[1] : ""}
                  onChange={(e) => {
                    const min = e.target.value;
                    const hour = form.startTime && form.startTime.includes(":") ? form.startTime.split(":")[0] : "08";
                    setField("startTime", min ? `${hour}:${min}` : "");
                  }}
                  className={`${inputCls(errors.startTime)} bg-white`}
                >
                  <option value="">Minute</option>
                  {Array.from({ length: 60 }, (_, i) => {
                    const m = String(i).padStart(2, "0");
                    return (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    );
                  })}
                </select>
              </div>
            </Field>
            <Field label="End Time (24hr) *" error={errors.endTime}>
              <div className="flex gap-2 items-center mt-1">
                <select
                  value={form.endTime && form.endTime.includes(":") ? form.endTime.split(":")[0] : ""}
                  onChange={(e) => {
                    const hour = e.target.value;
                    const min = form.endTime && form.endTime.includes(":") ? form.endTime.split(":")[1] : "00";
                    setField("endTime", hour ? `${hour}:${min}` : "");
                  }}
                  className={`${inputCls(errors.endTime)} bg-white`}
                >
                  <option value="">Hour</option>
                  {Array.from({ length: 24 }, (_, i) => {
                    const h = String(i).padStart(2, "0");
                    return (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    );
                  })}
                </select>
                <span className="text-gray-500 font-bold">:</span>
                <select
                  value={form.endTime && form.endTime.includes(":") ? form.endTime.split(":")[1] : ""}
                  onChange={(e) => {
                    const min = e.target.value;
                    const hour = form.endTime && form.endTime.includes(":") ? form.endTime.split(":")[0] : "12";
                    setField("endTime", min ? `${hour}:${min}` : "");
                  }}
                  className={`${inputCls(errors.endTime)} bg-white`}
                >
                  <option value="">Minute</option>
                  {Array.from({ length: 60 }, (_, i) => {
                    const m = String(i).padStart(2, "0");
                    return (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    );
                  })}
                </select>
              </div>
            </Field>
            <Field label="Total Hours Worked *" error={errors.totalHours}>
              <input
                type="text"
                value={form.totalHours}
                onChange={(e) => setField("totalHours", e.target.value)}
                placeholder="e.g. 8.5 or 8h"
                className={inputCls(errors.totalHours)}
              />
            </Field>
          </div>
        </div>
      </fieldset>

      <fieldset className="report-section report-work">
        <legend>Work completed</legend>
        <div className="report-section-fields">
          {/* Team / Position */}
          <Field label="Team / Position *" error={errors.teamPosition}>
            <div className="flex flex-wrap gap-2 mt-1">
              {TEAM_POSITIONS.map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setField("teamPosition", pos)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition ${
                    form.teamPosition === pos
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-gray-600 border-gray-300 hover:border-indigo-400"
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </Field>

          {/* Worked on tasks today? */}
          <Field label="Did you work on any task today? *">
            <div className="flex gap-3 mt-1">
              {[true, false].map((val) => (
                <button
                  key={String(val)}
                  type="button"
                  onClick={() => setField("workedOnTasks", val)}
                  className={`px-5 py-2 rounded-lg text-sm font-medium border transition ${
                    form.workedOnTasks === val
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-gray-600 border-gray-300 hover:border-indigo-400"
                  }`}
                >
                  {val ? "Yes" : "No"}
                </button>
              ))}
            </div>
          </Field>

          {/* Task list */}
          {form.workedOnTasks && (
            <Field
              label="Tasks Worked On *"
              error={errors.tasks}
            >
              <div className="space-y-2 mt-1">
                {form.tasks.map((task, idx) => (
                  <div key={idx} className="report-entry flex gap-2 items-start">
                    {/* Status select dropdown */}
                    <select
                      value={task.status}
                      onChange={(e) => updateTaskField(idx, "status", e.target.value)}
                      className="border border-gray-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400 text-gray-700 font-medium transition"
                    >
                      {TASK_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>

                    {/* Description */}
                    <input
                      type="text"
                      value={task.description}
                      onChange={(e) => updateTaskField(idx, "description", e.target.value)}
                      placeholder="Task description…"
                      className="flex-1 min-w-0 border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                    />

                    {/* Remove row */}
                    {form.tasks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeTaskRow(idx)}
                        className="p-2 text-gray-400 hover:text-red-500 transition"
                        title="Remove task"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={addTaskRow}
                  className="flex items-center gap-1.5 text-sm text-indigo-600 hover:text-indigo-800 font-medium mt-1"
                >
                  <Plus size={15} /> Add another task
                </button>
              </div>
            </Field>
          )}
        </div>
      </fieldset>

      <fieldset className="report-section report-notes">
        <legend>Notes and next steps</legend>
        <div className="report-section-fields">
          {/* Challenges / Issues */}
          <Field
            label="Challenges / Issues Faced"
            hint="Mention any blockers, errors, or difficulties you faced today."
          >
            <textarea
              rows={3}
              value={form.challengesIssues}
              onChange={(e) => setField("challengesIssues", e.target.value)}
              placeholder="e.g. Could not connect MongoDB Atlas due to firewall issue."
              className={`${inputCls()} resize-y`}
            />
          </Field>

          {/* Dependencies */}
          <Field
            label="Dependencies / Assistance Required"
            hint="List if you need help, approvals, or inputs from others."
          >
            <textarea
              rows={3}
              value={form.dependenciesAssistance}
              onChange={(e) => setField("dependenciesAssistance", e.target.value)}
              placeholder="e.g. Waiting for API endpoint from backend team."
              className={`${inputCls()} resize-y`}
            />
          </Field>

          {/* Planned for tomorrow */}
          <Field
            label="Planned Tasks for Tomorrow"
            hint="Write your plan in priority order."
          >
            <textarea
              rows={3}
              value={form.plannedTasksTomorrow}
              onChange={(e) => setField("plannedTasksTomorrow", e.target.value)}
              placeholder="e.g. Complete integration of login authentication."
              className={`${inputCls()} resize-y`}
            />
          </Field>

          {/* Additional notes */}
          <Field label="Additional Notes / Feedback">
            <textarea
              rows={3}
              value={form.additionalNotes}
              onChange={(e) => setField("additionalNotes", e.target.value)}
              placeholder="Any extra information, suggestions, or feedback."
              className={`${inputCls()} resize-y`}
            />
          </Field>
        </div>
      </fieldset>

      {/* Actions */}
      <div className="flex gap-3 pt-2">
        {existing && (
          <button
            type="button"
            onClick={() => { setEditMode(false); setErrors({}); }}
            className="px-5 py-2.5 border border-gray-300 rounded-xl text-sm font-medium hover:bg-gray-50 transition"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition"
        >
          {submitting ? "Saving…" : existing ? "Update Report" : "Submit Report"}
        </button>
      </div>
    </form>
  );

  // ── Compute Monday to Friday Tracker ─────────────────────────────────────
  const workWeekDays = getWorkWeekDays();
  const currentTodayStr = todayStr();

  const weekStatusList = workWeekDays.map((day) => {
    const isToday = day.dateStr === currentTodayStr;
    const isPast = day.dateStr < currentTodayStr;
    const isFuture = day.dateStr > currentTodayStr;

    const report =
      weekReports.find((r) => r.date === day.dateStr) ||
      (existing?.date === day.dateStr ? existing : null);
    const isSubmitted = !!report;

    let status = "upcoming";
    if (isSubmitted) {
      status = "submitted";
    } else if (isPast) {
      status = "missed";
    } else if (isToday) {
      status = "pending";
    }

    return {
      ...day,
      beforeJoining: !isSubmitted && joiningDate && day.dateStr < joiningDate,
      isToday,
      isPast,
      isFuture,
      isSubmitted,
      status, // "submitted" | "missed" | "pending" | "upcoming"
      report,
    };
  });

  const submittedCount = weekStatusList.filter((d) => d.isSubmitted).length;
  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="weekly-report bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
      {/* Card header — always visible */}
      <div className="p-5 sm:p-6 bg-white">
        <button type="button" aria-expanded={!collapsed}
          onClick={() => setCollapsed((c) => !c)}
          className="report-toggle w-full flex items-center justify-between gap-4 cursor-pointer group select-none"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 group-hover:bg-indigo-100 transition shrink-0">
              <ClipboardList size={20} />
            </div>
            <div className="text-left">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-gray-800 text-base">Daily progress report</span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                  {submittedCount} submitted this week
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                {existing && !editMode
                  ? existing.date < currentTodayStr
                    ? `Submitted for ${existing.date} · Click to view (Locked)`
                    : `Submitted for ${existing.date} · Click to expand or edit`
                  : "Fill this before 5 PM · One submission per workday"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {existing && !editMode && (
              <span className="inline-flex items-center gap-1.5 text-xs bg-green-100 text-green-700 font-medium px-2.5 py-1 rounded-full">
                ✓ Submitted
              </span>
            )}
            {!existing && !loading && (
              <span className="inline-flex items-center gap-1.5 text-xs bg-amber-100 text-amber-700 font-medium px-2.5 py-1 rounded-full">
                <Clock size={12} className="animate-pulse" />
                Pending
              </span>
            )}
            <div className="p-1 rounded-lg text-gray-400 group-hover:text-gray-600 group-hover:bg-gray-100 transition">
              {collapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
            </div>
          </div>
        </button>
        <div className="mt-5 pt-4 border-t border-gray-100" aria-busy={weekLoading}>
          <div className="ep-row mb-3">
            <strong>This week</strong>
            <span className="ep-sub">{workWeekDays[0].monthName} {workWeekDays[0].dayNum} – {workWeekDays[4].monthName} {workWeekDays[4].dayNum}</span>
          </div>
          <div className="ep-week">
            {weekStatusList.map(day => {
              const [Icon, label] = day.beforeJoining ? [Calendar, "Before joining"] : {
                submitted: [CheckCircle, "Submitted"],
                missed: [XCircle, "Missed"],
                pending: [Clock, "Due today"],
                upcoming: [Calendar, "Upcoming"],
              }[day.status];
              return (
                <button type="button" key={day.dateStr}
                  data-day={day.beforeJoining ? "prior" : day.status}
                  aria-current={day.isToday ? "date" : undefined}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (day.status === "upcoming") {
                      toast.error("Cannot submit report for a future date.");
                      return;
                    }
                    setCollapsed(false);
                    setActiveTab("form");
                    handleDateChange(day.dateStr);
                    if (day.status === "missed" && !day.beforeJoining) {
                      toast(`Opened report form for missed day: ${day.fullName} (${day.dateStr})`, { icon: '📝' });
                    }
                  }}
                >
                  <strong>{day.shortName} {day.dayNum}</strong>
                  <span><Icon size={15} />{label}</span>
                  {day.report?.totalHours && <small>{day.report.totalHours}</small>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Collapsible body */}
      {!collapsed && (
        <div className="px-6 pb-6 border-t border-gray-100 pt-4 space-y-6">
          {/* Sub Navigation Tabs */}
          <div className="flex border-b border-gray-200 gap-6 text-sm font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab("form")}
              className={`pb-3 flex items-center gap-2 border-b-2 transition ${
                activeTab === "form"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              <ClipboardList size={16} />
              Report form
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={`pb-3 flex items-center gap-2 border-b-2 transition ${
                activeTab === "history"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              <History size={16} />
              Recent Reports History
            </button>
          </div>

          {activeTab === "history" ? (
            <MyDailyReportsHistory />
          ) : loading ? (
            <p className="text-sm text-gray-400 py-4 text-center">Loading report…</p>
          ) : existing && !editMode ? (
            renderReadOnlySummary()
          ) : (
            renderForm()
          )}
        </div>
      )}
    </div>
  );
};

// ─── Module-scoped components & helpers ──────────────────────────────────────

const inputCls = (err) =>
  `w-full border rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 ${
    err
      ? "border-red-400 focus:ring-red-300"
      : "border-gray-300 focus:ring-indigo-400"
  }`;

const Field = ({ label, hint, error, children }) => (
  <div>
    <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
    {hint && <p className="text-xs text-gray-400 mb-1.5">{hint}</p>}
    {children}
    {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
  </div>
);

const SummaryField = ({ label, value }) => (
  <div className="bg-gray-50 rounded-xl p-3">
    <p className="text-xs text-gray-400 mb-0.5">{label}</p>
    <p className="text-sm font-medium text-gray-700">{value}</p>
  </div>
);

const SummaryBlock = ({ label, value }) => (
  <div className="bg-gray-50 rounded-xl p-3">
    <p className="text-xs text-gray-400 mb-1">{label}</p>
    <p className="text-sm text-gray-700 whitespace-pre-line">{value}</p>
  </div>
);

export default DailyProgressForm;