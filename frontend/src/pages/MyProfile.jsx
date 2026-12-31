import { Link, useOutletContext } from "react-router-dom";
import { BriefcaseBusiness, CalendarDays, ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import EmployeeAvatar from "../components/employee/EmployeeAvatar";
import { getEmployeeDisplayName } from "../utils/employeeProfileDisplay";
import "./EmployeeProfile.css";

const fieldValue = (value) =>
  value === null || value === undefined || String(value).trim() === ""
    ? "Not provided"
    : value;

const formatDate = (value) => {
  if (!value) return "Not provided";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not provided";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
};

const formatSalary = (value) => {
  if (value === null || value === undefined || value === "") {
    return "Not provided";
  }
  const amount = Number(value);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(amount)
    : "Not provided";
};

const ProfileField = ({ label, value, icon: Icon }) => (
  <div className="employee-profile-field">
    <span className="employee-profile-field__label">
      {Icon && <Icon size={15} aria-hidden="true" />}
      {label}
    </span>
    <span className="employee-profile-field__value">{fieldValue(value)}</span>
  </div>
);

const getStatusClass = (status) => {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "active") return "employee-profile-status--active";
  if (normalized === "on leave") return "employee-profile-status--leave";
  if (normalized === "terminated") return "employee-profile-status--terminated";
  return "employee-profile-status--inactive";
};

const MyProfile = () => {
  const { user } = useAuth();
  const { employee, profileLoading, profileError, refetchProfile } =
    useOutletContext() || {};
  const displayName = getEmployeeDisplayName(employee, user);
  const employmentStatus = employee?.status || "Not provided";

  if (profileLoading && !employee) {
    return (
      <section className="employee-profile-page" aria-busy="true">
        <div className="employee-profile-loading">
          <span className="employee-profile-loading__spinner" aria-hidden="true" />
          <p>Loading your profile...</p>
        </div>
      </section>
    );
  }

  if (!employee) {
    return (
      <section className="employee-profile-page">
        <div className="employee-profile-message" role="alert">
          <h2>Profile unavailable</h2>
          <p>{profileError || "Your employee profile could not be loaded."}</p>
          <button
            className="employee-profile-button employee-profile-button--primary"
            type="button"
            onClick={refetchProfile}
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="employee-profile-page">
      <header className="employee-profile-banner">
        <div className="employee-profile-banner__identity">
          <EmployeeAvatar
            employee={employee}
            user={user}
            size="large"
            className="employee-profile-banner__avatar"
          />
          <div className="employee-profile-banner__copy">
            <p className="employee-profile-banner__eyebrow">Employee profile</p>
            <h2>{displayName}</h2>
            <p className="employee-profile-banner__role">
              {fieldValue(employee.designation)}
              <span aria-hidden="true">·</span>
              {fieldValue(employee.department)}
            </p>
            <div className="employee-profile-banner__meta">
              <span>
                Employee ID: <strong>{fieldValue(employee.employeeId)}</strong>
              </span>
              <span
                className={`employee-profile-status ${getStatusClass(employee.status)}`}
              >
                {employmentStatus}
              </span>
            </div>
          </div>
        </div>
        <Link
          className="employee-profile-button employee-profile-button--light"
          to="/edit-profile"
        >
          Edit Profile
        </Link>
      </header>

      <div className="employee-profile-grid">
        <section
          className="employee-profile-card"
          aria-labelledby="employee-personal-information"
        >
          <div className="employee-profile-card__heading">
            <span className="employee-profile-card__icon">
              <UserRound size={18} aria-hidden="true" />
            </span>
            <h3 id="employee-personal-information">Personal information</h3>
          </div>
          <div className="employee-profile-fields">
            <ProfileField label="Full name" value={displayName} />
            <ProfileField label="Email address" value={employee.email || user?.email} />
            <ProfileField label="Phone number" value={employee.phone} />
            <ProfileField label="Address" value={employee.address} />
          </div>
        </section>

        <section
          className="employee-profile-card"
          aria-labelledby="employee-employment-information"
        >
          <div className="employee-profile-card__heading">
            <span className="employee-profile-card__icon">
              <BriefcaseBusiness size={18} aria-hidden="true" />
            </span>
            <h3 id="employee-employment-information">Employment information</h3>
          </div>
          <div className="employee-profile-fields">
            <ProfileField
              label="Employee ID"
              value={employee.employeeId}
              icon={UserRound}
            />
            <ProfileField label="Department" value={employee.department} />
            <ProfileField label="Designation" value={employee.designation} />
            <ProfileField label="Employee role" value={employee.role || user?.role} />
            <ProfileField
              label="Joining date"
              value={formatDate(employee.joiningDate)}
              icon={CalendarDays}
            />
            <ProfileField label="Employment status" value={employmentStatus} />
            <ProfileField label="Salary" value={formatSalary(employee.salary)} />
          </div>
        </section>

        <section
          className="employee-profile-card employee-profile-card--security"
          aria-labelledby="employee-account-security"
        >
          <div className="employee-profile-card__heading">
            <span className="employee-profile-card__icon">
              <ShieldCheck size={18} aria-hidden="true" />
            </span>
            <h3 id="employee-account-security">Account security</h3>
          </div>
          <p className="employee-profile-security-note">
            Password changes are not available in the employee workspace.
          </p>
        </section>
      </div>
    </section>
  );
};

export default MyProfile;
