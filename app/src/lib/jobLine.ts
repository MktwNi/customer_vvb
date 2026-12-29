/**
 * The line of an opened job in the Sales Tracker: its steps from left to right, where the job stands on it, and the
 * words beside a date, an installment and the closing. The table's opened row and the phone's opened card draw it
 * (tabs/SalesOpen.tsx); what a step is comes from dealSteps (lib/sales.ts).
 */
import { daysBetween, dmTh, isoTh } from './format';
import { rcvWords } from './receipts';
import { fmtMoney, type DealSteps, type LineView, type StepView, type payState } from './sales';
import { JOINT_PAID, overPlan, relText, type ClosingView } from './salesUi';

/** One stop on the line: a step, or every installment together. */
export interface Stop {
  /** the step's id; 'PAY' for the payment, however many installments it has */
  id: string;
  /** the step it stands for; at the payment the installment to work on */
  v: StepView;
  /** every installment, in order (null: not the payment) */
  pays: StepView[] | null;
  /** the job is here: its next step */
  now: boolean;
  /** behind the job: done, answered or passed over */
  past: boolean;
}
export const PAY_STOP = 'PAY';
const BEHIND: StepView['state'][] = ['done', 'yes', 'no', 'wait', 'skipped'];

export function stopsOf(t: DealSteps): Stop[] {
  const pays = t.steps.filter((v) => v.kind === 'pay'), counted = pays.filter((v) => v.counted);
  const out: Stop[] = [];
  for (const v of t.steps) {
    if (v.kind !== 'pay') {
      const now = v === t.next;
      out.push({ id: v.id, v, pays: null, now, past: !now && BEHIND.includes(v.state) });
      continue;
    }
    if (v !== pays[0]) continue; // (they stand together in dealSteps)
    const now = pays.some((p) => p === t.next), past = !now && counted.length > 0 && counted.every((p) => BEHIND.includes(p.state));
    const at = pays.find((p) => p === t.next) || counted.find((p) => !BEHIND.includes(p.state)) || counted[counted.length - 1] || pays[0];
    out.push({ id: PAY_STOP, v: at, pays, now, past });
  }
  return out;
}
/** Where the job stands: its next step's stop, else the last one behind it; -1 when neither. */
export function frontOf(stops: Stop[]) {
  const now = stops.findIndex((x) => x.now);
  return now >= 0 ? now : stops.map((x) => x.past).lastIndexOf(true);
}
/** What a phone shows under the line: the stop of the step being typed in (`edited`), else the one picked, else where the
 *  job stands. There the step done just before stands below it, but for the payment, whose installments need the room. */
export function bandOf(stops: Stop[], pick: string, edited?: StepView): { at: Stop; before: Stop | null } {
  const here = stops[Math.max(0, frontOf(stops))];
  const at = (edited && stops.find((x) => x.v === edited || x.pays?.includes(edited))) || stops.find((x) => x.id === pick) || here;
  const before = at === here && !at.pays && stops.slice(0, stops.indexOf(at)).reverse().find((x) => x.past && x.v.state !== 'skipped');
  return { at, before: before || null };
}
/** How deep the line is at stop `i` (0 pale to 1 deep) when the job stands at `front`. */
export const depthAt = (i: number, front: number) => (front < 1 ? 1 : Math.min(1, i / front));

/** A date without its year while it cannot be taken for another year's ("15 ธ.ค."), else with it. */
export const dayWords = (iso: string, today: string) => (!iso ? '' : Math.abs(daysBetween(today, iso)) > 300 ? isoTh(iso) : dmTh(iso));

export interface Bit { text: string; tone?: 'bad' | 'warn' }
/** An installment's day in words, item by item. `next`: the one to work on also says how far off its day is. */
export function payWords(l: LineView, today: string, next: boolean): Bit[] {
  const out: Bit[] = [];
  if (l.status === 'off') return out;
  if (l.status === 'paid') {
    const on = rcvWords(l, (d) => dayWords(d, today));
    if (on) out.push({ text: 'รับ ' + on });
    if (overPlan(l)) out.push({ text: 'เกินแผน ' + fmtMoney(overPlan(l)), tone: 'warn' });
    else if (l.got < l.amt) out.push({ text: 'ถือว่ารับครบ' });
    return out;
  }
  if (l.status === 'part') out.push({ text: 'จาก ' + fmtMoney(l.amt) });
  // (before the win a date counted from it is not known yet)
  const due = l.due || l.line.due;
  if (!due) return [...out, { text: relText(l.line) || 'ยังไม่กำหนดวัน' }];
  out.push({ text: 'ครบ ' + dayWords(due, today) });
  if (l.status === 'draft') return out;
  const n = daysBetween(today, due);
  if (l.lateDays) out.push({ text: `เลยมา ${l.lateDays} วัน`, tone: 'bad' });
  else if (next || l.status === 'due') out.push({ text: n === 0 ? 'วันนี้' : `อีก ${n} วัน`, ...(l.status === 'due' ? { tone: 'warn' as const } : {}) });
  return out;
}

/** How many installments the opened job lists before "ดูครบ N งวด". */
export const PAY_SHOWN = 5;
/** Those of a long plan: from the one before `next` on. */
export function payWindow<T>(xs: T[], next: number, n = PAY_SHOWN): T[] {
  if (xs.length <= n) return xs;
  const from = Math.min(Math.max(0, next - 1), xs.length - n);
  return xs.slice(from, from + n);
}

/**
 * Why the job cannot be closed yet, or that it can ("รับแล้ว 1 จาก 3 งวด", "ปิดงานได้เมื่อรับครบ"), item by item. `ro`:
 * an account that only reads is told where the job stands, not what to do.
 */
export function closeWords(cv: ClosingView, ps: ReturnType<typeof payState>, ro: boolean): string[] {
  const end = (xs: string[], how = '') => [...xs, ro ? (cv.ready ? 'พร้อมปิดงาน' : '') : how].filter(Boolean);
  // (the first words of `lead` are the result, which the line's CLOSE stop says)
  const lead = (cv.lead || '').split(' | ').slice(1);
  const WHEN = 'ปิดงานได้เมื่อรับครบ';
  switch (cv.state) {
    case 'none':
      return ro ? ['ยังไม่มีผลการขาย'] : ['ปิดงานได้เมื่อผลเป็น NO หรือรับเงินครบ'];
    case 'no':
      return end(['ผลเป็น NO']);
    case 'plan': {
      const P = ps.plan!;
      return end([P.paidN ? `รับแล้ว ${P.paidN} จาก ${P.n} งวด` : P.got > 0 ? 'รับแล้วบางส่วน' : 'ยังไม่ได้รับเงิน'], WHEN);
    }
    case 'pays':
      return end(lead.length ? lead : [ps.paid.length ? `รับแล้ว ${ps.paid.length} จาก ${ps.pays.length} งวด` : 'ยังไม่ได้รับเงิน'], WHEN);
    case 'done':
      return end(['รับเงินครบแล้ว']);
    case 'joint':
      return end(lead.filter((x) => x !== JOINT_PAID), cv.hint);
    default:
      return end(lead, cv.hint);
  }
}
