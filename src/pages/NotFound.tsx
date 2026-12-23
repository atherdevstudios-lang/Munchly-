import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="container not-found-page">
      <div className="empty-panel">
        <span className="empty-panel-icon">
          <Compass size={30} />
        </span>
        <span className="eyebrow">404 · Lost in the kitchen</span>
        <h1>This page went off-menu.</h1>
        <p>The page you were looking for does not exist, but there is plenty of delicious food waiting.</p>
        <Link to="/" className="btn btn--primary">
          <ArrowLeft size={16} />
          Back to home
        </Link>
      </div>
    </div>
  );
}
