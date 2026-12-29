import { describe, expect, it } from 'vitest';
import type { CashLine, CashSum, Deal } from './sales';
import { figEm, gotLine, gotShare, planMonths, undatedJobs } from './cashCards';

const TODAY = '2026-12-29';
const months = (m: Record<number, Partial<CashSum>>): CashSum[] => Array.from({ length: 12 }, (_, i) => ({ got: 0, late: 0, wait: 0, n: 0, ...m[i] }));
/** An amount still to come, without a date yet. */
const owe = (amt: number, id: string): CashLine => ({ date: '', amt, kind: 'owed', status: 'wait', deal: { id } as Deal }) as CashLine;

describe('the line of the big card: what has come in, month by month', () => {
  it('runs to the month today is in and stops there; what is only planned is not in it', () => {
    expect(gotLine(months({ 0: { got: 100 }, 2: { got: 50, late: 30 }, 4: { wait: 70 } }), '2570', '2027-04-10')).toEqual([100, 0, 50, 0]);
  });
  it('a year that is over: all twelve', () => {
    expect(gotLine(months({ 11: { got: 9 } }), '2568', TODAY)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9]);
  });
  it('a year that has not begun has none, but for money that came in for it all the same', () => {
    expect(gotLine(months({ 1: { wait: 500 } }), '2570', TODAY)).toEqual([]);
    expect(gotLine(months({ 1: { got: 20, wait: 500 } }), '2570', TODAY)).toEqual([0, 20]);
  });
  it('nothing in so far this year: no line on the floor', () => {
    expect(gotLine(months({ 11: { wait: 5 } }), '2569', TODAY)).toEqual([]);
  });
});

describe('the line of the card แผนรับเงิน: when the rest of the year’s money is due', () => {
  const said = (m: Record<number, Partial<CashSum>>) => planMonths(months(m), '2570').map((x) => `${x.label || '_'} ${x.amt}${x.late ? ` late ${x.late}` : ''}`);
  it('from the month before the first of it to the one after the last, in their places; what has come in left out, a name under those with money to come', () => {
    expect(said({ 1: { got: 900 }, 2: { got: 900, wait: 5 }, 3: { got: 40 }, 6: { late: 300, wait: 100 } })).toEqual(['_ 0', 'มี.ค. 5', '_ 0', '_ 0', '_ 0', 'ก.ค. 400 late 300', '_ 0']);
    expect(planMonths(months({ 0: { wait: 5 }, 11: { wait: 5 } }), '2570')).toHaveLength(12);
    expect(planMonths(months({ 0: { wait: 5 } }), '2570')[0].name).toBe('มกราคม 2570');
  });
  it('never fewer than five months, so that one alone is no wall; none of another year', () => {
    const at = (i: number) => planMonths(months({ [i]: { wait: 5 } }), '2570').map((x) => x.name.split(' ')[0]);
    expect(at(3)).toEqual(['กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน']);
    expect(at(11)).toEqual(['สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']);
    expect(at(0)).toEqual(['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม']);
  });
  it('of four quarters it is the four', () => {
    expect(planMonths([0, 0, 5, 0].map((wait) => ({ got: 0, late: 0, wait, n: 1 })), '2570').map((x) => x.amt)).toEqual([0, 0, 5, 0]);
  });
  it('money in too many of them for all the names: one every third, and the last', () => {
    const full = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i, { wait: i + 1 }]));
    expect(planMonths(months(full), '2570').map((x) => x.label).join(' ')).toBe('ม.ค.   เม.ย.   ก.ค.   ต.ค.  ธ.ค.');
  });
  it('a name right after another one is marked: it goes where there is little room', () => {
    expect(planMonths(months({ 0: { wait: 1 }, 1: { wait: 1 }, 2: { wait: 1 }, 4: { wait: 1 } }), '2570').filter((x) => x.label).map((x) => x.label + (x.close ? ' close' : ''))).toEqual(['ม.ค.', 'ก.พ. close', 'มี.ค.', 'พ.ค.']);
  });
  it('nothing to come: nothing to draw', () => {
    expect(planMonths(months({ 3: { got: 7 } }), '2570')).toEqual([]);
  });
});

describe('whose money has no date yet (the card ยังไม่กำหนดวันรับ)', () => {
  it('a job once, its amounts added up, the most money first', () => {
    const jobs = undatedJobs([owe(10, 'a'), owe(500, 'b'), owe(45, 'a')]);
    expect(jobs.map((j) => [j.line.deal.id, j.amt])).toEqual([['b', 500], ['a', 55]]);
  });
});

describe('how much of the year has come in', () => {
  it('in whole percent, and never all or nothing of it while that is not so', () => {
    expect(gotShare(98.5, 100)).toBe(99);
    expect(gotShare(999, 1000)).toBe(99);
    expect(gotShare(1, 1000)).toBe(1);
    expect([gotShare(0, 50), gotShare(50, 50), gotShare(0, 0)]).toEqual([0, 100, 0]);
  });
});

describe('the room a figure takes, in its own size', () => {
  it('a digit 0.6, a comma 0.29', () => {
    expect(figEm('1,234,567')).toBeCloseTo(4.78, 5);
    expect(figEm('12,345,678')).toBeCloseTo(5.38, 5);
  });
  it('a short one takes as much as a long one: "0" is not fitted larger than a sum is', () => {
    expect([figEm('0'), figEm('9,000'), figEm('999,999')]).toEqual([4.6, 4.6, 4.6]);
  });
});
