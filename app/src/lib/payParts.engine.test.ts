/**
 * An installment paid by hand on several days, in the engine: one amount more, one put right, one cancelled, the receipt of
 * one attached later, "เลิกทำ", and two people at the same installment at once, against the real team script
 * (team-sync/Code.gs in the simulator). How the amounts are read: lib/receipts.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { MORE, handParts } from './receipts';
import { closeReady, dealMoney, planOf, stepOf, toPay, type Deal, type DealDoc, type PlanInput } from './sales';
import { memoryStore } from './storage';
import type { Dataset } from './types';

vi.setConfig({ testTimeout: 30000 });
const KEY = 'test-key-123', URL = 'https://script.google.com/macros/s/p/exec', TODAY = '2026-10-20';
const BASE: Dataset = { asOf: '1 ต.ค. 2569', dicts: { TP: [], PR: [], RB: [], IND: [], VR: [] }, rows: [[1, 'บริษัท ทดสอบ จำกัด', '', 0, '', 0, 0, '', '', '', 0, '', '', '', '', 0]], cdicts: { RD: [], VC: [] }, certs: [], source: 'file' } as unknown as Dataset;
let sim: GasSim, A: GccEngine, B: GccEngine;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date(TODAY + 'T05:00:00Z'));
});
afterAll(() => vi.useRealTimers());

function mk(name: string) {
  const e = new GccEngine();
  e.base = structuredClone(BASE);
  e.R = [];
  e.ref = TODAY;
  e.store = memoryStore();
  (e as unknown as { me: () => string }).me = () => name;
  e.rebuild();
  e.loading = false;
  e.transport = async (_u, body) => sim.post(body);
  e.fileTransport = async (_u, body) => sim.post(body);
  return e;
}
const tick = () => new Promise<void>((r) => setImmediate(r));
async function settle(...es: GccEngine[]) {
  for (let i = 0; i < 3; i++)
    for (const e of es) {
      await e.teamSyncNow();
      await tick();
    }
}
beforeEach(async () => {
  sim = createGasSim({ teamKey: KEY });
  [A, B] = [mk('เอ'), mk('บี')];
  for (const e of [A, B]) expect(await e.teamConnect(URL, KEY)).toBe(true);
});

const pdf = (name: string) => Object.assign(new Blob(['%PDF-1.4 ' + name], { type: 'application/pdf' }), { name });
const receipt = (amount: number, docDate: string, o: { hand?: string[]; addHand?: boolean; replace?: string } = {}) => ({
  kind: 'receipt' as const, amount, target: 'actual' as DealDoc['target'], basis: 'total' as const, detected: amount, docNo: '', docDate, stage: 'PAY1', ...o,
});
const row = (stage: string, amt: number): PlanInput => ({ stage, amt, pct: null, due: '2026-10-30', rel: null, how: 'transfer', howT: '', note: '' });
/** A won job whose plan has PAY1 of 100,000 and PAY2 of 50,000. */
function won(e: GccEngine): Deal {
  const d = e.addDeal({ client: 'บริษัท ทดสอบ จำกัด', year: '2569', forecast: 150000 })!;
  e.setStep(d.id, 'CLOSED DEAL', { d: '2026-09-01', n: 'YES' });
  e.setPlan(d.id, [row('PAY1', 100000), row('PAY2', 50000)]);
  return d;
}
const line = (e: GccEngine, d: Deal) => planOf(e.sales, e.sales.deals[d.id], TODAY)!.lines[0];
const days = (e: GccEngine, d: Deal) => line(e, d).receipts.map((r) => [r.d, r.amt, r.doc ? 'doc' : 'by hand']);
const pay = (e: GccEngine, d: Deal) => e.sales.pays[d.id + '/PAY1'];
const step = (e: GccEngine, d: Deal) => stepOf(e.sales, d.id, 'PAY1');
const history = (e: GccEngine, d: Deal) => Object.values(e.sales.log).filter((x) => x.deal === d.id && /PAY1/.test(x.action)).map((x) => [x.action, x.detail]);
function sheet(k: string): unknown {
  const r = sim.post({ action: 'pull', key: KEY, since: 0 }).rows!.filter((x) => x.k === k), l = r[r.length - 1];
  return !l ? undefined : l.del ? null : l.v;
}
/** 40,000 on 30 Sep, then 60,000 on 5 Oct by cheque. */
function twice(e: GccEngine) {
  const d = won(e);
  e.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000, how: 'transfer' });
  e.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 60000, how: 'cheque', of: MORE });
  return d;
}
const second = (e: GccEngine, d: Deal) => handParts(pay(e, d))[1].id;

describe('one amount more by hand', () => {
  it('stands beside the first, each on its own day; a teammate sees the same', async () => {
    const d = twice(A);
    expect(days(A, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']]);
    expect(handParts(pay(A, d))).toMatchObject([{ id: 'h', how: 'transfer', by: 'เอ' }, { how: 'cheque', by: 'เอ' }]);
    expect(pay(A, d)).toMatchObject({ rcv: '2026-10-05', got: 100000, how: 'transfer', add: false, by: 'เอ' });
    expect(line(A, d)).toMatchObject({ status: 'paid', left: 0 });
    expect(history(A, d)).toContainEqual(['รับชำระ PAY1', '60,000 บาท · เช็ค']);
    // the step's note tells all of it, on the last day
    expect(step(A, d)).toEqual({ d: '2026-10-05', n: 'รับชำระแล้ว 100,000 บาท' });
    await settle(A, B);
    expect(toPay(sheet(`dpay/${d.id}/PAY1`))).toEqual(pay(A, d));
    expect(days(B, d)).toEqual(days(A, d));
    expect(step(B, d)).toEqual(step(A, d));
  });
  it('makes the job ready to close when nothing else is left to receive', () => {
    const d = won(A);
    A.markPaid(d.id, 'PAY2', { date: '2026-10-01', amount: 50000 });
    A.markPaid(d.id, 'PAY1', { date: '2026-10-01', amount: 40000 });
    expect(A.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 60000, of: MORE })).toBe(true);
    expect(closeReady(A.sales, A.sales.deals[d.id], TODAY)).toBe(true);
  });
  it('the first of an installment that has documents: on top of them, and their days stay', async () => {
    const d = won(A);
    await A.attachDoc(d.id, pdf('a.pdf'), receipt(60000, '2026-10-02'));
    A.markPaid(d.id, 'PAY1', { date: '2026-10-08', amount: 40000, how: 'cash', of: MORE });
    expect(days(A, d)).toEqual([['2026-10-02', 60000, 'doc'], ['2026-10-08', 40000, 'by hand']]);
    expect(pay(A, d)).toMatchObject({ rcv: '2026-10-08', got: 40000, add: true });
    expect('parts' in pay(A, d)).toBe(false);
    expect(step(A, d)).toEqual({ d: '2026-10-02', n: 'ใบเสร็จ / ใบกำกับภาษี · 60,000 บาท' }); // the document’s
  });
  it('beside a document that took the place of the first: the document’s day does not move, and nothing counts twice', async () => {
    const d = won(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    const a = await A.attachDoc(d.id, pdf('a.pdf'), receipt(40000, '2026-10-07'));
    expect(days(A, d)).toEqual([['2026-09-30', 40000, 'doc']]);
    A.setStep(d.id, 'PAY1', { d: '2026-10-01', n: step(A, d).n }); // the day put right since
    A.markPaid(d.id, 'PAY1', { date: '2026-10-12', amount: 60000, of: MORE });
    expect(days(A, d)).toEqual([['2026-10-01', 40000, 'doc'], ['2026-10-12', 60000, 'by hand']]);
    expect(pay(A, d)).toMatchObject({ got: 60000, add: true });
    expect(dealMoney(A.sales, A.sales.deals[d.id])).toMatchObject({ actual: 100000, hand: 60000 });
    // the document deleted: the money it was the receipt of is by hand again
    A.deleteDoc(d.id, a.id);
    expect(days(A, d)).toEqual([['2026-10-01', 40000, 'by hand'], ['2026-10-12', 60000, 'by hand']]);
    expect(pay(A, d)).toMatchObject({ got: 100000 });
  });
});

describe('one of several put right or cancelled', () => {
  it('its day, amount and way; the others stay as they were', () => {
    const d = twice(A), p2 = second(A, d), h = handParts(pay(A, d))[0];
    A.markPaid(d.id, 'PAY1', { date: '2026-10-09', amount: 55000, how: 'cash', of: p2 });
    expect(handParts(pay(A, d))).toMatchObject([h, { id: p2, d: '2026-10-09', amt: 55000, how: 'cash' }]);
    expect(line(A, d)).toMatchObject({ got: 95000, status: 'part', left: 5000 });
    expect(step(A, d)).toEqual({ d: '2026-10-09', n: 'รับชำระแล้ว 95,000 บาท' });
    A.markPaid(d.id, 'PAY1', { date: '2026-10-11', amount: 45000, of: 'h' });
    expect(days(A, d)).toEqual([['2026-10-09', 55000, 'by hand'], ['2026-10-11', 45000, 'by hand']]);
    expect(step(A, d).d).toBe('2026-10-11');
  });
  it('cancelled: the other stays, with who recorded it; both cancelled: nothing by hand', async () => {
    const d = twice(A), p2 = second(A, d);
    await settle(A, B);
    B.unmarkPaid(d.id, 'PAY1', 'h');
    expect(days(B, d)).toEqual([['2026-10-05', 60000, 'by hand']]);
    expect(handParts(pay(B, d))).toMatchObject([{ id: p2, how: 'cheque', by: 'เอ' }]);
    expect(step(B, d)).toEqual({ d: '2026-10-05', n: 'รับชำระแล้ว 60,000 บาท · เช็ค' });
    expect(history(B, d)).toContainEqual(['ยกเลิกการรับ PAY1', '40,000 บาท']);
    await settle(B, A);
    expect(days(A, d)).toEqual(days(B, d));
    A.unmarkPaid(d.id, 'PAY1', p2);
    expect(pay(A, d)).toMatchObject({ rcv: '', got: null, add: false });
    expect('parts' in pay(A, d)).toBe(false);
    expect(line(A, d)).toMatchObject({ got: 0, receipts: [] });
    expect(step(A, d)).toEqual({ d: '', n: '' });
  });
  it('all at once, without naming one', () => {
    const d = twice(A);
    A.unmarkPaid(d.id, 'PAY1');
    expect(line(A, d)).toMatchObject({ got: 0, receipts: [] });
    expect(step(A, d)).toEqual({ d: '', n: '' });
  });
  it('the only one put right: the note of the step follows it; a note of one’s own stays', () => {
    const d = won(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000, how: 'transfer' });
    A.markPaid(d.id, 'PAY1', { date: '2026-10-02', amount: 45000, how: 'cash' });
    expect(pay(A, d)).toMatchObject({ rcv: '2026-10-02', got: 45000, how: 'cash' });
    expect('parts' in pay(A, d)).toBe(false);
    expect(step(A, d)).toEqual({ d: '2026-10-02', n: 'รับชำระแล้ว 45,000 บาท · เงินสด' });
    A.setStep(d.id, 'PAY1', { d: '2026-10-03', n: 'ลูกค้าโอนแล้ว' });
    A.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 50000 });
    A.markPaid(d.id, 'PAY1', { date: '2026-10-06', amount: 50000, of: MORE });
    expect(step(A, d)).toEqual({ d: '2026-10-03', n: 'ลูกค้าโอนแล้ว' });
  });
  it('one that is no longer there (a teammate cancelled it): nothing is written', () => {
    const d = twice(A), was = pay(A, d);
    expect(A.markPaid(d.id, 'PAY1', { date: '2026-10-09', amount: 1, of: 'gone' })).toBe(false);
    A.unmarkPaid(d.id, 'PAY1', 'gone');
    expect(pay(A, d)).toBe(was);
  });
  it('counted complete for what had come in: one more or one cancelled opens it again', () => {
    const d = won(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    A.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 57000, full: true, of: MORE });
    expect(line(A, d)).toMatchObject({ got: 97000, status: 'paid', full: true });
    A.unmarkPaid(d.id, 'PAY1', second(A, d));
    expect(line(A, d)).toMatchObject({ got: 40000, status: 'part', full: false });
  });
  it('the plan edited meanwhile keeps the amounts', () => {
    const d = twice(A), was = handParts(pay(A, d));
    A.updatePayLine(d.id, 'PAY1', { amt: 120000, due: '2026-11-15' });
    expect(handParts(pay(A, d))).toEqual(was);
    expect(line(A, d)).toMatchObject({ amt: 120000, got: 100000, status: 'part', left: 20000 });
    expect(step(A, d).n).toBe('รับชำระแล้ว 100,000 บาท');
  });
});

describe('the receipt of one of several attached later', () => {
  it('that money counts by it, on the day recorded; deleted or not counted, by hand again', async () => {
    const d = twice(A), p2 = second(A, d);
    const a = await A.attachDoc(d.id, pdf('b.pdf'), receipt(60000, '2026-10-06', { hand: [p2] }));
    expect(days(A, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'doc']]);
    expect(pay(A, d)).toMatchObject({ got: 40000, add: true });
    expect(step(A, d)).toEqual({ d: '2026-10-05', n: 'รับชำระแล้ว 100,000 บาท' });
    await settle(A, B);
    expect(days(B, d)).toEqual(days(A, d));
    B.updateDoc(d.id, a.id, { target: 'none' });
    expect(days(B, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']]);
    expect(pay(B, d)).toMatchObject({ got: 100000 });
    B.updateDoc(d.id, a.id, { target: 'actual' });
    expect(days(B, d)).toEqual(days(A, d));
    expect(pay(B, d)).toMatchObject({ got: 40000, add: true });
    B.deleteDoc(d.id, a.id);
    expect(days(B, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']]);
  });
  it('another file of it, or a receipt in its place: the money stays that one’s', async () => {
    const d = twice(A), p2 = second(A, d);
    const a = await A.attachDoc(d.id, pdf('b.pdf'), receipt(60000, '2026-10-06', { hand: [p2] }));
    const b = await A.replaceDocFile(d.id, a.id, pdf('b2.pdf'));
    expect(line(A, d).receipts.map((r) => [r.d, r.amt, r.doc?.id])).toEqual([['2026-09-30', 40000, undefined], ['2026-10-05', 60000, b.id]]);
    const c = await A.attachDoc(d.id, pdf('c.pdf'), receipt(59000, '2026-10-07', { replace: b.id }));
    expect(line(A, d).receipts.map((r) => [r.d, r.amt, r.doc?.id])).toEqual([['2026-09-30', 40000, undefined], ['2026-10-05', 59000, c.id]]);
    expect(pay(A, d)).toMatchObject({ got: 40000, add: true });
  });
  it('one receipt for all of them', async () => {
    const d = twice(A);
    await A.attachDoc(d.id, pdf('ab.pdf'), receipt(100000, '2026-10-06', { hand: ['h', second(A, d)] }));
    expect(days(A, d)).toEqual([['2026-09-30', 40000, 'doc'], ['2026-10-05', 60000, 'doc']]);
    expect(line(A, d)).toMatchObject({ got: 100000, hand: false });
    expect(pay(A, d)).toMatchObject({ got: 0, add: true });
  });
  it('of the only one, whose rest came with another receipt: each stays, and nothing counts twice', async () => {
    const d = won(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    await A.attachDoc(d.id, pdf('rest.pdf'), receipt(60000, '2026-10-05', { addHand: true }));
    await A.attachDoc(d.id, pdf('first.pdf'), receipt(40000, '2026-10-07', { hand: ['h'] }));
    expect(days(A, d)).toEqual([['2026-09-30', 40000, 'doc'], ['2026-10-05', 60000, 'doc']]);
    expect(line(A, d)).toMatchObject({ got: 100000, hand: false, handGot: 0 });
  });
  it('the only money by hand with no document there: as before, the document takes its place and nothing is written on the line', async () => {
    const d = won(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    const was = pay(A, d);
    await A.attachDoc(d.id, pdf('a.pdf'), receipt(40000, '2026-10-07'));
    expect(pay(A, d)).toBe(was);
    expect(days(A, d)).toEqual([['2026-09-30', 40000, 'doc']]);
  });
  it('a document that took its place after one kept on top was deleted: it alone counts', async () => {
    const d = won(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    const a = await A.attachDoc(d.id, pdf('rest.pdf'), receipt(60000, '2026-10-05', { addHand: true }));
    A.deleteDoc(d.id, a.id);
    await A.attachDoc(d.id, pdf('all.pdf'), receipt(100000, '2026-10-08'));
    expect(line(A, d)).toMatchObject({ got: 100000, hand: false });
  });
});

describe('one of two receipts at an installment goes', () => {
  const later = () => vi.setSystemTime(Date.now() + 1000);
  const two = async () => {
    const d = won(A), a = await A.attachDoc(d.id, pdf('a.pdf'), receipt(40000, '2026-10-02'));
    later();
    return { d, a, b: await A.attachDoc(d.id, pdf('b.pdf'), receipt(60000, '2026-10-09')) };
  };
  it('deleted, or no longer counted: the other stays on its own day, not on the day of the one that went', async () => {
    const x = await two();
    A.deleteDoc(x.d.id, x.a.id);
    expect(days(A, x.d)).toEqual([['2026-10-09', 60000, 'doc']]);
    expect(step(A, x.d)).toEqual({ d: '2026-10-09', n: 'ใบเสร็จ / ใบกำกับภาษี · 60,000 บาท' });
    const y = await two();
    A.updateDoc(y.d.id, y.a.id, { target: 'none' });
    expect(days(A, y.d)).toEqual([['2026-10-09', 60000, 'doc']]);
    const z = await two();
    A.deleteDoc(z.d.id, z.b.id);
    expect(days(A, z.d)).toEqual([['2026-10-02', 40000, 'doc']]);
  });
  it('where the step has a note of one’s own: the others stay on their days all the same', async () => {
    const own = (d: Deal, day: string) => A.setStep(d.id, 'PAY1', { d: day, n: 'ลูกค้าโอนแล้ว' });
    const x = await two();
    own(x.d, '2026-10-02');
    A.deleteDoc(x.d.id, x.a.id);
    expect(days(A, x.d)).toEqual([['2026-10-09', 60000, 'doc']]);
    expect(step(A, x.d).n).toBe('ลูกค้าโอนแล้ว');
    const y = await two();
    own(y.d, '2026-10-02');
    A.updateDoc(y.d.id, y.a.id, { target: 'none' });
    expect(days(A, y.d)).toEqual([['2026-10-09', 60000, 'doc']]);
    const z = await two();
    own(z.d, '2026-10-02');
    later();
    await A.attachDoc(z.d.id, pdf('a2.pdf'), receipt(41000, '2026-10-03', { replace: z.a.id }));
    expect(days(A, z.d)).toEqual([['2026-10-03', 41000, 'doc'], ['2026-10-09', 60000, 'doc']]);
    // money by hand that goes, a receipt beside it
    const h = won(A);
    A.markPaid(h.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    own(h, '2026-09-30');
    await A.attachDoc(h.id, pdf('b.pdf'), receipt(60000, '2026-10-09', { addHand: true }));
    A.unmarkPaid(h.id, 'PAY1', 'h');
    expect(days(A, h)).toEqual([['2026-10-09', 60000, 'doc']]);
    await settle(A, B);
    for (const d of [x.d, y.d, z.d, h]) expect(days(B, d)).toEqual(days(A, d));
  });
  it('replaced by a corrected one: the day stays, as with one receipt alone', async () => {
    const { d, a } = await two();
    A.setStep(d.id, 'PAY1', { d: '2026-10-01', n: step(A, d).n }); // the day put right by a person
    await A.attachDoc(d.id, pdf('a2.pdf'), receipt(41000, '2026-10-02', { replace: a.id }));
    expect(days(A, d)).toEqual([['2026-10-01', 41000, 'doc'], ['2026-10-09', 60000, 'doc']]);
  });
});

describe('the day of a payment that has its document, put right (setPaidDay)', () => {
  const two = async () => {
    const d = won(A);
    return { d, a: await A.attachDoc(d.id, pdf('a.pdf'), receipt(40000, '2026-10-02')), b: await A.attachDoc(d.id, pdf('b.pdf'), receipt(60000, '2026-10-09')) };
  };
  it('of two receipts: that one’s, whichever of them dated the step; the other stays; a teammate sees the same', async () => {
    const { d, a, b } = await two(), note = step(A, d).n;
    expect(A.setPaidDay(d.id, 'PAY1', b.id, '2026-10-07')).toBe(true);
    expect(days(A, d)).toEqual([['2026-10-02', 40000, 'doc'], ['2026-10-07', 60000, 'doc']]);
    expect(step(A, d)).toEqual({ d: '2026-10-02', n: note });
    expect(A.setPaidDay(d.id, 'PAY1', a.id, '2026-09-30')).toBe(true);
    expect(days(A, d)).toEqual([['2026-09-30', 40000, 'doc'], ['2026-10-07', 60000, 'doc']]);
    expect(step(A, d)).toEqual({ d: '2026-09-30', n: note });
    expect(history(A, d)).toContainEqual(['แก้วันรับ PAY1', '60,000 บาท · จาก 9 ต.ค. 2569 เป็น 7 ต.ค. 2569']);
    await settle(A, B);
    expect(days(B, d)).toEqual(days(A, d));
    // the first receipt deleted later: the other still counts on the day put right
    B.deleteDoc(d.id, a.id);
    expect(days(B, d)).toEqual([['2026-10-07', 60000, 'doc']]);
  });
  it('of money recorded by hand whose receipt came later: the day recorded; the receipt keeps the day printed on it', async () => {
    const d = twice(A), p2 = second(A, d);
    const x = await A.attachDoc(d.id, pdf('b.pdf'), receipt(60000, '2026-10-06', { hand: [p2] }));
    expect(A.setPaidDay(d.id, 'PAY1', p2, '2026-10-04')).toBe(true);
    expect(days(A, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-04', 60000, 'doc']]);
    expect(A.sales.docs[`${d.id}/${x.id}`].docDate).toBe('2026-10-06');
    expect(handParts(pay(A, d))[1]).toMatchObject({ id: p2, amt: 60000, how: 'cheque', doc: x.id });
  });
  it('counted complete stays so: the money is the same', async () => {
    const { d, b } = await two();
    A.updatePayLine(d.id, 'PAY1', { amt: 103000 });
    A.setPayFull(d.id, 'PAY1', true);
    A.setPaidDay(d.id, 'PAY1', b.id, '2026-10-08');
    expect(line(A, d)).toMatchObject({ status: 'paid', full: true, got: 100000 });
  });
  it('a payment that is gone, or a day still to come: nothing is written', async () => {
    const { d, b } = await two(), was = structuredClone(A.sales.docs[`${d.id}/${b.id}`]);
    expect(A.setPaidDay(d.id, 'PAY1', 'gone', '2026-10-07')).toBe(false);
    expect(A.setPaidDay(d.id, 'PAY1', b.id, '2026-10-21')).toBe(false);
    expect(A.sales.docs[`${d.id}/${b.id}`]).toEqual(was);
  });
});

describe('"เลิกทำ" (undoPays)', () => {
  it('puts the amounts back one by one as they were', () => {
    const d = twice(A), before = { PAY1: structuredClone(pay(A, d)) }, p2 = second(A, d);
    A.markPaid(d.id, 'PAY1', { date: '2026-10-09', amount: 1, of: p2 });
    const after = { PAY1: structuredClone(pay(A, d)) };
    expect(A.undoPays(d.id, { before, after })).toEqual({ stale: [] });
    expect(handParts(pay(A, d))).toEqual(handParts(before.PAY1));
    // …and back to a line that had no list
    const e = won(A);
    A.markPaid(e.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    const one = { PAY1: structuredClone(pay(A, e)) };
    A.markPaid(e.id, 'PAY1', { date: '2026-10-05', amount: 60000, of: MORE });
    A.undoPays(e.id, { before: one, after: { PAY1: structuredClone(pay(A, e)) } });
    expect('parts' in pay(A, e)).toBe(false);
    expect(days(A, e)).toEqual([['2026-09-30', 40000, 'by hand']]);
  });
  it('not over an amount changed since', () => {
    const d = twice(A), before = { PAY1: structuredClone(pay(A, d)) }, p2 = second(A, d);
    A.markPaid(d.id, 'PAY1', { date: '2026-10-09', amount: 1, of: p2 });
    const after = { PAY1: { ...structuredClone(pay(A, d)), parts: before.PAY1.parts } };
    expect(A.undoPays(d.id, { before: { PAY1: { ...before.PAY1, amt: 1 } }, after })).toEqual({ stale: ['PAY1'] });
  });
});

describe('two people at the same installment at once', () => {
  it('each records a different amount: both count', async () => {
    const d = won(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    await settle(A, B);
    A.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 25000, of: MORE });
    B.markPaid(d.id, 'PAY1', { date: '2026-10-09', amount: 35000, of: MORE });
    await settle(A, B, A);
    for (const e of [A, B]) {
      expect(days(e, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 25000, 'by hand'], ['2026-10-09', 35000, 'by hand']]);
      expect(pay(e, d)).toMatchObject({ rcv: '2026-10-09', got: 100000 });
    }
    expect(toPay(sheet(`dpay/${d.id}/PAY1`))).toMatchObject({ rcv: '2026-10-09', got: 100000 });
  });
  it('both record the same money: it counts once', async () => {
    const d = won(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    await settle(A, B);
    A.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 60000, of: MORE });
    B.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 60000, of: MORE });
    await settle(A, B, A);
    for (const e of [A, B]) expect(days(e, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']]);
  });
  it('one puts a day right, the other attaches a receipt: both', async () => {
    const d = twice(A), p2 = second(A, d);
    await settle(A, B);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-29', amount: 40000, of: 'h' });
    await B.attachDoc(d.id, pdf('b.pdf'), receipt(60000, '2026-10-06', { hand: [p2] }));
    await settle(A, B, A);
    for (const e of [A, B]) {
      expect(days(e, d)).toEqual([['2026-09-29', 40000, 'by hand'], ['2026-10-05', 60000, 'doc']]);
      expect(pay(e, d)).toMatchObject({ got: 40000, add: true });
    }
  });
  it('one cancels an amount, the other edits the plan: both', async () => {
    const d = twice(A), p2 = second(A, d);
    await settle(A, B);
    A.unmarkPaid(d.id, 'PAY1', p2);
    B.updatePayLine(d.id, 'PAY1', { due: '2026-11-30' });
    await settle(A, B, A);
    for (const e of [A, B]) {
      expect(days(e, d)).toEqual([['2026-09-30', 40000, 'by hand']]);
      expect(pay(e, d)).toMatchObject({ due: '2026-11-30', got: 40000, rcv: '2026-09-30' });
    }
  });
  it('the first of an installment recorded by both: the later one stands, whole', async () => {
    const d = won(A);
    await settle(A, B);
    A.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 40000 });
    B.markPaid(d.id, 'PAY1', { date: '2026-10-06', amount: null });
    await settle(A, B, A);
    for (const e of [A, B]) {
      expect(days(e, d)).toEqual([['2026-10-06', 100000, 'by hand']]);
      expect(pay(e, d)).toMatchObject({ got: null });
      expect('parts' in pay(e, d)).toBe(false);
    }
  });
  it('changes made one after the other before they are sent go out as one', async () => {
    const d = won(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    await settle(A, B);
    A.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 10000, of: MORE });
    A.markPaid(d.id, 'PAY1', { date: '2026-10-06', amount: 15000, of: second(A, d) });
    A.markPaid(d.id, 'PAY1', { date: '2026-10-07', amount: 5000, of: MORE });
    B.markPaid(d.id, 'PAY1', { date: '2026-10-09', amount: 20000, of: MORE });
    await settle(B, A, B);
    for (const e of [A, B]) expect(days(e, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-06', 15000, 'by hand'], ['2026-10-07', 5000, 'by hand'], ['2026-10-09', 20000, 'by hand']]);
  });
});

describe('beside a page left open on a build from before them, which sends a line without its amounts', () => {
  it('a note it types there leaves them as they are; a page of this build that makes them one amount is taken at its word', async () => {
    const d = twice(A), k = `dpay/${d.id}/PAY1`;
    await settle(A, B);
    const { parts: _p, ...old } = pay(A, d);
    expect(sim.post({ action: 'push', key: KEY, co: 1, cv: 5, ops: [{ k, v: { ...old, note: 'โอนสองรอบ' }, by: 'หน้าเก่า' }] })).toMatchObject({ ok: true, n: 1 });
    await settle(A, B);
    for (const e of [A, B]) expect([pay(e, d).note, days(e, d)]).toEqual(['โอนสองรอบ', [['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']]]);
    // (the same last day and the same sum: only what this page says of itself tells the script that they are one now)
    A.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 100000 });
    await settle(A, B);
    for (const e of [A, B]) expect(days(e, d)).toEqual([['2026-10-05', 100000, 'by hand']]);
  });
});
