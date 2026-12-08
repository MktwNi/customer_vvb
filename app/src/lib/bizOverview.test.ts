/**
 * ภาพรวมธุรกิจ (lib/bizOverview.ts) on a made-up team: Company A to H, no real names. The expected figures are worked
 * out by hand from the fixture below.
 */
import { describe, expect, it } from 'vitest';
import { bizOverview, lineOf, NO_SERVICE, servicesByLine, type BizSrc } from './bizOverview';
import { emptySales, newDeal, type Deal, type SalesState } from './sales';
import { makeProject, recToProject, type ProjStatus } from './consult';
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
  const p = recToProject({ ...r, status }, {}, TODAY);
  p.money = { budget, billed: paid, paid, exp: 0 };
  return { p, deal };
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
  const o = bizOverview(src(), TODAY, YEAR);
  const line = (k: string) => o.lines.find((l) => l.key === k)!;

  it('counts each job once, by line and state; lost jobs and other years left out', () => {
    expect(line('verify')).toMatchObject({ sell: 1, doing: 1, done: 0, fc: 85800 + 62400, ac: 43680, sellFc: 85800, wonFc: 62400 });
    expect(line('verify').rows.map((r) => r.name)).toEqual(['VVB-CFO']);
    // C's job (through its project) and H's project on its own
    expect(line('consult')).toMatchObject({ sell: 0, doing: 2, done: 0, fc: 300000 + 200000, ac: 50000 });
    expect(line('consult').rows.map((r) => [r.name, r.doing])).toEqual([['CFO', 2]]);
    // E's in-house course, run 1 done and run 3 taking registrations
    expect(line('train')).toMatchObject({ sell: 1, doing: 0, done: 2, fc: 50000 + 300000 + 120000, ac: 50000 + 300000 + 80000 });
    expect(line('other').rows).toEqual([expect.objectContaining({ name: NO_SERVICE, sell: 1 })]);
    expect(o.total).toMatchObject({ sell: 3, doing: 3, done: 2 });
    expect(o.lost).toBe(1);
  });

  it('puts each job of the tracker at the furthest step it reached', () => {
    expect(o.stages.map((g) => [g.label, g.n])).toEqual([
      ['ติดต่อประสานงาน', 1], ['ส่งใบเสนอราคา', 1], ['ติดตามผล', 0], ['ได้งาน รอชำระ', 3], ['ชำระเงิน', 0],
    ]);
  });

  it('lists the work under way: projects, won jobs without a project, runs still to come', () => {
    expect(o.active.map((a) => a.key).sort()).toEqual(['d:dB', 'p:C', 'p:H', 'r:3']);
    const r3 = o.active.find((a) => a.key === 'r:3')!;
    expect(r3).toMatchObject({ line: 'train', sub: 'สมัคร 20 จาก 40 ที่นั่ง', due: '2026-12-20', late: false, pct: 0.5 });
  });

  it('gives zeros and no rows for an empty team', () => {
    const z = bizOverview({ sales: emptySales(), projects: [], runs: [] }, TODAY, YEAR);
    expect(z.total).toMatchObject({ sell: 0, doing: 0, done: 0, fc: 0, ac: 0 });
    expect(z.lines.map((l) => l.key)).toEqual(['verify', 'consult', 'train']);
    expect(z.active).toEqual([]);
  });
});

describe('ลูกค้าตามบริการ by line (Sales Tracker Dashboard)', () => {
  it('groups services into ทวนสอบ, ที่ปรึกษา, อบรม; a customer once per line; empty lines left out', () => {
    const s = tracker();
    // a customer that lists two consulting services and one verification service
    s.deals.dX = newDeal({ id: 'dX', year: YEAR, section: 'Partner', order: 99, client: 'Company X', service: ['CFO', 'T-VER', 'VVB-T-VER'] }, 'ทดสอบ', '2026-09-01T05:00:00.000Z');
    const g = servicesByLine(s, Object.values(s.deals));
    expect(g.map((x) => [x.key, x.n])).toEqual([['verify', 3], ['consult', 4], ['train', 1]]);
    expect(g[0].rows).toEqual([['VVB-CFO', 2], ['VVB-T-VER', 1]]);
    expect(g[1].rows).toEqual([['CFO', 3], ['CFP', 1], ['T-VER', 1]]);
    expect(g[2].rows).toEqual([['Course Training', 1]]);
  });
  it('says nothing for no customers', () => {
    expect(servicesByLine(tracker(), [])).toEqual([]);
  });
});
