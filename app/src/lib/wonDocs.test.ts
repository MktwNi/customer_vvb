import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { GccEngine } from './engine';
import { memoryStore } from './storage';
import { DEAL_STAGE, emptySales, newDeal, type DealDoc, type PayLine } from './sales';
import { collectNote, missingN, wonDocs, workDaysAfter } from './wonDocs';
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
