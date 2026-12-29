/**
 * What ภาพรวม of การเงินรวม draws and says beside its sums (components/MoneyCards.tsx, MoneyKinds.tsx): what is due soon and when the
 * rest comes in, what has come in so far, the services of a kind of job in one line, a sum in few figures. Pure: lib/money.ts's
 * year in, figures out.
 */
import { dueBars, type DueBar } from './cashCards';
import { nowSlot } from './cashUi';
import { addDays, fmtN } from './format';
import { NO_SVC, OWN_SVC, type InSum, type SvcSum } from './money';
import { beOf, type CashLine } from './sales';

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Whole baht, as the page says every sum: the satang are in the lists of the jobs. */
export const baht = (n: number) => fmtN(Math.round(n) || 0);
/** A sum over a column of the chart, three figures at most: "993K", "1.4M". */
export const brief = (n: number) => (n >= 999500 ? `${+(n / 1e6).toFixed(1)}M` : n >= 999.5 ? `${Math.round(n / 1e3)}K` : String(Math.round(n)));

/** Days ahead that count as soon. */
export const SOON_DAYS = 30;
/** Money due: how many amounts, their sum, and the first day of it ('' for none). */
export interface Due { n: number; sum: number; day: string }
const dueOf = (ls: CashLine[]): Due => ({ n: ls.length, sum: r2(ls.reduce((a, l) => a + l.amt, 0)), day: ls.map((l) => l.due).sort()[0] || '' });
/** Dated and not late. */
const toCome = (owed: CashLine[], today: string) => owed.filter((l) => l.due >= today && l.status !== 'late');
const isSoon = (l: CashLine, today: string) => l.due <= addDays(today, SOON_DAYS);

/** What is due from today to SOON_DAYS on, and after that the next money of all: what is due on its day. */
export function dueSoon(owed: CashLine[], today: string): { soon: Due; next: Due | null } {
  const all = toCome(owed, today), later = all.filter((l) => !isSoon(l, today)), { day } = dueOf(later);
  return { soon: dueOf(all.filter((l) => isSoon(l, today))), next: day ? dueOf(later.filter((l) => l.due === day)) : null };
}

/** When the money still to come is due, from this month on, in the bars Cashflow draws it in; `soon`: what of a bar is due within SOON_DAYS. */
export type SoonBar = Omit<DueBar, 'late'> & { soon: number };
export function comingBars(owed: CashLine[], today: string): SoonBar[] {
  // (dueBars tells one part of a bar apart, for Cashflow what is late: nothing here is, so that part is what is due soon)
  const lines = toCome(owed, today).map((l) => ({ ...l, status: isSoon(l, today) ? ('late' as const) : ('wait' as const) }));
  return lines.length ? dueBars(lines, beOf(today)).map(({ late, ...b }) => ({ ...b, soon: late })) : [];
}

/** Services one line has the room to name. */
const NAMED = 4;
/** The services of a kind's jobs, those with no service last: "CFO, GCT, T-VER, CFP และอีก 2"; '' for no job. */
export function servicesWords(svc: SvcSum[]): string {
  const names = svc.map((x) => x.name).filter((n) => n !== NO_SVC).map((n) => (n === OWN_SVC ? 'โครงการที่กรอกเอง' : n));
  if (names.length < svc.length) names.push('อื่น ๆ');
  return names.slice(0, NAMED).join(', ') + (names.length > NAMED ? ` และอีก ${names.length - NAMED}` : '');
}

/** Received so far at the end of each month of the year `be`: up to the one today is in, all of a year that is over, none of one to come. */
export function risen(months: Pick<InSum, 'got'>[], be: string, today: string): number[] {
  const over = be === beOf(today) ? nowSlot('m', be, today) + 1 : be < beOf(today) ? 12 : 0;
  let all = 0;
  return months.slice(0, over).map((m) => (all = r2(all + m.got)));
}

/** What a sum of money is made of, in Cashflow's words and order; what there is none of is left out. */
export const partsOf = ({ got, owed, late }: InSum): [string, number][] =>
  ([['รับแล้ว', got], ['เลยกำหนด', late], ['รอรับ', r2(owed - late)]] as [string, number][]).filter(([, sum]) => sum > 0);
