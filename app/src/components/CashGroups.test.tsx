/**
 * The lists of Cashflow told in groups (components/CashGroups.tsx): each group a white card of its own under the card of
 * the figures, as on the Sales Tracker, never under a band of colour (owner, 29 Dec 2569: "ไม่ชอบที่คั่นด้วยสีแบบนี้เลยอ่ะครับ").
 * Made-up companies and amounts; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { CashView } from '../tabs/SalesCash';
import { ALL_CAPS, BUILTIN, type CapSet } from '../lib/caps';
import { GccEngine } from '../lib/engine';
import { emptySales, newDeal, type PayLine, type SalesState } from '../lib/sales';
import { memoryStore } from '../lib/storage';
import type { Session } from '../lib/teamSync';

const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, wide: 1440 }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});
vi.mock('./Sidebar', async (importOriginal) => ({ ...(await importOriginal<typeof import('./Sidebar')>()), useMedia: (q: string) => at.wide <= Number(/max-width: (\d+)px/.exec(q)?.[1]) }));

const TODAY = '2026-12-29', YEAR = '2569', AT = '2026-12-20T03:00:00.000Z';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
afterAll(() => void vi.unstubAllEnvs());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T05:00:00Z`));
});
afterEach(() => {
  Object.assign(at, { ui: {}, wide: 1440 });
  vi.useRealTimers();
});

/** December 2569: two amounts received (one of them checked), one late, one to come, one cancelled after its check, and in
 *  November one more received; a job whose money has no day yet; three expenses, two of them paid. */
function tracker(): SalesState {
  const s = emptySales();
  s.pays = {};
  const job = (id: string, pays: Record<string, Partial<PayLine>>) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'Partner', resp: 'ทดสอบ', order: Object.keys(s.deals).length, forecast: 200000 }, 'ทดสอบ', AT);
    s.steps[`${id}/CLOSED DEAL`] = { d: '2026-11-03', n: 'YES' };
    for (const [k, l] of Object.entries(pays)) s.pays![`${id}/${k}`] = { amt: 0, pct: null, due: '', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: AT, by: 'ผู้บันทึก', ...l };
  };
  job('a', { PAY1: { amt: 43680, due: '2026-12-08', rcv: '2026-12-08' }, PAY2: { amt: 10000, due: '2026-11-08', rcv: '2026-11-08' } });
  job('b', { PAY1: { amt: 120000, due: '2026-12-15', rcv: '2026-12-15' } });
  job('c', { PAY1: { amt: 60000, due: '2026-12-10' } });
  job('d', { PAY1: { amt: 49000, due: '2026-12-30' } });
  job('e', { PAY1: { amt: 25000 } });
  s.pchk = {
    'b/PAY1': { s: 'ok', by: 'บัญชี', at: AT, amt: 120000, d: '2026-12-15', f: '' },
    'd/PAY9': { s: 'ok', by: 'บัญชี', at: AT, amt: 7000, d: '2026-12-05', f: '' },
  };
  s.exp = {
    'a/x1': { c: 'ค่าเดินทาง', amt: 3000, d: '2026-12-02', paid: '2026-12-02', by: 'ผู้บันทึก', at: AT },
    'a/x2': { c: 'ค่าแล็บ', amt: 1500, d: '2026-12-03', paid: '2026-12-04', by: 'ผู้บันทึก', at: AT },
    'b/x3': { c: 'ค่าที่พัก', amt: 900, d: '2026-12-05', by: 'ผู้บันทึก', at: AT },
  };
  return s;
}
/** Cashflow of the year: December open unless said otherwise, read by an account that checks money. */
function page(ui: Partial<UIState> = {}, caps: CapSet = ALL_CAPS) {
  at.ui = { slYear: YEAR, slChkM: 11, ...ui };
  const e = new GccEngine(), url = 'https://script.google.com/macros/s/x/exec';
  e.store = memoryStore();
  e.loading = false;
  e.teamCfg = { url, key: '', seq: 0, mode: 'accounts', u: 'acc' };
  e.session = { url, u: 'acc', name: 'บัญชี', role: 'admin', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'r1', caps } as Session;
  e.sales = tracker();
  return renderToStaticMarkup(<AppProvider engine={e}><CashView S={e.sales} today={TODAY} year={YEAR} /></AppProvider>).replace(/<!-- -->/g, '');
}

/** The elements whose opening tag holds `mark`, each with all that is in it. */
function parts(h: string, mark: string): string[] {
  return [...h.matchAll(new RegExp(`<(\\w+)[^>]*${mark}`, 'g'))].map((m) => {
    let depth = 0;
    for (const t of h.slice(m.index).matchAll(new RegExp(`<(/?)${m[1]}[ >]`, 'g'))) if (!(depth += t[1] ? -1 : 1)) return h.slice(m.index, m.index + t.index + t[0].length);
    return '';
  });
}
const words = (h: string) => h.replace(/<wbr\/>/g, '').replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
/** What only a reader is told, taken out: what the eye reads. */
const seen = (h: string) => words(h.replace(/<span class="sr-only">[^<]*<\/span>/g, ' '));
/** The whole of the check, its card of figures and tools, and its groups. */
const check = (h: string) => parts(h, 'id="mc-card"')[0] || '';
const top = (h: string) => parts(check(h), 'class="cf-card mc-card')[0] || '';
const groups = (h: string) => parts(check(h), 'class="cf-card cg-card"');
const heads = (h: string) => groups(h).map((g) => seen(parts(g, 'class="cg-h"')[0]));
const rowsIn = (h: string) => groups(h).map((g) => (g.match(/<tr class="cf-row/g) || g.match(/class="mc-mi/g) || []).length);

/** The names of the boxes to tick, in their order. */
const boxes = (h: string) => [...check(h).matchAll(/<button[^>]*class="ckb mc-cb[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]);

const DEC = ['เงินเข้าแล้ว 2 รายการ 163,680 ตรวจแล้ว 1 | รอตรวจ 1', 'เลยกำหนด 1 รายการ 60,000 ยังไม่ได้รับ', 'รอรับ 1 รายการ 49,000 ลูกค้ายังไม่จ่าย', 'ยกเลิกหลังตรวจ 1 รายการ 7,000 ไม่นับในยอด'];

describe('ตรวจรับเงิน, its groups', () => {
  it('a month: each group is a card of its own under the card of the figures, its name, how many and its sum on top', () => {
    const h = page();
    expect(heads(h)).toEqual(DEC);
    expect(rowsIn(h)).toEqual([2, 1, 1, 1]);
    // the card over them keeps the title, the figures and the tools, and no list
    expect(top(h)).toContain('id="mc-t"');
    expect(top(h)).toContain('aria-label="แสดงรายการ"');
    expect(top(h)).not.toMatch(/<table|cg-/);
    expect(check(h).indexOf('cg-card')).toBeGreaterThan(check(h).indexOf(top(h)) + top(h).length - 1);
  });
  it('the whole year: a card a month, then the money without a day', () => {
    const h = page({ slChkM: 'y' });
    expect(heads(h)).toEqual(['พฤศจิกายน 2569 1 รายการ 10,000', 'ธันวาคม 2569 5 รายการ 272,680 รับแล้ว 163,680 | ยังไม่ได้รับ 109,000', 'ยังไม่กำหนดวันรับ 1 งาน 25,000 ไม่อยู่ในยอดปี']);
  });
  it('a card and its table go by the name of its heading', () => {
    for (const h of [page(), page({ slChkM: 'y' })]) {
      expect(groups(h).length).toBeGreaterThan(2);
      const ids = groups(h).map((g) => {
        const id = /<h4 class="sl-sec-name" id="([^"]+)"/.exec(g)![1];
        expect(g.split('>')[0]).toContain(`aria-labelledby="${id}"`);
        expect(/<table[^>]*>/.exec(g)![0]).toContain(`aria-labelledby="${id}"`);
        // the head stands over the table: no row of the list is a head
        expect(/<table[\s\S]*<\/table>/.exec(g)![0]).not.toMatch(/sl-sec-name|cg-h/);
        return id;
      });
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('the names of the columns stand once over the cards, with the box that ticks every line; each table names them for a reader', () => {
    const NAMES = ['ลูกค้า / งาน', 'งวด', 'ยอด (บาท)', 'วันที่', 'หลักฐาน', 'สถานะ'];
    const h = page(), bar = parts(check(h), 'class="cg-names"');
    expect(bar).toHaveLength(1);
    expect(seen(bar[0])).toBe(NAMES.join(' '));
    expect(bar[0]).toContain('aria-label="เลือกทุกรายการที่รอตรวจ"');
    // laid out in the columns of the tables under it, and no table of data itself
    expect(bar[0]).toContain('role="presentation"');
    expect(bar[0]).not.toMatch(/<th[ >]/);
    for (const g of [...bar, ...groups(h)]) expect(g.match(/<col[ /]/g)).toHaveLength(NAMES.length + 1);
    for (const g of groups(h)) {
      const thead = /<thead[\s\S]*?<\/thead>/.exec(g)![0];
      expect([...thead.matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => words(m[1]))).toEqual(['เลือก', ...NAMES]);
      expect(seen(thead)).toBe('');
    }
  });
  it('for an account that only reads: no boxes to tick, and no column named for them', () => {
    const h = page({}, BUILTIN.viewer.c);
    expect(heads(h)).toEqual(DEC);
    expect(boxes(h)).toEqual([]);
    expect(boxes(page())).toHaveLength(2);
    expect(words(/<thead[\s\S]*?<\/thead>/.exec(groups(h)[0])![0])).toBe('ลูกค้า / งาน งวด ยอด (บาท) วันที่ หลักฐาน สถานะ');
  });
  it('a sum says what it is to a reader: there is no column over it', () => {
    expect(words(parts(groups(page())[0], 'class="cg-h"')[0])).toBe('เงินเข้าแล้ว 2 รายการ รวม 163,680 บาท ตรวจแล้ว 1 | รอตรวจ 1');
  });
  it('the round sign says which kind of money it is, beside its name; a month has none', () => {
    const signs = (h: string) => groups(h).map((g) => /<span class="cg-sign (\w+)" aria-hidden="true"><svg/.exec(g)?.[1] || '');
    expect(signs(page())).toEqual(['in', 'late', 'wait', 'off']);
    expect(signs(page({ slChkM: 'y' }))).toEqual(['', '', 'date']);
    expect(signs(page({ slChkSide: 'out' }))).toEqual(['out', 'wait']);
  });
  it('with nothing to list, the card of the figures says so and no card follows', () => {
    const h = page({ slChkM: 0 });
    expect(top(h)).toContain('class="cf-empty"');
    expect(check(h)).not.toMatch(/cg-card|cg-names/);
  });
  it('on a phone: the same cards and the same heads, with the month\'s buttons in the card over them', () => {
    at.wide = 390;
    const h = page();
    expect(heads(h)).toEqual(DEC);
    expect(rowsIn(h)).toEqual([2, 1, 1, 1]);
    expect(check(h)).not.toContain('<table');
    expect(top(h)).toContain('ดาวน์โหลด Excel เดือนนี้');
    expect(heads(page({ slChkM: 'y' }))).toEqual(['พฤศจิกายน 2569 1 รายการ 10,000', 'ธันวาคม 2569 5 รายการ 272,680 รับแล้ว 163,680 | ยังไม่ได้รับ 109,000', 'ยังไม่กำหนดวันรับ 1 งาน 25,000 ไม่อยู่ในยอดปี']);
  });
});

describe('the lines of a phone in a wider window (a tablet, where the columns have no room)', () => {
  it('still have the box that ticks every line, with its words, and one at each line that waits for its check', () => {
    const at1 = (wide: number, ui: Partial<UIState> = {}) => ((at.wide = wide), page(ui));
    const IN = ['เลือกทุกรายการที่รอตรวจ', 'เลือก Company A 43,680 บาท'];
    expect(boxes(at1(1440))).toEqual(IN);
    expect(check(at1(1080))).not.toContain('<table');
    expect(boxes(at1(1080))).toEqual(IN);
    expect(seen(parts(check(at1(1080)), 'class="cg-all"')[0])).toBe('เลือกทุกรายการที่รอตรวจ');
    expect(check(at1(1080, { slChkM: 0 }))).not.toContain('cg-all');
    // a phone as before: the money in is checked line by line, the money out may be ticked line by line
    expect(boxes(at1(760))).toEqual([]);
    expect([1440, 1080, 760].map((w) => boxes(at1(w, { slChkSide: 'out' })).length)).toEqual([3, 3, 2]);
  });
});

describe('a line on a computer', () => {
  it('leaves no bar at its end where it has to turn over: the grey line under a name, the head of a note, the words beside a sum', () => {
    const BAR = '<i aria-hidden="true">|</i>';
    for (const ui of [{}, { slChkM: 'y' }, { slChkSide: 'out' }, { slChkSide: 'out', slChkM: 'y' }] as Partial<UIState>[]) {
      // (what a person wrote in a note stays as they wrote it)
      const list = groups(page(ui)).join('').replace(/<p>[\s\S]*?<\/p>/g, '');
      expect(list).toContain(BAR);
      expect(words(list.replaceAll(BAR, ''))).not.toContain('|');
    }
    // under a name: its parts in their order, the chip of a job over two years before them
    const under = (h: string) => parts(check(h), 'class="cf-nm-s"').map((x) => words(x));
    expect(under(page({ slChkSide: 'out' }))).toEqual(['Partner | ทดสอบ', 'Partner | ทดสอบ', 'Partner | ทดสอบ']);
  });
});

describe('a line on a phone', () => {
  it('leaves no bar at the end or the start of a line: the bars belong to its items (components/Bits.tsx)', () => {
    at.wide = 390;
    const small = (h: string) => parts(check(h), 'class="cf-mi-2"');
    const said = (h: string) => small(h).map((x) => words(x)).filter((x) => x.includes('|'));
    const inn = page(), year = page({ slChkM: 'y' }), out = page({ slChkSide: 'out' });
    expect(said(inn)).toEqual([
      'งวด 1/2 | รับ 8 ธ.ค. | บันทึกโดย ผู้บันทึก', 'หลักฐาน ไม่มีไฟล์ | บันทึกเอง', 'งวด 1/1 | รับ 15 ธ.ค. | บันทึกโดย ผู้บันทึก', 'หลักฐาน ไม่มีไฟล์ | บันทึกเอง',
      'งวด 1/1 | ครบกำหนด 10 ธ.ค.', 'งวด 1/1 | ครบกำหนด 30 ธ.ค.', 'PAY9 | รับ 5 ธ.ค.',
    ]);
    expect(said(out)).toEqual(['จ่าย 2 ธ.ค. | บันทึกโดย ผู้บันทึก', 'จ่าย 4 ธ.ค. | บันทึกโดย ผู้บันทึก', 'บิล 5 ธ.ค. | บันทึกโดย ผู้บันทึก', 'ค้างจ่าย | บิลมา 24 วันแล้ว']);
    for (const h of [inn, year, out]) for (const x of small(h)) expect(words(x.replace(/<i aria-hidden="true">\|<\/i>/g, ''))).not.toContain('|');
  });
});

describe('ตรวจเงินออก, its groups', () => {
  it('the same cards as the money in', () => {
    const h = page({ slChkSide: 'out' });
    expect(heads(h)).toEqual(['จ่ายแล้ว 2 รายการ 4,500 รอตรวจ 2', 'ค้างจ่าย 1 รายการ 900 ยังไม่ได้จ่าย ไม่นับในยอดจ่ายแล้ว']);
    expect(rowsIn(h)).toEqual([2, 1]);
    expect(top(h)).toContain('id="xo-t"');
    expect(top(h)).not.toMatch(/<table|cg-/);
    expect(seen(parts(check(h), 'class="cg-names"')[0])).toBe('ลูกค้า / งาน ค่าใช้จ่าย ยอด (บาท) วันที่ บิล / ใบเสร็จ สถานะ');
    expect(heads(page({ slChkSide: 'out', slChkM: 'y' }))).toEqual(['ธันวาคม 2569 3 รายการ 5,400 จ่ายแล้ว 4,500 | ค้างจ่าย 900']);
  });
  it('on a phone too', () => {
    at.wide = 390;
    const h = page({ slChkSide: 'out' });
    expect(heads(h)).toEqual(['จ่ายแล้ว 2 รายการ 4,500 รอตรวจ 2', 'ค้างจ่าย 1 รายการ 900 ยังไม่ได้จ่าย ไม่นับในยอดจ่ายแล้ว']);
    expect(rowsIn(h)).toEqual([2, 1]);
  });
});
