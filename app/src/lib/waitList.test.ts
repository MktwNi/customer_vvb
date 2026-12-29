/**
 * Who the tab Waiting lists, by the day to contact them (lib/waitList.ts): the customers Waiting of every year and the
 * closed jobs kept to be asked again, the months of the wave and what stands in each, the one that opens first, and what
 * a row says of its day. Made-up companies.
 */
import { describe, expect, it } from 'vitest';
import { STATUS_KEY, markRec } from './custStatus';
import { emptySales, newDeal, type Deal, type SalesState } from './sales';
import { dayGroups, openKey, slotOf, waitFilter, waitRows, waitSlots, whenOf, whatFor, type WaitRow } from './waitList';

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
  it('opens on those due, else the nearest month with anyone, else what is after them, else those without a day', () => {
    const at = (jobs: Record<string, Job>) => openKey(waitSlots(rowsOf(state(jobs)), T));
    expect(at({ a: { day: T }, b: { day: '2027-01-04' } })).toBe('due');
    expect(at({ a: { day: '2027-03-01' }, b: { day: '2027-02-04' }, c: { day: '' } })).toBe('2027-02');
    expect(at({ a: { day: '2029-03-01' }, c: { day: '' } })).toBe('later');
    expect(at({ c: { day: '' } })).toBe('none');
    expect(at({})).toBe('due');
  });
  it('a slot asked for that is not there is the one that opens', () => {
    expect(slotOf(w, '2020-01').key).toBe('due');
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
