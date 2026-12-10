import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getInitials } from '../utils/getInitials';

const NAV_ITEMS = [
  { label: 'Home', to: '/', end: true },
  { label: 'Tokens', to: '/tokens' },
  { label: 'Reports', to: '/reports' },
  { label: 'Profile', to: '/profile' },
];

/**
 * Reusable top navigation bar for patient screens.
 * Matches the SmartQueue Stitch header with responsive mobile drawer and Logout action.
 */
export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = () => {
    setMobileMenuOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  const getDesktopLinkClass = ({ isActive }) =>
    isActive
      ? 'px-gutter-md py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-lg transition-colors duration-state-change ease-state-change'
      : 'px-gutter-md py-gutter-sm rounded text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface font-label text-label-lg transition-colors duration-state-change ease-state-change';

  const getMobileLinkClass = ({ isActive }) =>
    isActive
      ? 'px-gutter-md py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-lg'
      : 'px-gutter-md py-gutter-sm rounded text-on-surface-variant hover:bg-surface-container-low font-label text-label-lg';

  return (
    <header className="sticky top-0 z-30 bg-surface-container-lowest border-b border-outline-variant">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin h-20 flex items-center justify-between gap-gutter-md">
        {/* SmartQueue Logo */}
        <Link
          to="/"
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

        {/* Desktop Menu */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-gutter-sm">
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={getDesktopLinkClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Profile Icon, Logout & Mobile Toggle */}
        <div className="flex items-center gap-gutter-sm">
          <Link
            to="/profile"
            aria-label="Patient profile"
            className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-primary-container text-on-primary-container border border-primary/20 font-label text-label-md hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
          >
            <span>{getInitials(user?.name)}</span>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            className="hidden md:inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-md py-gutter-sm rounded border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-error-container hover:text-on-error-container hover:border-error/30 font-label text-label-md transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              logout
            </span>
            <span>Logout</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            className="inline-flex md:hidden items-center justify-center w-12 h-12 rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              {mobileMenuOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Menu Panel */}
      {mobileMenuOpen && (
        <nav
          id="mobile-nav-drawer"
          aria-label="Mobile navigation"
          className="md:hidden border-t border-outline-variant bg-surface-container-lowest px-gutter-md py-gutter-md"
        >
          <div className="flex flex-col gap-gutter-xs">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileMenuOpen(false)}
                className={getMobileLinkClass}
              >
                {item.label}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={handleLogout}
              className="mt-gutter-xs flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-left text-error hover:bg-error-container font-label text-label-lg transition-colors duration-state-change ease-state-change"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                logout
              </span>
              <span>Logout</span>
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
