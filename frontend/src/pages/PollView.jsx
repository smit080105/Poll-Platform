import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import api from '../services/api.js';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import { CheckCircle2, Clock, AlertCircle, LogIn, Check, ShieldCheck } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

function PollView() {
  const { shortId } = useParams();
  const { user } = useAuth();

  const [poll, setPoll] = useState(null);
  useDocumentTitle(poll?.title || 'Poll');
  const [selectedOption, setSelectedOption] = useState(null);
  const [hasVoted, setHasVoted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [requiresSignIn, setRequiresSignIn] = useState(false);
  const [success, setSuccess] = useState('');
  const [timeLeft, setTimeLeft] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const refreshedClosedPollId = useRef(null);
  const confirmButtonRef = useRef(null);

  // Fetch poll data
  const fetchPoll = useCallback(async () => {
    setError('');
    setRequiresSignIn(false);
    try {
      const res = await api.get(`/polls/s/${shortId}`);
      setPoll(res.data);

      // Check if user has voted
      if (user && res.data) {
        try {
          const voteCheck = await api.get(`/votes/${res.data.id}/check`);
          setHasVoted(voteCheck.data.hasVoted);
        } catch {
          // Not logged in or error
        }
      }
    } catch (err) {
      setRequiresSignIn(err.response?.status === 401);
      setError(err.response?.data?.error || 'Poll not found or has been removed.');
    } finally {
      setLoading(false);
    }
  }, [shortId, user]);

  useEffect(() => {
    fetchPoll();
  }, [fetchPoll]);

  useEffect(() => {
    if (!showConfirm) return;
    confirmButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setShowConfirm(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [showConfirm]);

  const formatDuration = (ms) => {
    const days = Math.floor(ms / (1000 * 60 * 60 * 24));
    const hours = Math.floor((ms % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((ms % (1000 * 60)) / 1000);

    if (days > 0) return `${days}d ${hours}h ${minutes}m`;
    if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
    return `${minutes}m ${seconds}s`;
  };

  // Countdown timer
  useEffect(() => {
    if (!poll) return;

    const updateTimer = () => {
      const now = new Date();
      const end = new Date(poll.endDate);
      const start = new Date(poll.startDate);

      if (now < start) {
        const diff = start - now;
        setTimeLeft(`Starts in ${formatDuration(diff)}`);
      } else if (now > end) {
        setTimeLeft('Poll has ended');
        if (poll.status === 'ACTIVE' && refreshedClosedPollId.current !== poll.id) {
          refreshedClosedPollId.current = poll.id;
          fetchPoll();
        }
      } else {
        const diff = end - now;
        setTimeLeft(`${formatDuration(diff)} remaining`);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [poll, fetchPoll]);

  const handleVoteClick = () => {
    if (!selectedOption || !user) return;
    setShowConfirm(true);
  };

  const confirmVote = async () => {
    setShowConfirm(false);
    setSubmitting(true);
    setError('');

    try {
      await api.post(`/votes/${poll.id}`, { optionId: selectedOption });
      setHasVoted(true);
      setSuccess('Your participation is recorded separately from your ballot choice.');
    } catch (err) {
      if (err.response?.status === 409) {
        // Already participated (e.g. from another tab): show the participated state, not a retryable form.
        setHasVoted(true);
        return;
      }
      setError(err.response?.data?.error || 'Failed to submit vote.');
    } finally {
      setSubmitting(false);
    }
  };

  const getPollStatus = () => {
    if (!poll) return 'loading';
    const now = new Date();
    if (poll.status !== 'ACTIVE') return 'draft';
    if (now < new Date(poll.startDate)) return 'not-started';
    if (now > new Date(poll.endDate)) return 'ended';
    return 'active';
  };

  const totalVotes = poll?._count?.ballots || 0;

  if (loading) return <LoadingSpinner text="Loading poll..." />;

  if (error && !poll) {
    return (
      <div className="poll-view">
        <div className="empty-state">
          <div className="empty-state-icon"><AlertCircle size={40} strokeWidth={1.5} /></div>
          <h3>{requiresSignIn ? 'Sign In Required' : 'Poll Not Found'}</h3>
          <p>{error}</p>
          {requiresSignIn ? (
            <Link
              to={`/login?returnTo=${encodeURIComponent(window.location.pathname)}`}
              className="btn btn-primary"
              style={{ marginTop: '16px' }}
            >
              Sign In to Continue
            </Link>
          ) : (
            <Link to="/" className="btn btn-primary" style={{ marginTop: '16px' }}>Go Home</Link>
          )}
        </div>
      </div>
    );
  }

  const status = getPollStatus();
  const canVote = user && status === 'active' && !hasVoted;

  return (
    <div className="poll-view">
      <div className="poll-view-card glass-card-static">
        {/* Header */}
        <div className="poll-view-header">
          <p className="poll-view-organizer">
            by {poll.organizer?.name || 'Anonymous'}
          </p>
          <h1 className="poll-view-title">{poll.title}</h1>
          {poll.description && (
            <p className="poll-view-description">{poll.description}</p>
          )}
          {poll.minimumVotes && (
            <div className="quorum-info">
              <ShieldCheck size={18} aria-hidden="true" />
              <span>
                This decision requires at least {poll.minimumVotes} ballots to meet
                its participation threshold. Live turnout is not shown.
              </span>
            </div>
          )}
          <span className={`poll-view-timer ${status}`}>
            <Clock size={14} /> {timeLeft}
          </span>
        </div>

        {/* Auth prompt */}
        {!user && status === 'active' && (
          <div className="alert alert-error" style={{ marginBottom: '24px' }}>
            <LogIn size={16} />
            <span>
              <Link
                to={`/login?returnTo=${encodeURIComponent(window.location.pathname)}`}
                style={{ color: 'var(--accent-gradient)', fontWeight: 600 }}
              >
                Sign in
              </Link> to vote in this poll
            </span>
          </div>
        )}

        {showConfirm && (
          <div className="modal-overlay" onClick={() => setShowConfirm(false)}>
            <div className="modal-box" role="alertdialog" aria-modal="true" aria-labelledby="vote-confirm-title" onClick={(e) => e.stopPropagation()}>
              <h3 id="vote-confirm-title">Confirm your vote</h3>
              <p>
                You&apos;re voting for <strong>
                  {poll.options.find(o => o.id === selectedOption)?.text}
                </strong>. Votes are locked once cast and cannot be changed.
              </p>
              <div className="modal-actions">
                <button className="btn btn-secondary" onClick={() => setShowConfirm(false)}>
                  Cancel
                </button>
                <button ref={confirmButtonRef} className="btn btn-success" onClick={confirmVote}>
                  Confirm vote
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Already voted message */}
        {hasVoted && (
          <div className="voted-message">
            <div className="voted-message-icon"><Check size={28} strokeWidth={2.5} /></div>
            <h3>You&apos;ve already participated</h3>
            <p>
              Your account is recorded as having participated; the ballot stores
              no voter identifier. Results appear when the poll closes.
            </p>
          </div>
        )}

        {/* Success message */}
        {success && (
          <div className="alert alert-success" style={{ marginBottom: '24px' }}>
            <CheckCircle2 size={16} /> {success}
          </div>
        )}

        {/* Error message */}
        {error && poll && (
          <div className="alert alert-error" style={{ marginBottom: '24px' }}>
            <AlertCircle size={16} /> {error}
          </div>
        )}

        {/* Vote Options */}
        <div className="vote-options">
          {poll.options.map(option => {
            const votes = option._count?.ballots || 0;
            const percentage = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
            const isSelected = selectedOption === option.id;
            return (
              <button
                type="button"
                key={option.id}
                className={`vote-option ${isSelected ? 'selected' : ''} ${hasVoted ? 'voted' : ''}`}
                disabled={!canVote}
                aria-pressed={isSelected}
                onClick={() => {
                  if (canVote) setSelectedOption(option.id);
                }}
              >
                <div className="vote-radio" />
                <span className="vote-option-text">{option.text}</span>
                {status === 'ended' && (
                  <span className="vote-option-count">{percentage}% ({votes})</span>
                )}
                {status === 'ended' && (
                  <div className="vote-bar" style={{ width: `${percentage}%` }} />
                )}
              </button>
            );
          })}
        </div>

        {/* Submit button */}
        {canVote && (
          <div className="vote-submit-area">
            <button
              className="btn btn-success btn-lg"
              onClick={handleVoteClick}
              disabled={!selectedOption || submitting}
              style={{ width: '100%' }}
            >
              {submitting ? (
                <div className="loading-spinner" style={{ width: 20, height: 20 }} />
              ) : (
                <>
                  <CheckCircle2 size={18} /> Submit Vote
                </>
              )}
            </button>
            <p className="vote-trust-note">
              <ShieldCheck size={13} /> One vote per account. The stored ballot has no voter ID; this is not cryptographic anonymity.
            </p>
          </div>
        )}

        {/* Total votes */}
        {status === 'ended' ? (
          <p className="vote-total">
            {totalVotes} ballot{totalVotes !== 1 ? 's' : ''} cast
          </p>
        ) : (
          <p className="vote-total">Turnout and results are revealed when the poll closes.</p>
        )}
      </div>
    </div>
  );
}

export default PollView;