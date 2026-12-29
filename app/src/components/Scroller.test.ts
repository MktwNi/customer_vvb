/** A box that scrolls, low in a low window (components/Scroller.tsx): a turn of the wheel over it moves the page first, until all
 *  of the box is in sight, then its own rows. */
import { describe, expect, it } from 'vitest';
import { pageTurn, wheelBy } from './Scroller';

describe('a turn of the wheel over a box that stands partly under the end of the window', () => {
  it('down: the page goes, as far as it can', () => {
    expect(pageTurn(100, 180, 260)).toBe(100);
    expect(pageTurn(100, 180, 40)).toBe(40);
  });
  it('no further than brings the end of the box in sight, a whole pixel at the least', () => {
    expect(pageTurn(100, 30, 260)).toBe(30);
    expect(pageTurn(800, 180.4, 900)).toBe(181);
  });
  it('is the box’s own once all of it is in sight, or the page is at its end', () => {
    expect(pageTurn(100, 0, 60)).toBe(0);
    expect(pageTurn(100, -20, 60)).toBe(0);
    expect(pageTurn(100, 180, 0)).toBe(0);
  });
  it('up: always the box’s own (the browser hands it on to the page when the box is at its top)', () => {
    expect(pageTurn(-100, 180, 260)).toBe(0);
  });
});

describe('how far a wheel turns', () => {
  it('in pixels, in lines of the text, or by whole pages, as it is set to', () => {
    expect([0, 1, 2].map((deltaMode) => wheelBy({ deltaMode, deltaY: 3 }, 700))).toEqual([3, 60, 2100]);
    expect(wheelBy({ deltaMode: 2, deltaY: -1 }, 700)).toBe(-700);
  });
});
