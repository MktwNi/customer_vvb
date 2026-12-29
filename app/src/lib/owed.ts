/**
 * Who still owes, and how much (การเงินรวม › Cashflow, "ค้างรับรายลูกค้า"; owner, 29 Dec 2569: "บ. A ต้องจ่าย 100k แต่จ่ายมาแล้ว 50k
 * อีก 50k ค้างรับอยู่ แล้วมีวันที่บอกด้วย"): one row per won job with money to come, of any year, closed ones too. The money is
 * Cashflow's own lines (sales cashLines), so the rows add up to every year's แผนรับเงิน and ยังไม่กำหนดวันรับ. Pure, unit-tested, no
 * DOM.
 */
import type { SelOpt } from '../components/Select';
import { fmtN } from './format';
import { ymTh } from './payCheck';
import { ST_ASKED } from './custStatus';
import { beOf, custStatus, filterDeals, holdJoint, holdPart, jointCashLines, moneyHolds, planOf, wholeBaht, withActIndex, type CashLine, type Deal, type MoneyHold, type SalesFilter, type SalesState } from './sales';

/** A job with money to come. */
export interface DueRow {
  /** the job (a joint quotation: its header, the payer's) */
  deal: Deal;
  joint?: CashLine['joint'];
  /** its `lines` added up */
  owed: number;
  /** each amount still to come: the first due first (so the longest late), those without a date last */
  lines: CashLine[];
}
/** One of a job whose customer has not answered yet: `rel` days after the answer when that is all its plan says of the day. */
export type AskedLine = CashLine & { rel: number | null };
export interface AskedRow extends DueRow { lines: AskedLine[] }
export interface OwedRow extends DueRow {
  /** to be paid in all: the plan's installments, without a plan the Forecast; received of it; all the job still owes, more than
   *  `owed` when it owes in another year or month too (inYear, dueIn) */
  total: number; got: number; owedAll: number;
  /** total − got − owedAll: more than 0 an installment was counted complete with less ("ถือว่ารับครบ"), less than 0 more came in
   *  than was planned */
  off: number;
  /** the Forecast when the plan adds up to something else, else null */
  forecast: number | null;
  /** every amount of the job, of any year, what came in too: its installments in their order, of one part paid what came in
   *  before what is left; without a plan as it came in, then the rest */
  all: CashLine[];
}

const sat = (n: number) => Math.round(n * 100) / 100;
const sum = (ls: CashLine[]) => sat(ls.reduce((a, l) => a + l.amt, 0));
/** No date after every date. */
const byDate = (a: string, b: string) => (!a ? 1 : 0) - (!b ? 1 : 0) || a.localeCompare(b);
/** As the plan has them (OwedRow.all). */
const byPlan = (a: CashLine, b: CashLine) => a.n - b.n || (a.kind === 'got' ? 0 : 1) - (b.kind === 'got' ? 0 : 1) || byDate(a.date, b.date);
/** The first due first (the longest late), jobs with no due date last, the most money first. */
const bySoonest = (a: DueRow, b: DueRow) => byDate(a.lines[0].date, b.lines[0].date) || b.owed - a.owed || a.deal.client.localeCompare(b.deal.client, 'th');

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
    const got = sum(all.filter((l) => l.kind === 'got')), owed = sum(lines), m = whole(s, h, today);
    // (a joint quotation's part: each amount is shared out on its own, so the total is what the row shows added up)
    const off = m.off < 0 ? -holdPart(s, h, -m.off) : holdPart(s, h, m.off);
    rows.push({
      deal: h.d, joint: lines[0].joint, total: sat(got + owed + off), got, owed, owedAll: owed, off,
      forecast: m.forecast == null ? null : holdPart(s, h, m.forecast), lines, all: [...all].sort(byPlan),
    });
  }
  return rows.sort(bySoonest);
}
/** A job's plan against what came in and what is left (see OwedRow.off), and its Forecast when the plan differs from it. */
function whole(s: SalesState, h: MoneyHold, today: string): { off: number; forecast: number | null } {
  const plan = planOf(s, h.d, today);
  if (!plan) return { off: 0, forecast: null };
  const fc = plan.base;
  return { off: sat(plan.total - plan.got - plan.left), forecast: fc != null && Math.abs(fc - plan.total) >= 0.005 ? fc : null };
}

/** Beside who owes, and no part of it: the jobs whose customer has not answered yet that already have a plan of payments, with
 *  what of it has not come in (owner, 29 Dec 2569, asked if that is ค้างรับ: yes to "ไม่นับ แต่แสดงเป็นอีกยอดแยกกัน"). One row per job;
 *  `deals` and `attr` as owedRows has them. */
export function askedRows(s: SalesState, deals: Deal[], today: string, attr = false): AskedRow[] {
  return withActIndex(s, () =>
    moneyHolds(s, deals, attr).flatMap((h) => {
      const d = h.d, plan = planOf(s, d, today); // (first, for most customers have none, and their status takes longer to tell)
      if (!plan || !ST_ASKED.includes(custStatus(s, d, today))) return [];
      // (an installment of a job not won yet is a draft, with nothing left on it: all of it is still to come)
      const joint = holdJoint(s, h), lines = plan.lines.map((l): AskedLine => ({
        id: `${d.id}/${l.stage}/asked`, deal: d, dealYear: d.year, joint, stage: l.stage, code: l.code, n: l.n, of: plan.n, amt: holdPart(s, h, l.status === 'draft' ? l.amt : l.left),
        kind: 'owed', date: l.due, due: l.due, rcv: '', status: 'wait', lateDays: 0, src: 'plan', doc: null, rel: l.due ? null : l.line.rel,
      })).filter((l) => l.amt > 0).sort((a, b) => byDate(a.date, b.date) || a.n - b.n);
      return lines.length ? [{ deal: d, joint, owed: sum(lines), lines }] : [];
    }).sort(bySoonest));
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

/** What is late on closed jobs among `lines`, by job, the most money first: the Sales Tracker's table does not list them
 *  (tabs/SalesOwed.tsx). */
export function lateClosed(lines: CashLine[]): { deal: Deal; amt: number }[] {
  const by = new Map<string, { deal: Deal; amt: number }>();
  for (const l of lines) {
    if (l.kind !== 'owed' || l.status !== 'late' || l.deal.jobStatus === 'open') continue;
    const r = by.get(l.deal.id);
    if (r) r.amt += l.amt;
    else by.set(l.deal.id, { deal: l.deal, amt: l.amt });
  }
  return [...by.values()].sort((a, b) => b.amt - a.amt || a.deal.client.localeCompare(b.deal.client, 'th'));
}

// ------------------------------------------------------------------ one year of it, one month of it, one kind of it

/** Each job with the amounts `keep` holds alone, `owed` their sum; a job with none of them has no row. */
const only = <R extends DueRow>(rows: R[], keep: (l: CashLine) => boolean): R[] =>
  rows.map((r) => ({ ...r, lines: r.lines.filter(keep) })).filter((r) => r.lines.length).map((r) => ({ ...r, owed: sum(r.lines) })).sort(bySoonest);

/** The year an amount still to come is in: the one it is due in; without a due date the one of its job, as the cards count
 *  แผนรับเงิน and ยังไม่กำหนดวันรับ. */
export const yearOf = (l: CashLine) => beOf(l.date) || l.dealYear;

/** The rows with what is in one year alone, the year picked over the page (owner, 29 Dec 2569: "เลือกปี 2572 แต่ข้อมูลยังเป็น 2570"). */
export const inYear = <R extends DueRow>(rows: R[], be: string) => only(rows, (l) => yearOf(l) === be);

/** The years the rows have an amount in, the first first. */
export const yearsIn = (rows: DueRow[]): string[] => [...new Set(rows.flatMap((r) => r.lines.map(yearOf)))].sort();

/** What the rows of that year leave out, so that none of it is lost from sight: each other year with money still to come, the
 *  first first, its rows added up. */
export const otherYears = (rows: OwedRow[], be: string): (OwedSum & { year: string })[] =>
  yearsIn(rows).filter((y) => y !== be).map((year) => ({ year, ...owedSum(inYear(rows, year)) }));

/** The month an amount still to come is due in ("2027-02"), '' without a due date. */
const dueYm = (l: CashLine) => l.date.slice(0, 7);

/** The rows with what is due in one month alone ('' = as they are): each job with that month's amounts, `owed` their sum. */
export const dueIn = (rows: OwedRow[], m: string): OwedRow[] => (m ? only(rows, (l) => dueYm(l) === m) : rows);

/** An amount still to come is late, not due yet (one due today too), or has no due date: the tabs of the panel. */
export type OwedKind = 'late' | 'wait' | 'undated';
export const kindOf = (l: CashLine): OwedKind => (!l.date ? 'undated' : l.status === 'late' ? 'late' : 'wait');

/** The rows with the money of one kind alone ('' = as they are): each job with those amounts, `owed` their sum. */
export const ofKind = (rows: OwedRow[], k: OwedKind | ''): OwedRow[] => (k ? only(rows, (l) => kindOf(l) === k) : rows);

/** The months with money to come, the first first: how much, of how many jobs. */
export const dueMonths = (rows: OwedRow[]): { m: string; amt: number; jobs: number }[] =>
  [...new Set(rows.flatMap((r) => r.lines.map(dueYm)))].filter(Boolean).sort().map((m) => {
    const K = owedSum(dueIn(rows, m));
    return { m, amt: K.owed, jobs: K.jobs };
  });

/** What "เดือนที่ครบกำหนด" offers over the rows of a year: all of it, then each month with money to come, how much and of how
 *  many jobs; the one picked stays among them after its money has come in. With no due date among them, when the months will
 *  be there. (What has no due date is a kind of its own: ofKind.) */
export function dueOpts(rows: OwedRow[], picked: string, be: string): SelOpt[] {
  const K = owedSum(rows), ms = dueMonths(rows), dated = ms.length > 0;
  if (picked && !ms.some((x) => x.m === picked)) ms.push({ m: picked, amt: 0, jobs: 0 });
  const opt = (v: string, label: string, amt: number, jobs: number): SelOpt => ({ v, label, sub: jobs ? `${fmtN(jobs)} งาน` : 'ไม่มียอดค้างรับ', n: `${wholeBaht(amt)} บาท` });
  return [
    opt('', `ทั้งปี ${be}`, K.owed, K.jobs),
    ...ms.sort((a, b) => a.m.localeCompare(b.m)).map((x) => opt(x.m, ymTh(x.m), x.amt, x.jobs)),
    ...(dated ? [] : [{ v: 'none', label: 'ยังไม่มีเดือนที่มียอดค้างรับ', sub: 'เดือนขึ้นที่นี่เมื่อใส่วันครบกำหนดแล้ว', disabled: true }]),
  ];
}
