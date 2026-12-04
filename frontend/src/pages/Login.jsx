import { useState } from 'react';
import { Ghost, LogIn, Lock, Mail } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import * as authApi from '../api/auth.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { APP_NAME } from '../config/app.js';
import { compact, validateEmail, validateLoginPassword } from '../auth/validation.js';
import AuthLayout from '../components/auth/AuthLayout.jsx';
import { FormAlert, FormField, SubmitButton, serverMessage } from '../components/auth/FormField.jsx';

// The panel beside the form on wide screens: what you come back to.
const LOGIN_SPIRIT = {
  art: 'mirror',
  label: 'Welcome back',
  title: 'The séance awaits',
  lead: 'Log in to step back into the circle.',
  points: [
    'See every project you have summoned',
    'Open your Tombstones and Birth Certificates',
    'Pick a resurrection up where you left it',
  ],
};

export default function Login() {
  const { setUser } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [pending, setPending] = useState(false);

  // A signed-in visitor never gets here: GuestOnly (App.jsx) redirects, also after a successful login.

  async function onSubmit(e) {
    e.preventDefault();
    if (pending) return;
    const found = compact({ email: validateEmail(email), password: validateLoginPassword(password) });
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length) return;
    setPending(true);
    try {
      const u = await authApi.login({ email: email.trim(), password });
      setUser(u);
    } catch (err) {
      setServerError(serverMessage(err, 'login'));
      setPending(false);
    }
  }

  return (
    <AuthLayout spirit={LOGIN_SPIRIT}>
      <section aria-labelledby="login-heading" className="w-full">
        {/* The ghost stands in for the spirit panel, which is hidden on small screens. */}
        <span
          aria-hidden="true"
          className="mb-4 flex size-11 items-center justify-center rounded-full border border-spectral/40 bg-primary/10 text-spectral lg:hidden"
        >
          <Ghost size={22} />
        </span>
        <h1 id="login-heading" className="font-display text-4xl text-bone">
          Log in
        </h1>
        <p className="mt-2 text-sm text-bone/75">Enter your email and password to continue.</p>
        <form onSubmit={onSubmit} noValidate className="mt-7 space-y-5">
          <FormAlert>{serverError}</FormAlert>
          <FormField
            label="Email"
            type="email"
            name="email"
            icon={Mail}
            placeholder="you@example.com"
            autoComplete="email"
            inputMode="email"
            value={email}
            error={errors.email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <FormField
            label="Password"
            type="password"
            name="password"
            icon={Lock}
            autoComplete="current-password"
            passwordToggle
            value={password}
            error={errors.password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <SubmitButton pending={pending} label="Log in" busyLabel="Logging in…" icon={LogIn} />
        </form>
        <p className="mt-6 border-t border-bone/15 pt-5 text-center text-sm text-bone/75">
          New to {APP_NAME}?{' '}
          <Link
            to="/register"
            state={location.state}
            className="font-semibold text-spectral underline-offset-4 hover:text-primary hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
          >
            Create one
          </Link>
        </p>
      </section>
    </AuthLayout>
  );
}
