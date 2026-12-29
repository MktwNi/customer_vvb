/**
 * การเงินรวม › ภาพรวม in the look of Cashflow (owner, 29 Dec 2569: "ภาพรวมปรับหน่อยน่ะครับ กลายเป็นไม่ค่อยสวยไปเลย ถ้าเทียบกับแคชโฟลว์"): its
 * cards, the money in of each kind of job by quarter, and what to chase, in few words ("ตัวหนังสือมันเยอะไปจนไม่อยากอ่าน"). Made-up
 * companies and amounts; react-dom/server, no DOM.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Money } from './Money';
import type { SelectProps } from '../components/Select';
import type { MoneyCards } from '../components/MoneyCards';
import type { MoneyFollow } from '../components/MoneyFollow';
import { KindTable, type MoneyKinds } from '../components/MoneyKinds';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, type Deal, type PayLine, type SalesState } from '../lib/sales';
import { makeProject, type ProjRec } from '../lib/consult';
import type { JobExp } from '../lib/expense';
import { CAP_IDS, type CapId, type CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';

/** The page's state beside its start; what it would change (`sets`) and where it would go (`gone`); its year list; what each part
 *  of it was given, to press what there is no DOM here to press. */
const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, sets: [] as Partial<UIState>[], gone: [] as unknown[][], lists: {} as Record<string, SelectProps<string>>, cards: {} as Parameters<typeof MoneyCards>[0], kinds: {} as Parameters<typeof MoneyKinds>[0], follow: {} as Parameters<typeof MoneyFollow>[0] }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui }, set: (p) => void at.sets.push(typeof p === 'function' ? p(c.ui) : p), go: (...a) => void at.gone.push(a) };
  };
  return { ...m, useApp };
});
vi.mock('../components/Select', async (importOriginal) => {
  const m = await importOriginal<typeof import('../components/Select')>();
  const Select: typeof m.Select = (p) => ((at.lists[p.label] = p as unknown as SelectProps<string>), m.Select(p));
  return { ...m, Select };
});
vi.mock('../components/MoneyCards', async (importOriginal) => {
  const m = await importOriginal<typeof import('../components/MoneyCards')>();
  return { ...m, MoneyCards: ((p) => ((at.cards = p), m.MoneyCards(p))) as typeof m.MoneyCards };
});
vi.mock('../components/MoneyKinds', async (importOriginal) => {
  const m = await importOriginal<typeof import('../components/MoneyKinds')>();
  return { ...m, MoneyKinds: ((p) => ((at.kinds = p), m.MoneyKinds(p))) as typeof m.MoneyKinds };
});
vi.mock('../components/MoneyFollow', async (importOriginal) => {
  const m = await importOriginal<typeof import('../components/MoneyFollow')>();
  return { ...m, MoneyFollow: ((p) => ((at.follow = p), m.MoneyFollow(p))) as typeof m.MoneyFollow };
});

const TODAY = '2026-12-29', AT = '2026-10-01T03:00:00.000Z';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
afterAll(() => void vi.unstubAllEnvs());
const on = (day: string) => void vi.setSystemTime(new Date(`${day}T05:00:00Z`));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  on(TODAY);
});
afterEach(() => {
  at.ui = {};
  vi.useRealTimers();
});

interface Job { p?: Partial<Deal>; won?: string; pays?: Record<string, Partial<PayLine>>; exps?: Partial<JobExp>[] }
/** Jobs of 2569, each won unless said otherwise, with the installments and the expenses given. */
function tracker(jobs: Record<string, Job>): SalesState {
  const s = emptySales();
  s.pays = {};
  Object.entries(jobs).forEach(([id, j], i) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: '2569', section: 'Partner', resp: 'ทดสอบ', order: i, ...j.p }, 'ทดสอบ', AT);
    s.steps[`${id}/CLOSED DEAL`] = { d: '2026-11-03', n: j.won ?? 'YES' };
    for (const [k, l] of Object.entries(j.pays || {})) s.pays![`${id}/${k}`] = { amt: 0, pct: null, due: '', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: AT, by: 'ทดสอบ', ...l };
    (j.exps || []).forEach((x, k) => ((s.exp ??= {})[`${id}/e${k}`] = { c: 'ค่าเดินทาง', amt: 0, d: '2026-12-10', paid: '2026-12-11', at: AT, by: 'ทดสอบ', ...x }));
  });
  return s;
}
const URL = 'https://script.google.com/macros/s/x/exec';
/** The page on ภาพรวม; `caps`: signed in with these rights, else this browser's own tracker; `projects`: of งานที่ปรึกษา. */
function page(s: SalesState, ui: Partial<UIState> = {}, caps?: CapId[], projects: ProjRec[] = []) {
  Object.assign(at, { ui: { mnTab: 'sum', slYear: '2569', ...ui }, sets: [], gone: [], lists: {} });
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  e.cproj = Object.fromEntries(projects.map((x) => [x.id, x]));
  if (caps) {
    e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
    e.session = { url: URL, u: 'u1', name: 'ผู้ใช้', role: 'viewer', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'viewer', caps: Object.fromEntries(caps.map((k) => [k, 'all'])) as CapSet } as Session;
  }
  return renderToStaticMarkup(<AppProvider engine={e}><Money /></AppProvider>).replace(/<!-- -->/g, '');
}
const VIEW: CapId[] = ['view.sales', 'view.plan', 'view.money', 'view.cash', 'docs.open'];
const ALL = CAP_IDS.filter((k) => k !== 'set.users' && k !== 'set.data');

/** What a piece of markup says; `sr`: with what only a screen reader reads. */
const words = (h: string, sr = false) => {
  const said = sr ? h : h.replace(/<(\w+) class="sr-only">[^<]*<\/\1>/g, ' ');
  return said.replace(/<(svg|span class="co-ava)[\s\S]*?<\/(svg|span)>/g, ' ').replace(/<wbr\/>/g, '').replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
};
const buttons = (h: string) => [...h.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => /aria-label="([^"]*)"/.exec(m[1])?.[1] || words(m[2]));
const years = (h: string) => /<button[^>]*class="sel-btn head[\s\S]*?<\/button>/.exec(h)?.[0] || '';

/** cs: 100,000 won in 2569, half in, 20,000 late since 19 Dec, 30,000 due on 20 Jan 2570. vv: 60,000, all in. tr: 8,000 without a plan. */
const A: Job = { p: { forecast: 100000, service: ['CFO'] }, pays: { PAY1: { amt: 50000, due: '2026-10-08', rcv: '2026-10-08' }, PAY2: { amt: 20000, due: '2026-12-19' }, PAY3: { amt: 30000, due: '2027-01-20' } } };
const B: Job = { p: { forecast: 60000, service: ['VVB'] }, pays: { PAY1: { amt: 60000, due: '2026-03-05', rcv: '2026-03-05' } } };
const C: Job = { p: { forecast: 8000, service: ['Course Training'] } };
const ABC = () => tracker({ a: A, b: B, c: C });
/** A consulting project typed in with no job. */
const typedIn = (start: string, budget: number) => makeProject({ id: 'p1', name: 'โครงการทดสอบ', client: 'บริษัททดสอบ', gid: null, deal: '', owner: 'ทดสอบ', tpl: 'cfo', start, budget, at: AT, by: 'ทดสอบ' });

describe('the head of the page', () => {
  it('its title, and in few words what the years of the figures go by', () => {
    const h = page(ABC());
    expect(h).toContain('<h1 id="page-title">การเงินรวม ปี 2569</h1>');
    expect(words(/<h1[\s\S]*?<p>([\s\S]*?)<\/p>/.exec(h)![1])).toBe('มูลค่านับตามปีของงาน | เงินเข้านับตามวันที่รับ');
  });
  it('one button for the year, Cashflow’s own: the same years, and one year for both tabs', () => {
    const h = page(ABC(), { slYear: '2570' });
    expect(words(years(h))).toBe('ปี 2570');
    expect(h).toContain('การเงินรวม ปี 2570');
    const list = at.lists['ปี (พ.ศ.)'];
    expect(list.options.map((o) => o.v)).toEqual(['2570', '2569']);
    list.onChange!('2569');
    expect(at.sets).toEqual([{ slYear: '2569' }]);
    // (the filter of Cashflow's own list does not narrow what the years say here)
    page(ABC(), { slYear: '2570', slCashF: { resp: { v: ['ไม่มีใคร'] } } });
    expect(at.lists['ปี (พ.ศ.)'].options).toEqual(list.options);
  });
  it('a consulting project typed in with no job is counted in the year it starts: that year is in the list, and the foot says so', () => {
    const own = [typedIn('2028-02-01', 80000)];
    const foot = (h: string) => words(/<p class="mn-foot">[\s\S]*?<\/p>/.exec(h)![0]), list = () => at.lists['ปี (พ.ศ.)'].options.map((o) => o.v);
    expect(foot(page(ABC(), {}, undefined, own))).toBe('ตัวเลขจาก Sales Tracker ณ 29 ธ.ค. 2569');
    expect(list()).toEqual(['2571', '2570', '2569']);
    const h = page(ABC(), { slYear: '2571' }, undefined, own);
    expect(words(cards(h)[0])).toContain('มูลค่างานที่ได้ ปี 2571 80,000 บาท 1 งาน');
    expect(foot(h)).toBe('ตัวเลขจาก Sales Tracker และโครงการที่กรอกเองในงานที่ปรึกษา ณ 29 ธ.ค. 2569');
    // (an account without the right to งานที่ปรึกษา gets neither its money nor its year)
    page(ABC(), {}, VIEW, own);
    expect(list()).toEqual(['2570', '2569']);
  });
});

/** The cards, in their order. */
const cards = (h: string) => (/<section class="cfk[\s\S]*?<\/section>/.exec(h)?.[0] || '').split(/(?=<div class="cfk-c)/).slice(1);

describe('the cards of the year', () => {
  it('five: the value of the jobs won first and biggest, then received, owed, due soon and what is left', () => {
    expect(cards(page(ABC())).map((c) => words(c))).toEqual([
      'มูลค่างานที่ได้ ปี 2569 168,000 บาท 3 งาน งานที่ปรึกษา 100,000 1 งาน งานทวนสอบ 60,000 1 งาน อบรมและอื่น ๆ 8,000 1 งาน',
      'รับแล้ว ปี 2569 110,000 บาท 2 งวด',
      'ค้างรับ ปี 2569 28,000 บาท เลยกำหนด 20,000 ยังไม่กำหนดวันรับ 8,000',
      'ถึงกำหนดใน 30 วัน 30,000 บาท 1 งวด | ครบกำหนด 20 ม.ค. 2570 ม.ค.',
      'คงเหลือหลังหักค่าใช้จ่าย 110,000 บาท ค่าใช้จ่ายที่จ่ายแล้ว 0 เหลือ 100% ของเงินที่รับ',
    ]);
  });
  it('each is told by its name alone, with no icon on it (owner: "ไม่ชอบ ไอคอนเลยครับ … ไม่สวยเลยเหมือน ai เกินไป")', () => {
    const cs = cards(page(ABC()));
    expect(cs).toHaveLength(5);
    expect(cs.filter((c) => c.includes('viewBox="0 0 24 24"')).map((c) => words(c))).toEqual([]);
  });
  it('who may not see the jobs’ expenses has four, and nothing of money out', () => {
    const h = page(tracker({ a: { ...A, exps: [{ amt: 9000 }] } }), {}, VIEW);
    expect(cards(h)).toHaveLength(4);
    expect(h).toContain('<section class="cfk three"');
    expect(words(h)).not.toMatch(/ค่าใช้จ่าย|คงเหลือ|9,000/);
  });
});

describe('the big card', () => {
  const big = (h: string) => cards(h)[0];
  const parts = (h: string) => [...(/<div class="mo-line"[\s\S]*?<\/div>/.exec(big(h))?.[0] || '').matchAll(/flex:([\d.]+)/g)].map((m) => +m[1]);
  it('its sum is fitted to its room, and one line under it shows how much of it each kind is', () => {
    // (as wide as "12,000,000" is; one below a million is set no larger than a million)
    expect(big(page(tracker({ b: { ...B, p: { ...B.p, forecast: 12000000 } } })))).toMatch(/--em:5.38/);
    expect(big(page(ABC()))).toMatch(/--em:4.6"/);
    expect(parts(page(ABC()))).toEqual([100000, 60000, 8000]);
    // a kind with no value has its tile, no part of the line
    const h = page(tracker({ b: B }));
    expect(parts(h)).toEqual([60000]);
    expect(words(big(h))).toContain('งานที่ปรึกษา 0 0 งาน');
  });
  it('a year no job was won in yet says so, and shows the newest year with some, a press away', () => {
    const h = page(ABC(), { slYear: '2570' });
    expect(words(big(h))).toBe('มูลค่างานที่ได้ ปี 2570 0 บาท ยังไม่มีงานที่ได้ในปีนี้ ปี 2569 ได้งาน 168,000 บาท 3 งาน ดูปี 2569');
    expect(parts(h)).toEqual([]);
    at.cards.goYear('2569');
    expect(at.sets).toEqual([{ slYear: '2569' }]);
  });
  it('jobs with no value typed in yet: said beside how many they are, and the newest year with a value shown as for a year with none', () => {
    const own = [typedIn('2027-01-27', 0)], h = page(ABC(), { slYear: '2570' }, undefined, own);
    expect(words(big(h))).toBe('มูลค่างานที่ได้ ปี 2570 0 บาท 1 งาน | ยังไม่ใส่มูลค่า ปี 2569 ได้งาน 168,000 บาท 3 งาน ดูปี 2569');
    // (a year after it passes over it too)
    expect(words(big(page(ABC(), { slYear: '2571' }, undefined, own)))).toBe('มูลค่างานที่ได้ ปี 2571 0 บาท ยังไม่มีงานที่ได้ในปีนี้ ปี 2569 ได้งาน 168,000 บาท 3 งาน ดูปี 2569');
    // no year before it has a value: its own jobs by kind
    expect(words(big(page(tracker({}), { slYear: '2570' }, undefined, own)))).toBe('มูลค่างานที่ได้ ปี 2570 0 บาท 1 งาน | ยังไม่ใส่มูลค่า งานที่ปรึกษา 0 1 งาน งานทวนสอบ 0 0 งาน อบรมและอื่น ๆ 0 0 งาน');
    // one with a value in the year: its sum and its kinds
    expect(words(big(page(ABC(), {}, undefined, [typedIn('2026-11-01', 0)])))).toMatch(/^มูลค่างานที่ได้ ปี 2569 168,000 บาท 4 งาน งานที่ปรึกษา 100,000 2 งาน /);
  });
  it('nothing won in any year: no more than that', () => {
    expect(words(big(page(tracker({ a: { ...A, won: 'รอ' } }))))).toBe('มูลค่างานที่ได้ ปี 2569 0 บาท ยังไม่มีงานที่ได้ในปีนี้');
  });
  it('is dark, as it was on the page before ("สีเข้มๆเหมือนก่อนหน้านี้"): white reads on all of its ground, and each kind stands out from it', () => {
    const [css, tokens] = ['money.css', 'index.css'].map((f) => readFileSync(join(__dirname, '..', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''));
    const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((n, c, i) => n + c * [0.2126, 0.7152, 0.0722][i], 0);
    const apart = (dark: string, light: string) => (lum(light) + 0.05) / (lum(dark) + 0.05);
    // the light in its corner, and the two ends of the ground, where the kinds are
    expect(/\.mo \.cfk-c\.big\{[^}]*background:([^;}]*)/.exec(css)?.[1]).toBe('var(--deep)');
    const ground: string[] = (/--deep:([^;]*);/.exec(tokens)?.[1] ?? '').match(/#[0-9A-F]{6}/gi) ?? [];
    const ends = ground.slice(1);
    expect(ends).toHaveLength(2);
    for (const g of ground) expect(apart(g, '#FFFFFF')).toBeGreaterThan(7);
    for (const k of ['cs', 'vv', 'tr']) for (const g of ends) expect(apart(g, new RegExp(`\\.big \\.k-${k}\\{--k:(#[0-9A-F]{6})`, 'i').exec(css)![1])).toBeGreaterThan(3);
  });
});

describe('รับแล้ว', () => {
  const got = (h: string) => cards(h)[1];
  it('what has come in so far, a dot a month up to the one today is in', () => {
    on('2026-10-20');
    expect(got(page(ABC())).match(/class="mo-up"/g)).toHaveLength(10);
  });
  it('a year with nothing in yet says so and draws nothing', () => {
    const h = page(ABC(), { slYear: '2570' });
    expect(words(got(h))).toBe('รับแล้ว ปี 2570 0 บาท ยังไม่มีเงินเข้าในปีนี้');
    expect(got(h)).not.toContain('mo-run');
  });
  it('money marked as received on a day still to come (a slip of the year): said, with no line to draw yet', () => {
    const h = page(tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 9000, due: '2027-02-01', rcv: '2027-02-01' } } } }), { slYear: '2570' });
    expect(words(got(h))).toBe('รับแล้ว ปี 2570 9,000 บาท 1 งวด');
    expect(got(h)).not.toContain('mo-run');
  });
});

describe('ค้างรับ', () => {
  const owed = (h: string) => cards(h)[2];
  /** Its line: each part with its share. */
  const line = (h: string) => [...owed(h).matchAll(/<i class="(\w+)" style="flex:([\d.]+)/g)].map((m) => `${m[1]} ${m[2]}`);
  it('one line in its parts: late, still to come, without a date', () => {
    const s = tracker({ a: A, c: C, d: { p: { forecast: 5000 }, pays: { PAY1: { amt: 5000, due: '2026-12-31' } } } });
    expect(line(page(s))).toEqual(['late 20000', 'wait 5000', 'undated 8000']);
    expect(words(owed(page(s)))).toBe('ค้างรับ ปี 2569 33,000 บาท เลยกำหนด 20,000 รอรับตามแผน 5,000 ยังไม่กำหนดวันรับ 8,000');
  });
  it('a part of nothing is not named', () => {
    expect(words(owed(page(tracker({ a: A }))))).toBe('ค้างรับ ปี 2569 20,000 บาท เลยกำหนด 20,000');
    expect(words(owed(page(tracker({ c: C }))))).toBe('ค้างรับ ปี 2569 8,000 บาท ยังไม่มีงวดที่เลยกำหนด ยังไม่กำหนดวันรับ 8,000');
  });
  it('what an earlier year still owes is a press away, in Cashflow’s words and as that year’s own card has it', () => {
    const h = page(ABC(), { slYear: '2570' });
    expect(words(owed(h))).toBe('ค้างรับ ปี 2570 30,000 บาท ปี 2569 ค้างรับ 28,000 รอรับตามแผน 30,000');
    expect(words(owed(page(ABC())))).toContain('ค้างรับ ปี 2569 28,000 บาท');
    expect(buttons(owed(h))).toEqual(['ปี 2569 ค้างรับ 28,000']);
    // …beside what is late in the year itself; every year before it in one. Red is for what is late alone, not for a year
    on('2027-03-01');
    const s = tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 1000, due: '2025-12-01' }, PAY2: { amt: 3000, due: '2026-12-01' }, PAY3: { amt: 5000, due: '2027-02-01' } } } }), now = owed(page(s, { slYear: '2570' }));
    expect(words(now)).toBe('ค้างรับ ปี 2570 5,000 บาท เลยกำหนด 5,000 | ปี 2568-2569 ค้างรับ 4,000');
    expect([...now.matchAll(/<span class="t-bad">([\s\S]*?)<\/span>/g)].map((m) => words(m[1]))).toEqual(['เลยกำหนด 5,000']);
    expect(words(owed(page(s, { slYear: '2571' })))).toBe('ค้างรับ ปี 2571 0 บาท ปี 2568-2570 ค้างรับ 9,000');
  });
  it('nothing owed in the year says so', () => {
    const h = page(tracker({ b: B }));
    expect(words(owed(h))).toBe('ค้างรับ ปี 2569 0 บาท ไม่มียอดค้างรับในปีนี้');
    expect(line(h)).toEqual([]);
  });
});

describe('ถึงกำหนดใน 30 วัน', () => {
  const soon = (h: string) => cards(h)[3];
  const said = (h: string) => /role="img" aria-label="([^"]*)"/.exec(soon(h))?.[1];
  it('how much and how many, the first of them; its bars: when the plan brings money, and how much of that within the 30 days', () => {
    const s = tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 1000, due: '2026-12-31' }, PAY2: { amt: 3000, due: '2027-01-10' }, PAY3: { amt: 5000, due: '2027-01-30' } } } });
    expect(words(soon(page(s)))).toBe('ถึงกำหนดใน 30 วัน 4,000 บาท 2 งวด | งวดแรก 31 ธ.ค. 2569 ธ.ค. ม.ค.');
    expect(said(page(s))).toBe('แผนรับเงินที่จะถึงกำหนด: ธันวาคม 2569 1,000 | มกราคม 2570 8,000 ใน 30 วัน 3,000');
  });
  it('nothing in the 30 days: the next one after them', () => {
    const s = tracker({ a: { p: { forecast: 9000 }, pays: { PAY1: { amt: 9000, due: '2027-02-10' } } } });
    expect(words(soon(page(s)))).toBe('ถึงกำหนดใน 30 วัน 0 บาท งวดถัดไป 10 ก.พ. 2570 | 9,000 บาท ก.พ.');
  });
  it('nothing to come at all', () => {
    expect(words(soon(page(tracker({ b: B, c: C }))))).toBe('ถึงกำหนดใน 30 วัน 0 บาท ไม่มีงวดที่รอรับ');
    expect(said(page(tracker({ b: B, c: C })))).toBeUndefined();
  });
});

describe('คงเหลือหลังหักค่าใช้จ่าย', () => {
  const left = (h: string) => words(cards(h)[4]);
  it('what the jobs’ expenses paid leave of the money received', () => {
    expect(left(page(tracker({ b: { ...B, exps: [{ amt: 15000 }] } })))).toBe('คงเหลือหลังหักค่าใช้จ่าย 45,000 บาท ค่าใช้จ่ายที่จ่ายแล้ว 15,000 เหลือ 75% ของเงินที่รับ');
    expect(left(page(tracker({ b: { ...B, exps: [{ amt: 70000 }] } })))).toBe('คงเหลือหลังหักค่าใช้จ่าย -10,000 บาท ค่าใช้จ่ายที่จ่ายแล้ว 70,000 จ่ายมากกว่าเงินที่รับ');
    expect(left(page(ABC(), { slYear: '2570' }))).toBe('คงเหลือหลังหักค่าใช้จ่าย 0 บาท ค่าใช้จ่ายที่จ่ายแล้ว 0 ยังไม่มีเงินเข้าในปีนี้');
    // a loss too small to be a percent is a loss still
    expect(left(page(tracker({ b: { ...B, exps: [{ amt: 60100 }] } })))).toBe('คงเหลือหลังหักค่าใช้จ่าย -100 บาท ค่าใช้จ่ายที่จ่ายแล้ว 60,100 จ่ายมากกว่าเงินที่รับ');
  });
});

/** เงินเข้ารายไตรมาส: its card; the quarters of its chart; the columns of one, each with how high it stands and what is written over it. */
const chart = (h: string) => /<section class="mo-card"[\s\S]*?<\/section>/.exec(h)?.[0] || '';
const quarters = (h: string) => chart(h).split(/(?=<div class="mo-q[ "])/).slice(1);
const columns = (q: string) =>
  q.split(/(?=<span class="mo-col )/).slice(1).map((c) => {
    const part = (cls: string, name: string) => { const m = new RegExp(`<i class="${cls}" style="height:([\\d.]+)%"`).exec(c); return m ? `${name} ${Math.round(+m[1])}%` : ''; };
    return [/mo-col k-(\w+)/.exec(c)![1], part('got', 'รับแล้ว'), part('plan', 'แผน'), words(/<em>[\s\S]*?<\/em>/.exec(c)?.[0] || '')].filter(Boolean).join(' ');
  });

describe('เงินเข้ารายไตรมาส', () => {
  it('a column for each kind of job side by side in every quarter, to compare them by, as before (owner: "ใช้แบบเดิมก็ดีน่ะครับ ที่เปรียบเทียบบริการให้เห็น")', () => {
    const q = quarters(page(ABC()));
    expect(q.map(columns)).toEqual([
      ['cs', 'vv รับแล้ว 86% 60K', 'tr'],
      ['cs', 'vv', 'tr'],
      ['cs', 'vv', 'tr'],
      // what is only planned stands on what came in, paler, and is written apart
      ['cs รับแล้ว 71% แผน 29% +20K 50K', 'vv', 'tr'],
    ]);
    expect(q.map((x) => words(/<div class="mo-qn"[\s\S]*?<\/div>/.exec(x)![0]))).toEqual(['ไตรมาส 1 60,000', 'ไตรมาส 2 0', 'ไตรมาส 3 0', 'ไตรมาส 4 50,000']);
  });
  it('few words over it: what it is, whose columns they are, and only with money still to come what the paler part is', () => {
    const head = (h: string) => words(/<div class="mo-h"[\s\S]*?(?=<div class="mo-ch")/.exec(chart(h))![0].replace(/<span id="mn-help-t"[\s\S]*?<\/span><\/span>/, ''));
    expect(head(page(ABC()))).toBe('เงินเข้ารายไตรมาส ? ดูเป็นตาราง งานที่ปรึกษา งานทวนสอบ อบรมและอื่น ๆ สีอ่อนคือแผนรับเงิน');
    expect(head(page(tracker({ b: B })))).toBe('เงินเข้ารายไตรมาส ? ดูเป็นตาราง งานที่ปรึกษา งานทวนสอบ อบรมและอื่น ๆ');
  });
  it('a year with nothing in yet: a plan, called so in every place', () => {
    const h = page(ABC(), { slYear: '2570' });
    expect(words(chart(h))).toContain('แผนรับเงินรายไตรมาส');
    expect(words(chart(h))).not.toMatch(/เงินเข้ารายไตรมาส|สีอ่อน/);
    expect(columns(quarters(h)[0])).toEqual(['cs แผน 100% 30K', 'vv', 'tr']);
    expect(words(/<div class="mo-qn"[\s\S]*?<\/div>/.exec(quarters(h)[0])![0])).toBe('ไตรมาส 1 แผน 30,000');
  });
  it('a quarter says its money in words', () => {
    const said = (h: string) => quarters(h).map((q) => /role="img"[^>]* aria-label="([^"]*)"/.exec(q)?.[1]);
    expect(said(page(ABC()))).toEqual([
      'ไตรมาส 1 ม.ค.–มี.ค. 2569: งานทวนสอบ รับแล้ว 60,000',
      'ไตรมาส 2 เม.ย.–มิ.ย. 2569: ไม่มีเงินเข้า',
      'ไตรมาส 3 ก.ค.–ก.ย. 2569: ไม่มีเงินเข้า',
      'ไตรมาส 4 ต.ค.–ธ.ค. 2569: งานที่ปรึกษา รับแล้ว 50,000 เลยกำหนด 20,000',
    ]);
    const s = tracker({ a: A, c: { p: { forecast: 4000, service: ['Course Training'] }, pays: { PAY1: { amt: 1000, due: '2026-10-05', rcv: '2026-10-05' }, PAY2: { amt: 3000, due: '2026-12-31' } } } });
    expect(said(page(s))[3]).toBe('ไตรมาส 4 ต.ค.–ธ.ค. 2569: งานที่ปรึกษา รับแล้ว 50,000 เลยกำหนด 20,000 | อบรมและอื่น ๆ รับแล้ว 1,000 รอรับ 3,000');
  });
  it('a year with no money at all: no empty chart', () => {
    const h = page(tracker({ a: { p: { year: '2571', forecast: 1000 } } }), { slYear: '2571' });
    expect(quarters(h)).toEqual([]);
    expect(words(chart(h))).toBe('เงินเข้ารายไตรมาส ? งานที่ปรึกษา CFO, CFP, T-VER, LESS และบริการอื่นทั้งหมด รวมงานที่เปิดเป็นโครงการที่ปรึกษา และโครงการที่กรอกเอง งานทวนสอบ VVB-CFO, VVB-CFP, VVB-T-VER (และงาน VVB เดิม) อบรมและอื่น ๆ Course Training และงานที่ไม่ได้ระบุบริการ ดูเป็นตาราง ยังไม่มีเงินเข้าและแผนรับเงินในปีนี้');
  });
});

/** Its figures, as "ดูเป็นตาราง" shows them (there is no DOM here to press it in): the rows, and the sums of one, the quarters' and the year's. */
const table = () => renderToStaticMarkup(<KindTable {...at.kinds} />).replace(/<!-- -->/g, '');
const rows = (h = table()) => h.split(/(?=<li class="mo-kr)/).slice(1);
const sums = (row: string) => [...row.matchAll(/<dd[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => words(m[1]));

describe('its figures in a table', () => {
  it('a row a kind and one for all of them: received by quarter and in the year; what is only planned stands under it, called so', () => {
    page(ABC());
    expect(rows().map((r) => words(/<h3[\s\S]*?<\/h3>/.exec(r)![0]))).toEqual(['งานที่ปรึกษา', 'งานทวนสอบ', 'อบรมและอื่น ๆ', 'รวมทุกประเภท']);
    expect(rows().map(sums)).toEqual([
      ['0', '0', '0', '50,000 เลยกำหนด 20,000', '50,000 แผน 20,000'],
      ['60,000', '0', '0', '0', '60,000'],
      ['0', '0', '0', '0', '0'],
      ['60,000', '0', '0', '50,000 แผน 20,000', '110,000 แผน 20,000'],
    ]);
    // each sum is called by what it is for who does not see the columns
    expect(words(rows()[0], true)).toContain('ไตรมาส 4 ต.ค.–ธ.ค. 50,000');
    expect(words(rows()[0], true)).toContain('รับแล้วทั้งปี 50,000');
  });
  it('of a plan partly late, both are said', () => {
    page(tracker({ a: { p: { forecast: 12000, service: ['CFO'] }, pays: { PAY1: { amt: 5000, due: '2026-12-19' }, PAY2: { amt: 7000, due: '2026-12-31' } } } }));
    expect(sums(rows()[0])).toEqual(['0', '0', '0', '0 แผน 12,000 เลยกำหนด 5,000', '0 แผน 12,000']);
  });
  it('the services under each name, which opens them; a kind with no job in the year says so', () => {
    page(tracker({ a: A, c: C }));
    expect(rows().slice(0, 3).map((r) => words(/<h3[\s\S]*?<\/h3>([\s\S]*?)<\/div>/.exec(r)![1]))).toEqual(['CFO', 'ยังไม่มีงานที่ได้ในปีนี้', 'Course Training']);
    // (what a name opens is named by it only while it is there)
    expect(rows().slice(0, 3).every((r) => /<h3><button type="button" aria-expanded="false"><i/.test(r))).toBe(true);
    expect(table()).not.toContain('mo-sv"');
  });
  it('from there, on to where the money of that kind is worked on: by the rights of the account', () => {
    const way = (caps?: CapId[]) => {
      page(ABC(), {}, caps);
      return (['cs', 'vv', 'tr'] as const).map((k) => at.kinds.way(k)?.word);
    };
    expect(way()).toEqual(['ไปหน้าวางบิลของงานที่ปรึกษา', 'ดูใน Cashflow', 'ดูใน Cashflow']);
    // (without the right to the consulting page, that page would only say so)
    expect(way(VIEW)).toEqual(['ดูใน Cashflow', 'ดูใน Cashflow', 'ดูใน Cashflow']);
    expect(way(['view.money', 'view.sales', 'cs.view'])).toEqual(['ไปหน้าวางบิลของงานที่ปรึกษา', 'ดูใน Sales Tracker', 'ดูใน Sales Tracker']);
    expect(way(['view.money'])).toEqual([undefined, undefined, undefined]);
    page(ABC());
    at.kinds.way('cs')!.go();
    at.kinds.way('vv')!.go();
    expect(at.gone).toEqual([['consult', { csPage: 'bill', csProj: null }], ['money', { mnTab: 'cash' }]]);
  });
});

/** เงินที่ต้องตาม, and its lines. */
const follow = (h: string) => /<section class="mo-f[\s\S]*?<\/section>/.exec(h)?.[0] || '';
const lines = (h: string) => [...follow(h).matchAll(/<(button|div)[^>]*class="mo-fr[\s\S]*?<\/\1>/g)].map((m) => words(m[0]));

describe('เงินที่ต้องตาม', () => {
  it('all that is owed, of every year; of each amount no more than who, when and how much (owner: "ตัวหนังสือมันเยอะไปจนไม่อยากอ่าน")', () => {
    const h = page(ABC());
    expect(words(follow(h))).toBe('เงินที่ต้องตาม ค้างรับทุกปี 58,000 บาท ดูใน Cashflow Company A เลยกำหนด 10 วัน 20,000 Company A อีก 22 วัน 30,000 Company C ยังไม่กำหนดวันรับ 8,000');
    // whatever year is on show
    expect(words(follow(page(ABC(), { slYear: '2570' })))).toBe(words(follow(h)));
  });
  it('the longest late first, then the soonest; one due today says so', () => {
    const due = (day: string): Job => ({ p: { forecast: 1000, service: ['CFO'] }, pays: { PAY1: { amt: 1000, due: day } } });
    const h = page(tracker({ a: due('2026-12-28'), b: due('2027-02-01'), c: due('2026-11-29'), d: due(TODAY) }));
    expect(lines(h).map((x) => x.replace('Company ', '').replace(' 1,000', ''))).toEqual(['C เลยกำหนด 30 วัน', 'A เลยกำหนด 1 วัน', 'D ครบกำหนดวันนี้', 'B อีก 34 วัน']);
  });
  it('the satang of its amounts are added up before the sum is said in whole baht', () => {
    expect(words(follow(page(tracker(Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['j' + i, { p: { forecast: 100.05 } }]))))))).toContain('ค้างรับทุกปี 1,001 บาท');
  });
  it('all of them are in the list, to scroll to: nothing to press for the rest', () => {
    const h = page(tracker(Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['j' + i, { p: { forecast: 500 } }]))));
    expect(lines(h)).toHaveLength(30);
    expect(h).not.toMatch(/แสดงทั้งหมด|แสดงน้อยลง/);
  });
  it('a company by the name people say; the rest in the tip: its whole name, the kind and the year of the job, the installment and its day', () => {
    const h = page(tracker({ a: { ...A, p: { ...A.p, client: 'บริษัท ตัวอย่าง จำกัด' } }, c: C }));
    expect(lines(h)[0]).toBe('ตัวอย่าง เลยกำหนด 10 วัน 20,000');
    const tips = [...follow(h).matchAll(/ title="([^"]*)"/g)].map((m) => m[1].replace(/\u00a0/g, ' '));
    expect([tips[0], tips[2]]).toEqual(['บริษัท ตัวอย่าง จำกัด | งานที่ปรึกษา ปี 2569 | PAY2 ครบกำหนด 19 ธ.ค. 2569', 'Company C | อบรมและอื่น ๆ ปี 2569 | ยังไม่กำหนดวันรับ']);
  });
  it('a bracket typed with a space inside stays with its word: a line of the name never ends in "("', () => {
    const h = page(tracker({ a: { ...A, p: { ...A.p, client: 'ตัวอย่าง 999 จำกัด ( CFO69 )' } } }));
    expect(lines(h)[0]).toBe('ตัวอย่าง 999 จำกัด (CFO69) เลยกำหนด 10 วัน 20,000');
    expect(follow(h)).toContain('title="ตัวอย่าง 999 จำกัด ( CFO69 ) |');
  });
  it('a line opens its job, the button the tab Cashflow: each for who may see it', () => {
    page(ABC());
    at.follow.onJob!(at.follow.Y.follow[0].deal);
    expect(at.sets).toEqual([{ deal: 'a', dpPlan: '' }]);
    at.follow.onCash!();
    expect(at.gone).toEqual([['money', { mnTab: 'cash' }]]);
    const h = page(ABC(), {}, ['view.money']);
    expect(buttons(follow(h))).toEqual([]);
    expect(lines(h)).toHaveLength(3);
    expect(buttons(follow(page(ABC(), {}, ['view.money', 'view.cash'])))).toEqual(['ดูใน Cashflow']);
  });
  it('with no line to press, the keyboard scrolls the list itself', () => {
    const box = (h: string) => /<div class="scr mo-l"><div class="scr-x"([^>]*)>/.exec(h)![1];
    expect(box(page(ABC(), {}, ['view.money']))).toBe(' tabindex="0" role="group" aria-label="เงินที่ต้องตาม"');
    expect(box(page(ABC()))).toBe('');
  });
  it('nothing owed: no list, only that', () => {
    expect(words(follow(page(tracker({ b: B }))))).toBe('เงินที่ต้องตาม ไม่มีเงินค้างรับ');
  });
});

describe('the page as a whole', () => {
  it('the parts of the old one are gone', () => {
    expect(page(ABC(), {}, ALL)).not.toMatch(/mn-(split|key|kpis|dark|chart|tbl|kw|f")/);
  });
  it('an account that may not see Cashflow has the overview alone', () => {
    const h = page(ABC(), { mnTab: 'cash' }, ['view.money']);
    expect(h).toContain('การเงินรวม ปี 2569');
    expect(h).not.toContain('role="tablist"');
  });
});
