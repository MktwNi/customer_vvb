import { useMemo } from 'react';
import mark from '../assets/gcc-mark.png';
import { qrArt, type QrArt } from '../lib/qrArt';

/** The poster's QR colour: GCC's deep green, dark enough for every reader (lib/qrArt.ts). */
export const QR_GREEN = '#1E5E3A';

/** The door poster's QR (tabs/EvPoster.tsx): error correction Q for the GCC mark's hole, a 3-module quiet zone. */
export const markQr = (text: string) => qrArt(text, { ecc: 'Q', quiet: 3, hole: 0.2 });

/** A QR's insides in its own module units (0 0 a.n a.n): white ground, the modules, and the GCC mark when it has a hole. */
export function QrBody({ a, fill = '#14151F' }: { a: QrArt; fill?: string }) {
  const h = a.hole;
  return (
    <>
      <rect width={a.n} height={a.n} fill="#fff" />
      <path d={a.d} fill={fill} shapeRendering="crispEdges" />
      {h && (
        <>
          <circle cx={h.c} cy={h.c} r={h.r} fill="#fff" />
          <image href={mark} x={h.c - h.r * 0.9} y={h.c - h.r * 0.9} width={h.r * 1.8} height={h.r * 1.8} />
        </>
      )}
    </>
  );
}

/**
 * A QR code as an SVG (uqr encodes it here: no image service, nothing sent anywhere). Error correction M, so a printed
 * stand still scans when a little of it is worn or covered; a 2-module quiet zone, drawn white, so it scans on any
 * background. `size` is its width in CSS pixels; it scales cleanly at any size (one path, crisp edges).
 */
export function QrCode({ text, size = 220, label, className }: { text: string; size?: number; label: string; className?: string }) {
  const a = useMemo(() => qrArt(text), [text]);
  return (
    <svg className={className} width={size} height={size} viewBox={`0 0 ${a.n} ${a.n}`} role="img" aria-label={label}>
      <QrBody a={a} />
    </svg>
  );
}
