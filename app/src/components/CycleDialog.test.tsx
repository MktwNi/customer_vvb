/**
 * เปิดรอบใหม่ (CycleDialog.tsx): what it says it will make, the years it offers, and why it may not. What it makes is the
 * engine's (lib/recontact.engine.test.ts, of a joint quotation lib/jointClose.engine.test.ts). Made-up customers;
 * react-dom/server, no DOM.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { CycleDialog, cycleLands } from './CycleDialog';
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

const WHEN = '2026-12-01T05:00:00.000Z';
const words = (h: string) => h.replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
const add = (s: SalesState, id: string, client: string, p: Partial<Deal> = {}) => (s.deals[id] = newDeal({ id, client, year: '2569', resp: 'มาลี', service: ['CFP'], ...p }, 'ทดสอบ', WHEN));
const closed: Partial<Deal> = { jobStatus: 'closed', closedDate: '2026-12-12' };
const NAMES = ['บริษัท ตัวอย่างหนึ่ง จำกัด', 'บริษัท ตัวอย่างสอง จำกัด', 'บริษัท ตัวอย่างสาม จำกัด'];
/** A closed job of its own, `x`, and joint quotation `h` of three companies (h1 to h3), won and closed; `then`: what happens
 *  while the dialog is open. */
function open(id: string, put: (s: SalesState) => void = () => {}, set: (e: GccEngine) => void = () => {}, ...then: ((drawn: ReactNode, s: SalesState) => void)[]) {
  const s = emptySales();
  s.acts = {};
  add(s, 'x', 'บริษัท ตัวอย่างเดี่ยว จำกัด', closed);
  add(s, 'h', 'สมาคมตัวอย่าง', { forecast: 9000, ...closed });
  s.jqt = { h: { title: 'CFP สมาคมตัวอย่าง', at: WHEN, by: 'ทดสอบ' } };
  s.jqm = {};
  NAMES.forEach((n, i) => {
    add(s, `h${i + 1}`, n, closed);
    s.jqm![`h/h${i + 1}`] = { share: null, pct: null, at: `2026-12-01T05:00:0${i}.000Z`, by: 'ทดสอบ' };
  });
  for (const k of ['x', 'h', 'h1', 'h2', 'h3']) s.steps[`${k}/CLOSED DEAL`] = { d: '2026-12-01', n: 'YES' };
  put(s);
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  set(e);
  const h = renderToStaticMarkup(<AppProvider engine={e}><Redraw C={CycleDialog} p={{ id }} steps={then.map((f) => (drawn: ReactNode) => f(drawn, s))} /></AppProvider>).replace(/<!-- -->/g, '');
  const go = /<button type="submit"[^>]*>/.exec(h)![0];
  return {
    html: h,
    /** what it is going to make */
    says: words(/<p[^>]*>([\s\S]*?)<\/p>/.exec(h)?.[1] || ''),
    /** the years, "*" the one picked, "-" those that are off */
    years: [...h.matchAll(/<label class="cl-opt">([\s\S]*?)<\/label>/g)].map((m) => (/<input[^>]*\sdisabled=/.test(m[1]) ? '-' : /<input[^>]*\schecked=/.test(m[1]) ? '*' : '') + words(m[1])),
    /** who does not simply go along, and on what */
    but: [...h.matchAll(/<div class="cy-but">([\s\S]*?)<\/div>/g)].map((m) => words(m[1])),
    copies: words(/<p class="t-meta"[^>]*>([\s\S]*?)<\/p>/.exec(h)?.[1] || ''),
    no: words(/<p role="alert"[^>]*>([\s\S]*?)<\/p>/.exec(h)?.[1] || ''),
    ready: !/\sdisabled=/.test(go),
  };
}

describe('the next round of a job of one company', () => {
  it('says what it makes, for next year unless another is picked', () => {
    expect(open('x', (s) => void add(s, 'y', 'บริษัท อื่น จำกัด', { year: '2571' }))).toMatchObject({
      says: 'เปิดงานใหม่ของ “ตัวอย่างเดี่ยว | CFP” สำหรับปีที่เลือก งานเดิมยังอยู่ที่เดิม',
      years: ['*ปี 2570 ปีถัดไป', 'ปี 2571'],
      but: [],
      copies: 'คัดลอกมาให้: บริษัท ผู้ติดต่อ เบอร์ อีเมล ผู้รับผิดชอบ ที่มา หมวด และบริการ ไม่คัดลอก: ขั้นตอน เอกสาร ใบเสนอราคา การชำระ แผน ค่าใช้จ่ายของงาน ยอดคาดการณ์ หรือผลการขาย',
      no: '',
      ready: true,
    });
  });
  it('a year the company has a job of is off, said why', () => {
    expect(open('x', (s) => void add(s, 'y', 'บริษัท ตัวอย่างเดี่ยว จำกัด', { year: '2570' }))).toMatchObject({ years: ['-ปี 2570 ปีถัดไป มีงานของบริษัทนี้แล้ว'], no: 'บริษัทนี้มีงานในทุกปีที่เปิดรอบใหม่ได้แล้ว', ready: false });
  });
});

describe('the next round of a joint quotation', () => {
  it('says that it makes one for all its companies at once, and what goes along', () => {
    expect(open('h')).toMatchObject({
      says: 'เปิดใบเสนอราคาร่วมใบใหม่ของ “สมาคมตัวอย่าง” กับ 3 บริษัท สำหรับปีที่เลือก ใบเดิมยังอยู่ที่เดิม',
      years: ['*ปี 2570 ปีถัดไป'],
      but: [],
      copies: 'คัดลอกมาให้: ผู้จ่าย บริษัท ผู้ติดต่อ เบอร์ อีเมล ผู้รับผิดชอบ ที่มา หมวด บริการ และสัดส่วนของแต่ละบริษัท ไม่คัดลอก: ขั้นตอน เอกสาร ใบเสนอราคา การชำระ แผน ค่าใช้จ่ายของงาน ยอดคาดการณ์ หรือผลการขาย',
      no: '',
      ready: true,
    });
  });
  it('names the companies that do not simply go along: one that withdrew, one with a job of that year, one whose row of that year is used', () => {
    const v = open('h', (s) => {
      s.steps['h1/CLOSED DEAL'] = { d: '2026-12-01', n: 'NO' };
      add(s, 'n2', NAMES[1], { year: '2570', ...closed });
      add(s, 'n3', NAMES[2], { year: '2570' });
    });
    expect(v.says).toBe('เปิดใบเสนอราคาร่วมใบใหม่ของ “สมาคมตัวอย่าง” กับ 1 บริษัท สำหรับปีที่เลือก ใบเดิมยังอยู่ที่เดิม');
    expect(v.but).toEqual([
      'ไม่รวมในใบใหม่ 1 บริษัท เพราะถอนตัวจากใบเดิมแล้ว ตัวอย่างหนึ่ง',
      'ไม่รวมในใบใหม่ 1 บริษัท เพราะมีงานปี 2570 ของตัวเองแล้ว ตัวอย่างสอง',
      'ใช้แถวเดิม 1 บริษัท เพราะมีแถวของปี 2570 อยู่แล้ว ตัวอย่างสาม',
    ]);
    expect(v.ready).toBe(true);
  });
  it('its lines end between its phrases, never inside one', () => {
    const h = open('h', (s) => void add(s, 'n2', NAMES[1], { year: '2570', ...closed })).html;
    // (a number and what it counts are one of them)
    for (const x of ['2\u00a0บริษัท', 'ใบเดิมยังอยู่ที่เดิม', '1\u00a0บริษัท', 'เพราะมีงานปี\u00a02570', 'ของตัวเองแล้ว', 'ยอดคาดการณ์']) expect(h, x).toContain(`<span class="th-ph">${x}</span>`);
  });
  it("no word of a company's name is cut at the end of a line", () => {
    const h = open('h', (s) => { s.deals.h2.client = 'บริษัท ทดลอง คอมพานี จำกัด'; add(s, 'n2', s.deals.h2.client, { year: '2570', ...closed }); }).html;
    expect(h).toContain('<span class="th-w">คอมพานี</span>');
  });
  it('a year that has it already is off, said why', () => {
    const made = (s: SalesState) => {
      add(s, 'g', 'สมาคมตัวอย่าง', { year: '2570' });
      add(s, 'g1', NAMES[0], { year: '2570' });
      s.jqt!.g = { title: 'CFP สมาคมตัวอย่าง', at: WHEN, by: 'ทดสอบ' };
      s.jqm!['g/g1'] = { share: null, pct: null, at: WHEN, by: 'ทดสอบ' };
    };
    expect(open('h', made)).toMatchObject({ years: ['-ปี 2570 ปีถัดไป มีใบเสนอราคาร่วมปี 2570 แล้ว'], but: [], no: 'ไม่มีปีที่เปิดรอบใหม่ได้', ready: false });
  });
  it('an account that may not make one is told so, with the years still there to be picked', () => {
    const v = open('h', undefined, (e) => void (e.can = (c) => c !== 'edit.jqt'));
    expect(v).toMatchObject({ years: ['*ปี 2570 ปีถัดไป'], no: 'บัญชีของคุณสร้างใบเสนอราคาร่วมไม่ได้', ready: false });
  });
});

describe('the year of a next round, while the dialog is open', () => {
  /** (a job of another company in 2571: the tracker has that year too) */
  const two = (s: SalesState) => void add(s, 'y', 'บริษัท อื่น จำกัด', { year: '2571' });
  const own = (id: string, year: string) => (_: ReactNode, s: SalesState) => void add(s, id, 'บริษัท ตัวอย่างเดี่ยว จำกัด', { year });
  const pick = (year: string) => (drawn: ReactNode) => find(drawn, (x) => x.type === 'label' && x.key === year).props.children[0].props.onChange();

  it('given to the company by a teammate meanwhile: the dialog says so and waits for another to be picked, never picks one itself', () => {
    const gone = { years: ['-ปี 2570 ปีถัดไป มีงานของบริษัทนี้แล้ว', 'ปี 2571'], no: 'บริษัทนี้มีงานปี 2570 แล้ว เลือกปีอื่น', ready: false };
    expect(open('x', two, undefined, own('z', '2570')), 'the one it opened with').toMatchObject(gone);
    expect(open('x', two, undefined, pick('2571'), own('z', '2571')), 'the one picked').toMatchObject({ years: ['ปี 2570 ปีถัดไป', '-ปี 2571 มีงานของบริษัทนี้แล้ว'], no: 'บริษัทนี้มีงานปี 2571 แล้ว เลือกปีอื่น', ready: false });
    expect(open('x', two, undefined, own('z', '2570'), pick('2571'))).toMatchObject({ years: ['-ปี 2570 ปีถัดไป มีงานของบริษัทนี้แล้ว', '*ปี 2571'], no: '', ready: true });
  });
  it('stays the one it opened with when an earlier one becomes free', () => {
    const v = open('x', (s) => (two(s), own('z', '2570')(null, s)), undefined, (_, s) => void delete s.deals.z);
    expect(v).toMatchObject({ years: ['ปี 2570 ปีถัดไป', '*ปี 2571'], no: '', ready: true });
  });
  it('no longer in the tracker: another is to be picked', () => {
    expect(open('x', two, undefined, pick('2571'), (_, s) => void delete s.deals.y)).toMatchObject({ years: ['ปี 2570 ปีถัดไป'], no: 'เลือกปีอื่น', ready: false });
  });
  it('the job itself deleted: it says that it is not there', () => {
    expect(open('x', undefined, undefined, (_, s) => void delete s.deals.x)).toMatchObject({ years: [], no: 'ไม่พบงานนี้', ready: false });
  });
});

describe('what a next round does to the one before it', () => {
  it('it is reminded of no more, said only where it was to be', () => {
    const kept = (id: string) => (s: SalesState) => void (s.deals[id].recontact = '2027-12-12');
    expect(open('x', kept('x')).says).toBe('เปิดงานใหม่ของ “ตัวอย่างเดี่ยว | CFP” สำหรับปีที่เลือก งานเดิมยังอยู่ที่เดิม และจะไม่เตือนอีก');
    expect(open('h', kept('h')).says).toBe('เปิดใบเสนอราคาร่วมใบใหม่ของ “สมาคมตัวอย่าง” กับ 3 บริษัท สำหรับปีที่เลือก ใบเดิมยังอยู่ที่เดิม และจะไม่เตือนอีก');
  });
  it('the message after it says how many companies went along, the number and its unit never on two lines', () => {
    open('h', undefined, undefined, send);
    const done = (at.set.at(-1) as (s: Partial<UIState>) => Partial<UIState>)({ slView: 'table', cycleMet: null, slToast: null });
    expect(done.slToast!.text).toBe('เปิดรอบใหม่ปี 2570 แล้ว 3\u00a0บริษัท ใบเดิมยังอยู่ที่เดิม');
  });
});

describe('where a next round leads', () => {
  it('to its page and its year; from the closed jobs, which do not have it, to the table; from the tab Waiting back to its names', () => {
    expect(cycleLands('closed', 'n', '2570')).toEqual({ deal: 'n', slYear: '2570', slView: 'table' });
    expect(cycleLands('wait', 'n', '2570')).toEqual({ deal: 'n', slYear: '2570', slView: 'wait' });
  });
});
