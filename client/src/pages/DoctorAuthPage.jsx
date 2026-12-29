import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import HospitalFooter from '../components/HospitalFooter';
import HospitalLogo from '../components/HospitalLogo';
import PasswordInput from '../components/PasswordInput';
import PasswordStrengthMeter from '../components/PasswordStrengthMeter';
import HOSPITAL from '../config/hospital';
import { DEPARTMENTS, isValidDepartment } from '../constants/departments';
import { useAuth } from '../context/AuthContext';
import { evaluatePasswordStrength } from '../utils/passwordStrength';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Doctor Login & Register page styled to match the SmartQueue Stitch design.
 */
export default function DoctorAuthPage({ initialTab = 'login' }) {
  const { login, register, logout, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState(initialTab);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState('');

  // Login form state
  const [loginData, setLoginData] = useState({
    email: '',
    password: '',
  });
  const [loginErrors, setLoginErrors] = useState({});

  // Register form state
  const [registerData, setRegisterData] = useState({
    name: '',
    department: '',
    qualification: '',
    availableTimings: '',
    phone: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [registerErrors, setRegisterErrors] = useState({});

  const handleTabSwitch = (tab) => {
    setActiveTab(tab);
    setApiError('');
    setLoginErrors({});
    setRegisterErrors({});
    navigate(tab === 'register' ? '/doctor/register' : '/doctor/login', { replace: true });
  };

  const handleLoginChange = (field, value) => {
    setLoginData((prev) => ({ ...prev, [field]: value }));
    if (loginErrors[field]) {
      setLoginErrors((prev) => ({ ...prev, [field]: '' }));
    }
    if (apiError) setApiError('');
  };

  const handleRegisterChange = (field, value) => {
    setRegisterData((prev) => ({ ...prev, [field]: value }));
    if (registerErrors[field]) {
      setRegisterErrors((prev) => ({ ...prev, [field]: '' }));
    }
    if (apiError) setApiError('');
  };

  const validateLogin = () => {
    const errors = {};
    const email = loginData.email.trim();

    if (!email) {
      errors.email = 'Please enter your email address';
    } else if (!EMAIL_REGEX.test(email)) {
      errors.email = 'Please enter a valid email address';
    }

    if (!loginData.password) {
      errors.password = 'Please enter your password';
    }

    setLoginErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const validateRegister = () => {
    const errors = {};
    const name = registerData.name.trim();
    const department = registerData.department.trim();
    const qualification = registerData.qualification.trim();
    const availableTimings = registerData.availableTimings.trim();
    const phone = registerData.phone.trim();
    const email = registerData.email.trim();
    const { password, confirmPassword } = registerData;

    if (!name) {
      errors.name = 'Full name is required';
    } else if (name.length < 2) {
      errors.name = 'Full name must be at least 2 characters';
    }

    if (!department || !isValidDepartment(department)) {
      errors.department = 'Please select a valid department';
    }

    if (!qualification) {
      errors.qualification = 'Qualification is required';
    }

    if (!availableTimings) {
      errors.availableTimings = 'Available timings are required';
    }

    const phoneDigits = phone.replace(/\D/g, '');
    if (!phone) {
      errors.phone = 'Phone number is required';
    } else if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      errors.phone = 'Please enter a valid phone number (10-15 digits)';
    }

    if (!email) {
      errors.email = 'Email is required';
    } else if (!EMAIL_REGEX.test(email)) {
      errors.email = 'Please enter a valid email address';
    }

    if (!password) {
      errors.password = 'Password is required';
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters';
    } else if (!evaluatePasswordStrength(password).isStrong) {
      errors.password =
        'Use a strong password (8+ chars with uppercase, lowercase, number, and symbol)';
    }

    if (!confirmPassword) {
      errors.confirmPassword = 'Please confirm your password';
    } else if (confirmPassword !== password) {
      errors.confirmPassword = 'Passwords do not match';
    }

    setRegisterErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setApiError('');

    if (!validateLogin()) return;

    setSubmitting(true);
    try {
      const loggedInUser = await login(
        {
          email: loginData.email.trim(),
          password: loginData.password,
        },
        'doctor'
      );

      if (loggedInUser.role !== 'doctor') {
        logout();
        setApiError('This account is not a doctor account');
        return;
      }

      navigate('/doctor/appointments');
    } catch (error) {
      setApiError(
        error.response?.data?.message || 'Unable to login. Please check your credentials.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setApiError('');

    if (!validateRegister()) return;

    setSubmitting(true);
    try {
      await register({
        role: 'doctor',
        name: registerData.name.trim(),
        department: registerData.department,
        qualification: registerData.qualification.trim(),
        availableTimings: registerData.availableTimings.trim(),
        phone: registerData.phone.trim(),
        email: registerData.email.trim(),
        password: registerData.password,
      });

      navigate('/doctor/appointments', { state: { justRegistered: true } });
    } catch (error) {
      setApiError(
        error.response?.data?.message || 'Unable to create doctor account. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activeTabClasses =
    'min-h-[48px] px-gutter-md py-gutter-sm rounded bg-primary text-on-primary font-label text-label-lg transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
  const inactiveTabClasses =
    'min-h-[48px] px-gutter-md py-gutter-sm rounded bg-transparent text-on-surface-variant hover:text-on-surface font-label text-label-lg transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

  const getInputBorderClass = (hasError) =>
    hasError
      ? 'border-error focus:border-error focus:ring-2 focus:ring-error/20'
      : 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/20';

  const confirmPasswordHint =
    registerData.confirmPassword.length > 0
      ? registerData.password === registerData.confirmPassword
        ? { text: 'Passwords match', tone: 'success' }
        : { text: 'Passwords do not match', tone: 'error' }
      : null;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-surface text-on-surface px-gutter-md py-gutter-xl">
      <main className="w-full max-w-md flex flex-col items-center gap-gutter-lg">
        {/* Brand Header & Doctor Portal Label */}
        <header className="flex flex-col items-center text-center gap-gutter-sm">
          <HospitalLogo size="lg" showText />
          <h1 className="font-headline text-title-lg text-on-surface mt-gutter-xs">
            Welcome to {HOSPITAL.name}
          </h1>
          <p className="font-body text-body-md text-on-surface-variant text-pretty">
            {HOSPITAL.tagline}
          </p>
          <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-md">
            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
              stethoscope
            </span>
            <span>Doctor Portal</span>
          </span>
        </header>

        {/* Centered Auth Card */}
        <article className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg md:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
          {/* Two Tabs: Login & Register */}
          <div
            role="tablist"
            aria-label="Doctor account access"
            className="grid grid-cols-2 gap-gutter-sm p-gutter-xs rounded bg-surface-container-low border border-outline-variant"
          >
            <button
              id="tab-login"
              role="tab"
              aria-selected={activeTab === 'login'}
              aria-controls="panel-login"
              type="button"
              onClick={() => handleTabSwitch('login')}
              className={activeTab === 'login' ? activeTabClasses : inactiveTabClasses}
            >
              <span>Login</span>
            </button>
            <button
              id="tab-register"
              role="tab"
              aria-selected={activeTab === 'register'}
              aria-controls="panel-register"
              type="button"
              onClick={() => handleTabSwitch('register')}
              className={activeTab === 'register' ? activeTabClasses : inactiveTabClasses}
            >
              <span>Register</span>
            </button>
          </div>

          {/* Active Session Notice (supports browser Back from Appointments or Patient Home) */}
          {isAuthenticated && user && (
            <div className="rounded border border-primary/30 bg-primary-container/50 px-gutter-md py-gutter-sm text-label-md text-on-surface flex flex-col gap-gutter-xs">
              <span>
                {user.role === 'doctor'
                  ? `Currently signed in as ${user.name}. Return to appointments or sign in / register another doctor below.`
                  : `You are currently signed in as a patient (${user.name}). Signing in or registering below will switch to the Doctor Portal.`}
              </span>
              <div className="flex items-center gap-gutter-md">
                <Link
                  to={user.role === 'doctor' ? '/doctor/appointments' : '/'}
                  className="text-primary font-semibold underline underline-offset-4"
                >
                  {user.role === 'doctor' ? 'Return to Appointments' : 'Return to Patient Home'}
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

          {/* API Error Message */}
          {apiError && (
            <div
              role="alert"
              className="rounded border border-error/30 bg-error-container px-gutter-md py-gutter-sm text-label-md text-on-error-container"
            >
              {apiError}
            </div>
          )}

          {/* Login Panel */}
          {activeTab === 'login' ? (
            <form
              id="panel-login"
              role="tabpanel"
              aria-labelledby="tab-login"
              onSubmit={handleLoginSubmit}
              noValidate
              className="flex flex-col gap-gutter-lg"
            >
              <label className="flex flex-col gap-gutter-sm w-full">
                <span className="font-label text-label-lg text-on-surface">Email</span>
                <div className="relative flex items-center">
                  <span
                    aria-hidden="true"
                    className="material-symbols-outlined absolute left-gutter-md text-outline pointer-events-none"
                  >
                    mail
                  </span>
                  <input
                    type="email"
                    inputMode="email"
                    value={loginData.email}
                    onChange={(e) => handleLoginChange('email', e.target.value)}
                    placeholder="doctor@hospital.org"
                    autoComplete="email"
                    aria-invalid={Boolean(loginErrors.email)}
                    className={`w-full min-h-[52px] pl-12 pr-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                      loginErrors.email
                    )}`}
                  />
                </div>
                {loginErrors.email && (
                  <span className="text-label-md text-error">{loginErrors.email}</span>
                )}
              </label>

              <PasswordInput
                id="doctor-login-password"
                label="Password"
                value={loginData.password}
                onChange={(e) => handleLoginChange('password', e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                error={loginErrors.password}
              />

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[56px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span>{submitting ? 'Logging in...' : 'Login'}</span>
              </button>
            </form>
          ) : (
            /* Register Panel */
            <form
              id="panel-register"
              role="tabpanel"
              aria-labelledby="tab-register"
              onSubmit={handleRegisterSubmit}
              noValidate
              className="flex flex-col gap-gutter-md"
            >
              <label className="flex flex-col gap-gutter-xs w-full">
                <span className="font-label text-label-lg text-on-surface">Full name</span>
                <input
                  type="text"
                  value={registerData.name}
                  onChange={(e) => handleRegisterChange('name', e.target.value)}
                  placeholder="Enter your full name"
                  autoComplete="name"
                  aria-invalid={Boolean(registerErrors.name)}
                  className={`w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                    registerErrors.name
                  )}`}
                />
                {registerErrors.name && (
                  <span className="text-label-md text-error">{registerErrors.name}</span>
                )}
              </label>

              <label className="flex flex-col gap-gutter-xs w-full">
                <span className="font-label text-label-lg text-on-surface">Department</span>
                <select
                  value={registerData.department}
                  onChange={(e) => handleRegisterChange('department', e.target.value)}
                  aria-invalid={Boolean(registerErrors.department)}
                  className={`w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                    registerErrors.department
                  )}`}
                >
                  <option value="">Select department</option>
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
                {registerErrors.department && (
                  <span className="text-label-md text-error">{registerErrors.department}</span>
                )}
              </label>

              <label className="flex flex-col gap-gutter-xs w-full">
                <span className="font-label text-label-lg text-on-surface">Qualification</span>
                <input
                  type="text"
                  value={registerData.qualification}
                  onChange={(e) => handleRegisterChange('qualification', e.target.value)}
                  placeholder="Enter qualification (e.g. MBBS, MD)"
                  aria-invalid={Boolean(registerErrors.qualification)}
                  className={`w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                    registerErrors.qualification
                  )}`}
                />
                {registerErrors.qualification && (
                  <span className="text-label-md text-error">{registerErrors.qualification}</span>
                )}
              </label>

              <label className="flex flex-col gap-gutter-xs w-full">
                <span className="font-label text-label-lg text-on-surface">Available timings</span>
                <input
                  type="text"
                  value={registerData.availableTimings}
                  onChange={(e) => handleRegisterChange('availableTimings', e.target.value)}
                  placeholder="e.g. Mon, Wed, Fri • 9:00 AM - 1:00 PM"
                  aria-invalid={Boolean(registerErrors.availableTimings)}
                  className={`w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                    registerErrors.availableTimings
                  )}`}
                />
                {registerErrors.availableTimings && (
                  <span className="text-label-md text-error">
                    {registerErrors.availableTimings}
                  </span>
                )}
              </label>

              <label className="flex flex-col gap-gutter-xs w-full">
                <span className="font-label text-label-lg text-on-surface">Phone number</span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={registerData.phone}
                  onChange={(e) => handleRegisterChange('phone', e.target.value)}
                  placeholder="Enter phone number"
                  autoComplete="tel"
                  aria-invalid={Boolean(registerErrors.phone)}
                  className={`w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                    registerErrors.phone
                  )}`}
                />
                {registerErrors.phone && (
                  <span className="text-label-md text-error">{registerErrors.phone}</span>
                )}
              </label>

              <label className="flex flex-col gap-gutter-xs w-full">
                <span className="font-label text-label-lg text-on-surface">Email</span>
                <input
                  type="email"
                  inputMode="email"
                  value={registerData.email}
                  onChange={(e) => handleRegisterChange('email', e.target.value)}
                  placeholder="doctor@hospital.org"
                  autoComplete="email"
                  aria-invalid={Boolean(registerErrors.email)}
                  className={`w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline focus:outline-none transition-colors duration-state-change ease-state-change ${getInputBorderClass(
                    registerErrors.email
                  )}`}
                />
                {registerErrors.email && (
                  <span className="text-label-md text-error">{registerErrors.email}</span>
                )}
              </label>

              <div className="flex flex-col gap-gutter-xs w-full">
                <PasswordInput
                  id="doctor-register-password"
                  label="Password"
                  value={registerData.password}
                  onChange={(e) => handleRegisterChange('password', e.target.value)}
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                  error={registerErrors.password}
                  compact
                />
                <PasswordStrengthMeter password={registerData.password} />
              </div>

              <PasswordInput
                id="doctor-register-confirm-password"
                label="Confirm password"
                value={registerData.confirmPassword}
                onChange={(e) => handleRegisterChange('confirmPassword', e.target.value)}
                placeholder="Re-enter your password"
                autoComplete="new-password"
                error={registerErrors.confirmPassword}
                hint={confirmPasswordHint}
                compact
              />

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-gutter-xs inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[56px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span>{submitting ? 'Creating account...' : 'Create account'}</span>
              </button>
            </form>
          )}

          {/* Patient Portal Link */}
          <footer className="border-t border-outline-variant pt-gutter-md text-center">
            <Link
              to="/login"
              className="inline-flex items-center justify-center gap-gutter-xs font-label text-label-lg text-primary hover:text-primary-hover underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded"
            >
              <span>Are you a patient? Login here</span>
            </Link>
          </footer>
        </article>

        <HospitalFooter compact />
      </main>
    </div>
  );
}
