/**
 * The cards at the top of Cashflow (owner, 29 Dec 2569: the drawing of the whole page in blue, "อยากให้ตรงนี้เด่นๆกว่านี้ได้มั้ยครับ
 * เพราะเป็นสิ่งที่ต้องการแสดงที่สุด" of the year's money). Made-up companies and amounts; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Money } from '../tabs/Money';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, type Deal, type PayLine, type SalesState } from '../lib/sales';
import type { JobExp } from '../lib/expense';
import { CAP_IDS, type CapId, type CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';

const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, phone: false }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});
vi.mock('./Sidebar', async (importOriginal) => ({ ...(await importOriginal<typeof import('./Sidebar')>()), useMedia: (q: string) => at.phone && /max-width: (760|1000)px/.test(q) }));

const TODAY = '2026-12-29', AT = '2026-10-01T03:00:00.000Z';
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

interface Job { p?: Partial<Deal>; pays?: Record<string, Partial<PayLine>>; exps?: Partial<JobExp>[] }
function tracker(jobs: Record<string, Job>): SalesState {
  const s = emptySales();
  s.pays = {};
  Object.entries(jobs).forEach(([id, j], i) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: '2569', section: 'Partner', resp: 'ทดสอบ', order: i, ...j.p }, 'ทดสอบ', AT);
    s.steps[`${id}/CLOSED DEAL`] = { d: '2026-11-03', n: 'YES' };
    for (const [k, l] of Object.entries(j.pays || {})) s.pays![`${id}/${k}`] = { amt: 0, pct: null, due: '', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: AT, by: 'ทดสอบ', ...l };
    (j.exps || []).forEach((x, k) => ((s.exp ??= {})[`${id}/e${k}`] = { c: 'ค่าเดินทาง', amt: 0, d: '2026-12-10', paid: '2026-12-11', at: AT, by: 'ทดสอบ', ...x }));
  });
  return s;
}
const URL = 'https://script.google.com/macros/s/x/exec';
function page(s: SalesState, ui: Partial<UIState> = {}, caps?: CapId[]) {
  at.ui = { mnTab: 'cash', slYear: '2569', ...ui };
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  if (caps) {
    e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
    e.session = { url: URL, u: 'u1', name: 'ผู้ใช้', role: 'viewer', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'viewer', caps: Object.fromEntries(caps.map((k) => [k, 'all'])) as CapSet } as Session;
  }
  return renderToStaticMarkup(<AppProvider engine={e}><Money /></AppProvider>).replace(/<!-- -->/g, '');
}
const words = (h: string) => h.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<wbr\/>/g, '').replace(/<span class="sr-only">[^<]*<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
/** The cards, in their order. */
const cards = (h: string) => (/<section class="cfk[\s\S]*?<\/section>/.exec(h)?.[0] || '').split(/(?=<div class="cfk-c)/).slice(1);
const card = (h: string, label: string) => cards(h).find((c) => words(c).includes(label)) || '';
/** The buttons of a piece: what each is called and, of those that stay down, whether it is. */
const buttons = (h: string) => [...h.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => {
  const a = (k: string) => new RegExp(` ${k}="([^"]*)"`).exec(m[1])?.[1];
  return (a('aria-label') || words(m[2])) + (a('aria-pressed') ? ` [${a('aria-pressed')}]` : '');
});
const VIEW: CapId[] = ['view.sales', 'view.plan', 'view.money', 'view.cash', 'docs.open'];
const EDIT = CAP_IDS.filter((k) => k !== 'set.users' && k !== 'set.data' && k !== 'view.exp');

/** 100,000 won in 2569: half in, 20,000 late, 30,000 due in 2570; and a second job of 8,000 without a plan. */
const A: Job = { p: { forecast: 100000 }, pays: { PAY1: { amt: 50000, due: '2026-10-08', rcv: '2026-10-08' }, PAY2: { amt: 20000, due: '2026-12-19' }, PAY3: { amt: 30000, due: '2027-02-10' } } };
const B: Job = { p: { forecast: 8000 } };

describe('the cards of the year', () => {
  it('five: the year’s money first and biggest, then received, owed, without a date and what is left', () => {
    const cs = cards(page(tracker({ a: A, b: B })));
    expect(cs).toHaveLength(5);
    expect(cs[0]).toMatch(/^<div class="cfk-c big"/);
    expect(words(cs[0])).toBe('เงินเข้าทั้งปี 2569 70,000 บาท ทั้งหมด 2 งวด รับแล้ว 71% ค้างรับ 20,000');
    expect(words(cs[1])).toBe('รับแล้ว 50,000 บาท 1 รายการ | บัญชีตรวจแล้ว 0');
    expect(words(cs[2])).toMatch(/^ค้างรับในปีนี้ 20,000 บาท เลยกำหนด 20,000 \| ปีถัดไปอีก 30,000 /);
    expect(words(cs[3])).toMatch(/^ยังไม่กำหนดวันรับ 8,000 บาท กำหนดวันรับ 1 งาน \| ไม่อยู่ในยอดปี /);
    expect(words(cs[4])).toBe('คงเหลือสุทธิ 50,000 บาท เงินออก จ่ายแล้ว 0 | ค้างจ่าย 0 เหลือ 100% ของเงินที่รับ');
  });
  it('the row of money out and the line that tied the sums together are gone: their figures are in the cards', () => {
    const h = page(tracker({ a: A, b: B }));
    expect(h).not.toMatch(/xo-kpis|cf-recon|class="kpi/);
  });
  it('who may not see the jobs’ expenses has four, and nothing of money out', () => {
    const cs = cards(page(tracker({ a: { ...A, exps: [{ amt: 9000 }] }, b: B }), {}, EDIT));
    expect(cs).toHaveLength(4);
    expect(words(cs.join(' '))).not.toMatch(/เงินออก|คงเหลือ|9,000/);
  });
  it('a card is a button that narrows the list below, and the one that does stays down', () => {
    const s = tracker({ a: A, b: B });
    expect(buttons(card(page(s), 'รับแล้ว 50,000'))).toEqual(['รับแล้ว 50,000 บาท | ดูเฉพาะรายการที่รับแล้ว [false]']);
    expect(buttons(card(page(s, { slCashShow: 'got' }), 'บัญชีตรวจแล้ว'))).toEqual(['รับแล้ว 50,000 บาท | ดูเฉพาะรายการที่รับแล้ว [true]']);
    expect(buttons(card(page(s, { slCashShow: 'owed' }), 'ค้างรับในปีนี้'))).toEqual(['ค้างรับในปีนี้ 20,000 บาท | ดูเฉพาะงวดที่ยังไม่ได้รับ [true]', 'เลยกำหนด 20,000 [false]']);
    expect(buttons(card(page(s, { slCashShow: 'late' }), 'ค้างรับในปีนี้'))[1]).toBe('เลยกำหนด 20,000 [true]');
  });
  it('a sum of nothing is no button', () => {
    const h = page(tracker({ a: A }), { slYear: '2570' });
    expect(words(card(h, 'รับแล้ว 0 บาท'))).toBe('รับแล้ว 0 บาท ยังไม่มีเงินเข้าในปีนี้');
    expect(buttons(card(h, 'รับแล้ว 0 บาท'))).toEqual([]);
  });
});

describe('the big card', () => {
  it('its sum is fitted to its room: the longer it is, the smaller', () => {
    const em = (n: number) => +/--em:([\d.]+)/.exec(cards(page(tracker({ a: { p: { forecast: n }, pays: { PAY1: { amt: n, due: '2026-12-01', rcv: '2026-12-01' } } } })))[0])![1];
    expect(em(7000)).toBeCloseTo(2.69, 5);
    expect(em(123456789)).toBeCloseTo(5.98, 5);
  });
  it('the wave of its months, with a dot on the month today is in, and none in a year that is not this one', () => {
    const s = tracker({ a: A });
    expect(cards(page(s))[0]).toMatch(/<path[^>]* d="M0,/);
    expect(cards(page(s))[0].match(/class="cfk-now"/g)).toHaveLength(1);
    expect(cards(page(s, { slYear: '2570' }))[0]).not.toContain('cfk-now');
  });
  it('never says all of it is in while some is owed', () => {
    const h = page(tracker({ a: { p: { forecast: 1000000 }, pays: { PAY1: { amt: 999000, due: '2026-10-08', rcv: '2026-10-08' }, PAY2: { amt: 1000, due: '2026-12-30' } } } }));
    expect(words(cards(h)[0])).toContain('รับแล้ว 99% ค้างรับ 1,000');
  });
  it('a year whose money is all from other years’ jobs says so; a year with none has no line of progress', () => {
    const s = tracker({ a: A });
    expect(words(cards(page(s, { slYear: '2570' }))[0])).toBe('เงินเข้าทั้งปี 2570 30,000 บาท มาจากงานปี 2569 ทั้งหมด | 1 งวด รับแล้ว 0% ค้างรับ 30,000');
    expect(words(cards(page(s, { slYear: '2571' }))[0])).toBe('เงินเข้าทั้งปี 2571 0 บาท ยังไม่มีงวดเงินในปีนี้');
    expect(cards(page(s, { slYear: '2571' }))[0]).toMatch(/^<div class="cfk-c big none"/);
  });
});

describe('ค้างรับในปีนี้', () => {
  const owed = (h: string) => words(card(h, 'ค้างรับในปีนี้'));
  const said = (h: string) => /role="img" aria-label="([^"]*)"/.exec(card(h, 'ค้างรับในปีนี้'))?.[1];
  it('its bars: when the money comes in, this year’s and after it, in words too', () => {
    expect(said(page(tracker({ a: A })))).toBe('เงินที่ค้างจะเข้าเมื่อไร: ธันวาคม 2569 20,000 เลยกำหนด | กุมภาพันธ์ 2570 30,000');
    expect(owed(page(tracker({ a: A })))).toMatch(/ธ\.ค\. ก\.พ\.$/);
  });
  it('money an earlier year left behind is said, as a way back to it', () => {
    const c = card(page(tracker({ a: A }), { slYear: '2570' }), 'ค้างรับในปีนี้');
    expect(words(c)).toMatch(/^ค้างรับในปีนี้ 30,000 บาท ปี 2569 ยังค้าง 20,000 \| 1 งวด \| ครบกำหนด 10 ก\.พ\. 2570 ก\.พ\.$/);
    expect(buttons(c)[1]).toBe('ปี 2569 ยังค้าง 20,000');
  });
  it('money that more than one earlier year left behind is said of them all, not of the last one', () => {
    const c = card(page(tracker({ a: A }), { slYear: '2571' }), 'ค้างรับในปีนี้');
    expect(words(c)).toContain('ปี 2569-2570 ยังค้าง 50,000 | ไม่มียอดค้างในปีนี้');
  });
  it('what is due this month, when nothing is late', () => {
    const h = page(tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 4000, due: '2026-12-30' }, PAY2: { amt: 5000, due: '2029-05-01' } } } }));
    expect(owed(h)).toBe('ค้างรับในปีนี้ 4,000 บาท ถึงกำหนดเดือนนี้ 4,000 | ปีถัดไปอีก 5,000 ธ.ค. 2572');
  });
  it('nothing near: how many, and the day of the first', () => {
    const h = page(tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 5000, due: '2027-03-15' }, PAY2: { amt: 4000, due: '2027-02-10' } } } }), { slYear: '2570' });
    expect(owed(h)).toBe('ค้างรับในปีนี้ 9,000 บาท 2 งวด | งวดแรก 10 ก.พ. 2570 ก.พ. มี.ค.');
  });
  it('nothing owed at all: said, no bars', () => {
    const h = page(tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 9000, due: '2026-12-01', rcv: '2026-12-01' } } } }));
    expect(owed(h)).toBe('ค้างรับในปีนี้ 0 บาท ไม่มียอดค้างในปีนี้');
    expect(said(h)).toBeUndefined();
  });
});

describe('ยังไม่กำหนดวันรับ', () => {
  const und = (h: string) => card(h, 'ยังไม่กำหนดวันรับ');
  const C: Job = { p: { forecast: 60000 } }, D: Job = { p: { forecast: 500 } };
  it('the two jobs with the most of it, each opening its job; more than two: the rest together', () => {
    expect(buttons(und(page(tracker({ b: B, c: C }))))).toEqual(['กำหนดวันรับ', '60,000 Company C', '8,000 Company B']);
    expect(words(und(page(tracker({ b: B, c: C, d: D }))))).toBe('ยังไม่กำหนดวันรับ 68,500 บาท กำหนดวันรับ 3 งาน | ไม่อยู่ในยอดปี 60,000 Company C 8,500 อีก 2 งาน');
  });
  it('a tile too narrow for a name says it in full, with what a press opens', () => {
    const tips = (h: string) => [...und(h).matchAll(/<button[^>]*class="cfk-tile[^>]*title="([^"]*)"/g)].map((m) => m[1]);
    const long = { b: { p: { ...B.p, client: 'บริษัท ตัวอย่างชื่อยาวมาก จำกัด (สาขาทดสอบ)' } } };
    expect(tips(page(tracker(long)))).toEqual(['บริษัท ตัวอย่างชื่อยาวมาก จำกัด (สาขาทดสอบ) | กำหนดวันรับ']);
    expect(tips(page(tracker(long), {}, VIEW))).toEqual(['บริษัท ตัวอย่างชื่อยาวมาก จำกัด (สาขาทดสอบ) | เปิดรายละเอียด']);
    expect(tips(page(tracker({ b: B, c: C, d: D })))).toEqual(['Company C | กำหนดวันรับ', 'ดูรายการที่ยังไม่กำหนดวันรับ']);
  });
  it('money that has come in without its day is said apart, with the way to it: the tiles are of the jobs that need a date', () => {
    // typed as received, with no day: 2,000 of a job that still owes 7,000, and all of another one's 5,000
    const E: Job = { p: { forecast: 9000, actual: 2000 } }, F: Job = { p: { forecast: 5000, actual: 5000 } };
    const c = und(page(tracker({ b: B, e: E, f: F })));
    expect(words(c)).toBe('ยังไม่กำหนดวันรับ 22,000 บาท กำหนดวันรับ 3 งาน | ไม่อยู่ในยอดปี | รับแล้วแต่ไม่มีวันที่ 7,000 8,000 Company B 7,000 Company E');
    expect(buttons(c)).toContain('รับแล้วแต่ไม่มีวันที่ 7,000 [false]');
    expect(buttons(und(page(tracker({ b: B, e: E, f: F }), { slCashShow: 'undated' })))).toContain('รับแล้วแต่ไม่มีวันที่ 7,000 [true]');
    // nothing else on the card: whose it is
    expect(words(und(page(tracker({ f: F }))))).toBe('ยังไม่กำหนดวันรับ 5,000 บาท ดูรายการ 1 งาน | ไม่อยู่ในยอดปี | รับแล้วแต่ไม่มีวันที่ 5,000 5,000 Company F');
  });
  it('who may not set a plan is offered the list instead', () => {
    expect(buttons(und(page(tracker({ b: B }), {}, VIEW)))[0]).toBe('ดูรายการ');
    expect(buttons(und(page(tracker({ b: B }), {}, EDIT)))[0]).toBe('กำหนดวันรับ');
  });
  it('none: said, with no button', () => {
    const h = und(page(tracker({ a: A })));
    expect(words(h)).toBe('ยังไม่กำหนดวันรับ 0 บาท งานปี 2569 มีวันรับครบแล้ว');
    expect(buttons(h)).toEqual([]);
    expect(words(und(page(tracker({ a: A }), { slYear: '2570' })))).toBe('ยังไม่กำหนดวันรับ 0 บาท ยังไม่มีงานของปี 2570');
  });
});

describe('คงเหลือสุทธิ', () => {
  const net = (h: string) => card(h, 'คงเหลือสุทธิ');
  it('what is left of the money received, and the money out it takes off: each opens its list', () => {
    const c = net(page(tracker({ a: { ...A, exps: [{ amt: 12500 }, { amt: 3000, paid: undefined }] } })));
    expect(words(c)).toBe('คงเหลือสุทธิ 37,500 บาท เงินออก จ่ายแล้ว 12,500 | ค้างจ่าย 3,000 เหลือ 75% ของเงินที่รับ');
    expect(buttons(c)).toEqual(['จ่ายแล้ว 12,500', 'ค้างจ่าย 3,000']);
  });
  it('more out than in, and nothing in yet: no share of it', () => {
    expect(words(net(page(tracker({ a: { ...A, exps: [{ amt: 80000 }] } }))))).toBe('คงเหลือสุทธิ -30,000 บาท เงินออก จ่ายแล้ว 80,000 | ค้างจ่าย 0 จ่ายมากกว่าเงินที่รับ');
    expect(words(net(page(tracker({ a: A }), { slYear: '2570' })))).toBe('คงเหลือสุทธิ 0 บาท เงินออก จ่ายแล้ว 0 | ค้างจ่าย 0 ยังไม่มีเงินเข้าในปีนี้');
  });
});
