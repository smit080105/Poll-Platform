import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { UserPlus, AlertCircle, Eye, EyeOff, Vote, ClipboardList } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

function Register() {
  useDocumentTitle('Create account');
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('PARTICIPANT');
  const [organizerCode, setOrganizerCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const passwordLength = Array.from(password).length;
    const passwordBytes = new TextEncoder().encode(password).length;

    if (!trimmedName || trimmedName.length < 2) {
      setError('Please enter a valid full name with at least 2 characters.');
      return;
    }

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (passwordLength < 12) {
      setError('Password must be at least 12 characters.');
      return;
    }

    if (passwordBytes > 72) {
      setError('Password must not exceed 72 UTF-8 bytes.');
      return;
    }

    if (role === 'ORGANIZER' && !organizerCode) {
      setError('Enter the organizer registration code to create an organizer account.');
      return;
    }

    setLoading(true);

    try {
      const data = await register(
        trimmedName,
        trimmedEmail.toLowerCase(),
        password,
        role,
        organizerCode
      );
      navigate(data.user.role === 'ORGANIZER' ? '/dashboard' : '/home');
    } catch (err) {
      if (err.response?.data?.error) {
        setError(err.response.data.error);
      } else if (err.request) {
        setError('Unable to reach the server. Please check your connection and try again.');
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card glass-card-static">
        <div className="auth-header">
          <h1>Create Account</h1>
          <p>Join PollWave and start polling</p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '20px' }}>
            <AlertCircle size={16} /> {error}
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-name">Full Name</label>
            <input
              id="reg-name"
              type="text"
              className="form-input"
              placeholder="John Doe"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-email">Email</label>
            <input
              id="reg-email"
              type="email"
              className="form-input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-password">Password</label>
            <div className="password-input-wrapper">
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                placeholder="Min 12 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                required
                minLength={12}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <small>Use at least 12 characters. Passwords are limited to 72 UTF-8 bytes.</small>
          </div>

          <div className="form-group">
            <label className="form-label">I want to</label>
            <div className="role-selector">
              <button
                type="button"
                className={`role-option ${role === 'ORGANIZER' ? 'selected' : ''}`}
                onClick={() => setRole('ORGANIZER')}
                aria-pressed={role === 'ORGANIZER'}
              >
                <div className="role-option-icon"><ClipboardList size={18} strokeWidth={2} /></div>
                <div className="role-option-title">Create Polls</div>
                <div className="role-option-desc">Organizer account</div>
              </button>
              <button
                type="button"
                className={`role-option ${role === 'PARTICIPANT' ? 'selected' : ''}`}
                onClick={() => setRole('PARTICIPANT')}
                aria-pressed={role === 'PARTICIPANT'}
              >
                <div className="role-option-icon"><Vote size={18} strokeWidth={2} /></div>
                <div className="role-option-title">Vote in Polls</div>
                <div className="role-option-desc">Participant account</div>
              </button>
            </div>
          </div>

          {role === 'ORGANIZER' && (
            <div className="form-group">
              <label className="form-label" htmlFor="organizer-code">Organizer Registration Code</label>
              <input
                id="organizer-code"
                type="password"
                className="form-input"
                value={organizerCode}
                onChange={(e) => setOrganizerCode(e.target.value)}
                autoComplete="off"
                required
              />
              <small>Ask your PollWave administrator for an organizer code.</small>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={loading}
            style={{ width: '100%' }}
          >
            {loading ? (
              <div className="loading-spinner" style={{ width: 20, height: 20 }} />
            ) : (
              <>
                <UserPlus size={18} /> Create Account
              </>
            )}
          </button>
        </form>

        <div className="auth-footer">
          Already have an account?{' '}
          <Link to="/login">Sign in</Link>
        </div>
      </div>
    </div>
  );
}

export default Register;