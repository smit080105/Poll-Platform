import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Navbar from './components/Navbar.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import LoadingSpinner from './components/LoadingSpinner.jsx';
import Landing from './pages/Landing.jsx';
import NotFound from './pages/NotFound.jsx';

// Route-level code splitting: each page is fetched on first navigation.
const Login = lazy(() => import('./pages/Login.jsx'));
const Register = lazy(() => import('./pages/Register.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const CreatePoll = lazy(() => import('./pages/CreatePoll.jsx'));
const PollView = lazy(() => import('./pages/PollView.jsx'));
const PollResults = lazy(() => import('./pages/PollResults.jsx'));
const ParticipantHome = lazy(() => import('./pages/ParticipantHome.jsx'));
const ForgotPassword = lazy(() => import('./pages/AccountRecovery.jsx').then(m => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import('./pages/AccountRecovery.jsx').then(m => ({ default: m.ResetPassword })));
const VerifyEmail = lazy(() => import('./pages/AccountRecovery.jsx').then(m => ({ default: m.VerifyEmail })));

function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return <LoadingSpinner text="Loading PollWave..." />;
  }

  const home = user ? (user.role === 'ORGANIZER' ? '/dashboard' : '/home') : null;

  return (
    <div className="app">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <Navbar />
      <main className="main-content" id="main-content">
        <Suspense fallback={<LoadingSpinner />}>
          <Routes>
            {/* Public routes */}
            <Route path="/" element={user ? <Navigate to={home} replace /> : <Landing />} />
            <Route path="/login" element={user ? <Navigate to={home} replace /> : <Login />} />
            <Route path="/register" element={user ? <Navigate to={home} replace /> : <Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/poll/:shortId" element={<PollView />} />

            {/* Organizer routes */}
            <Route path="/dashboard" element={
              <ProtectedRoute roles={['ORGANIZER']}>
                <Dashboard />
              </ProtectedRoute>
            } />
            <Route path="/create-poll" element={
              <ProtectedRoute roles={['ORGANIZER']}>
                <CreatePoll />
              </ProtectedRoute>
            } />
            <Route path="/polls/:pollId/edit" element={
              <ProtectedRoute roles={['ORGANIZER']}>
                <CreatePoll />
              </ProtectedRoute>
            } />
            <Route path="/results/:pollId" element={
              <ProtectedRoute roles={['ORGANIZER']}>
                <PollResults />
              </ProtectedRoute>
            } />

            {/* Participant routes */}
            <Route path="/home" element={
              <ProtectedRoute roles={['PARTICIPANT']}>
                <ParticipantHome />
              </ProtectedRoute>
            } />

            {/* Fallback */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}

export default App;
