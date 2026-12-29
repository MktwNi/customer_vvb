/**
 * สรุปผู้บริหาร › ภาพรวมธุรกิจ as markup: the one page that took the Sales Tracker's Dashboard in (owner, Dec 2569: "อยากให้มี
 * แค่หน้าเดียว ... อะไรเหมือนกันก็รวมกัน"). A made-up team (Company A to P, no real names or amounts), its figures worked out by
 * hand from the fixture below; the counting itself is lib/bizOverview.test.ts's. No DOM here: the page is rendered with
 * react-dom/server, its buttons are reached through the element tree.
 */
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { BizPage, type BizPageProps } from './BizOverview';
import { BizView } from './BizView';
import { Sales } from './Sales';
import { Fold, QuarterStrip, payField } from '../components/DashCash';
import { bizOverview } from '../lib/bizOverview';
import { cashCardOf } from '../lib/cashUi';
import { cashYear, emptySales, jointCashLines, newDeal, type Deal, type PayLine, type SalesFilterIn, type SalesState } from '../lib/sales';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { workCardSub } from '../lib/workUi';
import type { CapId } from '../lib/caps';
import { markRec, STATUS_KEY } from '../lib/custStatus';
import type { ExecWeek } from '../lib/execSummary';
import type { Built, Company, LogEntry, Task } from '../lib/types';

/** What the app's page state is set to beside its start: there is no DOM here to pick it in. */
const at = vi.hoisted(() => ({ ui: {} as Partial<UIState> }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});

/** A rendered element; its props are read by the tests (any shape). */
type El<P = any> = ReactElement<P>;

const TODAY = '2026-12-08'; // in the fourth quarter of 2569
const YEAR = '2569';
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T05:00:00Z`));
});
afterEach(() => {
  at.ui = {};
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/**
 * The tracker of 2569. A is being sold (85,800). B is won, 43,680 of its 62,400 received on 1 Nov, the rest without a plan.
 * L is lost (30,000), N closed without a result. A joint quotation paid by Company P, 90,000 received on 20 Nov, for J1
 * (60,000 of it), J2 (the rest) and J3, which withdrew. So 7 jobs: 1 being sold, 1 under way, 2 done, 3 lost.
 */
function tracker(): SalesState {
  const s = emptySales();
  const deal = (id: string, p: Partial<Deal> & { client: string }, steps: Record<string, [string, string?]> = {}) => {
    s.deals[id] = newDeal({ id, year: YEAR, section: 'Partner', order: Object.keys(s.deals).length, ...p }, 'ทดสอบ', '2026-09-01T05:00:00.000Z');
    for (const [k, [d, n = '']] of Object.entries(steps)) s.steps[`${id}/${k}`] = { d, n };
  };
  const shut = { jobStatus: 'closed' as const, closedDate: '2026-11-25' };
  deal('dA', { client: 'Company A', gid: 101, service: ['VVB-CFO'], resp: 'คนที่หนึ่ง', source: ['Event'], forecast: 85800 }, { CONTACT: ['2026-11-01'], QUOTATION: ['2026-11-10'] });
  deal('dB', { client: 'Company B', gid: 102, service: ['VVB-CFO'], resp: 'คนที่หนึ่ง', source: ['TGO'], forecast: 62400, actual: 43680 }, { 'CLOSED DEAL': ['2026-10-25', 'YES'], PAY1: ['2026-11-01', 'รับชำระแล้ว'] });
  deal('dL', { client: 'Company L', service: ['CFP'], resp: 'คนที่สอง', source: ['Event'], forecast: 30000, ...shut }, { 'CLOSED DEAL': ['2026-11-02', 'NO'] });
  deal('dN', { client: 'Company N', service: ['CFP'], resp: 'คนที่สอง', ...shut }, { CONTACT: ['2026-11-02'] });
  deal('h', { client: 'Company P', service: ['VVB-CFP'], resp: 'คนที่หนึ่ง', forecast: 90000, actual: 90000, ...shut }, { QUOTATION: ['2026-10-01', 'QT-2569-001'], 'CLOSED DEAL': ['2026-10-20', 'YES'], PAY1: ['2026-11-20', 'รับชำระแล้ว'] });
  const at = '2026-10-01T03:00:00.000Z';
  s.jqt = { h: { title: 'CFP Company P', at, by: 'ทดสอบ' } };
  s.jqm = {};
  for (const [id, share, resp, res] of [['j1', 60000, 'คนที่หนึ่ง', 'YES'], ['j2', null, 'คนที่สอง', 'YES'], ['j3', null, 'คนที่สอง', 'NO']] as const) {
    deal(id, { client: `Company ${id.toUpperCase()}`, resp, source: ['Event'], ...shut }, { 'CLOSED DEAL': ['2026-10-20', res] });
    s.jqm[`h/${id}`] = { share, pct: null, at, by: 'ทดสอบ' };
  }
  return s;
}
const biz = (sales: SalesState, F: Omit<SalesFilterIn, 'year'> = {}) => bizOverview({ sales, projects: [], runs: [] }, TODAY, { ...F, year: YEAR });

/** The page's props for the made-up team, with the handlers as spies. */
function props(o: Partial<BizPageProps> = {}) {
  const spies = { onOpen: vi.fn(), onCompany: vi.fn(), onGoLine: vi.fn(), onPlan: vi.fn(), onFollow: vi.fn() };
  const p: BizPageProps = {
    o: biz(tracker()), today: TODAY, covers: 'ทุกบริการ ทั้งปี 2569', canMoney: true, hidden: [],
    worked: { n: 3, sub: 'ได้งานและปิดงานแล้ว' }, next: [], proved: null, ...spies, ...o,
  };
  return { p, spies };
}
/** The page as text markup: React's separators between adjacent text pieces removed. */
const html = (el: El) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
/** Its words alone, a space at every tag. */
const words = (page: string) => page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const page = (o: Partial<BizPageProps> = {}) => html(<BizPage {...props(o).p} />);

/** The value of a card of the KPI row, and of a cell of the steps or the quarters, by its words. */
const kpi = (h: string, label: string) => new RegExp(`<span class="kpi-l"><span class="bz-word"><svg[^>]*>(?:(?!</svg>).)*</svg>${label.replace(/[()]/g, '\\$&')}</span></span><span class="kpi-v[^"]*">(.*?)</span>(?:<span class="kpi-f">|</div>)`).exec(h)?.[1].replace(/<[^>]+>/g, '');
/** A section of the page by the id of its heading, in words ('' when the page has none). */
const sec = (h: string, id: string) => words(new RegExp(`<section [^>]*aria-labelledby="${id}">.*?</section>`).exec(h)?.[0] || '').trim();
const cell = (h: string, label: string) => new RegExp(`<span class="bz-st-l">${label}</span><b class="num[^"]*">(.*?)</b>`).exec(h)?.[1];
const n = (x: string | undefined) => +(x || '').replace(/[^\d]/g, '');

/** The parts with a state or an id of their own: they hold no button. */
const DRAWN = ['CoAvatar', 'Rhythm', 'Received'];
/** Every element of the page, its own small parts opened too (a part without state is a plain function of its props). */
function walk(node: unknown, visit: (el: El) => void): void {
  if (Array.isArray(node)) return node.forEach((x) => walk(x, visit));
  if (!isValidElement(node)) return;
  const el = node as El;
  if (typeof el.type === 'function' && DRAWN.includes(el.type.name)) return;
  if (typeof el.type === 'function') return walk((el.type as (p: unknown) => ReactNode)(el.props), visit);
  visit(el);
  for (const v of Object.values(el.props as Record<string, unknown>)) walk(v, visit);
}
const text = (node: ReactNode): string => (Array.isArray(node) ? node.map(text).join('') : isValidElement(node) ? text((node as El).props.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : '');
/** Press the button that says `label` (the one of a section, when several do). */
function press(root: ReactNode, label: string, section?: string) {
  let at = root;
  if (section) walk(root, (el) => el.type === 'section' && el.props['aria-labelledby'] === section && (at = el));
  const hits: El[] = [];
  walk(at, (el) => el.type === 'button' && text(el.props.children) === label && hits.push(el));
  expect(hits.length, `button "${label}"`).toBe(1);
  hits[0].props.onClick();
}

const co = (id: number, name: string) => ({ id, name, cfoSt: 'none', days: null, giDays: null, fl: {}, code: '', hay: name }) as unknown as Company;
/** A GccEngine holding the made-up tracker; `caps`: only these capabilities (left out: every one). */
function engine(caps?: CapId[], sales = tracker(), tasks: Task[] = []) {
  const e = new GccEngine();
  e.B = { byId: new Map([co(101, 'Company A'), co(102, 'Company B')].map((c) => [c.id, c])), alias: new Map() } as unknown as Built;
  e.sales = sales;
  e.crm = { stages: {}, notes: {}, tasks, watch: [], owners: {}, team: [], log: {} };
  e.store = memoryStore();
  e.can = (k: CapId) => !caps || caps.includes(k);
  return e;
}
const routed = (e: GccEngine) => html(<AppProvider engine={e}><BizView /></AppProvider>);

describe('one set of figures', () => {
  const h = () => routed(engine());

  it('says the same money received in the key figures, the ring, the lines, the steps, the people and the quarters', () => {
    // B's 43,680 and the joint quotation's 90,000, counted once
    expect(kpi(h(), 'รับเงินแล้ว (บาท)')).toBe('133,680');
    expect(sec(h(), 'bz-b-fc')).toContain('Actual รับแล้ว 133,680');
    const o = biz(tracker());
    expect([o.lines.reduce((a, l) => a + l.ac, 0), o.stages.reduce((a, g) => a + g.ac, 0), o.sales.people.reduce((a, p) => a + p.ac, 0)]).toEqual([133680, 133680, 133680]);
    expect(words(h())).toContain('ขั้นที่ 5 ชำระเงิน 3 รับแล้ว 133,680');
    expect([cell(h(), 'ไตรมาส 4'), cell(h(), 'ทั้งปี 2569')]).toEqual(['133,680', '133,680']);
    expect([cell(h(), 'ไตรมาส 1'), cell(h(), 'ไตรมาส 2'), cell(h(), 'ไตรมาส 3')]).toEqual(['—', '—', '—']);
  });

  it('counts each job in one state: the lines and the steps come to the total', () => {
    expect(kpi(h(), 'งานทั้งหมดปี 2569')).toBe('7งาน');
    expect(words(h())).toContain('เสนอขาย 1 | กำลังทำ 1 | เสร็จแล้ว 2 Waiting 0 | ไม่ได้งาน 3');
    const steps = ['ติดต่อประสานงาน', 'ส่งใบเสนอราคา', 'ติดตามผล', 'ได้งาน รอชำระเงิน', 'ชำระเงิน', 'Waiting', 'ไม่ได้งาน'].map((l) => n(cell(h(), l)));
    expect(steps).toEqual([0, 1, 0, 0, 3, 0, 3]);
    // the payer of a joint quotation is not a job: its companies are
    expect(words(h())).toMatch(/งานทวนสอบ \(VVB\) 5 เคส เสนอขาย 1 กำลังทำ 1 เสร็จแล้ว 2 Waiting 0 ไม่ได้งาน 1/);
    expect(words(h())).toMatch(/งานที่ปรึกษา 2 งาน เสนอขาย 0 กำลังทำ 0 เสร็จแล้ว 0 Waiting 0 ไม่ได้งาน 2/);
  });

  it('says in words what a percentage is of, and how a lost job ended', () => {
    // won: B, J1, J2; lost: L, J3. N was closed without a result: lost, but in no win rate
    expect(kpi(h(), 'ปิดการขายได้')).toBe('3งาน');
    expect(sec(h(), 'bz-b-res')).toContain('60% Win rate ปิดได้ 3 จาก 5 งานที่รู้ผล ไม่รวม 1 งานที่ปิดโดยไม่ระบุผล ปิดได้ 3 ไม่ได้งาน 3 เสนอขาย 1 Waiting 0');
    // A's, B's and the joint quotation's Forecast; what a lost job was worth is not waited for
    expect(sec(h(), 'bz-b-fc')).toBe('รับเงินแล้วเทียบ Forecast 56% ของ Forecast Actual รับแล้ว 133,680 Forecast 238,200');
    expect(words(h())).toContain('ไม่ไปต่อ ไม่ได้งาน 3 ปิดโดยไม่ระบุผล 1');
  });

  it('a customer Waiting stands apart everywhere: its own figure, its own Forecast, in no total', () => {
    const wait = (day: string) => {
      const s = tracker();
      s.steps[`dA/${STATUS_KEY}`] = markRec({ st: 'wait', day, why: 'รองบปีหน้า' });
      return routed(engine(undefined, s));
    };
    const x = wait('2027-01-05'), w = words(x);
    expect(w).toContain('เสนอขาย 0 | กำลังทำ 1 | เสร็จแล้ว 2 Waiting 1 | ไม่ได้งาน 3');
    expect(w).toMatch(/งานทวนสอบ \(VVB\) 5 เคส เสนอขาย 0 กำลังทำ 1 เสร็จแล้ว 2 Waiting 1 ไม่ได้งาน 1/);
    expect(w).toContain('แยกไว้ Waiting 1 Forecast 85,800 ไม่ไปต่อ ไม่ได้งาน 3');
    expect(sec(x, 'bz-b-res')).toContain('ปิดได้ 3 ไม่ได้งาน 3 เสนอขาย 0 Waiting 1');
    // the ring's Forecast without its 85,800 (238,200 with it)
    expect(sec(x, 'bz-b-fc')).toContain('Forecast 152,400');
    expect(w).toContain('| Forecast ไม่รวม Waiting และงานที่ไม่ได้');
    // silent until its day (only B is to be called: 37 days), then said in its own words
    expect(kpi(x, 'ค้างติดตาม')).toBe('1งาน');
    expect(w).not.toContain('ถึงวันติดต่อ');
    const due = wait(TODAY);
    expect(kpi(due, 'ค้างติดตาม')).toBe('2งาน');
    expect(words(due)).toContain('ไม่ได้ติดต่อเกิน 14 วัน 1 งาน ถึงวันติดต่อ 1 งาน');
    expect(sec(due, 'bz-f-h')).toContain('Company A ถึงวันติดต่อ');
  });

  it('writes nothing and calls no network', () => {
    const net = vi.fn();
    vi.stubGlobal('fetch', net);
    const e = engine(), before = structuredClone({ crm: e.crm, sales: e.sales });
    routed(e);
    expect(net).not.toHaveBeenCalled();
    expect(structuredClone({ crm: e.crm, sales: e.sales })).toEqual(before);
  });
});

describe('what an account may see', () => {
  it('without ดูยอดเงิน: no amount, no money row and no การรับเงิน filter; the companies worked for instead', () => {
    const h = routed(engine(['view.sales', 'cs.view', 'ev.view', 'view.cash', 'view.exp', 'view.comm']));
    for (const w of ['Forecast', 'Actual', 'บาท', 'เงินเข้ารายไตรมาส', 'ค่าคอมมิชชั่น', 'ค่าใช้จ่าย', 'การรับเงิน', '133,680', '43,680', '85,800']) expect(h, w).not.toContain(w);
    // J1 and J2, won and closed; B's job is still open
    expect(kpi(h, 'ทำงานให้แล้ว')).toBe('2บริษัท');
    expect(h.match(/ทำงานให้แล้ว/g)).toHaveLength(1);
    expect(sec(h, 'bz-b-top')).toBe('ผู้ปิดการขายได้มากที่สุด ค คนที่หนึ่ง จากทั้งหมด 3 งาน ปิดการขายได้ 2 งาน คนที่สอง 1 งาน จากทั้งหมด 4 งาน');
    expect(sec(h, 'bz-b-res')).toMatch(/Company J1 20 ต.ค. \| VVB-CFP \| คนที่หนึ่ง/);
    expect(h).not.toContain('bz-b-fc');
  });

  it('without ดูยอดเงิน shows no money, even handed some', () => {
    const h = page({
      canMoney: false, worked: null, owed: { amt: 555, late: 444 }, proved: { fc: 333, ac: 222 }, money: <p>เงินเข้ารายไตรมาส 111</p>,
      paid: { label: 'รับเงินแล้วไตรมาส 4', amt: 777, n: 1, deals: 1, when: 'ต.ค. – ธ.ค. 2569', bad: false },
      // (how far a job has come is its steps, not money: 1 of 3 is a line of --p:0.333)
    }).replace(/ style="--p:[\d.]+"/g, '');
    for (const w of ['บาท', 'Forecast', 'Actual', 'รับเงินแล้ว', 'รวมทุกงวด', '111', '222', '333', '444', '555', '777', '133,680']) expect(h, w).not.toContain(w);
    // one figure less, not an empty card
    expect(h.match(/class="kpi-l"/g)).toHaveLength(3);
  });

  it('without ดูยอดเงิน the people and those who refer stand by their jobs, not in the order their money would give away', () => {
    const s = emptySales();
    [['ข', 100, 'YES'], ['ก', 9000, 'YES'], ['ค', 50000, 'รอผล']].forEach(([resp, forecast, r], i) => {
      s.deals['p' + i] = newDeal({ id: 'p' + i, year: YEAR, order: i, client: `Company P${i}`, resp: `คน ${resp}`, referral: `ผู้แนะนำ ${resp}`, forecast: forecast as number }, 'ทดสอบ', '2026-12-01T05:00:00.000Z');
      s.steps[`p${i}/CLOSED DEAL`] = { d: '2026-12-01', n: r as string };
    });
    const names = (h: string, what: string) => [...words(h).matchAll(new RegExp(`${what} ([กขค])(?= )`, 'g'))].map((m) => m[1]).join('');
    const no = page({ o: biz(s), canMoney: false }), yes = page({ o: biz(s) });
    expect([names(sec(no, 'bz-b-top') + ' ', 'คน'), names(sec(no, 'bz-s-h'), 'ผู้แนะนำ')]).toEqual(['กขค', 'กขค']);
    expect([names(sec(yes, 'bz-b-top') + ' ', 'คน'), names(sec(yes, 'bz-s-h'), 'ผู้แนะนำ')]).toEqual(['คกข', 'คกข']);
  });

  it('opens the commission row to ดูค่าคอมมิชชั่น and the expenses row to ดูค่าใช้จ่าย, both closed at first', () => {
    const base: CapId[] = ['view.sales', 'view.money', 'cs.view', 'ev.view'];
    const rows = (caps: CapId[]) => {
      const h = routed(engine([...base, ...caps]));
      expect(h).not.toContain('bz-fold-b');
      expect(h).not.toMatch(/VAT/); // (owner, 29 Dec 2569: money in is typed after the tax withheld)
      return [...h.matchAll(/<button type="button" class="bz-fold-h hv" aria-expanded="false"[^>]*><span class="bz-fold-t"><span[^>]*>(.*?)<\/span>/g)].map((m) => m[1]);
    };
    expect(rows([])).toEqual([]);
    expect(rows(['view.comm'])).toEqual(['ค่าคอมมิชชั่นและสัดส่วนรายได้']);
    expect(rows(['view.exp'])).toEqual(['ค่าใช้จ่ายและคงเหลือ']);
    expect(rows(['view.comm', 'view.exp'])).toEqual(['ค่าคอมมิชชั่นและสัดส่วนรายได้', 'ค่าใช้จ่ายและคงเหลือ']);
  });

  it('says what it left out for an account that may not see งานที่ปรึกษา or คอร์สอบรม', () => {
    expect(words(routed(engine(['view.sales'])))).toContain('นับจาก Sales Tracker แต่ละงานนับครั้งเดียว | บัญชีนี้ยังไม่มีสิทธิ์ดูงานที่ปรึกษาและคอร์สอบรม จึงไม่ได้นับ');
    expect(words(routed(engine(['view.sales', 'cs.view'])))).toContain('นับจาก Sales Tracker และงานที่ปรึกษา แต่ละงานนับครั้งเดียว | บัญชีนี้ยังไม่มีสิทธิ์ดูคอร์สอบรม จึงไม่ได้นับ');
    expect(words(routed(engine()))).toContain('นับจาก Sales Tracker งานที่ปรึกษา และคอร์สอบรม แต่ละงานนับครั้งเดียว ใบเสนอราคาร่วม');
    expect(routed(engine())).not.toContain('ยังไม่มีสิทธิ์');
  });

  it('offers to set a payment plan, and Cashflow, to those who may', () => {
    const all = routed(engine());
    expect(words(all)).toContain('ยังไม่กำหนดวันรับ 18,720 บาท Company B ได้งานแล้วแต่ยังไม่ตั้งแผนชำระ ตั้งแผนชำระ');
    expect(all).toContain('ดูรายงวดใน Cashflow');
    const read = routed(engine(['view.sales', 'view.money']));
    expect(words(read)).toContain('ยังไม่กำหนดวันรับ 18,720 บาท');
    expect(read).not.toContain('>ตั้งแผนชำระ</button>');
    expect(read).not.toContain('ดูรายงวดใน Cashflow');
  });
});

describe('with a filter', () => {
  it('names it: the jobs of the tracker that pass, a line without any, and what the figures cover', () => {
    const h = page({ o: biz(tracker(), { resp: { v: ['คนที่สอง'] } }), covers: 'งานใน Sales Tracker ตามตัวกรอง ทั้งปี 2569' });
    // L, N, J2 (30,000 of the joint quotation) and J3
    expect(kpi(h, 'งานตามตัวกรอง')).toBe('4งาน');
    expect(kpi(h, 'รับเงินแล้ว (บาท)')).toBe('30,000');
    expect(sec(h, 'bz-b-top')).toBe('ผู้รับผิดชอบ ค คนที่สอง ปิดได้ 1 จาก 4 งาน รับเงินแล้ว 30,000 บาท');
    expect(h).toContain('ไม่มีงานตามตัวกรอง');
    expect(words(h)).toContain('ใช้ตัวกรองอยู่ จึงนับเฉพาะงานใน Sales Tracker ที่ตรงตัวกรอง');
    expect(page()).not.toContain('ตามตัวกรอง');
    expect(words(page())).toContain('ใบเสนอราคาร่วมนับเงินครั้งเดียวแล้วแบ่งให้แต่ละบริษัท');
  });

  it('การรับเงิน puts that money in the money card, a late one in red', () => {
    const late = page({ paid: { label: 'เลยกำหนด', amt: 12500, n: 2, deals: 1, when: 'ทั้งปี 2569', bad: true } });
    expect(kpi(late, 'เลยกำหนด (บาท)')).toBe('12,500');
    expect(late).toContain('<span class="bz-bad">12,500</span>');
    expect(words(late)).toContain('2 งวด จาก 1 งาน ทั้งปี 2569');
    // the other amounts are not of those installments alone: said, a period picked or not
    expect(words(late)).toContain('ยอดเงินในการ์ดบริการ ขั้นตอน ที่มาของลูกค้า และงานที่ปิดได้ล่าสุด เป็นยอดรวมทุกงวดของแต่ละงาน ไม่ใช่เฉพาะงวดที่ตรงตัวกรอง');
    expect(late).not.toContain('รับเงินแล้ว (บาท)');
    const none = page({ paid: { label: 'เลยกำหนด', amt: 0, n: 0, deals: 0, when: 'ทั้งปี 2569', bad: true } });
    expect(kpi(none, 'เลยกำหนด (บาท)')).toBe('—');
    expect(words(none)).toContain('ไม่มีงวดในช่วงนี้ ทั้งปี 2569');
    // the companies worked for do not follow การรับเงิน: not said beside jobs that do
    expect(page({ worked: null })).not.toContain('ทำงานให้แล้ว');
  });

  it('in a period the money card is what came in in it, the quarter strip\'s own figure', () => {
    const s = tracker(), lines = jointCashLines(s, Object.values(s.deals), TODAY, true);
    const q4 = { from: '2026-10-01', to: '2026-12-31' }, q3 = { from: '2026-07-01', to: '2026-09-30' };
    // B's payment and the joint quotation's one payment
    expect(cashCardOf(lines, '', q4, true, 3)).toEqual({ label: 'รับเงินแล้วไตรมาส 4', amt: cashYear(lines, YEAR).quarters[3].got, n: 2, deals: 2, when: 'ต.ค. – ธ.ค. 2569', bad: false });
    expect(cashCardOf(lines, '', q3, true, 2)).toMatchObject({ label: 'รับเงินแล้วไตรมาส 3', amt: 0, n: 0 });
    expect(cashCardOf(lines, '', { from: '2026-11-01', to: '2026-11-15' }, true, -1)).toMatchObject({ label: 'รับเงินแล้วในช่วงนี้', amt: 43680, n: 1, deals: 1 });
    // การรับเงิน in use says its own word; neither: the card is what the jobs received in all
    expect(cashCardOf(lines, 'late', q4, true, 3)).toMatchObject({ label: 'เลยกำหนด', amt: 0, bad: true });
    expect(cashCardOf(lines, '', q4, false, -1)).toBeNull();
    const h = page({ paid: cashCardOf(lines, '', q4, true, 3) });
    expect(kpi(h, 'รับเงินแล้วไตรมาส 4 (บาท)')).toBe('133,680');
    expect(h).toContain('ไม่ใช่เฉพาะงวดที่ตรงตัวกรอง');
    expect(page()).not.toContain('ไม่ใช่เฉพาะงวดที่ตรงตัวกรอง');
    // the boxes hold the jobs' whole money: beside the card of the period they say so
    expect(sec(h, 'bz-b-top')).toContain('รับเงินแล้วรวมทุกงวด 103,680 บาท');
    expect(sec(h, 'bz-b-fc')).toContain('Actual รวมทุกงวด 133,680');
    expect([sec(page(), 'bz-b-top'), sec(page(), 'bz-b-fc')].join()).not.toContain('รวมทุกงวด');
  });

  it('in a period, the companies worked for are those whose job closed in it, and it says so', () => {
    expect(words(page())).toContain('ทำงานให้แล้ว 3 บริษัท ได้งานและปิดงานแล้ว');
    const h = page({ worked: { n: 1, sub: workCardSub(4, true) } });
    expect(words(h)).toContain('ทำงานให้แล้ว 1 บริษัท ได้งานและปิดในไตรมาส 4 | ไม่นับซ้ำ');
    // on a phone the line breaks between words, never inside "ไตรมาส 4" or "ไม่นับซ้ำ", and leaves no bar behind
    expect(h).toContain('ปิดในไตรมาส\u00a04</span></span><span><i aria-hidden="true">|</i><span class="bz-ph">ไม่นับซ้ำ</span>');
  });
});

describe('the names and the links open what they say', () => {
  const next = [{ id: 't1', gid: 108, name: 'Company Q', kind: 'โทร', day: TODAY, time: '10:00' }];
  const make = (o: Partial<BizPageProps> = {}) => {
    const { p, spies } = props({ next, ...o });
    return { root: BizPage(p), spies };
  };

  it('a job by its name, wherever it is listed', () => {
    const { root, spies } = make();
    press(root, 'Company B', 'bz-l-verify'); // under way
    press(root, 'Company J1', 'bz-b-res'); // the latest wins
    press(root, 'Company A', 'bz-f-h'); // to follow up
    expect(spies.onOpen.mock.calls.map(([a]) => a)).toEqual([{ kind: 'deal', id: 'dB' }, { kind: 'deal', id: 'j1' }, { kind: 'deal', id: 'dA' }]);
  });

  it('the next appointment opens its company, today said in words, and the link the plan', () => {
    const { root, spies } = make();
    expect(sec(html(<>{root}</>), 'bz-n-h')).toBe('นัดถัดไป เปิดแผนติดต่อ Company Q วันนี้ โทร | 10:00');
    press(root, 'Company Q', 'bz-n-h');
    press(root, 'เปิดแผนติดต่อ');
    expect(spies.onCompany.mock.calls).toEqual([[108]]);
    expect(spies.onPlan).toHaveBeenCalledTimes(1);
    expect(words(page())).toContain('นัดถัดไป เปิดแผนติดต่อ ยังไม่มีนัด');
  });

  it('a job under way says how far it is, to a screen reader too; a run\'s seats are in its words already', () => {
    const bars = (h: string, id: string) => [...new RegExp(`<section [^>]*aria-labelledby="${id}">.*?</section>`).exec(h)![0].matchAll(/<span class="pg"([^>]*)><i style="--p:([\d.]+)"/g)].map((m) => [m[1].trim(), String(Math.round(+m[2] * 100))]);
    const o = biz(tracker()), run = { ...o.active[0], key: 'r:1', line: 'train' as const, name: 'รุ่นที่ 1', sub: 'สมัคร 12 จาก 40 ที่นั่ง', pct: 0.3, open: { kind: 'run' as const, id: '1' } };
    const h = page({ o: { ...o, active: [...o.active, run] } });
    const [[aria, w]] = bars(h, 'bz-l-verify');
    expect(aria).toBe(`role="img" aria-label="ความคืบหน้า ${w}%"`);
    expect(bars(h, 'bz-l-train')).toEqual([['aria-hidden="true"', '30']]);
  });

  it('each line its own system: VVB is a site of its own, บริการอื่น the Sales Tracker', () => {
    const s = tracker();
    s.deals.dA.service = [];
    const { root, spies } = make({ o: biz(s) });
    press(root, 'เปิดงานที่ปรึกษา');
    press(root, 'เปิดคอร์สอบรม');
    press(root, 'เปิด Sales Tracker', 'bz-l-other');
    expect(spies.onGoLine.mock.calls).toEqual([['consult'], ['train'], ['other']]);
    expect(html(<>{root}</>)).toMatch(/<a class="lnk" href="https:[^"]+" target="_blank" rel="noopener noreferrer">เปิดระบบงาน VVB<\/a>/);
  });

  it('what to follow up: five rows, then the Sales Tracker, on the overdue ones when more than five are', () => {
    // A (last contacted on 10 Nov) and B (on 1 Nov) are overdue; five jobs more, called yesterday (not) or in November (overdue)
    const more = (day: string) => {
      const s = tracker();
      for (let i = 1; i <= 5; i++) {
        s.deals['x' + i] = newDeal({ id: 'x' + i, year: YEAR, section: 'Partner', order: 60 + i, client: `Company X${i}` }, 'ทดสอบ', `${day}T05:00:00.000Z`);
        s.steps[`x${i}/CONTACT`] = { d: day, n: '' };
      }
      return biz(s);
    };
    const now = make({ o: more('2026-12-07') });
    expect(words(html(<>{now.root}</>))).toContain('ต้องติดตาม ค้าง 2 จาก 7 งาน');
    press(now.root, 'ดูงานทั้งหมดใน Sales Tracker');
    const old = make({ o: more('2026-11-05') });
    expect(words(html(<>{old.root}</>))).toContain('ต้องติดตาม ค้าง 7 จาก 7 งาน');
    press(old.root, 'ดูงานที่ค้างทั้งหมดใน Sales Tracker');
    expect([now.spies.onFollow.mock.calls, old.spies.onFollow.mock.calls]).toEqual([[[false]], [[true]]]);
    expect(page()).not.toContain('ทั้งหมดใน Sales Tracker');
  });
});

describe('the boxes of the old Dashboard', () => {
  const week = (from: string, to: string, count: number): ExecWeek => ({ from, to, unit: 'week', future: false, count });
  const weeks = (...c: number[]) => ['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'].map((d, i) => week(d, d, c[i]));
  /** The page of these jobs alone, all of the year's. */
  const jobs = (...l: Partial<Deal>[]) => {
    const s = emptySales();
    l.forEach((d, i) => {
      s.deals['p' + i] = newDeal({ id: 'p' + i, year: YEAR, section: 'Partner', order: i, client: `Company P${i}`, ...d }, 'ทดสอบ', '2026-12-01T05:00:00.000Z');
      if (d.actual || d.forecast) s.steps[`p${i}/CLOSED DEAL`] = { d: '2026-12-01', n: 'YES' };
    });
    return page({ o: biz(s) });
  };

  it('stand under the key figures, above the lines of business', () => {
    const ids = [...page({ contacts: weeks(1, 2, 3, 4) }).matchAll(/aria-labelledby="(bz-[a-z]+-[a-z]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(['bz-b-top', 'bz-b-ct', 'bz-b-fc', 'bz-b-res', 'bz-l-verify', 'bz-l-consult', 'bz-l-train', 'bz-st-h', 'bz-s-h', 'bz-f-h', 'bz-n-h']);
  });

  it('who sells the most: the money, the jobs won in words, and those who follow', () => {
    expect(sec(page(), 'bz-b-top')).toBe('ผู้ทำยอดสูงสุด ค คนที่หนึ่ง ปิดได้ 2 จาก 3 งาน รับเงินแล้ว 103,680 บาท คนที่สอง 30,000 ปิดได้ 1 จาก 4 งาน');
    // one name is no contest; nothing received yet: the Forecast, said to be one; nothing at all: a dash, no unit
    expect(sec(jobs({ resp: 'คนที่หนึ่ง', forecast: 5000 }), 'bz-b-top')).toBe('ผู้รับผิดชอบ ค คนที่หนึ่ง ปิดได้ 1 จาก 1 งาน ยังไม่มีเงินเข้า Forecast 5,000 บาท');
    expect(sec(jobs({ resp: 'คนที่หนึ่ง' }), 'bz-b-top')).toBe('ผู้รับผิดชอบ ค คนที่หนึ่ง ปิดได้ 0 จาก 1 งาน รับเงินแล้ว —');
    // a job nobody is named on is no one's: listed, never the first; without a name at all, how to get one
    expect(sec(jobs({ actual: 9000 }, { resp: 'คนที่หนึ่ง', actual: 100 }), 'bz-b-top')).toMatch(/^ผู้รับผิดชอบ ค คนที่หนึ่ง .* ยังไม่ระบุ 9,000 ปิดได้ 1 จาก 1 งาน$/);
    expect(sec(jobs({ actual: 9000 }), 'bz-b-top')).toMatch(/^ผู้รับผิดชอบ ใส่ชื่อผู้รับผิดชอบในตาราง/);
  });

  it('names three who follow, or two and how many more; the jobs without a name are not one more', () => {
    const team = (n: number, ...more: Partial<Deal>[]) => sec(jobs(...Array.from({ length: n }, (_, i) => ({ resp: `คนที่ ${i + 1}`, actual: 9000 - i })), ...more), 'bz-b-top');
    expect(team(4)).toMatch(/คนที่ 2 8,999 .* คนที่ 4 8,997 ปิดได้ 1 จาก 1 งาน$/);
    expect(team(5)).toMatch(/คนที่ 3 8,998 ปิดได้ 1 จาก 1 งาน และอีก 2 คน$/);
    expect(team(4, {}, { actual: 70 })).toMatch(/คนที่ 3 8,998 ปิดได้ 1 จาก 1 งาน และอีก 1 คน \| ยังไม่ระบุชื่อ 2 งาน$/);
  });

  it('who sells the most is told by one measure: while nobody received anything, everyone\'s Forecast', () => {
    const fc = sec(jobs({ resp: 'คนที่หนึ่ง', forecast: 5000 }, { resp: 'คนที่สอง', forecast: 3000 }), 'bz-b-top');
    expect(fc).toMatch(/ยังไม่มีเงินเข้า Forecast 5,000 บาท คนที่สอง 3,000 ปิดได้ 1 จาก 1 งาน$/);
    // one of them received: the money is what counts, the other has none yet
    const ac = sec(jobs({ resp: 'คนที่หนึ่ง', forecast: 5000 }, { resp: 'คนที่สอง', forecast: 3000, actual: 100 }), 'bz-b-top');
    expect(ac).toMatch(/คนที่สอง ปิดได้ 1 จาก 1 งาน รับเงินแล้ว 100 บาท คนที่หนึ่ง — ปิดได้ 1 จาก 1 งาน$/);
  });

  it('who sells the most: a page without a job says so, it does not ask for a name', () => {
    expect(sec(page({ o: biz(emptySales()) }), 'bz-b-top')).toBe('ผู้รับผิดชอบ ยังไม่มีงานขายในปี 2569');
    expect(sec(page({ o: biz(tracker(), { resp: { v: ['ไม่มีใคร'] } }) }), 'bz-b-top')).toBe('ผู้รับผิดชอบ ไม่มีงานตามตัวกรอง');
  });

  it('the contacts by week: this one in words, the week before beside it; weeks with none are said, not drawn', () => {
    const h = page({ contacts: weeks(4, 0, 12, 3) });
    expect(sec(h, 'bz-b-ct')).toContain('การติดต่อรายสัปดาห์ 3 ครั้งในสัปดาห์นี้ สัปดาห์ก่อน 12 ครั้ง นับจันทร์ถึงอาทิตย์ 4');
    expect(h).toContain('ex-ln');
    const none = page({ contacts: weeks(0, 0, 0, 0) });
    expect(sec(none, 'bz-b-ct')).toBe('การติดต่อรายสัปดาห์ 0 ครั้งในสัปดาห์นี้ ไม่มีการติดต่อใน 4 สัปดาห์ล่าสุด');
    expect(none).not.toContain('ex-ln');
    expect(page()).not.toContain('bz-b-ct');
  });

  it('the ring is closed, and says 100%, only when all of the Forecast came in', () => {
    const ring = (ac: number, fc: number) => {
      const h = page({ o: { ...biz(tracker()), total: { ...biz(tracker()).total, ac, fc } } });
      return [/เทียบ Forecast (.+?) (?:ของ|ยังไม่มี) Forecast/.exec(sec(h, 'bz-b-fc'))?.[1], n(/stroke-dasharray="(\d+)/.exec(h)?.[1])];
    };
    expect(ring(99999, 100000)).toEqual(['เกิน 99%', 356]);
    expect(ring(100000, 100000)).toEqual(['100%', 376]);
    expect(ring(100200, 100000)).toEqual(['เกิน 100%', 376]);
    expect(ring(250000, 20000)).toEqual(['1,250%', 376]);
    expect(ring(20, 100000)).toEqual(['ไม่ถึง 1%', 0]);
    expect(ring(0, 5000)).toEqual(['0%', 0]);
    expect(ring(0, 0)).toEqual(['—', 0]);
    // read as the page writes them, in whole baht: 1,000 of 1,000 is all of it
    expect(ring(999.75, 1000)).toEqual(['100%', 376]);
  });

  it('the latest wins: the day, the service, what came in (or the Forecast, said to be one)', () => {
    expect(sec(page(), 'bz-b-res')).toMatch(/ปิดการขายได้ล่าสุด และเงินที่รับแล้ว CB Company B 25 ต.ค. \| VVB-CFO \| 43,680 CJ Company J1 20 ต.ค. \| VVB-CFP \| 60,000 CJ Company J2 20 ต.ค. \| VVB-CFP \| 30,000$/);
    expect(sec(jobs({ forecast: 5000 }), 'bz-b-res')).toMatch(/1 ธ.ค. \| ไม่ระบุบริการ \| Forecast 5,000$/);
    expect(sec(jobs({}), 'bz-b-res')).toBe('ผลการขาย — Win rate ยังไม่มีงานที่รู้ผล ปิดได้ 0 ไม่ได้งาน 0 เสนอขาย 1 Waiting 0 ปิดการขายได้ล่าสุด ยังไม่มีงานที่ปิดได้');
  });

  it('the contacts are of now: with the team\'s own, and gone from the page of another year', () => {
    const log = (day: string): LogEntry => ({ at: day, by: 'ทดสอบ', type: 'call' });
    const e = engine();
    e.crm.log = { 101: [log('2026-12-07T03:00:00.000Z'), log('2026-12-03T03:00:00.000Z')], 102: [log('2026-12-03T04:00:00.000Z')] };
    expect(sec(routed(e), 'bz-b-ct')).toContain('1 ครั้งในสัปดาห์นี้ สัปดาห์ก่อน 2 ครั้ง');
    at.ui = { slYear: '2568' };
    expect(sec(routed(e), 'bz-b-res')).toContain('ผลการขาย');
    expect(routed(e)).not.toContain('bz-b-ct');
  });
});

describe('the money by quarter', () => {
  const pay = (p: Partial<PayLine>): PayLine => ({ amt: null, pct: null, due: '', rel: null, how: 'transfer', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: '', by: '', ...p });
  /** B with a plan: 20,000 late since 30 Nov, 22,400 due in the first quarter of 2570. */
  const planned = () => {
    const s = tracker();
    s.deals.dB.actual = 20000;
    s.pays = { 'dB/PAY1': pay({ amt: 20000, due: '2026-11-01', rcv: '2026-11-01', got: 20000 }), 'dB/PAY2': pay({ amt: 20000, due: '2026-11-30' }), 'dB/PAY3': pay({ amt: 22400, due: '2027-01-31' }) };
    return s;
  };
  const strip = (s: SalesState, o: Partial<Parameters<typeof QuarterStrip>[0]> = {}) => {
    const Y = cashYear(jointCashLines(s, Object.values(s.deals), TODAY, true), YEAR);
    return html(<QuarterStrip Y={Y} year={YEAR} now={3} pick={-1} onPlan={() => {}} canPlan {...o} />);
  };

  it('a quarter: what came in, what is planned to come in it (with a due date: not all of ค้างรับ), and the late part in red', () => {
    const h = strip(planned());
    expect(cell(h, 'ไตรมาส 4')).toBe('110,000');
    expect(words(h)).toContain('ไตรมาส 4 110,000 แผนรับเงิน 20,000 เลยกำหนด 20,000');
    expect(h).toContain('<span class="num t-sec t-bad">เลยกำหนด 20,000</span>');
    // the installment of 2570 is not in this year's
    expect(words(h)).toContain('ทั้งปี 2569 110,000 แผนรับเงิน 20,000');
    expect(h).not.toContain('ยังไม่กำหนดวันรับ');
  });

  it('the money without a date: what is still owed, and apart from it what came in on a day nobody wrote down', () => {
    // B still owes 18,720 without a plan; all of Z's 5,000 came in, on no day
    const s = tracker(), z = { p: newDeal({ id: 'dZ', client: 'Company Z', year: YEAR, forecast: 5000, actual: 5000 }, 'ทดสอบ', '2026-09-01T05:00:00.000Z'), step: { d: '2026-11-01', n: 'YES' } };
    s.deals.dZ = z.p;
    s.steps['dZ/CLOSED DEAL'] = z.step;
    expect(words(strip(s))).toContain('ยังไม่กำหนดวันรับ 18,720 บาท Company B ได้งานแล้วแต่ยังไม่ตั้งแผนชำระ ตั้งแผนชำระ รับแล้วแต่ไม่มีวันที่ 5,000 บาท');
    const p = planned();
    p.deals.dZ = z.p;
    p.steps['dZ/CLOSED DEAL'] = z.step;
    expect(words(strip(p))).toContain('รับแล้วแต่ไม่มีวันที่ 5,000 บาท');
    expect(words(strip(p))).not.toMatch(/ยังไม่กำหนดวันรับ|ตั้งแผนชำระ/);
  });

  it('การรับเงิน says what is in no period: the money without a date, each by what it is', () => {
    const note = (und: Partial<Parameters<typeof payField>[3]>) => payField([], { from: '2026-01-01', to: '2026-12-31' }, 'ทั้งปี 2569', { amt: 0, deals: 0, noDay: 0, ...und }, () => 0).note;
    expect(note({})).toBeUndefined();
    expect(note({ amt: 18720, deals: 1 })).toBe('ยังไม่กำหนดวันรับ 18,720 บาท (1 งาน) แยกไว้ ไม่นับในช่วงใด');
    expect(note({ amt: 18720, deals: 1, noDay: 5000 })).toBe('ยังไม่กำหนดวันรับ 18,720 บาท (1 งาน) | รับแล้วแต่ไม่มีวันที่ 5,000 บาท แยกไว้ ไม่นับในช่วงใด');
  });

  it('names the quarter we are in, or the one picked in ช่วงเวลา', () => {
    expect(words(strip(planned()))).toMatch(/\(ตอนนี้\) ไตรมาส 4/);
    const h = words(strip(planned(), { pick: 1 }));
    expect(h).toMatch(/\(ช่วงที่เลือก\) ไตรมาส 2/);
    expect(h).not.toContain('ตอนนี้');
    expect(words(strip(planned(), { now: -1 }))).not.toContain('ตอนนี้');
  });

  it('a row that opens shows its title and figure only, until it is opened', () => {
    const h = html(<Fold title="หัวข้อ" sub="คำอธิบาย" label="บาท ทั้งปี 2569" value="1,000"><p>รายละเอียด</p></Fold>);
    expect(words(h)).toContain('หัวข้อ คำอธิบาย 1,000 บาท ทั้งปี 2569');
    expect(h).toContain('aria-expanded="false"');
    expect(h).not.toContain('รายละเอียด');
    // (closed, there is nothing yet for the button to point at)
    expect(h).not.toContain('aria-controls');
  });

  it('says by which day each figure is counted: received by the day it came in, planned by the day it is due', () => {
    expect(words(strip(planned()))).toContain('บาท เงินเข้านับตามวันที่รับ แผนรับเงินตามวันครบกำหนด รวมงวดในปีนี้ของงานปีอื่น');
  });
});

describe('the Sales Tracker', () => {
  it('has no Dashboard tab any more: five tabs, the table first', () => {
    const h = html(<AppProvider engine={engine()}><Sales /></AppProvider>);
    const tabs = [...h.matchAll(/<button role="tab" aria-selected="(true|false)"[^>]*>(.*?)<\/button>/g)].map((m) => [m[1], words(m[2]).trim()]);
    expect(tabs.map(([, t]) => t.replace(/\s*\d+$/, ''))).toEqual(['ตาราง ติดตาม', 'Waiting', 'Cashflow', 'ปิดงาน', 'ประวัติ การแก้ไข']);
    expect(tabs[0][0]).toBe('true');
    expect(h).not.toContain('Dashboard');
  });
});
