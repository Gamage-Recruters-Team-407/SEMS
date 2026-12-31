import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, LoaderCircle, UserRound } from "lucide-react";
import { Link, useOutletContext } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import EmployeeAvatar from "../components/employee/EmployeeAvatar";
import {
  getEmployeeDisplayName,
  getEmployeePhotoUrl,
} from "../utils/employeeProfileDisplay";
import {
  updateEmployee,
  uploadProfilePhoto,
} from "../services/employeeService";
import { notifyEmployeeProfileUpdated } from "../utils/employeeProfileEvents";
import "./EmployeeProfile.css";

const MAX_PROFILE_PHOTO_BYTES = 2 * 1024 * 1024;
const PROFILE_PHOTO_TYPES = ["image/jpeg", "image/png"];

const getErrorMessage = (error) =>
  error.response?.data?.message ||
  error.message ||
  "Your profile could not be updated. Please try again.";

const EditEmployeeProfile = () => {
  const { user } = useAuth();
  const { employee, profileLoading, profileError } = useOutletContext() || {};
  const [values, setValues] = useState({ phone: "", address: "" });
  const [initialValues, setInitialValues] = useState({ phone: "", address: "" });
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [photoError, setPhotoError] = useState("");
  const [photoSuccess, setPhotoSuccess] = useState("");
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const fileInputRef = useRef(null);
  const initializedEmployeeId = useRef(null);
  const displayName = getEmployeeDisplayName(employee, user);

  useEffect(() => {
    if (!employee?._id || initializedEmployeeId.current === employee._id) return;

    initializedEmployeeId.current = employee._id;
    const nextValues = {
      phone: employee.phone || "",
      address: employee.address || "",
    };
    setValues(nextValues);
    setInitialValues(nextValues);
  }, [employee?._id, employee?.phone, employee?.address]);

  const previewUrl = useMemo(
    () => (selectedPhoto ? URL.createObjectURL(selectedPhoto) : undefined),
    [selectedPhoto]
  );

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl]
  );

  const normalizedValues = {
    phone: values.phone.trim(),
    address: values.address.trim(),
  };
  const isDirty =
    normalizedValues.phone !== initialValues.phone ||
    normalizedValues.address !== initialValues.address;
  const currentPhotoUrl = getEmployeePhotoUrl(employee?.profilePhoto);

  const handleFieldChange = (event) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    setFormError("");
    setFormSuccess("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    setFormSuccess("");

    if (normalizedValues.phone.length > 20) {
      setFormError("Phone number must not exceed 20 characters.");
      return;
    }

    if (normalizedValues.address.length > 200) {
      setFormError("Address must not exceed 200 characters.");
      return;
    }

    const updateData = {};
    if (normalizedValues.phone !== initialValues.phone) {
      updateData.phone = normalizedValues.phone;
    }
    if (normalizedValues.address !== initialValues.address) {
      updateData.address = normalizedValues.address;
    }
    if (Object.keys(updateData).length === 0) return;

    setIsSaving(true);
    try {
      const result = await updateEmployee(employee._id, updateData);
      if (!result?.success || !result.data) {
        throw new Error(result?.message || "The profile update was not confirmed.");
      }

      const savedValues = {
        phone: result.data.phone ?? normalizedValues.phone,
        address: result.data.address ?? normalizedValues.address,
      };
      setValues(savedValues);
      setInitialValues(savedValues);
      setFormSuccess(result.message || "Profile updated successfully.");
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handlePhotoSelection = (event) => {
    const file = event.target.files?.[0];
    setPhotoError("");
    setPhotoSuccess("");

    if (!file) return;
    if (!PROFILE_PHOTO_TYPES.includes(file.type)) {
      setSelectedPhoto(null);
      event.target.value = "";
      setPhotoError("Choose a JPG or PNG image.");
      return;
    }
    if (file.size > MAX_PROFILE_PHOTO_BYTES) {
      setSelectedPhoto(null);
      event.target.value = "";
      setPhotoError("Profile photos must be 2 MB or smaller.");
      return;
    }

    setSelectedPhoto(file);
  };

  const handlePhotoUpload = async () => {
    if (!selectedPhoto || !employee?._id) return;

    setPhotoError("");
    setPhotoSuccess("");
    setIsUploadingPhoto(true);
    try {
      const result = await uploadProfilePhoto(employee._id, selectedPhoto);
      if (!result?.success || !result.data) {
        throw new Error(result?.message || "The photo upload was not confirmed.");
      }

      notifyEmployeeProfileUpdated(result.data);
      setSelectedPhoto(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setPhotoSuccess(result.message || "Profile photo updated successfully.");
    } catch (error) {
      setPhotoError(getErrorMessage(error));
    } finally {
      setIsUploadingPhoto(false);
    }
  };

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
          <Link
            className="employee-profile-button employee-profile-button--secondary"
            to="/my-profile"
          >
            Return to My Profile
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="employee-profile-page employee-profile-edit">
      <div className="employee-profile-edit__intro">
        <div>
          <p className="employee-profile-eyebrow">Personal details</p>
          <h2>Edit Profile</h2>
          <p>Update the contact information available for your account.</p>
        </div>
        <Link
          className="employee-profile-button employee-profile-button--secondary"
          to="/my-profile"
        >
          Cancel
        </Link>
      </div>

      <div className="employee-profile-edit-grid">
        <form className="employee-profile-card employee-profile-edit-form" onSubmit={handleSubmit}>
          <div className="employee-profile-card__heading">
            <span className="employee-profile-card__icon">
              <UserRound size={18} aria-hidden="true" />
            </span>
            <h3>Contact information</h3>
          </div>

          <div className="employee-profile-form-fields">
            <div className="employee-profile-control">
              <label htmlFor="employee-edit-name">Full name</label>
              <input
                id="employee-edit-name"
                type="text"
                value={displayName}
                readOnly
                autoComplete="name"
              />
              <span className="employee-profile-control__hint">
                Contact HR to update your name.
              </span>
            </div>

            <div className="employee-profile-control">
              <label htmlFor="employee-edit-email">Email address</label>
              <input
                id="employee-edit-email"
                type="email"
                value={employee.email || user?.email || ""}
                readOnly
                autoComplete="email"
              />
              <span className="employee-profile-control__hint">
                Email changes are not available in the workspace.
              </span>
            </div>

            <div className="employee-profile-control">
              <label htmlFor="employee-edit-phone">Phone number</label>
              <input
                id="employee-edit-phone"
                name="phone"
                type="tel"
                value={values.phone}
                onChange={handleFieldChange}
                maxLength={20}
                autoComplete="tel"
                aria-describedby="employee-edit-phone-help"
              />
              <span className="employee-profile-control__hint" id="employee-edit-phone-help">
                Up to 20 characters.
              </span>
            </div>

            <div className="employee-profile-control">
              <label htmlFor="employee-edit-address">Address</label>
              <textarea
                id="employee-edit-address"
                name="address"
                value={values.address}
                onChange={handleFieldChange}
                maxLength={200}
                rows={3}
                autoComplete="street-address"
                aria-describedby="employee-edit-address-help"
              />
              <span className="employee-profile-control__hint" id="employee-edit-address-help">
                Up to 200 characters.
              </span>
            </div>
          </div>

          {formError && (
            <p className="employee-profile-form-message employee-profile-form-message--error" role="alert">
              {formError}
            </p>
          )}
          {formSuccess && (
            <p className="employee-profile-form-message employee-profile-form-message--success" role="status">
              {formSuccess}
            </p>
          )}

          <div className="employee-profile-form-actions">
            <Link
              className="employee-profile-button employee-profile-button--secondary"
              to="/my-profile"
            >
              Cancel
            </Link>
            <button
              className="employee-profile-button employee-profile-button--primary"
              type="submit"
              disabled={!isDirty || isSaving}
            >
              {isSaving ? (
                <>
                  <LoaderCircle size={17} className="employee-profile-spinner" aria-hidden="true" />
                  Saving...
                </>
              ) : (
                "Save Changes"
              )}
            </button>
          </div>
        </form>

        <section className="employee-profile-card employee-profile-photo-card">
          <div className="employee-profile-card__heading">
            <span className="employee-profile-card__icon">
              <Camera size={18} aria-hidden="true" />
            </span>
            <h3>Profile photo</h3>
          </div>
          <div className="employee-profile-photo-preview">
            <EmployeeAvatar
              employee={employee}
              user={user}
              size="large"
              photoUrl={previewUrl || currentPhotoUrl}
            />
            <div>
              <strong>{displayName}</strong>
              <span>{selectedPhoto ? selectedPhoto.name : "Current profile photo"}</span>
            </div>
          </div>
          <input
            className="employee-profile-visually-hidden"
            id="employee-photo-file"
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png"
            onChange={handlePhotoSelection}
            tabIndex={-1}
          />
          <button
            className="employee-profile-button employee-profile-button--secondary employee-profile-photo-select"
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploadingPhoto}
          >
            <Camera size={17} aria-hidden="true" />
            Change Photo
          </button>
          <p className="employee-profile-control__hint">
            JPG or PNG, up to 2 MB.
          </p>
          {photoError && (
            <p className="employee-profile-form-message employee-profile-form-message--error" role="alert">
              {photoError}
            </p>
          )}
          {photoSuccess && (
            <p className="employee-profile-form-message employee-profile-form-message--success" role="status">
              {photoSuccess}
            </p>
          )}
          {selectedPhoto && (
            <div className="employee-profile-photo-actions">
              <button
                className="employee-profile-button employee-profile-button--primary"
                type="button"
                onClick={handlePhotoUpload}
                disabled={isUploadingPhoto}
              >
                {isUploadingPhoto ? (
                  <>
                    <LoaderCircle size={17} className="employee-profile-spinner" aria-hidden="true" />
                    Uploading...
                  </>
                ) : (
                  "Upload Photo"
                )}
              </button>
              <button
                className="employee-profile-button employee-profile-button--text"
                type="button"
                onClick={() => {
                  setSelectedPhoto(null);
                  setPhotoError("");
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                disabled={isUploadingPhoto}
              >
                Discard
              </button>
            </div>
          )}
        </section>
      </div>
    </section>
  );
};

export default EditEmployeeProfile;
