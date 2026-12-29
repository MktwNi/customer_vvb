/** What ภาพรวม of การเงินรวม draws and says beside its sums (lib/moneyCards.ts). Made-up jobs and amounts. */
import { describe, expect, it } from 'vitest';
import { baht, brief, comingBars, dueSoon, owedBefore, partsOf, risen, servicesWords } from './moneyCards';
import { NO_SVC, OWN_SVC } from './money';
import { cashLines, emptySales, newDeal, type PayLine, type SalesState } from './sales';

const TODAY = '2026-12-29', AT = '2026-10-01T03:00:00.000Z';
/** One job won in 2569 for each list of installments: [amount, due date, day received]. */
function tracker(...jobs: [number, string, string?][][]): SalesState {
  const s = emptySales();
  s.pays = {};
  jobs.forEach((pays, i) => {
    const id = 'j' + i;
    s.deals[id] = newDeal({ id, client: 'Company ' + i, year: '2569', section: 'Partner', order: i, forecast: pays.reduce((a, p) => a + p[0], 0) }, 'ทดสอบ', AT);
    s.steps[`${id}/CLOSED DEAL`] = { d: '2026-11-03', n: 'YES' };
    pays.forEach(([amt, due, rcv = ''], k) => (s.pays![`${id}/PAY${k + 1}`] = { amt, pct: null, due, rel: null, how: '', howT: '', note: '', rcv, got: null, full: false, fullAt: null, add: false, at: AT, by: 'ทดสอบ' } satisfies PayLine));
  });
  return s;
}
const owed = (s: SalesState, today = TODAY) => cashLines(s, Object.values(s.deals), today).filter((l) => l.kind === 'owed');

describe('ถึงกำหนดใน 30 วัน', () => {
  it('counts what is due from today to 30 days on, not what is late, has no date or is already in', () => {
    const s = tracker([[100, '2026-12-28'], [200, TODAY], [300, '2027-01-28'], [400, '2027-01-29'], [500, '']], [[600, '2027-01-02', '2026-12-20'], [700, '2027-01-03']]);
    expect(dueSoon(owed(s), TODAY)).toEqual({ soon: { n: 3, sum: 1200, day: TODAY }, next: { n: 1, sum: 400, day: '2027-01-29' } });
  });
  it('the next money after them: every amount due that day; none when nothing more is to come', () => {
    const s = tracker([[400, '2027-01-29']], [[50, '2027-01-29']], [[60, '2027-03-01']]);
    expect(dueSoon(owed(s), TODAY)).toEqual({ soon: { n: 0, sum: 0, day: '' }, next: { n: 2, sum: 450, day: '2027-01-29' } });
    expect(dueSoon(owed(tracker([[100, '2026-12-28']], [[500, '']])), TODAY)).toEqual({ soon: { n: 0, sum: 0, day: '' }, next: null });
  });
  it('when the money still to come is due: the nearest months, then years, the part within the 30 days told apart', () => {
    const s = tracker([[100, '2026-12-28'], [200, '2026-12-31'], [300, '2027-01-10'], [400, '2027-01-30'], [900, '2029-04-30'], [500, '']]);
    expect(comingBars(owed(s), TODAY)).toEqual([
      { label: 'ธ.ค.', name: 'ธันวาคม 2569', amt: 200, soon: 200 },
      { label: 'ม.ค.', name: 'มกราคม 2570', amt: 700, soon: 300 },
      { label: '2572', name: 'ปี 2572', amt: 900, soon: 0, year: true },
    ]);
    expect(comingBars(owed(tracker([[100, '2026-12-28'], [500, '']])), TODAY)).toEqual([]);
  });

  /** The bars of installments of 10 baht due on these days, as "name sum"; "_" for a bar without a name. */
  const bars = (days: string[], today = TODAY) => comingBars(owed(tracker(days.map((d) => [10, d])), today), today);
  const said = (days: string[], today?: string) => bars(days, today).map((b) => `${b.label || '_'} ${b.amt}`);
  it('never more bars than the card has the room to name: the years far off are one, else the whole of next year is', () => {
    const far = ['2026-12-30', ...Array.from({ length: 10 }, (_, i) => `${2027 + i}-02-01`)];
    expect(said(far)).toEqual(['ธ.ค. 10', 'ก.พ. 10', '2571 10', '2572 10', '2573 10', '2574 10', '2575+ 50']);
    expect(bars(far).at(-1)!.name).toBe('ปี 2575 เป็นต้นไป');
    expect(said(['2026-12-30', ...Array.from({ length: 8 }, (_, i) => `2027-0${i + 1}-01`), '2028-01-01'])).toEqual(['ธ.ค. 10', '2570 80', '2571 10']);
  });
  it('money due in most months of this year: all twelve in their places, a name every third, and the years after', () => {
    const days = [1, 2, 3, 4, 5, 6, 7, 9].map((m) => `2027-0${m}-10`).concat('2028-03-01', '2029-03-01', '2030-03-01');
    expect(said(days, '2027-01-02')).toEqual(['ม.ค. 10', '_ 10', '_ 10', 'เม.ย. 10', '_ 10', '_ 10', 'ก.ค. 10', '_ 0', '_ 10', 'ต.ค. 0', '_ 0', '_ 0', '2571 10', '2572+ 20']);
    expect(bars(days, '2027-01-02')[1].name).toBe('กุมภาพันธ์ 2570');
  });
  it('no money is lost: the bars add up to all that is still to come', () => {
    for (let k = 1; k < 40; k += 3) {
      const days = Array.from({ length: k }, (_, i) => `${2026 + ((i * 7) % 5)}-${String(((i * 5) % 12) + 1).padStart(2, '0')}-30`.replace('-02-30', '-02-28'));
      expect(bars(days).reduce((a, b) => a + b.amt, 0)).toBe(10 * days.filter((d) => d >= TODAY).length);
    }
  });
});

it('what the years before still owe, and which they are, as Cashflow counts it: what has no date is of the year of its job', () => {
  const lines = owed(tracker([[1, '2024-05-01'], [2, '2025-05-01'], [4, '2026-12-01'], [8, '2027-01-01'], [32, '']]));
  expect(owedBefore(lines, '2570')).toEqual({ sum: 39, years: ['2567', '2568', '2569'] });
  expect(owedBefore(lines, '2569')).toEqual({ sum: 3, years: ['2567', '2568'] });
  expect(owedBefore(lines, '2567')).toEqual({ sum: 0, years: [] });
});

describe('the services named under a kind of job', () => {
  const svc = (...names: string[]) => names.map((name) => ({ name, jobs: 1, value: 1, got: 0 }));
  it('the first four, then how many more', () => {
    expect(servicesWords(svc('CFO', 'CFP'))).toBe('CFO, CFP');
    expect(servicesWords(svc('CFO', 'GCT', 'T-VER', 'CFP'))).toBe('CFO, GCT, T-VER, CFP');
    expect(servicesWords(svc('CFO', 'GCT', 'T-VER', 'CFP', 'CC', 'CF'))).toBe('CFO, GCT, T-VER, CFP และอีก 2');
  });
  it('a job without a service is "อื่น ๆ" and stands last; a project typed in goes by its short name', () => {
    expect(servicesWords(svc(NO_SVC, 'Course Training'))).toBe('Course Training, อื่น ๆ');
    expect(servicesWords(svc('CFO', OWN_SVC))).toBe('CFO, โครงการที่กรอกเอง');
    expect(servicesWords([])).toBe('');
  });
});

describe('received so far, month by month', () => {
  const months = [5, 0, 7, 0, 0, 0, 0, 0, 0, 0, 0, 1].map((got) => ({ got }));
  it('up to the month today is in; all twelve of a year that is over, none of one to come', () => {
    expect(risen(months, '2569', '2026-04-15')).toEqual([5, 5, 12, 12]);
    expect(risen(months, '2568', '2026-04-15')).toEqual([5, 5, 12, 12, 12, 12, 12, 12, 12, 12, 12, 13]);
    expect(risen(months, '2570', '2026-04-15')).toEqual([]);
  });
});

it('what money is made of, in Cashflow’s words and order: received, late, still to come; what there is none of is left out', () => {
  expect(partsOf({ got: 5, owed: 12, late: 4 })).toEqual([['รับแล้ว', 5], ['เลยกำหนด', 4], ['รอรับ', 8]]);
  expect(partsOf({ got: 0, owed: 4, late: 4 })).toEqual([['เลยกำหนด', 4]]);
  expect(partsOf({ got: 0, owed: 0, late: 0 })).toEqual([]);
});

it('a sum as short as it stands over a column', () => {
  expect([992729, 85723, 1441874, 12500000, 350, 0.4].map(brief)).toEqual(['993K', '86K', '1.4M', '12.5M', '350', '0']);
  expect([999499, 999500, 999.4, 999.5].map(brief)).toEqual(['999K', '1M', '999', '1K']);
});

it('whole baht, and never a nought with a sign', () => {
  expect([1234567.5, 0, -0.4, -1500.2].map(baht)).toEqual(['1,234,568', '0', '0', '-1,500']);
});
