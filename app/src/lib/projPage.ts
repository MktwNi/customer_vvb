/**
 * What the page of one consulting project draws (tabs/Consult.tsx; owner, 29 Dec 2569, of the page before it: "เส้น timeline
 * ไม่สวยเลย"), worked out from its plan: the time the plan is drawn over, where each task stands on it and what is said beside
 * its mark, the work of the whole project as planned and as done, and the few words for its days. Figures and rules are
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
 * work really took are on it too, also those before the plan or after it.
 */
export function planScale(phases: Phase[], today: string): PlanScale {
  const ts = phases.flatMap((p) => p.tasks), real = ts.map((t) => actualSpan(t, today)).filter((x) => x !== null);
  const first = [...ts.map((t) => t.start), ...real.map((x) => x.from)].sort()[0], last = [...ts.map((t) => t.end), ...real.map((x) => x.to)].sort().at(-1)!;
  const week = daysBetween(first, last) < WEEKS_UNDER;
  const from = week ? addDays(first, -((dow(first) + 6) % 7)) : first.slice(0, 8) + '01';
  const to = week ? addDays(last, (7 - dow(last)) % 7) : new Date(Date.UTC(+last.slice(0, 4), +last.slice(5, 7), 0)).toISOString().slice(0, 10);
  const days = daysBetween(from, to) + 1, at = (iso: string) => (daysBetween(from, iso) / days) * 100;
  const starts: string[] = [];
  if (week) for (let d = from; d <= to; d = addDays(d, 7)) starts.push(d);
  else for (let [y, m] = from.split('-').map(Number); ; m === 12 ? ([y, m] = [y + 1, 1]) : m++) {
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

/** A task on the plan's time, all of it in % of that time. */
export interface PlanMark {
  /** its days: those it really took once they are known, else those of the plan */
  left: number; width: number;
  /** so few days that it is drawn as a dot, on the middle of them */
  dot: boolean;
  /** where the line from the task before it comes in, and where the one to the next goes out */
  into: number; out: number;
  /** the plan's own days, where the real ones are plainly others */
  plan?: { left: number; width: number };
  /** where its words stand: right of it, left of it where there is no room, or on a bar that leaves no room at either end */
  side: 'l' | 'r' | 'on';
  state: TaskState;
  /** how much of its mark is over by today (0 to 1): deep, the rest pale as all that is still to come */
  fill: number;
  /** its days in words */
  when: string;
  /** what is not as planned and still to be done: "เลยกำหนด 11 วัน", "ช้ากว่าแผน 20%" */
  say: string;
  /** all of it, on pointing */
  tip: string;
}
/** Shorter than this, a task is a dot. */
const DOT = 4.4;
/** The plan's own days are drawn beside the real ones from this far apart: closer, the eye takes them for the same. */
const APART = 3;
/** The room that the days in words need, with their years, and with what is not as planned after them. */
const ROOM = 27, ROOM_YEARS = 40, ROOM_SAY = 44;

export function planMark(t: Task, s: PlanScale, today: string, hold: boolean): PlanMark {
  const state = taskState(t, today, hold), a = actualSpan(t, today);
  const box = (f: string, e: string) => ({ left: s.at(f), width: ((daysBetween(f, e) + 1) / s.days) * 100 });
  const [f, e] = a ? [a.from, a.to] : [t.start, t.end], own = box(f, e), end = own.left + own.width, plan = box(t.start, t.end);
  const dot = own.width < DOT, mid = own.left + own.width / 2;
  const pr = Math.round(t.pr * 100), due = Math.round((t.prPlan ?? t.pr) * 100), over = t.aEnd ? daysBetween(t.end, t.aEnd) : 0;
  const say = state === 'late' ? dueWords(t.end, today) : state === 'going' && t.prSet && pr < due && !hold ? `ช้ากว่าแผน ${due - pr}%` : '';
  const long = s.days >= YEARS_FROM, span = (x: string, y: string) => spanShort(x, y, long ? today : undefined);
  const need = (say ? ROOM_SAY : ROOM) + (long ? ROOM_YEARS - ROOM : 0), left = own.left, right = 100 - end;
  return {
    ...own, dot, into: dot ? mid : left + 1, out: dot ? mid : end - 1, state, when: span(f, e), say,
    fill: state === 'todo' ? 0 : state !== 'going' || a ? 1 : Math.min(1, Math.max(0, (s.at(today) + 100 / s.days - left) / own.width)),
    ...(a && Math.max(Math.abs(plan.left - left), Math.abs(plan.left + plan.width - end)) >= APART ? { plan } : {}),
    side: right >= need ? 'r' : left >= need ? 'l' : own.width >= need ? 'on' : right >= left ? 'r' : 'l',
    tip: [
      `${t.wbs} ${t.name}`, `แผน ${span(t.start, t.end)}`, a && `จริง ${span(f, e)}${t.aEnd ? '' : ' (ยังไม่เสร็จ)'}`,
      over > 0 && `ช้ากว่าแผน ${fmtN(over)} วัน`, `คืบหน้า ${pr}% ${t.prSet ? 'ใส่เอง' : 'คิดจากวันตามแผน'}`,
    ].filter(Boolean).join(' | '),
  };
}

// ---- the whole work, planned and real (owner, 29 Dec 2569: "ผู้บริหารต้องการเห็นเป็นผลงานรวม actual plan")

const mean = (ts: Task[], f: (t: Task) => number) => (ts.length ? ts.reduce((n, t) => n + f(t), 0) / ts.length : 0);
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
/** How much of a task was done by the end of a day gone by (0 to 1): evenly over the days worked on it; as its plan has it
 *  where nobody said otherwise. On `today`, what the page says now. */
export function doneBy(t: Task, d: string, today: string): number {
  if (d >= today) return Math.min(1, t.pr);
  if (!t.prSet && !t.aStart && !t.aEnd) return planPct(t, d);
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

/** The project against its plan, in words: "ช้ากว่าแผน 4%", "เร็วกว่าแผน 19%", "ตามแผน"; none where there is nothing to say
 *  (on hold, done, or not begun and not due to). While nobody has said how far any task really is, the work is counted as its
 *  plan has it, and that is said, not "ตามแผน". */
export function againstPlan(p: Project, v: ProjectView, today: string): string {
  if (p.status === 'hold' || p.status === 'done') return '';
  if (p.status === 'going' && !p.phases.some((ph) => ph.tasks.some((t) => t.prSet || t.aStart || t.aEnd))) return 'ยังไม่มีใครใส่ผลจริง นับตามแผน';
  const is = Math.round(v.progress * 100), plan = Math.round(planProgress(p, today) * 100);
  if (is === plan) return p.status === 'going' ? 'ตามแผน' : '';
  return is < plan ? `ช้ากว่าแผน ${plan - is}%` : `เร็วกว่าแผน ${is - plan}%`;
}

/** The days of the project from today, in words. */
export function daysWords(p: Project, v: ProjectView, today: string): string {
  if (p.status === 'done') return 'เสร็จครบทุกงาน';
  if (p.status === 'hold') return 'พักไว้';
  const toStart = daysBetween(today, v.from), left = daysBetween(today, v.to);
  if (toStart > 0) return `เริ่มในอีก ${fmtN(toStart)} วัน`;
  return left > 0 ? `เหลืออีก ${fmtN(left)} วัน` : left === 0 ? 'ครบกำหนดวันนี้' : `เลยวันเสร็จตามแผน ${fmtN(-left)} วัน`;
}
