/**
 * What the page of one consulting project draws (tabs/Consult.tsx; owner, 29 Dec 2569, of the page before it: "เส้น timeline
 * ไม่สวยเลย"), worked out from its plan: the time the plan is drawn over, the bars of each phase and task on it and what is said
 * beside them, the work of the whole project as planned and as done, and the few words for its days. Figures and rules are
 * lib/consult's.
 */
import { TH_M, addDays, daysBetween, dmTh, dow, fmtN } from './format';
import { actualSpan, dueWords, planPct, taskState, type Phase, type Project, type ProjectView, type Task, type TaskState } from './consult';

const be = (iso: string) => String(+iso.slice(0, 4) + 543);
/** A day in few words, its year only where it is not this one: "7 ก.พ.", "7 ก.พ. 70". */
export const dayShort = (iso: string, today: string) => dmTh(iso) + (iso.slice(0, 4) === today.slice(0, 4) ? '' : '\u00a0' + be(iso).slice(-2));
/** From one day to another, what they share said once: "7 ก.พ.", "13 ถึง 15 ก.พ.", "28 ก.พ. ถึง 8 ก.ค."; `today`: and each year
 *  that is not this one ("15 พ.ย. 71 ถึง 13 ม.ค. 72"). */
export function spanShort(a: string, b: string, today?: string): string {
  const day = (d: string) => (today ? dayShort(d, today) : dmTh(d));
  if (a === b) return day(a);
  return a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)} ถึง ${day(b)}` : `${today && a.slice(0, 4) === b.slice(0, 4) ? dmTh(a) : day(a)} ถึง ${day(b)}`;
}

/** One name on the head of the plan's time: its first day, where that stands (0 to 100), its words, and the year where that begins.
 *  `spare`: one of those that go where there is little room, and the room it has (0 to 1 of the time). */
export interface PlanTick { day: string; at: number; label: string; year?: string; spare?: number }
export interface PlanScale { from: string; to: string; days: number; unit: 'week' | 'month'; ticks: PlanTick[]; at: (iso: string) => number }

/** A plan this short is drawn by the week: on whole months its days would be too thin to see. */
const WEEKS_UNDER = 63;
/** The room a name of the time needs before the plan's end. */
const NAME = 6;
/** From a plan this long on, its days are said with their year: a day and its month come twice. */
export const YEARS_FROM = 366;
/** How far apart two names have to stand on the narrowest screen: a month; one with its year, or the day a week begins. */
const NEAR = 15, NEAR_LONG = 22;
/**
 * The time a plan is drawn over: whole months from its first day to its last, or whole weeks when it is short. The days the
 * work took are on it too, also those before the plan or after it, up to today where it goes on.
 */
export function planScale(phases: Phase[], today: string): PlanScale {
  const ts = phases.flatMap((p) => p.tasks), real = ts.map((t) => worked(t, today)).filter((x) => x !== null);
  const first = [...ts.map((t) => t.start), ...real.map((x) => x.from)].sort()[0], last = [...ts.map((t) => t.end), ...real.map((x) => x.to)].sort().at(-1)!;
  const week = daysBetween(first, last) < WEEKS_UNDER;
  const from = week ? addDays(first, -((dow(first) + 6) % 7)) : first.slice(0, 8) + '01';
  const to = week ? addDays(last, (7 - dow(last)) % 7) : new Date(Date.UTC(+last.slice(0, 4), +last.slice(5, 7), 0)).toISOString().slice(0, 10);
  const days = daysBetween(from, to) + 1, at = (iso: string) => (daysBetween(from, iso) / days) * 100;
  const starts: string[] = [];
  if (week) for (let d = from; d <= to; d = addDays(d, 7)) starts.push(d);
  else for (let [y, m] = from.split('-').map(Number); ; m >= 12 ? ([y, m] = [y + 1, 1]) : m++) {
    const d = `${y}-${String(m).padStart(2, '0')}-01`;
    if (d > to) break;
    starts.push(d);
  }
  // a long plan names every second or third month, or half a year; the first days of more than six weeks are too long to stand side by side
  const n = starts.length, step = week ? (n <= 6 ? 1 : 2) : n <= 12 ? 1 : n <= 24 ? 2 : n <= 36 ? 3 : 6;
  // (a name that would run past the end of the plan is left out, its line stays)
  const ticks = starts.filter((_, i) => i % step === 0).map((d, i, all): PlanTick => (100 - at(d) < NAME ? { day: d, at: at(d), label: '' } : {
    day: d, at: at(d), label: week ? dmTh(d) : TH_M[+d.slice(5, 7) - 1], ...(!i || d.slice(0, 4) !== all[i - 1].slice(0, 4) ? { year: be(d) } : {}),
  }));
  // where there is little room these stay: the names a year begins at, then those of the others that stand clear of them and of the end
  const named = ticks.filter((k) => k.label), near = week || days >= YEARS_FROM ? NEAR_LONG : NEAR, stay: PlanTick[] = [];
  for (const k of [...named.filter((x) => x.year), ...named]) if (100 - k.at >= near && stay.every((x) => Math.abs(x.at - k.at) >= near)) stay.push(k);
  const gap = Math.min(...named.slice(1).map((k, i) => k.at - named[i].at));
  for (const k of named) if (!stay.includes(k)) k.spare = Math.min(gap, 100 - k.at) / 100;
  return { from, to, days, unit: week ? 'week' : 'month', ticks, at };
}

/** Some days on the plan's time, in % of that time. `over`: they are over by today, so a bar drawn longer than they are, to be
 *  seen, does not reach past today. */
export interface PlanBar { left: number; width: number; over: boolean }
/** The bars of a row. Work still open: `plan`, the days it has, pale, and as much of it deep as is done (`part`, 0 to 1), so what
 *  goes as planned is deep up to today and what is behind stops short of today. Work that is done, or late and running on to
 *  today: `real`, the days it took, deep, and `under` it a thin one of its plan where the two are plainly apart. (Late and not
 *  begun as far as anyone has said: `plan` alone.) */
export interface PlanBars { plan?: PlanBar; part?: number; real?: PlanBar; under?: PlanBar }
/** A task on the plan's time. */
export interface PlanMark {
  bars: PlanBars;
  state: TaskState;
  /** its days in words: those of its plan, which say when it is due; once it is done, those it really took, as far as they were said */
  when: string;
  /** what is not as planned and still to be done: "เลยกำหนด 11 วัน", "ครบกำหนดวันนี้", "ช้ากว่าแผน 20%" */
  say: string;
  /** where its words stand: right of its bars, left of them where there is no room, or below them where neither side has any, not
   *  even for `say` alone */
  side: 'l' | 'r' | 'below';
  /** all of it, on pointing */
  tip: string;
}
/** How far apart the plan's days and the real ones have to be seen, in % of the time, for both to be drawn: closer, the eye takes
 *  them for the same. */
const APART = 3;
/** The room of the plan's time, in em of the words beside its bars, where it has the least beside its list; and the least a bar is
 *  drawn as (`--min`, proj.css). */
export const ROOM = 27;
const LEAST = 1.7;
/** How wide a letter is, in em, as measured of those the words beside the bars are made of; any other: 0.61. */
const WIDE: [RegExp, number][] = [[/[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/, 0], [/\s/, 0.24], [/[.,]/, 0.28], [/เ/, 0.32], [/[าำ]/, 0.48], [/[พผ]/, 0.72], [/%/, 0.93]];
/** How much room some words need, in em of their own size, with the edge round them (proj.css) and a little to spare. */
export const wide = (t: string) => (t ? +[...t].reduce((n, c) => n + (WIDE.find(([x]) => x.test(c))?.[1] ?? 0.61), 0.8).toFixed(2) : 0);

/** Today on the plan's time: the end of its day, up to which every figure counts. */
export const nowAt = (s: PlanScale, today: string) => s.at(today) + 100 / s.days;
/** The bar of some days, from the first to the last. */
const barOf = (s: PlanScale, from: string, to: string, today: string): PlanBar => ({ left: s.at(from), width: ((daysBetween(from, to) + 1) / s.days) * 100, over: to <= today });
/** Where bars are seen to begin and end, together (ProjPlan draws them so). */
function seen(now: number, room: number, ...bars: (PlanBar | undefined)[]): [from: number, to: number] {
  const at = bars.filter((x) => x !== undefined).map((x) => { const w = Math.max(x.width, (LEAST / room) * 100), l = Math.min(x.left, (x.over ? Math.min(100, now) : 100) - w); return [l, l + w]; });
  return [Math.min(...at.map((x) => x[0])), Math.max(...at.map((x) => x[1]))];
}
/** The bars of work on the days it took. */
function tookBars(plan: PlanBar, real: PlanBar, now: number, room: number): PlanBars {
  const a = seen(now, room, plan), b = seen(now, room, real);
  return { real, ...(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) >= APART ? { under: plan } : {}) };
}
/** How far some tasks are on the days of their plan, 0 to 1 of these: up to where the plan has as much done as is done. Where it has
 *  that for days on end: today if that is one of them, else the one nearest to it. */
function daysDone(ts: Task[], from: string, to: string, today: string): number {
  // what the plan has done after so many of its days: it never falls
  const all = daysBetween(from, to) + 1, by = (days: number) => mean(ts, (t) => planPct(t, addDays(from, days - 1)));
  const now = Math.max(0, Math.min(all, daysBetween(from, today) + 1)), done = mean(ts, (t) => Math.min(1, t.pr)), due = by(now), late = done < due;
  if (Math.abs(done - due) < 1e-6) return now / all;
  let [lo, hi] = late ? [0, now] : [now, all];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (late ? by(mid) <= done + 1e-6 : by(mid) < done - 1e-6) lo = mid;
    else hi = mid;
  }
  // … and the part of the day between the two
  const a = by(lo), b = by(hi);
  return (lo + (b > a ? Math.max(0, Math.min(1, (done - a) / (b - a))) : 0)) / all;
}
/** The bars of a phase. */
export function phaseBars(ph: Phase, v: { from: string; to: string; pct: number }, s: PlanScale, today: string, room = ROOM): PlanBars {
  const plan = barOf(s, v.from, v.to, today), took = v.pct >= 1 ? workDays(ph.tasks, today) : null;
  if (took) return tookBars(plan, barOf(s, took.from, took.to, today), nowAt(s, today), room);
  return v.pct > 0 ? { plan, part: daysDone(ph.tasks, v.from, v.to, today) } : { plan };
}

/** … and those of a task, with its words. `room`: how much the time has, in em of these. */
export function planMark(t: Task, s: PlanScale, today: string, hold: boolean, room = ROOM): PlanMark {
  const state = taskState(t, today, hold), a = actualSpan(t, today), late = state === 'late', now = nowAt(s, today), plan = barOf(s, t.start, t.end, today);
  // what is late runs on to today, once it has begun; what nobody gave real days was done on those of its plan
  const took = late && (a || t.pr) ? barOf(s, a ? a.from : t.start, today, today) : state === 'done' ? (a ? barOf(s, a.from, a.to, today) : plan) : null;
  const bars: PlanBars = took ? tookBars(plan, took, now, room) : { plan, ...(t.pr > 0 ? { part: t.pr } : {}) };
  const pr = Math.round(t.pr * 100), due = Math.round((t.prPlan ?? t.pr) * 100), over = t.aEnd ? daysBetween(t.end, t.aEnd) : 0;
  const say = hold || state === 'done' ? '' : late || t.end === today ? dueWords(t.end, today) : pr < due ? `ช้ากว่าแผน ${due - pr}%` : '';
  const span = (x: string, y: string) => spanShort(x, y, s.days >= YEARS_FROM ? today : undefined), when = a && t.aEnd && state === 'done' ? span(a.from, a.to) : span(t.start, t.end);
  const [left, end] = seen(now, room, bars.plan, bars.real, bars.under), right = 100 - end;
  // beside its bars: all its words, or at least what has to be said (the days go then, proj.css); else below them, never on them
  const beside = (em: number) => { const n = ((em + 0.35) / room) * 100; return right >= n ? 'r' : left >= n ? 'l' : null; };
  return {
    bars, state, when, say, side: beside(wide(when) + wide(say)) ?? (say ? beside(wide(say)) : null) ?? 'below',
    tip: [
      `${t.wbs} ${t.name}`, `แผน ${span(t.start, t.end)}`, a && (t.aEnd || state !== 'done' ? `จริง ${span(a.from, a.to)}${t.aEnd ? '' : ' (ยังไม่เสร็จ)'}` : `เริ่มจริง ${span(a.from, a.from)}`),
      over > 0 && `ช้ากว่าแผน ${fmtN(over)} วัน`, due > 0 && untold(t) ? 'ยังไม่มีใครใส่ผลจริง' : `คืบหน้า ${pr}%`,
    ].filter(Boolean).join(' | '),
  };
}

// ---- the whole work, planned and real (owner, 29 Dec 2569: "ผู้บริหารต้องการเห็นเป็นผลงานรวม actual plan")

const mean = (ts: Task[], f: (t: Task) => number) => (ts.length ? ts.reduce((n, t) => n + f(t), 0) / ts.length : 0);
/** Nobody has said yet how far a task really is, nor on what days it was worked on: its 0% is none that was put. */
export const untold = (t: Task) => !t.prSet && !t.aStart && !t.aEnd;
/** How much of a task its plan has for today (0 to 1). */
export const planNow = (t: Task, today: string) => t.prPlan ?? planPct(t, today);
/** … and of some tasks together, as projectView() says how far they are. */
export const planOf = (ts: Task[], today: string) => mean(ts, (t) => planNow(t, today));
/** How far the plan says the whole project should be by today (0 to 1), as projectView().progress says how far it is. */
export const planProgress = (p: Project, today: string) => planOf(p.phases.flatMap((ph) => ph.tasks), today);

/** The days worked on a task up to today: the real ones where they are known, else those of its plan that are over. Null where
 *  nothing is done. */
function worked(t: Task, today: string): { from: string; to: string } | null {
  const a = actualSpan(t, today);
  if (a || !t.pr) return a;
  return { from: t.start < today ? t.start : today, to: t.pr >= 1 && t.end < today ? t.end : today };
}
/** … on some tasks together: from the first of them to the last. */
export function workDays(ts: Task[], today: string): { from: string; to: string } | null {
  const w = ts.map((t) => worked(t, today)).filter((x) => x !== null);
  return w.length ? { from: w.map((x) => x.from).sort()[0], to: w.map((x) => x.to).sort().at(-1)! } : null;
}
/** How much of a task was done by the end of a day gone by (0 to 1): evenly over the days worked on it. On `today`, what the
 *  page says now. */
export function doneBy(t: Task, d: string, today: string): number {
  if (d >= today) return Math.min(1, t.pr);
  const w = worked(t, today);
  return !w || d < w.from ? 0 : d >= w.to ? Math.min(1, t.pr) : (Math.min(1, t.pr) * (daysBetween(w.from, d) + 1)) / (daysBetween(w.from, w.to) + 1);
}
/** A point: how much of the plan's time is over, and how much of the work is done, both 0 to 100. */
export type WorkPoint = [x: number, y: number];
/** The work of the whole project over its time: as planned, to its end, and as done, up to today. A point at the end of each
 *  stretch the time is named by, and today (`days`: what day each point after the first is; `next`: where the work would
 *  stand at the point after today if it went on as planned, for the lean of its line). */
export function workLines(p: Project, s: PlanScale, today: string): { days: string[]; plan: WorkPoint[]; real: WorkPoint[]; next?: WorkPoint } {
  const ts = p.phases.flatMap((ph) => ph.tasks), till = today < s.to ? today : s.to;
  const days = [...new Set([...s.ticks.slice(1).map((k) => addDays(k.day, -1)), ...(till >= s.from ? [till] : []), s.to])].sort();
  const line = (ds: string[], f: (t: Task, d: string) => number): WorkPoint[] => [[0, 0], ...ds.map((d): WorkPoint => [d === s.to ? 100 : s.at(d) + 100 / s.days, mean(ts, (t) => f(t, d)) * 100])];
  const plan = line(days, planPct), real = till < s.from ? [] : line(days.filter((d) => d <= till), (t, d) => doneBy(t, d === till ? today : d, today)), n = real.length, on = n ? plan[n] : undefined;
  return { days, plan, real, ...(on ? { next: [on[0], Math.min(100, real[n - 1][1] + on[1] - plan[n - 1][1])] } : {}) };
}
/** A soft line up through points that never fall, as an SVG path on a box of 100 by 100: through each of them, and never out of
 *  the room between two neighbours (a monotone cubic). `next`: a point after the last, not drawn, which the line leans to. */
export function risePath(drawn: WorkPoint[], next?: WorkPoint): string {
  if (drawn.length < 2) return '';
  const pts = next ? [...drawn, next] : drawn;
  const w = pts.slice(1).map(([x], i) => x - pts[i][0]), up = pts.slice(1).map(([, y], i) => (y - pts[i][1]) / w[i]), last = up.length, r = (n: number) => +n.toFixed(2);
  const lean = pts.map((_, i) => (!i ? up[0] : i === last ? up[last - 1] : up[i - 1] * up[i] <= 0 ? 0 : (3 * (w[i - 1] + w[i])) / ((2 * w[i] + w[i - 1]) / up[i - 1] + (w[i] + 2 * w[i - 1]) / up[i])));
  return `M${r(pts[0][0])} ${r(100 - pts[0][1])}` + drawn.slice(1).map(([x, y], i) => {
    const [x0, y0] = pts[i], t = w[i] / 3;
    return `C${r(x0 + t)} ${r(100 - y0 - lean[i] * t)} ${r(x - t)} ${r(100 - y + lean[i + 1] * t)} ${r(x)} ${r(100 - y)}`;
  }).join('');
}

/** Is it a project under way of which nobody has said anything yet: no figure and no real day on any task? */
export const allUntold = (p: Project) => p.status === 'going' && p.phases.every((ph) => ph.tasks.every(untold));
/** The project against its plan, in words: "ช้ากว่าแผน 4%", "เร็วกว่าแผน 19%", "ตามแผน"; none where there is nothing to say (on
 *  hold, done, not begun and not due to, or nobody has said anything and its plan has nothing done yet). */
export function againstPlan(p: Project, v: ProjectView, today: string): string {
  if (p.status === 'hold' || p.status === 'done') return '';
  const is = Math.round(v.progress * 100), plan = Math.round(planProgress(p, today) * 100);
  if (is === plan) return p.status === 'going' && !allUntold(p) ? 'ตามแผน' : '';
  return is < plan ? `ช้ากว่าแผน ${plan - is}%` : `เร็วกว่าแผน ${is - plan}%`;
}

/** The days of the project from today, in words. */
export function daysWords(p: Pick<Project, 'status'>, v: Pick<ProjectView, 'from' | 'to'>, today: string): string {
  if (p.status === 'done') return 'เสร็จครบทุกงาน';
  if (p.status === 'hold') return 'พักไว้';
  const toStart = daysBetween(today, v.from), left = daysBetween(today, v.to);
  if (toStart > 0 && p.status === 'open') return `เริ่มในอีก ${fmtN(toStart)} วัน`;
  return left > 0 ? `เหลืออีก ${fmtN(left)} วัน` : left === 0 ? 'ครบกำหนดวันนี้' : `เลยวันเสร็จตามแผน ${fmtN(-left)} วัน`;
}
