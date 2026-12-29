/**
 * What the tab Waiting asks for in its popovers (WaitPick.tsx): that somebody was contacted and what comes after, only the
 * next day, and of a finished job that is kept, its next round. What each saves is the engine's (lib/waitList.engine.test.ts);
 * here is what they show before anything is chosen. Made-up customers; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { WaitPick } from './WaitPick';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { STATUS_KEY, markRec } from '../lib/custStatus';
import { emptySales, newDeal } from '../lib/sales';

vi.mock('react-dom', async (orig) => ({ ...(await orig<typeof import('react-dom')>()), createPortal: (n: unknown) => n }));
const g = globalThis as { document?: unknown };
beforeAll(() => {
  vi.stubEnv('TZ', 'Asia/Bangkok');
  g.document = { body: {} };
});
afterAll(() => void delete g.document);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
});
afterEach(() => void vi.useRealTimers());

const YES = { d: '2026-12-01', n: 'YES' };
function pick(k: 'done' | 'day', o: { day?: string; why?: string; kept?: string } = {}) {
  const s = emptySales();
  s.acts = {};
  s.deals.a = newDeal({ id: 'a', client: 'บริษัท ตัวอย่าง จำกัด', year: '2569', forecast: 5000, ...(o.kept && { jobStatus: 'closed' as const, closedDate: '2026-12-01', recontact: o.kept }) }, 'ทดสอบ', '2026-12-20T05:00:00.000Z');
  s.steps['a/' + (o.kept ? 'CLOSED DEAL' : STATUS_KEY)] = o.kept ? YES : markRec({ st: 'wait', day: o.day || '', why: o.why || '' });
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  const h = renderToStaticMarkup(<AppProvider engine={e}><WaitPick ask={{ k, d: s.deals.a, el: {} as HTMLElement }} onClose={() => {}} /></AppProvider>).replace(/<!-- -->/g, '');
  const words = (x: string) => x.replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
  /** the choices of a group of buttons, "*" the one chosen */
  const group = (label: string) => {
    const id = new RegExp(`id="([^"]*)"[^>]*>${label}<`).exec(h)?.[1], at = h.split(id ? `aria-labelledby="${id}"` : `aria-label="${label}"`)[1] || '';
    return [...(at.split(/<label|<div|<\/form/)[0]).matchAll(/<button([^>]*aria-pressed="(true|false)"[^>]*)>([\s\S]*?)<\/button>/g)].map((m) => (m[2] === 'true' ? '*' : '') + words(m[3]));
  };
  return { label: /aria-label="([^"]*)"/.exec(h)![1], h, group, foot: words(/<span class="pop-sum"[\s\S]*?<\/span>(?=<button)/.exec(h)?.[0] || ''), off: /<button type="submit"[^>]*disabled/.test(h), value: (id: string) => new RegExp(`id="[^"]*${id}"[^>]*value="([^"]*)"`).exec(h)?.[1] };
}

describe('a customer just contacted', () => {
  it('how, what about, and what comes after: Waiting on, whose next day is not chosen for anyone', () => {
    const p = pick('done', { day: '2026-12-20', why: 'รองบประมาณ' });
    expect(p.label).toBe('ติดต่อ ตัวอย่าง แล้ว');
    expect(p.group('ประเภทการติดต่อ')).toEqual(['*โทร', 'อีเมล', 'นัดพบ', 'LINE', 'อื่นๆ']);
    expect(p.h).toContain('placeholder="คุยเรื่องอะไร (ไม่ใส่ก็ได้)"');
    expect(p.group('แล้วเป็นอย่างไรต่อ')).toEqual(['*Waiting', 'กำลังพูดคุย', 'เสนอราคาแล้ว', 'ได้งาน', 'ไม่ได้งาน']);
    expect(p.group('จะติดต่อใหม่เมื่อไร')).toEqual(['อีก 1 เดือน', 'อีก 3 เดือน', 'ต้นปีหน้า']);
    expect(p.value('why')).toBe('รองบประมาณ');
    expect([p.foot, p.off]).toEqual(['เลือกก่อนว่าจะติดต่อใหม่เมื่อไร', true]);
  });
});

describe('only the day, or what it waits for', () => {
  it('as they are, with nothing to save yet; no contact, no other status', () => {
    const p = pick('day', { day: '2027-01-29', why: 'รอผู้บริหาร' });
    expect(p.label).toBe('วันติดต่อใหม่ของ ตัวอย่าง');
    expect(p.group('จะติดต่อใหม่เมื่อไร')).toEqual(['*อีก 1 เดือน', 'อีก 3 เดือน', 'ต้นปีหน้า']);
    expect([p.value('why'), p.off]).toEqual(['รอผู้บริหาร', true]);
    for (const x of ['ประเภทการติดต่อ', 'แล้วเป็นอย่างไรต่อ', 'เสนอราคาแล้ว']) expect(p.h).not.toContain(x);
  });
});

describe('a finished job that is kept', () => {
  it('just contacted: its next round, another day, or no more', () => {
    const p = pick('done', { kept: '2026-12-28' });
    expect(p.label).toBe('ติดต่อ ตัวอย่าง แล้ว');
    expect(p.group('ประเภทการติดต่อ')[0]).toBe('*โทร');
    expect(p.group('แล้วเป็นอย่างไรต่อ')).toEqual(['เปิดรอบใหม่', '*เตือนอีกครั้ง', 'ไม่ต้องเตือนแล้ว']);
    expect([p.foot, p.off]).toEqual(['เลือกก่อนว่าจะเตือนวันไหน', true]);
  });
  it('its reminder alone', () => {
    const p = pick('day', { kept: '2027-01-29' });
    expect(p.label).toBe('เตือนต่องานของ ตัวอย่าง');
    expect(p.h).not.toContain('ประเภทการติดต่อ');
    expect(p.group('จะเตือนวันไหน')).toEqual(['*อีก 1 เดือน', 'อีก 3 เดือน', 'ต้นปีหน้า']);
    expect(p.off).toBe(true);
  });
});
