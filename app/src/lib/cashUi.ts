/**
 * The words and files of the money views (the Cashflow tab, the table's lens "เงินเข้าตามปี", the deal
 * panel's year line, การรับเงิน on สรุปผู้บริหาร): pure helpers over sales.ts cashLines / cashYear, so they
 * are unit-tested. No DOM.
 */
import { TH_M, dmTh } from './format';
import { inRange, rangeTh, type Range } from './dateRange';
import { KIND_TH, beOf, cashKpis, cashTotal, cashYear, csvCell, dealMoney, jobServices, jointCashLines, payMatch, quarterOf, type CashKpis, type CashLine, type CashSum, type CashYear, type DateBasis, type Deal, type PayF, type SalesState } from './sales';
import { BASIS_TH } from './salesUi';
import { svcText } from './jobs';

export const MONTHS_TH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
/** The months of each calendar quarter: "ม.ค.–มี.ค.". */
export const Q_TH = ['ม.ค.–มี.ค.', 'เม.ย.–มิ.ย.', 'ก.ค.–ก.ย.', 'ต.ค.–ธ.ค.'];

/** Installment numbers in words: "งวด 3", "งวด 1–2", "งวด 1, 3". */
export function instWords(ns: number[]) {
  const s = [...new Set(ns)].filter((n) => n > 0).sort((a, b) => a - b);
  if (!s.length) return '';
  const run = s.every((n, i) => !i || n === s[i - 1] + 1);
  return 'งวด ' + (s.length > 1 && run ? `${s[0]}–${s[s.length - 1]}` : s.join(', '));
}

/**
 * The tag of a deal whose installments fall in more than one year, seen from year `be`: where the others
 * are ("ข้ามปี: งวด 3 อยู่ปี 2570", "ข้ามปี: งวด 1–2 อยู่ปี 2569"); an installment split between years (part
 * received in one, the rest due in the next) is "บางส่วนของงวด 1"; '' when they are all in `be` (or there
 * is no plan to number them). `lines` = the deal's own lines.
 */
export function crossYearTag(lines: CashLine[], be: string) {
  // where each installment's money is ('' = undated)
  const at = new Map<number, Set<string>>();
  lines.forEach((l) => l.n > 0 && at.set(l.n, (at.get(l.n) || new Set()).add(beOf(l.date))));
  const by = new Map<string, { whole: number[]; part: number[] }>();
  at.forEach((ys, n) =>
    ys.forEach((y) => {
      if (!y || y === be) return;
      const b = by.get(y) || by.set(y, { whole: [], part: [] }).get(y)!;
      (ys.size > 1 ? b.part : b.whole).push(n);
    }),
  );
  if (!by.size) return '';
  const words = (b: { whole: number[]; part: number[] }) => [instWords(b.whole), b.part.length ? 'บางส่วนของ' + instWords(b.part) : ''].filter(Boolean).join(' และ');
  return 'ข้ามปี: ' + [...by].sort(([a], [b]) => a.localeCompare(b)).map(([y, b]) => `${words(b)} อยู่ปี ${y}`).join(' | ');
}

/** "งวด 1/3", or "ไม่มีแผน" for money without a plan. */
export const instText = (l: CashLine) => (l.n > 0 ? `งวด ${l.n}/${l.of}` : 'ไม่มีแผน');
/** The grey line under it: the installment's step ("PAY3", "PAY" for a plan of one), or where money without a
 *  plan comes from ("รับที่ PAY | พิมพ์เอง", "ใบเสร็จ RC-1", "ส่วนที่ยังไม่รับ"). */
export function instSub(l: CashLine) {
  if (l.src === 'plan') return l.code || l.stage;
  if (l.src === 'doc') return l.doc ? `${KIND_TH[l.doc.kind]}${l.doc.docNo ? ' ' + l.doc.docNo : ''}` : 'เอกสาร';
  if (l.src === 'typed') return (l.stage ? `รับที่ ${l.code || l.stage} | ` : '') + 'พิมพ์เอง';
  return 'ส่วนที่ยังไม่รับ';
}
/** The status in words (the list, the CSV): รับแล้ว / เลยกำหนด / ถึงกำหนด / รอรับ; undated owed money:
 *  ยังไม่กำหนดวันรับ. */
export function statusWord(l: CashLine) {
  if (l.kind === 'got') return 'รับแล้ว';
  if (!l.date) return 'ยังไม่กำหนดวันรับ';
  return l.status === 'late' ? 'เลยกำหนด' : l.status === 'due' ? 'ถึงกำหนด' : 'รอรับ';
}
/** "ใบเสนอราคาร่วม 4 บริษัท", and under a ผู้รับผิดชอบ / SOURCE / REFERRAL filter "| ส่วนของ 1 บริษัท" (the amount is that part). */
export const jointWords = (j: NonNullable<CashLine['joint']>) => `ใบเสนอราคาร่วม ${j.members} บริษัท${j.part ? ` | ส่วนของ ${j.part} บริษัท` : ''}`;
/** The client as the money views name a line, on its first line: the company; a joint quotation's line its payer,
 *  the organisation that hires and pays, as the table's band names it (owner, Oct 2569: the organisation on top,
 *  the quotation under it: jointLineWords). */
export const payerName = (l: CashLine, short: (s: string) => string = (s) => s) => short(l.deal.client);
/** What a money line knows of its joint quotation: a CashLine's joint, or a money-out line's (expenseMoney,
 *  `role` 'member' for an expense on one company of it). */
type JointBit = { joint?: { members: number; part?: number; role?: 'header' | 'member' } | null };
/** A joint quotation's line under its payer, in parts: ["ใบเสนอราคาร่วม QT-2569-052", "4 บริษัท"], and under a
 *  ผู้รับผิดชอบ / SOURCE / REFERRAL filter "ส่วนของ 1 บริษัท" (the amount is that part); [] for any other line.
 *  A money-out line of one company in it: ["บริษัทในใบเสนอราคาร่วม QT-2569-052"]. `no` the quotation's number
 *  (lib/joint jointNo). On screen the parts wrap between them, each moved down whole (MonthCheck SubLine). */
export const jointLineParts = (l: JointBit, no = ''): string[] => {
  const j = l.joint, qt = `ใบเสนอราคาร่วม${no ? ' ' + no : ''}`;
  if (!j) return [];
  if (j.role === 'member') return ['บริษัทใน' + qt];
  return [qt, `${j.members} บริษัท`, j.part ? `ส่วนของ ${j.part} บริษัท` : ''].filter(Boolean);
};
/** The same on one line: "ใบเสนอราคาร่วม QT-2569-052 | 4 บริษัท | ส่วนของ 1 บริษัท" ('' for any other line). */
export const jointLineWords = (l: JointBit, no = '') => jointLineParts(l, no).join(' | ');

/** The year picker's line on the money views: "15 งวด", the installments with money in the year, received or planned (one that
 *  is part in and part still to come is one) / "ไม่มีงวด". */
export const yearMoneyLabel = (Y: Pick<CashYear, 'lines'>) => {
  const n = new Set(Y.lines.map((l) => `${l.deal.id}/${l.stage || l.id}`)).size;
  return n ? `${n} งวด` : 'ไม่มีงวด';
};

/** The lines of each job, in their order. */
function byJob(lines: CashLine[]) {
  const by = new Map<string, CashLine[]>();
  lines.forEach((l) => (by.get(l.deal.id) ?? by.set(l.deal.id, []).get(l.deal.id)!).push(l));
  return by;
}

/** A deal's money by the year it falls in (the deal panel's "แบ่งตามปีที่ครบกำหนด"): one entry per year,
 *  in order, with how many installments and how much; undated money is left out. */
export function yearSplit(lines: CashLine[]): { year: string; n: number; amt: number }[] {
  const by = new Map<string, { insts: Set<string>; amt: number }>();
  lines.forEach((l) => {
    const y = beOf(l.date);
    if (!y) return;
    const b = by.get(y) || by.set(y, { insts: new Set(), amt: 0 }).get(y)!;
    b.insts.add(l.stage || l.id);
    b.amt += l.amt;
  });
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([year, b]) => ({ year, n: b.insts.size, amt: b.amt }));
}

/** A deal of the data whose money falls in more than one year (the lens popover's worked example), the one
 *  with the most money; null when there is none. All of its money has a date: a part without one is in none
 *  of the years, and these would not add up to the deal. */
export function splitExample(lines: CashLine[]): { deal: Deal; total: number; n: number; last: string; years: { year: string; amt: number }[] } | null {
  let best: ReturnType<typeof splitExample> = null;
  byJob(lines).forEach((ls) => {
    const ys = yearSplit(ls);
    if (ys.length < 2 || ls.some((l) => !l.date)) return;
    const total = ys.reduce((a, y) => a + y.amt, 0);
    if (best && best.total >= total) return;
    const last = ls.map((l) => l.date).sort().pop()!;
    best = { deal: ls[0].deal, total, n: new Set(ls.map((l) => l.stage || l.id)).size, last, years: ys.map(({ year, amt }) => ({ year, amt })) };
  });
  return best;
}

/** การรับเงิน's choices (สรุปผู้บริหาร's filter) and the grey line under each. They go by a day, so what is owed with no due date is
 *  in none: `owed` is แผนรับเงิน, not all of ค้างรับ. */
export const PAY_TH: Record<Exclude<PayF, ''>, { label: string; desc: string }> = {
  got: { label: 'รับแล้ว', desc: 'นับตามวันที่รับเงิน' },
  owed: { label: 'แผนรับเงิน', desc: 'นับตามวันครบกำหนด' },
  late: { label: 'เลยกำหนด', desc: 'เลยวันครบกำหนดแล้ว ยังไม่ได้รับ' },
};
/** The money of one kind inside a range (undated money is in none): how much, how many amounts, from how
 *  many deals. */
export function payIn(lines: CashLine[], p: Exclude<PayF, ''>, r: Range) {
  const ls = lines.filter((l) => payMatch(l, p) && inRange(l.date, r));
  return { amt: ls.reduce((a, l) => a + l.amt, 0), n: ls.length, deals: new Set(ls.map((l) => l.deal.id)).size };
}
/** The money of a period or of การรับเงิน as a card: what it is ("รับเงินแล้วไตรมาส 3", "แผนรับเงิน"), how much, in how many
 *  installments of how many jobs, when; `bad`: late money, in red. */
export interface CashCard { label: string; amt: number; n: number; deals: number; when: string; bad: boolean }
/** The money card of สรุปผู้บริหาร when a range is picked in ช่วงเวลา (`ranged`; `pick`: its quarter, 0 to 3, -1 another
 *  range) or การรับเงิน is in use: the money by its own dates in the range, as the quarter strip counts it. null: neither
 *  is, and the card is what the jobs have received in all. */
export function cashCardOf(lines: CashLine[], pay: PayF, r: Range, ranged: boolean, pick: number): CashCard | null {
  if (!pay && !ranged) return null;
  const label = pay ? PAY_TH[pay].label : pick >= 0 ? `รับเงินแล้วไตรมาส ${pick + 1}` : 'รับเงินแล้วในช่วงนี้';
  return { label, ...payIn(lines, pay || 'got', r), when: rangeTh(r), bad: pay === 'late' };
}

/**
 * The table in the lens "เงินเข้าตามปี": each deal's counted money (`inYear`: its lines in the year, and
 * inside the date range when one is set), every line of each deal (the payment rows say where theirs
 * fall), and the cards. เงินเข้า and แผนรับเงิน count the same lines as the money cells: the year's, or with a
 * range the range's (cashCardWords says which). Money without a date is in no cell and in no range: it is on
 * the card of its own, by the deal's year.
 */
export interface CashLens { year: string; range: Range | null; inYear: Map<string, CashLine[]>; byDeal: Map<string, CashLine[]>; K: CashKpis }
export function cashLensOf(S: SalesState, deals: Deal[], year: string, range: Range | null, today: string, attr = false): CashLens {
  // (`attr`: under a ผู้รับผิดชอบ / SOURCE / REFERRAL filter a joint quotation's lines carry the parts of its companies listed)
  const lines = jointCashLines(S, deals, today, attr);
  const counted = range ? lines.filter((l) => !l.date || inRange(l.date, range)) : lines;
  const Y = cashYear(counted, year);
  return { year, range, inYear: byJob(Y.lines), byDeal: byJob(lines), K: cashKpis(Y, year, today) };
}
/**
 * An installment's row in the lens: the money of it that counts (`inYear`: its lines in the year, or in
 * the range) and where it falls, under the amount: "นับในปี 2570" (with a range "นับในช่วงนี้"), with
 * "| อีกส่วนอยู่ปี 2569" when part of it falls elsewhere (part received in one year, the rest due in the
 * next); when none of it counts, the whole installment and where it is ("อยู่ปี 2569", "นอกช่วงที่เลือก",
 * "ยังไม่กำหนดวัน"). text '' for a stage with no money line (not a plan installment, nothing owed nor received).
 * Of money received and money still owed there, what has come in: the row says "จาก 100,000" beside it.
 */
export function lensWhere(L: CashLens, d: Deal, stage: string): { inYear: boolean; text: string; amt: number } {
  const ls = (L.byDeal.get(d.id) || []).filter((l) => l.stage === stage && l.src === 'plan');
  if (!ls.length) return { inYear: false, text: '', amt: 0 };
  const counted = new Set((L.inYear.get(d.id) || []).filter((l) => l.stage === stage && l.src === 'plan').map((l) => l.id));
  const here = ls.filter((l) => counted.has(l.id)), rest = ls.filter((l) => !counted.has(l.id));
  const sum = (xs: CashLine[]) => {
    const got = xs.filter((l) => l.kind === 'got');
    return (got.length ? got : xs).reduce((a, l) => a + l.amt, 0);
  };
  // every place the lines that do not count are in: other years, this year outside the range, no date
  const place = (xs: CashLine[]) => {
    const at = xs.map((l) => beOf(l.date)), ys = [...new Set(at.filter((y) => y && y !== L.year))].sort();
    return [ys.length > 0 && `อยู่ปี ${ys.join(', ')}`, at.includes(L.year) && 'อยู่นอกช่วงที่เลือก', at.includes('') && 'ยังไม่กำหนดวัน'].filter(Boolean).join(' และ');
  };
  if (!here.length) return { inYear: false, text: place(rest), amt: sum(ls) };
  const text = L.range ? 'นับในช่วงนี้' : `นับในปี ${L.year}`;
  return { inYear: true, text: rest.length ? `${text} | อีกส่วน${place(rest)}` : text, amt: sum(here) };
}
/**
 * What the cards of the table's lens are called: the year's, as Cashflow calls them ("เงินเข้าปี 2569" is what has come in and no
 * more, "แผนรับเงินปี 2569" what is due in it), or with a ช่วงเวลา the range's, named the way the deal lens names its hero
 * ("เงินเข้า | ติดต่อ" + "ต.ค. – ธ.ค.", "แผนรับเงินในช่วงนี้"). `scope` ends the empty footers ("ยังไม่มีเงินเข้าในปีนี้").
 */
export function cashCardWords(year: string, at?: { basis: DateBasis; r: Range } | null) {
  if (!at) return { hero: `เงินเข้าปี ${year}`, heroR: '', heroTitle: 'เงินที่รับแล้ว นับตามวันที่รับเงิน', plan: `แผนรับเงินปี ${year}`, scope: 'ในปีนี้' };
  const w = BASIS_TH[at.basis];
  return {
    hero: `เงินเข้า | ${w.short}`,
    heroR: rangeTh(at.r, { dropYear: year }),
    heroTitle: `นับเฉพาะงานตามตัวกรอง | ${w.sent} ${rangeTh(at.r)} | นับเฉพาะเงินที่รับแล้วในช่วงนี้`,
    plan: 'แผนรับเงินในช่วงนี้',
    scope: 'ในช่วงนี้',
  };
}

/** The 12 months of `ceYear` for the date popover while การรับเงิน is set: in each, how many deals have
 *  money of that kind on its own dates (received on the day it came in, owed on its due date), as the
 *  filter and its footer count them; undated money is in no month. */
export function payMonthCounts(lines: CashLine[], p: Exclude<PayF, ''>, ceYear: number): number[] {
  const by = Array.from({ length: 12 }, () => new Set<string>()), y = String(ceYear) + '-';
  lines.forEach((l) => payMatch(l, p) && l.date.startsWith(y) && by[+l.date.slice(5, 7) - 1].add(l.deal.id));
  return by.map((s) => s.size);
}

/** A section's sums in the lens: the money falling in the year, and what of it came in. */
export function lensSum(L: CashLens, deals: Deal[]) {
  let fc = 0, ac = 0;
  deals.forEach((d) => (L.inYear.get(d.id) || []).forEach((l) => ((fc += l.amt), l.kind === 'got' && (ac += l.amt))));
  return { fc, ac };
}

/** "ต.ค. 2569" for the month of a date. */
export const monthYearTh = (iso: string) => `${TH_M[+iso.slice(5, 7) - 1]} ${beOf(iso)}`;
/** "15 ก.พ. 2570": a day with its Buddhist-era year (dmTh without it). */
export const dayTh = (iso: string) => (iso ? `${dmTh(iso)} ${beOf(iso)}` : '');

/** What the CSV holds: one row per installment, or the months or quarters summed. */
export type CashCsvMode = 'lines' | 'month' | 'quarter';
/** In a summary file the money still owed with no due date: a column of its own, so that รอรับ added up is the plan the page
 *  shows. (The last one: the columns before it stay where they were.) */
export const NO_DUE = 'ยังไม่กำหนดวันรับ (บาท)';
/**
 * The Cashflow file of a year (Excel opens it): `lines` one row per amount, soonest first, those without a date last with an
 * empty month (`undated`: still owed, then what came in on a day nobody wrote down); `month` / `quarter` the sums, then a row
 * for each of the two. ISO dates (Excel sorts them), plain numbers, amounts as on the documents; an empty cell stays empty.
 */
export function cashRows(s: SalesState, be: string, Y: CashYear, mode: CashCsvMode, undated: boolean): { head: string[]; rows: (string | number)[][] } {
  if (mode !== 'lines') {
    const head = ['ปี (พ.ศ.)', mode === 'month' ? 'เดือน' : 'ไตรมาส', 'รับแล้ว (บาท)', 'เลยกำหนด (บาท)', 'รอรับ (บาท)', 'รวมถ้ารับครบ (บาท)', 'จำนวนงวด', NO_DUE];
    const sat = (n: number) => Math.round(n * 100) / 100, sum = (ls: CashLine[]) => ls.reduce((a, l) => a + l.amt, 0);
    const row = (label: string, c: CashSum, none = 0): (string | number)[] => [be, label, sat(c.got), sat(c.late), sat(c.wait), sat(cashTotal(c)), c.n, sat(none)];
    const rows = mode === 'month' ? Y.months.map((c, i) => row(`${TH_M[i]} ${be}`, c)) : Y.quarters.map((c, i) => row(`ไตรมาส ${i + 1} (${Q_TH[i]})`, c));
    if (undated && Y.undated.length) rows.push(row('ยังไม่กำหนดวันรับ', { got: 0, late: 0, wait: 0, n: Y.undated.length }, sum(Y.undated)));
    if (undated && Y.gotNoDay.length) rows.push(row('รับแล้วแต่ไม่มีวันที่', { got: sum(Y.gotNoDay), late: 0, wait: 0, n: Y.gotNoDay.length }));
    return { head, rows };
  }
  // (บริการ last: a company's CFO job and its CFP job are told apart; the columns before it stay where they were)
  const head = ['ปี (พ.ศ.)', 'เดือน', 'ลูกค้า', 'ปีของงาน', 'หมวด', 'ผู้รับผิดชอบ', 'งวด', 'ยอด (บาท)', 'ครบกำหนด', 'วันที่รับ', 'สถานะ', 'เลขใบเสนอราคา', 'ใบเสนอราคาร่วม (จำนวนบริษัท)', 'บริการ'];
  const line = (l: CashLine): (string | number)[] => [
    be, l.date ? monthYearTh(l.date) : '', l.joint ? `${l.deal.client} (${jointWords(l.joint)})` : l.deal.client, l.dealYear, l.deal.section, l.deal.resp,
    l.n > 0 ? `${l.n}/${l.of}` : 'ไม่มีแผน', l.amt, l.due, l.rcv, statusWord(l), dealMoney(s, l.deal).fcDoc?.docNo || '', l.joint ? l.joint.members : '', svcText(jobServices(s, l.deal)),
  ];
  return { head, rows: [...Y.lines, ...(undated ? [...Y.undated, ...Y.gotNoDay] : [])].map(line) };
}
/** The rows as CSV text (no BOM: the download adds it). */
export const cashCsv = (r: { head: string[]; rows: (string | number)[][] }) => [r.head.map(csvCell).join(','), ...r.rows.map((x) => x.map(csvCell).join(','))].join('\r\n');

/** The month (0 to 11) or quarter (0 to 3) of the year `be` that today is in; -1 in another year. */
export const nowSlot = (mode: 'm' | 'q', be: string, today: string) => (beOf(today) !== be ? -1 : mode === 'm' ? +today.slice(5, 7) - 1 : quarterOf(today));
/** What a month or a quarter of the chart opens when it is pressed (`touch`: on a phone, where it is under the chart at once). */
export const pickHint = (mode: 'm' | 'q', touch: boolean) => {
  const it = mode === 'm' ? 'เดือน' : 'ไตรมาส';
  return touch ? `แตะ${it}เพื่อเปิดส่วนตรวจรับเงิน` : `กด${it}เพื่อเปิด${mode === 'm' ? 'เดือนนั้น' : 'เดือนของไตรมาสนั้น'}ในส่วนตรวจรับเงินด้านล่าง`;
};
/** A figure of the chart where there is no room for all of it: 0, <1, 350, 50K, 200K, 1M, 1.5M. */
export const compactBaht = (v: number) => {
  const n = Math.round(v * 100) / 100;
  return n >= 999950 ? `${Math.round(n / 1e4) / 100}M` : n >= 999.5 ? `${Math.round(n / 100) / 10}K` : n > 0 && n < 0.5 ? '<1' : `${Math.round(n)}`;
};
