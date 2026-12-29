import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import DoctorApprovalGate from './DoctorApprovalGate';
import HospitalLogo from './HospitalLogo';

/**
 * Role-based & approval-aware route guard.
 * - Shows a loading indicator while verifying an existing JWT session with /api/auth/me.
 * - Redirects unauthenticated visitors to `redirectTo`.
 * - Redirects authenticated users whose verified role is not in `allowedRoles`.
 * - Blocks unapproved (pending or rejected) doctors from doctor operational screens.
 */
export default function ProtectedRoute({ allowedRoles = [], redirectTo = '/login', children }) {
  const { user, isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-gutter-lg bg-surface text-on-surface px-gutter-md">
        <HospitalLogo size="lg" showText />
        <div className="flex items-center gap-gutter-sm text-body-md text-on-surface-variant">
          <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span>Checking session...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={redirectTo} state={{ from: location }} replace />;
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    const fallback =
      user.role === 'admin'
        ? '/admin/dashboard'
        : user.role === 'doctor'
          ? '/doctor/appointments'
          : '/';
    return <Navigate to={fallback} replace />;
  }

  if (
    user.role === 'doctor' &&
    allowedRoles.includes('doctor') &&
    user.approvalStatus !== 'approved'
  ) {
    return <DoctorApprovalGate />;
  }

  return children || <Outlet />;
}
