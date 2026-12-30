import Employee from "../models/Employee.js";
import { getEmployeeVisibility } from "../utils/employeeAccess.js";

const findTargetEmployee = async (req, res) => {
  if (!/^[0-9a-fA-F]{24}$/.test(req.params.id || "")) {
    res.status(400).json({ message: "Invalid employee ID" });
    return null;
  }

  const employee = await Employee.findById(req.params.id);
  if (!employee) {
    res.status(404).json({ message: "Employee not found" });
    return null;
  }

  return employee;
};

export const authorizeEmployeeTaskAccess = async (req, res, next) => {
  try {
    const employee = await findTargetEmployee(req, res);
    if (!employee) return;

    const visibility = await getEmployeeVisibility(req.user, employee);
    if (!visibility || (req.user.role === "Employee" && visibility !== "self")) {
      return res.status(404).json({ message: "Employee not found" });
    }

    req.employeeTarget = employee;
    return next();
  } catch (error) {
    return next(error);
  }
};

export const authorizeEmployeePhotoUpdate = async (req, res, next) => {
  try {
    const employee = await findTargetEmployee(req, res);
    if (!employee) return;

    const visibility = await getEmployeeVisibility(req.user, employee);
    if (visibility !== "full" && visibility !== "self") {
      return res.status(404).json({ message: "Employee not found" });
    }

    req.employeeTarget = employee;
    return next();
  } catch (error) {
    return next(error);
  }
};
