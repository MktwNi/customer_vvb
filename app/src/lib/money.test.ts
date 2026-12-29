import { describe, expect, it } from 'vitest';
import { cashKpis, cashLines, cashYear, emptySales, normSalesFilter, type Deal, type PayLine, type SalesState } from './sales';
import { fmtN, TH_M } from './format';
import { viewCashLines } from './joint';
import { cashflowYears, cashYearOpts, jobKind, KINDS, lastWon, moneyYear, moneyYears, OWN_SVC, owedOf, projMoney } from './money';
import { makeProject } from './consult';

const at = '2026-10-01T03:00:00.000Z';
const P = (amt: number, due: string, x: Partial<PayLine> = {}): PayLine => ({ amt, pct: null, due, rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at, by: 'x', ...x });
const D = (id: string, year: string, service: string[], forecast: number): Deal => ({
  id, client: 'บริษัท ' + id, year, section: 'TGO', gid: null, contactName: '', phone: '', email: '', resp: '', referral: '', contactDate: '', jobStatus: 'open', closedDate: '',
  forecast, actual: null, source: [], service, order: 0, at, by: 'x',
});
function state(): SalesState {
  const s = emptySales();
  s.deals = {
    w1: D('w1', '2569', ['CFO'], 120000),
    w2: D('w2', '2569', ['CF-EVENT'], 95000),
    w3: D('w3', '2569', ['VVB'], 180000),
    w4: D('w4', '2569', ['VVB'], 150000),
    w5: D('w5', '2569', ['Course Training'], 45000),
    w6: D('w6', '2569', ['CFO'], 88000),
    w7: D('w7', '2568', ['VVB'], 80000),
    lost: D('lost', '2569', ['CFO'], 999999),
  };
  const won: [string, string][] = [['w1', '2026-10-01'], ['w2', '2026-11-10'], ['w3', '2026-05-20'], ['w4', '2026-02-15'], ['w5', '2026-11-25'], ['w6', '2026-11-28'], ['w7', '2025-12-10']];
  won.forEach(([id, d]) => (s.steps[id + '/CLOSED DEAL'] = { d, n: 'YES' }));
  s.steps['lost/CLOSED DEAL'] = { d: '2026-09-01', n: 'NO' };
  s.pays = {
    'w1/PAY1': P(60000, '2026-10-15', { rcv: '2026-10-14' }),
    'w1/PAY2': P(60000, '2026-12-20'),
    'w2/PAY1': P(47500, '2026-11-20'),
    'w2/PAY2': P(47500, '2027-02-28'),
    'w3/PAY1': P(90000, '2026-06-10', { rcv: '2026-06-10' }),
    'w3/PAY2': P(90000, '2026-11-30'),
    'w4/PAY1': P(75000, '2026-03-05', { rcv: '2026-03-05' }),
    'w4/PAY2': P(75000, '2026-08-20', { rcv: '2026-08-21' }),
    'w5/PAY1': P(45000, '2026-12-10'),
    'w7/PAY1': P(80000, '2026-02-10', { rcv: '2026-02-12' }),
  };
  s.exp = {
    'w1/x1': { c: 'ค่าเดินทาง', amt: 2500, d: '2026-10-20', paid: '2026-10-20', by: 'x', at },
    'w3/x1': { c: 'ค่าเดินทาง', amt: 4200, d: '2026-06-02', paid: '2026-06-05', by: 'x', at },
    'w4/x1': { c: 'ค่าที่พัก', amt: 3600, d: '2026-03-01', paid: '2026-03-02', by: 'x', at },
  };
  return s;
}
const proj = (id: string, deal: string, budget: number, start = '2026-12-07') =>
  makeProject({ id, name: id, client: id, gid: null, deal, owner: 'หมิว', tpl: 'cfo', start, budget, at, by: 'x' });
const today = '2026-12-03';

describe('การเงินรวม', () => {
  it('a job is consulting when a project is made from it, else by its services', () => {
    const s = state();
    expect(jobKind(s, s.deals.w1, new Set())).toBe('cs');
    expect(jobKind(s, s.deals.w3, new Set())).toBe('vv');
    expect(jobKind(s, s.deals.w5, new Set())).toBe('tr');
    expect(jobKind(s, { ...s.deals.w5, service: [] }, new Set())).toBe('tr');
    expect(jobKind(s, s.deals.w3, new Set(['w3']))).toBe('cs');
  });
  it("a year: the jobs won and their value, money in and owed by date, expenses; each job once, a project's job not again", () => {
    const s = state();
    const Y = moneyYear(s, [proj('p1', 'w1', 120000), proj('p2', 'w2', 95000), proj('p3', '', 80000)], '2569', today, true);
    // 6 jobs won in 2569 (the NO one left out) and the project typed in
    expect([Y.total.jobs, Y.total.value]).toEqual([7, 758000]);
    expect([Y.ownN, Y.ownValue]).toEqual([1, 80000]);
    expect(Y.kinds.cs.value).toBe(120000 + 95000 + 88000 + 80000);
    expect(Y.kinds.vv.value).toBe(330000);
    // received in 2569: w7 (a 2568 job) paid in Feb counts in 2569
    expect(Y.total.got).toBe(380000);
    expect(Y.kinds.vv.got).toBe(80000 + 75000 + 90000 + 75000);
    // owed: late (w2 PAY1, w3 PAY2), still to come in 2569 (w1 PAY2, w5), the rest of w6 with no plan undated; w2 PAY2 is 2570's
    expect([Y.total.late, Y.total.wait, Y.total.undated]).toEqual([137500, 105000, 88000]);
    expect(owedOf(Y.total)).toBe(330500);
    expect(Y.total.exp).toBe(10300);
    expect(Y.total.quarters.map((q) => q.got)).toEqual([155000, 90000, 75000, 60000]);
    expect(Y.total.quarters[3].owed).toBe(60000 + 47500 + 90000 + 45000);
    // what to chase: the longest late first
    expect(Y.follow.slice(0, 2).map((x) => [x.deal.id, x.lateDays])).toEqual([['w2', 13], ['w3', 3]]);
    // without the expenses capability, none counted
    expect(moneyYear(s, [], '2569', today).total.exp).toBe(0);
  });
  it("each kind's services (the dropdown): jobs won, value, money in; a project typed in is its own row", () => {
    const s = state();
    const Y = moneyYear(s, [proj('p1', 'w1', 120000), proj('p2', 'w2', 95000), proj('p3', '', 80000)], '2569', today);
    expect(Y.kinds.cs.svc).toEqual([
      { name: 'CFO', jobs: 2, value: 208000, got: 60000 },
      { name: 'CF-EVENT', jobs: 1, value: 95000, got: 0 },
      { name: OWN_SVC, jobs: 1, value: 80000, got: 0 },
    ]);
    // w7 (a 2568 job) paid in 2569: its money in shows, with no job of this year
    expect(Y.kinds.vv.svc).toEqual([{ name: 'VVB', jobs: 2, value: 330000, got: 320000 }]);
    expect(Y.kinds.tr.svc).toEqual([{ name: 'Course Training', jobs: 1, value: 45000, got: 0 }]);
    // the rows add up to their kind
    for (const k of ['cs', 'vv', 'tr'] as const) {
      expect(Y.kinds[k].svc.reduce((a, r) => a + r.value, 0)).toBe(Y.kinds[k].value);
      expect(Y.kinds[k].svc.reduce((a, r) => a + r.got, 0)).toBe(Y.kinds[k].got);
    }
  });
  it('by month: received on the day it came in, owed on its due date, what of that is late told apart; the quarters add the months up', () => {
    const Y = moneyYear(state(), [], '2569', today);
    const months = (k: (typeof KINDS)[number]['k']) => Y.kinds[k].months.flatMap((m, i) => (m.got || m.owed ? [[TH_M[i], m.got, m.owed, m.late]] : []));
    expect(months('cs')).toEqual([['ต.ค.', 60000, 0, 0], ['พ.ย.', 0, 47500, 47500], ['ธ.ค.', 0, 60000, 0]]);
    expect(months('vv')).toEqual([['ก.พ.', 80000, 0, 0], ['มี.ค.', 75000, 0, 0], ['มิ.ย.', 90000, 0, 0], ['ส.ค.', 75000, 0, 0], ['พ.ย.', 0, 90000, 90000]]);
    expect(months('tr')).toEqual([['ธ.ค.', 0, 45000, 0]]);
    expect(Y.total.quarters[3]).toEqual({ got: 60000, owed: 242500, late: 137500 });
    for (const x of [Y.total, ...Object.values(Y.kinds)]) {
      expect(x.months).toHaveLength(12);
      const of = (i: number, f: 'got' | 'owed' | 'late') => x.months.slice(i * 3, i * 3 + 3).reduce((a, m) => a + m[f], 0);
      expect(x.quarters).toEqual([0, 1, 2, 3].map((i) => ({ got: of(i, 'got'), owed: of(i, 'owed'), late: of(i, 'late') })));
    }
  });
  it('how many amounts came in in the year, and every amount still owed, of any year', () => {
    const Y = moneyYear(state(), [], '2569', today);
    expect(Y.gotN).toBe(5);
    expect(Y.owed.map((l) => l.id)).toEqual(['w2/PAY1/owed', 'w3/PAY2/owed', 'w5/PAY1/owed', 'w1/PAY2/owed', 'w2/PAY2/owed', 'w6/rest']);
    // (nothing came in in 2570 yet; what is owed is the same whatever year is looked at)
    const N = moneyYear(state(), [], '2570', today);
    expect([N.gotN, N.owed.length]).toEqual([0, 6]);
  });
  it('an installment paid on two days is money of both, and one installment received, not two', () => {
    const s = state(), was = moneyYear(s, [], '2569', today);
    // w3's PAY1, 90,000 in June: 30,000 of it came in May
    const k = 'w3/PAY1', l = s.pays![k];
    s.pays![k] = { ...l, got: 90000, parts: [{ id: 'h', d: '2026-05-20', amt: 30000, how: 'transfer', at, by: 'x' }, { id: 'h2', d: l.rcv, amt: 60000, how: 'transfer', at, by: 'x' }] };
    const Y = moneyYear(s, [], '2569', today);
    expect([Y.total.got, Y.gotN]).toEqual([was.total.got, was.gotN]);
    expect([Y.total.months[4].got, Y.total.months[5].got]).toEqual([was.total.months[4].got + 30000, was.total.months[5].got - 30000]);
  });
  it('the newest year before one that jobs were won in, for a year that has none yet', () => {
    const s = state();
    expect(lastWon(s, [], '2570')).toEqual({ be: '2569', jobs: 6, value: 678000 });
    // …however far ahead the year is; and as the page itself counts that year
    expect(lastWon(s, [], '2579')).toEqual(lastWon(s, [], '2570'));
    const T = moneyYear(s, [], '2569', today).total;
    expect([T.jobs, T.value]).toEqual([6, 678000]);
    expect(lastWon(s, [], '2569')).toEqual({ be: '2568', jobs: 1, value: 80000 });
    expect(lastWon(s, [], '2568')).toBeNull();
    // a consulting project typed in with no job counts in the year it starts, one made from a job is that job
    const own = proj('p3', '', 80000, '2027-02-01');
    expect(lastWon(s, [own, proj('p1', 'w1', 120000, '2027-03-01')], '2572')).toEqual({ be: '2570', jobs: 1, value: 80000 });
    // a year whose jobs have no value typed in yet is passed over; where some have one, all its jobs are counted
    const bare = proj('p4', '', 0, '2028-01-27');
    expect(lastWon(s, [own, bare], '2572')).toEqual({ be: '2570', jobs: 1, value: 80000 });
    expect(lastWon(s, [own, proj('p5', '', 0, '2027-06-01')], '2572')).toEqual({ be: '2570', jobs: 2, value: 80000 });
    expect(lastWon(emptySales(), [bare], '2572')).toBeNull();
  });
  it('the years to choose from, the newest first', () => {
    expect(moneyYears(state(), '2569')).toEqual(['2569', '2568']);
  });
  it('the years of Cashflow: also a year money is due, received or paid out in that has no job yet', () => {
    const s = state();
    // w2's second installment is due in Feb 2570: no job of 2570 exists, the money does
    expect(cashflowYears(s, '2569', today)).toEqual(['2570', '2569', '2568']);
    // received the year before the first job's own year
    s.pays!['w7/PAY1'] = P(80000, '2024-02-10', { rcv: '2024-02-12' });
    expect(cashflowYears(s, '2569', today)).toEqual(['2570', '2569', '2568', '2567']);
    // the year it came in, not the one it was due in
    s.pays!['w7/PAY1'] = P(80000, '2028-02-10', { rcv: '2024-02-12' });
    expect(cashflowYears(s, '2569', today)).toEqual(['2570', '2569', '2568', '2567']);
    // money with no date brings no year of its own
    s.pays!['w2/PAY2'] = P(47500, '');
    expect(cashflowYears(s, '2569', today)).toEqual(['2569', '2568', '2567']);
    // a bill dated next year counts for those who see expenses only
    s.exp!['w1/x2'] = { c: 'ค่าเดินทาง', amt: 900, d: '2027-01-05', paid: '', by: 'x', at };
    expect(cashflowYears(s, '2569', today)).not.toContain('2570');
    expect(cashflowYears(s, '2569', today, { exp: true })[0]).toBe('2570');
  });
  it('the years of Cashflow: also a year that only a job without an answer yet has an installment due in: its sum of its own is there', () => {
    const s = state();
    s.deals.q1 = D('q1', '2569', ['CFO'], 9000);
    s.pays!['q1/PAY1'] = P(4000, '');
    s.pays!['q1/PAY2'] = P(5000, '2031-04-10');
    expect(cashflowYears(s, '2569', today)).toEqual(['2574', '2570', '2569', '2568']);
    expect(cashYearOpts(s, '2569', today)[0]).toMatchObject({ v: '2574', n: 'ไม่มีเงินเข้า' }); // (it is no plan of money in)
    // answered NO, or put off: nothing of it is there any more
    s.steps['q1/CLOSED DEAL'] = { d: '2026-09-01', n: 'NO' };
    expect(cashflowYears(s, '2569', today)).toEqual(['2570', '2569', '2568']);
  });
  it('the years of Cashflow: every one that holds anything, however far back or ahead, and the one on show', () => {
    const s = state();
    ['2564', '2565', '2566', '2567'].forEach((y, i) => (s.deals['o' + i] = D('o' + i, y, ['CFO'], 1000)));
    s.pays!['w2/PAY3'] = P(1000, '2036-02-28');
    expect(cashflowYears(s, '2569', today)).toEqual(['2579', '2570', '2569', '2568', '2567', '2566', '2565', '2564']);
    // a year with nothing in it is not offered, unless it is the one on show (a link leads to any year)
    delete s.deals.o3;
    expect(cashflowYears(s, '2569', today)).not.toContain('2567');
    expect(cashflowYears(s, '2569', today, { shown: '2567' })).toEqual(['2579', '2570', '2569', '2568', '2567', '2566', '2565', '2564']);
  });
  it('the years of Cashflow: what is no year is none, on a job or of the one on show', () => {
    const s = state();
    ['', 'ไม่ระบุ', '25699', '69'].forEach((y, i) => (s.deals['b' + i] = D('b' + i, y, ['CFO'], 1000)));
    for (const shown of ['', '70', 'abc']) expect(cashflowYears(s, '2569', today, { shown })).toEqual(['2570', '2569', '2568']);
  });
  it('the years to choose from: also one that only a consulting project typed in with no job starts in, for its value is on that year’s page', () => {
    const s = state(), at2572 = (deal: string) => [proj('p3', deal, 80000, '2029-02-01')];
    expect(cashflowYears(s, '2569', today, { projects: at2572('') })).toEqual(['2572', '2570', '2569', '2568']);
    // (one made from a job is that job, of the job's year)
    expect(cashflowYears(s, '2569', today, { projects: at2572('w1') })).toEqual(['2570', '2569', '2568']);
  });
  it('the list of them says what has come in in each, and apart from it what is only a plan, through the page’s filter: the sums its cards then show', () => {
    const s = state();
    // (a bill of 2571 brings that year for those who see expenses; nothing comes in in it)
    s.exp!['w1/x3'] = { c: 'ค่าเดินทาง', amt: 900, d: '2028-01-05', paid: '', by: 'x', at };
    const K = (y: string, f = {}) => cashKpis(cashYear(viewCashLines(s, normSalesFilter({ year: y, ...f, money: 'cash' }), today), y), y, today);
    const opts = cashYearOpts(s, '2569', today, { exp: true });
    expect(K('2569').plan).toBeGreaterThan(0);
    expect(opts.map((o) => [o.v, o.label, o.sub, o.n])).toEqual([
      ['2571', 'ปี 2571', undefined, 'ไม่มีเงินเข้า'],
      ['2570', 'ปี 2570', 'แผนรับเงิน 47,500', 'ยังไม่มีเงินเข้า'],
      ['2569', 'ปี 2569', `ปีนี้ | แผนรับเงิน ${fmtN(K('2569').plan)}`, `${fmtN(K('2569').got)} บาท`],
      ['2568', 'ปี 2568', undefined, 'ไม่มีเงินเข้า'], // (its one job was paid in 2569)
    ]);
    const f = { service: { v: ['VVB'] } };
    const some = cashYearOpts(s, '2569', today, { filter: f });
    expect(some.map((o) => o.v)).toEqual(['2570', '2569', '2568']);
    expect(some[0].n).toBe('ไม่มีเงินเข้า');
    expect(some[1].n).toBe(`${fmtN(K('2569', f).got)} บาท`);
    expect(K('2569', f).got + K('2569', f).plan).toBeLessThan(K('2569').got + K('2569').plan);
  });
  it('…to the baht: installments with satang add up to the same whole baht as on the card', () => {
    const s = state();
    for (let i = 0; i < 10; i++) s.pays![`w2/PAY${i + 3}`] = P(100.05, '2028-03-01'), (s.pays![`w3/PAY${i + 3}`] = P(100.05, '2028-04-01', { rcv: '2028-04-01' }));
    expect(cashYearOpts(s, '2569', today)[0]).toMatchObject({ v: '2571', sub: 'แผนรับเงิน 1,001', n: '1,001 บาท' }); // 1,000.50
    s.pays = { 'w2/PAY1': P(0.4, '2028-03-01'), 'w3/PAY1': P(0.4, '2028-04-01', { rcv: '2028-04-01' }) };
    expect(cashYearOpts(s, '2569', today)[0]).toMatchObject({ v: '2571', sub: 'แผนรับเงิน ไม่ถึง 1', n: 'ไม่ถึง 1 บาท' });
  });
  it("a project's money is its job's installments; one with no job has its own value only", () => {
    const s = state();
    const x = projMoney(s, proj('p1', 'w1', 1), today);
    expect([x.value, x.got, x.left, x.late, x.lines?.length]).toEqual([120000, 60000, 60000, 0, 2]);
    const y = projMoney(s, proj('p2', 'w2', 1), today);
    expect([y.late, y.dueSoon.map((l) => l.stage)]).toEqual([47500, ['PAY1']]);
    const z = projMoney(s, proj('p3', '', 80000), today);
    expect([z.deal, z.value, z.lines]).toEqual([null, 80000, null]);
  });
  it('…one whose job has no installments yet owes what Cashflow says that job does, with no due date', () => {
    const s = state();
    const of = (id: string) => { const x = projMoney(s, proj('p1', id, 1), today); return [x.lines, x.got, x.left, x.late]; };
    const owed = () => cashLines(s, [s.deals.w6], today).filter((l) => l.kind === 'owed').reduce((a, l) => a + l.amt, 0);
    expect([of('w6'), owed()]).toEqual([[null, 0, 88000, 0], 88000]);
    s.deals.w6 = { ...s.deals.w6, actual: 30000 };
    expect([of('w6'), owed()]).toEqual([[null, 30000, 58000, 0], 58000]);
    // a job that was lost owes nothing
    expect(of('lost')).toEqual([null, 0, 0, 0]);
  });
});
