import { APP_NAME } from '../config/app.js';

const LICENSE_URL = 'https://opensource.org/licenses/MIT';

const BRAND = APP_NAME;
const TAGLINE = 'Resurrecting dead software, with proof.';

// Pages that do not exist yet link to '#'. They stay on the page when clicked (see FooterLink), so
// it is a one-word change to point each at its real address later.
const SOON = '#';

/**
 * The links in the "Social" column. None has a real address yet. Set `href` to the profile
 * address and `external` to true (so it opens in a new tab) for each one.
 */
const SOCIALS = [
  { label: 'Instagram', href: SOON, external: false },
  { label: 'Facebook', href: SOON, external: false },
  { label: 'X', href: SOON, external: false },
  { label: 'LinkedIn', href: SOON, external: false },
];

// The link columns, left to right.
const LINK_GROUPS = [
  {
    title: 'Company',
    links: [
      { label: 'About', href: SOON },
      { label: 'Blog', href: SOON },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Terms and Conditions', href: SOON },
      { label: 'Privacy Policy', href: SOON },
      { label: 'MIT License', href: LICENSE_URL, external: true },
    ],
  },
  {
    title: 'Social',
    links: SOCIALS.map(({ label, href, external }) => ({ label, href, external })),
  },
];

const FOCUS = 'focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral';

// A link that opens in a new tab when it is external. A '#' link has nowhere to go yet, so a click
// is cancelled instead of jumping to the top of the page.
function FooterLink({ href, external = false, className = '', children, ...rest }) {
  const placeholder = href === SOON;
  return (
    <a
      href={href}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      onClick={placeholder ? (event) => event.preventDefault() : undefined}
      className={`${FOCUS} ${className}`}
      {...rest}
    >
      {children}
    </a>
  );
}

/**
 * The site footer. Top: the brand name with the tagline under it on the left, and the link columns
 * on the right. Then a divider, and under it the copyright (with the brand and the year). Its
 * background is the page colour, so the graves on the Landing page can fade straight into it.
 */
export default function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="bg-crypt text-sm text-bone/70">
      <div className="mx-auto w-full max-w-7xl px-4 pt-12 pb-8">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16">
          <div>
            <p className="font-display text-4xl text-bone">{BRAND}</p>
            <p className="mt-2 max-w-xs text-base text-bone/70">{TAGLINE}</p>
          </div>
          <nav
            aria-label="Footer"
            className="grid grid-cols-2 gap-x-12 gap-y-8 sm:grid-cols-3 lg:gap-x-16"
          >
            {LINK_GROUPS.map((group) => (
              <div key={group.title}>
                <p
                  id={`footer-${group.title.toLowerCase()}`}
                  className="text-xs font-semibold tracking-[0.2em] text-bone uppercase"
                >
                  {group.title}
                </p>
                <ul aria-labelledby={`footer-${group.title.toLowerCase()}`} className="mt-4 space-y-3">
                  {group.links.map((link) => (
                    <li key={link.label}>
                      <FooterLink
                        href={link.href}
                        external={link.external}
                        className="rounded-xs text-bone/70 hover:text-spectral"
                      >
                        {link.label}
                      </FooterLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <hr className="mt-10 border-moss/70" />

        <p className="mt-6">
          &copy; {year} {BRAND}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
