/**
 * ภาพรวมธุรกิจ (lib/bizOverview.ts) on a made-up team: Company A to H, no real names. The expected figures are worked
 * out by hand from the fixture below.
 */
import { describe, expect, it } from 'vitest';
import { allJobs, bizOverview, lineOf, NO_SERVICE, type BizCount, type BizSrc } from './bizOverview';
import { customersOf, emptySales, filterDeals, newDeal, salesStats, type Deal, type SalesState } from './sales';
import { makeProject, progKey, recToProject, type Project, type ProjStatus } from './consult';
import { markRec, STATUS_KEY, type CustSt, type StMark } from './custStatus';
import type { Run } from './event';

const TODAY = '2026-12-08';
const YEAR = '2569';

function tracker(): SalesState {
  const s = emptySales();
  const deal = (id: string, p: Partial<Deal> & { client: string }, steps: Record<string, [string, string?]> = {}) => {
    s.deals[id] = newDeal({ id, year: YEAR, section: 'Partner', order: Object.keys(s.deals).length, ...p }, 'ทดสอบ', '2026-09-01T05:00:00.000Z');
    for (const [k, [d, n = '']] of Object.entries(steps)) s.steps[`${id}/${k}`] = { d, n };
  };
  // A: a verification case being sold, quotation sent (forecast 85,800)
  deal('dA', { client: 'Company A', service: ['VVB-CFO'], forecast: 85800 }, { CONTACT: ['2026-11-01'], QUOTATION: ['2026-11-10'] });
  // B: a verification case won and open, paid in part (actual 43,680 of 62,400)
  deal('dB', { client: 'Company B', service: ['VVB-CFO'], forecast: 62400, actual: 43680 }, { CONTACT: ['2026-10-01'], 'CLOSED DEAL': ['2026-11-01', 'YES'] });
  // C: a consulting job won, a project made from it (the project says it is under way)
  deal('dC', { client: 'Company C', service: ['CFO'], forecast: 300000 }, { 'CLOSED DEAL': ['2026-10-15', 'YES'] });
  // D: a consulting job lost
  deal('dD', { client: 'Company D', service: ['CFP'], forecast: 90000 }, { 'CLOSED DEAL': ['2026-10-20', 'NO'] });
  // E: an in-house course sold, closed and won (done)
  deal('dE', { client: 'Company E', service: ['Course Training'], forecast: 50000, actual: 50000, jobStatus: 'closed', closedDate: '2026-11-30' }, { 'CLOSED DEAL': ['2026-11-01', 'YES'] });
  // F: no service, just contacted
  deal('dF', { client: 'Company F' });
  // G: a job of last year: not in this year's picture
  deal('dG', { client: 'Company G', service: ['CFO'], year: '2568' });
  return s;
}

function project(id: string, deal: string, status: ProjStatus, budget = 0, paid = 0) {
  const r = makeProject({ id, name: 'โครงการ ' + id, client: 'Company ' + id, gid: null, deal, owner: 'cb', tpl: 'cfo', start: '2026-10-01', budget, at: '2026-10-01T00:00:00Z', by: 'ทดสอบ' });
  // (done: every task of it is)
  const prog = status === 'done' ? Object.fromEntries(r.phases.flatMap((ph) => ph.tasks).map((t) => [progKey(id, t.wbs), { pr: 1, set: true, at: '', by: '' }])) : {};
  const p = recToProject({ ...r, status }, prog, TODAY);
  p.money = { budget, billed: paid, paid, exp: 0 };
  return { p, deal };
}

/** A joint quotation (h, payer Company P, VVB-CFP, 90,000) for three companies: J1 (its share 60,000), J2 (the rest) and
 *  J3, which withdrew. `won`: the payer said YES; `own`: J1 and J2 have a YES of their own as well; `paid`: the payer's
 *  one payment came in; `closed`: the whole quotation is closed. */
function joint(s: SalesState, o: { won?: boolean; own?: boolean; paid?: boolean; closed?: boolean } = {}): SalesState {
  const add = (id: string, p: Partial<Deal> & { client: string }) => (s.deals[id] = newDeal({ id, year: YEAR, section: 'Event Exhibition', order: 50, ...(o.closed ? { jobStatus: 'closed', closedDate: '2026-11-25' } : {}), ...p }, 'ทดสอบ', '2026-09-01T05:00:00.000Z'));
  add('h', { client: 'Company P', service: ['VVB-CFP'], resp: 'หมิว', forecast: 90000, ...(o.paid ? { actual: 90000 } : {}) });
  add('j1', { client: 'Company J1', resp: 'หมิว', source: ['Event'] });
  add('j2', { client: 'Company J2', resp: 'มกร', source: ['Event', 'TGO'] });
  add('j3', { client: 'Company J3', resp: 'มกร', source: ['Event'] });
  const at = '2026-10-01T03:00:00.000Z';
  s.jqt = { h: { title: 'CFP Company P', at, by: 'ทดสอบ' } };
  s.jqm = { 'h/j1': { share: 60000, pct: null, at, by: 'ทดสอบ' }, 'h/j2': { share: null, pct: null, at, by: 'ทดสอบ' }, 'h/j3': { share: null, pct: null, at, by: 'ทดสอบ' } };
  for (const id of ['h', 'j1', 'j2', 'j3']) s.steps[`${id}/QUOTATION`] = { d: '2026-10-01', n: 'QT-2569-001' };
  s.steps['j3/CLOSED DEAL'] = { d: '2026-10-05', n: 'NO' };
  if (o.won) s.steps['h/CLOSED DEAL'] = { d: '2026-10-20', n: 'YES' };
  if (o.own) for (const id of ['j1', 'j2']) s.steps[`${id}/CLOSED DEAL`] = { d: '2026-10-20', n: 'YES' };
  if (o.paid) s.steps['h/PAY1'] = { d: '2026-11-20', n: 'รับชำระแล้ว' };
  return s;
}

const run = (id: string, start: string, end: string, status: Run['status'], reg: number, revenue: number, due: number): Run => ({
  id, code: 'CFO-B0' + id, course: 'cfo-basic', name: '', no: 1, start, end, time: '', mode: 'onsite', venue: '', seats: 40, status,
  price: { early: 0, earlyEnd: '', normal: 0, group: 0, alumni: 0 }, certPct: 80, hours: 12, agenda: [], budget: [], reg, paid: reg, revenue, due,
});

function src(): BizSrc {
  return {
    sales: tracker(),
    // H: a project made without a job (budget 200,000, paid 50,000); the project of C
    projects: [project('H', '', 'going', 200000, 50000), project('C', 'dC', 'going')],
    runs: [
      run('1', '2026-10-01', '2026-10-02', 'done', 30, 300000, 0), // done
      run('2', '2027-01-15', '2027-01-16', 'open', 12, 60000, 60000), // next year: left out
      run('3', '2026-12-20', '2026-12-21', 'open', 20, 80000, 40000), // taking registrations
      run('4', '2026-11-01', '2026-11-02', 'cancel', 0, 0, 0), // cancelled: left out
    ],
  };
}

describe('the line a service is sold under', () => {
  it('VVB… is verification, a course or an event training, the consulting list consulting, anything else other', () => {
    expect(['VVB', 'VVB-CFO', 'vvb-t-ver'].map(lineOf)).toEqual(['verify', 'verify', 'verify']);
    expect(['Course Training', 'CF-EVENT'].map(lineOf)).toEqual(['train', 'train']);
    expect(['CFO', 'CFP', 'T-VER', 'CF', 'LESS', 'CC', 'Program Development'].map(lineOf)).toEqual(Array(7).fill('consult'));
    expect(['GCT', '', 'บริการใหม่'].map(lineOf)).toEqual(['other', 'other', 'other']);
  });
});

describe('bizOverview', () => {
  const o = bizOverview(src(), TODAY, { year: YEAR });
  const line = (k: string) => o.lines.find((l) => l.key === k)!;

  it('counts each job once, by line and state; a lost job apart, other years left out', () => {
    expect(line('verify')).toMatchObject({ sell: 1, doing: 1, done: 0, fc: 85800 + 62400, ac: 43680, sellFc: 85800, wonFc: 62400 });
    expect(line('verify').rows.map((r) => r.name)).toEqual(['VVB-CFO']);
    // C's job (through its project) and H's project on its own
    expect(line('consult')).toMatchObject({ sell: 0, doing: 2, done: 0, fc: 300000 + 200000, ac: 50000 });
    // E's in-house course, run 1 done and run 3 taking registrations
    expect(line('train')).toMatchObject({ sell: 1, doing: 0, done: 2, fc: 50000 + 300000 + 120000, ac: 50000 + 300000 + 80000 });
    expect(line('other').rows).toEqual([expect.objectContaining({ name: NO_SERVICE, sell: 1 })]);
    // D's job was lost: in its line and the total as lost, its Forecast in no other sum
    expect(line('consult')).toMatchObject({ lost: 1, lostFc: 90000 });
    expect(line('consult').rows.map((r) => [r.name, r.doing, r.lost])).toEqual([['CFO', 2, 0], ['CFP', 0, 1]]);
    expect(o.total).toMatchObject({ sell: 3, doing: 3, done: 2, lost: 1, lostFc: 90000 });
    expect(o.filtered).toBe(false);
  });

  it('puts each job of the tracker at the furthest step it reached: money received puts it at ชำระเงิน', () => {
    // B and E have an Actual typed without a payment recorded; C is won and nothing came in yet
    expect(o.stages.map((g) => [g.label, g.n, g.fc, g.ac])).toEqual([
      ['ติดต่อประสานงาน', 1, 0, 0], ['ส่งใบเสนอราคา', 1, 85800, 0], ['ติดตามผล', 0, 0, 0], ['ได้งาน รอชำระ', 1, 300000, 0], ['ชำระเงิน', 2, 112400, 93680],
    ]);
  });

  it('lists the work under way: projects, won jobs without a project, runs still to come', () => {
    expect(o.active.map((a) => a.key).sort()).toEqual(['d:dB', 'p:C', 'p:H', 'r:3']);
    const r3 = o.active.find((a) => a.key === 'r:3')!;
    expect(r3).toMatchObject({ line: 'train', sub: 'สมัคร 20 จาก 40 ที่นั่ง', due: '2026-12-20', late: false, pct: 0.5 });
    // nobody has said yet how far a project is: nothing of it is done, not what its plan has by now, and that is late
    expect(o.active.find((a) => a.key === 'p:C')).toMatchObject({ pct: 0, late: true, lateWord: 'เลยกำหนด', due: '2026-10-01' });
  });

  it('counts a project made without a job in one year: the one it ended in, or this one while it is open', () => {
    const years = (r: { p: Project; deal: string }, today = TODAY) =>
      ['2567', '2568', '2569', '2570'].filter((year) => allJobs(bizOverview({ sales: emptySales(), projects: [r], runs: [] }, today, { year }).total) > 0);
    // its plan runs from Oct 2569 into 2570
    expect(years(project('H', '', 'going'))).toEqual(['2569']);
    expect(years(project('H', '', 'hold'), '2027-02-01')).toEqual(['2570']);
    // finished before its plan's end: the day the last task was really finished
    const early = project('H', '', 'done');
    early.p.phases.forEach((ph) => ph.tasks.forEach((t) => (t.aEnd = '2026-12-01')));
    expect(years(early, '2027-02-01')).toEqual(['2569']);
    // not begun yet: the year it starts
    const next = project('H', '', 'open');
    next.p.phases.forEach((ph) => ph.tasks.forEach((t) => ([t.start, t.end] = ['2027-01-10', '2027-03-10'])));
    expect(years(next)).toEqual(['2570']);
  });

  it('counts a project made from a job as that job, whatever the job\'s result is now', () => {
    const consult = (n: string, d = '2026-11-20') => {
      const s = src();
      s.sales.steps['dC/CLOSED DEAL'] = { d: n && d, n };
      const x = bizOverview(s, TODAY, { year: YEAR });
      return [x.lines.find((l) => l.key === 'consult')!, x.active.map((a) => a.key)] as const;
    };
    // H's project beside it is one more under way; D's job was lost
    expect(consult('YES')).toEqual([expect.objectContaining({ sell: 0, doing: 2, lost: 1, fc: 500000 }), expect.arrayContaining(['p:C'])]);
    // the customer took it back, or the result was cleared: one job still, not a project beside it
    for (const [n, o] of [['NO', { sell: 0, doing: 1, lost: 2, fc: 200000, lostFc: 390000 }], ['', { sell: 1, doing: 1, lost: 1, fc: 500000 }]] as const) {
      const [l, active] = consult(n);
      expect(l).toMatchObject(o);
      expect(active).not.toContain('p:C');
    }
  });

  it('the project says where a won job stands, closed in the tracker or not', () => {
    const s = src();
    Object.assign(s.sales.deals.dC, { jobStatus: 'closed', closedDate: '2026-11-30' });
    const at = () => {
      const x = bizOverview(s, TODAY, { year: YEAR }), l = x.lines.find((y) => y.key === 'consult')!;
      return [l.doing, l.done, x.active.some((a) => a.key === 'p:C')];
    };
    expect(at()).toEqual([2, 0, true]);
    s.projects[1].p.status = 'done';
    expect(at()).toEqual([1, 1, false]);
  });

  it('a job with a project is consulting work, its service named or not: counted in the card that lists it', () => {
    const s = src();
    s.sales.deals.dC.service = [];
    const x = bizOverview(s, TODAY, { year: YEAR }), l = x.lines.find((y) => y.key === 'consult')!;
    expect(l.rows.map((r) => [r.name, r.doing])).toEqual([[NO_SERVICE, 1], ['CFO', 1], ['CFP', 0]]);
    expect(l.doing).toBe(x.active.filter((a) => a.line === 'consult').reduce((n, a) => n + a.jobs, 0));
  });

  it('gives zeros and no rows for an empty team', () => {
    const z = bizOverview({ sales: emptySales(), projects: [], runs: [] }, TODAY, { year: YEAR });
    expect(z.total).toMatchObject({ sell: 0, doing: 0, done: 0, lost: 0, fc: 0, ac: 0 });
    expect(z.lines.map((l) => l.key)).toEqual(['verify', 'consult', 'train']);
    expect(z.active).toEqual([]);
  });
});

/** The jobs of a count, lost ones too. */
const jobs = (c: BizCount) => c.sell + c.doing + c.done + c.wait + c.lost;

describe('a joint quotation', () => {
  const of = (o: Parameters<typeof joint>[1], F = {}) => bizOverview({ ...src(), sales: joint(tracker(), o) }, TODAY, { year: YEAR, ...F });
  const verify = (o: ReturnType<typeof bizOverview>) => o.lines.find((l) => l.key === 'verify')!;

  it('gives each company its part of the money, the quotation counted once', () => {
    const o = of({ won: true, own: true, paid: true, closed: true });
    // A selling, B doing (as before), J1 and J2 done with the whole 90,000 between them, J3 withdrew
    expect(verify(o)).toMatchObject({ sell: 1, doing: 1, done: 2, lost: 1, sellFc: 85800, wonFc: 62400 + 90000, fc: 85800 + 62400 + 90000, ac: 43680 + 90000, lostFc: 0 });
    expect(verify(o).rows.map((r) => [r.name, r.done, r.lost, r.ac])).toEqual([['VVB-CFP', 2, 1, 90000], ['VVB-CFO', 0, 0, 43680]]);
  });

  it('is paid through its payer: its companies are at ชำระเงิน once the payer has paid', () => {
    expect(of({ won: true, own: true, paid: true }).stages.map((g) => g.n)).toEqual([1, 1, 0, 1, 4]);
    expect(of({ won: true, own: true }).stages.map((g) => [g.n, g.fc])).toEqual([[1, 0], [1, 85800], [0, 0], [3, 390000], [2, 112400]]);
  });

  it('won by the payer, its companies without a result of their own are won too (as closing it records)', () => {
    const o = of({ won: true });
    expect(verify(o)).toMatchObject({ sell: 1, doing: 3, done: 0, lost: 1, sellFc: 85800, wonFc: 152400 });
    expect(of({}).lines[0]).toMatchObject({ sell: 3, doing: 1, lost: 1, sellFc: 175800 });
  });

  it('adds up to the Sales Tracker: its jobs, Forecast and Actual', () => {
    const s = joint(tracker(), { won: true, own: true, paid: true, closed: true });
    const st = salesStats(s, filterDeals(s, { year: YEAR }, TODAY), TODAY);
    const o = bizOverview({ sales: s, projects: [], runs: [] }, TODAY, { year: YEAR });
    expect(jobs(o.total)).toBe(st.total);
    expect([o.total.fc, o.total.waitFc, o.total.lostFc]).toEqual([st.forecast, st.byStatus.wait.fc, st.byStatus.lost.fc]);
    expect(o.total.ac).toBe(st.actual);
    expect(o.stages.reduce((a, g) => a + g.n, 0) + o.total.lost).toBe(st.total);
    expect(o.stages.reduce((a, g) => a + g.fc, 0)).toBe(o.total.fc);
    expect(o.stages.reduce((a, g) => a + g.ac, 0)).toBe(o.total.ac);
    expect([o.sales.jobs, o.sales.won, o.sales.no, o.sales.overdue]).toEqual([st.total, st.yes, st.no, st.overdue]);
  });

  it('a project made from the payer\'s row is the work of its companies: one line, not a job beside them', () => {
    const s = joint(tracker(), { won: true, own: true });
    s.deals.h.service = ['CFO'];
    const x = (F = {}) => bizOverview({ sales: s, projects: [project('J', 'h', 'going', 90000)], runs: [] }, TODAY, { year: YEAR, ...F });
    // C's job (300,000) and J1 and J2 (90,000 between them) under way; D's job lost, J3 withdrew
    expect(x().lines.find((l) => l.key === 'consult')).toMatchObject({ doing: 3, done: 0, lost: 2, fc: 390000 });
    // (the project first: its plan has begun and nobody has said that anything of it is done, so it is late)
    expect(x().active.filter((a) => a.line === 'consult').map((a) => [a.key, a.jobs])).toEqual([['p:J', 2], ['d:dC', 1]]);
    expect(x({ resp: { v: ['มกร'] } }).active.map((a) => [a.key, a.jobs])).toEqual([['p:J', 1]]);
  });

  it('its companies without a result of their own have the payer\'s, won or lost: none is to follow up', () => {
    const at = (n: string) => {
      const s = joint(tracker());
      s.steps['h/CLOSED DEAL'] = { d: '2026-11-20', n };
      const o = bizOverview({ sales: s, projects: [], runs: [] }, '2026-12-31', { year: YEAR });
      return [o.sales.won, o.total.lost, o.sales.follow.map((f) => f.id).filter((id) => /^j/.test(id)).sort(), o.sales.overdue];
    };
    // (dA dB dC and the lead dL are the tracker's own; J3 withdrew)
    const none = at('รอผล');
    expect(none[2]).toEqual(['j1', 'j2']);
    expect(at('YES')).toEqual([(none[0] as number) + 2, none[1], [], (none[3] as number) - 2]);
    expect(at('NO')).toEqual([none[0], (none[1] as number) + 2, [], (none[3] as number) - 2]);
  });

  it('stands as the tracker\'s status has it: what is said of the whole quotation goes over a company\'s own YES', () => {
    /** J1 and J2 said yes, J3 withdrew; `on` is what the payer's row says then. */
    const at = (on: (s: SalesState) => void) => {
      const s = joint(tracker(), { own: true });
      on(s);
      const st = salesStats(s, filterDeals(s, { year: YEAR }, TODAY), TODAY), x = bizOverview({ sales: s, projects: [], runs: [] }, TODAY, { year: YEAR });
      const by = (ks: CustSt[]) => ks.reduce((a, k) => a + st.byStatus[k].n, 0);
      expect([x.sales.won, x.sales.no, x.total.wait, x.total.lost, x.total.sell]).toEqual([st.yes, st.no, st.byStatus.wait.n, st.byStatus.lost.n, by(['new', 'talk', 'quoted'])]);
      expect([x.total.fc, x.total.waitFc, x.total.lostFc, x.total.wonFc]).toEqual([st.forecast, st.byStatus.wait.fc, st.byStatus.lost.fc, st.byStatus.won.fc]);
      expect(x.sales.sources.map((g) => [g.name, g.won, g.no])).toEqual(['Event', 'TGO'].map((k) => [k, st.bySource[k].yes, st.bySource[k].decided - st.bySource[k].yes]));
      return [verify(x).sell, verify(x).doing, verify(x).wait, verify(x).lost, x.sales.wins.some((w) => /^j/.test(w.id)), x.sales.follow.some((f) => /^j/.test(f.id))];
    };
    const mark = (st: StMark['st']) => (s: SalesState) => { s.steps[`h/${STATUS_KEY}`] = markRec({ st, day: st === 'wait' ? '2027-01-05' : TODAY, why: '' }); };
    // nothing said of the whole: theirs is the answer (A is being sold and B under way beside them, J3 lost)
    expect(at(() => undefined)).toEqual([1, 3, 0, 1, true, false]);
    // the whole quotation waits, or is back at an earlier status
    expect(at(mark('wait'))).toEqual([1, 1, 2, 1, false, false]);
    expect(at(mark('quoted'))).toEqual([3, 1, 0, 1, false, true]);
    // the payer said no
    expect(at((s) => { s.steps['h/CLOSED DEAL'] = { d: '2026-11-20', n: 'NO' }; })).toEqual([1, 1, 0, 3, false, false]);
    // the payer's row closed without an answer: theirs stands
    expect(at((s) => { s.deals.h.jobStatus = 'closed'; })).toEqual([1, 3, 0, 1, true, false]);
  });

  it('without a company yet is one job under its payer, its money still counted', () => {
    const s = joint(tracker(), { won: true });
    s.jqm = {};
    for (const id of ['j1', 'j2', 'j3']) delete s.deals[id];
    expect(customersOf(s, Object.values(s.deals)).map((d) => d.id)).not.toContain('h');
    expect(verify(bizOverview({ ...src(), sales: s }, TODAY, { year: YEAR }))).toMatchObject({ sell: 1, doing: 2, lost: 0, wonFc: 152400 });
  });
});

describe('with a filter', () => {
  const s = joint(tracker(), { won: true, own: true, paid: true, closed: true });
  const o = bizOverview({ ...src(), sales: s }, TODAY, { year: YEAR, resp: { v: ['หมิว'] } });

  it('counts only the jobs of the tracker that pass, a joint quotation by the parts of the companies left', () => {
    expect(o.filtered).toBe(true);
    // J1 alone (the payer is not a customer): 60,000 of the 90,000
    expect(o.total).toMatchObject({ sell: 0, doing: 0, done: 1, lost: 0, fc: 60000, ac: 60000 });
    expect(o.lines.map((l) => [l.key, jobs(l)])).toEqual([['verify', 1], ['consult', 0], ['train', 0]]);
  });

  it('leaves out the projects without a job and the training runs, which have no such fields', () => {
    expect(o.active).toEqual([]);
    // a project made from a job that passes stays with it
    const c = bizOverview({ ...src(), sales: s }, TODAY, { year: YEAR, service: { v: ['CFO'] } });
    expect(c.active.map((a) => a.key)).toEqual(['p:C']);
    expect(c.total).toMatchObject({ doing: 1, fc: 300000 });
  });
});

describe('the sales side: who sells, where customers come from, the latest wins, what to follow up', () => {
  const o = bizOverview({ ...src(), sales: joint(tracker(), { won: true, own: true, paid: true, closed: true }) }, TODAY, { year: YEAR });

  it('gives each person their jobs, wins and money, the most received first, nobody named last', () => {
    expect(o.sales.people.map((p) => [p.name, p.n, p.won, p.fc, p.ac])).toEqual([
      ['หมิว', 1, 1, 60000, 60000], ['มกร', 2, 1, 30000, 30000], ['(ไม่ระบุ)', 6, 3, 85800 + 62400 + 300000 + 50000, 93680],
    ]);
    expect(o.sales.people.reduce((a, p) => a + p.ac, 0)).toBe(43680 + 50000 + 90000);
  });

  it('counts a job in every SOURCE it lists, with the results known', () => {
    expect(o.sales.sources.map((x) => [x.name, x.n, x.won, x.no])).toEqual([['Event', 3, 2, 1], ['TGO', 1, 1, 0]]);
  });

  it('lists the latest wins, newest first, with what came in or the Forecast', () => {
    expect(o.sales.wins.map((w) => [w.id, w.at, w.amt, w.fc])).toEqual([['dB', '2026-11-01', 43680, false], ['dE', '2026-11-01', 50000, false], ['j1', '2026-10-20', 60000, false]]);
  });

  it('lists what to follow up: not contacted in 14 days first, then the jobs with no result yet', () => {
    // A was last contacted on 10 Nov (28 days ago), F the day its row was made; B is won and B's rest is still owed
    expect(o.sales.follow.map((f) => [f.id, f.call])).toEqual([['dF', 98], ['dC', 54], ['dB', 37], ['dA', 28]].map(([id, n]) => [id, { why: 'late', n }]));
    expect([o.sales.overdue, o.sales.due]).toEqual([4, 0]);
  });
});

describe('a customer put to Waiting', () => {
  /** A waits for its budget until 5 Jan 2570; `s` the tracker, or one with the joint quotation. */
  const wait = (s: SalesState, id = 'dA', day = '2027-01-05') => ((s.steps[`${id}/${STATUS_KEY}`] = markRec({ st: 'wait', day, why: 'รองบปีหน้า' })), s);
  const of = (s: SalesState, today = TODAY) => bizOverview({ sales: s, projects: [], runs: [] }, today, { year: YEAR });

  it('stands apart: one job of its line and of the total, its Forecast in no other sum', () => {
    const o = of(wait(tracker())), l = o.lines.find((x) => x.key === 'verify')!;
    expect(l).toMatchObject({ sell: 0, doing: 1, done: 0, wait: 1, lost: 0, fc: 62400, sellFc: 0, wonFc: 62400, waitFc: 85800, lostFc: 0, ac: 43680 });
    expect(l.rows.map((r) => [r.name, r.wait, allJobs(r)])).toEqual([['VVB-CFO', 1, 2]]);
    expect(allJobs(o.total)).toBe(allJobs(of(tracker()).total));
    expect([o.total.wait, o.total.waitFc]).toEqual([1, 85800]);
    expect(o.sales.people.find((p) => p.name === '(ไม่ระบุ)')).toMatchObject({ n: 6, fc: 62400 + 300000 + 50000 });
  });

  it('is at none of the sales steps, which with Waiting and the lost ones add up to every job and every baht', () => {
    const s = wait(tracker()), o = of(s), st = salesStats(s, filterDeals(s, { year: YEAR }, TODAY), TODAY);
    expect(o.stages.map((g) => g.n)).toEqual([1, 0, 0, 1, 2]);
    expect(o.stages.reduce((a, g) => a + g.n, 0) + o.total.wait + o.total.lost).toBe(st.total);
    expect(o.stages.reduce((a, g) => a + g.fc, 0)).toBe(o.total.fc);
    expect([o.total.fc, o.total.waitFc, o.total.lostFc]).toEqual([st.forecast, st.byStatus.wait.fc, st.byStatus.lost.fc]);
  });

  it('is to be followed up from its day on, and is not late before it', () => {
    const at = (today: string, day?: string) => {
      const x = of(wait(tracker(), 'dA', day), today).sales;
      return [x.follow.find((f) => f.id === 'dA')?.call, x.overdue, x.due];
    };
    expect(at(TODAY)).toEqual([undefined, 3, 0]);
    expect(at('2027-01-04')).toEqual([undefined, 3, 0]);
    expect(at('2027-01-05')).toEqual([{ why: 'day', n: 0 }, 4, 1]);
    expect(at('2027-01-08')).toEqual([{ why: 'day', n: 3 }, 4, 1]);
    // no day set yet: nothing says when
    expect(at('2027-01-08', '')).toEqual([undefined, 3, 0]);
  });

  it('takes the companies of its joint quotation along, but for one that said no', () => {
    const s = wait(joint(tracker()), 'h'), o = of(s), l = o.lines.find((x) => x.key === 'verify')!;
    expect(l).toMatchObject({ sell: 1, doing: 1, wait: 2, lost: 1, fc: 85800 + 62400, waitFc: 90000 });
    expect(o.total.waitFc).toBe(salesStats(s, filterDeals(s, { year: YEAR }, TODAY), TODAY).byStatus.wait.fc);
  });
});
