/**
 * What the cards at the top of Cashflow draw beside their sums (components/CashCards.tsx): the money that came in, month by
 * month; when the rest of the year's is due; whose money has no date yet. Pure: the page's own sums and lines in, figures out.
 */
import { MONTHS_TH, nowSlot } from './cashUi';
import { TH_M } from './format';
import { beOf, type CashLine, type CashSum } from './sales';

const sat = (n: number) => Math.round(n * 100) / 100;
const sum = (ls: CashLine[]) => sat(ls.reduce((a, l) => a + l.amt, 0));

/** What came in, month by month: up to the month today is in (or the last one with money in), [] while nothing has. */
export function gotLine(months: CashSum[], year: string, today: string): number[] {
  const now = nowSlot('m', year, today), over = now >= 0 ? now + 1 : year < beOf(today) ? 12 : 0;
  const last = months.reduce((a, m, i) => (m.got > 0 ? i + 1 : a), 0);
  return last ? months.slice(0, Math.max(over, last)).map((m) => m.got) : [];
}

/** A month of the plan: what of it is still to come in, and what of that is late. `label`: its name in short, under the months with
 *  such money; where those are many, under every third month instead, with money or without; '' under the others. `close`: right
 *  after another name, too close where there is little room. */
export interface PlanMonth { name: string; label: string; close: boolean; amt: number; late: number }
/** Money in more months than these: a name under every third. Fewer months than those are not drawn: one alone would be a wall. */
const NAMED = 6, FEWEST = 5;
/** When the rest of the year's money is due: from the month before the first of it to the one after the last, in the year; []
 *  with nothing to come. */
export function planMonths(months: CashSum[], year: string): PlanMonth[] {
  const amts = months.map((m) => sat(m.late + m.wait)), has = amts.flatMap((v, i) => (v > 0 ? [i] : [])), last = months.length - 1;
  if (!has.length) return [];
  let from = Math.max(0, has[0] - 1), to = Math.min(last, has.at(-1)! + 1);
  const fewest = Math.min(FEWEST, months.length), short = () => to - from + 1 < fewest;
  while (short()) {
    if (to < last) to++;
    if (from > 0 && short()) from--;
  }
  const named = (i: number) => (has.length > NAMED ? i % 3 === 0 || i === last : amts[i] > 0);
  let before = -2;
  return months.slice(from, to + 1).map((m, k) => {
    const i = from + k, label = named(i) ? TH_M[i] : '', close = !!label && i - before === 1;
    if (label && !close) before = i;
    return { name: `${MONTHS_TH[i]} ${year}`, label, close, amt: amts[i], late: m.late };
  });
}

/** The jobs whose money has no date yet, the most money first (`line`: the first of its amounts). */
export function undatedJobs(undated: CashLine[]): { line: CashLine; amt: number }[] {
  const by = new Map<string, CashLine[]>();
  undated.forEach((l) => (by.get(l.deal.id) ?? by.set(l.deal.id, []).get(l.deal.id)!).push(l));
  return [...by.values()].map((ls) => ({ line: ls[0], amt: sum(ls) })).sort((a, b) => b.amt - a.amt);
}

/** Received of the year's money in whole percent: not 100 while some of it is owed, not 0 once some has come in. */
export const gotShare = (got: number, total: number) => (got <= 0 ? 0 : got >= total ? 100 : Math.min(99, Math.max(1, Math.round((got / total) * 100))));

/** How wide a figure is, in its own font size (IBM Plex Sans Thai: a digit 0.6, a comma 0.29): what the big sum is fitted by.
 *  Nearly a million's at the least, or "0" would stand larger than any sum. */
export const figEm = (fig: string) => Math.max(4.6, [...fig].reduce((a, c) => a + (c === ',' || c === '.' ? 0.29 : 0.6), 0));
