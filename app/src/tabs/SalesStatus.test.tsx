/**
 * The customers' statuses on the tracker's page (owner's pick "A กล่องสถานะ", 29 Dec 2569): the boxes over the rows, the
 * groups under them and what a row says of its customer, on the table and on a phone, for an account that edits, one that
 * only reads and one without amounts. Made-up companies and amounts; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Sales } from './Sales';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { STATUS_KEY, markRec, type CustSt } from '../lib/custStatus';
import { emptySales, newDeal, setMoneyHidden, type Deal, type SalesState } from '../lib/sales';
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
/** The status cell of a row. */
const status = (h: string, id: string) => /<td class="k-st">([\s\S]*?)<\/td>/.exec(rowOf(h, id))?.[1] || '';
const pick = (st: CustSt) => ({ slF: { st } }) as Partial<UIState>;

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
});

describe('the boxes over the table', () => {
  it('count every status and its Forecast, the two that stand apart in a card of their own', () => {
    expect(boxes(page(tracker(EVERY)))).toEqual({
      heads: ['งานเปิดที่นับใน Forecast รวม 1,500', 'แยกยอดไว้ ไม่นับใน Forecast รวม'],
      cells: ['ยังไม่เริ่ม 1 ราย 100', 'กำลังพูดคุย 2 ราย 200', 'เสนอราคาแล้ว 1 ราย 400', 'ได้งาน 1 ราย 800', 'Waiting 3 ราย 7,000', 'ไม่ได้งาน 1 ราย 9,000'],
    });
  });
  it('stand still while one is pressed, which leaves its customers alone in the table', () => {
    const h = page(tracker(EVERY), pick('talk')), all = boxes(page(tracker(EVERY)));
    expect(boxes(h).heads).toEqual(all.heads);
    expect(boxes(h).cells).toEqual(all.cells.map((c) => (c.startsWith('กำลังพูดคุย') ? '*' + c : c)));
    expect(groups(h).map((g) => g.rows)).toEqual(['talk', 'old']);
  });
  it('show a status nobody has, with nothing to press for', () => {
    const h = page(tracker({ a: { p: fc(100) } }));
    expect(boxes(h).cells).toEqual(['ยังไม่เริ่ม 1 ราย 100', 'กำลังพูดคุย 0 ราย —', 'เสนอราคาแล้ว 0 ราย —', 'ได้งาน 0 ราย —', 'Waiting 0 ราย —', 'ไม่ได้งาน 0 ราย —']);
    expect(words(page(tracker({ a: { p: fc(100) } }), pick('wait')))).toContain('ไม่พบงานที่ยังเปิดตามตัวกรองนี้');
  });
  it('have no sums for an account without amounts, nor over the money of a year', () => {
    const none = page(tracker(EVERY), {}, ['view.sales']);
    expect(boxes(none)).toEqual({ heads: ['งานที่กำลังทำ', 'แยกไว้ต่างหาก'], cells: ['ยังไม่เริ่ม 1 ราย', 'กำลังพูดคุย 2 ราย', 'เสนอราคาแล้ว 1 ราย', 'ได้งาน 1 ราย', 'Waiting 3 ราย', 'ไม่ได้งาน 1 ราย'] });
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
    expect(money({ slLens: 'cash' })).toMatch(/^รวมถ้ารับครบปี 2569 3,000 งวด 1\/2 รับแล้วในปี 2569 3,000 รับครบในปีนี้ สถานะ/);
    expect(money()).toMatch(/^Forecast 5,000 นับครั้งเดียว สถานะ/);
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
  it('are the หมวด with those who count, then Waiting with whom to contact first, then ไม่ได้งาน', () => {
    expect(groups(page(tracker(EVERY)))).toEqual([
      { head: 'งานแสดงสินค้า 3 ราย 700 — เพิ่มในหมวดนี้', rows: 'new talk quoted', more: '' },
      { head: 'แนะนำต่อ 2 ราย ค้าง 1 800 — เพิ่มในหมวดนี้', rows: 'old won', more: '' },
      { head: 'Waiting 3 ราย ถึงวันติดต่อ 1 ยังไม่ใส่วันติดต่อ 1 แยกยอดไว้ ไม่นับใน Forecast รวม 7,000 —', rows: 'due ahead noday', more: '' },
      { head: 'ไม่ได้งาน 1 ราย พร้อมปิด 1 ไม่นับใน Forecast รวม 9,000 —', rows: 'lost', more: '' },
    ]);
  });
  const many = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`w${i + 1}`, { p: fc(10), wait: {} } as Job]));
  it('show the first eight of a long list that waits, its head counting all of it', () => {
    const [w] = groups(page(tracker(many(30))));
    expect(w).toEqual({ head: 'Waiting 30 ราย ยังไม่ใส่วันติดต่อ 30 แยกยอดไว้ ไม่นับใน Forecast รวม 300 —', rows: 'w1 w2 w3 w4 w5 w6 w7 w8', more: 'แสดงทั้งหมด 30 ราย' });
    // (one more than that is simply shown)
    expect(groups(page(tracker(many(9))))[0]).toMatchObject({ rows: 'w1 w2 w3 w4 w5 w6 w7 w8 w9', more: '' });
  });
  it('names the group on the way to all of it: two long lists would have the same words', () => {
    const lost = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`l${i + 1}`, { p: fc(10), steps: { 'CLOSED DEAL': ['2026-12-24', 'NO'] } } as Job]));
    const names = (h: string) => [...h.matchAll(/<button[^>]*class="lnk cst-more"[^>]*>/g)].map((m) => /aria-label="([^"]*)"/.exec(m[0])?.[1]);
    const said = ['แสดงทั้งหมด 12 ราย ของสถานะ Waiting', 'แสดงทั้งหมด 12 ราย ของสถานะ ไม่ได้งาน'];
    expect(names(page(tracker({ ...many(12), ...lost })))).toEqual(said);
    at.phone = true;
    expect(names(page(tracker({ ...many(12), ...lost })))).toEqual(said);
  });
  it('are whole once a status is picked or a name is looked for', () => {
    expect(groups(page(tracker(many(30)), pick('wait')))[0].rows.split(' ')).toHaveLength(30);
    expect(groups(page(tracker(many(30)), pick('wait')))[0].more).toBe('');
    expect(groups(page(tracker(many(30)), { slF: { q: 'company w' } } as Partial<UIState>))[0].rows.split(' ')).toHaveLength(30);
  });
  it('take a new customer in a หมวด only, and not while another status is looked at', () => {
    const add = (h: string) => (h.match(/เพิ่มในหมวดนี้/g) || []).length;
    expect(add(page(tracker(EVERY)))).toBe(2);
    expect(add(page(tracker(EVERY), pick('new')))).toBe(1);
    expect(add(page(tracker(EVERY), pick('talk')))).toBe(0);
    expect(add(page(tracker(EVERY), {}, READS))).toBe(0);
  });
  it('fold by their own names', () => {
    const h = page(tracker(EVERY), { slCollapsed: { '@wait': 1 } });
    expect(groups(h).map((g) => g.rows)).toEqual(['new talk quoted', 'old won', '', 'lost']);
    expect(h).toContain('aria-label="แสดงสถานะ Waiting"');
    expect(h).toContain('aria-label="ย่อหมวด แนะนำต่อ"');
  });
});

describe('a row', () => {
  const h = () => page(tracker(EVERY));
  it('says its status in one word, and of one who waits until when', () => {
    const x = h();
    expect(Object.fromEntries(Object.keys(EVERY).map((id) => [id, words(status(x, id))]))).toEqual({
      new: 'ยังไม่เริ่ม', talk: 'กำลังพูดคุย', old: 'กำลังพูดคุย ค้าง 28 วัน', quoted: 'เสนอราคาแล้ว', won: 'ได้งาน ขาด 3',
      ahead: 'Waiting ถึง 29 มี.ค.', due: 'Waiting ถึงวันติดต่อ', noday: 'Waiting ยังไม่ใส่วัน', lost: 'ไม่ได้งาน ปิดงาน',
    });
    expect(status(x, 'ahead').replace(/\u00a0/g, ' ')).toContain('title="Waiting | ติดต่อใหม่ 29 มี.ค. | รองบประมาณปีหน้า | กดเพื่อเปลี่ยนสถานะ"');
  });
  it('calls for a customer only when it is time: never one who waits for a day to come, or is lost', () => {
    const x = h(), last = (id: string) => words(/<td class="k-last">([\s\S]*?)<\/td>/.exec(rowOf(x, id))![1]);
    expect(last('old')).toMatch(/ค้าง 28 วัน/);
    expect(last('due')).toMatch(/ถึงวันติดต่อ/);
    for (const id of ['talk', 'quoted', 'won', 'ahead', 'noday', 'lost']) expect(last(id)).not.toMatch(/ค้าง|ถึงวัน/);
  });
  it('is pressed to change it, said to a reader with the customer it is of', () => {
    const b = /<button[^>]*data-cst="ahead"[^>]*>/.exec(status(h(), 'ahead'))![0].replace(/\u00a0/g, ' ');
    expect(b).toContain('aria-haspopup="dialog"');
    expect(b).toContain('aria-label="สถานะ Waiting ถึง 29 มี.ค. ของ Company AHEAD เปลี่ยนสถานะ"');
  });
  it('has the word alone for an account that only reads', () => {
    const x = page(tracker(EVERY), {}, READS);
    expect(x).not.toContain('data-cst');
    // and nobody is told to press it
    expect(x).not.toMatch(/กดที่สถานะ|กดเพื่อเปลี่ยนสถานะ/);
    expect(h()).toContain('title="กดที่สถานะของลูกค้าเพื่อใส่วันที่จะติดต่อใหม่"');
    expect(words(h())).toContain('| กดที่สถานะเพื่อเปลี่ยนสถานะ |');
    expect(words(status(x, 'ahead'))).toBe('Waiting ถึง 29 มี.ค.');
    expect(words(status(x, 'lost'))).toBe('ไม่ได้งาน');
  });
});

describe('a joint quotation', () => {
  it('has one status, its payer\'s, changed on its band; its companies say theirs in plain words', () => {
    const h = page(JOINT()), band = /<tr class="[^"]*jq-band[^"]*"[\s\S]*?<\/tr>/.exec(h)?.[0] || '';
    expect(groups(h).map((g) => g.head)[2]).toBe('Waiting 5 ราย ถึงวันติดต่อ 1 ยังไม่ใส่วันติดต่อ 1 แยกยอดไว้ ไม่นับใน Forecast รวม 12,000 —');
    expect(band).toContain('data-cst="pay"');
    expect(words(band)).toMatch(/Waiting ถึง 30 ม\.ค\./);
    for (const id of ['m1', 'm2']) {
      expect(status(h, id)).not.toContain('data-cst');
      expect(words(status(h, id))).toMatch(/^Waiting/);
      // (whoever may change it reads where)
      expect(status(h, id)).toContain('เปลี่ยนสถานะได้ที่หัวใบเสนอราคาร่วม');
      expect(status(page(JOINT(), {}, READS), id)).not.toContain('เปลี่ยนสถานะ');
    }
  });
});

describe('on a phone', () => {
  const phone = (s: SalesState, ui?: Partial<UIState>, caps?: CapId[]) => {
    at.phone = true;
    return page(s, ui, caps);
  };
  const heads = (h: string) => h.split('<section class="sl-mgroup').slice(1).map((x) => words(/<div class="sl-msec">([\s\S]*?)<\/div><\/div>/.exec(x)![1]));
  const card = (h: string, id: string) => new RegExp(`<article[^>]*data-id="${id}"[\\s\\S]*?</article>`).exec(h)?.[0] || '';
  it('has the same boxes over the cards, in the same groups', () => {
    const h = phone(tracker(EVERY));
    expect(boxes(h).cells).toEqual(boxes(((at.phone = false), page(tracker(EVERY)))).cells);
    expect(heads(h)).toEqual([
      'งานแสดงสินค้า 3 ราย Forecast 700',
      'แนะนำต่อ 2 ราย ค้าง 1 Forecast 800',
      'Waiting 3 ราย ถึงวันติดต่อ 1 ยังไม่ใส่วันติดต่อ 1 แยกยอดไว้ ไม่นับใน Forecast รวม แยกยอดไว้ 7,000',
      'ไม่ได้งาน 1 ราย พร้อมปิด 1 ไม่นับใน Forecast รวม ไม่นับ 9,000',
    ]);
  });
  it('has a dash for a group without an amount, as the table has', () => {
    const none = { a: { p: {} }, w: { wait: { day: '2027-03-29' } } } as Record<string, Job>;
    expect(heads(phone(tracker(none)))).toEqual(['งานแสดงสินค้า 1 ราย Forecast —', 'Waiting 1 ราย แยกยอดไว้ ไม่นับใน Forecast รวม แยกยอดไว้ —']);
  });
  it('says under the word of a card when a waiting customer is to be contacted', () => {
    const h = phone(tracker(EVERY)), st = (id: string) => words(/<span class="cst-card">([\s\S]*?<\/button>)(<small[\s\S]*?<\/small>)?/.exec(card(h, id))?.[0] || '');
    expect([st('ahead'), st('due'), st('noday'), st('talk')]).toEqual(['Waiting ถึง 29 มี.ค.', 'Waiting ถึงวันติดต่อ', 'Waiting ยังไม่ใส่วันติดต่อ', 'กำลังพูดคุย']);
  });
  it('has nothing to press on the word for an account that only reads', () => {
    expect(phone(tracker(EVERY), {}, READS)).not.toContain('data-cst');
  });
});

describe('the tab of the closed jobs', () => {
  it('is not narrowed by a status picked over the open ones', () => {
    const s = tracker({ ...EVERY, done: { p: fc(300, { jobStatus: 'closed', closedDate: '2026-12-10' }), steps: { 'CLOSED DEAL': ['2026-12-10', 'YES'] } } });
    const h = page(s, { ...pick('wait'), slView: 'closed' });
    expect(words(h)).toContain('Company DONE');
    expect(h).not.toContain('class="cst"');
  });
});
