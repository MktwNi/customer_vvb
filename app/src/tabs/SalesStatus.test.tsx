/**
 * The customers' statuses on the tracker's page (owner's pick "A กล่องสถานะ", 29 Dec 2569): the boxes over the rows, the
 * groups under them, the mark at a row's end ("ใช้แค่ icon"), and the way to those who are Waiting, who are not in the table
 * but in a tab of their own. On the table and on a phone, for an account that edits, one that only reads and one without
 * amounts. Made-up companies and amounts; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Sales } from './Sales';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { CUST_STS, STATUS_KEY, ST_WORD, markRec, type CustSt } from '../lib/custStatus';
import { emptySales, newDeal, setMoneyHidden, type Deal, type DealDoc, type SalesState } from '../lib/sales';
import type { CapId, CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';

/** What the page's state is set to beside its start: there is no DOM here to click in. */
const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, phone: false }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});
/** (a phone has the cards instead of the table) */
vi.mock('../components/Sidebar', async (importOriginal) => ({ ...(await importOriginal<typeof import('../components/Sidebar')>()), useMedia: (q: string) => at.phone && q === '(max-width: 760px)' }));

const TODAY = '2026-12-29', YEAR = '2569', ADDED = '2026-12-20T05:00:00.000Z';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T05:00:00Z`));
});
afterEach(() => {
  vi.restoreAllMocks();
  at.ui = {};
  at.phone = false;
  vi.useRealTimers();
});

// ------------------------------------------------------------------ the made-up customers

interface Job { p?: Partial<Deal>; steps?: Record<string, [string, string?]>; wait?: { day?: string; why?: string }; talk?: 1 }
function tracker(jobs: Record<string, Job>, more?: (s: SalesState) => void): SalesState {
  const s = emptySales();
  s.pays = {};
  s.acts = {};
  s.cfg = { ...s.cfg, sections: ['งานแสดงสินค้า', 'แนะนำต่อ'] };
  Object.entries(jobs).forEach(([id, j], i) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'งานแสดงสินค้า', resp: 'ทดสอบ', order: i, ...j.p }, 'ทดสอบ', ADDED);
    for (const [k, [d, n = '']] of Object.entries(j.steps || {})) s.steps[`${id}/${k}`] = { d, n };
    if (j.wait) s.steps[`${id}/${STATUS_KEY}`] = markRec({ st: 'wait', day: j.wait.day || '', why: j.wait.why || '' });
    if (j.talk) s.steps[`${id}/${STATUS_KEY}`] = markRec({ st: 'talk', day: '', why: '' });
  });
  more?.(s);
  return s;
}
const fc = (forecast: number, p: Partial<Deal> = {}): Partial<Deal> => ({ forecast, ...p });
const RECENT: [string, string] = ['2026-12-22', 'คุยแล้ว'];
/** One customer or more of every status: Forecast รวม 1,500 of the open jobs, Waiting 7,000, ไม่ได้งาน 9,000. */
const EVERY: Record<string, Job> = {
  new: { p: fc(100) },
  talk: { p: fc(200), steps: { CONTACT: RECENT } },
  old: { p: fc(0, { section: 'แนะนำต่อ' }), steps: { CONTACT: ['2026-12-01', 'คุยแล้ว'] } },
  quoted: { p: fc(400), steps: { CONTACT: RECENT, QUOTATION: ['2026-12-23'] } },
  won: { p: fc(800, { section: 'แนะนำต่อ' }), steps: { CONTACT: RECENT, 'CLOSED DEAL': ['2026-12-24', 'YES'] } },
  ahead: { p: fc(1000), steps: { CONTACT: ['2026-10-01', 'คุยแล้ว'] }, wait: { day: '2027-03-29', why: 'รองบประมาณปีหน้า' } },
  due: { p: fc(2000, { section: 'แนะนำต่อ' }), steps: { CONTACT: ['2026-10-01', 'คุยแล้ว'] }, wait: { day: '2026-12-28' } },
  noday: { p: fc(4000), steps: { CONTACT: ['2026-10-01', 'คุยแล้ว'] }, wait: {} },
  lost: { p: fc(9000), steps: { CONTACT: ['2026-10-01', 'คุยแล้ว'], 'CLOSED DEAL': ['2026-12-24', 'NO'] } },
};

/** The same with a joint quotation of two companies, whose payer waits (it is not one of the customers). */
const JOINT = () =>
  tracker({ ...EVERY, pay: { p: fc(5000), wait: { day: '2027-01-30' } }, m1: { p: { section: 'แนะนำต่อ' } }, m2: { p: { section: 'แนะนำต่อ' } } }, (s) => {
    s.jqt = { pay: { title: 'ใบเสนอราคาร่วม', at: ADDED, by: 'ทดสอบ' } };
    s.jqm = Object.fromEntries(['m1', 'm2'].map((id, i) => [`pay/${id}`, { share: null, pct: null, at: '2026-12-20T05:00:0' + i, by: 'ทดสอบ' }]));
  });

const URL = 'https://script.google.com/macros/s/AKfycbyFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFake/exec';
/** An engine holding `s`: on its own, or signed in with the rights given (without ดูยอดเงิน no amount is sent at all). */
function engine(s: SalesState, caps?: CapId[]) {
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
const READS: CapId[] = ['view.sales', 'view.plan', 'view.money', 'view.cash', 'docs.open'];

function page(s: SalesState, ui: Partial<UIState> = {}, caps?: CapId[]) {
  at.ui = { slYear: YEAR, ...ui };
  return renderToStaticMarkup(<AppProvider engine={engine(s, caps)}><Sales /></AppProvider>).replace(/<!-- -->/g, '');
}

// ------------------------------------------------------------------ what a person reads

const words = (h: string) => h.replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/[\s\u00a0]+/g, ' ').trim();
/** The boxes: the head of each card, and each status with its figures ("*" the one pressed). */
function boxes(h: string) {
  const b = /<div class="cst" role="group"[\s\S]*?<\/div><\/div><\/div><\/div>/.exec(h)?.[0] || '';
  return {
    heads: [...b.matchAll(/<div class="cst-h">([\s\S]*?)<\/div>/g)].map((m) => words(m[1])),
    cells: [...b.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, a, t]) => (a.includes('aria-pressed="true"') ? '*' : '') + words(t)),
  };
}
/** The groups of the table, a card each: its head in words (as the eye reads it), and the rows under it by their names. */
const groups = (h: string) =>
  h.split('<section class="sl-group').slice(1).map((g) => {
    const x = g.split('</section>')[0], head = x.slice(x.indexOf('<div class="sl-sec">')).split('<table')[0].replace(/<span class="sr-only">[^<]*<\/span>/g, '');
    return { head: words(head), rows: [...x.matchAll(/<tr class="sl-row[^>]*data-id="([^"]*)"/g)].map((m) => m[1]).join(' '), more: words(/<tr class="cst-more-r">([\s\S]*?)<\/tr>/.exec(x)?.[1] || '') };
  });
const rowOf = (h: string, id: string) => new RegExp(`<tr class="sl-row[^>]*data-id="${id}"[\\s\\S]*?</tr>`).exec(h)?.[0] || '';
const cell = (h: string, id: string, k: string) => new RegExp(`<t[dh][^>]*class="${k}"[^>]*>([\\s\\S]*?)</t[dh]>`).exec(rowOf(h, id))?.[1] || '';
/** The cell of a row under สถานะ and เอกสาร, and whose mark is in it. */
const status = (h: string, id: string) => cell(h, id, 'k-st'), mark = (h: string) => /class="st-i (\w+)"/.exec(h)?.[1];
const pick = (st: CustSt) => ({ slF: { st } }) as Partial<UIState>;
/** What stands over the rows, or in their place, of those who are Waiting: its words, and what is pressed. */
const sign = (h: string) => {
  const s = /<(p|span) class="sl-wsign"[\s\S]*?<\/\1>/.exec(h)?.[0];
  return s ? { said: words(s), press: words(/<button[\s\S]*?<\/button>/.exec(s)?.[0] || '') } : undefined;
};

describe('the card Forecast รวม', () => {
  /** Its small lines: the phrases that go to the next line whole. */
  const small = (h: string) => [.../<div class="kpi hero">[\s\S]*?<\/div>/.exec(h)![0].matchAll(/<span class="bz-ph">([\s\S]*?)<\/span>/g)].map((m) => words(m[1]));
  it('says what is Waiting apart, each phrase whole where a line has to break', () => {
    expect(small(page(tracker(EVERY)))).toEqual(['งานเปิด 1,500', 'ปิดแล้ว 0', 'Waiting อีก 7,000', 'แยกไว้ ไม่รวม']);
    expect(small(page(tracker({ a: { p: fc(100) } })))).toEqual(['งานเปิด 100', 'ปิดแล้ว 0']);
  });
});

describe('a year without customers', () => {
  it('tells of the installments other years\' jobs have in it, and only an account that sees Cashflow', () => {
    const s = tracker({ won: EVERY.won }, (x) => {
      x.pays = { 'won/PAY1': { amt: 800, pct: null, due: '2027-01-29', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: ADDED, by: 'ทดสอบ' } };
    });
    const at70 = (caps?: CapId[]) => words(page(s, { slYear: '2570' }, caps));
    expect(at70(READS)).toContain('ปี 2570 มีงวดเงินจากงานปี 2569 | ดูแบบเงินเข้าตามปี');
    const without = at70(READS.filter((c) => c !== 'view.cash'));
    expect(without).toContain('ยังไม่มีลูกค้าในตารางปี 2570');
    expect(without).not.toMatch(/งวดเงิน|เงินเข้าตามปี/);
  });
  it('says what to press by the name the button has', () => {
    const t = words(page(tracker(EVERY), { slYear: '2570' }));
    expect(t).toContain('กด เพิ่มงาน เพื่อ');
    expect(t).not.toContain('กด เพิ่มลูกค้า');
  });
});

describe('the boxes over the table', () => {
  it('count every status and its Forecast, the two that stand apart in a card of their own', () => {
    expect(boxes(page(tracker(EVERY)))).toEqual({
      heads: ['งานเปิดที่นับใน Forecast รวม 1,500', 'แยกยอดไว้ ไม่นับใน Forecast รวม'],
      cells: ['ยังไม่เริ่ม 1 ราย 100', 'กำลังคุย 2 ราย 200', 'เสนอราคา 1 ราย 400', 'ได้งาน 1 ราย 800', 'Waiting 3 ราย 7,000', 'ไม่ได้งาน 1 ราย 9,000'],
    });
  });
  it('have each its mark before the word: what the marks of the rows are read by', () => {
    const b = /<div class="cst" role="group"[\s\S]*?<\/div><\/div><\/div><\/div>/.exec(page(tracker(EVERY)))![0];
    expect([...b.matchAll(/<span class="st-w"><svg class="st-i (\w+)"[\s\S]*?<\/svg><span>([^<]*)</g)].map((m) => [m[1], m[2]])).toEqual(CUST_STS.map((k) => [k, ST_WORD[k]]));
  });
  it('lead to the tab of those who are Waiting: they are no rows of this table to be left alone', () => {
    const b = /<button[^>]*title="ดูในแท็บ Waiting"[^>]*>/.exec(page(tracker(EVERY)))![0];
    expect(b).toContain('class="cst-c go"');
    expect(b).not.toContain('aria-pressed');
  });
  it('stand still while one is pressed, which leaves its customers alone in the table', () => {
    const h = page(tracker(EVERY), pick('talk')), all = boxes(page(tracker(EVERY)));
    expect(boxes(h).heads).toEqual(all.heads);
    expect(boxes(h).cells).toEqual(all.cells.map((c) => (c.startsWith('กำลังคุย') ? '*' + c : c)));
    expect(groups(h).map((g) => g.rows)).toEqual(['talk', 'old']);
  });
  it('show a status nobody has, with nothing to press for', () => {
    const h = page(tracker({ a: { p: fc(100) } }));
    expect(boxes(h).cells).toEqual(['ยังไม่เริ่ม 1 ราย 100', 'กำลังคุย 0 ราย —', 'เสนอราคา 0 ราย —', 'ได้งาน 0 ราย —', 'Waiting 0 ราย —', 'ไม่ได้งาน 0 ราย —']);
    expect(words(page(tracker({ a: { p: fc(100) } }), pick('quoted')))).toContain('ไม่พบงานที่ยังเปิดตามตัวกรองนี้');
  });
  it('have no sums for an account without amounts, nor over the money of a year', () => {
    const none = page(tracker(EVERY), {}, ['view.sales']);
    expect(boxes(none)).toEqual({ heads: ['งานที่กำลังทำ', 'แยกไว้ต่างหาก'], cells: ['ยังไม่เริ่ม 1 ราย', 'กำลังคุย 2 ราย', 'เสนอราคา 1 ราย', 'ได้งาน 1 ราย', 'Waiting 3 ราย', 'ไม่ได้งาน 1 ราย'] });
    expect(words(none)).not.toMatch(/\d,\d{3}/);
    // (that lens lists the jobs won, whose money it is)
    const lens = boxes(page(tracker(EVERY), { slLens: 'cash' }));
    expect(lens.heads).toEqual(['งานที่กำลังทำ', 'แยกไว้ต่างหาก']);
    expect(lens.cells.every((c) => / ราย$/.test(c))).toBe(true);
  });
  it('in เงินเข้าตามปี an amount still to come in is called เงินเข้า nowhere: not by the columns, nor by the cards of a phone', () => {
    const won = tracker({ won: EVERY.won }, (s) => {
      const line = { pct: null, rel: null, how: '' as const, howT: '', note: '', got: null, full: false, fullAt: null, add: false, at: ADDED, by: 'ทดสอบ' };
      s.pays = { 'won/PAY1': { ...line, amt: 300, due: '2026-12-08', rcv: '2026-12-08' }, 'won/PAY2': { ...line, amt: 500, due: '2027-01-29', rcv: '' } };
    });
    // (the names over the table, and those a reader is told in each group's own)
    const table = page(won, { slLens: 'cash' }), head = (k: string, tag = 'td') => words(new RegExp(`<${tag} [^>]*class="${k}"[^>]*>([\\s\\S]*?)</${tag}>`).exec(table)![1]);
    expect([head('k-fc'), head('k-ac')]).toEqual(['รวมถ้ารับครบ งวดในปี 2569 และรับแล้ว', 'รับแล้ว ในปี 2569']);
    expect([head('k-fc', 'th'), head('k-ac', 'th')]).toEqual(['รวมถ้ารับครบ และรับแล้ว', 'รับแล้ว']);
    expect(table.match(/title="รวม[^"]*"/g)).toEqual(['title="รวมถ้ารับครบปี 2569 ของหมวดนี้"', 'title="รวมที่รับแล้วในปี 2569 ของหมวดนี้"']);
    at.phone = true;
    expect([...page(won, { slLens: 'cash' }).matchAll(/<div class="sl-mc-m"><span>([^<]*)</g)].map((m) => m[1])).toEqual(['รวมถ้ารับครบปี 2569', 'รับแล้วในปี 2569']);
  });
  it('on a phone a joint quotation counts in เงินเข้าตามปี as the other cards do, and as its band on the table', () => {
    const s = tracker({ pay: { p: fc(5000), steps: { 'CLOSED DEAL': ['2026-11-03', 'YES'] } }, m1: {}, m2: {} }, (x) => {
      const line = { pct: null, rel: null, how: '' as const, howT: '', note: '', got: null, full: false, fullAt: null, add: false, at: ADDED, by: 'ทดสอบ' };
      x.jqt = { pay: { title: 'ใบเสนอราคาร่วม', at: ADDED, by: 'ทดสอบ' } };
      x.jqm = Object.fromEntries(['m1', 'm2'].map((id, i) => [`pay/${id}`, { share: null, pct: null, at: '2026-12-20T05:00:0' + i, by: 'ทดสอบ' }]));
      x.pays = { 'pay/PAY1': { ...line, amt: 3000, due: '2026-12-08', rcv: '2026-12-08' }, 'pay/PAY2': { ...line, amt: 2000, due: '2027-01-29', rcv: '' } };
    });
    at.phone = true;
    const money = (ui?: Partial<UIState>) => words(/<div class="jm-money">([\s\S]*?)<div class="jm-list">/.exec(page(s, ui))![1]);
    expect(money({ slLens: 'cash' })).toMatch(/^รวมถ้ารับครบปี 2569 3,000 งวด 1\/2 รับแล้วในปี 2569 3,000 รับครบในปีนี้ ความคืบหน้า/);
    expect(money()).toMatch(/^Forecast 5,000 นับครั้งเดียว ความคืบหน้า/);
  });
  it('are not there for a year without open jobs', () => {
    expect(page(tracker({ a: { p: fc(100, { jobStatus: 'closed', closedDate: '2026-12-01' }) } }))).not.toContain('class="cst"');
  });
  it('count a joint quotation as its companies, with the money of its payer', () => {
    const h = page(JOINT());
    expect(boxes(h).cells[4]).toBe('Waiting 5 ราย 12,000');
    expect(boxes(h).cells[0]).toBe('ยังไม่เริ่ม 1 ราย 100');
  });
});

describe('the groups of the table', () => {
  it('are the หมวด with those who count, then ไม่ได้งาน; those who are Waiting are in none', () => {
    expect(groups(page(tracker(EVERY)))).toEqual([
      { head: 'งานแสดงสินค้า 3 ราย 700 — เพิ่มในหมวดนี้', rows: 'new talk quoted', more: '' },
      { head: 'แนะนำต่อ 2 ราย ค้าง 1 800 — เพิ่มในหมวดนี้', rows: 'old won', more: '' },
      { head: 'ไม่ได้งาน 1 ราย พร้อมปิด 1 ไม่นับใน Forecast รวม 9,000 —', rows: 'lost', more: '' },
    ]);
  });
  const many = (n: number, k = 'l'): Record<string, Job> => Object.fromEntries(Array.from({ length: n }, (_, i) => [k + (i + 1), k === 'l' ? { p: fc(10), steps: { 'CLOSED DEAL': ['2026-12-24', 'NO'] } } : { p: fc(10) }]));
  it('show the first eight of a long list that is over, its head counting all of it', () => {
    const [l] = groups(page(tracker(many(30))));
    expect(l).toEqual({ head: 'ไม่ได้งาน 30 ราย พร้อมปิด 30 ไม่นับใน Forecast รวม 300 —', rows: 'l1 l2 l3 l4 l5 l6 l7 l8', more: 'แสดงทั้งหมด 30 ราย' });
    // (one more than that is simply shown, and a หมวด is there whole)
    expect(groups(page(tracker(many(9))))[0]).toMatchObject({ rows: 'l1 l2 l3 l4 l5 l6 l7 l8 l9', more: '' });
    expect(groups(page(tracker(many(12, 'n'))))[0].rows.split(' ')).toHaveLength(12);
  });
  it('names the group on the way to all of it', () => {
    const names = (h: string) => [...h.matchAll(/<button[^>]*class="lnk cst-more"[^>]*>/g)].map((m) => /aria-label="([^"]*)"/.exec(m[0])?.[1]);
    expect(names(page(tracker(many(12))))).toEqual(['แสดงทั้งหมด 12 ราย ของสถานะ ไม่ได้งาน']);
    at.phone = true;
    expect(names(page(tracker(many(12))))).toEqual(['แสดงทั้งหมด 12 ราย ของสถานะ ไม่ได้งาน']);
  });
  it('are whole once a status is picked or a name is looked for', () => {
    expect(groups(page(tracker(many(30)), pick('lost')))[0].rows.split(' ')).toHaveLength(30);
    expect(groups(page(tracker(many(30)), pick('lost')))[0].more).toBe('');
    expect(groups(page(tracker(many(30)), { slF: { q: 'company l' } } as Partial<UIState>))[0].rows.split(' ')).toHaveLength(30);
  });
  it('take a new customer in a หมวด only, and not while another status is looked at', () => {
    const add = (h: string) => (h.match(/เพิ่มในหมวดนี้/g) || []).length;
    expect(add(page(tracker(EVERY)))).toBe(2);
    expect(add(page(tracker(EVERY), pick('new')))).toBe(1);
    expect(add(page(tracker(EVERY), pick('talk')))).toBe(0);
    expect(add(page(tracker(EVERY), {}, READS))).toBe(0);
  });
  it('fold by their own names', () => {
    const h = page(tracker(EVERY), { slCollapsed: { '@lost': 1 } });
    expect(groups(h).map((g) => g.rows)).toEqual(['new talk quoted', 'old won', '']);
    expect(h).toContain('aria-label="แสดงสถานะ ไม่ได้งาน"');
    expect(h).toContain('aria-label="ย่อหมวด แนะนำต่อ"');
  });
});

describe('the customers who are Waiting', () => {
  const waits = (h: string) => ['ahead', 'due', 'noday'].some((id) => h.includes(`data-id="${id}"`));
  const tabs = (h: string) => [.../<div role="tablist"[\s\S]*?<\/div>/.exec(h)![0].matchAll(/<button[\s\S]*?<\/button>/g)].map((m) => words(m[0]));
  const seg = (h: string) => [.../<div class="seg sl-seg"[\s\S]*?<\/div>/.exec(h)![0].matchAll(/<button[\s\S]*?<\/button>/g)].map((m) => words(m[0]));
  it('are not in the table, whatever is looked at, and not in its counts', () => {
    const s = () => tracker(EVERY);
    for (const slF of [{}, { q: 'company' }, { quick: 'overdue' }, { st: 'wait' }, { resp: { v: ['ทดสอบ'] } }, { section: { v: ['แนะนำต่อ'] } }]) expect(waits(page(s(), { slF } as Partial<UIState>))).toBe(false);
    expect(seg(page(s()))).toEqual(['ทั้งหมด 6', 'ค้างติดตาม 1', 'รอชำระเงิน 1', 'พร้อมปิดงาน 1']);
    expect(tabs(page(s()))).toEqual(expect.arrayContaining(['ตาราง ติดตาม 6', 'Waiting 3 1']));
  });
  it('have a tab, with a second figure in red while some are to be contacted', () => {
    expect(page(tracker(EVERY))).toMatch(/<span class="n due" title="ถึงวันติดต่อ 1 ราย">1<\/span>/);
    expect(page(tracker({ a: {}, w: { wait: { day: '2027-03-29' } } }))).not.toContain('class="n due"');
  });
  it('are named where a search or a list would have found them: the way to their tab', () => {
    expect(sign(page(tracker(EVERY)))).toBeUndefined();
    expect(sign(page(tracker(EVERY), { slF: { q: 'company' } } as Partial<UIState>))).toEqual({ said: 'มีลูกค้า Waiting ตรงกับตัวกรองนี้ 3 ราย | ดูในแท็บ Waiting', press: 'ดูในแท็บ Waiting' });
    expect(sign(page(tracker(EVERY), { slF: { section: { v: ['แนะนำต่อ'] } } } as Partial<UIState>))?.said).toBe('มีลูกค้า Waiting ตรงกับตัวกรองนี้ 1 ราย | ดูในแท็บ Waiting');
    // (nobody in the table at all, and they are what was looked for)
    const h = page(tracker(EVERY), { slF: { q: 'company noday' } } as Partial<UIState>);
    expect(words(h)).toContain('ไม่พบงานที่ยังเปิดตามตัวกรองนี้');
    expect(sign(h)?.said).toBe('มีลูกค้า Waiting ตรงกับตัวกรองนี้ 1 ราย | ดูในแท็บ Waiting');
  });
  it('who are to be contacted now are named beside those left too long', () => {
    expect(sign(page(tracker(EVERY), { slF: { quick: 'overdue' } } as Partial<UIState>))?.said).toBe('มีลูกค้า Waiting ที่ถึงวันติดต่อแล้ว 1 ราย | ดูในแท็บ Waiting');
    expect(sign(page(tracker({ a: {}, w: { wait: { day: '2027-03-29' } } }), { slF: { quick: 'overdue' } } as Partial<UIState>))).toBeUndefined();
  });
  it('are where everybody is, when the table has nobody left', () => {
    const h = page(tracker({ a: { wait: {} }, b: { wait: { day: '2027-03-29' } } }));
    expect(words(h)).toContain('ลูกค้าที่ยังเปิดอยู่ของปี 2569 เป็น Waiting ทั้งหมด');
    expect(sign(h)?.press).toBe('ดูในแท็บ Waiting');
    // (their boxes are there: what they are worth is said nowhere else)
    expect(boxes(h).cells[4]).toBe('Waiting 2 ราย —');
  });
  it('are led to on a phone too', () => {
    at.phone = true;
    const h = page(tracker(EVERY), { slF: { q: 'company' } } as Partial<UIState>);
    expect(waits(h)).toBe(false);
    expect(sign(h)?.press).toBe('ดูในแท็บ Waiting');
  });
});

describe('a row', () => {
  const h = () => page(tracker(EVERY)), ids = ['new', 'talk', 'old', 'quoted', 'won', 'lost'];
  it('has the mark of its status at its end, without a word, and beside it what a won job lacks', () => {
    const x = h();
    expect(ids.map((id) => mark(status(x, id)))).toEqual(['new', 'talk', 'talk', 'quoted', 'won', 'lost']);
    expect(ids.map((id) => words(status(x, id)))).toEqual(['', '', '', '', 'ขาด 3', '']);
    expect(words(/<td class="k-st"[^>]*>([\s\S]*?)<\/td>/.exec(x)![1])).toBe('สถานะ เอกสาร');
  });
  it('is pressed to change it, said to a reader with the customer it is of', () => {
    const b = /<button[^>]*data-cst="quoted"[^>]*>/.exec(status(h(), 'quoted'))![0];
    expect(b).toContain('aria-haspopup="dialog"');
    expect(b).toContain('aria-label="สถานะ เสนอราคา ของ Company QUOTED เปลี่ยนสถานะ"');
    expect(b).toContain('title="เสนอราคา | ล่าสุด QUOTATION | กดเพื่อเปลี่ยนสถานะ"');
    expect(words(h())).toContain('| กดที่ไอคอนสถานะเพื่อเปลี่ยนสถานะ |');
  });
  it('offers to close a job that is ready where its next step would stand', () => {
    const x = h();
    // (over the line of its steps, which stays)
    expect(words(cell(x, 'lost', 'k-stage'))).toMatch(/^ปิดงาน \d\/\d$/);
    expect(cell(x, 'lost', 'k-stage')).toContain('aria-label="ปิดงาน Company LOST"');
    expect(words(cell(x, 'won', 'k-stage'))).not.toContain('ปิดงาน');
    // (an account that only reads is told what is left, and closes nothing)
    expect(words(cell(page(tracker(EVERY), {}, READS), 'lost', 'k-stage'))).toMatch(/^ไม่ต้องติดตามต่อ \d\/\d$/);
  });
  it('calls for a customer left too long, in the column of the last contact, and beside the name where that is folded', () => {
    const x = h(), last = (id: string) => words(cell(x, id, 'k-last')), beside = (y: string, id: string) => /<span class="(sl-sub-last[^"]*)"[^>]*>(?:<span class="sr-only">[^<]*<\/span>)?([^<]*)<\/span>/.exec(cell(y, id, 'k-name'))!.slice(1, 3).map(words);
    expect(last('old')).toMatch(/ค้าง 28 วัน/);
    for (const id of ['new', 'talk', 'quoted', 'won', 'lost']) expect(last(id)).not.toMatch(/ค้าง|ถึงวัน/);
    expect(beside(x, 'old')).toEqual(['sl-sub-last late', 'ค้าง 28 วัน']);
    expect(beside(x, 'talk')).toEqual(['sl-sub-last', '22 ธ.ค.']);
    // (another date has the column: it stands beside the name at every width)
    const y = page(tracker(EVERY), { slF: { date: { basis: 'added', preset: 'custom', from: '2026-12-01', to: '2026-12-31' } } } as Partial<UIState>);
    expect(beside(y, 'old')).toEqual(['sl-sub-last late on', 'ค้าง 28 วัน']);
    // (so has a range of the days of contact, which are what it looks at)
    const z = page(tracker(EVERY), { slF: { date: { basis: 'contact', preset: 'custom', from: '2026-12-01', to: '2026-12-31' } } } as Partial<UIState>);
    expect([last('old'), words(cell(z, 'old', 'k-last'))]).toEqual(['ค้าง 28 วัน 28 วันก่อน', '1 ธ.ค. 28 วันก่อน']);
    expect(beside(z, 'old')).toEqual(['sl-sub-last late on', 'ค้าง 28 วัน']);
  });
  it('gives the days of a date filter room for their words, and does not say the heading of the column again', () => {
    const on = (basis: string) => page(tracker(EVERY), { slF: { date: { basis, preset: 'custom', from: '2026-12-01', to: '2026-12-31' } } } as Partial<UIState>);
    const cols = (y: string) => /<div class="(sl-cols[^"]*)"/.exec(y)?.[1];
    expect(cols(on('added'))).toBe('sl-cols dated');
    expect(words(cell(on('added'), 'old', 'k-last'))).toBe('20 ธ.ค. 9 วันก่อน');
    expect(words(cell(on('result'), 'won', 'k-last'))).toMatch(/^24 ธ\.ค\. ได้งาน \| 5 วันก่อน$/);
    for (const y of [h(), on('contact')]) expect(cols(y)).toBe('sl-cols');
  });
  it('has the mark alone for an account that only reads, and nobody is told to press it', () => {
    const x = page(tracker(EVERY), {}, READS);
    expect(x).not.toContain('data-cst');
    expect(x).not.toMatch(/กดที่ไอคอนสถานะ|กดเพื่อเปลี่ยนสถานะ/);
    expect(mark(status(x, 'quoted'))).toBe('quoted');
    expect(status(x, 'quoted')).toContain('role="img" aria-label="สถานะ เสนอราคา"');
  });
});

describe('a joint quotation', () => {
  /** One that is talked about: its payer and two companies. */
  const TALKED = (more: Record<string, [string, string?]> = {}) =>
    tracker({ ...EVERY, pay: { p: fc(5000), steps: { CONTACT: RECENT, ...more } }, m1: { p: { section: 'แนะนำต่อ' } }, m2: { p: { section: 'แนะนำต่อ' } } }, (s) => {
      s.jqt = { pay: { title: 'ใบเสนอราคาร่วม', at: ADDED, by: 'ทดสอบ' } };
      s.jqm = Object.fromEntries(['m1', 'm2'].map((id, i) => [`pay/${id}`, { share: null, pct: null, at: '2026-12-20T05:00:0' + i, by: 'ทดสอบ' }]));
    });
  /** The same with its quotation attached, which is checked. */
  const CHECKED = () => {
    const s = TALKED({ QUOTATION: ['2026-12-23'] });
    s.docs['pay/q'] = { id: 'q', deal: 'pay', kind: 'quotation', name: 'ใบเสนอราคา.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: 'QT-2569-001', docDate: '', amount: 5000, detected: 5000, target: 'forecast', basis: 'total', stage: 'QUOTATION', at: '2026-12-23T03:00:00.000Z', by: 'ทดสอบ' } as DealDoc;
    return s;
  };
  const check = (status: 'wait' | 'ok' | 'back') => vi.spyOn(GccEngine.prototype, 'qtCheckFor').mockReturnValue({ status, stale: null, rec: status === 'wait' ? null : { st: status, by: 'ผู้ตรวจ', at: '2026-12-24T05:00:00.000Z', fp: { a: 5000, n: '', d: '', f: '' } } });
  const bandOf = (h: string) => /<tr class="[^"]*jq-band[^"]*"[\s\S]*?<\/tr>/.exec(h)?.[0] || '', at2 = (h: string, k: string) => new RegExp(`<t[dh][^>]*class="${k}"[^>]*>([\\s\\S]*?)</t[dh]>`).exec(bandOf(h))?.[1] || '';
  it("has one status, its payer's, changed on its band; its companies show theirs", () => {
    const h = page(TALKED()), band = at2(h, 'k-st');
    expect(band).toContain('data-cst="pay"');
    expect(mark(band)).toBe('talk');
    expect(words(band)).toBe('');
    for (const id of ['m1', 'm2']) {
      expect(status(h, id)).not.toContain('data-cst');
      expect(mark(status(h, id))).toBe('talk');
      // (whoever may change it reads where)
      expect(status(h, id)).toContain('เปลี่ยนสถานะได้ที่หัวใบเสนอราคาร่วม');
      expect(status(page(TALKED(), {}, READS), id)).not.toContain('เปลี่ยนสถานะ');
    }
  });
  it('is closed from the place of its next step once it is ready, on its band alone: all of it closes together', () => {
    const lost = TALKED({ 'CLOSED DEAL': ['2026-12-24', 'NO'] }), h = page(lost);
    expect(words(at2(h, 'k-stage'))).toBe('ปิดงาน');
    for (const id of ['m1', 'm2']) expect(cell(h, id, 'k-stage')).not.toContain('sl-closeb');
    expect(bandOf(page(TALKED()))).not.toContain('k-stage');
    expect(bandOf(page(lost, {}, READS))).not.toContain('k-stage');
  });
  it("has its quotation's check beside the mark, in a word that fits there, all of it in the tooltip", () => {
    const s = CHECKED();
    for (const [st, word, all] of [['wait', 'รอตรวจ', 'รอตรวจ | รอผู้ตรวจ ตั้งแต่ 23 ธ.ค.'], ['ok', 'ตรวจแล้ว', 'ตรวจแล้ว | ผู้ตรวจ 24 ธ.ค.'], ['back', 'ต้องแก้', 'ส่งกลับแก้ไข | ผู้ตรวจ 24 ธ.ค.']] as const) {
      check(st);
      const band = at2(page(s), 'k-st');
      expect([mark(band), words(band)]).toEqual(['quoted', word]);
      expect(band.replace(/\u00a0/g, ' ')).toContain(`title="${all}"`);
    }
  });
  it('has the mark at the corner of its card on a phone, as every card has, and under it how far it is', () => {
    const cardOf = (h: string) => /<article class="jm"[\s\S]*?<\/article>/.exec(h)?.[0] || '', corner = (h: string) => /<div class="sl-mc-st">([\s\S]*?)<\/div>/.exec(cardOf(h))?.[1] || '';
    const tiles = (h: string) => [...(/<div class="jm-money">([\s\S]*?)<div class="jm-list">/.exec(cardOf(h))?.[1] || '').matchAll(/<div class="sl-mc-m">([\s\S]*?)<\/div>/g)].map((m) => words(m[1]));
    const h = phone(TALKED());
    expect([mark(corner(h)), words(corner(h))]).toEqual(['talk', '']);
    expect(corner(h)).toContain('width="24"');
    expect(tiles(h)).toEqual(['Forecast 5,000 นับครั้งเดียว', 'ความคืบหน้า ล่าสุด CONTACT']);
    check('back');
    expect(tiles(phone(CHECKED()))).toEqual(['Forecast 5,000 นับครั้งเดียว', 'ใบเสนอราคา ส่งกลับแก้ไข ผู้ตรวจ 24 ธ.ค.']);
  });
  it('is Waiting whole when its payer is: in the tab, none of it in the table', () => {
    const h = page(JOINT());
    expect(bandOf(h)).toBe('');
    for (const id of ['pay', 'm1', 'm2']) expect(rowOf(h, id)).toBe('');
    expect(sign(page(JOINT(), { slF: { q: 'company m1' } } as Partial<UIState>))?.said).toBe('มีลูกค้า Waiting ตรงกับตัวกรองนี้ 1 ราย | ดูในแท็บ Waiting');
  });
});

const phone = (s: SalesState, ui?: Partial<UIState>, caps?: CapId[]) => {
  at.phone = true;
  return page(s, ui, caps);
};

describe('on a phone', () => {
  const heads = (h: string) => h.split('<section class="sl-mgroup').slice(1).map((x) => words(/<div class="sl-msec">([\s\S]*?)<\/div><\/div>/.exec(x)![1]));
  const card = (h: string, id: string) => new RegExp(`<article[^>]*data-id="${id}"[\\s\\S]*?</article>`).exec(h)?.[0] || '';
  it('has the same boxes over the cards, in the same groups', () => {
    const h = phone(tracker(EVERY));
    expect(boxes(h).cells).toEqual(boxes(((at.phone = false), page(tracker(EVERY)))).cells);
    expect(heads(h)).toEqual([
      'งานแสดงสินค้า 3 ราย Forecast 700',
      'แนะนำต่อ 2 ราย ค้าง 1 Forecast 800',
      'ไม่ได้งาน 1 ราย พร้อมปิด 1 ไม่นับใน Forecast รวม ไม่นับ 9,000',
    ]);
  });
  it('has a dash for a group without an amount, as the table has', () => {
    const none = { a: { p: {} }, l: { steps: { 'CLOSED DEAL': ['2026-12-24', 'NO'] } } } as Record<string, Job>;
    expect(heads(phone(tracker(none)))).toEqual(['งานแสดงสินค้า 1 ราย Forecast —', 'ไม่ได้งาน 1 ราย พร้อมปิด 1 ไม่นับใน Forecast รวม ไม่นับ —']);
  });
  it('has the mark alone at the corner of a card, larger than in a row; who is left too long is said under the name', () => {
    const h = phone(tracker(EVERY)), corner = (id: string) => /<div class="sl-mc-st">([\s\S]*?)<\/div>/.exec(card(h, id))![1];
    expect(['new', 'talk', 'quoted', 'won', 'lost'].map((id) => [mark(corner(id)), words(corner(id))])).toEqual(['new', 'talk', 'quoted', 'won', 'lost'].map((k) => [k, '']));
    expect(corner('talk')).toContain('width="24"');
    expect(words(/<span class="sl-nm-s">[\s\S]*?<\/div>/.exec(card(h, 'old'))![0])).toContain('ค้าง 28 วัน');
  });
  it('has nothing to press on the mark for an account that only reads', () => {
    expect(phone(tracker(EVERY), {}, READS)).not.toContain('data-cst');
  });
});

describe('the tab of the closed jobs', () => {
  it('says how each ended: its mark and its word, or that nobody wrote it', () => {
    const over = (res: string): Job => ({ p: { jobStatus: 'closed', closedDate: '2026-12-10' }, steps: res ? { 'CLOSED DEAL': ['2026-12-10', res] } : { CONTACT: RECENT } });
    const h = page(tracker({ yes: over('YES'), no: over('NO'), none: over('') }), { slView: 'closed' });
    const ended = (id: string) => /<td>(<span class="(?:st-w|t-sec)">[\s\S]*?)<\/td>/.exec(h.slice(h.indexOf('Company ' + id)))![1];
    expect(['YES', 'NO', 'NONE'].map((id) => [mark(ended(id)), words(ended(id))])).toEqual([['won', 'ได้งาน'], ['lost', 'ไม่ได้งาน'], [undefined, 'ไม่ระบุผล']]);
  });
  it('is not narrowed by a status picked over the open ones', () => {
    const s = tracker({ ...EVERY, done: { p: fc(300, { jobStatus: 'closed', closedDate: '2026-12-10' }), steps: { 'CLOSED DEAL': ['2026-12-10', 'YES'] } } });
    const h = page(s, { ...pick('talk'), slView: 'closed' });
    expect(words(h)).toContain('Company DONE');
    expect(h).not.toContain('class="cst"');
  });
});
