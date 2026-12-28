/**
 * The picture in the pocket (components/PocketAva.tsx) answers the mouse like a toy on a spring (owner, 28 Dec 2569:
 * "รูปโปรไฟล์แบบขยับได้ตอนเอาเม้าคลิกๆก้เท่น่ะ"): each click throws it up and to the side away from the finger, and it
 * swings back to its place; clicks close together add up. Here is the spring alone, without the page.
 */
export interface Fig {
  /** how far up out of its place, in % of the card (below 0: down in the pocket), and how fast (% a second) */
  y: number; vy: number;
  /** how far it leans (degrees, clockwise), and how fast */
  r: number; vr: number;
}
export const REST: Fig = { y: 0, vy: 0, r: 0, vr: 0 };
/** Its place while it hides: all of it behind the front of the pocket. */
export const DUCK = -64;
/** Its place while the mouse is over it: it looks up a little. */
export const PEEK = 4;
/** Never so high or so far over that its lower edge comes out of the pocket. */
export const LIMIT = { up: 22, down: 70, turn: 16 } as const;

const UP = { k: 150, c: 7.5, kick: 300, most: 430 };
const TURN = { k: 120, c: 5.4, kick: 170, most: 260 };
const clamp = (v: number, m: number) => Math.min(m, Math.max(-m, v));

/** A click at `side` of the card: -1 its left edge … 1 its right; near the middle it leans the other way than before. */
export function poke(f: Fig, side: number): Fig {
  const lean = Math.abs(side) > 0.25 ? -Math.sign(side) * (0.55 + 0.45 * Math.min(1, Math.abs(side))) : f.vr + f.r > 0 ? -0.75 : 0.75;
  return { ...f, vy: clamp(f.vy + UP.kick, UP.most), vr: clamp(f.vr + lean * TURN.kick, TURN.most) };
}

/** The figure `ms` later, drawn to its place `to` (0, or DUCK). A long pause of the page counts as a short one. */
export function tick(f: Fig, ms: number, to = 0): Fig {
  let { y, vy, r, vr } = f;
  const h = 0.004; // small steps: the same swing at 60, 120 or 20 frames a second
  for (let left = Math.min(ms, 64) / 1000; left > 1e-6; left -= h) {
    const dt = Math.min(h, left);
    vy += (-UP.k * (y - to) - UP.c * vy) * dt;
    vr += (-TURN.k * r - TURN.c * vr) * dt;
    y += vy * dt;
    r += vr * dt;
    if (y > LIMIT.up) (y = LIMIT.up), (vy = Math.min(vy, 0));
    if (y < -LIMIT.down) (y = -LIMIT.down), (vy = Math.max(vy, 0));
    if (Math.abs(r) > LIMIT.turn) (r = clamp(r, LIMIT.turn)), (vr = 0);
  }
  return { y, vy, r, vr };
}
export const still = (f: Fig, to = 0) => Math.abs(f.y - to) < 0.2 && Math.abs(f.vy) < 3 && Math.abs(f.r) < 0.15 && Math.abs(f.vr) < 3;

/** The figure as the card's own properties (welcome.css .pk-fig): a little longer the faster it goes up. */
export function look(f: Fig) {
  const s = clamp(f.vy / UP.kick, 1), n = (v: number) => String(+v.toFixed(3));
  return { '--y': n(f.y), '--r': n(f.r), '--sx': n(1 - s * 0.045), '--sy': n(1 + s * 0.06) };
}
