import { Link } from 'react-router';
import { APP_NAME } from '../config/app.js';

export default function NotFound() {
  return (
    <section
      aria-labelledby="not-found-heading"
      className="mx-auto max-w-xl py-16 text-center"
    >
      <p aria-hidden="true" className="font-mono text-6xl text-red-400">
        404
      </p>
      <h1 id="not-found-heading" className="mt-4 font-display text-3xl text-bone">
        Not found
      </h1>
      <p className="mt-2 text-bone/80">Nothing rests here. The spirits found no such page.</p>
      <Link
        to="/"
        className="mt-6 inline-block rounded-sm border border-spectral px-4 py-2 text-spectral hover:border-primary hover:text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
      >
        Return to the {APP_NAME}
      </Link>
    </section>
  );
}
