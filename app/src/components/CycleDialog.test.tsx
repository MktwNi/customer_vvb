/**
 * เปิดรอบใหม่ (CycleDialog.tsx): what it says it will make, the years it offers, and why it may not. What it makes is the
 * engine's (lib/recontact.engine.test.ts, of a joint quotation lib/jointClose.engine.test.ts). Made-up customers;
 * react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { CycleDialog, cycleLands } from './CycleDialog';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, type Deal, type SalesState } from '../lib/sales';

beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
});
afterEach(() => void vi.useRealTimers());

const WHEN = '2026-12-01T05:00:00.000Z';
const words = (h: string) => h.replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
const add = (s: SalesState, id: string, client: string, p: Partial<Deal> = {}) => (s.deals[id] = newDeal({ id, client, year: '2569', resp: 'มาลี', service: ['CFP'], ...p }, 'ทดสอบ', WHEN));
const closed: Partial<Deal> = { jobStatus: 'closed', closedDate: '2026-12-12' };
const NAMES = ['บริษัท ตัวอย่างหนึ่ง จำกัด', 'บริษัท ตัวอย่างสอง จำกัด', 'บริษัท ตัวอย่างสาม จำกัด'];
/** A closed job of its own, `x`, and joint quotation `h` of three companies (h1 to h3), won and closed. */
function open(id: string, put: (s: SalesState) => void = () => {}, set: (e: GccEngine) => void = () => {}) {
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
  const h = renderToStaticMarkup(<AppProvider engine={e}><CycleDialog id={id} /></AppProvider>).replace(/<!-- -->/g, '');
  const go = /<button type="submit"[^>]*>/.exec(h)![0];
  return {
    html: h,
    /** what it is going to make */
    says: words(/<p[^>]*>([\s\S]*?)<\/p>/.exec(h)![1]),
    /** the years, "*" the one picked, "-" those that are off */
    years: [...h.matchAll(/<label class="cl-opt">([\s\S]*?)<\/label>/g)].map((m) => (/<input[^>]*\sdisabled=/.test(m[1]) ? '-' : /<input[^>]*\schecked=/.test(m[1]) ? '*' : '') + words(m[1])),
    /** who does not simply go along, and on what */
    but: [...h.matchAll(/<div class="cy-but">([\s\S]*?)<\/div>/g)].map((m) => words(m[1])),
    copies: words(/<p class="t-meta"[^>]*>([\s\S]*?)<\/p>/.exec(h)![1]),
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
      'ไม่รวมในใบใหม่ 1 บริษัท เพราะมีงานปี 2570 ของตัวเองแล้ว เพิ่มเองได้ที่ “แก้ไขรายชื่อ” ของใบใหม่ ตัวอย่างสอง',
      'ใช้แถวเดิม 1 บริษัท เพราะมีแถวของปี 2570 อยู่แล้ว ตัวอย่างสาม',
    ]);
    expect(v.ready).toBe(true);
  });
  it('its lines end between its phrases, never inside one', () => {
    const h = open('h', (s) => void add(s, 'n2', NAMES[1], { year: '2570', ...closed })).html;
    // (a number and what it counts are one of them)
    for (const x of ['2\u00a0บริษัท', 'ใบเดิมยังอยู่ที่เดิม', '1\u00a0บริษัท', '“แก้ไขรายชื่อ”', 'ยอดคาดการณ์']) expect(h, x).toContain(`<span class="th-ph">${x}</span>`);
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

describe('where a next round leads', () => {
  it('to its page and its year; from the closed jobs, which do not have it, to the table; from the tab Waiting back to its names', () => {
    expect(cycleLands('closed', 'n', '2570')).toEqual({ deal: 'n', slYear: '2570', slView: 'table' });
    expect(cycleLands('wait', 'n', '2570')).toEqual({ deal: 'n', slYear: '2570', slView: 'wait' });
  });
});
