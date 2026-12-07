/**
 * The QR geometry (lib/qrArt.ts): the plain code stays exactly what the staff page drew before, and the poster's code
 * clears room for the GCC mark from data modules only, far inside what error correction Q repairs.
 */
import { encode } from 'uqr';
import { describe, expect, it } from 'vitest';
import { qrArt } from './qrArt';

// a stored run's link at its longest: a 40-character run id, two-digit day, 12-character key, on the UAT site
const LONG = 'https://mktwni.github.io/customer_vvb/uat/#checkin=' + 'r'.repeat(40) + '.12.Ab3_dE5fG7hI';
const SHORT = 'https://mktwni.github.io/customer_vvb/#checkin=r5.1.1h3b494';

describe('qrArt', () => {
  it('plain: the same squares, error correction M and 2-module quiet zone as before', () => {
    const q = encode(SHORT, { ecc: 'M', border: 2 });
    let d = '';
    q.data.forEach((row, y) => row.forEach((on, x) => on && (d += `M${x} ${y}h1v1h-1z`)));
    const a = qrArt(SHORT);
    expect(a.n).toBe(q.size);
    expect(a.d).toBe(d);
    expect(a.hole).toBeNull();
    expect(a.cleared).toBe(0);
  });
  it('the poster: a centred hole that clears data modules only, under 6% of them, even for the longest link', () => {
    for (const t of [SHORT, LONG]) {
      const a = qrArt(t, { ecc: 'Q', quiet: 3, hole: 0.2 });
      const q = encode(t, { ecc: 'Q', border: 0 });
      expect(a.n).toBe(q.size + 6);
      expect(a.hole!.c).toBe(a.n / 2);
      expect(a.cleared).toBeGreaterThan(0);
      expect(a.cleared / a.data).toBeLessThan(0.06); // Q repairs up to 25%
      // every module that is not data (position, timing, alignment, format) is still drawn as encoded
      const drawn = new Set([...a.d.matchAll(/M(\d+) (\d+)/g)].map((m) => `${+m[1] - 3},${+m[2] - 3}`));
      q.types.forEach((row, y) => row.forEach((t2, x) => {
        if (t2 !== 0) expect(drawn.has(`${x},${y}`)).toBe(q.data[y][x]);
      }));
    }
  });
  it('the hole never grows past 22% of the code', () => {
    const a = qrArt(SHORT, { ecc: 'Q', quiet: 3, hole: 0.5 });
    expect(a.hole!.r).toBeCloseTo(((a.n - 6) * 0.22) / 2, 5);
  });
});
