const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "LKR",
  maximumFractionDigits: 2,
});

export const formatPayrollAmount = value => currency.format(value || 0).replace("LKR", "Rs.");
