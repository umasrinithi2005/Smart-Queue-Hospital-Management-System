import { useCallback, useEffect, useState } from 'react';
import AdminLayout from '../components/AdminLayout';
import api from '../services/api';
import { formatDisplayDate, getLocalTodayDateString } from '../utils/dateUtils';

/**
 * Admin Doctor Approvals page (/admin/approvals).
 * Lists pending doctor registrations with individual Approve / Reject and Approve All confirmation flows.
 */
export default function AdminApprovalsPage() {
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [badgeTick, setBadgeTick] = useState(0);

  // Reject dialog state
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  // Approve all confirmation dialog state
  const [confirmApproveAllOpen, setConfirmApproveAllOpen] = useState(false);

  const loadPendingDoctors = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const { data } = await api.get('/admin/doctors', {
        params: { status: 'pending', today: getLocalTodayDateString() },
      });
      setDoctors(data.doctors || []);
    } catch (err) {
      if (!silent) {
        setError(err.response?.data?.message || 'Failed to load pending doctors.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const { data } = await api.get('/admin/doctors', {
          params: { status: 'pending', today: getLocalTodayDateString() },
        });
        if (!active) return;
        setDoctors(data.doctors || []);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || 'Failed to load pending doctors.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadInitial();
    return () => {
      active = false;
    };
  }, []);

  const handleDoctorRealtimeEvent = useCallback(() => {
    loadPendingDoctors({ silent: true });
  }, [loadPendingDoctors]);

  const handleApprove = async (doctor) => {
    if (!doctor?._id || actionBusy) return;
    setActionBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      await api.patch(`/admin/doctors/${doctor._id}/approve`);
      setFeedback({ type: 'success', text: `${doctor.name} has been approved.` });
      await loadPendingDoctors({ silent: true });
      setBadgeTick((prev) => prev + 1);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Unable to approve doctor.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget?._id || actionBusy) return;
    setActionBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      await api.patch(`/admin/doctors/${rejectTarget._id}/reject`, {
        reason: rejectReason.trim(),
      });
      const rejectedName = rejectTarget.name;
      setRejectTarget(null);
      setRejectReason('');
      setFeedback({ type: 'success', text: `${rejectedName}'s registration was rejected.` });
      await loadPendingDoctors({ silent: true });
      setBadgeTick((prev) => prev + 1);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Unable to reject doctor.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleApproveAll = async () => {
    if (actionBusy || doctors.length === 0) return;
    setActionBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const { data } = await api.post('/admin/doctors/approve-all');
      const count = Number(data.approvedCount || 0);
      setConfirmApproveAllOpen(false);
      setFeedback({
        type: 'success',
        text:
          count === 1
            ? 'Approved 1 pending doctor.'
            : `Approved ${count} pending doctors.`,
      });
      await loadPendingDoctors({ silent: true });
      setBadgeTick((prev) => prev + 1);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Unable to approve all pending doctors.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <AdminLayout refreshSignal={badgeTick} onDoctorEvent={handleDoctorRealtimeEvent}>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            Doctor Approvals
          </h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Review and approve doctor registrations before they appear to patients.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => loadPendingDoctors()}
            disabled={loading || actionBusy}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-md py-gutter-xs rounded border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low font-label text-label-md transition-colors"
          >
            <span
              className={`material-symbols-outlined text-[18px] ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            >
              refresh
            </span>
            <span>Refresh</span>
          </button>

          {doctors.length > 0 && (
            <button
              id="btn-approve-all-doctors"
              type="button"
              onClick={() => setConfirmApproveAllOpen(true)}
              disabled={actionBusy}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-lg py-gutter-xs rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-label-md transition-colors disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                done_all
              </span>
              <span>Approve all ({doctors.length})</span>
            </button>
          )}
        </div>
      </header>

      {feedback.text && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded border px-gutter-md py-gutter-sm text-label-md ${
            feedback.type === 'error'
              ? 'border-error/30 bg-error-container text-on-error-container'
              : 'border-outline-variant bg-success-container text-on-success-container'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading && (
        <div role="status" aria-label="Loading pending doctors" className="flex flex-col gap-gutter-md">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-36 rounded bg-surface-container-lowest border border-outline-variant animate-pulse"
            />
          ))}
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="rounded border border-error/30 bg-error-container p-gutter-lg text-on-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
        >
          <p className="font-body text-body-md">{error}</p>
          <button
            type="button"
            onClick={() => loadPendingDoctors()}
            className="min-h-[44px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && doctors.length === 0 && (
        <div className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
          <span className="material-symbols-outlined text-4xl text-primary" aria-hidden="true">
            verified
          </span>
          <h2 className="font-title text-title-lg text-on-surface">No pending approvals</h2>
          <p className="font-body text-body-md text-on-surface-variant">
            All doctor registrations have been reviewed.
          </p>
        </div>
      )}

      {!loading && !error && doctors.length > 0 && (
        <section aria-label="Pending doctor registrations" className="flex flex-col gap-gutter-md">
          {doctors.map((doc) => {
            const registeredDate = doc.createdAt ? String(doc.createdAt).slice(0, 10) : '';
            return (
              <article
                key={doc._id}
                className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-gutter-lg"
              >
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-title text-title-lg text-on-surface break-words">
                      {doc.name}
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                      Pending
                    </span>
                  </div>

                  <p className="font-label text-label-md text-primary break-words">
                    {doc.department || 'No department'}
                    {doc.qualification ? ` • ${doc.qualification}` : ''}
                  </p>

                  <div className="flex flex-wrap gap-x-gutter-lg gap-y-1 text-body-md text-on-surface-variant pt-1">
                    {doc.phone && (
                      <span className="inline-flex items-center gap-1 break-all">
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          call
                        </span>
                        <span>{doc.phone}</span>
                      </span>
                    )}
                    {doc.email && (
                      <span className="inline-flex items-center gap-1 break-all">
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          mail
                        </span>
                        <span>{doc.email}</span>
                      </span>
                    )}
                    {registeredDate && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          calendar_today
                        </span>
                        <span>Registered {formatDisplayDate(registeredDate)}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm shrink-0">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleApprove(doc)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-lg py-gutter-xs rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-label-md transition-colors disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      check_circle
                    </span>
                    <span>Approve</span>
                  </button>

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => {
                      setRejectTarget(doc);
                      setRejectReason('');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-lg py-gutter-xs rounded border border-outline-variant bg-surface-container-lowest text-error hover:bg-error-container hover:text-on-error-container font-label text-label-md transition-colors disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      cancel
                    </span>
                    <span>Reject</span>
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-dialog-title"
          className="fixed inset-0 z-50 bg-on-surface/50 flex items-center justify-center p-gutter-md"
        >
          <div className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-xl flex flex-col gap-gutter-md">
            <h2 id="reject-dialog-title" className="font-headline text-title-lg text-on-surface">
              Reject {rejectTarget.name}?
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              This doctor will see &quot;Your registration was not approved&quot; and will not
              appear to patients. Existing tokens are untouched.
            </p>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface">
                Rejection reason (optional)
              </span>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Verification documents incomplete"
                className="w-full rounded border border-outline-variant bg-surface px-gutter-md py-gutter-sm text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </label>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  setRejectTarget(null);
                  setRejectReason('');
                }}
                className="min-h-[44px] px-gutter-md py-gutter-xs rounded border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-md hover:bg-surface-container-low"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmReject}
                className="min-h-[44px] px-gutter-lg py-gutter-xs rounded bg-error text-on-error font-label text-label-md hover:opacity-90 disabled:opacity-60"
              >
                {actionBusy ? 'Rejecting...' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Approve All Confirmation Modal */}
      {confirmApproveAllOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-all-dialog-title"
          className="fixed inset-0 z-50 bg-on-surface/50 flex items-center justify-center p-gutter-md"
        >
          <div className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-xl flex flex-col gap-gutter-md">
            <h2 id="approve-all-dialog-title" className="font-headline text-title-lg text-on-surface">
              Approve all pending doctors?
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              This will approve <strong>{doctors.length}</strong> pending{' '}
              {doctors.length === 1 ? 'doctor' : 'doctors'} immediately so they can access doctor
              screens and receive patient bookings.
            </p>
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmApproveAllOpen(false)}
                className="min-h-[44px] px-gutter-md py-gutter-xs rounded border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-md hover:bg-surface-container-low"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleApproveAll}
                className="min-h-[44px] px-gutter-lg py-gutter-xs rounded bg-primary text-on-primary font-label text-label-md hover:bg-primary-hover disabled:opacity-60"
              >
                {actionBusy ? 'Approving...' : `Approve ${doctors.length}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
