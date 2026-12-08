import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import api from '../services/api.js';
import PollCard from '../components/PollCard.jsx';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import { PlusCircle, BarChart3, AlertCircle } from 'lucide-react';

function Dashboard() {
  const { user } = useAuth();
  const [polls, setPolls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [confirmPublishId, setConfirmPublishId] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sort, setSort] = useState('NEWEST');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const fetchPolls = useCallback(async () => {
    try {
      const res = await api.get('/polls', { params: { page, limit: 12 } });
      setPolls(res.data);
      const total = Number(res.headers['x-total-count'] || res.data.length);
      setTotalPages(Math.max(1, Math.ceil(total / 12)));
    } catch {
      setError('Failed to load polls.');
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchPolls();
  }, [fetchPolls]);

  useEffect(() => {
    if (!confirmDeleteId && !confirmPublishId) return;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setConfirmDeleteId(null);
        setConfirmPublishId(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [confirmDeleteId, confirmPublishId]);

  const requestDelete = (pollId) => {
    setConfirmDeleteId(pollId);
  };

  const confirmDelete = async () => {
    const pollId = confirmDeleteId;
    setConfirmDeleteId(null);
    try {
      await api.delete(`/polls/${pollId}`);
      setPolls(polls.filter(p => p.id !== pollId));
    } catch (err) {
      setActionError(err.response?.data?.error || 'Failed to delete poll.');
    }
  };

  const handlePublish = (pollId) => {
    setConfirmPublishId(pollId);
  };

  const confirmPublish = async () => {
    const pollId = confirmPublishId;
    setConfirmPublishId(null);
    setActionError('');
    try {
      await api.post(`/polls/${pollId}/publish`);
      fetchPolls();
    } catch (err) {
      setActionError(err.response?.data?.error || 'Failed to publish poll.');
    }
  };

  const duplicatePoll = async (pollId) => {
    setActionError('');
    try {
      await api.post(`/polls/${pollId}/duplicate`);
      fetchPolls();
    } catch (err) {
      setActionError(err.response?.data?.error || 'Failed to duplicate poll.');
    }
  };

  // Calculate stats
  const totalVotes = polls.reduce((sum, p) => sum + (p._count?.ballots || 0), 0);
  const activePolls = polls.filter(p => {
    if (p.status !== 'ACTIVE') return false;
    const now = new Date();
    return now >= new Date(p.startDate) && now <= new Date(p.endDate);
  }).length;

  const visiblePolls = polls
    .filter(poll => {
      const matchesSearch = `${poll.title} ${poll.description || ''}`
        .toLowerCase()
        .includes(search.toLowerCase());
      if (!matchesSearch) return false;
      if (statusFilter === 'ALL') return true;
      const now = new Date();
      if (statusFilter === 'ACTIVE') {
        return poll.status === 'ACTIVE' && now >= new Date(poll.startDate) && now <= new Date(poll.endDate);
      }
      if (statusFilter === 'SCHEDULED') {
        return poll.status === 'ACTIVE' && now < new Date(poll.startDate);
      }
      if (statusFilter === 'ENDED') {
        return poll.status === 'ACTIVE' && now > new Date(poll.endDate);
      }
      return poll.status === statusFilter;
    })
    .sort((left, right) => {
      if (sort === 'TITLE') return left.title.localeCompare(right.title);
      if (sort === 'ENDING') return new Date(left.endDate) - new Date(right.endDate);
      return new Date(right.createdAt) - new Date(left.createdAt);
    });

  if (loading) return <LoadingSpinner text="Loading your polls..." />;

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <div>
          <h1>Welcome back, {user?.name}</h1>
          <p className="dashboard-subtitle">
            Manage your polls and track results
          </p>
        </div>
        <Link to="/create-poll" className="btn btn-primary">
          <PlusCircle size={18} /> Create Poll
        </Link>
      </div>

      {actionError && (
        <div className="alert alert-error" style={{ marginBottom: '16px' }}>
          <AlertCircle size={16} /> {actionError}
        </div>
      )}

      <div className="dashboard-toolbar" aria-label="Poll filters">
        <label className="sr-only" htmlFor="poll-search">Search polls</label>
        <input
          id="poll-search"
          className="form-input"
          type="search"
          placeholder="Search polls..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <label className="sr-only" htmlFor="status-filter">Filter status</label>
        <select
          id="status-filter"
          className="form-select"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="ALL">All statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="SCHEDULED">Scheduled</option>
          <option value="ACTIVE">Active</option>
          <option value="ENDED">Ended</option>
        </select>
        <label className="sr-only" htmlFor="poll-sort">Sort polls</label>
        <select
          id="poll-sort"
          className="form-select"
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="NEWEST">Newest</option>
          <option value="ENDING">Ending soon</option>
          <option value="TITLE">Title</option>
        </select>
      </div>

      {/* Stats */}
      <div className="ledger-row">
        <div className="ledger-item">
          <span className="ledger-value">{polls.length}</span>
          <span className="ledger-label">Polls created</span>
        </div>
        <div className="ledger-divider" />
        <div className="ledger-item">
          <span className="ledger-value">{totalVotes}</span>
          <span className="ledger-label">Recorded ballots</span>
        </div>
        <div className="ledger-divider" />
        <div className="ledger-item">
          <span className="ledger-value">{activePolls}</span>
          <span className="ledger-label">Polls active now</span>
        </div>
      </div>

      {/* Polls */}
      <h2 className="dashboard-section-title">
        <BarChart3 size={20} /> Your Polls
      </h2>

      {error && <div className="alert alert-error">{error}</div>}

      {visiblePolls.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><BarChart3 size={40} strokeWidth={1.5} /></div>
          {polls.length === 0 ? (
            <>
              <h3>No polls yet</h3>
              <p>Create a poll and collect private ballots from your community.</p>
              <Link to="/create-poll" className="btn btn-primary" style={{ marginTop: '16px' }}>
                <PlusCircle size={18} /> Create Your First Poll
              </Link>
            </>
          ) : (
            <>
              <h3>No matching polls</h3>
              <p>Try a different search term or clear the active status filter.</p>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ marginTop: '16px' }}
                onClick={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                }}
              >
                Clear filters
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="polls-grid">
            {visiblePolls.map(poll => (
              <PollCard
                key={poll.id}
                poll={poll}
                onDelete={requestDelete}
                onPublish={handlePublish}
                onDuplicate={duplicatePoll}
              />
            ))}
          </div>
          {totalPages > 1 && (
            <div className="pagination" aria-label="Poll pagination">
              <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <span>Page {page} of {totalPages}</span>
              <button className="btn btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      )}

      {confirmPublishId && (
        <div className="modal-overlay" onClick={() => setConfirmPublishId(null)}>
          <div className="modal-box" role="dialog" aria-modal="true" aria-labelledby="publish-title">
            <h3 id="publish-title">Publish this poll?</h3>
            <p>Publishing makes the poll available to its configured audience. Draft edits are locked after publication.</p>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setConfirmPublishId(null)}>Cancel</button>
              <button className="btn btn-success" onClick={confirmPublish}>Publish poll</button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteId && (
        <div className="modal-overlay" onClick={() => setConfirmDeleteId(null)}>
          <div className="modal-box" role="dialog" aria-modal="true" aria-labelledby="delete-title" onClick={(e) => e.stopPropagation()}>
            <h3 id="delete-title">Delete this poll?</h3>
            <p>This will permanently remove the poll and all its votes. This cannot be undone.</p>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setConfirmDeleteId(null)}>
                Cancel
              </button>
              <button className="btn btn-danger" onClick={confirmDelete}>
                Delete poll
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;