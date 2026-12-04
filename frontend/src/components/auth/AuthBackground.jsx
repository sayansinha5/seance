import loginImage from '../../../assets/seance_login_tech.png';

// Natural size of seance_login_tech.png.
const IMG_W = 1072;
const IMG_H = 808;

// Fade all four edges of the picture into the backdrop. Two linear masks, intersected.
const EDGE_MASK =
  'linear-gradient(to right, transparent 0%, black 12%, black 88%, transparent 100%), ' +
  'linear-gradient(to bottom, transparent 0%, black 12%, black 88%, transparent 100%)';

// The picture is drawn "contained": as large as fits the screen without cropping or stretching,
// always centered. Whatever part of the screen it does not reach shows the backdrop, a moss-green
// to black glow, and a vignette darkens the edges so the two blend. The wrapper has the picture's
// exact aspect ratio, so the edge mask lines up with the picture itself.
const imageBoxStyle = {
  width: `min(100vw, calc(100vh * ${IMG_W} / ${IMG_H}))`,
  aspectRatio: `${IMG_W} / ${IMG_H}`,
  maskImage: EDGE_MASK,
  WebkitMaskImage: EDGE_MASK,
  maskComposite: 'intersect',
  WebkitMaskComposite: 'source-in',
};

const backdropStyle = {
  background: 'radial-gradient(ellipse at center, #22331D 0%, #101A0E 50%, #050705 100%)',
};

const vignetteStyle = {
  background:
    'radial-gradient(ellipse at center, rgba(5, 7, 5, 0) 45%, rgba(5, 7, 5, 0.55) 80%, #050705 100%)',
};

/**
 * Full-screen decorative background for the login and register pages. It is fixed behind the page
 * (-z-10), so the surrounding layout must not paint an opaque background of its own.
 */
export default function AuthBackground() {
  return (
    <div
      aria-hidden="true"
      style={backdropStyle}
      className="pointer-events-none fixed inset-0 -z-10 flex items-center justify-center overflow-hidden"
    >
      <img src={loginImage} alt="" style={imageBoxStyle} className="block h-auto max-w-none" />
      <div className="absolute inset-0 bg-crypt/30" />
      <div style={vignetteStyle} className="absolute inset-0" />
    </div>
  );
}
