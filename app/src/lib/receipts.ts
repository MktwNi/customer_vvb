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

/** With more receipts than this among the amounts of an installment, only the range their sums lie in is looked at (goes). */
const MANY = 12;
/** Whether `got` is what the amounts `ps` leave by hand: those without a receipt, and all of any receipt that did not count
 *  when the line was written (one receipt counts for every amount it is of, or for none). */
function goes(ps: HandPart[], got: number): boolean {
  const open = sum(ps.filter((x) => !x.doc)), docs = [...new Set(ps.flatMap((x) => x.doc || []))];
  if (docs.length > MANY) return got > open - 0.005 && got < sum(ps) + 0.005;
  return docs.reduce((all, doc) => [...all, ...all.map((x) => x + sum(ps.filter((z) => z.doc === doc)))], [open]).some((x) => near(x, got));
}
/**
 * The amounts recorded by hand at an installment: one by one where the line has them so (PayLine.parts), else the one the line
 * says itself; [] with none. A list that no longer goes with the line is not read: a build that does not know it has written
 * another day or amount since.
 */
export function handParts(l: PayLine | null): HandPart[] {
  if (!l?.rcv) return [];
  const ps = [...(l.parts || [])].sort(soonest);
  if (ps.length && ps[ps.length - 1].d === l.rcv && l.got != null && goes(ps, l.got)) return ps;
  return [{ id: HAND, d: l.rcv, amt: l.got ?? l.amt ?? 0, how: l.how, at: l.at, by: l.by }];
}

/** Whether money recorded by hand counts beside the documents: with none there, or kept on top of them (PayLine.add). */
const handCounts = (l: PayLine | null, docs: DealDoc[]) => !!l?.rcv && (!docs.length || l.add);
/** The amounts by hand that count as such: not one whose receipt is among the documents counted there. */
export const openParts = (l: PayLine | null, docs: DealDoc[]): HandPart[] => (handCounts(l, docs) ? handParts(l).filter((x) => !docs.some((z) => z.id === x.doc)) : []);

/**
 * The document whose day the step's date is, of several payments at one PAY step: the one whose note stands there (DealDoc.auto).
 * Not where that date is the day of money recorded by hand beside them (its note, or its day): none; where documents took the
 * place of that money, the one of its amount. Else the one that filled the step in, or meant to, under a note of one's own; with
 * none, the first attached, whose day the step's date was before the others came.
 */
function dated(docs: DealDoc[], st: DealStep, stage: string, l: PayLine | null): DealDoc | null {
  const auto = docs.filter((x) => x.auto?.stage === stage), wrote = auto.find((x) => x.auto!.n === st.n);
  if (wrote || !l?.rcv) return wrote || auto[0] || docs[0] || null;
  const ps = handParts(l), free = docs.filter((x) => !ps.some((z) => z.doc === x.id)), its = st.n.startsWith(HAND_NOTE) || ps.some((x) => x.d === st.d);
  if (handCounts(l, docs)) return its ? null : auto[0] || free[0] || null;
  const same = free.find((x) => near(x.amount || 0, l.got ?? l.amt ?? 0));
  return (its && same) || auto[0] || same || free[0] || null;
}

/** The step's date as a day money came in: '' while it is still to come, and where it tells of money by hand that is there no
 *  more (cancelled by an account that may not write in the step: its note stays). */
export const stepTells = (st: DealStep, l: PayLine | null, today: string): string => (st.d && st.d <= today && (l?.rcv || !st.n.startsWith(HAND_NOTE)) ? st.d : '');
/**
 * The day the money of a document counted at a PAY step came in (`docs`: all counted there, oldest first; `l`: its
 * installment, null without a plan). The only payment there counts on the step's date, which a person may have put right, else
 * on the document's own. Of several each has its own day: the step's date is that of one of them (dated), the others count on
 * the day printed on them, or the day they were attached while the printed one is still to come.
 */
export function docDay(x: DealDoc, docs: DealDoc[], st: DealStep, stage: string, l: PayLine | null, today: string): string {
  const step = stepTells(st, l, today), paid = docs.filter((z) => z.amount), came = localDay(x.at);
  // (one only previewed, sales.ts withDoc, is attached today)
  const at = came > today ? today : came;
  if (paid.length + openParts(l, docs).filter((z) => z.amt).length < 2) return step || x.docDate || at;
  if (step && x === dated(paid, st, stage, l)) return step;
  return x.docDate && x.docDate <= today ? x.docDate : at;
}

/** A document that is the receipt of money recorded by hand (`ps`): its amount on the days recorded, each as far as it goes, the
 *  last taking what is over. In the order they were recorded (HAND first, the ids after it begin with the time): a day put right
 *  moves no money from one to another. */
function shared(x: DealDoc, ps: HandPart[]): Receipt[] {
  let left = x.amount || 0;
  return [...ps].sort((a, b) => (a.id < b.id ? -1 : 1)).map((p, i) => {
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
  const part = { ...old, id: old?.id ?? id, d, amt: r.amount ?? l.amt ?? 0, how: r.how ?? old?.how ?? l.how, ...by };
  return withHands({ ...l, ...by }, [...ps.filter((x) => x !== old), part], (z) => docs.some((x) => x.id === z), l.add || docs.length > 0);
}
/** The line once its money by hand, or one amount of it (`of`), is cancelled; null when that one is gone already. */
export function lineBack(l: PayLine, docs: DealDoc[], by: Pick<HandPart, 'at' | 'by'>, of?: string): PayLine | null {
  const ps = handParts(l), rest = of === undefined ? [] : ps.filter((x) => x.id !== of);
  return of !== undefined && rest.length === ps.length ? null : withHands({ ...l, full: false, fullAt: null, ...by }, rest, (z) => docs.some((x) => x.id === z), l.add);
}

/** What a day put right writes: the installment's line, a document, the step; each only where something in it changes. */
export interface DayPut { line?: PayLine; doc?: DealDoc; step?: DealStep }
/**
 * What puts the day of one payment right (`of`: its id): of money recorded by hand, also when its receipt came since, the
 * line, on whose list that day is; else its document's own day, and the step's date too where the document counts on that
 * (docDay). Null when the payment is gone.
 */
export function dayPut(l: PayLine | null, docs: DealDoc[], st: DealStep, stage: string, today: string, of: string, d: string, by: Pick<HandPart, 'at' | 'by'>): DayPut | null {
  const r = receiptsOf(l, docs, st, stage, today).find((x) => x.id === of), p = handParts(l).find((x) => x.id === of);
  if (!r) return null;
  if (l && p) return { line: lineRecv(l, docs, st, stage, today, { date: d, amount: p.amt, how: p.how, of }, by, '')! };
  const x = r.doc!, auto = x.auto?.stage === stage ? { auto: { ...x.auto, d } } : {}, same = x.docDate === d && (!auto.auto || x.auto!.d === d);
  const doc: DealDoc = same ? x : { ...x, docDate: d, ...auto }, counts = docDay(doc, docs.map((z) => (z === x ? doc : z)), st, stage, l, today);
  return { ...(same ? {} : { doc }), ...(counts === d ? {} : { step: { ...st, d } }) };
}

/** Of the amounts by hand `ps`, what a document showing `figs` (its amount first) is the receipt of: for each figure in turn the
 *  one of such an amount, of several the one nearest the document's day, else all of them together; [] none. */
export function handOf(ps: HandPart[], figs: number[], docDate: string): HandPart[] {
  const far = (p: HandPart) => (docDate ? Math.abs(daysBetween(p.d, docDate)) : 0), all = sum(ps);
  for (const f of figs) {
    const one = ps.filter((p) => p.amt > 0 && near(p.amt, f)).sort((a, b) => far(a) - far(b))[0];
    if (one) return [one];
    if (ps.length > 1 && near(f, all)) return ps;
  }
  return [];
}
/** Which of them a document of `amt`, no figure of which is of any, stands nearest to: one, or all of them together. */
export function handNear(ps: HandPart[], amt: number): HandPart[] {
  const off = (a: number) => Math.abs(amt - a) / a, one = [...ps].sort((a, b) => off(a.amt) - off(b.amt))[0];
  return off(sum(ps)) < off(one.amt) ? ps : [one];
}
/**
 * The line of an installment once the document `x` is attached there as money received, null when it stays as it is (`docs`:
 * those counted there until now). `hand`: the amounts by hand it is the receipt of; the documents it takes the place of
 * (`replace`, and `drop`, more copies of it) pass on those they were the receipts of. Where no document counts yet it is the
 * receipt of all the money by hand, unless both count (`addHand`). That money keeps the days recorded; the only one there needs
 * nothing written for it while its step tells that day.
 */
export function lineWith(l: PayLine, docs: DealDoc[], st: DealStep, stage: string, today: string, x: { id: string; hand?: string[]; replace?: string; drop?: string[]; addHand?: boolean }): PayLine | null {
  if (!l.rcv) return null;
  const ps = handsNow(l, docs, st, stage, today), gone = [x.replace, ...(x.drop || [])], all = !docs.length && !x.addHand && !x.hand?.length;
  const its = (p: HandPart) => all || !!x.hand?.includes(p.id) || (!!p.doc && gone.includes(p.doc)), has = (id: string) => id === x.id || (!gone.includes(id) && docs.some((z) => z.id === id));
  const told = !docs.length && !l.parts && !!st.n.trim() && st.d === l.rcv, any = ps.some(its);
  if (any && !told) return withHands(l, ps.map((p) => (its(p) ? { ...p, doc: x.id } : p)), has, true);
  // (the amount it was the receipt of cancelled since: beside the others)
  const add = !any && (!!x.addHand || !!x.hand?.length || (docs.length > 0 && l.add));
  // (beside documents that had taken the place of the money by hand: it stays theirs)
  if (add && !l.add && docs.length) return withHands(l, ps, has, true);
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
/** The amounts by hand (`now`) as they were before that change of them. */
export const partsBefore = (now: HandPart[], e: ListEdit | undefined): HandPart[] => (e ? [...now.filter((x) => !e.add.includes(said(x))), ...e.rm.map(heard)] : now);
/**
 * The amounts by hand a teammate has (`theirs`) with a change made here on another copy put on them (`mine`: the amounts here
 * after it; `plan`: what the installment is to bring).
 * - Put right here: it gets what was changed in it. Cancelled by one of the two and put right by the other: it stays.
 * - Recorded here: it is added, unless they have recorded the same money meanwhile (the same day and amount, not known here).
 * - The first of the installment, recorded by both at once: two payments, while the plan has room for both; else they are two
 *   accounts of the same money, and what was recorded last stands (what has its receipt stays).
 */
export function editParts(theirs: HandPart[], mine: HandPart[], e: ListEdit, plan: number | null): HandPart[] {
  const was = e.rm.map(heard), now = e.add.map(heard), old = (x: HandPart) => was.find((w) => w.id === x.id);
  const out = theirs.filter((t) => now.some((x) => x.id === t.id) || !e.rm.includes(said(t)));
  const anew = now.filter((x) => !old(x)), unknown = out.filter((t) => !mine.some((m) => m.id === t.id) || anew.some((x) => x.id === t.id));
  const more = anew.filter((x) => {
    const i = unknown.findIndex((t) => t.d === x.d && near(t.amt, x.amt));
    if (i >= 0) unknown.splice(i, 1);
    return i < 0;
  });
  const first = more.findIndex((x) => out.some((t) => t.id === x.id)), last = (ps: HandPart[]) => ps.map((p) => p.at).sort().pop() || '';
  if (first >= 0) {
    if (plan && sum([...out, ...more]) > plan * 1.01 + 0.005) return out.some((t) => t.doc) || last(out) > last(anew) ? out : anew;
    more[first] = { ...more[first], id: HAND + (more[first].at.replace(/\D/g, '') || '0') };
  }
  now.forEach((x) => {
    const i = out.findIndex((t) => t.id === x.id), w = old(x);
    if (!w) return;
    if (i < 0) return void out.push(x);
    const { doc, ...n } = { ...out[i], ...Object.fromEntries(Object.entries(x).filter(([k, v]) => v !== w[k as keyof HandPart])) } as HandPart;
    out[i] = doc && !(w.doc && !x.doc) ? { ...n, doc } : n;
  });
  return [...out, ...more];
}
