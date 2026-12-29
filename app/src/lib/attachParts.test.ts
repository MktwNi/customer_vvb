/**
 * Attaching a receipt at an installment that holds several amounts recorded by hand, or one beside a document: which of
 * them it is the receipt of, what the dialog says (lib/attachPlan), and what saving it leaves (engine attachDoc).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { attachPlan, type AttachChoice, type AttachEntry } from './attachPlan';
import type { DocFacts } from './docExtract';
import { GccEngine } from './engine';
import { attachAsk } from './payCheck';
import { HAND, MORE, handParts } from './receipts';
import { planOf, type DealDoc } from './sales';
import { memoryStore } from './storage';
import type { Dataset } from './types';

const TODAY = '2026-10-20';
const BASE: Dataset = { asOf: '1 ต.ค. 2569', dicts: { TP: [], PR: [], RB: [], IND: [], VR: [] }, rows: [[1, 'บริษัท ทดสอบ จำกัด', '', 0, '', 0, 0, '', '', '', 0, '', '', '', '', 0]], cdicts: { RD: [], VC: [] }, certs: [], source: 'file' } as unknown as Dataset;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(TODAY + 'T05:00:00Z'));
});
afterAll(() => vi.useRealTimers());

/** A won job: PAY1 of `amt`, PAY2 of 50,000; `hand`: what was recorded by hand at PAY1, one after the other. */
function job(amt: number, hand: [string, number][]) {
  const e = new GccEngine();
  e.base = structuredClone(BASE);
  e.R = [];
  e.ref = TODAY;
  e.store = memoryStore();
  (e as unknown as { me: () => string }).me = () => 'หมิว';
  e.rebuild();
  e.loading = false;
  const d = e.addDeal({ client: 'บริษัท ทดสอบ จำกัด', year: '2569', forecast: amt + 50000 })!;
  e.setStep(d.id, 'CLOSED DEAL', { d: '2026-09-01', n: 'YES' });
  e.setPlan(d.id, [['PAY1', amt], ['PAY2', 50000]].map(([stage, a]) => ({ stage: stage as string, amt: a as number, pct: null, due: '2026-10-30', rel: null, how: 'transfer' as const, howT: '', note: '' })));
  hand.forEach(([date, amount], i) => e.markPaid(d.id, 'PAY1', { date, amount, how: 'transfer', ...(i ? { of: MORE } : {}) }));
  const facts = (total: number, docDate: string, o: Partial<DocFacts> = {}): DocFacts => ({ kind: 'receipt', docNo: 'RC-' + total, docDate, total, subtotal: null, vat: null, wht: null, netPay: null, words: null, party: '', candidates: [], confidence: 'high', ...o });
  const plan = (f: DocFacts, choice: AttachChoice = {}, entry: AttachEntry = { at: 'pay', stage: 'PAY1' }, pay = true) => attachPlan(e.sales, e.sales.deals[d.id], entry, { facts: f, name: f.docNo + '.pdf', size: 9 + f.total! }, choice, TODAY, pay);
  const save = async (f: DocFacts, choice: AttachChoice = {}, entry?: AttachEntry) => {
    const p = plan(f, choice, entry);
    await e.attachDoc(d.id, Object.assign(new Blob(['x'.repeat(9)], { type: 'application/pdf' }), { name: f.docNo + '.pdf' }), p.save!);
    return p;
  };
  const line = () => planOf(e.sales, e.sales.deals[d.id], TODAY)!.lines[0];
  const days = () => line().receipts.map((r) => [r.d, r.amt, r.doc?.docNo ?? 'by hand']);
  const id = (i: number) => handParts(e.sales.pays[d.id + '/PAY1'])[i].id;
  return { e, d, facts, plan, save, line, days, id };
}
const TWICE: [string, number][] = [['2026-09-30', 40000], ['2026-10-05', 60000]];
const ADD = { pre: 'เป็นเงินอีกก้อน?', label: 'นับเพิ่ม', choice: { count: 'add' } };

describe('two amounts by hand at an installment, and a receipt', () => {
  it('of one of them: that one’s, on its day; the other link gives it to the other one', async () => {
    const j = job(100000, TWICE), f = j.facts(60000, '2026-10-06'), p = j.plan(f);
    expect(p).toMatchObject({ count: 'hand', save: { hand: [j.id(1)], stage: 'PAY1', amount: 60000 }, after: 'Actual ยังเป็น 100,000 บาท | ขั้น PAY1 ครบตามแผน 100,000 บาท | เหลืออีก 1 งวด 50,000 บาท' });
    expect(p.notice).toEqual({
      tone: 'info', tag: 'ใบเสร็จของเงินก้อนนี้', text: 'ขั้น PAY1 บันทึกรับเงินเองไว้ 60,000 บาท (5 ต.ค. 2569) | ใบนี้คือใบเสร็จของเงินก้อนนั้น ไม่นับซ้ำ',
      alts: [{ label: 'เป็นของเงิน 40,000 บาท (30 ก.ย. 2569)', choice: { count: 'hand', hand: HAND } }, ADD],
    });
    const other = j.plan(f, p.notice!.alts[0].choice);
    expect(other).toMatchObject({ count: 'hand', save: { hand: [HAND] }, notice: { tag: 'นับแทน', text: 'ใบเสร็จนี้นับแทนยอดที่บันทึกเองไว้ 40,000 บาท (30 ก.ย. 2569) ไม่นับซ้ำ' } });
    expect(other.after).toContain('120,000');
    await j.save(f);
    expect(j.days()).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'RC-60000']]);
    // then the receipt of the first
    await j.save(j.facts(40000, '2026-10-07'));
    expect(j.days()).toEqual([['2026-09-30', 40000, 'RC-40000'], ['2026-10-05', 60000, 'RC-60000']]);
    expect(j.line()).toMatchObject({ got: 100000, hand: false });
  });
  it('of both together', async () => {
    const j = job(100000, TWICE), p = await j.save(j.facts(100000, '2026-10-06'));
    expect(p).toMatchObject({ count: 'hand', save: { hand: [HAND, j.id(1)] } });
    expect(p.notice).toEqual({ tone: 'info', tag: 'ใบเสร็จของเงินก้อนนี้', text: 'ขั้น PAY1 บันทึกรับเงินเองไว้ 2 ครั้ง รวม 100,000 บาท (30\u00a0ก.ย. และ 5 ต.ค. 2569) | ใบนี้คือใบเสร็จของเงินทั้งหมดนั้น ไม่นับซ้ำ', alts: [ADD] });
    expect(j.days()).toEqual([['2026-09-30', 40000, 'RC-100000'], ['2026-10-05', 60000, 'RC-100000']]);
  });
  it('of another amount: the nearest one’s, or of all of them', () => {
    const j = job(100000, TWICE);
    expect(j.plan(j.facts(58200, '2026-10-06'))).toMatchObject({ count: 'hand', save: { hand: [j.id(1)] }, notice: { tag: 'นับแทน', text: 'ใบเสร็จนี้นับแทนยอดที่บันทึกเองไว้ 60,000 บาท (5 ต.ค. 2569) ไม่นับซ้ำ' } });
    expect(j.plan(j.facts(97000, '2026-10-06'))).toMatchObject({ count: 'hand', save: { hand: [HAND, j.id(1)] }, notice: { text: 'ใบเสร็จนี้นับแทนยอดที่บันทึกเองไว้ 2 ครั้ง รวม 100,000 บาท (30\u00a0ก.ย. และ 5 ต.ค. 2569) ไม่นับซ้ำ' } });
    // a figure of the document is enough: 60,000 came in, the receipt says 61,730.77 before the tax withheld
    expect(j.plan(j.facts(61730.77, '2026-10-06', { netPay: 60000, wht: 1730.77 }), { figure: 'total' })).toMatchObject({ count: 'hand', save: { hand: [j.id(1)], amount: 61730.77 }, notice: { tag: 'ใบเสร็จของเงินก้อนนี้' } });
  });
  it('of two equal amounts: the one nearest its day, then the other', async () => {
    const j = job(100000, [['2026-09-30', 50000], ['2026-10-05', 50000]]), p2 = j.id(1);
    expect(j.plan(j.facts(50000, ''))).toMatchObject({ save: { hand: [HAND] } });
    expect(await j.save(j.facts(50000, '2026-10-06'))).toMatchObject({ save: { hand: [p2] } });
    expect(await j.save({ ...j.facts(50000, '2026-10-06'), docNo: 'RC-2' })).toMatchObject({ save: { hand: [HAND] } });
    expect(j.days()).toEqual([['2026-09-30', 50000, 'RC-2'], ['2026-10-05', 50000, 'RC-50000']]);
  });
  it('asked for at one of them (its own row, or right after recording it): that one’s, also when its amount is no other’s', () => {
    const j = job(100000, TWICE), at = (hand: string): AttachEntry => ({ at: 'pay', stage: 'PAY1', hand });
    expect(j.plan(j.facts(40000, '2026-10-06'), {}, at(HAND))).toMatchObject({ count: 'hand', save: { hand: [HAND] } });
    expect(j.plan(j.facts(5000, '2026-10-06'), {}, at(j.id(1)))).toMatchObject({ count: 'hand', save: { hand: [j.id(1)] } });
    // two of one amount: the row it was asked for at
    const k = job(100000, [['2026-09-30', 50000], ['2026-10-05', 50000]]);
    expect(k.plan(k.facts(50000, '2026-10-06'), {}, at(HAND))).toMatchObject({ save: { hand: [HAND] } });
    // (another kind of document chosen on the screen since: no longer that one’s)
    expect(j.plan(j.facts(5000, '2026-10-06'), { kind: 'pay', stage: 'PAY1' }, at(HAND))).toMatchObject({ save: { hand: [HAND] } });
  });
  it('asked for at one of them, but of the amount of the other, or of both: the file says whose it is, and a link gives it back', () => {
    const j = job(100000, TWICE), at: AttachEntry = { at: 'pay', stage: 'PAY1', hand: HAND }, f = j.facts(60000, '2026-10-06'), p = j.plan(f, {}, at);
    expect(p).toMatchObject({ count: 'hand', save: { hand: [j.id(1)] }, after: 'Actual ยังเป็น 100,000 บาท | ขั้น PAY1 ครบตามแผน 100,000 บาท | เหลืออีก 1 งวด 50,000 บาท' });
    expect(p.notice!.alts[0]).toEqual({ label: 'เป็นของเงิน 40,000 บาท (30 ก.ย. 2569)', choice: { count: 'hand', hand: HAND } });
    expect(j.plan(f, p.notice!.alts[0].choice, at)).toMatchObject({ save: { hand: [HAND] } });
    expect(j.plan(j.facts(100000, '2026-10-06'), {}, at)).toMatchObject({ save: { hand: [HAND, j.id(1)] } });
  });
  it('that is the rest of the installment adds to them; counted on top on purpose, it says what it comes to', async () => {
    const j = job(120000, TWICE), f = j.facts(20000, '2026-10-12'), p = j.plan(f);
    expect(p).toMatchObject({ count: 'add', save: { addHand: true }, after: 'ขั้น PAY1 ครบตามแผน 120,000 บาท | เหลืออีก 1 งวด 50,000 บาท' });
    expect(p.save!.hand).toBeUndefined();
    expect(p.notice).toEqual({ tone: 'info', tag: 'ส่วนที่เหลือ', text: 'ใบนี้คือเงินส่วนที่เหลือของขั้น PAY1 | รวมกับที่รับไว้แล้ว 100,000 เป็น 120,000 บาท ครบตามแผน', alts: [{ label: 'เป็นของเงิน 40,000 บาท (30 ก.ย. 2569)', choice: { count: 'hand', hand: HAND } }] });
    await j.save(f);
    expect(j.days()).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand'], ['2026-10-12', 20000, 'RC-20000']]);
    const k = job(100000, TWICE);
    expect(k.plan(k.facts(60000, '2026-10-06'), { count: 'add' })).toMatchObject({ count: 'add', save: { addHand: true }, notice: { tone: 'warn', tag: 'นับเพิ่ม', text: 'ขั้น PAY1 บันทึกรับเงินเองไว้ 60,000 บาท (5 ต.ค. 2569) | นับใบนี้เพิ่มเป็น 160,000 บาท', alts: [{ pre: 'ถ้าเป็นใบเสร็จของเงินก้อนนั้น', label: 'ไม่นับซ้ำ', choice: { count: 'hand' } }] } });
  });
  it('from the Actual figure, which would go to the next installment: to the one that holds that money', async () => {
    const j = job(100000, TWICE), p = await j.save(j.facts(60000, '2026-10-06'), {}, { at: 'pay' });
    expect(p).toMatchObject({ count: 'move', save: { stage: 'PAY1', hand: [j.id(1)] }, notice: { text: 'เงินก้อนนี้บันทึกไว้ที่ขั้น PAY1 แล้ว (5 ต.ค. 2569) | แนบใบเสร็จนี้ที่ PAY1 แทน ไม่นับซ้ำ' } });
    expect(j.days()).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'RC-60000']]);
  });
});

describe('what saving leaves (`next`), for the question before money accounting checked is changed', () => {
  const at = (j: ReturnType<typeof job>, p: ReturnType<ReturnType<typeof job>['plan']>) => planOf(p.next!, p.next!.deals[j.d.id], TODAY)!.lines[0].receipts.map((r) => [r.d, r.amt, r.doc ? 'doc' : 'by hand']);
  it('a receipt of one of the amounts, of the rest, or kept as evidence', () => {
    const j = job(100000, TWICE);
    expect(at(j, j.plan(j.facts(60000, '2026-10-06')))).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'doc']]);
    const k = job(100000, [['2026-09-30', 40000]]);
    expect(at(k, k.plan(k.facts(60000, '2026-10-06')))).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-06', 60000, 'doc']]);
    expect(at(j, j.plan(j.facts(60000, '2026-10-06'), {}, undefined, false))).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'by hand']]);
  });
  it('a quotation, or another paper: no question', () => {
    const j = job(100000, TWICE);
    expect(j.plan(j.facts(60000, '2026-10-06'), {}, { at: 'quote' }).next).toBeNull();
    expect(j.plan(j.facts(60000, '2026-10-06'), {}, { at: 'other' }).next).toBeNull();
  });
});

describe('an account that may attach documents but not record money on this job', () => {
  const NOTE = 'บัญชีของคุณแนบเอกสารได้ แต่แก้การรับเงินของงานนี้ไม่ได้ จึงเก็บใบนี้เป็นหลักฐาน ไม่นับยอด';
  it('the receipt of money recorded by hand there is kept as evidence: nothing would count twice once the team refuses the line', async () => {
    const j = job(100000, TWICE), p = j.plan(j.facts(60000, '2026-10-06'), {}, undefined, false);
    expect(p).toMatchObject({ count: 'none', save: { target: 'none', stage: 'PAY1' }, primary: 'แนบเป็นหลักฐาน', after: 'เก็บไว้ที่ขั้น PAY1 เป็นหลักฐาน | Actual ยังเป็น 100,000 บาท' });
    expect(p.save!.hand).toBeUndefined();
    expect(p.notice).toEqual({ tone: 'info', tag: 'เก็บเป็นหลักฐาน', text: `ขั้น PAY1 บันทึกรับเงินเองไว้ 100,000 บาท (30\u00a0ก.ย. และ 5 ต.ค. 2569) | ${NOTE}`, alts: [] });
    // more money beside what was recorded by hand needs the line too
    const k = job(100000, [['2026-09-30', 40000]]);
    expect(k.plan(k.facts(60000, '2026-10-06'), {}, undefined, false)).toMatchObject({ count: 'none', save: { target: 'none' }, notice: { text: `ขั้น PAY1 บันทึกรับเงินเองไว้ 40,000 บาท (30 ก.ย. 2569) | ${NOTE}` } });
  });
  it('…so is a corrected receipt of such money: the first one stays its receipt', async () => {
    const j = job(100000, [['2026-10-05', 60000], ['2026-10-06', 40000]]);
    await j.save(j.facts(60000, '2026-10-06'));
    await j.save(j.facts(40000, '2026-10-06'));
    const p = j.plan({ ...j.facts(59000, '2026-10-06'), docNo: 'RC-60000' }, {}, undefined, false);
    expect(p).toMatchObject({ count: 'none', save: { target: 'none' }, notice: { tag: 'เก็บเป็นหลักฐาน', text: NOTE } });
  });
  it('what needs no change of the line counts as for anyone', () => {
    const none = job(100000, []);
    expect(none.plan(none.facts(60000, '2026-10-06'), {}, undefined, false)).toMatchObject({ count: 'add', save: { target: 'actual' } });
    const one = job(100000, [['2026-09-30', 40000]]);
    expect(one.plan(one.facts(40000, '2026-10-06'), {}, undefined, false)).toMatchObject({ count: 'replace', save: { target: 'actual' }, notice: { tag: 'ใบเสร็จของเงินก้อนนี้' } });
  });
});

describe('when the question about money accounting checked is asked', () => {
  const ask = (j: ReturnType<typeof job>, entry: AttachEntry = { at: 'pay', stage: 'PAY1' }) => attachAsk(j.e.sales, j.e.sales.deals[j.d.id], entry, TODAY);
  it('an installment received at once, or not yet: before a file is picked, about that installment', () => {
    expect(ask(job(100000, [['2026-09-30', 100000]]))).toEqual({ stage: 'PAY1', lines: ['PAY1'], late: false });
    expect(ask(job(100000, []))).toEqual({ stage: 'PAY1', lines: ['PAY1'], late: false });
  });
  it('one paid more than once, or in part: on saving, about the payment the file changes', () => {
    expect(ask(job(100000, TWICE))).toEqual({ stage: 'PAY1', lines: [], late: true });
    const j = job(100000, [['2026-09-30', 40000]]);
    expect([ask(j), ask(j, { at: 'pay' })]).toEqual([{ stage: 'PAY1', lines: [], late: true }, { stage: 'PAY1', lines: [], late: true }]);
  });
  it('a quotation, or another paper: nothing', () => {
    expect(ask(job(100000, TWICE), { at: 'quote' })).toEqual({ stage: '', lines: [], late: false });
  });
});

it('a receipt of more than the whole job counts only what has not come in: the money by hand here stays', async () => {
  const j = job(50000, [['2026-09-30', 50000]]), p = await j.save(j.facts(120000, '2026-10-19'));
  expect(p).toMatchObject({ count: 'rest', save: { amount: 50000 } });
  expect(j.days()).toEqual([['2026-09-30', 50000, 'by hand'], ['2026-10-19', 50000, 'RC-120000']]);
});

describe('an amount by hand beside a document', () => {
  /** 40,000 by hand on 30 Sep, the other 60,000 by a document of 5 Oct. */
  const beside = async (kind: DealDoc['kind'] = 'receipt', amt = 100000) => {
    const j = job(amt, [['2026-09-30', 40000]]);
    await j.save({ ...j.facts(60000, '2026-10-05'), kind }, { count: 'add' });
    return j;
  };
  it('the receipt of that amount is its own: the other receipt stays (it was replaced before)', async () => {
    const j = await beside();
    expect(j.days()).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'RC-60000']]);
    expect(await j.save(j.facts(40000, '2026-10-07'))).toMatchObject({ count: 'hand', save: { hand: [HAND] }, notice: { tag: 'ใบเสร็จของเงินก้อนนี้', alts: [ADD] } });
    expect(j.days()).toEqual([['2026-09-30', 40000, 'RC-40000'], ['2026-10-05', 60000, 'RC-60000']]);
  });
  it('a receipt nearer to the document counted there takes that one’s place, the money by hand stays', async () => {
    const j = await beside();
    expect(await j.save(j.facts(59000, '2026-10-07'))).toMatchObject({ count: 'replace', notice: { tag: 'นับแทน' } });
    expect(j.days()).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-07', 59000, 'RC-59000']]);
  });
  it('a receipt where an invoice counts is the invoice’s money, unless it is of the amount by hand', async () => {
    const j = await beside('invoice');
    expect(j.plan(j.facts(41000, '2026-10-07'))).toMatchObject({ count: 'replace' });
    expect(j.plan(j.facts(40000, '2026-10-07'))).toMatchObject({ count: 'hand', save: { hand: [HAND] } });
  });
  it('the rest of the installment adds to both', async () => {
    const j = await beside('receipt', 125000), p = await j.save(j.facts(25000, '2026-10-12'));
    expect(p).toMatchObject({ count: 'add', notice: { tag: 'ส่วนที่เหลือ', text: 'ใบนี้คือเงินส่วนที่เหลือของขั้น PAY1 | รวมกับที่รับไว้แล้ว 100,000 เป็น 125,000 บาท ครบตามแผน' } });
    expect(j.line()).toMatchObject({ got: 125000, handGot: 40000, status: 'paid' });
  });
  it('a receipt counted twice there, once as that of the money by hand: attached again, that money is of the one that counts (GPT P5-03)', async () => {
    const j = job(100000, TWICE), f = j.facts(60000, '2026-10-06');
    await j.save(f, { count: 'add' });
    await j.e.attachDoc(j.d.id, Object.assign(new Blob(['x'.repeat(9)], { type: 'application/pdf' }), { name: f.docNo + '.pdf' }), { ...j.plan(f).save!, target: 'actual', replace: undefined, drop: undefined, addHand: false, hand: [j.id(1)] });
    expect(j.days()).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'RC-60000'], ['2026-10-06', 60000, 'RC-60000']]);
    const p = await j.save(f), once = [['2026-09-30', 40000], ['2026-10-05', 60000]];
    expect(p).toMatchObject({ count: 'replace', save: { drop: [expect.any(String)] } });
    expect(planOf(p.next!, p.next!.deals[j.d.id], TODAY)!.lines[0].receipts.map((r) => [r.d, r.amt])).toEqual(once);
    expect(j.days()).toEqual([['2026-09-30', 40000, 'by hand'], ['2026-10-05', 60000, 'RC-60000']]);
  });
  it('the same document again: the money by hand still counts, and it says so', async () => {
    const j = await beside(), p = j.plan(j.facts(60000, '2026-10-05'), {}, { at: 'pay', stage: 'PAY1' });
    expect(p.notice!.tag).toBe('ใบซ้ำ');
    const k = job(100000, TWICE);
    await k.save(k.facts(20000, '2026-10-08'), { count: 'add' });
    expect(k.plan({ ...k.facts(21000, '2026-10-08'), docNo: 'RC-20000' }).notice!.text).toContain('เงินที่บันทึกเองไว้ 100,000 บาท (30\u00a0ก.ย. และ 5 ต.ค. 2569) ยังนับเพิ่มอยู่');
  });
});
