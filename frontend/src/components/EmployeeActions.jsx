import { useId, useRef } from "react";
import { Ellipsis, Eye, Files, Pencil, Trash2 } from "lucide-react";

export function EmployeeActions({ employee, onViewDetails, onDocuments, onEdit, onDelete }) {
  const id = useId();
  const trigger = useRef(null);
  const actions = [
    [Eye, "View details", onViewDetails],
    [Files, "Documents", onDocuments],
    [Pencil, "Edit employee", onEdit],
    [Trash2, "Delete employee", onDelete],
  ].filter(([, , action]) => action);

  function position(event) {
    if (event.newState !== "open") return;
    const menu = event.currentTarget;
    const rect = trigger.current.getBoundingClientRect();
    menu.style.left = Math.max(8, rect.right - menu.offsetWidth) + "px";
    menu.style.top = (rect.bottom + menu.offsetHeight + 12 > window.innerHeight
      ? Math.max(8, rect.top - menu.offsetHeight - 4) : rect.bottom + 4) + "px";
    menu.firstElementChild.focus({ preventScroll: true });
  }

  function navigate(event) {
    const items = [...event.currentTarget.children];
    const index = items.indexOf(event.target);
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      items[(next + items.length) % items.length].focus();
    }
  }

  return (
    <div className="wf-more">
      <button ref={trigger} popoverTarget={id} aria-label={`Actions for ${employee.firstName} ${employee.lastName}`}>
        <Ellipsis size={19} />
      </button>
      <div popover="auto" id={id} className="wf-menu" onToggle={position} onKeyDown={navigate}
        onBlur={e => {
          if (!e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== trigger.current) e.currentTarget.hidePopover();
        }}>
        {actions.map(([Icon, text, action]) => (
          <button key={text} className={action === onDelete ? "text-red-700" : ""}
            onClick={e => {
              e.currentTarget.parentElement.hidePopover();
              trigger.current.focus({ preventScroll: true });
              action(employee);
            }}>
            <Icon size={15} /> {text}
            {action === onDocuments && employee.documents?.length > 0 && <span>{employee.documents.length}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

export function StatusBadge({ status }) {
  return <span className="wf-status" data-status={status}>{status}</span>;
}

export function RoleBadge({ role }) {
  return <span className="wf-role" data-role={role}>{role || "Employee"}</span>;
}
