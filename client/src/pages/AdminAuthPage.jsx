import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import HospitalFooter from '../components/HospitalFooter';
import HospitalLogo from '../components/HospitalLogo';
import PasswordInput from '../components/PasswordInput';
import HOSPITAL from '../config/hospital';
import { useAuth } from '../context/AuthContext';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Hospital Admin Login page (/admin/login).
 * Login only (no Register tab; admin accounts cannot be self-registered).
 */
export default function AdminAuthPage() {
  const { login, logout, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const errors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = 'Please enter your admin email address';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address';
    }

    if (!password) {
      errors.password = 'Please enter your password';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setApiError('');

    if (!validate()) return;

    setSubmitting(true);
    try {
      const loggedInUser = await login(
        {
          email: email.trim(),
          password,
        },
        'admin'
      );

      if (loggedInUser.role !== 'admin') {
        logout();
        setApiError('This account is not an admin account');
        return;
      }

      navigate('/admin/dashboard');
    } catch (error) {
      setApiError(
        error.response?.data?.message || 'Unable to login. Please check your credentials.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-surface text-on-surface px-gutter-md py-gutter-xl">
      <main className="w-full max-w-md flex flex-col items-center gap-gutter-lg">
        <header className="flex flex-col items-center text-center gap-gutter-sm">
          <HospitalLogo size="lg" showText />
          <h1 className="font-headline text-title-lg text-on-surface mt-gutter-xs">
            {HOSPITAL.name} Administration
          </h1>
          <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-md">
            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
              admin_panel_settings
            </span>
            <span>Admin Portal</span>
          </span>
        </header>

        <article className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg md:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
          {isAuthenticated && user && (
            <div className="rounded border border-primary/30 bg-primary-container/50 px-gutter-md py-gutter-sm text-label-md text-on-surface flex flex-col gap-gutter-xs">
              <span>
                {user.role === 'admin'
                  ? `Signed in as Admin (${user.name}).`
                  : `Currently signed in as ${user.name} (${user.role}). Sign in with an admin account below.`}
              </span>
              <div className="flex items-center gap-gutter-md">
                <Link
                  to={
                    user.role === 'admin'
                      ? '/admin/dashboard'
                      : user.role === 'doctor'
                        ? '/doctor/appointments'
                        : '/'
                  }
                  className="text-primary font-semibold underline underline-offset-4"
                >
                  {user.role === 'admin' ? 'Go to Dashboard' : 'Return to Portal'}
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  className="text-error font-semibold underline underline-offset-4"
                >
                  Sign out
                </button>
              </div>
            </div>
          )}

          {apiError && (
            <div
              role="alert"
              className="rounded border border-error/30 bg-error-container px-gutter-md py-gutter-sm text-label-md text-on-error-container"
            >
              {apiError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-lg">
            <label className="flex flex-col gap-gutter-sm w-full">
              <span className="font-label text-label-lg text-on-surface">Admin Email</span>
              <div className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined absolute left-gutter-md text-outline pointer-events-none"
                >
                  mail
                </span>
                <input
                  id="admin-login-email"
                  type="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: '' }));
                    if (apiError) setApiError('');
                  }}
                  placeholder="admin@hospital.org"
                  autoComplete="email"
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={`w-full min-h-[52px] pl-12 pr-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline focus:outline-none transition-colors duration-state-change ease-state-change ${
                    fieldErrors.email
                      ? 'border-error focus:border-error focus:ring-2 focus:ring-error/20'
                      : 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/20'
                  }`}
                />
              </div>
              {fieldErrors.email && (
                <span className="text-label-md text-error">{fieldErrors.email}</span>
              )}
            </label>

            <PasswordInput
              id="admin-login-password"
              label="Password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: '' }));
                if (apiError) setApiError('');
              }}
              placeholder="Enter admin password"
              autoComplete="current-password"
              error={fieldErrors.password}
            />

            <button
              id="admin-login-submit"
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[56px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span>{submitting ? 'Signing in...' : 'Login as Admin'}</span>
            </button>
          </form>
        </article>

        <HospitalFooter compact />
      </main>
    </div>
  );
}
