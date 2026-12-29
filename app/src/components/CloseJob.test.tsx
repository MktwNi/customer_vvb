/**
 * Closing a job has one way, ปิดงาน (CloseJob.tsx): what the dialog says of a job that was won, lost or has no answer yet; of a
 * won one, a day to be reminded of the next one; of any other, Waiting in place of closing. What saving writes is the engine's
 * (lib/recontact.engine.test.ts, lib/custStatus.engine.test.ts). Made-up customers; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { CloseJob, WaitInstead } from './CloseJob';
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

const words = (x: string) => x.replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
const add = (s: SalesState, id: string, o: Partial<Deal> = {}) => (s.deals[id] = newDeal({ id, client: 'บริษัท ตัวอย่าง จำกัด', year: '2569', service: ['CFO'], forecast: 5000, ...o }, 'ทดสอบ', '2026-12-20T05:00:00.000Z'));
function open(put: (s: SalesState) => void, View = CloseJob) {
  const s = emptySales();
  s.acts = {};
  add(s, 'a');
  put(s);
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  const h = renderToStaticMarkup(<AppProvider engine={e}><View d={s.deals.a} onClose={() => {}} /></AppProvider>).replace(/<!-- -->/g, '');
  const buttons = [...h.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => words(m[2])).filter(Boolean);
  return {
    h, buttons, title: /role="dialog"[^>]*aria-label="([^"]*)"/.exec(h)![1], says: words(/<p[^>]*>([\s\S]*?)<\/p>/.exec(h)![1]),
    again: /<input type="checkbox" role="switch"/.test(h) ? { on: /<input type="checkbox" role="switch"[^>]*checked/.test(h), word: words(/<label class="cl-sw"[^>]*>([\s\S]*?)<input/.exec(h)![1]), day: /type="date"[^>]*value="([^"]*)"/.exec(h)?.[1] } : null,
    still: words(/<p class="cl-still"[^>]*>([\s\S]*?)<\/p>/.exec(h)?.[1] || ''),
  };
}
const result = (s: SalesState, n: 'YES' | 'NO') => void (s.steps['a/CLOSED DEAL'] = { d: '2026-12-01', n });
const paid = (s: SalesState) => {
  result(s, 'YES');
  s.pays['a/PAY1'] = { amt: 5000, pct: null, due: '2026-12-10', rel: null, how: 'transfer', howT: '', note: '', rcv: '2026-12-10', got: null, full: false, fullAt: null, add: false, at: '2026-12-10T05:00:00.000Z', by: 'ทดสอบ' };
};

describe('closing a job', () => {
  it('one that was won and is paid: one button, and a reminder a year on that is there to be switched off', () => {
    const c = open(paid);
    expect(c.title).toBe('ปิดงานตอนนี้?');
    expect(c.says).toBe('งาน “ตัวอย่าง | CFO” ได้งานและรับชำระครบแล้ว ปิดแล้วงานจะย้ายไปแท็บปิดงาน เปิดกลับได้');
    expect(c.again).toEqual({ on: true, word: 'เตือนต่องานปีหน้า ผลยังเป็นได้งาน ยอดไม่เปลี่ยน ถึงวันแล้วขึ้นเตือนในแท็บ Waiting', day: '2027-12-29' });
    expect(c.buttons).toEqual(['ยกเลิก', 'ปิดงาน']);
    expect(c.still).toBe('');
  });
  it('one of a company that has its next job already: no reminder unless it is switched on', () => {
    const c = open((s) => (paid(s), void add(s, 'b', { year: '2570' })));
    expect(c.again).toEqual({ on: false, word: 'เตือนต่องานปีหน้า บริษัทนี้มีงานปี 2570 แล้ว', day: undefined });
  });
  it('one that was not won: one button, and Waiting in its place while there is still a chance', () => {
    const c = open((s) => result(s, 'NO'));
    expect(c.says).toBe('งาน “ตัวอย่าง | CFO” ไม่ได้งาน ปิดแล้วงานจะย้ายไปแท็บปิดงาน เปิดกลับได้');
    expect(c.again).toBeNull();
    expect(c.still).toBe('ถ้ายังมีโอกาส เปลี่ยนเป็น Waiting แล้วใส่วันติดต่อใหม่แทนการปิด');
    expect(c.buttons).toEqual(['เปลี่ยนเป็น Waiting', 'ยกเลิก', 'ปิดงาน']);
  });
  it('one without an answer yet says what closing it does to its Forecast; one Waiting already is offered another day', () => {
    expect(open(() => {}).says).toBe('งาน “ตัวอย่าง | CFO” ยังไม่มีผลการขาย ปิดแล้วงานจะย้ายไปแท็บปิดงาน ยอดไม่นับใน Forecast รวม เปิดกลับได้');
    const c = open((s) => void (s.steps[`a/${STATUS_KEY}`] = markRec({ st: 'wait', day: '2027-01-05', why: 'รองบ' })));
    expect(c.still).toBe('ถ้ายังมีโอกาส ใส่วันติดต่อใหม่ แทนการปิด');
  });
  it('no word is left of a second way to close', () => {
    [paid, (s: SalesState) => result(s, 'NO')].forEach((put) => expect(open(put).h).not.toMatch(/เก็บไว้ติดตาม|type="radio"/));
  });
});

describe('Waiting in place of closing', () => {
  it('asks when to contact them again and what for, and chooses nothing for anyone', () => {
    const c = open((s) => result(s, 'NO'), WaitInstead);
    expect(c.title).toBe('เปลี่ยนเป็น Waiting');
    expect(c.says).toBe('งาน “ตัวอย่าง | CFO” จะไปอยู่ในแท็บ Waiting และถึงวันแล้วระบบจะเตือน');
    expect(c.buttons).toEqual(['อีก 1 เดือน', 'อีก 3 เดือน', 'ต้นปีหน้า', 'เลือกวันที่', 'ยกเลิก', 'บันทึก']);
    expect(c.h).not.toContain('aria-pressed="true"');
    expect(c.h).toMatch(/<button type="submit"[^>]*disabled/);
    expect(words(/role="status"[^>]*>([\s\S]*?)<\/span>/.exec(c.h)![1])).toBe('เลือกก่อนว่าจะติดต่อใหม่เมื่อไร');
  });
  it('of one Waiting already, only its day and what it waits for', () => {
    const c = open((s) => void (s.steps[`a/${STATUS_KEY}`] = markRec({ st: 'wait', day: '2027-01-05', why: 'รองบ' })), WaitInstead);
    expect(c.title).toBe('วันติดต่อใหม่');
    expect(c.h).toContain('value="รองบ"');
  });
});
