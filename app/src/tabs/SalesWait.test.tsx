/**
 * The tab Waiting of the Sales Tracker (tabs/SalesWait.tsx; owner, 29 Dec 2569: the customers to contact again are to come
 * from Waiting, thousands of them; of the wave of the months "ชอบแบบนี้", of "แสดงอีก 31 ราย" "ใช้เป็น Scroll bar เลื่อนแทน"): the
 * months to press, whose names stand under the one pressed and what a row says, on a computer and on a phone, for an account
 * that edits, one that only reads and one without amounts. Made-up companies and amounts; react-dom/server, no DOM.
 */
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Sales } from './Sales';
import { ManyBar, NobodyLeft, People } from './SalesWait';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { STATUS_KEY, markRec } from '../lib/custStatus';
import { emptySales, newDeal, setMoneyHidden, type Deal, type SalesState } from '../lib/sales';
import { waitDeals, waitRows, waitSlots, type WaitSlot } from '../lib/waitList';
import type { CapId, CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';

/** What the page's state is set to beside its start: there is no DOM here to click in. */
const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, phone: false }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});
vi.mock('../components/Sidebar', async (importOriginal) => ({ ...(await importOriginal<typeof import('../components/Sidebar')>()), useMedia: () => at.phone }));

const TODAY = '2026-12-29', YEAR = '2569', ADDED = '2026-12-20T05:00:00.000Z';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T05:00:00Z`));
});
afterEach(() => {
  at.ui = {};
  at.phone = false;
  vi.useRealTimers();
});

// ------------------------------------------------------------------ the made-up customers

interface Job { p?: Partial<Deal>; steps?: Record<string, [string, string?]>; day?: string; why?: string; kept?: string }
/** `day`: Waiting until it ('' without one); `kept`: closed, and kept until that day. */
function tracker(jobs: Record<string, Job>, joint: Record<string, string[]> = {}): SalesState {
  const s = emptySales();
  s.pays = {};
  s.acts = {};
  Object.entries(jobs).forEach(([id, j], i) => {
    s.deals[id] = newDeal({ id, client: `บริษัท ${id.toUpperCase()} จำกัด`, year: YEAR, resp: 'สมชาย', order: i, ...(j.kept && { jobStatus: 'closed' as const, closedDate: '2026-12-01', recontact: j.kept }), ...j.p }, 'ทดสอบ', ADDED);
    for (const [k, [d, n = '']] of Object.entries(j.steps || {})) s.steps[`${id}/${k}`] = { d, n };
    if (j.day != null) s.steps[`${id}/${STATUS_KEY}`] = markRec({ st: 'wait', day: j.day, why: j.why || '' });
  });
  Object.entries(joint).forEach(([h, ms]) => {
    s.jqt = { ...s.jqt, [h]: { title: 'ใบเสนอราคาร่วม', at: ADDED, by: 'ทดสอบ' } };
    s.jqm = { ...s.jqm, ...Object.fromEntries(ms.map((m, i) => [`${h}/${m}`, { share: null, pct: null, at: '2026-12-20T05:00:0' + i, by: 'ทดสอบ' }])) };
  });
  return s;
}
const YES: Job['steps'] = { 'CLOSED DEAL': ['2026-12-01', 'YES'] };
/** Two due (one of the year before), two in January, one far ahead, one without a day; one talking, no business here. */
const SOME: Record<string, Job> = {
  late: { day: '2026-12-20', why: 'รองบประมาณ', p: { forecast: 1000, year: '2568', service: ['CFO', 'CFP'], contactName: 'คุณวันดี', phone: '081-234-5678' } },
  now: { day: TODAY, p: { forecast: 200 } },
  jan1: { day: '2027-01-04', p: { forecast: 30, resp: 'มาลี' } },
  jan2: { day: '2027-01-04', why: 'รอผู้บริหารอนุมัติ', p: { forecast: 4 } },
  far: { day: '2029-06-01' },
  none: { day: '', p: { forecast: 5 }, steps: { FOLLOW: ['2026-12-10', 'ขอเวลาคุยกับโรงงานก่อน'] } },
  talk: { steps: { CONTACT: ['2026-12-22', 'คุยแล้ว'] } },
};
/** The same with a finished job to ask again in January. */
const KEPT = { ...SOME, again: { kept: '2027-01-05', steps: YES, p: { forecast: 90000 } } };

const URL = 'https://script.google.com/macros/s/AKfycbyFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFake/exec';
/** `own`: of these rights only over the jobs the account looks after itself. */
function engine(s: SalesState, caps?: CapId[], own: CapId[] = []) {
  if (caps && !caps.includes('view.money')) {
    Object.values(s.deals).forEach((d) => Object.assign(d, { forecast: null, actual: null }));
    setMoneyHidden(s, true);
  }
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  if (caps) {
    e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
    e.session = { url: URL, u: 'u1', name: 'ผู้ใช้', role: 'viewer', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'viewer', caps: Object.fromEntries(caps.map((k) => [k, own.includes(k) ? 'own' : 'all'])) as CapSet } as Session;
  }
  return e;
}
const READS: CapId[] = ['view.sales', 'view.plan', 'view.money', 'docs.open'];
function page(s: SalesState, ui: Partial<UIState> = {}, caps?: CapId[]) {
  at.ui = { slYear: YEAR, slView: 'wait', ...ui };
  return renderToStaticMarkup(<AppProvider engine={engine(s, caps)}><Sales /></AppProvider>).replace(/<!-- -->/g, '');
}

// ------------------------------------------------------------------ what a person reads

const words = (h: string) => h.replace(/<wbr\/>|<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/[\s\u00a0]+/g, ' ').trim();
const seen = (h: string) => words(h.replace(/<(\w+) class="sr-only"[^>]*>[\s\S]*?<\/\1>/g, ''));
const tabs = (h: string) => [.../<div role="tablist" aria-label="Sales Tracker"[\s\S]*?<\/div>/.exec(h)![0].matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => words(m[1]));
/** What stands in the wave: its count and its name ("*" the one pressed), those with nobody left out. */
const slots = (h: string) =>
  [...h.matchAll(/<button([^>]*class="wt-s[^"]*"[^>]*)>([\s\S]*?)<\/button>/g)].map(([, a, t]) => (a.includes('aria-pressed="true"') ? '*' : '') + words(t)).filter((x) => !/^0 /.test(x));
/** The list under it: its title, what stands beside it, and its rows. */
function list(h: string) {
  const card = h.split('<section class="card wt-card"')[1]?.split('</section>')[0] || '', head = /<header[^>]*>([\s\S]*?)<\/header>/.exec(card)?.[1] || '';
  return {
    title: words(/<h3[^>]*>([\s\S]*?)<\/h3>/.exec(head)?.[1] || ''),
    beside: words(head.replace(/<h3[\s\S]*?<\/h3>/, '')),
    cols: words(/<div class="wt-r hd"[\s\S]*?<\/div>/.exec(card)?.[0] || ''),
    rows: [...card.matchAll(/<div class="wt-r[^"]*" role="row"[^>]*data-id="([^"]*)"/g)].map((m) => m[1]).join(' '),
  };
}
const row = (h: string, id: string) => h.split(`data-id="${id}"`)[1]?.split(/<div class="wt-[rg]|<\/section>/)[0] || '';
const buttons = (h: string) => [...h.matchAll(/<button[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]);
/** The days said beside the rows, for the eye. */
const eye = (h: string) => [...h.matchAll(/<span class="wt-d[^"]*" aria-hidden="true">([\s\S]*?)<\/span>/g)].map((m) => words(m[1]));

describe('the tab', () => {
  it('stands beside the table and counts the customers Waiting of every year, not the finished jobs to ask again', () => {
    expect(tabs(page(tracker(KEPT)))[1]).toBe('Waiting 6 2');
    expect(tabs(page(tracker({ a: {} })))[1]).toBe('Waiting 0');
  });
  it('says in red how many are to be contacted now: as many as stand there, a finished job to ask again among them', () => {
    const h = page(tracker({ ...KEPT, again: { ...KEPT.again, kept: TODAY } }));
    expect(tabs(h)[1]).toBe('Waiting 6 3');
    expect(slots(h)).toContain('*3 ถึงวันติดต่อ');
    // (two figures side by side say nothing to who listens)
    expect(h).toContain('aria-label="Waiting 6 ราย ถึงวันติดต่อ 3 ราย"');
    expect(page(tracker({ jan: { day: '2027-01-04' } }))).not.toContain('aria-label="Waiting 1 ราย');
  });
  it('is of every year: no year is picked over it, and it says so', () => {
    const h = page(tracker(SOME));
    expect(h).not.toContain('(พ.ศ.)');
    expect(page(tracker(SOME), { slView: 'table' })).toContain('(พ.ศ.)');
    expect(words(/<span class="sl-close-hint">([\s\S]*?)<\/span><\/div>/.exec(h)![1])).toBe('ไม่นับใน Forecast รวม แยกยอดไว้ต่างหาก | รวมลูกค้าของทุกปี');
  });
});

describe('the wave of the months', () => {
  it('those due, each month to come, what is after them and those without a day; opens on those due', () => {
    expect(slots(page(tracker(SOME)))).toEqual(['*2 ถึงวันติดต่อ', '2 ม.ค. 2570', '1 ถัดไป 2571', '1 ยังไม่ใส่วัน']);
  });
  it('opens on those without a day when nobody is due, as nothing will remind of them; on the nearest month when all have one', () => {
    const { late: _l, now: _n, none, ...ahead } = SOME;
    expect(slots(page(tracker({ ...ahead, none })))).toEqual(['2 ม.ค. 2570', '1 ถัดไป 2571', '*1 ยังไม่ใส่วัน']);
    expect(slots(page(tracker(ahead)))[0]).toBe('*2 ม.ค. 2570');
  });
  it('a month pressed shows its customers alone', () => {
    const h = page(tracker(SOME), { slWait: '2027-01' });
    expect(slots(h)).toEqual(['2 ถึงวันติดต่อ', '*2 ม.ค. 2570', '1 ถัดไป 2571', '1 ยังไม่ใส่วัน']);
    expect(list(h)).toMatchObject({ title: 'ม.ค. 2570', beside: '2 ราย Forecast 34', rows: 'jan1 jan2' });
  });
  it('one that everybody has left stays (lib/waitList.ts holdSlot), says so, and shows the way to the next', () => {
    const w = waitSlots(waitRows(tracker(SOME), waitDeals(tracker(SOME), TODAY), TODAY), TODAY);
    const said = (x: WaitSlot) => words(renderToStaticMarkup(<NobodyLeft at={x} next={w.months[1]} onNext={() => {}} />));
    expect([said(w.due), said(w.months[2]), said(w.none)]).toEqual([
      'ไม่มีใครถึงวันติดต่อแล้ว ดู ม.ค. 2570 | 2 ราย', 'ไม่มีใครเหลือใน ก.พ. 2570 แล้ว ดู ม.ค. 2570 | 2 ราย', 'ทุกรายมีวันติดต่อแล้ว ดู ม.ค. 2570 | 2 ราย',
    ]);
  });
  it('a few customers make a ripple, not a mountain: the wave stands to its full height from ten in a month on', () => {
    /** How high the line goes, in hundredths of its box. */
    const high = (jobs: Record<string, Job>) => 100 - Math.min(...[...(/class="cf-wl" d="([^"]*)"/.exec(page(tracker(jobs)))![1]).matchAll(/,([\d.]+)/g)].map((m) => +m[1]));
    const jan = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['j' + i, { day: '2027-01-04' }]));
    expect([high(jan(1)), high(jan(5)), high(jan(10)), high(jan(40))]).toEqual([10, 50, 100, 100]);
  });
  it('draws its line for the eye alone: each month is a button that says its name, its year and its count', () => {
    const h = page(tracker(SOME)), wave = /<div class="wt-wave"[^>]*>/.exec(h)![0];
    expect(wave).toContain('aria-hidden="true"');
    expect([...h.matchAll(/<button[^>]*class="wt-s[^"]*"[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]).slice(0, 4)).toEqual(['ถึงวันติดต่อ 2 ราย', 'ธ.ค. 2569 0 ราย', 'ม.ค. 2570 2 ราย', 'ก.พ. 2570 0 ราย']);
  });
});

describe('the names under it', () => {
  it('who is due: how many today and how many late, their Forecast, a row for each', () => {
    expect(list(page(tracker(SOME)))).toEqual({
      title: 'ถึงวันติดต่อ', beside: '2 ราย วันนี้ 1 | เลยวันมาแล้ว 1 Forecast 1,200',
      cols: 'วันติดต่อ ลูกค้า บริการ รออะไรอยู่ ผู้ติดต่อ ผู้รับผิดชอบ Forecast ติดต่อแล้ว', rows: 'late now',
    });
  });
  it('a row says when, who, the service, what for, whom to call, whose it is and the Forecast', () => {
    const r = row(page(tracker(SOME)), 'late');
    expect(words(r.replace(/^[^>]*>/, ''))).toBe('เลยมา 9 วัน LATE CFO, CFP รองบประมาณ คุณวันดี 081-234-5678 สมชาย 1,000 ติดต่อแล้ว');
    expect(r).toContain('href="tel:0812345678"');
    expect(r).toContain('title="บริษัท LATE จำกัด"');
  });
  it('one contacted since their day and then left too long is due again, said as everywhere: how long, no day that was set', () => {
    // (the second one becomes too long today: that is no "today" anyone has set)
    const h = page(tracker({ ...SOME, idle: { day: '2026-12-01', steps: { FOLLOW: ['2026-12-10', ''] } }, just: { day: '2026-12-01', steps: { FOLLOW: ['2026-12-14', ''] } } }));
    expect(list(h)).toMatchObject({ title: 'ถึงวันติดต่อ', beside: '4 ราย วันนี้ 1 | เลยวันมาแล้ว 3 Forecast 1,200', rows: 'late idle now just' });
    expect(eye(h)).toEqual(['เลยมา 9 วัน', 'ค้าง 19 วัน', 'วันนี้', 'ค้าง 15 วัน']);
    expect(words(row(h, 'idle').replace(/^[^>]*>/, ''))).toMatch(/^ค้าง 19 วัน IDLE /);
  });
  it('a day is said once for the eye, before its first row, and in every row for a screen reader', () => {
    const h = page(tracker(SOME), { slWait: '2027-01' });
    expect(eye(h)).toEqual(['4 ม.ค.']);
    expect([row(h, 'jan1'), row(h, 'jan2')].map((r) => /<span role="cell"><span class="sr-only">([^<]*)<\/span><\/span>/.exec(r)?.[1])).toEqual(['4\u00a0ม.ค.', '4\u00a0ม.ค.']);
  });
  it('a customer without a day: a button to give one, and the last thing noted where nobody wrote what it waits for', () => {
    const h = page(tracker(SOME), { slWait: 'none' }), r = row(h, 'none');
    expect(list(h)).toMatchObject({ title: 'ยังไม่ใส่วัน', beside: '1 ราย ใส่วันแล้ว ถึงวันระบบจะเตือนให้ Forecast 5' });
    expect(seen(r.replace(/^[^>]*>/, ''))).toBe('ใส่วัน NONE — ขอเวลาคุยกับโรงงานก่อน ยังไม่ระบุ สมชาย 5');
    expect(r).toMatch(/title="โน้ตล่าสุด[^"]*ขอเวลาคุยกับโรงงานก่อน"/);
    // (a button's own words are not read out where it has a label: the note is in it)
    expect(buttons(r).pop()).toBe('โน้ตล่าสุด ขอเวลาคุยกับโรงงานก่อน ของ NONE เปลี่ยนวันติดต่อหรือเรื่องที่รอ');
    expect(buttons(row(page(tracker({ bare: { day: '' } })), 'bare')).pop()).toBe('ยังไม่ได้ใส่ว่ารออะไรอยู่ ของ BARE เปลี่ยนวันติดต่อหรือเรื่องที่รอ');
  });
  it('what is pressed in a row is said in words, with no sign beside them, and needs no name over its column', () => {
    const h = page(tracker(SOME));
    expect(row(h, 'late')).not.toContain('<svg');
    expect(words(/<button[^>]*data-wt="done"[^>]*>([\s\S]*?)<\/button>/.exec(row(h, 'late'))![1])).toBe('ติดต่อแล้ว');
    expect(seen(/<div class="wt-r hd"[\s\S]*?<\/div>/.exec(h)![0])).toBe('วันติดต่อ ลูกค้า บริการ รออะไรอยู่ ผู้ติดต่อ ผู้รับผิดชอบ Forecast');
  });
  it('a service nobody has set is a dash in its column, marked for the narrow page to leave out', () => {
    const cell = (id: string) => /<span role="cell" class="(s wt-sv[^"]*)"[^>]*>([^<]*)</.exec(row(page(tracker(SOME)), id))!.slice(1);
    expect([cell('late'), cell('now')]).toEqual([['s wt-sv', 'CFO, CFP'], ['s wt-sv nil', '—']]);
  });
  it('a joint quotation is one row, named by its payer, counted by its companies', () => {
    const h = page(tracker({ h: { day: '2027-01-04', p: { forecast: 700 } }, m1: {}, m2: {} }, { h: ['m1', 'm2'] }));
    expect(tabs(h)[1]).toBe('Waiting 2');
    expect(list(h)).toMatchObject({ title: 'ม.ค. 2570', beside: '2 ราย Forecast 700', rows: 'h' });
    expect(seen(row(h, 'h'))).toContain('H ร่วม 2 บริษัท');
  });
  it('one found by some of its companies says of how many: its day is for all of them', () => {
    const s = () => tracker({ h: { day: '2027-01-04' }, m1: { p: { resp: 'มาลี' } }, m2: {}, m3: {}, out: { p: { resp: 'มาลี' }, steps: { 'CLOSED DEAL': ['2026-12-01', 'NO'] } } }, { h: ['m1', 'm2', 'm3', 'out'] });
    const slF = { resp: { v: ['มาลี'] } }, name = (h: string) => seen(/<span role="cell" class="wt-nm">([\s\S]*?)<\/span>\s*<span role="cell"/.exec(row(h, 'h'))?.[1] || '');
    expect(name(page(s(), { slF }))).toBe('H ร่วม 1 จาก 3 บริษัท');
    expect(name(page(s()))).toBe('H ร่วม 3 บริษัท');
    at.phone = true;
    expect(seen(page(s(), { slF }).split('class="wt-ul"')[1])).toContain('H ร่วม 1 จาก 3 บริษัท');
  });
  it('one whose companies all withdrew is still its payer to contact: counted one, with no “0 บริษัท”', () => {
    const NO: Job['steps'] = { 'CLOSED DEAL': ['2026-12-01', 'NO'] };
    const s = () => tracker({ h: { day: TODAY }, m1: { steps: NO }, m2: { steps: NO }, late: SOME.late }, { h: ['m1', 'm2'] });
    const h = page(s());
    expect(tabs(h)[1]).toBe('Waiting 2 2');
    expect(list(h).beside).toMatch(/^2 ราย วันนี้ 1 \| เลยวันมาแล้ว 1 /);
    expect(seen(row(h, 'h'))).toContain('H ใบเสนอราคาร่วม');
    at.phone = true;
    expect([h, page(s())].map((x) => / 0 บริษัท/.test(words(x)))).toEqual([false, false]);
  });
  it('hundreds of names: those in sight are drawn, all are counted', () => {
    const many = Object.fromEntries(Array.from({ length: 600 }, (_, i) => ['c' + i, { day: `2027-01-${String((i % 28) + 1).padStart(2, '0')}` }]));
    const h = page(tracker(many)), n = list(h).rows.split(' ').length;
    expect(list(h)).toMatchObject({ title: 'ม.ค. 2570', beside: '600 ราย Forecast 0' });
    expect(n).toBeGreaterThan(20);
    expect(n).toBeLessThan(60);
    expect(h).toContain('aria-rowcount="601"');
  });
  it('opened for one customer (“ดูแท็บ Waiting” of a message): the list begins where they stand, marked; for one who is not there, at its start', () => {
    const many = Object.fromEntries(Array.from({ length: 600 }, (_, i) => ['c' + String(i).padStart(3, '0'), { day: '2027-01-04' }]));
    const last = { deal: 'c417' } as UIState['last'], h = page(tracker(many), { slWait: '2027-01', slWaitAt: 'c417', last }), rows = list(h).rows.split(' ');
    expect(rows).toContain('c417');
    expect(rows).not.toContain('c000');
    expect(rows.length).toBeLessThan(60);
    expect(h.match(/aria-current="true"[^>]*data-id="([^"]*)"/)?.[1]).toBe('c417');
    expect(list(page(tracker(many), { slWait: '2027-01', slWaitAt: 'gone' })).rows).toMatch(/^c000 /);
  });
  it('for a company of a joint quotation: the row of its payer', () => {
    const jobs = { ...Object.fromEntries(Array.from({ length: 200 }, (_, i) => ['c' + String(i).padStart(3, '0'), { day: '2027-01-04' }])), z1: { day: '2027-01-04' }, z2: {} };
    expect(list(page(tracker(jobs, { z1: ['z2'] }), { slWait: '2027-01', slWaitAt: 'z2' })).rows).toMatch(/ z1$/);
  });
});

describe('finished jobs to ask again', () => {
  it('stand among them by their day, as such; their old amount is no Forecast', () => {
    const h = page(tracker(KEPT), { slWait: '2027-01' });
    expect(list(h)).toMatchObject({ title: 'ม.ค. 2570', beside: '3 ราย Forecast 34', rows: 'jan1 jan2 again' });
    expect(seen(row(h, 'again'))).toContain('AGAIN — ต่องาน | ได้งานปี 2569');
  });
  it('a joint quotation closed and kept is one row, its payer’s, with its companies counted and its amount once', () => {
    const shut: Partial<Deal> = { jobStatus: 'closed', closedDate: '2026-12-01' };
    const s = () => tracker({ h: { kept: '2027-01-05', steps: YES, p: { forecast: 900 } }, m1: { p: { ...shut, resp: 'มาลี' }, steps: YES }, m2: { p: shut, steps: YES }, m3: { p: shut, steps: YES } }, { h: ['m1', 'm2', 'm3'] });
    const h = page(s());
    expect(tabs(h)[1]).toMatch(/^Waiting/);
    expect(list(h)).toMatchObject({ title: 'ม.ค. 2570', beside: '3 ราย ยอดงานเดิม 900', rows: 'h' });
    expect(seen(row(h, 'h'))).toContain('H ร่วม 3 บริษัท — ต่องาน | ได้งานปี 2569');
    // (found by whoever looks after one of them: that company's part, of how many)
    const one = page(s(), { slF: { resp: { v: ['มาลี'] } } });
    expect(list(one).beside).toBe('1 ราย ยอดงานเดิม 300');
    expect(seen(row(one, 'h'))).toContain('H ร่วม 1 จาก 3 บริษัท');
  });
  it('are told apart by a switch, there only while there are any', () => {
    const seg = (h: string) => [...(/<div class="seg"[\s\S]*?<\/div>/.exec(h)?.[0] || '').matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, a, t]) => (a.includes('aria-pressed="true"') ? '*' : '') + words(t));
    expect(seg(page(tracker(SOME)))).toEqual([]);
    expect(seg(page(tracker(KEPT)))).toEqual(['*ทั้งหมด 7', 'Waiting 6', 'เตือนต่องาน 1']);
    const h = page(tracker(KEPT), { slWaitKind: 'again' });
    expect(seg(h)).toEqual(['ทั้งหมด 7', 'Waiting 6', '*เตือนต่องาน 1']);
    expect(slots(h)).toEqual(['*1 ม.ค. 2570']);
  });
});

describe('the filters are the table’s own', () => {
  it('its owner and its search are read here too, and what is about work under way is not', () => {
    expect(slots(page(tracker(SOME), { slF: { resp: { v: ['มาลี'] } } }))).toEqual(['*1 ม.ค. 2570']);
    expect(slots(page(tracker(SOME), { slF: { q: 'รองบ' } }))).toEqual(['*1 ถึงวันติดต่อ']);
    expect(slots(page(tracker(SOME), { slF: { quick: 'ready', st: 'won', result: 'YES' } }))).toHaveLength(4);
  });
  it('says how many of how many they leave', () => {
    expect(page(tracker(SOME), { slF: { resp: { v: ['มาลี'] } } })).toContain('แสดง 1 จาก 6 ราย');
    expect(page(tracker(SOME))).not.toContain('แสดง ');
  });
  it('that leave nobody say so, with a way back', () => {
    const h = page(tracker(SOME), { slF: { q: 'ไม่มีชื่อนี้' } });
    expect(h).toContain('ไม่พบลูกค้าตามตัวกรองนี้');
    expect(h).toContain('ล้างทั้งหมด');
  });
});

describe('what an account may do', () => {
  it('one that edits: ticks who was contacted, changes a day, several at once', () => {
    const h = page(tracker(SOME));
    expect(buttons(row(h, 'late'))).toEqual(['รองบประมาณ ของ LATE เปลี่ยนวันติดต่อหรือเรื่องที่รอ', 'ติดต่อแล้ว LATE']);
    expect(h).toContain('เลือกหลายราย');
    // (the tick is for those due: nobody is ticked off in a month to come)
    expect(buttons(row(page(tracker(SOME), { slWait: '2027-01' }), 'jan2'))).toEqual(['รอผู้บริหารอนุมัติ ของ JAN2 เปลี่ยนวันติดต่อหรือเรื่องที่รอ']);
  });
  it('one that only reads: the same names, nothing to change', () => {
    for (const slWait of ['due', '2027-01', 'none']) {
      const h = page(tracker(SOME), { slWait }, READS), card = h.split('<section class="card wt-card"')[1];
      expect(buttons(card)).toEqual([]);
      expect(h).not.toContain('เลือกหลายราย');
      expect(list(h).cols).not.toContain('ติดต่อแล้ว');
    }
    expect(words(row(page(tracker(SOME), { slWait: 'none' }, READS), 'none'))).toContain('ยังไม่ใส่วัน');
  });
  it('one without amounts: no Forecast', () => {
    const h = page(tracker(SOME), {}, READS.filter((c) => c !== 'view.money'));
    expect(list(h)).toMatchObject({ beside: '2 ราย วันนี้ 1 | เลยวันมาแล้ว 1', cols: 'วันติดต่อ ลูกค้า บริการ รออะไรอยู่ ผู้ติดต่อ ผู้รับผิดชอบ' });
  });
});

describe('several at once', () => {
  /** The names of a place with the mode on, as after a press on เลือกหลายราย. */
  const list = (s: SalesState, key: 'due' | 'none', caps?: CapId[], own?: CapId[]) => {
    const w = waitSlots(waitRows(s, waitDeals(s, TODAY), TODAY), TODAY);
    at.ui = { slYear: YEAR, slView: 'wait' };
    return renderToStaticMarkup(<AppProvider engine={engine(s, caps, own)}><People at={w[key]} w={w} go={() => {}} today={TODAY} phone={false} many endMany={() => {}} /></AppProvider>).replace(/<!-- -->/g, '');
  };
  const boxes = (h: string) => [...h.matchAll(/<button([^>]*role="checkbox"[^>]*)>/g)].map(([, a]) => `${/aria-label="([^"]*)"/.exec(a)![1]}${a.includes('aria-checked="true"') ? ' on' : ''}${a.includes('disabled') ? ' off' : ''}`);
  it('a box on every row, and nothing else in it to press', () => {
    const h = list(tracker(SOME), 'due');
    expect(boxes(h)).toEqual(['เลือก LATE', 'เลือก NOW']);
    expect(buttons(row(h, 'late'))).toEqual(['เลือก LATE']);
    expect(row(h, 'late')).not.toContain('href=');
    expect(h).not.toContain('ติดต่อแล้ว');
    expect(words(row(list(tracker(SOME), 'none'), 'none'))).toContain('NONE');
  });
  it('one whose job is not the account’s to change cannot be ticked', () => {
    const s = tracker({ ...SOME, now: { day: TODAY, p: { resp: 'ผู้ใช้' } } });
    expect(boxes(list(s, 'due', [...READS, 'edit.deal'], ['edit.deal']))).toEqual(['เลือก LATE off', 'เลือก NOW']);
  });
  it('the bar over them: how many, all or none, the day, and saving once both are chosen', () => {
    const bar = (n: number, every = false, onAll: (() => void) | undefined = () => {}) => renderToStaticMarkup(<ManyBar n={n} every={every} onAll={onAll} onSave={() => {}} onEnd={() => {}} today={TODAY} />).replace(/<!-- -->/g, '');
    expect(words(bar(0))).toBe('กดแถวเพื่อเลือกลูกค้า เลือกทั้งหมด ติดต่อใหม่ อีก 1 เดือน อีก 3 เดือน ต้นปีหน้า เลือกวันที่ ยกเลิก บันทึก');
    // (one button for both: it stays where the keyboard is)
    expect(words(bar(12))).toContain('เลือกแล้ว 12 ราย เลือกทั้งหมด ติดต่อใหม่');
    expect(words(bar(600, true))).toContain('เลือกแล้ว 600 ราย ไม่เลือกเลย ติดต่อใหม่');
    expect(bar(12)).toMatch(/<button type="submit"[^>]*disabled=""[^>]*>บันทึก/);
  });
});

describe('nobody Waiting', () => {
  it('says what the tab is for and where a customer becomes one', () => {
    const h = page(tracker({ talk: SOME.talk }));
    expect(h).toContain('ยังไม่มีลูกค้า Waiting');
    expect(h).toContain('ไปที่ตารางติดตาม');
    expect(h).not.toContain('wt-s');
  });
});

describe('on a phone', () => {
  const phone = (s: SalesState, ui?: Partial<UIState>, caps?: CapId[]) => ((at.phone = true), page(s, ui, caps));
  it('the two that are no month stand over the wave', () => {
    const h = phone(tracker(SOME)), two = /<div class="wt-two">([\s\S]*?)<\/div>/.exec(h)![1];
    expect(slots(two)).toEqual(['*2 ถึงวันติดต่อ', '1 ยังไม่ใส่วัน']);
    expect(slots(h)).toHaveLength(4);
  });
  it('a name, when and what for under it, a press to call; no table', () => {
    const h = phone(tracker(SOME)), li = [...h.matchAll(/<li data-id="([^"]*)">([\s\S]*?)<\/li>/g)];
    expect(li.map((m) => m[1])).toEqual(['late', 'now']);
    expect(words(li[0][2])).toBe('LATE เลยมา 9 วัน | รองบประมาณ');
    expect(li[0][2]).toMatch(/<a [^>]*href="tel:0812345678"[^>]*aria-label="โทรหา คุณวันดี ของ LATE"/);
    expect(li[1][2]).not.toContain('tel:');
    expect(h).not.toContain('role="table"');
  });
  it('two flat marks at the end of a line, contacted and call, each with its words for a screen reader', () => {
    const li = /<li data-id="late">([\s\S]*?)<\/li>/.exec(phone(tracker(SOME)))![1];
    expect([...li.matchAll(/<(?:a|button) [^>]*class="wt-mk"[^>]*>/g)].map((m) => /aria-label="([^"]*)"/.exec(m[0])![1])).toEqual(['ติดต่อแล้ว LATE', 'โทรหา คุณวันดี ของ LATE']);
    // (a round pale ground under each of them, row after row, was turned down on 29 Dec)
    const css = readFileSync(new global.URL('../waiting.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const own = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter((m) => m[1].includes('.wt-mk') && !m[1].includes(':hover'));
    expect(own.length).toBeGreaterThan(0);
    for (const m of own) expect(m[2], m[1]).not.toMatch(/background:(?!none)|gradient/);
  });
  it('its head says the sum too, as the head of a group does', () => {
    expect(list(phone(tracker(SOME)))).toMatchObject({ title: 'ถึงวันติดต่อ', beside: '2 ราย วันนี้ 1 | เลยวันมาแล้ว 1 Forecast 1,200' });
  });
  it('hundreds of names: some to begin with, the rest as the page goes down', () => {
    const many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => ['c' + i, { day: '2027-01-04' }])), h = phone(tracker(many));
    expect([...h.matchAll(/<li data-id=/g)]).toHaveLength(40);
    expect(h).toContain('class="wt-end"');
    expect(phone(tracker(SOME))).not.toContain('class="wt-end"');
  });
  it('opened for one customer far down: as many names as reach them, marked', () => {
    const many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => ['c' + String(i).padStart(3, '0'), { day: '2027-01-04' }]));
    const h = phone(tracker(many), { slWait: '2027-01', slWaitAt: 'c123', last: { deal: 'c123' } as UIState['last'] });
    expect([...h.matchAll(/<li data-id=/g)].length).toBeGreaterThan(123);
    expect(h).toContain('<li data-id="c123" aria-current="true">');
  });
});
