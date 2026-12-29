import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '../components/AdminLayout';
import HOSPITAL from '../config/hospital';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { formatDisplayDate, getLocalTodayDateString } from '../utils/dateUtils';

const STATUS_BAR_CONFIG = [
  { key: 'Waiting', label: 'Waiting', barClass: 'bg-warning' },
  { key: 'In Progress', label: 'In Progress', barClass: 'bg-primary' },
  { key: 'Completed', label: 'Completed', barClass: 'bg-success' },
  { key: 'Cancelled', label: 'Cancelled', barClass: 'bg-error' },
];

/**
 * Admin Dashboard page (/admin/dashboard).
 * Displays hospital counts and today's queue aggregates from admin_stats() (no patient PII / reports).
 */
export default function AdminDashboardPage() {
  const { supabaseSession } = useAuth();
  const [todayStr] = useState(getLocalTodayDateString);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const supabaseAccessToken = supabaseSession?.access_token || '';

  const fetchStats = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = supabaseAccessToken
        ? { 'x-supabase-token': supabaseAccessToken }
        : undefined;
      const { data } = await api.get('/admin/stats', {
        params: { today: todayStr },
        headers,
      });
      setStats(data.stats || null);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load admin statistics.');
    } finally {
      setLoading(false);
    }
  }, [supabaseAccessToken, todayStr]);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const headers = supabaseAccessToken
          ? { 'x-supabase-token': supabaseAccessToken }
          : undefined;
        const { data } = await api.get('/admin/stats', {
          params: { today: todayStr },
          headers,
        });
        if (!active) return;
        setStats(data.stats || null);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || 'Failed to load admin statistics.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadInitial();
    return () => {
      active = false;
    };
  }, [supabaseAccessToken, todayStr]);

  const byStatus = stats?.tokensTodayByStatus || {};
  const byDepartment = Array.isArray(stats?.tokensTodayByDepartment)
    ? stats.tokensTodayByDepartment
    : [];
  const totalToday = Number(stats?.tokensToday || 0);
  const maxDeptCount = byDepartment.reduce(
    (max, item) => (Number(item.count) > max ? Number(item.count) : max),
    1
  );

  return (
    <AdminLayout>
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            Admin Dashboard
          </h1>
          <p className="font-body text-body-md text-on-surface-variant">
            {HOSPITAL.name} operational overview for {formatDisplayDate(todayStr)}
          </p>
        </div>

        <button
          type="button"
          onClick={fetchStats}
          disabled={loading}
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

      {/* Loading Skeleton */}
      {loading && (
        <div role="status" aria-label="Loading dashboard statistics" className="flex flex-col gap-gutter-lg">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-28 rounded bg-surface-container-lowest border border-outline-variant animate-pulse p-gutter-lg"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
            <div className="h-64 rounded bg-surface-container-lowest border border-outline-variant animate-pulse" />
            <div className="h-64 rounded bg-surface-container-lowest border border-outline-variant animate-pulse" />
          </div>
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
            <p className="font-body text-body-md">{error}</p>
          </div>
          <button
            type="button"
            onClick={fetchStats}
            className="min-h-[44px] px-gutter-md py-gutter-xs rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:bg-surface-container-low"
          >
            Retry
          </button>
        </div>
      )}

      {/* Live Stats Content */}
      {!loading && !error && stats && (
        <>
          {/* Stat Cards */}
          <section
            aria-label="Hospital summary metrics"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md"
          >
            <article className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">
                Total Patients
              </span>
              <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                {stats.totalPatients ?? 0}
              </span>
              <span className="font-body text-label-sm text-on-surface-variant">
                Registered accounts
              </span>
            </article>

            <article className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">
                Total Doctors
              </span>
              <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                {stats.totalDoctors ?? 0}
              </span>
              <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                {stats.approvedDoctors ?? 0} approved • {stats.rejectedDoctors ?? 0} rejected
              </span>
            </article>

            <Link
              to="/admin/approvals"
              className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col gap-1 hover:border-primary transition-colors"
            >
              <span className="font-label text-label-md text-on-surface-variant">
                Pending Approvals
              </span>
              <span className="font-headline text-headline-lg text-warning tabular-nums">
                {stats.pendingDoctors ?? 0}
              </span>
              <span className="font-body text-label-sm text-primary font-semibold">
                Review doctor approvals →
              </span>
            </Link>

            <article className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">
                Tokens Today
              </span>
              <span className="font-headline text-headline-lg text-primary tabular-nums">
                {totalToday}
              </span>
              <span className="font-body text-label-sm text-on-surface-variant">
                {formatDisplayDate(stats.today || todayStr)}
              </span>
            </article>
          </section>

          {/* Breakdowns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-start">
            {/* Tokens Today by Status */}
            <section className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-on-surface">
                Tokens Today by Status
              </h2>

              {totalToday === 0 ? (
                <p className="font-body text-body-md text-on-surface-variant py-gutter-md">
                  No tokens booked today yet.
                </p>
              ) : (
                <div className="flex flex-col gap-gutter-md">
                  {STATUS_BAR_CONFIG.map((item) => {
                    const count = Number(byStatus[item.key] || 0);
                    const pct = totalToday > 0 ? Math.round((count / totalToday) * 100) : 0;
                    return (
                      <div key={item.key} className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between text-label-md">
                          <span className="text-on-surface">{item.label}</span>
                          <span className="font-semibold text-on-surface tabular-nums">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
                          <div
                            className={`h-full rounded-full ${item.barClass} transition-all duration-300`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Tokens Today by Department */}
            <section className="bg-surface-container-lowest border border-outline-variant rounded p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-on-surface">
                Tokens Today by Department
              </h2>

              {byDepartment.length === 0 ? (
                <p className="font-body text-body-md text-on-surface-variant py-gutter-md">
                  No department tokens recorded today yet.
                </p>
              ) : (
                <div className="flex flex-col gap-gutter-md">
                  {byDepartment.map((deptItem) => {
                    const count = Number(deptItem.count || 0);
                    const pct = Math.round((count / maxDeptCount) * 100);
                    return (
                      <div key={deptItem.department} className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2 text-label-md">
                          <span className="text-on-surface break-words min-w-0">
                            {deptItem.department}
                          </span>
                          <span className="font-semibold text-primary tabular-nums shrink-0">
                            {count}
                          </span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </AdminLayout>
  );
}
