import { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut, UserRound, UserRoundPen } from "lucide-react";
import { Link } from "react-router-dom";
import EmployeeAvatar from "./EmployeeAvatar";
import { getEmployeeDisplayName } from "../../utils/employeeProfileDisplay";

const EmployeeProfileMenu = ({ user, employee, onSignOut }) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const itemRefs = useRef([]);
  const displayName = getEmployeeDisplayName(employee, user);
  const email = employee?.email || user?.email || "Email not provided";
  const role = employee?.role || user?.role || "Employee";

  useEffect(() => {
    if (isOpen) {
      itemRefs.current[0]?.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleOutsidePointer = (event) => {
      if (!menuRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsidePointer);
    return () => document.removeEventListener("mousedown", handleOutsidePointer);
  }, [isOpen]);

  const handleMenuKeyDown = (event) => {
    const itemCount = itemRefs.current.length;
    const currentIndex = itemRefs.current.indexOf(document.activeElement);

    if (event.key === "Escape") {
      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex = (currentIndex + direction + itemCount) % itemCount;
      itemRefs.current[nextIndex]?.focus();
      return;
    }

    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const targetIndex = event.key === "Home" ? 0 : itemCount - 1;
      itemRefs.current[targetIndex]?.focus();
    }
  };

  const closeMenu = () => setIsOpen(false);

  return (
    <div
      className="employee-profile-menu"
      ref={menuRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          closeMenu();
        }
      }}
    >
      <button
        className="employee-profile-menu__trigger"
        type="button"
        ref={triggerRef}
        onClick={() => setIsOpen((open) => !open)}
        aria-label={`Profile menu for ${displayName}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls="employee-profile-menu-panel"
      >
        <EmployeeAvatar employee={employee} user={user} size="small" />
        <span className="employee-profile-menu__trigger-copy">
          <span className="employee-profile-menu__trigger-name">{displayName}</span>
          <span className="employee-profile-menu__trigger-role">{role}</span>
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          className="employee-profile-menu__panel"
          id="employee-profile-menu-panel"
          role="menu"
          aria-label="Employee profile actions"
          onKeyDown={handleMenuKeyDown}
        >
          <div className="employee-profile-menu__identity">
            <EmployeeAvatar employee={employee} user={user} size="medium" />
            <span className="employee-profile-menu__identity-copy">
              <strong>{displayName}</strong>
              <span>{email}</span>
              <span>{role}</span>
            </span>
          </div>

          <div className="employee-profile-menu__divider" />

          <Link
            to="/my-profile"
            className="employee-profile-menu__item"
            role="menuitem"
            tabIndex={0}
            ref={(node) => {
              itemRefs.current[0] = node;
            }}
            onClick={closeMenu}
          >
            <UserRound size={18} aria-hidden="true" />
            <span>My Profile</span>
          </Link>
          <Link
            to="/edit-profile"
            className="employee-profile-menu__item"
            role="menuitem"
            tabIndex={0}
            ref={(node) => {
              itemRefs.current[1] = node;
            }}
            onClick={closeMenu}
          >
            <UserRoundPen size={18} aria-hidden="true" />
            <span>Edit Profile</span>
          </Link>
          <button
            type="button"
            className="employee-profile-menu__item employee-profile-menu__item--sign-out"
            role="menuitem"
            tabIndex={0}
            ref={(node) => {
              itemRefs.current[2] = node;
            }}
            onClick={() => {
              closeMenu();
              onSignOut();
            }}
          >
            <LogOut size={18} aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default EmployeeProfileMenu;
