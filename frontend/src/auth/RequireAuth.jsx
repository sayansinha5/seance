import { Navigate, useLocation } from 'react-router';
import { Ghost } from 'lucide-react';
import { useAuth } from './AuthContext.jsx';

/**
 * Guards a route (Requirement 14.9). While the session check is pending it
 * renders a loading state, so the page's own API requests do not fire yet.
 * Signed out: redirect to /login, remembering the requested location so Login
 * can return there.
 */
export default function RequireAuth({ children }) {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status !== 'ready') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-crypt">
        <p role="status" className="flex items-center gap-3 text-bone/80">
          <Ghost size={20} aria-hidden="true" className="candle-flicker text-spectral" />
          Checking your session…
        </p>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}
