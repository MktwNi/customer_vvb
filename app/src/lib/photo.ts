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
/** A cut-out person takes `tall` of the card's height at first, or `wide` of its width; x, y = moved by so much of the card. */
export const STAND: Frame & { tall: number; wide: number } = { x: 0, y: 0, tall: 0.84, wide: 0.96 };
export const frameOf = (cut: boolean): Frame => (cut ? STAND : PRINT);
export const start = (f: Frame): Fit => ({ z: 1, x: f.x, y: f.y });
export const ZOOM = { min: 1, max: 3 } as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** How far a cut-out may be moved, in cards: most of it stays in sight. */
const ROAM = { x: 0.4, up: 0.25, down: 0.4 };

/** The square part of the picture that fills the frame, in its own pixels (`src`: the whole photo, or the person in it). */
export function cropOf(src: Box, f: Frame, fit: Fit): Box {
  if (f === STAND) {
    const s = Math.max(src.h / STAND.tall, src.w / STAND.wide) / fit.z;
    // some air over the head, but the feet never above the floor of the card
    const y = Math.min(src.y - (1 - STAND.tall) * s, src.y + src.h - s);
    return { x: src.x + src.w / 2 - s / 2 - fit.x * s, y: y - fit.y * s, w: s, h: s };
  }
  const s = Math.min(src.w, src.h) / fit.z;
  return { x: src.x + fit.x * (src.w - s), y: src.y + fit.y * (src.h - s), w: s, h: s };
}
/** The picture pulled by dx, dy pixels in a frame `px` wide on the screen; it stops at its edges. */
export function moved(src: Box, f: Frame, fit: Fit, dx: number, dy: number, px: number): Fit {
  if (f === STAND) return { ...fit, x: clamp(fit.x + dx / px, -ROAM.x, ROAM.x), y: clamp(fit.y + dy / px, -ROAM.up, ROAM.down) };
  const c = cropOf(src, f, fit), k = c.w / px;
  const at = (v: number, room: number, was: number) => (room > 0 ? clamp(v / room, 0, 1) : was);
  return { ...fit, x: at(c.x - src.x - dx * k, src.w - c.w, fit.x), y: at(c.y - src.y - dy * k, src.h - c.h, fit.y) };
}
/** The whole picture laid under its frame so that the part `c` fills it: a CSS place, in % of the frame. */
export const laid = (whole: Box, c: Box) => {
  const pc = (v: number) => `${+((v / c.w) * 100).toFixed(3)}%`;
  return { left: pc(whole.x - c.x), top: pc(whole.y - c.y), width: pc(whole.w), height: pc(whole.h) };
};

/** Pixels as faint as this are not the person (soft shadows, the last trace of a background). */
const FAINT = 24;
/** A person without their background: a good part of the picture is see-through (`px`: RGBA). Rounded corners are not. */
export function seeThrough(px: Uint8ClampedArray, w: number, h: number) {
  let n = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] < FAINT) n++;
  return n > w * h * 0.08;
}
/** Where the person is in a cut-out picture, without the empty margin around them. */
export function bodyBox(px: Uint8ClampedArray, w: number, h: number): Box {
  let l = w, t = h, r = -1, b = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (px[(y * w + x) * 4 + 3] >= FAINT) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
  return r < 0 ? { x: 0, y: 0, w, h } : { x: l, y: t, w: r - l + 1, h: b - t + 1 };
}
