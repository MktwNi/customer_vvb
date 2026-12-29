/**
 * The customers' statuses, seen as a whole: every status put to every other one and back again, and one set of customers
 * read by every page (the tracker, สรุปผู้บริหาร, the CSV, the bell, แผนติดต่อ), which must say the same of them.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { bizOverview } from './bizOverview';
import { CUST_STS, markRec, ST_PICKS, ST_WORD, STATUS_KEY, type CustSt } from './custStatus';
import { GccEngine } from './engine';
import { bellItems, NOTIFY_CFG0 } from './notify';
import { planRows } from './planList';
import { callDue, custStatus, filterDeals, jointAttr, jointOf, moneySum, salesStats, statusSums, type Deal, type SalesFilter } from './sales';
import { byCompany } from './statusGroups';
import { memoryStore } from './storage';
import { jobsOf, waitDeals, waitFilter, waitRows } from './waitList';
import { closedTabRows, tableExportOf, tableFileRows } from './workUi';

const T = '2026-12-29', YEAR = '2569';
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T03:00:00Z'));
});
afterAll(() => void vi.useRealTimers());

/** An engine with no team and no register: what is recorded needs neither. */
function solo() {
  const e = new GccEngine();
  e.store = memoryStore();
  e.loading = false;
  return e;
}
const add = (e: GccEngine, client: string, p: Partial<Deal> = {}) => {
  const id = e.addDeal({ client, year: YEAR, section: 'TGO', resp: 'หัวหน้า' })!.id;
  e.sales.deals[id] = { ...e.sales.deals[id], ...p };
  return id;
};
/** A joint quotation on `payer`'s row for these companies' rows. */
const join = (e: GccEngine, payer: string, companies: string[], title = 'ร่วม') => {
  e.sales.jqt = { ...e.sales.jqt, [payer]: { title, at: '1', by: '' } };
  e.sales.jqm = { ...e.sales.jqm, ...Object.fromEntries(companies.map((m) => [`${payer}/${m}`, { share: null, pct: null, at: '1', by: '' }])) };
};
const step = (e: GccEngine, id: string, stage: string, d: string, n = '') => void e.setStep(id, stage, { d, n });
const st = (e: GccEngine, id: string): CustSt => custStatus(e.sales, e.sales.deals[id], T);
const steps = (e: GccEngine, id: string) => Object.fromEntries(Object.entries(e.sales.steps).filter(([k]) => k.startsWith(id + '/')));
const history = (e: GccEngine, id: string) => Object.values(e.sales.log).filter((l) => l.deal === id).length;
/** A tracker's file as a person sums it in Excel: each row's columns by name (`attr`: jointAttr of the filters it is under). */
function sheet(e: GccEngine, deals: Deal[], attr = false) {
  const [head, ...rows] = e.salesCsv(deals, attr).trim().split('\r\n').map((l) => l.split('","').map((x) => x.replace(/^"|"$/g, '')));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
const pick = (e: GccEngine, id: string, to: CustSt) =>
  to === 'won' || to === 'lost' ? e.pickResult(id, to) : e.setCustStatus(id, to as 'talk' | 'quoted' | 'wait', to === 'wait' ? { day: '2027-01-04', why: 'รองบปีหน้า' } : {});

describe('every status put to every other, and back', () => {
  /** How a job comes to its status: by what was recorded, or by a pick. */
  const HOW: [CustSt, string, (e: GccEngine, id: string) => void][] = [
    ['new', 'nothing recorded', () => undefined],
    ['talk', 'a contact', (e, id) => step(e, id, 'CONTACT', '2026-12-01')],
    ['talk', 'picked over a quotation', (e, id) => (step(e, id, 'QUOTATION', '2026-12-01'), pick(e, id, 'talk'))],
    ['quoted', 'a quotation', (e, id) => step(e, id, 'QUOTATION', '2026-12-01')],
    ['wait', 'picked for another day', (e, id) => e.setCustStatus(id, 'wait', { day: '2027-03-01' })],
    ['won', 'the result', (e, id) => step(e, id, 'CLOSED DEAL', '2026-12-20', 'YES')],
    ['lost', 'the result', (e, id) => step(e, id, 'CLOSED DEAL', '2026-12-20', 'NO')],
  ];
  it.each(HOW.flatMap(([from, how, put]) => ST_PICKS.map((to) => [from, how, to, put] as const)))('%s (%s) to %s', (from, _how, to, put) => {
    const e = solo(), one = add(e, 'ลูกค้า'), payer = add(e, 'ผู้จ่าย'), a = add(e, 'บริษัท ก'), b = add(e, 'บริษัท ข');
    join(e, payer, [a, b]);
    // (one of the companies had said YES by itself: what is picked for the whole quotation goes over it)
    step(e, a, 'CLOSED DEAL', '2026-12-10', 'YES');
    for (const [id, all] of [[one, [one]], [payer, [payer, a, b]]] as const) {
      put(e, id);
      const was = all.map((x) => [st(e, x), steps(e, x)]), had = st(e, id), n = history(e, id);
      // (a joint quotation is being talked about once anything is recorded of one of its companies)
      expect(had).toBe(from === 'new' && id === payer ? 'talk' : from);
      const u = pick(e, id, to);
      if (!u) {
        // nothing to write: it has that status already, and keeps the day it came to it
        expect([to, all.map((x) => [st(e, x), steps(e, x)])]).toEqual([had, was]);
        continue;
      }
      expect(all.map((x) => st(e, x))).toEqual(all.map(() => to));
      // (a result is a line of its own step in the history, rewritten when it is corrected within ten minutes)
      if (to !== 'won' && to !== 'lost') expect(history(e, id)).toBe(n + 1);
      expect(e.undoCustStatus(u)).toBe(true);
      expect(all.map((x) => [st(e, x), steps(e, x)])).toEqual(was);
    }
  });
});

describe('the same customers on every page', () => {
  /** One customer of each kind, their Forecasts powers of two (no two sums are alike), and two joint quotations. */
  function customers() {
    const e = solo();
    add(e, 'ยังไม่เริ่ม', { forecast: 1 });
    step(e, add(e, 'กำลังพูดคุย', { forecast: 2, source: ['Event'] }), 'CONTACT', '2026-12-20');
    step(e, add(e, 'เสนอราคาแล้ว', { forecast: 4 }), 'QUOTATION', '2026-12-20');
    step(e, add(e, 'ได้งาน ยังเปิด', { forecast: 8, actual: 5, source: ['Event', 'TGO'] }), 'CLOSED DEAL', '2026-12-20', 'YES');
    step(e, add(e, 'ได้งาน ปิดแล้ว', { forecast: 16, actual: 16, jobStatus: 'closed', closedDate: T }), 'CLOSED DEAL', '2026-12-20', 'YES');
    e.setCustStatus(add(e, 'รอ', { forecast: 32, source: ['TGO'] }), 'wait', { day: '2027-01-04' });
    step(e, add(e, 'ไม่ได้งาน', { forecast: 64, source: ['TGO'] }), 'CLOSED DEAL', '2026-12-20', 'NO');
    add(e, 'ปิดโดยไม่มีผล', { forecast: 128, jobStatus: 'closed', closedDate: T });
    // a joint quotation won, one of whose companies withdrew; and one that waits, a company of which had said YES
    const p = add(e, 'ผู้จ่ายหนึ่ง', { forecast: 256, actual: 100 }), [a, b, c] = ['ร่วมหนึ่ง ก', 'ร่วมหนึ่ง ข', 'ร่วมหนึ่ง ค'].map((x) => add(e, x, { source: ['Event'] }));
    join(e, p, [a, b, c], 'หนึ่ง');
    step(e, c, 'CLOSED DEAL', '2026-12-01', 'NO');
    step(e, p, 'CLOSED DEAL', '2026-12-20', 'YES');
    const q = add(e, 'ผู้จ่ายสอง', { forecast: 512 }), [f, g] = ['ร่วมสอง ก', 'ร่วมสอง ข'].map((x) => add(e, x));
    join(e, q, [f, g], 'สอง');
    step(e, f, 'CLOSED DEAL', '2026-12-01', 'YES');
    e.setCustStatus(q, 'wait', { day: '2027-02-01' });
    return e;
  }

  it('each status has the same customers and the same money in the tracker, สรุปผู้บริหาร and the CSV', () => {
    const e = customers(), S = e.sales, all = filterDeals(S, { year: YEAR }, T);
    const t = salesStats(S, all, T), by = t.byStatus, o = bizOverview({ sales: S, projects: [], runs: [] }, T, { year: YEAR });
    // by hand: the companies of the two joint quotations have their payers' status, but for the one that withdrew
    expect(CUST_STS.map((k) => [k, by[k].n, by[k].fc])).toEqual([['new', 1, 1], ['talk', 1, 2], ['quoted', 1, 4], ['won', 4, 8 + 16 + 256], ['wait', 3, 32 + 512], ['lost', 3, 64 + 128]]);
    expect([t.forecast, t.actual, t.yes, t.no, t.winRate]).toEqual([1 + 2 + 4 + 8 + 16 + 256, 5 + 16 + 100, 4, 2, 67]);

    // สรุปผู้บริหาร
    const x = o.total;
    expect([x.sell, x.doing + x.done, x.wait, x.lost]).toEqual([by.new.n + by.talk.n + by.quoted.n, by.won.n, by.wait.n, by.lost.n]);
    expect([x.sellFc, x.wonFc, x.waitFc, x.lostFc, x.fc, x.ac]).toEqual([by.new.fc + by.talk.fc + by.quoted.fc, by.won.fc, by.wait.fc, by.lost.fc, t.forecast, t.actual]);
    expect([o.sales.jobs, o.sales.won, o.sales.no, Math.round((100 * o.sales.won) / (o.sales.won + o.sales.no)), o.sales.overdue]).toEqual([t.total, t.yes, t.no, t.winRate, t.overdue]);
    const src = (g: { name: string; n: number; fc: number }) => [g.name, g.n, g.fc];
    expect(o.sales.sources.map(src).sort()).toEqual(Object.entries(t.bySource).filter(([, v]) => v.n).map(([name, v]) => [name, v.n, v.forecast]).sort());

    // the CSV: a payer is not a customer, and its row holds the money of its joint quotation
    const rows = sheet(e, all), of = (k: CustSt) => rows.filter((r) => r['สถานะ'] === ST_WORD[k] || (k === 'lost' && r['สถานะ'] === 'ปิดงาน'));
    const sum = (rs: typeof rows, k: string) => rs.reduce((a, r) => a + +(r[k] || 0), 0);
    expect(rows).toHaveLength(all.length);
    expect(CUST_STS.map((k) => [k, of(k).filter((r) => !r['ใบเสนอราคาร่วม'].includes('ผู้จ่าย |')).length, sum(of(k), 'FORECAST (บาท)')])).toEqual(CUST_STS.map((k) => [k, by[k].n, by[k].fc]));
    expect(sum(rows, 'ACTUAL (บาท)')).toBe(t.actual);
  });

  it('those whose day has come are the same in the bell, แผนติดต่อ, สรุปผู้บริหาร and the tracker', () => {
    const e = solo(), S = e.sales;
    // (put to Waiting some time ago: a day that has passed is not one to pick)
    const mark = (id: string, day: string) => { S.steps[`${id}/${STATUS_KEY}`] = markRec({ st: 'wait', day, why: '' }); };
    const wait = (client: string, day: string, p: Partial<Deal> = {}) => {
      const id = add(e, client, p);
      mark(id, day);
      return id;
    };
    const yesterday = wait('เมื่อวาน', '2026-12-28'), today = wait('วันนี้', T), far = wait('งานปีก่อน', '2026-12-27', { year: '2568' });
    wait('พรุ่งนี้', '2026-12-30');
    wait('ปีหน้า', '2027-06-01');
    wait('ยังไม่มีวัน', '');
    step(e, wait('ติดต่อแล้ว', '2026-12-20'), 'CONTACT', '2026-12-21');
    step(e, wait('ได้งานแล้ว', '2026-12-20'), 'CLOSED DEAL', '2026-12-21', 'YES');
    wait('ปิดแล้ว', '2026-12-20', { jobStatus: 'closed' });
    // a joint quotation: the bell tells of its payer, in one line that counts the companies to call; the plan and the overview of each of them
    const p = add(e, 'ผู้จ่าย'), [a, b, c] = ['ร่วม ก', 'ร่วม ข', 'ร่วม ค'].map((x) => add(e, x));
    join(e, p, [a, b, c]);
    step(e, c, 'CLOSED DEAL', '2026-12-01', 'NO');
    mark(p, '2026-12-28');

    const due = [yesterday, today, far, a, b].sort();
    const companies = (id: string) => jointOf(S, S.deals[id])?.members.map((m) => m.deal.id).filter((m) => st(e, m) === 'wait') || [id];
    expect(Object.values(S.deals).filter((d) => callDue(S, d, T)?.why === 'day').map((d) => d.id).sort()).toEqual(due);
    expect(waitRows(S, waitDeals(S, T), T).filter((r) => r.day && r.day <= T).flatMap((r) => r.deals.map((d) => d.id)).sort()).toEqual(due);
    const bell = bellItems({ S, tasks: [], owners: {}, coName: () => '', me: '', caps: null, live: null, checks: {}, cfg: NOTIFY_CFG0, scope: 'team', today: T }).groups.find((g) => g.kind === 'recon')!;
    expect(bell.rows.filter((r) => r.count).flatMap((r) => companies(r.go.deal!)).sort()).toEqual(due);
    expect([bell.n, bell.rows.filter((r) => r.count).length]).toEqual([due.length, due.length - 1]);
    const plan = planRows({ company: () => undefined, watch: [], tasks: [], owners: {}, stages: {}, sales: S, year: YEAR, today: T });
    expect(plan.filter((r) => r.due).flatMap((r) => r.jobs.map((j) => j.deal.id)).sort()).toEqual(due);
    // (these two are of the year picked: last year's job is on the list of its own year)
    const o = bizOverview({ sales: S, projects: [], runs: [] }, T, { year: YEAR }), ofYear = due.filter((x) => x !== far);
    expect(o.sales.follow.filter((x) => x.call?.why === 'day').map((x) => x.id).sort()).toEqual(ofYear);
    expect([o.sales.due, filterDeals(S, { year: YEAR, quick: 'overdue' }, T).length]).toEqual([ofYear.length, ofYear.length]);
  });
});

describe('a file holds what the screen it is taken from shows', () => {
  type F = Omit<SalesFilter, 'year'>;
  const FC = 'FORECAST (บาท)', JOINT = 'ใบเสนอราคาร่วม', WHO = 'POTENTIAL CLIENT';
  const sum = (rows: Record<string, string>[], k: string) => rows.reduce((a, r) => a + +(r[k] || 0), 0);
  /** A joint quotation of 1,000 for two companies, มาลี's 600 and วิชัย's 400, its payer in มาลี's care. */
  function shared(p: Partial<Deal> = {}) {
    const e = solo(), payer = add(e, 'ผู้จ่าย', { forecast: 1000, actual: 100, resp: 'มาลี', ...p }), a = add(e, 'ร่วม ก', { resp: 'มาลี', ...p }), b = add(e, 'ร่วม ข', { ...p, resp: 'วิชัย' });
    join(e, payer, [a, b]);
    e.sales.jqm![`${payer}/${a}`].share = 600;
    e.sales.jqm![`${payer}/${b}`].share = 400;
    return { e, payer, a, b };
  }
  const by = (who: string): F => (who ? { resp: { v: [who] } } : {});
  const table = (e: GccEngine, f: F) => {
    const F = { year: YEAR, ...f };
    return tableFileRows(filterDeals(e.sales, F, T), closedTabRows(e.sales, F, T), F);
  };

  it('of the tab Waiting: a joint quotation holds the parts of the companies that wait and are listed, as the tab sums them', () => {
    const { e, payer, a } = shared(), S = e.sales;
    e.setCustStatus(payer, 'wait', { day: '2027-02-01' });
    const file = (f: F) => {
      const jobs = jobsOf(waitRows(S, waitFilter(S, f, T), T)), rows = sheet(e, jobs, true);
      expect(sum(rows, FC)).toBe(statusSums(S, jobs, T, jointAttr(f)).wait.fc);
      return rows;
    };
    const cells = (rows: Record<string, string>[]) => rows.map((r) => [r[WHO], r[FC], r['ACTUAL (บาท)']]);
    expect(cells(file(by('')))).toEqual([['ผู้จ่าย', '1000', '100'], ['ร่วม ก', '', ''], ['ร่วม ข', '', '']]);
    const his = file(by('วิชัย'));
    expect(cells(his)).toEqual([['ผู้จ่าย', '400', '40'], ['ร่วม ข', '', '']]);
    expect(his[0][JOINT]).toContain('2 บริษัท | นับส่วนของ 1 บริษัทในไฟล์นี้');
    // (the two count columns are the ปิดงาน tab's)
    expect(Object.keys(his[0])).not.toContain('นับเป็นงาน');
    expect(sum(file(by('มาลี')), FC)).toBe(600);
    // one of them withdraws: it waits no longer, and the quotation is the other's
    step(e, a, 'CLOSED DEAL', '2026-12-28', 'NO');
    expect(cells(file(by('')))).toEqual([['ผู้จ่าย', '1000', '100'], ['ร่วม ข', '', '']]);
  });

  it('of the table: the same, and the payer whom the filter leaves out leads the companies with their part', () => {
    const { e, payer, b } = shared(), S = e.sales;
    add(e, 'ลูกค้าของวิชัย', { resp: 'วิชัย', forecast: 7 });
    const rows = (f: F) => sheet(e, table(e, f), byCompany(f));
    expect(rows(by('วิชัย')).map((r) => [r[WHO], r[FC]])).toEqual([['ผู้จ่าย', '400'], ['ร่วม ข', ''], ['ลูกค้าของวิชัย', '7']]);
    for (const f of [by(''), by('มาลี'), by('วิชัย')]) {
      expect(sum(rows(f), FC)).toBe(moneySum(S, table(e, f), jointAttr(f)).fc);
      // (the menu says as many as the file has)
      expect(tableExportOf(S, table(e, f), jointAttr(f), T)).toEqual({ n: rows(f).length, has: { wait: false, closed: false } });
    }
    // a filter that reads a joint quotation as one job (a search, a service): its whole money with its payer there, else none
    expect(rows({ q: 'ร่วม ข' }).map((r) => [r[WHO], r[FC]])).toEqual([['ร่วม ข', '']]);
    // a status picked: the parts of the companies that are of it, as its box over the table says
    step(e, payer, 'QUOTATION', '2026-12-20');
    step(e, b, 'CLOSED DEAL', '2026-12-28', 'YES');
    const box = statusSums(S, filterDeals(S, { year: YEAR }, T), T);
    for (const [st, who, fc] of [['quoted', 'ร่วม ก', 600], ['won', 'ร่วม ข', 400]] as const) {
      const f: F = { st };
      expect(sheet(e, table(e, f), byCompany(f)).map((r) => [r[WHO], r[FC]])).toEqual([['ผู้จ่าย', String(fc)], [who, '']]);
      expect(box[st].fc).toBe(fc);
    }
  });

  it('of the table: the closed jobs too, but with a status or a quick view picked only those that are of it', () => {
    const e = solo();
    const won = add(e, 'ได้งาน ยังเปิด'), lost = add(e, 'ไม่ได้งาน ยังเปิด'), late = add(e, 'ค้างติดตาม', { at: '2026-01-05T03:00:00Z' });
    const shut = add(e, 'ได้งาน ปิดแล้ว', { jobStatus: 'closed', closedDate: T }), gone = add(e, 'ไม่ได้งาน ปิดแล้ว', { jobStatus: 'closed', closedDate: T });
    const wait = add(e, 'รอ');
    for (const id of [won, shut]) step(e, id, 'CLOSED DEAL', '2026-12-20', 'YES');
    for (const id of [lost, gone]) step(e, id, 'CLOSED DEAL', '2026-12-20', 'NO');
    e.setCustStatus(wait, 'wait', { day: '2027-02-01' });
    const ids = (f: F) => table(e, f).map((d) => d.id);
    // (the one added first leads; the closed ones follow the open ones)
    expect(ids({})).toEqual([late, won, lost, wait, shut, gone]);
    expect(ids({ st: 'won' })).toEqual([won, shut]);
    expect(ids({ st: 'lost' })).toEqual([lost, gone]);
    expect(ids({ st: 'wait' })).toEqual([wait]);
    expect(ids({ quick: 'overdue' })).toEqual([late]);
    // which of the other tabs' jobs are in it, for the menu to say
    const has = (f: F) => tableExportOf(e.sales, table(e, f), false, T).has;
    expect([{}, { st: 'won' }, { st: 'wait' }, { quick: 'overdue' }].map((f) => has(f as F))).toEqual([{ wait: true, closed: true }, { wait: false, closed: true }, { wait: true, closed: false }, { wait: false, closed: false }]);
  });

  it('says a day to contact again only while it is to be done', () => {
    const e = solo(), day = (id: string) => sheet(e, [e.sales.deals[id]])[0]['ติดต่อใหม่'];
    const mark = (client: string, d: string) => {
      const id = add(e, client);
      e.sales.steps[`${id}/${STATUS_KEY}`] = markRec({ st: 'wait', day: d, why: 'รองบ' });
      return id;
    };
    const ahead = mark('ยังไม่ถึง', '2027-02-01'), due = mark('ถึงแล้ว', '2026-12-20'), met = mark('ติดต่อแล้ว ยังไม่ใส่วันใหม่', '2026-12-20');
    step(e, met, 'CONTACT', '2026-12-28');
    expect([ahead, due, met].map(day)).toEqual(['2027-02-01', '2026-12-20', '']);
    expect(sheet(e, [e.sales.deals[met]])[0]['รออะไรอยู่']).toBe('รองบ');
  });
});
