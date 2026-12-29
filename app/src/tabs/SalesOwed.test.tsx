/**
 * What is still owed is one sum wherever it is said (owner, 29 Dec 2569: "ทำไมยอดค้างรับไม่เท่ากันอ่ะครับ"): a job that was closed
 * before all of its money came in owes it still, and so does one whose customer has no due date yet. The card of the Sales
 * Tracker, its list of late installments, the tab ปิดงาน, and then page by page. Made-up companies and amounts;
 * react-dom/server, no DOM.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { BizView } from './BizView';
import { Home } from './Home';
import { Money } from './Money';
import { Sales } from './Sales';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, setMoneyHidden, toPay, type Deal, type PayLine, type SalesState } from '../lib/sales';
import type { CapId, CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';
import type { Built } from '../lib/types';

/** What the pages' state is set to beside its start: there is no DOM here to click in. */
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

const TODAY = '2026-12-29', YEAR = '2569', ADDED = '2026-09-01T05:00:00.000Z';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
afterAll(() => void vi.unstubAllEnvs());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T05:00:00Z`));
});
afterEach(() => {
  setMoneyHidden(emptySales(), false);
  at.ui = {};
  at.phone = false;
  vi.useRealTimers();
});

// ------------------------------------------------------------------ the made-up jobs

interface Job { p?: Partial<Deal>; won?: string; pays?: Record<string, PayLine> }
/** Jobs won in 2569 unless said otherwise, with the installments given. */
function tracker(jobs: Record<string, Job>, more?: (s: SalesState) => void): SalesState {
  const s = emptySales();
  s.pays = {};
  Object.entries(jobs).forEach(([id, j], i) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'Partner', resp: 'ทดสอบ', order: i, ...j.p }, 'ทดสอบ', ADDED);
    if (j.won !== '') s.steps[`${id}/CLOSED DEAL`] = { d: '2026-02-03', n: j.won ?? 'YES' };
    for (const [k, l] of Object.entries(j.pays || {})) s.pays![`${id}/${k}`] = l;
  });
  more?.(s);
  return s;
}
/** An installment: due on that day, all of it received on `rcv` when there is one. */
const P = (amt: number, due: string, rcv = '') => toPay({ amt, due, rcv, got: rcv ? amt : null })!;
const SHUT = { jobStatus: 'closed' as const, closedDate: '2026-10-13' };
/** Closed before it was paid in full: 70,000 late since 13 Apr. */
const shut: Job = { p: { forecast: 90000, ...SHUT }, pays: { PAY1: P(20000, '2026-03-01', '2026-03-01'), PAY2: P(70000, '2026-04-13') } };
/** 40,000 late since 10 Dec. */
const late: Job = { p: { forecast: 100000 }, pays: { PAY1: P(60000, '2026-11-10', '2026-11-10'), PAY2: P(40000, '2026-12-10') } };
/**
 * The jobs of 2569 owe 205,000: 110,000 of it late, 15,000 due on the last day of the month, 50,000 in 2570, 30,000 with no due
 * date. In 2569 are to come: 133,000 (8,000 of it from a job of the year before, late too) and the 30,000 with no date.
 */
const OWING: Record<string, Job> = {
  late, shut,
  next: { p: { forecast: 65000 }, pays: { PAY1: P(15000, '2026-12-31'), PAY2: P(50000, '2027-02-15') } },
  noday: { p: { forecast: 30000, ...SHUT } },
  before: { p: { year: '2568', forecast: 8000 }, pays: { PAY1: P(8000, '2026-06-01') } },
  // owed by nobody: a job that was lost, and a plan typed before there is an answer
  lost: { p: { forecast: 500000, ...SHUT }, won: 'NO', pays: { PAY1: P(500000, '2026-05-01') } },
  asked: { p: { forecast: 600000 }, won: '', pays: { PAY1: P(600000, '2026-05-01') } },
};

const URL = 'https://script.google.com/macros/s/AKfycbyFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFake/exec';
function engine(s: SalesState, caps?: CapId[]) {
  if (caps && !caps.includes('view.money')) {
    Object.values(s.deals).forEach((d) => Object.assign(d, { forecast: null, actual: null }));
    setMoneyHidden(s, true);
  }
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  e.loading = false;
  e.B = { byId: new Map(), alias: new Map() } as unknown as Built;
  if (caps) {
    e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
    e.session = { url: URL, u: 'u1', name: 'ผู้ใช้', role: 'viewer', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'viewer', caps: Object.fromEntries(caps.map((k) => [k, 'all'])) as CapSet } as Session;
  }
  return e;
}
function shown(el: ReactElement, s: SalesState, ui: Partial<UIState> = {}, caps?: CapId[]) {
  at.ui = { slYear: YEAR, ...ui };
  return renderToStaticMarkup(<AppProvider engine={engine(s, caps)}>{el}</AppProvider>).replace(/<!-- -->/g, '');
}
const sales = (s: SalesState, ui?: Partial<UIState>, caps?: CapId[]) => shown(<Sales />, s, ui, caps);

// ------------------------------------------------------------------ what a person reads

const words = (h: string) =>
  h.replace(/<(\w+) class="sr-only">[^<]*<\/\1>/g, ' ').replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/[\s\u00a0]+/g, ' ').trim();
/** The cards over the table; the one of what is owed. */
const cards = (h: string) => h.split('<div class="kpis sl-kpis')[1].split(/<\/div><\/div>/)[0].split(/(?=<div class="kpi[ "])/).slice(1).map(words);
const owed = (h: string) => cards(h).find((c) => c.startsWith('ค้างรับ'));
/** The jobs the table lists (on a phone its cards), and what stands over them, or in their place. */
const rows = (h: string) => [...h.matchAll(/<(?:tr class="sl-row|article)[^>]*data-id="([^"]*)"/g)].map((m) => m[1]);
const sign = (h: string) => { const s = /<p class="sl-wsign">[\s\S]*?<\/p>/.exec(h)?.[0]; return s && words(s); };
const LATE: Partial<UIState> = { slF: { quick: 'paylate' } };
const due = (from: string, to: string) => ({ basis: 'due' as const, preset: 'custom' as const, from, to });

describe('the card of what the year’s jobs still owe', () => {
  it('counts all of it, on closed jobs too, and says whose it is: not what is to come in in the year', () => {
    expect(owed(sales(tracker(OWING)))).toBe('ค้างรับของงานปี 2569 205,000 บาท เลยกำหนด 110,000 ถึงกำหนดเดือนนี้ 15,000');
    expect(owed(sales(tracker(OWING), { slYear: '2568' }))).toBe('ค้างรับของงานปี 2568 8,000 บาท เลยกำหนด 8,000 ถึงกำหนดเดือนนี้ 0');
  });
  it('is what the jobs are worth and what came in of it, apart: Forecast รวม less Actual รวม, once every job is won', () => {
    const { lost: _l, asked: _a, ...won } = OWING, [fc, ac, left] = cards(sales(tracker(won)));
    expect([fc, ac, left].map((c) => /([\d,]+) บาท/.exec(c)![1])).toEqual(['285,000', '80,000', '205,000']);
  });
  it('stays as it is when a job is closed', () => {
    const open = { ...OWING, shut: { ...shut, p: { forecast: 90000 } } };
    expect(owed(sales(tracker(open)))).toBe(owed(sales(tracker(OWING))));
  });
  it('with a range of due days: what falls in it, on closed jobs too', () => {
    expect(owed(sales(tracker(OWING), { slF: { date: due('2026-04-01', '2026-12-31') } }))).toBe('ค้างรับของงานปี 2569 175,000 บาท เลยกำหนด 110,000 ค้างในช่วงนี้ 125,000');
  });
});

describe('the list the card’s เลยกำหนด opens', () => {
  it('has the open jobs, and over them what is late on closed ones: the two make the sum that was pressed', () => {
    const h = sales(tracker(OWING), LATE);
    expect(rows(h)).toEqual(['late']);
    expect(sign(h)).toBe('งานที่ปิดแล้วมียอดเลยกำหนดอีก 70,000 บาท | Company SHUT');
    expect(owed(h)).toContain('เลยกำหนด 110,000');
  });
  it('on a phone too', () => {
    at.phone = true;
    const h = sales(tracker(OWING), LATE);
    expect(rows(h)).toEqual(['late']);
    expect(sign(h)).toBe('งานที่ปิดแล้วมียอดเลยกำหนดอีก 70,000 บาท | Company SHUT');
  });
  it('where no open job is late, says it in place of the list', () => {
    const h = sales(tracker({ shut, next: OWING.next }), LATE);
    expect(rows(h)).toEqual([]);
    expect(words(h)).toContain('ไม่พบงานที่ยังเปิดตามตัวกรองนี้');
    expect(sign(h)).toBe('งานที่ปิดแล้วมียอดเลยกำหนด 70,000 บาท | Company SHUT');
  });
  it('names the three that owe the most, and where the others are', () => {
    const many = (n: number) => tracker(Object.fromEntries(['a', 'b', 'c', 'd', 'e'].slice(0, n).map((id, i) => [id, { p: { forecast: 10000 * (i + 1), ...SHUT }, pays: { PAY1: P(10000 * (i + 1), '2026-04-13') } }])));
    expect(sign(sales(many(3), LATE))).toBe('งานที่ปิดแล้วมียอดเลยกำหนด 60,000 บาท | Company C | Company B | Company A');
    expect(sign(sales(many(5), LATE))).toBe('งานที่ปิดแล้วมียอดเลยกำหนด 150,000 บาท | Company E | Company D | Company C | อีก 2 งานในแท็บปิดงาน');
  });
  it('counted by money in: the year’s, whichever year the job is of, and within a range that range’s', () => {
    const lens = (F: object = {}) => sales(tracker(OWING), { slLens: 'cash', slF: { quick: 'paylate', ...F } });
    expect([rows(lens()), sign(lens())]).toEqual([['late', 'before'], 'งานที่ปิดแล้วมียอดเลยกำหนดอีก 70,000 บาท | Company SHUT']);
    expect(cards(lens())[1]).toContain('เลยกำหนด 118,000');
    expect(sign(lens({ date: due('2026-04-01', '2026-12-31') }))).toBe('งานที่ปิดแล้วมียอดเลยกำหนดอีก 70,000 บาท | Company SHUT');
    expect(sign(lens({ date: due('2026-05-01', '2026-12-31') }))).toBeUndefined();
    expect(sign(sales(tracker(OWING), { slYear: '2570', slLens: 'cash', ...LATE }))).toBeUndefined();
  });
  it('says nothing where nothing is late on a closed job, on the whole table, or to an account without the amounts', () => {
    expect(sign(sales(tracker({ late, noday: OWING.noday }), LATE))).toBeUndefined();
    expect(sign(sales(tracker(OWING)))).toBeUndefined();
    const h = sales(tracker(OWING), LATE, ['view.sales', 'view.plan']);
    expect([sign(h), words(h).includes('70,000')]).toEqual([undefined, false]);
  });
});

describe('the tab ปิดงาน', () => {
  const closed = (s: SalesState, ui: Partial<UIState> = {}, caps?: CapId[]) => sales(s, { slView: 'closed', ...ui }, caps);
  const line = (h: string) => words(/<p class="sl-closed-sum">([\s\S]*?)<span class="t-meta">/.exec(h)![1]);
  /** Under the name of a job: what it still owes. */
  const under = (h: string, co: string) => {
    const td = h.split('<tr').find((r) => words(r).includes(`Company ${co.toUpperCase()}`))!, s = /<span class="sl-owes[^"]*">[\s\S]*?<\/span><\/td>/.exec(td)?.[0];
    return s && { said: words(s), red: /^<span class="[^"]*\bt-bad\b/.test(s) };
  };
  it('its line ends with what those jobs still owe: Forecast less Actual', () => {
    expect(line(closed(tracker(OWING)))).toBe('ปิดแล้ว 3 งาน | ทำงานให้ 2 บริษัท | Forecast 120,000 | Actual 20,000 | ค้างรับ 100,000');
  });
  it('says nothing of it when every closed job is paid', () => {
    const paid = { p: { forecast: 5000, ...SHUT }, pays: { PAY1: P(5000, '2026-03-01', '2026-03-01') } };
    expect(line(closed(tracker({ paid, late })))).toBe('ปิดแล้ว 1 งาน | ทำงานให้ 1 บริษัท | Forecast 5,000 | Actual 5,000');
    expect(closed(tracker({ paid, late }))).not.toContain('ค้างรับ');
  });
  it('tells which jobs they are, under the name: how much, and since when it is late, when it is due, or that no day is set', () => {
    const h = closed(tracker({ ...OWING, soon: { p: { forecast: 9000.5, ...SHUT }, pays: { PAY1: P(9000.5, '2027-01-10') } } }));
    expect(under(h, 'shut')).toEqual({ said: 'ค้างรับ 70,000 | เลยกำหนด 260 วัน', red: true });
    expect(under(h, 'noday')).toEqual({ said: 'ค้างรับ 30,000 | ยังไม่กำหนดวันรับ', red: false });
    expect(under(h, 'soon')).toEqual({ said: 'ค้างรับ 9,000.5 | ครบกำหนด 10 ม.ค. 2570', red: false });
    expect(under(h, 'lost')).toBeUndefined();
  });
  it('an account without the amounts reads none of it', () => {
    const h = closed(tracker(OWING), {}, ['view.sales', 'view.plan']);
    expect(words(h)).toContain('Company SHUT');
    expect(h).not.toContain('ค้างรับ');
  });
});

describe('page by page', () => {
  /** The first sum a page gives that name: its card's. */
  const first = (h: string, w: string) => new RegExp(`${w}(?: ปี \\d{4})? (\\d[\\d,]*)(?![\\d,]| วัน)`).exec(words(h))?.[1];
  const s = () => tracker(OWING);
  const PAGES: [string, () => string][] = [
    ['หน้าแรก', () => shown(<Home />, s())],
    ['การเงินรวม', () => shown(<Money />, s(), { mnTab: 'sum' })],
    ['Cashflow', () => shown(<Money />, s(), { mnTab: 'cash' })],
    ['สรุปผู้บริหาร', () => shown(<BizView />, s())],
    ['Sales Tracker counted by money in', () => sales(s(), { slLens: 'cash' })],
  ];
  it.each(PAGES)('%s: ค้างรับ of the year is 163,000, of which เลยกำหนด 118,000', (_, page) => {
    const h = page();
    expect([first(h, 'ค้างรับ'), first(h, 'เลยกำหนด')]).toEqual(['163,000', '118,000']);
  });
  it('what has a due date is only a part of it, and never goes by that name: แผนรับเงิน', () => {
    const h = words(shown(<BizView />, s()));
    expect(h).toContain('ทั้งปี 2569 80,000 แผนรับเงิน 133,000 เลยกำหนด 118,000');
    expect(h).toContain('ยังไม่กำหนดวันรับ 30,000 บาท');
    expect(h.match(/ค้างรับ [\d,]+/g)).toEqual(['ค้างรับ 163,000']);
  });
});

describe('its cards on a phone', () => {
  // (they were two columns of equal width: on most phones "บาท" fell under its sum, and at 320px the sum itself broke in two)
  it('a sum is never broken nor parted from its unit: two cards stand side by side only while both sums fit', () => {
    const css = readFileSync(join(__dirname, '..', 'index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const narrow = [...css.matchAll(/@media \(max-width:1100px\)\{((?:[^{}]*\{[^{}]*\})*)\}/g)].map((m) => m[1]).join('');
    expect(narrow).toContain('.sl-kpis .kpi-v{white-space:nowrap;overflow-wrap:normal}');
    expect(narrow).toContain('.sl-kpis{display:flex;flex-wrap:wrap}.sl-kpis>.kpi{flex:1 1 40%;min-width:auto}.sl-kpis>.kpi.hero{flex-basis:100%}');
  });
});
