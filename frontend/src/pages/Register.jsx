import { useState } from 'react';
import { Ghost, Lock, Mail, User, UserPlus } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import * as authApi from '../api/auth.js';
import { useAuth } from '../auth/AuthContext.jsx';
import {
  compact,
  validateEmail,
  validateName,
  validateNewPassword,
} from '../auth/validation.js';
import AuthLayout from '../components/auth/AuthLayout.jsx';
import { FormAlert, FormField, SubmitButton, serverMessage } from '../components/auth/FormField.jsx';

const FIELDS = ['first_name', 'last_name', 'email', 'password'];

// The panel beside the form on wide screens: what an account gives you.
const REGISTER_SPIRIT = {
  art: 'witch',
  label: 'Why create an account',
  title: 'Join the séance',
  lead: 'An account takes a minute and keeps your work yours.',
  points: [
    'Summon Python 2 and jQuery projects',
    'Keep your own graveyard, private to you',
    'Share a public report once it is proven',
  ],
};

export default function Register() {
  const { setUser } = useAuth();
  const location = useLocation();
  const [form, setForm] = useState({ first_name: '', last_name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [pending, setPending] = useState(false);

  // A signed-in visitor never gets here: GuestOnly (App.jsx) redirects, also after registering.

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function onSubmit(e) {
    e.preventDefault();
    if (pending) return;
    const found = compact({
      first_name: validateName(form.first_name, 'first name'),
      last_name: validateName(form.last_name, 'last name'),
      email: validateEmail(form.email),
      password: validateNewPassword(form.password),
    });
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length) return;
    setPending(true);
    try {
      const u = await authApi.register({
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      setUser(u);
    } catch (err) {
      const next = {};
      if (err?.code === 'email_taken') {
        next.email = 'An account with this email is already registered.';
      } else if (err?.code === 'invalid_request') {
        // The 422 message lists the offending field names.
        for (const f of FIELDS) {
          if (err.message?.includes(f)) next[f] = 'The server rejected this value. Check it and try again.';
        }
      }
      setErrors(next);
      setServerError(serverMessage(err, 'register'));
      setPending(false);
    }
  }

  return (
    <AuthLayout spirit={REGISTER_SPIRIT}>
      <section aria-labelledby="register-heading" className="w-full">
        {/* The ghost stands in for the spirit panel, which is hidden on small screens. */}
        <span
          aria-hidden="true"
          className="mb-4 flex size-11 items-center justify-center rounded-full border border-spectral/40 bg-primary/10 text-spectral lg:hidden"
        >
          <Ghost size={22} />
        </span>
        <h1 id="register-heading" className="font-display text-4xl text-bone">
          Register
        </h1>
        <p className="mt-2 text-sm text-bone/75">
          Create an account to summon projects and keep your own graveyard.
        </p>
        <form onSubmit={onSubmit} noValidate className="mt-7 space-y-5">
          <FormAlert>{serverError}</FormAlert>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField
              label="First name"
              name="first_name"
              icon={User}
              autoComplete="given-name"
              value={form.first_name}
              error={errors.first_name}
              onChange={set('first_name')}
            />
            <FormField
              label="Last name"
              name="last_name"
              icon={User}
              autoComplete="family-name"
              value={form.last_name}
              error={errors.last_name}
              onChange={set('last_name')}
            />
          </div>
          <FormField
            label="Email"
            type="email"
            name="email"
            icon={Mail}
            placeholder="you@example.com"
            autoComplete="email"
            inputMode="email"
            value={form.email}
            error={errors.email}
            onChange={set('email')}
          />
          <FormField
            label="Password"
            type="password"
            name="password"
            icon={Lock}
            autoComplete="new-password"
            passwordToggle
            hint="8 to 128 characters."
            value={form.password}
            error={errors.password}
            onChange={set('password')}
          />
          <SubmitButton pending={pending} label="Create account" busyLabel="Creating account…" icon={UserPlus} />
        </form>
        <p className="mt-6 border-t border-bone/15 pt-5 text-center text-sm text-bone/75">
          Already have an account?{' '}
          <Link
            to="/login"
            state={location.state}
            className="font-semibold text-spectral underline-offset-4 hover:text-primary hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
          >
            Log in
          </Link>
        </p>
      </section>
    </AuthLayout>
  );
}
