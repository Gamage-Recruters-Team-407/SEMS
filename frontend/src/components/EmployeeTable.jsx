import { useState } from "react";
import { ChevronUp, ChevronDown, ChevronsUpDown, Loader2 } from "lucide-react";
import { EmployeeActions, RoleBadge, StatusBadge } from "./EmployeeActions";

const AVATAR_COLORS = [
  "bg-indigo-500", "bg-violet-500", "bg-pink-500", "bg-rose-500",
  "bg-orange-500", "bg-teal-500", "bg-cyan-500", "bg-sky-500",
];

const Avatar = ({ name, empId, profilePhoto }) => {
  const initials = name.split(" ").map((n) => n[0]).slice(0, 2).join("").toUpperCase();
  const colorIndex = empId ? empId.charCodeAt(empId.length - 1) % AVATAR_COLORS.length : 0;
  const color = AVATAR_COLORS[colorIndex];

  if (profilePhoto) {
    const base = import.meta.env.VITE_API_URL?.replace("/api", "") || "http://localhost:5000";
    return (
      <div className="relative w-9 h-9 flex-shrink-0">
        <img
          src={profilePhoto.startsWith("http") ? profilePhoto : `${base}/${profilePhoto}`}
          alt={name}
          className="w-9 h-9 rounded-full object-cover border-2 border-gray-100 shadow-sm"
          onError={(e) => {
            e.currentTarget.style.display = "none";
            e.currentTarget.nextSibling.style.display = "flex";
          }}
        />
        <div className={`w-9 h-9 rounded-full ${color} items-center justify-center text-white text-sm font-bold absolute inset-0`} style={{ display: "none" }}>
          {initials}
        </div>
      </div>
    );
  }
  return (
    <div className={`w-9 h-9 rounded-full ${color} flex items-center justify-center text-white text-sm font-bold flex-shrink-0`}>
      {initials}
    </div>
  );
};

const SortIcon = ({ field, sortField, sortDir }) => {
  if (sortField !== field) return <ChevronsUpDown size={13} className="text-gray-300 ml-1" />;
  return sortDir === "asc"
    ? <ChevronUp size={13} className="text-indigo-500 ml-1" />
    : <ChevronDown size={13} className="text-indigo-500 ml-1" />;
};

const columns = [
  ["firstName", "Employee"], ["email", "Email"], ["department", "Department"],
  ["role", "Role"], ["joiningDate", "Joined"], ["status", "Status"],
];

const EmployeeTable = ({
  employees,
  sortField,
  sortDir,
  onSort,
  selectedIds,
  canSelect = true,
  onToggleSelect,
  onSelectAll,
  onEdit,
  onDelete,
  onDocuments,
  onViewDetails,
  onInlineUpdate,
}) => {
  const allSelected = employees.length > 0 && employees.every((e) => selectedIds.has(e._id));
  const someSelected = employees.some((e) => selectedIds.has(e._id));

  const [editingCell, setEditingCell] = useState(null);
  const [inlineSaving, setInlineSaving] = useState(null);

  const DEPARTMENTS = [
    "Engineering", "HR", "Finance", "Marketing", "Sales",
    "Operations", "IT", "Design", "Legal", "Support",
  ];
  const STATUSES = ["Active", "Inactive", "On Leave", "Terminated"];

  const handleInlineCommit = async (empId, field, value) => {
    const key = `${empId}-${field}`;
    setInlineSaving(key);
    if (onInlineUpdate) await onInlineUpdate(empId, field, value);
    setEditingCell(null);
    setInlineSaving(null);
  };

  const formatDate = (d) => {
    if (!d) return "—";
    return new Date(d).toLocaleDateString("en-GB", {
      year: "numeric", month: "short", day: "2-digit",
    });
  };


  function editable(emp, field, options) {
    const value = emp[field];
    const label = field === "status" ? <StatusBadge status={value} /> : value || "—";
    if (!onInlineUpdate) return label;
    if (editingCell?.empId === emp._id && editingCell.field === field) {
      if (inlineSaving) return <Loader2 className="animate-spin" size={16} />;
      return (
        <select autoFocus aria-label={`Change ${field}`} defaultValue={value || ""}
          onBlur={() => setEditingCell(null)}
          onKeyDown={e => { if (e.key === "Escape") setEditingCell(null); }}
          onChange={e => handleInlineCommit(emp._id, field, e.target.value)}>
          {!options.includes(value) && <option value={value || ""}>{value || "Select"}</option>}
          {options.map(option => <option key={option}>{option}</option>)}
        </select>
      );
    }
    return (
      <button className="wf-inline" title={`Edit ${field}: ${value || "Unassigned"}`}
        disabled={!!inlineSaving} onClick={() => setEditingCell({empId: emp._id, field})}>
        {label}
      </button>
    );
  }

  const selection = canSelect && (
    <input type="checkbox" aria-label="Select all employees on this page" checked={allSelected}
      ref={node => { if (node) node.indeterminate = someSelected && !allSelected; }}
      onChange={onSelectAll} />
  );
  return (
    <>
      <div className="wf-small-sort">
        {canSelect && <label>{selection} Select page</label>}
        <select aria-label="Sort employees" value={sortField} onChange={e => onSort(e.target.value)}>
          <option value="createdAt">Date added</option>
          <option value="employeeId">Employee ID</option>
          {columns.filter(([key]) => key !== "role").map(([key, label]) =>
            <option key={key} value={key}>{label}</option>)}
        </select>
        <button aria-label="Reverse order" onClick={() => onSort(sortField)}>
          <SortIcon field={sortField} {...{sortField, sortDir}} />
        </button>
      </div>
      <table className="wf-list" aria-label="Employee directory">
        <thead><tr>
          {canSelect && <th className="wf-check">{selection}</th>}
          {columns.map(([key, label]) => (
            <th key={key} scope="col" className={`wf-${key}`}
              aria-sort={key === sortField ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
              {key === "role" ? label : (
                <button onClick={() => onSort(key)}>{label}<SortIcon field={key} {...{sortField, sortDir}} /></button>
              )}
              {key === "firstName" && <button title="Sort by employee ID" onClick={() => onSort("employeeId")}>
                ID<SortIcon field="employeeId" {...{sortField, sortDir}} />
              </button>}
            </th>
          ))}
          <th className="wf-end"><span className="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>
          {employees.map(emp => {
            const name = `${emp.firstName} ${emp.lastName}`;
            const checked = selectedIds.has(emp._id);
            return (
              <tr key={emp._id} data-selected={checked}>
                {canSelect && <td className="wf-check"><input type="checkbox" checked={checked}
                  aria-label={`Select ${name}`} onChange={() => onToggleSelect(emp._id)} /></td>}
                <td className="wf-firstName">
                  <button className="wf-person" onClick={() => onViewDetails(emp)}>
                    <Avatar name={name} empId={emp._id} profilePhoto={emp.profilePhoto} />
                    <span><strong>{name}</strong><small>{emp.employeeId}</small></span>
                  </button>
                </td>
                <td className="wf-email">{emp.email}</td>
                <td className="wf-department">{editable(emp, "department", DEPARTMENTS)}<small>{emp.designation}</small></td>
                <td className="wf-role-cell"><RoleBadge role={emp.role} /></td>
                <td className="wf-joiningDate"><span className="wf-prefix">Joined </span>{formatDate(emp.joiningDate)}</td>
                <td className="wf-status-cell">{editable(emp, "status", STATUSES)}</td>
                <td className="wf-end"><EmployeeActions employee={emp} {...{onEdit, onDelete, onDocuments, onViewDetails}} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
};

export default EmployeeTable;
