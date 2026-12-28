/** Which option of a Select's list a key lands on, when some of them cannot be picked (a hint at the end, a group's note). */
import { describe, expect, it } from 'vitest';
import { optAt, type SelOpt } from './Select';

/** One option per letter: "o" can be picked, "-" cannot. */
const list = (s: string): SelOpt[] => [...s].map((c, i) => ({ v: String(i), label: `ตัวเลือก ${i}`, disabled: c === '-' }));

describe('where a key lands', () => {
  it('on the option asked for, the first or the last when it is past them', () => {
    expect([optAt(list('ooo'), 1, 1), optAt(list('ooo'), 8, 1), optAt(list('ooo'), -8, -1)]).toEqual([1, 2, 0]);
  });
  it('goes on past what cannot be picked, the way the key goes', () => {
    expect([optAt(list('o--oo'), 1, 1), optAt(list('oo--o'), 3, -1), optAt(list('-oo'), 0, 1), optAt(list('oo-'), 2, -1)]).toEqual([3, 1, 1, 1]);
  });
  it('nothing more that way: the nearest one before it (Page Down onto a hint at the end, Page Up onto one at the top)', () => {
    expect([optAt(list('oo-'), 8, 1), optAt(list('-oo'), -8, -1)]).toEqual([1, 1]);
    // the arrow at the last one that can be picked stays on it
    expect(optAt(list('oo-'), 2, 1)).toBe(1);
  });
  it('nothing to pick at all: nowhere', () => {
    expect([optAt(list('--'), 0, 1), optAt([], 0, 1)]).toEqual([-1, -1]);
  });
});
