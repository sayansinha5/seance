import { Terminal } from 'lucide-react';
import pythonIcon from '../../assets/python_icon.png';
import jqueryIcon from '../../assets/jquery_icon.png';
import jsIcon from '../../assets/js_icon.png';
import reactIcon from '../../assets/react_icon.png';

// The technology logos, by key. `pad` is the room round the logo inside its tile: the JavaScript logo
// is a solid yellow square, so it fills its tile, and the others sit inside it with a little margin.
export const TECH = {
  python: { src: pythonIcon, label: 'Python', pad: 'p-[12%]' },
  jquery: { src: jqueryIcon, label: 'jQuery', pad: 'p-[8%]' },
  js: { src: jsIcon, label: 'JavaScript', pad: '' },
  react: { src: reactIcon, label: 'React', pad: 'p-[12%]' },
};

// A summon's `legacy_type` and the logo that stands for it.
const TYPE_TECH = { python2: 'python', jquery: 'jquery' };

/** The logo key for a summon's `legacy_type`, or null for a type with no logo. */
export function techForType(type) {
  return TYPE_TECH[type] ?? null;
}

// The sizes: `xs` beside a line of text, `sm` in a list row, `md` at the head of a card.
const SIZE = {
  xs: 'size-6 rounded-md',
  sm: 'size-10 rounded-lg',
  md: 'size-11 rounded-xl',
};

/**
 * One or more technology logos. Each sits on a light tile, because the logos are drawn for a light
 * background (the jQuery wordmark is dark) and would vanish on this page's dark cards. Give `tech` a
 * key, or an array of keys to show several side by side, overlapping a little, like a stack of
 * avatars. Decorative: the technology's name is always written next to it.
 */
export default function TechLogo({ tech, size = 'md', className = '' }) {
  const keys = (Array.isArray(tech) ? tech : [tech]).filter((key) => TECH[key]);
  if (keys.length === 0) return null;
  return (
    <span
      aria-hidden="true"
      data-testid="tech-logo"
      data-tech={keys.join(' ')}
      className={`inline-flex shrink-0 items-center ${className}`}
    >
      {keys.map((key, i) => (
        <span
          key={key}
          className={`flex items-center justify-center overflow-hidden border border-bone/30 bg-bone shadow-sm ${SIZE[size]} ${
            i > 0 ? '-ml-2 ring-2 ring-surface' : ''
          }`}
        >
          <img
            src={TECH[key].src}
            alt=""
            width="44"
            height="44"
            loading="lazy"
            decoding="async"
            className={`size-full object-contain select-none ${TECH[key].pad}`}
          />
        </span>
      ))}
    </span>
  );
}

/**
 * The logo for a summon's `legacy_type` (python2 or jquery). A type with no logo gets a plain
 * terminal icon in a dark round badge instead, so the layout does not change.
 */
export function TypeLogo({ type, size = 'md', className = '' }) {
  const tech = techForType(type);
  if (tech) return <TechLogo tech={tech} size={size} className={className} />;
  return (
    <span
      aria-hidden="true"
      data-testid="tech-logo-fallback"
      className={`flex shrink-0 items-center justify-center border border-bone/25 bg-crypt/70 text-bone/80 ${SIZE[size]} ${className}`}
    >
      <Terminal size={size === 'xs' ? 14 : 20} />
    </span>
  );
}
