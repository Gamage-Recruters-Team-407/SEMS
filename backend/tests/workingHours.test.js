import assert from "node:assert/strict";
import test from "node:test";
import {
  getEmployeeWorkingAccess,
  getCompanyMinutes,
  getCompanySeconds,
  getCompanyDateTimeInstant,
  WORKING_HOURS,
} from "../config/workingHours.js";

test("employee login boundaries include exact seconds in Asia/Colombo", () => {
  const employee = { role: "Employee" };
  assert.equal(getEmployeeWorkingAccess(employee, new Date("2027-01-04T02:29:59.000Z")).allowed, false);
  assert.equal(getEmployeeWorkingAccess(employee, new Date("2027-01-04T02:30:00.000Z")).allowed, true);
  assert.equal(getEmployeeWorkingAccess(employee, new Date("2027-01-04T02:45:00.000Z")).allowed, true);
  assert.equal(getEmployeeWorkingAccess(employee, new Date("2027-01-04T11:59:59.000Z")).allowed, true);
  assert.equal(getEmployeeWorkingAccess(employee, new Date("2027-01-04T12:00:00.000Z")).allowed, false);
});

test("administrator login is never restricted", () => {
  assert.equal(getEmployeeWorkingAccess({ role: "Admin" }, new Date("2027-01-04T12:30:00.000Z")).allowed, true);
  assert.equal(getEmployeeWorkingAccess({ role: "HR" }, new Date("2027-01-04T01:00:00.000Z")).allowed, true);
  assert.equal(getEmployeeWorkingAccess({ role: "HR" }, new Date("2027-01-04T12:30:00.000Z")).allowed, true);
});

test("early checkout blocks the remainder of the company-local day", () => {
  const employee = {
    role: "Employee",
    earlyCheckoutRestrictedDate: "2027-01-04",
  };
  assert.equal(
    getEmployeeWorkingAccess(employee, new Date("2027-01-04T08:00:00.000Z")).code,
    "EARLY_CHECKOUT_RESTRICTION"
  );
});

test("attendance and login boundaries are centralized", () => {
  assert.equal(WORKING_HOURS.loginStartMinutes, 480);
  assert.equal(WORKING_HOURS.checkInStartMinutes, 510);
  assert.equal(WORKING_HOURS.onTimeDeadlineMinutes, 570);
  assert.equal(WORKING_HOURS.workEndMinutes, 1050);
  assert.equal(getCompanyMinutes(new Date("2027-01-04T04:00:00.000Z")), 570);
  assert.equal(getCompanySeconds(new Date("2027-01-04T04:00:00.000Z")), 570 * 60);
  assert.equal(
    getCompanyDateTimeInstant("2027-01-04", "17:30").toISOString(),
    "2027-01-04T12:00:00.000Z"
  );
});

test("same-day early checkout restriction expires at Colombo midnight", () => {
  const employee = {
    role: "Employee",
    earlyCheckoutRestrictedDate: "2027-01-04",
  };
  assert.equal(
    getEmployeeWorkingAccess(employee, new Date("2027-01-04T11:59:59.000Z")).allowed,
    false
  );
  assert.equal(
    getEmployeeWorkingAccess(employee, new Date("2027-01-05T02:30:00.000Z")).allowed,
    true
  );
});
