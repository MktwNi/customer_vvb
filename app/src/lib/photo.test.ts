import { describe, expect, it } from 'vitest';
import { PRINT, STAND, bodyBox, cropOf, frameOf, moved, seeThrough, start, type Fit, laid } from './photo';

/** A picture of w × h pixels, see-through but for the box given. */
function alpha(w: number, h: number, box: [number, number, number, number]) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) a[(y * w + x) * 4 + 3] = 255;
  return a;
}

describe('which kind of picture it is', () => {
  it('a photo fills its frame; a person cut out of the background is told by the see-through part around them', () => {
    expect(seeThrough(alpha(40, 40, [0, 0, 40, 40]), 40, 40)).toBe(false);
    expect(seeThrough(alpha(40, 40, [10, 8, 30, 40]), 40, 40)).toBe(true);
    // rounded corners of a screenshot are not a cut-out
    const r = alpha(40, 40, [0, 0, 40, 40]);
    for (const i of [0, 39, 39 * 40, 39 * 40 + 39]) r[i * 4 + 3] = 0;
    expect(seeThrough(r, 40, 40)).toBe(false);
  });
  it('where the person is in a cut-out, without the empty margin', () => {
    expect(bodyBox(alpha(40, 50, [10, 8, 30, 50]), 40, 50)).toEqual({ x: 10, y: 8, w: 20, h: 42 });
    expect(bodyBox(alpha(40, 50, [0, 0, 0, 0]), 40, 50)).toEqual({ x: 0, y: 0, w: 40, h: 50 }); // nothing in it: all of it
  });
});

describe('the part of a photo that shows', () => {
  const whole = (w: number, h: number) => ({ x: 0, y: 0, w, h });
  const inside = (c: { x: number; y: number; w: number; h: number }, w: number, h: number) => {
    expect(c.x).toBeGreaterThanOrEqual(-0.001);
    expect(c.y).toBeGreaterThanOrEqual(-0.001);
    expect(c.x + c.w).toBeLessThanOrEqual(w + 0.001);
    expect(c.y + c.h).toBeLessThanOrEqual(h + 0.001);
  };

  it('at first: the frame full, the middle across, towards the top (where the face is) in a tall one', () => {
    const wide = cropOf(whole(1600, 900), PRINT, start(PRINT));
    expect(wide).toEqual({ x: 350, y: 0, w: 900, h: 900 });
    const tall = cropOf(whole(900, 1600), PRINT, start(PRINT));
    expect([tall.x, tall.w, tall.h]).toEqual([0, 900, 900]);
    expect(tall.y).toBeGreaterThan(0);
    expect(tall.y).toBeLessThan(350); // above the middle
  });
  it('closer: a smaller part of it; never past its edges, however far it is pulled', () => {
    const f0 = start(PRINT);
    const near = cropOf(whole(1000, 1000), PRINT, { ...f0, z: 2 });
    expect([near.w, near.h]).toEqual([500, 500]);
    for (const z of [1, 1.7, 3]) for (const d of [-5000, 5000]) inside(cropOf(whole(1600, 900), PRINT, moved(whole(1600, 900), PRINT, { ...f0, z }, d, d, 200)), 1600, 900);
  });
  it('pulled by the finger, the picture goes with it: 1 px on the screen is 1 px of the picture there', () => {
    const f = { ...start(PRINT), z: 2 }, src = whole(1000, 1000);
    const a = cropOf(src, PRINT, f), b = cropOf(src, PRINT, moved(src, PRINT, f, 30, -20, 200));
    // the frame is 200 px wide and shows 500 px of the picture: 30 px there are 75 px here
    expect(b.x - a.x).toBeCloseTo(-75, 5);
    expect(b.y - a.y).toBeCloseTo(50, 5);
  });
  it('pulling back from an edge answers at once, not after the way it was pulled too far', () => {
    const src = whole(1000, 1000), f = { ...start(PRINT), z: 2 };
    const far = moved(src, PRINT, f, 9000, 0, 200);
    expect(cropOf(src, PRINT, far).x).toBeCloseTo(0, 5);
    expect(cropOf(src, PRINT, moved(src, PRINT, far, -10, 0, 200)).x).toBeCloseTo(25, 5);
  });
  it('a cut-out person stands on the floor of the card, whole and in the middle, whatever margin was around them', () => {
    const body = { x: 300, y: 100, w: 400, h: 800 };
    const c = cropOf(body, STAND, start(STAND));
    expect(c.w).toBeCloseTo(c.h, 5); // the card is square
    expect(c.y + c.h).toBeCloseTo(900, 5); // feet on the floor
    expect(c.x + c.w / 2).toBeCloseTo(500, 5); // in the middle
    expect(800 / c.h).toBeCloseTo(STAND.tall, 5); // some air over the head
    // a wide one (arms out) fits across too
    const w = cropOf({ x: 0, y: 0, w: 900, h: 500 }, STAND, start(STAND));
    expect(900 / w.w).toBeLessThanOrEqual(1);
  });
  it('a cut-out can be made larger and moved, and does not leave the card', () => {
    const body = { x: 0, y: 0, w: 400, h: 800 };
    const at = (f: Fit) => cropOf(body, STAND, f);
    expect(at({ ...start(STAND), z: 2 }).h).toBeCloseTo(at(start(STAND)).h / 2, 5);
    const gone = at(moved(body, STAND, start(STAND), 9000, -9000, 200));
    // still a good part of them in it
    expect(gone.x).toBeLessThan(400);
    expect(gone.x + gone.w).toBeGreaterThan(0);
    expect(gone.y).toBeLessThan(800);
    expect(gone.y + gone.h).toBeGreaterThan(400);
  });
  it('the frame of each kind', () => {
    expect(frameOf(true)).toBe(STAND);
    expect(frameOf(false)).toBe(PRINT);
  });
});

describe('the picture laid under its frame while it is being chosen', () => {
  it('the part that fills the frame is the part that will be saved', () => {
    const pic = { x: 0, y: 0, w: 1000, h: 1500 };
    // the frame shows the square from 100, 200 on, 500 wide: the whole picture is twice, three times as large as it
    expect(laid(pic, { x: 100, y: 200, w: 500, h: 500 })).toEqual({ left: '-20%', top: '-40%', width: '200%', height: '300%' });
  });
  it('a cut-out person may have room around them', () => {
    expect(laid({ x: 0, y: 0, w: 400, h: 400 }, { x: -50, y: -100, w: 500, h: 500 })).toEqual({ left: '10%', top: '20%', width: '80%', height: '80%' });
  });
});
