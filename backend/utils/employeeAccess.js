import Employee from "../models/Employee.js";

export const employeeDirectoryFields = [
  "_id",
  "firstName",
  "lastName",
  "employeeId",
  "department",
  "designation",
  "profilePhoto",
];

export const employeeSelfProfileFields = [
  "_id",
  "firstName",
  "lastName",
  "employeeId",
  "email",
  "role",
  "phone",
  "department",
  "designation",
  "salary",
  "joiningDate",
  "address",
  "profilePhoto",
  "status",
];

const employeeTeamFields = [...employeeDirectoryFields, "status"];

const normalizeDepartment = (department) =>
  String(department || "").trim().toLowerCase();

export const findEmployeeForUser = async (user) => {
  if (!user) return null;

  if (user._id) {
    const employeeByUserId = await Employee.findOne({ userId: user._id });
    if (employeeByUserId) return employeeByUserId;
  }

  const email = String(user.email || "").toLowerCase().trim();
  return email ? Employee.findOne({ email }) : null;
};

export const getEmployeeVisibility = async (user, employee) => {
  if (!user || !employee) return null;

  if (["Admin", "HR"].includes(user.role)) return "full";

  const ownEmployee = await findEmployeeForUser(user);
  if (user.role === "Employee") {
    return ownEmployee && String(ownEmployee._id) === String(employee._id)
      ? "self"
      : "directory";
  }

  if (user.role === "Manager") {
    const ownDepartment = normalizeDepartment(ownEmployee?.department);
    const targetDepartment = normalizeDepartment(employee.department);
    return ownDepartment && ownDepartment === targetDepartment
      ? "team"
      : null;
  }

  return null;
};

export const toEmployeeResponse = (employee, visibility) => {
  const value = typeof employee?.toObject === "function"
    ? employee.toObject()
    : employee;
  const fields = visibility === "full"
    ? Object.keys(value || {})
    : visibility === "self"
      ? employeeSelfProfileFields
      : visibility === "team"
        ? employeeTeamFields
        : employeeDirectoryFields;

  return Object.fromEntries(
    fields
      .filter((field) => Object.prototype.hasOwnProperty.call(value || {}, field))
      .map((field) => [field, value[field]])
  );
};

export const getEmployeeDirectoryFilter = async (user) => {
  if (user?.role !== "Manager") return {};

  const ownEmployee = await findEmployeeForUser(user);
  const department = String(ownEmployee?.department || "").trim();
  if (!department) return null;

  return { department: new RegExp(`^${department.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") };
};
