/**
 * ค้างรับรายลูกค้า under the Cashflow cards (owner, 29 Dec 2569: "บ. A ต้องจ่าย 100k แต่จ่ายมาแล้ว 50k อีก 50k ค้างรับอยู่ แล้วมีวันที่
 * บอกด้วย", "ยอดที่ค้างรับเป็นของใครบ้าง ทำตารางตรงนั้นให้หน่อย"). Made-up companies and amounts.
 */
import { describe, expect, it } from 'vitest';
import { cashKpis, cashLines, cashYear, emptySales, filterDeals, newDeal, normSalesFilter, receivables, type Deal, type PayLine, type SalesState } from './sales';
import { viewCashLines } from './joint';
import { ofEveryYear, owedRows, owedSum } from './owed';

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
    expect([r.deal.id, r.total, r.got, r.lastGot, r.owed, r.off]).toEqual(['a', 100000, 50000, '2026-12-08', 50000, 0]);
    expect(r.lines.map((l) => [l.n, l.of, l.amt, l.date, l.status])).toEqual([[2, 2, 50000, '2027-01-29', 'wait']]);
  });
  it('without a payment plan: the Forecast, what came in of it, the rest with no due date', () => {
    const [r] = rowsOf(tracker({ a: { p: { forecast: 100000, actual: 40000 }, steps: { PAY1: '2026-12-01' } } }));
    expect([r.total, r.got, r.lastGot, r.owed, r.off]).toEqual([100000, 40000, '2026-12-01', 60000, 0]);
    expect(r.lines.map((l) => [l.n, l.amt, l.date])).toEqual([[0, 60000, '']]);
  });
  it('several amounts received: how many, and the last day', () => {
    const [r] = rowsOf(tracker({ a: { p: { forecast: 90000 }, pays: { PAY1: P(30000, '2026-10-10', { rcv: '2026-11-20' }), PAY2: P(30000, '2026-11-10', { rcv: '2026-11-12' }), PAY3: P(30000, '2027-01-29') } } }));
    expect([r.got, r.gotN, r.lastGot]).toEqual([60000, 2, '2026-11-20']);
    expect(rowsOf(tracker({ a: HALF }))[0].gotN).toBe(1);
  });
  it('nothing received yet: 0 and no day', () => {
    const [r] = rowsOf(tracker({ a: { p: { forecast: 9000 } } }));
    expect([r.total, r.got, r.lastGot, r.owed]).toEqual([9000, 0, '', 9000]);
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
  });
});

describe('the sum under the title', () => {
  const s = () => tracker({
    a: HALF,
    late: { p: { forecast: 20000 }, pays: { PAY1: P(20000, '2026-12-01') } },
    old: { p: { year: '2568', forecast: 7000 }, pays: { PAY1: P(7000, '2026-01-15') } },
    none: { p: { forecast: 30000, actual: 5000 }, steps: { PAY1: '2026-12-01' } },
    shut: { p: { forecast: 8000, jobStatus: 'closed', closedDate: '2026-12-01' }, pays: { PAY1: P(8000, '2027-01-10') } },
  });
  it('how many jobs, and the money in all, received, owed, late, undated and of closed jobs', () => {
    expect(owedSum(rowsOf(s()))).toEqual({ jobs: 5, total: 165000, got: 55000, owed: 110000, late: 27000, undated: 25000, closed: 8000 });
  });
  it('is the money the cards count: every year’s ค้างรับ and what has no date', () => {
    const S = s(), lines = cashLines(S, all(S), T), sum = owedSum(rowsOf(S));
    const cards = ['2568', '2569', '2570'].map((y) => cashKpis(cashYear(lines, y), y, T));
    expect(cards.reduce((a, k) => a + k.owed + k.undated, 0)).toBe(sum.owed);
    expect(cards.reduce((a, k) => a + k.late, 0)).toBe(sum.late);
    expect(cards.reduce((a, k) => a + k.undated, 0)).toBe(sum.undated);
    // and the Sales Tracker's KPI, which leaves closed jobs out
    expect(receivables(S, all(S), T).receivable).toBe(sum.owed - sum.closed);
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
});
