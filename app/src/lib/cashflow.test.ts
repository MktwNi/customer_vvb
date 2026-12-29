/**
 * Cashflow by year (cash impl-note §1, §5): the money lines (cashLines), a year of them (cashYear), the
 * cards (cashKpis), the line that ties them to the KPI ค้างรับ (cashRecon), the money lens and the
 * การรับเงิน filter (filterDeals), the received-money core shared with receivedIn, and the CSV. One demo
 * world (the seed of the mockups, Mon 12 Oct 2569) is checked against the figures drawn in the mockups.
 */
import { describe, expect, it } from 'vitest';
import {
  cashKpis, cashLines, cashRecon, cashTotal, cashYear, cashYears, emptySales, filterDeals, jointRole, newDeal, normSalesFilter, owedIn, payDue, payMatch, quarterOf, receivables, receivedIn, receivedOf, toPay, wholeBaht,
  type Deal, type DealDoc, type PayLine, type SalesState,
} from './sales';
import { cashCardWords, cashCsv, cashLensOf, cashRows, compactBaht, crossYearTag, instSub, instText, instWords, lensSum, lensWhere, monthYearTh, nowSlot, payIn, payMonthCounts, pickHint, splitExample, statusWord, yearMoneyLabel, yearSplit } from './cashUi';
import { monthEnd } from './dateRange';
import { HELP_TOPICS, searchHelp } from './helpContent';
import { liveCount, monthCounts, trackerFields, yearOptions } from './salesUi';

const T = '2026-10-12';
const L = (p: Partial<PayLine> = {}): PayLine => ({ amt: null, pct: null, due: '', rel: null, how: 'transfer', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: '', by: '', ...p });
const doc = (p: Partial<DealDoc>): DealDoc => ({
  id: 'r', deal: 'x', kind: 'receipt', name: 'r.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: '', docDate: '', amount: 100, target: 'actual', detected: 100, basis: 'total', stage: 'PAY1', at: '2026-10-01T00:00:00.000Z', by: '', ...p,
});

/** A small tracker: deals with their stage steps ({stage: [date, note]}) and plan lines. */
function world(spec: Record<string, { d?: Partial<Deal>; steps?: Record<string, [string, string]>; pays?: Record<string, Partial<PayLine>> }>): SalesState {
  const s = emptySales();
  for (const [id, x] of Object.entries(spec)) {
    s.deals[id] = newDeal({ id, client: 'บริษัท ' + id, year: '2569', ...x.d }, 'A', '2026-01-05T03:00:00.000Z');
    Object.entries(x.steps || {}).forEach(([p, [d, n]]) => (s.steps[`${id}/${p}`] = { d, n }));
    Object.entries(x.pays || {}).forEach(([p, v]) => (s.pays[`${id}/${p}`] = L(v)));
  }
  return s;
}
const YES = (d: string): Record<string, [string, string]> => ({ 'CLOSED DEAL': [d, 'YES'] });

/**
 * The demo seed as the mockups use it (Mon 12 Oct 2569), with ปทุมธานี ฟาร์มา (dep2) won on 8 ต.ค. and
 * paying 3 installments, the last in ก.พ. 2570. The joint quotation of the mockups is left out (its money,
 * counted once, is checked in joint.test.ts), so the figures below are the mockups' minus its 963,000.
 */
function demo(): SalesState {
  return world({
    c1: { d: { client: 'อมตะ คอร์ปอเรชัน', jobStatus: 'closed', closedDate: '2026-08-20', forecast: 240000, resp: 'ปลา', section: 'TGO' }, steps: YES('2026-06-10'), pays: { PAY1: { amt: 120000, due: '2026-06-30', rcv: '2026-06-30' }, PAY2: { amt: 120000, due: '2026-08-15', rcv: '2026-08-15' } } },
    c2: { d: { client: 'พฤกษา โฮลดิ้ง', jobStatus: 'closed', closedDate: '2026-10-06', forecast: 180000, actual: 180000 }, steps: { ...YES('2026-08-28'), PAY1: ['2026-09-25', 'รับงวด 1'], PAY2: ['2026-10-05', 'รับงวด 2'] } },
    c4: { d: { client: 'ดับบลิวเอชเอ', jobStatus: 'closed', closedDate: '2026-04-30', forecast: 95000, actual: 95000 }, steps: { ...YES('2026-03-12'), PAY1: ['2026-04-20', 'รับครบ'] } },
    w1: { d: { client: 'แสนสิริ กรีน พร็อพเพอร์ตี้', forecast: 214000 }, steps: YES('2026-09-04'), pays: { PAY1: { amt: 107000, due: '2026-09-20', rcv: '2026-09-19' }, PAY2: { amt: 107000, due: '2026-10-20' } } },
    w2: { d: { client: 'ไทยออยล์ เอนเนอร์ยี่', forecast: 160500 }, steps: YES('2026-10-03'), pays: { PAY1: { amt: 80250, due: '2026-10-08' }, PAY2: { amt: 80250, due: '2026-11-15' } } },
    w3: { d: { client: 'เบทาโกร ฟู้ด', forecast: 98000 }, steps: YES('2026-10-09'), pays: { PAY1: { amt: 49000, due: '2026-10-15' }, PAY2: { amt: 49000, due: '2026-11-30' } } },
    demo3: { d: { client: 'คงธนา เซอร์วิส', forecast: 250000, actual: 125000 }, steps: { ...YES('2026-09-27'), PAY1: ['2026-10-06', 'รับงวดที่ 1 แล้ว'] } },
    dep2: { d: { client: 'ปทุมธานี ฟาร์มา', forecast: 530000, section: 'Depa', resp: 'คุณบี' }, steps: YES('2026-10-08'), pays: { PAY1: { amt: 212000, due: '2026-11-15' }, PAY2: { amt: 159000, due: '2026-12-15' }, PAY3: { amt: 159000, due: '2027-02-15' } } },
    // not money: lost, and a plan typed before the result
    demo7: { d: { forecast: 140000 }, steps: { 'CLOSED DEAL': ['2026-09-07', 'NO'] }, pays: { PAY1: { amt: 140000, due: '2026-10-01' } } },
    demo4: { d: { forecast: 320000 }, steps: { 'CLOSED DEAL': ['2026-10-05', 'รอผู้บริหารอนุมัติ'] }, pays: { PAY1: { amt: 320000, rel: 30 } } },
  });
}
const all = (s: SalesState) => cashLines(s, Object.values(s.deals), T);

describe('the demo world against the mockups', () => {
  const s = demo(), lines = all(s), Y = cashYear(lines, '2569');
  it('2569 by month: received on its day, owed on its due date (the ต.ค. bar is 541,250)', () => {
    const tot = Y.months.map(cashTotal);
    expect(tot).toEqual([0, 0, 0, 95000, 0, 120000, 0, 120000, 107000, 541250, 341250, 159000]);
    expect(Y.months[9]).toEqual({ got: 305000, late: 80250, wait: 156000, n: 5 });
    expect(Y.totals).toEqual({ got: 747000, late: 80250, wait: 656250, n: 13 });
    expect(Y.undated.map((l) => [l.deal.id, l.amt, l.kind])).toEqual([['demo3', 125000, 'owed']]);
  });
  it('the cards: received, the plan of the year with what of it is late and due this month, undated', () => {
    const k = cashKpis(Y, '2569', T);
    expect(k).toMatchObject({ got: 747000, gotN: 6, lastGot: '2026-10-06', plan: 736500, planN: 7, late: 80250, lateN: 1, dueMonth: 156000, dueMonthN: 2, undated: 125000, undatedDeals: 1, gotNoDay: 0 });
    // 2570: only ปทุมธานี ฟาร์มา's third installment, from a deal of 2569
    const k70 = cashKpis(cashYear(lines, '2570'), '2570', T);
    expect(k70).toMatchObject({ got: 0, gotN: 0, plan: 159000, planN: 1, late: 0, dueMonth: 0, firstDue: '2027-02-15', undated: 0 });
  });
  it('reconciles with today\'s KPI ค้างรับ: 1,020,500 = 736,500 in 2569 + 159,000 in 2570 + 125,000 undated', () => {
    const r = cashRecon(lines, '2569');
    expect(r).toEqual({ owed: 1020500, inYear: 736500, byYear: [{ year: '2570', amt: 159000 }], undated: 125000, otherIn: 0, gotNoDay: 0 });
    expect(receivables(s, Object.values(s.deals).filter((d) => d.year === '2569'), T).receivable).toBe(r.owed);
    expect(r.owed).toBe(r.inYear + r.byYear.reduce((a, y) => a + y.amt, 0) + r.undated);
    expect(cashKpis(Y, '2569', T).plan).toBe(r.inYear + r.otherIn);
    // 2570 has no deals of its own: its card holds another year's installment
    expect(cashRecon(lines, '2570')).toEqual({ owed: 0, inYear: 0, byYear: [], undated: 0, otherIn: 159000, gotNoDay: 0 });
  });
  it('the totals are the sum of the lines; quarters are the sum of their months', () => {
    expect(cashTotal(Y.totals)).toBe(Y.lines.reduce((a, l) => a + l.amt, 0));
    expect(Y.quarters.map(cashTotal)).toEqual([0, 215000, 227000, 1041500]);
    expect(Y.quarters.reduce((a, q) => a + q.got, 0)).toBe(Y.totals.got);
    expect(Y.quarters[3]).toEqual({ got: 305000, late: 80250, wait: 656250, n: 9 });
    expect(Y.lines.every((l) => l.date.startsWith('2026-'))).toBe(true);
  });
  it('the received money is the same core as the KPI footer "รับในช่วงนี้"', () => {
    const deals = Object.values(s.deals);
    expect(receivedIn(s, deals, { from: '2026-01-01', to: '2026-12-31' }, T)).toBe(Y.totals.got);
    expect(receivedIn(s, deals, { from: '2026-07-01', to: '2026-09-30' }, T)).toBe(Y.quarters[2].got);
    // c2's typed Actual comes in on its latest paid PAY stage (5 ต.ค.), not on PAY1's date
    expect(receivedOf(s, s.deals.c2, T)).toMatchObject([{ amt: 180000, date: '2026-10-05', stage: 'PAY2', src: 'typed' }]);
  });
  it('the CSV: a row per amount, the undated last with an empty month, ISO dates, empty cells empty', () => {
    const r = cashRows(s, '2569', Y, 'lines', true);
    expect(r.head).toEqual(['ปี (พ.ศ.)', 'เดือน', 'ลูกค้า', 'ปีของงาน', 'หมวด', 'ผู้รับผิดชอบ', 'งวด', 'ยอด (บาท)', 'ครบกำหนด', 'วันที่รับ', 'สถานะ', 'เลขใบเสนอราคา', 'ใบเสนอราคาร่วม (จำนวนบริษัท)', 'บริการ']);
    expect(r.rows).toHaveLength(13 + 1);
    expect(r.rows[0]).toEqual(['2569', 'เม.ย. 2569', 'ดับบลิวเอชเอ', '2569', '', '', 'ไม่มีแผน', 95000, '', '2026-04-20', 'รับแล้ว', '', '', '']);
    expect(r.rows[1]).toEqual(['2569', 'มิ.ย. 2569', 'อมตะ คอร์ปอเรชัน', '2569', 'TGO', 'ปลา', '1/2', 120000, '2026-06-30', '2026-06-30', 'รับแล้ว', '', '', '']);
    expect(r.rows[13]).toEqual(['2569', '', 'คงธนา เซอร์วิส', '2569', '', '', 'ไม่มีแผน', 125000, '', '', 'ยังไม่กำหนดวันรับ', '', '', '']);
    expect(cashRows(s, '2569', Y, 'lines', false).rows).toHaveLength(13);
    // the job's services in the last column (two jobs of one company told apart); the columns before it unmoved
    const d1 = Y.lines[1].deal, was = d1.service;
    d1.service = ['CFO', 'LESS'];
    expect(cashRows(s, '2569', Y, 'lines', false).rows[1].at(-1)).toBe('CFO, LESS');
    d1.service = was;
    const csv = cashCsv(r).split('\r\n');
    expect(csv).toHaveLength(15);
    expect(csv[2]).toBe('"2569","มิ.ย. 2569","อมตะ คอร์ปอเรชัน","2569","TGO","ปลา","1/2","120000","2026-06-30","2026-06-30","รับแล้ว","","",""');
    const m = cashRows(s, '2569', Y, 'month', true);
    // (the sum of the two is what the month comes to once all of it is in: a plan is no money in)
    expect(m.head).toEqual(['ปี (พ.ศ.)', 'เดือน', 'รับแล้ว (บาท)', 'เลยกำหนด (บาท)', 'รอรับ (บาท)', 'รวมถ้ารับครบ (บาท)', 'จำนวนงวด', 'ยังไม่กำหนดวันรับ (บาท)']);
    expect(m.rows).toHaveLength(13);
    expect(m.rows[9]).toEqual(['2569', 'ต.ค. 2569', 305000, 80250, 156000, 541250, 5, 0]);
    // (a column of its own: รอรับ added up is the plan the page shows)
    expect(m.rows[12]).toEqual(['2569', 'ยังไม่กำหนดวันรับ', 0, 0, 0, 0, 1, 125000]);
    const q = cashRows(s, '2569', Y, 'quarter', false);
    expect(q.rows.map((x) => x[5])).toEqual([0, 215000, 227000, 1041500]);
  });
  it('the CSV: money received on a day nobody wrote down has a row of its own; sums of amounts with satang end at the satang', () => {
    const w = world({
      a: { d: { forecast: 100 }, steps: YES('2026-05-01'), pays: { PAY1: { amt: 0.1, due: '2026-11-02' }, PAY2: { amt: 0.2, due: '2026-11-03' }, PAY3: { amt: 0.1 }, PAY4: { amt: 0.2 } } },
      b: { d: { forecast: 9000, actual: 5000 }, steps: YES('2026-05-01') },
    });
    const Y2 = cashYear(all(w), '2569');
    for (const mode of ['month', 'quarter'] as const) {
      const r = cashRows(w, '2569', Y2, mode, true), n = mode === 'month' ? 12 : 4;
      expect(r.rows.slice(n)).toEqual([['2569', 'ยังไม่กำหนดวันรับ', 0, 0, 0, 0, 3, 4000.3], ['2569', 'รับแล้วแต่ไม่มีวันที่', 5000, 0, 0, 5000, 1, 0]]);
      expect(r.rows[mode === 'month' ? 10 : 3].slice(4)).toEqual([0.3, 0.3, 2, 0]);
      expect(cashRows(w, '2569', Y2, mode, false).rows).toHaveLength(n);
    }
    const lines2 = cashRows(w, '2569', Y2, 'lines', true).rows;
    expect(lines2.slice(2).map((r) => [r[1], r[7], r[10]])).toEqual([['', 0.1, 'ยังไม่กำหนดวันรับ'], ['', 0.2, 'ยังไม่กำหนดวันรับ'], ['', 4000, 'ยังไม่กำหนดวันรับ'], ['', 5000, 'รับแล้ว']]);
    expect(cashRows(w, '2569', Y2, 'lines', false).rows).toHaveLength(2);
  });
  it('words: the cross-year tag, the installment and its source, the year picker', () => {
    const own = (id: string) => lines.filter((l) => l.deal.id === id);
    expect(crossYearTag(own('dep2'), '2569')).toBe('ข้ามปี: งวด 3 อยู่ปี 2570');
    expect(crossYearTag(own('dep2'), '2570')).toBe('ข้ามปี: งวด 1–2 อยู่ปี 2569');
    expect(crossYearTag(own('w1'), '2569')).toBe('');
    expect(instWords([3, 1])).toBe('งวด 1, 3');
    const c4 = own('c4')[0], d3 = Y.undated[0], p3 = own('dep2')[2];
    expect([instText(c4), instSub(c4), statusWord(c4)]).toEqual(['ไม่มีแผน', 'รับที่ PAY | พิมพ์เอง', 'รับแล้ว']); // a single PAY step
    expect([instText(d3), instSub(d3), statusWord(d3)]).toEqual(['ไม่มีแผน', 'ส่วนที่ยังไม่รับ', 'ยังไม่กำหนดวันรับ']);
    expect([instText(p3), instSub(p3), statusWord(p3)]).toEqual(['งวด 3/3', 'PAY3', 'รอรับ']); // every installment is a step: no "งวดเพิ่ม" 
    expect(statusWord(own('w2')[0])).toBe('เลยกำหนด');
    expect(statusWord(own('w3')[0])).toBe('ถึงกำหนด');
    expect(yearMoneyLabel(Y)).toBe('13 งวด'); // (in and still to come: never เงินเข้า)
    expect(yearMoneyLabel(cashYear(lines, '2568'))).toBe('ไม่มีงวด');
    // an installment part of which is in is one installment, though its money stands in two lines
    const part = all(world({ x: { d: { forecast: 150000 }, steps: YES('2026-05-01'), pays: { PAY1: { amt: 100000, due: '2026-11-15', rcv: '2026-10-01', got: 40000 }, PAY2: { amt: 50000, due: '2026-12-01' } } } }));
    expect(part).toHaveLength(3);
    expect(yearMoneyLabel(cashYear(part, '2569'))).toBe('2 งวด');
    expect(yearSplit(own('dep2'))).toEqual([{ year: '2569', n: 2, amt: 371000 }, { year: '2570', n: 1, amt: 159000 }]);
    expect(splitExample(lines)).toMatchObject({ deal: { id: 'dep2' }, total: 530000, n: 3, last: '2027-02-15' });
    expect(cashYears(lines)).toEqual(['2569', '2570']);
    expect(yearOptions(Object.values(s.deals), '2569', '2569', cashYears(lines))).toEqual(['2568', '2569', '2570']);
    expect(yearOptions([], '2569', '2569', ['2572'])).toEqual(['2568', '2569', '2570', '2572']);
  });
});

describe('money lines', () => {
  it('a deal paying 3 installments across the year end counts each in its own year', () => {
    const s = world({ x: { d: { forecast: 530000 }, steps: YES('2026-10-08'), pays: { PAY1: { amt: 212000, due: '2026-11-15' }, PAY2: { amt: 159000, due: '2026-12-15' }, PAY3: { amt: 159000, due: '2027-02-15' } } } });
    const lines = all(s), a = cashYear(lines, '2569'), b = cashYear(lines, '2570');
    expect(a.months[10].wait + a.months[11].wait).toBe(371000);
    expect(cashTotal(a.totals)).toBe(371000);
    expect(b.months[1]).toEqual({ got: 0, late: 0, wait: 159000, n: 1 });
    expect(cashTotal(a.totals) + cashTotal(b.totals)).toBe(530000);
    expect(lines.map((l) => [l.stage, l.n, l.of, l.dealYear])).toEqual([['PAY1', 1, 3, '2569'], ['PAY2', 2, 3, '2569'], ['PAY3', 3, 3, '2569']]);
  });
  it('an installment due in December but received in January counts in January of the next year', () => {
    const s = world({ x: { d: { forecast: 50000 }, steps: YES('2026-11-01'), pays: { PAY1: { amt: 50000, due: '2026-12-28', rcv: '2027-01-03' } } } });
    const lines = cashLines(s, Object.values(s.deals), '2027-01-10');
    expect(lines).toMatchObject([{ kind: 'got', date: '2027-01-03', due: '2026-12-28', rcv: '2027-01-03', status: 'paid' }]);
    expect(cashYear(lines, '2569').totals.n).toBe(0);
    expect(cashYear(lines, '2570').months[0].got).toBe(50000);
  });
  it('a part-paid installment: received on its day, the rest owed on its due date', () => {
    const s = world({ x: { d: { forecast: 100000 }, steps: YES('2026-08-01'), pays: { PAY1: { amt: 100000, due: '2026-09-15', rcv: '2026-09-01', got: 40000 } } } });
    expect(all(s).map((l) => [l.kind, l.amt, l.date, l.status, l.lateDays])).toEqual([['got', 40000, '2026-09-01', 'paid', 0], ['owed', 60000, '2026-09-15', 'late', 27]]);
  });
  it('closing a job that is still owed money changes no sum of what is owed (owner: "ทำไมยอดค้างรับไม่เท่ากัน"), and the calendar shows it', () => {
    const s = demo(), deals = Object.values(s.deals), oct = { from: '2026-10-01', to: '2026-11-30' };
    const sums = () => [receivables(s, deals, T), owedIn(s, deals, oct, T), cashRecon(all(s), '2569'), cashKpis(cashYear(all(s), '2569'), '2569', T)];
    const open = sums();
    s.deals.w2.jobStatus = 'closed';
    expect(sums()).toEqual(open);
    // (and of that job alone: 80,250 late since 8 Oct, as much again due on 15 Nov)
    expect(receivables(s, [s.deals.w2], T)).toEqual({ receivable: 160500, late: 80250, lateN: 1, dueMonth: 0, dueMonthN: 0 });
    expect(owedIn(s, [s.deals.w2], oct, T)).toBe(160500);
    expect(payDue(s, [s.deals.w2], '', '2026-12-31', T).map((x) => x.line.stage)).toEqual(['PAY1', 'PAY2']);
  });
  it('the undated card is what jobs still owe with no due date, open and closed; money received on a day nobody wrote down is a sum of its own', () => {
    const s = world({
      open: { d: { forecast: 200000 }, steps: YES('2026-05-01') },
      shut: { d: { forecast: 48880, jobStatus: 'closed', closedDate: '2026-06-01' }, steps: YES('2026-05-01') },
      nodate: { d: { forecast: 50000, actual: 50000 }, steps: YES('2026-05-01') },
      other: { d: { forecast: 7000, year: '2568' }, steps: YES('2025-05-01') },
    });
    const lines = all(s), r = cashRecon(lines, '2569');
    expect(r).toMatchObject({ owed: 248880, undated: 248880, gotNoDay: 50000 });
    const k = cashKpis(cashYear(lines, '2569'), '2569', T);
    expect([k.undated, k.undatedDeals, k.gotNoDay]).toEqual([r.undated, 2, r.gotNoDay]);
    expect(cashRecon(lines, '2568')).toMatchObject({ undated: 7000, gotNoDay: 0 });
  });
  it('undated money goes to the deal year\'s bucket, never in a month or the totals', () => {
    const s = world({
      // won, no plan, a PAY stage left: Forecast − Actual
      a: { d: { forecast: 200000 }, steps: YES('2026-05-01') },
      // a typed Actual with no PAY stage dated
      b: { d: { forecast: 50000, actual: 50000 }, steps: YES('2026-05-01') },
      // a plan line with no due date
      c: { d: { forecast: 30000 }, steps: YES('2026-05-01'), pays: { PAY1: { amt: 30000 } } },
      // a line due 30 days after the win, on a deal not won: nothing at all
      d: { d: { forecast: 90000 }, pays: { PAY1: { amt: 90000, rel: 30 } } },
      // the next year's deal: its own bucket
      e: { d: { forecast: 10000, year: '2570' }, steps: YES('2027-01-05') },
    });
    const lines = all(s), Y = cashYear(lines, '2569');
    expect(Y.totals.n).toBe(0);
    expect(Y.undated.map((l) => [l.deal.id, l.kind, l.amt, l.src])).toEqual([['a', 'owed', 200000, 'rest'], ['c', 'owed', 30000, 'plan']]);
    // received, on a day nobody wrote down: owed by nobody, so apart from the money that needs a due date
    expect(Y.gotNoDay.map((l) => [l.deal.id, l.kind, l.amt, l.src])).toEqual([['b', 'got', 50000, 'typed']]);
    expect(lines.some((l) => l.deal.id === 'd')).toBe(false);
    expect(cashYear(lines, '2570').undated.map((l) => l.deal.id)).toEqual(['e']);
    expect(cashKpis(Y, '2569', T)).toMatchObject({ got: 0, plan: 0, undated: 230000, undatedDeals: 2, gotNoDay: 50000 });
  });
  it('a lost deal or one still in the pipeline brings no money; a cancelled installment none either', () => {
    const s = world({
      no: { d: { forecast: 100000, actual: 100000 }, steps: { 'CLOSED DEAL': ['2026-05-01', 'NO'], PAY1: ['2026-05-02', 'x'] }, pays: { PAY1: { amt: 100000, due: '2026-06-01', rcv: '2026-06-01' } } },
      wait: { d: { forecast: 50000 }, steps: { 'CLOSED DEAL': ['2026-05-01', 'รอผล'] }, pays: { PAY1: { amt: 50000, due: '2026-06-01' } } },
      none: { d: { forecast: 70000 } },
    });
    expect(all(s)).toEqual([]);
  });
  it('without a plan: Actual documents on their stage date, else the document date', () => {
    const s = world({ x: { d: { forecast: 3000 }, steps: { ...YES('2026-08-01'), PAY1: ['2026-09-03', 'โอนแล้ว'] } } });
    s.docs['x/r1'] = doc({ id: 'r1', amount: 2000, stage: 'PAY1', docNo: 'RC-1' });
    s.docs['x/r2'] = doc({ id: 'r2', amount: 500, stage: '', docDate: '2026-10-20' });
    const lines = all(s);
    expect(lines.map((l) => [l.kind, l.amt, l.date, l.src])).toEqual([['got', 2000, '2026-09-03', 'doc'], ['got', 500, '2026-10-20', 'doc'], ['owed', 500, '', 'rest']]);
    expect(instSub(lines[0])).toBe('ใบเสร็จ / ใบกำกับภาษี RC-1');
  });
  it('a date that is no day of the calendar is no date: its money needs one, and the year is counted without it', () => {
    const pays = Object.fromEntries(['2026-13-05', '2026-02-30', '2026-00-10', '2026-11-31', '2026-11-30'].map((due, i) => [`x/PAY${i + 1}`, toPay({ amt: 10, due })!]));
    expect(Object.values(pays).map((p) => p.due)).toEqual(['', '', '', '', '2026-11-30']);
    expect([toPay({ amt: 5, rcv: '2026-14-01' })!.rcv, toPay({ amt: 5, rcv: '2026-06-30', fullAt: '2026-06-30' })!.rcv]).toEqual(['', '2026-06-30']);
    const s = world({ x: { d: { forecast: 50 }, steps: YES('2026-01-01') } });
    s.pays = pays;
    const Y = cashYear(all(s), '2569');
    expect([Y.totals.wait, Y.undated.reduce((a, l) => a + l.amt, 0)]).toEqual([10, 40]);
  });
  it('boundaries: calendar quarters and Buddhist-era years', () => {
    expect([quarterOf('2026-03-31'), quarterOf('2026-04-01'), quarterOf('2026-12-31')]).toEqual([0, 1, 3]);
    const s = world({ x: { d: { forecast: 4 }, steps: YES('2026-01-01'), pays: { PAY1: { amt: 1, due: '2026-03-31' }, PAY2: { amt: 1, due: '2026-04-01' }, PAY3: { amt: 1, due: '2026-12-31' }, PAY4: { amt: 1, due: '2027-01-01' } } } });
    const lines = all(s), a = cashYear(lines, '2569'), b = cashYear(lines, '2570');
    expect(a.quarters.map((q) => q.n)).toEqual([1, 1, 0, 1]);
    expect(a.months[11].n).toBe(1);
    expect(b.months[0].n).toBe(1);
  });
  it('the demo world has no joint quotation: every deal is plain (joint quotations: joint.test.ts)', () => {
    const s = demo();
    expect(Object.values(s.deals).every((d) => jointRole(s, d) === 'plain')).toBe(true);
    expect(all(s).every((l) => l.joint === undefined)).toBe(true);
  });
});

describe('the money lens and the การรับเงิน filter', () => {
  const s = demo();
  it('a deal of 2569 with an installment in 2570 is in 2570 only with the money lens', () => {
    expect(filterDeals(s, { year: '2570' }, T)).toEqual([]);
    expect(filterDeals(s, { year: '2570', money: 'cash' }, T).map((d) => d.id)).toEqual(['dep2']);
    // its own year as before (every 2569 deal, won or not)
    expect(filterDeals(s, { year: '2569', money: 'cash' }, T).length).toBe(filterDeals(s, { year: '2569' }, T).length);
  });
  it('รับแล้ว / ค้างรับ / เลยกำหนด keep the deals with that money in the range, on its own dates', () => {
    const ids = (f: Parameters<typeof filterDeals>[1]) => filterDeals(s, f, T).map((d) => d.id).sort();
    expect(ids({ year: '2569', pay: 'got' })).toEqual(['c1', 'c2', 'c4', 'demo3', 'w1']);
    expect(ids({ year: '2569', pay: 'owed' })).toEqual(['dep2', 'w1', 'w2', 'w3']);
    expect(ids({ year: '2569', pay: 'late' })).toEqual(['w2']);
    // ไตรมาส 3 on "รับเงิน": พฤกษา's PAY1 stage is dated in Q3 but its money came in on 5 ต.ค.
    const q3 = { basis: 'contact' as const, preset: 'q3' as const, from: '2026-07-01', to: '2026-09-30' };
    expect(ids({ year: '2569', pay: 'got', date: q3 })).toEqual(['c1', 'w1']);
    expect(ids({ year: '2569', pay: 'got', date: { ...q3, preset: 'q4', from: '2026-10-01', to: '2026-12-31' } })).toEqual(['c2', 'demo3']);
    // without the filter the date basis reads basisDates as always (c2's PAY1 in Q3 counts as paid there)
    expect(ids({ year: '2569', date: { ...q3, basis: 'paid' } })).toEqual(['c1', 'c2', 'w1']);
    // 2570: the 2569 deal's installment
    expect(ids({ year: '2570', pay: 'owed' })).toEqual(['dep2']);
  });
  it('in the lens the filters offer the jobs it shows: 2570 has the 2569 job of คุณบี', () => {
    const F = normSalesFilter({ year: '2570', money: 'cash' });
    const shown = filterDeals(s, F, T);
    const resp = trackerFields(s, F, { yearDeals: shown, job: 'open', me: '', today: T }).find((f) => f.key === 'resp')!;
    expect(resp.options.map((o) => [o.v, o.n])).toContainEqual(['คุณบี', 1]);
    expect(liveCount(s, F, 'resp', { v: ['คุณบี'] }, 'open', T)).toBe(1);
  });
  it('the filter shape keeps only what it knows', () => {
    const f = (x: unknown) => filterDeals(s, { year: '2569', ...(x as object) }, T).length;
    expect(f({ pay: 'bogus', money: 'x' })).toBe(filterDeals(s, { year: '2569' }, T).length);
    expect(payMatch(all(s)[0], '')).toBe(true);
  });
});

describe('the table lens and สรุปผู้บริหาร\'s money', () => {
  const s = demo(), deals = Object.values(s.deals);
  it('2570 in the lens: the 2569 deal counts 159,000 (งวด 3), its first two installments stay in 2569', () => {
    const L = cashLensOf(s, filterDeals(s, { year: '2570', money: 'cash' }, T), '2570', null, T);
    const d = s.deals.dep2;
    expect(lensSum(L, [d])).toEqual({ fc: 159000, ac: 0 });
    expect(['PAY1', 'PAY2', 'PAY3'].map((p) => lensWhere(L, d, p))).toEqual([
      { inYear: false, text: 'อยู่ปี 2569', amt: 212000 },
      { inYear: false, text: 'อยู่ปี 2569', amt: 159000 },
      { inYear: true, text: 'นับในปี 2570', amt: 159000 },
    ]);
    expect(L.K).toMatchObject({ got: 0, plan: 159000, planN: 1 });
    // a stage with no money line (a deal without a plan) says nothing
    expect(lensWhere(L, s.deals.c2, 'PAY1')).toEqual({ inYear: false, text: '', amt: 0 });
  });
  it('a date range narrows the counted installments, and the cards count the same money and say so', () => {
    const q4 = { from: '2026-10-01', to: '2026-12-31' };
    const L = cashLensOf(s, deals, '2569', q4, T);
    expect(lensSum(L, deals)).toEqual({ fc: 1041500, ac: 305000 });
    expect(lensSum(L, [s.deals.c1])).toEqual({ fc: 0, ac: 0 });
    // the cards are Q4's (not the year's 1,483,500 / 747,000), the sum of the money cells
    expect(L.K).toMatchObject({ got: 305000, plan: 736500, late: 80250, dueMonth: 156000 });
    expect(L.K.got + L.K.plan).toBe(lensSum(L, deals).fc);
    expect(L.K.got + L.K.plan).toBe(cashTotal(cashYear(all(s), '2569').quarters[3]));
    // undated money stays in its bucket whatever the range
    expect(L.K.undated).toBe(125000);
    const Y = cashLensOf(s, deals, '2569', null, T);
    expect(lensSum(Y, deals).fc).toBe(cashTotal(cashYear(all(s), '2569').totals));
    expect(Y.K).toMatchObject({ got: 747000, plan: 736500 });
    // the words: the year's cards as Cashflow calls them, or the range's named like the deal lens's hero; เงินเข้า has come in, the rest is a plan
    expect(cashCardWords('2569')).toEqual({ hero: 'เงินเข้าปี 2569', heroR: '', heroTitle: 'เงินที่รับแล้ว นับตามวันที่รับเงิน', plan: 'แผนรับเงินปี 2569', scope: 'ในปีนี้' });
    const w = cashCardWords('2569', { basis: 'contact', r: q4 });
    expect(w).toMatchObject({ hero: 'เงินเข้า | ติดต่อ', heroR: 'ต.ค. – ธ.ค.', plan: 'แผนรับเงินในช่วงนี้', scope: 'ในช่วงนี้' });
    expect(w.heroTitle).toContain('ต.ค. – ธ.ค. 2569');
    expect(Object.values(w).join(' ')).not.toMatch(/ทั้งปี|ในปีนี้/);
    // the payment rows: counted in the range, outside it in the year, or in another year
    expect(lensWhere(L, s.deals.dep2, 'PAY1')).toEqual({ inYear: true, text: 'นับในช่วงนี้', amt: 212000 });
    expect(lensWhere(L, s.deals.dep2, 'PAY3')).toEqual({ inYear: false, text: 'อยู่ปี 2570', amt: 159000 });
    expect(lensWhere(L, s.deals.c1, 'PAY1')).toEqual({ inYear: false, text: 'อยู่นอกช่วงที่เลือก', amt: 120000 });
  });
  it('a part-paid installment across the year end: each year counts its own part, the row and the tag say so', () => {
    // งวด 1 of 100,000 due 15 ม.ค. 2570, 40,000 of it received on 1 ต.ค. 2569; งวด 2 in 2570
    const w = world({ x: { d: { forecast: 150000 }, steps: YES('2026-09-01'), pays: { PAY1: { amt: 100000, due: '2027-01-15', rcv: '2026-10-01', got: 40000 }, PAY2: { amt: 50000, due: '2027-03-01' } } } });
    const xs = w.deals.x, lines = cashLines(w, [xs], T);
    expect(lines.map((l) => [l.stage, l.kind, l.amt, l.date])).toEqual([['PAY1', 'got', 40000, '2026-10-01'], ['PAY1', 'owed', 60000, '2027-01-15'], ['PAY2', 'owed', 50000, '2027-03-01']]);
    const L69 = cashLensOf(w, [xs], '2569', null, T), L70 = cashLensOf(w, [xs], '2570', null, T), L71 = cashLensOf(w, [xs], '2571', null, T);
    // the row's amount is the part in the year, as the deal's money cell counts it
    expect(lensWhere(L69, xs, 'PAY1')).toEqual({ inYear: true, text: 'นับในปี 2569 | อีกส่วนอยู่ปี 2570', amt: 40000 });
    expect(lensSum(L69, [xs])).toEqual({ fc: 40000, ac: 40000 });
    expect(lensWhere(L70, xs, 'PAY1')).toEqual({ inYear: true, text: 'นับในปี 2570 | อีกส่วนอยู่ปี 2569', amt: 60000 });
    expect(lensSum(L70, [xs])).toEqual({ fc: 110000, ac: 0 });
    expect(lensWhere(L70, xs, 'PAY2')).toEqual({ inYear: true, text: 'นับในปี 2570', amt: 50000 });
    expect(lensWhere(L71, xs, 'PAY1')).toEqual({ inYear: false, text: 'อยู่ปี 2569, 2570', amt: 40000 });
    // both parts in one year: what has come in, beside the row's own "จาก 100,000", not 100,000 of 100,000 (GPT P6-07)
    const one = world({ x: { d: { forecast: 100000 }, steps: YES('2026-09-01'), pays: { PAY1: { amt: 100000, due: '2026-12-15', rcv: '2026-10-01', got: 40000 } } } });
    expect(lensWhere(cashLensOf(one, [one.deals.x], '2569', null, T), one.deals.x, 'PAY1')).toEqual({ inYear: true, text: 'นับในปี 2569', amt: 40000 });
    // the cross-year tag says the installment is split, not that it is all in the other year
    expect(crossYearTag(lines, '2569')).toBe('ข้ามปี: งวด 2 และบางส่วนของงวด 1 อยู่ปี 2570');
    expect(crossYearTag(lines, '2570')).toBe('ข้ามปี: บางส่วนของงวด 1 อยู่ปี 2569');
    expect(crossYearTag(lines.slice(0, 2), '2569')).toBe('ข้ามปี: บางส่วนของงวด 1 อยู่ปี 2570');
  });
  it('the lens popover\'s example names the last installment\'s month (no day)', () => {
    const ex = splitExample(all(s))!;
    expect(monthYearTh(ex.last)).toBe('ก.พ. 2570');
  });
  it('the example is a job all of whose money has a date: with a part that has none its years do not add up to the job', () => {
    const over = { PAY1: { amt: 60000, due: '2026-11-15' }, PAY2: { amt: 40000, due: '2027-02-15' } };
    const w = world({
      big: { d: { forecast: 900000 }, steps: YES('2026-10-01'), pays: { ...over, PAY3: { amt: 800000 } } }, // (the last installment on no day)
      small: { d: { forecast: 100000 }, steps: YES('2026-10-01'), pays: over },
    });
    expect(splitExample(all(w))).toMatchObject({ deal: { id: 'small' }, total: 100000, n: 2 });
    expect(splitExample(all(w).filter((l) => l.deal.id === 'big'))).toBeNull();
  });
  it('the rest of an installment is said to be everywhere it is: other years, outside the range, on no day', () => {
    // งวด 1 of 100,000 due 15 ม.ค. 2570: 40,000 of it received on 1 ต.ค. 2569
    const w = world({ x: { d: { forecast: 100000 }, steps: YES('2026-09-01'), pays: { PAY1: { amt: 100000, due: '2027-01-15', rcv: '2026-10-01', got: 40000 } } }, y: { d: { forecast: 100000 }, steps: YES('2026-09-01'), pays: { PAY1: { amt: 100000, rcv: '2026-10-01', got: 40000 } } } });
    const at = (id: string, r: { from: string; to: string } | null, y = '2569') => lensWhere(cashLensOf(w, Object.values(w.deals), y, r, T), w.deals[id], 'PAY1').text;
    const nov = { from: '2026-11-01', to: '2026-11-30' };
    expect(at('x', nov)).toBe('อยู่ปี 2570 และอยู่นอกช่วงที่เลือก');
    expect(at('y', nov)).toBe('อยู่นอกช่วงที่เลือก และยังไม่กำหนดวัน');
    expect(at('y', null, '2570')).toBe('อยู่ปี 2569 และยังไม่กำหนดวัน');
    expect(at('y', null)).toBe('นับในปี 2569 | อีกส่วนยังไม่กำหนดวัน');
  });
  it('การรับเงิน in a range: received on its day, owed and late on the due date, undated in none', () => {
    const lines = all(s), y = { from: '2026-01-01', to: '2026-12-31' }, q3 = { from: '2026-07-01', to: '2026-09-30' };
    expect(payIn(lines, 'got', y)).toEqual({ amt: 747000, n: 6, deals: 5 });
    expect(payIn(lines, 'owed', y)).toEqual({ amt: 736500, n: 7, deals: 4 });
    expect(payIn(lines, 'late', y)).toEqual({ amt: 80250, n: 1, deals: 1 });
    expect(payIn(lines, 'got', q3)).toEqual({ amt: 227000, n: 2, deals: 2 });
    // the quarter card and the stat read the same lines: the four quarters add up to the year
    const Y = cashYear(lines, '2569');
    expect([0, 1, 2, 3].map((q) => payIn(lines, 'got', { from: `2026-${String(q * 3 + 1).padStart(2, '0')}-01`, to: ['2026-03-31', '2026-06-30', '2026-09-30', '2026-12-31'][q] }).amt)).toEqual(Y.quarters.map((x) => x.got));
    expect(payIn(lines, 'owed', { from: '2027-01-01', to: '2027-12-31' }).amt).toBe(159000);
  });
  it('the date popover\'s months under การรับเงิน count the money\'s own dates, as the filter does (พฤกษา in ก.ย.)', () => {
    // สรุปผู้บริหาร's money deals: every deal of the filters, any deal year with money in this one
    const F = { year: '2569' };
    const lines = cashLines(s, filterDeals(s, { ...F, money: 'cash' }, T), T);
    const got = payMonthCounts(lines, 'got', 2026);
    // ก.ย.: only แสนสิริ (19 ก.ย.); พฤกษา's PAY1 stage is dated 25 ก.ย. but its money came in on 5 ต.ค.
    expect(got[8]).toBe(1);
    expect(got[9]).toBe(2);
    // the stage dates (the popover without การรับเงิน) count พฤกษา in ก.ย.
    expect(monthCounts(s, F, 'paid', 2026, '', T)[8]).toBe(2);
    // each month equals what picking it gives: the footer's count and the rows
    const month = (m: number) => {
      const from = `2026-${String(m + 1).padStart(2, '0')}-01`;
      return { basis: 'paid' as const, preset: 'custom' as const, from, to: monthEnd(from) };
    };
    for (const m of [3, 5, 7, 8, 9]) expect(liveCount(s, { ...F, pay: 'got' }, 'date', month(m), '', T)).toBe(got[m]);
    expect(payMonthCounts(lines, 'owed', 2026)[9]).toBe(liveCount(s, { ...F, pay: 'owed' }, 'date', { ...month(9), basis: 'due' }, '', T));
    expect(payMonthCounts(lines, 'late', 2026)[9]).toBe(1);
    // the next year: the 2569 deal's installment
    expect(payMonthCounts(lines, 'owed', 2027)[1]).toBe(1);
  });
});

describe('the chart and the help centre', () => {
  it('a figure in short, for a chart too narrow for twelve of them', () => {
    expect([0, 50000, 200000, 1000000, 1500000, 2500].map(compactBaht)).toEqual(['0', '50K', '200K', '1M', '1.5M', '2.5K']);
    // what rounds up to a million is one
    expect([41230, 650000, 999949, 999950, 1234567].map(compactBaht)).toEqual(['41.2K', '650K', '999.9K', '1M', '1.23M']);
    // a half goes up, as in any sum by hand: 262,150 is 262.2K, as 187,250 is 187.3K
    expect([187250, 262150, 112350, 1005000].map(compactBaht)).toEqual(['187.3K', '262.2K', '112.4K', '1.01M']);
    // under a thousand it is short as it is: 350 is not 0.4K, nor 40 none at all; in whole baht, as the full figure beside it
    expect([2.5, 40, 350.25, 999.4, 999.5, 1000].map(compactBaht)).toEqual(['3', '40', '350', '999', '1K', '1K']);
    expect([0.3, 0.004].map(compactBaht)).toEqual(['<1', '0']);
  });
  it('a sum in whole baht: a half goes up as counted in satang, and what is less than half a baht is not called none', () => {
    expect([0, 0.5, 40, 1234.49, 1234.5, 1234567.89].map(wholeBaht)).toEqual(['0', '1', '40', '1,234', '1,235', '1,234,568']);
    // (sums of many amounts: a hair under the half is the half)
    expect(wholeBaht(1234.4999999999998)).toBe('1,235');
    expect([0.01, 0.49, 0.004].map(wholeBaht)).toEqual(['ไม่ถึง 1', 'ไม่ถึง 1', '0']);
    expect([-1234.5, -0.4].map(wholeBaht)).toEqual(['-1,235', '0']);
  });
  it('knows the month or quarter today is in; none of another year', () => {
    expect([nowSlot('m', '2569', '2026-10-12'), nowSlot('q', '2569', '2026-10-12')]).toEqual([9, 3]);
    expect(nowSlot('m', '2569', '2026-01-02')).toBe(0);
    for (const y of ['2568', '2570']) expect([nowSlot('m', y, '2026-10-12'), nowSlot('q', y, '2026-10-12')]).toEqual([-1, -1]);
  });
  it('says what a month or a quarter of the chart opens, with a hand or a pointer', () => {
    expect(pickHint('m', false)).toBe('กดเดือนเพื่อเปิดเดือนนั้นในส่วนตรวจรับเงินด้านล่าง');
    expect(pickHint('q', false)).toBe('กดไตรมาสเพื่อเปิดเดือนของไตรมาสนั้นในส่วนตรวจรับเงินด้านล่าง');
    expect([pickHint('m', true), pickHint('q', true)]).toEqual(['แตะเดือนเพื่อเปิดส่วนตรวจรับเงิน', 'แตะไตรมาสเพื่อเปิดส่วนตรวจรับเงิน']);
  });
  it('the help says what the wave and its dots are; it speaks of no bars and no dotted line', () => {
    const steps = (id: string) => HELP_TOPICS.find((t) => t.id === id)!.steps.join(' ');
    // a phone has nothing to point with, so pointing is said to be a computer's
    expect(steps('sales-cashflow')).toMatch(/เส้นสีเข้มคือเงินที่รับแล้ว เส้นสีอ่อนคือยอดเมื่อรวมแผนรับเงินด้วย.*จุดบนเส้นกราฟ สีน้ำเงินคือรับแล้ว.* บนคอมชี้ที่เดือนเพื่อดู/);
    expect(steps('exp-cashflow')).toMatch(/คลื่นสีเขียวอมฟ้าด้านล่างคือเงินออก.* บนคอมชี้ที่เดือนเพื่อดู/);
    const chart = HELP_TOPICS.filter((t) => ['sales-cashflow', 'exp-cashflow', 'pay-month-check'].includes(t.id)).flatMap((t) => t.steps.filter((x) => x.includes('กราฟ')));
    expect(chart.length).toBeGreaterThanOrEqual(3);
    for (const x of chart) expect(x).not.toMatch(/แท่ง|เส้นประ|เส้นศูนย์/);
  });
  it('finds the Cashflow topic', () => {
    expect(searchHelp('Cashflow').topics[0].id).toBe('sales-cashflow');
    expect(searchHelp('นับยอด').topics[0].id).toBe('sales-lens');
    expect(searchHelp('การรับเงิน').topics[0].id).toBe('sales-dash-money');
  });
});
