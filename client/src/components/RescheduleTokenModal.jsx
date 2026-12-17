import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { getSupabaseClient, syncSupabaseSession } from '../services/supabaseClient';
import {
  evaluateDateForDoctor,
  formatDisplayDate,
  getLocalTodayDateString,
  getUpcomingDateOptions,
} from '../utils/dateUtils';
import { formatAvailableTimings12h } from '../utils/time';

/**
 * Modal for rescheduling a Waiting or Upcoming token onto another available date (today + next 7 days).
 * Enforces weekday rules, disables current/past dates, shows real booked counts per date,
 * and calls PATCH /api/tokens/:id/reschedule backed by the atomic reschedule_token RPC.
 */
export default function RescheduleTokenModal({ token, onClose, onRescheduled }) {
  const { supabaseSession, supabaseConfig } = useAuth();
  const [todayStr] = useState(getLocalTodayDateString);
  const dateOptions = useMemo(() => getUpcomingDateOptions(7), []);

  const doctorObj = token?.doctor && typeof token.doctor === 'object' ? token.doctor : null;
  const doctorId = doctorObj?._id || token?.doctor;
  const doctorIsOnLeave = doctorObj?.isAvailable === false;
  const rescheduleCount = Number(token?.rescheduleCount || 0);
  const limitReached = rescheduleCount >= 2;

  const [bookedCounts, setBookedCounts] = useState({});
  const [loadingCounts, setLoadingCounts] = useState(() => Boolean(doctorId));
  const [countsError, setCountsError] = useState('');

  const [selectedNewDate, setSelectedNewDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Load real booked counts per date from Supabase (using get_doctor_booked_counts RPC or /api/queue fallback)
  useEffect(() => {
    if (!doctorId) {
      return undefined;
    }

    let active = true;
    const endDateStr = dateOptions[dateOptions.length - 1]?.dateStr || todayStr;

    const loadBookedCounts = async () => {
      await Promise.resolve();
      if (!active) return;
      setLoadingCounts(true);
      setCountsError('');
      try {
        const supabase = getSupabaseClient(supabaseConfig);
        if (supabase && supabaseSession?.access_token) {
          await syncSupabaseSession(supabaseSession, supabaseConfig);
          const { data: rpcRows, error: rpcErr } = await supabase.rpc(
            'get_doctor_booked_counts',
            {
              p_doctor_id: doctorId,
              p_start_date: todayStr,
              p_end_date: endDateStr,
            }
          );

          if (!rpcErr && Array.isArray(rpcRows)) {
            if (!active) return;
            const nextMap = {};
            for (const row of rpcRows) {
              nextMap[String(row.appointment_date)] = Number(row.booked_count) || 0;
            }
            setBookedCounts(nextMap);
            setLoadingCounts(false);
            return;
          }
        }

        // Fallback via backend /api/queue/:doctorId per date
        const results = await Promise.all(
          dateOptions.map((opt) =>
            api
              .get(`/queue/${doctorId}`, { params: { date: opt.dateStr, today: todayStr } })
              .then((res) => ({
                dateStr: opt.dateStr,
                count:
                  typeof res.data?.bookedCount === 'number'
                    ? res.data.bookedCount
                    : (res.data?.waitingCount || 0) +
                      (res.data?.nowServing ? 1 : 0) +
                      (res.data?.completedCount || 0),
              }))
          )
        );
        if (!active) return;
        const nextMap = {};
        for (const item of results) {
          nextMap[item.dateStr] = item.count;
        }
        setBookedCounts(nextMap);
      } catch (err) {
        if (!active) return;
        console.error('Reschedule booked counts load error:', err);
        setCountsError('Unable to load booked counts right now.');
      } finally {
        if (active) setLoadingCounts(false);
      }
    };

    loadBookedCounts();
    return () => {
      active = false;
    };
  }, [doctorId, dateOptions, todayStr, supabaseSession, supabaseConfig]);

  const handleConfirmReschedule = async () => {
    if (!token || !selectedNewDate || submitting || doctorIsOnLeave || limitReached) return;
    setSubmitting(true);
    setSubmitError('');

    try {
      const { data } = await api.patch(`/tokens/${token._id}/reschedule`, {
        newDate: selectedNewDate,
        today: todayStr,
      });
      if (typeof onRescheduled === 'function') {
        await onRescheduled(data.token, token.date);
      }
    } catch (err) {
      console.error('Reschedule token error:', err.response?.data || err.message);
      setSubmitError(
        err.response?.data?.message || 'Unable to reschedule token. Please choose another date.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!token) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reschedule-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 px-gutter-md py-gutter-lg overflow-y-auto"
    >
      <div className="w-full max-w-xl rounded bg-surface-container-lowest border border-outline-variant p-gutter-lg md:p-gutter-xl shadow-xl flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto">
        <header className="flex items-start justify-between gap-gutter-md border-b border-outline-variant pb-gutter-md">
          <div className="flex flex-col gap-1">
            <h2 id="reschedule-dialog-title" className="font-headline text-headline-md text-on-surface">
              Reschedule Token #{token.tokenNumber}
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              {doctorObj?.name || 'Doctor'} • {token.department} • Reschedules used:{' '}
              <span className="font-semibold text-on-surface tabular-nums">
                {rescheduleCount} / 2
              </span>
            </p>
            {doctorObj?.availableTimings && (
              <p className="font-body text-label-sm text-primary">
                Schedule: {formatAvailableTimings12h(doctorObj.availableTimings)}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close reschedule modal"
            className="inline-flex items-center justify-center w-10 h-10 rounded text-outline hover:bg-surface-container-low hover:text-on-surface"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {limitReached && (
          <div
            role="alert"
            className="p-gutter-md rounded bg-error-container text-on-error-container border border-error/30 text-label-md"
          >
            Reschedule limit reached: each token can only be rescheduled up to 2 times.
          </div>
        )}

        {doctorIsOnLeave && (
          <div
            role="alert"
            className="p-gutter-md rounded bg-warning-container text-on-warning-container border border-outline-variant text-label-md"
          >
            {doctorObj?.name || 'Doctor'} is currently on leave and not accepting new or
            rescheduled dates. You can cancel this token or check back once the doctor returns.
          </div>
        )}

        {countsError && (
          <p role="alert" className="text-label-sm text-error">
            {countsError}
          </p>
        )}

        {submitError && (
          <div
            role="alert"
            className="p-gutter-md rounded bg-error-container text-on-error-container border border-error/30 text-label-md"
          >
            {submitError}
          </div>
        )}

        <section className="flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-on-surface">
              Choose new appointment date
            </span>
            {loadingCounts && (
              <span className="font-body text-label-sm text-on-surface-variant">
                Loading counts...
              </span>
            )}
          </div>

          <div
            role="radiogroup"
            aria-label="Select new appointment date"
            className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm"
          >
            {dateOptions.map((option) => {
              const isCurrentDate = option.dateStr === token.date;
              const dateCheck = evaluateDateForDoctor(
                option.dateStr,
                doctorObj?.availableTimings,
                todayStr
              );
              const disabled =
                doctorIsOnLeave || limitReached || isCurrentDate || !dateCheck.available;
              const isChosen = selectedNewDate === option.dateStr;
              const count = bookedCounts[option.dateStr] ?? 0;

              return (
                <button
                  key={option.dateStr}
                  type="button"
                  role="radio"
                  aria-checked={isChosen}
                  disabled={disabled || submitting}
                  onClick={() => {
                    setSelectedNewDate(option.dateStr);
                    setSubmitError('');
                  }}
                  title={
                    isCurrentDate
                      ? 'Current token date'
                      : !dateCheck.available
                        ? dateCheck.reason
                        : option.fullLabel
                  }
                  className={`flex flex-col items-center justify-center gap-0.5 px-gutter-sm py-gutter-sm min-h-[82px] rounded border text-center transition-colors ${
                    disabled
                      ? 'bg-surface-container-low border-outline-variant text-outline opacity-50 cursor-not-allowed'
                      : isChosen
                        ? 'bg-primary text-on-primary border-primary shadow-sm'
                        : 'bg-surface-container-lowest border-outline-variant text-on-surface hover:border-primary hover:bg-surface-container-low'
                  }`}
                >
                  <span className="font-label text-[11px] uppercase tracking-wider">
                    {isCurrentDate ? 'Current' : option.isToday ? 'Today' : option.weekdayShort}
                  </span>
                  <span className="font-headline text-title-md tabular-nums">
                    {option.dayNum} {option.monthShort}
                  </span>
                  <span
                    className={`font-body text-[11px] tabular-nums ${
                      isChosen ? 'text-on-primary/90' : 'text-on-surface-variant'
                    }`}
                  >
                    {loadingCounts ? '...' : `${count} booked`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Confirmation Summary */}
        {selectedNewDate && !doctorIsOnLeave && !limitReached && (
          <div className="p-gutter-md rounded bg-primary-container/25 border border-primary/40 flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase tracking-wider text-primary">
              Reschedule Confirmation Summary
            </span>
            <p className="font-body text-body-md text-on-surface">
              Move appointment from{' '}
              <strong className="font-semibold">{formatDisplayDate(token.date)}</strong> to{' '}
              <strong className="font-semibold text-primary">
                {formatDisplayDate(selectedNewDate)}
              </strong>
              . A new token number will be assigned automatically for {formatDisplayDate(selectedNewDate)}.
            </p>
          </div>
        )}

        <footer className="flex flex-col-reverse sm:flex-row justify-end gap-gutter-sm pt-gutter-xs border-t border-outline-variant">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low font-label text-label-md"
          >
            Cancel
          </button>
          <button
            id="btn-confirm-reschedule"
            type="button"
            disabled={submitting || !selectedNewDate || doctorIsOnLeave || limitReached}
            onClick={handleConfirmReschedule}
            className="min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-label-md disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? 'Rescheduling...' : 'Confirm Reschedule'}
          </button>
        </footer>
      </div>
    </div>
  );
}
