/**
 * Who the tab Waiting lists, by the day to contact them (lib/waitList.ts): the customers Waiting of every year and the
 * closed jobs kept to be asked again, the months of the wave and what stands in each, the one that opens first, and what
 * a row says of its day. Made-up companies.
 */
import { describe, expect, it } from 'vitest';
import { STATUS_KEY, markRec } from './custStatus';
import { emptySales, newDeal, normSalesFilter, type Deal, type SalesFilter, type SalesState } from './sales';
import { trackerFields } from './salesUi';
import { custN, dayGroups, dueN, holdSlot, jobsOf, kindOf, leftBy, nextSlot, noteOf, ofKind, openKey, placeOf, rowsN, slotOf, toCallN, waitDeals, waitFilter, waitLink, waitN, waitRows, waitSign, waitSlots, whenOf, whatFor, type WaitRow } from './waitList';

const T = '2026-12-29';
interface Job { p?: Partial<Deal>; day?: string; why?: string; steps?: Record<string, [string, string?]>; kept?: string }
/** `day`: Waiting until it ('' = Waiting without one); `kept`: closed, and kept until that day. */
function state(jobs: Record<string, Job>, joint: Record<string, string[]> = {}): SalesState {
  const s = emptySales();
  s.acts = {};
  Object.entries(jobs).forEach(([id, j], i) => {
    s.deals[id] = newDeal({ id, client: 'บริษัท ' + id, year: '2569', order: i, ...(j.kept != null && { jobStatus: 'closed' as const, closedDate: '2026-12-01', recontact: j.kept }), ...j.p }, 'me', '2026-09-01T03:00:00.000Z');
    if (j.day != null) s.steps[`${id}/${STATUS_KEY}`] = markRec({ st: 'wait', day: j.day, why: j.why || '' });
    for (const [k, [d, n = '']] of Object.entries(j.steps || {})) s.steps[`${id}/${k}`] = { d, n };
  });
  Object.entries(joint).forEach(([h, ms]) => {
    s.jqt = { ...s.jqt, [h]: { title: 'ร่วม', at: '2026-12-01T03:00:00.000Z', by: 'me' } };
    s.jqm = { ...s.jqm, ...Object.fromEntries(ms.map((m, i) => [`${h}/${m}`, { share: null, pct: null, at: String(i), by: 'me' }])) };
  });
  return s;
}
const rowsOf = (s: SalesState, today = T) => waitRows(s, waitFilter(s, {}, today), today);
const see = (rows: WaitRow[]) => rows.map((r) => r.d.id).join(' ');

describe('who is listed', () => {
  it('the customers Waiting of every year and the closed jobs kept for a day; nobody else', () => {
    const s = state({
      a: { day: '2027-01-05' }, b: { day: '2027-01-04', p: { year: '2568' } }, talk: { steps: { CONTACT: ['2026-12-20'] } }, won: { steps: { 'CLOSED DEAL': ['2026-12-20', 'YES'] } },
      k: { kept: '2027-01-03', steps: { 'CLOSED DEAL': ['2026-12-01', 'YES'] } }, shut: { p: { jobStatus: 'closed', closedDate: '2026-12-01' } },
      gone: { day: '2027-01-02', p: { jobStatus: 'closed' } },
    });
    expect(see(rowsOf(s))).toBe('k b a');
  });
  it('by the day, the longest past first, those without one last; one day by name', () => {
    const s = state({ c: { day: '2027-02-01' }, none: { day: '' }, b: { day: '2026-12-29' }, a: { day: '2026-12-29' }, old: { day: '2026-12-01' } });
    expect(see(rowsOf(s))).toBe('old a b c none');
  });
  it('a day answered by a contact since is no day to come: the customer needs a new one', () => {
    const s = state({ a: { day: '2026-12-20', steps: { FOLLOW: ['2026-12-22', 'คุยแล้ว'] } }, b: { day: '2026-12-20', steps: { FOLLOW: ['2026-12-19', 'คุยแล้ว'] } } });
    expect(rowsOf(s).map((r) => [r.d.id, r.day, r.used])).toEqual([['b', '2026-12-20', false], ['a', '', true]]);
  });
  it('one who got no new day is due again once nobody has contacted them for more than 14 days, as any other customer is', () => {
    const s = state({ fresh: { day: '2026-12-01', steps: { FOLLOW: ['2026-12-15', ''] } }, late: { day: '2026-12-01', steps: { FOLLOW: ['2026-12-14', ''] } }, old: { day: '2026-11-01', steps: { FOLLOW: ['2026-11-29', ''] } }, set: { day: T } });
    const w = waitSlots(rowsOf(s), T);
    expect([see(w.due.rows), see(w.none.rows)]).toEqual(['old set late', 'fresh']);
    expect(w.due.rows.map((r) => [r.day, r.idle, whenOf(r.day, T, r.idle).text])).toEqual([['2026-12-14', 30, 'ค้าง 30 วัน'], [T, 0, 'วันนี้'], [T, 15, 'ค้าง 15 วัน']]);
    // (said by another word than a day set for today: it does not stand under that one's)
    expect(dayGroups(w.due.rows).map((g) => see(g.rows))).toEqual(['old', 'set', 'late']);
  });
  it('a joint quotation is one row, its payer’s, counted by its companies still in it', () => {
    const s = state({ h: { day: '2027-01-05', why: 'รอผู้จ่าย' }, m: {}, n: {}, out: { steps: { 'CLOSED DEAL': ['2026-12-20', 'NO'] } } }, { h: ['m', 'n', 'out'] });
    const [r, ...rest] = rowsOf(s);
    expect(rest).toEqual([]);
    expect([r.d.id, r.g?.head.id, r.deals.map((d) => d.id).join(' '), r.why]).toEqual(['h', 'h', 'm n', 'รอผู้จ่าย']);
  });
  it('a kept job says how it ended', () => {
    const s = state({ w: { kept: '2027-03-01', steps: { 'CLOSED DEAL': ['2026-12-01', 'YES'] } }, l: { kept: '2027-03-02', steps: { 'CLOSED DEAL': ['2026-12-01', 'NO'] } }, x: { day: '2027-03-03', why: ' รองบ ' }, y: { day: '2027-03-04' } });
    expect(rowsOf(s).map((r) => [r.again, r.won, whatFor(r)])).toEqual([[true, true, 'ต่องาน | ได้งานปี 2569'], [true, false, 'ปิดงานปี 2569'], [false, false, 'รองบ'], [false, false, '']]);
  });
});

describe('a joint quotation that is closed and kept (one day, on its payer\'s row)', () => {
  const YES: Job['steps'] = { 'CLOSED DEAL': ['2026-12-01', 'YES'] }, shut: Partial<Deal> = { jobStatus: 'closed', closedDate: '2026-12-01' };
  const kept = (day: string) => state({ h: { kept: day, steps: YES, p: { forecast: 900 } }, m: { p: shut, steps: YES }, n: { p: { ...shut, resp: 'มาลี' }, steps: YES }, out: { p: shut, steps: { 'CLOSED DEAL': ['2026-11-20', 'NO'] } }, w: { day: '2027-01-05' } }, { h: ['m', 'n', 'out'] });
  it('is one row, its payer\'s, for the companies that stayed in it; one that withdrew is not there', () => {
    const s = kept('2027-01-03'), [r, ...rest] = rowsOf(s);
    expect(see(rest)).toBe('w');
    expect([r.d.id, r.g?.head.id, r.deals.map((d) => d.id).join(' '), r.all, r.again, r.won, r.day, whatFor(r)]).toEqual(['h', 'h', 'm n', 2, true, true, '2027-01-03', 'ต่องาน | ได้งานปี 2569']);
    expect(waitDeals(s, T).map((d) => d.id).sort()).toEqual(['h', 'm', 'n', 'w']);
    const ks = (['', 'wait', 'again'] as const).map((k) => custN(s, ofKind(waitDeals(s, T), k), T));
    expect(ks).toEqual([3, 1, 2]);
    expect(waitN(s, waitDeals(s, T), T)).toBe(1);
  });
  it('is found by one of them, of how many; by its payer alone it is there whole', () => {
    const s = kept('2027-01-03'), by = (f: Partial<SalesFilter>) => waitRows(s, waitFilter(s, f, T), T).map((r) => [r.d.id, r.deals.map((d) => d.id).join(' '), r.all]);
    expect(by({ resp: { v: ['มาลี'] } })).toEqual([['h', 'n', 2]]);
    expect([waitRows(s, [s.deals.h], T)[0].deals.map((d) => d.id), custN(s, [s.deals.h], T)]).toEqual([['m', 'n'], 2]);
    expect(by({ q: 'บริษัท out' })).toEqual([]);
  });
  it('is to be contacted on its day, each company counted; without a day nobody is listed', () => {
    const due = kept('2026-12-28');
    expect(dueN(due, waitDeals(due, T), T)).toBe(2);
    expect(see(rowsOf(kept('')))).toBe('w');
  });
  it('a hundred of them: who is in which is read a few times in all, never once more for each company', () => {
    const jobs: Record<string, Job> = {}, joint: Record<string, string[]> = {};
    for (let h = 0; h < 100; h++) {
      joint['h' + h] = [0, 1, 2, 3, 4].map((i) => `m${h}x${i}`);
      ['h' + h, ...joint['h' + h]].forEach((id) => (jobs[id] = { p: shut, steps: YES, ...(id === 'h' + h && { kept: '2027-01-03' }) }));
    }
    const s = state(jobs, joint);
    let reads = 0;
    s.jqm = new Proxy(s.jqm!, { ownKeys: (t) => (reads++, Reflect.ownKeys(t)) });
    expect(rowsN(rowsOf(s))).toBe(500);
    expect(reads).toBeLessThan(10);
  });
});

describe('the wave: what is due, a year of months, what is after them, and those without a day', () => {
  const s = state({
    d1: { day: '2026-12-01' }, d2: { day: T }, dec: { day: '2026-12-30' }, jan1: { day: '2027-01-04' }, jan2: { day: '2027-01-31' }, next: { day: '2027-12-31' }, far: { day: '2028-01-01' }, far2: { day: '2029-06-01' }, none: { day: '' },
  });
  const w = waitSlots(rowsOf(s), T);
  it('each customer stands in one place', () => {
    expect([w.due, ...w.months, w.none].filter((x) => x.rows.length).map((x) => [x.key, see(x.rows), x.n])).toEqual([
      ['due', 'd1 d2', 2], ['2026-12', 'dec', 1], ['2027-01', 'jan1 jan2', 2], ['2027-12', 'next', 1], ['later', 'far far2', 2], ['none', 'none', 1],
    ]);
  });
  it('thirteen months from this one, then the rest; the year said at the first and at January', () => {
    expect(w.months.map((x) => x.name).join(' ')).toBe('ธ.ค. ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค. ถัดไป');
    expect(w.months.map((x) => x.sub).filter(Boolean)).toEqual(['2569', '2570', '2571']);
    expect([w.months[0].sub, w.months[1].sub, w.months[13].sub]).toEqual(['2569', '2570', '2571']);
  });
  it('the title says month and year, or from when', () => {
    expect([w.due.title, w.months[1].title, w.months[13].title, w.none.title]).toEqual(['ถึงวันติดต่อ', 'ม.ค. 2570', 'ปี 2571 เป็นต้นไป', 'ยังไม่ใส่วัน']);
    const mar = waitSlots([], '2026-03-10').months;
    expect([mar[12].title, mar[13].sub, mar[13].title]).toEqual(['มี.ค. 2570', '2570', 'เม.ย. 2570 เป็นต้นไป']);
  });
  it('a joint quotation counts by its companies', () => {
    const j = state({ h: { day: '2027-01-05' }, m: {}, n: {} }, { h: ['m', 'n'] });
    const jan = slotOf(waitSlots(rowsOf(j), T), '2027-01');
    expect([jan.rows.length, jan.n]).toEqual([1, 2]);
  });
  it('opens on what is to be done first: those due, else those without a day (nothing will remind of them), else the nearest month with anyone', () => {
    const at = (jobs: Record<string, Job>) => openKey(waitSlots(rowsOf(state(jobs)), T));
    expect(at({ a: { day: T }, b: { day: '2027-01-04' }, c: { day: '' } })).toBe('due');
    expect(at({ a: { day: '2027-03-01' }, b: { day: '2027-02-04' }, c: { day: '' } })).toBe('none');
    expect(at({ a: { day: '2027-03-01' }, b: { day: '2027-02-04' } })).toBe('2027-02');
    expect(at({ a: { day: '2029-03-01' } })).toBe('later');
    expect(at({})).toBe('due');
  });
  it('after a place that is seen to, the next is found the same way, never itself', () => {
    const at = (jobs: Record<string, Job>, key: string) => nextSlot(waitSlots(rowsOf(state(jobs)), T), key)?.key;
    const all = { a: { day: T }, b: { day: '2027-02-04' }, c: { day: '' } };
    expect([at(all, 'due'), at(all, 'none'), at(all, '2027-02')]).toEqual(['none', 'due', 'due']);
    expect(at({ b: { day: '2027-02-04' } }, 'due')).toBe('2027-02');
    expect(at({ b: { day: '2027-02-04' } }, '2027-02')).toBeUndefined();
  });
  it('a slot asked for that is not there is the one that opens', () => {
    expect(slotOf(w, '2020-01').key).toBe('due');
  });
});

describe('who is to be contacted now', () => {
  const old = { at: '2026-11-01T03:00:00.000Z' };
  const s = state({
    talk: { p: old }, fresh: { p: { at: '2026-12-20T03:00:00.000Z' } }, lastYear: { p: { ...old, year: '2568' } },
    due: { day: '2026-12-28' }, dueOld: { day: T, p: { year: '2568' } }, late: { day: '2026-12-01', steps: { FOLLOW: ['2026-12-02', ''] } }, ahead: { day: '2027-01-04' }, none: { day: '' },
    k: { kept: '2026-12-01' }, h: { day: '2026-12-27' }, m: {}, n: {},
  }, { h: ['m', 'n'] });
  it('of the tab: as many as stand at ถึงวันติดต่อ there, a finished job to ask again among them', () => {
    expect(dueN(s, waitDeals(s, T), T)).toBe(6);
    expect(rowsN(waitSlots(rowsOf(s), T).due.rows)).toBe(6);
  });
  it('a joint quotation counts by its row, whomever a search finds of it: by its payer alone it is there whole', () => {
    const due = (q: string) => dueN(s, waitFilter(s, { q }, T), T);
    expect([due('บริษัท h'), due('บริษัท m'), due('บริษัท none')]).toEqual([2, 1, 0]);
    // (a company closed by itself is no longer one to contact; one whose companies all withdrew is still its payer)
    const shut = state({ h: { day: T }, m: {}, n: { p: { jobStatus: 'closed' } }, p: { day: T }, x: { steps: { 'CLOSED DEAL': ['2026-12-20', 'NO'] } } }, { h: ['m', 'n'], p: ['x'] });
    const only = (id: string) => [shut.deals[id]];
    expect([waitRows(shut, only('h'), T)[0].deals.map((d) => d.id), dueN(shut, only('h'), T), custN(shut, only('h'), T)]).toEqual([['m'], 1, 1]);
    expect([waitRows(shut, only('p'), T)[0].deals, dueN(shut, only('p'), T), custN(shut, only('p'), T)]).toEqual([[], 1, 1]);
    expect(toCallN(shut, '2569', T)).toBe(2);
    expect(waitSign(shut, normSalesFilter({ year: '2569', quick: 'overdue' }), T)).toEqual({ n: 2, due: true });
  });
  it('in the menu: the year of the table, and the tab Waiting, which is of every year', () => {
    expect(toCallN(s, '2569', T)).toBe(7);
    expect(toCallN(s, '2568', T)).toBe(7);
    expect(toCallN(s, '2560', T)).toBe(6);
  });
});

describe('opened from another page', () => {
  it('for one customer: the filters that are on stay where they leave that one in it, as the table under them does', () => {
    const s = state({ a: { day: T, p: { resp: 'มาลี' } }, h: { day: T, p: { resp: 'สมชาย' } }, m: { p: { resp: 'มาลี' } }, n: {}, k: { kept: T, p: { resp: 'มาลี' } } }, { h: ['m', 'n'] });
    const by = (v: string) => (id: string) => leftBy(s, id, { resp: { v: [v] } }, T);
    expect(['a', 'h', 'm', 'n', 'k', 'gone'].map(by('มาลี'))).toEqual([true, true, true, false, true, false]);
    expect(['a', 'h', 'm', 'k'].map(by('สมชาย'))).toEqual([false, true, true, false]);
    // (what is about work under way is not read in the tab: it leaves everyone there, and stays for the table)
    expect(leftBy(s, 'a', { quick: 'overdue', st: 'talk', date: { basis: 'contact', preset: 'custom', from: '2026-01-01', to: '2026-01-02' } }, T)).toBe(true);
    expect(leftBy(s, 'a', { q: 'บริษัท a' }, T)).toBe(true);
    expect(leftBy(s, 'a', { q: 'อื่น' }, T, () => 'อื่น')).toBe(true);
    expect(leftBy(s, 'a', { q: 'อื่น' }, T)).toBe(false);
  });
  it('at the place of a day: due, its month, or after the months; without a day, as the tab opens by itself', () => {
    expect(['2026-11-30', T, '2027-01-05', '2027-12-31', '2028-01-01', ''].map((d) => placeOf(d, T))).toEqual(['due', 'due', '2027-01', '2027-12', 'later', '']);
  });
  it('with everyone in it whatever the table was filtered by, or one person’s', () => {
    expect(waitLink(T, '2027-01-05')).toEqual({ slView: 'wait', slWait: '2027-01', slWaitKind: '', slF: {} });
    expect(waitLink(T, '', 'หมิว').slF).toEqual({ resp: { v: ['หมิว'] } });
  });
});

describe('a day is said once, before its rows', () => {
  it('rows of one day together; one without a day by itself, each has its own to be set', () => {
    const s = state({ a: { day: '2027-01-04' }, b: { day: '2027-01-04' }, c: { day: '2027-01-05' }, x: { day: '' }, y: { day: '' } });
    expect(dayGroups(rowsOf(s)).map((g) => [g.day, g.at, see(g.rows)])).toEqual([['2027-01-04', 0, 'a b'], ['2027-01-05', 2, 'c'], ['', 3, 'x'], ['', 4, 'y']]);
  });
  it('in words: how long past, today, the day; with its year when that is not this one or the next', () => {
    expect([whenOf('2026-12-17', T), whenOf(T, T), whenOf('2027-01-04', T), whenOf('2028-02-01', T), whenOf('', T)]).toEqual([
      { text: 'เลยมา 12 วัน', tone: 'late' }, { text: 'วันนี้', tone: 'now' }, { text: '4\u00a0ม.ค.', tone: '' }, { text: '1 ก.พ. 2571', tone: '' }, { text: '', tone: '' },
    ]);
  });
});

describe('the filters of the table that the list follows', () => {
  const s = state({
    a: { day: '2027-01-04', why: 'รองบประมาณ', p: { resp: 'มาลี', service: ['CFO'] } },
    b: { day: '2027-01-05', p: { resp: 'สมชาย', co: ['มาลี'], service: ['CFP'], contactName: 'คุณนุ่น' } },
    k: { kept: '2027-01-06', p: { resp: 'มาลี', client: 'โรงงานตัวอย่าง' } },
  });
  const of = (f: Parameters<typeof waitFilter>[1], hay?: (d: Deal) => string) => see(waitRows(s, waitFilter(s, f, T, hay), T));
  it('ผู้รับผิดชอบ, the main one or not, and the other lists', () => {
    expect(of({ resp: { v: ['มาลี'] } })).toBe('a b k');
    expect(of({ resp: { v: ['มาลี'], main: true } })).toBe('a k');
    expect(of({ resp: { v: ['มาลี'], not: true } })).toBe('');
    expect(of({ service: { v: ['CFO'] } })).toBe('a');
  });
  it('the search: the name, the contact, what is waited for, and what else the page reads for a job', () => {
    expect(of({ q: 'งบประมาณ' })).toBe('a');
    expect(of({ q: 'นุ่น' })).toBe('b');
    expect(of({ q: 'ตัวอย่าง' })).toBe('k');
    expect(of({ q: 'วิภา' }, (d) => (d.id === 'b' ? 'คุณวิภา' : ''))).toBe('b');
    expect(of({ q: 'ไม่มีใคร' })).toBe('');
  });
  it('a company of a joint quotation found by its owner brings its quotation, counted for it alone', () => {
    const j = state({ h: { day: '2027-01-05', p: { resp: 'ก' } }, m: { p: { resp: 'ข' } }, n: { p: { resp: 'ค' } } }, { h: ['m', 'n'] });
    const [r] = waitRows(j, waitFilter(j, { resp: { v: ['ข'] } }, T), T);
    expect([r.d.id, r.deals.map((d) => d.id).join(' ')]).toEqual(['h', 'm']);
  });
  it('the table’s date, result, quick view and status are not the list’s', () => {
    expect(of({ quick: 'overdue', st: 'won', result: 'YES', quote: 'sent', date: { basis: 'contact', preset: 'custom', from: '2020-01-01', to: '2020-01-02' } })).toBe('a b k');
  });
});

describe('what the table says of them, as it does not list them', () => {
  const s = state({
    a: { day: '2027-01-04', p: { resp: 'มาลี' } }, old: { day: '2026-12-01', p: { resp: 'มาลี', year: '2568' } }, h: { day: '2026-12-28', p: { resp: 'สมชาย' } }, m: {}, n: {},
    k: { kept: '2026-12-02', p: { resp: 'มาลี' } }, talk: { p: { resp: 'มาลี' }, steps: { CONTACT: ['2026-12-20'] } },
  }, { h: ['m', 'n'] });
  const says = (f: Partial<SalesFilter>, hay?: (d: Deal) => string) => waitSign(s, normSalesFilter({ year: '2569', ...f }), T, hay, waitDeals(s, T));
  it('nothing while nobody looks for anyone', () => {
    expect(says({})).toBeNull();
  });
  it('under a search or a list, how many of every year it leaves; no job that is closed', () => {
    expect(says({ q: 'บริษัท' })).toEqual({ n: 4, due: false });
    expect(says({ resp: { v: ['มาลี'] } })).toEqual({ n: 2, due: false });
    expect(says({ q: 'วิภา' }, (d) => (d.id === 'a' ? 'คุณวิภา' : ''))).toEqual({ n: 1, due: false });
    expect(says({ q: 'ไม่มีใคร' })).toBeNull();
  });
  it('beside ค้างติดตาม, how many are to be contacted now: as many as the way there leads to', () => {
    expect(says({ quick: 'overdue' })).toEqual({ n: 4, due: true });
    expect(says({ quick: 'overdue', resp: { v: ['มาลี'] } })).toEqual({ n: 2, due: true });
    expect(says({ quick: 'overdue', q: 'บริษัท a' })).toBeNull();
  });
  it('nothing where only work under way is looked at, whoever is looked for', () => {
    const who = { resp: { v: ['มาลี'] } };
    for (const f of [{ quick: 'payment' as const }, { quick: 'ready' as const }, { st: 'talk' as const }, { result: 'YES' as const }, { quote: 'sent' as const }, { date: { basis: 'contact' as const, preset: 'custom' as const, from: '2026-12-01', to: '2026-12-31' } }]) expect(says({ ...who, ...f })).toBeNull();
    // (they are what a status of their own asks for)
    expect(says({ st: 'wait' })).toEqual({ n: 4, due: false });
  });
});

describe('the list as a file has it', () => {
  const s = state({ a: { day: '2027-01-05' }, h: { day: '2027-01-04' }, m: {}, n: {}, k: { kept: '2027-01-03' } }, { h: ['m', 'n'] }), all = waitDeals(s, T);
  const ids = (l: Deal[]) => l.map((d) => d.id).join(' ');
  it('in its order, a joint quotation by its payer, whose row has the money, then its companies', () => {
    expect(ids(jobsOf(waitRows(s, all, T)))).toBe('k h m n a');
  });
  it('those shown: everyone, the ones who wait, or the closed jobs kept, a choice there is only while there are any', () => {
    expect((['', 'wait', 'again'] as const).map((k) => ids(jobsOf(waitRows(s, ofKind(all, k), T))))).toEqual(['k h m n a', 'h m n a', 'k']);
    expect([kindOf(all, 'again'), kindOf(ofKind(all, 'wait'), 'again')]).toEqual(['again', '']);
  });
});

describe('how many are Waiting, without their rows', () => {
  it('as the rows count them: a joint quotation by its companies, itself while it has none; no kept job', () => {
    const s = state({ a: { day: '' }, b: { day: T }, h: { day: '2027-01-05' }, m: {}, n: {}, bare: { day: '' }, k: { kept: '2027-01-06' } }, { h: ['m', 'n'], bare: [] });
    const all = waitDeals(s, T), waiting = all.filter((d) => d.jobStatus === 'open');
    expect([waitN(s, all, T), rowsN(waitRows(s, waiting, T))]).toEqual([5, 5]);
  });
  it('of any of them: a joint quotation found by its payer alone is all of it that waits', () => {
    const s = state({ a: { day: '' }, h: { day: '2027-01-05' }, m: {}, n: {}, out: { steps: { 'CLOSED DEAL': ['2026-12-20', 'NO'] } }, k: { kept: '2027-01-06' } }, { h: ['m', 'n', 'out'] });
    const counts = [['a'], ['h'], ['m'], ['h', 'm'], ['m', 'n'], ['a', 'h', 'n', 'k']].map((ids) => ids.map((id) => s.deals[id])).map((l) => [custN(s, l, T), rowsN(waitRows(s, l, T))]);
    expect(counts).toEqual([[1, 1], [2, 2], [1, 1], [1, 1], [2, 2], [3, 3]]);
  });
});

describe('the choices of its filters', () => {
  const s = state({
    a: { day: '', p: { resp: 'มาลี', year: '2568', service: ['CFO'] } }, b: { day: T, p: { resp: 'สมชาย', co: ['มาลี'] } }, h: { day: '2027-01-05', p: { resp: 'วิภา' } },
    m: { p: { resp: 'มาลี' } }, n: { p: { resp: 'สมชาย', service: ['CFO'] } }, talk: { p: { resp: 'มาลี', service: ['CFP'] }, steps: { CONTACT: ['2026-12-20'] } },
  }, { h: ['m', 'n'] });
  const all = waitDeals(s, T);
  const fields = (f = {}) => trackerFields(s, normSalesFilter({ year: '2569', quick: 'ready', st: 'won', ...f }), {
    yearDeals: all, job: 'open', me: '', today: T, own: { rows: (x) => waitFilter(s, x, T, undefined, all), n: (l) => custN(s, l, T) },
  });
  const said = (key: string, f = {}) => fields(f).find((x) => x.key === key)!.options.filter((o) => o.n).map((o) => [o.v, o.n]);
  it('count the customers of every year that one picked leaves, whatever the table looks at', () => {
    expect(said('resp')).toEqual([['มาลี', 3], ['วิภา', 2], ['สมชาย', 2]]);
    for (const [v, n] of said('resp')) expect(rowsN(waitRows(s, waitFilter(s, { resp: { v: [v as string] } }, T), T))).toBe(n);
  });
  it('follow the other filters and the search', () => {
    expect(said('service', { resp: { v: ['สมชาย'] } })).toEqual([['CFO', 1], ['(ไม่ระบุ)', 1]]);
    expect(said('resp', { q: 'บริษัท a' })).toEqual([['มาลี', 1]]);
  });
  it('nothing about a result or a quotation: they are of work under way', () => {
    expect(fields().map((x) => x.key)).toEqual(['resp', 'source', 'service', 'referral', 'section']);
  });
});

describe('which place of the wave stays open', () => {
  const of = (...ids: string[]) => waitSlots(rowsOf(state({ due: { day: T }, jan: { day: '2027-01-04' }, none: { day: '' } })).filter((r) => ids.includes(r.d.id)), T);
  const all = of('due', 'jan', 'none');
  it('the one it opens on, until another is pressed', () => {
    const a = holdSlot(null, 'x', '', all);
    expect([a.key, holdSlot(a, 'x', '2027-01', all).key]).toEqual(['due', '2027-01']);
  });
  it('its last one done, it does not jump to another', () => {
    const a = holdSlot(null, 'x', '', all), b = holdSlot(a, 'x', '2027-01', all);
    expect([holdSlot(a, 'x', '', of('jan', 'none')).key, holdSlot(b, 'x', '2027-01', of('none')).key]).toEqual(['due', '2027-01']);
  });
  it('a new filter that leaves nobody in it opens where there is somebody, and back again without it', () => {
    const a = holdSlot(null, 'x', '2027-01', all), b = holdSlot(a, 'y', '2027-01', of('none')), c = holdSlot(b, 'x', '2027-01', all);
    expect([a.key, b.key, c.key]).toEqual(['2027-01', 'none', '2027-01']);
  });
  it('nobody there yet (the team’s data has not come): nothing is held', () => {
    const a = holdSlot(null, 'x', '', of());
    expect(holdSlot(a, 'x', '', of('none')).key).toBe('none');
  });
});

describe('the last thing noted of a customer', () => {
  const s = state({
    met: { day: '', steps: { CONTACT: ['2026-12-10', 'ส่งข้อมูลให้แล้ว'], FOLLOW: ['2026-12-18', ' ขอคุยกับโรงงานก่อน '] } },
    called: { day: '', steps: { FOLLOW: ['2026-12-18', 'ขอคุยกับโรงงานก่อน'] } },
    file: { day: '', steps: { CONTACT: ['', 'โทรครั้งแรก'], FOLLOW: ['', 'รอผู้บริหาร'] } },
    paid: { day: '', steps: { CONTACT: ['2026-12-01', 'คุยแล้ว'], 'CLOSED DEAL': ['2026-12-05', 'ยังไม่ตัดสินใจ'], PAY1: ['2026-12-06', 'มัดจำ'] } },
    dry: { day: '', steps: { CONTACT: ['2026-12-01'] } },
  });
  s.acts!['called/1'] = { id: '1', deal: 'called', d: '2026-12-20', type: 'call', note: 'โทรแล้ว ให้โทรอีกที', stage: '', pid: '', by: 'me', at: '2026-12-20T03:00:00.000Z' };
  const of = (id: string) => noteOf(s, s.deals[id], T);
  it('the newest, of its steps and its contacts', () => {
    expect([of('met'), of('called')]).toEqual([{ d: '2026-12-18', n: 'ขอคุยกับโรงงานก่อน' }, { d: '2026-12-20', n: 'โทรแล้ว ให้โทรอีกที' }]);
  });
  it('without days (a file’s): the latest step’s', () => {
    expect(of('file')).toEqual({ d: '', n: 'รอผู้บริหาร' });
  });
  it('not its result nor its payments; nothing where nothing is written', () => {
    expect([of('paid'), of('dry')]).toEqual([{ d: '2026-12-01', n: 'คุยแล้ว' }, null]);
  });
});
