/**
 * The status at the head of a job's page (StatusPick.tsx StatusHead): the word that is pressed to change it and the lines
 * under it. The picker itself opens in a portal: it is used for real in a browser. Made-up jobs; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { StatusHead } from './StatusPick';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { STATUS_KEY, markRec } from '../lib/custStatus';
import { emptySales, newDeal, type Deal, type SalesState } from '../lib/sales';

beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
});
afterEach(() => void vi.useRealTimers());

const ADDED = '2026-12-20T05:00:00.000Z';
function head(steps: Record<string, { d: string; n: string }>, o: { p?: Partial<Deal>; ro?: boolean; keep?: boolean; more?: (s: SalesState) => void; id?: string } = {}) {
  const s = emptySales();
  s.deals = { a: newDeal({ id: 'a', client: 'Company A', year: '2569', ...o.p }, 'ทดสอบ', ADDED) };
  s.steps = Object.fromEntries(Object.entries(steps).map(([k, v]) => [k.includes('/') ? k : 'a/' + k, v]));
  o.more?.(s);
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  const h = renderToStaticMarkup(<AppProvider engine={e}><StatusHead d={s.deals[o.id || 'a']} ro={!!o.ro} keep={o.keep} rest={<small>ทำแล้ว 1 จาก 5 ขั้น</small>} /></AppProvider>).replace(/<!-- -->/g, '');
  const lines = [...h.matchAll(/<small([^>]*)>([\s\S]*?)<\/small>/g)].map((m) => (m[1].includes('bad') ? '! ' : '') + m[2].replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' '));
  return { word: /<span class="st[^"]*">([^<]*)</.exec(h)![1], press: h.includes('data-cst='), lines };
}
const wait = (day = '', why = '') => ({ [STATUS_KEY]: markRec({ st: 'wait', day, why }) });
const TALKED = { CONTACT: { d: '2026-12-22', n: 'คุยแล้ว' } }, LONG_AGO = { CONTACT: { d: '2026-10-01', n: 'คุยแล้ว' } };
const YES = { 'CLOSED DEAL': { d: '2026-12-24', n: 'YES' } };

describe('the status at the head of a job', () => {
  it('has how far the job is where there is nothing more to say', () => {
    expect(head({})).toEqual({ word: 'ยังไม่เริ่ม', press: true, lines: ['ทำแล้ว 1 จาก 5 ขั้น'] });
    expect(head(TALKED)).toEqual({ word: 'กำลังพูดคุย', press: true, lines: ['ทำแล้ว 1 จาก 5 ขั้น'] });
    expect(head({ ...LONG_AGO, 'CLOSED DEAL': { d: '2026-12-24', n: 'NO' } })).toEqual({ word: 'ไม่ได้งาน', press: true, lines: ['ทำแล้ว 1 จาก 5 ขั้น'] });
  });
  it('calls for a contact after 14 days, in red', () => {
    expect(head(LONG_AGO).lines).toEqual(['! ไม่ได้ติดต่อ 89 วัน']);
  });
  it('says of a Waiting customer when, and what for', () => {
    expect(head({ ...LONG_AGO, ...wait('2027-03-29', 'รองบประมาณปีหน้า') })).toEqual({ word: 'Waiting', press: true, lines: ['ติดต่อใหม่ 29 มี.ค.', 'รองบประมาณปีหน้า'] });
    expect(head({ ...LONG_AGO, ...wait('2026-12-28', 'รอผู้บริหาร') }).lines).toEqual(['! ถึงวันติดต่อแล้ว | 28 ธ.ค.', 'รอผู้บริหาร']);
    expect(head({ ...LONG_AGO, ...wait() }).lines).toEqual(['ยังไม่ใส่วันติดต่อ']);
    // (contacted since the day that was set, and long ago again: both are to be done)
    expect(head({ CONTACT: { d: '2026-12-01', n: 'โทรแล้ว' }, ...wait('2026-11-20') }).lines).toEqual(['! ไม่ได้ติดต่อ 28 วัน', 'ยังไม่ใส่วันติดต่อ']);
  });
  it('says how much of a win is paid', () => {
    expect(head({ ...TALKED, ...YES })).toEqual({ word: 'ได้งาน', press: true, lines: ['รอชำระเงิน'] });
    expect(head({ ...TALKED, ...YES, PAY1: { d: '2026-12-26', n: 'รับแล้ว' } }).lines).toEqual(['รับครบแล้ว']);
  });
  it('is plain words for an account that only reads, and once the job is closed', () => {
    expect(head({ ...LONG_AGO, ...wait('2027-03-29') }, { ro: true })).toEqual({ word: 'Waiting', press: false, lines: ['ติดต่อใหม่ 29 มี.ค.'] });
    const closed: Partial<Deal> = { jobStatus: 'closed', closedDate: '2026-12-25' };
    expect(head({ ...TALKED, ...YES }, { p: closed })).toEqual({ word: 'ได้งาน', press: false, lines: ['ทำแล้ว 1 จาก 5 ขั้น'] });
    expect(head(TALKED, { p: closed })).toEqual({ word: 'ปิดงาน', press: false, lines: ['ทำแล้ว 1 จาก 5 ขั้น'] });
  });
  it("is the payer's on a company of a joint quotation, changed on the quotation", () => {
    const joint = (s: SalesState) => {
      s.deals.m = newDeal({ id: 'm', client: 'Company M', year: '2569' }, 'ทดสอบ', ADDED);
      s.jqt = { a: { title: 'ใบเสนอราคาร่วม', at: ADDED, by: 'ทดสอบ' } };
      s.jqm = { 'a/m': { share: null, pct: null, at: ADDED, by: 'ทดสอบ' } };
    };
    expect(head(wait('2027-01-30'), { more: joint, id: 'm' })).toEqual({ word: 'Waiting', press: false, lines: ['ติดต่อใหม่ 30 ม.ค.'] });
    // (the quotation's own page always says its companies too)
    expect(head(wait('2027-01-30'), { more: joint, keep: true })).toEqual({ word: 'Waiting', press: true, lines: ['ติดต่อใหม่ 30 ม.ค.', 'ทำแล้ว 1 จาก 5 ขั้น'] });
  });
});
