import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import HOSPITAL from '../config/hospital';
import { useAuth } from '../context/AuthContext';
import { getSupabaseClient } from '../services/supabaseClient';
import HospitalFooter from './HospitalFooter';
import HospitalLogo from './HospitalLogo';

/**
 * Shown whenever a logged-in doctor has approvalStatus !== 'approved'.
 * Automatically refreshes on a 15s interval and listens to Supabase Realtime updates on the doctor's row.
 */
export default function DoctorApprovalGate() {
  const { user, supabaseConfig, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');

  const isRejected = user?.approvalStatus === 'rejected';
  const justRegistered = Boolean(location.state?.justRegistered);

  const handleRefresh = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setRefreshing(true);
        setRefreshError('');
      }
      try {
        await refreshUser();
      } catch (err) {
        if (!silent) {
          setRefreshError(
            err.response?.data?.message || 'Unable to check approval status right now.'
          );
        }
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [refreshUser]
  );

  // Poll every 15 seconds while awaiting admin approval
  useEffect(() => {
    const timer = setInterval(() => {
      handleRefresh({ silent: true });
    }, 15000);
    return () => clearInterval(timer);
  }, [handleRefresh]);

  // Listen for live Supabase Realtime updates on the doctor's own users row
  useEffect(() => {
    if (!user?._id) return undefined;
    const supabase = getSupabaseClient(supabaseConfig);
    if (!supabase) return undefined;

    const channel = supabase
      .channel(`doctor-approval-${user._id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'users',
          filter: `id=eq.${user._id}`,
        },
        () => {
          handleRefresh({ silent: true });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?._id, supabaseConfig, handleRefresh]);

  const handleLogout = () => {
    logout();
    navigate('/doctor/login', { replace: true });
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <header className="bg-surface-container-lowest border-b border-outline-variant">
        <div className="max-w-5xl mx-auto px-gutter-md py-gutter-md flex items-center justify-between gap-gutter-md">
          <HospitalLogo size="md" showText />
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-gutter-md py-gutter-xs rounded border border-outline-variant text-error hover:bg-error-container hover:text-on-error-container font-label text-label-md transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              logout
            </span>
            <span>Logout</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-gutter-md py-gutter-xl">
        <article className="w-full max-w-lg bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg md:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
          {justRegistered && !isRejected && (
            <div
              role="status"
              className="rounded border border-primary/30 bg-primary-container/40 px-gutter-md py-gutter-sm text-on-primary-container text-label-md"
            >
              Your registration is submitted. You can use the doctor screens after the hospital
              admin approves your account.
            </div>
          )}

          <div className="flex flex-col items-center text-center gap-gutter-sm">
            <span
              className={`inline-flex items-center justify-center w-16 h-16 rounded-full ${
                isRejected
                  ? 'bg-error-container text-on-error-container'
                  : 'bg-warning-container text-on-warning-container'
              }`}
            >
              <span className="material-symbols-outlined text-3xl" aria-hidden="true">
                {isRejected ? 'block' : 'hourglass_top'}
              </span>
            </span>

            <h1 className="font-headline text-headline-md text-on-surface">
              {isRejected ? 'Your registration was not approved' : 'Waiting for admin approval'}
            </h1>

            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              {isRejected
                ? `Your doctor account at ${HOSPITAL.name} is currently not approved for consultation screens.`
                : `Your account is registered at ${HOSPITAL.name} and is awaiting verification by the hospital administrator. This page updates automatically once approved.`}
            </p>
          </div>

          {isRejected && user?.rejectionReason && (
            <div
              role="alert"
              className="rounded border border-error/30 bg-error-container/70 px-gutter-md py-gutter-sm text-on-error-container flex flex-col gap-1"
            >
              <span className="font-label text-label-sm uppercase tracking-wider">Reason</span>
              <p className="font-body text-body-md break-words">{user.rejectionReason}</p>
            </div>
          )}

          <div className="rounded bg-surface-container-low border border-outline-variant p-gutter-md flex flex-col gap-1.5 text-label-md">
            <div className="flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Doctor</span>
              <span className="font-semibold text-on-surface break-words text-right">
                {user?.name || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Department</span>
              <span className="font-semibold text-primary break-words text-right">
                {user?.department || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Status</span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-label-sm font-semibold ${
                  isRejected
                    ? 'bg-error-container text-on-error-container'
                    : 'bg-warning-container text-on-warning-container'
                }`}
              >
                {isRejected ? 'Rejected' : 'Pending Approval'}
              </span>
            </div>
          </div>

          {refreshError && (
            <div
              role="alert"
              className="rounded border border-error/30 bg-error-container px-gutter-md py-gutter-xs text-label-md text-on-error-container"
            >
              {refreshError}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-gutter-sm">
            <button
              type="button"
              onClick={() => handleRefresh({ silent: false })}
              disabled={refreshing}
              className="flex-1 inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover transition-colors disabled:opacity-60"
            >
              <span
                className={`material-symbols-outlined text-[20px] ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              >
                refresh
              </span>
              <span>{refreshing ? 'Checking...' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded border border-outline-variant bg-surface-container-lowest text-error hover:bg-error-container hover:text-on-error-container font-label text-label-lg transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                logout
              </span>
              <span>Logout</span>
            </button>
          </div>
        </article>
      </main>

      <HospitalFooter compact />
    </div>
  );
}
