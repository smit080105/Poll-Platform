import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../services/api.js';
import { AlertCircle, CheckCircle2, Mail, LockKeyhole } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

export function ForgotPassword() {
  useDocumentTitle('Reset your password');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const response = await api.post('/auth/forgot-password', { email });
      setMessage(response.data.message);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not process the request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card glass-card-static">
        <div className="auth-header">
          <Mail size={28} />
          <h1>Reset your password</h1>
          <p>Enter your email and we&apos;ll send a recovery link if it exists.</p>
        </div>
        {error && <div className="alert alert-error" role="alert"><AlertCircle size={16} /> {error}</div>}
        {message && <div className="alert alert-success" role="status"><CheckCircle2 size={16} /> {message}</div>}
        <form className="auth-form" onSubmit={submit}>
          <div className="form-group">
            <label className="form-label" htmlFor="forgot-email">Email</label>
            <input id="forgot-email" type="email" className="form-input" value={email}
              onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
          </div>
          <button className="btn btn-primary btn-lg" type="submit" disabled={loading} style={{ width: '100%' }}>
            {loading ? 'Sending...' : 'Send reset link'}
          </button>
        </form>
        <div className="auth-footer"><Link to="/login">Back to sign in</Link></div>
      </div>
    </div>
  );
}

export function ResetPassword() {
  useDocumentTitle('Choose a new password');
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const response = await api.post('/auth/reset-password', { token, password });
      setMessage(response.data.message);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not reset the password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card glass-card-static">
        <div className="auth-header">
          <LockKeyhole size={28} />
          <h1>Choose a new password</h1>
          <p>Use at least 12 characters.</p>
        </div>
        {!token && <div className="alert alert-error" role="alert"><AlertCircle size={16} /> Reset link is missing a token.</div>}
        {error && <div className="alert alert-error" role="alert"><AlertCircle size={16} /> {error}</div>}
        {message && <div className="alert alert-success" role="status"><CheckCircle2 size={16} /> {message}</div>}
        <form className="auth-form" onSubmit={submit}>
          <div className="form-group">
            <label className="form-label" htmlFor="reset-password">New password</label>
            <input id="reset-password" type="password" className="form-input" value={password}
              onChange={(event) => setPassword(event.target.value)} autoComplete="new-password"
              minLength={12} required disabled={!token} />
          </div>
          <button className="btn btn-primary btn-lg" type="submit" disabled={loading || !token} style={{ width: '100%' }}>
            {loading ? 'Resetting...' : 'Reset password'}
          </button>
        </form>
        {message && <div className="auth-footer"><Link to="/login">Sign in</Link></div>}
      </div>
    </div>
  );
}

export function VerifyEmail() {
  useDocumentTitle('Email verification');
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setError('Verification link is missing a token.');
      setLoading(false);
      return;
    }
    api.post('/auth/verify-email', { token })
      .then((response) => setMessage(response.data.message))
      .catch((err) => setError(err.response?.data?.error || 'Could not verify the email.'))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="auth-page">
      <div className="auth-card glass-card-static">
        <div className="auth-header">
          <Mail size={28} />
          <h1>Email verification</h1>
        </div>
        {loading && <p role="status">Verifying your email...</p>}
        {error && <div className="alert alert-error" role="alert"><AlertCircle size={16} /> {error}</div>}
        {message && <div className="alert alert-success" role="status"><CheckCircle2 size={16} /> {message}</div>}
        {!loading && <div className="auth-footer"><Link to="/login">Continue to sign in</Link></div>}
      </div>
    </div>
  );
}
