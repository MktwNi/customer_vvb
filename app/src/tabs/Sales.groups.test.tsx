/**
 * The Sales Tracker's groups on one sheet, parted by a dark line, space and a large name (owner, 29 Dec 2569, of the band of
 * colour before it: "ไม่ชอบที่คั่นด้วยสีแบบนี้เลย", and of a white card a group: "ไม่เอาเหมือน ai มาๆเลยครับ"): the columns' names once
 * over them all, a head that says what its figures are, and in each group a table with a name and column names for a
 * reader; a row is plain words. Made-up companies and amounts; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Sales } from './Sales';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, setMoneyHidden, type Deal, type SalesState } from '../lib/sales';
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

/** Two หมวด and one customer who said no. */
function engine(caps?: CapId[], set?: (s: SalesState) => void) {
  const s = emptySales();
  s.pays = {};
  s.acts = {};
  s.cfg = { ...s.cfg, sections: ['งานแสดงสินค้า', 'แนะนำต่อ'] };
  const add = (id: string, p: Partial<Deal>) => (s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, resp: 'ทดสอบ', order: Object.keys(s.deals).length, ...p }, 'ทดสอบ', ADDED));
  add('a', { section: 'งานแสดงสินค้า', forecast: 100, actual: 40 });
  add('b', { section: 'งานแสดงสินค้า', forecast: 200 });
  add('c', { section: 'แนะนำต่อ' });
  add('x', { section: 'แนะนำต่อ', forecast: 4000 });
  s.steps['x/CONTACT'] = { d: '2026-10-01', n: 'คุยแล้ว' };
  s.steps['x/CLOSED DEAL'] = { d: '2026-10-01', n: 'NO' };
  set?.(s);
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
function page(ui: Partial<UIState> = {}, caps?: CapId[], set?: (s: SalesState) => void) {
  at.ui = { slYear: YEAR, ...ui };
  return renderToStaticMarkup(<AppProvider engine={engine(caps, set)}><Sales /></AppProvider>).replace(/<!-- -->/g, '');
}

const words = (h: string) => h.replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
/** What only a reader is told, taken out: what the eye reads. */
const seen = (h: string) => words(h.replace(/<span class="sr-only">[\s\S]*?<\/span>/g, ' '));
const cards = (h: string) => h.split('<section class="sl-group').slice(1).map((x) => x.split('</section>')[0]);
/** A card's head: all of it that stands before its table. */
const headOf = (c: string) => c.slice(c.indexOf('<div class="sl-sec">')).split('<table')[0];

describe('a group of the table', () => {
  it('is named by its heading, with a table of its rows by the same name', () => {
    const list = cards(page());
    expect(list.map((c) => words(/<h3 class="sl-sec-name"[^>]*>([\s\S]*?)<\/h3>/.exec(headOf(c))![1]))).toEqual(['งานแสดงสินค้า', 'แนะนำต่อ', 'ไม่ได้งาน']);
    for (const c of list) {
      const id = /<h3 class="sl-sec-name" id="([^"]+)"/.exec(c)![1];
      expect(c.split('>')[0]).toContain(`aria-labelledby="${id}"`);
      expect(/<table[^>]*>/.exec(c)![0]).toContain(`aria-labelledby="${id}"`);
      // its head stands over the table, not in it: no row of the list is a head
      expect(c.indexOf('</table>')).toBeGreaterThan(c.indexOf('class="sl-sec"'));
      expect(/<table[\s\S]*<\/table>/.exec(c)![0]).not.toContain('sl-sec-name');
    }
    expect(new Set(list.map((c) => /id="(sl-sec-[^"]+)"/.exec(c)![1])).size).toBe(3);
    expect(list.map((c) => [...c.matchAll(/<tr class="sl-row[^>]*data-id="([^"]*)"/g)].map((m) => m[1]).join(' '))).toEqual(['a b', 'c', 'x']);
  });
  it('has the names of its columns for a reader; the eye reads them once, over them all', () => {
    // ("และ Actual" is there where the narrow table folds that column into this one: index.css .sl-th-ac2)
    const NAMES = ['ขยาย', 'ลูกค้า', 'ผู้รับผิดชอบ', 'บริการ', 'ขั้นตอน | ถัดไป', 'ติดต่อล่าสุด', 'Forecast และ Actual', 'Actual', 'สถานะ | เอกสาร', 'เพิ่มเติม'];
    const h = page();
    for (const c of cards(h)) {
      const thead = /<thead[\s\S]*?<\/thead>/.exec(c)![0];
      expect([...thead.matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => words(m[1]))).toEqual(NAMES);
      expect(seen(thead)).toBe('');
      expect(c.match(/<col /g)).toHaveLength(NAMES.length);
    }
    const bar = /<div class="sl-head">([\s\S]*?)<\/div>/.exec(h)![1];
    expect(seen(bar)).toMatch(/^ลูกค้า ย่อทุกกลุ่ม ผู้รับ ผิดชอบ บริการ ขั้นตอน \| ถัดไป ติดต่อล่าสุด Forecast .* Actual .* สถานะ เอกสาร$/);
    // laid out in the columns of the tables under it, and no table of data itself
    expect(bar).toContain('role="presentation"');
    expect(bar).not.toMatch(/<th[ >]/);
    expect(bar.match(/<col /g)).toHaveLength(NAMES.length);
    expect(h.match(/class="sl-head"/g)).toHaveLength(1);
  });
  it('says in its head what each sum is: there is no column over it for a reader', () => {
    const [a, b, x] = cards(page()).map(headOf);
    expect(words(a)).toBe('งานแสดงสินค้า 2 ราย Forecast 300 Actual 40 เพิ่มในหมวดนี้');
    expect(seen(a)).toBe('งานแสดงสินค้า 2 ราย 300 40 เพิ่มในหมวดนี้');
    expect(seen(b)).toBe('แนะนำต่อ 1 ราย — — เพิ่มในหมวดนี้');
    expect(words(x)).toMatch(/ Forecast 4,000 Actual —$/);
  });
  it('has its sums in whole baht, as the boxes over the table and Forecast รวม have theirs', () => {
    const satang = (s: SalesState) => {
      s.deals.a.forecast = 100.45;
      s.deals.a.actual = 40.6;
      s.deals.b.forecast = 200.8;
    };
    const h = page({}, undefined, satang);
    expect(seen(headOf(cards(h)[0]))).toBe('งานแสดงสินค้า 2 ราย 301 41 เพิ่มในหมวดนี้');
    // (each figure they are made of stands in its row as it is)
    expect(words(cards(h)[0])).toMatch(/100\.45[\s\S]*200\.8/);
    at.phone = true;
    expect(words(/<span class="sl-s-tot">([\s\S]*?)<\/span>/.exec(page({}, undefined, satang))![1])).toBe('Forecast 301');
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

/** a's services; c pays for two companies on one quotation. */
function more(s: SalesState) {
  s.deals.a.service = ['CFO', 'CFP'];
  s.deals.c.service = ['CFP'];
  s.jqt = { c: { title: 'CFP Company C', at: ADDED, by: 'ทดสอบ' } };
  s.jqm = {};
  for (const id of ['c1', 'c2']) {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'แนะนำต่อ', resp: 'ทดสอบ', order: 50 }, 'ทดสอบ', ADDED);
    s.jqm[`c/${id}`] = { share: null, pct: null, at: ADDED, by: 'ทดสอบ' };
  }
}
describe('a row is plain words (owner, 29 Dec 2569: "ไม่เอาเหมือน ai มาๆเลยครับ")', () => {
  it('its services have no tags round them, in a job\'s row and in a joint quotation\'s, on a computer and on a phone', () => {
    for (const phone of [false, true]) {
      at.phone = phone;
      const h = page({}, undefined, more), list = h.slice(h.search(/<section class="sl-m?group/));
      expect(words(list)).toMatch(/Company A .*?CFO, CFP/);
      expect(words(list)).toMatch(/Company C บริการ CFP/);
      expect(list).not.toMatch(/class="(?:[^"]* )?svts?(?: [^"]*)?"/);
    }
  });
  it('after its name, where their columns are folded: its services and the last contact, items of one line (components/Bits)', () => {
    const h = page({}, undefined, (s) => { more(s); s.steps['a/CONTACT'] = { d: '2026-12-15', n: 'โทรแล้ว' }; });
    const after = (id: string) => new RegExp(`<tr class="sl-row[^>]*data-id="${id}"[\\s\\S]*?<th scope="row"[^>]*>([\\s\\S]*?)<\\/th>`).exec(h)![1].split('</button>')[1];
    // (the eye sees neither where they have columns of their own: index.css .sl-nm-in)
    expect(after('a')).toMatch(/^<span class="bits sl-nm-in">/);
    expect(seen(after('a'))).toBe('CFO, CFP | 15 ธ.ค.');
    expect(words(after('a'))).toBe('บริการ CFO, CFP | ติดต่อล่าสุด 15 ธ.ค.');
    // no services: the day alone, no bar before it; never contacted: nothing
    expect(seen(after('x'))).toBe('1 ต.ค.');
    expect(seen(after('b'))).toBe('');
  });
  it('on a phone no circle with a letter stands before a name, a customer\'s or a company\'s of a joint quotation', () => {
    at.phone = true;
    const h = page({}, undefined, more), list = h.slice(h.indexOf('<section class="sl-mgroup'));
    expect(words(list)).toMatch(/Company C1 .*Company C2 /);
    expect(list).not.toMatch(/class="(?:[^"]* )?co-ava/);
  });
  it('on a phone the line under the name: services, whose it is, the last contact, with no bar left where it turns over (components/Bits)', () => {
    at.phone = true;
    const line = (id: string) => new RegExp(`<article[^>]*data-id="${id}"[\\s\\S]*?<span class="sl-nm-s">([\\s\\S]*?)<\\/span><\\/div>`).exec(page({}, undefined, more))![1];
    expect(seen(line('a'))).toBe('CFO, CFP | ทดสอบ | ยังไม่ได้ติดต่อ');
    expect(seen(line('b'))).toBe('ทดสอบ | ยังไม่ได้ติดต่อ');
    expect(seen(line('x'))).toMatch(/^ทดสอบ \| ติดต่อ 1 ต\.ค\./);
    expect(words(line('a').replaceAll('<i aria-hidden="true">|</i>', ''))).not.toContain('|');
  });
});

describe('a group of the phone\'s list', () => {
  it('is a heading over its customers\' lines', () => {
    at.phone = true;
    const h = page(), list = h.split('<section class="sl-mgroup').slice(1).map((x) => x.split('</section>')[0]);
    expect(list.map((c) => words(/<h3 class="sl-sec-name">([\s\S]*?)<\/h3>/.exec(c)![1]))).toEqual(['งานแสดงสินค้า', 'แนะนำต่อ', 'ไม่ได้งาน']);
    expect(h).not.toContain('<table');
  });
});
