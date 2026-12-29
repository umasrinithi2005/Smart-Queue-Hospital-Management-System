import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import HospitalFooter from '../components/HospitalFooter';
import Navbar from '../components/Navbar';
import RescheduleTokenModal from '../components/RescheduleTokenModal';
import api from '../services/api';
import socket from '../services/socket';
import { formatDisplayDate, getLocalTodayDateString } from '../utils/dateUtils';
import { formatAvailableTimings12h, formatDateTimeTo12h } from '../utils/time';

const STATUS_BADGE_MAP = {
  Waiting: {
    classes: 'bg-warning-container text-on-warning-container',
    icon: 'schedule',
  },
  Upcoming: {
    classes: 'bg-primary-container text-on-primary-container',
    icon: 'event',
  },
  'In Progress': {
    classes: 'bg-primary-container text-on-primary-container',
    icon: 'stethoscope',
  },
  Completed: {
    classes: 'bg-success-container text-on-success-container',
    icon: 'check_circle',
  },
  Cancelled: {
    classes: 'bg-error-container text-on-error-container',
    icon: 'cancel',
  },
};

function StatusBadge({ status }) {
  const config = STATUS_BADGE_MAP[status] || STATUS_BADGE_MAP.Waiting;
  return (
    <span
      role="status"
      className={`self-start sm:self-center inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full font-label text-label-md shrink-0 ${config.classes}`}
    >
      <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
        {config.icon}
      </span>
      <span>{status}</span>
    </span>
  );
}

/**
 * Patient Tokens page styled to match the SmartQueue Stitch design.
 * Displays the active token, live queue progress via GET /api/queue/:doctorId + Socket.IO,
 * a "Your turn is near" banner, cancel confirmation modal, and previous tokens list.
 */
export default function PatientTokensPage() {
  const [todayStr] = useState(getLocalTodayDateString);
  const [tokens, setTokens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [queueData, setQueueData] = useState(null);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState('');

  const [cancelTarget, setCancelTarget] = useState(null);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const fetchMyTokens = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const { data } = await api.get('/tokens/my');
      setTokens(data.tokens || []);
    } catch (err) {
      if (!silent) {
        setError(err.response?.data?.message || 'Unable to load your tokens. Please try again.');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;

    const loadInitialTokens = async () => {
      try {
        const { data } = await api.get('/tokens/my');
        if (!active) return;
        setTokens(data.tokens || []);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || 'Unable to load your tokens. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadInitialTokens();
    return () => {
      active = false;
    };
  }, []);

  // Prioritize today's active 'In Progress' or 'Waiting' token for live queue tracking
  const activeToken = useMemo(() => {
    return (
      tokens.find((t) => t.date === todayStr && t.status === 'In Progress') ||
      tokens.find((t) => t.date === todayStr && t.status === 'Waiting') ||
      null
    );
  }, [tokens, todayStr]);

  // Future-dated Waiting tokens are shown as Upcoming (without live queue progress)
  const upcomingTokens = useMemo(() => {
    return tokens
      .filter((t) => t.date > todayStr && (t.status === 'Waiting' || t.status === 'In Progress'))
      .sort((a, b) => a.date.localeCompare(b.date) || a.tokenNumber - b.tokenNumber);
  }, [tokens, todayStr]);

  const previousTokens = useMemo(() => {
    const upcomingIds = new Set(upcomingTokens.map((t) => t._id));
    return tokens.filter((t) => t._id !== activeToken?._id && !upcomingIds.has(t._id));
  }, [tokens, activeToken, upcomingTokens]);

  const activeDoctorId = activeToken?.doctor?._id || activeToken?.doctor || null;
  const activeDate = activeToken?.date || null;
  const isTodayActiveToken = Boolean(activeToken && activeDate === todayStr);
  const isActiveDoctorUnapproved = Boolean(
    activeToken?.doctor?.approvalStatus && activeToken.doctor.approvalStatus !== 'approved'
  );

  // Fetch initial live queue summary and subscribe to Socket.IO ONLY for today's active token when doctor is approved
  useEffect(() => {
    if (!activeDoctorId || !isTodayActiveToken || isActiveDoctorUnapproved) {
      return undefined;
    }

    let isMounted = true;

    const loadQueue = async () => {
      try {
        const { data } = await api.get(`/queue/${activeDoctorId}`, {
          params: { date: todayStr, today: todayStr },
        });
        if (isMounted) {
          setQueueData(data);
          setQueueError('');
        }
      } catch (err) {
        const msg = err.response?.data?.message || 'Unable to load live queue status.';
        console.error('Supabase queue fetch error:', msg, err);
        if (isMounted) {
          setQueueError(msg);
        }
      } finally {
        if (isMounted) setQueueLoading(false);
      }
    };

    loadQueue();

    // Connect Socket.IO and join room filtered by doctorId and today's date
    const handleConnect = () => {
      socket.emit('queue:join', { doctorId: activeDoctorId, date: todayStr });
    };

    const handleQueueUpdate = (payload) => {
      if (!isMounted) return;
      if (String(payload?.doctorId) === String(activeDoctorId) && payload?.date === todayStr) {
        setQueueData(payload);
        fetchMyTokens({ silent: true });
      }
    };

    socket.on('connect', handleConnect);
    socket.on('queue:update', handleQueueUpdate);

    if (!socket.connected) {
      socket.connect();
    } else {
      socket.emit('queue:join', { doctorId: activeDoctorId, date: todayStr });
    }

    return () => {
      isMounted = false;
      socket.off('connect', handleConnect);
      socket.off('queue:update', handleQueueUpdate);
      if (socket.connected) {
        socket.emit('queue:leave', { doctorId: activeDoctorId, date: todayStr });
      }
    };
  }, [activeDoctorId, isTodayActiveToken, isActiveDoctorUnapproved, todayStr, fetchMyTokens]);

  // Calculate patients ahead of the active token
  const patientsBeforeMe = useMemo(() => {
    if (!activeToken) return 0;
    if (activeToken.status === 'In Progress') return 0;

    if (Array.isArray(queueData?.waitingTokenNumbers)) {
      const waitingAhead = queueData.waitingTokenNumbers.filter(
        (num) => num < activeToken.tokenNumber
      ).length;
      const servingAhead =
        queueData.nowServing && queueData.nowServing.tokenNumber < activeToken.tokenNumber
          ? 1
          : 0;
      return waitingAhead + servingAhead;
    }

    if (queueData?.nowServing?.tokenNumber) {
      return Math.max(0, activeToken.tokenNumber - queueData.nowServing.tokenNumber);
    }

    return Math.max(0, activeToken.tokenNumber - 1);
  }, [activeToken, queueData]);

  // Queue progress bar percentage
  const { currentProgressStep, progressTotal, progressPercent } = useMemo(() => {
    if (!activeToken) {
      return { currentProgressStep: 0, progressTotal: 0, progressPercent: 0 };
    }
    const target = activeToken.tokenNumber;
    const nowNum = queueData?.nowServing?.tokenNumber;
    const completed = queueData?.completedCount || 0;
    const step =
      activeToken.status === 'In Progress'
        ? target
        : nowNum
          ? Math.min(nowNum, target)
          : Math.min(completed, target);
    const percent = target > 0 ? Math.min(100, Math.round((step / target) * 100)) : 0;

    return {
      currentProgressStep: step,
      progressTotal: target,
      progressPercent: percent,
    };
  }, [activeToken, queueData]);

  const showTurnNearBanner =
    Boolean(activeToken) &&
    (activeToken.status === 'In Progress' ||
      (activeToken.status === 'Waiting' && patientsBeforeMe <= 2));

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setActionError('');
    setActionSuccess('');

    try {
      await api.patch(`/tokens/${cancelTarget._id}/cancel`, { today: todayStr });
      setActionSuccess(
        `Token #${cancelTarget.tokenNumber} (${formatDisplayDate(cancelTarget.date)}) has been cancelled.`
      );
      setCancelTarget(null);
      await fetchMyTokens({ silent: true });
    } catch (err) {
      console.error('Cancel token error:', err.response?.data || err.message);
      setActionError(err.response?.data?.message || 'Unable to cancel token. Please try again.');
      setCancelTarget(null);
    } finally {
      setCancelling(false);
    }
  };

  const handleTokenRescheduled = async (updatedToken, oldDate) => {
    setRescheduleTarget(null);
    setActionError('');
    setActionSuccess(
      `Token rescheduled from ${formatDisplayDate(oldDate)} to ${formatDisplayDate(updatedToken.date)}. Your new token number is #${updatedToken.tokenNumber}.`
    );
    await fetchMyTokens({ silent: true });
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Navbar />

      <main className="flex-1 w-full max-w-5xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg md:py-gutter-xl flex flex-col gap-gutter-xl">
        {/* Page Header */}
        <section className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
            My Tokens
          </h1>
          <p className="font-body text-body-lg text-on-surface-variant text-pretty">
            Track your active hospital queue position and review previous consultations.
          </p>
        </section>

        {/* Action Feedback Banners */}
        {actionError && (
          <div
            role="alert"
            className="p-gutter-md rounded bg-error-container text-on-error-container border border-error/30 flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined shrink-0" aria-hidden="true">
              error
            </span>
            <p className="font-label text-label-lg">{actionError}</p>
          </div>
        )}

        {actionSuccess && (
          <div
            role="status"
            className="p-gutter-md rounded bg-success-container text-on-success-container border border-outline-variant flex items-center gap-gutter-sm"
          >
            <span className="material-symbols-outlined shrink-0" aria-hidden="true">
              check_circle
            </span>
            <p className="font-label text-label-lg">{actionSuccess}</p>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div
            role="status"
            aria-label="Loading tokens"
            className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-xl shadow-sm animate-pulse flex flex-col gap-gutter-lg"
          >
            <div className="h-10 w-64 rounded bg-surface-container" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
              <div className="h-16 rounded bg-surface-container-low" />
              <div className="h-16 rounded bg-surface-container-low" />
              <div className="h-16 rounded bg-surface-container-low" />
            </div>
            <div className="h-24 rounded bg-surface-container-low" />
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div
            role="alert"
            className="rounded border border-error/30 bg-error-container p-gutter-lg text-on-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
          >
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                error
              </span>
              <p className="font-label text-label-lg">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => fetchMyTokens()}
              className="min-h-[44px] px-gutter-md py-gutter-sm rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:bg-surface-container-low transition-colors duration-state-change ease-state-change"
            >
              Retry
            </button>
          </div>
        )}

        {/* Active Token Section */}
        {!loading && !error && (
          <>
            {activeToken ? (
              <article className="w-full bg-surface-container-lowest border-2 border-primary rounded p-gutter-lg md:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
                <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-on-surface-variant">
                      Active Consultation Token
                    </span>
                    <h2 className="font-display text-display-lg-mobile md:text-display-lg text-primary tabular-nums">
                      Your token number: {activeToken.tokenNumber}
                    </h2>
                  </div>

                  <StatusBadge status={activeToken.status} />
                </header>

                {/* Doctor Unavailable (Not Approved) Warning Banner */}
                {isActiveDoctorUnapproved && (
                  <div
                    role="alert"
                    className="p-gutter-md rounded bg-warning-container text-on-warning-container border border-warning/30 flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
                  >
                    <div className="flex items-start gap-gutter-sm">
                      <span className="material-symbols-outlined shrink-0 mt-0.5" aria-hidden="true">
                        info
                      </span>
                      <p className="font-label text-label-md">
                        Doctor is currently unavailable. Please contact the hospital.
                      </p>
                    </div>
                    {activeToken.status === 'Waiting' && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(activeToken)}
                        className="min-h-[40px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest text-error border border-outline-variant font-label text-label-md hover:bg-error-container transition-colors shrink-0"
                      >
                        Cancel token
                      </button>
                    )}
                  </div>
                )}

                {/* Doctor On Leave Warning Banner */}
                {!isActiveDoctorUnapproved && activeToken.doctor?.isAvailable === false && (
                  <div
                    role="alert"
                    className="p-gutter-md rounded bg-warning-container text-on-warning-container border border-warning/30 flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
                  >
                    <div className="flex items-start gap-gutter-sm">
                      <span className="material-symbols-outlined shrink-0 mt-0.5" aria-hidden="true">
                        event_busy
                      </span>
                      <div className="flex flex-col gap-0.5">
                        <p className="font-label text-label-lg">Doctor is currently on leave</p>
                        {activeToken.doctor?.leaveNote && (
                          <p className="font-body text-label-md">
                            {activeToken.doctor.leaveNote}
                          </p>
                        )}
                      </div>
                    </div>
                    {activeToken.status === 'Waiting' && (
                      <div className="flex flex-wrap items-center gap-gutter-xs shrink-0">
                        <button
                          type="button"
                          onClick={() => setRescheduleTarget(activeToken)}
                          className="min-h-[40px] px-gutter-md py-gutter-xs rounded bg-primary text-on-primary font-label text-label-md hover:bg-primary-hover transition-colors"
                        >
                          Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelTarget(activeToken)}
                          className="min-h-[40px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest text-error border border-outline-variant font-label text-label-md hover:bg-error-container transition-colors"
                        >
                          Cancel token
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Doctor, Department, Date Details */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md p-gutter-md rounded bg-surface-container-low border border-outline-variant">
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-on-surface-variant">Doctor</span>
                    <span className="font-title text-title-md text-on-surface">
                      {activeToken.doctor?.name || '—'}
                    </span>
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-on-surface-variant">
                      Department
                    </span>
                    <span className="font-title text-title-md text-on-surface break-words">
                      {activeToken.department}
                    </span>
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-on-surface-variant">
                      Appointment Date
                    </span>
                    <span className="font-title text-title-md text-on-surface tabular-nums">
                      {formatDisplayDate(activeToken.date)} ({activeToken.date})
                    </span>
                  </div>
                </div>

                {/* Live Queue Progress Section */}
                <section
                  aria-label="Live queue progress"
                  className="flex flex-col gap-gutter-md border-t border-outline-variant pt-gutter-lg"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <div className="flex items-center justify-between p-gutter-md rounded bg-surface-container-lowest border border-outline-variant">
                      <span className="font-body text-body-lg text-on-surface-variant">
                        Now serving:
                      </span>
                      <span className="font-headline text-headline-md text-primary tabular-nums">
                        {queueLoading && !queueData
                          ? '...'
                          : queueData?.nowServing
                            ? queueData.nowServing.tokenNumber
                            : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between p-gutter-md rounded bg-surface-container-lowest border border-outline-variant">
                      <span className="font-body text-body-lg text-on-surface-variant">
                        Patients before you:
                      </span>
                      <span className="font-headline text-headline-md text-on-surface tabular-nums">
                        {queueLoading && !queueData ? '...' : patientsBeforeMe}
                      </span>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="flex flex-col gap-gutter-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-label text-label-md text-on-surface-variant">
                        Queue progress
                      </span>
                      <span className="font-label text-label-md text-primary tabular-nums">
                        {currentProgressStep} of {progressTotal}
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuenow={progressPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Queue progress"
                      className="w-full h-4 rounded-full bg-surface-container overflow-hidden"
                    >
                      <div
                        style={{ width: `${progressPercent}%` }}
                        className="h-full rounded-full bg-primary transition-all duration-surface-enter"
                      />
                    </div>
                  </div>
                  {queueError && (
                    <p role="alert" className="text-label-md text-error">
                      {queueError}
                    </p>
                  )}
                </section>

                {/* Alert Banner when 2 or fewer patients are ahead */}
                {showTurnNearBanner && (
                  <div
                    id="turn-near-banner"
                    role="status"
                    className="p-gutter-md rounded bg-warning-container text-on-warning-container border border-outline-variant flex items-center gap-gutter-sm"
                  >
                    <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                      notifications_active
                    </span>
                    <p className="font-label text-label-lg">
                      {activeToken.status === 'In Progress'
                        ? 'Your turn is near — you are currently being served!'
                        : 'Your turn is near. Please be ready.'}
                    </p>
                  </div>
                )}

                {/* Reschedule & Cancel Token Actions */}
                <footer className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-gutter-md pt-gutter-xs">
                  <div className="flex flex-col gap-0.5">
                    <p className="font-body text-body-md text-on-surface-variant">
                      {activeToken.doctor?.availableTimings
                        ? `Clinic Timings: ${formatAvailableTimings12h(activeToken.doctor.availableTimings)}`
                        : 'Clinic Timings: Not set'}
                      {activeToken.createdAt
                        ? ` • Booked at ${formatDateTimeTo12h(activeToken.createdAt)}`
                        : ''}
                    </p>
                    {activeToken.rescheduledFromDate && (
                      <p className="font-label text-label-sm text-primary">
                        Rescheduled from {formatDisplayDate(activeToken.rescheduledFromDate)} (
                        {activeToken.rescheduleCount || 1}/2 used)
                      </p>
                    )}
                  </div>

                  {activeToken.status === 'Waiting' && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm">
                      {!isActiveDoctorUnapproved && (
                        <button
                          id="btn-reschedule-token"
                          type="button"
                          onClick={() => setRescheduleTarget(activeToken)}
                          className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[52px] rounded bg-primary-container text-on-primary-container border border-primary/30 hover:bg-primary hover:text-on-primary font-label text-label-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            event_repeat
                          </span>
                          <span>Reschedule</span>
                        </button>
                      )}

                      <button
                        id="btn-cancel-token"
                        type="button"
                        onClick={() => setCancelTarget(activeToken)}
                        className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md min-h-[52px] rounded bg-surface-container-lowest text-error border border-outline-variant hover:bg-error-container hover:text-on-error-container font-label text-label-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error transition-colors duration-state-change ease-state-change"
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          cancel
                        </span>
                        <span>Cancel token</span>
                      </button>
                    </div>
                  )}
                </footer>
              </article>
            ) : upcomingTokens.length === 0 ? (
              <div className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-xl shadow-sm text-center flex flex-col items-center gap-gutter-md">
                <span
                  className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-surface-container-low text-outline"
                  aria-hidden="true"
                >
                  <span className="material-symbols-outlined text-3xl">confirmation_number</span>
                </span>
                <div className="flex flex-col gap-gutter-xs">
                  <h2 className="font-headline text-headline-md text-on-surface">
                    {tokens.length === 0 ? 'No tokens yet' : 'No active token'}
                  </h2>
                  <p className="font-body text-body-md text-on-surface-variant">
                    {tokens.length === 0
                      ? 'Book a consultation token from the Home page to track your queue here.'
                      : 'You do not have an active or upcoming consultation token right now.'}
                  </p>
                </div>
                <Link
                  to="/"
                  className="inline-flex items-center justify-center px-gutter-xl py-gutter-md min-h-[48px] rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover transition-colors duration-state-change ease-state-change"
                >
                  Book a Token
                </Link>
              </div>
            ) : null}

            {/* Upcoming Future-Date Appointments (shown as "Upcoming", no live queue section) */}
            {upcomingTokens.length > 0 && (
              <section aria-labelledby="upcoming-tokens-heading" className="flex flex-col gap-gutter-md">
                <h2 id="upcoming-tokens-heading" className="font-headline text-headline-md text-on-surface">
                  Upcoming Tokens
                </h2>
                <div className="flex flex-col gap-gutter-md">
                  {upcomingTokens.map((token) => {
                    const isUpcomingDocUnapproved = Boolean(
                      token.doctor?.approvalStatus && token.doctor.approvalStatus !== 'approved'
                    );
                    return (
                    <article
                      key={token._id}
                      className="w-full bg-surface-container-lowest border border-primary/50 rounded p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
                    >
                      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
                        <div className="flex items-center gap-gutter-md">
                          <span className="inline-flex items-center justify-center w-14 h-14 rounded bg-primary-container text-on-primary-container font-headline text-title-lg tabular-nums shrink-0">
                            #{String(token.tokenNumber).padStart(2, '0')}
                          </span>
                          <div className="flex flex-col gap-gutter-xs">
                            <h3 className="font-title text-title-lg text-on-surface">
                              {token.doctor?.name || '—'}
                            </h3>
                            <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                              {token.department} • Appointment date: {formatDisplayDate(token.date)} ({token.date})
                              {token.createdAt
                                ? ` • Booked at ${formatDateTimeTo12h(token.createdAt)}`
                                : ''}
                            </p>
                            {token.doctor?.availableTimings && (
                              <p className="font-body text-label-md text-on-surface-variant tabular-nums">
                                Clinic Timings: {formatAvailableTimings12h(token.doctor.availableTimings)}
                              </p>
                            )}
                          </div>
                        </div>

                        <StatusBadge status="Upcoming" />
                      </header>

                      {isUpcomingDocUnapproved && (
                        <div
                          role="alert"
                          className="p-gutter-md rounded bg-warning-container text-on-warning-container border border-warning/30 flex items-center gap-gutter-sm"
                        >
                          <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                            info
                          </span>
                          <p className="font-label text-label-md">
                            Doctor is currently unavailable. Please contact the hospital.
                          </p>
                        </div>
                      )}

                      {!isUpcomingDocUnapproved && token.doctor?.isAvailable === false && (
                        <div
                          role="alert"
                          className="p-gutter-md rounded bg-warning-container text-on-warning-container border border-warning/30 flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
                        >
                          <div className="flex items-start gap-gutter-sm">
                            <span
                              className="material-symbols-outlined shrink-0 mt-0.5"
                              aria-hidden="true"
                            >
                              event_busy
                            </span>
                            <div className="flex flex-col gap-0.5">
                              <p className="font-label text-label-md">
                                Doctor is currently on leave
                              </p>
                              {token.doctor?.leaveNote && (
                                <p className="font-body text-label-sm">
                                  {token.doctor.leaveNote}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-gutter-xs shrink-0">
                            <button
                              type="button"
                              onClick={() => setRescheduleTarget(token)}
                              className="min-h-[40px] px-gutter-md py-gutter-xs rounded bg-primary text-on-primary font-label text-label-sm hover:bg-primary-hover transition-colors"
                            >
                              Reschedule
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancelTarget(token)}
                              className="min-h-[40px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest text-error border border-outline-variant font-label text-label-sm hover:bg-error-container transition-colors"
                            >
                              Cancel token
                            </button>
                          </div>
                        </div>
                      )}

                      <footer className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md pt-gutter-sm border-t border-outline-variant">
                        <div className="flex flex-col gap-0.5">
                          <p className="font-body text-body-md text-on-surface-variant">
                            Live queue updates open on {formatDisplayDate(token.date)}.
                          </p>
                          {token.rescheduledFromDate && (
                            <p className="font-label text-label-sm text-primary">
                              Rescheduled from {formatDisplayDate(token.rescheduledFromDate)} (
                              {token.rescheduleCount || 1}/2 used)
                            </p>
                          )}
                        </div>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm">
                          {!isUpcomingDocUnapproved && (
                            <button
                              type="button"
                              onClick={() => setRescheduleTarget(token)}
                              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[48px] rounded bg-primary-container text-on-primary-container border border-primary/30 hover:bg-primary hover:text-on-primary font-label text-label-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
                            >
                              <span className="material-symbols-outlined" aria-hidden="true">
                                event_repeat
                              </span>
                              <span>Reschedule</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setCancelTarget(token)}
                            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[48px] rounded bg-surface-container-lowest text-error border border-outline-variant hover:bg-error-container hover:text-on-error-container font-label text-label-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error transition-colors duration-state-change ease-state-change"
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">
                              cancel
                            </span>
                            <span>Cancel token</span>
                          </button>
                        </div>
                      </footer>
                    </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Previous Tokens List */}
            <section aria-labelledby="previous-tokens-heading" className="flex flex-col gap-gutter-md">
              <h2 id="previous-tokens-heading" className="font-headline text-headline-md text-on-surface">
                Previous Tokens
              </h2>

              {previousTokens.length === 0 ? (
                <div className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg text-center">
                  <p className="font-body text-body-md text-on-surface-variant">
                    No previous tokens found.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-md">
                  {previousTokens.map((token) => {
                    const formattedNumber = `#${String(token.tokenNumber).padStart(2, '0')}`;
                    const isInProgress = token.status === 'In Progress';
                    return (
                      <article
                        key={token._id}
                        className="w-full bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
                      >
                        <div className="flex items-center gap-gutter-md">
                          <span
                            className={`inline-flex items-center justify-center w-14 h-14 rounded font-headline text-title-lg tabular-nums shrink-0 ${
                              isInProgress
                                ? 'bg-primary-container text-on-primary-container'
                                : 'bg-surface-container-low text-on-surface'
                            }`}
                          >
                            {formattedNumber}
                          </span>
                          <div className="flex flex-col gap-gutter-xs">
                            <h3 className="font-title text-title-md text-on-surface">
                              {token.doctor?.name || '—'}
                            </h3>
                            <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                              {token.department} • Appointment date: {formatDisplayDate(token.date)} ({token.date})
                              {token.createdAt
                                ? ` • ${formatDateTimeTo12h(token.createdAt)}`
                                : ''}
                            </p>
                          </div>
                        </div>

                        <StatusBadge status={token.status} />
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Cancel Confirmation Dialog */}
      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 px-gutter-md"
        >
          <div className="w-full max-w-md rounded bg-surface-container-lowest border border-outline-variant p-gutter-lg md:p-gutter-xl shadow-lg flex flex-col gap-gutter-md">
            <div className="flex items-center gap-gutter-sm text-error">
              <span className="material-symbols-outlined" aria-hidden="true">
                warning
              </span>
              <h2 id="cancel-dialog-title" className="font-title text-title-lg text-on-surface">
                Cancel Token #{cancelTarget.tokenNumber}?
              </h2>
            </div>

            <p className="font-body text-body-md text-on-surface-variant">
              Are you sure you want to cancel your consultation token with{' '}
              <strong className="font-semibold text-on-surface">
                {cancelTarget.doctor?.name || 'your doctor'}
              </strong>{' '}
              for {formatDisplayDate(cancelTarget.date)} ({cancelTarget.date})? This action cannot be undone.
            </p>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-gutter-sm pt-gutter-sm">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low font-label text-label-lg transition-colors duration-state-change ease-state-change"
              >
                Keep Token
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleConfirmCancel}
                className="min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-error text-on-error hover:opacity-90 font-label text-label-lg transition-colors duration-state-change ease-state-change disabled:opacity-60"
              >
                {cancelling ? 'Cancelling...' : 'Yes, Cancel Token'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reschedule Token Modal */}
      {rescheduleTarget && (
        <RescheduleTokenModal
          token={rescheduleTarget}
          onClose={() => setRescheduleTarget(null)}
          onRescheduled={handleTokenRescheduled}
        />
      )}

      {/* Footer */}
      <HospitalFooter />
    </div>
  );
}
