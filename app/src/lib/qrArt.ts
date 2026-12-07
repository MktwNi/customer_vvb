import { encode } from 'uqr';

/**
 * A QR code's modules as one SVG path, with a round hole in the middle for the GCC mark when asked (owner, Dec 2569:
 * "ป้ายที่พิมพ์ … สวยงามมากกว่านี้ เช่นทำให้ QR Code เป็นรูปต้นไม้ หรือ GCC"). The modules stay square and the three
 * position marks stay standard: dots, leaves and rounded marks were tried and some readers (OpenCV, jsQR) could not
 * read them, so the look comes from the colour, the mark and the poster around the code. The hole clears data modules
 * only, never a position, timing, alignment or format module, and error correction Q (25%) covers it many times over
 * (qrArt.test.ts). Geometry in module units, the quiet zone included.
 */
export interface QrArt {
  /** Width and height in modules, the quiet zone on every side included. */
  n: number;
  /** Every dark module, as one path. */
  d: string;
  /** The hole for the mark (centre and radius in modules), or null for none. */
  hole: { c: number; r: number } | null;
  /** How many data modules the hole cleared, and how many there are. */
  cleared: number;
  data: number;
}

/**
 * `text` as a QR: error correction `ecc`, `quiet` modules of quiet zone, and `hole` the mark's diameter as a share of the
 * code's width (0 = none, at most 0.22). A data module is cleared when its centre is within half a module of the mark's
 * disc, so no module touches it.
 */
export function qrArt(text: string, { ecc = 'M', quiet = 2, hole = 0 }: { ecc?: 'M' | 'Q' | 'H'; quiet?: number; hole?: number } = {}): QrArt {
  const q = encode(text, { ecc, border: 0 });
  const s = q.size, n = s + 2 * quiet, c = n / 2;
  const r = (s * Math.min(Math.max(hole, 0), 0.22)) / 2;
  let d = '', cleared = 0, data = 0;
  q.data.forEach((row, y) =>
    row.forEach((on, x) => {
      const t = q.types[y][x];
      if (t === 0) data++;
      const X = x + quiet, Y = y + quiet;
      if (t === 0 && r > 0 && Math.hypot(X + 0.5 - c, Y + 0.5 - c) < r + 0.5) {
        cleared++;
        return;
      }
      if (on) d += `M${X} ${Y}h1v1h-1z`;
    }),
  );
  return { n, d, hole: r > 0 ? { c, r } : null, cleared, data };
}
