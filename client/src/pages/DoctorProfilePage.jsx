import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DoctorLayout from '../components/DoctorLayout';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { getInitials } from '../utils/getInitials';

const DEPARTMENT_OPTIONS = [
  'General Medicine',
  'Cardiology',
  'Orthopedics',
  'Pediatrics',
];

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Convert 24h "HH:MM" time string to 12h "hh:mm AM/PM" display string.
 */
const format24To12 = (time24) => {
  if (!time24 || !time24.includes(':')) return '';
  const [hStr, mStr] = time24.split(':');
  let hour = Number(hStr);
  const minute = mStr.padStart(2, '0');
  const period = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12 || 12;
  return `${String(hour).padStart(2, '0')}:${minute} ${period}`;
};

/**
 * Convert 12h "09:00 AM" / "01:30 PM" or 24h "13:30" into 24h "HH:MM" for <input type="time">.
 */
const parseTimeTo24 = (raw) => {
  const match = String(raw)
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2];
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;
  return `${String(hour).padStart(2, '0')}:${minute}`;
};

/**
 * Parse stored availableTimings string into { days, startTime, endTime }.
 */
const parseAvailableTimings = (timingsStr) => {
  const str = String(timingsStr || '').trim();
  if (!str) {
    return {
      days: [],
      startTime: '',
      endTime: '',
    };
  }

  const matchedDays = DAYS_OF_WEEK.filter((day) => new RegExp(`\\b${day}\\b`, 'i').test(str));
  const timeMatches = str.match(/\d{1,2}:\d{2}(?:\s*(?:AM|PM))?/gi) || [];

  const parsedStart = timeMatches[0] ? parseTimeTo24(timeMatches[0]) : '';
  const parsedEnd = timeMatches[1] ? parseTimeTo24(timeMatches[1]) : '';

  return {
    days: matchedDays,
    startTime: parsedStart || '',
    endTime: parsedEnd || '',
  };
};

/**
 * Format consultation days and time window into a readable availableTimings string.
 */
const formatAvailableTimings = (days, startTime, endTime) => {
  const timePart = `${format24To12(startTime)} – ${format24To12(endTime)}`;
  if (!days || days.length === 0) return timePart;
  return `${days.join(', ')} • ${timePart}`;
};

/**
 * Doctor Profile page styled to match the SmartQueue Stitch design.
 * Uses DoctorLayout, loads/updates via GET/PUT /api/profile, includes read-only email,
 * consultation day/time schedule controls, save feedback, and Logout.
 */
export default function DoctorProfilePage() {
  const { setUser, logout } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    name: '',
    department: '',
    qualification: '',
    phone: '',
    email: '',
    days: [],
    startTime: '',
    endTime: '',
  });
  const [staffShortId, setStaffShortId] = useState('000');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');
  const [saveError, setSaveError] = useState('');

  const populateForm = (userData) => {
    const parsedSchedule = parseAvailableTimings(userData.availableTimings);
    setFormData({
      name: userData.name || '',
      department: userData.department || '',
      qualification: userData.qualification || '',
      phone: userData.phone || '',
      email: userData.email || '',
      days: parsedSchedule.days,
      startTime: parsedSchedule.startTime,
      endTime: parsedSchedule.endTime,
    });
    setStaffShortId(userData._id ? String(userData._id).slice(-3).toUpperCase() : '000');
  };

  const fetchProfile = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data } = await api.get('/profile');
      populateForm(data.user || {});
    } catch (err) {
      setLoadError(err.response?.data?.message || 'Unable to load your profile. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;

    const loadInitialProfile = async () => {
      try {
        const { data } = await api.get('/profile');
        if (!active) return;
        populateForm(data.user || {});
        setLoadError('');
      } catch (err) {
        if (!active) return;
        setLoadError(
          err.response?.data?.message || 'Unable to load your profile. Please try again.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    loadInitialProfile();
    return () => {
      active = false;
    };
  }, []);

  const doctorDisplayName = useMemo(() => {
    if (!formData.name) return 'Doctor';
    return /^dr\.?\s/i.test(formData.name) ? formData.name : `Dr. ${formData.name}`;
  }, [formData.name]);

  const departmentOptions = useMemo(() => {
    if (formData.department && !DEPARTMENT_OPTIONS.includes(formData.department)) {
      return [...DEPARTMENT_OPTIONS, formData.department];
    }
    return DEPARTMENT_OPTIONS;
  }, [formData.department]);

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    }
    if (saveSuccess) setSaveSuccess('');
    if (saveError) setSaveError('');
  };

  const handleDayToggle = (day) => {
    setFormData((prev) => {
      const exists = prev.days.includes(day);
      const updatedDays = exists ? prev.days.filter((d) => d !== day) : [...prev.days, day];
      // Maintain canonical Mon-Sat order
      const ordered = DAYS_OF_WEEK.filter((d) => updatedDays.includes(d));
      return { ...prev, days: ordered };
    });
    if (fieldErrors.days) {
      setFieldErrors((prev) => ({ ...prev, days: '' }));
    }
    if (saveSuccess) setSaveSuccess('');
    if (saveError) setSaveError('');
  };

  const validate = () => {
    const errors = {};
    if (!formData.name.trim()) {
      errors.name = 'Full name is required';
    }
    if (!formData.department.trim()) {
      errors.department = 'Department is required';
    }

    if (formData.phone.trim()) {
      const digits = formData.phone.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) {
        errors.phone = 'Please enter a valid phone number';
      }
    }

    if (formData.days.length === 0) {
      errors.days = 'Select at least one consultation day';
    }

    if (!formData.startTime || !formData.endTime) {
      errors.timings = 'Start and end times are required';
    } else if (formData.startTime >= formData.endTime) {
      errors.timings = 'End time must be after start time';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaveSuccess('');
    setSaveError('');

    if (!validate()) return;

    setSaving(true);
    try {
      const availableTimings = formatAvailableTimings(
        formData.days,
        formData.startTime,
        formData.endTime
      );

      const { data } = await api.put('/profile', {
        name: formData.name.trim(),
        department: formData.department,
        qualification: formData.qualification.trim(),
        phone: formData.phone.trim(),
        availableTimings,
      });

      if (data.user) {
        populateForm(data.user);
        setUser(data.user);
      }
      setSaveSuccess('Profile and schedule changes saved.');
    } catch (err) {
      setSaveError(err.response?.data?.message || 'Failed to save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/doctor/login', { replace: true });
  };

  const getInputBorderClass = (hasError) =>
    hasError
      ? 'border-error focus:border-error focus:ring-2 focus:ring-error/20'
      : 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/20';

  return (
    <DoctorLayout>
      <div className="w-full max-w-3xl mx-auto flex flex-col gap-gutter-lg">
        {/* Page Header */}
        <header className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
            Doctor Profile
          </h1>
          <p className="font-body text-body-lg text-on-surface-variant text-pretty">
            Manage your clinical credentials and consultation schedule.
          </p>
        </header>

        {/* Loading State */}
        {loading && (
          <div
            role="status"
            aria-label="Loading doctor profile"
            className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-xl shadow-sm animate-pulse flex flex-col gap-gutter-lg"
          >
            <div className="flex items-center gap-gutter-md border-b border-outline-variant pb-gutter-lg">
              <div className="w-20 h-20 rounded-full bg-surface-container" />
              <div className="flex flex-col gap-gutter-xs">
                <div className="h-6 w-48 rounded bg-surface-container" />
                <div className="h-4 w-64 rounded bg-surface-container-low" />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <div className="h-14 rounded bg-surface-container-low md:col-span-2" />
              <div className="h-14 rounded bg-surface-container-low" />
              <div className="h-14 rounded bg-surface-container-low" />
              <div className="h-14 rounded bg-surface-container-low" />
              <div className="h-14 rounded bg-surface-container-low" />
            </div>
          </div>
        )}

        {/* Load Error State */}
        {!loading && loadError && (
          <div
            role="alert"
            className="rounded border border-error/30 bg-error-container p-gutter-lg text-on-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
          >
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                error
              </span>
              <p className="font-label text-label-lg">{loadError}</p>
            </div>
            <button
              type="button"
              onClick={fetchProfile}
              className="min-h-[44px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:bg-surface-container-low"
            >
              Retry
            </button>
          </div>
        )}

        {/* Single White Profile Card */}
        {!loading && !loadError && (
          <article className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg md:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
            {/* Profile Photo Placeholder Header */}
            <header className="flex flex-col sm:flex-row sm:items-center gap-gutter-md border-b border-outline-variant pb-gutter-lg">
              <div
                className="w-20 h-20 rounded-full bg-primary-container text-on-primary-container border border-primary/20 flex items-center justify-center font-headline text-headline-md shrink-0"
                aria-label="Doctor initials"
              >
                <span>{getInitials(formData.name)}</span>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-headline text-headline-md text-on-surface">
                  {doctorDisplayName}
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  {formData.department || 'Department not set'} • Staff ID: SQ-MD-{staffShortId}
                </p>
              </div>
            </header>

            {/* Editable Doctor Profile Form */}
            <form
              id="doctor-profile-form"
              onSubmit={handleSubmit}
              noValidate
              className="flex flex-col gap-gutter-lg"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                {/* Full name */}
                <label className="flex flex-col gap-gutter-xs w-full md:col-span-2">
                  <span className="font-label text-label-lg text-on-surface">Full name</span>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    placeholder="Enter your full name"
                    autoComplete="name"
                    aria-invalid={Boolean(fieldErrors.name)}
                    className={`w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                      fieldErrors.name
                    )}`}
                  />
                  {fieldErrors.name && (
                    <span className="text-label-md text-error">{fieldErrors.name}</span>
                  )}
                </label>

                {/* Department */}
                <label className="flex flex-col gap-gutter-xs w-full">
                  <span className="font-label text-label-lg text-on-surface">Department</span>
                  <select
                    value={formData.department}
                    onChange={(e) => handleChange('department', e.target.value)}
                    aria-invalid={Boolean(fieldErrors.department)}
                    className={`w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                      fieldErrors.department
                    )}`}
                  >
                    <option value="">Select department</option>
                    {departmentOptions.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.department && (
                    <span className="text-label-md text-error">{fieldErrors.department}</span>
                  )}
                </label>

                {/* Qualification */}
                <label className="flex flex-col gap-gutter-xs w-full">
                  <span className="font-label text-label-lg text-on-surface">Qualification</span>
                  <input
                    type="text"
                    value={formData.qualification}
                    onChange={(e) => handleChange('qualification', e.target.value)}
                    placeholder="e.g. MD, Internal Medicine"
                    className="w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
                  />
                </label>

                {/* Phone number */}
                <label className="flex flex-col gap-gutter-xs w-full">
                  <span className="font-label text-label-lg text-on-surface">Phone number</span>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={formData.phone}
                    onChange={(e) => handleChange('phone', e.target.value)}
                    placeholder="Enter phone number"
                    autoComplete="tel"
                    aria-invalid={Boolean(fieldErrors.phone)}
                    className={`w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                      fieldErrors.phone
                    )}`}
                  />
                  {fieldErrors.phone && (
                    <span className="text-label-md text-error">{fieldErrors.phone}</span>
                  )}
                </label>

                {/* Email (Read-only) */}
                <label className="flex flex-col gap-gutter-xs w-full">
                  <span className="font-label text-label-lg text-on-surface">
                    Email <span className="text-label-sm text-on-surface-variant">(read-only)</span>
                  </span>
                  <input
                    type="email"
                    value={formData.email}
                    readOnly
                    aria-readonly="true"
                    autoComplete="email"
                    className="w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-low border border-outline-variant text-body-lg text-on-surface-variant cursor-not-allowed focus:outline-none"
                  />
                </label>
              </div>

              {/* Available Timings (Day and Time Pickers) */}
              <section
                aria-label="Available timings"
                className="flex flex-col gap-gutter-md p-gutter-md rounded bg-surface-container-low border border-outline-variant"
              >
                <h3 className="font-title text-title-md text-on-surface">Available timings</h3>

                {/* Day Pickers */}
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface-variant">
                    Consultation days
                  </span>
                  <div className="flex flex-wrap gap-gutter-xs">
                    {DAYS_OF_WEEK.map((day) => {
                      const checked = formData.days.includes(day);
                      return (
                        <label
                          key={day}
                          className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded border cursor-pointer transition-colors duration-state-change ease-state-change ${
                            checked
                              ? 'bg-primary-container/40 border-primary'
                              : 'bg-surface-container-lowest border-outline-variant'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleDayToggle(day)}
                            className="rounded text-primary focus:ring-primary"
                          />
                          <span className="font-label text-label-md text-on-surface">{day}</span>
                        </label>
                      );
                    })}
                  </div>
                  {fieldErrors.days && (
                    <span className="text-label-md text-error">{fieldErrors.days}</span>
                  )}
                </div>

                {/* Time Pickers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <label className="flex flex-col gap-gutter-xs w-full">
                    <span className="font-label text-label-md text-on-surface-variant">
                      Start time
                    </span>
                    <input
                      type="time"
                      value={formData.startTime}
                      onChange={(e) => {
                        handleChange('startTime', e.target.value);
                        if (fieldErrors.timings) {
                          setFieldErrors((prev) => ({ ...prev, timings: '' }));
                        }
                      }}
                      className={`w-full min-h-[48px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface tabular-nums focus:outline-none ${getInputBorderClass(
                        fieldErrors.timings
                      )}`}
                    />
                  </label>

                  <label className="flex flex-col gap-gutter-xs w-full">
                    <span className="font-label text-label-md text-on-surface-variant">
                      End time
                    </span>
                    <input
                      type="time"
                      value={formData.endTime}
                      onChange={(e) => {
                        handleChange('endTime', e.target.value);
                        if (fieldErrors.timings) {
                          setFieldErrors((prev) => ({ ...prev, timings: '' }));
                        }
                      }}
                      className={`w-full min-h-[48px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface tabular-nums focus:outline-none ${getInputBorderClass(
                        fieldErrors.timings
                      )}`}
                    />
                  </label>
                </div>
                {fieldErrors.timings && (
                  <span className="text-label-md text-error">{fieldErrors.timings}</span>
                )}
              </section>

              {/* Save Error Toast */}
              {saveError && (
                <div
                  role="alert"
                  className="p-gutter-md rounded bg-error-container text-on-error-container border border-error/30 flex items-center gap-gutter-sm"
                >
                  <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                    error
                  </span>
                  <p className="font-label text-label-lg">{saveError}</p>
                </div>
              )}

              {/* Save Confirmation Toast */}
              {saveSuccess && (
                <div
                  id="save-confirmation"
                  role="status"
                  className="p-gutter-md rounded bg-success-container text-on-success-container border border-outline-variant flex items-center gap-gutter-sm"
                >
                  <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                    check_circle
                  </span>
                  <p className="font-label text-label-lg">{saveSuccess}</p>
                </div>
              )}

              {/* Actions: Save changes & Logout */}
              <footer className="pt-gutter-sm border-t border-outline-variant flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-gutter-md">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md min-h-[56px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <span>{saving ? 'Saving...' : 'Save changes'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[56px] rounded bg-surface-container-lowest text-error border border-outline-variant hover:bg-error-container hover:text-on-error-container font-label text-label-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error transition-colors duration-state-change ease-state-change"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    logout
                  </span>
                  <span>Logout</span>
                </button>
              </footer>
            </form>
          </article>
        )}
      </div>
    </DoctorLayout>
  );
}
