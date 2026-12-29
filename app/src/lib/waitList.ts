/**
 * The tab Waiting of the Sales Tracker (tabs/SalesWait.tsx; owner, 29 Dec 2569: the customers to contact again come from
 * Waiting, "แต่มันก็จะยาวมากๆ ถ้าเราหาลูกค้า 100 องค์กรต่อวัน", then of the wave of the months "ชอบแบบนี้"): everyone to be
 * contacted on a day to come, however many they are, found by when.
 *
 * Listed: the open jobs whose customer is Waiting (lib/sales.ts custStatus), and the closed jobs kept to be asked again on
 * a day (`again`, lib/recontact.ts). Of every year: the day is often in the next one, and a customer who waits is not
 * dropped by a new year. A joint quotation is one row, its payer's, and counts by its companies.
 * Pure (no engine, no DOM).
 */
import { TH_M, addMonths, daysBetween, dmTh, isoTh } from './format';
import {
  LIST_KEYS, custStatus, dealResult, dealSteps, jointOf, jointRole, listMatch, normSalesFilter, payerDeal, searchOf, waitOf, withActIndex,
  type Deal, type DealStep, type JointGroup, type SalesFilter, type SalesState,
} from './sales';
import { recontactOf } from './recontact';

export interface WaitRow {
  /** whose row it is: the customer's job, a joint quotation's payer, the closed job that is kept */
  d: Deal;
  /** its joint quotation, null for a job of its own */
  g: JointGroup | null;
  /** the customers it stands for: itself, or the companies of the joint quotation that wait (those listed) */
  deals: Deal[];
  /** a closed job kept to be asked again */
  again: boolean;
  /** its result was YES */
  won: boolean;
  /** the day to contact them, '' while none is to come */
  day: string;
  /** a day was set and somebody has contacted them since: it needs a new one */
  used: boolean;
  why: string;
}
/** The customers a row counts for (a joint quotation without companies yet is its payer). */
export const rowN = (r: WaitRow) => Math.max(1, r.deals.length);
export const rowsN = (rows: readonly WaitRow[]) => rows.reduce((a, r) => a + rowN(r), 0);

const isAgain = (s: SalesState, d: Deal) => d.jobStatus === 'closed' && !!recontactOf(s, d);

/** Every job the tab is about, whatever is filtered. */
export const waitDeals = (s: SalesState, today: string): Deal[] =>
  withActIndex(s, () => Object.values(s.deals).filter((d) => (d.jobStatus === 'open' ? custStatus(s, d, today) === 'wait' : isAgain(s, d))));

/** How many customers these jobs stand for, as their rows count them (rowsN of waitRows, without the rows): a joint
 *  quotation by the companies listed; found by its payer alone, by all of it that waits. */
export function custN(s: SalesState, deals: readonly Deal[], today: string): number {
  const by = new Map<Deal, number>();
  for (const x of deals) {
    const d = payerDeal(s, x);
    by.set(d, (by.get(d) || 0) + (x !== d || jointRole(s, d) !== 'header' ? 1 : 0));
  }
  return [...by].reduce((a, [d, n]) => a + Math.max(1, n || waiting(s, jointOf(s, d), today).length), 0);
}
/** The companies of a joint quotation that wait. */
const waiting = (s: SalesState, g: JointGroup | null, today: string) => (g?.members || []).map((m) => m.deal).filter((d) => custStatus(s, d, today) === 'wait');
/** The customers Waiting among these: the number on the tab. */
export const waitN = (s: SalesState, deals: readonly Deal[], today: string) => custN(s, deals.filter((d) => d.jobStatus === 'open'), today);

/** Those that the table's lists (ผู้รับผิดชอบ, บริการ …) and its search leave. Its date, result, quick view and status are
 *  about work under way: not read here. `hay`: what else the search reads for a job. */
export function waitFilter(s: SalesState, f: Partial<Omit<SalesFilter, 'year'>>, today: string, hay?: (d: Deal) => string, all = waitDeals(s, today)): Deal[] {
  const F = normSalesFilter({ year: '', ...f }), lists = LIST_KEYS.filter((k) => F[k]);
  return withActIndex(s, () => {
    const found = searchOf(s, F.q, today, hay);
    return all.filter((d) => lists.every((k) => listMatch(k === 'section' ? payerDeal(s, d) : d, k, F[k]!, s)) && found(d));
  });
}

const byName = new Intl.Collator('th').compare;
/** The rows of these jobs by the day to contact them: the longest past first, those without a day last; one day by name. */
export function waitRows(s: SalesState, deals: readonly Deal[], today: string): WaitRow[] {
  return withActIndex(s, () => {
    const by = new Map<string, WaitRow>();
    for (const x of deals) {
      const d = payerDeal(s, x), again = d.jobStatus === 'closed';
      let r = by.get(d.id);
      if (!r) {
        const w = again ? null : waitOf(s, d, today);
        r = {
          d, g: jointRole(s, d) === 'header' ? jointOf(s, d) : null, deals: [], again, won: dealResult(s, d) === 'YES',
          day: again ? recontactOf(s, d) : w && w.state !== 'used' ? w.day : '', used: w?.state === 'used', why: w?.why || '',
        };
        by.set(d.id, r);
      }
      if (x !== d || !r.g) r.deals.push(x);
    }
    // (found by its payer alone, a joint quotation is there whole)
    by.forEach((r) => r.g && !r.deals.length && (r.deals = waiting(s, r.g, today)));
    return [...by.values()].sort((a, b) => (a.day || '9').localeCompare(b.day || '9') || byName(a.d.client, b.d.client) || a.d.id.localeCompare(b.d.id));
  });
}

/** One place of the wave: those due, a month, what is after the months, those without a day. */
export interface WaitSlot {
  /** 'due' | 'yyyy-mm' | 'later' | 'none' */
  key: string;
  /** under its count */
  name: string;
  /** the year under a month, said once a year */
  sub: string;
  /** over its rows */
  title: string;
  rows: WaitRow[];
  /** its customers */
  n: number;
}
export interface WaitSlots { due: WaitSlot; months: WaitSlot[]; none: WaitSlot }
/** This month and the twelve after it. */
const MONTHS = 13;
const be = (ym: string) => String(+ym.slice(0, 4) + 543);

/** The month after them. */
const endOf = (today: string) => addMonths(today.slice(0, 7) + '-01', MONTHS).slice(0, 7);
/** The place of the wave that holds a day; '' for none (the one the tab opens on by itself). */
export const placeOf = (day: string, today: string, end = endOf(today)) => (!day ? '' : day <= today ? 'due' : day.slice(0, 7) < end ? day.slice(0, 7) : 'later');
/** The tab, opened from another page at a day: everyone in it (or `who`'s), whatever the table was filtered by, so that whom
 *  the link spoke of is there. */
export const waitLink = (today: string, day = '', who = '') => ({ slView: 'wait' as const, slWait: placeOf(day, today), slWaitKind: '' as const, slF: who ? { resp: { v: [who] } } : {} });

export function waitSlots(rows: readonly WaitRow[], today: string): WaitSlots {
  const at = new Map<string, WaitRow[]>(), first = today.slice(0, 7) + '-01', end = endOf(today);
  for (const r of rows) {
    const k = placeOf(r.day, today, end) || 'none', l = at.get(k);
    if (l) l.push(r);
    else at.set(k, [r]);
  }
  const slot = (key: string, name: string, title = name, sub = ''): WaitSlot => ({ key, name, sub, title, rows: at.get(key) || [], n: rowsN(at.get(key) || []) });
  const months = Array.from({ length: MONTHS }, (_, i) => {
    const k = addMonths(first, i).slice(0, 7), name = TH_M[+k.slice(5) - 1];
    return slot(k, name, `${name} ${be(k)}`, !i || k.endsWith('-01') ? be(k) : '');
  });
  const from = end.endsWith('-01') ? `ปี ${be(end)}` : `${TH_M[+end.slice(5) - 1]} ${be(end)}`;
  return { due: slot('due', 'ถึงวันติดต่อ'), months: [...months, slot('later', 'ถัดไป', from + ' เป็นต้นไป', be(end))], none: slot('none', 'ยังไม่ใส่วัน') };
}
/** In the order they are to be seen to: those due, those without a day (nothing will remind of them until they have one), then
 *  each month as it comes. */
const slotsOf = (w: WaitSlots) => [w.due, w.none, ...w.months];
/** The first of them with anyone in it, that is not `but`. */
export const nextSlot = (w: WaitSlots, but = '') => slotsOf(w).find((x) => x.rows.length && x.key !== but);
/** What the tab opens on. */
export const openKey = (w: WaitSlots) => nextSlot(w)?.key || 'due';
/** The one picked; one that is not there (a month gone by) is the one the tab opens on. */
export function slotOf(w: WaitSlots, key: string): WaitSlot {
  const all = slotsOf(w), open = openKey(w);
  return all.find((x) => x.key === key) || all.find((x) => x.key === open)!;
}

/** Which place of the wave is open (`key`, '' while nobody is in any), and what that was worked out for: the filters (`at`)
 *  and the one pressed (`want`). */
export interface HeldSlot { at: string; want: string; key: string }
/** The one pressed, else the one the tab opens on; filters that leave nobody in it open one that has somebody. Worked out
 *  again only for other filters or another press: whoever works through a list to its end is not moved to another month. */
export function holdSlot(was: HeldSlot | null, at: string, want: string, w: WaitSlots): HeldSlot {
  if (was?.key && was.at === at && was.want === want) return was;
  const some = slotsOf(w).filter((x) => x.rows.length);
  return { at, want, key: (some.find((x) => x.key === want) || some[0])?.key || '' };
}

/** The rows of a list, one day after another: a day is said once, before its rows. Each without a day stands by itself, as
 *  each has its own to be set. `at`: the place of its first row in the list. */
export function dayGroups(rows: readonly WaitRow[]): { day: string; at: number; rows: WaitRow[] }[] {
  const out: { day: string; at: number; rows: WaitRow[] }[] = [];
  rows.forEach((r, i) => {
    const last = out[out.length - 1];
    if (last && r.day && last.day === r.day) last.rows.push(r);
    else out.push({ day: r.day, at: i, rows: [r] });
  });
  return out;
}

/** A day in words where the list says it: how long past it is, today, or the day (its year when it is neither this one nor
 *  the next). */
export function whenOf(day: string, today: string): { text: string; tone: 'late' | 'now' | '' } {
  if (!day) return { text: '', tone: '' };
  const n = daysBetween(day, today);
  if (n > 0) return { text: `เลยมา ${n} วัน`, tone: 'late' };
  return n === 0 ? { text: 'วันนี้', tone: 'now' } : { text: +day.slice(0, 4) - +today.slice(0, 4) > 1 ? isoTh(day) : dmTh(day), tone: '' };
}
/** What a row waits for: what a person wrote, or of a kept job the work it may bring again. */
export const whatFor = (r: WaitRow) => (r.again ? (r.won ? `ต่องาน | ได้งานปี ${r.d.year}` : `ปิดงานปี ${r.d.year}`) : r.why.trim());

/** The last thing noted of a job, for a row where nobody wrote what it waits for: its contacts and its steps' notes, the
 *  newest first; those without a day (a file's) after them, the latest step's first. Not its result nor its payments. */
export function noteOf(s: SalesState, d: Deal, today: string): DealStep | null {
  const { steps, other } = dealSteps(s, d, today);
  const said = steps.filter((x) => x.kind !== 'pay' && x.kind !== 'close').reverse().flatMap((x) => [...x.entries.map((y) => (y.act ? { d: y.d, n: y.act.note } : y.step!)), x.own]);
  return [...said, ...other.acts.map((a) => ({ d: a.d, n: a.note }))]
    .map((x) => ({ d: x.d, n: x.n.trim() }))
    .reduce<DealStep | null>((m, x) => (x.n && (!m || x.d > m.d) ? x : m), null);
}
