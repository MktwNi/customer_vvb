/**
 * The plan card of the deal panel where an installment is paid more than once, or in part (DealPanel PlanCard,
 * components/PlanPays): its payments under its row, each on its day, what can be done with each, and the form that
 * records or puts one right. As markup, from the real engine.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { PlanCard } from './DealPanel';
import { RecvForm } from './PlanPays';
import { GccEngine } from '../lib/engine';
import { MORE, handParts } from '../lib/receipts';
import { planOf, type Deal, type DealDoc } from '../lib/sales';
import { memoryStore } from '../lib/storage';
import type { CapId } from '../lib/caps';
import type { Dataset } from '../lib/types';

const TODAY = '2026-12-29';
const BASE: Dataset = { asOf: '1 ต.ค. 2569', dicts: { TP: [], PR: [], RB: [], IND: [], VR: [] }, rows: [[1, 'บริษัท ทดสอบ จำกัด', '', 0, '', 0, 0, '', '', '', 0, '', '', '', '', 0]], cdicts: { RD: [], VC: [] }, certs: [], source: 'file' } as unknown as Dataset;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(TODAY + 'T05:00:00Z'));
});
afterAll(() => vi.useRealTimers());

/** A won job whose PAY1 of 100,000 is due 10 Dec, and what was recorded by hand there: [day, amount, how]. */
function job(hand: [string, number, ('transfer' | 'cheque')?][]) {
  const e = new GccEngine();
  e.base = structuredClone(BASE);
  e.R = [];
  e.ref = TODAY;
  e.store = memoryStore();
  (e as unknown as { me: () => string }).me = () => 'หมิว';
  e.rebuild();
  e.loading = false;
  const d = e.addDeal({ client: 'บริษัท ทดสอบ จำกัด', year: '2569', forecast: 150000 })!;
  e.setStep(d.id, 'CLOSED DEAL', { d: '2026-10-03', n: 'YES' });
  e.setPlan(d.id, [['PAY1', 100000, '2026-12-10'], ['PAY2', 50000, '2027-01-31']].map(([stage, amt, due]) => ({ stage: stage as string, amt: amt as number, pct: null, due: due as string, rel: null, how: 'transfer' as const, howT: '', note: '' })));
  hand.forEach(([date, amount, how], i) => e.markPaid(d.id, 'PAY1', { date, amount, how: how || 'transfer', ...(i ? { of: MORE } : {}) }));
  const paper = (docNo: string, amount: number, docDate: string, o: { hand?: string[]; addHand?: boolean; kind?: DealDoc['kind'] } = {}) =>
    e.attachDoc(d.id, Object.assign(new Blob(['%PDF'], { type: 'application/pdf' }), { name: docNo + '.pdf' }), { kind: 'receipt', amount, target: 'actual', basis: 'total', detected: amount, docNo, docDate, stage: 'PAY1', ...o });
  return { e, d, paper, line: () => planOf(e.sales, e.sales.deals[d.id], TODAY)!.lines[0], id: (i: number) => handParts(e.sales.pays[d.id + '/PAY1'])[i].id };
}
const words = (html: string) => html.replace(/<i aria-hidden="true">\|<\/i>/g, ' | ').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0\u200b]+/g, ' ').trim();
const draw = (e: GccEngine, node: ReactNode) => renderToStaticMarkup(<AppProvider engine={e}>{node}</AppProvider>);
/** The first installment's part of the card, its row and all under it. */
function first(e: GccEngine, d: Deal) {
  const html = draw(e, <PlanCard d={e.sales.deals[d.id]} attach={() => {}} />);
  const row = html.slice(html.indexOf('<b>PAY1</b>'), html.indexOf('<b>PAY2</b>'));
  const list = /<ul class="sl-pays"[\s\S]*?<\/ul>/.exec(row)?.[0] ?? '';
  const buttons = (h: string) => [...h.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => words(m[1]));
  return {
    html: row, list,
    /** each payment: its words, and its buttons */
    pays: (list.match(/<li[\s\S]*?<\/li>/g) || []).map((li) => [words(li.replace(/<span class="p-acts[\s\S]*?<\/span>/, '')), buttons(/<span class="p-acts[\s\S]*?<\/span>/.exec(li)?.[0] ?? '')]),
    /** the installment's own words and buttons */
    row: words(row.replace(list, '')), acts: buttons(row.replace(list, '')),
  };
}

describe('the payments under an installment', () => {
  it('two by hand: each with its day, amount and way; the row above says only that it is paid', () => {
    const j = job([['2026-11-28', 40000], ['2026-12-08', 60000, 'cheque']]), c = first(j.e, j.d);
    expect(c.pays).toEqual([
      ['40,000 รับ 28 พ.ย. 2569 โอน | รอตรวจ', ['แนบใบเสร็จ', 'แก้ไข']],
      ['60,000 รับ 8 ธ.ค. 2569 เช็ค | รอตรวจ', ['แนบใบเสร็จ', 'แก้ไข']],
    ]);
    expect(c.row).toBe('PAY1 100,000 10 ธ.ค. 2569 โอน รับแล้ว');
    expect(c.acts).toEqual([]);
  });
  it('part of it: more money, its receipt, or counted complete, at the installment; the payment by itself', () => {
    const j = job([['2026-11-28', 40000]]), c = first(j.e, j.d);
    expect(c.pays).toEqual([['40,000 รับ 28 พ.ย. 2569 โอน | รอตรวจ', ['แนบใบเสร็จ', 'แก้ไข']]]);
    expect(c.row).toContain('รับบางส่วน 40,000 จาก 100,000 | เลยกำหนด 19 วัน');
    expect(c.acts).toEqual(['รับเงินเพิ่ม', 'แนบใบเสร็จ', 'ถือว่ารับครบ']);
  });
  it('by hand and by a receipt: the receipt opens its file, and only its day can be put right here', async () => {
    const j = job([['2026-11-28', 40000]]);
    await j.paper('RC-0118', 30000, '2026-12-05', { addHand: true });
    expect(first(j.e, j.d).pays).toEqual([
      ['40,000 รับ 28 พ.ย. 2569 โอน | รอตรวจ', ['แนบใบเสร็จ', 'แก้ไข']],
      ['30,000 รับ 5 ธ.ค. 2569 ใบเสร็จ RC-0118 | รอตรวจ', ['แก้วันรับ']],
    ]);
    // the receipt of an amount by hand: one payment, with the day recorded
    await j.paper('RC-0101', 40000, '2026-12-01', { hand: ['h'] });
    expect(first(j.e, j.d).pays[0]).toEqual(['40,000 รับ 28 พ.ย. 2569 ใบเสร็จ RC-0101 | รอตรวจ', ['แก้วันรับ']]);
  });
  it('paid at once: no list, the row and its buttons as they were', () => {
    const j = job([['2026-12-08', 100000]]), c = first(j.e, j.d);
    expect(c.list).toBe('');
    expect(c.row).toContain('รับแล้ว รับ 8 ธ.ค. | บันทึกเอง');
    expect(c.acts).toEqual(['แนบใบเสร็จ', 'แก้ยอด / วันที่', 'ยกเลิกการรับ']);
    const none = job([]);
    expect(first(none.e, none.d).acts).toEqual(['รับเงินแล้ว', 'แนบใบเสร็จ']);
  });
  it('counted complete though short: said on the row, and taken back there', () => {
    const j = job([['2026-11-28', 40000], ['2026-12-08', 57000]]);
    j.e.setPayFull(j.d.id, 'PAY1', true);
    const c = first(j.e, j.d);
    expect(c.row).toContain('97,000 (ถือว่าครบ)');
    expect(c.acts).toEqual(['ยกเลิกถือว่าครบ']);
  });
  it('the note of the installment stays with its row, above its payments', () => {
    const j = job([['2026-11-28', 40000]]);
    j.e.updatePayLine(j.d.id, 'PAY1', { note: 'เมื่อเซ็นสัญญา' });
    const h = words(first(j.e, j.d).html);
    expect(h.indexOf('เมื่อเซ็นสัญญา')).toBeGreaterThan(0);
    expect(h.indexOf('เมื่อเซ็นสัญญา')).toBeLessThan(h.indexOf('รับ 28 พ.ย. 2569'));
    expect(h.split('เมื่อเซ็นสัญญา').length).toBe(2);
  });
  it('checked by accounting: said in plain words beside each, no chip in every row', () => {
    const j = job([['2026-11-28', 40000], ['2026-12-08', 60000]]);
    j.e.sales.pchk = { [`${j.d.id}/PAY1`]: { s: 'ok', by: 'ฝน', at: '2026-12-09T03:00:00.000Z', amt: 40000, d: '2026-11-28', f: '' } };
    const c = first(j.e, j.d);
    expect(c.pays.map((p) => p[0])).toEqual(['40,000 รับ 28 พ.ย. 2569 โอน | ตรวจแล้ว ฝน 9 ธ.ค.', '60,000 รับ 8 ธ.ค. 2569 โอน | รอตรวจ']);
    expect(c.list).not.toContain('chip');
  });
  it('an account that may record money but not attach files is offered no attaching, which would be refused (GPT P6-10)', async () => {
    const j = job([['2026-11-28', 40000]]);
    j.e.can = (c: CapId) => c !== 'docs.up';
    const c = first(j.e, j.d);
    expect(c.pays[0][1]).toEqual(['แก้ไข']);
    expect(c.acts).toEqual(['รับเงินเพิ่ม', 'ถือว่ารับครบ']);
    const none = job([]);
    none.e.can = (x: CapId) => x !== 'docs.up';
    expect(first(none.e, none.d).acts).toEqual(['รับเงินแล้ว']);
  });
  it('counted complete on an invoice only: taken back there too, beside its receipt (GPT P6-15)', async () => {
    const j = job([]);
    await j.paper('IV-1', 97000, '2026-12-08', { kind: 'invoice' });
    j.e.setPayFull(j.d.id, 'PAY1', true);
    const c = first(j.e, j.d);
    expect(c.row).toContain('97,000 (ถือว่าครบ)');
    expect(c.acts).toEqual(['แนบใบเสร็จ', 'ยกเลิกถือว่าครบ']);
  });
  it('the only payment left keeps its own check, though its line in the check is not the installment’s first (GPT P4-15)', () => {
    const j = job([['2026-11-28', 40000], ['2026-12-08', 100000]]), id = j.id(1);
    j.e.unmarkPaid(j.d.id, 'PAY1', 'h');
    j.e.sales.pchk = { [`${j.d.id}/PAY1~${id}`]: { s: 'back', by: 'ฝน', at: '2026-12-09T03:00:00.000Z', amt: 100000, d: '2026-12-08', f: '', note: 'ขอใบเสร็จ' } };
    const c = first(j.e, j.d);
    expect(c.list).toBe('');
    expect(c.row).toContain('ขอใบเสร็จ');
  });
  it('an account that may only look: the list without a button', () => {
    const j = job([['2026-11-28', 40000]]);
    j.e.can = (c: CapId) => c.startsWith('view.');
    const c = first(j.e, j.d);
    expect(c.pays).toEqual([['40,000 รับ 28 พ.ย. 2569 โอน | รอตรวจ', []]]);
    expect(c.acts).toEqual([]);
  });
});

describe('the form of one payment', () => {
  const form = (j: ReturnType<typeof job>, of = '') => draw(j.e, <RecvForm d={j.e.sales.deals[j.d.id]} l={j.line()} of={of} attach={() => {}} />);
  const typed = (html: string) => /<input[^>]*class="fld num"[^>]*value="([^"]*)"/.exec(html)?.[1] ?? null;
  it('the first money: what is planned, today', () => {
    const j = job([]), h = form(j);
    expect(words(h)).toContain('บันทึกรับเงิน PAY1 แผน 100,000 บาท | ครบกำหนด 10 ธ.ค. 2569');
    expect([typed(h), words(h).includes('29 ธ.ค. 2569')]).toEqual(['100,000', true]);
    expect(words(h)).toMatch(/มีใบเสร็จ\? บันทึกแล้วแนบใบเสร็จ ยกเลิก บันทึกรับเงิน$/);
  });
  it('one more: what has come in, and what is left', () => {
    const j = job([['2026-11-28', 40000]]), h = form(j);
    expect(words(h)).toContain('รับเงินเพิ่ม PAY1 รับแล้ว 40,000 จาก 100,000 บาท');
    expect(typed(h)).toBe('60,000');
    expect(words(h)).not.toContain('ยังค้าง');
  });
  it('one of several put right: as it was recorded, and it can be deleted there', () => {
    const j = job([['2026-11-28', 40000], ['2026-12-08', 50000, 'cheque']]), h = form(j, j.id(1));
    expect(words(h)).toContain('แก้เงินที่รับ PAY1 รับแล้ว 90,000 จาก 100,000 บาท');
    expect([typed(h), words(h).includes('8 ธ.ค. 2569')]).toEqual(['50,000', true]);
    expect(words(h)).toContain('รวมแล้วยังขาด 10,000 บาท');
    expect(words(h)).toMatch(/ลบเงินก้อนนี้ ยกเลิก บันทึก$/);
  });
  it('the only one put right: cancelled from its row, so the form keeps the way to its receipt', () => {
    const j = job([['2026-12-08', 100000]]), h = form(j, j.id(0));
    expect(words(h)).toContain('แก้เงินที่รับ PAY1 รับแล้ว 100,000 จาก 100,000 บาท');
    expect(words(h)).toMatch(/มีใบเสร็จ\? บันทึกแล้วแนบใบเสร็จ ยกเลิก บันทึก$/);
  });
  it('short of the plan and over the job’s Forecast at once: each said by itself, and the amount’s box names both to a screen reader', () => {
    const j = job([['2026-12-08', 90000]]);
    j.e.updateDeal(j.d.id, { forecast: 60000 });
    const h = form(j, j.id(0)), ids = [...h.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
    const by = (/<input[^>]*class="fld num"[^>]*aria-describedby="([^"]*)"/.exec(h)?.[1] ?? '').split(' ');
    const at = (id: string) => words(new RegExp(`id="${id}"[^>]*>([^<]*(?:<(?!/p|/span)[^<]*)*)`).exec(h)?.[1] ?? '');
    expect(new Set(ids).size).toBe(ids.length);
    expect(by.map(at)).toEqual([expect.stringContaining('เกิน Forecast'), expect.stringContaining('รับน้อยกว่าแผน 10,000 บาท')]);
    // nothing to say: the box names nothing
    expect(/<input[^>]*class="fld num"[^>]*>/.exec(form(job([])))![0]).not.toContain('aria-describedby');
  });
  it('a payment with its document: only its day', async () => {
    const j = job([['2026-11-28', 40000]]), x = await j.paper('RC-0118', 30000, '2026-12-05', { addHand: true }), h = form(j, x.id);
    expect(words(h)).toContain('แก้วันรับ PAY1 ใบเสร็จ RC-0118 | 30,000 บาท');
    expect(typed(h)).toBeNull();
    expect(words(h)).toMatch(/5 ธ\.ค\. 2569 ยกเลิก บันทึก$/);
  });
});
