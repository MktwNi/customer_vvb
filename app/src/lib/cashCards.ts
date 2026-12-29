/**
 * What the cards at the top of Cashflow draw beside their sums (components/CashCards.tsx): the money received so far, month
 * by month; when what is still owed comes in; whose money has no date yet. Pure: the page's own lines in, figures out.
 */
import { MONTHS_TH, nowSlot } from './cashUi';
import { TH_M } from './format';
import { beOf, type CashLine, type CashSum } from './sales';

const sat = (n: number) => Math.round(n * 100) / 100;
const sum = (ls: CashLine[]) => sat(ls.reduce((a, l) => a + l.amt, 0));

/** Received so far at the end of each month of the year: up to the one today is in, none of a year that has not begun. */
export function runningGot(months: CashSum[], year: string, today: string): number[] {
  const now = nowSlot('m', year, today), over = now >= 0 ? now + 1 : year < beOf(today) ? 12 : 0;
  let all = 0;
  return months.slice(0, over).map((m) => (all = sat(all + m.got)));
}

/** When a part of what is owed comes in: a month, or a whole `year`. `label` '' where the name stands on another one near it. */
export interface DueBar { label: string; name: string; amt: number; late: number; year?: true }
const bar = (label: string, name: string, ls: CashLine[]): DueBar => ({ label, name, amt: sum(ls), late: sum(ls.filter((l) => l.status === 'late')) });
/** Bars a card has the room to name. */
const MOST = 7;

/**
 * What is owed (`owed`: amounts still to come, of any year) from the year `be` on, the nearest first: its months, the next
 * year's months, then whole years. Never more than MOST: the far years become one, else the next year does; a year with money
 * in most of its months is shown as a year, all twelve in their places.
 */
export function dueBars(owed: CashLine[], be: string): DueBar[] {
  const dated = owed.filter((l) => l.date), first = +be;
  const monthsOf = (y: number) => TH_M.map((m, i) => bar(m, `${MONTHS_TH[i]} ${y}`, dated.filter((l) => +beOf(l.date) === y && +l.date.slice(5, 7) === i + 1)));
  const years = [...new Set(dated.map((l) => +beOf(l.date)))].filter((y) => y > first).sort((a, b) => a - b);
  /** Whole years in `room` bars: the last one holds the rest. */
  const whole = (ys: number[], room: number) =>
    ys.slice(0, room).map((y, i): DueBar => ({ ...(i === room - 1 && ys.length > room ? bar(`${y}+`, `ปี ${y} เป็นต้นไป`, dated.filter((l) => +beOf(l.date) >= y)) : bar(String(y), `ปี ${y}`, dated.filter((l) => +beOf(l.date) === y))), year: true }));
  const has = (b: DueBar) => b.amt > 0;
  const year = monthsOf(first), near = year.filter(has), two = [...near, ...monthsOf(first + 1).filter(has)], later = years.filter((y) => y > first + 1);
  if (two.length + (later.length ? 1 : 0) <= MOST) return [...two, ...whole(later, MOST - two.length)];
  if (near.length + (years.length ? 1 : 0) <= MOST) return [...near, ...whole(years, MOST - near.length)];
  return [...year.map((b, i) => (i % 3 ? { ...b, label: '' } : b)), ...whole(years, 2)];
}

/** What is owed outside the year: before it (all of it late, `years`: the ones it is from), and after it. */
export function owedAround(owed: CashLine[], be: string): { before: number; years: string[]; after: number } {
  const dated = owed.filter((l) => l.date), old = dated.filter((l) => beOf(l.date) < be);
  return { before: sum(old), years: [...new Set(old.map((l) => beOf(l.date)))].sort(), after: sum(dated.filter((l) => beOf(l.date) > be)) };
}

/** The jobs whose money has no date yet, the most money first (`line`: the first of its amounts). */
export function undatedJobs(undated: CashLine[]): { line: CashLine; amt: number }[] {
  const by = new Map<string, CashLine[]>();
  undated.forEach((l) => by.set(l.deal.id, [...(by.get(l.deal.id) || []), l]));
  return [...by.values()].map((ls) => ({ line: ls[0], amt: sum(ls) })).sort((a, b) => b.amt - a.amt);
}

/** Received of the year's money in whole percent: not 100 while some of it is owed, not 0 once some has come in. */
export const gotShare = (got: number, total: number) => (got <= 0 ? 0 : got >= total ? 100 : Math.min(99, Math.max(1, Math.round((got / total) * 100))));

/** How wide a figure is, in its own font size (IBM Plex Sans Thai: a digit 0.6, a comma 0.29): what the big sum is fitted by. */
export const figEm = (fig: string) => [...fig].reduce((a, c) => a + (c === ',' || c === '.' ? 0.29 : 0.6), 0);
