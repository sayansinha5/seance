import { Check } from 'lucide-react';
import mirrorGhostImage from '../../../assets/seance_ghost_in_mirror.png';
import witchHatImage from '../../../assets/seance_witch_hat.png';
import pumpkinBorder from '../../../assets/seance_pumpkin_border.png';

// Fades a pumpkin picture out towards the middle of the panel: solid up to 62% of its width from
// the outer edge, then transparent. The mask is flipped with the mirrored picture, so one style
// serves both corners.
const PUMPKIN_MASK = 'linear-gradient(to left, black 62%, transparent 100%)';
const PUMPKIN_FADE = { maskImage: PUMPKIN_MASK, WebkitMaskImage: PUMPKIN_MASK };

/**
 * The picture at the top of the panel: 'mirror' is the ghost in the mirror (for Log in) and
 * 'witch' is the witch hat (for Register). Both are decorative.
 *
 * The mirror PNG is 921 x 1152 with the artwork in its lower right and empty space around it, so it
 * is shown in a box shaped like the artwork (49:64) and shifted so that only the artwork shows
 * (the same crop as on the Landing page: the picture is 188% of the box wide and starts 72.4% left
 * of it and 72.7% above it).
 */
function Art({ art }) {
  return (
    <div className="relative flex justify-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 size-72 -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,rgba(188,235,148,0.2),transparent)]"
      />
      {art === 'mirror' ? (
        <div className="relative aspect-[49/64] w-40 overflow-hidden">
          <img
            src={mirrorGhostImage}
            alt=""
            width="921"
            height="1152"
            loading="lazy"
            decoding="async"
            data-art="mirror"
            className="absolute top-[-72.7%] left-[-72.4%] h-auto w-[188%] max-w-none drop-shadow-[0_8px_20px_rgba(0,0,0,0.55)] select-none"
          />
        </div>
      ) : (
        <img
          src={witchHatImage}
          alt=""
          width="1103"
          height="976"
          loading="lazy"
          decoding="async"
          data-art="witch"
          className="relative h-auto w-56 object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.6)] select-none"
        />
      )}
    </div>
  );
}

/**
 * The left half of the auth card, on wide screens (it is hidden on small ones, where the form's own
 * intro is enough): a ghost, a line that welcomes the visitor, and a short list of what an account
 * gives them. Pumpkin vines grow in its two bottom corners, behind the text, like on the Birth
 * Certificate.
 */
export default function SpiritPanel({ art, label, title, lead, points }) {
  return (
    <aside
      aria-label={label}
      className="relative hidden flex-col items-center justify-center overflow-hidden border-r border-bone/10 bg-linear-to-b from-primary/15 via-surface/60 to-abyss/80 px-8 pt-10 pb-36 text-center lg:flex"
    >
      {[
        ['right', 'right-0'],
        ['left', 'left-0 -scale-x-100'],
      ].map(([side, position]) => (
        <img
          key={side}
          src={pumpkinBorder}
          alt=""
          width="1024"
          height="1024"
          loading="lazy"
          decoding="async"
          style={PUMPKIN_FADE}
          className={`pointer-events-none absolute bottom-0 w-44 translate-y-[9%] opacity-50 select-none ${position}`}
        />
      ))}

      <div className="relative">
        <Art art={art} />
        <p className="mt-6 font-display text-3xl text-bone">{title}</p>
        <p className="mx-auto mt-3 max-w-xs text-sm text-bone/75">{lead}</p>
        <ul className="mx-auto mt-6 max-w-xs space-y-3 text-left text-sm text-bone/85">
          {points.map((text) => (
            <li key={text} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-primary/50 bg-primary/10 text-primary"
              >
                <Check size={12} />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
