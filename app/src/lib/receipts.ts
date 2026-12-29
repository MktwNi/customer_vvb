/**
 * The payments of one installment, each on the day it came in. A customer who pays an installment twice on two days has paid
 * money of both days (owner, 29 Dec 2569: "แยกตามวันรับ"): a month's sum is then what really came in that month. A payment is
 * a document counted at the installment, or an amount recorded by hand ("รับเงินแล้ว").
 */
import { dmTh, localDay } from './format';
import type { DealDoc, DealStep, LineView, PayLine } from './sales';

/** One payment. `id`: the document's, or HAND for the amount recorded by hand. */
export interface Receipt { id: string; d: string; amt: number; doc: DealDoc | null }
export const HAND = 'h';
/** What "รับเงินแล้ว" writes at an empty PAY step begins so (sales.ts paidNote). */
export const HAND_NOTE = 'รับชำระแล้ว ';

const r2 = (n: number) => Math.round(n * 100) / 100;
const near = (a: number, b: number) => Math.abs(a - b) < 0.005;

/** Whether the money recorded by hand counts beside the documents: with none there, or kept on top of them (PayLine.add). */
const handCounts = (l: PayLine | null, docs: DealDoc[]) => !!l?.rcv && (!docs.length || l.add);

/**
 * The document whose day the step's date is, of several payments at one PAY step: the one that filled the step in
 * (DealDoc.auto). With none, the first attached, whose day the step's date was before the others came; but not where that date
 * is the day of money recorded by hand beside it. Where documents took the place of the money recorded by hand, the one of its
 * amount.
 */
function dated(docs: DealDoc[], st: DealStep, stage: string, l: PayLine | null): DealDoc | null {
  const filled = docs.find((x) => x.auto?.stage === stage);
  if (filled || !l?.rcv) return filled || docs[0] || null;
  if (handCounts(l, docs)) return st.n.startsWith(HAND_NOTE) || st.d === l.rcv ? null : docs[0] || null;
  return docs.find((x) => near(x.amount || 0, l.got ?? l.amt ?? 0)) || docs[0] || null;
}

/**
 * The day the money of a document counted at a PAY step came in (`docs`: all counted there, oldest first; `l`: its
 * installment, null without a plan). The only payment there counts on the step's date, which a person may have put right, else
 * on the document's own. Of several each has its own day: the step's date is that of one of them (dated), the others count on
 * the day printed on them, or the day they were attached while the printed one is still to come.
 */
export function docDay(x: DealDoc, docs: DealDoc[], st: DealStep, stage: string, l: PayLine | null, today: string): string {
  const step = st.d && st.d <= today ? st.d : '', paid = docs.filter((z) => z.amount), came = localDay(x.at);
  // (one only previewed, sales.ts withDoc, is attached today)
  const at = came > today ? today : came;
  if (paid.length + (handCounts(l, docs) && (l!.got ?? l!.amt) ? 1 : 0) < 2) return step || x.docDate || at;
  if (step && x === dated(paid, st, stage, l)) return step;
  return x.docDate && x.docDate <= today ? x.docDate : at;
}

/** The payments at a PAY step, soonest first. */
export function receiptsOf(l: PayLine | null, docs: DealDoc[], st: DealStep, stage: string, today: string): Receipt[] {
  const by: Receipt[] = handCounts(l, docs) ? [{ id: HAND, d: l!.rcv, amt: l!.got ?? l!.amt ?? 0, doc: null }] : [];
  return [...by, ...docs.map((x) => ({ id: x.id, d: docDay(x, docs, st, stage, l, today), amt: x.amount || 0, doc: x }))]
    .filter((x) => x.amt)
    .sort((a, b) => (a.d ? 0 : 1) - (b.d ? 0 : 1) || a.d.localeCompare(b.d));
}

/** Payments by day, soonest first; the days add up to `got` to the satang. `doc`: the latest document of the day. */
export interface DayPaid { d: string; amt: number; doc: DealDoc | null; of: Receipt[] }
export function byDay(rs: Receipt[], got = rs.reduce((a, x) => a + x.amt, 0)): DayPaid[] {
  const out: DayPaid[] = [];
  for (const r of rs) {
    const at = out.find((x) => x.d === r.d) || out[out.push({ d: r.d, amt: 0, doc: null, of: [] }) - 1];
    at.amt = r2(at.amt + r.amt);
    at.doc = r.doc || at.doc;
    at.of.push(r);
  }
  const last = out[out.length - 1];
  if (last) last.amt = r2(got - out.slice(0, -1).reduce((a, x) => a + x.amt, 0));
  return out;
}

/** When an installment's money came in, in words after "รับ": "19 ต.ค."; on two days "5 ต.ค. และ 19 ต.ค."; on more "3 ครั้ง
 *  ล่าสุด 19 ต.ค."; '' with no day known. `say`: one day in words. */
export function rcvWords(l: Pick<LineView, 'receipts' | 'rcvDate'>, say: (iso: string) => string): string {
  const days = [...new Set(l.receipts.map((x) => x.d).filter(Boolean))], [a, b] = days;
  if (days.length < 2) return a || l.rcvDate ? say(a || l.rcvDate) : '';
  if (days.length > 2) return `${l.receipts.length} ครั้ง ล่าสุด ${say(days[days.length - 1])}`;
  return `${a.slice(0, 4) === b.slice(0, 4) ? dmTh(a) : say(a)} และ ${say(b)}`;
}
