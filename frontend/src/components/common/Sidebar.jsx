import { Link, NavLink } from "react-router-dom";
import { X } from "lucide-react";
import EmployeeAvatar from "../employee/EmployeeAvatar";

export default function Sidebar({
  items, user, displayName, sidebarRef, isMobileOpen, closeMobileMenu, handleNavigation,
}) {
  return (
    <aside
      className={`employee-workspace__sidebar${isMobileOpen ? " employee-workspace__sidebar--open" : ""}`}
      ref={sidebarRef}
      aria-label="Workspace navigation"
      aria-modal={isMobileOpen ? "true" : undefined}
      role={isMobileOpen ? "dialog" : "complementary"}
    >
      <div className="employee-workspace__sidebar-top">
        <div className="employee-workspace__brand-row">
          <Link
            className="employee-workspace__brand"
            to="/"
            onClick={handleNavigation}
            aria-label="SEMS dashboard"
          >
            <span className="employee-workspace__brand-full">
              <img src="/branding/sems-logo.png" alt="" />
            </span>
            <span className="employee-workspace__brand-mark">
              <img src="/branding/sems-icon.png" alt="" />
            </span>
          </Link>
          <button
            className="employee-workspace__drawer-close"
            type="button"
            onClick={() => closeMobileMenu()}
            aria-label="Close navigation menu"
            data-drawer-autofocus="true"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <nav
          className="employee-workspace__navigation"
          id="admin-navigation"
          aria-label="Main navigation"
        >
          {items.map(({ label, path, icon: Icon, count }) => (
            <NavLink
              key={path}
              to={path}
              end={path === "/"}
              onClick={handleNavigation}
              className={({ isActive }) =>
                `employee-workspace__nav-link${isActive ? " employee-workspace__nav-link--active" : ""}`
              }
              aria-label={count ? `${label}, ${count}` : label}
              data-tooltip={label}
              title={label}
            >
              <span className="employee-workspace__nav-icon">
                <Icon size={20} aria-hidden="true" />
                {count > 0 && <span className="employee-workspace__nav-badge">{count}</span>}
              </span>
              <span className="employee-workspace__nav-label">{label}</span>
              {count > 0 && <span className="employee-workspace__nav-count">{count}</span>}
            </NavLink>
          ))}
        </nav>
      </div>
      <div className="employee-workspace__sidebar-identity">
        <EmployeeAvatar user={user} employee={user.employee} size="small" />
        <span className="employee-workspace__sidebar-identity-copy">
          <span>{displayName}</span>
          <span>{user.role}</span>
        </span>
      </div>
    </aside>
  );
}
