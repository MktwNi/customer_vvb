/**
 * The groups of the tracker's table by the customers' statuses (tabs/Sales.tsx; owner's pick "A กล่องสถานะ", 29 Dec 2569):
 * the หมวด with the customers who count in Forecast รวม, then ไม่ได้งาน, which stands apart. The customers who are Waiting are
 * not in the table: they have a tab of their own (lib/waitList.ts). A status picked in the boxes leaves its rows alone.
 * Pure (no engine, no DOM).
 */
import { ST_WORD, type CustSt } from './custStatus';
import { callDue, closeReady, custStatus, jointAttr, moneySum, payerDeal, withActIndex, workTally, type Deal, type SalesFilter, type SalesState } from './sales';
import { rowDeals, type JRow } from './joint';

export interface StGroup {
  /** its name among the folded groups (ui.slCollapsed): a หมวด's own, or '@lost' */
  key: string;
  /** the status it holds, null for a หมวด */
  st: 'lost' | null;
  name: string;
  rows: JRow[];
}
const LOST = '@lost';
/** The row whose status places it: a joint quotation stands where its payer's status puts it, whole. (Of one that is Waiting
 *  only the companies that withdrew are here: those are lost.) */
const gone = (s: SalesState, r: JRow, today: string) => ['lost', 'wait'].includes(custStatus(s, r.k === 'deal' ? r.d : r.g.head, today));

/** `jr`: the rows by หมวด (lib/joint jointRows) of the deals shown; `pick`: the status the boxes leave (the deals are its
 *  own already). */
export const statusGroups = (s: SalesState, jr: { secs: string[]; rows: Map<string, JRow[]> }, today: string, pick?: CustSt): StGroup[] => withActIndex(s, () => {
  // (a company that withdrew from a quotation still talked about is ไม่ได้งาน by itself: under that pick its quotation is there)
  const all = jr.secs.flatMap((x) => jr.rows.get(x)!), lost = new Set(all.filter((r) => pick === 'lost' || (!pick && gone(s, r, today))));
  const secs = jr.secs.map((x): StGroup => ({ key: x, st: null, name: x || 'ไม่ระบุหมวด', rows: jr.rows.get(x)!.filter((r) => !lost.has(r)) }));
  return [...secs.filter((g) => g.rows.length), ...(lost.size ? [{ key: LOST, st: 'lost' as const, name: ST_WORD.lost, rows: [...lost] }] : [])];
});

/** The key of the group an open job stands in when no status is picked; null for one that is not in the table (Waiting). */
export function groupKeyOf(s: SalesState, d: Deal, today: string): string | null {
  const p = payerDeal(s, d), own = custStatus(s, d, today);
  if (own === 'wait') return null;
  const st = custStatus(s, p, today);
  return st === 'lost' || st === 'wait' ? LOST : p.section;
}

/** The rows of ไม่ได้งาน shown before "แสดงทั้งหมด": a long list nobody works through. */
export const APART_SHOW = 8;
/** (one more than that is simply shown: a link in its place would be as tall) */
export const cutRows = (g: StGroup, all: boolean): JRow[] => (g.st && !all && g.rows.length > APART_SHOW + 1 ? g.rows.slice(0, APART_SHOW) : g.rows);

/** Is this job past the first rows of a group shown short? */
export function pastCut(g: StGroup, id: string): boolean {
  const holds = (r: JRow) => (r.k === 'deal' ? r.d.id === id : r.g.head.id === id || r.shown.some((d) => d.id === id));
  return g.rows.some(holds) && !cutRows(g, false).some(holds);
}

/** How many customers of a group are to be contacted now: over 14 days without a contact. */
export const groupLate = (s: SalesState, rows: JRow[], today: string): number => withActIndex(s, () => rowDeals(rows).filter((d) => callDue(s, d, today)).length);

/** Does the table count a joint quotation by the companies it shows? Under a filter that does (jointAttr), and while a status is
 *  picked: each of them has its own, as the boxes over the table count them (lib/sales statusSums). */
export const byCompany = (F: Partial<SalesFilter>) => jointAttr(F) || !!F.st;

/** What stands at a group's name: its customers (plain rows and joint quotations' members), how many of them are to be contacted
 *  now, its jobs ready to close (a joint quotation once: it closes as one), and its money in whole baht, as the boxes have it. */
export interface GroupSum { n: number; late: number; rd: number; fc: number; ac: number }
/** Of every group at once, by its key, of all its rows whether shown or not. Its money is of plain rows and joint quotations'
 *  payers, once, or with `parts` (byCompany) of the companies shown; `moneyOf`: another way to count it (the lens). */
export function groupSums(s: SalesState, groups: StGroup[], today: string, parts: boolean, moneyOf = (held: Deal[]) => moneySum(s, held, parts)): Map<string, GroupSum> {
  return withActIndex(s, () => new Map(groups.map((g) => {
    const list = rowDeals(g.rows), { fc, ac } = moneyOf([...g.rows.flatMap((r) => (r.k === 'band' && r.inList ? [r.g.head] : [])), ...list]);
    const rd = workTally(s, list.filter((d) => d.jobStatus === 'open' && closeReady(s, d, today))).jobs;
    return [g.key, { n: list.length, late: groupLate(s, g.rows, today), rd, fc: Math.round(fc), ac: Math.round(ac) }];
  })));
}
