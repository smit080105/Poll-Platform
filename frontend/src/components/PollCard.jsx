import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, Users, Copy, Check, ExternalLink, BarChart2, Trash2, ShieldCheck, CalendarDays, Pencil, Files } from 'lucide-react';

function PollCard({ poll, onDelete, onPublish, onDuplicate }) {
  const navigate = useNavigate();
  const [isCopied, setIsCopied] = useState(false);

  const getStatusClass = () => {
    if (poll.status === 'ACTIVE') {
      const now = new Date();
      if (now > new Date(poll.endDate)) return 'ended';
      return 'active';
    }
    return poll.status.toLowerCase();
  };

  const getStatusLabel = () => {
    if (poll.status === 'ACTIVE') {
      const now = new Date();
      if (now > new Date(poll.endDate)) return 'Ended';
      if (now < new Date(poll.startDate)) return 'Scheduled';
      return 'Active';
    }
    return poll.status.charAt(0) + poll.status.slice(1).toLowerCase();
  };

  const formatDate = (dateStr) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric'
    });
  };

  const copyLink = async (e) => {
    e.stopPropagation();
    const link = `${window.location.origin}/poll/${poll.shortId}`;
    try {
      await navigator.clipboard.writeText(link);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      window.prompt('Copy this poll link:', link);
    }
  };

  const totalVotes = poll._count?.ballots;

  return (
    <article
      className="poll-card glass-card"
      role="link"
      tabIndex={0}
      aria-label={`View results for ${poll.title}`}
      onClick={() => navigate(`/results/${poll.id}`)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          navigate(`/results/${poll.id}`);
        }
      }}
    >
      <div className="poll-card-header">
        <h3 className="poll-card-title">{poll.title}</h3>
        <div className="poll-card-badges">
          <span className="verified-badge" title="One ballot per account; the choice is stored separately">
            <ShieldCheck size={12} /> Private ballot
          </span>
          <span className={`status-badge ${getStatusClass()}`}>
            {getStatusLabel()}
          </span>
        </div>
      </div>
      {poll.description && (
        <p className="poll-card-description">{poll.description}</p>
      )}

      <div className="poll-card-meta">
        <span className="poll-card-meta-item">
          <Users size={14} /> {totalVotes === undefined
            ? 'Hidden until close'
            : `${totalVotes} ballot${totalVotes !== 1 ? 's' : ''}`}
        </span>
        <span className="poll-card-meta-item">
          <CalendarDays size={14} /> Created {formatDate(poll.createdAt)}
        </span>
        <span className="poll-card-meta-item">
          <Clock size={14} /> Ends {formatDate(poll.endDate)}
        </span>
      </div>

      <div className="poll-card-actions">
        {poll.status === 'DRAFT' && (
          <>
            <button
              className="btn btn-success btn-sm"
              onClick={(e) => { e.stopPropagation(); onPublish?.(poll.id); }}
            >
              Publish
            </button>
            <button
              className="btn btn-secondary btn-sm"
              onClick={(e) => { e.stopPropagation(); navigate(`/polls/${poll.id}/edit`); }}
              title="Edit draft"
            >
              <Pencil size={14} /> Edit
            </button>
          </>
        )}
        <button
          className="btn btn-secondary btn-sm"
          onClick={(e) => { e.stopPropagation(); onDuplicate?.(poll.id); }}
          title="Duplicate poll"
        >
          <Files size={14} /> Duplicate
        </button>
        <button
          className="btn btn-secondary btn-sm"
          onClick={copyLink}
          title="Copy shareable link"
        >
          {isCopied ? (
            <>
              <Check size={14} /> Copied!
            </>
          ) : (
            <>
              <Copy size={14} /> Copy Link
            </>
          )}
        </button>
        <button
          className="btn btn-secondary btn-sm"
          onClick={(e) => { e.stopPropagation(); window.open(`/poll/${poll.shortId}`, '_blank'); }}
          title="Open poll"
        >
          <ExternalLink size={14} />
        </button>
        <button
          className="btn btn-ghost btn-sm"
          onClick={(e) => { e.stopPropagation(); navigate(`/results/${poll.id}`); }}
          title="View results"
        >
          <BarChart2 size={14} />
        </button>
        <button
          className="btn btn-ghost btn-sm"
          onClick={(e) => { e.stopPropagation(); onDelete?.(poll.id); }}
          title="Delete poll"
          style={{ color: 'var(--accent-danger)' }}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </article>
  );
}

export default PollCard;