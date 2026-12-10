import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const DOCTOR_NAV_ITEMS = [
  { label: 'Appointments', to: '/doctor/appointments', icon: 'event_note' },
  { label: 'Prescribe Reports', to: '/doctor/prescribe', icon: 'prescriptions' },
  { label: 'Profile', to: '/doctor/profile', icon: 'person' },
];

/**
 * Reusable sidebar shell layout for all Doctor portal screens.
 * Includes desktop sidebar, responsive mobile top bar/drawer, and Logout.
 */
export default function DoctorLayout({ children }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = () => {
    setMobileMenuOpen(false);
    logout();
    navigate('/doctor/login', { replace: true });
  };

  const getNavLinkClass = ({ isActive }) =>
    isActive
      ? 'flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-lg transition-colors duration-state-change ease-state-change'
      : 'flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface font-label text-label-lg transition-colors duration-state-change ease-state-change';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-surface text-on-surface">
      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 bg-surface-container-lowest border-b border-outline-variant">
        <div className="px-gutter-md h-16 flex items-center justify-between gap-gutter-md">
          <Link to="/doctor/appointments" className="flex items-center gap-gutter-sm">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded bg-primary text-on-primary">
              <span className="material-symbols-outlined" aria-hidden="true">
                local_hospital
              </span>
            </span>
            <span className="font-headline text-title-lg text-on-surface">SmartQueue</span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle sidebar menu"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-sidebar-drawer"
            className="inline-flex items-center justify-center w-11 h-11 rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              {mobileMenuOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <nav
            id="mobile-sidebar-drawer"
            aria-label="Mobile doctor navigation"
            className="border-t border-outline-variant bg-surface-container-lowest px-gutter-md py-gutter-md"
          >
            <div className="flex flex-col gap-gutter-xs">
              {DOCTOR_NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={getNavLinkClass}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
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
          <Link
            to="/doctor/appointments"
            className="flex items-center gap-gutter-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded"
          >
            <span className="inline-flex items-center justify-center w-10 h-10 rounded bg-primary text-on-primary">
              <span className="material-symbols-outlined" aria-hidden="true">
                local_hospital
              </span>
            </span>
            <span className="font-headline text-title-lg text-on-surface tracking-tight">
              SmartQueue
            </span>
          </Link>

          <nav aria-label="Doctor navigation" className="flex flex-col gap-gutter-xs">
            {DOCTOR_NAV_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} className={getNavLinkClass}>
                <span className="material-symbols-outlined" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Logout */}
        <div className="pt-gutter-md border-t border-outline-variant">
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

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg md:py-gutter-xl flex flex-col gap-gutter-xl">
        {children}
      </main>
    </div>
  );
}
