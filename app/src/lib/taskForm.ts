/**
 * The form of a task on the plan of a consulting project (tabs/Consult's TaskEditor): what it holds, how its fields go together,
 * and what of it is sent. How much of a task is done and the days it was worked on tell of the same work, so one brings the other
 * along: work begun has a day it began on, work that is done one it was finished on. What the form put by itself goes away again
 * by itself; a day someone recorded is never moved. And only what was changed in it is sent, so that a form left open does not
 * undo what a teammate has changed in the meantime.
 */
import { addDays, daysBetween } from './format';
import type { Project, Task, TaskChange } from './consult';

/** `put`: the figure someone put, 0 to 100; null while nobody has. `auto`: the form put the day it began on, nobody else. */
export interface TaskForm { start: string; end: string; owner: string; put: number | null; aStart: string; aEnd: string; auto?: true }

export const formOf = (t: Task): TaskForm => ({ start: t.start, end: t.end, owner: t.owner, put: t.prSet ? Math.round(t.pr * 100) : null, aStart: t.aStart || '', aEnd: t.aEnd || '' });

/** How much of it is done as the form stands, in %: all of it once there is a day it was finished on. */
export const doneOf = (f: TaskForm) => (f.aEnd ? 100 : f.put ?? 0);

/** A figure put, null: the field was emptied. `was`: the task as it was opened. */
export function putFigure(f: TaskForm, was: TaskForm, x: number | null, today: string): TaskForm {
  const put = x == null || !isFinite(x) ? null : Math.max(0, Math.min(100, Math.round(x)));
  const aEnd = put === 100 ? f.aEnd || was.aEnd || today : '', auto = put ? f.auto || !f.aStart : false;
  return tidy({ ...f, put, aEnd, aStart: put ? f.aStart || today : f.auto ? '' : f.aStart }, auto);
}
/** The day it was finished on put, or taken away (''). */
export const putEnd = (f: TaskForm, v: string) => tidy({ ...f, aEnd: v }, !!f.auto);
/** … and the day it began on, by hand. */
export const putStart = (f: TaskForm, v: string) => tidy({ ...f, aStart: v }, false);
export const clearDays = (f: TaskForm) => tidy({ ...f, aStart: '', aEnd: '' }, false);
/** (a first day that the form put is never after the last) */
function tidy({ auto: _, ...f }: TaskForm, auto: boolean): TaskForm {
  return auto ? { ...f, aStart: f.aEnd && f.aEnd < f.aStart ? f.aEnd : f.aStart, auto } : f;
}

/** What keeps it from being saved, in words ('': nothing). */
export function formBad(f: TaskForm, today: string): string {
  if (f.end < f.start || (f.aStart && f.aEnd && f.aEnd < f.aStart)) return 'วันเสร็จต้องไม่ก่อนวันเริ่ม';
  return f.aStart > today || f.aEnd > today ? 'วันจริงต้องไม่เกินวันนี้' : '';
}

/** The tasks that come after one, by the end it had when it was opened (`was`), and are not done. */
export const tasksAfter = (p: Project, wbs: string, was: TaskForm) => p.phases.flatMap((ph) => ph.tasks).filter((x) => x.wbs !== wbs && x.start > was.end && x.pr < 1);
/** By how many days its end was moved here. */
export const movedBy = (was: TaskForm, f: TaskForm) => daysBetween(was.end, f.end);
/** What is sent (engine.setTasks): of the task what was changed here, and with it the days of those that move along (`after`). */
export function changesOf(wbs: string, was: TaskForm, f: TaskForm, after: Task[]): TaskChange[] {
  const c: TaskChange = { wbs }, by = movedBy(was, f), fig = (x: TaskForm) => (x.put == null ? null : doneOf(x) / 100);
  if (f.start !== was.start || f.end !== was.end) [c.start, c.end] = [f.start, f.end];
  if (f.owner !== was.owner) c.owner = f.owner;
  if (fig(f) !== fig(was)) c.pr = fig(f);
  if (f.aStart !== was.aStart) c.aStart = f.aStart;
  if (f.aEnd !== was.aEnd) c.aEnd = f.aEnd;
  return [c, ...(by ? after.map((x) => ({ wbs: x.wbs, start: addDays(x.start, by), end: addDays(x.end, by) })) : [])];
}
