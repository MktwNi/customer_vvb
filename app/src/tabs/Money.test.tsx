/**
 * การเงินรวม › Cashflow: its years, and who still owes (owner, 29 Dec 2569: "ทำไมไม่มี Data ของปี 2570", "ยอดที่ค้างรับเป็น
 * ของใครบ้าง"). Made-up companies and amounts; react-dom/server, no DOM.
 */
import { Children, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Money } from './Money';
import { UndatedAct } from '../components/MonthCheck';
import { OtherYears, type OwedTable as Table } from '../components/OwedTable';
import type { SelectProps } from '../components/Select';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { cashLines, emptySales, newDeal, type Deal, type PayLine, type SalesState } from '../lib/sales';
import { CAP_IDS, type CapId, type CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';

/** What the page's state is set to beside its start, and how wide the window is: there is no DOM here to click in. What the
 *  page would change is kept in `sets`; its closed lists, by their label, and its table with what each was given. */
const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, wide: 1440, sets: [] as Partial<UIState>[], lists: {} as Record<string, SelectProps<string>>, table: undefined as Parameters<typeof Table>[0] | undefined }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui }, set: (p) => void at.sets.push(typeof p === 'function' ? p(c.ui) : p) };
  };
  return { ...m, useApp };
});
vi.mock('../components/Select', async (importOriginal) => {
  const m = await importOriginal<typeof import('../components/Select')>();
  const Select: typeof m.Select = (p) => ((at.lists[p.label] = p as unknown as SelectProps<string>), m.Select(p));
  return { ...m, Select };
});
vi.mock('../components/OwedTable', async (importOriginal) => {
  const m = await importOriginal<typeof import('../components/OwedTable')>();
  const OwedTable: typeof m.OwedTable = (p) => ((at.table = p), m.OwedTable(p));
  return { ...m, OwedTable };
});
vi.mock('../components/Sidebar', async (importOriginal) => ({ ...(await importOriginal<typeof import('../components/Sidebar')>()), useMedia: (q: string) => at.wide <= Number(/max-width: (\d+)px/.exec(q)?.[1]) }));

const TODAY = '2026-12-29', YEAR = '2569', AT = '2026-10-01T03:00:00.000Z';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
afterAll(() => void vi.unstubAllEnvs());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T05:00:00Z`));
});
afterEach(() => {
  at.ui = {};
  vi.useRealTimers();
});

interface Job { p?: Partial<Deal>; won?: string; pays?: Record<string, Partial<PayLine>> }
/** Jobs of 2569, each won unless said otherwise, with the installments given. */
function tracker(jobs: Record<string, Job>): SalesState {
  const s = emptySales();
  s.pays = {};
  Object.entries(jobs).forEach(([id, j], i) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'Partner', resp: 'ทดสอบ', order: i, ...j.p }, 'ทดสอบ', AT);
    s.steps[`${id}/CLOSED DEAL`] = { d: '2026-11-03', n: j.won ?? 'YES' };
    for (const [k, l] of Object.entries(j.pays || {})) s.pays![`${id}/${k}`] = { amt: 0, pct: null, due: '', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: AT, by: 'ทดสอบ', ...l };
  });
  return s;
}
const URL = 'https://script.google.com/macros/s/x/exec';
/** The app holding this tracker; `caps`: signed in with these rights, else this browser's own tracker. */
function app(s: SalesState, caps?: CapId[]) {
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  if (caps) {
    e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
    e.session = { url: URL, u: 'u1', name: 'ผู้ใช้', role: 'viewer', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'viewer', caps: Object.fromEntries(caps.map((k) => [k, 'all'])) as CapSet } as Session;
  }
  return e;
}
/** The page on its Cashflow tab; `phone`: on one, or in a window that wide. */
function page(s: SalesState, ui: Partial<UIState> = {}, phone: boolean | number = false, caps?: CapId[]) {
  Object.assign(at, { ui: { mnTab: 'cash', slYear: YEAR, ...ui }, wide: typeof phone === 'number' ? phone : phone ? 390 : 1440, sets: [], lists: {}, table: undefined });
  return renderToStaticMarkup(<AppProvider engine={app(s, caps)}><Money /></AppProvider>).replace(/<!-- -->/g, '');
}
/** What stands beside the page's title: the years ภาพรวม offers as buttons, '' without; the one button of Cashflow's. */
const years = (h: string) => [...(/<div[^>]*aria-label="ปี"[\s\S]*?<\/div>/.exec(h)?.[0] || '').matchAll(/>ปี (\d{4})</g)].map((m) => m[1]).join(' ');
const yearPill = (h: string) => {
  const b = /<button[^>]*class="sel-btn head[^>]*>[\s\S]*?<\/button>/.exec(h.slice(0, h.indexOf('role="tablist"') < 0 ? undefined : h.indexOf('role="tablist"')))?.[0] || '';
  return b && `${/aria-label="([^"]*)"/.exec(b)![1]} | ${/aria-haspopup="(\w+)"/.exec(b)![1]} | ${b.replace(/<[^>]+>/g, '')}`;
};

/** 100,000 won: half received, half due on 29 Jan 2570. */
const HALF: Job = { p: { forecast: 100000 }, pays: { PAY1: { amt: 50000, due: '2026-12-08', rcv: '2026-12-08' }, PAY2: { amt: 50000, due: '2027-01-29' } } };

describe('the year of the page', () => {
  it('Cashflow: one button that says the year and opens the list, however many years there are (owner, 29 Dec 2569: "ถ้ามี 10 ปีข้างหน้ามันจะยาวมากๆ")', () => {
    // an installment a year for ten years to come
    const far = tracker({ a: { p: { forecast: 100000 }, pays: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['PAY' + (i + 1), { amt: 10000, due: `${2027 + i}-02-01` }])) } });
    for (const [s, slYear] of [[tracker({ a: HALF }), '2569'], [tracker({ a: HALF }), '2570'], [far, '2579']] as const) {
      const h = page(s, { slYear });
      expect(yearPill(h)).toBe(`ปี ${slYear} (พ.ศ.) | listbox | ปี ${slYear}`);
      expect(years(h)).toBe('');
      expect(h.match(/class="sel-btn head/g)).toHaveLength(1);
    }
  });
  it('no list to open while there is only this year', () => {
    expect(yearPill(page(tracker({ a: due('2026-12-20') })))).toBe('');
  });
  it('ภาพรวม keeps the years of its jobs', () => {
    expect(years(page(tracker({ a: HALF, b: { p: { year: '2568', forecast: 1000 } } }), { mnTab: 'sum' }))).toBe('2569 2568');
  });
});

// ------------------------------------------------------------------ who still owes

/** The words of a piece of markup, as they are read. */
const words = (h: string) => h.replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<span class="sr-only">[^<]*<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
/** The card of the table; each job's rows in it; the buttons it holds. */
const card = (h: string) => /<section[^>]*aria-labelledby="ow-t"[\s\S]*?<\/section>/.exec(h)?.[0] || '';
const jobs = (h: string) => [...card(h).matchAll(/<tbody[^>]*data-job="[^"]*"[\s\S]*?<\/tbody>/g)].map((m) => words(m[0].replace(/<span class="co-av[\s\S]*?<\/span>/g, '')));
const buttons = (h: string) => [...h.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => words(m[1]));
const READS: CapId[] = ['view.sales', 'view.plan', 'view.money', 'view.cash', 'docs.open'];
const EDITS = CAP_IDS.filter((k) => k !== 'set.users' && k !== 'set.data');
/** The card's title, its line and its picker; the line of the other years between them, '' without one. */
const OTHERS = /<p class="cf-s ow-oth">[\s\S]*?<\/p>/;
const head = (h: string) => words(/<div class="cf-h">[\s\S]*?(?=<table|<p class="ow-none"|<div class="mc-phl")/.exec(card(h))![0].replace(OTHERS, ' '));
const others = (h: string) => words(OTHERS.exec(card(h))?.[0] || '');
const foot = (h: string) => words(/<tfoot[\s\S]*?<\/tfoot>/.exec(card(h))?.[0] || '');
/** A job of one installment due on `due` ('' not set). */
const due = (day: string, amt = 1000, p: Partial<Deal> = {}): Job => ({ p: { forecast: amt, ...p }, pays: { PAY1: { amt, due: day } } });
/** HALF with its second half due tomorrow, in 2569. */
const SOON: Job = { ...HALF, pays: { ...HALF.pays, PAY2: { amt: 50000, due: '2026-12-30' } } };
/** The page of the year after. */
const Y70 = { slYear: '2570' };

describe('ค้างรับรายลูกค้า', () => {
  it('a customer’s row: in all, received and when, still to come, the day it is due and how long that is', () => {
    const h = page(tracker({ a: HALF }), Y70);
    expect(words(/<thead[\s\S]*?<\/thead>/.exec(card(h))![0])).toBe('ลูกค้า / งาน ยอดทั้งหมด รับแล้ว ค้างรับ วันครบกำหนด สถานะ');
    expect(jobs(h)).toEqual(['Company A Partner | งานปี 2569 100,000 50,000 รับ 8 ธ.ค. 2569 50,000 29 ม.ค. 2570 งวด 2/2 รอชำระ อีก 31 วัน']);
  });
  it('late money first, in how many days; every unpaid installment of a job on its own line with its amount', () => {
    const h = page(tracker({ a: SOON, b: { p: { forecast: 90000 }, pays: { PAY1: { amt: 30000, due: '2026-12-19' }, PAY2: { amt: 30000, due: '2026-12-31' }, PAY3: { amt: 30000 } } } }));
    expect(jobs(h)[0]).toBe('Company B Partner 90,000 0 90,000 19 ธ.ค. 2569 งวด 1/3 | 30,000 เลยกำหนด 10 วัน 31 ธ.ค. 2569 งวด 2/3 | 30,000 ถึงกำหนด 2 วัน ยังไม่กำหนด งวด 3/3 | 30,000 กำหนดวันครบกำหนด');
    expect(jobs(h)[1]).toMatch(/^Company A /);
  });
  it('money with no date says what is missing, with the button for it for whoever may set it', () => {
    const s = tracker({ a: { p: { forecast: 80000 } } });
    expect(jobs(page(s, {}, false, EDITS))).toEqual(['Company A Partner 80,000 0 80,000 ยังไม่กำหนด ไม่มีแผน ตั้งแผนชำระ']);
    expect(buttons(card(page(s, {}, false, EDITS)))).toEqual(['เดือนที่ครบกำหนด ทั้งปี 2569', 'Company A', 'ตั้งแผนชำระ']);
    expect(jobs(page(s, {}, false, READS))).toEqual(['Company A Partner 80,000 0 80,000 ยังไม่กำหนด ไม่มีแผน ยังไม่มีแผนชำระ']);
    expect(buttons(card(page(s, {}, false, READS)))).toEqual(['เดือนที่ครบกำหนด ทั้งปี 2569', 'Company A']);
  });
  it('that button opens the plan alone: the row it stands in does not open the job on top of it', () => {
    const s = tracker({ a: { p: { forecast: 80000 } } }), l = cashLines(s, Object.values(s.deals), TODAY)[0], stopPropagation = vi.fn();
    let press: ((ev: unknown) => void) | undefined;
    const Hold = () => ((press = (UndatedAct({ l }) as { props: { onClick: (ev: unknown) => void } }).props.onClick), null);
    renderToStaticMarkup(<AppProvider engine={app(s)}><Hold /></AppProvider>);
    press!({ stopPropagation });
    expect(stopPropagation).toHaveBeenCalledTimes(1);
  });
  it('each column has its head, and the client heads every installment of the job', () => {
    const h = card(page(tracker({ a: SOON, b: { p: { forecast: 90000 }, pays: { PAY1: { amt: 30000, due: '2026-12-19' }, PAY2: { amt: 30000, due: '2026-12-31' }, PAY3: { amt: 30000 } } } })));
    expect([...h.matchAll(/<th scope="col"/g)]).toHaveLength(6);
    const heads = [...h.matchAll(/<th scope="(row|rowgroup)"(?: rowSpan="(\d+)")?>([\s\S]*?)<\/th>/g)].map((m) => [m[1], m[2] || '', words(m[3].replace(/<span class="co-av[\s\S]*?<\/span>/g, ''))]);
    expect(heads).toEqual([['rowgroup', '3', 'Company B Partner'], ['row', '1', 'Company A Partner'], ['row', '', 'รวม 2 งาน']]);
  });
  it('of several receipts the last one’s day', () => {
    const h = page(tracker({ a: { p: { forecast: 90000 }, pays: { PAY1: { amt: 30000, due: '2026-10-10', rcv: '2026-10-11' }, PAY2: { amt: 30000, due: '2026-11-10', rcv: '2026-11-12' }, PAY3: { amt: 30000, due: '2027-01-29' } } } }), Y70);
    expect(jobs(h)[0]).toContain('90,000 60,000 ล่าสุด 12 พ.ย. 2569 30,000');
  });
  it('a job closed says so, and one of another year than the page’s (as the Sales Tracker’s เงินเข้าตามปี marks them)', () => {
    const t = tracker({ a: due('2026-12-10', 8000, { jobStatus: 'closed', closedDate: '2026-12-01' }), b: due('2026-12-11', 7000, { year: '2568' }), c: due('2027-01-11', 600), d: due('2027-01-12', 500, { year: '2570' }) });
    const who = (h: string) => jobs(h).map((x) => /^(.*?) [\d,]+ 0 /.exec(x)![1]);
    expect(who(page(t))).toEqual(['Company A Partner | ปิดงานแล้ว', 'Company B Partner | งานปี 2568']);
    expect(who(page(t, Y70))).toEqual(['Company C Partner | งานปี 2569', 'Company D Partner']);
    // whatever year today is in: on 1 January the jobs of 2569 are still that year's own on its page
    vi.setSystemTime(new Date('2027-01-01T05:00:00Z'));
    expect(who(page(t))).toEqual(['Company A Partner | ปิดงานแล้ว', 'Company B Partner | งานปี 2568']);
  });
  it('figures that do not add up on their own say why', () => {
    const h = page(tracker({
      a: { p: { forecast: 120000 }, pays: { PAY1: { amt: 53500, due: '2026-12-01', rcv: '2026-12-01', got: 52000, full: true }, PAY2: { amt: 53500, due: '2027-01-29' } } },
      b: { p: { forecast: 100000 }, pays: { PAY1: { amt: 50000, due: '2026-12-01', rcv: '2026-12-01', got: 50500 }, PAY2: { amt: 50000, due: '2027-01-30' } } },
    }), Y70);
    expect(jobs(h)[0]).toContain('107,000 Forecast 120,000 52,000 รับ 1 ธ.ค. 2569 ถือว่ารับครบ ขาด 1,500 53,500');
    expect(jobs(h)[1]).toContain('100,000 50,500 รับ 1 ธ.ค. 2569 เกินแผน 500 50,000');
  });
  it('the head counts the jobs and the money, late and undated apart; the last row adds the columns up', () => {
    const h = page(tracker({ a: SOON, b: due('2026-12-20', 27000), c: { p: { forecast: 30000 } } }));
    expect(head(h)).toBe('ค้างรับรายลูกค้า | ปี 2569 รวม 107,000 บาท จาก 3 งาน | เลยกำหนด 27,000 | ยังไม่กำหนดวันรับ 30,000 เดือนที่ครบกำหนด ทั้งปี 2569');
    expect(words(/<tfoot[\s\S]*?<\/tfoot>/.exec(card(h))![0])).toBe('รวม 3 งาน 157,000 50,000 107,000');
    // one job: its row says it all
    expect(card(page(tracker({ a: HALF }), Y70))).not.toContain('<tfoot');
    expect(words(card(page(tracker({ a: HALF }), Y70)))).toContain('รวม 50,000 บาท จาก 1 งาน เดือนที่ครบกำหนด ทั้งปี 2570 ลูกค้า');
  });
  it('eight jobs, then the rest behind a button; the sums are of all of them', () => {
    const s = tracker(Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['j' + i, due(`2027-01-${10 + i}`)])));
    const h = page(s, Y70);
    expect(jobs(h)).toHaveLength(8);
    expect(buttons(card(h)).pop()).toBe('แสดงทั้งหมด 10 งาน');
    expect(words(/<tfoot[\s\S]*?<\/tfoot>/.exec(card(h))![0])).toBe('รวม 10 งาน 10,000 0 10,000');
    expect(card(h)).toMatch(/<button type="button" class="lnk csx-more" aria-expanded="false">/);
  });
  it('follows the page’s filter', () => {
    const s = tracker({ a: SOON, b: due('2026-12-20', 27000, { resp: 'มกร' }), c: due('2026-12-20', 400, { resp: 'มกร', year: '2568' }) });
    const h = page(s, { slCashF: { resp: { v: ['มกร'] } } });
    expect(jobs(h).map((x) => x.split(' ')[1]).sort()).toEqual(['B', 'C']);
    expect(words(card(h))).toContain('รวม 27,400 บาท จาก 2 งาน');
  });
  it('nothing owed in any year: one line, no table, and what it counts: a job without its YES is not in it', () => {
    const t = tracker({ a: { p: { forecast: 5000 }, pays: { PAY1: { amt: 5000, due: '2026-12-01', rcv: '2026-12-01' } } }, wait: { ...HALF, won: 'รอ' } });
    // (that job's 50,000 would be due in 2570)
    for (const slYear of ['2569', '2570']) {
      const h = card(page(t, { slYear }));
      expect(words(h)).toBe(`ค้างรับรายลูกค้า | ปี ${slYear} ปี ${slYear} และปีอื่นไม่มียอดค้างรับ นับเฉพาะงานที่ได้งานแล้ว (YES) รวมงานที่ปิดแล้ว | ยอดตามเอกสาร รวม VAT`);
      expect(h).not.toContain('<table');
    }
    expect(words(card(page(tracker({ a: HALF }), Y70)))).toMatch(/นับเฉพาะงานที่ได้งานแล้ว \(YES\) รวมงานที่ปิดแล้ว \| ยอดตามเอกสาร รวม VAT \| กดแถวเพื่อเปิดงาน$/);
  });
  it('says how much of it closed jobs owe, so its sum can be held against the line under the cards', () => {
    const h = page(tracker({ a: SOON, shut: { p: { forecast: 8000, jobStatus: 'closed', closedDate: '2026-12-01' } } }));
    expect(words(card(h))).toContain('รวม 58,000 บาท จาก 2 งาน');
    expect(words(card(h))).toContain('นับเฉพาะงานที่ได้งานแล้ว (YES) รวมงานที่ปิดแล้ว 8,000 บาท | ยอดตามเอกสาร');
  });
  it('on a phone a card for each job, the same words', () => {
    const s = tracker({ a: { ...HALF, p: { ...HALF.p, service: ['CFO'] } }, b: { p: { forecast: 80000 } } }), h = card(page(s, Y70, true));
    expect(h).not.toContain('<table');
    expect(words(h)).toContain('Company A 50,000 CFO Partner | งานปี 2569 รับแล้ว 50,000 จาก 100,000 | รับ 8 ธ.ค. 2569 ครบกำหนด 29 ม.ค. 2570 | งวด 2/2 รอชำระ | อีก 31 วัน');
    // (no head over it there: a screen reader hears what the amount is)
    expect(h).toContain('<span class="cf-amt"><span class="sr-only">ค้างรับ </span>50,000</span>');
    expect(words(card(page(s, {}, true)))).toContain('Company B 80,000 Partner รับแล้ว 0 จาก 80,000 ยังไม่กำหนดวันรับ | ไม่มีแผน ตั้งแผนชำระ');
  });
  it('the cards up to 1000px, where the table’s six columns no longer have room', () => {
    const table = (wide: number) => card(page(tracker({ a: SOON }), {}, wide)).includes('<table');
    expect([table(760), table(1000), table(1001)]).toEqual([false, false, true]);
  });
  it('no bar of it is left at the end of a line: each goes with the part after it', () => {
    // (components/Bits.tsx cuts it off at the start of a line; a status is never as long as one)
    const s = tracker({ a: { p: { forecast: 120000, jobStatus: 'closed', closedDate: '2026-12-01' }, pays: { PAY1: { amt: 40000, due: '2026-12-01', rcv: '2026-12-01' }, PAY2: { amt: 40000, due: '2026-12-20' }, PAY3: { amt: 40000 } } }, b: due('2027-01-05'), c: due('2025-12-30') });
    for (const narrow of [false, true]) {
      const h = card(page(s, {}, narrow));
      expect(words(h)).toMatch(/ค้างรับรายลูกค้า \| ปี 2569 รวม 80,000 บาท จาก 1 งาน \| เลยกำหนด 40,000 \| ยังไม่กำหนดวันรับ 40,000 .*ปี 2568 1,000 \| ปี 2570 1,000 \| ในจำนวนนี้.*Partner \| ปิดงานแล้ว .*งวด 2\/3 \| 40,000 .*รวม VAT/);
      const bare = (x: string) => words(x.replace(/<i aria-hidden="true">\|<\/i>/g, ' '));
      expect(bare(h)).not.toContain('|');
      // the longest title it has
      expect(bare(card(page(s, { slOwedM: '-' }, narrow)))).toMatch(/^ค้างรับรายลูกค้า งานปี 2569 ที่ยังไม่กำหนดวันรับ รวม [^|]*$/);
    }
  });
  it('there a figure does not leave its word at the end of a line', () => {
    const h = card(page(tracker({ a: SOON, shut: { p: { forecast: 8000, jobStatus: 'closed', closedDate: '2026-12-01' } } }), {}, true));
    expect(h).toContain('รับแล้ว\u00a050,000 จาก\u00a0100,000');
    for (const narrow of [false, true]) expect(card(page(tracker({ shut: { p: { forecast: 8000, jobStatus: 'closed', closedDate: '2026-12-01' } } }), {}, narrow))).toContain('<span class="ow-w">รวมงานที่ปิดแล้ว 8,000 บาท</span>');
  });
  it('and says there too why its figures do not add up on their own', () => {
    const h = card(page(tracker({ a: { p: { forecast: 120000 }, pays: { PAY1: { amt: 53500, due: '2026-12-01', rcv: '2026-12-01', got: 52000, full: true }, PAY2: { amt: 53500, due: '2027-01-29' } } } }), Y70, true));
    expect(words(h)).toContain('รับแล้ว 52,000 จาก 107,000 | รับ 1 ธ.ค. 2569 Forecast 120,000 ถือว่ารับครบ ขาด 1,500 ครบกำหนด 29 ม.ค. 2570');
  });
});

describe('ค้างรับรายลูกค้า follows the year picked over the page (owner, 29 Dec 2569: "เลือกปี 2572 แต่ข้อมูลยังเป็น 2570")', () => {
  /** a: half due in January 2570; b: late since 20 Dec; c: no plan, a job of 2569; d: due in 2572. */
  const s = () => tracker({ a: HALF, b: due('2026-12-20', 27000), c: { p: { forecast: 30000 } }, d: due('2029-04-30', 9000) });
  const names = (h: string) => jobs(h).map((x) => x.split(' ')[1]).join(' ');
  it('its title, its sum, its rows and its picker are of that year', () => {
    const at = (slYear: string) => ((h) => [head(h), names(h)])(page(s(), { slYear }));
    expect(at('2572')).toEqual(['ค้างรับรายลูกค้า | ปี 2572 รวม 9,000 บาท จาก 1 งาน เดือนที่ครบกำหนด ทั้งปี 2572', 'D']);
    expect(at('2570')).toEqual(['ค้างรับรายลูกค้า | ปี 2570 รวม 50,000 บาท จาก 1 งาน เดือนที่ครบกำหนด ทั้งปี 2570', 'A']);
    expect(at('2569')).toEqual(['ค้างรับรายลูกค้า | ปี 2569 รวม 57,000 บาท จาก 2 งาน | เลยกำหนด 27,000 | ยังไม่กำหนดวันรับ 30,000 เดือนที่ครบกำหนด ทั้งปี 2569', 'B C']);
  });
  it('the months to pick are those of that year', () => {
    const months = (ui: Partial<UIState>) => (page(s(), ui), at.lists['เดือนที่ครบกำหนด']?.options.map((o) => o.label));
    expect(months({ slYear: '2572' })).toEqual(['ทั้งปี 2572', 'เมษายน 2572']);
    expect(months({ slYear: '2570' })).toEqual(['ทั้งปี 2570', 'มกราคม 2570']);
    expect(months({})).toEqual(['ทั้งปี 2569', 'ธันวาคม 2569', 'ยังไม่กำหนดวันรับ']);
    expect(months({ slYear: '2571' })).toBeUndefined();
  });
  it('a job that owes in another year too shows that year’s money, and all it still owes', () => {
    const t = tracker({ a: { p: { forecast: 90000 }, pays: { PAY1: { amt: 40000, due: '2026-12-20' }, PAY2: { amt: 50000, due: '2027-01-29' } } } });
    expect(jobs(page(t))).toEqual(['Company A Partner 90,000 0 40,000 ค้างทั้งหมด 90,000 20 ธ.ค. 2569 งวด 1/2 เลยกำหนด 9 วัน']);
    expect(jobs(page(t, Y70))).toEqual(['Company A Partner | งานปี 2569 90,000 0 50,000 ค้างทั้งหมด 90,000 29 ม.ค. 2570 งวด 2/2 รอชำระ อีก 31 วัน']);
  });
  it('what is still to come in the other years is said above the rows, what of it is late or has no due date too', () => {
    expect(others(page(s(), { slYear: '2572' }))).toBe('ปีอื่นที่ยังค้างรับ ปี 2569 57,000 | ปี 2570 50,000 | ในจำนวนนี้ เลยกำหนด 27,000 และยังไม่กำหนดวันรับ 30,000');
    expect(others(page(s()))).toBe('ปีอื่นที่ยังค้างรับ ปี 2570 50,000 | ปี 2572 9,000');
    const only = (j: Job) => others(page(tracker({ a: HALF, j }), Y70));
    expect(only(due('2026-12-20', 27000))).toBe('ปีอื่นที่ยังค้างรับ ปี 2569 27,000 | ในจำนวนนี้ เลยกำหนด 27,000');
    expect(only({ p: { forecast: 30000 } })).toBe('ปีอื่นที่ยังค้างรับ ปี 2569 30,000 | ในจำนวนนี้ ยังไม่กำหนดวันรับ 30,000');
    // the page's filter narrows it as it does the rows; nothing owed in another year: no such line; the same on a phone
    expect(others(page(tracker({ a: HALF, b: due('2026-12-20', 27000, { resp: 'มกร' }) }), { ...Y70, slCashF: { resp: { v: ['ทดสอบ'] } } }))).toBe('');
    expect(card(page(tracker({ a: HALF }), Y70))).not.toContain('ow-oth');
    expect(others(page(s(), { slYear: '2572' }, true))).toBe(others(page(s(), { slYear: '2572' })));
  });
  it('it is read before the picker, which stands right over the rows it picks from', () => {
    const said = 'ค้างรับรายลูกค้า | ปี 2572 รวม 9,000 บาท จาก 1 งาน ปีอื่นที่ยังค้างรับ ปี 2569 57,000 | ปี 2570 50,000 | ในจำนวนนี้ เลยกำหนด 27,000 และยังไม่กำหนดวันรับ 30,000 เดือนที่ครบกำหนด ทั้งปี 2572 ';
    expect(words(card(page(s(), { slYear: '2572' }, true)))).toContain(said + 'Company D 9,000 ');
    expect(words(card(page(s(), { slYear: '2572' })))).toContain(said + 'ลูกค้า / งาน ');
  });
  it('each of those years is a button that leads to it', () => {
    const went: string[] = [], line = OtherYears({ of: { years: [{ year: '2569', amt: 57000 }, { year: '2570', amt: 50000 }], late: 0, undated: 0 }, onYear: (y) => went.push(y) });
    const press = (n: ReactNode): void => Children.forEach(n, (x) => {
      if (!isValidElement<{ onClick?: () => void; children?: ReactNode }>(x)) return;
      x.props.onClick?.();
      press(x.props.children);
    });
    press(line);
    expect(went).toEqual(['2569', '2570']);
    // the page's own year, over all of it: the cards, the chart and this table
    page(s(), Y70);
    at.table!.onYear('2572');
    expect(at.sets).toEqual([{ slYear: '2572', slCashShow: '' }]);
    expect(buttons(card(page(s(), Y70)))).toEqual(['ปี 2569', 'ปี 2572', 'เดือนที่ครบกำหนด ทั้งปี 2570', 'Company A']);
  });
  it('a year with nothing to come says so, then which years have some; nothing to pick a month of', () => {
    const h = page(s(), { slYear: '2571' });
    expect(words(card(h))).toBe('ค้างรับรายลูกค้า | ปี 2571 ปี 2571 ไม่มียอดค้างรับ ปีอื่นที่ยังค้างรับ ปี 2569 57,000 | ปี 2570 50,000 | ปี 2572 9,000 | ในจำนวนนี้ เลยกำหนด 27,000 และยังไม่กำหนดวันรับ 30,000 นับเฉพาะงานที่ได้งานแล้ว (YES) รวมงานที่ปิดแล้ว | ยอดตามเอกสาร รวม VAT');
    expect(card(h)).not.toContain('<table');
    expect(buttons(card(h))).toEqual(['ปี 2569', 'ปี 2570', 'ปี 2572']);
  });
});

describe('ค้างรับรายลูกค้า, one month of it (owner, 29 Dec 2569: "เดี่ยวต้องมีการตั้งแผนชำระ ดังนั้นเพิ่ม filter เลือกเดือนให้หน่อย")', () => {
  /** a: late since 19 Dec, 30,000 and 40,000 due in February; b: February too; c: no plan yet; d: January. */
  const A: Job = { p: { forecast: 90000 }, pays: { PAY1: { amt: 20000, due: '2026-12-19' }, PAY2: { amt: 30000, due: '2027-02-05' }, PAY3: { amt: 40000, due: '2027-02-25' } } };
  const s = () => tracker({ a: A, b: due('2027-02-01', 5000), c: { p: { forecast: 7000 } }, d: due('2027-01-10', 600) });
  const FEB = { ...Y70, slOwedM: '2027-02' };
  const pill = (h: string) => /<button[^>]*aria-label="(เดือนที่ครบกำหนด: [^"]*)"/.exec(card(h))?.[1];
  it('the whole year until a month is picked; the picker says which', () => {
    expect(pill(page(s(), Y70))).toBe('เดือนที่ครบกำหนด: ทั้งปี 2570');
    expect(jobs(page(s(), Y70))).toHaveLength(3);
    expect(pill(page(s(), FEB))).toBe('เดือนที่ครบกำหนด: กุมภาพันธ์ 2570');
    // one at a time, for this table alone
    at.lists['เดือนที่ครบกำหนด'].onChange!('2027-01');
    expect(at.sets).toEqual([{ slOwedM: '2027-01' }]);
  });
  it('a month: what is due in it, in the title, the sum and the rows', () => {
    const h = page(s(), FEB);
    expect(head(h)).toBe('ค้างรับรายลูกค้า | กุมภาพันธ์ 2570 รวม 75,000 บาท จาก 2 งาน เดือนที่ครบกำหนด กุมภาพันธ์ 2570');
    expect(jobs(h)[0]).toBe('Company B Partner | งานปี 2569 5,000 0 5,000 1 ก.พ. 2570 งวด 1/1 รอชำระ อีก 34 วัน');
    expect(jobs(h)[1]).toBe('Company A Partner | งานปี 2569 90,000 0 70,000 ค้างทั้งหมด 90,000 5 ก.พ. 2570 งวด 2/3 | 30,000 รอชำระ อีก 38 วัน 25 ก.พ. 2570 งวด 3/3 | 40,000 รอชำระ อีก 58 วัน');
    expect(foot(h)).toBe('รวม 2 งาน 95,000 0 75,000 ค้างทั้งหมด 95,000');
  });
  it('a month in which every job pays all it owes needs no such words', () => {
    const h = page(tracker({ b: due('2027-02-01', 5000), d: due('2027-02-02', 6000), a: due('2027-01-05') }), FEB);
    expect(foot(h)).toBe('รวม 2 งาน 11,000 0 11,000');
    expect(words(card(h))).not.toContain('ค้างทั้งหมด');
  });
  it('late money of a month says so in its line', () => {
    expect(head(page(s(), { slOwedM: '2026-12' }))).toBe('ค้างรับรายลูกค้า | ธันวาคม 2569 รวม 20,000 บาท จาก 1 งาน | เลยกำหนด 20,000 เดือนที่ครบกำหนด ธันวาคม 2569');
  });
  it('what has no due date yet, of which year’s jobs, with the button to set its plan', () => {
    const h = page(s(), { slOwedM: '-' }, false, EDITS);
    expect(head(h)).toBe('ค้างรับรายลูกค้า | งานปี 2569 ที่ยังไม่กำหนดวันรับ รวม 7,000 บาท จาก 1 งาน เดือนที่ครบกำหนด ยังไม่กำหนดวันรับ');
    expect(jobs(h)).toEqual(['Company C Partner 7,000 0 7,000 ยังไม่กำหนด ไม่มีแผน ตั้งแผนชำระ']);
  });
  it('follows the page’s filter', () => {
    const t = tracker({ a: A, b: due('2027-02-01', 5000, { resp: 'มกร' }), e: due('2027-01-05', 900, { resp: 'มกร' }) });
    expect(head(page(t, { ...FEB, slCashF: { resp: { v: ['มกร'] } } }))).toContain('กุมภาพันธ์ 2570 รวม 5,000 บาท จาก 1 งาน');
  });
  it('a month whose money has all come in says so, with the way back to the whole year', () => {
    const b: Job = { p: { forecast: 9000 }, pays: { PAY1: { amt: 4000, due: '2027-03-01', rcv: '2026-12-28' }, PAY2: { amt: 5000, due: '2027-02-01' } } };
    const h = page(tracker({ b }), { ...Y70, slOwedM: '2027-03' });
    expect(words(card(h))).toBe('ค้างรับรายลูกค้า | มีนาคม 2570 เดือนที่ครบกำหนด มีนาคม 2570 ไม่มียอดค้างรับที่ครบกำหนดใน มีนาคม 2570 | ดูทั้งปี 2570 นับเฉพาะงานที่ได้งานแล้ว (YES) รวมงานที่ปิดแล้ว | ยอดตามเอกสาร รวม VAT');
    expect(buttons(card(h))).toEqual(['เดือนที่ครบกำหนด มีนาคม 2570', 'ดูทั้งปี 2570']);
    expect(words(card(page(tracker({ a: A }), { slOwedM: '-' })))).toContain('ไม่มียอดค้างรับของงานปี 2569 ที่ยังไม่กำหนดวันรับ | ดูทั้งปี 2569');
  });
  it('nothing owed at all: nothing to pick', () => {
    const paid = tracker({ a: { p: { forecast: 5000 }, pays: { PAY1: { amt: 5000, due: '2026-12-01', rcv: '2026-12-01' } } } });
    for (const slOwedM of ['', '2026-12']) {
      const h = page(paid, { slOwedM });
      expect(pill(h)).toBeUndefined();
      expect(head(h)).toBe('ค้างรับรายลูกค้า | ปี 2569');
      expect(words(card(h))).toContain('ปี 2569 และปีอื่นไม่มียอดค้างรับ นับเฉพาะ');
    }
  });
  it('on a phone the same: the picker, the month’s money, and all the job still owes', () => {
    const h = page(s(), FEB, true);
    expect(head(h)).toBe('ค้างรับรายลูกค้า | กุมภาพันธ์ 2570 รวม 75,000 บาท จาก 2 งาน เดือนที่ครบกำหนด กุมภาพันธ์ 2570');
    expect(words(card(h))).toContain('Company A 70,000 Partner | งานปี 2569 รับแล้ว 0 จาก 90,000 ค้างทั้งหมด 90,000 ครบกำหนด 5 ก.พ. 2570 | งวด 2/3 | 30,000 รอชำระ | อีก 38 วัน ครบกำหนด 25 ก.พ. 2570 | งวด 3/3 | 40,000');
  });
});

describe('the line under the cards', () => {
  const line = (h: string) => words(/<p class="cf-recon">[\s\S]*?<\/p>/.exec(h)![0]);
  it('says what else the undated card holds: closed jobs still owing, money received with no date', () => {
    const open: Job = { p: { forecast: 200000 } }, shut: Job = { p: { forecast: 48880, jobStatus: 'closed', closedDate: '2026-12-01' } }, nodate: Job = { p: { forecast: 50000, actual: 50000 } };
    const said = 'ค้างรับของงานปี 2569 ทั้งหมด 200,000 บาท แบ่งเป็น ในปีนี้ 0 | ยังไม่กำหนดวันรับ 200,000';
    expect(line(page(tracker({ open })))).toBe(said);
    expect(line(page(tracker({ open, shut })))).toBe(said + ' | การ์ดยังไม่กำหนดวันรับรวม งานปิดแล้วที่ยังค้าง 48,880 ด้วย');
    expect(line(page(tracker({ open, shut, nodate })))).toBe(said + ' | การ์ดยังไม่กำหนดวันรับรวม งานปิดแล้วที่ยังค้าง 48,880 และ เงินที่รับแล้วแต่ไม่มีวันที่ 50,000 ด้วย');
  });
  it('and, as before, what else the card of the year holds', () => {
    const h = page(tracker({ a: HALF, shut: { p: { jobStatus: 'closed', closedDate: '2026-12-01', forecast: 9000 }, pays: { PAY1: { amt: 9000, due: '2026-12-20' } } } }));
    expect(line(h)).toBe('ค้างรับของงานปี 2569 ทั้งหมด 50,000 บาท แบ่งเป็น ในปีนี้ 0 | ปี 2570 50,000 | การ์ดค้างรับในปีนี้รวม งานปิดแล้วที่ยังค้าง 9,000 ด้วย');
  });
});
