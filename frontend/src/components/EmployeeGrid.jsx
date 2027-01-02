import { formatPayrollAmount } from "../utils/formatPayrollAmount";
import { Mail, Wallet, Calendar, Building2, Briefcase } from "lucide-react";
import { EmployeeActions, RoleBadge, StatusBadge } from "./EmployeeActions";

// ─── Constants ────────────────────────────────────────────────────────────────
const AVATAR_COLORS = [
  "bg-indigo-500", "bg-emerald-500", "bg-violet-500", "bg-rose-500",
  "bg-orange-500", "bg-teal-500", "bg-cyan-500", "bg-sky-500",
];



// ─── Helpers ──────────────────────────────────────────────────────────────────
const formatSalary = (val) => {
  if (val === undefined || val === null) return "—";
  return formatPayrollAmount(val);
};

const formatDate = (dateStr) => {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("en-GB", {
    year: "numeric", month: "short", day: "2-digit",
  });
};

// ─── Avatar ───────────────────────────────────────────────────────────────────
const Avatar = ({ name, empId, profilePhoto, size = "large" }) => {
  const initials = name.split(" ").map((n) => n[0]).slice(0, 2).join("").toUpperCase();
  const colorIndex = empId ? empId.charCodeAt(empId.length - 1) % AVATAR_COLORS.length : 0;
  const color = AVATAR_COLORS[colorIndex];
  const base = import.meta.env.VITE_API_URL?.replace("/api", "") || "http://localhost:5000";
  const sizeClass = size === "large" ? "w-12 h-12 text-base" : "w-10 h-10 text-sm";

  if (profilePhoto) {
    return (
      <div className={`relative ${sizeClass} flex-shrink-0`}>
        <img
          src={profilePhoto.startsWith("http") ? profilePhoto : `${base}/${profilePhoto}`}
          alt={name}
          className={`${sizeClass} rounded-full object-cover border-3 border-white shadow-md`}
          onError={(e) => { e.currentTarget.style.display = "none"; e.currentTarget.nextSibling.style.display = "flex"; }}
        />
        <div className={`${sizeClass} rounded-full ${color} items-center justify-center text-white font-bold absolute inset-0`} style={{ display: "none" }}>
          {initials}
        </div>
      </div>
    );
  }
  return (
    <div className={`${sizeClass} rounded-full ${color} flex items-center justify-center text-white font-bold flex-shrink-0 shadow-md`}>
      {initials}
    </div>
  );
};



// ─── Employee Card ────────────────────────────────────────────────────────────
const EmployeeCard = ({
  employee, isSelected, canSelect, onToggleSelect, onEdit, onDelete, onDocuments, onViewDetails,
}) => {
  const fullName = `${employee.firstName} ${employee.lastName}`;

  return (
    <div
      className={`relative bg-white rounded-2xl border shadow-sm overflow-hidden transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 group ${isSelected ? "border-indigo-400 ring-2 ring-indigo-200" : "border-gray-100"
        }`}
    >
      {/* Selection checkbox */}
      {canSelect && (
        <div className="absolute top-3 right-3 z-10">
          <input
            type="checkbox"
            aria-label={`Select ${fullName}`} checked={isSelected}
            onChange={() => onToggleSelect(employee._id)}
            className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shadow-sm"
          />
        </div>
      )}

      {/* Card body */}
      <div className="w-full text-left p-5 pb-3">
        {/* Avatar + basic info */}
        <div className="flex items-start gap-4">
          <Avatar name={fullName} empId={employee._id} profilePhoto={employee.profilePhoto} />
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-gray-900 break-words pr-4 group-hover:text-indigo-600 transition">
              {fullName}
            </h3>
            <p className="text-xs text-gray-500 break-words">{employee.designation || "—"}</p>
            <span className="inline-block mt-1.5 text-[10px] font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
              {employee.employeeId}
            </span>
          </div>
        </div>

        {/* Details grid */}
        <div className="wf-card-info mt-4 grid grid-cols-2 gap-2.5">
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <Building2 size={11} className="text-gray-400 flex-shrink-0" />
            <span className="break-words">{employee.department || "—"}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <Wallet size={11} className="text-gray-400 flex-shrink-0" />
            <span>{formatSalary(employee.salary)}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <Mail size={11} className="text-gray-400 flex-shrink-0" />
            <span className="break-words">{employee.email}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <Calendar size={11} className="text-gray-400 flex-shrink-0" />
            <span>{formatDate(employee.joiningDate)}</span>
          </div>
        </div>

        {/* Status */}
        <div className="wf-card-actions">
          <RoleBadge role={employee.role} />
          <StatusBadge status={employee.status} />
          <EmployeeActions employee={employee} {...{onEdit, onDelete, onDocuments, onViewDetails}} />
        </div>
      </div>
    </div>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────
/**
 * EmployeeGrid
 * Card/grid view alternative to EmployeeTable.
 * Same props interface for easy swapping.
 *
 * Props:
 *   employees     : array
 *   selectedIds   : Set<string>
 *   onToggleSelect: (id) => void
 *   onSelectAll   : () => void
 *   onEdit        : (employee) => void
 *   onDelete      : (employee) => void
 *   onDocuments   : (employee) => void
 *   onViewProfile : (employee) => void
 */
const EmployeeGrid = ({
  employees, selectedIds, onToggleSelect, onSelectAll,
  onEdit, onDelete, onDocuments, onViewDetails, canSelect = true,
}) => {
  if (employees.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <div className="w-16 h-16 bg-gray-100 rounded-2xl flex items-center justify-center mb-4">
          <Briefcase size={24} className="text-gray-400" />
        </div>
        <p className="text-sm font-medium text-gray-500">No employees found.</p>
        <p className="text-xs text-gray-400 mt-1">Try adjusting your search or filters.</p>
      </div>
    );
  }

  const allSelected = employees.length > 0 && employees.every((e) => selectedIds.has(e._id));
  const someSelected = employees.some((e) => selectedIds.has(e._id)) && !allSelected;

  return (
    <div>
      {/* Select all row */}
      {canSelect && <div className="flex items-center gap-3 px-1 mb-4">
        <label className="flex items-center gap-2 text-xs text-gray-500 cursor-pointer">
          <input
            type="checkbox"
            checked={allSelected}
            ref={(el) => { if (el) el.indeterminate = someSelected; }}
            onChange={onSelectAll}
            className="w-3.5 h-3.5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
          />
          Select all on this page
        </label>
        {selectedIds.size > 0 && (
          <span className="text-xs text-indigo-600 font-medium">{selectedIds.size} selected</span>
        )}
      </div>}

      {/* Grid */}
      <div className="wf-grid">
        {employees.map((emp) => (
          <EmployeeCard
            key={emp._id}
            employee={emp}
            isSelected={selectedIds.has(emp._id)}
            canSelect={canSelect}
            onToggleSelect={onToggleSelect}
            onEdit={onEdit}
            onDelete={onDelete}
            onDocuments={onDocuments}
            onViewDetails={onViewDetails}
          />
        ))}
      </div>
    </div>
  );
};

export default EmployeeGrid;
