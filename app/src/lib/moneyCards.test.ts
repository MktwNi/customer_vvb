/** What ภาพรวม of การเงินรวม draws and says beside its sums (lib/moneyCards.ts). Made-up jobs and amounts. */
import { describe, expect, it } from 'vitest';
import { comingBars, dueSoon, servicesWords, waveScale } from './moneyCards';
import { moneyYear, NO_SVC, OWN_SVC } from './money';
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

describe('the lines of the kinds', () => {
  it('stand on one scale: the largest month of any kind, with what is still to come in it', () => {
    const s = tracker([[100, '2026-03-01', '2026-03-01'], [40, '2026-12-30'], [90, '2026-12-10', '2026-12-10']]);
    expect(waveScale(moneyYear(s, [], '2569', TODAY).kinds)).toBe(130);
    expect(waveScale(moneyYear(emptySales(), [], '2569', TODAY).kinds)).toBe(0);
  });
});
