import { useCallback, useEffect, useMemo, useState } from 'react';
import DoctorAvailabilityToggle from '../components/DoctorAvailabilityToggle';
import DoctorLayout from '../components/DoctorLayout';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import socket from '../services/socket';
import { formatDisplayDate, getLocalTodayDateString } from '../utils/dateUtils';
import { formatDateTimeTo12h } from '../utils/time';

const STATUS_BADGE_CLASSES = {
  Completed: 'bg-success-container text-on-success-container',
  'In Progress': 'bg-primary-container text-on-primary-container',
  Waiting: 'bg-warning-container text-on-warning-container',
  Cancelled: 'bg-error-container text-on-error-container',
};

/**
 * Doctor Appointments page styled to match the SmartQueue Stitch design.
 * Includes a date selector defaulting to today, loads appointments for the selected date,
 * restricts "Call next" and "Mark completed" to today's date, and updates live via Socket.IO.
 */
export default function DoctorAppointmentsPage() {
  const { user } = useAuth();

  const [todayStr] = useState(getLocalTodayDateString);
  const [selectedDate, setSelectedDate] = useState(getLocalTodayDateString);
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');

  const isTodaySelected = selectedDate === todayStr;
  const selectedDateLabel = useMemo(() => formatDisplayDate(selectedDate), [selectedDate]);

  const doctorDisplayName = useMemo(() => {
    if (!user?.name) return 'Doctor';
    return /^dr\.?\s/i.test(user.name) ? user.name : `Dr. ${user.name}`;
  }, [user]);

  const fetchAppointments = useCallback(
    async ({ silent = false, date = selectedDate } = {}) => {
      if (!silent) {
        setLoading(true);
        setLoadError('');
      }
      try {
        const { data } = await api.get('/doctor/appointments', {
          params: { date, today: todayStr },
        });
        setAppointments(data.appointments || []);
      } catch (err) {
        const message =
          err.response?.data?.message || 'Unable to load appointments. Please try again.';
        console.error('Supabase appointments fetch error:', message, err);
        if (!silent) {
          setLoadError(message);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedDate, todayStr]
  );

  // Load whenever selectedDate changes
  useEffect(() => {
    let active = true;

    const loadForDate = async () => {
      try {
        const { data } = await api.get('/doctor/appointments', {
          params: { date: selectedDate, today: todayStr },
        });
        if (!active) return;
        setAppointments(data.appointments || []);
        setLoadError('');
      } catch (err) {
        if (!active) return;
        const message =
          err.response?.data?.message || 'Unable to load appointments. Please try again.';
        console.error('Supabase appointments fetch error:', message, err);
        setLoadError(message);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadForDate();
    return () => {
      active = false;
    };
  }, [selectedDate, todayStr]);

  // Subscribe to Socket.IO live queue updates filtered by doctor and today's date
  useEffect(() => {
    const doctorId = user?._id;
    if (!doctorId) return undefined;

    const handleConnect = () => {
      socket.emit('queue:join', { doctorId, date: todayStr });
    };

    const handleQueueUpdate = (payload) => {
      if (
        String(payload?.doctorId) === String(doctorId) &&
        payload?.date === todayStr &&
        selectedDate === todayStr
      ) {
        fetchAppointments({ silent: true, date: todayStr });
      }
    };

    socket.on('connect', handleConnect);
    socket.on('queue:update', handleQueueUpdate);

    if (!socket.connected) {
      socket.connect();
    } else {
      socket.emit('queue:join', { doctorId, date: todayStr });
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('queue:update', handleQueueUpdate);
      if (socket.connected) {
        socket.emit('queue:leave', { doctorId, date: todayStr });
      }
    };
  }, [user?._id, todayStr, selectedDate, fetchAppointments]);

  const currentToken = useMemo(
    () => appointments.find((t) => t.status === 'In Progress') || null,
    [appointments]
  );

  const waitingTokens = useMemo(
    () => appointments.filter((t) => t.status === 'Waiting'),
    [appointments]
  );

  const nextToken = waitingTokens[0] || null;

  const handleDateChange = (nextDate) => {
    if (!nextDate || nextDate === selectedDate) return;
    setSelectedDate(nextDate);
    setLoading(true);
    setLoadError('');
    setActionError('');
  };

  const handleCallNext = async () => {
    if (!isTodaySelected) return;
    setActionError('');
    setActionLoading(true);
    try {
      await api.patch('/doctor/call-next', { date: selectedDate, today: todayStr });
      await fetchAppointments({ silent: true, date: todayStr });
    } catch (err) {
      setActionError(err.response?.data?.message || 'Unable to call next patient.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleMarkCompleted = async () => {
    if (!currentToken || !isTodaySelected) return;
    setActionError('');
    setActionLoading(true);
    try {
      await api.patch(`/doctor/complete/${currentToken._id}`, { today: todayStr });
      await fetchAppointments({ silent: true, date: todayStr });
    } catch (err) {
      setActionError(err.response?.data?.message || 'Unable to mark consultation completed.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <DoctorLayout>
      {/* Top Header with Availability Toggle & Date Selector */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-sm">
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
              {isTodaySelected
                ? `Today's queue for ${doctorDisplayName}`
                : `Appointments for ${doctorDisplayName}`}
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant tabular-nums">
              {user?.department || 'Department not set'} • {selectedDateLabel}
            </p>
          </div>
          <DoctorAvailabilityToggle />
        </div>

        <div className="flex items-end gap-gutter-sm">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-on-surface">Appointment Date</span>
            <input
              id="doctor-date-filter"
              type="date"
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="min-h-[48px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
            />
          </label>
          {!isTodaySelected && (
            <button
              type="button"
              onClick={() => handleDateChange(todayStr)}
              className="min-h-[48px] px-gutter-md py-gutter-xs rounded bg-primary-container text-on-primary-container font-label text-label-md hover:opacity-90 transition-colors duration-state-change ease-state-change"
            >
              Today
            </button>
          )}
        </div>
      </header>

      {/* Action Error Banner */}
      {actionError && (
        <div
          role="alert"
          className="p-gutter-md rounded bg-error-container text-on-error-container border border-error/30 flex items-center justify-between gap-gutter-sm"
        >
          <div className="flex items-center gap-gutter-sm">
            <span className="material-symbols-outlined shrink-0" aria-hidden="true">
              error
            </span>
            <p className="font-label text-label-lg">{actionError}</p>
          </div>
          <button
            type="button"
            onClick={() => setActionError('')}
            aria-label="Dismiss error"
            className="inline-flex items-center justify-center w-8 h-8 rounded hover:bg-error/10"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>
      )}

      {/* Highlighted Current Patient + Waiting Count Cards */}
      <section aria-label="Queue controls" className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        {/* Current Patient Card */}
        <article className="lg:col-span-8 h-full bg-surface-container-lowest border-2 border-primary rounded p-gutter-lg md:p-gutter-xl shadow-sm flex flex-col justify-between gap-gutter-lg">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">
                Active Consultation
              </span>
              <h2
                id="current-token-heading"
                className="font-headline text-headline-lg-mobile md:text-headline-lg text-primary tabular-nums"
              >
                {currentToken
                  ? `Current patient: Token ${currentToken.tokenNumber}`
                  : nextToken
                    ? `Ready for Token ${nextToken.tokenNumber}`
                    : 'No active consultation'}
              </h2>
              <p id="current-patient-name" className="font-title text-title-lg text-on-surface">
                {currentToken
                  ? `${currentToken.patient?.name || 'Patient'} • ${formatDateTimeTo12h(
                      currentToken.createdAt
                    )}`
                  : nextToken
                    ? `Next waiting: ${nextToken.patient?.name || 'Patient'}`
                    : 'No patients waiting in the queue right now'}
              </p>
            </div>

            {currentToken ? (
              <span
                role="status"
                className="self-start inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-md shrink-0"
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  stethoscope
                </span>
                <span>In Progress</span>
              </span>
            ) : (
              <span
                role="status"
                className="self-start inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-container-low text-on-surface-variant font-label text-label-md shrink-0"
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  schedule
                </span>
                <span>{nextToken ? 'Standby' : 'Queue Clear'}</span>
              </span>
            )}
          </div>

          <footer className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
            {!isTodaySelected && (
              <p className="font-label text-label-md text-on-surface-variant">
                Call next and Mark completed work only for today&apos;s date ({formatDisplayDate(todayStr)}).
              </p>
            )}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-md">
              <button
                id="btn-call-next"
                type="button"
                onClick={handleCallNext}
                disabled={
                  !isTodaySelected ||
                  actionLoading ||
                  Boolean(currentToken) ||
                  waitingTokens.length === 0
                }
                className="flex-1 inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[52px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  campaign
                </span>
                <span>Call next</span>
              </button>

              <button
                id="btn-mark-completed"
                type="button"
                onClick={handleMarkCompleted}
                disabled={!isTodaySelected || actionLoading || !currentToken}
                className="flex-1 inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[52px] rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  check_circle
                </span>
                <span>Mark completed</span>
              </button>
            </div>
          </footer>
        </article>

        {/* Waiting Patients Count Card */}
        <article className="lg:col-span-4 h-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg md:p-gutter-xl shadow-sm flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-on-surface-variant">
              Waiting patients
            </span>
            <p
              id="waiting-count"
              className="font-display text-display-lg-mobile md:text-display-lg text-on-surface tabular-nums"
            >
              {loading ? '...' : waitingTokens.length}
            </p>
          </div>

          <div className="p-gutter-md rounded bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm">
            <span id="next-token-label" className="font-title text-title-md text-primary tabular-nums">
              {nextToken ? `Next: Token ${nextToken.tokenNumber}` : 'Queue clear'}
            </span>
            <span className="material-symbols-outlined text-primary" aria-hidden="true">
              arrow_forward
            </span>
          </div>
        </article>
      </section>

      {/* Selected Date Patients Table */}
      <section aria-labelledby="patients-table-heading" className="flex flex-col gap-gutter-md">
        <h2 id="patients-table-heading" className="font-headline text-headline-md text-on-surface">
          {isTodaySelected ? "Today's Patients" : `Patients for ${selectedDateLabel}`}
        </h2>

        {loading && (
          <div
            role="status"
            aria-label="Loading appointments"
            className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm animate-pulse flex flex-col gap-gutter-md"
          >
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-12 rounded bg-surface-container-low" />
            ))}
          </div>
        )}

        {!loading && loadError && (
          <div
            role="alert"
            className="rounded border border-error/30 bg-error-container p-gutter-lg text-on-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
          >
            <p className="font-label text-label-lg">{loadError}</p>
            <button
              type="button"
              onClick={() => fetchAppointments()}
              className="min-h-[44px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:bg-surface-container-low"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !loadError && appointments.length === 0 && (
          <div className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-xl text-center shadow-sm flex flex-col items-center gap-gutter-sm">
            <span className="material-symbols-outlined text-3xl text-outline" aria-hidden="true">
              event_busy
            </span>
            <h3 className="font-title text-title-md text-on-surface">No patients for this date</h3>
            <p className="font-body text-body-md text-on-surface-variant">
              {isTodaySelected
                ? 'New patient bookings for today will appear here automatically in real time.'
                : `No appointments booked for ${selectedDateLabel}.`}
            </p>
          </div>
        )}

        {!loading && !loadError && appointments.length > 0 && (
          <div className="bg-surface-container-lowest border border-outline-variant rounded shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant bg-surface-container-low">
                  <th
                    scope="col"
                    className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant"
                  >
                    Token
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant"
                  >
                    Patient Name
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant"
                  >
                    Time
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant"
                  >
                    Status
                  </th>
                </tr>
              </thead>
              <tbody id="patients-tbody" className="divide-y divide-outline-variant">
                {appointments.map((appt) => {
                  const isCurrent = currentToken?._id === appt._id;
                  const isNext = nextToken?._id === appt._id;
                  const rowBgClass = isCurrent
                    ? 'bg-primary-container/25'
                    : isNext
                      ? 'bg-warning-container/20'
                      : '';
                  const badgeClass =
                    STATUS_BADGE_CLASSES[appt.status] || STATUS_BADGE_CLASSES.Waiting;

                  return (
                    <tr key={appt._id} data-token={appt.tokenNumber} className={rowBgClass}>
                      <td
                        className={`px-gutter-lg py-gutter-md font-title text-title-md tabular-nums whitespace-nowrap ${
                          isCurrent ? 'text-primary' : 'text-on-surface'
                        }`}
                      >
                        <div className="inline-flex items-center gap-gutter-sm">
                          <span>Token {appt.tokenNumber}</span>
                          {isNext && (
                            <span className="px-gutter-sm py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                              Next
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className={`px-gutter-lg py-gutter-md text-on-surface ${
                          isCurrent
                            ? 'font-label text-label-lg'
                            : 'font-body text-body-lg'
                        }`}
                      >
                        {appt.patient?.name || 'Patient'}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant tabular-nums whitespace-nowrap">
                        {formatDateTimeTo12h(appt.createdAt)}
                      </td>
                      <td className="px-gutter-lg py-gutter-md whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full font-label text-label-md ${badgeClass}`}
                        >
                          {appt.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </DoctorLayout>
  );
}
