/**
 * Who still owes, and how much (การเงินรวม › Cashflow, "ค้างรับรายลูกค้า"; owner, 29 Dec 2569: "บ. A ต้องจ่าย 100k แต่จ่ายมาแล้ว 50k
 * อีก 50k ค้างรับอยู่ แล้วมีวันที่บอกด้วย"): one row per won job with money to come, of any year, closed ones too. The money is
 * Cashflow's own lines (sales cashLines), so the rows add up to what its cards call ค้างรับ and ยังไม่กำหนดวันรับ over every
 * year. Pure, unit-tested, no DOM.
 */
import { dealMoney, filterDeals, holdPart, jointCashLines, moneyHolds, planOf, type CashLine, type Deal, type MoneyHold, type SalesFilter, type SalesState } from './sales';

export interface OwedRow {
  /** the job (a joint quotation: its header, the payer's) */
  deal: Deal;
  joint?: CashLine['joint'];
  /** to be paid in all: the plan's installments, without a plan the Forecast; received of it, in how many amounts, and the
   *  last day one came in ('' none, or no day known); still to come */
  total: number; got: number; gotN: number; lastGot: string; owed: number;
  /** total − got − owed: more than 0 an installment was counted complete with less ("ถือว่ารับครบ"), less than 0 more came in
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

/** The jobs a page's filter lets through, of every year: a job is owed on until it is paid, whichever year the page shows.
 *  (The filter's own year and its money lens are left aside, as payCheck pageKeep does.) */
export function ofEveryYear(s: SalesState, f: SalesFilter, today: string): Deal[] {
  return [...new Set(Object.values(s.deals).map((d) => d.year))].flatMap((year) => filterDeals(s, { ...f, year, money: undefined }, today));
}

/** One row per job of `deals` with money still to come; `attr`: a joint quotation as the part of its companies among them
 *  (sales jointAttr). The first due first (the longest late), jobs with no due date last, the most money first. */
export function owedRows(s: SalesState, deals: Deal[], today: string, attr = false): OwedRow[] {
  const by = new Map<string, CashLine[]>();
  for (const l of jointCashLines(s, deals, today, attr)) by.set(l.deal.id, [...(by.get(l.deal.id) || []), l]);
  const rows: OwedRow[] = [];
  for (const h of moneyHolds(s, deals, attr)) {
    const all = by.get(h.d.id) || [], lines = all.filter((l) => l.kind === 'owed').sort((a, b) => byDate(a.date, b.date) || a.n - b.n);
    if (!lines.length) continue;
    const gots = all.filter((l) => l.kind === 'got'), got = sum(gots), owed = sum(lines);
    const m = whole(s, h, today);
    // (a joint quotation's part: each amount is shared out on its own, so the total is what the row shows added up)
    const off = m.off < 0 ? -holdPart(s, h, -m.off) : holdPart(s, h, m.off);
    rows.push({
      deal: h.d, joint: lines[0].joint, total: sat(got + owed + off), got, gotN: gots.length, lastGot: gots.map((l) => l.date).sort().pop() || '', owed, off,
      forecast: m.forecast == null ? null : holdPart(s, h, m.forecast), lines,
    });
  }
  return rows.sort((a, b) => byDate(a.lines[0].date, b.lines[0].date) || b.owed - a.owed || a.deal.client.localeCompare(b.deal.client, 'th'));
}
/** A job's plan against what came in and what is left (see OwedRow.off), and its Forecast when the plan differs from it. */
function whole(s: SalesState, h: MoneyHold, today: string): { off: number; forecast: number | null } {
  const plan = planOf(s, h.d, today);
  if (!plan) return { off: 0, forecast: null };
  const fc = dealMoney(s, h.d).forecast;
  return { off: sat(plan.total - plan.got - plan.left), forecast: fc != null && Math.abs(fc - plan.total) >= 0.005 ? fc : null };
}

/** The rows added up: `late` past its due date, `undated` with none, `closed` on jobs that are closed. */
export interface OwedSum { jobs: number; total: number; got: number; owed: number; late: number; undated: number; closed: number }
export function owedSum(rows: OwedRow[]): OwedSum {
  const add = (f: (r: OwedRow) => number) => sat(rows.reduce((a, r) => a + f(r), 0));
  return {
    jobs: rows.length, total: add((r) => r.total), got: add((r) => r.got), owed: add((r) => r.owed),
    late: add((r) => sum(r.lines.filter((l) => l.status === 'late'))), undated: add((r) => sum(r.lines.filter((l) => !l.date))),
    closed: add((r) => (r.deal.jobStatus === 'closed' ? r.owed : 0)),
  };
}
