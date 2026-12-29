/**
 * การเงินรวม › Cashflow: its years, and who still owes (owner, 29 Dec 2569: "ทำไมไม่มี Data ของปี 2570", "ยอดที่ค้างรับเป็น
 * ของใครบ้าง"). Made-up companies and amounts; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Money } from './Money';
import type { SelectProps } from '../components/Select';
import type { CashCards } from '../components/CashCards';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, type Deal, type DealDoc, type PayLine, type SalesState } from '../lib/sales';
import { CAP_IDS, type CapId, type CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';

/** What the page's state is set to beside its start, and how wide the window is: there is no DOM here to click in. What the
 *  page would change is kept in `sets`; its closed lists, by their label, and the cards at its top with what each was given. */
const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, wide: 1440, sets: [] as Partial<UIState>[], lists: {} as Record<string, SelectProps<string>>, cards: {} as Parameters<typeof CashCards>[0] }));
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
vi.mock('../components/CashCards', async (importOriginal) => {
  const m = await importOriginal<typeof import('../components/CashCards')>();
  const Cards: typeof m.CashCards = (p) => ((at.cards = p), m.CashCards(p));
  return { ...m, CashCards: Cards };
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
  Object.assign(at, { ui: { mnTab: 'cash', slYear: YEAR, ...ui }, wide: typeof phone === 'number' ? phone : phone ? 390 : 1440, sets: [], lists: {} });
  return renderToStaticMarkup(<AppProvider engine={app(s, caps)}><Money /></AppProvider>).replace(/<!-- -->/g, '');
}
/** What stands beside the page's title: years as buttons in a row, '' without; the one button that opens the list of them. */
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
  it('ภาพรวม has the same button, and the same year', () => {
    expect(yearPill(page(tracker({ a: HALF }), { mnTab: 'sum', slYear: '2570' }))).toBe('ปี 2570 (พ.ศ.) | listbox | ปี 2570');
  });
});

// ------------------------------------------------------------------ who still owes

/** The words of a piece of markup, as they are read. */
const words = (h: string) => h.replace(/<span class="co-ava[\s\S]*?<\/span>/g, '').replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<span class="sr-only">[^<]*<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
/** The panel; its title with what stands under it; its tabs, the one picked in [ ], one that can't be in ( ); the jobs of its
 *  list, the one picked in [ ]; the job that is open beside them (on a phone under its line). */
const panel = (h: string) => /<section class="owp[\s\S]*?<\/section>/.exec(h)?.[0] || '';
const head = (h: string) => words(/<div class="owp-tt">[\s\S]*?(?=<div class="owp-tabs|<div class="owp-b|<p class="owp-none|<button[^>]*class="sel-btn tool owp-mo|<\/section>)/.exec(panel(h))![0]);
const marked = (tag: string, text: string) => (/ aria-(pressed|expanded|selected)="true"/.test(tag) ? `[${text}]` : / disabled=""/.test(tag) ? `(${text})` : text);
const some = (h: string, cls: string) => [...panel(h).matchAll(new RegExp(`<button[^>]*class="${cls}[^>]*>[\\s\\S]*?</button>`, 'g'))].map((m) => marked(/<button[^>]*>/.exec(m[0])![0], words(m[0])));
const tabs = (h: string) => some(h, 'owp-tab').join(' ');
const jobs = (h: string) => some(h, 'owp-r');
const job = (h: string) => words(/<div class="owp-d"[\s\S]*?(?=<button[^>]*class="owp-r|$)/.exec(panel(h))?.[0] || '');
const buttons = (h: string) => [...h.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => words(m[2]) || /aria-label="([^"]*)"/.exec(m[1])?.[1]);
const READS: CapId[] = ['view.sales', 'view.plan', 'view.money', 'view.cash', 'docs.open'];
const EDITS = CAP_IDS.filter((k) => k !== 'set.users' && k !== 'set.data');
/** A job of one installment due on `due` ('' not set). */
const due = (day: string, amt = 1000, p: Partial<Deal> = {}): Job => ({ p: { forecast: amt, ...p }, pays: { PAY1: { amt, due: day } } });
/** HALF with its second half due tomorrow, in 2569. */
const SOON: Job = { ...HALF, pays: { ...HALF.pays, PAY2: { amt: 50000, due: '2026-12-30' } } };
/** The page of the year after. */
const Y70 = { slYear: '2570' };

describe('ค้างรับรายลูกค้า (owner, 29 Dec 2569, the panel of the drawing of the page: a list, and beside it the job picked)', () => {
  /** b: 30,000 late, 30,000 the day after tomorrow, 30,000 without a date; a: tomorrow. */
  const B: Job = { p: { forecast: 90000 }, pays: { PAY1: { amt: 30000, due: '2026-12-19' }, PAY2: { amt: 30000, due: '2026-12-31' }, PAY3: { amt: 30000 } } };
  it('a line for each job that owes, the longest late first: whose, how long, how much', () => {
    expect(jobs(page(tracker({ a: SOON, b: B, c: due('', 7000), d: due(TODAY, 400) })))).toEqual([
      '[Company B เลยกำหนด 10 วัน | 1 ใน 3 งวด 90,000]', 'Company D ครบกำหนดวันนี้ 400', 'Company A อีก 1 วัน 50,000', 'Company C ยังไม่กำหนดวันรับ 7,000',
    ]);
  });
  it('the first one is open beside the list, another one once it is picked', () => {
    const s = tracker({ a: SOON, b: due('2026-12-20', 27000) });
    expect(job(page(s))).toMatch(/^ลูกค้า Company B /);
    const h = page(s, { slOwedJob: 'a' });
    expect(jobs(h)).toEqual(['Company B เลยกำหนด 9 วัน 27,000', '[Company A อีก 1 วัน 50,000]']);
    expect(job(h)).toMatch(/^ลูกค้า Company A /);
    // one that does not owe here (picked before in another year, paid since)
    expect(job(page(s, { slOwedJob: 'gone' }))).toMatch(/^ลูกค้า Company B /);
  });
  it('its job: whose, every installment with its day and how it stands, and what it adds up to', () => {
    const h = page(tracker({ a: { p: { forecast: 150000 }, pays: { PAY1: { amt: 50000, due: '2026-12-08', rcv: '2026-12-08' }, PAY2: { amt: 50000, due: '2026-12-25' }, PAY3: { amt: 40000, due: '2027-01-29' }, PAY4: { amt: 10000 } } } }));
    expect(job(h)).toBe('ลูกค้า Company A หมวด Partner ผู้รับผิดชอบ ทดสอบ งวด 1/4 50,000 8 ธ.ค. 2569 รับแล้ว งวด 2/4 50,000 25 ธ.ค. 2569 เลยกำหนด 4 วัน งวด 3/4 40,000 29 ม.ค. 2570 อีก 31 วัน งวด 4/4 10,000 ยังไม่กำหนดวันรับ กำหนดวันครบกำหนด ยอดทั้งหมด 150,000 รับแล้ว 50,000 ค้างรับทั้งงาน 100,000 เปิดงาน');
    expect(panel(h)).toMatch(/class="owp-p"[^>]*><i style="width:33.333%"/);
  });
  it('a name too long for its column shares its line with the number alone, a longer one in smaller letters too', () => {
    const cls = (client: string) => /<dl class="([^"]*)"/.exec(panel(page(tracker({ a: due('2026-12-20', 1000, { client }) }))))![1];
    // (as one sees it: the vowels and marks over and under a letter take no room of their own)
    expect(['บริษัท ตัวอย่าง เอ จำกัด', 'ร้านเบเกอรี่เฮ้าส์', 'ตัวอย่าง เอ็นไวรอนเมนทัล', 'มหาวิทยาลัยตัวอย่าง วิทยาเขตตัวอย่าง'].map(cls)).toEqual(['owp-w', 'owp-w', 'owp-w own', 'owp-w own long']);
  });
  it('one that owes all of it here says no more than that; money that came in without a day says so', () => {
    expect(job(page(tracker({ a: SOON })))).toContain('ยอดทั้งหมด 100,000 รับแล้ว 50,000 ค้างรับ 50,000 เปิดงาน');
    expect(job(page(tracker({ a: { p: { forecast: 100000, actual: 40000 } } })))).toContain('พิมพ์เอง 40,000 ไม่มีวันที่รับ รับแล้ว ส่วนที่ยังไม่รับ 60,000 ยังไม่กำหนดวันรับ ตั้งแผนชำระ');
  });
  it('the plan opens from it, called by what it still needs, for whoever may set it', () => {
    const act = (j: Job, caps?: CapId[]) => buttons(/<div class="owp-d"[\s\S]*$/.exec(panel(page(tracker({ a: j }), {}, false, caps)))![0]);
    expect(act(SOON)).toEqual(['แก้แผนชำระ', 'เปิดงาน']);
    expect(act(B, EDITS)).toEqual(['กำหนดวันครบกำหนด', 'เปิดงาน']);
    expect(act({ p: { forecast: 80000 } })).toEqual(['ตั้งแผนชำระ', 'เปิดงาน']);
    expect(act(SOON, READS)).toEqual(['เปิดงาน']);
  });
  // (owner, 29 Dec 2569, of the number: "สลับอันนี้ไปไว้ด้านซ้ายได้มั้ยครับ เอาชื่อองค์กรไว้ข้างหลัง")
  it('the quotation: its number first and the customer after it, of its file or typed, and the file to open for whoever may', () => {
    const s = tracker({ a: SOON });
    s.steps['a/QUOTATION'] = { d: '2026-11-01', n: 'QT2026000001 ส่งแล้ว' };
    expect(job(page(s))).toMatch(/^ใบเสนอราคา QT2026000001 ลูกค้า Company A หมวด Partner ผู้รับผิดชอบ ทดสอบ งวด/);
    expect(panel(page(s))).toContain('<dl class="owp-w qt">');
    expect(job(page(s, {}, true))).toBe('');
    expect(job(page(s, { slOwedJob: 'a' }, true))).toMatch(/^QT2026000001 \| หมวด Partner \| ผู้รับผิดชอบ ทดสอบ งวด/);
    expect(buttons(panel(page(s)))).not.toContain('เปิดไฟล์ใบเสนอราคา');
    s.docs['a/q1'] = { id: 'q1', deal: 'a', kind: 'quotation', name: 'q.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: 'QT2026000002', docDate: '2026-11-02', amount: 100000, target: 'forecast', detected: 100000, basis: 'total', stage: 'QUOTATION', at: AT, by: 'x' } as unknown as DealDoc;
    expect(job(page(s))).toMatch(/^ใบเสนอราคา QT2026000002 ลูกค้า Company A /);
    expect(buttons(panel(page(s, {}, false, READS))).slice(-2)).toEqual(['เปิดไฟล์ใบเสนอราคา', 'เปิดงาน']);
    expect(buttons(panel(page(s, {}, false, READS.filter((k) => k !== 'docs.open'))))).not.toContain('เปิดไฟล์ใบเสนอราคา');
  });
  it('who looks after it: the main one and how many others, all of them in its tip', () => {
    const h = page(tracker({ a: { ...SOON, p: { ...SOON.p, resp: 'สมชาย', co: ['มาลี', 'วิชัย'] } } }));
    expect(job(h)).toContain('ผู้รับผิดชอบ สมชาย +2');
    expect(panel(h)).toContain('title="ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี, วิชัย"');
  });
  it('a job closed says so, and one of another year than the page’s (as the Sales Tracker’s เงินเข้าตามปี marks them)', () => {
    const t = tracker({ a: due('2026-12-10', 8000, { jobStatus: 'closed', closedDate: '2026-12-01' }), b: due('2026-12-11', 7000, { year: '2568' }), c: due('2027-01-11', 600), d: due('2027-01-12', 500, { year: '2570' }) });
    const at = (slOwedJob: string, ui: Partial<UIState> = {}) => /^ลูกค้า (.*?) หมวด/.exec(job(page(t, { slOwedJob, ...ui })))![1];
    expect([at('a'), at('b')]).toEqual(['Company A ปิดงานแล้ว', 'Company B งานปี 2568']);
    expect([at('c', Y70), at('d', Y70)]).toEqual(['Company C งานปี 2569', 'Company D']);
    // whatever year today is in: on 1 January the jobs of 2569 are still that year's own on its page
    vi.setSystemTime(new Date('2027-01-01T05:00:00Z'));
    expect(at('a')).toBe('Company A ปิดงานแล้ว');
  });
  it('a joint quotation says how many companies it is for, and through a person’s filter how many of those are theirs', () => {
    const s = tracker({ h: { ...HALF, p: { forecast: 100000, client: 'Company P' } }, m1: {}, m2: { p: { resp: 'มกร' } }, m3: { p: { resp: 'มกร' } } });
    s.jqt = { h: { title: 'CFP', at: AT, by: 'x' } };
    s.jqm = Object.fromEntries(['m1', 'm2', 'm3'].map((m, i) => [`h/${m}`, { share: null, pct: i ? 25 : 50, at: `2026-10-01T03:00:0${i}.000Z`, by: 'x' }]));
    expect(jobs(page(s, Y70))).toEqual(['[Company P อีก 31 วัน 50,000]']);
    expect(job(page(s, Y70))).toMatch(/^ลูกค้า Company P งานปี 2569 \| ใบเสนอราคาร่วม 3 บริษัท หมวด/);
    const part = page(s, { ...Y70, slCashF: { resp: { v: ['มกร'] } } });
    expect(jobs(part)).toEqual(['[Company P อีก 31 วัน 25,000]']);
    expect(job(part)).toMatch(/^ลูกค้า Company P งานปี 2569 \| ใบเสนอราคาร่วม 3 บริษัท \| ส่วนของ 2 บริษัท หมวด .* ยอดทั้งหมด 50,000 รับแล้ว 25,000 ค้างรับ 25,000/);
  });
  it('figures that do not add up on their own say why', () => {
    const s = tracker({
      a: { p: { forecast: 120000 }, pays: { PAY1: { amt: 53500, due: '2026-12-01', rcv: '2026-12-01', got: 52000, full: true }, PAY2: { amt: 53500, due: '2027-01-29' } } },
      b: { p: { forecast: 100000 }, pays: { PAY1: { amt: 50000, due: '2026-12-01', rcv: '2026-12-01', got: 50500 }, PAY2: { amt: 50000, due: '2027-01-30' } } },
    });
    expect(job(page(s, { ...Y70, slOwedJob: 'a' }))).toContain('Forecast 120,000 | ถือว่ารับครบ ขาด 1,500 ยอดทั้งหมด 107,000 รับแล้ว 52,000 ค้างรับ 53,500');
    expect(job(page(s, { ...Y70, slOwedJob: 'b' }))).toContain('เกินแผน 500 ยอดทั้งหมด 100,000 รับแล้ว 50,500 ค้างรับ 50,000');
  });
  it('a list longer than its box is all in it, to scroll to: nothing to press for the rest (owner: "ใช้เป็นแบบ scoll bar แทนได้มั้ย")', () => {
    const h = page(tracker(Object.fromEntries(Array.from({ length: 40 }, (_, i) => ['j' + i, due(`2027-01-${10 + (i % 20)}`)]))), Y70);
    expect(jobs(h)).toHaveLength(40);
    expect(panel(h)).not.toContain('แสดงทั้งหมด');
  });
  it('follows the page’s filter', () => {
    const s = tracker({ a: SOON, b: due('2026-12-20', 27000, { resp: 'มกร' }), c: due('2026-12-20', 400, { resp: 'มกร', year: '2568' }) }), h = page(s, { slCashF: { resp: { v: ['มกร'] } } });
    expect(jobs(h).map((x) => /Company (.)/.exec(x)![1]).sort()).toEqual(['B', 'C']);
    expect(head(h)).toBe('ค้างรับรายลูกค้า ปี 2569 27,400 บาท จาก 2 งาน');
  });
  it('no job is opened for an account that may not see the Sales Tracker', () => {
    const h = page(tracker({ a: SOON }), {}, false, ['view.money', 'view.cash']);
    if (panel(h)) expect(buttons(panel(h))).not.toContain('เปิดงาน');
  });
});

describe('its tabs: all of it, what is late, what is not due yet, what has no date', () => {
  const s = () => tracker({ a: SOON, b: { p: { forecast: 90000 }, pays: { PAY1: { amt: 30000, due: '2026-12-19' }, PAY2: { amt: 30000, due: '2026-12-31' }, PAY3: { amt: 30000 } } }, c: due('', 7000) });
  it('how many jobs have such money: one with several kinds is in each', () => {
    expect(tabs(page(s()))).toBe('[ทั้งหมด 3] เลยกำหนด 1 รอรับ 2 ยังไม่กำหนดวัน 2');
  });
  it('one picked: those jobs, their money of that kind and its sum; the rest of the job stays in what is open beside them', () => {
    const h = page(s(), { slOwedTab: 'wait' });
    expect(tabs(h)).toBe('ทั้งหมด 3 เลยกำหนด 1 [รอรับ 2] ยังไม่กำหนดวัน 2');
    expect(jobs(h)).toEqual(['[Company A อีก 1 วัน 50,000]', 'Company B อีก 2 วัน 30,000']);
    expect(head(h)).toBe('ค้างรับรายลูกค้า ปี 2569 80,000 บาท จาก 2 งาน');
    expect(job(page(s(), { slOwedTab: 'undated', slOwedJob: 'b' }))).toMatch(/งวด 1\/3 30,000 19 ธ.ค. 2569 เลยกำหนด 10 วัน .* ค้างรับทั้งงาน 90,000/);
  });
  it('very long amounts have a place of their own where it is narrow: under the name in the list, two places of the row in the job', () => {
    const h = page(tracker({ a: due('2026-12-30', 812345678.25), b: due('2026-12-30', 5678901.5), c: due('2026-12-30', 678901) }), {}, true), cls = (re: RegExp, x = h) => [...x.matchAll(re)].map((m) => m[1]);
    expect(cls(/<button[^>]*class="(owp-r[^"]*)"/g)).toEqual(['owp-r wait long', 'owp-r wait long', 'owp-r wait']);
    const open = (slOwedJob: string) => /<ul class="owp-i"><li class="([^"]*)"/.exec(page(tracker({ a: due('2026-12-30', 812345678.25), b: due('2026-12-30', 5678901.5) }), { slOwedJob }, true))![1];
    expect([open('a'), open('b')]).toEqual(['wait vast', 'wait']);
  });
  it('late in part says how many of its installments are, late in all of them just how many', () => {
    const t = s();
    expect(jobs(page(t))[0]).toBe('[Company B เลยกำหนด 10 วัน | 1 ใน 3 งวด 90,000]');
    t.pays!['b/PAY2'].due = '2026-12-26';
    expect(jobs(page(t))[0]).toBe('[Company B เลยกำหนด 10 วัน | 2 ใน 3 งวด 90,000]');
    expect(jobs(page(t, { slOwedTab: 'late' }))).toEqual(['[Company B เลยกำหนด 10 วัน | 2 งวด 60,000]']);
  });
  it('money due on a day to come is รอรับ on the whole page: here, on the cards and in the list of a month', () => {
    const h = page(tracker({ a: HALF }), { slYear: '2570', slChkM: 'y' });
    expect(tabs(h)).toBe('[ทั้งหมด 1] (เลยกำหนด 0) รอรับ 1 (ยังไม่กำหนดวัน 0)');
    expect(h).toContain('title="รอรับ">อีก 31 วัน</span>');
    for (const phone of [false, true]) expect(words(page(tracker({ a: HALF }), { slYear: '2570', slChkM: 'y' }, phone))).not.toContain('รอชำระ');
  });
  it('one with nothing in it can’t be picked; the one that was, once its last money has come in, shows the way back', () => {
    const t = tracker({ a: SOON });
    expect(tabs(page(t))).toBe('[ทั้งหมด 1] (เลยกำหนด 0) รอรับ 1 (ยังไม่กำหนดวัน 0)');
    const h = page(t, { slOwedTab: 'late' });
    expect(tabs(h)).toBe('ทั้งหมด 1 [เลยกำหนด 0] รอรับ 1 (ยังไม่กำหนดวัน 0)');
    expect(words(panel(h))).toMatch(/ไม่มียอดค้างรับที่เลยกำหนด \| ดูทั้งหมด$/);
  });
});

describe('it follows the year picked over the page (owner, 29 Dec 2569: "เลือกปี 2572 แต่ข้อมูลยังเป็น 2570")', () => {
  /** a: half due in January 2570; b: late since 20 Dec; c: no plan, a job of 2569; d: due in 2572. */
  const s = () => tracker({ a: HALF, b: due('2026-12-20', 27000), c: { p: { forecast: 30000 } }, d: due('2029-04-30', 9000) });
  const names = (h: string) => jobs(h).map((x) => /Company (.)/.exec(x)![1]).join(' ');
  const other = () => at.lists['ปีอื่นที่ยังค้างรับ'];
  it('its title, its sum and its jobs are of that year', () => {
    const on = (slYear: string) => ((h) => [head(h), names(h)])(page(s(), { slYear }));
    expect(on('2572')).toEqual(['ค้างรับรายลูกค้า ปี 2572 9,000 บาท จาก 1 งาน | ปีอื่นอีก 107,000', 'D']);
    expect(on('2570')).toEqual(['ค้างรับรายลูกค้า ปี 2570 50,000 บาท จาก 1 งาน | ปีอื่นอีก 66,000', 'A']);
    expect(on('2569')).toEqual(['ค้างรับรายลูกค้า ปี 2569 57,000 บาท จาก 2 งาน | ปีอื่นอีก 59,000', 'B C']);
  });
  it('the months to pick are those of that year', () => {
    const months = (ui: Partial<UIState>) => (page(s(), ui), at.lists['เดือนที่ครบกำหนด']?.options.map((o) => o.label));
    expect(months({ slYear: '2572' })).toEqual(['ทั้งปี 2572', 'เมษายน 2572']);
    expect(months({})).toEqual(['ทั้งปี 2569', 'ธันวาคม 2569']);
    expect(months({ slYear: '2571' })).toBeUndefined();
  });
  it('a job that owes in another year too shows that year’s money, and all it still owes beside it', () => {
    const t = tracker({ a: { p: { forecast: 90000 }, pays: { PAY1: { amt: 40000, due: '2026-12-20' }, PAY2: { amt: 50000, due: '2027-01-29' } } } });
    expect(jobs(page(t))).toEqual(['[Company A เลยกำหนด 9 วัน 40,000]']);
    expect(jobs(page(t, Y70))).toEqual(['[Company A อีก 31 วัน 50,000]']);
    for (const ui of [{}, Y70]) expect(job(page(t, ui))).toContain('ค้างรับทั้งงาน 90,000');
  });
  it('what is still to come in the other years is one press away: each with its money, and what of it is late', () => {
    page(s(), { slYear: '2572' });
    expect(other().options.map((o) => [o.v, o.label, o.sub, o.n].join(' / '))).toEqual(['2569 / ปี 2569 / 2 งาน | เลยกำหนด 27,000 / 57,000 บาท', '2570 / ปี 2570 / 1 งาน / 50,000 บาท']);
    // the page's own year, over all of it: the cards, the chart and this panel; the same one again after that
    other().onChange!('2570');
    expect(at.sets).toEqual([{ slYear: '2570', slCashShow: '' }]);
    expect(other().value).toBe('');
    // the page's filter narrows it as it does the jobs; nothing owed in another year: nothing of it
    expect(head(page(tracker({ a: HALF, b: due('2026-12-20', 27000, { resp: 'มกร' }) }), { ...Y70, slCashF: { resp: { v: ['ทดสอบ'] } } }))).toBe('ค้างรับรายลูกค้า ปี 2570 50,000 บาท จาก 1 งาน');
    expect(other()).toBeUndefined();
  });
  it('a year with nothing to come says so, and the way to the ones with some; nothing else', () => {
    const h = page(s(), { slYear: '2571' });
    expect(words(panel(h))).toBe('ค้างรับรายลูกค้า ปี 2571 ไม่มียอดค้างรับในปีนี้ | ปีอื่นอีก 116,000');
    expect(tabs(h)).toBe('');
  });
  it('nothing owed in any year: a job without its YES is not in it', () => {
    const t = tracker({ a: { p: { forecast: 5000 }, pays: { PAY1: { amt: 5000, due: '2026-12-01', rcv: '2026-12-01' } } }, wait: { ...HALF, won: 'รอ' } });
    // (that job's 50,000 would be due in 2570)
    for (const slYear of ['2569', '2570']) expect(words(panel(page(t, { slYear, slOwedM: '2026-12', slOwedTab: 'late' })))).toBe(`ค้างรับรายลูกค้า ปี ${slYear} ไม่มียอดค้างรับในปีนี้และปีอื่น`);
  });
});

describe('one month of it (owner, 29 Dec 2569: "เดี่ยวต้องมีการตั้งแผนชำระ ดังนั้นเพิ่ม filter เลือกเดือนให้หน่อย")', () => {
  /** a: late since 19 Dec, 30,000 and 40,000 due in February; b: February too; c: no plan yet; d: January. */
  const A: Job = { p: { forecast: 90000 }, pays: { PAY1: { amt: 20000, due: '2026-12-19' }, PAY2: { amt: 30000, due: '2027-02-05' }, PAY3: { amt: 40000, due: '2027-02-25' } } };
  const s = () => tracker({ a: A, b: due('2027-02-01', 5000), c: { p: { forecast: 7000 } }, d: due('2027-01-10', 600) });
  const FEB = { ...Y70, slOwedM: '2027-02' };
  const pill = (h: string) => /<button[^>]*aria-label="(เดือนที่ครบกำหนด: [^"]*)"/.exec(panel(h))?.[1];
  it('the whole year until a month is picked, which starts its list again: the tab picked before may have nothing of that month', () => {
    expect(pill(page(s(), Y70))).toBe('เดือนที่ครบกำหนด: ทั้งปี 2570');
    expect(jobs(page(s(), Y70))).toHaveLength(3);
    expect(pill(page(s(), FEB))).toBe('เดือนที่ครบกำหนด: กุมภาพันธ์ 2570');
    at.lists['เดือนที่ครบกำหนด'].onChange!('2027-01');
    expect(at.sets).toEqual([{ slOwedM: '2027-01', slOwedTab: '', slOwedJob: '' }]);
  });
  it('a month: what is due in it, in the title, the sum, the tabs and the jobs', () => {
    const h = page(s(), FEB);
    expect(head(h)).toBe('ค้างรับรายลูกค้า กุมภาพันธ์ 2570 75,000 บาท จาก 2 งาน | ปีอื่นอีก 27,000');
    expect(tabs(h)).toBe('[ทั้งหมด 2] (เลยกำหนด 0) รอรับ 2 (ยังไม่กำหนดวัน 0)');
    expect(jobs(h)).toEqual(['[Company B อีก 34 วัน 5,000]', 'Company A อีก 38 วัน | 2 งวด 70,000']);
    expect(job(page(s(), { ...FEB, slOwedJob: 'a' }))).toContain('ค้างรับทั้งงาน 90,000');
  });
  it('a month whose money has all come in says so, with the way back to the whole year', () => {
    const b: Job = { p: { forecast: 9000 }, pays: { PAY1: { amt: 4000, due: '2027-03-01', rcv: '2026-12-28' }, PAY2: { amt: 5000, due: '2027-02-01' } } };
    const h = page(tracker({ b }), { ...Y70, slOwedM: '2027-03' });
    expect(words(panel(h))).toBe('ค้างรับรายลูกค้า มีนาคม 2570 เดือนที่ครบกำหนด มีนาคม 2570 ไม่มียอดค้างรับที่ครบกำหนดในเดือนนี้ | ดูทั้งปี 2570');
  });
});

describe('on a phone', () => {
  const s = () => tracker({ a: { ...SOON, p: { ...SOON.p, resp: 'สมชาย' } }, b: due('2026-12-20', 27000) });
  it('the lines alone, until one is pressed: its job opens under it', () => {
    expect(jobs(page(s(), {}, true))).toEqual(['Company B เลยกำหนด 9 วัน 27,000', 'Company A อีก 1 วัน 50,000']);
    expect(job(page(s(), {}, true))).toBe('');
    const h = page(s(), { slOwedJob: 'a' }, true);
    expect(jobs(h)).toEqual(['Company B เลยกำหนด 9 วัน 27,000', '[Company A อีก 1 วัน 50,000]']);
    expect(job(h)).toBe('หมวด Partner | ผู้รับผิดชอบ สมชาย งวด 1/2 50,000 8 ธ.ค. 2569 รับแล้ว งวด 2/2 50,000 30 ธ.ค. 2569 อีก 1 วัน แก้แผนชำระ ยอดทั้งหมด 100,000 รับแล้ว 50,000 ค้างรับ 50,000 เปิดงาน');
  });
  it('shorter words where there is less room, the same tabs, title and picker', () => {
    const h = page(s(), { slOwedJob: 'b' }, true);
    expect(tabs(h)).toBe('[ทั้งหมด 2] เลยกำหนด 1 รอรับ 1 (ยังไม่มีวัน 0)');
    expect(job(h)).toContain('งวด 1/1 27,000 20 ธ.ค. 2569 เลย 9 วัน');
    expect(head(h)).toBe('ค้างรับรายลูกค้า ปี 2569 77,000 บาท จาก 2 งาน');
    expect(at.lists['เดือนที่ครบกำหนด'].value).toBe('');
  });
  it('up to 960px, where a list and a job no longer stand side by side', () => {
    const beside = (wide: number) => job(page(s(), {}, wide)) !== '';
    expect([beside(760), beside(960), beside(961)]).toEqual([false, false, true]);
  });
});

describe('the card ยังไม่กำหนดวันรับ leads to the jobs that need a date', () => {
  beforeEach(() => void vi.stubGlobal('requestAnimationFrame', () => 0));
  afterEach(() => void vi.unstubAllGlobals());
  /** What a press on its button sets. */
  const press = (jobs: Record<string, Job>, ui: Partial<UIState> = {}) => (page(tracker(jobs), ui), at.cards.onUndated(), at.sets);
  it('in this panel, on its tab of them, whatever month and job it was on', () => {
    expect(press({ a: SOON, b: { p: { forecast: 8000 } } }, { slOwedM: '2026-12', slOwedJob: 'a' })).toEqual([{ slOwedTab: 'undated', slOwedM: '', slOwedJob: '' }]);
  });
  it('money that has come in without its day is no one’s to pay: the list under the chart has it, in a group of its own', () => {
    expect((page(tracker({ a: SOON, b: { p: { forecast: 40000, actual: 40000 } } })), at.cards.onShow('noday'), at.sets)).toEqual([{ slCashShow: 'noday', slChkSide: 'in', slChkF: 'all' }]);
  });
});

describe('money that has come in, and money that is only planned (owner, 29 Dec 2569, of a year with nothing in yet: "มันไม่ควรเป็นเงินเข้ามั้ยอ่ะครับเพราะมันยังไม่ได้ … เป็นแค่แผนในการรับ")', () => {
  /** December 2569: 50,000 in, 9,000 late; January 2570: 50,000 due. */
  const s = () => tracker({ a: HALF, b: due('2026-12-20', 9000) });
  /** What a card of the page says over its content: its title and the small print. */
  const top = (h: string, id: string) => words(new RegExp(`<h3 class="cf-t" id="${id}"[^>]*>[\\s\\S]*?<span class="cf-s">[\\s\\S]*?</span>`).exec(h)![0]);
  const heads = (h: string, re: RegExp) => [...h.matchAll(re)].map((m) => words(m[0].replace(/<span class="sr-only">[^<]*<\/span>/g, '')));
  const bands = (h: string) => heads(h, /<tr class="cg-h">[\s\S]*?<\/tr>/g);

  it('the page says which is which under its name', () => {
    const said = (h: string) => words(/<h1 id="page-title">[\s\S]*?<\/p>/.exec(h)![0]);
    expect(said(page(s(), { slYear: '2570' }))).toBe('Cashflow ปี 2570 เงินเข้านับเฉพาะที่รับแล้ว | แผนรับเงินนับตามวันครบกำหนด');
  });
  it('the chart is called by the money the year has', () => {
    const chart = (ui: Partial<UIState>) => top(page(s(), ui), 'cf-chart-t'), small = 'เงินเข้านับตามวันที่รับเงิน | แผนรับเงินนับตามวันครบกำหนด';
    expect(chart({})).toBe(`เงินเข้าและแผนรับเงินรายเดือน | ปี 2569 ${small}`);
    expect(chart({ slYear: '2570' })).toBe(`แผนรับเงินรายเดือน | ปี 2570 ${small}`);
    expect(chart({ slYear: '2570', slCashMode: 'q' })).toBe(`แผนรับเงินรายไตรมาส | ปี 2570 ${small}`);
  });
  it('the check of a month or of the year says where its sums stand above it, and makes no one sum of the two', () => {
    const check = (ui: Partial<UIState>) => top(page(s(), ui), 'mc-t');
    expect(check({})).toBe('ตรวจรับเงิน | ธันวาคม 2569 2 รายการ | ยอดตรงกับ ธ.ค. ในกราฟ');
    expect(check({ slChkM: 'y' })).toBe('ตรวจรับเงิน | ทั้งปี 2569 2 รายการ | ยอดตรงกับการ์ดเงินเข้าและแผนรับเงินด้านบน');
  });
  it('its list of months: what has come in, what is a plan, what waits for its check', () => {
    const month = (slYear: string, i: number) => (page(s(), { slYear }), at.lists['เดือนที่ตรวจ'].options.find((o) => o.v === String(i))!.sub);
    expect(month('2569', 11)).toBe('เข้าแล้ว 50,000 | แผนรับเงิน 9,000 | รอตรวจ 1');
    expect(month('2570', 0)).toBe('แผนรับเงิน 50,000');
    expect(month('2570', 1)).toBe('ไม่มีเงินเข้า');
  });
  it('a month in the list of the year says how much of its sum has come in', () => {
    const of = (jobs: Record<string, Job>, slYear: string) => bands(page(tracker(jobs), { slYear, slChkM: 'y' }));
    expect(of({ a: HALF, b: due('2026-12-20', 9000) }, '2569')).toEqual(['ธันวาคม 2569 2 รายการ 59,000 รับแล้ว 50,000 | ยังไม่ได้รับ 9,000']);
    expect(of({ a: HALF }, '2570')).toEqual(['มกราคม 2570 1 รายการ 50,000 ยังไม่ได้รับ']);
    expect(of({ a: HALF }, '2569')).toEqual(['ธันวาคม 2569 1 รายการ 50,000']);
  });
  it('the list cut to the plan is called by its name', () => {
    expect(words(page(s(), { slCashShow: 'owed' }))).toContain('แสดงเฉพาะแผนรับเงิน | ทั้งปี 2569');
  });
  it('after the months of the year, what has no date: still owed, and apart from it what came in on a day nobody wrote down', () => {
    const N = () => tracker({ a: HALF, b: { p: { forecast: 8000 } }, c: { p: { forecast: 9000, actual: 5000 } } });
    const OWED = 'ยังไม่กำหนดวันรับ 2 งาน 12,000', CAME = 'รับแล้วแต่ไม่มีวันที่ 1 งาน 5,000', OUT = ' ไม่อยู่ในยอดปี';
    expect(bands(page(N(), { slChkM: 'y' }))).toEqual(['ธันวาคม 2569 1 รายการ 50,000', OWED + OUT, CAME + OUT]);
    expect(heads(page(N(), { slChkM: 'y' }, true), /<div class="cg-h">[\s\S]*?<\/div>/g)).toEqual(['ธันวาคม 2569 50,000 1 รายการ', 'ยังไม่กำหนดวันรับ 12,000 2 งาน | ไม่อยู่ในยอดปี', 'รับแล้วแต่ไม่มีวันที่ 5,000 1 งาน | ไม่อยู่ในยอดปี']);
    // the one or the other alone, called by its name
    expect([bands(page(N(), { slCashShow: 'undated' })), bands(page(N(), { slCashShow: 'noday' }))]).toEqual([[OWED + OUT], [CAME + OUT]]);
    expect(words(page(N(), { slCashShow: 'noday' }))).toContain('แสดงเฉพาะเงินที่รับแล้วแต่ไม่มีวันที่ | ทั้งปี 2569');
  });
});

describe('what waits for accounting in other months', () => {
  it('no month of it is cut at the end of a line, and no line of it starts with a bar', () => {
    const got = (day: string): Job => ({ p: { forecast: 1000 }, pays: { PAY1: { amt: 1000, due: day, rcv: day } } });
    const right = (slYear: string) => /<span class="mc-prog-r">[\s\S]*?(?=<\/div>)/.exec(page(tracker({ a: got('2026-11-08'), b: got('2026-12-08'), c: got('2026-12-09'), d: got('2026-10-08') }), { slYear, slChkM: slYear === '2570' ? 0 : 11 }))![0];
    const whole = (h: string) => [...h.matchAll(/<span class="mc-nw">([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(whole(right('2570'))).toEqual(['รอตรวจในเดือนอื่น 4 รายการ |', 'ต.ค. 2569 1 |', 'พ.ย. 2569 1 |', 'ธ.ค. 2569 2']);
    expect(whole(right('2569'))).toEqual(['รอตรวจในเดือนอื่น 2 รายการ |', 'ต.ค. 1 |', 'พ.ย. 1']);
    expect(words(right('2570'))).toContain('รอตรวจในเดือนอื่น 4 รายการ | ต.ค. 2569 1 | พ.ย. 2569 1 | ธ.ค. 2569 2 | ดูปี 2569');
  });
});

describe('the lists under the chart', () => {
  it('a tablet has the lines of a phone: at its width one table cuts its names and the other one is pushed out of the page', () => {
    const form = (h: string) => [/<table class="cg[ "]/.test(h) ? 'table' : /class="cg cg-ph"/.test(h) ? 'lines' : '', /<table class="cf-list mc-yt/.test(h) ? 'table' : /class="mc-yl"/.test(h) ? 'lines' : ''].join(' ');
    const s = tracker({ a: SOON });
    s.exp = { 'a/e1': { c: 'ค่าเดินทาง', amt: 900, d: '2026-12-10', paid: '2026-12-11', at: AT, by: 'ทดสอบ' } };
    for (const slChkSide of ['in', 'out'] as const) {
      expect([390, 820, 960, 961, 1080, 1081, 1440].map((wide) => `${wide} ${form(page(s, { slChkSide }, wide))}`)).toEqual(['390 lines lines', '820 lines lines', '960 lines lines', '961 lines table', '1080 lines table', '1081 table table', '1440 table table']);
    }
  });
});
