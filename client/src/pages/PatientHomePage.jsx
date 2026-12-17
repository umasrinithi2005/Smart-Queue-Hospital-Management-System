import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import QueueAssistant from '../components/QueueAssistant';
import { DEPARTMENTS } from '../constants/departments';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import {
  evaluateDateForDoctor,
  formatDisplayDate,
  getLocalTodayDateString,
  getUpcomingDateOptions,
  parseDoctorAvailableDays,
} from '../utils/dateUtils';
import { getInitials } from '../utils/getInitials';
import { formatAvailableTimings12h } from '../utils/time';

const getFormattedToday = () =>
  new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

/**
 * Patient Home page styled to match the SmartQueue Stitch design.
 * Step 1: Choose department -> Step 2: Select doctor -> Step 3: Select appointment date -> Book Token.
 */
export default function PatientHomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const redirectTimerRef = useRef(null);

  const [todayStr] = useState(getLocalTodayDateString);
  const [todayLabel] = useState(getFormattedToday);
  const dateOptions = useMemo(() => getUpcomingDateOptions(7), []);

  const [selectedDepartment, setSelectedDepartment] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [doctors, setDoctors] = useState([]);
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [selectedDate, setSelectedDate] = useState('');

  const [loadingDoctors, setLoadingDoctors] = useState(false);
  const [doctorsError, setDoctorsError] = useState('');

  // Debounce search text by 300ms for Supabase doctor search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const [loadingDateStats, setLoadingDateStats] = useState(false);
  const [dateStatsError, setDateStatsError] = useState('');
  const [dateBookedCount, setDateBookedCount] = useState(null);
  const [queueRefreshTick, setQueueRefreshTick] = useState(0);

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
    let active = true;

    const fetchQuickLinkData = async () => {
      const localToday = getLocalTodayDateString();
      try {
        const { data } = await api.get('/tokens/my');
        if (!active) return;
        const list = data.tokens || [];
        const todayCurrent =
          list.find((t) => t.date === localToday && t.status === 'In Progress') ||
          list.find((t) => t.date === localToday && t.status === 'Waiting');
        const upcomingCurrent = list.find(
          (t) => t.date >= localToday && (t.status === 'Waiting' || t.status === 'In Progress')
        );
        const current = todayCurrent || upcomingCurrent || null;
        setActiveToken(current);

        if (current?.doctor?._id && current.date === localToday) {
          const queueRes = await api.get(`/queue/${current.doctor._id}`, {
            params: { date: localToday, today: localToday },
          });
          if (!active) return;
          setLiveQueue(queueRes.data);
        } else {
          setLiveQueue(null);
        }
      } catch (err) {
        console.error('Quick-link data fetch error:', err.response?.data || err.message);
      }
    };

    fetchQuickLinkData();
    return () => {
      active = false;
    };
  }, [queueRefreshTick]);

  const handleAssistantQueueChanged = useCallback(() => {
    setQueueRefreshTick((prev) => prev + 1);
  }, []);

  // Fetch booked patient count from Supabase when both doctor and date are selected
  useEffect(() => {
    if (!selectedDoctor?._id || !selectedDate) {
      return undefined;
    }

    let active = true;
    const localToday = getLocalTodayDateString();

    const loadBookedCount = async () => {
      try {
        const { data } = await api.get(`/queue/${selectedDoctor._id}`, {
          params: { date: selectedDate, today: localToday },
        });
        if (!active) return;
        const count =
          typeof data.bookedCount === 'number'
            ? data.bookedCount
            : (data.waitingCount || 0) + (data.nowServing ? 1 : 0) + (data.completedCount || 0);
        setDateBookedCount(count);
        setDateStatsError('');
      } catch (err) {
        if (!active) return;
        const message =
          err.response?.data?.message ||
          err.message ||
          'Unable to load booked patient count for the selected date.';
        console.error('Supabase date booked count error:', message, err);
        setDateStatsError(message);
        setDateBookedCount(null);
      } finally {
        if (active) setLoadingDateStats(false);
      }
    };

    loadBookedCount();
    return () => {
      active = false;
    };
  }, [selectedDoctor?._id, selectedDate, queueRefreshTick]);

  const hasDoctorQuery = Boolean(selectedDepartment || debouncedSearch);

  const retryFetchDoctors = useCallback(async (department, search) => {
    if (!department && !search) return;
    setLoadingDoctors(true);
    setDoctorsError('');
    try {
      const { data } = await api.get('/doctors', {
        params: {
          department: department || undefined,
          search: search || undefined,
        },
      });
      setDoctors(data.doctors || []);
    } catch (error) {
      const message =
        error.response?.data?.message ||
        error.message ||
        'Unable to load doctors right now.';
      console.error('Supabase doctors fetch error:', message, error);
      setDoctorsError(message);
      setDoctors([]);
    } finally {
      setLoadingDoctors(false);
    }
  }, []);

  // Fetch available doctors from Supabase whenever department or debounced search changes
  useEffect(() => {
    let active = true;

    const loadDoctors = async () => {
      await Promise.resolve();
      if (!active) return;

      if (!selectedDepartment && !debouncedSearch) {
        setDoctors([]);
        setLoadingDoctors(false);
        setDoctorsError('');
        return;
      }

      setLoadingDoctors(true);
      try {
        const { data } = await api.get('/doctors', {
          params: {
            department: selectedDepartment || undefined,
            search: debouncedSearch || undefined,
          },
        });
        if (!active) return;

        setDoctors(data.doctors || []);
        setDoctorsError('');
      } catch (error) {
        if (!active) return;
        const message =
          error.response?.data?.message ||
          error.message ||
          'Unable to load doctors right now.';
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
  }, [selectedDepartment, debouncedSearch]);

  const handleDepartmentChange = (e) => {
    const nextDepartment = e.target.value;
    setSelectedDepartment(nextDepartment);
    setSelectedDoctor(null);
    setSelectedDate('');
    setDateBookedCount(null);
    setDateStatsError('');
    setDoctors([]);
    setDoctorsError('');
    setBookingError('');
    setBookingSuccess('');
    setLoadingDoctors(Boolean(nextDepartment || debouncedSearch));
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedDoctor(null);
    setSelectedDate('');
    setDateBookedCount(null);
    setDateStatsError('');
    setBookingError('');
    setBookingSuccess('');
  };

  const handleSelectDoctor = (doctor) => {
    setSelectedDoctor(doctor);
    setSelectedDate('');
    setDateBookedCount(null);
    setDateStatsError('');
    setBookingError('');
    setBookingSuccess('');
  };

  const handleSelectDate = (dateOption) => {
    const check = evaluateDateForDoctor(
      dateOption.dateStr,
      selectedDoctor?.availableTimings,
      getLocalTodayDateString()
    );
    if (!check.available) {
      setBookingError(check.reason);
      return;
    }
    setSelectedDate(dateOption.dateStr);
    setLoadingDateStats(true);
    setDateStatsError('');
    setDateBookedCount(null);
    setBookingError('');
    setBookingSuccess('');
  };

  const handleBookToken = async () => {
    setBookingError('');
    setBookingSuccess('');

    if (!effectiveDepartment || !selectedDoctor || !selectedDate) return;

    const currentToday = getLocalTodayDateString();
    const dateCheck = evaluateDateForDoctor(
      selectedDate,
      selectedDoctor.availableTimings,
      currentToday
    );
    if (!dateCheck.available) {
      setBookingError(dateCheck.reason);
      return;
    }

    setBookingLoading(true);
    try {
      const { data } = await api.post('/tokens', {
        doctorId: selectedDoctor._id,
        department: effectiveDepartment,
        date: selectedDate,
        today: currentToday,
      });

      const bookedToken = data.token;
      setBookingSuccess(
        `Token #${bookedToken.tokenNumber} booked with ${selectedDoctor.name} (${effectiveDepartment}) for ${formatDisplayDate(bookedToken.date)}. Redirecting to Tokens...`
      );

      redirectTimerRef.current = setTimeout(() => {
        navigate('/tokens');
      }, 1200);
    } catch (error) {
      const message =
        error.response?.data?.message ||
        error.message ||
        'Could not book token. Please try again.';
      console.error('Supabase book token error:', message, error);
      setBookingError(message);
    } finally {
      setBookingLoading(false);
    }
  };

  const selectedDateEval = useMemo(() => {
    if (!selectedDoctor || !selectedDate) {
      return { available: false, reason: '' };
    }
    return evaluateDateForDoctor(selectedDate, selectedDoctor.availableTimings, todayStr);
  }, [selectedDoctor, selectedDate, todayStr]);

  const doctorAvailableDaysSet = useMemo(
    () => (selectedDoctor ? parseDoctorAvailableDays(selectedDoctor.availableTimings) : null),
    [selectedDoctor]
  );

  const effectiveDepartment = selectedDepartment || selectedDoctor?.department || '';

  const isBookDisabled =
    bookingLoading ||
    !effectiveDepartment ||
    !selectedDoctor ||
    !selectedDate ||
    !selectedDateEval.available;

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
                    ? `Token #${activeToken.tokenNumber} • ${activeToken.doctor?.name || '—'} • ${activeToken.date}`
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
                  Step 1: Choose a department. Step 2: Select a doctor. Step 3: Pick an appointment date and book.
                </p>
            </div>

            {/* Department Dropdown & Doctor Search Box */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm w-full md:w-auto md:min-w-[540px]">
              <label className="flex flex-col gap-gutter-xs w-full">
                <span className="font-label text-label-md text-on-surface">
                  Search doctor
                </span>
                <div className="relative flex items-center">
                  <span
                    aria-hidden="true"
                    className="material-symbols-outlined absolute left-gutter-md text-outline pointer-events-none"
                  >
                    search
                  </span>
                  <input
                    id="doctor-search-input"
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search doctor by name or department"
                    aria-label="Search doctor by name or department"
                    className="w-full min-h-[52px] pl-12 pr-11 py-gutter-sm rounded bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      aria-label="Clear doctor search"
                      className="absolute right-1.5 inline-flex items-center justify-center w-9 h-9 rounded-full text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        close
                      </span>
                    </button>
                  )}
                </div>
              </label>

              <label className="flex flex-col gap-gutter-xs w-full">
                <span className="font-label text-label-md text-on-surface">Department</span>
                <select
                  id="department-filter"
                  value={selectedDepartment}
                  onChange={handleDepartmentChange}
                  className="w-full min-h-[52px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
                >
                  <option value="">All / Select a department</option>
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Step 2: Doctor Selection Section */}
          <div
            aria-disabled={!hasDoctorQuery}
            className={!hasDoctorQuery ? 'opacity-60 pointer-events-none select-none' : ''}
          >
            {/* Disabled Prompt Until Department or Search Entered */}
            {!hasDoctorQuery && (
              <div className="rounded border border-dashed border-outline-variant bg-surface-container-low p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-3xl text-outline" aria-hidden="true">
                  medical_services
                </span>
                <p className="font-title text-title-md text-on-surface-variant">
                  Select a department or search to see doctors
                </p>
              </div>
            )}

            {/* Result Count */}
            {hasDoctorQuery && !loadingDoctors && !doctorsError && (
              <div className="flex items-center justify-between gap-gutter-sm mb-gutter-sm">
                <p
                  id="doctor-search-count"
                  role="status"
                  className="font-label text-label-md text-on-surface-variant tabular-nums"
                >
                  {doctors.length === 1 ? '1 doctor found' : `${doctors.length} doctors found`}
                </p>
              </div>
            )}

            {/* Doctors Loading State */}
            {hasDoctorQuery && loadingDoctors && (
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
            {hasDoctorQuery && !loadingDoctors && doctorsError && (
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
                  onClick={() => retryFetchDoctors(selectedDepartment, debouncedSearch)}
                  className="min-h-[40px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:bg-surface-container-low transition-colors duration-state-change ease-state-change"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Empty Doctors State (only when query returns empty list) */}
            {hasDoctorQuery && !loadingDoctors && !doctorsError && doctors.length === 0 && (
              <div className="rounded border border-outline-variant bg-surface-container-lowest p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-3xl text-outline" aria-hidden="true">
                  medical_services
                </span>
                <h3 className="font-title text-title-md text-on-surface">
                  {debouncedSearch
                    ? `No doctors found for '${debouncedSearch}'`
                    : 'No doctors available in this department'}
                </h3>
                <p className="font-body text-body-md text-on-surface-variant">
                  {debouncedSearch
                    ? 'Try another doctor name or department, or clear the search box.'
                    : 'Please choose another department above to check available consultations.'}
                </p>
              </div>
            )}

            {/* Doctor Cards Grid */}
            {hasDoctorQuery && !loadingDoctors && !doctorsError && doctors.length > 0 && (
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
                            {formatAvailableTimings12h(doctor.availableTimings)}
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

          {/* Step 3: Appointment Date Picker (Enabled once a doctor is selected) */}
          <div
            aria-disabled={!selectedDoctor}
            className={`flex flex-col gap-gutter-md ${
              !selectedDoctor ? 'opacity-60 pointer-events-none select-none' : ''
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-xs">
              <div>
                <h3 className="font-title text-title-lg text-on-surface">
                  Select Appointment Date
                </h3>
                <p className="font-body text-body-md text-on-surface-variant">
                  {!selectedDoctor
                    ? 'Select a doctor above to view available dates for the next 7 days.'
                      : doctorAvailableDaysSet
                        ? `Schedule: ${formatAvailableTimings12h(selectedDoctor.availableTimings)} (unavailable days are disabled)`
                        : `Schedule: ${formatAvailableTimings12h(selectedDoctor.availableTimings)} • All days over the next 7 days are available.`}
                </p>
              </div>
              {selectedDoctor && selectedDate && (
                <div className="text-left sm:text-right">
                  {loadingDateStats ? (
                    <span className="font-label text-label-md text-on-surface-variant">
                      Checking booked patients...
                    </span>
                  ) : dateStatsError ? (
                    <span role="alert" className="font-label text-label-md text-error">
                      {dateStatsError}
                    </span>
                  ) : (
                    <span
                      id="date-booked-count"
                      className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant font-label text-label-md text-on-surface tabular-nums"
                    >
                      <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                        group
                      </span>
                      <span>
                        {dateBookedCount === 1
                          ? '1 patient already booked'
                          : `${dateBookedCount ?? 0} patients already booked`}
                      </span>
                    </span>
                  )}
                </div>
              )}
            </div>

            {!selectedDoctor ? (
              <div className="rounded border border-dashed border-outline-variant bg-surface-container-low p-gutter-lg text-center">
                <p className="font-body text-body-md text-on-surface-variant">
                  Select a doctor first to pick an appointment date.
                </p>
              </div>
            ) : (
              <div
                id="appointment-date-picker"
                role="radiogroup"
                aria-label="Appointment date selection"
                className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-gutter-sm"
              >
                {dateOptions.map((option) => {
                  const dateCheck = evaluateDateForDoctor(
                    option.dateStr,
                    selectedDoctor.availableTimings,
                    todayStr
                  );
                  const isChosen = selectedDate === option.dateStr;

                  return (
                    <button
                      key={option.dateStr}
                      type="button"
                      role="radio"
                      aria-checked={isChosen}
                      disabled={!dateCheck.available}
                      onClick={() => handleSelectDate(option)}
                      title={!dateCheck.available ? dateCheck.reason : option.fullLabel}
                      className={`flex flex-col items-center justify-center gap-0.5 px-gutter-sm py-gutter-md rounded border text-center transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                        !dateCheck.available
                          ? 'bg-surface-container-low border-outline-variant text-outline opacity-50 cursor-not-allowed'
                          : isChosen
                            ? 'bg-primary text-on-primary border-primary shadow-sm'
                            : 'bg-surface-container-lowest border-outline-variant text-on-surface hover:border-primary hover:bg-surface-container-low'
                      }`}
                    >
                      <span className="font-label text-label-sm uppercase tracking-wider">
                        {option.isToday ? 'Today' : option.weekdayShort}
                      </span>
                      <span className="font-headline text-title-lg tabular-nums">
                        {option.dayNum}
                      </span>
                      <span className="font-body text-label-sm">
                        {option.monthShort}
                      </span>
                    </button>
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

          {/* Confirmation Summary & Book Token Action Bar */}
          <div className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs flex-1">
              <span className="font-label text-label-md text-on-surface-variant">
                {effectiveDepartment && selectedDoctor && selectedDate
                  ? 'Booking Confirmation Summary'
                  : 'Selected Consultation'}
              </span>
              {effectiveDepartment && selectedDoctor && selectedDate ? (
                <div
                  id="booking-summary"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm pt-gutter-xs"
                >
                  <div>
                    <span className="block font-label text-label-sm text-on-surface-variant">
                      Doctor
                    </span>
                    <span id="selected-doctor-label" className="font-title text-title-md text-on-surface">
                      {selectedDoctor.name}
                    </span>
                  </div>
                  <div>
                    <span className="block font-label text-label-sm text-on-surface-variant">
                      Department
                    </span>
                    <span className="font-title text-title-md text-on-surface">
                      {effectiveDepartment}
                    </span>
                  </div>
                  <div>
                    <span className="block font-label text-label-sm text-on-surface-variant">
                      Appointment Date
                    </span>
                    <span className="font-title text-title-md text-primary tabular-nums">
                      {formatDisplayDate(selectedDate)}
                    </span>
                  </div>
                  <div>
                    <span className="block font-label text-label-sm text-on-surface-variant">
                      Clinic Timings
                    </span>
                    <span className="font-body text-body-md text-on-surface tabular-nums">
                      {formatAvailableTimings12h(selectedDoctor.availableTimings)}
                    </span>
                  </div>
                </div>
              ) : (
                <p id="selected-doctor-label" className="font-title text-title-md text-on-surface">
                  {!effectiveDepartment && !selectedDoctor
                    ? 'Select a department, search, doctor, and date above to continue'
                    : !selectedDoctor
                      ? `Department: ${effectiveDepartment} — select a doctor above`
                      : `${selectedDoctor.name} • ${effectiveDepartment} — pick an appointment date above`}
                </p>
              )}
            </div>

            <button
              id="btn-book-token"
              type="button"
              onClick={handleBookToken}
              disabled={isBookDisabled}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md min-h-[56px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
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

      {/* Floating AI Booking Assistant */}
      <QueueAssistant onQueueChanged={handleAssistantQueueChanged} />
    </div>
  );
}
