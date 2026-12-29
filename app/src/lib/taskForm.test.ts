/** The form of a task of a consulting project (lib/taskForm.ts): how its figure and its real days go together, and what of it is sent. Made-up plans. */
import { describe, expect, it } from 'vitest';
import { addDays } from './format';
import { makeProject, recToProject, type Task, type TaskProg } from './consult';
import { changesOf, clearDays, doneOf, formBad, formOf, putEnd, putFigure, putStart, tasksAfter, type TaskForm } from './taskForm';

const TODAY = '2026-12-29', AT = '2026-10-01T03:00:00.000Z';
const project = (prog: Record<string, Partial<TaskProg>> = {}) =>
  recToProject(makeProject({ id: 'p1', name: 'โครงการตัวอย่าง', client: 'บริษัท ตัวอย่าง จำกัด', gid: null, deal: '', owner: 'ก', tpl: 'cfo', start: '2026-12-07', budget: 0, at: AT, by: 'ก' }), Object.fromEntries(Object.entries(prog).map(([wbs, p]) => [`p1/${wbs}`, { pr: 0, set: false, at: AT, by: 'ก', ...p }])), TODAY);
const task = (x: Partial<TaskProg> = {}): Task => project({ 1.2: x }).phases[0].tasks.find((t) => t.wbs === '1.2')!;
/** The form as it opens on a task of which this was said, and as it stands after some of these. */
const opened = (x: Partial<TaskProg> = {}) => formOf(task(x));
const after = (was: TaskForm, ...steps: ((f: TaskForm) => TaskForm)[]) => steps.reduce((f, step) => step(f), was);
const fig = (was: TaskForm, x: number | null) => (f: TaskForm) => putFigure(f, was, x, TODAY);
const end = (v: string) => (f: TaskForm) => putEnd(f, v);
const start = (v: string) => (f: TaskForm) => putStart(f, v);
/** What is said of the work, in few words: how much of it is done, begun, finished. */
const says = (f: TaskForm) => [doneOf(f), f.aStart, f.aEnd];
/** What is sent for the task itself, without its number. */
const sent = (was: TaskForm, f: TaskForm) => { const [{ wbs, ...c }, ...rest] = changesOf('1.2', was, f, []); expect([wbs, rest]).toEqual(['1.2', []]); return c; };

describe('the figure and the real days of a task go together', () => {
  it('opens as it was recorded, and knows a 0 someone put from none', () => {
    expect(opened()).toMatchObject({ put: null, aStart: '', aEnd: '' });
    expect(opened({ pr: 0, set: true })).toMatchObject({ put: 0 });
    expect(opened({ pr: 0.42, set: true, aStart: '2026-12-10' })).toMatchObject({ put: 42, aStart: '2026-12-10', aEnd: '' });
    expect(says(opened({ aEnd: '2026-12-11' }))).toEqual([100, '', '2026-12-11']);
  });
  it('a figure put: the day it began on, and once all is done the one it was finished on; both today, unless they are there', () => {
    const was = opened();
    expect(says(after(was, fig(was, 40)))).toEqual([40, TODAY, '']);
    expect(says(after(was, fig(was, 100)))).toEqual([100, TODAY, TODAY]);
    const begun = opened({ pr: 0.2, set: true, aStart: '2026-12-10' });
    expect(says(after(begun, fig(begun, 40)))).toEqual([40, '2026-12-10', '']);
    expect(says(after(begun, fig(begun, 100)))).toEqual([100, '2026-12-10', TODAY]);
    // whole percents from 0 to 100
    expect([-5, 33.4, 250].map((x) => doneOf(after(was, fig(was, x))))).toEqual([0, 33, 100]);
  });
  it('what the form put goes again with the figure, so typing 100 on the way to 10 leaves nothing behind', () => {
    const was = opened();
    expect(after(was, fig(was, 1), fig(was, 10), fig(was, 100), fig(was, 10))).toMatchObject({ put: 10, aStart: TODAY, aEnd: '' });
    expect(says(after(was, fig(was, 100), fig(was, 0)))).toEqual([0, '', '']);
    // the field emptied: nobody has said anything
    expect(after(was, fig(was, 100), fig(was, null))).toMatchObject({ put: null, aStart: '', aEnd: '' });
    expect(sent(was, after(was, fig(was, 100), fig(was, null)))).toEqual({});
  });
  it('a day someone recorded stays with a figure of 0, and the day it was finished comes back with the figure', () => {
    const was = opened({ pr: 1, set: true, aStart: '2026-12-10', aEnd: '2026-12-14' });
    expect(says(after(was, fig(was, 60)))).toEqual([60, '2026-12-10', '']);
    expect(says(after(was, fig(was, 0)))).toEqual([0, '2026-12-10', '']);
    expect(after(was, fig(was, 60), fig(was, 100))).toEqual(was);
    expect(sent(was, after(was, fig(was, 60)))).toEqual({ pr: 0.6, aEnd: '' });
  });
  it('the day it was finished says that all of it is done; taken away, what was there comes back', () => {
    const was = opened({ pr: 0.4, set: true, aStart: '2026-12-10' });
    expect(says(after(was, end('2026-12-14')))).toEqual([100, '2026-12-10', '2026-12-14']);
    expect(after(was, end('2026-12-14'), end(''))).toEqual(was);
    expect(sent(was, after(was, end('2026-12-14')))).toEqual({ pr: 1, aEnd: '2026-12-14' });
    // of a task without a figure the day is enough
    const none = opened();
    expect(sent(none, after(none, end('2026-12-14')))).toEqual({ aEnd: '2026-12-14' });
    expect(after(none, end('2026-12-14'), end(''))).toEqual(none);
  });
  it('a day recorded is never moved: finished before it began is said, not mended; only one the form put gives way', () => {
    const was = opened({ pr: 0.4, set: true, aStart: '2026-12-20' }), bad = after(was, end('2026-12-18'));
    expect([bad.aStart, formBad(bad, TODAY)]).toEqual(['2026-12-20', 'วันเสร็จต้องไม่ก่อนวันเริ่ม']);
    const none = opened(), ok = after(none, fig(none, 100), end('2026-12-18'));
    expect([says(ok), formBad(ok, TODAY)]).toEqual([[100, '2026-12-18', '2026-12-18'], '']);
    // … nor one the person has put here
    expect(formBad(after(none, fig(none, 50), start('2026-12-20'), end('2026-12-18')), TODAY)).toBe('วันเสร็จต้องไม่ก่อนวันเริ่ม');
    // finished long ago, and only that day is known: the figure moved back and forth begins no later than that
    const only = opened({ aEnd: '2026-12-14' });
    expect(says(after(only, fig(only, 95), fig(only, 100)))).toEqual([100, '2026-12-14', '2026-12-14']);
  });
  it('a real day has come: no work is done tomorrow', () => {
    const was = opened(), late = addDays(TODAY, 1);
    for (const f of [after(was, start(late)), after(was, end(late)), after(was, start(late), end(late))]) expect(formBad(f, TODAY)).toBe('วันจริงต้องไม่เกินวันนี้');
    expect(formBad(after(was, start(TODAY), end(TODAY)), TODAY)).toBe('');
    expect(formBad({ ...was, start: '2027-01-05', end: '2027-01-04' }, TODAY)).toBe('วันเสร็จต้องไม่ก่อนวันเริ่ม');
  });
  it('ล้าง takes both real days away, not the figure someone put', () => {
    const was = opened({ pr: 0.4, set: true, aStart: '2026-12-10' });
    expect(says(clearDays(was))).toEqual([40, '', '']);
    expect(sent(was, clearDays(was))).toEqual({ aStart: '' });
  });
});

describe('what is sent of it', () => {
  const was = opened({ pr: 0.2, set: true, aStart: '2026-12-10' });
  it('only what was changed here: what a teammate has changed since it was opened stays', () => {
    expect(sent(was, was)).toEqual({});
    expect(sent(was, { ...was, owner: 'ข' })).toEqual({ owner: 'ข' });
    expect(sent(was, after(was, fig(was, 50)))).toEqual({ pr: 0.5 });
    expect(sent(was, after(was, fig(was, null)))).toEqual({ pr: null });
    // (a plan has two days, which go together)
    expect(sent(was, { ...was, end: addDays(was.end, 2) })).toEqual({ start: was.start, end: addDays(was.end, 2) });
  });
  it('the tasks after it move with it by what its end was moved here, from where they stand now', () => {
    const p = project(), next = tasksAfter(p, '1.2', was), moved = { ...was, end: addDays(was.end, 3) };
    expect(next.length).toBeGreaterThan(10);
    expect(next.every((t) => t.start > was.end && t.pr < 1 && t.wbs !== '1.2')).toBe(true);
    expect(changesOf('1.2', was, moved, next).slice(1)).toEqual(next.map((t) => ({ wbs: t.wbs, start: addDays(t.start, 3), end: addDays(t.end, 3) })));
    // the owner alone changed here, its days by a teammate in the meantime: nothing moves
    expect(changesOf('1.2', was, { ...was, owner: 'ข' }, next)).toEqual([{ wbs: '1.2', owner: 'ข' }]);
    // one that is done stays where it was
    expect(tasksAfter(project({ 1.4: { pr: 1, set: true } }), '1.2', was).map((t) => t.wbs)).not.toContain('1.4');
  });
});
