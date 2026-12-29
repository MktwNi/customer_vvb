/**
 * A joint quotation that is closed, on its own page (DealPanel, JointQt JointPanel) and on a company's: the day it is kept
 * until, where that is changed, and the way to its next round. Made-up customers; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { DealPanel } from './DealPanel';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, type Deal } from '../lib/sales';

const at = vi.hoisted(() => ({ ui: {} as Partial<UIState> }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
});
afterEach(() => {
  at.ui = {};
  vi.useRealTimers();
});

const WHEN = '2026-12-01T05:00:00.000Z';
const words = (h: string) => h.replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<br\/>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
/** The page of `id` in joint quotation `h` (companies a and b; closed 12 Dec with the payer's `result`), its payer's row changed by `p`. */
function panel(id: string, { p = {}, result = 'YES', can }: { p?: Partial<Deal>; result?: string; can?: GccEngine['can'] } = {}) {
  const s = emptySales(), closed: Partial<Deal> = { jobStatus: 'closed', closedDate: '2026-12-12' };
  s.acts = {};
  const add = (k: string, o: Partial<Deal>) => (s.deals[k] = newDeal({ id: k, client: `Company ${k.toUpperCase()}`, year: '2569', resp: 'มาลี', ...closed, ...o }, 'ทดสอบ', WHEN));
  add('h', { forecast: 9000, ...p });
  s.jqt = { h: { title: 'CFP กาแฟ', at: WHEN, by: 'ทดสอบ' } };
  s.jqm = {};
  ['a', 'b'].forEach((k, i) => {
    add(k, p.jobStatus === 'open' ? { jobStatus: 'open', closedDate: '' } : {});
    s.jqm![`h/${k}`] = { share: null, pct: null, at: `2026-12-01T05:00:0${i}.000Z`, by: 'ทดสอบ' };
  });
  if (result) for (const k of ['h', 'a', 'b']) s.steps[`${k}/CLOSED DEAL`] = { d: '2026-12-01', n: result };
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  e.loading = false;
  if (can) e.can = can;
  at.ui = { deal: id };
  const h = renderToStaticMarkup(<AppProvider engine={e}><DealPanel /></AppProvider>).replace(/<!-- -->/g, '');
  const day = /<div class="kept-date">[\s\S]*?<\/div>/.exec(h)?.[0];
  return {
    /** the buttons at the top, "-" those that are off */
    top: [.../<span class="dp-acts">([\s\S]*?)aria-label="ปิด"/.exec(h)![1].matchAll(/<button ([^>]*)>([\s\S]*?)<\/button>/g)].filter((m) => words(m[2])).map((m) => (/\sdisabled=/.test(m[1]) ? '-' : '') + words(m[2])),
    status: words(/<div class="dp-strip">\s*<div>([\s\S]*?)<\/small>/.exec(h)![1]),
    day: day ? { value: /type="date"[^>]*value="([^"]*)"/.exec(day)?.[1], label: words(day), off: /<button[^>]*\sdisabled=[^>]*>ไม่ต้องเตือน/.test(day) } : null,
    why: words(/<p id="dp-cycle-why"[^>]*>([\s\S]*?)<\/p>/.exec(h)?.[1] || ''),
    h,
  };
}

describe('a closed joint quotation on its own page', () => {
  it('kept: its status says the day, the day can be changed or taken away by the payer\'s result, and the way to its next round comes first', () => {
    const v = panel('h', { p: { recontact: '2027-12-12' } });
    expect(v.top).toEqual(['เปิดรอบใหม่', 'เปิดงานอีกครั้ง']);
    expect(v.status).toMatch(/ปิดงานแล้ว 12 ธ\.ค\. 2569 เตือนต่องาน 12 ธ\.ค\. 2570$/);
    expect(v.day).toMatchObject({ value: '2027-12-12', off: false });
    expect(v.day!.label).toContain('เตือนต่องาน');
    expect(/<section[^>]*aria-labelledby="jp-r"[\s\S]*?<\/section>/.exec(v.h)![0]).toContain('kept-date');
  });
  it('won and closed without a day: one can still be set; one that was not won has none to set, and may start its next round all the same', () => {
    expect(panel('h')).toMatchObject({ top: ['เปิดรอบใหม่', 'เปิดงานอีกครั้ง'], day: { value: '', off: true } });
    expect(panel('h', { result: 'NO' })).toMatchObject({ top: ['เปิดรอบใหม่', 'เปิดงานอีกครั้ง'], day: null });
  });
  it('still open: neither', () => {
    expect(panel('h', { p: { jobStatus: 'open', closedDate: '', recontact: '2027-12-12' } })).toMatchObject({ top: ['ปิดงาน'], day: null });
  });
  it('to an account that may only look it says the day and why the next round is off', () => {
    const v = panel('h', { p: { recontact: '2027-12-12' }, can: (c) => c.startsWith('view.') });
    expect(v).toMatchObject({ top: ['-เปิดรอบใหม่'], day: null, why: 'บัญชีนี้แก้งานนี้ไม่ได้ จึงเปิดรอบใหม่ไม่ได้' });
    expect(v.status).toMatch(/เตือนต่องาน 12 ธ\.ค\. 2570$/);
    expect(v.h).toContain('aria-describedby="dp-cycle-why"');
  });
});

describe('the page of a company in it', () => {
  it('says the day the quotation is kept until; it is changed, and the next round started, on the quotation\'s own page', () => {
    const v = panel('a', { p: { recontact: '2027-12-12' } });
    expect(v.status).toMatch(/ปิดงานแล้ว 12 ธ\.ค\. 2569 เตือนต่องาน 12 ธ\.ค\. 2570$/);
    expect(v).toMatchObject({ top: ['เปิดใบเสนอราคาร่วมอีกครั้ง'], day: null });
  });
});
