/**
 * One installment paid on several days: each payment counts on the day it came in (lib/receipts.ts, read by
 * lib/sales.ts lineView, cashLines, receivedOf and basisDates). A payment is a document counted at the
 * installment, or an amount recorded by hand.
 */
import { describe, expect, it } from 'vitest';
import {
  basisDates, cashKpis, cashLines, cashYear, dealMoney, emptySales, jointCashLines, newDeal, planOf, receivedIn, receivedOf,
  type DealDoc, type PayLine, type SalesState,
} from './sales';

const TODAY = '2026-10-20';
const L = (p: Partial<PayLine> = {}): PayLine => ({ amt: null, pct: null, due: '', rel: null, how: 'transfer', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: '2026-09-01T03:00:00.000Z', by: 'หมิว', ...p });
/** A won deal "x"; the documents are attached in the order given, a day apart from 1 Sep. */
function mk(o: { steps?: Record<string, [string, string]>; docs?: (Partial<DealDoc> & { id: string })[]; pays?: Record<string, Partial<PayLine>>; forecast?: number | null } = {}) {
  const s: SalesState = emptySales();
  s.deals.x = newDeal({ id: 'x', client: 'บริษัท ทดสอบ จำกัด', year: '2569', forecast: o.forecast ?? null }, 'หมิว', '2026-08-01T03:00:00.000Z');
  Object.entries({ 'CLOSED DEAL': ['2026-08-20', 'YES'] as [string, string], ...o.steps }).forEach(([k, [d, n]]) => (s.steps['x/' + k] = { d, n }));
  (o.docs || []).forEach((x, i) => {
    s.docs['x/' + x.id] = { deal: 'x', kind: 'receipt', name: x.id + '.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: '', docDate: '', amount: null, target: 'actual', detected: null, basis: 'total', stage: 'PAY1', at: `2026-09-0${i + 1}T03:00:00.000Z`, by: 'ปลา', ...x };
  });
  Object.entries(o.pays || {}).forEach(([k, v]) => (s.pays['x/' + k] = L(v)));
  return s;
}
const line = (s: SalesState, today = TODAY) => planOf(s, s.deals.x, today)!.lines[0];
/** The payments of the installment as [day, amount, whose]. */
const days = (s: SalesState, today = TODAY) => line(s, today).receipts.map((r) => [r.d, r.amt, r.doc?.id || 'by hand']);
/** The lines of money that came in, as [day, amount]. */
const got = (s: SalesState, today = TODAY) => cashLines(s, Object.values(s.deals), today).filter((l) => l.kind === 'got').map((l) => [l.date, l.amt]);

describe('one payment: the day it always had', () => {
  it('a document counts on its step’s date, else on its own; money recorded by hand on the day recorded', () => {
    const doc = { id: 'a', amount: 100, docDate: '2026-09-28' };
    expect(days(mk({ steps: { PAY1: ['2026-10-02', 'ใบเสร็จ'] }, docs: [doc], pays: { PAY1: { amt: 100 } } }))).toEqual([['2026-10-02', 100, 'a']]);
    expect(days(mk({ docs: [doc], pays: { PAY1: { amt: 100 } } }))).toEqual([['2026-09-28', 100, 'a']]);
    expect(days(mk({ steps: { PAY1: ['2026-12-01', 'นัด'] }, docs: [{ id: 'a', amount: 100 }], pays: { PAY1: { amt: 100 } } }))).toEqual([['2026-09-01', 100, 'a']]); // a planned day is no day of money; no date on it: the day attached
    const hand = mk({ steps: { PAY1: ['2026-09-30', 'รับชำระแล้ว 100 บาท'] }, pays: { PAY1: { amt: 100, rcv: '2026-10-03' } } });
    expect(days(hand)).toEqual([['2026-10-03', 100, 'by hand']]);
    expect(line(hand).rcvDate).toBe('2026-10-03');
  });
  it('nothing received: no payment', () => {
    expect(days(mk({ pays: { PAY1: { amt: 100 } } }))).toEqual([]);
    expect(line(mk({ pays: { PAY1: { amt: 100 } } })).rcvDate).toBe('');
  });
  it('a document in place of the hand receipt: one payment, on the step’s date as before', () => {
    const s = mk({ steps: { PAY1: ['2026-10-03', 'รับชำระแล้ว 100 บาท'] }, docs: [{ id: 'a', amount: 98, docDate: '2026-10-05' }], pays: { PAY1: { amt: 100, rcv: '2026-10-03' } } });
    expect(days(s)).toEqual([['2026-10-03', 98, 'a']]);
  });
});

describe('several payments: each on the day it came in', () => {
  it('part by hand in September, the rest by a receipt in October (P1-03)', () => {
    const s = mk({
      steps: { PAY1: ['2026-09-30', 'รับชำระแล้ว 40,000 บาท | โอน'] },
      docs: [{ id: 'a', amount: 60000, docDate: '2026-10-05', at: '2026-10-05T03:00:00.000Z' }],
      pays: { PAY1: { amt: 100000, due: '2026-09-30', rcv: '2026-09-30', got: 40000, add: true } },
    });
    expect(days(s)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'a']]);
    expect(line(s)).toMatchObject({ got: 100000, status: 'paid', left: 0, handGot: 40000, rcvDate: '2026-10-05' });
    expect(got(s)).toEqual([['2026-09-30', 40000], ['2026-10-05', 60000]]);
    const Y = cashYear(cashLines(s, [s.deals.x], TODAY), '2569');
    expect([Y.months[8].got, Y.months[9].got, Y.totals.got]).toEqual([40000, 60000, 100000]);
    expect(cashKpis(Y, '2569', TODAY)).toMatchObject({ got: 100000, gotN: 2, lastGot: '2026-10-05' });
    expect(receivedIn(s, [s.deals.x], { from: '2026-09-01', to: '2026-09-30' }, TODAY)).toBe(40000);
    expect(receivedIn(s, [s.deals.x], { from: '2026-10-01', to: '2026-10-31' }, TODAY)).toBe(60000);
    expect(receivedOf(s, s.deals.x, TODAY).map((x) => [x.date, x.amt, x.doc?.id ?? null])).toEqual([['2026-09-30', 40000, null], ['2026-10-05', 60000, 'a']]);
    expect(dealMoney(s, s.deals.x)).toMatchObject({ actual: 100000, hand: 40000 });
  });
  it('two receipts: the one that dated the step keeps that date, the next its own', () => {
    const docs = [{ id: 'a', amount: 40000, docDate: '2026-09-28', auto: { stage: 'PAY1', n: 'ใบเสร็จ | 40,000 บาท', d: '2026-09-28' } }, { id: 'b', amount: 60000, docDate: '2026-10-05' }];
    const s = mk({ steps: { PAY1: ['2026-09-28', 'ใบเสร็จ | 40,000 บาท'] }, docs, pays: { PAY1: { amt: 100000 } } });
    expect(got(s)).toEqual([['2026-09-28', 40000], ['2026-10-05', 60000]]);
    // the day put right at the step moves the payment that dated it, and no other
    s.steps['x/PAY1'].d = '2026-09-30';
    expect(got(s)).toEqual([['2026-09-30', 40000], ['2026-10-05', 60000]]);
    // whichever was attached first: the step is the one's that filled it in
    const t = mk({ steps: { PAY1: ['2026-10-05', 'ใบเสร็จ | 60,000 บาท'] }, docs: [{ ...docs[0], auto: undefined }, { ...docs[1], auto: { stage: 'PAY1', n: 'ใบเสร็จ | 60,000 บาท', d: '2026-10-05' } }], pays: { PAY1: { amt: 100000 } } });
    expect(got(t)).toEqual([['2026-09-28', 40000], ['2026-10-05', 60000]]);
  });
  it('a step with a note of one’s own: its date is the first receipt’s, as it was before the second came', () => {
    const a = { id: 'a', amount: 40000, docDate: '2026-09-28' }, b = { id: 'b', amount: 60000, docDate: '2026-10-05' };
    const one = mk({ steps: { PAY1: ['2026-09-30', 'ลูกค้าโอนแล้ว'] }, docs: [a], pays: { PAY1: { amt: 100000 } } });
    expect(got(one)).toEqual([['2026-09-30', 40000]]);
    expect(got(mk({ steps: { PAY1: ['2026-09-30', 'ลูกค้าโอนแล้ว'] }, docs: [a, b], pays: { PAY1: { amt: 100000 } } }))).toEqual([['2026-09-30', 40000], ['2026-10-05', 60000]]);
  });
  it('a day printed on a receipt that has not come yet is not a day of money: the day it was attached', () => {
    const s = mk({ steps: { PAY1: ['2026-09-28', 'ใบเสร็จ'] }, docs: [{ id: 'a', amount: 40 }, { id: 'b', amount: 60, docDate: '2026-12-31' }, { id: 'c', amount: 5 }], pays: { PAY1: { amt: 105 } } });
    expect(days(s)).toEqual([['2026-09-02', 60, 'b'], ['2026-09-03', 5, 'c'], ['2026-09-28', 40, 'a']]);
    expect(line(s).rcvDate).toBe('2026-09-28');
  });
  it('a document about to be attached (previewed, no day of its own yet) counts today', () => {
    const s = mk({ steps: { PAY1: ['2026-09-30', 'รับชำระแล้ว 40 บาท'] }, docs: [{ id: 'a', amount: 60, at: '9999-12-31T00:00:00.000Z' }], pays: { PAY1: { amt: 100, rcv: '2026-09-30', got: 40, add: true } } });
    expect(days(s)).toEqual([['2026-09-30', 40, 'by hand'], [TODAY, 60, 'a']]);
    s.pays['x/PAY1'] = L({ amt: 100 });
    s.steps['x/PAY1'] = { d: '', n: '' };
    expect(days(s)).toEqual([[TODAY, 60, 'a']]);
  });
  it('payments of one day are one line of money', () => {
    const s = mk({ steps: { PAY1: ['2026-10-05', 'รับชำระแล้ว 40 บาท'] }, docs: [{ id: 'a', amount: 30, docDate: '2026-10-05' }, { id: 'b', amount: 30, docDate: '2026-10-08' }], pays: { PAY1: { amt: 100, rcv: '2026-10-05', got: 40, add: true } } });
    expect(line(s).receipts).toHaveLength(3);
    expect(got(s)).toEqual([['2026-10-05', 70], ['2026-10-08', 30]]);
    const ls = cashLines(s, [s.deals.x], TODAY);
    expect(ls.map((l) => l.doc?.id)).toEqual(['a', 'b']);
    expect(new Set(ls.map((l) => l.id)).size).toBe(2);
  });
  it('part paid: what came in by its days, what is left on the due date', () => {
    const s = mk({ steps: { PAY1: ['2026-09-30', 'รับชำระแล้ว 40 บาท'] }, docs: [{ id: 'a', amount: 25, docDate: '2026-10-05' }], pays: { PAY1: { amt: 100, due: '2026-11-15', rcv: '2026-09-30', got: 40, add: true } } });
    expect(cashLines(s, [s.deals.x], TODAY).map((l) => [l.kind, l.date, l.amt])).toEqual([['got', '2026-09-30', 40], ['got', '2026-10-05', 25], ['owed', '2026-11-15', 35]]);
  });
  it('the year of each payment is its own', () => {
    const s = mk({ steps: { PAY1: ['2026-12-28', 'รับชำระแล้ว 40 บาท'] }, docs: [{ id: 'a', amount: 60, docDate: '2027-01-05' }], pays: { PAY1: { amt: 100, rcv: '2026-12-28', got: 40, add: true } } });
    const ls = cashLines(s, [s.deals.x], '2027-01-10');
    expect([cashYear(ls, '2569').totals.got, cashYear(ls, '2570').totals.got]).toEqual([40, 60]);
  });
  it('to the satang: the days add up to what the installment got', () => {
    const s = mk({ steps: { PAY1: ['2026-09-30', 'รับชำระแล้ว 61,730.77 บาท'] }, docs: [{ id: 'a', amount: 60000, docDate: '2026-10-05' }, { id: 'b', amount: 0.1, docDate: '2026-10-06' }, { id: 'c', amount: 0.2, docDate: '2026-10-06' }], pays: { PAY1: { amt: 121731.07, rcv: '2026-09-30', got: 61730.77, add: true } } });
    expect(got(s)).toEqual([['2026-09-30', 61730.77], ['2026-10-05', 60000], ['2026-10-06', 0.3]]);
    expect(line(s).got).toBe(121731.07);
  });
  it('a document of 0 baht is no payment of its own', () => {
    const s = mk({ steps: { PAY1: ['2026-09-30', 'ใบเสร็จ'] }, docs: [{ id: 'a', amount: 100 }, { id: 'z', amount: 0, docDate: '2026-10-05' }], pays: { PAY1: { amt: 100 } } });
    expect(got(s)).toEqual([['2026-09-30', 100]]);
    expect(line(s).rcvDate).toBe('2026-09-30');
  });
  it('money recorded by hand that receipts took the place of: not counted; its day is the receipt’s of that amount', () => {
    const s = mk({
      steps: { PAY1: ['2026-09-30', 'รับชำระแล้ว 40,000 บาท | โอน'] },
      docs: [{ id: 'rest', amount: 60000, docDate: '2026-10-05' }, { id: 'first', amount: 40000, docDate: '2026-10-07' }],
      pays: { PAY1: { amt: 100000, rcv: '2026-09-30', got: 40000 } },
    });
    expect(days(s)).toEqual([['2026-09-30', 40000, 'first'], ['2026-10-05', 60000, 'rest']]);
    expect(line(s)).toMatchObject({ got: 100000, hand: false, handGot: 0 });
    // none of that amount: the first receipt attached, as it was alone
    s.docs['x/first'].amount = 35000;
    expect(days(s)).toEqual([['2026-09-30', 60000, 'rest'], ['2026-10-07', 35000, 'first']]);
  });
  it('the step’s date typed for a receipt, money by hand beside it: the receipt keeps it', () => {
    const s = mk({ steps: { PAY1: ['2026-10-07', 'ลูกค้าโอนวันที่ 7'] }, docs: [{ id: 'a', amount: 60, docDate: '2026-10-05' }], pays: { PAY1: { amt: 100, rcv: '2026-09-30', got: 40, add: true } } });
    expect(days(s)).toEqual([['2026-09-30', 40, 'by hand'], ['2026-10-07', 60, 'a']]);
    // …unless it is the day of the money by hand
    s.steps['x/PAY1'] = { d: '2026-09-30', n: 'โอนผ่านกสิกร' };
    expect(days(s)).toEqual([['2026-09-30', 40, 'by hand'], ['2026-10-05', 60, 'a']]);
  });
});

describe('a job without a plan', () => {
  const docs = [{ id: 'a', amount: 40000, docDate: '2026-09-28', auto: { stage: 'PAY1', n: 'ใบเสร็จ | 40,000 บาท', d: '2026-09-28' } }, { id: 'b', amount: 60000, docDate: '2026-10-05' }];
  it('two receipts at one PAY step: the step’s date is the first one’s, the second counts on its own', () => {
    const s = mk({ steps: { PAY1: ['2026-09-28', 'ใบเสร็จ | 40,000 บาท'] }, docs, forecast: 100000 });
    expect(got(s)).toEqual([['2026-09-28', 40000], ['2026-10-05', 60000]]);
    expect(basisDates(s, s.deals.x, 'paid', TODAY).map((x) => [x.d, x.what, x.amt])).toEqual([['2026-10-05', 'PAY | 60,000', 60000], ['2026-09-28', 'PAY | 40,000', 40000]]);
  });
  it('one receipt a step: on the step’s date as before', () => {
    const s = mk({ steps: { PAY1: ['2026-09-30', 'ใบเสร็จ'], PAY2: ['2026-10-10', 'ใบเสร็จ'] }, docs: [docs[0], { ...docs[1], stage: 'PAY2' }], forecast: 100000 });
    expect(got(s)).toEqual([['2026-09-30', 40000], ['2026-10-10', 60000]]);
  });
});

describe('the filters and lists that read the same days', () => {
  it('received between two dates: one entry for each day of an installment', () => {
    const s = mk({ steps: { PAY1: ['2026-09-30', 'รับชำระแล้ว 40,000 บาท'] }, docs: [{ id: 'a', amount: 60000, docDate: '2026-10-05' }], pays: { PAY1: { amt: 100000, rcv: '2026-09-30', got: 40000, add: true } } });
    expect(basisDates(s, s.deals.x, 'paid', TODAY).map((x) => [x.d, x.what, x.amt])).toEqual([['2026-10-05', 'PAY | 60,000', 60000], ['2026-09-30', 'PAY | 40,000', 40000]]);
  });
  it('a joint quotation under a filter: each day’s part, adding up to the part of the whole', () => {
    const s = mk({ steps: { PAY1: ['2026-09-30', 'รับชำระแล้ว 40,000 บาท'] }, docs: [{ id: 'a', amount: 60000, docDate: '2026-10-05' }], pays: { PAY1: { amt: 100000, rcv: '2026-09-30', got: 40000, add: true } } });
    s.jqt = { x: { title: 'QT', at: '', by: '' } };
    s.jqm = {};
    for (const [id, share] of [['m1', 25000], ['m2', 75000]] as const) {
      s.deals[id] = newDeal({ id, client: id, year: '2569' }, 'หมิว', '2026-08-01T03:00:00.000Z');
      s.jqm['x/' + id] = { share, pct: null, at: '', by: '' };
    }
    const ls = jointCashLines(s, [s.deals.m1], TODAY, true).filter((l) => l.kind === 'got');
    expect(ls.map((l) => [l.date, l.amt])).toEqual([['2026-09-30', 10000], ['2026-10-05', 15000]]);
  });
});
