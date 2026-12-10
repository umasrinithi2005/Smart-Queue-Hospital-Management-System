import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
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

          {/* Patient-protected routes */}
          <Route element={<ProtectedRoute allowedRoles={['patient']} redirectTo="/login" />}>
            <Route path="/" element={<PatientHomePage />} />
            <Route path="/tokens" element={<PatientTokensPage />} />
            <Route path="/reports" element={<PatientReportsPage />} />
            <Route path="/profile" element={<PatientProfilePage />} />
          </Route>

          {/* Doctor-protected routes */}
          <Route element={<ProtectedRoute allowedRoles={['doctor']} redirectTo="/doctor/login" />}>
            <Route path="/doctor" element={<Navigate to="/doctor/appointments" replace />} />
            <Route path="/doctor/appointments" element={<DoctorAppointmentsPage />} />
            <Route path="/doctor/prescribe" element={<DoctorPrescribePage />} />
            <Route path="/doctor/profile" element={<DoctorProfilePage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
