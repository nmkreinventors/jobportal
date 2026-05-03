import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/shared/ProtectedRoute';

// Public pages
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import PublicProfile from './pages/PublicProfile';

// Shared / authenticated
import Notifications from './pages/Notifications';

// Candidate pages
import CandidateProfile from './pages/candidate/CandidateProfile';
import JobListings from './pages/candidate/JobListings';
import ResumeUpload from './pages/candidate/ResumeUpload';
import MyApplications from './pages/candidate/MyApplications';
import ProfileAnalytics from './pages/candidate/ProfileAnalytics';
import JobApplicationForm from './pages/candidate/JobApplicationForm';

// Recruiter pages
import RecruiterDashboard from './pages/recruiter/RecruiterDashboard';
import ApplicationFormBuilder from './pages/recruiter/ApplicationFormBuilder';
import RecruiterAnalytics from './pages/recruiter/RecruiterAnalytics';
import RecruiterProfile from './pages/recruiter/RecruiterProfile';

// Admin pages
import AdminDashboard from './pages/admin/AdminDashboard';

function Unauthorized() {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-gray-900 mb-2">403</h1>
        <p className="text-gray-500 mb-6">You are not authorized to view this page.</p>
        <a href="/" className="text-brand-600 hover:underline">Go to Home</a>
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-gray-900 mb-2">404</h1>
        <p className="text-gray-500 mb-6">Page not found.</p>
        <a href="/" className="text-brand-600 hover:underline">Go to Home</a>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        {/* ── Public ── */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/profile/:username" element={<PublicProfile />} />

        {/* ── Any authenticated user ── */}
        <Route element={<ProtectedRoute />}>
          <Route path="/notifications" element={<Notifications />} />
        </Route>

        {/* ── Candidate routes ── */}
        <Route element={<ProtectedRoute roles={['user']} />}>
          <Route path="/profile" element={<CandidateProfile />} />
          <Route path="/profile-analytics" element={<ProfileAnalytics />} />
          <Route path="/jobs" element={<JobListings />} />
          <Route path="/jobs/apply" element={<JobApplicationForm />} />
          <Route path="/resumes" element={<ResumeUpload />} />
          <Route path="/applications" element={<MyApplications />} />
        </Route>

        {/* ── Recruiter routes ── */}
        <Route element={<ProtectedRoute roles={['recruiter']} />}>
          <Route path="/recruiter/dashboard" element={<RecruiterDashboard />} />
          <Route path="/recruiter/form-builder" element={<ApplicationFormBuilder />} />
          <Route path="/recruiter/analytics" element={<RecruiterAnalytics />} />
          <Route path="/recruiter/profile" element={<RecruiterProfile />} />
        </Route>

        {/* ── Admin routes ── */}
        <Route element={<ProtectedRoute roles={['admin']} />}>
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
        </Route>

        {/* ── Fallbacks ── */}
        <Route path="/unauthorized" element={<Unauthorized />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthProvider>
  );
}
