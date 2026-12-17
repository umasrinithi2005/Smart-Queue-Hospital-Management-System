import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { getLocalTodayDateString } from '../utils/dateUtils';

/**
 * Reusable Available / On leave switch with status badge and upcoming-appointments confirmation dialog
 * for Doctor Profile and Doctor Appointments pages.
 */
export default function DoctorAvailabilityToggle({ onUpdated }) {
  const { user, setUser } = useAuth();
  const isAvailable = user?.isAvailable !== false;

  const [checkingUpcoming, setCheckingUpcoming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmModal, setConfirmModal] = useState(null); // { upcomingCount, leaveNote }

  const applyAvailability = async (nextAvailable, note = '') => {
    setSaving(true);
    setErrorMsg('');
    try {
      const { data } = await api.patch('/doctor/availability', {
        isAvailable: nextAvailable,
        leaveNote: note,
        today: getLocalTodayDateString(),
      });
      if (data.user) {
        setUser(data.user);
        if (typeof onUpdated === 'function') {
          onUpdated(data.user);
        }
      }
      setConfirmModal(null);
    } catch (err) {
      console.error('Update doctor availability error:', err.response?.data || err.message);
      setErrorMsg(
        err.response?.data?.message || 'Unable to update availability status. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleClick = async () => {
    if (checkingUpcoming || saving) return;
    setErrorMsg('');

    // Switching back to Available applies immediately
    if (!isAvailable) {
      await applyAvailability(true, '');
      return;
    }

    // Switching to On leave: check future Waiting appointments count first
    setCheckingUpcoming(true);
    try {
      const { data } = await api.get('/doctor/availability', {
        params: { today: getLocalTodayDateString() },
      });
      const upcomingCount = Number(data?.upcomingCount || 0);
      if (upcomingCount > 0) {
        setConfirmModal({
          upcomingCount,
          leaveNote: user?.leaveNote || '',
        });
      } else {
        await applyAvailability(false, user?.leaveNote || '');
      }
    } catch (err) {
      console.error('Check doctor upcoming count error:', err.response?.data || err.message);
      setErrorMsg(
        err.response?.data?.message || 'Unable to check upcoming appointments right now.'
      );
    } finally {
      setCheckingUpcoming(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex flex-wrap items-center gap-gutter-sm">
        <span
          role="status"
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label text-label-sm ${
            isAvailable
              ? 'bg-success-container text-on-success-container'
              : 'bg-warning-container text-on-warning-container'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${isAvailable ? 'bg-success' : 'bg-warning'}`}
            aria-hidden="true"
          />
          <span>{isAvailable ? 'Available' : 'On leave'}</span>
        </span>

        <button
          id="doctor-availability-toggle"
          type="button"
          role="switch"
          aria-checked={isAvailable}
          aria-label={isAvailable ? 'Switch status to On leave' : 'Switch status to Available'}
          disabled={checkingUpcoming || saving}
          onClick={handleToggleClick}
          className="inline-flex items-center gap-2 min-h-[44px] px-3 py-1.5 rounded border border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors disabled:opacity-60"
        >
          <span
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              isAvailable ? 'bg-primary' : 'bg-outline'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-on-primary transition-transform ${
                isAvailable ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </span>
          <span className="font-label text-label-md text-on-surface whitespace-nowrap">
            {checkingUpcoming
              ? 'Checking queue...'
              : saving
                ? 'Updating...'
                : isAvailable
                  ? 'Available'
                  : 'On leave'}
          </span>
        </button>
      </div>

      {!isAvailable && user?.leaveNote && (
        <p className="font-body text-label-sm text-on-surface-variant">
          Note: {user.leaveNote}
        </p>
      )}

      {errorMsg && (
        <p role="alert" className="font-label text-label-sm text-error">
          {errorMsg}
        </p>
      )}

      {confirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 px-gutter-md"
        >
          <div className="w-full max-w-md rounded bg-surface-container-lowest border border-outline-variant p-gutter-lg md:p-gutter-xl shadow-lg flex flex-col gap-gutter-md">
            <div className="flex items-center gap-gutter-sm text-warning">
              <span className="material-symbols-outlined" aria-hidden="true">
                event_busy
              </span>
              <h2 id="leave-confirm-title" className="font-title text-title-lg text-on-surface">
                Switch to On leave?
              </h2>
            </div>

            <p className="font-body text-body-md text-on-surface-variant">
              You have{' '}
              <strong className="font-semibold text-on-surface">
                {confirmModal.upcomingCount}
              </strong>{' '}
              upcoming appointment{confirmModal.upcomingCount === 1 ? '' : 's'}. Patients with
              existing tokens will be notified to reschedule or cancel. New bookings will be
              blocked.
            </p>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface">
                Optional leave note
              </span>
              <input
                type="text"
                value={confirmModal.leaveNote}
                onChange={(e) =>
                  setConfirmModal((prev) => ({ ...prev, leaveNote: e.target.value }))
                }
                placeholder="e.g. Back on Monday morning"
                maxLength={120}
                className="w-full min-h-[44px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </label>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmModal(null)}
                className="min-h-[44px] px-gutter-lg py-gutter-xs rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low font-label text-label-md"
              >
                Keep Available
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => applyAvailability(false, confirmModal.leaveNote)}
                className="min-h-[44px] px-gutter-lg py-gutter-xs rounded bg-warning text-on-warning hover:opacity-90 font-label text-label-md disabled:opacity-60"
              >
                {saving ? 'Updating...' : 'Switch to On leave'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
