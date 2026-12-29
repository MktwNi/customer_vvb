/**
 * ค้างรับรายลูกค้า under the Cashflow cards (owner, 29 Dec 2569: "บ. A ต้องจ่าย 100k แต่จ่ายมาแล้ว 50k อีก 50k ค้างรับอยู่ แล้วมีวันที่
 * บอกด้วย", "ยอดที่ค้างรับเป็นของใครบ้าง ทำตารางตรงนั้นให้หน่อย"). Made-up companies and amounts.
 */
import { describe, expect, it } from 'vitest';
import { cashKpis, cashLines, cashRecon, cashYear, emptySales, filterDeals, jointCashLines, newDeal, normSalesFilter, receivables, type Deal, type DealDoc, type PayLine, type SalesState } from './sales';
import { viewCashLines } from './joint';
import { askedRows, dueIn, dueMonths, dueOpts, inYear, kindOf, lateClosed, ofEveryYear, ofKind, otherYears, owedRows, owedSum } from './owed';
import { STATUS_KEY, markRec } from './custStatus';

const T = '2026-12-29', AT = '2026-10-01T03:00:00.000Z';
const P = (amt: number, due: string, x: Partial<PayLine> = {}): PayLine => ({ amt, pct: null, due, rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: AT, by: 'x', ...x });
interface Job { p?: Partial<Deal>; res?: string; pays?: Record<string, PayLine>; steps?: Record<string, string> }
/** A tracker with these jobs, each of 2569 and won unless said otherwise. */
function tracker(jobs: Record<string, Job>): SalesState {
  const s = emptySales();
  s.pays = {};
  Object.entries(jobs).forEach(([id, j], i) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: '2569', section: 'Partner', resp: 'เอก', order: i, ...j.p }, 'x', AT);
    if (j.res !== '') s.steps[`${id}/CLOSED DEAL`] = { d: '2026-11-03', n: j.res ?? 'YES' };
    for (const [k, d] of Object.entries(j.steps || {})) s.steps[`${id}/${k}`] = { d, n: '' };
    for (const [k, l] of Object.entries(j.pays || {})) s.pays![`${id}/${k}`] = l;
  });
  return s;
}
const all = (s: SalesState) => Object.values(s.deals);
const rowsOf = (s: SalesState) => owedRows(s, all(s), T);
const ids = (s: SalesState) => rowsOf(s).map((r) => r.deal.id);
/** Half of 100,000 received on 8 Dec, half due on 29 Jan 2570. */
const HALF: Job = { p: { forecast: 100000 }, pays: { PAY1: P(50000, '2026-12-10', { rcv: '2026-12-08' }), PAY2: P(50000, '2027-01-29') } };

describe('a row says how much in all, how much came in, how much is left and when it is due', () => {
  it('100,000 to pay, 50,000 received on 8 Dec, 50,000 left due on 29 Jan 2570', () => {
    const [r, ...more] = rowsOf(tracker({ a: HALF }));
    expect(more).toEqual([]);
    expect([r.deal.id, r.total, r.got, r.owed, r.off]).toEqual(['a', 100000, 50000, 50000, 0]);
    expect(r.lines.map((l) => [l.n, l.of, l.amt, l.date, l.status])).toEqual([[2, 2, 50000, '2027-01-29', 'wait']]);
  });
  it('without a payment plan: the Forecast, what came in of it, the rest with no due date', () => {
    const [r] = rowsOf(tracker({ a: { p: { forecast: 100000, actual: 40000 }, steps: { PAY1: '2026-12-01' } } }));
    expect([r.total, r.got, r.owed, r.off]).toEqual([100000, 40000, 60000, 0]);
    expect(r.lines.map((l) => [l.n, l.amt, l.date])).toEqual([[0, 60000, '']]);
  });
  /** A receipt attached at a step of job a. */
  const receipt = (id: string, stage: string, amount: number, docDate: string): DealDoc => ({ id, deal: 'a', kind: 'receipt', name: 'r.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: '', docDate, amount, target: 'actual', detected: amount, basis: 'total', stage, at: `${docDate}T03:00:00.000Z`, by: 'x' });
  it('money noted by hand on top of a receipt of the same installment: each on the day it came in', () => {
    const s = tracker({ a: { p: { forecast: 100000 }, steps: { PAY1: '2026-12-01' }, pays: { PAY1: P(50000, '2026-12-10', { rcv: '2026-12-10', got: 20000, add: true }), PAY2: P(50000, '2027-01-29') } } });
    s.docs.r1 = receipt('r1', 'PAY1', 30000, '2026-12-01');
    const [r] = rowsOf(s);
    expect([r.got, r.owed]).toEqual([50000, 50000]);
    expect(r.all.map((l) => [l.n, l.kind, l.amt, l.date])).toEqual([[1, 'got', 30000, '2026-12-01'], [1, 'got', 20000, '2026-12-10'], [2, 'owed', 50000, '2027-01-29']]);
  });
  it('nothing received yet: 0', () => {
    const [r] = rowsOf(tracker({ a: { p: { forecast: 9000 } } }));
    expect([r.total, r.got, r.owed]).toEqual([9000, 0, 9000]);
  });
  it('every unpaid installment of a job, the first due first and the undated last; of a part-paid one only what is left', () => {
    const [r] = rowsOf(tracker({ a: { p: { forecast: 100000 }, pays: { PAY1: P(30000, '2026-12-01', { rcv: '2026-12-02', got: 10000 }), PAY2: P(30000, ''), PAY3: P(40000, '2027-02-01') } } }));
    expect(r.lines.map((l) => [l.n, l.amt, l.date, l.status])).toEqual([[1, 20000, '2026-12-01', 'late'], [3, 40000, '2027-02-01', 'wait'], [2, 30000, '', 'wait']]);
    expect([r.total, r.got, r.owed, r.off]).toEqual([100000, 10000, 90000, 0]);
  });
});

describe('the four figures of a row always add up', () => {
  it('an installment counted complete with less: what is short is said, not owed', () => {
    const [r] = rowsOf(tracker({ a: { p: { forecast: 107000 }, pays: { PAY1: P(53500, '2026-12-01', { rcv: '2026-12-01', got: 52000, full: true }), PAY2: P(53500, '2027-01-29') } } }));
    expect([r.total, r.got, r.owed, r.off]).toEqual([107000, 52000, 53500, 1500]);
  });
  it('more came in than an installment asked for', () => {
    const [r] = rowsOf(tracker({ a: { p: { forecast: 100000 }, pays: { PAY1: P(50000, '2026-12-01', { rcv: '2026-12-01', got: 50500 }), PAY2: P(50000, '2027-01-29') } } }));
    expect([r.total, r.got, r.owed, r.off]).toEqual([100000, 50500, 50000, -500]);
  });
  it('a plan that adds up to something else than the Forecast says the Forecast', () => {
    const plan = { PAY1: P(50000, '2026-12-01', { rcv: '2026-12-01' }), PAY2: P(30000, '2027-01-29') };
    expect(rowsOf(tracker({ a: { p: { forecast: 100000 }, pays: plan } })).map((r) => [r.total, r.forecast])).toEqual([[80000, 100000]]);
    expect(rowsOf(tracker({ a: { p: { forecast: 80000 }, pays: plan } })).map((r) => [r.total, r.forecast])).toEqual([[80000, null]]);
    expect(rowsOf(tracker({ a: { p: { forecast: null }, pays: plan } })).map((r) => [r.total, r.forecast])).toEqual([[80000, null]]);
  });
});

describe('whose money is in the table', () => {
  it('every won job that still owes, of any year, closed ones too; not one paid in full, lost or without a result', () => {
    const s = tracker({
      a: HALF,
      old: { p: { year: '2568', forecast: 7000 }, pays: { PAY1: P(7000, '2026-01-15') } },
      shut: { p: { forecast: 8000, jobStatus: 'closed', closedDate: '2026-12-01' }, pays: { PAY1: P(8000, '2027-01-10') } },
      paid: { p: { forecast: 5000 }, pays: { PAY1: P(5000, '2026-12-01', { rcv: '2026-12-01' }) } },
      lost: { p: { forecast: 5000 }, res: 'NO' },
      open: { p: { forecast: 5000 }, res: '' },
    });
    expect(ids(s)).toEqual(['old', 'shut', 'a']);
  });
  it('the longest late first, then the soonest due, those with no date last and the most money first', () => {
    const due = (d: string, amt = 1000): Job => ({ p: { forecast: amt }, pays: { PAY1: P(amt, d) } });
    const s = tracker({ far: due('2027-06-01'), none: { p: { forecast: 500 } }, soon: due('2027-01-02'), big: { p: { forecast: 9000 } }, late1: due('2026-12-20'), late9: due('2026-09-01') });
    expect(ids(s)).toEqual(['late9', 'late1', 'soon', 'far', 'big', 'none']);
    // due on the same day: the most money first, then by name
    expect(ids(tracker({ ฮ: due('2027-01-02'), ก: due('2027-01-02'), more: due('2027-01-02', 9000) }))).toEqual(['more', 'ก', 'ฮ']);
  });
  it('an installment of nothing owes nothing; one due today is not late yet; a job taken out leaves with its installments', () => {
    const s = tracker({ a: { p: { forecast: 5000 }, pays: { PAY1: P(0, '2026-12-01'), PAY2: P(5000, T) } }, nil: { p: { forecast: 0 } }, gone: { p: { forecast: 700 }, pays: { PAY1: P(700, '2026-12-01') } } });
    delete s.deals.gone;
    expect(rowsOf(s).map((r) => [r.deal.id, r.lines.map((l) => [l.n, l.amt, l.status, l.lateDays])])).toEqual([['a', [[2, 5000, 'due', 0]]]]);
    expect(owedSum(rowsOf(s)).late).toBe(0);
  });
});

describe('the money of one year (owner, 29 Dec 2569, ปี 2572 picked above and the table still on มกราคม 2570: "เลือกปี 2572 แต่ข้อมูลยังเป็น 2570")', () => {
  /** a: 20,000 late since December, 30,000 due in 2570; b: 5,000 in 2570; c: a job of 2569 without a plan; d: a job of 2568 with
   *  900 due in 2572 and 40 without a date. */
  const s = () => tracker({
    a: { p: { forecast: 50000 }, pays: { PAY1: P(20000, '2026-12-10'), PAY2: P(30000, '2027-02-05') } },
    b: { p: { forecast: 5000 }, pays: { PAY1: P(5000, '2027-02-01') } },
    c: { p: { forecast: 7000 } },
    d: { p: { year: '2568', forecast: 940 }, pays: { PAY1: P(900, '2029-04-30'), PAY2: P(40, '') } },
  });
  const cut = (rows: ReturnType<typeof rowsOf>) => rows.map((r) => [r.deal.id, r.lines.map((l) => l.amt), r.owed, r.owedAll]);
  /** Each other year: how many jobs, how much, what of it is late, what has no due date. */
  const beside = (rows: ReturnType<typeof rowsOf>, be: string) => otherYears(rows, be).map((y) => [y.year, y.jobs, y.owed, y.late, y.undated]);
  it('what is due in it, whichever year the job is of: each job with that year’s amounts alone, and all it still owes beside them', () => {
    expect(cut(inYear(rowsOf(s()), '2570'))).toEqual([['b', [5000], 5000, 5000], ['a', [30000], 30000, 50000]]);
    expect(cut(inYear(rowsOf(s()), '2572'))).toEqual([['d', [900], 900, 940]]);
    // what a job is worth and what came in are the job's, whichever year is on show
    expect(inYear(rowsOf(tracker({ d: HALF })), '2570').map((r) => [r.total, r.got, r.owed])).toEqual([[100000, 50000, 50000]]);
  });
  it('and what has no due date yet, in the year of its job, after what has one', () => {
    expect(cut(inYear(rowsOf(s()), '2569'))).toEqual([['a', [20000], 20000, 50000], ['c', [7000], 7000, 7000]]);
    expect(cut(inYear(rowsOf(s()), '2568'))).toEqual([['d', [40], 40, 940]]);
  });
  it('is empty in a year with nothing to come', () => {
    expect(inYear(rowsOf(s()), '2571')).toEqual([]);
    expect(inYear(rowsOf(tracker({ d: HALF })), '2569')).toEqual([]);
  });
  it('every amount is in one year and no other: the years together are all that is owed', () => {
    const rows = rowsOf(s()), years = ['2568', '2569', '2570', '2571', '2572'].map((y) => inYear(rows, y));
    expect(years.flatMap((y) => y.flatMap((r) => r.lines.map((l) => l.id))).sort()).toEqual(rows.flatMap((r) => r.lines.map((l) => l.id)).sort());
    for (const k of ['owed', 'late', 'undated'] as const) expect(years.reduce((a, y) => a + owedSum(y)[k], 0), k).toBe(owedSum(rows)[k]);
    // added up by hand, and from Cashflow's own lines
    const S = s();
    expect(owedSum(rows).owed).toBe(20000 + 30000 + 5000 + 7000 + 900 + 40);
    expect(cashLines(S, all(S), T).filter((l) => l.kind === 'owed').reduce((a, l) => a + l.amt, 0)).toBe(62940);
  });
  it('a year ends on 31 December: the day after is the next one’s; what is due today is not late yet', () => {
    const rows = rowsOf(tracker({ a: { p: { forecast: 0.06 }, pays: { PAY1: P(0.01, T), PAY2: P(0.02, '2026-12-31'), PAY3: P(0.03, '2027-01-01') } } }));
    expect(cut(inYear(rows, '2569'))).toEqual([['a', [0.01, 0.02], 0.03, 0.06]]);
    expect(cut(inYear(rows, '2570'))).toEqual([['a', [0.03], 0.03, 0.06]]);
    expect(beside(rows, '2570')).toEqual([['2569', 1, 0.03, 0, 0]]);
  });
  it('due on the same day of it, the one that owes the most in that year comes first, not the one that owes the most in all', () => {
    const rows = rowsOf(tracker({ all: { p: { forecast: 900 }, pays: { PAY1: P(800, '2026-12-30'), PAY2: P(100, '2027-02-01') } }, year: { p: { forecast: 500 }, pays: { PAY1: P(100, '2026-12-30'), PAY2: P(400, '2027-02-01') } } }));
    expect(rows.map((r) => r.deal.id)).toEqual(['all', 'year']);
    expect(cut(inYear(rows, '2570'))).toEqual([['year', [400], 400, 500], ['all', [100], 100, 900]]);
  });
  it('is what two cards of the year hold, to the satang: แผนรับเงิน and ยังไม่กำหนดวันรับ', () => {
    const S = tracker({
      a: { p: { forecast: 60000.25 }, pays: { PAY1: P(33333.33, '2027-02-01'), PAY2: P(26666.92, '') } },
      b: { p: { year: '2570', forecast: 1000.75 }, pays: { PAY1: P(0.3, '2026-12-10'), PAY2: P(1000.45, '') } },
      shut: { p: { forecast: 8000.1, jobStatus: 'closed', closedDate: '2026-12-01' }, pays: { PAY1: P(8000.1, '2026-12-20') } },
      // (received on a day nobody wrote down: it is not owed)
      nodate: { p: { forecast: 9000, actual: 9000 } },
    });
    const lines = cashLines(S, all(S), T), sat = (n: number) => Math.round(n * 100) / 100;
    for (const y of ['2569', '2570', '2571']) {
      const card = cashKpis(cashYear(lines, y), y, T), K = owedSum(inYear(rowsOf(S), y));
      expect([sat(K.owed - K.undated), K.late, K.undated], y).toEqual([sat(card.plan), sat(card.late), sat(card.undated)]);
    }
    expect(owedSum(inYear(rowsOf(S), '2569'))).toMatchObject({ jobs: 3, owed: 34667.32, late: 8000.4, undated: 26666.92 });
    expect([cashRecon(lines, '2569').gotNoDay, sat(cashKpis(cashYear(lines, '2569'), '2569', T).undated)]).toEqual([9000, 26666.92]);
  });
  it('its months are the ones to choose from, after the whole of it', () => {
    expect(dueMonths(inYear(rowsOf(s()), '2569'))).toEqual([{ m: '2026-12', amt: 20000, jobs: 1 }]);
    expect(dueMonths(inYear(rowsOf(s()), '2570'))).toEqual([{ m: '2027-02', amt: 35000, jobs: 2 }]);
  });
  it('the other years are not lost: of how many jobs, how much is still to come in each, how much of it is late or has no due date', () => {
    expect(beside(rowsOf(s()), '2570')).toEqual([['2568', 1, 40, 0, 40], ['2569', 2, 27000, 20000, 7000], ['2572', 1, 900, 0, 0]]);
    expect(beside(rowsOf(s()), '2569')).toEqual([['2568', 1, 40, 0, 40], ['2570', 2, 35000, 0, 0], ['2572', 1, 900, 0, 0]]);
    // a year with nothing of its own names them all; with nothing owed in any other there is none
    expect(beside(rowsOf(s()), '2571').map(([y]) => y)).toEqual(['2568', '2569', '2570', '2572']);
    expect(beside(rowsOf(tracker({ d: HALF })), '2570')).toEqual([]);
  });
  it('each of them is the sum of the list that year shows', () => {
    const rows = rowsOf(s());
    for (const y of ['2569', '2572']) for (const o of otherYears(rows, y)) expect(owedSum(inYear(rows, o.year)).owed, o.year).toBe(o.owed);
  });
});

describe('the money of one month (owner, 29 Dec 2569: "เดี่ยวต้องมีการตั้งแผนชำระ ดังนั้นเพิ่ม filter เลือกเดือนให้หน่อย")', () => {
  /** a: 20,000 late since December and two installments in February; b: one in February; c: no plan; d: half due in January. */
  const s = () => tracker({
    a: { p: { forecast: 90000 }, pays: { PAY1: P(20000, '2026-12-10'), PAY2: P(30000, '2027-02-05'), PAY3: P(40000, '2027-02-25') } },
    b: { p: { forecast: 5000 }, pays: { PAY1: P(5000, '2027-02-01') } },
    c: { p: { forecast: 7000 } },
    d: HALF,
  });
  const cut = (rows: ReturnType<typeof rowsOf>) => rows.map((r) => [r.deal.id, r.lines.map((l) => l.amt), r.owed, r.owedAll]);
  it('the months with money to come, the first first: how much, and of how many jobs; what has no due date is in none', () => {
    expect(dueMonths(rowsOf(s()))).toEqual([{ m: '2026-12', amt: 20000, jobs: 1 }, { m: '2027-01', amt: 50000, jobs: 1 }, { m: '2027-02', amt: 75000, jobs: 2 }]);
    expect(dueMonths([])).toEqual([]);
  });
  it('a month: the jobs with money due in it, each with that month’s amounts alone, and all it still owes beside them', () => {
    const feb = dueIn(rowsOf(s()), '2027-02');
    // b's day comes first in February, though a is the one with money late
    expect(cut(feb)).toEqual([['b', [5000], 5000, 5000], ['a', [30000, 40000], 70000, 90000]]);
    // what a job is worth and what came in are the job's, whichever month is picked
    expect(dueIn(rowsOf(s()), '2027-01').map((r) => [r.deal.id, r.total, r.got, r.owed])).toEqual([['d', 100000, 50000, 50000]]);
    expect(owedSum(feb)).toEqual({ jobs: 2, total: 95000, got: 0, owed: 75000, owedAll: 95000, late: 0, undated: 0, closed: 0 });
    expect(owedSum(dueIn(rowsOf(s()), '2026-12')).late).toBe(20000);
  });
  it('nothing picked is the whole list; a month nothing is due in is empty', () => {
    const rows = rowsOf(s());
    expect(dueIn(rows, '')).toBe(rows);
    expect(dueIn(rows, '2027-03')).toEqual([]);
  });
  it('every amount with a due date is in one of them and no other: with what has none they are the whole list', () => {
    const rows = rowsOf(s()), parts = dueMonths(rows).map((x) => ({ ...x, sum: owedSum(dueIn(rows, x.m)) })), none = ofKind(rows, 'undated');
    expect(parts.map((x) => [x.sum.owed, x.sum.jobs])).toEqual(parts.map((x) => [x.amt, x.jobs]));
    for (const k of ['owed', 'late', 'undated'] as const) expect(parts.reduce((a, x) => a + x.sum[k], owedSum(none)[k]), k).toBe(owedSum(rows)[k]);
    expect([...parts.flatMap((x) => dueIn(rows, x.m)), ...none].flatMap((r) => r.lines.map((l) => l.id)).sort()).toEqual(rows.flatMap((r) => r.lines.map((l) => l.id)).sort());
  });
  it('a month holds what Cashflow itself has due in it, to the satang', () => {
    const S = tracker({
      a: { p: { forecast: 0.3 }, pays: { PAY1: P(0.1, '2027-02-05'), PAY2: P(0.2, '2027-02-28') } },
      b: { p: { forecast: 60000.25 }, pays: { PAY1: P(33333.33, '2027-02-01'), PAY2: P(26666.92, '') } },
      c: { p: { forecast: 1000.75, year: '2570' }, pays: { PAY1: P(1000.75, '2028-02-29') } },
    });
    // added up by hand from Cashflow's lines of every year, in satang
    const want = new Map<string, number>();
    for (const l of cashLines(S, all(S), T)) if (l.kind === 'owed' && l.date) want.set(l.date.slice(0, 7), (want.get(l.date.slice(0, 7)) || 0) + Math.round(l.amt * 100));
    expect(dueMonths(rowsOf(S)).map((x) => [x.m, x.amt])).toEqual([...want].map(([m, n]) => [m, n / 100]).sort((x, y) => String(x[0]).localeCompare(String(y[0]))));
    expect(dueMonths(rowsOf(S))).toEqual([{ m: '2027-02', amt: 33333.63, jobs: 2 }, { m: '2028-02', amt: 1000.75, jobs: 1 }]);
  });
  /** What "เดือนที่ครบกำหนด" offers on the page of a year. */
  const offer = (S: SalesState, year: string, picked = '') => dueOpts(inYear(rowsOf(S), year), picked, year);
  it('its sums are in whole baht, as the cards and the chart over it say them', () => {
    const S = tracker({ a: { p: { forecast: 1000.6 }, pays: { PAY1: P(1000.6, '2027-02-10') } }, b: { p: { forecast: 2000.7 }, pays: { PAY1: P(2000.7, '2027-02-20') } } });
    expect(offer(S, '2570').map((o) => o.n)).toEqual(['3,001 บาท', '3,001 บาท']);
  });
  it('the choices: the whole year, then each of its months in words, with their money and jobs', () => {
    expect(offer(s(), '2570')).toEqual([
      { v: '', label: 'ทั้งปี 2570', sub: '3 งาน', n: '125,000 บาท' },
      { v: '2027-01', label: 'มกราคม 2570', sub: '1 งาน', n: '50,000 บาท' },
      { v: '2027-02', label: 'กุมภาพันธ์ 2570', sub: '2 งาน', n: '75,000 บาท' },
    ]);
    expect(offer(s(), '2569')).toEqual([
      { v: '', label: 'ทั้งปี 2569', sub: '2 งาน', n: '27,000 บาท' },
      { v: '2026-12', label: 'ธันวาคม 2569', sub: '1 งาน', n: '20,000 บาท' },
    ]);
  });
  /** The same jobs after February's three installments have been paid. */
  const paid = () => {
    const S = s();
    for (const l of Object.values(S.pays)) if (l.due.startsWith('2027-02')) Object.assign(l, { rcv: '2026-12-28' });
    return S;
  };
  it('the month picked stays among them, in its place, after its money has come in', () => {
    const at = (S: SalesState, m: string) => offer(S, '2570', m).map((o) => [o.v, o.n]);
    expect(at(s(), '2027-02')).toEqual(at(s(), ''));
    expect(at(paid(), '')).toEqual([['', '50,000 บาท'], ['2027-01', '50,000 บาท']]);
    expect(at(paid(), '2027-02')).toEqual([['', '50,000 บาท'], ['2027-01', '50,000 บาท'], ['2027-02', '0 บาท']]);
    expect(offer(paid(), '2570', '2027-02')[2]).toEqual({ v: '2027-02', label: 'กุมภาพันธ์ 2570', sub: 'ไม่มียอดค้างรับ', n: '0 บาท' });
    // before a later month
    expect(offer(s(), '2569', '2026-11').map((o) => o.v)).toEqual(['', '2026-11', '2026-12']);
  });
  it('with no due date in the year it says when the months will come, also while a month paid since is still picked', () => {
    // (words that hold beside the month still picked, which stands in the same list)
    const hint = ['ยังไม่มีเดือนที่มียอดค้างรับ', 'เดือนขึ้นที่นี่เมื่อใส่วันครบกำหนดแล้ว', true];
    const at = (m: string) => offer(tracker({ c: { p: { forecast: 7000 } } }), '2569', m).map((o) => [o.label, o.sub, !!o.disabled]);
    expect(at('')).toEqual([['ทั้งปี 2569', '1 งาน', false], hint]);
    expect(at('2026-12')).toEqual([['ทั้งปี 2569', '1 งาน', false], ['ธันวาคม 2569', 'ไม่มียอดค้างรับ', false], hint]);
  });
});

describe('all a job was to be paid, for the one picked in the list (owner, 29 Dec 2569, on the drawing of the page)', () => {
  const said = (s: SalesState, id = 'a') => rowsOf(s).find((r) => r.deal.id === id)!.all.map((l) => [l.kind, l.n, l.amt, l.date].join(' '));
  it('each installment in its place, whatever year it is of: what came in and what is still to come', () => {
    const s = tracker({ a: { p: { forecast: 90000 }, pays: { PAY1: P(30000, '2025-10-10', { rcv: '2027-01-02' }), PAY2: P(30000, '2026-12-19'), PAY3: P(30000, '2029-04-30') } }, b: HALF });
    expect(said(s)).toEqual(['got 1 30000 2027-01-02', 'owed 2 30000 2026-12-19', 'owed 3 30000 2029-04-30']);
  });
  it('of one part paid, what came in before what is left of it; one without a date keeps its place', () => {
    const s = tracker({ a: { p: { forecast: 90000 }, pays: { PAY1: P(30000, ''), PAY2: P(60000, '2026-12-19', { rcv: '2026-12-20', got: 20000 }) } } });
    expect(said(s)).toEqual(['owed 1 30000 ', 'got 2 20000 2026-12-20', 'owed 2 40000 2026-12-19']);
  });
  it('without a plan: what came in, then the rest', () => {
    expect(said(tracker({ a: { p: { forecast: 100000, actual: 40000 }, steps: { PAY1: '2026-12-01' } } }))).toEqual(['got 0 40000 2026-12-01', 'owed 0 60000 ']);
  });
  it('stays whole in a year, in a month and in one kind, where only the amounts of that part are counted', () => {
    const s = tracker({ a: { p: { forecast: 90000 }, pays: { PAY1: P(20000, '2026-12-01', { rcv: '2026-12-01' }), PAY2: P(30000, '2026-12-19'), PAY3: P(40000, '2027-01-29') } } }), rows = rowsOf(s);
    for (const part of [inYear(rows, '2570'), dueIn(rows, '2027-01'), ofKind(rows, 'wait')]) {
      expect(part.map((r) => [r.owed, r.lines.length, r.all.length])).toEqual([[40000, 1, 3]]);
    }
  });
});

describe('the kinds of money still to come, the tabs of the panel', () => {
  /** a: late, tomorrow and undated; b: due today; c: no plan. */
  const s = () => tracker({ a: { p: { forecast: 60000 }, pays: { PAY1: P(10000, '2026-12-28'), PAY2: P(20000, '2026-12-30'), PAY3: P(30000, '') } }, b: { p: { forecast: 500 }, pays: { PAY1: P(500, T) } }, c: { p: { forecast: 7000 } } });
  it('late the day after it was due, to come until then, without a date a kind of its own', () => {
    expect(rowsOf(s()).flatMap((r) => r.lines.map((l) => [r.deal.id, l.date, kindOf(l)].join(' ')))).toEqual(['a 2026-12-28 late', 'a 2026-12-30 wait', 'a  undated', 'b 2026-12-29 wait', 'c  undated']);
  });
  it('one kind: the jobs that have some, each with that money alone; a job with several kinds is in each', () => {
    const at = (k: '' | 'late' | 'wait' | 'undated') => ofKind(rowsOf(s()), k).map((r) => `${r.deal.id} ${r.owed} of ${r.owedAll}`);
    expect(at('late')).toEqual(['a 10000 of 60000']);
    expect(at('wait')).toEqual(['b 500 of 500', 'a 20000 of 60000']);
    expect(at('undated')).toEqual(['a 30000 of 60000', 'c 7000 of 7000']);
    expect(at('')).toEqual(rowsOf(s()).map((r) => `${r.deal.id} ${r.owed} of ${r.owedAll}`));
  });
  it('every amount is of one kind and no other: together they are all of it', () => {
    const rows = rowsOf(s()), K = (['late', 'wait', 'undated'] as const).map((k) => owedSum(ofKind(rows, k)));
    expect(K.reduce((a, k) => a + k.owed, 0)).toBe(owedSum(rows).owed);
    expect([K[0].owed, K[2].owed]).toEqual([owedSum(rows).late, owedSum(rows).undated]);
  });
});

describe('a joint quotation', () => {
  /** 100,000 paid by P for M1 (half of it), M2 and M3: 40,000 received, 60,000 due next year. */
  const joint = () => {
    const s = tracker({
      h: { p: { client: 'Company P', resp: 'หมิว', forecast: 100000 }, pays: { PAY1: P(40000, '2026-12-01', { rcv: '2026-12-01' }), PAY2: P(60000, '2027-01-29') } },
      m1: { p: { forecast: 777 } }, m2: { p: { resp: 'มกร' } }, m3: { p: { resp: 'มกร' } },
    });
    s.jqt = { h: { title: 'CFP', at: AT, by: 'x' } };
    s.jqm = { 'h/m1': { share: null, pct: 50, at: '2026-10-01T03:00:01.000Z', by: 'x' }, 'h/m2': { share: null, pct: null, at: '2026-10-01T03:00:02.000Z', by: 'x' }, 'h/m3': { share: null, pct: null, at: '2026-10-01T03:00:03.000Z', by: 'x' } };
    return s;
  };
  it('is one row, its payer’s; its companies have none', () => {
    const rows = rowsOf(joint());
    expect(rows.map((r) => [r.deal.id, r.joint?.members, r.total, r.got, r.owed])).toEqual([['h', 3, 100000, 40000, 60000]]);
  });
  it('through a person’s filter it is the part of their companies', () => {
    const s = joint(), F = normSalesFilter({ year: '2569', resp: 'มกร', money: 'cash' });
    const [r, ...more] = owedRows(s, ofEveryYear(s, F, T), T, true);
    expect(more).toEqual([]);
    expect([r.deal.id, r.joint?.part, r.total, r.got, r.owed, r.off]).toEqual(['h', 2, 50000, 20000, 30000, 0]);
    expect(['2569', '2570'].map((y) => inYear([r], y).map((x) => x.owed))).toEqual([[], [30000]]);
  });
  it('shared to the satang, each part’s figures add up, and the parts add up to the whole', () => {
    // 100.01 in three parts that do not come out even, the first installment complete with 4 satang less (then with 4 more)
    for (const got of [33.3, 33.38]) {
      const s = tracker({ h: { p: { forecast: 100.01 }, pays: { PAY1: P(33.34, '2026-12-01', { rcv: '2026-12-01', got, full: true }), PAY2: P(33.33, '2027-01-29'), PAY3: P(33.34, '2027-02-28') } }, m1: { p: { resp: 'ก' } }, m2: { p: { resp: 'ข' } }, m3: { p: { resp: 'ค' } } });
      s.jqt = { h: { title: 'CFP', at: AT, by: 'x' } };
      s.jqm = Object.fromEntries(['m1', 'm2', 'm3'].map((m, i) => [`h/${m}`, { share: null, pct: null, at: `2026-10-01T03:00:0${i}.000Z`, by: 'x' }]));
      const [h] = rowsOf(s), of = (resp: string) => owedRows(s, ofEveryYear(s, normSalesFilter({ year: '2569', resp, money: 'cash' }), T), T, true)[0];
      const parts = ['ก', 'ข', 'ค'].map(of), cents = (x: number) => Math.round(x * 100);
      expect([h.total, h.got, h.owed, h.off]).toEqual([100.01, got, 66.67, Math.round((33.34 - got) * 100) / 100]);
      for (const p of parts) expect(cents(p.got) + cents(p.owed) + cents(p.off)).toBe(cents(p.total));
      for (const k of ['total', 'got', 'owed', 'off'] as const) expect(parts.reduce((a, p) => a + cents(p[k]), 0), k).toBe(cents(h[k]));
    }
  });
});

describe('the sum under the title', () => {
  const s = () => tracker({
    a: HALF,
    late: { p: { forecast: 20000 }, pays: { PAY1: P(20000, '2026-12-01') } },
    old: { p: { year: '2568', forecast: 7000 }, pays: { PAY1: P(7000, '2026-01-15') } },
    none: { p: { forecast: 30000, actual: 5000 }, steps: { PAY1: '2026-12-01' } },
    shut: { p: { forecast: 8000, jobStatus: 'closed', closedDate: '2026-12-01' }, pays: { PAY1: P(8000, '2027-01-10') } },
    // paid in full on a day nobody wrote down: it owes nothing
    nodate: { p: { forecast: 9000, actual: 9000 } },
  });
  it('how many jobs, and the money in all, received, owed, late, undated and of closed jobs', () => {
    expect(owedSum(rowsOf(s()))).toEqual({ jobs: 5, total: 165000, got: 55000, owed: 110000, owedAll: 110000, late: 27000, undated: 25000, closed: 8000 });
  });
  it('is the money the cards count as owed: every year’s plan, and what has no due date', () => {
    const S = s(), lines = cashLines(S, all(S), T), sum = owedSum(rowsOf(S));
    expect(lines.filter((l) => l.kind === 'owed').reduce((a, l) => a + l.amt, 0)).toBe(sum.owed);
    const cards = ['2568', '2569', '2570'].map((y) => cashKpis(cashYear(lines, y), y, T));
    expect(cards.reduce((a, k) => a + k.plan + k.undated, 0)).toBe(sum.owed);
    expect(cards.reduce((a, k) => a + k.late, 0)).toBe(sum.late);
    expect(cards.reduce((a, k) => a + k.undated, 0)).toBe(sum.undated);
    expect(cards.reduce((a, k) => a + k.gotNoDay, 0)).toBe(9000);
    // and the Sales Tracker's card, closed jobs in it
    expect(receivables(S, all(S), T)).toMatchObject({ receivable: sum.owed, late: sum.late });
  });
});

describe('what is late on closed jobs, which the Sales Tracker’s table does not list', () => {
  const SHUT = { jobStatus: 'closed' as const, closedDate: '2026-10-13' };
  const lines = (jobs: Record<string, Job>) => { const s = tracker(jobs); return jointCashLines(s, all(s), T); };
  it('each of them once with all that is late, the most money first; not what is to come, has no date, came in, or is of an open job', () => {
    const got = lateClosed(lines({
      two: { p: { forecast: 35000, ...SHUT }, pays: { PAY1: P(10000, '2026-04-13'), PAY2: P(5000, '2026-05-13'), PAY3: P(20000, '2027-01-13') } },
      most: { p: { forecast: 90000, ...SHUT }, pays: { PAY1: P(20000, '2026-03-01', { rcv: '2026-03-01' }), PAY2: P(70000, '2026-04-13') } },
      noday: { p: { forecast: 80000, ...SHUT } },
      open: { p: { forecast: 60000 }, pays: { PAY1: P(60000, '2026-04-13') } },
      lost: { p: { forecast: 50000, ...SHUT }, res: 'NO', pays: { PAY1: P(50000, '2026-04-13') } },
    }));
    expect(got.map((r) => [r.deal.id, r.amt])).toEqual([['most', 70000], ['two', 15000]]);
  });
  it('due today is not late yet; of the same money, by name', () => {
    const one = (due: string): Job => ({ p: { forecast: 1000, ...SHUT }, pays: { PAY1: P(1000, due) } });
    expect(lateClosed(lines({ b: one('2026-12-28'), today: one(T), a: one('2026-12-01') })).map((r) => r.deal.id)).toEqual(['a', 'b']);
    expect(lateClosed([])).toEqual([]);
  });
});

describe('the page’s filter, whatever year a job is of', () => {
  it('a person’s jobs of every year; without a filter every job', () => {
    const s = tracker({ a: HALF, b: { p: { resp: 'มกร', forecast: 3000 } }, c: { p: { resp: 'มกร', year: '2568', forecast: 4000 } } });
    const F = (x: object) => normSalesFilter({ year: '2569', money: 'cash', ...x });
    expect(ofEveryYear(s, F({ resp: 'มกร' }), T).map((d) => d.id).sort()).toEqual(['b', 'c']);
    expect(ofEveryYear(s, F({}), T).map((d) => d.id).sort()).toEqual(['a', 'b', 'c']);
    // (the page's own lines of the year are among them)
    expect(viewCashLines(s, F({ resp: 'มกร' }), T, filterDeals(s, F({ resp: 'มกร' }), T)).map((l) => l.deal.id)).toEqual(['b']);
  });
  it('หมวด, SOURCE, REFERRAL and บริการ in the same way, and two of them together', () => {
    const s = tracker({
      a: { p: { section: 'TGO', source: ['เพจ'], service: ['CFO'], forecast: 1000 } },
      b: { p: { section: 'Depa', source: ['เพจ'], referral: 'คุณเอ', service: ['CFP'], year: '2568', forecast: 2000 } },
      c: { p: { section: 'Depa', source: ['เว็บ'], service: ['CFO'], year: '2567', forecast: 3000 } },
    });
    const through = (x: object) => ofEveryYear(s, normSalesFilter({ year: '2569', money: 'cash', ...x }), T).map((d) => d.id).sort().join(' ');
    expect([through({ section: 'Depa' }), through({ source: 'เพจ' }), through({ referral: 'คุณเอ' }), through({ service: 'CFO' }), through({ section: 'Depa', source: 'เพจ' })]).toEqual(['b c', 'a b', 'b', 'a c', 'b']);
  });
});

describe('a long tracker', () => {
  it('the installments are listed as often for forty jobs as for four', () => {
    const listed = (n: number) => {
      const s = tracker(Object.fromEntries(Array.from({ length: n }, (_, i) => ['j' + i, HALF])));
      let times = 0;
      s.pays = new Proxy(s.pays!, { ownKeys: (t) => (times++, Reflect.ownKeys(t)) });
      expect(rowsOf(s)).toHaveLength(n);
      return times;
    };
    expect(listed(40)).toBe(listed(4));
  });
});

describe('money planned on a job nobody has answered yet (owner, 29 Dec 2569, asked if it is ค้างรับ: yes to "ไม่นับ แต่แสดงเป็นอีกยอดแยกกัน")', () => {
  const plan = (...ls: [number, string][]) => Object.fromEntries(ls.map(([amt, due], i) => [`PAY${i + 1}`, P(amt, due)]));
  const asked = (s: SalesState) => askedRows(s, all(s), T);
  const s = () => {
    const S = tracker({
      won: { pays: plan([500, '2027-01-10']) },
      quoted: { res: '', p: { forecast: 3000 }, steps: { QUOTATION: '2026-12-01' }, pays: plan([1000, '2027-03-31'], [2000, '2027-01-31']) },
      note: { res: 'รอผล', pays: plan([4000, '']) },
      fresh: { res: '', pays: plan([700, '2028-02-01']) },
      no: { res: 'NO', pays: plan([60, '2027-01-01']) },
      waits: { res: '', pays: plan([70, '2027-01-01']) },
      shut: { res: '', p: { jobStatus: 'closed' }, pays: plan([80, '2027-01-01']) },
      bare: { res: '', p: { forecast: 9000 } },
    });
    S.steps[`waits/${STATUS_KEY}`] = markRec({ st: 'wait', day: '2027-01-20', why: 'งบปีหน้า' });
    return S;
  };
  it('has the jobs without an answer that have a plan of payments: not one won, lost, Waiting or closed, nor one with a Forecast alone', () => {
    expect(asked(s()).map((r) => [r.deal.id, r.owed, r.lines.map((l) => l.date)])).toEqual([['quoted', 3000, ['2027-01-31', '2027-03-31']], ['fresh', 700, ['2028-02-01']], ['note', 4000, ['']]]);
  });
  it('is no part of who owes, nor of Cashflow', () => {
    const S = s();
    expect(ids(S)).toEqual(['won']);
    expect(cashLines(S, all(S), T).map((l) => l.deal.id)).toEqual(['won']);
  });
  it('is in the year it is due in, without a date in the one of its job', () => {
    const of = (y: string) => inYear(asked(s()), y).map((r) => [r.deal.id, r.owed]);
    expect(of('2570')).toEqual([['quoted', 3000]]);
    expect(of('2571')).toEqual([['fresh', 700]]);
    expect(of('2569')).toEqual([['note', 4000]]);
  });
  it('holds what is not received alone, and leaves with the answer', () => {
    const S = s();
    S.pays!['quoted/PAY2'].rcv = '2026-12-20';
    expect(asked(S).find((r) => r.deal.id === 'quoted')!.owed).toBe(1000);
    S.steps['quoted/CLOSED DEAL'] = { d: T, n: 'YES' };
    expect(asked(S).map((r) => r.deal.id)).toEqual(['fresh', 'note']);
    expect(rowsOf(S).find((r) => r.deal.id === 'quoted')!.owed).toBe(1000);
  });
  it('of a joint quotation it is one row, its payer’s; through a person’s filter the part of their companies', () => {
    const S = tracker({ h: { res: '', p: { client: 'Company P', resp: 'หมิว', forecast: 60000 }, pays: plan([60000, '2027-01-29']) }, m1: { res: '', pays: plan([5000, '2027-01-29']) }, m2: { res: '', p: { resp: 'มกร' } }, m3: { res: '', p: { resp: 'มกร' } } });
    S.jqt = { h: { title: 'CFP', at: AT, by: 'x' } };
    S.jqm = Object.fromEntries(['m1', 'm2', 'm3'].map((m, i) => [`h/${m}`, { share: null, pct: i ? null : 50, at: `2026-10-01T03:00:0${i}.000Z`, by: 'x' }]));
    expect(asked(S).map((r) => [r.deal.id, r.owed, r.joint])).toEqual([['h', 60000, { members: 3, title: 'CFP' }]]);
    const F = normSalesFilter({ year: '2569', resp: 'มกร', money: 'cash' });
    expect(askedRows(S, ofEveryYear(S, F, T), T, true).map((r) => [r.deal.id, r.owed, r.joint])).toEqual([['h', 30000, { members: 3, title: 'CFP', part: 2, keep: ['m2', 'm3'] }]]);
  });
  it('knows a day that is so long after the answer', () => {
    const S = tracker({ a: { res: '', pays: { PAY1: P(100, '', { rel: 30 }), PAY2: P(200, '') } } });
    expect(asked(S)[0].lines.map((l) => [l.date, l.rel])).toEqual([['', 30], ['', null]]);
  });
});
