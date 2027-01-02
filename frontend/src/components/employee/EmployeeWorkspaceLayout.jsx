import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  LayoutDashboard,
  Menu,
  Wallet,
  X,
} from "lucide-react";
import { useBadges } from "../../context/BadgeContext";
import { usePresence } from "../../context/PresenceContext";
import BreakNotification from "../common/BreakNotification";
import EmployeeAvatar from "./EmployeeAvatar";
import EmployeeProfileMenu from "./EmployeeProfileMenu";
import { getEmployeeDisplayName } from "../../utils/employeeProfileDisplay";
import "./EmployeeWorkspaceLayout.css";

const SIDEBAR_STORAGE_KEY = "semsEmployeeSidebarCollapsed";

const employeeNavigation = [
  { label: "Dashboard", path: "/", icon: LayoutDashboard },
  { label: "Attendance", path: "/attendance", icon: Clock3 },
  { label: "Leaves", path: "/leaves", icon: CalendarDays },
  { label: "Payroll", path: "/payroll", icon: Wallet },
  { label: "My Tasks", path: "/tasks", icon: ClipboardCheck },
  { label: "Notifications", path: "/notifications", icon: Bell },
];

const getPageTitle = (pathname) => {
  const routes = [
    ["/edit-profile", "Edit Profile"],
    ["/my-profile", "My Profile"],
    ["/tasks/manage", "Task Management"],
    ["/attendance", "Attendance"],
    ["/notifications", "Notifications"],
    ["/payroll", "Payroll"],
    ["/leaves", "Leaves"],
    ["/tasks", "My Tasks"],
    ["/my-tasks", "My Tasks"],
    ["/issues", "Issues"],
  ];

  return routes.find(([path]) => pathname === path || pathname.startsWith(`${path}/`))?.[1]
    || "Dashboard";
};

const EmployeeWorkspaceLayout = ({
  user,
  employee,
  attendance,
  onSignOut,
  children,
}) => {
  const location = useLocation();
  const { unreadNotifications, activeTasks } = useBadges();
  const { onlineStatus, wsStatus, breakStatus } = usePresence();
  const [mobileDrawer, setMobileDrawer] = useState({
    pathname: location.pathname,
    open: false,
  });
  const isMobileOpen =
    mobileDrawer.pathname === location.pathname && mobileDrawer.open;
  const [isCollapsed, setIsCollapsed] = useState(
    () =>
      typeof window !== "undefined" &&
      window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true"
  );
  const mobileMenuButtonRef = useRef(null);
  const sidebarRef = useRef(null);
  const displayName = getEmployeeDisplayName(employee, user);
  const role = employee?.role || user?.role || "Employee";
  const title = getPageTitle(location.pathname);
  const year = new Date().getFullYear();

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(isCollapsed));
  }, [isCollapsed]);

  const closeMobileMenu = useCallback(
    (restoreFocus = true) => {
      setMobileDrawer({ pathname: location.pathname, open: false });
      if (restoreFocus) {
        window.requestAnimationFrame(() => mobileMenuButtonRef.current?.focus());
      }
    },
    [location.pathname]
  );

  useEffect(() => {
    if (!isMobileOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMobileMenu();
        return;
      }

      if (event.key !== "Tab" || !sidebarRef.current) return;

      const focusableItems = Array.from(
        sidebarRef.current.querySelectorAll(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((item) => item.getClientRects().length > 0);
      const firstItem = focusableItems[0];
      const lastItem = focusableItems[focusableItems.length - 1];

      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem?.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    window.requestAnimationFrame(() => {
      sidebarRef.current
        ?.querySelector("[data-drawer-autofocus='true']")
        ?.focus();
    });

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMobileOpen, closeMobileMenu]);

  const handleNavigation = () => {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      closeMobileMenu();
    }
  };

  const presenceText = onlineStatus || "Offline";
  const normalizedPresence = presenceText.toLowerCase();
  const isOnBreak = Boolean(breakStatus?.isOnBreak) ||
    normalizedPresence === "on_break" ||
    ["breakfast", "lunch", "tea time"].includes(normalizedPresence);
  const presenceKind = isOnBreak
    ? "break"
    : ["online", "offline", "connecting", "reconnecting", "unavailable"].includes(normalizedPresence)
      ? normalizedPresence
      : "unavailable";
  const presenceLabel = isOnBreak ? "On break" : presenceText;
  const presenceDescription = isOnBreak
    ? `On break${breakStatus?.currentBreak?.label ? ` · ${breakStatus.currentBreak.label}` : ""}`
    : presenceText;
  const presenceConnection = {
    connecting: "Connecting",
    reconnecting: "Reconnecting",
    unavailable: "Unavailable",
    disconnected: "Unavailable",
  }[wsStatus];
  const visibleUnreadCount =
    unreadNotifications > 99 ? "99+" : unreadNotifications;
  const visibleTaskCount = activeTasks > 99 ? "99+" : activeTasks;

  return (
    <div
      className="employee-workspace"
      data-collapsed={isCollapsed}
      data-route={location.pathname}
    >
      {isMobileOpen && (
        <button
          className="employee-workspace__drawer-backdrop"
          type="button"
          aria-label="Close navigation menu"
          onClick={() => closeMobileMenu()}
        />
      )}

      <aside
        className={`employee-workspace__sidebar${isMobileOpen ? " employee-workspace__sidebar--open" : ""}`}
        ref={sidebarRef}
        aria-label="Employee workspace navigation"
        aria-modal={isMobileOpen ? "true" : undefined}
        role={isMobileOpen ? "dialog" : "complementary"}
      >
        <div className="employee-workspace__sidebar-top">
          <div className="employee-workspace__brand-row">
            <Link
              className="employee-workspace__brand"
              to="/"
              onClick={handleNavigation}
              aria-label="SEMS employee dashboard"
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
            id="employee-workspace-navigation"
            aria-label="Employee navigation"
          >
            {employeeNavigation.map(({ label, path, icon: Icon }) => {
              const badge =
                label === "Notifications"
                  ? unreadNotifications
                  : label === "My Tasks"
                    ? activeTasks
                    : 0;
              const visibleBadge =
                label === "Notifications"
                  ? visibleUnreadCount
                  : visibleTaskCount;

              return (
                <NavLink
                  key={path}
                  to={path}
                  end={path === "/"}
                  onClick={handleNavigation}
                  className={({ isActive }) =>
                    `employee-workspace__nav-link${isActive ? " employee-workspace__nav-link--active" : ""}`
                  }
                  aria-label={label}
                  title={label}
                  data-tooltip={label}
                >
                  <span className="employee-workspace__nav-icon">
                    <Icon size={20} aria-hidden="true" />
                    {badge > 0 && (
                      <span
                        className="employee-workspace__nav-badge"
                        aria-label={`${badge} ${label === "Notifications" ? "unread notifications" : "active tasks"}`}
                      >
                        {visibleBadge}
                      </span>
                    )}
                  </span>
                  <span className="employee-workspace__nav-label">{label}</span>
                  {badge > 0 && (
                    <span
                      className="employee-workspace__nav-count"
                      aria-hidden="true"
                    >
                      {visibleBadge}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <Link
          className="employee-workspace__sidebar-identity"
          to="/my-profile"
          onClick={handleNavigation}
          title={`My Profile: ${displayName}`}
        >
          <EmployeeAvatar employee={employee} user={user} size="small" />
          <span className="employee-workspace__sidebar-identity-copy">
            <span>{displayName}</span>
            <span>{role}</span>
          </span>
        </Link>
      </aside>

      <div className="employee-workspace__main">
        <header className="employee-workspace__header">
          <div className="employee-workspace__header-inner">
            <div className="employee-workspace__header-title">
              <button
                className="employee-workspace__menu-toggle employee-workspace__menu-toggle--mobile"
                type="button"
                ref={mobileMenuButtonRef}
                onClick={() =>
                  setMobileDrawer({ pathname: location.pathname, open: true })
                }
                aria-label="Open navigation menu"
                aria-expanded={isMobileOpen}
                aria-controls="employee-workspace-navigation"
              >
                <Menu size={20} aria-hidden="true" />
              </button>
              <button
                className="employee-workspace__menu-toggle employee-workspace__menu-toggle--desktop"
                type="button"
                onClick={() => setIsCollapsed((collapsed) => !collapsed)}
                aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!isCollapsed}
                title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                {isCollapsed ? (
                  <ChevronRight size={20} aria-hidden="true" />
                ) : (
                  <ChevronLeft size={20} aria-hidden="true" />
                )}
              </button>
              <h1>{title}</h1>
            </div>

            <div className="employee-workspace__header-utilities">
              <div className="employee-workspace__header-status">
                <div className="employee-workspace__attendance">{attendance}</div>
                <div
                  className={`employee-workspace__presence employee-workspace__presence--${presenceKind}`}
                  title={`Presence: ${presenceDescription}`}
                  aria-label={`Presence: ${presenceDescription}`}
                >
                  <span aria-hidden="true" />
                  <span>Presence</span>
                  <strong>{presenceLabel}</strong>
                  {isOnBreak && wsStatus !== "connected" && (
                    <small>{presenceConnection || "Unavailable"}</small>
                  )}
                </div>
              </div>

              <div className="employee-workspace__header-actions">
                <NavLink
                  to="/notifications"
                  className="employee-workspace__notification-link"
                  aria-label={
                    unreadNotifications > 0
                      ? `Notifications, ${unreadNotifications} unread`
                      : "Notifications"
                  }
                  title="Notifications"
                >
                  <Bell size={20} aria-hidden="true" />
                  {unreadNotifications > 0 && (
                    <span aria-hidden="true">
                      {visibleUnreadCount}
                    </span>
                  )}
                </NavLink>
                <EmployeeProfileMenu
                  user={user}
                  employee={employee}
                  onSignOut={onSignOut}
                />
              </div>
            </div>
          </div>
        </header>

        <BreakNotification />
        <main className="employee-workspace__content">{children}</main>

        <footer className="employee-workspace__footer">
          <div className="employee-workspace__footer-brand">
            <span className="employee-workspace__footer-logo">
              <img src="/branding/sems-icon.png" alt="" />
            </span>
            <span>Smart Employee Management System</span>
          </div>
          <p>
            © <time dateTime={String(year)}>{year}</time> SEMS. All rights reserved.
          </p>
        </footer>
      </div>

    </div>
  );
};

export default EmployeeWorkspaceLayout;
