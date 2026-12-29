/**
 * The payments of one installment, each on the day it came in. A customer who pays an installment twice on two days has paid
 * money of both days (owner, 29 Dec 2569: "แยกตามวันรับ"): a month's sum is then what really came in that month. A payment is
 * a document counted at the installment, or an amount recorded by hand ("รับเงินแล้ว").
 */
import { daysBetween, dmTh, localDay } from './format';
import type { DealDoc, DealStep, HandPart, LineView, PayHow, PayLine } from './sales';
import type { ListEdit } from './teamSync';

/** One payment. `id`: the document's, or for money recorded by hand the amount's (HandPart.id), also when its receipt (`doc`)
 *  has been attached since. */
export interface Receipt { id: string; d: string; amt: number; doc: DealDoc | null }
/** The first amount recorded by hand at an installment. */
export const HAND = 'h';
/** In place of an amount's id: one more, beside those there (engine markPaid). */
export const MORE = '+';
/** What "รับเงินแล้ว" writes at an empty PAY step begins so (sales.ts paidNote). */
export const HAND_NOTE = 'รับชำระแล้ว ';

const r2 = (n: number) => Math.round(n * 100) / 100;
const near = (a: number, b: number) => Math.abs(a - b) < 0.005;

const sum = (xs: { amt: number }[]) => r2(xs.reduce((a, x) => a + x.amt, 0));
const soonest = (a: { d: string }, b: { d: string }) => a.d.localeCompare(b.d);

/**
 * The amounts recorded by hand at an installment: one by one where the line has them so (PayLine.parts), else the one the line
 * says itself; [] with none. A list that no longer goes with the line is not read: a build that does not know it has written
 * another day or amount since.
 */
export function handParts(l: PayLine | null): HandPart[] {
  if (!l?.rcv) return [];
  const ps = [...(l.parts || [])].sort(soonest), open = sum(ps.filter((x) => !x.doc));
  // (what has a receipt is in `got` or not, as that document counted when the line was written)
  if (ps.length && ps[ps.length - 1].d === l.rcv && l.got != null && l.got > open - 0.005 && l.got < sum(ps) + 0.005) return ps;
  return [{ id: HAND, d: l.rcv, amt: l.got ?? l.amt ?? 0, how: l.how, at: l.at, by: l.by }];
}

/** Whether money recorded by hand counts beside the documents: with none there, or kept on top of them (PayLine.add). */
const handCounts = (l: PayLine | null, docs: DealDoc[]) => !!l?.rcv && (!docs.length || l.add);
/** The amounts by hand that count as such: not one whose receipt is among the documents counted there. */
export const openParts = (l: PayLine | null, docs: DealDoc[]): HandPart[] => (handCounts(l, docs) ? handParts(l).filter((x) => !docs.some((z) => z.id === x.doc)) : []);

/**
 * The document whose day the step's date is, of several payments at one PAY step: the one that filled the step in
 * (DealDoc.auto; of two that meant to, the one whose note stands there). With none, the first attached, whose day the step's
 * date was before the others came; but not where that date is the day of money recorded by hand beside it. Where documents took
 * the place of the money recorded by hand, the one of its amount.
 */
function dated(docs: DealDoc[], st: DealStep, stage: string, l: PayLine | null): DealDoc | null {
  const auto = docs.filter((x) => x.auto?.stage === stage), filled = auto.find((x) => x.auto!.n === st.n) || auto[0];
  if (filled || !l?.rcv) return filled || docs[0] || null;
  const ps = handParts(l), free = docs.filter((x) => !ps.some((z) => z.doc === x.id));
  if (handCounts(l, docs)) return st.n.startsWith(HAND_NOTE) || ps.some((x) => x.d === st.d) ? null : free[0] || null;
  return free.find((x) => near(x.amount || 0, l.got ?? l.amt ?? 0)) || free[0] || null;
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
  if (paid.length + openParts(l, docs).filter((z) => z.amt).length < 2) return step || x.docDate || at;
  if (step && x === dated(paid, st, stage, l)) return step;
  return x.docDate && x.docDate <= today ? x.docDate : at;
}

/** A document that is the receipt of money recorded by hand (`ps`, soonest first): its amount on the days recorded, each as far
 *  as it goes, the last taking what is over. */
function shared(x: DealDoc, ps: HandPart[]): Receipt[] {
  let left = x.amount || 0;
  return ps.map((p, i) => {
    const amt = i < ps.length - 1 ? Math.min(p.amt, left) : left;
    left = r2(left - amt);
    return { id: p.id, d: p.d, amt, doc: x };
  });
}

/** The payments at a PAY step, soonest first. */
export function receiptsOf(l: PayLine | null, docs: DealDoc[], st: DealStep, stage: string, today: string): Receipt[] {
  const ps = handParts(l), by: Receipt[] = openParts(l, docs).map((x) => ({ id: x.id, d: x.d, amt: x.amt, doc: null }));
  const from = docs.flatMap((x) => {
    const own = ps.filter((z) => z.doc === x.id);
    return own.length ? shared(x, own) : [{ id: x.id, d: docDay(x, docs, st, stage, l, today), amt: x.amount || 0, doc: x }];
  });
  return [...by, ...from].filter((x) => x.amt).sort((a, b) => (a.d ? 0 : 1) - (b.d ? 0 : 1) || soonest(a, b));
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

/** The days of payments in words (`all`: soonest first): "19 ต.ค."; two "5 ต.ค. และ 19 ต.ค."; more "ล่าสุด 19 ต.ค."; '' with none.
 *  `say`: one day in words. */
export function daysWords(all: string[], say: (iso: string) => string): string {
  const days = [...new Set(all.filter(Boolean))], [a, b] = days;
  if (days.length > 2) return `ล่าสุด ${say(days[days.length - 1])}`;
  return b ? `${a.slice(0, 4) === b.slice(0, 4) ? dmTh(a) : say(a)} และ ${say(b)}` : a ? say(a) : '';
}
/** When an installment's money came in, in words after "รับ": its days, on more than two "3 ครั้ง ล่าสุด 19 ต.ค.". */
export function rcvWords(l: Pick<LineView, 'receipts' | 'rcvDate'>, say: (iso: string) => string): string {
  const days = daysWords(l.receipts.map((x) => x.d), say) || (l.rcvDate ? say(l.rcvDate) : '');
  return days.startsWith('ล่าสุด') ? `${l.receipts.length} ครั้ง ${days}` : days;
}

/**
 * The line with `ps` as its amounts by hand, saying beside them what a build that does not know the list reads: the last of
 * their days, and the sum of those no document counts for (`has`: whether a document counts at the installment). `add`: they
 * count beside the documents there. Whether it counts as complete is the caller's.
 */
export function withHands(l: PayLine, ps: HandPart[], has: (doc: string) => boolean, add: boolean): PayLine {
  const { parts: _was, ...line } = l, all = [...ps].sort(soonest), last = all[all.length - 1];
  if (!last) return { ...line, rcv: '', got: null, add: false };
  return { ...line, rcv: last.d, got: sum(all.filter((x) => !x.doc || !has(x.doc))), add, parts: all };
}

/**
 * The amounts by hand as a change of them starts from: where documents took the place of them (not kept on top), they are the
 * money of the document that did, on the day it has counted until now, so one more amount beside them moves nothing.
 */
export function handsNow(l: PayLine, docs: DealDoc[], st: DealStep, stage: string, today: string): HandPart[] {
  const ps = handParts(l), x = !l.add && docs.length ? dated(docs, st, stage, l) : null;
  if (!x) return ps;
  return ps.map((p) => (docs.some((z) => z.id === p.doc) ? p : { ...p, ...(ps.length === 1 ? { d: docDay(x, docs, st, stage, l, today) } : {}), doc: x.id }));
}

/** Money recorded by hand: its day (today when not said), its amount (null: as planned) and way. `of`: the amount there it
 *  corrects (its id), or MORE for one more; without it the money by hand is this one alone. `add`: it counts beside the
 *  documents there. */
export interface HandRecv { date: string; amount: number | null; how?: PayHow; add?: boolean; of?: string }
/** The line once `r` is recorded at it, null when the amount it corrects is gone (cancelled by a teammate since). `docs`: those
 *  counted there; `id`: a new amount's. Whether it counts as complete is the caller's. */
export function lineRecv(l: PayLine, docs: DealDoc[], st: DealStep, stage: string, today: string, r: HandRecv, by: Pick<HandPart, 'at' | 'by'>, id: string): PayLine | null {
  const ps = r.of === undefined ? [] : handsNow(l, docs, st, stage, today), old = ps.find((x) => x.id === r.of), d = r.date || today;
  if (r.of !== undefined && r.of !== MORE && !old) return null;
  if (!ps.length || (r.of === HAND && !l.parts && !old!.doc)) {
    const { parts: _was, ...line } = l;
    return { ...line, rcv: d, got: r.amount, how: r.how ?? l.how, add: r.of === MORE ? docs.length > 0 : r.add ?? l.add, ...by };
  }
  const part = { ...old, id: old?.id ?? id, d, amt: r.amount ?? 0, how: r.how ?? old?.how ?? l.how, ...by };
  return withHands({ ...l, ...by }, [...ps.filter((x) => x !== old), part], (z) => docs.some((x) => x.id === z), l.add || docs.length > 0);
}
/** The line once its money by hand, or one amount of it (`of`), is cancelled; null when that one is gone already. */
export function lineBack(l: PayLine, docs: DealDoc[], by: Pick<HandPart, 'at' | 'by'>, of?: string): PayLine | null {
  const ps = handParts(l), rest = of === undefined ? [] : ps.filter((x) => x.id !== of);
  return of !== undefined && rest.length === ps.length ? null : withHands({ ...l, full: false, fullAt: null, ...by }, rest, (z) => docs.some((x) => x.id === z), l.add);
}

/**
 * What puts the day of one payment right (`of`: its id): of money recorded by hand, also when its receipt came since, the
 * line, on whose list that day is; else its document's own day, and the step's date too where the document counts on that
 * (docDay). Null when the payment is gone.
 */
export function dayPut(l: PayLine | null, docs: DealDoc[], st: DealStep, stage: string, today: string, of: string, d: string, by: Pick<HandPart, 'at' | 'by'>): { line?: PayLine; doc?: DealDoc; step?: DealStep } | null {
  const r = receiptsOf(l, docs, st, stage, today).find((x) => x.id === of), p = handParts(l).find((x) => x.id === of);
  if (!r) return null;
  if (l && p) return { line: lineRecv(l, docs, st, stage, today, { date: d, amount: p.amt, how: p.how, of }, by, '')! };
  const x = r.doc!, doc: DealDoc = { ...x, docDate: d, ...(x.auto?.stage === stage ? { auto: { ...x.auto, d } } : {}) };
  const counts = docDay(doc, docs.map((z) => (z === x ? doc : z)), st, stage, l, today);
  return { doc, ...(counts === d ? {} : { step: { ...st, d } }) };
}

/** Of the amounts by hand `ps`, what a document showing `figs` (its amount first) is the receipt of: the one of such an amount,
 *  of several the one nearest the document's day, else all of them together; [] none. */
export function handOf(ps: HandPart[], figs: number[], docDate: string): HandPart[] {
  const far = (p: HandPart) => (docDate ? Math.abs(daysBetween(p.d, docDate)) : 0), all = sum(ps);
  for (const f of figs) {
    const one = ps.filter((p) => p.amt > 0 && near(p.amt, f)).sort((a, b) => far(a) - far(b))[0];
    if (one) return [one];
  }
  return ps.length > 1 && figs.some((f) => near(f, all)) ? ps : [];
}
/**
 * The line of an installment once the document `x` is attached there as money received, null when it stays as it is (`docs`:
 * those counted there until now). `hand`: the amounts by hand it is the receipt of; the one it takes the place of (`replace`)
 * passes on those it was the receipt of. The only money there, with no document yet, needs no such tie: the document takes its
 * place, unless both count (`addHand`).
 */
export function lineWith(l: PayLine, docs: DealDoc[], st: DealStep, stage: string, today: string, x: { id: string; hand?: string[]; replace?: string; addHand?: boolean }): PayLine | null {
  if (!l.rcv) return null;
  const ps = handsNow(l, docs, st, stage, today), its = (p: HandPart) => !!x.hand?.includes(p.id) || (!!p.doc && p.doc === x.replace);
  if ((docs.length || l.parts) && ps.some(its)) {
    const has = (id: string) => id === x.id || (id !== x.replace && docs.some((z) => z.id === id));
    return withHands(l, ps.map((p) => (its(p) ? { ...p, doc: x.id } : p)), has, true);
  }
  const add = !!x.addHand || (docs.length > 0 && l.add);
  return add === l.add ? null : { ...l, add };
}

/** An amount by hand as one text, for the item-by-item edits the queue keeps (teamSync ListEdit), and back. */
const said = (p: HandPart) => JSON.stringify([p.id, p.d, p.amt, p.how, p.at, p.by, p.doc || '']);
const heard = (t: string): HandPart => {
  const [id, d, amt, how, at, by, doc] = JSON.parse(t);
  return { id, d, amt, how, at, by, ...(doc ? { doc } : {}) };
};
export const sameParts = (a: HandPart[], b: HandPart[]) => a.map(said).join() === b.map(said).join();
/** What a change of the amounts by hand (`was` to `now`) did, amount by amount. */
export function partsEdit(was: HandPart[], now: HandPart[]): ListEdit {
  const a = was.map(said), b = now.map(said);
  return { add: b.filter((x) => !a.includes(x)), rm: a.filter((x) => !b.includes(x)) };
}
/**
 * The amounts by hand a teammate has (`theirs`) with a change made here on another copy put on them (`mine`: the amounts
 * here after it): one changed here gets what was changed in it, one cancelled here goes, and one recorded here is added,
 * unless they have recorded the same money meanwhile (the same day and amount, not known here).
 */
export function editParts(theirs: HandPart[], mine: HandPart[], e: ListEdit): HandPart[] {
  const was = e.rm.map(heard), now = e.add.map(heard);
  const out = theirs.filter((t) => now.some((x) => x.id === t.id) || !was.some((x) => x.id === t.id));
  now.forEach((x) => {
    const i = out.findIndex((t) => t.id === x.id), old = was.find((w) => w.id === x.id);
    if (i < 0) {
      if (old || !out.some((t) => t.d === x.d && near(t.amt, x.amt) && !mine.some((m) => m.id === t.id))) out.push(x);
    } else if (!old) out[i] = x;
    else {
      const { doc, ...n } = { ...out[i], ...Object.fromEntries(Object.entries(x).filter(([k, v]) => v !== old[k as keyof HandPart])) } as HandPart;
      out[i] = doc && !(old.doc && !x.doc) ? { ...n, doc } : n;
    }
  });
  return out;
}
