const companyDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Colombo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export const getCompanyDateKey = (date = new Date()) => {
  const parts = Object.fromEntries(
    companyDateFormatter.formatToParts(date).map(({ type, value }) => [type, value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};

export const getCompanySeconds = (date) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Colombo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const value = (type) => Number(parts.find((part) => part.type === type)?.value || 0);
  return value("hour") * 3600 + value("minute") * 60 + value("second");
};

export const formatCompanyDate = (date) =>
  new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);

export const formatCompanyTime = (date) =>
  new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date);
