import { describe, expect, it } from 'vitest';
import { puller, type Ptr } from './pull';

const ev = (x: number, y: number, o: Partial<Ptr> = {}): Ptr => ({ pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y, ...o });
const none = { button: -1, buttons: 0 };

describe('one finger or the mouse pulling the picture', () => {
  it('says how far it went since the last time, while it is held down', () => {
    const p = puller();
    expect(p.move(ev(5, 5))).toBe(null); // not pressed yet
    p.down(ev(10, 10));
    expect(p.move(ev(13, 12))).toEqual({ dx: 3, dy: 2 });
    expect(p.move(ev(20, 10))).toEqual({ dx: 7, dy: -2 });
    p.up(ev(20, 10, none));
    expect(p.move(ev(40, 40, none))).toBe(null);
  });
  it('a click that shook a little is still a click; further than that it is a pull until the next press', () => {
    const p = puller();
    p.down(ev(10, 10));
    p.move(ev(12, 11));
    expect(p.pulled).toBe(false);
    p.move(ev(15, 11));
    expect(p.pulled).toBe(true);
    p.up(ev(15, 11, none));
    expect(p.pulled).toBe(true); // the click that follows the pull is not for the picture
    p.down(ev(15, 11));
    expect(p.pulled).toBe(false);
  });
  it('let go outside, where nobody heard it: the picture does not follow the mouse when it comes back', () => {
    const p = puller();
    p.down(ev(10, 10));
    p.move(ev(8, 10));
    expect(p.move(ev(60, 40, none))).toBe(null);
    expect(p.move(ev(70, 40, none))).toBe(null);
    expect(p.pulled).toBe(false);
  });
  it('a second finger is not heard: the picture stays with the first', () => {
    const p = puller(), two = { pointerId: 2, isPrimary: false };
    p.down(ev(10, 10));
    p.down(ev(200, 90, two));
    expect(p.move(ev(210, 90, two))).toBe(null);
    p.up(ev(210, 90, { ...two, ...none }));
    expect(p.move(ev(12, 10))).toEqual({ dx: 2, dy: 0 });
  });
  it('a finger whose end got lost does not hold up the next one', () => {
    const p = puller();
    p.down(ev(10, 10, { pointerId: 5 }));
    p.down(ev(50, 50, { pointerId: 6 }));
    expect(p.move(ev(51, 50, { pointerId: 6 }))).toEqual({ dx: 1, dy: 0 });
  });
  it('only the main button pulls, and only when there is something to pull', () => {
    const p = puller();
    p.down(ev(10, 10, { button: 2, buttons: 2 }));
    expect(p.move(ev(30, 10, { buttons: 2 }))).toBe(null);
    p.down(ev(10, 10), false);
    expect(p.move(ev(30, 10))).toBe(null);
  });
});
