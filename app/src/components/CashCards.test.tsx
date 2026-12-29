/**
 * The cards at the top of Cashflow (owner, 29 Dec 2569: the drawing of the whole page in blue, "อยากให้ตรงนี้เด่นๆกว่านี้ได้มั้ยครับ
 * เพราะเป็นสิ่งที่ต้องการแสดงที่สุด" of the year's money; and of money still to come "เป็นแค่แผนในการรับ"). Made-up companies and amounts;
 * react-dom/server, no DOM.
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

interface Job { p?: Partial<Deal>; /** the customer's answer: YES, '' none yet */ res?: string; pays?: Record<string, Partial<PayLine>>; exps?: Partial<JobExp>[] }
function tracker(jobs: Record<string, Job>): SalesState {
  const s = emptySales();
  s.pays = {};
  Object.entries(jobs).forEach(([id, j], i) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: '2569', section: 'Partner', resp: 'ทดสอบ', order: i, ...j.p }, 'ทดสอบ', AT);
    if (j.res !== '') s.steps[`${id}/CLOSED DEAL`] = { d: '2026-11-03', n: j.res ?? 'YES' };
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

/** Who still owes, under the cards: the sum its title says ('' nothing owed). */
const panel = (h: string) => /<div class="owp-tt">[\s\S]*?<\/div>/.exec(h)?.[0].match(/([\d,]+) บาท จาก/)?.[1] ?? '';

describe('the cards of the year', () => {
  it('four: the money that has come in first and biggest, then the plan, what has no date, and what is left', () => {
    const cs = cards(page(tracker({ a: A, b: B })));
    expect(cs).toHaveLength(4);
    expect(cs[0]).toMatch(/^<div class="cfk-c big"/);
    expect(words(cs[0])).toBe('เงินเข้าปี 2569 50,000 บาท 1 รายการ | บัญชีตรวจแล้ว 0 รับแล้ว 64% ค้างรับ 28,000');
    expect(words(cs[1])).toBe('แผนรับเงินปี 2569 20,000 บาท ยังไม่ได้รับ 1 งวด | เลยกำหนด 20,000 ปี 2570 อีก 30,000 ธ.ค.');
    expect(words(cs[2])).toBe('ยังไม่กำหนดวันรับ 8,000 บาท กำหนดวันรับ 1 งาน | ยังไม่อยู่ในแผนรับเงิน Company B 8,000');
    expect(words(cs[3])).toBe('คงเหลือสุทธิ 50,000 บาท เงินออก จ่ายแล้ว 0 | ค้างจ่าย 0 เหลือ 100% ของเงินที่รับ');
  });
  it('each is told by its name alone, with no icon on it (owner, 29 Dec 2569: "ไม่ชอบ ไอคอนเลยครับ … ไม่สวยเลยเหมือน ai เกินไป")', () => {
    const cs = cards(page(tracker({ a: A, b: B })));
    expect(cs).toHaveLength(4);
    expect(cs.filter((c) => c.includes('viewBox="0 0 24 24"')).map((c) => words(c))).toEqual([]);
  });
  it('the row of money out and the line that tied the sums together are gone: their figures are in the cards', () => {
    const h = page(tracker({ a: A, b: B }));
    expect(h).not.toMatch(/xo-kpis|cf-recon|class="kpi/);
  });
  it('who may not see the jobs’ expenses has three, and nothing of money out', () => {
    const cs = cards(page(tracker({ a: { ...A, exps: [{ amt: 9000 }] }, b: B }), {}, EDIT));
    expect(cs).toHaveLength(3);
    expect(words(cs.join(' '))).not.toMatch(/เงินออก|คงเหลือ|9,000/);
  });
  it('a card is a button that narrows the list below, and the one that does stays down', () => {
    const s = tracker({ a: A, b: B });
    expect(buttons(card(page(s), 'เงินเข้าปี 2569'))).toEqual(['เงินเข้าปี 2569 50,000 บาท | ดูเฉพาะรายการที่รับแล้ว [false]']);
    expect(buttons(card(page(s, { slCashShow: 'got' }), 'เงินเข้าปี 2569'))).toEqual(['เงินเข้าปี 2569 50,000 บาท | ดูเฉพาะรายการที่รับแล้ว [true]']);
    expect(buttons(card(page(s, { slCashShow: 'owed' }), 'แผนรับเงินปี'))).toEqual(['แผนรับเงินปี 2569 20,000 บาท | ดูเฉพาะงวดที่ยังไม่ได้รับ [true]', 'เลยกำหนด 20,000 [false]']);
    expect(buttons(card(page(s, { slCashShow: 'late' }), 'แผนรับเงินปี'))[1]).toBe('เลยกำหนด 20,000 [true]');
  });
  it('the list it goes to can take the keyboard along: its title is where the reading goes on', () => {
    const s = tracker({ a: { ...A, exps: [{ amt: 9000 }] } });
    expect(page(s)).toMatch(/id="mc-card"[^>]*>.*?<h3 [^>]*id="mc-t" tabindex="-1"/);
    expect(page(s, { slChkSide: 'out' })).toMatch(/id="mc-card"[^>]*>.*?<h3 [^>]*id="xo-t" tabindex="-1"/);
  });
});

describe('the big card: money that has come in, and no other (owner, 29 Dec 2569: "มันไม่ควรเป็นเงินเข้ามั้ยอ่ะครับเพราะมันยังไม่ได้ … เป็นแค่แผนในการรับ")', () => {
  it('a year whose money is all still to come has none of it in this card, and says so; it stands beside it as a plan', () => {
    const cs = cards(page(tracker({ a: A }), { slYear: '2570' }));
    expect(words(cs[0])).toBe('เงินเข้าปี 2570 0 บาท ยังไม่มีเงินเข้าในปีนี้ รับแล้ว 0% ค้างรับ 30,000');
    expect(buttons(cs[0])).toEqual([]); // (a sum of nothing is no button)
    expect(cs[0]).not.toContain('cfk-wave'); // (nor is it drawn there)
    expect(cs[0]).toMatch(/^<div class="cfk-c big flat"/);
    expect(words(cs[1])).toBe('แผนรับเงินปี 2570 30,000 บาท ยังไม่ได้รับ 1 งวด | ครบกำหนด 10 ก.พ. 2570 ปี 2569 ค้างรับ 20,000 ก.พ.');
  });
  it('its sum is fitted to its room: the longer it is, the smaller', () => {
    const em = (n: number) => +/--em:([\d.]+)/.exec(cards(page(tracker({ a: { p: { forecast: n }, pays: { PAY1: { amt: n, due: '2026-12-01', rcv: '2026-12-01' } } } })))[0])![1];
    expect([em(1234567), em(123456789)]).toEqual([4.78, 5.98]);
    expect(em(7000)).toBe(4.6); // (a short one no larger than nearly a million)
  });
  it('its wave is of what is in alone, up to this month: a month that is late or still to come adds nothing to it', () => {
    vi.setSystemTime(new Date('2026-11-20T05:00:00Z'));
    const big = cards(page(tracker({ a: { p: { forecast: 100000 }, pays: { PAY1: { amt: 25000, rcv: '2026-09-08' }, PAY2: { amt: 50000, rcv: '2026-10-08' }, PAY3: { amt: 25000, due: '2026-10-15' }, PAY4: { amt: 25000, due: '2026-12-10' } } } })))[0];
    const [, w, d] = /<div class="cfk-wave" style="--w:([\d.]+)%"[\s\S]*? d="(M0,[^"]+)" stroke/.exec(big)!;
    expect(Math.round(+w)).toBe(92); // (eleven months of twelve)
    expect([...d.matchAll(/(?:M|C\S+ \S+ )(-?[\d.]+),(-?[\d.]+)/g)].map((x) => +x[2]).slice(-4)).toEqual([100, 50, 0, 100]);
    expect(big.match(/<path/g)).toHaveLength(2); // (the line and its light)
  });
  it('money written down as received on a day still to come (a year typed wrong) is drawn in the year it says, up to its month', () => {
    const big = cards(page(tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 9000, due: '2027-02-01', rcv: '2027-02-01' } } } }), { slYear: '2570' }))[0];
    expect(words(big)).toMatch(/^เงินเข้าปี 2570 9,000 บาท 1 รายการ/);
    expect(+/<div class="cfk-wave" style="--w:([\d.]+)%"/.exec(big)![1]).toBeCloseTo(100 / 6, 1); // (two months of twelve)
  });
  it('a dot on the month today is in, and none in a year that is not this one', () => {
    const s = tracker({ a: A });
    expect(cards(page(s))[0].match(/class="cfk-now"/g)).toHaveLength(1);
    expect(cards(page(s, { slYear: '2570' }))[0]).not.toContain('cfk-now');
  });
  it('never says all of it is in while some is owed', () => {
    const h = page(tracker({ a: { p: { forecast: 1000000 }, pays: { PAY1: { amt: 999000, due: '2026-10-08', rcv: '2026-10-08' }, PAY2: { amt: 1000, due: '2026-12-30' } } } }));
    expect(words(cards(h)[0])).toContain('รับแล้ว 99% ค้างรับ 1,000');
  });
  it('a year with nothing at all has no drawing and no line of progress; one with money that only lacks its date has that line', () => {
    const s = tracker({ a: A }), none = cards(page(s, { slYear: '2571' }))[0];
    expect(words(none)).toBe('เงินเข้าปี 2571 0 บาท ยังไม่มีเงินเข้าในปีนี้');
    expect(none).toMatch(/^<div class="cfk-c big none"/);
    const flat = cards(page(tracker({ b: B })))[0];
    expect(words(flat)).toBe('เงินเข้าปี 2569 0 บาท ยังไม่มีเงินเข้าในปีนี้ รับแล้ว 0% ค้างรับ 8,000');
    expect(flat).toMatch(/^<div class="cfk-c big flat"/);
    expect(flat).not.toContain('cfk-wave');
  });
});

describe('ค้างรับ is one sum wherever the page says it (owner, 29 Dec 2569: "ทำไมยอดค้างรับไม่เท่ากันอ่ะครับ")', () => {
  // three jobs owe in 2569: 20,000 late, 8,000 and 60,000 without a date; 7,000 more came in on a day nobody wrote down
  const s = () => tracker({ a: A, b: B, c: { p: { forecast: 60000 } }, d: { p: { forecast: 7000, actual: 7000 } } });
  const num = (t: string, of: string) => +(new RegExp(`${of} (?:[^\\d]* )?([\\d,]+)`).exec(t)?.[1] ?? NaN).toString().replace(/,/g, '');
  it('of another year too: the plan’s card says of it what its own page and the list of who owes do', () => {
    const own = (y: string) => /ค้างรับ ([\d,]+)/.exec(words(cards(page(s(), { slYear: y }))[0]))?.[1];
    const plan = (y: string) => words(card(page(s(), { slYear: y }), 'แผนรับเงินปี')), rest = (y: string) => / ปีอื่นอีก ([\d,]+)/.exec(words(page(s(), { slYear: y })))?.[1];
    expect([own('2569'), own('2570')]).toEqual(['88,000', '30,000']);
    expect(plan('2570')).toContain('ปี 2569 ค้างรับ 88,000');
    expect(rest('2570')).toBe('88,000');
    expect(plan('2569')).toContain('ปี 2570 อีก 30,000');
    expect(rest('2569')).toBe('30,000');
    expect(plan('2571')).toContain('ปี 2569-2570 ค้างรับ 118,000');
    expect(rest('2571')).toBe('118,000');
  });
  it('in the same figures: whole baht on the cards, over the list and for the other years; the satang are the jobs’ own', () => {
    const t = tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 1000.6, due: '2026-12-20' }, PAY2: { amt: 500.4, due: '2027-02-01' } } }, b: { p: { forecast: 2000.7 } } });
    const h = page(t), said = words(h), of70 = words(page(t, { slYear: '2570' }));
    expect(words(cards(h)[0])).toContain('ค้างรับ 3,001');
    expect(said).toContain('ค้างรับรายลูกค้า ปี 2569 3,001 บาท จาก 2 งาน | ปีอื่นอีก 500');
    expect(said).toMatch(/Company A เลยกำหนด 9 วัน 1,000\.6 .*Company B ยังไม่กำหนดวันรับ 2,000\.7/);
    expect(of70).toContain('ปี 2569 ค้างรับ 3,001');
    expect(of70).toContain('ค้างรับรายลูกค้า ปี 2570 500 บาท จาก 1 งาน | ปีอื่นอีก 3,001');
  });
  it('the big card’s = the plan + what has no date = the sum over the list of who owes, in every year', () => {
    for (const y of ['2569', '2570', '2571']) {
      const h = page(s(), { slYear: y }), [big, plan, und] = cards(h).map(words);
      const owed = big.includes('ค้างรับ') ? +/ค้างรับ ([\d,]+)/.exec(big)![1].replace(/,/g, '') : 0;
      const parts = [plan, und].map((t) => +/([\d,]+) บาท/.exec(t)![1].replace(/,/g, ''));
      expect(parts[0] + parts[1]).toBe(owed);
      expect(+(panel(h).replace(/,/g, '') || 0)).toBe(owed);
      expect(num(plan, 'แผนรับเงินปี')).toBe(+y);
    }
    expect(words(cards(page(s()))[0])).toContain('ค้างรับ 88,000');
  });
});

describe('แผนรับเงิน', () => {
  const plan = (h: string) => words(card(h, 'แผนรับเงินปี'));
  const said = (c: string) => /role="img" aria-label="([^"]*)"/.exec(c)?.[1];
  it('its line: when the money of this year is due, in words too; the years after it are not in it', () => {
    const c = card(page(tracker({ a: { ...A, pays: { ...A.pays, PAY4: { amt: 5000, due: '2026-12-30' } } } })), 'แผนรับเงินปี');
    expect(said(c)).toBe('แผนรับเงิน: ธันวาคม 2569 25,000 เลยกำหนด 20,000');
    expect(words(c)).toMatch(/ ธ\.ค\.$/);
    expect(c.match(/class="cf-dot[^"]*"/g)).toEqual(['class="cf-dot late"']); // (as the chart marks it)
    expect(card(page(tracker({ a: A }), { slYear: '2570' }), 'แผนรับเงินปี').match(/class="cf-dot[^"]*"/g)).toEqual(['class="cf-dot wait"']);
  });
  it('money an earlier year left behind is said, as a way back to it; not in the colour of what is late, which it need not be', () => {
    const c = card(page(tracker({ a: A }), { slYear: '2570' }), 'แผนรับเงินปี');
    expect(buttons(c)[1]).toBe('ปี 2569 ค้างรับ 20,000');
    expect(c).not.toContain('t-bad');
  });
  it('money that more than one earlier year left behind is said of them all, not of the last one', () => {
    expect(plan(page(tracker({ a: A }), { slYear: '2571' }))).toBe('แผนรับเงินปี 2571 0 บาท ไม่มีงวดที่รอรับในปีนี้ ปี 2569-2570 ค้างรับ 50,000');
  });
  it('money that more than one coming year brings is said of them all, by name', () => {
    const s = tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 4000, due: '2027-12-30' }, PAY2: { amt: 5000, due: '2029-05-01' } } } });
    expect(plan(page(s))).toBe('แผนรับเงินปี 2569 0 บาท ไม่มีงวดที่รอรับในปีนี้ ปี 2570-2572 อีก 9,000');
  });
  it('what is due this month, when nothing is late', () => {
    const h = page(tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 4000, due: '2026-12-30' }, PAY2: { amt: 5000, due: '2029-05-01' } } } }));
    expect(plan(h)).toBe('แผนรับเงินปี 2569 4,000 บาท ยังไม่ได้รับ 1 งวด | ถึงกำหนดเดือนนี้ 4,000 ปี 2572 อีก 5,000 ธ.ค.');
  });
  it('nothing near: how many, and the day of the first', () => {
    const h = page(tracker({ a: { p: { forecast: 9000, year: '2570' }, pays: { PAY1: { amt: 5000, due: '2027-03-15' }, PAY2: { amt: 4000, due: '2027-02-10' } } } }), { slYear: '2570' });
    expect(plan(h)).toBe('แผนรับเงินปี 2570 9,000 บาท ยังไม่ได้รับ 2 งวด | เริ่ม 10 ก.พ. 2570 ก.พ. มี.ค.');
  });
  it('nothing to come at all: said, and nothing drawn', () => {
    const h = page(tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 9000, due: '2026-12-01', rcv: '2026-12-01' } } } }));
    expect(plan(h)).toBe('แผนรับเงินปี 2569 0 บาท ไม่มีงวดที่รอรับในปีนี้');
    expect(said(card(h, 'แผนรับเงินปี'))).toBeUndefined();
  });
});

describe('ยังไม่กำหนดวันรับ', () => {
  const und = (h: string) => card(h, 'ยังไม่กำหนดวันรับ');
  const C: Job = { p: { forecast: 60000 } }, D: Job = { p: { forecast: 500 } };
  it('every job of it in a list, the most money first, each opening its job (owner, 29 Dec 2569: "ถ้าตรงนี้มี10 งานก้จะมี 10 กราฟเลยหรอ", then แบบรายชื่อ)', () => {
    expect(buttons(und(page(tracker({ b: B, c: C }))))).toEqual(['กำหนดวันรับ', 'Company C 60,000', 'Company B 8,000']);
    expect(words(und(page(tracker({ b: B, c: C, d: D }))))).toBe('ยังไม่กำหนดวันรับ 68,500 บาท กำหนดวันรับ 3 งาน | ยังไม่อยู่ในแผนรับเงิน Company C 60,000 Company B 8,000 Company D 500');
    const ten = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['j' + i, { p: { forecast: 1000 * (i + 1) } }]));
    expect(buttons(und(page(tracker(ten))))).toHaveLength(11);
  });
  it('the sum of the jobs in whole baht, each job’s own to the satang, as in the list of who owes', () => {
    const h = page(tracker({ b: { p: { forecast: 8000.25 } }, c: { p: { forecast: 60000.5 } } }));
    expect(words(und(h))).toBe('ยังไม่กำหนดวันรับ 68,001 บาท กำหนดวันรับ 2 งาน | ยังไม่อยู่ในแผนรับเงิน Company C 60,000.5 Company B 8,000.25');
    expect(words(h)).toMatch(/ Company C ยังไม่กำหนดวันรับ 60,000\.5 .*Company B ยังไม่กำหนดวันรับ 8,000\.25 /);
  });
  it('a name too long for its line is said in full, with what a press opens', () => {
    const tips = (h: string) => [...und(h).matchAll(/<button[^>]*class="cfk-u"[^>]*title="([^"]*)"/g)].map((m) => m[1]);
    const long = { b: { p: { ...B.p, client: 'บริษัท ตัวอย่างชื่อยาวมาก จำกัด (สาขาทดสอบ)' } } };
    expect(tips(page(tracker(long)))).toEqual(['บริษัท ตัวอย่างชื่อยาวมาก จำกัด (สาขาทดสอบ) | กำหนดวันรับ']);
    expect(tips(page(tracker(long), {}, VIEW))).toEqual(['บริษัท ตัวอย่างชื่อยาวมาก จำกัด (สาขาทดสอบ) | เปิดรายละเอียด']);
  });
  it('money that has come in without its day is owed by nobody: said apart, with the way to it, and not in the sum', () => {
    // typed as received, with no day: 2,000 of a job that still owes 7,000, and all of another one's 5,000
    const E: Job = { p: { forecast: 9000, actual: 2000 } }, F: Job = { p: { forecast: 5000, actual: 5000 } };
    const c = und(page(tracker({ b: B, e: E, f: F })));
    expect(words(c)).toBe('ยังไม่กำหนดวันรับ 15,000 บาท กำหนดวันรับ 2 งาน | ยังไม่อยู่ในแผนรับเงิน | รับแล้วแต่ไม่มีวันที่ 7,000 Company B 8,000 Company E 7,000');
    expect(buttons(c)).toContain('รับแล้วแต่ไม่มีวันที่ 7,000 [false]');
    expect(buttons(und(page(tracker({ b: B, e: E, f: F }), { slCashShow: 'noday' })))).toContain('รับแล้วแต่ไม่มีวันที่ 7,000 [true]');
    // nothing else on the card
    expect(words(und(page(tracker({ f: F }))))).toBe('ยังไม่กำหนดวันรับ 0 บาท รับแล้วแต่ไม่มีวันที่ 5,000');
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
  it('none through a filter: said of the jobs it lets through, not of all of the year’s', () => {
    const s = tracker({ a: { ...A, p: { ...A.p, resp: 'มกร' } }, b: B });
    const of = (who: string, y = '2569') => words(und(page(s, { slYear: y, slCashF: { resp: { v: [who] } } })));
    expect(of('มกร')).toBe('ยังไม่กำหนดวันรับ 0 บาท งานปี 2569 ตามตัวกรองมีวันรับครบแล้ว');
    expect(of('มกร', '2570')).toBe('ยังไม่กำหนดวันรับ 0 บาท ไม่มีงานปี 2570 ตามตัวกรอง');
    expect(of('ไม่มีใคร')).toBe('ยังไม่กำหนดวันรับ 0 บาท ไม่มีงานปี 2569 ตามตัวกรอง');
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
    // (however little more)
    expect(words(net(page(tracker({ a: { ...A, exps: [{ amt: 50100 }] } }))))).toBe('คงเหลือสุทธิ -100 บาท เงินออก จ่ายแล้ว 50,100 | ค้างจ่าย 0 จ่ายมากกว่าเงินที่รับ');
    expect(words(net(page(tracker({ a: A }), { slYear: '2570' })))).toBe('คงเหลือสุทธิ 0 บาท เงินออก จ่ายแล้ว 0 | ค้างจ่าย 0 ยังไม่มีเงินเข้าในปีนี้');
  });
});

describe('jobs still without an answer that already have installments (owner, 29 Dec 2569: yes to "ไม่นับ แต่แสดงเป็นอีกยอดแยกกัน")', () => {
  const ask = (h: string) => /<details class="asm[\s\S]*?<\/details>/.exec(h)?.[0] || '';
  const C: Job = { res: '', p: { client: 'บริษัท ทดสอบ จำกัด' }, pays: { PAY1: { amt: 40000, due: '2027-01-31' }, PAY2: { amt: 60000.5, due: '2027-03-31' } } };
  const D: Job = { res: '', pays: { PAY: { amt: 5000, due: '2027-02-15' } } };
  const N: Job = { res: '', pays: { PAY: { amt: 7000 } } }, R: Job = { res: '', pays: { PAY1: { amt: 100, rel: 0 }, PAY2: { amt: 200, rel: 30 } } };
  it('are a sum of their own, said not to be in ค้างรับ, and open to whose it is and when', () => {
    const c = ask(page(tracker({ a: A, c: C, d: D, n: N }), { slYear: '2570' }));
    expect(words(c)).toBe('งานที่ยังรอผล 2 งาน ตั้งงวดเงินไว้แล้ว | ไม่นับในค้างรับ | ปี 2569 อีก 7,000 105,001 บาท ทดสอบ 2 งวด | เริ่ม 31 ม.ค. 2570 100,000.5 Company D กำหนดรับ 15 ก.พ. 2570 5,000');
    // (in more years than one other: their sum)
    expect(words(ask(page(tracker({ c: C, d: D, n: N, m: { res: '', pays: { PAY: { amt: 1000, due: '2028-05-01' } } } }), { slYear: '2570' })))).toContain('ไม่นับในค้างรับ | ปีอื่นอีก 8,000 105,001 บาท');
    // it is closed until it is asked for; many of them scroll in the card (owner, 29 Dec: "ใช้เป็นแบบ scoll bar แทนได้มั้ย")
    expect(c).toMatch(/^<details class="asm">/);
    expect(c).toMatch(/<div class="scr asm-l"><div class="scr-x"><div role="list" aria-label="งานที่ยังรอผล">(<div role="listitem">.*?<\/div>){2}/);
  });
  it('their row is told by its name alone too, with no icon on it', () => {
    const c = ask(page(tracker({ n: N })));
    expect(words(c)).toMatch(/^งานที่ยังรอผล 1 งาน/);
    expect(c).not.toContain('viewBox="0 0 24 24"');
  });
  it('without a day they are in the year of their job; a day counted from the answer is said so', () => {
    expect(words(ask(page(tracker({ n: N }))))).toBe('งานที่ยังรอผล 1 งาน ตั้งงวดเงินไว้แล้ว | ไม่นับในค้างรับ 7,000 บาท Company N ยังไม่กำหนดวันรับ 7,000');
    expect(words(ask(page(tracker({ r: R }))))).toContain('Company R 2 งวด | เริ่มเมื่อได้งาน 300');
    expect(words(ask(page(tracker({ r: { ...R, pays: { PAY1: { amt: 100, rel: 30 }, PAY2: { amt: 200, rel: 60 } } } }))))).toContain('Company R 2 งวด | เริ่ม 30 วันหลังได้งาน 300');
    expect(words(ask(page(tracker({ r: { ...R, pays: { PAY: { amt: 200, rel: 30 } } } }))))).toContain('Company R 30 วันหลังได้งาน 200');
  });
  it('a joint quotation’s says so in its tip, and through a person’s filter how much of it the sum is of', () => {
    const s = tracker({ h: { res: '', p: { client: 'Company P', forecast: 60000 }, pays: { PAY: { amt: 60000, due: '2027-01-29' } } }, m1: { res: '' }, m2: { res: '', p: { resp: 'มกร' } }, m3: { res: '', p: { resp: 'มกร' } } });
    s.jqt = { h: { title: 'CFP', at: AT, by: 'x' } };
    s.jqm = Object.fromEntries(['m1', 'm2', 'm3'].map((m, i) => [`h/${m}`, { share: null, pct: i ? null : 50, at: `2026-10-01T03:00:0${i}.000Z`, by: 'x' }]));
    const all = ask(page(s, { slYear: '2570' })), part = ask(page(s, { slYear: '2570', slCashF: { resp: { v: ['มกร'] } } }));
    expect(words(all)).toMatch(/ Company P กำหนดรับ 29 ม\.ค\. 2570 60,000$/);
    expect(all).toContain('title="Company P | ใบเสนอราคาร่วม 3 บริษัท"');
    expect(words(part)).toMatch(/ Company P ส่วนของ 2 บริษัท \| กำหนดรับ 29 ม\.ค\. 2570 30,000$/);
    expect(part).toContain('title="Company P | ใบเสนอราคาร่วม 3 บริษัท | ส่วนของ 2 บริษัท"');
  });
  it('their box, and the one of the jobs without a day, can be scrolled by the keyboard where no line of it opens a job', () => {
    const s = tracker({ n: N, u: { pays: { PAY: { amt: 900 } } } }), box = (h: string) => [...h.matchAll(/<div class="scr (asm-l|cfk-us)"><div class="scr-x"([^>]*)>/g)].map((m) => m[1] + m[2]).sort();
    expect(box(page(s, {}, VIEW))).toEqual(['asm-l', 'cfk-us']);
    expect(box(page(s, {}, VIEW.filter((k) => k !== 'view.sales')))).toEqual(['asm-l tabindex="0" role="group" aria-label="งานที่ยังรอผล"', 'cfk-us tabindex="0" role="group" aria-label="งานที่ยังไม่กำหนดวันรับ"']);
  });
  it('change no other sum of the page', () => {
    for (const y of ['2569', '2570']) {
      const all = page(tracker({ a: A, b: B, c: C, d: D, n: N }), { slYear: y }), without = page(tracker({ a: A, b: B }), { slYear: y });
      expect(ask(all), y).not.toBe('');
      expect(words(all.replace(ask(all), '')), y).toBe(words(without));
    }
  });
  it('none in the year: nothing is there, and none in all neither', () => {
    expect(ask(page(tracker({ a: A, c: C }), { slYear: '2569' }))).toBe('');
    expect(ask(page(tracker({ a: A, b: B })))).toBe('');
  });
  it('a line opens its job for those who may see jobs', () => {
    const lines = (caps: CapId[]) => buttons(ask(page(tracker({ d: D }), { slYear: '2570' }, caps)));
    expect(lines(VIEW)).toEqual(['Company D กำหนดรับ 15 ก.พ. 2570 5,000']);
    expect(lines(VIEW.filter((k) => k !== 'view.sales'))).toEqual([]);
  });
});
