import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Bell, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck,
  Clock3, LayoutDashboard, LogOut, Menu, UserCheck, Users, Wallet,
} from "lucide-react";
import { useBadges } from "../../context/BadgeContext";
import useTaskCapabilities from "../../hooks/useTaskCapabilities";
import Sidebar from "../common/Sidebar";
import EmployeeAvatar from "../employee/EmployeeAvatar";
import "../employee/EmployeeWorkspaceLayout.css";
import "./AdminWorkspace.css";

const SIDEBAR_STORAGE_KEY = "semsAdminSidebarCollapsed";

function AccountMenu({ user, displayName, onSignOut }) {
  const menu = useRef(null);
  useEffect(() => {
    const closeOutside = event => {
      if (menu.current && !menu.current.contains(event.target)) menu.current.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  return (
    <details className="employee-profile-menu" ref={menu}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={event => {
        if (event.key === "Escape") {
          menu.current.open = false;
          menu.current.querySelector("summary").focus();
        }
      }}>
      <summary className="employee-profile-menu__trigger" aria-label={`Account menu for ${displayName}`}>
        <EmployeeAvatar employee={user.employee} user={user} size="small" />
        <span className="employee-profile-menu__trigger-copy">
          <span className="employee-profile-menu__trigger-name">{displayName}</span>
          <span className="employee-profile-menu__trigger-role">{user.role}</span>
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="employee-profile-menu__panel">
        <div className="employee-profile-menu__identity">
          <EmployeeAvatar employee={user.employee} user={user} />
          <span className="employee-profile-menu__identity-copy">
            <strong>{displayName}</strong><span>{user.email}</span><span>{user.role}</span>
          </span>
        </div>
        <div className="employee-profile-menu__divider" />
        <button type="button" className="employee-profile-menu__item employee-profile-menu__item--sign-out"
          onClick={onSignOut}>
          <LogOut size={18} aria-hidden="true" />Sign out
        </button>
      </div>
    </details>
  );
}

export default function AdminWorkspaceLayout({ user, onSignOut, children }) {
  const location = useLocation();
  const { canManageTasks } = useTaskCapabilities();
  const { unreadNotifications, activeTasks, pendingRegistrations } = useBadges();
  const counts = {
    "/notifications": unreadNotifications,
    "/registrations": pendingRegistrations,
    "/tasks/manage": activeTasks,
    "/tasks": activeTasks,
  };
  const taskNavItems =
    user?.role === "Admin" || canManageTasks
      ? [
          {
            icon: ClipboardCheck,
            label: "Task Management",
            path: "/tasks/manage",
          },
        ]
      : [
          {
            icon: ClipboardCheck,
            label: "My Tasks",
            path: "/tasks",
          },
        ];

  const navItems = [
    { icon: LayoutDashboard, label: "Dashboard", path: "/" },

    ...(user?.role !== "Employee"
      ? [{ icon: Users, label: "Employees", path: "/employees" }]
      : []),

    ...(user?.role === "Admin"
      ? [{ icon: UserCheck, label: "Approvals", path: "/registrations" }]
      : []),

    { icon: Clock3, label: "Attendance", path: "/attendance" },

    { icon: CalendarDays, label: "Leaves", path: "/leaves" },
    { icon: Wallet, label: "Payroll", path: "/payroll" },
    ...taskNavItems,
    { icon: Bell, label: "Notifications", path: "/notifications" },
  ];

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
  const displayName = user?.name || user?.email || user?.role;
  const title = navItems.find(item => item.path === location.pathname)?.label
    || (location.pathname.startsWith("/employees/") ? "Employee details" : null)
    || ({ "/issues": "Issues", "/my-tasks": "My Tasks", "/tasks": "My Tasks" })[location.pathname]
    || "Dashboard";
  const year = new Date().getFullYear();

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(isCollapsed));
  }, [isCollapsed]);

  const closeMobileMenu = useCallback(
    (restoreFocus = true) => {
      setMobileDrawer(current => ({ ...current, open: false }));
      if (restoreFocus) {
        window.requestAnimationFrame(() => mobileMenuButtonRef.current?.focus());
      }
    },
    [setMobileDrawer, mobileMenuButtonRef]
  );

  useEffect(() => {
    if (!isMobileOpen) return undefined;

    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (desktop.matches) closeMobileMenu(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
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
      desktop.removeEventListener("change", closeOnDesktop);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMobileOpen, closeMobileMenu]);

  const handleNavigation = () => {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      closeMobileMenu();
    }
  };

  if (!user) return null;
  const visibleUnreadCount = unreadNotifications > 99 ? "99+" : unreadNotifications;
  return (
    <div
      className="employee-workspace admin-workspace"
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

      <Sidebar
        items={navItems.map(item => ({ ...item, count: counts[item.path] }))}
        user={user}
        displayName={displayName}
        sidebarRef={sidebarRef}
        isMobileOpen={isMobileOpen}
        closeMobileMenu={closeMobileMenu}
        handleNavigation={handleNavigation}
      />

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
                aria-controls="admin-navigation"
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
                <AccountMenu key={location.pathname} user={user} displayName={displayName} onSignOut={onSignOut} />
              </div>
            </div>
          </div>
        </header>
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
