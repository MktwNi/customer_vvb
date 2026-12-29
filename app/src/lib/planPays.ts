/**
 * The payments of an installment as the plan card lists them under its row, and the form that records money received by hand:
 * the first, one more, or one of them put right (components/PlanPays.tsx).
 */
import type { ChkRow } from './payCheck';
import { handParts, type Receipt } from './receipts';
import { whtRate, type HandPart, type LineView, type PayHow } from './sales';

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
/** The form "แก้ยอด / วันที่" of a message opens: of the money by hand recorded last at an installment, else of new money. */
export function lastOpen(l: LineView | undefined, stage: string): PlanOpen {
  const p = [...(l?.hands || [])].sort((a, b) => a.at.localeCompare(b.at)).pop();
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
