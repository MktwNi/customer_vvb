/**
 * What ภาพรวม of การเงินรวม draws and says beside its sums (components/MoneyCards.tsx, MoneyKinds.tsx): what is due soon and when the
 * rest comes in, the services of a kind of job in one line, the scale its lines share. Pure: lib/money.ts's year in, figures out.
 */
import { dueBars, type DueBar } from './cashCards';
import { addDays } from './format';
import { KINDS, NO_SVC, OWN_SVC, type MoneyYear, type SvcSum } from './money';
import { beOf, type CashLine } from './sales';

/** Days ahead that count as soon. */
export const SOON_DAYS = 30;
/** Money due: how many amounts, their sum, and the first day of it ('' for none). */
export interface Due { n: number; sum: number; day: string }
const dueOf = (ls: CashLine[]): Due => ({ n: ls.length, sum: Math.round(ls.reduce((a, l) => a + l.amt, 0) * 100) / 100, day: ls.map((l) => l.due).sort()[0] || '' });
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

/** The top of the lines of all kinds: the largest month of any of them, received and still to come (0: a year with no money). */
export const waveScale = (kinds: MoneyYear['kinds']) => Math.max(...KINDS.flatMap(({ k }) => kinds[k].months.map((m) => m.got + m.owed)));
