/**
 * What ภาพรวม of การเงินรวม draws and says beside its sums (components/MoneyCards.tsx, MoneyKinds.tsx): what is due soon and when the
 * rest comes in, what has come in so far, the services of a kind of job in one line, a sum in few figures. Pure: lib/money.ts's
 * year in, figures out.
 */
import { MONTHS_TH, nowSlot } from './cashUi';
import { addDays, fmtN, TH_M } from './format';
import { NO_SVC, OWN_SVC, type InSum, type SvcSum } from './money';
import { yearOf } from './owed';
import { beOf, type CashLine } from './sales';

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Amounts added up, to the satang. */
export const sumOf = (ls: { amt: number }[]) => r2(ls.reduce((a, l) => a + l.amt, 0));
/** Whole baht, as the page says every sum: the satang are in the lists of the jobs. */
export const baht = (n: number) => fmtN(Math.round(n) || 0);
/** A sum over a column of the chart, three figures at most: "993K", "1.4M". */
export const brief = (n: number) => (n >= 999500 ? `${+(n / 1e6).toFixed(1)}M` : n >= 999.5 ? `${Math.round(n / 1e3)}K` : String(Math.round(n)));

/** Days ahead that count as soon. */
export const SOON_DAYS = 30;
/** Money due: how many amounts, their sum, and the first day of it ('' for none). */
export interface Due { n: number; sum: number; day: string }
const dueOf = (ls: CashLine[]): Due => ({ n: ls.length, sum: sumOf(ls), day: ls.map((l) => l.due).sort()[0] || '' });
/** Dated and not late. */
const toCome = (owed: CashLine[], today: string) => owed.filter((l) => l.due >= today && l.status !== 'late');
const isSoon = (l: CashLine, today: string) => l.due <= addDays(today, SOON_DAYS);

/** What is due from today to SOON_DAYS on, and after that the next money of all: what is due on its day. */
export function dueSoon(owed: CashLine[], today: string): { soon: Due; next: Due | null } {
  const all = toCome(owed, today), later = all.filter((l) => !isSoon(l, today)), { day } = dueOf(later);
  return { soon: dueOf(all.filter((l) => isSoon(l, today))), next: day ? dueOf(later.filter((l) => l.due === day)) : null };
}

/** When a part of the money still to come is due: a month, or a whole `year`; `soon`: what of it is due within SOON_DAYS. `label`
 *  '' where the name stands on another one near it. */
export interface ComingBar { label: string; name: string; amt: number; soon: number; year?: true }
/** Bars a card has the room to name. */
const MOST = 7;
/**
 * The money still to come from the year of `today` on, the nearest first: its months, the next year's months, then whole years.
 * No more than MOST: the far years become one, else the next year does. Only a year with money in most of its months has more: it
 * is shown as a year, all twelve in their places, with two bars at most for the years after it.
 */
export function comingBars(owed: CashLine[], today: string): ComingBar[] {
  const lines = toCome(owed, today), first = +beOf(today), dueIn = (l: CashLine) => +beOf(l.due);
  const bar = (label: string, name: string, ls: CashLine[]): ComingBar => ({ label, name, amt: sumOf(ls), soon: sumOf(ls.filter((l) => isSoon(l, today))) });
  const monthsOf = (y: number) => TH_M.map((m, i) => bar(m, `${MONTHS_TH[i]} ${y}`, lines.filter((l) => dueIn(l) === y && +l.due.slice(5, 7) === i + 1)));
  const years = [...new Set(lines.map(dueIn))].filter((y) => y > first).sort((a, b) => a - b);
  /** Whole years in `room` bars: the last one holds the rest. */
  const whole = (ys: number[], room: number) =>
    ys.slice(0, room).map((y, i): ComingBar => ({ ...(i === room - 1 && ys.length > room ? bar(`${y}+`, `ปี ${y} เป็นต้นไป`, lines.filter((l) => dueIn(l) >= y)) : bar(String(y), `ปี ${y}`, lines.filter((l) => dueIn(l) === y))), year: true }));
  const has = (b: ComingBar) => b.amt > 0;
  const year = monthsOf(first), near = year.filter(has), two = [...near, ...monthsOf(first + 1).filter(has)], later = years.filter((y) => y > first + 1);
  if (two.length + (later.length ? 1 : 0) <= MOST) return [...two, ...whole(later, MOST - two.length)];
  if (near.length + (years.length ? 1 : 0) <= MOST) return [...near, ...whole(years, MOST - near.length)];
  return [...year.map((b, i) => (i % 3 ? { ...b, label: '' } : b)), ...whole(years, 2)];
}

/** What the years before `be` still owe, and which they are: each amount in the year whose own page counts it (owed yearOf). */
export function owedBefore(owed: CashLine[], be: string): { sum: number; years: string[] } {
  const old = owed.filter((l) => yearOf(l) && yearOf(l) < be);
  return { sum: sumOf(old), years: [...new Set(old.map(yearOf))].sort() };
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
