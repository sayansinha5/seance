import { useLayoutEffect } from 'react';

// Scroll-linked reveal, shared by the landing page sections ("How the ritual works" and "Proof,
// not vibes"). A row starts REVEAL_DISTANCE px low and invisible; as its top edge travels from
// REVEAL_START to REVEAL_END (fractions of the viewport height, measured from the top) the whole
// row (border, background and text) fades and slides up into place. The animation is tied to the
// scroll position, so scrolling back up plays it in reverse.
const REVEAL_DISTANCE = 32;
// A list that comes in sideways instead (axis 'x') starts REVEAL_SHIFT_X px to the left of its
// place and moves right.
const REVEAL_SHIFT_X = 40;
// The whole sideways list starts arriving when its top edge is 90% of the way down the screen and
// has fully arrived at 55%. Within that, each row starts INDEX_STAGGER (of the whole run) after the
// one above.
const INDEX_START = 0.9;
const INDEX_END = 0.55;
const INDEX_STAGGER = 0.2;
// A rising row starts once it has clearly entered the screen (85% down) and finishes near the
// middle (45% down), so it plays out over about 40% of a screen of scrolling.
const REVEAL_START = 0.85;
const REVEAL_END = 0.45;

// A short ease on top of the scroll-linked values, so fast scrolling doesn't snap a row into
// place. (Switched off for visitors who prefer reduced motion by the global rule in index.css.)
// Add this to every animated row's classes.
export const REVEAL_EASE = 'transition-[opacity,transform,background-color] duration-500 ease-out';

const clamp01 = (n) => Math.min(1, Math.max(0, n));
const smooth = (p) => p * p * (3 - 2 * p);

/**
 * Publishes how far an element has scrolled up the screen as a CSS custom property on it
 * (`name`, a number from 0 to 1), so anything inside can follow along.
 *
 * "Scrolled" is how far the element's top edge has travelled up from the bottom of the screen:
 * 0 when it sits at the bottom edge, 1 when it has reached the top edge, more beyond that. The value
 * stays 0 until that travel passes `start` (0.7 = 70% of the way up) and then rises to 1 over the
 * next `span` (measured the same way, as a fraction of the screen height), so a slow `span` makes a
 * slow animation. Scrolling back up runs it backwards. Visitors who prefer reduced motion get no
 * value at all; CSS reading it as `var(--name, 1)` then shows the finished state.
 */
export function useScrollProgressVar(ref, name, { start = 0.7, span = 0.6 } = {}) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return undefined;
    let frame = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight || 800;
      const scrolled = (vh - el.getBoundingClientRect().top) / vh;
      const progress = clamp01((scrolled - start) / span);
      el.style.setProperty(name, String(Number(progress.toFixed(3))));
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [ref, name, start, span]);
}

/**
 * Fades the rows of the list in as they scroll into view, and out again when scrolling up.
 * `axis` is 'y' (rows rise into place, each judged by its own position) or 'x' (rows slide in from
 * the left, driven by the whole list's position and staggered one after another).
 * The list must be positioned (`relative`): each row's resting position is the list's top plus the
 * row's offsetTop. That ignores the row's own transform, so the animation never feeds back into
 * the measurement. Visitors who prefer reduced motion get no animation at all.
 */
export function useScrollReveal(listRef, axis = 'y') {
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return undefined;
    // Decorative children (a background glow, say) opt out with `data-reveal-skip`.
    const rows = [...list.children].filter((el) => !el.hasAttribute('data-reveal-skip'));
    let frame = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight || 800;
      const start = vh * REVEAL_START;
      const end = vh * REVEAL_END;
      const listTop = list.getBoundingClientRect().top;
      // The sideways reveal is driven by the whole list, with each row a little behind the one
      // before it. A list in a pinned column would otherwise leave its lower rows half faded once
      // the column is pinned, if each row were judged by its own position.
      const listProgress = clamp01((vh * INDEX_START - listTop) / (vh * (INDEX_START - INDEX_END)));
      rows.forEach((row, i) => {
        const progress =
          axis === 'x'
            ? smooth(clamp01(listProgress * (1 + (rows.length - 1) * INDEX_STAGGER) - i * INDEX_STAGGER))
            : smooth(clamp01((start - (listTop + row.offsetTop)) / (start - end)));
        row.style.opacity = String(Number(progress.toFixed(3)));
        // The row's progress (0 to 1) is also published as `--reveal`, so things inside it can
        // follow along, like the code highlights that light up once their card has arrived. It
        // inherits; where nothing sets it, `var(--reveal, 1)` falls back to "fully revealed".
        row.style.setProperty('--reveal', String(Number(progress.toFixed(3))));
        row.style.transform =
          axis === 'x'
            ? `translate3d(${Number((-(1 - progress) * REVEAL_SHIFT_X).toFixed(1))}px, 0, 0)`
            : `translate3d(0, ${Number(((1 - progress) * REVEAL_DISTANCE).toFixed(1))}px, 0)`;
      });
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [listRef, axis]);
}
