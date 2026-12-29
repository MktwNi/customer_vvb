/**
 * The work count (owner: "how many companies we worked for", the joint quotation of 10 companies closed once)
 * as each screen says it: the ปิดงาน tab's line and small line, ทำงานให้แล้ว on สรุปผู้บริหาร, the export's
 * menu line and the closing dialog's count. The numbers are always one workTally (lib/sales; the engine's
 * wrapper keys a company by its registry entry); these give each screen its list and its words, so the screens
 * and their parity test (workUi.test.ts) read the same thing. Pure, no DOM.
 */
import { fmtN } from './format';
import { csvRows } from './joint';
import { countedFc, filterDeals, fmtMoney, inTable, moneySum, receivables, statusSums, withActIndex, type Deal, type SalesFilter, type SalesState, type WorkTally } from './sales';

/** The ปิดงาน tab's rows for the table's filters `F`: its closed jobs (the quick views and the status are about open
 *  work, not applied there). Its tab counter is the jobs of these for the year alone ({ year }). */
export const closedTabRows = (s: SalesState, F: SalesFilter, today: string, hay?: (d: Deal) => string): Deal[] => filterDeals(s, { ...F, quick: '', st: undefined, job: 'closed' }, today, hay);
/** The jobs the table's file holds: the open ones its filters leave (`shown`: those who are Waiting too), then the closed ones,
 *  which stand in a tab of their own (`closed`: that tab's); while a status or a quick view is picked, only those that are of it. */
export function tableFileRows(shown: Deal[], closed: Deal[], F: Pick<SalesFilter, 'st' | 'quick'>): Deal[] {
  const are = (st: Deal['jobStatus']) => shown.filter((d) => d.jobStatus === st);
  return [...are('open'), ...(F.st || F.quick ? are('closed') : closed)];
}

/**
 * The list of สรุปผู้บริหาร's ทำงานให้แล้ว for its filters `F`: a date range is read on the day each job closed
 * (owner text: "นับงานที่กดปิดงานในช่วงนั้น"), whatever the range's own basis; การรับเงิน does not apply (it would
 * read the range on the money's dates while the figure says "ปิดใน…", critic 5). Its number is the companies
 * worked for of this list (workTally with jointAttr(F)).
 */
export const workCardRows = (s: SalesState, F: SalesFilter, today: string): Deal[] =>
  filterDeals(s, { ...F, quick: '', st: undefined, pay: undefined, date: F.date ? { ...F.date, basis: 'closed' } : null }, today);
/** Its small line: what it counts, in the period picked (`q` a quarter picked, else `ranged` any range). */
export const workCardSub = (q: number, ranged: boolean) => `ได้งานและ${q ? `ปิดในไตรมาส ${q}` : ranged ? 'ปิดในช่วงนี้' : 'ปิดงานแล้ว'} | ไม่นับซ้ำ`;

/** A line in pieces: [words, the figure (bold), unit], read joined with " | ". */
export type LinePart = [string, string, string];
export const lineText = (parts: LinePart[]) => parts.map((p) => p.join('')).join(' | ');
/** The ปิดงาน tab's money: the Forecast that counts and the Actual, as the KPI cards count them; `owed`: what jobs closed before
 *  all of it came in still owe; and apart what the lost jobs (and those closed without a result) had asked for: the export's
 *  Forecast column sums to the two together. */
export interface ClosedMoney { fc: number; ac: number; lostFc: number; owed: number }
export function closedMoney(s: SalesState, deals: Deal[], today: string, attr = false): ClosedMoney {
  return withActIndex(s, () => {
    const by = statusSums(s, deals, today, attr);
    return { fc: countedFc(by), ac: moneySum(s, deals, attr).ac, lostFc: by.lost.fc, owed: receivables(s, deals, today, attr).receivable };
  });
}
/**
 * The ปิดงาน tab's line: "ปิดแล้ว 6 งาน | ทำงานให้ 13 บริษัท | Forecast 1,725,000 | Actual 1,515,000", and "ค้างรับ 210,000" when
 * something is still owed (a joint quotation one job, its companies each a company worked for; `money` the list's closedMoney,
 * null without ดูยอดเงิน).
 */
export function closedLine(t: Pick<WorkTally, 'jobs' | 'worked'>, money: Pick<ClosedMoney, 'fc' | 'ac'> & Partial<ClosedMoney> | null): LinePart[] {
  const sum = (w: string, n: number): LinePart => [w + ' ', fmtMoney(n) || '0', ''];
  return [
    ['ปิดแล้ว ', fmtN(t.jobs), ' งาน'],
    ['ทำงานให้ ', fmtN(t.worked), ' บริษัท'],
    ...(money ? [sum('Forecast', money.fc), sum('Actual', money.ac), ...(money.owed ? [sum('ค้างรับ', money.owed)] : [])] : []),
  ];
}
/**
 * The small line under it: the filter in force (`filtered`, '' without), how it counts in short (the joint
 * quotation's sentence only when the list has one), the companies lost, the rows still without a result, and the
 * Forecast of both (`lostFc`), which the line above leaves out.
 */
export function closedMeta(t: Pick<WorkTally, 'joint' | 'lost' | 'noResult'>, filtered: string, lostFc = 0): string {
  return [
    filtered,
    t.joint ? 'ใบเสนอราคาร่วม 1 ใบนับเป็น 1 งาน เงินนับครั้งเดียว' : '',
    'นับบริษัทที่ได้งาน บริษัทซ้ำนับครั้งเดียว',
    t.lost ? `ไม่ได้งาน ${fmtN(t.lost)} บริษัท` : '',
    t.noResult ? `ยังไม่มีผล ${fmtN(t.noResult)} บริษัท` : '',
    lostFc ? `Forecast ของงานที่ไม่ได้หรือไม่มีผล ${fmtMoney(lostFc)} แยกไว้ ไม่รวม` : '',
    'เปิดกลับได้',
  ]
    .filter(Boolean)
    .join(' | ');
}
/** The ปิดงาน export's menu line (its two count columns sum to these). */
export const closedExportSub = (t: Pick<WorkTally, 'jobs' | 'worked'>) => `${fmtN(t.jobs)} งาน | ทำงานให้ ${fmtN(t.worked)} บริษัท | ตามตัวกรองของแท็บนี้`;
/** Of the table's file: how many rows it has, and whether some of them stand in the tabs Waiting and ปิดงาน. */
export function tableExportOf(s: SalesState, deals: Deal[], attr: boolean, today: string): { n: number; has: { wait: boolean; closed: boolean } } {
  return withActIndex(s, () => {
    const rows = csvRows(s, deals, attr), closed = (d: Deal) => d.jobStatus === 'closed';
    return { n: rows.length, has: { wait: rows.some(({ d }) => !closed(d) && !inTable(s, d, today)), closed: rows.some(({ d }) => closed(d)) } };
  });
}
/** The same line where the table is: the `n` jobs of the year its filters leave, of `total`. The file holds more than the
 *  table shows (`has`: those who are Waiting and the closed jobs, which stand in tabs of their own), and says so. */
export const tableExportSub = (n: number, total: number, has: { wait: boolean; closed: boolean }) => {
  const more = [has.wait ? ' Waiting ' : '', has.closed ? 'งานที่ปิดแล้ว' : ''].filter(Boolean).join('และ').trimEnd();
  return [n < total ? `${fmtN(n)} จาก ${fmtN(total)} รายการ ตามตัวกรอง` : `ทั้งปี ${fmtN(total)} รายการ`, more && 'รวม' + more].filter(Boolean).join(' | ');
};
/** And of the tab Waiting: `n` customers. */
export const waitExportSub = (n: number) => `${fmtN(n)} ราย ตามตัวกรองของแท็บนี้ | ของทุกปี`;

/**
 * The closing dialog's count, under its companies: "ปิดแล้วนับเป็น 1 งาน | ทำงานให้ N บริษัท" (`worked`: the
 * companies of the quotation once closed, lib/joint closedJoint), then what closing records: the payer's result
 * (`fill`) for the `filled` companies without one, or, while the payer has none, that the `waiting` companies
 * count once it is recorded (the payer's result saved after the closing reaches them, engine.setStep).
 */
export function jointCloseCount(o: { worked: number; fill: 'YES' | 'NO' | ''; filled: number; waiting: number; payer: string }): { count: string; more: string[] } {
  const word = o.fill === 'YES' ? 'ได้งาน' : 'ไม่ได้งาน';
  return {
    count: `ปิดแล้วนับเป็น 1 งาน | ทำงานให้ ${fmtN(o.worked)} บริษัท`,
    more: [
      o.fill && o.filled ? `บริษัทที่ยังไม่มีผลจะบันทึกเป็น “${word}” ตามผลของ ${o.payer}` : '',
      !o.fill && o.waiting ? `บริษัทที่ยังไม่มีผลจะนับเป็นบริษัทที่ทำงานให้เมื่อบันทึกผลของ ${o.payer}` : '',
      'ย้ายไปแท็บปิดงานเป็นกลุ่มเดียว เปิดกลับได้',
    ].filter(Boolean),
  };
}
