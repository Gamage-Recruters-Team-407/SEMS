export const getEmployeeDisplayName = (employee, user) => {
  const employeeName = [employee?.firstName, employee?.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return employeeName || user?.name || user?.email || "Employee";
};

export const getEmployeeInitials = (name) => {
  const words = String(name || "Employee").trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return words[0].slice(0, 2).toUpperCase();
};

export const getEmployeePhotoUrl = (photoPath) => {
  if (!photoPath) return null;
  if (/^https?:\/\//i.test(photoPath)) return photoPath;

  const normalizedPath = String(photoPath).replace(/^\/+/, "");
  const configuredBase = import.meta.env.VITE_API_URL
    ?.replace(/\/api\/?$/i, "")
    .replace(/\/$/, "");
  const baseUrl = configuredBase || "http://localhost:5000";

  return `${baseUrl}/${normalizedPath}`;
};
