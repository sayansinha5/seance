import { Navigate, useLocation } from 'react-router';
import { Ghost } from 'lucide-react';
import { useAuth } from './AuthContext.jsx';
import { safeRedirect } from './validation.js';

/**
 * Wraps /login and /register, which are for visitors who are not signed in.
 * - Session check pending: a neutral status line and no form, so nothing flashes and there is no
 *   password field to type into before the redirect.
 * - Signed in: replace the entry with the post-login destination (location.state.from when it is a
 *   safe same-app path, else the default of safeRedirect), so Back does not return to the form.
 *   This is also the redirect after a successful login or register: the page calls setUser and
 *   this wrapper navigates, so there is exactly one redirect.
 * - Signed out (including after a 401 cleared the user): render the page.
 */
export default function GuestOnly({ children }) {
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
  if (user) return <Navigate to={safeRedirect(location.state?.from)} replace />;
  return children;
}
