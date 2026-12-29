/**
 * The payments of an installment as the plan card lists them under its row, and the form that records money received by hand:
 * the first, one more, or one of them put right (components/PlanPays.tsx).
 */
import { overWords } from './attachPlan';
import type { ChkRow } from './payCheck';
import { handParts, type Receipt } from './receipts';
import { fmtMoney, parseAmount, whtRate, type HandPart, type LineView, type PayHow, type dealMoney } from './sales';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The ways money comes in, as the forms offer them. */
export const HOWS: PayHow[] = ['transfer', 'cheque', 'cash', 'other'];

/** What the deal panel's plan card has open (UIState.dpPlan): the plan's editor, the form for money received at an installment
 *  ("recv:PAY1"), or for one payment there put right ("fix:<payment id>/PAY1"). */
export type PlanOpen = '' | 'edit' | `recv:${string}` | `fix:${string}`;
export const fixOpen = (stage: string, id: string): PlanOpen => `fix:${id}/${stage}`;
/** The installment and the payment (`of`, '' for new money) whose form is open. */
export function formAt(v: PlanOpen): { stage: string; of: string } | null {
  if (v.startsWith('recv:')) return { stage: v.slice(5), of: '' };
  const i = v.indexOf('/');
  return v.startsWith('fix:') && i > 0 ? { stage: v.slice(i + 1), of: v.slice(4, i) } : null;
}
/** Which form is open at an installment (`at`: formAt): '' for new money, else the payment put right; null none, also where that
 *  payment is gone, or no money may be recorded any more (`may`: a won job, an account that may). */
export const formOf = (l: LineView, at: ReturnType<typeof formAt>, may: boolean): string | null =>
  may && at?.stage === l.stage && l.status !== 'off' && (!at.of || l.receipts.some((x) => x.id === at.of)) ? at.of : null;
/** The form "แก้ยอด / วันที่" of a message opens: of the money by hand it is about (`its`) while that is there, else of what was
 *  recorded last at the installment, else of new money. Known by when it was recorded first: two people's first money of an
 *  installment had one id until it was put together. */
export function lastOpen(l: LineView | undefined, stage: string, its?: Pick<HandPart, 'id' | 'at'>): PlanOpen {
  const all = l ? handParts(l.line).filter((p) => l.receipts.some((x) => x.id === p.id)) : [];
  const p = (its && (all.find((x) => x.at === its.at) || all.find((x) => x.id === its.id))) || [...(l?.hands || [])].sort((a, b) => a.at.localeCompare(b.at)).pop();
  return p ? fixOpen(stage, p.id) : `recv:${stage}`;
}
/** What the button says that records money received at an installment. */
export const recvWord = (l: Pick<LineView, 'status'>) => (l.status === 'part' ? 'รับเงินเพิ่ม' : 'รับเงินแล้ว');

/** One payment in the list. `hand`: it was recorded by hand (its receipt, `doc`, may have come since); `chk`: its day in the
 *  month check; `end`: the last payment of that day, where the check's note stands. */
export interface PlanPay extends Receipt { hand: HandPart | null; chk: ChkRow | undefined; end: boolean }
const handOfPay = (l: LineView, id: string) => handParts(l.line).find((p) => p.id === id) || null;
/** Whether an installment's payments are listed under its row: of one paid more than once, or in part. One paid at once needs
 *  no list, its row says the day. */
export const isListed = (l: LineView) => l.status !== 'off' && (l.receipts.length > 1 || (l.status === 'part' && !!l.receipts.length));
/** The payments listed under an installment, soonest first; [] when it needs no list. `rows`: the deal's lines in the month
 *  check (payCheck dealChecks). */
export function planPays(l: LineView, rows: ChkRow[]): PlanPay[] {
  if (!isListed(l)) return [];
  const of = (id: string) => rows.find((r) => r.kind === 'got' && r.line?.stage === l.stage && r.line.paid?.some((p) => p.id === id));
  const chk = l.receipts.map((x) => of(x.id));
  return l.receipts.map((x, i) => ({ ...x, hand: handOfPay(l, x.id), chk: chk[i], end: chk.lastIndexOf(chk[i]) === i }));
}

/** The form as it opens. `kind`: 'first' nothing has come in yet; 'more' one more payment; 'fix' an amount by hand put right;
 *  'day' only the day of a payment (`amt` is its document's). `others`: what else the installment has received. */
export interface RecvForm { kind: 'first' | 'more' | 'fix' | 'day'; d: string; amt: number | null; how: PayHow; others: number; of: Receipt | null }
export function recvForm(l: LineView, of: string, today: string): RecvForm {
  const x = of ? l.receipts.find((r) => r.id === of) : undefined, how = l.line.how || 'transfer';
  if (x) return { kind: x.doc ? 'day' : 'fix', d: x.d, amt: x.amt, how: handOfPay(l, x.id)?.how || how, others: r2(l.got - x.amt), of: x };
  if (l.got > 0) return { kind: 'more', d: today, amt: l.left || null, how, others: l.got, of: null };
  return { kind: 'first', d: today, amt: l.amt || null, how, others: 0, of: null };
}
/** The installment once the form is saved with this amount (null: as planned): what it has received, what that is short of the
 *  plan or over it, and the withholding rate the shortfall matches. */
export function recvAfter(l: LineView, f: RecvForm, amt: number | null): { got: number; short: number; over: number; wht: number | null } {
  const got = r2(f.others + (amt ?? l.amt)), miss = l.amt > 0 ? r2(l.amt - got) : 0;
  return { got, short: Math.max(0, miss), over: Math.max(0, -miss), wht: miss > 0 ? whtRate(l.amt, got) : null };
}

/** What a person has changed in the open form; what they left alone is what the installment says. `full`: counted complete, or
 *  still owed, as they chose for the shortfall they saw (`short`). */
export interface RecvTyped { date?: string; amt?: string; how?: PayHow; full?: { on: boolean; short: number } }
/** The form as it stands: what it shows (`text`: in the amount's box; `bad`, `over`: what is said of it) and what saving it
 *  writes (`sum`: 0 with no amount to save; `full`: counted complete though `short` of the plan). */
export interface RecvNow extends RecvForm { date: string; text: string; sum: number; short: number; wht: number | null; full: boolean; late: boolean; bad: string; over: string; ok: boolean }
/** The form with what was typed in it, on the installment as it is now: a teammate may have changed it since it was opened.
 *  `m`: the job's money. Counted complete already, it stays so for the same sum only; short by the tax withheld, it is chosen. */
export function recvNow(l: LineView, of: string, t: RecvTyped, m: Pick<ReturnType<typeof dealMoney>, 'forecast' | 'actual' | 'acDocs' | 'hand'>, today: string): RecvNow {
  const f = recvForm(l, of, today), day = f.kind === 'day', date = t.date ?? f.d, text = t.amt ?? fmtMoney(f.amt);
  const typed = day ? f.amt : parseAmount(text), sum = typed || 0, x = recvAfter(l, f, sum), short = sum && !day ? x.short : 0;
  const full = short > 0 && (t.full && r2(t.full.short - short) === 0 ? t.full.on : x.wht != null || (l.full && x.got === l.got));
  const late = date > today, ok = sum > 0 && !late, fc = m.forecast, ac = r2((m.acDocs || m.hand ? m.actual ?? 0 : 0) - (f.of?.amt ?? 0) + sum);
  return {
    ...f, date, text, how: t.how ?? f.how, sum, short, wht: short ? x.wht : null, full, late, ok,
    bad: typed === undefined ? 'อ่านยอดไม่ได้ พิมพ์ตัวเลขเดียว เช่น 53,500' : !sum && t.amt !== undefined && !day ? 'พิมพ์ยอดที่รับ เช่น 53,500' : '',
    over: !ok || day ? ''
      : f.others && x.over ? `รวมแล้วรับ ${fmtMoney(x.got)} บาท เกินแผน ${fmtMoney(x.over)} บาท`
      : fc != null && fc > 0 && ac > fc * 1.05 ? `${overWords(ac, fc, 'Forecast')} | ตรวจยอดก่อนบันทึก ถ้ายอดแผนผิด แก้ที่ “แก้ไขแผน”`
      : x.over ? `รับ ${fmtMoney(x.got)} บาท เกินแผน ${fmtMoney(x.over)} บาท`
      : '',
  };
}
/** Whether two of them show and save the same: a question may come between pressing the button and saving. */
export const sameRecv = (a: RecvNow, b: RecvNow) => [a, b].map((n) => JSON.stringify([n.kind, n.of?.id, n.date, n.how, n.sum, n.others, n.short, n.full])).every((x, _i, all) => x === all[0]);
/** Why a payment shown as `x` is not to be cancelled now ('' it may be): it is gone from the installment as it is now, or has
 *  been put right since. */
export function asShown(now: LineView | undefined, x: Receipt): string {
  const y = now?.receipts.find((r) => r.id === x.id);
  return !y ? 'เงินก้อนนี้ถูกลบไปแล้ว' : y.d !== x.d || y.amt !== x.amt || y.doc?.id !== x.doc?.id ? 'เงินก้อนนี้เพิ่งมีคนแก้ ตรวจแล้วลองอีกครั้ง' : '';
}
