/**
 * The picture an account chooses for itself (components/PhotoDialog.tsx): kept in this browser only (engine.ts photos),
 * never in the team's sheet. A photo is shown as a print, a square; a person cut out of their background (a see-through
 * PNG) stands in the pocket of the card (components/PocketAva.tsx). Here: which of the two a file is, and the part of it
 * that shows.
 */
export interface Photo {
  /** the square picture, as a data: address */
  d: string;
  /** a person without their background */
  cut: boolean;
}

export interface Box { x: number; y: number; w: number; h: number }
/** How the picture sits in its frame: `z` times larger than at first; `x`, `y` where (each frame reads them its own way). */
export interface Fit { z: number; x: number; y: number }
interface Frame { x: number; y: number }
/** A photo fills its square: x, y = where in the room left over (0 = left, top … 1). Faces are near the top of a tall photo. */
export const PRINT: Frame = { x: 0.5, y: 0.2 };
/** A cut-out person takes `tall` of the card's height at first, or `wide` of its width, their feet on its floor; x, y = moved
 *  from there, in cards, before they are made larger. */
export const STAND: Frame & { tall: number; wide: number } = { x: 0, y: 0, tall: 0.84, wide: 0.96 };
export const frameOf = (cut: boolean): Frame => (cut ? STAND : PRINT);
export const start = (f: Frame): Fit => ({ z: 1, x: f.x, y: f.y });
export const ZOOM = { min: 1, max: 3 } as const;
/** What stays where it is while the picture grows, in parts of the frame. A photo: the middle of what shows over the pocket;
 *  a cut-out person: the rim of the pocket, so they grow up into the card and not down into the pocket. */
export const EYE = { x: 0.5, y: 0.4 } as const;
export const RIM = 0.645;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** The side of the square part that shows, `z` times larger than at first. */
const side = (src: Box, f: Frame, z: number) => (f === STAND ? Math.max(src.h / STAND.tall, src.w / STAND.wide) : Math.min(src.w, src.h)) / z;

/** How far a cut-out person may be put, in cards. Up: the whole head stays in the card, a hair of air over it, and the feet are
 *  never above the floor (a jump would bare them). Down: the top of the head still looks out of the pocket. Aside: some of
 *  them, or for a wide one any part, may be in the middle. */
const ROOM = { hair: 0.03, low: 0.56, aside: 0.4 };
/** The middle of a cut-out person across, and the top of their head, in cards of side `s`: as near to these as there is room. */
const within = (src: Box, s: number, mid: number, top: number) => {
  const aside = Math.max(ROOM.aside, src.w / s / 2);
  return { mid: clamp(mid, 0.5 - aside, 0.5 + aside), top: clamp(top, Math.max(ROOM.hair, 1 - src.h / s), ROOM.low) };
};
/** The top of the head at first: as much of the card as is left over them. */
const over = (src: Box) => 1 - src.h / side(src, STAND, 1);

/** The square part of the picture that fills the frame, in its own pixels (`src`: the whole photo, or the person in it). */
export function cropOf(src: Box, f: Frame, fit: Fit): Box {
  const s = side(src, f, fit.z);
  if (f !== STAND) return { x: src.x + fit.x * (src.w - s), y: src.y + fit.y * (src.h - s), w: s, h: s };
  const at = within(src, s, 0.5 + fit.x * fit.z, RIM - (RIM - over(src) - fit.y) * fit.z);
  return { x: src.x + src.w / 2 - at.mid * s, y: src.y - at.top * s, w: s, h: s };
}
/** Where the picture sits so that the square part of side `s` starts at x, y; it stops at its edges. `was`: kept where there
 *  is no room to move. */
function fitOf(src: Box, f: Frame, z: number, x: number, y: number, was: Fit): Fit {
  const s = side(src, f, z);
  if (f === STAND) {
    const at = within(src, s, (src.x + src.w / 2 - x) / s, (src.y - y) / s);
    return { z, x: (at.mid - 0.5) / z, y: RIM - over(src) - (RIM - at.top) / z };
  }
  const to = (v: number, room: number, had: number) => (room > 0 ? clamp(v / room, 0, 1) : had);
  return { z, x: to(x - src.x, src.w - s, was.x), y: to(y - src.y, src.h - s, was.y) };
}
/** The picture pulled by dx, dy pixels in a frame `px` wide on the screen; it stops at its edges. */
export function moved(src: Box, f: Frame, fit: Fit, dx: number, dy: number, px: number): Fit {
  const c = cropOf(src, f, fit), k = c.w / px;
  return fitOf(src, f, fit.z, c.x - dx * k, c.y - dy * k, fit);
}
/** The picture made `z` times as large as at first. */
export function zoomed(src: Box, f: Frame, fit: Fit, z: number): Fit {
  if (f === STAND) return { ...fit, z };
  const c = cropOf(src, f, fit), s = side(src, f, z);
  return fitOf(src, f, z, c.x + EYE.x * (c.w - s), c.y + EYE.y * (c.h - s), fit);
}
/** The whole picture laid under its frame so that the part `c` fills it: a CSS place, in % of the frame. */
export const laid = (whole: Box, c: Box) => {
  const pc = (v: number) => `${+((v / c.w) * 100).toFixed(3)}%`;
  return { left: pc(whole.x - c.x), top: pc(whole.y - c.y), width: pc(whole.w), height: pc(whole.h) };
};

/** Pixels as faint as this are not the person (soft shadows, the last trace of a background). */
const FAINT = 24;
/** The part of a see-through picture where there is something, without the empty margin around it; null: there is nothing. */
function bodyBox(px: Uint8ClampedArray, w: number, h: number): Box | null {
  let l = w, t = h, r = -1, b = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (px[(y * w + x) * 4 + 3] >= FAINT) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
  return r < 0 ? null : { x: l, y: t, w: r - l + 1, h: b - t + 1 };
}
/**
 * What a picture is, by its pixels (`px`: RGBA), and the part of it that counts. A photo: all of it. A person without their
 * background (a good part of the picture is see-through; rounded corners are not): where they are in it. Something wide and
 * low, such as a logo, would be gone in the pocket: a print then, whole, on a square of white. Null: nothing to see in it.
 */
export function kindOf(px: Uint8ClampedArray, w: number, h: number): { cut: boolean; body: Box } | null {
  let clear = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] < FAINT) clear++;
  if (clear <= w * h * 0.08) return { cut: false, body: { x: 0, y: 0, w, h } };
  const b = bodyBox(px, w, h);
  if (!b) return null;
  if (over(b) <= 0.5) return { cut: true, body: b };
  const m = b.w * 1.1;
  return { cut: false, body: { x: b.x + (b.w - m) / 2, y: b.y + (b.h - m) / 2, w: m, h: m } };
}
