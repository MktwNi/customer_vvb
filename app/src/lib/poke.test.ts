import { describe, expect, it } from 'vitest';
import { DUCK, LIMIT, REST, look, poke, still, tick, type Fig } from './poke';

/** The figure over time, a frame every 16 ms, until it stands still (or 4 s). */
function film(f: Fig, to = 0, ms = 4000) {
  const out = [f];
  for (let t = 0; t < ms && !still(f, to); t += 16) out.push((f = tick(f, 16, to)));
  return out;
}
const top = (a: Fig[]) => Math.max(...a.map((f) => f.y)), low = (a: Fig[]) => Math.min(...a.map((f) => f.y));

describe('the picture in the pocket, poked', () => {
  it('jumps up, dips, and comes to rest where it was, within a second and a half', () => {
    const a = film(poke(REST, 0.5));
    expect(top(a)).toBeGreaterThan(12);
    expect(low(a)).toBeLessThan(-2); // a spring, not a slide
    expect(a.length * 16).toBeGreaterThan(500);
    expect(a.length * 16).toBeLessThan(1500);
    expect(still(a[a.length - 1])).toBe(true);
  });
  it('leans away from the finger', () => {
    const lean = (side: number) => film(poke(REST, side)).find((f) => Math.abs(f.r) > 3)!.r;
    expect(lean(0.9)).toBeLessThan(0);
    expect(lean(-0.9)).toBeGreaterThan(0);
  });
  it('poked in the middle again and again, it leans to one side, then to the other', () => {
    const a = poke(REST, 0), b = poke({ ...REST, vr: a.vr }, 0);
    expect(Math.abs(a.vr)).toBeGreaterThan(50);
    expect(Math.sign(b.vr - a.vr)).toBe(-Math.sign(a.vr));
  });
  it('many quick clicks throw it higher, never out of the pocket', () => {
    let f = REST, hi = 0, turn = 0;
    for (let i = 0; i < 40; i++) {
      f = poke(f, i % 3 ? 1 : -1);
      for (let k = 0; k < 5; k++) {
        f = tick(f, 16);
        hi = Math.max(hi, f.y);
        turn = Math.max(turn, Math.abs(f.r));
      }
    }
    expect(hi).toBeGreaterThan(top(film(poke(REST, 1))));
    expect(hi).toBeLessThanOrEqual(LIMIT.up);
    expect(turn).toBeLessThanOrEqual(LIMIT.turn);
  });
  it('hides in the pocket, then pops up over its place', () => {
    const down = film(REST, DUCK);
    expect(down[down.length - 1].y).toBeCloseTo(DUCK, 0);
    const up = film(down[down.length - 1]);
    expect(top(up)).toBeGreaterThan(10);
    expect(still(up[up.length - 1])).toBe(true);
  });
  it('a page that stood still for a while (another tab in front) does not throw it about', () => {
    const f = tick(poke(REST, 1), 60000);
    expect(Math.abs(f.y)).toBeLessThanOrEqual(LIMIT.up);
    expect(Number.isFinite(f.r)).toBe(true);
    expect(still(film(f).pop()!)).toBe(true);
  });
  it('how it looks: stretched while it goes up, itself again at rest', () => {
    expect(look(REST)).toEqual({ '--y': '0', '--r': '0', '--sx': '1', '--sy': '1' });
    const up = look(poke(REST, 0.5));
    expect(+up['--sy']).toBeGreaterThan(1.03);
    expect(+up['--sx']).toBeLessThan(1);
  });
});
