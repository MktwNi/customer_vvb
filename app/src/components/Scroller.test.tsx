/** The box of a list that scrolls: what is said of it to the css, and who can get into it. No DOM here: the sums alone. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Scroller, barOf } from './Scroller';

describe('the bar a box that scrolls draws for a touch screen', () => {
  it('as long as what is in sight of the list, and as far down as that', () => {
    expect(barOf(0, 400, 100)).toEqual({ long: true, past: false, more: true, len: 25, at: 0 });
    expect(barOf(150, 400, 100)).toEqual({ long: true, past: true, more: true, len: 25, at: 37.5 });
    expect(barOf(300, 400, 100)).toEqual({ long: true, past: true, more: false, len: 25, at: 75 });
  });
  it('nothing to scroll to, also by a hair: the whole of it', () => {
    expect(barOf(0, 100, 100)).toEqual({ long: false, past: false, more: false, len: 100, at: 0 });
    expect(barOf(0.5, 100.8, 100)).toMatchObject({ long: false, past: false, more: false });
  });
  it('in a card still closed there is no height to divide by', () => {
    expect(barOf(0, 0, 0)).toEqual({ long: false, past: false, more: false, len: 100, at: 0 });
  });
  it('pulled past either end by a finger, it stays inside its track', () => {
    expect(barOf(-60, 400, 100)).toMatchObject({ past: false, at: 0 });
    expect(barOf(360, 400, 100)).toMatchObject({ more: false, at: 75 });
  });
});

describe('a list with nothing in it to press', () => {
  it('is reached and scrolled by the keyboard all the same: the box itself takes the focus, by the name of the list, which keeps it too', () => {
    expect(renderToStaticMarkup(<Scroller cls="x" still role="list" aria-label="งาน">a</Scroller>)).toBe('<div class="scr x"><div class="scr-x" tabindex="0" role="group" aria-label="งาน"><div role="list" aria-label="งาน">a</div></div><i class="scr-bar" aria-hidden="true"></i></div>');
    // (without a role of its own the inside is a mere wrapper: a name there says nothing to anybody)
    expect(renderToStaticMarkup(<Scroller cls="x" still aria-label="งาน">a</Scroller>)).toBe('<div class="scr x"><div class="scr-x" tabindex="0" role="group" aria-label="งาน"><div>a</div></div><i class="scr-bar" aria-hidden="true"></i></div>');
    expect(renderToStaticMarkup(<Scroller cls="x" role="list" aria-label="งาน">a</Scroller>)).toBe('<div class="scr x"><div class="scr-x"><div role="list" aria-label="งาน">a</div></div><i class="scr-bar" aria-hidden="true"></i></div>');
  });
});
