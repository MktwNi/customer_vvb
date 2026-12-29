/** What ภาพรวม of การเงินรวม draws and says beside its sums (lib/moneyCards.ts). Made-up jobs and amounts. */
import { describe, expect, it } from 'vitest';
import { baht, brief, comingBars, dueSoon, partsOf, risen, servicesWords } from './moneyCards';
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
