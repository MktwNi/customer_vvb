/**
 * An installment paid by hand on several days, in the engine: one amount more, one put right, one cancelled, the receipt of
 * one attached later, "เลิกทำ", and two people at the same installment at once, against the real team script
 * (team-sync/Code.gs in the simulator). How the amounts are read: lib/receipts.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { docFormNote, receiveNow, undoReceive } from './attachPlan';
import { GccEngine } from './engine';
import { previewOf } from './payCheck';
import { MORE, handParts } from './receipts';
import { closeReady, dealMoney, dealSteps, paysAt, planOf, stepOf, toPay, type Deal, type DealDoc, type PlanInput } from './sales';
import { memoryStore } from './storage';
import { isAutoNote } from '../tabs/salesTk';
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

function mk(name: string, store = memoryStore()) {
  const e = new GccEngine();
  e.base = structuredClone(BASE);
  e.R = [];
  e.ref = TODAY;
  e.store = store;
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
/** `e` as an account that holds these rights only (everyone's work). */
const may = (e: GccEngine, ...caps: string[]) => ((e as unknown as { myCaps: () => unknown }).myCaps = () => Object.fromEntries(['view.sales', 'view.money', ...caps].map((c) => [c, 'all'])));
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
  describe('kept as evidence first, then counted from its card', () => {
    /** `amount` attached without counting, then counted; what the form's note and the question about checked money saw. */
    const count = async (d: Deal, amount: number, day = '2026-10-06') => {
      const x = await A.attachDoc(d.id, pdf('e.pdf'), { ...receipt(amount, day), target: 'none' }), was = days(A, d);
      const after = days({ sales: previewOf.doc(A.sales, d.id, x.id, { target: 'actual' }, TODAY) } as GccEngine, d), said = docFormNote(A.sales, d, x, { kind: 'receipt', target: 'actual', amount })!.text;
      A.updateDoc(d.id, x.id, { target: 'actual' });
      expect(after).toEqual(days(A, d));
      return { was, said, x };
    };
    it('of one of the two, or of both: that money counts by it, the other stays (GPT P2-03, P5-09)', async () => {
      const d = twice(A), one = await count(d, 60000);
      expect(one.was).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']]);
      expect(one.said).toContain('Actual ยังเป็น 100,000 บาท');
      expect(days(A, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'doc']]);
      expect(step(A, d)).toEqual({ d: '2026-10-05', n: 'รับชำระแล้ว 100,000 บาท' });
      expect(pay(A, d)).toMatchObject({ got: 40000, add: true });
      A.updateDoc(d.id, one.x.id, { target: 'none' });
      expect(days(A, d)).toEqual(one.was);
      const f = twice(A);
      await count(f, 100000);
      expect(days(A, f)).toEqual([['2026-09-30', 40000, 'doc'], ['2026-10-05', 60000, 'doc']]);
    });
    it('of another amount: in the place of the nearest; of the rest of the installment: beside what is there', async () => {
      const d = twice(A);
      await count(d, 58000);
      expect(days(A, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 58000, 'doc']]);
      const f = won(A);
      A.markPaid(f.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
      expect((await count(f, 60000, '2026-10-05')).said).toContain('Actual จาก 40,000 เป็น 100,000 บาท');
      expect(days(A, f)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'doc']]);
      expect(step(A, f)).toEqual({ d: '2026-09-30', n: 'รับชำระแล้ว 40,000 บาท · โอน' });
    });
    it('of the only one: in its place, on the day on the receipt, as before', async () => {
      const d = won(A);
      A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 100000 });
      await count(d, 100000);
      expect(days(A, d)).toEqual([['2026-10-06', 100000, 'doc']]);
      expect(step(A, d).d).toBe('2026-10-06');
    });
    it('by an account that may not record money: refused where the money by hand would have to follow, and it is said', async () => {
      const d = twice(A), x = await A.attachDoc(d.id, pdf('e.pdf'), { ...receipt(60000, '2026-10-06'), target: 'none' }), was = JSON.stringify(A.sales);
      may(A, 'docs.up', 'edit.deal');
      A.updateDoc(d.id, x.id, { target: 'actual' });
      expect(JSON.stringify(A.sales)).toBe(was);
      expect(A.teamNote).toBe('ขั้น PAY1 มีเงินที่บันทึกรับไว้เอง | บัญชีของคุณแก้การรับเงินของงานนี้ไม่ได้ จึงยังไม่นับใบนี้');
      expect(docFormNote(A.sales, d, x, { kind: 'receipt', target: 'actual', amount: 60000 }, false)).toEqual({ text: A.teamNote, warn: true, off: true });
      expect(docFormNote(A.sales, d, x, { kind: 'receipt', target: 'none', amount: 60000 }, false)).toBeNull();
    });
  });
  it('its file changed by an account that may not record money: refused before anything is stored, as it would count twice (GPT P2-02)', async () => {
    const d = twice(A), a = await A.attachDoc(d.id, pdf('b.pdf'), receipt(60000, '2026-10-06', { hand: [second(A, d)] })), was = JSON.stringify(A.sales);
    may(A, 'docs.up', 'edit.deal');
    await expect(A.replaceDocFile(d.id, a.id, pdf('b2.pdf'))).rejects.toThrow('ใบนี้เป็นใบเสร็จของเงินที่บันทึกรับไว้ที่ขั้น PAY1 | บัญชีของคุณแก้การรับเงินของงานนี้ไม่ได้ จึงเปลี่ยนไฟล์ไม่ได้');
    expect(JSON.stringify(A.sales)).toBe(was);
    expect(days(A, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'doc']]);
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
  it('not once a receipt has come for that money, though nothing is written on its line: the installment stays received (GPT P5-17)', async () => {
    const d = won(A), x = receiveNow(A, d.id, 'PAY1', TODAY)!;
    const l = structuredClone(pay(A, d)), doc = await A.attachDoc(d.id, pdf('a.pdf'), receipt(100000, TODAY));
    expect(pay(A, d)).toEqual(l);
    expect(undoReceive(A, x.undo)).toEqual({ stale: ['PAY1'] });
    expect(days(A, d)).toEqual([[TODAY, 100000, 'doc']]);
    // the receipt deleted again: it is as the tap left it
    A.deleteDoc(d.id, doc.id);
    expect(undoReceive(A, x.undo)).toEqual({ stale: [] });
    expect(days(A, d)).toEqual([]);
  });
  it('where one tap set up the plan too: a receipt attached there since keeps both (GPT P5-17)', async () => {
    const d = A.addDeal({ client: 'บริษัท ทดสอบ จำกัด', year: '2569', forecast: 90000 })!;
    A.setStep(d.id, 'CLOSED DEAL', { d: '2026-09-01', n: 'YES' });
    const x = receiveNow(A, d.id, 'PAY1', TODAY)!;
    expect(x).toMatchObject({ madePlan: true, amount: 90000 });
    await A.attachDoc(d.id, pdf('a.pdf'), { ...receipt(90000, TODAY), stage: x.stage });
    expect(undoReceive(A, x.undo)).toEqual({ stale: [x.stage] });
    expect(planOf(A.sales, A.sales.deals[d.id], TODAY)?.lines).toHaveLength(1);
  });
});

describe('an account that may record money and attach documents, but not write in the job’s steps', () => {
  const HELD = 'วันรับของเงินก้อนอื่นในงวดนี้จะเปลี่ยนตาม และบัญชีของคุณแก้ส่วนนั้นไม่ได้ จึงยังไม่บันทึก | ให้ผู้ที่แก้งานนี้ได้ทำแทน';
  /** 40,000 by hand on 30 Sep, a receipt of 60,000 of 5 Oct beside it; `note`: typed at the step by a person. */
  async function both(note = '') {
    const d = won(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    if (note) A.setStep(d.id, 'PAY1', { d: '2026-09-30', n: note });
    const x = await A.attachDoc(d.id, pdf('b.pdf'), receipt(60000, '2026-10-05', { addHand: true }));
    expect(days(A, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'doc']]);
    return { d, x };
  }
  /** What `act` changed: nothing, and why. */
  const refused = (act: () => unknown) => {
    const was = JSON.stringify(A.sales);
    A.teamNote = '';
    act();
    expect(JSON.stringify(A.sales)).toBe(was);
    expect(A.teamNote).toBe(HELD);
  };
  it('money by hand cancelled: the receipt beside it keeps its day (GPT P2-11)', async () => {
    const { d } = await both();
    may(A, 'edit.pay', 'docs.up');
    A.unmarkPaid(d.id, 'PAY1', 'h');
    expect(step(A, d).d).toBe('2026-09-30'); // (not this account's to change)
    expect(days(A, d)).toEqual([['2026-10-05', 60000, 'doc']]);
  });
  it('…under a note a person typed: the step’s date would be the receipt’s day, so nothing is done, and it says why', async () => {
    const { d } = await both('ลูกค้าโอนแล้ว');
    may(A, 'edit.pay', 'docs.up');
    refused(() => A.unmarkPaid(d.id, 'PAY1', 'h'));
    expect(A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 41000, of: 'h' })).toBe(false); // (the note and its date stay)
    expect(days(A, d)[0]).toEqual(['2026-09-30', 41000, 'by hand']);
    may(A, 'edit.pay', 'edit.deal'); // (no document needs to change for it)
    A.unmarkPaid(d.id, 'PAY1', 'h');
    expect(days(A, d)).toEqual([['2026-10-05', 60000, 'doc']]);
    expect(step(A, d)).toEqual({ d: '2026-10-05', n: 'ลูกค้าโอนแล้ว' });
  });
  it('one tap that would move the day of money there: nothing is recorded, nor a plan left behind for it (GPT P6-09)', async () => {
    const d = A.addDeal({ client: 'บริษัท ทดสอบ จำกัด', year: '2569', forecast: 100000 })!;
    A.setStep(d.id, 'CLOSED DEAL', { d: '2026-09-01', n: 'YES' });
    await A.attachDoc(d.id, pdf('a.pdf'), receipt(40000, '2026-10-02'));
    A.setStep(d.id, 'PAY1', { d: TODAY, n: 'ลูกค้าโอนแล้ว' }); // the day put right by a person: today
    const rest = dealSteps(A.sales, A.sales.deals[d.id], TODAY).steps.find((v) => v.rest)!.id, was = JSON.stringify([A.sales.pays, A.sales.docs, A.sales.steps]);
    may(A, 'edit.pay');
    A.teamNote = '';
    expect(receiveNow(A, d.id, rest, TODAY)).toBeNull();
    expect(A.teamNote).toBe(HELD);
    expect(JSON.stringify([A.sales.pays, A.sales.docs, A.sales.steps])).toBe(was);
    // an account that may write there too: recorded, and the receipt stays on its day
    may(A, 'edit.pay', 'edit.deal', 'docs.up');
    expect(receiveNow(A, d.id, rest, TODAY)).toMatchObject({ amount: 60000, madePlan: true });
    expect(paysAt(A.sales, d.id, 'PAY1', TODAY).map((r) => [r.d, r.amt])).toEqual([[TODAY, 60000], [TODAY, 40000]]);
  });
  it('a receipt deleted, or not counted any more, whose day the step’s date is: the other would move there', async () => {
    const d = won(A), a = await A.attachDoc(d.id, pdf('a.pdf'), receipt(40000, '2026-09-30')), b = await A.attachDoc(d.id, pdf('b.pdf'), receipt(60000, '2026-10-05'));
    const two = [['2026-09-30', 40000, 'doc'], ['2026-10-05', 60000, 'doc']];
    expect(days(A, d)).toEqual(two);
    may(A, 'edit.pay', 'docs.up');
    refused(() => A.deleteDoc(d.id, a.id));
    refused(() => A.updateDoc(d.id, a.id, { target: 'none' }));
    A.deleteDoc(d.id, b.id); // (the other one: nothing moves)
    expect(days(A, d)).toEqual([two[0]]);
  });
  it('its money by hand and the receipt after it at a step nobody has filled in: the step gets the day recorded (GPT P1-05)', async () => {
    const d = won(A);
    may(A, 'edit.pay', 'docs.up');
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    expect(step(A, d)).toEqual({ d: '', n: '' });
    may(A, 'edit.pay', 'docs.up', 'edit.deal');
    await A.attachDoc(d.id, pdf('a.pdf'), receipt(40000, '2026-10-05'));
    expect(days(A, d)).toEqual([['2026-09-30', 40000, 'doc']]);
    expect(step(A, d).d).toBe('2026-09-30');
  });
  it('a receipt attached: refused in words where the money by hand would have to change; the day only planned at the step stays (GPT P5-10, P5-19)', async () => {
    const d = twice(A), x = receipt(60000, '2026-10-06', { hand: [second(A, d)] });
    may(A, 'docs.up', 'edit.deal');
    const was = JSON.stringify(A.sales);
    await expect(A.attachDoc(d.id, pdf('a.pdf'), x)).rejects.toThrow('ขั้น PAY1 มีเงินที่บันทึกรับไว้เอง | บัญชีของคุณแก้การรับเงินของงานนี้ไม่ได้ จึงยังไม่นับใบนี้');
    expect(JSON.stringify(A.sales)).toBe(was);
    may(A, 'edit.pay', 'docs.up', 'edit.deal');
    const f = won(A);
    A.setStep(f.id, 'PAY1', { d: '2026-12-01', n: 'นัดรับเช็ค' });
    may(A, 'docs.up');
    A.teamNote = '';
    await A.attachDoc(f.id, pdf('a.pdf'), receipt(100000, '2026-10-05'));
    expect(days(A, f)).toEqual([['2026-10-05', 100000, 'doc']]);
    expect([step(A, f), A.teamNote]).toEqual([{ d: '2026-12-01', n: 'นัดรับเช็ค' }, '']);
  });
  it('a note typed at the step while the file is being stored: it stays (GPT P2-16)', async () => {
    const d = won(A), store = A.store;
    A.store = { ...store, set: async (k: string, v: unknown) => {
      A.store = store; // (the file, stored first)
      A.setStep(d.id, 'PAY1', { d: '2026-10-03', n: 'ลูกค้าโอนแล้ว' });
      return store.set(k, v);
    } };
    await A.attachDoc(d.id, pdf('a.pdf'), receipt(100000, '2026-10-05'));
    expect(step(A, d)).toEqual({ d: '2026-10-03', n: 'ลูกค้าโอนแล้ว' });
  });
  it('that right taken away while the file is being stored: the same words, and the file goes again', async () => {
    const d = twice(A), p2 = second(A, d), store = A.store, a = await A.attachDoc(d.id, pdf('b.pdf'), receipt(60000, '2026-10-06', { hand: [p2] })), files = async () => (await A.store.keys('')).filter((k) => /blob|doc/i.test(k)).sort();
    const lose = (caps: string[]) => (A.store = { ...store, set: async (k: string, v: unknown) => {
      A.store = store;
      await store.set(k, v);
      may(A, ...caps);
    } });
    await vi.waitFor(() => expect(A.sales.docs[`${d.id}/${a.id}`].fileId).not.toBe('')); // (the first one, in the team's Drive)
    const was = [JSON.stringify(A.sales), await files()];
    lose(['docs.up', 'edit.deal']);
    await expect(A.replaceDocFile(d.id, a.id, pdf('b2.pdf'))).rejects.toThrow('จึงเปลี่ยนไฟล์ไม่ได้');
    may(A, 'docs.up', 'edit.deal', 'edit.pay');
    lose(['docs.up', 'edit.deal']);
    await expect(A.attachDoc(d.id, pdf('a.pdf'), receipt(40000, '2026-10-06', { hand: ['h'] }))).rejects.toThrow('จึงยังไม่นับใบนี้');
    await tick();
    expect([JSON.stringify(A.sales), await files()]).toEqual(was);
  });
  it('one that may not change documents: no document is changed for it, nor may it change or delete one', async () => {
    const { d, x } = await both();
    may(A, 'edit.pay', 'edit.deal');
    const was = JSON.stringify(A.sales.docs);
    A.updateDoc(d.id, x.id, { target: 'none' });
    A.deleteDoc(d.id, x.id);
    A.unmarkPaid(d.id, 'PAY1', 'h');
    expect(JSON.stringify(A.sales.docs)).toBe(was);
    expect(days(A, d)).toEqual([['2026-10-05', 60000, 'doc']]);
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
  it('one deletes a receipt, the other puts the other amount right: both, and so the sum beside them for a build that does not know them (GPT P2-08)', async () => {
    for (const [first, then] of [[A, B], [B, A]]) {
      const d = twice(A), p2 = second(A, d);
      await A.attachDoc(d.id, pdf('a.pdf'), receipt(60000, '2026-10-06', { hand: [p2] }));
      await settle(A, B);
      expect(pay(B, d).got).toBe(40000);
      A.deleteDoc(d.id, Object.values(A.sales.docs).find((x) => x.deal === d.id)!.id);
      B.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 45000, of: 'h' });
      await settle(first, then, first);
      for (const e of [A, B]) {
        expect(days(e, d)).toEqual([['2026-09-30', 45000, 'by hand'], ['2026-10-05', 60000, 'by hand']]);
        expect(pay(e, d).got).toBe(105000);
      }
      expect(toPay(sheet(`dpay/${d.id}/PAY1`))).toMatchObject({ rcv: '2026-10-05', got: 105000 });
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
  it('the first of an installment recorded by both, two payments of it: both count, each on its day (GPT P2-01)', async () => {
    const d = won(A);
    await settle(A, B);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    B.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 60000 });
    await settle(A, B, A);
    for (const e of [A, B]) {
      expect(days(e, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']]);
      expect(pay(e, d)).toMatchObject({ rcv: '2026-10-05', got: 100000 });
    }
  });
  /** `e` can receive and not send, until the function it gives is called. */
  const deaf = (e: GccEngine) => {
    const send = e.transport;
    e.transport = async (u, body) => {
      if (body.action === 'push') throw new TypeError('Failed to fetch');
      return send(u, body);
    };
    return () => void (e.transport = send);
  };
  it('the note filled in at the step is the system’s whatever sum it says: the next change puts it right (GPT P2-19)', async () => {
    const d = won(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-09-28', amount: 40000 });
    await settle(A, B);
    A.markPaid(d.id, 'PAY1', { date: '2026-10-01', amount: 25000, of: MORE });
    B.markPaid(d.id, 'PAY1', { date: '2026-10-02', amount: 15000, of: MORE });
    await settle(A, B);
    // both amounts count; each had written the sum it knew, so one of the two stands there
    expect(line(A, d).got).toBe(80000);
    const n = step(A, d).n;
    expect(['รับชำระแล้ว 65,000 บาท · โอน', 'รับชำระแล้ว 55,000 บาท · โอน']).toContain(n);
    // no page shows it as what a person wrote, and it follows the money from the next change on
    expect(isAutoNote(A.sales, A.sales.deals[d.id], 'PAY1')).toBe(true);
    A.markPaid(d.id, 'PAY1', { date: '2026-10-08', amount: 20000, how: 'cash', of: MORE });
    expect(step(A, d).n).toBe('รับชำระแล้ว 100,000 บาท');
    // a note of one's own stays, also one that begins the same
    for (const own of ['โทรตามแล้ว', 'รับชำระแล้ว 100,000 บาท รอใบเสร็จ']) {
      A.setStep(d.id, 'PAY1', { d: '2026-10-08', n: own });
      A.markPaid(d.id, 'PAY1', { date: '2026-10-08', amount: 100, how: 'cash', of: MORE });
      expect(step(A, d).n).toBe(own);
      expect(isAutoNote(A.sales, A.sales.deals[d.id], 'PAY1')).toBe(false);
    }
  });
  it('the same money recorded by both, put together twice before it is sent: still once (GPT P2-04)', async () => {
    const d = won(A), two = [['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']];
    A.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    await settle(A, B);
    const back = deaf(A);
    A.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 60000, of: MORE });
    B.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 60000, of: MORE });
    await settle(B, A);
    expect(days(A, d)).toEqual(two);
    B.updatePayLine(d.id, 'PAY1', { note: 'โอนเข้ากสิกร' });
    await settle(B, A);
    expect(days(A, d)).toEqual(two);
    back();
    await settle(A, B, A);
    for (const e of [A, B]) expect([pay(e, d).note, days(e, d)]).toEqual(['โอนเข้ากสิกร', two]);
  });
  it('…also in two tabs of one browser', async () => {
    const store = memoryStore(), T1 = mk('เอ', store), T2 = mk('เอ', store), two = [['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']];
    expect(await T1.teamConnect(URL, KEY)).toBe(true);
    const d = won(T1);
    T1.markPaid(d.id, 'PAY1', { date: '2026-09-30', amount: 40000 });
    await settle(T1, B);
    expect(await T2.teamConnect(URL, KEY)).toBe(true);
    await settle(T2);
    const back = [deaf(T1), deaf(T2)];
    T1.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 60000, of: MORE });
    await settle(T1);
    T2.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 60000, of: MORE });
    await settle(T2);
    B.updatePayLine(d.id, 'PAY1', { note: 'โอนเข้ากสิกร' });
    await settle(B, T2, T1);
    back.forEach((f) => f());
    await settle(T2, T1, B, T1, T2);
    for (const e of [T1, T2, B]) expect([pay(e, d).note, days(e, d)]).toEqual(['โอนเข้ากสิกร', two]);
  });
  it('one cancels an amount while the other puts it right: it stays as put right (GPT P2-05, P2-06)', async () => {
    for (const first of ['cancel', 'change'] as const) {
      const d = twice(A), p2 = second(A, d);
      await settle(A, B);
      A.unmarkPaid(d.id, 'PAY1', p2);
      B.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: 55000, of: p2 });
      await (first === 'cancel' ? settle(A, B, A) : settle(B, A, B));
      for (const e of [A, B]) expect(days(e, d)).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 55000, 'by hand']]);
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
