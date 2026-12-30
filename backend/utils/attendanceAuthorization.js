import Employee from "../models/Employee.js";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const findAttendanceEmployeeForUser = async (user) => {
  if (!user?._id) return null;

  const linkedEmployee = await Employee.findOne({ userId: user._id });
  if (linkedEmployee) return linkedEmployee;

  const email = String(user.email || "").toLowerCase().trim();
  if (!email) return null;

  return Employee.findOne({ email, userId: null });
};

export const getAttendanceAccess = async (user) => {
  if (["Admin", "HR"].includes(user?.role)) {
    return { scope: "organization", employee: null };
  }

  const employee = await findAttendanceEmployeeForUser(user);
  if (!employee) return null;

  if (user.role === "Manager") {
    const department = String(employee.department || "").trim();
    if (!department) return null;
    return { scope: "department", employee, department };
  }

  if (user.role === "Employee") {
    return { scope: "self", employee };
  }

  return null;
};

export const getDepartmentAttendanceFilter = (department) => ({
  department: new RegExp(`^${escapeRegex(String(department || "").trim())}$`, "i"),
});
