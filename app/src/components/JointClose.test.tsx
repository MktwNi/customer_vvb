/**
 * Closing a joint quotation (JointQt.tsx JointClose): one that was won can be reminded of its next round, once for all its
 * companies, as a single job can (CloseJob.test.tsx). What closing writes is the engine's (lib/jointClose.engine.test.ts).
 * Made-up customers; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { JointClose } from './JointQt';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, type Deal, type SalesState } from '../lib/sales';

beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
});
afterEach(() => void vi.useRealTimers());

const words = (x: string) => x.replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
const add = (s: SalesState, id: string, client: string, o: Partial<Deal> = {}) => (s.deals[id] = newDeal({ id, client, year: '2569', service: ['CFP'], ...o }, 'ทดสอบ', '2026-12-20T05:00:00.000Z'));
const NAMES = ['บริษัท ตัวอย่างหนึ่ง จำกัด', 'บริษัท ตัวอย่างสอง จำกัด', 'บริษัท ตัวอย่างสาม จำกัด'];
/** Joint quotation `h` of `year`, its companies on rows `h1`, `h2`, … */
function joint(s: SalesState, h: string, year: string, names = NAMES) {
  add(s, h, 'สมาคมตัวอย่าง', { year, forecast: 9000 });
  (s.jqt ||= {})[h] = { title: 'CFP สมาคมตัวอย่าง', at: '2026-12-20T05:00:00.000Z', by: 'ทดสอบ' };
  names.forEach((n, i) => {
    add(s, `${h}${i + 1}`, n, { year });
    (s.jqm ||= {})[`${h}/${h}${i + 1}`] = { share: null, pct: null, at: `2026-12-20T05:00:0${i}.000Z`, by: 'ทดสอบ' };
  });
}
function open(put: (s: SalesState) => void = () => {}, result = 'YES', names = NAMES) {
  const s = emptySales();
  s.acts = {};
  joint(s, 'h', '2569', names);
  if (result) s.steps['h/CLOSED DEAL'] = { d: '2026-12-01', n: result };
  put(s);
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  const h = renderToStaticMarkup(<AppProvider engine={e}><JointClose hid="h" onClose={() => {}} /></AppProvider>).replace(/<!-- -->/g, '');
  return {
    html: h,
    title: /role="dialog"[^>]*aria-label="([^"]*)"/.exec(h)![1],
    buttons: [...h.matchAll(/<button type="(\w+)"([^>]*)>([\s\S]*?)<\/button>/g)].filter((m) => words(m[3])).map((m) => `${words(m[3])} ${m[1]}`),
    again: /<input type="checkbox" role="switch"/.test(h) ? { on: /<input type="checkbox" role="switch"[^>]*checked/.test(h), word: words(/<label class="cl-sw"[^>]*>([\s\S]*?)<input/.exec(h)![1]), day: /type="date"[^>]*value="([^"]*)"/.exec(h)?.[1] } : null,
  };
}

describe('closing a joint quotation', () => {
  it('one that was won: a reminder a year on for the whole of it, there to be switched off; Enter closes', () => {
    const c = open();
    expect(c.title).toBe('ปิดงานใบเสนอราคาร่วม?');
    expect(c.again).toEqual({ on: true, word: 'เตือนต่องานปีหน้า เตือนครั้งเดียวทั้งใบ ผลยังเป็นได้งาน ยอดไม่เปลี่ยน ถึงวันแล้วขึ้นเตือนในแท็บ Waiting', day: '2027-12-29' });
    expect(c.buttons).toEqual(['ยกเลิก button', 'ปิดงานทั้ง 3 บริษัท submit']);
  });
  it('one whose next round is there already, or whose companies all have a job of that year: none unless it is switched on, said why', () => {
    expect(open((s) => joint(s, 'n', '2570')).again).toEqual({ on: false, word: 'เตือนต่องานปีหน้า มีใบเสนอราคาร่วมปี 2570 แล้ว', day: undefined });
    const jobs = (s: SalesState) => NAMES.forEach((n, i) => add(s, `j${i}`, n, { year: '2570', jobStatus: 'closed' }));
    expect(open(jobs).again).toEqual({ on: false, word: 'เตือนต่องานปีหน้า ทุกบริษัทมีงานปี 2570 แล้ว', day: undefined });
  });
  it('the line under the payer ends between its items, never inside "3 บริษัท"', () => {
    expect(/<p class="jx-p">[\s\S]*?<\/p>/.exec(open().html)![0]).toContain('<span><i aria-hidden="true">|</i>3 <span class="th-w">บริษัท</span></span>');
  });
  it('a list longer than a phone has room for scrolls in a box of its own, reached by the keyboard too, so that the reminder and the buttons stay in sight', () => {
    const list = (n: number) => open(() => {}, 'YES', Array.from({ length: n }, (_, i) => `บริษัท ตัวอย่าง ${i + 1} จำกัด`)).html;
    const box = '<div class="scr jx-list"><div class="scr-x" tabindex="0" role="group" aria-label="บริษัทในใบเสนอราคานี้"><div role="table"><div class="jx-r ph" role="row">';
    expect(list(4)).toContain(box);
    expect(list(3)).not.toContain('scr-x');
    expect(list(3)).toContain('<div class="jx-list" role="table" aria-label="บริษัทในใบเสนอราคานี้"><div class="jx-r ph" role="row">');
    // (the sum is the box's last row: it stays at its end)
    expect(list(4).split('scr-bar')[0]).toMatch(/<div class="jx-r sum" role="row">.*9,000<\/span><\/div><\/div><\/div><i class="$/);
  });
  it('one that was not won, or whose payer\'s row is closed already, asks nothing of it', () => {
    expect(open(() => {}, 'NO').again).toBeNull();
    expect(open(() => {}, '').again).toBeNull();
    expect(open((s) => void Object.assign(s.deals.h, { jobStatus: 'closed', closedDate: '2026-12-10' })).again).toBeNull();
  });
});
