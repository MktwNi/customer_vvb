/**
 * The status where it is read and changed (StatusPick.tsx): its mark alone at a row's end and on a card; at the head of a
 * job's page the mark with its word, and the lines under it. The picker itself opens in a portal: it is used for real in a
 * browser. Made-up jobs; react-dom/server, no DOM.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { StatusHead, StatusMark } from './StatusPick';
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
type Steps = Record<string, { d: string; n: string }>;
interface Opts { p?: Partial<Deal>; ro?: boolean; keep?: boolean; more?: (s: SalesState) => void; id?: string }
/** What is drawn of one job (Company A), or of another that `more` adds. */
function draw(steps: Steps, o: Opts, what: (d: Deal) => ReactNode) {
  const s = emptySales();
  s.deals = { a: newDeal({ id: 'a', client: 'Company A', year: '2569', ...o.p }, 'ทดสอบ', ADDED) };
  s.steps = Object.fromEntries(Object.entries(steps).map(([k, v]) => [k.includes('/') ? k : 'a/' + k, v]));
  o.more?.(s);
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  return renderToStaticMarkup(<AppProvider engine={e}>{what(s.deals[o.id || 'a'])}</AppProvider>).replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');
}
function head(steps: Steps, o: Opts = {}) {
  const h = draw(steps, o, (d) => <StatusHead d={d} ro={!!o.ro} keep={o.keep} rest={<small>ทำแล้ว 1 จาก 5 ขั้น</small>} />);
  const lines = [...h.matchAll(/<small([^>]*)>([\s\S]*?)<\/small>/g)].map((m) => (m[1].includes('bad') ? '! ' : '') + m[2].replace(/<[^>]+>/g, ''));
  const [, mark, word] = /<span class="st-w">(?:<svg class="st-i (\w+)"[\s\S]*?<\/svg>)?<span>([^<]*)</.exec(h)!;
  return { word, mark, press: h.includes('data-cst='), lines };
}
/** The mark by itself: a row's, or a card's. */
const alone = (steps: Steps, o: Opts & { look?: 'card' } = {}) => draw(steps, o, (d) => <StatusMark d={d} ro={!!o.ro} look={o.look} />);
const words = (h: string) => h.replace(/<[^>]+>/g, '');
const wait = (day = '', why = '') => ({ [STATUS_KEY]: markRec({ st: 'wait', day, why }) });
const TALKED = { CONTACT: { d: '2026-12-22', n: 'คุยแล้ว' } }, LONG_AGO = { CONTACT: { d: '2026-10-01', n: 'คุยแล้ว' } };
const YES = { 'CLOSED DEAL': { d: '2026-12-24', n: 'YES' } };

describe('the status at the head of a job', () => {
  it('has how far the job is where there is nothing more to say', () => {
    expect(head({})).toEqual({ word: 'ยังไม่เริ่ม', mark: 'new', press: true, lines: ['ทำแล้ว 1 จาก 5 ขั้น'] });
    expect(head(TALKED)).toEqual({ word: 'กำลังคุย', mark: 'talk', press: true, lines: ['ทำแล้ว 1 จาก 5 ขั้น'] });
    expect(head({ ...LONG_AGO, 'CLOSED DEAL': { d: '2026-12-24', n: 'NO' } })).toEqual({ word: 'ไม่ได้งาน', mark: 'lost', press: true, lines: ['ทำแล้ว 1 จาก 5 ขั้น'] });
  });
  it('calls for a contact after 14 days, in red', () => {
    expect(head(LONG_AGO).lines).toEqual(['! ไม่ได้ติดต่อ 89 วัน']);
  });
  it('says of a Waiting customer when, and what for', () => {
    expect(head({ ...LONG_AGO, ...wait('2027-03-29', 'รองบประมาณปีหน้า') })).toEqual({ word: 'Waiting', mark: 'wait', press: true, lines: ['ติดต่อใหม่ 29 มี.ค.', 'รองบประมาณปีหน้า'] });
    expect(head({ ...LONG_AGO, ...wait('2026-12-28', 'รอผู้บริหาร') }).lines).toEqual(['! ถึงวันติดต่อ | 28 ธ.ค.', 'รอผู้บริหาร']);
    expect(head({ ...LONG_AGO, ...wait() }).lines).toEqual(['ยังไม่ใส่วันติดต่อ']);
    // (contacted since the day that was set, and long ago again: both are to be done)
    expect(head({ CONTACT: { d: '2026-12-01', n: 'โทรแล้ว' }, ...wait('2026-11-20') }).lines).toEqual(['! ไม่ได้ติดต่อ 28 วัน', 'ยังไม่ใส่วันใหม่']);
  });
  it('says how much of a win is paid', () => {
    expect(head({ ...TALKED, ...YES })).toEqual({ word: 'ได้งาน', mark: 'won', press: true, lines: ['รอชำระเงิน'] });
    expect(head({ ...TALKED, ...YES, PAY1: { d: '2026-12-26', n: 'รับแล้ว' } }).lines).toEqual(['รับครบแล้ว']);
  });
  it('is plain words for an account that only reads, and once the job is closed', () => {
    expect(head({ ...LONG_AGO, ...wait('2027-03-29') }, { ro: true })).toEqual({ word: 'Waiting', mark: 'wait', press: false, lines: ['ติดต่อใหม่ 29 มี.ค.'] });
    const closed: Partial<Deal> = { jobStatus: 'closed', closedDate: '2026-12-25' };
    expect(head({ ...TALKED, ...YES }, { p: closed })).toEqual({ word: 'ได้งาน', mark: 'won', press: false, lines: ['ทำแล้ว 1 จาก 5 ขั้น'] });
    // (nobody wrote how it ended: no mark of the six says it)
    expect(head(TALKED, { p: closed })).toEqual({ word: 'ปิดงาน', mark: undefined, press: false, lines: ['ทำแล้ว 1 จาก 5 ขั้น'] });
  });
  it("is the payer's on a company of a joint quotation, changed on the quotation", () => {
    const joint = (s: SalesState) => {
      s.deals.m = newDeal({ id: 'm', client: 'Company M', year: '2569' }, 'ทดสอบ', ADDED);
      s.jqt = { a: { title: 'ใบเสนอราคาร่วม', at: ADDED, by: 'ทดสอบ' } };
      s.jqm = { 'a/m': { share: null, pct: null, at: ADDED, by: 'ทดสอบ' } };
    };
    expect(head(wait('2027-01-30'), { more: joint, id: 'm' })).toEqual({ word: 'Waiting', mark: 'wait', press: false, lines: ['ติดต่อใหม่ 30 ม.ค.'] });
    // (the quotation's own page always says its companies too)
    expect(head(wait('2027-01-30'), { more: joint, keep: true })).toEqual({ word: 'Waiting', mark: 'wait', press: true, lines: ['ติดต่อใหม่ 30 ม.ค.', 'ทำแล้ว 1 จาก 5 ขั้น'] });
  });
});

describe('the status alone at the end of a row, and on a card', () => {
  it('is a mark without a word ("ใช้แค่ icon"): the word is for whoever points at it, or listens', () => {
    const h = alone(TALKED);
    expect(words(h)).toBe('');
    expect(h).toContain('class="st-i talk" width="20" height="20"');
    expect(h).toContain('aria-label="สถานะ กำลังคุย ของ Company A เปลี่ยนสถานะ"');
    expect(h).toContain('title="กำลังคุย | ล่าสุด CONTACT | กดเพื่อเปลี่ยนสถานะ"');
    expect(h).toContain('aria-haspopup="dialog"');
  });
  it('is larger on a card, for a finger', () => {
    expect(alone(TALKED, { look: 'card' })).toContain('class="st-i talk" width="24" height="24"');
  });
  it('takes no look of the app by its name: ".card" is a white box with a shadow, which stood round the mark on a phone', () => {
    const own = (h: string) => /class="([^"]*\bcst-b\b[^"]*)"/.exec(h)![1].split(' ');
    expect(own(alone(TALKED, { look: 'card' }))).toEqual(['cst-b', 'at-card', 'hv']);
    expect(own(alone(TALKED))).toEqual(['cst-b', 'at-row', 'hv']);
  });
  it('says of a won job how much is paid, and of one who waits when and what for', () => {
    expect(alone({ ...TALKED, ...YES })).toContain('title="ได้งาน | รอชำระเงิน | กดเพื่อเปลี่ยนสถานะ"');
    expect(alone({ ...LONG_AGO, ...wait('2027-03-29', 'รองบประมาณปีหน้า') })).toContain('title="Waiting | ติดต่อใหม่ 29 มี.ค. | รองบประมาณปีหน้า | กดเพื่อเปลี่ยนสถานะ"');
  });
  it('is no button for an account that only reads, and says its word all the same', () => {
    const h = alone(TALKED, { ro: true });
    expect(h).not.toContain('<button');
    expect(h).toContain('role="img" aria-label="สถานะ กำลังคุย"');
    expect(h).toContain('title="กำลังคุย | ล่าสุด CONTACT"');
  });
  it('is changed on the quotation for a company of a joint one, and says so', () => {
    const h = alone(TALKED, { id: 'm', more: (s) => {
      s.deals.m = newDeal({ id: 'm', client: 'Company M', year: '2569' }, 'ทดสอบ', ADDED);
      s.jqt = { a: { title: 'ใบเสนอราคาร่วม', at: ADDED, by: 'ทดสอบ' } };
      s.jqm = { 'a/m': { share: null, pct: null, at: ADDED, by: 'ทดสอบ' } };
    } });
    expect(h).not.toContain('<button');
    expect(h).toMatch(/title="[^"]*เปลี่ยนสถานะได้ที่หัวใบเสนอราคาร่วม"/);
  });
  it('is the word where there is no mark: a job closed without a result', () => {
    expect(words(alone(TALKED, { p: { jobStatus: 'closed', closedDate: '2026-12-25' } }))).toBe('ปิดงาน');
  });
});
