/**
 * The groups of the tracker's table by the customers' statuses (tabs/Sales.tsx; owner's pick "A กล่องสถานะ", 29 Dec 2569):
 * the หมวด with the customers who count in Forecast รวม, then the two statuses that stand apart, Waiting (the ones to
 * contact first) and ไม่ได้งาน. A status picked in the boxes leaves its rows alone. Pure (no engine, no DOM).
 */
import { ST_APART, ST_WORD, type CustSt } from './custStatus';
import { callDue, custStatus, payerDeal, waitOf, withActIndex, type Deal, type SalesState } from './sales';
import { rowDeals, type JRow } from './joint';

export interface StGroup {
  /** its name among the folded groups (ui.slCollapsed): a หมวด's own, '@wait' or '@lost' */
  key: string;
  /** the status it holds, null for a หมวด */
  st: 'wait' | 'lost' | null;
  name: string;
  rows: JRow[];
}
const keyOf = (st: 'wait' | 'lost') => '@' + st;
/** The row whose status places it: a joint quotation stands where its payer's status puts it, whole. */
const main = (r: JRow) => (r.k === 'deal' ? r.d : r.g.head);

/** The order of Waiting: whose day has come first, the longest past on top; then by the day; then those without one. */
function byDay(s: SalesState, rows: JRow[], today: string): JRow[] {
  const at = (r: JRow) => {
    const w = waitOf(s, main(r), today);
    return w?.state === 'due' ? '0' + w.day : w?.state === 'ahead' ? '1' + w.day : '2';
  };
  return rows.map((r) => ({ r, k: at(r) })).sort((a, b) => a.k.localeCompare(b.k)).map((x) => x.r);
}

/** `jr`: the rows by หมวด (lib/joint jointRows) of the deals shown; `pick`: the status the boxes leave (the deals are its
 *  own already). */
export const statusGroups = (s: SalesState, jr: { secs: string[]; rows: Map<string, JRow[]> }, today: string, pick?: CustSt): StGroup[] => withActIndex(s, () => groupsOf(s, jr, today, pick));
function groupsOf(s: SalesState, jr: { secs: string[]; rows: Map<string, JRow[]> }, today: string, pick?: CustSt): StGroup[] {
  const all = jr.secs.flatMap((x) => jr.rows.get(x)!), st = new Map(all.map((r) => [r, custStatus(s, main(r), today)]));
  const apart = (k: 'wait' | 'lost', rows: JRow[]): StGroup[] => (rows.length ? [{ key: keyOf(k), st: k, name: ST_WORD[k], rows: k === 'wait' ? byDay(s, rows, today) : rows }] : []);
  // (a company that withdrew from a quotation still talked about is ไม่ได้งาน by itself: under that pick its quotation is there)
  if (pick === 'wait' || pick === 'lost') return apart(pick, all);
  const secs = jr.secs.map((x): StGroup => ({ key: x, st: null, name: x || 'ไม่ระบุหมวด', rows: jr.rows.get(x)!.filter((r) => pick || !ST_APART.includes(st.get(r)!)) }));
  return [...secs.filter((g) => g.rows.length), ...(pick ? [] : [...apart('wait', all.filter((r) => st.get(r) === 'wait')), ...apart('lost', all.filter((r) => st.get(r) === 'lost'))])];
}

/** The key of the group an open job stands in when no status is picked. */
export function groupKeyOf(s: SalesState, d: Deal, today: string): string {
  const p = payerDeal(s, d), st = custStatus(s, p, today);
  return st === 'wait' || st === 'lost' ? keyOf(st) : p.section;
}

/** The rows of a group that stands apart shown before "แสดงทั้งหมด": Waiting and ไม่ได้งาน are long lists that wait. */
export const APART_SHOW = 8;
/** (one more than that is simply shown: a link in its place would be as tall) */
export const cutRows = (g: StGroup, all: boolean): JRow[] => (g.st && !all && g.rows.length > APART_SHOW + 1 ? g.rows.slice(0, APART_SHOW) : g.rows);

/** Is this job past the first rows of a group shown short? */
export function pastCut(g: StGroup, id: string): boolean {
  const holds = (r: JRow) => (r.k === 'deal' ? r.d.id === id : r.g.head.id === id || r.shown.some((d) => d.id === id));
  return g.rows.some(holds) && !cutRows(g, false).some(holds);
}

/** What a group's head says is to be done, in customers: contact now (`late`: over 14 days without a contact; `day`: the day
 *  a Waiting customer was put off to has come), and Waiting without a day to come (`noDay`). */
export function groupCalls(s: SalesState, rows: JRow[], today: string): { late: number; day: number; noDay: number } {
  const n = { late: 0, day: 0, noDay: 0 };
  withActIndex(s, () => rowDeals(rows).forEach((d) => {
    const c = callDue(s, d, today), w = waitOf(s, d, today);
    if (c) n[c.why]++;
    if (w && (w.state === 'none' || w.state === 'used')) n.noDay++;
  }));
  return n;
}
