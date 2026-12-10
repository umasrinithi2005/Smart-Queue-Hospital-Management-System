import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { getInitials } from '../utils/getInitials';

const GENDER_OPTIONS = ['Female', 'Male', 'Non-binary', 'Prefer not to say'];

/**
 * Patient Profile page styled to match the SmartQueue Stitch design.
 * Loads profile data from GET /api/profile, updates via PUT /api/profile,
 * displays success/error feedback banners, and handles Logout.
 */
export default function PatientProfilePage() {
  const { setUser, logout } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    age: '',
    gender: '',
    address: '',
  });
  const [profileMeta, setProfileMeta] = useState({ id: '', createdAt: '' });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');
  const [saveError, setSaveError] = useState('');

  const populateForm = (userData) => {
    setFormData({
      name: userData.name || '',
      phone: userData.phone || '',
      email: userData.email || '',
      age: userData.age !== undefined && userData.age !== null ? String(userData.age) : '',
      gender: userData.gender || '',
      address: userData.address || '',
    });
    setProfileMeta({
      id: userData._id ? String(userData._id).slice(-4).toUpperCase() : '0000',
      createdAt: userData.createdAt
        ? new Date(userData.createdAt).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : '',
    });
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

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    }
    if (saveSuccess) setSaveSuccess('');
    if (saveError) setSaveError('');
  };

  const validate = () => {
    const errors = {};
    if (!formData.name.trim()) {
      errors.name = 'Full name is required';
    }

    if (formData.phone.trim()) {
      const digits = formData.phone.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) {
        errors.phone = 'Please enter a valid phone number';
      }
    }

    if (formData.age !== '') {
      const numAge = Number(formData.age);
      if (Number.isNaN(numAge) || numAge < 0 || numAge > 150) {
        errors.age = 'Please enter a valid age between 0 and 150';
      }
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
      const payload = {
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        gender: formData.gender,
        address: formData.address.trim(),
      };
      if (formData.age !== '') {
        payload.age = Number(formData.age);
      }

      const { data } = await api.put('/profile', payload);
      if (data.user) {
        populateForm(data.user);
        setUser(data.user);
      }
      setSaveSuccess('Profile changes saved.');
    } catch (err) {
      setSaveError(err.response?.data?.message || 'Failed to save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const getInputBorderClass = (hasError) =>
    hasError
      ? 'border-error focus:border-error focus:ring-2 focus:ring-error/20'
      : 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/20';

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Navbar />

      <main className="flex-1 w-full max-w-3xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg md:py-gutter-xl flex flex-col gap-gutter-lg">
        {/* Page Header */}
        <section className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
            Patient Profile
          </h1>
          <p className="font-body text-body-lg text-on-surface-variant text-pretty">
            Keep your contact and medical registration details up to date.
          </p>
        </section>

        {/* Loading State */}
        {loading && (
          <div
            role="status"
            aria-label="Loading profile"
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
              className="min-h-[44px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:bg-surface-container-low transition-colors duration-state-change ease-state-change"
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
                aria-label="Profile initials"
              >
                <span>{getInitials(formData.name)}</span>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-headline text-headline-md text-on-surface">
                  {formData.name || 'Patient'}
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  Patient ID: SQ-{profileMeta.id}
                  {profileMeta.createdAt ? ` • Registered on ${profileMeta.createdAt}` : ''}
                </p>
              </div>
            </header>

            {/* Editable Profile Form */}
            <form id="profile-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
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

                {/* Age */}
                <label className="flex flex-col gap-gutter-xs w-full">
                  <span className="font-label text-label-lg text-on-surface">Age</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max="150"
                    value={formData.age}
                    onChange={(e) => handleChange('age', e.target.value)}
                    placeholder="e.g. 34"
                    aria-invalid={Boolean(fieldErrors.age)}
                    className={`w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline tabular-nums focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                      fieldErrors.age
                    )}`}
                  />
                  {fieldErrors.age && (
                    <span className="text-label-md text-error">{fieldErrors.age}</span>
                  )}
                </label>

                {/* Gender */}
                <label className="flex flex-col gap-gutter-xs w-full">
                  <span className="font-label text-label-lg text-on-surface">Gender</span>
                  <select
                    value={formData.gender}
                    onChange={(e) => handleChange('gender', e.target.value)}
                    className="w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
                  >
                    <option value="">Select gender</option>
                    {GENDER_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Address */}
                <label className="flex flex-col gap-gutter-xs w-full md:col-span-2">
                  <span className="font-label text-label-lg text-on-surface">Address</span>
                  <textarea
                    rows={3}
                    value={formData.address}
                    onChange={(e) => handleChange('address', e.target.value)}
                    placeholder="Enter your residential address"
                    autoComplete="street-address"
                    className="w-full px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
                  />
                </label>
              </div>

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
                  id="btn-save-profile"
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md min-h-[56px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <span>{saving ? 'Saving...' : 'Save changes'}</span>
                </button>

                <button
                  id="btn-logout"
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
      </main>

      {/* Footer */}
      <footer className="border-t border-outline-variant bg-surface-container-lowest mt-gutter-xl">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-md">
          <p className="font-body text-body-md text-on-surface-variant">
            Need assistance? Visit the Main Reception Desk.
          </p>
          <span className="font-label text-label-md text-on-surface-variant">
            SmartQueue Hospital System
          </span>
        </div>
      </footer>
    </div>
  );
}
