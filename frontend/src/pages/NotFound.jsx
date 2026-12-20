import { Link } from 'react-router-dom';
import { Vote } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

function NotFound() {
  useDocumentTitle('Page not found');
  return (
    <div className="not-found-page">
      <div className="empty-state-icon"><Vote size={40} strokeWidth={1.5} /></div>
      <h1>Page not found</h1>
      <p>
        This page doesn&apos;t exist, or the link may be broken.
      </p>
      <Link to="/" className="btn btn-primary">Go home</Link>
    </div>
  );
}

export default NotFound;