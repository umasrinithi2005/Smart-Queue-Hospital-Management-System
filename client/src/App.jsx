import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import AdminApprovalsPage from './pages/AdminApprovalsPage';
import AdminAuthPage from './pages/AdminAuthPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import AdminDoctorsPage from './pages/AdminDoctorsPage';
import DoctorAppointmentsPage from './pages/DoctorAppointmentsPage';
import DoctorAuthPage from './pages/DoctorAuthPage';
import DoctorPrescribePage from './pages/DoctorPrescribePage';
import DoctorProfilePage from './pages/DoctorProfilePage';
import PatientAuthPage from './pages/PatientAuthPage';
import PatientHomePage from './pages/PatientHomePage';
import PatientProfilePage from './pages/PatientProfilePage';
import PatientReportsPage from './pages/PatientReportsPage';
import PatientTokensPage from './pages/PatientTokensPage';

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Auth Routes */}
          <Route path="/login" element={<PatientAuthPage key="patient-login" initialTab="login" />} />
          <Route path="/register" element={<PatientAuthPage key="patient-register" initialTab="register" />} />
          <Route path="/doctor/login" element={<DoctorAuthPage key="doctor-login" initialTab="login" />} />
          <Route path="/doctor/register" element={<DoctorAuthPage key="doctor-register" initialTab="register" />} />
          <Route path="/admin/login" element={<AdminAuthPage />} />

          {/* Patient-protected routes */}
          <Route element={<ProtectedRoute allowedRoles={['patient']} redirectTo="/login" />}>
            <Route path="/" element={<PatientHomePage />} />
            <Route path="/tokens" element={<PatientTokensPage />} />
            <Route path="/reports" element={<PatientReportsPage />} />
            <Route path="/profile" element={<PatientProfilePage />} />
          </Route>

          {/* Doctor-protected routes (approvalStatus === 'approved' enforced inside ProtectedRoute) */}
          <Route element={<ProtectedRoute allowedRoles={['doctor']} redirectTo="/doctor/login" />}>
            <Route path="/doctor" element={<Navigate to="/doctor/appointments" replace />} />
            <Route path="/doctor/appointments" element={<DoctorAppointmentsPage />} />
            <Route path="/doctor/prescribe" element={<DoctorPrescribePage />} />
            <Route path="/doctor/profile" element={<DoctorProfilePage />} />
          </Route>

          {/* Admin-protected routes */}
          <Route element={<ProtectedRoute allowedRoles={['admin']} redirectTo="/admin/login" />}>
            <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
            <Route path="/admin/approvals" element={<AdminApprovalsPage />} />
            <Route path="/admin/doctors" element={<AdminDoctorsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
