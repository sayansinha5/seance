import { Link } from 'react-router';
import { APP_NAME } from '../../config/app.js';
import AuthBackground from './AuthBackground.jsx';
import SpiritPanel from './SpiritPanel.jsx';

// Shared frame for /login and /register. App hides the navbar and footer on these routes, so this
// supplies its own: the brand at the top, the card in the middle, and the legal line at the bottom.
// The 4rem subtracted from the height is <main>'s vertical padding (py-8).
//
// The card has two halves on wide screens: the spirit panel on the left (a ghost, a welcome and what
// an account gives you; see SpiritPanel) and the form on the right. On small screens only the form
// is shown, as a narrower card. `spirit` is the panel's content: { art, label, title, lead, points }.
// TODO: link "Terms and Conditions" and "Privacy Policy" once those pages exist.
export default function AuthLayout({ spirit, children }) {
  return (
    <>
      <AuthBackground />
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-5xl flex-col">
        <header className="text-center">
          <Link
            to="/"
            className="rounded-sm font-display text-4xl text-bone hover:text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
          >
            {APP_NAME}
          </Link>
        </header>
        <div className="flex flex-1 items-center justify-center py-8">
          <div
            className="auth-rise grid w-full max-w-md overflow-hidden rounded-2xl border border-bone/20 bg-crypt/75 shadow-[0_0_80px_-30px_rgba(188,235,148,0.4)] backdrop-blur-md lg:max-w-4xl lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"
          >
            {spirit && <SpiritPanel {...spirit} />}
            {/* The form is centred in its half, so it does not hug the top when the spirit panel
                beside it is taller. */}
            <div className="flex min-w-0 flex-col justify-center p-6 sm:p-9">
              {children}
            </div>
          </div>
        </div>
        <footer className="text-center text-sm text-bone/70">
          <span>Terms and Conditions</span>
          <span aria-hidden="true" className="mx-3">
            •
          </span>
          <span>Privacy Policy</span>
        </footer>
      </div>
    </>
  );
}
