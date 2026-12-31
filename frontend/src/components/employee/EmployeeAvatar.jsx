import { useState } from "react";
import {
  getEmployeeDisplayName,
  getEmployeeInitials,
  getEmployeePhotoUrl,
} from "../../utils/employeeProfileDisplay";

const EmployeeAvatar = ({
  employee,
  user,
  size = "medium",
  photoUrl,
  className = "",
}) => {
  const name = getEmployeeDisplayName(employee, user);
  const source =
    photoUrl === undefined
      ? getEmployeePhotoUrl(employee?.profilePhoto)
      : photoUrl;
  const [unavailableSource, setUnavailableSource] = useState(null);
  const imageUnavailable = source && unavailableSource === source;

  return (
    <span
      className={`employee-avatar employee-avatar--${size} ${className}`.trim()}
      role="img"
      aria-label={source && !imageUnavailable ? `Profile photo of ${name}` : `${name} initials`}
    >
      {source && !imageUnavailable ? (
        <img
          src={source}
          alt=""
          onError={() => setUnavailableSource(source)}
        />
      ) : (
        <span aria-hidden="true">{getEmployeeInitials(name)}</span>
      )}
    </span>
  );
};

export default EmployeeAvatar;
