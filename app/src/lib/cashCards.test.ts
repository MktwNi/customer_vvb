import { describe, expect, it } from 'vitest';
import type { CashLine, CashSum, Deal } from './sales';
import { dueBars, figEm, gotShare, owedAround, runningGot, undatedJobs } from './cashCards';

const TODAY = '2026-12-29';
const months = (m: Record<number, Partial<CashSum>>): CashSum[] => Array.from({ length: 12 }, (_, i) => ({ got: 0, late: 0, wait: 0, n: 0, ...m[i] }));
/** An amount still to come, due on `date` ('' no date yet). */
const owe = (date: string, amt: number, id = 'a'): CashLine => ({ date, amt, kind: 'owed', status: date && date < TODAY ? 'late' : 'wait', deal: { id } as Deal }) as CashLine;
const said = (bars: ReturnType<typeof dueBars>) => bars.map((b) => `${b.label || '_'} ${b.amt}${b.late ? ` late ${b.late}` : ''}`);

describe('received so far, month by month (the card รับแล้ว)', () => {
  it('adds up to the month today is in, and stops there', () => {
    const Y = months({ 0: { got: 100 }, 2: { got: 50 }, 4: { got: 0, wait: 70 } });
    expect(runningGot(Y, '2570', '2027-04-10')).toEqual([100, 100, 150, 150]);
  });
  it('a year that is over: all twelve', () => {
    expect(runningGot(months({ 11: { got: 9 } }), '2568', TODAY)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9]);
  });
  it('a year that has not begun: nothing yet', () => {
    expect(runningGot(months({ 1: { wait: 500 } }), '2570', TODAY)).toEqual([]);
  });
  it('keeps the satang straight', () => {
    expect(runningGot(months({ 0: { got: 0.1 }, 1: { got: 0.2 } }), '2570', '2027-02-01')).toEqual([0.1, 0.3]);
  });
});

describe('when what is owed comes in (the card ค้างรับในปีนี้)', () => {
  it('the months of the year, then those of the next one, then whole years; a month’s amounts are one', () => {
    const lines = [owe('2026-12-20', 300), owe('2027-02-05', 10), owe('2027-02-25', 20), owe('2027-01-31', 5), owe('2029-06-01', 40), owe('', 999)];
    expect(said(dueBars(lines, '2569'))).toEqual(['ธ.ค. 300 late 300', 'ม.ค. 5', 'ก.พ. 30', '2572 40']);
    expect(dueBars(lines, '2569').map((b) => b.name)).toEqual(['ธันวาคม 2569', 'มกราคม 2570', 'กุมภาพันธ์ 2570', 'ปี 2572']);
  });
  it('what an earlier year left behind is not in them', () => {
    expect(said(dueBars([owe('2026-12-20', 300), owe('2027-02-05', 10)], '2570'))).toEqual(['ก.พ. 10']);
    expect(dueBars([owe('2026-12-20', 300)], '2570')).toEqual([]);
  });
  it('a month part late, part still to come', () => {
    expect(said(dueBars([owe('2026-12-20', 300), owe('2026-12-30', 100)], '2569'))).toEqual(['ธ.ค. 400 late 300']);
  });
  it('never more than seven: the years far off are one', () => {
    const far = [owe('2026-12-30', 1), ...Array.from({ length: 10 }, (_, i) => owe(`${2027 + i}-02-01`, 10))];
    expect(said(dueBars(far, '2569'))).toEqual(['ธ.ค. 1', 'ก.พ. 10', '2571 10', '2572 10', '2573 10', '2574 10', '2575+ 50']);
    expect(dueBars(far, '2569').at(-1)!.name).toBe('ปี 2575 เป็นต้นไป');
  });
  it('…and when the next year has too many months, it is one', () => {
    const lines = [owe('2026-12-30', 1), ...Array.from({ length: 8 }, (_, i) => owe(`2027-0${i + 1}-01`, 10)), owe('2028-01-01', 7)];
    expect(said(dueBars(lines, '2569'))).toEqual(['ธ.ค. 1', '2570 80', '2571 7']);
  });
  it('a year with money in most of its months: all twelve in their places, a name every third, and the years after', () => {
    const lines = [1, 2, 3, 4, 5, 6, 7, 9].map((m) => owe(`2027-0${m}-10`, m * 10)).concat(owe('2028-03-01', 5), owe('2029-03-01', 6), owe('2030-03-01', 7));
    const bars = dueBars(lines, '2570');
    expect(said(bars)).toEqual(['ม.ค. 10', '_ 20', '_ 30', 'เม.ย. 40', '_ 50', '_ 60', 'ก.ค. 70', '_ 0', '_ 90', 'ต.ค. 0', '_ 0', '_ 0', '2571 5', '2572+ 13']);
    expect(bars[1].name).toBe('กุมภาพันธ์ 2570');
    expect(bars.map((b) => (b.year ? 'Y' : 'm')).join('')).toBe('mmmmmmmmmmmmYY');
  });
  it('no year is lost: the bars add up to what is owed from the year on', () => {
    for (let k = 1; k < 40; k++) {
      const lines = Array.from({ length: k }, (_, i) => owe(`${2026 + ((i * 7) % 5)}-${String(((i * 5) % 12) + 1).padStart(2, '0')}-15`, i + 1));
      for (const y of ['2569', '2570', '2572']) {
        const bars = dueBars(lines, y), from = lines.filter((l) => +l.date.slice(0, 4) + 543 >= +y).reduce((a, l) => a + l.amt, 0);
        expect(bars.reduce((a, b) => a + b.amt, 0)).toBe(from);
        expect(bars.length <= 7 || bars.length <= 14).toBe(true);
      }
    }
  });
});

describe('what is owed outside the year', () => {
  it('before it, with the years that still owe, and after it; without a date in neither', () => {
    const lines = [owe('2024-05-01', 1), owe('2025-05-01', 2), owe('2026-12-01', 4), owe('2027-01-01', 8), owe('2029-01-01', 16), owe('', 32)];
    expect(owedAround(lines, '2570')).toEqual({ before: 7, years: ['2567', '2568', '2569'], after: 16 });
    expect(owedAround(lines, '2568')).toEqual({ before: 1, years: ['2567'], after: 28 });
    expect(owedAround(lines, '2567')).toEqual({ before: 0, years: [], after: 30 });
  });
});

describe('whose money has no date yet (the card ยังไม่กำหนดวันรับ)', () => {
  it('a job once, its amounts added up, the most money first', () => {
    const jobs = undatedJobs([owe('', 10, 'a'), owe('', 500, 'b'), owe('', 45, 'a')]);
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
    expect(figEm('0')).toBeCloseTo(0.6, 5);
    expect(figEm('-12,000')).toBeCloseTo(3.89, 5);
  });
});
