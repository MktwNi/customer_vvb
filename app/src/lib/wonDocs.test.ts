import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { GccEngine } from './engine';
import { memoryStore } from './storage';
import { DEAL_STAGE, QUOTE_STAGE, emptySales, newDeal, setMoneyHidden, type Deal, type DealDoc, type PayLine } from './sales';
import { collectNote, missingN, missingWords, quoteOf, typedNo, wonDocs, workDaysAfter } from './wonDocs';
import type { Dataset, RoundRaw } from './types';

const at = '2026-12-01T03:00:00.000Z';
const plan = (amt: number): PayLine => ({ amt, pct: null, due: '2026-12-20', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at, by: 'x' });
const quote = (deal: string): DealDoc => ({ id: 'q1', deal, kind: 'quotation', name: 'qt.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: 'QT1', docDate: '2026-11-20', amount: 90000, target: 'forecast', detected: 90000, basis: 'total', stage: 'QUOTATION', at, by: 'x', cAt: at });

describe('งานที่ได้: what it must have', () => {
  it('a job won and open lists the quotation, the plan and a contact; one not won or closed asks for nothing', () => {
    const s = emptySales();
    const d = newDeal({ id: 'd1', client: 'บริษัท ก' }, 'x', at);
    s.deals.d1 = d;
    expect(wonDocs(s, d, { phone: '', email: '' })).toBeNull(); // no result yet
    s.steps['d1/' + DEAL_STAGE] = { d: '2026-12-01', n: 'YES' };
    const none = wonDocs(s, d, { phone: '', email: '' })!;
    expect(none.map((x) => [x.k, x.ok])).toEqual([['quote', false], ['plan', false], ['contact', false]]);
    expect(missingN(none)).toBe(3);
    s.docs['d1/q1'] = quote('d1');
    s.pays['d1/PAY1'] = plan(90000);
    expect(missingN(wonDocs(s, d, { phone: '', email: 'a@b.co' }))).toBe(0);
    expect(wonDocs(s, { ...d, jobStatus: 'closed' }, { phone: '', email: '' })).toBeNull();
    s.steps['d1/' + DEAL_STAGE] = { d: '2026-12-01', n: 'NO' };
    expect(wonDocs(s, d, { phone: '', email: '' })).toBeNull();
  });
  it('the appointment: three working days on, saying what to collect', () => {
    expect(workDaysAfter('2026-12-03', 3)).toBe('2026-12-08'); // Thursday: Fri, Mon, Tue
    expect(workDaysAfter('2026-12-05', 1)).toBe('2026-12-07'); // Saturday: Monday
    const s = emptySales();
    const d = newDeal({ id: 'd1', client: 'บริษัท ก' }, 'x', at);
    s.deals.d1 = d;
    s.steps['d1/' + DEAL_STAGE] = { d: '2026-12-01', n: 'YES' };
    expect(collectNote(wonDocs(s, d, { phone: '081', email: '' })!)).toBe('เก็บเอกสารงานที่ได้: ใบเสนอราคาที่ยืนยันยอดแล้ว, แผนชำระเงิน');
  });
});

// "ทำไมแนบไปแล้วแต่ระบบยังบอกขาดอยู่" (owner, 29 Dec 2569): the job had the quotation's number typed and no file, and the
// list said only "ยังไม่มี"
describe('the quotation says what it still waits for', () => {
  /** A won job with this at QUOTATION, and its quotation attached (or not); `fc` typed after it. */
  const won = (o: { note?: string; doc?: Partial<DealDoc>; fc?: number } = {}) => {
    const s = emptySales();
    s.deals.d1 = newDeal({ id: 'd1', client: 'บริษัท ก', ...(o.fc != null ? { forecast: o.fc, fcAt: '2026-12-02T03:00:00.000Z' } : {}) }, 'x', at);
    s.steps['d1/' + DEAL_STAGE] = { d: '2026-12-01', n: 'YES' };
    if (o.note != null) s.steps['d1/' + QUOTE_STAGE] = { d: '2026-11-20', n: o.note };
    if (o.doc) s.docs['d1/q1'] = { ...quote('d1'), ...o.doc };
    return s;
  };
  const line = (s: ReturnType<typeof emptySales>, d: Deal = s.deals.d1) => wonDocs(s, d, { phone: '', email: '' })!.find((x) => x.k === 'quote')!;
  const NO_AMOUNT = { amount: null, detected: null, target: 'none' as const, basis: 'manual' as const };

  it('no file: the number typed is there, the file is what is missing', () => {
    expect(line(won({ note: 'QT2026000001' }))).toMatchObject({ ok: false, say: 'มีเลขที่ QT2026000001 แล้ว ยังไม่ได้แนบไฟล์', fix: 'แนบใบเสนอราคา' });
    expect(line(won({ note: 'ส่งทางอีเมลแล้ว' })).say).toBe('ยังไม่ได้แนบไฟล์');
    expect(line(won()).say).toBe('ยังไม่ได้แนบไฟล์');
  });
  it('a file whose amount is not the Forecast yet: attached is said first, then what is left, and the button goes to it', () => {
    expect(line(won({ note: 'QT2026000001', doc: NO_AMOUNT }))).toMatchObject({ ok: false, say: 'แนบไฟล์แล้ว ยังไม่ระบุยอด', fix: 'ดูใบเสนอราคา', doc: 'q1' });
    expect(line(won({ doc: { target: 'none' } }))).toMatchObject({ ok: false, say: 'แนบไฟล์แล้ว ยังไม่นับเป็น Forecast', doc: 'q1' });
    expect(line(won({ doc: {}, fc: 80000 }))).toMatchObject({ ok: false, say: 'แนบไฟล์แล้ว แต่ยอดไม่ตรงกับ Forecast', doc: 'q1' });
    // filed under เอกสารอื่น: attached all the same
    expect(line(won({ doc: { ...NO_AMOUNT, stage: '' } }))).toMatchObject({ say: 'แนบไฟล์แล้ว ยังไม่ระบุยอด', doc: 'q1' });
    // a contract is no quotation
    expect(line(won({ doc: { ...NO_AMOUNT, kind: 'other', stage: '' } })).say).toBe('ยังไม่ได้แนบไฟล์');
  });
  it('confirmed: the quotation the Forecast comes from, or the same amount typed after it', () => {
    expect(line(won({ doc: {} }))).toMatchObject({ ok: true, say: 'มีแล้ว' });
    expect(line(won({ doc: {}, fc: 90000 }))).toMatchObject({ ok: true, say: 'มีแล้ว' });
  });
  it('the newest version is the one spoken of', () => {
    const s = won({ doc: { target: 'none' } });
    s.docs['d1/q2'] = { ...quote('d1'), ...NO_AMOUNT, id: 'q2', at: '2026-12-03T03:00:00.000Z' };
    expect(line(s)).toMatchObject({ say: 'แนบไฟล์แล้ว ยังไม่ระบุยอด', doc: 'q2' });
    // attached without an amount after the one in use: that one is the Forecast still
    s.docs['d1/q1'].target = 'forecast';
    expect(line(s).ok).toBe(true);
  });
  it('an account that may not see amounts: the file is all it can tell', () => {
    const s = won({ note: 'QT2026000001', doc: NO_AMOUNT }), t = won({ note: 'QT2026000001' });
    setMoneyHidden(s, true);
    setMoneyHidden(t, true);
    expect(line(s)).toMatchObject({ ok: true, say: 'มีแล้ว' });
    expect(line(t)).toMatchObject({ ok: false, say: 'มีเลขที่ QT2026000001 แล้ว ยังไม่ได้แนบไฟล์' });
  });
  it('a company of a joint quotation: the payer\'s quotation and plan, and the way to them', () => {
    const s = won();
    s.deals.h = newDeal({ id: 'h', client: 'ผู้จ่าย ข' }, 'x', at);
    s.jqt = { h: { title: 'ใบร่วม', at, by: 'x' } };
    s.jqm = { 'h/d1': { share: null, pct: null, at, by: 'x' } };
    s.steps['h/' + QUOTE_STAGE] = { d: '2026-11-20', n: 'ใบเสนอราคาร่วม 69/052' };
    const all = () => wonDocs(s, s.deals.d1, { phone: '', email: '' })!;
    expect(all().map((x) => [x.k, x.say, x.fix, x.on])).toEqual([
      ['quote', 'มีเลขที่ 69/052 แล้ว ยังไม่ได้แนบไฟล์', 'เปิดใบเสนอราคาร่วม', 'h'],
      ['plan', 'ยังไม่มี', 'ตั้งแผนชำระ', 'h'],
      ['contact', 'ยังไม่มี', 'เพิ่มผู้ติดต่อ', 'd1'],
    ]);
    // the payer's row without a number: the company's own
    s.steps['h/' + QUOTE_STAGE] = { d: '2026-11-20', n: '' };
    s.steps['d1/' + QUOTE_STAGE] = { d: '2026-11-20', n: 'QT2026000002' };
    expect(line(s).say).toBe('มีเลขที่ QT2026000002 แล้ว ยังไม่ได้แนบไฟล์');
    // attached at the company, where a joint quotation counts nothing
    s.docs['d1/q1'] = { ...quote('d1'), ...NO_AMOUNT, stage: '' };
    expect(line(s)).toMatchObject({ ok: false, say: 'แนบไว้ที่บริษัทนี้ ยังไม่ได้แนบที่ใบเสนอราคาร่วม', fix: 'เปิดใบเสนอราคาร่วม', on: 'h' });
    s.docs['h/q2'] = { ...quote('h'), ...NO_AMOUNT, id: 'q2' };
    expect(line(s)).toMatchObject({ say: 'แนบไฟล์แล้ว ยังไม่ระบุยอด', fix: 'เปิดใบเสนอราคาร่วม', on: 'h' });
    s.docs['h/q2'] = { ...quote('h'), id: 'q2' };
    expect(line(s)).toMatchObject({ ok: true, say: 'มีแล้ว' });
  });
  it('the number out of a note as people type it, and nothing that only looks like one', () => {
    const no: [string, string][] = [
      ['QT2026000001', 'QT2026000001'], ['BL2026000002', 'BL2026000002'], ['INV2026000003', 'INV2026000003'], ['GCCQT2026000004', 'GCCQT2026000004'],
      ['QT2026000005pay2 จ่ายวันที่ 5 ม.ค.', 'QT2026000005'], ['1.QT2026000006_บริษัท ตัวอย่าง จำกัด', 'QT2026000006'], ['QT2026000007, QT2026000008', 'QT2026000007'],
      ['ใบเสนอราคา QT-2569-014 · 192,600 บาท', 'QT-2569-014'], ['เลขที่QT2026000009แล้ว', 'QT2026000009'], ['ใบเสนอราคาร่วม 69/052', '69/052'],
      ['', ''], ['-', ''], ['ส่ง QT 23/11/2569', ''], ['ส่งทางอีเมล 23/11/2569', ''], ['CFO 2569', ''], ['ISO14064', ''], ['โทร 0812345678', ''],
      // a day or a phone after the letters, a word where a joint quotation's number goes, letters that only end like a document's
      ['ส่ง QT 2026-11-23', ''], ['QT 2569/11/23', ''], ['BL 0812345678', ''], ['ใบเสนอราคาร่วม ร่าง', ''], ['ใบเสนอราคาร่วม 23/11/2569', ''], ['ใบเสนอราคาร่วม 0812345678', ''],
      ['CIV2026', ''], ['MOBIL2024', ''],
      // the number after such a word is still found
      ['QT 2026-11-23 QT2026000010', 'QT2026000010'],
    ];
    expect(no.map(([n]) => typedNo(n))).toEqual(no.map(([, x]) => x));
  });
  it('which quotation a job has, for a page that names it: the number of its file, else the one typed, and the file to open', () => {
    const of = (o: Parameters<typeof won>[0]) => ((q) => [q.no, q.doc?.id])(((s) => quoteOf(s, s.deals.d1))(won(o)));
    expect(of({ note: 'QT2026000001 รอบสอง', doc: { docNo: 'QT2026000009' } })).toEqual(['QT2026000009', 'q1']);
    expect(of({ note: 'QT2026000001 รอบสอง', doc: { docNo: '' } })).toEqual(['QT2026000001', 'q1']);
    expect(of({ note: 'QT2026000001 รอบสอง' })).toEqual(['QT2026000001', undefined]);
    expect(of({ note: 'ส่งทางอีเมลแล้ว' })).toEqual(['', undefined]);
    expect(of({})).toEqual(['', undefined]);
  });
  it('"ขาด N" names what is missing, the quotation with its state', () => {
    const s = won({ note: 'QT2026000001' });
    const docs = wonDocs(s, s.deals.d1, { phone: '081', email: '' })!;
    expect(missingWords(docs)).toBe('ใบเสนอราคาที่ยืนยันยอดแล้ว (มีเลขที่ QT2026000001 แล้ว ยังไม่ได้แนบไฟล์), แผนชำระเงิน');
    // the appointment's note is about what to collect: as before
    expect(collectNote(docs)).toBe('เก็บเอกสารงานที่ได้: ใบเสนอราคาที่ยืนยันยอดแล้ว, แผนชำระเงิน');
  });
});

describe('a result recorded moves the company in แผนติดต่อ', () => {
  let base: Dataset, R: RoundRaw[];
  beforeAll(() => {
    const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
    const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
    const g = json('gcc.json'), c = json('gcc-certs.json');
    base = { asOf: g.asOf, dicts: g.dicts, rows: g.rows.slice(0, 50), cdicts: c.dicts, certs: [], source: 'file' };
    R = json('rounds.json');
  });
  const mk = () => {
    const e = new GccEngine();
    e.base = structuredClone(base);
    e.R = R.map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
    e.store = memoryStore();
    e.rebuild();
    e.loading = false;
    return e;
  };
  it('YES is ได้งาน; NO is ไม่ได้งาน unless another job of the company is won; a client typed in has no stage', () => {
    const e = mk();
    const gid = e.B.companies[0].id;
    e.sales.deals.a = newDeal({ id: 'a', client: 'x', gid }, 'x', at);
    e.sales.deals.b = newDeal({ id: 'b', client: 'x', gid }, 'x', at);
    e.sales.deals.t = newDeal({ id: 't', client: 'typed in' }, 'x', at);
    e.setStep('a', DEAL_STAGE, { d: '2026-12-01', n: 'NO' });
    expect(e.stage(gid)).toBe('lost');
    e.setStep('b', DEAL_STAGE, { d: '2026-12-02', n: 'YES' });
    expect(e.stage(gid)).toBe('won');
    e.setStep('a', DEAL_STAGE, { d: '2026-12-03', n: 'WAIT' });
    e.setStep('a', DEAL_STAGE, { d: '2026-12-03', n: 'NO' });
    expect(e.stage(gid)).toBe('won'); // b is won
    e.setStep('t', DEAL_STAGE, { d: '2026-12-03', n: 'YES' });
    expect(Object.keys(e.crm.stages)).toEqual([String(gid)]);
  });
  it('the collecting appointment is on the company, a follow-up on the day, saying what is missing', () => {
    const e = mk();
    const gid = e.B.companies[1].id;
    e.sales.deals.w = newDeal({ id: 'w', client: 'x', gid }, 'x', at);
    e.setStep('w', DEAL_STAGE, { d: '2026-12-01', n: 'YES' });
    expect(missingN(e.wonDocsOf(e.sales.deals.w))).toBe(3);
    expect(e.addCollectTask(e.sales.deals.w, '2026-12-08')).toBe(true);
    const t = e.crm.tasks.find((x) => x.gid === gid)!;
    expect([t.type, t.date, t.note]).toEqual(['follow', '2026-12-08', 'เก็บเอกสารงานที่ได้: ใบเสนอราคาที่ยืนยันยอดแล้ว, แผนชำระเงิน, ผู้ติดต่อ: เบอร์โทรหรืออีเมล']);
    e.sales.deals.n = newDeal({ id: 'n', client: 'typed in' }, 'x', at);
    e.setStep('n', DEAL_STAGE, { d: '2026-12-01', n: 'YES' });
    expect(e.addCollectTask(e.sales.deals.n, '2026-12-08')).toBe(false); // no company to plan it on
  });
});
