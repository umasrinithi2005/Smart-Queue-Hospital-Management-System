import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { getSupabaseClient } from '../services/supabaseClient';
import { getLocalTodayDateString } from '../utils/dateUtils';
import HospitalLogo from './HospitalLogo';

const ADMIN_NAV_ITEMS = [
  { label: 'Dashboard', to: '/admin/dashboard', icon: 'dashboard' },
  { label: 'Doctor Approvals', to: '/admin/approvals', icon: 'how_to_reg', showBadge: true },
  { label: 'All Doctors', to: '/admin/doctors', icon: 'medical_services' },
];

/**
 * Reusable Admin sidebar shell (desktop sidebar + responsive mobile drawer + live pending badge).
 */
export default function AdminLayout({
  children,
  refreshSignal = 0,
  onDoctorEvent = null,
}) {
  const { user, supabaseConfig, logout } = useAuth();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [toastMessage, setToastMessage] = useState('');
  const prevPendingRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message) => {
    setToastMessage(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage('');
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const fetchPendingCount = useCallback(
    async ({ notifyNew = false } = {}) => {
      try {
        const { data } = await api.get('/admin/doctors', {
          params: { status: 'pending', today: getLocalTodayDateString() },
        });
        const count = Array.isArray(data.doctors) ? data.doctors.length : 0;
        if (
          notifyNew &&
          prevPendingRef.current !== null &&
          count > prevPendingRef.current
        ) {
          showToast('New doctor registration awaiting approval.');
        }
        prevPendingRef.current = count;
        setPendingCount(count);
      } catch (err) {
        console.warn('Admin pending badge check:', err.response?.data?.message || err.message);
      }
    },
    [showToast]
  );

  useEffect(() => {
    let active = true;
    const loadCount = async () => {
      try {
        const { data } = await api.get('/admin/doctors', {
          params: { status: 'pending', today: getLocalTodayDateString() },
        });
        if (!active) return;
        const count = Array.isArray(data.doctors) ? data.doctors.length : 0;
        prevPendingRef.current = count;
        setPendingCount(count);
      } catch (err) {
        console.warn('Admin pending badge check:', err.response?.data?.message || err.message);
      }
    };
    loadCount();
    return () => {
      active = false;
    };
  }, [refreshSignal]);

  // Realtime subscription + 20s fallback polling for new pending doctors
  useEffect(() => {
    if (user?.role !== 'admin') return undefined;

    const timer = setInterval(() => {
      fetchPendingCount({ notifyNew: true });
    }, 20000);

    const supabase = getSupabaseClient(supabaseConfig);
    if (!supabase) {
      return () => clearInterval(timer);
    }

    const channel = supabase
      .channel('admin-doctor-approvals')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'users',
          filter: 'role=eq.doctor',
        },
        (payload) => {
          fetchPendingCount({ notifyNew: payload.eventType === 'INSERT' });
          if (payload.eventType === 'INSERT') {
            showToast(
              `New doctor registered${payload.new?.name ? `: ${payload.new.name}` : ''}.`
            );
          }
          if (typeof onDoctorEvent === 'function') {
            onDoctorEvent(payload);
          }
        }
      )
      .subscribe();

    return () => {
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [user?.role, supabaseConfig, fetchPendingCount, showToast, onDoctorEvent]);

  const handleLogout = () => {
    setMobileMenuOpen(false);
    logout();
    navigate('/admin/login', { replace: true });
  };

  const getNavLinkClass = ({ isActive }) =>
    isActive
      ? 'flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-lg transition-colors duration-state-change ease-state-change'
      : 'flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface font-label text-label-lg transition-colors duration-state-change ease-state-change';

  const renderBadge = (showBadge) =>
    showBadge && pendingCount > 0 ? (
      <span
        aria-label={`${pendingCount} pending approvals`}
        className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm tabular-nums"
      >
        {pendingCount}
      </span>
    ) : null;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-surface text-on-surface">
      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 bg-surface-container-lowest border-b border-outline-variant">
        <div className="px-gutter-md h-16 flex items-center justify-between gap-gutter-md">
          <Link
            to="/admin/dashboard"
            className="inline-flex items-center min-w-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded"
          >
            <HospitalLogo size="sm" showText />
          </Link>

          <div className="flex items-center gap-gutter-sm shrink-0">
            {pendingCount > 0 && (
              <Link
                to="/admin/approvals"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm tabular-nums"
              >
                <span>{pendingCount} pending</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle admin menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-admin-drawer"
              className="inline-flex items-center justify-center w-11 h-11 rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low"
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {mobileMenuOpen ? 'close' : 'menu'}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <nav
            id="mobile-admin-drawer"
            aria-label="Mobile admin navigation"
            className="border-t border-outline-variant bg-surface-container-lowest px-gutter-md py-gutter-md"
          >
            <div className="flex flex-col gap-gutter-xs">
              {ADMIN_NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={getNavLinkClass}
                >
                  <span className="inline-flex items-center gap-gutter-sm">
                    <span className="material-symbols-outlined" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </span>
                  {renderBadge(item.showBadge)}
                </NavLink>
              ))}
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-left text-error hover:bg-error-container hover:text-on-error-container font-label text-label-lg transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  logout
                </span>
                <span>Logout</span>
              </button>
            </div>
          </nav>
        )}
      </header>

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-surface-container-lowest border-r border-outline-variant p-gutter-lg justify-between">
        <div className="flex flex-col gap-gutter-xl">
          <div className="flex flex-col gap-gutter-xs">
            <Link
              to="/admin/dashboard"
              className="inline-flex items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded"
            >
              <HospitalLogo size="md" showText />
            </Link>
            <span className="inline-flex items-center gap-1 self-start px-2.5 py-0.5 rounded-full bg-primary-container text-on-primary-container font-label text-label-sm">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                admin_panel_settings
              </span>
              <span>Admin Portal</span>
            </span>
          </div>

          <nav aria-label="Admin navigation" className="flex flex-col gap-gutter-xs">
            {ADMIN_NAV_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} className={getNavLinkClass}>
                <span className="inline-flex items-center gap-gutter-sm">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </span>
                {renderBadge(item.showBadge)}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="pt-gutter-md border-t border-outline-variant flex flex-col gap-gutter-sm">
          <div className="px-gutter-sm text-label-sm text-on-surface-variant truncate">
            {user?.name || 'Administrator'}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-error hover:bg-error-container hover:text-on-error-container font-label text-label-lg transition-colors duration-state-change ease-state-change"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              logout
            </span>
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg md:py-gutter-xl flex flex-col gap-gutter-lg">
        {toastMessage && (
          <div
            role="status"
            className="rounded border border-primary/30 bg-primary-container/50 text-on-primary-container px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm text-label-md"
          >
            <span className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                notifications_active
              </span>
              <span>{toastMessage}</span>
            </span>
            <button
              type="button"
              onClick={() => setToastMessage('')}
              className="font-semibold underline text-label-sm"
            >
              Dismiss
            </button>
          </div>
        )}

        {children}
      </main>
    </div>
  );
}
