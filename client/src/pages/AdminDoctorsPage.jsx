import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminLayout from '../components/AdminLayout';
import { DEPARTMENTS } from '../constants/departments';
import api from '../services/api';
import { getLocalTodayDateString } from '../utils/dateUtils';

const STATUS_BADGE_MAP = {
  approved: 'bg-success-container text-on-success-container',
  pending: 'bg-warning-container text-on-warning-container',
  rejected: 'bg-error-container text-on-error-container',
};

const STATUS_LABEL_MAP = {
  approved: 'Approved',
  pending: 'Pending',
  rejected: 'Rejected',
};

/**
 * Admin All Doctors page (/admin/doctors).
 * Search by name, filter by department/status, Approve pending/rejected doctors, or Revoke approved doctors.
 */
export default function AdminDoctorsPage() {
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [badgeTick, setBadgeTick] = useState(0);

  // Revoke confirmation modal state
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revokeReason, setRevokeReason] = useState('');

  const fetchDoctors = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const { data } = await api.get('/admin/doctors', {
        params: { today: getLocalTodayDateString() },
      });
      setDoctors(data.doctors || []);
    } catch (err) {
      if (!silent) {
        setError(err.response?.data?.message || 'Failed to load doctors.');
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
          params: { today: getLocalTodayDateString() },
        });
        if (!active) return;
        setDoctors(data.doctors || []);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || 'Failed to load doctors.');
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
    fetchDoctors({ silent: true });
  }, [fetchDoctors]);

  const filteredDoctors = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return doctors.filter((doc) => {
      if (statusFilter && doc.approvalStatus !== statusFilter) return false;
      if (departmentFilter && doc.department !== departmentFilter) return false;
      if (query && !String(doc.name || '').toLowerCase().includes(query)) return false;
      return true;
    });
  }, [doctors, searchQuery, departmentFilter, statusFilter]);

  const handleApprove = async (doctor) => {
    if (!doctor?._id || actionBusy) return;
    setActionBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      await api.patch(`/admin/doctors/${doctor._id}/approve`);
      setFeedback({ type: 'success', text: `${doctor.name} is now Approved.` });
      await fetchDoctors({ silent: true });
      setBadgeTick((prev) => prev + 1);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Failed to approve doctor.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget?._id || actionBusy) return;
    setActionBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      await api.patch(`/admin/doctors/${revokeTarget._id}/reject`, {
        reason: revokeReason.trim(),
      });
      const revokedName = revokeTarget.name;
      setRevokeTarget(null);
      setRevokeReason('');
      setFeedback({
        type: 'success',
        text: `Approval revoked for ${revokedName}. Existing patient tokens remain untouched.`,
      });
      await fetchDoctors({ silent: true });
      setBadgeTick((prev) => prev + 1);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Failed to revoke approval.',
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
            All Doctors
          </h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Manage doctor approvals across all {DEPARTMENTS.length} departments.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchDoctors()}
          disabled={loading || actionBusy}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-md py-gutter-xs rounded border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low font-label text-label-md transition-colors self-start sm:self-auto"
        >
          <span
            className={`material-symbols-outlined text-[18px] ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          >
            refresh
          </span>
          <span>Refresh</span>
        </button>
      </header>

      {/* Filters */}
      <section
        aria-label="Filter doctors"
        className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm bg-surface-container-lowest border border-outline-variant rounded p-gutter-md shadow-sm"
      >
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">Search by name</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search doctor name"
            className="w-full min-h-[44px] px-gutter-md py-1.5 rounded border border-outline-variant bg-surface text-body-md text-on-surface focus:border-primary focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">Department</span>
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="w-full min-h-[44px] px-gutter-md py-1.5 rounded border border-outline-variant bg-surface text-body-md text-on-surface focus:border-primary focus:outline-none"
          >
            <option value="">All departments</option>
            {DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">Status</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full min-h-[44px] px-gutter-md py-1.5 rounded border border-outline-variant bg-surface text-body-md text-on-surface focus:border-primary focus:outline-none"
          >
            <option value="">All statuses</option>
            <option value="approved">Approved</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
      </section>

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
        <div role="status" aria-label="Loading doctors" className="flex flex-col gap-gutter-md">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-28 rounded bg-surface-container-lowest border border-outline-variant animate-pulse"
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
            onClick={() => fetchDoctors()}
            className="min-h-[44px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && filteredDoctors.length === 0 && (
        <div className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-xl text-center">
          <p className="font-body text-body-md text-on-surface-variant">
            No doctors match the current filters.
          </p>
        </div>
      )}

      {!loading && !error && filteredDoctors.length > 0 && (
        <section aria-label="Doctors directory" className="flex flex-col gap-gutter-md">
          {filteredDoctors.map((doc) => {
            const statusKey = doc.approvalStatus || 'pending';
            const badgeClass =
              STATUS_BADGE_MAP[statusKey] || 'bg-surface-container text-on-surface';
            const statusLabel = STATUS_LABEL_MAP[statusKey] || statusKey;
            const isApproved = statusKey === 'approved';

            return (
              <article
                key={doc._id}
                className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-gutter-md"
              >
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-title text-title-lg text-on-surface break-words">
                      {doc.name}
                    </h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-label text-label-sm ${badgeClass}`}
                    >
                      {statusLabel}
                    </span>
                  </div>

                  <p className="font-label text-label-md text-primary break-words">
                    {doc.department || 'No department'}
                    {doc.qualification ? ` • ${doc.qualification}` : ''}
                  </p>

                  <div className="flex flex-wrap gap-x-gutter-lg gap-y-1 text-label-md text-on-surface-variant">
                    {doc.phone && <span>{doc.phone}</span>}
                    {doc.email && <span className="break-all">{doc.email}</span>}
                  </div>

                  {statusKey === 'rejected' && doc.rejectionReason && (
                    <p className="text-label-sm text-error pt-0.5 break-words">
                      Reason: {doc.rejectionReason}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-gutter-sm shrink-0">
                  {!isApproved ? (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleApprove(doc)}
                      className="min-h-[44px] px-gutter-lg py-gutter-xs rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-label-md transition-colors disabled:opacity-60"
                    >
                      Approve
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => {
                        setRevokeTarget(doc);
                        setRevokeReason('');
                      }}
                      className="min-h-[44px] px-gutter-lg py-gutter-xs rounded border border-outline-variant bg-surface-container-lowest text-error hover:bg-error-container hover:text-on-error-container font-label text-label-md transition-colors disabled:opacity-60"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Revoke Approval Warning Modal */}
      {revokeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="revoke-dialog-title"
          className="fixed inset-0 z-50 bg-on-surface/50 flex items-center justify-center p-gutter-md"
        >
          <div className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-xl flex flex-col gap-gutter-md">
            <h2 id="revoke-dialog-title" className="font-headline text-title-lg text-on-surface">
              Revoke approval for {revokeTarget.name}?
            </h2>

            {Number(revokeTarget.upcomingWaitingCount || 0) > 0 ? (
              <div
                role="alert"
                className="rounded border border-warning/40 bg-warning-container p-gutter-md text-on-warning-container text-label-md flex items-start gap-2"
              >
                <span className="material-symbols-outlined shrink-0 mt-0.5" aria-hidden="true">
                  warning
                </span>
                <span>
                  This doctor has{' '}
                  <strong>{revokeTarget.upcomingWaitingCount}</strong> upcoming Waiting{' '}
                  {revokeTarget.upcomingWaitingCount === 1 ? 'appointment' : 'appointments'}.
                  Existing tokens will NOT be cancelled automatically, but new bookings will be
                  blocked.
                </span>
              </div>
            ) : (
              <p className="font-body text-body-md text-on-surface-variant">
                This doctor will no longer appear to patients or access consultation tools until
                approved again.
              </p>
            )}

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface">Reason (optional)</span>
              <textarea
                rows={3}
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="Optional note shown to doctor"
                className="w-full rounded border border-outline-variant bg-surface px-gutter-md py-gutter-sm text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </label>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  setRevokeTarget(null);
                  setRevokeReason('');
                }}
                className="min-h-[44px] px-gutter-md py-gutter-xs rounded border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-md hover:bg-surface-container-low"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmRevoke}
                className="min-h-[44px] px-gutter-lg py-gutter-xs rounded bg-error text-on-error font-label text-label-md hover:opacity-90 disabled:opacity-60"
              >
                {actionBusy ? 'Revoking...' : 'Confirm Revoke'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
