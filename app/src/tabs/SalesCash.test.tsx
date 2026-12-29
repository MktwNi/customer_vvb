/**
 * The Sales Tracker's money views as markup: the cards of its table counted by the year money falls in, and the dialog of the
 * Cashflow file (what it says of the money without a date, and of a choice that leaves nothing). Made-up companies and amounts; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CashKpiRow, CsvBody, LensExample, LensMoney, LensNote, type CsvPick } from './SalesCash';
import { cashLensOf, splitExample } from '../lib/cashUi';
import type { Range } from '../lib/dateRange';
import { expLines, expYear } from '../lib/expenseMoney';
import { cashLines, cashYear, emptySales, newDeal, type Deal, type PayLine, type SalesState } from '../lib/sales';

const TODAY = '2026-12-29', YEAR = '2569', AT = '2026-10-01T03:00:00.000Z';
interface Job { p?: Partial<Deal>; pays?: Record<string, Partial<PayLine>>; bills?: { d: string; amt: number }[] }
/** Jobs won in 2569, with the installments and the expenses given. */
function tracker(jobs: Record<string, Job>): SalesState {
  const s = emptySales();
  s.pays = {};
  s.exp = {};
  Object.entries(jobs).forEach(([id, j], i) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'Partner', resp: 'ทดสอบ', order: i, ...j.p }, 'ทดสอบ', AT);
    s.steps[`${id}/CLOSED DEAL`] = { d: '2026-11-03', n: 'YES' };
    for (const [k, l] of Object.entries(j.pays || {})) s.pays![`${id}/${k}`] = { amt: 0, pct: null, due: '', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: AT, by: 'ทดสอบ', ...l };
    (j.bills || []).forEach((b, k) => (s.exp![`${id}/e${k}`] = { c: 'ค่าเดินทาง', ...b, at: AT, by: 'ทดสอบ' }));
  });
  return s;
}
const words = (h: string) => h.replace(/<span class="sr-only">[^<]*<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();

describe('the cards over the table in “เงินเข้าตามปี” (as Cashflow\'s: เงินเข้า is what has come in, the rest a plan)', () => {
  /** What each card says, of a year or of a ช่วงเวลา in it. */
  const cards = (s: SalesState, year = YEAR, r?: Range) =>
    renderToStaticMarkup(<CashKpiRow K={cashLensOf(s, Object.values(s.deals), year, r ?? null, TODAY).K} year={year} range={r && { basis: 'contact', r }} onLate={() => {}} />).replace(/<!-- -->/g, '')
      .split(/(?=<div class="kpi[ "])/).slice(1).map(words);
  const IN: Job = { p: { forecast: 50000 }, pays: { PAY1: { amt: 50000, due: '2026-12-08', rcv: '2026-12-08' } } };
  /** Late since 19 Dec, and due on the 31st; the year after, twice. */
  const LATE: Job = { p: { forecast: 28000 }, pays: { PAY1: { amt: 20000, due: '2026-12-19' }, PAY2: { amt: 8000, due: '2026-12-31' } } };
  const NEXT: Job = { p: { forecast: 40000 }, pays: { PAY1: { amt: 30000, due: '2027-02-15' }, PAY2: { amt: 10000, due: '2027-03-01' } } };
  const NODAY: Job = { p: { forecast: 8000 } }, CAME: Job = { p: { forecast: 5000, actual: 5000 } };
  const Q4: Range = { from: '2026-10-01', to: '2026-12-31' };

  it('the big one is the money received alone; what is due, and what has no date, stand beside it', () => {
    expect(cards(tracker({ a: IN, b: LATE, c: NEXT, d: NODAY }))).toEqual([
      'เงินเข้าปี 2569 50,000 บาท รับแล้ว 58% | ค้างรับ 36,000',
      'แผนรับเงินปี 2569 28,000 บาท เลยกำหนด 20,000 ถึงกำหนดเดือนนี้ 8,000',
      'ยังไม่กำหนดวันรับ 8,000 บาท 1 งาน | ยังไม่อยู่ในแผนรับเงิน',
    ]);
  });
  it('a year with nothing in yet says so, and shows its plan as one', () => {
    const s = tracker({ a: IN, c: NEXT });
    expect(cards(s, '2570')).toEqual(['เงินเข้าปี 2570 0 บาท ยังไม่มีเงินเข้าในปีนี้ | ค้างรับ 40,000', 'แผนรับเงินปี 2570 40,000 บาท 2 งวด | เริ่ม 15 ก.พ. 2570', 'ยังไม่กำหนดวันรับ 0 บาท ไม่มีงานที่รอกำหนดวัน']);
    expect(cards(s, '2575')).toEqual(['เงินเข้าปี 2575 0 บาท ยังไม่มีเงินเข้าในปีนี้', 'แผนรับเงินปี 2575 0 บาท ไม่มีงวดที่รอรับในปีนี้', 'ยังไม่กำหนดวันรับ 0 บาท ไม่มีงานที่รอกำหนดวัน']);
    delete s.pays!['c/PAY2'];
    s.deals.c.forecast = 30000;
    expect(cards(s, '2570')[1]).toBe('แผนรับเงินปี 2570 30,000 บาท 1 งวด | ครบกำหนด 15 ก.พ. 2570');
  });
  it('money that came in on a day nobody wrote down is owed by nobody: said apart', () => {
    expect(cards(tracker({ a: IN, e: CAME }))[2]).toBe('ยังไม่กำหนดวันรับ 0 บาท รับแล้วแต่ไม่มีวันที่ 5,000');
    expect(cards(tracker({ d: NODAY, e: CAME }))[2]).toBe('ยังไม่กำหนดวันรับ 8,000 บาท 1 งาน | ยังไม่อยู่ในแผนรับเงิน | รับแล้วแต่ไม่มีวันที่ 5,000');
  });
  it('what stands under a sum goes to the next line of a narrow card item by item, none of them cut in two', () => {
    const items = (s: SalesState, year = YEAR) => [...renderToStaticMarkup(<CashKpiRow K={cashLensOf(s, Object.values(s.deals), year, null, TODAY).K} year={year} onLate={() => {}} />).matchAll(/<span class="kpi-f">([\s\S]*?)<\/span><\/div>/g)]
      .map((m) => m[1].split(/<i aria-hidden="true">\|<\/i>/).map(words));
    expect(items(tracker({ a: IN, c: NEXT, d: NODAY, e: CAME }))).toEqual([['รับแล้ว 86%', 'ค้างรับ 8,000'], ['ไม่มีงวดที่รอรับในปีนี้'], ['1 งาน', 'ยังไม่อยู่ในแผนรับเงิน', 'รับแล้วแต่ไม่มีวันที่ 5,000']]);
    expect(items(tracker({ c: NEXT }), '2570').slice(0, 2)).toEqual([['ยังไม่มีเงินเข้าในปีนี้', 'ค้างรับ 40,000'], ['2 งวด', 'เริ่ม 15 ก.พ. 2570']]);
  });
  it('with a ช่วงเวลา they count its money and say so', () => {
    const s = tracker({ a: IN, b: LATE, c: NEXT });
    expect(cards(s, YEAR, Q4).slice(0, 2)).toEqual(['เงินเข้า | ติดต่อ ต.ค. – ธ.ค. 50,000 บาท 1 รายการ | ล่าสุด 8 ธ.ค.', 'แผนรับเงินในช่วงนี้ 28,000 บาท เลยกำหนด 20,000 ถึงกำหนดเดือนนี้ 8,000']);
    expect(cards(s, YEAR, { from: '2026-04-01', to: '2026-06-30' }).slice(0, 2)).toEqual(['เงินเข้า | ติดต่อ เม.ย. – มิ.ย. 0 บาท ยังไม่มีเงินเข้าในช่วงนี้', 'แผนรับเงินในช่วงนี้ 0 บาท ไม่มีงวดที่รอรับในช่วงนี้']);
  });
  it('the late sum opens the jobs with a late installment, and its tip says so: the table lists jobs', () => {
    const s = tracker({ b: LATE });
    expect(renderToStaticMarkup(<CashKpiRow K={cashLensOf(s, Object.values(s.deals), YEAR, null, TODAY).K} year={YEAR} onLate={() => {}} />)).toContain('title="ดูเฉพาะงานที่มีงวดเลยกำหนด"');
  });
});

describe('what “เงินเข้าตามปี” says of itself', () => {
  it('the note: the jobs of the year, and those of other years with an installment in it', () => {
    const note = (r?: Range) => words(renderToStaticMarkup(<LensNote year="2570" range={r} onBack={() => {}} />).replace(/<!-- -->/g, ''));
    expect(note()).toBe('นับยอดแบบเงินเข้าตามปี 2570 | รวมงานปีอื่นที่มีงวดในปี 2570 | ยอดนับเฉพาะงวดในปีนี้ | กลับไปนับยอดขายตามปีของงาน');
    expect(note({ from: '2027-01-01', to: '2027-03-31' })).toBe('นับยอดแบบเงินเข้าตามปี 2570 | รวมงานปีอื่นที่มีงวดในปี 2570 | ยอดนับเฉพาะงวดใน ม.ค. – มี.ค. | กลับไปนับยอดขายตามปีของงาน');
  });
  it('the example says whether it is a job of theirs or made up, and follows the choice', () => {
    const s = tracker({ a: { p: { forecast: 90000 }, pays: { PAY1: { amt: 50000, due: '2026-12-08' }, PAY2: { amt: 40000, due: '2027-02-15' } } } });
    const says = (v: 'deal' | 'cash', of = s) => words(renderToStaticMarkup(<LensExample ex={splitExample(cashLines(of, Object.values(of.deals), TODAY))} by={v} />).replace(/<!-- -->/g, ''));
    expect(says('deal')).toBe('ตัวอย่าง Company A 90,000 | 2 งวด | งวดสุดท้าย ก.พ. 2570 ตามปีของงาน: ปี 2569 นับเต็ม 90,000');
    expect(says('cash')).toBe('ตัวอย่าง Company A 90,000 | 2 งวด | งวดสุดท้าย ก.พ. 2570 เงินเข้าตามปี: ปี 2569 นับ 50,000 | ปี 2570 นับ 40,000');
    expect(says('deal', tracker({}))).toBe('ตัวอย่างสมมติ งาน 300,000 บาท | 3 งวด | งวดสุดท้ายอยู่ปีหน้า ตามปีของงาน: ปีของงานนับเต็ม 300,000');
    expect(says('cash', tracker({}))).toBe('ตัวอย่างสมมติ งาน 300,000 บาท | 3 งวด | งวดสุดท้ายอยู่ปีหน้า เงินเข้าตามปี: ปีนี้นับ 200,000 | ปีหน้านับ 100,000');
  });
  it('a line that is too long goes on item by item: no “ปี” without its number, no sum on a line of its own', () => {
    const s = tracker({ a: { p: { forecast: 90000 }, pays: { PAY1: { amt: 50000, due: '2026-12-08' }, PAY2: { amt: 40000, due: '2027-02-15' } } } });
    const ex = splitExample(cashLines(s, Object.values(s.deals), TODAY));
    const all = <><LensNote year="2570" onBack={() => {}} /><LensExample ex={ex} by="cash" /><LensExample ex={ex} by="deal" /><LensExample ex={null} by="cash" /></>;
    const h = renderToStaticMarkup(all).replace(/<!-- -->/g, '');
    expect(h.match(/<i aria-hidden="true">\|<\/i>/g)).toHaveLength(3 + 3 + 2 + 3);
    expect(h).not.toContain(' | ');
  });
});

describe('a job\'s money in “เงินเข้าตามปี”', () => {
  it('a job with no installment to count says so of what is counted: the year, or the ช่วงเวลา in it', () => {
    const s = tracker({ a: { p: { forecast: 50000 }, pays: { PAY1: { amt: 50000, due: '2026-03-08' } } } }), all = Object.values(s.deals);
    const of = (year: string, r: Range | null) => words(renderToStaticMarkup(<LensMoney L={cashLensOf(s, all, year, r, TODAY)} d={s.deals.a} col="fc" won />));
    expect(of(YEAR, null)).toBe('50,000 งวด 1/1');
    expect(of('2570', null)).toBe('— ไม่มีงวดในปีนี้');
    expect(of(YEAR, { from: '2026-10-01', to: '2026-12-31' })).toBe('— ไม่มีงวดในช่วงนี้');
  });
  it('what of it came in: “รับครบ” of the job only when nothing of it is owed, else of the year or the ช่วงเวลา alone', () => {
    const IN: Partial<PayLine> = { amt: 50000, due: '2026-12-08', rcv: '2026-12-08' };
    const s = tracker({
      all: { p: { forecast: 50000 }, pays: { PAY1: IN } },
      next: { p: { forecast: 90000 }, pays: { PAY1: IN, PAY2: { amt: 40000, due: '2027-02-15' } } },
      noday: { p: { forecast: 90000 }, pays: { PAY1: IN, PAY2: { amt: 40000 } } },
    });
    const came = (id: string, r: Range | null = null, year = YEAR) => words(renderToStaticMarkup(<LensMoney L={cashLensOf(s, Object.values(s.deals), year, r, TODAY)} d={s.deals[id]} col="ac" won />));
    expect(['all', 'next', 'noday'].map((id) => came(id))).toEqual(['50,000 รับครบ', '50,000 รับครบในปีนี้', '50,000 รับครบในปีนี้']);
    expect(came('next', { from: '2026-12-01', to: '2026-12-31' })).toBe('50,000 รับครบในช่วงนี้');
  });
  it('what is still owed says in words that it is late, and is “รอรับ” until then, on its day too', () => {
    const DEC: Partial<PayLine> = { amt: 50000, due: '2026-12-08', rcv: '2026-12-08' };
    const s = tracker({
      part: { p: { forecast: 90000 }, pays: { PAY1: DEC, PAY2: { amt: 40000, due: '2026-12-31' } } },
      late: { p: { forecast: 90000 }, pays: { PAY1: DEC, PAY2: { amt: 40000, due: '2026-12-19' } } },
      none: { p: { forecast: 40000 }, pays: { PAY1: { amt: 40000, due: '2026-12-31' } } },
      today: { p: { forecast: 40000 }, pays: { PAY1: { amt: 40000, due: TODAY } } },
      over: { p: { forecast: 40000 }, pays: { PAY1: { amt: 40000, due: '2026-12-19' } } },
    });
    const L = cashLensOf(s, Object.values(s.deals), YEAR, null, TODAY);
    expect(Object.keys(s.deals).map((id) => words(renderToStaticMarkup(<LensMoney L={L} d={s.deals[id]} col="ac" won />)))).toEqual(['50,000 ค้าง 40,000', '50,000 ค้าง 40,000 | เลยกำหนด', '— รอรับ', '— รอรับ', '— เลยกำหนด']);
  });
});

describe('ส่งออก Cashflow เป็น CSV', () => {
  /** What the dialog holds of a year, as it opens or with another choice. */
  const dialog = (s: SalesState, at: Partial<CsvPick> = {}, year = YEAR) => {
    const lines = cashLines(s, Object.values(s.deals), TODAY);
    return renderToStaticMarkup(
      <CsvBody S={s} year={year} Y={cashYear(lines, year)} X={expYear(expLines(s), year)} filterWords="ผู้รับผิดชอบ ทุกคน" at={{ mode: 'lines', flow: 'in', und: true, ...at }} onPick={() => {}} onSave={() => {}} onClose={() => {}} />,
    ).replace(/<!-- -->/g, '');
  };
  const box = (h: string) => words(/<label class="cf-ck[\s\S]*?<\/label>/.exec(h)?.[0] || '');
  const heads = (h: string) => [...h.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
  const A: Job = { p: { forecast: 50000 }, pays: { PAY1: { amt: 50000, due: '2026-12-08', rcv: '2026-12-08' } } };
  /** Owes 8,000 without a plan; 5,000 came in on a day nobody wrote down; a bill without its date. */
  const OWES: Job = { p: { forecast: 8000 } }, CAME: Job = { p: { forecast: 5000, actual: 5000 } }, BILL: Job = { ...A, bills: [{ d: '', amt: 900 }] };

  it('offers what has no date by what it is, each apart where there are more kinds of it', () => {
    expect(box(dialog(tracker({ a: A })))).toBe('');
    expect(box(dialog(tracker({ a: A, b: OWES })))).toBe('รวมรายการ “ยังไม่กำหนดวันรับ” 1 งาน | 8,000 บาท | อยู่ท้ายไฟล์ เดือนเว้นว่าง');
    expect(box(dialog(tracker({ a: A, c: CAME })))).toBe('รวมเงินที่รับแล้วแต่ไม่มีวันที่ 1 งาน | 5,000 บาท | อยู่ท้ายไฟล์ เดือนเว้นว่าง');
    expect(box(dialog(tracker({ a: BILL }), { flow: 'out', mode: 'month' }))).toBe('รวมบิลที่ยังไม่ระบุวันที่ 1 รายการ | 900 บาท | เป็นแถวสุดท้าย');
    const s = tracker({ a: BILL, b: OWES, c: CAME });
    expect(box(dialog(s))).toBe('รวมรายการที่ไม่มีวันที่ ยังไม่กำหนดวันรับ 1 งาน 8,000 บาท | รับแล้วแต่ไม่มีวันที่ 1 งาน 5,000 บาท | อยู่ท้ายไฟล์ เดือนเว้นว่าง');
    expect(box(dialog(s, { flow: 'both', mode: 'quarter' }))).toBe('รวมรายการที่ไม่มีวันที่ ยังไม่กำหนดวันรับ 1 งาน 8,000 บาท | รับแล้วแต่ไม่มีวันที่ 1 งาน 5,000 บาท | บิลที่ยังไม่ระบุวันที่ 1 รายการ 900 บาท | เป็น 3 แถวสุดท้าย');
  });
  it('a summary shows the column of what has no due date, with money out beside it too', () => {
    const s = tracker({ a: BILL, b: OWES });
    expect([heads(dialog(s, { mode: 'month' })).at(-1), heads(dialog(s, { mode: 'quarter', flow: 'both' })).at(-1)]).toEqual(['ยังไม่กำหนดวันรับ (บาท)', 'ยังไม่กำหนดวันรับ (บาท)']);
    expect(heads(dialog(s, { mode: 'month', flow: 'out' }))).toEqual(['เดือน', 'จ่ายแล้ว (บาท)', 'ค้างจ่าย (บาท)', 'จำนวนรายการ']);
  });
  it('no line to show: none in the year, or none of what is picked', () => {
    expect(words(dialog(tracker({ a: A }), { flow: 'out' }))).toContain('ตัวอย่าง ไม่มีรายการตามที่เลือก');
    expect(words(dialog(tracker({ b: OWES }), { und: false }))).toContain('ตัวอย่าง ไม่มีรายการตามที่เลือก');
    expect(words(dialog(tracker({ a: A }), {}, '2575'))).toContain('ตัวอย่าง ยังไม่มีรายการในปีนี้');
  });
  it('says how a day is written only of a file that has days', () => {
    const s = tracker({ a: BILL });
    for (const flow of ['in', 'out', 'both'] as const) {
      expect(words(dialog(s, { flow })), flow).toContain('วันที่แบบ 2026-04-20 ให้ Excel เรียงได้');
      expect(words(dialog(s, { flow, mode: 'month' })), flow).not.toContain('วันที่แบบ');
    }
  });
});
