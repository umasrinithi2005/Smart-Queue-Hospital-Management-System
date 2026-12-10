import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { getInitials } from '../utils/getInitials';

const DEPARTMENTS = [
  'General Medicine',
  'Cardiology',
  'Orthopedics',
  'Pediatrics',
];

const getFormattedToday = () =>
  new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

/**
 * Patient Home page styled to match the SmartQueue Stitch design.
 * Two-step selection flow: first choose a department, then select a doctor
 * fetched from Supabase (via GET /api/doctors?department=...) and book a token.
 */
export default function PatientHomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const redirectTimerRef = useRef(null);

  const [todayLabel] = useState(getFormattedToday);
  const [selectedDepartment, setSelectedDepartment] = useState('');
  const [doctors, setDoctors] = useState([]);
  const [selectedDoctor, setSelectedDoctor] = useState(null);

  const [loadingDoctors, setLoadingDoctors] = useState(false);
  const [doctorsError, setDoctorsError] = useState('');

  const [activeToken, setActiveToken] = useState(null);
  const [liveQueue, setLiveQueue] = useState(null);

  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState('');

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  // Fetch patient's active token and its live queue summary for the quick-link cards
  useEffect(() => {
    const fetchQuickLinkData = async () => {
      try {
        const { data } = await api.get('/tokens/my');
        const current = (data.tokens || []).find(
          (t) => t.status === 'Waiting' || t.status === 'In Progress'
        );
        setActiveToken(current || null);

        if (current?.doctor?._id) {
          const queueRes = await api.get(`/queue/${current.doctor._id}`);
          setLiveQueue(queueRes.data);
        } else {
          setLiveQueue(null);
        }
      } catch (err) {
        console.error('Quick-link data fetch error:', err.response?.data || err.message);
      }
    };

    fetchQuickLinkData();
  }, []);

  const retryFetchDoctors = useCallback(async (department) => {
    if (!department) return;
    setLoadingDoctors(true);
    setDoctorsError('');
    try {
      const { data } = await api.get('/doctors', { params: { department } });
      setDoctors(data.doctors || []);
    } catch (error) {
      const message =
        error.response?.data?.message ||
        error.message ||
        'Unable to load doctors for this department.';
      console.error('Supabase doctors fetch error:', message, error);
      setDoctorsError(message);
      setDoctors([]);
    } finally {
      setLoadingDoctors(false);
    }
  }, []);

  // Fetch doctors whenever a department is chosen
  useEffect(() => {
    if (!selectedDepartment) {
      return undefined;
    }

    let active = true;

    const loadDoctors = async () => {
      try {
        const { data } = await api.get('/doctors', {
          params: { department: selectedDepartment },
        });
        if (!active) return;

        setDoctors(data.doctors || []);
        setDoctorsError('');
      } catch (error) {
        if (!active) return;
        const message =
          error.response?.data?.message ||
          error.message ||
          'Unable to load doctors for this department.';
        console.error('Supabase doctors fetch error:', message, error);
        setDoctorsError(message);
        setDoctors([]);
      } finally {
        if (active) setLoadingDoctors(false);
      }
    };

    loadDoctors();
    return () => {
      active = false;
    };
  }, [selectedDepartment]);

  const handleDepartmentChange = (e) => {
    const nextDepartment = e.target.value;
    setSelectedDepartment(nextDepartment);
    setSelectedDoctor(null);
    setDoctors([]);
    setDoctorsError('');
    setBookingError('');
    setBookingSuccess('');
    setLoadingDoctors(Boolean(nextDepartment));
  };

  const handleSelectDoctor = (doctor) => {
    setSelectedDoctor(doctor);
    setBookingError('');
    setBookingSuccess('');
  };

  const handleBookToken = async () => {
    setBookingError('');
    setBookingSuccess('');

    if (!selectedDepartment || !selectedDoctor) return;

    setBookingLoading(true);
    try {
      const { data } = await api.post('/tokens', {
        doctorId: selectedDoctor._id,
        department: selectedDepartment,
      });

      const bookedToken = data.token;
      setBookingSuccess(
        `Token #${bookedToken.tokenNumber} booked with ${selectedDoctor.name} for ${bookedToken.date}. Redirecting to Tokens...`
      );

      redirectTimerRef.current = setTimeout(() => {
        navigate('/tokens');
      }, 1200);
    } catch (error) {
      const message =
        error.response?.data?.message ||
        error.message ||
        'Could not book token. Please try again.';
      console.error('Book token error:', message, error);
      setBookingError(message);
    } finally {
      setBookingLoading(false);
    }
  };

  const isBookDisabled = bookingLoading || !selectedDepartment || !selectedDoctor;

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Navbar />

      <main className="flex-1 w-full max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg md:py-gutter-xl flex flex-col gap-gutter-xl">
        {/* Welcome Header */}
        <section className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
            Hello, {user?.name || 'Patient'}
          </h1>
          <p className="font-body text-body-lg text-on-surface-variant text-pretty">
            Manage your active hospital token or book a new consultation for {todayLabel}.
          </p>
        </section>

        {/* Quick-Link Cards: My Current Token & View Live Queue */}
        <section
          aria-label="Quick links"
          className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-stretch"
        >
          <Link
            to="/tokens"
            className="h-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md hover:border-primary hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
          >
            <div className="flex items-center gap-gutter-md">
              <span className="inline-flex items-center justify-center w-14 h-14 rounded bg-primary-container text-on-primary-container shrink-0">
                <span className="material-symbols-outlined" aria-hidden="true">
                  confirmation_number
                </span>
              </span>
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-title text-title-lg text-on-surface">My Current Token</h2>
                <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {activeToken
                    ? `Token #${activeToken.tokenNumber} • ${activeToken.doctor?.name || 'Doctor'}`
                    : 'No active token • View or manage tokens'}
                </p>
              </div>
            </div>
            <span className="material-symbols-outlined text-primary shrink-0" aria-hidden="true">
              arrow_forward
            </span>
          </Link>

          <Link
            to="/tokens"
            className="h-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md hover:border-primary hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
          >
            <div className="flex items-center gap-gutter-md">
              <span className="inline-flex items-center justify-center w-14 h-14 rounded bg-success-container text-on-success-container shrink-0">
                <span className="material-symbols-outlined" aria-hidden="true">
                  podcasts
                </span>
              </span>
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-title text-title-lg text-on-surface">View Live Queue</h2>
                <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {liveQueue
                    ? `Now Serving ${
                        liveQueue.nowServing ? `#${liveQueue.nowServing.tokenNumber}` : 'None'
                      } • ${liveQueue.waitingCount} waiting`
                    : 'Check real-time clinic queue updates'}
                </p>
              </div>
            </div>
            <span className="material-symbols-outlined text-primary shrink-0" aria-hidden="true">
              arrow_forward
            </span>
          </Link>
        </section>

        {/* Section: Book a token (Step 1: Department -> Step 2: Doctor) */}
        <section aria-labelledby="book-token-heading" className="flex flex-col gap-gutter-lg">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h2 id="book-token-heading" className="font-headline text-headline-md text-on-surface">
                Book a token
              </h2>
              <p className="font-body text-body-md text-on-surface-variant">
                Step 1: Choose a department. Step 2: Select an available doctor and book your token.
              </p>
            </div>

            {/* Department Dropdown */}
            <label className="flex flex-col gap-gutter-xs w-full md:w-72">
              <span className="font-label text-label-md text-on-surface">Department</span>
              <select
                id="department-filter"
                value={selectedDepartment}
                onChange={handleDepartmentChange}
                className="w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
              >
                <option value="">Select a department</option>
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Step 2: Doctor Selection Section */}
          <div
            aria-disabled={!selectedDepartment}
            className={!selectedDepartment ? 'opacity-60 pointer-events-none select-none' : ''}
          >
            {/* Disabled Prompt Until Department Chosen */}
            {!selectedDepartment && (
              <div className="rounded border border-dashed border-outline-variant bg-surface-container-low p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-3xl text-outline" aria-hidden="true">
                  medical_services
                </span>
                <p className="font-title text-title-md text-on-surface-variant">
                  Select a department to see doctors
                </p>
              </div>
            )}

            {/* Doctors Loading State */}
            {selectedDepartment && loadingDoctors && (
              <div
                role="status"
                aria-label="Loading doctors"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg"
              >
                {[1, 2].map((item) => (
                  <div
                    key={item}
                    className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm animate-pulse flex flex-col gap-gutter-lg"
                  >
                    <div className="flex items-center gap-gutter-md">
                      <div className="w-16 h-16 rounded-full bg-surface-container" />
                      <div className="flex-1 flex flex-col gap-gutter-sm">
                        <div className="h-5 w-3/4 rounded bg-surface-container" />
                        <div className="h-4 w-1/2 rounded bg-surface-container-low" />
                      </div>
                    </div>
                    <div className="h-10 w-full rounded bg-surface-container-low" />
                    <div className="h-12 w-full rounded bg-surface-container" />
                  </div>
                ))}
              </div>
            )}

            {/* Doctors Error State */}
            {selectedDepartment && !loadingDoctors && doctorsError && (
              <div
                role="alert"
                className="rounded border border-error/30 bg-error-container p-gutter-md text-on-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
              >
                <div className="flex items-center gap-gutter-sm">
                  <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                    error
                  </span>
                  <p className="font-body text-label-md">{doctorsError}</p>
                </div>
                <button
                  type="button"
                  onClick={() => retryFetchDoctors(selectedDepartment)}
                  className="min-h-[40px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:bg-surface-container-low transition-colors duration-state-change ease-state-change"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Empty Doctors State (only when query returns empty list) */}
            {selectedDepartment && !loadingDoctors && !doctorsError && doctors.length === 0 && (
              <div className="rounded border border-outline-variant bg-surface-container-lowest p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-3xl text-outline" aria-hidden="true">
                  medical_services
                </span>
                <h3 className="font-title text-title-md text-on-surface">
                  No doctors available in this department
                </h3>
                <p className="font-body text-body-md text-on-surface-variant">
                  Please choose another department above to check available consultations.
                </p>
              </div>
            )}

            {/* Doctor Cards Grid */}
            {selectedDepartment && !loadingDoctors && !doctorsError && doctors.length > 0 && (
              <div
                id="doctor-grid"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch"
              >
                {doctors.map((doctor) => {
                  const isSelected = selectedDoctor?._id === doctor._id;
                  return (
                    <article
                      key={doctor._id}
                      className={`h-full rounded p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-lg transition-colors duration-state-change ease-state-change ${
                        isSelected
                          ? 'bg-primary-container/15 border-2 border-primary ring-2 ring-primary/20'
                          : 'bg-surface-container-lowest border border-outline-variant'
                      }`}
                    >
                      <div className="flex flex-col gap-gutter-md">
                        <div className="flex items-center gap-gutter-md">
                          <div
                            className="w-16 h-16 rounded-full bg-primary-container text-on-primary-container border border-primary/20 flex items-center justify-center font-title text-title-md shrink-0"
                            aria-label={`${doctor.name} initials`}
                          >
                            <span>{getInitials(doctor.name)}</span>
                          </div>
                          <div className="flex flex-col gap-gutter-xs">
                            <h3 className="font-title text-title-lg text-on-surface">
                              {doctor.name}
                            </h3>
                            <p className="font-label text-label-md text-primary">
                              {doctor.department || selectedDepartment}
                            </p>
                            {doctor.qualification && (
                              <p className="font-body text-label-sm text-on-surface-variant">
                                {doctor.qualification}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-gutter-sm p-gutter-sm rounded bg-surface-container-low border border-outline-variant">
                          <span
                            className="material-symbols-outlined text-on-surface-variant"
                            aria-hidden="true"
                          >
                            schedule
                          </span>
                          <span className="font-body text-body-md text-on-surface tabular-nums">
                            {doctor.availableTimings || 'Timings not specified'}
                          </span>
                        </div>
                      </div>

                      <footer>
                        <button
                          type="button"
                          onClick={() => handleSelectDoctor(doctor)}
                          className={
                            isSelected
                              ? 'w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[48px] rounded bg-primary-container text-on-primary-container border border-primary font-label text-label-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change'
                              : 'w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[48px] rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change'
                          }
                        >
                          <span>{isSelected ? 'Selected' : 'Select'}</span>
                        </button>
                      </footer>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Inline Booking Error */}
          {bookingError && (
            <div
              role="alert"
              className="p-gutter-md rounded bg-error-container text-on-error-container border border-error/30 flex items-center gap-gutter-sm"
            >
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                error
              </span>
              <p className="font-label text-label-md">{bookingError}</p>
            </div>
          )}

          {/* Inline Booking Confirmation */}
          {bookingSuccess && (
            <div
              id="booking-confirmation"
              role="status"
              className="p-gutter-md rounded bg-success-container text-on-success-container border border-outline-variant flex items-center gap-gutter-sm"
            >
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                check_circle
              </span>
              <p id="booking-confirmation-text" className="font-label text-label-lg">
                {bookingSuccess}
              </p>
            </div>
          )}

          {/* Book Token Action Bar */}
          <div className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface-variant">
                Selected Consultation
              </span>
              <p id="selected-doctor-label" className="font-title text-title-md text-on-surface">
                {!selectedDepartment
                  ? 'Select a department and doctor above to continue'
                  : selectedDoctor
                    ? `${selectedDoctor.name} • ${selectedDepartment}`
                    : `Department: ${selectedDepartment} — select a doctor above`}
              </p>
            </div>

            <button
              id="btn-book-token"
              type="button"
              onClick={handleBookToken}
              disabled={isBookDisabled}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md min-h-[56px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span>{bookingLoading ? 'Booking...' : 'Book Token'}</span>
            </button>
          </div>
        </section>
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
