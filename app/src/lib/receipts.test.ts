/**
 * One installment paid on several days: each payment counts on the day it came in (lib/receipts.ts, read by
 * lib/sales.ts lineView, cashLines, receivedOf and basisDates). A payment is a document counted at the
 * installment, or an amount recorded by hand.
 */
import { describe, expect, it } from 'vitest';
import { dayPut, editParts, handParts, handsNow, partsEdit, withHands } from './receipts';
import {
  basisDates, cashKpis, cashLines, cashYear, dealMoney, emptySales, jointCashLines, newDeal, paidDocs, paidNote, paysAt, planOf, receivedIn, receivedOf, stepDay, stepOf, toPay,
  type DealDoc, type HandPart, type PayLine, type SalesState,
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
  it('two that each filled the step in (one by an account that may not write there, or two people at once): the date is that of the one whose note stands there', () => {
    const auto = (n: string, d: string) => ({ auto: { stage: 'PAY1', n, d } });
    const docs = [{ id: 'a', amount: 40000, docDate: '2026-09-28', ...auto('ใบเสร็จ | 40,000 บาท', '2026-09-28') }, { id: 'b', amount: 60000, docDate: '2026-10-05', ...auto('ใบเสร็จ | 60,000 บาท', '2026-10-05') }];
    expect(got(mk({ steps: { PAY1: ['2026-10-05', 'ใบเสร็จ | 60,000 บาท'] }, docs, pays: { PAY1: { amt: 100000 } } }))).toEqual([['2026-09-28', 40000], ['2026-10-05', 60000]]);
    expect(got(mk({ steps: { PAY1: ['2026-09-29', 'ใบเสร็จ | 40,000 บาท'] }, docs, pays: { PAY1: { amt: 100000 } } }))).toEqual([['2026-09-29', 40000], ['2026-10-05', 60000]]);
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

const P = (id: string, d: string, amt: number, x: Partial<HandPart> = {}): HandPart => ({ id, d, amt, how: 'transfer', at: d + 'T03:00:00.000Z', by: 'หมิว', ...x });
/** An installment of 100,000 paid by hand twice: 40,000 on 30 Sep and 60,000 on 5 Oct. */
const TWO: Partial<PayLine> = { amt: 100000, due: '2026-09-30', rcv: '2026-10-05', got: 100000, parts: [P('h', '2026-09-30', 40000), P('p2', '2026-10-05', 60000, { how: 'cheque' })] };
const NOTE: Record<string, [string, string]> = { PAY1: ['2026-10-05', 'รับชำระแล้ว 100,000 บาท'] };

describe('money recorded by hand on several days (PayLine.parts)', () => {
  it('each amount counts on its own day', () => {
    const s = mk({ steps: NOTE, pays: { PAY1: TWO } });
    expect(days(s)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']]);
    expect(line(s).receipts.map((r) => r.id)).toEqual(['h', 'p2']);
    expect(line(s)).toMatchObject({ got: 100000, hand: true, handGot: 100000, status: 'paid', left: 0, rcvDate: '2026-10-05' });
    expect(got(s)).toEqual([['2026-09-30', 40000], ['2026-10-05', 60000]]);
    expect(dealMoney(s, s.deals.x)).toMatchObject({ actual: 100000, hand: 100000 });
    expect(receivedIn(s, [s.deals.x], { from: '2026-09-01', to: '2026-09-30' }, TODAY)).toBe(40000);
  });
  it('the receipt of one of them (HandPart.doc): that payment counts by the document, on the day it was recorded', () => {
    const doc = { id: 'a', amount: 40000, docDate: '2026-10-08', at: '2026-10-08T03:00:00.000Z' };
    const s = mk({ steps: NOTE, docs: [doc], pays: { PAY1: { ...TWO, got: 60000, add: true, parts: [{ ...TWO.parts![0], doc: 'a' }, TWO.parts![1]] } } });
    expect(days(s)).toEqual([['2026-09-30', 40000, 'a'], ['2026-10-05', 60000, 'by hand']]);
    expect(line(s).receipts.map((r) => r.id)).toEqual(['h', 'p2']);
    expect(line(s)).toMatchObject({ got: 100000, hand: true, handGot: 60000 });
    expect(dealMoney(s, s.deals.x)).toMatchObject({ actual: 100000, hand: 60000, acDocs: 1 });
    // the figure of the receipt is the one that counts
    s.docs['x/a'].amount = 38800;
    expect(days(s)).toEqual([['2026-09-30', 38800, 'a'], ['2026-10-05', 60000, 'by hand']]);
    // the receipt deleted, or no longer counted: the money recorded by hand counts again
    s.docs['x/a'].target = 'none';
    expect(days(s)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']]);
    delete s.docs['x/a'];
    expect(line(s)).toMatchObject({ got: 100000, handGot: 100000 });
    expect(dealMoney(s, s.deals.x)).toMatchObject({ actual: 100000, hand: 100000 });
  });
  it('every one with its receipt: nothing by hand is left', () => {
    const docs = [{ id: 'a', amount: 40000, docDate: '2026-09-30' }, { id: 'b', amount: 60000, docDate: '2026-10-06' }];
    const s = mk({ steps: NOTE, docs, pays: { PAY1: { ...TWO, got: 0, add: true, parts: [{ ...TWO.parts![0], doc: 'a' }, { ...TWO.parts![1], doc: 'b' }] } } });
    expect(days(s)).toEqual([['2026-09-30', 40000, 'a'], ['2026-10-05', 60000, 'b']]);
    expect(line(s)).toMatchObject({ got: 100000, hand: false, handGot: 0 });
    expect(dealMoney(s, s.deals.x)).toMatchObject({ actual: 100000, hand: 0 });
  });
  it('one receipt for both: its amount over their days, each as far as it goes, the last taking what is over', () => {
    const tied = (amount: number) => mk({ steps: NOTE, docs: [{ id: 'a', amount, docDate: '2026-10-06' }], pays: { PAY1: { ...TWO, got: 0, add: true, parts: TWO.parts!.map((x) => ({ ...x, doc: 'a' })) } } });
    expect(days(tied(100000))).toEqual([['2026-09-30', 40000, 'a'], ['2026-10-05', 60000, 'a']]);
    expect(got(tied(100000))).toEqual([['2026-09-30', 40000], ['2026-10-05', 60000]]);
    expect(days(tied(97000))).toEqual([['2026-09-30', 40000, 'a'], ['2026-10-05', 57000, 'a']]);
    expect(days(tied(103000))).toEqual([['2026-09-30', 40000, 'a'], ['2026-10-05', 63000, 'a']]);
    expect(days(tied(35000))).toEqual([['2026-09-30', 35000, 'a']]);
    expect(line(tied(97000))).toMatchObject({ got: 97000, hand: false, handGot: 0 });
  });
  it('beside another receipt: the step’s date is that of the money by hand, the receipt counts on its own', () => {
    const s = mk({ steps: { PAY1: ['2026-09-30', 'โอนเข้ากสิกร'] }, docs: [{ id: 'a', amount: 5000, docDate: '2026-10-08' }], pays: { PAY1: { ...TWO, amt: 105000, add: true } } });
    expect(days(s)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand'], ['2026-10-08', 5000, 'a']]);
  });
  it('a receipt a page of an older build attached in their place (not kept on top): it alone counts', () => {
    const s = mk({ steps: NOTE, docs: [{ id: 'a', amount: 100000, docDate: '2026-10-08' }], pays: { PAY1: TWO } });
    expect(days(s)).toEqual([['2026-10-05', 100000, 'a']]);
    expect(line(s)).toMatchObject({ got: 100000, hand: false, handGot: 0 });
  });
  it('a line an older build has written over since: what it says itself counts, not the amounts it did not know', () => {
    const old = (p: Partial<PayLine>) => days(mk({ steps: NOTE, pays: { PAY1: { ...TWO, ...p } } }));
    expect(old({ got: 90000 })).toEqual([['2026-10-05', 90000, 'by hand']]);
    expect(old({ rcv: '2026-10-01' })).toEqual([['2026-10-01', 100000, 'by hand']]);
    expect(old({ rcv: '', got: null })).toEqual([]);
  });
  it('to the satang', () => {
    const s = mk({ steps: NOTE, pays: { PAY1: { amt: 100.3, rcv: '2026-10-05', got: 100.3, parts: [P('h', '2026-09-30', 0.1), P('p2', '2026-10-01', 0.2), P('p3', '2026-10-05', 100)] } } });
    expect(line(s)).toMatchObject({ got: 100.3, handGot: 100.3, status: 'paid' });
    expect(got(s)).toEqual([['2026-09-30', 0.1], ['2026-10-01', 0.2], ['2026-10-05', 100]]);
  });
  it('the note of the step tells all that was recorded by hand, also what has its receipt since', () => {
    expect(paidNote(L(TWO))).toBe('รับชำระแล้ว 100,000 บาท'); // (paid in two ways: neither is named)
    expect(paidNote(L({ ...TWO, got: 60000, parts: [{ ...TWO.parts![0], doc: 'a' }, { ...TWO.parts![1], how: 'transfer' }] }))).toBe('รับชำระแล้ว 100,000 บาท · โอน'); // (saved texts keep the dot)
    expect(paidNote(L({ amt: 100, how: 'cash' }))).toBe('รับชำระแล้ว 100 บาท · เงินสด');
  });
});

describe('PayLine.parts as stored', () => {
  it('kept as they are; what cannot be read is left out', () => {
    const p = toPay({ ...L(TWO), parts: [...TWO.parts!, null, { id: '', d: '2026-10-01', amt: 5 }, { id: 'x', d: 'เมื่อวาน', amt: 5 }, { id: 'y', d: '2026-10-01', amt: 'ห้า' }, { id: 'z', d: '2026-10-01', amt: -5 }, { ...TWO.parts![1], amt: 1 }] })!;
    expect(p.parts).toEqual(TWO.parts);
    expect(toPay({ ...L(TWO), parts: [{ ...TWO.parts![0], doc: 'a', how: 'gold', more: 1 }, TWO.parts![1]] })!.parts![0]).toEqual({ id: 'h', d: '2026-09-30', amt: 40000, how: '', at: '2026-09-30T03:00:00.000Z', by: 'หมิว', doc: 'a' });
  });
  it('a line without them stays as it was', () => {
    expect(Object.keys(toPay(L({ amt: 5 }))!)).toEqual(Object.keys(L()));
    expect('parts' in toPay({ ...L(), parts: 'x' })!).toBe(false);
    expect('parts' in toPay({ ...L(), parts: [{ id: 'a/b', d: '2026-10-01', amt: 1 }] })!).toBe(false);
  });
});

describe('writing the amounts by hand (withHands)', () => {
  const none = () => false, all = () => true, [H, P2] = TWO.parts!;
  it('several: the list, and beside it what a build that does not know it reads', () => {
    expect(withHands(L({ ...TWO, rcv: '', got: null, parts: undefined }), [P2, H], none, false)).toEqual(L(TWO));
    // one left: it keeps its own day, its way and who recorded it
    expect(withHands(L(TWO), [P2], none, false)).toEqual(L({ ...TWO, got: 60000, parts: [P2] }));
    // none left: nothing by hand
    const none0 = withHands(L({ ...TWO, add: true }), [], none, true);
    expect(none0).toEqual(L({ amt: 100000, due: '2026-09-30' }));
    expect('parts' in none0).toBe(false);
  });
  it('what counts by its receipt is left out of the sum of the money by hand', () => {
    const tied = [{ ...H, doc: 'a' }, P2];
    expect(withHands(L({ amt: 100000 }), tied, (x) => x === 'a', true)).toMatchObject({ rcv: '2026-10-05', got: 60000, add: true, parts: tied });
    expect(withHands(L({ amt: 100000 }), tied, none, true)).toMatchObject({ got: 100000 }); // (that receipt no longer counts)
    expect(withHands(L({ amt: 100000 }), tied.map((x) => ({ ...x, doc: 'a' })), all, true)).toMatchObject({ got: 0 });
    expect(withHands(L(), [{ ...H, doc: 'a' }], all, true)).toMatchObject({ rcv: '2026-09-30', got: 0, parts: [{ ...H, doc: 'a' }] });
  });
  it('and reads back as written', () => {
    for (const has of [none, all, (x: string) => x === 'a'])
      for (const ps of [[H], [P2], [H, P2], [{ ...H, doc: 'a' }], [{ ...H, doc: 'a' }, P2], [{ ...H, doc: 'a' }, { ...P2, doc: 'b' }]])
        expect(handParts(toPay(JSON.parse(JSON.stringify(withHands(L(), ps, has, true)))))).toEqual(ps);
  });
});

describe('one more amount beside documents that took the place of the first (handsNow)', () => {
  const paid = (l: Partial<PayLine>, docs: (Partial<DealDoc> & { id: string })[], step: [string, string]) => {
    const s = mk({ steps: { PAY1: step }, docs, pays: { PAY1: { amt: 100000, ...l } } });
    return { ds: Object.values(s.docs), l: s.pays['x/PAY1'], st: s.steps['x/PAY1'] };
  };
  const HANDED: Partial<PayLine> = { rcv: '2026-09-30', got: 40000 };
  it('the first is that document’s money, on the day the document has counted until now', () => {
    const { ds, l, st } = paid(HANDED, [{ id: 'a', amount: 38800, docDate: '2026-10-03' }], ['2026-10-01', 'รับชำระแล้ว 40,000 บาท · โอน']);
    expect(handsNow(l, ds, st, 'PAY1', TODAY)).toEqual([{ id: 'h', d: '2026-10-01', amt: 40000, how: 'transfer', at: l.at, by: l.by, doc: 'a' }]);
  });
  it('of several documents, the one that had taken its place', () => {
    const { ds, l, st } = paid(HANDED, [{ id: 'a', amount: 60000, docDate: '2026-10-05' }, { id: 'b', amount: 40000, docDate: '2026-10-07' }], ['2026-09-30', 'รับชำระแล้ว 40,000 บาท']);
    expect(handsNow(l, ds, st, 'PAY1', TODAY)).toMatchObject([{ id: 'h', d: '2026-09-30', doc: 'b' }]);
  });
  it('kept on top, with no document there, or nothing by hand: as they are', () => {
    const top = paid({ ...HANDED, add: true }, [{ id: 'a', amount: 60000 }], ['2026-09-30', 'รับชำระแล้ว 40,000 บาท']);
    expect(handsNow(top.l, top.ds, top.st, 'PAY1', TODAY)).toEqual(handParts(top.l));
    const alone = paid(HANDED, [], ['2026-09-30', 'รับชำระแล้ว 40,000 บาท']);
    expect(handsNow(alone.l, [], alone.st, 'PAY1', TODAY)).toEqual(handParts(alone.l));
    expect(handsNow(L(), top.ds, top.st, 'PAY1', TODAY)).toEqual([]);
  });
});

describe('the day of one payment put right (dayPut)', () => {
  /** What is written, and the payments after it. */
  const put = (s: SalesState, of: string, d: string) => {
    const n = dayPut(s.pays['x/PAY1'] || null, paidDocs(s, 'x', 'PAY1'), stepOf(s, 'x', 'PAY1'), 'PAY1', TODAY, of, d, { at: '2026-10-20T03:00:00.000Z', by: 'ฝน' });
    if (!n) return null;
    if (n.line) s.pays['x/PAY1'] = n.line;
    if (n.doc) s.docs['x/' + n.doc.id] = n.doc;
    if (n.step) s.steps['x/PAY1'] = n.step;
    return { wrote: Object.keys(n), days: days(s) };
  };
  const two = (a: Partial<DealDoc> = {}) => mk({
    steps: { PAY1: ['2026-10-02', 'ใบเสร็จ'] },
    docs: [{ id: 'a', amount: 40, docDate: '2026-10-02', ...a }, { id: 'b', amount: 60, docDate: '2026-10-09' }],
    pays: { PAY1: { amt: 103, full: true, fullAt: 100 } },
  });
  it('a receipt that counts on its own day: that day', () => {
    const s = two();
    expect(put(s, 'b', '2026-10-07')).toEqual({ wrote: ['doc'], days: [['2026-10-02', 40, 'a'], ['2026-10-07', 60, 'b']] });
    expect(s.docs['x/b']).toMatchObject({ docDate: '2026-10-07', amount: 60 });
  });
  it('the receipt whose day is the step’s date: both, and the step’s note stays', () => {
    const s = two({ auto: { stage: 'PAY1', n: 'ใบเสร็จ', d: '2026-10-02' } });
    expect(put(s, 'a', '2026-09-30')).toEqual({ wrote: ['doc', 'step'], days: [['2026-09-30', 40, 'a'], ['2026-10-09', 60, 'b']] });
    expect(s.steps['x/PAY1']).toEqual({ d: '2026-09-30', n: 'ใบเสร็จ' });
    expect(s.docs['x/a'].auto).toEqual({ stage: 'PAY1', n: 'ใบเสร็จ', d: '2026-09-30' });
    // the only one of an installment paid in part
    const one = mk({ steps: { PAY1: ['2026-10-02', 'ใบเสร็จ'] }, docs: [{ id: 'a', amount: 40, docDate: '2026-10-02' }], pays: { PAY1: { amt: 100 } } });
    expect(put(one, 'a', '2026-09-30')).toEqual({ wrote: ['doc', 'step'], days: [['2026-09-30', 40, 'a']] });
  });
  it('money by hand, its receipt attached since or not: the day recorded, by whoever puts it right; the receipt keeps the day printed on it', () => {
    const s = mk({
      docs: [{ id: 'a', amount: 60, docDate: '2026-10-08' }],
      pays: { PAY1: { amt: 100, rcv: '2026-10-05', got: 40, add: true, parts: [{ id: 'h', d: '2026-09-30', amt: 40, how: 'transfer', at: '', by: 'หมิว' }, { id: 'b', d: '2026-10-05', amt: 60, how: 'cheque', at: '', by: 'ปลา', doc: 'a' }] } },
    });
    expect(put(s, 'b', '2026-10-04')).toEqual({ wrote: ['line'], days: [['2026-09-30', 40, 'by hand'], ['2026-10-04', 60, 'a']] });
    expect(s.docs['x/a'].docDate).toBe('2026-10-08');
    expect(s.pays['x/PAY1'].parts![1]).toEqual({ id: 'b', d: '2026-10-04', amt: 60, how: 'cheque', at: '2026-10-20T03:00:00.000Z', by: 'ฝน', doc: 'a' });
    expect(put(s, 'h', '2026-10-06')).toEqual({ wrote: ['line'], days: [['2026-10-04', 60, 'a'], ['2026-10-06', 40, 'by hand']] });
  });
  it('counted complete stays so', () => {
    const s = two();
    put(s, 'b', '2026-10-07');
    expect(line(s)).toMatchObject({ status: 'paid', full: true });
    const h = mk({ pays: { PAY1: { amt: 103, rcv: '2026-10-02', got: 100, full: true, fullAt: 100 } } });
    expect(put(h, 'h', '2026-10-01')).toEqual({ wrote: ['line'], days: [['2026-10-01', 100, 'by hand']] });
    expect(line(h)).toMatchObject({ status: 'paid', full: true });
  });
  it('one that is gone: nothing', () => {
    expect(put(two(), 'gone', '2026-10-07')).toBeNull();
    expect(put(two(), 'h', '2026-10-07')).toBeNull();
  });
});

describe('two people at the same installment (partsEdit, editParts)', () => {
  const [H, P2] = TWO.parts!, P3 = P('p3', '2026-10-09', 5000), at = '2026-10-10T03:00:00.000Z';
  /** What the team has (`theirs`) after a change here from `was` to `now`. */
  const both = (was: HandPart[], now: HandPart[], theirs: HandPart[]) => editParts(theirs, now, partsEdit(was, now));
  it('each one’s new amount stays', () => {
    expect(both([H], [H, P2], [H, P3])).toEqual([H, P3, P2]);
    expect(both([], [H], [])).toEqual([H]);
  });
  it('the same money recorded by both counts once', () => {
    const mine = { ...P2, id: 'mine', at, by: 'ปลา' };
    expect(both([H], [H, mine], [H, P2])).toEqual([H, P2]);
    expect(both([], [{ ...H, amt: 41000, at }], [H])).toEqual([{ ...H, amt: 41000, at }]); // (the first one recorded twice: the later stands)
    // …but two equal amounts one person recorded are two
    expect(both([H, P2], [H, P2, mine], [H, P2])).toEqual([H, P2, mine]);
  });
  it('an amount put right here and another there: both; the same one: what each changed', () => {
    const day = { ...H, d: '2026-09-29', at }, amt = { ...P2, amt: 59000, at };
    expect(both([H, P2], [day, P2], [H, amt])).toEqual([day, amt]);
    expect(both([H], [day], [{ ...H, doc: 'a' }])).toEqual([{ ...day, doc: 'a' }]);
    expect(both([{ ...H, doc: 'a' }], [H], [{ ...H, doc: 'a', d: '2026-09-28' }])).toEqual([{ ...H, d: '2026-09-28' }]);
  });
  it('one cancelled here goes; one they cancelled that was changed here is back as it was typed here', () => {
    expect(both([H, P2], [H], [H, { ...P2, amt: 1 }, P3])).toEqual([H, P3]);
    expect(both([H, P2], [H, { ...P2, amt: 59000 }], [H])).toEqual([H, { ...P2, amt: 59000 }]);
    expect(both([H, P2], [H, P2], [H])).toEqual([H]);
  });
});

describe('stepDay: the day the editor of a PAY step starts from, so that a note typed there moves no money', () => {
  /** the payments once that day and a note are saved at the step */
  const noted = (s: SalesState) => paysAt({ ...s, steps: { ...s.steps, 'x/PAY1': { d: stepDay(s, 'x', 'PAY1', TODAY), n: 'ลูกค้าจะโอนส่วนที่เหลือสิ้นเดือน' } } }, 'x', 'PAY1', TODAY).map((r) => [r.d, r.amt]);
  it('nothing received: none (the editor says today)', () => {
    expect(stepDay(mk({ steps: { PAY1: ['2026-10-01', 'โทรตาม'] }, pays: { PAY1: { amt: 100 } } }), 'x', 'PAY1', TODAY)).toBe('');
    expect(stepDay(mk({}), 'x', 'QUOTATION', TODAY)).toBe('');
  });
  it('money received: the step’s own day', () => {
    const s = mk({ steps: { PAY1: ['2026-09-12', 'ใบเสร็จ 40,000 บาท'] }, docs: [{ id: 'a', amount: 40000, docDate: '2026-09-10', auto: { stage: 'PAY1', n: 'ใบเสร็จ 40,000 บาท', d: '2026-09-12' } }], pays: { PAY1: { amt: 100000 } } });
    expect(stepDay(s, 'x', 'PAY1', TODAY)).toBe('2026-09-12');
    expect(noted(s)).toEqual([['2026-09-12', 40000]]);
  });
  it('a step without a day (the account that recorded the money may not edit the job), or with one still to come: the day of a payment', () => {
    const one = mk({ docs: [{ id: 'a', amount: 40000, docDate: '2026-09-10' }], pays: { PAY1: { amt: 100000 } } });
    expect(noted(one)).toEqual([['2026-09-10', 40000]]);
    // the first attached is not the first received: the step's day would be that one's
    const two = mk({ docs: [{ id: 'a', amount: 60000, docDate: '2026-10-09' }, { id: 'b', amount: 30000, docDate: '2026-09-10' }], pays: { PAY1: { amt: 100000 } } });
    expect(noted(two)).toEqual([['2026-09-10', 30000], ['2026-10-09', 60000]]);
    const mixed = mk({ docs: [{ id: 'a', amount: 60000, docDate: '2026-10-09' }], pays: { PAY1: { amt: 100000, rcv: '2026-09-30', got: 30000, add: true } } });
    expect(noted(mixed)).toEqual([['2026-09-30', 30000], ['2026-10-09', 60000]]);
    const booked = mk({ steps: { PAY1: ['2026-11-30', 'นัดรับเช็ค'] }, docs: [{ id: 'a', amount: 40000, docDate: '2026-09-10' }], pays: { PAY1: { amt: 100000 } } });
    expect(noted(booked)).toEqual([['2026-09-10', 40000]]);
  });
});
