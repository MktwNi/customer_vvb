/**
 * The Sales Tracker's groups, each a card of its own (owner, 29 Dec 2569, of the band of colour before it: "ไม่ชอบที่คั่นด้วยสี
 * แบบนี้เลย"): the columns' names once over the cards, a head that says what its figures are, and in each card a table with
 * a name and column names for a reader. Made-up companies and amounts; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Sales } from './Sales';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { STATUS_KEY, markRec } from '../lib/custStatus';
import { emptySales, newDeal, setMoneyHidden, type Deal } from '../lib/sales';
import type { CapId, CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';

const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, phone: false }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});
vi.mock('../components/Sidebar', async (importOriginal) => ({ ...(await importOriginal<typeof import('../components/Sidebar')>()), useMedia: (q: string) => at.phone && q === '(max-width: 760px)' }));

const YEAR = '2569', ADDED = '2026-12-20T05:00:00.000Z', URL = 'https://script.google.com/macros/s/AKfycbyFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFake/exec';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
});
afterEach(() => {
  at.ui = {};
  at.phone = false;
  vi.useRealTimers();
});

/** Two หมวด and one customer who waits. */
function engine(caps?: CapId[]) {
  const s = emptySales();
  s.pays = {};
  s.acts = {};
  s.cfg = { ...s.cfg, sections: ['งานแสดงสินค้า', 'แนะนำต่อ'] };
  const add = (id: string, p: Partial<Deal>) => (s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, resp: 'ทดสอบ', order: Object.keys(s.deals).length, ...p }, 'ทดสอบ', ADDED));
  add('a', { section: 'งานแสดงสินค้า', forecast: 100, actual: 40 });
  add('b', { section: 'งานแสดงสินค้า', forecast: 200 });
  add('c', { section: 'แนะนำต่อ' });
  add('w', { section: 'แนะนำต่อ', forecast: 4000 });
  s.steps['w/CONTACT'] = { d: '2026-10-01', n: 'คุยแล้ว' };
  s.steps[`w/${STATUS_KEY}`] = markRec({ st: 'wait', day: '2027-03-29', why: '' });
  if (caps && !caps.includes('view.money')) {
    Object.values(s.deals).forEach((d) => Object.assign(d, { forecast: null, actual: null }));
    setMoneyHidden(s, true);
  }
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  if (caps) {
    e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
    e.session = { url: URL, u: 'u1', name: 'ผู้ใช้', role: 'viewer', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'viewer', caps: Object.fromEntries(caps.map((k) => [k, 'all'])) as CapSet } as Session;
  }
  return e;
}
function page(ui: Partial<UIState> = {}, caps?: CapId[]) {
  at.ui = { slYear: YEAR, ...ui };
  return renderToStaticMarkup(<AppProvider engine={engine(caps)}><Sales /></AppProvider>).replace(/<!-- -->/g, '');
}

const words = (h: string) => h.replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
/** What only a reader is told, taken out: what the eye reads. */
const seen = (h: string) => words(h.replace(/<span class="sr-only">[\s\S]*?<\/span>/g, ' '));
const cards = (h: string) => h.split('<section class="sl-group').slice(1).map((x) => x.split('</section>')[0]);
/** A card's head: all of it that stands before its table. */
const headOf = (c: string) => c.slice(c.indexOf('<div class="sl-sec">')).split('<table')[0];

describe('a group of the table', () => {
  it('is a card of its own, named by its heading, with a table of its rows by the same name', () => {
    const list = cards(page());
    expect(list.map((c) => words(/<h3 class="sl-sec-name"[^>]*>([\s\S]*?)<\/h3>/.exec(headOf(c))![1]))).toEqual(['งานแสดงสินค้า', 'แนะนำต่อ', 'Waiting']);
    for (const c of list) {
      const id = /<h3 class="sl-sec-name" id="([^"]+)"/.exec(c)![1];
      expect(c.split('>')[0]).toContain(`aria-labelledby="${id}"`);
      expect(/<table[^>]*>/.exec(c)![0]).toContain(`aria-labelledby="${id}"`);
      // its head stands over the table, not in it: no row of the list is a head
      expect(c.indexOf('</table>')).toBeGreaterThan(c.indexOf('class="sl-sec"'));
      expect(/<table[\s\S]*<\/table>/.exec(c)![0]).not.toContain('sl-sec-name');
    }
    expect(new Set(list.map((c) => /id="(sl-sec-[^"]+)"/.exec(c)![1])).size).toBe(3);
    expect(list.map((c) => [...c.matchAll(/<tr class="sl-row[^>]*data-id="([^"]*)"/g)].map((m) => m[1]).join(' '))).toEqual(['a b', 'c', 'w']);
  });
  it('has the names of its columns for a reader; the eye reads them once, over the cards', () => {
    // ("และ Actual" is there where the narrow table folds that column into this one: index.css .sl-th-ac2)
    const NAMES = ['ขยาย', 'ลูกค้า', 'ผู้รับผิดชอบ', 'บริการ', 'ขั้นตอน | ถัดไป', 'ติดต่อล่าสุด', 'Forecast และ Actual', 'Actual', 'สถานะ', 'เพิ่มเติม'];
    const h = page();
    for (const c of cards(h)) {
      const thead = /<thead[\s\S]*?<\/thead>/.exec(c)![0];
      expect([...thead.matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => words(m[1]))).toEqual(NAMES);
      expect(seen(thead)).toBe('');
      expect(c.match(/<col /g)).toHaveLength(NAMES.length);
    }
    const bar = /<div class="sl-head">([\s\S]*?)<\/div>/.exec(h)![1];
    expect(seen(bar)).toMatch(/^ลูกค้า ย่อทุกกลุ่ม ผู้รับ ผิดชอบ บริการ ขั้นตอน \| ถัดไป ติดต่อล่าสุด Forecast .* Actual .* สถานะ$/);
    // laid out in the columns of the tables under it, and no table of data itself
    expect(bar).toContain('role="presentation"');
    expect(bar).not.toMatch(/<th[ >]/);
    expect(bar.match(/<col /g)).toHaveLength(NAMES.length);
    expect(h.match(/class="sl-head"/g)).toHaveLength(1);
  });
  it('says in its head what each sum is: there is no column over it for a reader', () => {
    const [a, b, w] = cards(page()).map(headOf);
    expect(words(a)).toBe('งานแสดงสินค้า 2 ราย Forecast 300 Actual 40 เพิ่มในหมวดนี้');
    expect(seen(a)).toBe('งานแสดงสินค้า 2 ราย 300 40 เพิ่มในหมวดนี้');
    expect(seen(b)).toBe('แนะนำต่อ 1 ราย — — เพิ่มในหมวดนี้');
    expect(words(w)).toMatch(/ Forecast 4,000 Actual —$/);
  });
  it('is its head alone once folded', () => {
    const [a, b] = cards(page({ slCollapsed: { งานแสดงสินค้า: 1 } }));
    expect(a.split('"')[0]).toBe(' closed');
    expect(a).not.toContain('<table');
    expect(headOf(a)).toContain('aria-expanded="false"');
    expect(seen(headOf(a))).toBe('งานแสดงสินค้า 2 ราย 300 40 เพิ่มในหมวดนี้');
    expect(b.split('"')[0]).toBe('');
    expect(b).toContain('<table');
  });
  it('has no sums for an account that may not see amounts', () => {
    const h = page({}, ['view.sales', 'view.plan', 'docs.open']);
    expect(cards(h)).toHaveLength(3);
    for (const c of cards(h)) expect(words(headOf(c))).not.toMatch(/Forecast|Actual|\d,?\d{2}/);
  });
});

describe('a group of the phone\'s list', () => {
  it('is a heading over its customers\' cards', () => {
    at.phone = true;
    const h = page(), list = h.split('<section class="sl-mgroup').slice(1).map((x) => x.split('</section>')[0]);
    expect(list.map((c) => words(/<h3 class="sl-sec-name">([\s\S]*?)<\/h3>/.exec(c)![1]))).toEqual(['งานแสดงสินค้า', 'แนะนำต่อ', 'Waiting']);
    expect(h).not.toContain('<table');
  });
});
