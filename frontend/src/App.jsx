import { useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import NotFound from './pages/NotFound.jsx';
import Navbar from './components/Navbar.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Dashboard from './pages/Dashboard.jsx';
import CreatePoll from './pages/CreatePoll.jsx';
import PollView from './pages/PollView.jsx';
import PollResults from './pages/PollResults.jsx';
import ParticipantHome from './pages/ParticipantHome.jsx';
import { ForgotPassword, ResetPassword, VerifyEmail } from './pages/AccountRecovery.jsx';

function App() {
  const { user, loading } = useAuth();

  useEffect(() => {
    document.title = 'PollWave — Community Polls';
  }, []);

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <p>Loading PollWave...</p>
      </div>
    );
  }

  return (
    <div className="app">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <Navbar />
      <main className="main-content" id="main-content">
        <Routes>
          {/* Public routes */}
          <Route path="/" element={user ? <Navigate to={user.role === 'ORGANIZER' ? '/dashboard' : '/home'} /> : <Landing />} />
          <Route path="/login" element={user ? <Navigate to={user.role === 'ORGANIZER' ? '/dashboard' : '/home'} /> : <Login />} />
          <Route path="/register" element={user ? <Navigate to={user.role === 'ORGANIZER' ? '/dashboard' : '/home'} /> : <Register />} />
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
      </main>
    </div>
  );
}

export default App;
