/**
 * Closing a joint quotation (JointQt.tsx JointClose): one that was won can be reminded of its next round, once for all its
 * companies, as a single job can (CloseJob.test.tsx). What closing writes is the engine's (lib/jointClose.engine.test.ts).
 * Made-up customers; react-dom/server, no DOM.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { AgainSwitch } from './AgainSwitch';
import { JointClose } from './JointQt';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, type Deal, type SalesState } from '../lib/sales';
import { Redraw, find, send } from '../test/redraw';

/** What pressing changes in the page's state: there is no DOM here to see it in. */
const at = vi.hoisted(() => ({ set: [] as unknown[] }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  return { ...m, useApp: () => ({ ...m.useApp(), set: (p: unknown) => void at.set.push(p) }) };
});

beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
  at.set = [];
});
afterEach(() => void vi.useRealTimers());

const words = (x: string) => x.replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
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
/** `then`: what happens while the dialog is open. */
function open(put: (s: SalesState) => void = () => {}, result = 'YES', names = NAMES, { can, then = [] }: { can?: GccEngine['can']; then?: ((drawn: ReactNode, e: GccEngine) => void)[] } = {}) {
  const s = emptySales();
  s.acts = {};
  joint(s, 'h', '2569', names);
  if (result) s.steps['h/CLOSED DEAL'] = { d: '2026-12-01', n: result };
  put(s);
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  if (can) e.can = can;
  let gone = 0;
  const h = renderToStaticMarkup(<AppProvider engine={e}><Redraw C={JointClose} p={{ hid: 'h', onClose: () => void gone++ }} steps={then.map((f) => (drawn: ReactNode) => f(drawn, e))} /></AppProvider>).replace(/<!-- -->/g, '');
  return {
    html: h, e,
    /** was it closed (its × or by itself) */
    gone: gone > 0,
    /** the heads of its columns, and its rows */
    heads: [...h.matchAll(/<span role="columnheader"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]),
    rows: [...h.matchAll(/<div class="jx-r(?: sum)?" role="row">([\s\S]*?)<\/div>/g)].map((m) => m[1].split('<span role="cell"').slice(1).map((x) => words('<span' + x))),
    /** the lines under them, each as its items */
    under: /<p class="jx-n">([\s\S]*?)<\/p>/.exec(h)![1].split('<span class="bits">').slice(1).map((x) => x.split('<i aria-hidden="true">|</i>').map(words)),
    err: words(/role="alert"[^>]*>([\s\S]*?)<\/(?:small|div|p)>/.exec(h)?.[1] || ''),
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
    expect(c.html, 'the number and its unit stand on one line').toContain('ปิดงานทั้ง 3\u00a0บริษัท');
  });
  it('says under the companies where the payer stands and what is counted then, its lines ending between their items', () => {
    const more = ['บริษัทที่ยังไม่มีผลจะบันทึกเป็น “ได้งาน” ตามผลของ สมาคมตัวอย่าง', 'ย้ายไปแท็บปิดงานเป็นกลุ่มเดียว เปิดกลับได้'];
    expect(open().under).toEqual([['ยังไม่มีแผนชำระของ สมาคมตัวอย่าง'], ['ปิดแล้วนับเป็น 1 งาน', 'ทำงานให้ 3 บริษัท', ...more]]);
    expect(open(undefined, 'YES', NAMES, { can: (c) => c !== 'view.money' }).under).toEqual([['ปิดแล้วนับเป็น 1 งาน', 'ทำงานให้ 3 บริษัท', ...more]]);
  });
  it('an account without amounts sees two columns, no empty third', () => {
    const c = open(undefined, 'YES', NAMES, { can: (x) => x !== 'view.money' });
    expect(c.heads).toEqual(['บริษัท', 'ผล']);
    expect(c.rows).toEqual(['หนึ่ง', 'สอง', 'สาม'].map((x) => [`ตัวอย่าง${x}`, 'ได้งาน ตามผู้จ่าย']));
    expect(c.html).toContain('<div class="jx-list nomoney" role="table"');
    expect(open()).toMatchObject({ heads: ['บริษัท', 'ผล', 'ส่วนแบ่ง (บาท)'], rows: [...['หนึ่ง', 'สอง', 'สาม'].map((x) => [`ตัวอย่าง${x}`, 'ได้งาน ตามผู้จ่าย', '3,000']), ['รวม นับครั้งเดียว', '9,000']] });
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
    const box = '<div class="scr jx-list"><div class="scr-x" tabindex="0" role="group" aria-label="บริษัทในใบเสนอราคานี้"><div role="table" aria-label="บริษัทในใบเสนอราคานี้"><div class="jx-r ph" role="row">';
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

describe('pressing it when something has changed since the dialog was opened', () => {
  /** (the message that is put up) */
  const said = () => (at.set.at(-1) as (s: Partial<UIState>) => Partial<UIState>)({ slToast: null, deal: null }).slToast?.text;
  it('the message after closing says who closed, the number and its unit never on two lines', () => {
    const c = open(undefined, 'YES', NAMES, { then: [send] });
    expect(c.gone).toBe(true);
    expect(said()).toBe('ย้าย สมาคมตัวอย่าง | ใบเสนอราคาร่วม และ 3\u00a0บริษัทไปแท็บปิดงานแล้ว | เตือนต่องาน 29 ธ.ค. 2570');
  });
  it('closed by a teammate a moment ago: the dialog goes and says so', () => {
    const c = open(undefined, 'YES', NAMES, { then: [(drawn, e) => (e.closeJoint('h'), send(drawn))] });
    expect(c.gone).toBe(true);
    expect(said()).toBe('สมาคมตัวอย่าง | ใบเสนอราคาร่วม ถูกปิดไปแล้ว');
  });
  it('the day to be reminded on has passed since: nothing closes, and the dialog stays and says why', () => {
    const late = (drawn: ReactNode) => (vi.setSystemTime(new Date('2026-12-30T05:00:00Z')), send(drawn));
    const c = open(undefined, 'YES', NAMES, { then: [(drawn) => find(drawn, (x) => x.type === AgainSwitch).props.a.setDate('2026-12-29'), late] });
    expect(c).toMatchObject({ gone: false, err: 'เลือกวันนี้หรือวันหลังจากนี้' });
    expect(c.e.sales.deals.h.jobStatus).toBe('open');
    expect(at.set, 'the page is drawn again, and with it the dialog').toHaveLength(1);
  });
  it('a company that is somebody else\'s work by now: the same, said whose', () => {
    const c = open(undefined, 'YES', NAMES, { then: [(drawn, e) => ((e.canDeal = (_, d) => (d as Deal | undefined)?.id !== 'h2'), send(drawn))] });
    expect(c.gone).toBe(false);
    expect(c.err).toMatch(/^ปิดงานไม่ได้: บริษัท ตัวอย่างสอง จำกัด/);
  });
});
