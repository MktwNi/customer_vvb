/**
 * Who still owes, and how much (การเงินรวม › Cashflow, "ค้างรับรายลูกค้า"; owner, 29 Dec 2569: "บ. A ต้องจ่าย 100k แต่จ่ายมาแล้ว 50k
 * อีก 50k ค้างรับอยู่ แล้วมีวันที่บอกด้วย"): one row per won job with money to come, of any year, closed ones too. The money is
 * Cashflow's own lines (sales cashLines), so the rows add up to every year's ค้างรับ and what of ยังไม่กำหนดวันรับ is still to
 * come (that card also holds money received on a day nobody wrote down: cashRecon gotUndated). Pure, unit-tested, no DOM.
 */
import type { SelOpt } from '../components/Select';
import { fmtN } from './format';
import { ymTh } from './payCheck';
import { beOf, filterDeals, fmtMoney, holdPart, jointCashLines, moneyHolds, planOf, withActIndex, type CashLine, type Deal, type MoneyHold, type SalesFilter, type SalesState } from './sales';

export interface OwedRow {
  /** the job (a joint quotation: its header, the payer's) */
  deal: Deal;
  joint?: CashLine['joint'];
  /** to be paid in all: the plan's installments, without a plan the Forecast; received of it, in how many amounts (each
   *  receipt, and each one noted by hand), and the last day one came in ('' none, or no day known); still to come (`lines`
   *  added up); all the job still owes, more than that when it owes in another year or month too (inYear, dueIn) */
  total: number; got: number; gotN: number; lastGot: string; owed: number; owedAll: number;
  /** total − got − owedAll: more than 0 an installment was counted complete with less ("ถือว่ารับครบ"), less than 0 more came in
   *  than was planned */
  off: number;
  /** the Forecast when the plan adds up to something else, else null */
  forecast: number | null;
  /** each amount still to come: the first due first (so the longest late), those without a date last */
  lines: CashLine[];
}

const sat = (n: number) => Math.round(n * 100) / 100;
const sum = (ls: CashLine[]) => sat(ls.reduce((a, l) => a + l.amt, 0));
/** No date after every date. */
const byDate = (a: string, b: string) => (!a ? 1 : 0) - (!b ? 1 : 0) || a.localeCompare(b);
/** The first due first (the longest late), jobs with no due date last, the most money first. */
const bySoonest = (a: OwedRow, b: OwedRow) => byDate(a.lines[0].date, b.lines[0].date) || b.owed - a.owed || a.deal.client.localeCompare(b.deal.client, 'th');

/** The jobs a page's filter lets through, of every year: what a job owes may be due in any year, whichever the job is of.
 *  (The filter's own year and its money lens are left aside, as payCheck pageKeep does.) */
export function ofEveryYear(s: SalesState, f: SalesFilter, today: string): Deal[] {
  return [...new Set(Object.values(s.deals).map((d) => d.year))].flatMap((year) => filterDeals(s, { ...f, year, money: undefined }, today));
}

/** One row per job of `deals` with money still to come, in bySoonest's order; `attr`: a joint quotation as the part of its
 *  companies among them (sales jointAttr). */
export function owedRows(s: SalesState, deals: Deal[], today: string, attr = false): OwedRow[] {
  return withActIndex(s, () => rowsPass(s, deals, today, attr));
}
function rowsPass(s: SalesState, deals: Deal[], today: string, attr: boolean): OwedRow[] {
  const by = new Map<string, CashLine[]>();
  for (const l of jointCashLines(s, deals, today, attr)) {
    const ls = by.get(l.deal.id);
    if (ls) ls.push(l);
    else by.set(l.deal.id, [l]);
  }
  const rows: OwedRow[] = [];
  for (const h of moneyHolds(s, deals, attr)) {
    const all = by.get(h.d.id) || [], lines = all.filter((l) => l.kind === 'owed').sort((a, b) => byDate(a.date, b.date) || a.n - b.n);
    if (!lines.length) continue;
    const gots = all.filter((l) => l.kind === 'got'), got = sum(gots), owed = sum(lines);
    const m = whole(s, h, today, gots);
    // (a joint quotation's part: each amount is shared out on its own, so the total is what the row shows added up)
    const off = m.off < 0 ? -holdPart(s, h, -m.off) : holdPart(s, h, m.off);
    rows.push({
      deal: h.d, joint: lines[0].joint, total: sat(got + owed + off), got, gotN: m.days.length, lastGot: m.days.sort().pop() || '', owed, owedAll: owed, off,
      forecast: m.forecast == null ? null : holdPart(s, h, m.forecast), lines,
    });
  }
  return rows.sort(bySoonest);
}
/** A job's plan against what came in and what is left (see OwedRow.off), its Forecast when the plan differs from it, and the
 *  day of each amount received (`gots`: its lines of money received, which say it all without a plan). */
function whole(s: SalesState, h: MoneyHold, today: string, gots: CashLine[]): { off: number; forecast: number | null; days: string[] } {
  const plan = planOf(s, h.d, today);
  if (!plan) return { off: 0, forecast: null, days: gots.map((l) => l.date) };
  const fc = plan.base;
  return {
    off: sat(plan.total - plan.got - plan.left),
    forecast: fc != null && Math.abs(fc - plan.total) >= 0.005 ? fc : null,
    // (an installment has one day in Cashflow, its receipt's; money noted by hand on top of a receipt has its own)
    days: plan.lines.filter((l) => l.got > 0).flatMap((l) => [...l.docs.map(() => l.rcvDate), ...(l.hand ? [l.line.rcv] : [])]),
  };
}

/** The rows added up: `late` past its due date, `undated` with none, `closed` on jobs that are closed. */
export interface OwedSum { jobs: number; total: number; got: number; owed: number; owedAll: number; late: number; undated: number; closed: number }
export function owedSum(rows: OwedRow[]): OwedSum {
  const add = (f: (r: OwedRow) => number) => sat(rows.reduce((a, r) => a + f(r), 0));
  return {
    jobs: rows.length, total: add((r) => r.total), got: add((r) => r.got), owed: add((r) => r.owed), owedAll: add((r) => r.owedAll),
    late: add((r) => sum(r.lines.filter((l) => l.status === 'late'))), undated: add((r) => sum(r.lines.filter((l) => !l.date))),
    closed: add((r) => (r.deal.jobStatus === 'closed' ? r.owed : 0)),
  };
}

// ------------------------------------------------------------------ one year of it, one month of it

/** Each job with the amounts `keep` holds alone, `owed` their sum; a job with none of them has no row. */
const only = (rows: OwedRow[], keep: (l: CashLine) => boolean): OwedRow[] =>
  rows.map((r) => ({ ...r, lines: r.lines.filter(keep) })).filter((r) => r.lines.length).map((r) => ({ ...r, owed: sum(r.lines) })).sort(bySoonest);

/** The year an amount still to come is in: the one it is due in; without a due date the one of its job, as the cards count
 *  ค้างรับในปีนี้ and ยังไม่กำหนดวันรับ. */
const yearOf = (l: CashLine) => beOf(l.date) || l.dealYear;

/** The rows with what is in one year alone, the year picked over the page (owner, 29 Dec 2569: "เลือกปี 2572 แต่ข้อมูลยังเป็น 2570"). */
export const inYear = (rows: OwedRow[], be: string) => only(rows, (l) => yearOf(l) === be);

/** What the rows of that year leave out, so that none of it is lost from sight: how much is still to come in each other year,
 *  the first first, and how much of that is late or has no due date. */
export function otherYears(rows: OwedRow[], be: string): { years: { year: string; amt: number }[]; late: number; undated: number } {
  const rest = only(rows, (l) => yearOf(l) !== be), K = owedSum(rest);
  const years = [...new Set(rest.flatMap((r) => r.lines.map(yearOf)))].sort();
  return { years: years.map((year) => ({ year, amt: owedSum(inYear(rest, year)).owed })), late: K.late, undated: K.undated };
}

/** The month of an amount still to come ("2027-02"), UNSET without a due date. */
export const UNSET = '-';
const dueYm = (l: CashLine) => l.date.slice(0, 7) || UNSET;
const byMonth = (a: string, b: string) => byDate(a === UNSET ? '' : a, b === UNSET ? '' : b);

/** The rows with what is due in one month alone ('' = as they are): each job with that month's amounts, `owed` their sum. */
export const dueIn = (rows: OwedRow[], m: string): OwedRow[] => (m ? only(rows, (l) => dueYm(l) === m) : rows);

/** The months with money to come, the first first, what has no due date last: how much, of how many jobs. */
export function dueMonths(rows: OwedRow[]): { m: string; amt: number; jobs: number }[] {
  return [...new Set(rows.flatMap((r) => r.lines.map(dueYm)))].sort(byMonth).map((m) => {
    const K = owedSum(dueIn(rows, m));
    return { m, amt: K.owed, jobs: K.jobs };
  });
}

/** A month in the words of the page: "กุมภาพันธ์ 2570", "ยังไม่กำหนดวันรับ". */
export const dueWord = (m: string) => (m === UNSET ? 'ยังไม่กำหนดวันรับ' : ymTh(m));

/** What "เดือนที่ครบกำหนด" offers over the rows of a year: all of it, then each month with money to come, how much and of how
 *  many jobs; the one picked stays among them after its money has come in. With no due date among them, when the months will be there. */
export function dueOpts(rows: OwedRow[], picked: string, be: string): SelOpt[] {
  const K = owedSum(rows), ms = dueMonths(rows), dated = ms.some((x) => x.m !== UNSET);
  if (picked && !ms.some((x) => x.m === picked)) ms.push({ m: picked, amt: 0, jobs: 0 });
  const opt = (v: string, label: string, amt: number, jobs: number): SelOpt => ({ v, label, sub: jobs ? `${fmtN(jobs)} งาน` : 'ไม่มียอดค้างรับ', n: `${fmtMoney(amt) || '0'} บาท` });
  return [
    opt('', `ทั้งปี ${be}`, K.owed, K.jobs),
    ...ms.sort((a, b) => byMonth(a.m, b.m)).map((x) => opt(x.m, dueWord(x.m), x.amt, x.jobs)),
    ...(dated ? [] : [{ v: 'none', label: 'ยังไม่มีเดือนที่มียอดค้างรับ', sub: 'เดือนขึ้นที่นี่เมื่อใส่วันครบกำหนดแล้ว', disabled: true }]),
  ];
}
