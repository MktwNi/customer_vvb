/**
 * งานที่ปรึกษา's projects in the team (cproj/<id>, lib/consult.ts): written and deleted with cs.edit, pulled only by
 * accounts with cs.view (a deletion with no author for the others, team-sync/Code.gs redact_), and carried from one
 * browser to another by the engine like every shared record.
 */
import { readFileSync } from 'node:fs';
import { addDays } from './format';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { memoryStore } from './storage';
import { actualSpan, dashTodo, ganttWindow, handOver, makeProject, newHands, percent, phaseState, planPct, projectView, roleOwner, tidyTeam, progKey, recToProject, stillTicked, closedOn, tasksOf, taskOwners, toProjRec, toTaskProg, type ProjStatus, type TaskProg, type Ticked } from './consult';
import { changesOf, formOf } from './taskForm';
import type { Dataset, RoundRaw } from './types';

const call = (s: GasSim, tok: string, action: string, extra: Record<string, unknown> = {}) => s.post({ action, cv: 5, tok, ...extra });
const login = (s: GasSim, u: string, pw: string) => s.post({ action: 'login', cv: 5, u, pk: s.pk(u, pw), rm: true });
function member(s: GasSim, admin: string, u: string, role: string) {
  expect(call(s, admin, 'user_save', { create: true, u, name: u, role, pk: s.pk(u, 'temp-' + u) })).toMatchObject({ ok: true });
  const t = login(s, u, 'temp-' + u);
  const r = call(s, String(t.tok), 'passwd', { old: s.pk(u, 'temp-' + u), pk: s.pk(u, 'own-' + u) });
  expect(r).toMatchObject({ ok: true });
  return String(r.tok);
}
const proj = (id: string) =>
  makeProject({ id, name: 'บริษัท ก | CFO', client: 'บริษัท ก จำกัด', gid: null, deal: '', owner: 'หมิว', tpl: 'cfo', start: '2026-12-07', budget: 95000, at: '2026-12-03T05:00:00.000Z', by: 'หัวหน้า' });

describe('a project record', () => {
  it('a new one has the template plan from its start day, the consultant on ที่ปรึกษา B tasks, and reads back as it was', () => {
    const p = proj('p1');
    expect(p.phases.flatMap((ph) => ph.tasks)).toHaveLength(25);
    expect(p.phases.flatMap((ph) => ph.tasks).map((t) => t.start).sort()[0]).toBe('2026-12-07');
    // the plan keeps the template's roles; read back, ที่ปรึกษาของโครงการ's tasks are the consultant's
    expect(p.phases.flatMap((ph) => ph.tasks).some((t) => t.owner === 'cb')).toBe(true);
    const shown = recToProject(p).phases.flatMap((ph) => ph.tasks);
    expect(shown.some((t) => t.owner === 'หมิว')).toBe(true);
    expect(shown.some((t) => t.owner === 'cb')).toBe(false);
    expect(p.status).toBe('open');
    expect(toProjRec(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(JSON.stringify(p).length).toBeLessThan(44000);
  });
  it('the day a project was closed on: the last day someone finished a task of it, the plan\'s where nobody said', () => {
    const p = proj('p1'), all = p.phases.flatMap((ph) => ph.tasks), end = all.map((t) => t.end).sort().at(-1)!, last = all.filter((t) => t.end === end);
    const closed = (days: Record<string, string>) => closedOn(recToProject(p, Object.fromEntries(all.map((t) => [progKey('p1', t.wbs), { pr: 1, set: true, at: '', by: '', ...(days[t.wbs] ? { aEnd: days[t.wbs] } : {}) }])), end));
    expect(closed({})).toEqual({ day: end, real: false });
    const early = addDays(end, -20), every = Object.fromEntries(all.map((t) => [t.wbs, early]));
    expect(closed(every)).toEqual({ day: early, real: true });
    // the last one of the plan without its day: nobody has said when that was
    expect(closed({ ...every, [last[0].wbs]: '' })).toEqual({ day: end, real: false });
    expect(closed(Object.fromEntries(last.map((t) => [t.wbs, end])))).toEqual({ day: end, real: true });
  });
  it('เปลี่ยนผู้รับผิดชอบ: one person\'s unfinished tasks handed to another', () => {
    const p = recToProject(proj('p1'), {});
    const all = p.phases.flatMap((ph) => ph.tasks);
    const mine = all.filter((t) => t.owner === 'หมิว');
    // a finished task keeps the person who did it
    mine[0].pr = 1;
    const moves = handOver(p, 'หมิว', ' ฝน ');
    expect(moves).toEqual(mine.slice(1).map((t) => ({ wbs: t.wbs, owner: 'ฝน' })));
    // a template role (ที่ปรึกษา A) to a real name
    expect(handOver(p, 'ca', 'ฝน').length).toBe(all.filter((t) => t.owner === 'ca').length);
    expect(handOver(p, 'หมิว', 'หมิว')).toEqual([]);
    expect(handOver(p, 'หมิว', '  ')).toEqual([]);
    expect(handOver(p, '', 'ฝน')).toEqual([]);
  });
  it('what its plan expects by today, and beside it what is done: the figure someone put, none while nobody has said (owner, 29 Dec 2569)', () => {
    const t = { start: '2026-12-01', end: '2026-12-10' };
    expect(planPct(t, '2026-11-30')).toBe(0);
    expect(planPct(t, '2026-12-01')).toBe(0.1);
    expect(planPct(t, '2026-12-05')).toBe(0.5);
    expect(planPct(t, '2026-12-10')).toBe(1);
    // all of it is all of it: a plan of a year has 99% done on the day before its last
    const year = { start: '2026-01-01', end: '2026-12-31' };
    expect([planPct(year, '2026-12-30'), planPct(year, '2026-12-31')]).toEqual([0.99, 1]);
    expect([0, 0.004, 0.005, 0.994, 0.996, 24.99 / 25, 1].map(percent)).toEqual([0, 0, 1, 99, 99, 99, 100]);
    const r = proj('p1'), first = r.phases[0].tasks[0], at = addDays(first.end, 1);
    const is = (p?: Partial<TaskProg>, day?: string) => recToProject(r, p ? { [progKey('p1', first.wbs)]: { pr: 0, at: '', by: 'x', ...p } } : {}, day).phases[0].tasks[0];
    expect(is(undefined, at)).toMatchObject({ pr: 0, prPlan: 1, prSet: false });
    // put, the figure stands, a 0 too; an old record above 0 counts as put, one at 0 does not
    expect(is({ pr: 0.4, set: true }, at)).toMatchObject({ pr: 0.4, prPlan: 1, prSet: true });
    expect(is({ pr: 0, set: true }, at)).toMatchObject({ pr: 0, prPlan: 1, prSet: true });
    expect(is({ pr: 0.4 }, at)).toMatchObject({ pr: 0.4, prSet: true });
    expect(is({ pr: 0 }, at)).toMatchObject({ pr: 0, prSet: false });
    // the day it was finished says that it is done, once that day has come; the day it began does not say how much of it is
    const only = { set: false, aStart: first.start };
    expect(is({ ...only, aEnd: first.end }, at)).toMatchObject({ pr: 1, prSet: false });
    expect(is({ ...only, aEnd: at }, at).pr).toBe(1);
    expect(is({ ...only, aEnd: addDays(at, 1) }, at).pr).toBe(0);
    expect(is({ ...only, aEnd: first.end }).pr).toBe(1); // (read without a day, as by the engine)
    expect(is(only, at)).toMatchObject({ pr: 0, aStart: first.start });
    // … and does not go over a figure someone put: then it is not finished
    expect(is({ pr: 0.4, set: true, aStart: first.start, aEnd: first.end }, at)).toMatchObject({ pr: 0.4, aStart: first.start });
    expect(is({ pr: 0.4, set: true, aEnd: first.end }, at).aEnd).toBeUndefined();
    expect(is({ pr: 1, set: true, aEnd: first.end }, at).aEnd).toBe(first.end);
  });
  it('ทีมโครงการ: role first, then its people; the first leads the role\'s tasks', () => {
    expect(tidyTeam({ ca: ['หมิว', ' ต้น ', 'หมิว', ''], exec: 'คุณเอ', xx: ['ไม่ใช่'], it: [] })).toEqual({ ca: ['หมิว', 'ต้น'], exec: ['คุณเอ'] });
    expect(tidyTeam({})).toBeUndefined();
    const r = { ...proj('p1'), team: { ca: ['หมิว', 'ต้น'] } };
    expect(roleOwner(r, 'ca')).toBe('หมิว');
    expect(roleOwner(r, 'cc')).toBe('cc'); // no one yet: the role
    expect(roleOwner(r, 'cb')).toBe('หมิว'); // ที่ปรึกษาของโครงการ is the project's owner
    const ca = recToProject(r).phases.flatMap((ph) => ph.tasks).find((t) => t.role === 'ca')!;
    expect(ca.owner).toBe('หมิว');
  });
  it('actual days: either alone, never a finish before the start; late past the plan\'s end', () => {
    expect(toTaskProg({ pr: 1, aStart: '2026-12-05', aEnd: '2026-12-01' })).toMatchObject({ aStart: '2026-12-05' });
    expect(toTaskProg({ pr: 1, aStart: '2026-12-05', aEnd: '2026-12-01' })!.aEnd).toBeUndefined();
    const t = { wbs: '1', name: '', owner: '', start: '2026-12-01', end: '2026-12-03', pr: 1, deliver: false };
    expect(actualSpan(t, '2026-12-20')).toBeNull();
    expect(actualSpan({ ...t, aStart: '2026-12-01', aEnd: '2026-12-05' }, '2026-12-20')).toEqual({ from: '2026-12-01', to: '2026-12-05', late: true });
    expect(actualSpan({ ...t, aStart: '2026-12-02', pr: 0.5 }, '2026-12-20')).toEqual({ from: '2026-12-02', to: '2026-12-20', late: true });
    // done, and nobody said on what day: by the end of its plan, as far as anyone knows; not today, and later every day
    expect(['2026-12-02', '2026-12-03', '2026-12-20'].map((d) => actualSpan({ ...t, aStart: '2026-12-02' }, d)!.to)).toEqual(['2026-12-02', '2026-12-03', '2026-12-03']);
    expect(actualSpan({ ...t, aStart: '2026-12-10' }, '2026-12-20')).toEqual({ from: '2026-12-10', to: '2026-12-10', late: true });
  });
  it('a real day is one that has come: put for a day still ahead it says nothing yet', () => {
    const r = proj('p1'), on = (day: string | undefined, p: Partial<TaskProg>) => recToProject(r, { [progKey('p1', '1.1')]: { pr: 0, set: false, at: '', by: '', ...p } }, day);
    const days = { aStart: '2026-12-10', aEnd: '2026-12-12' }, is = (day?: string) => { const { aStart, aEnd, pr } = on(day, days).phases[0].tasks[0]; return [aStart, aEnd, pr]; };
    expect(['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'].map(is)).toEqual([[undefined, undefined, 0], ['2026-12-10', undefined, 0], ['2026-12-10', undefined, 0], ['2026-12-10', '2026-12-12', 1]]);
    expect(is()).toEqual(['2026-12-10', '2026-12-12', 1]); // (read without a day, as by the engine: all that is kept)
  });
  it('one that does not read is no project', () => {
    expect(toProjRec(null)).toBeNull();
    expect(toProjRec({ ...proj('p1'), tpl: 'not a template!' })).toBeNull();
    for (const start of ['7/12/2026', '2026-13-01', '2026-02-30']) expect(toProjRec({ ...proj('p1'), start }), start).toBeNull();
    expect(toProjRec({ ...proj('p1'), phases: [{ tasks: [{ start: '2026-12-07', end: '2026-12-32' }] }] })).toBeNull();
    expect(toProjRec({ ...proj('p1'), phases: [{ tasks: [{ start: 'x', end: 'y' }] }] })).toBeNull();
    expect(toProjRec({ ...proj('p1'), status: 'nope', budget: -5 })).toMatchObject({ status: 'open', budget: 0 });
    // a phase with no task in it is no phase (there is nothing to say of it), and a plan without any no project
    const one = proj('p1');
    expect(toProjRec({ ...one, phases: [{ no: 1, name: 'ว่าง', short: 'ว่าง', tasks: [] }, ...one.phases.slice(1)] })!.phases.map((ph) => ph.no)).toEqual([2, 3, 4, 5]);
    for (const phases of [[], [{ no: 1, name: 'ว่าง', short: 'ว่าง', tasks: [] }]]) expect(toProjRec({ ...one, phases })).toBeNull();
  });
});

describe("a task's progress", () => {
  const p = () => proj('p1');
  it('reads back clamped, and one that does not read is no progress', () => {
    expect(toTaskProg({ pr: 0.5, at: 'x', by: 'y' })).toEqual({ pr: 0.5, at: 'x', by: 'y' });
    expect(toTaskProg({ pr: 3 })).toMatchObject({ pr: 1 });
    expect(toTaskProg({ pr: -1 })).toMatchObject({ pr: 0 });
    expect(toTaskProg({ pr: 'half' })).toBeNull();
    // a day that is on no calendar is no day
    expect(toTaskProg({ pr: 0.5, start: '2026-02-01', end: '2026-02-30', aStart: '2026-13-01', aEnd: '2026-12-00' })).toEqual({ pr: 0.5, at: '', by: '' });
    expect(toTaskProg(null)).toBeNull();
  });
  /** Every task of the plan with this said of it. */
  const every = (x: (t: { start: string; end: string }) => Partial<TaskProg>) => Object.fromEntries(p().phases.flatMap((ph) => ph.tasks).map((t) => [progKey('p1', t.wbs), { pr: 0, at: '', by: '', ...x(t) }]));
  it('is laid on its task; a project is กำลังทำ from its first progress and เสร็จ when every task is done; พักไว้ stays', () => {
    const r = p();
    expect(recToProject(r).status).toBe('open');
    const one = { [progKey('p1', '1.1')]: { pr: 0.5, at: '', by: '' } };
    const v = recToProject(r, one);
    expect(v.status).toBe('going');
    expect(v.phases[0].tasks.find((t) => t.wbs === '1.1')!.pr).toBe(0.5);
    expect(r.phases[0].tasks.find((t) => t.wbs === '1.1')!.pr).toBe(0); // the record itself is left as it was
    expect(recToProject(r, every(() => ({ pr: 1 }))).status).toBe('done');
    expect(recToProject({ ...r, status: 'hold' }, one).status).toBe('hold');
  });
  it('a project is กำลังทำ from the first day of its plan, or of the work on it; days gone by do not make it เสร็จ', () => {
    const on = (d: string, prog: Record<string, TaskProg> = {}, status: ProjStatus = 'open') => recToProject({ ...p(), status }, prog, d);
    const began = (aStart: string) => ({ [progKey('p1', '1.1')]: { pr: 0, set: false, aStart, at: '', by: '' } });
    expect([on('2026-12-06').status, on('2026-12-07').status]).toEqual(['open', 'going']);
    // begun before its plan, from that day on
    expect([on('2026-12-02', began('2026-12-03')).status, on('2026-12-03', began('2026-12-03')).status]).toEqual(['open', 'going']);
    // only พักไว้ is a status that was set: whatever else a record says, the days and the work say where it stands
    for (const kept of ['open', 'going', 'done'] as const) expect([on('2026-12-06', {}, kept).status, on('2026-12-07', {}, kept).status, on('2027-12-31', every(() => ({ pr: 1 })), kept).status], kept).toEqual(['open', 'going', 'done']);
    // its plan is over and nobody has said anything: nothing of it is done, all of it is late
    const over = on('2027-12-31'), v = projectView(over, '2027-12-31');
    expect([over.status, v.progress, v.done, v.late.length]).toEqual(['going', 0, 0, 25]);
    expect(on('2027-12-31', {}, 'hold').status).toBe('hold');
    // the days it was finished on are enough
    expect(on('2027-12-31', every((t) => ({ set: false, aEnd: t.end }))).status).toBe('done');
  });
  it('the phase a project is in: its first one not done, from the day that is to begin, also while nothing of it is done', () => {
    const state = (d: string, prog: Record<string, TaskProg> = {}, status: ProjStatus = 'open') => {
      const x = recToProject({ ...p(), status }, prog, d), v = projectView(x, d);
      return v.phases.map((ph) => phaseState(x, v, ph, d));
    };
    const first = Object.fromEntries(p().phases[0].tasks.map((t) => [progKey('p1', t.wbs), { pr: 1, at: '', by: '' }])), second = p().phases[1].tasks.map((t) => t.start).sort()[0];
    expect(state('2026-12-06')).toEqual(['todo', 'todo', 'todo', 'todo', 'todo']);
    expect(state('2026-12-07')).toEqual(['now', 'todo', 'todo', 'todo', 'todo']);
    // still in the first one while that is not done, however late it is
    expect(state('2027-12-31')).toEqual(['now', 'todo', 'todo', 'todo', 'todo']);
    // that one done: the next from its own first day
    expect(state(addDays(second, -1), first)).toEqual(['done', 'todo', 'todo', 'todo', 'todo']);
    expect(state(second, first)).toEqual(['done', 'now', 'todo', 'todo', 'todo']);
    // on hold it is in none it has not begun
    expect(state('2026-12-31', {}, 'hold')).toEqual(['todo', 'todo', 'todo', 'todo', 'todo']);
  });
});

describe('the pages of งานที่ปรึกษา', () => {
  // the plan starts on 7 Dec 2569; on 26 Dec its first tasks are late
  const today = '2026-12-26';
  const r = proj('p1');
  const going = recToProject(r, { [progKey('p1', '1.1')]: { pr: 1, at: '', by: '' } });
  it('ต้องตามก่อน: the late tasks of the projects under way, then those due by Sunday', () => {
    const { late, week } = dashTodo([going], today);
    expect(late.length).toBeGreaterThan(0);
    expect(late.every((x) => x.t.end < today && x.t.pr < 1)).toBe(true);
    expect(week.every((x) => x.t.end >= today && x.t.end <= '2026-12-27')).toBe(true);
    expect(dashTodo([recToProject(r)], today).late).toEqual([]); // not started: nothing to chase yet
    // its plan has begun and nobody has said anything: what is past its day is chased
    expect(dashTodo([recToProject(r, {}, today)], today).late.map((x) => x.t.wbs)).toEqual(expect.arrayContaining(['1.1', '1.2', '1.3']));
  });
  it("งานของฉัน: a person's tasks not done, late first; the consultant is among the owners", () => {
    const t = tasksOf([going], 'หมิว', today);
    const n = going.phases.flatMap((ph) => ph.tasks).filter((x) => x.owner === 'หมิว' && x.pr < 1).length;
    expect(t.late.length + t.week.length + t.next.length).toBe(n);
    expect(taskOwners([going])).toContain('หมิว');
    expect(taskOwners([going]).indexOf('หมิว')).toBeLessThan(taskOwners([going]).indexOf('org')); // GCC's people first
  });
  it('แผนงานรวม: the window from the first of the month, months back', () => {
    const w = ganttWindow('2026-12-03', 6, 2);
    expect([w.from, w.to]).toEqual(['2026-10-01', '2027-04-01']);
    expect(w.months).toEqual(['2026-10-01', '2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01']);
    expect(w.at('2026-10-01')).toBe(0);
    expect(w.at('2030-01-01')).toBe(1);
  });
});

describe('who may see and change projects in the team script', () => {
  it('an admin writes; sales and viewer accounts get it as a deletion and may not write or delete', () => {
    const s = createGasSim({ kdfIter: 1000 });
    const admin = s.bootstrapAdmin({ u: 'lead', name: 'หัวหน้า', pw: 'lead-password-1' });
    const sales = member(s, admin, 'somchai', 'sales');
    const viewer = member(s, admin, 'pla', 'viewer');
    expect(call(s, admin, 'push', { ops: [{ k: 'cproj/p1', v: proj('p1') }] })).toMatchObject({ ok: true, denied: [] });
    const mine = (call(s, admin, 'pull', { since: 0 }).rows as { k: string; v: unknown; del?: boolean }[]).find((r) => r.k === 'cproj/p1');
    expect(mine?.del).toBeFalsy();
    expect((mine?.v as { name: string }).name).toBe('บริษัท ก | CFO');
    for (const tok of [sales, viewer]) {
      const got = (call(s, tok, 'pull', { since: 0 }).rows as { k: string; v: unknown; del?: boolean; by?: string }[]).find((r) => r.k === 'cproj/p1');
      expect(got?.del).toBe(true);
      expect(JSON.stringify(got)).not.toContain('บริษัท ก');
      // sales: refused by name; viewer: no write capability at all
      const w = call(s, tok, 'push', { ops: [{ k: 'cproj/p2', v: proj('p2') }, { k: 'cproj/p1', del: true }] });
      if (tok === sales) expect(w.denied).toEqual(['cproj/p2', 'cproj/p1']);
      else expect(w).toMatchObject({ ok: false });
    }
    // nothing changed for the admin
    const all = (call(s, admin, 'pull', { since: 0 }).rows as { k: string; del?: boolean }[]).filter((r) => r.k.startsWith('cproj/'));
    expect(all.map((r) => [r.k, !!r.del])).toEqual([['cproj/p1', false]]);
    // a task's progress is the project's: written with cs.edit, kept from those without cs.view
    expect(call(s, admin, 'push', { ops: [{ k: 'cproj/p1/1.1', v: { pr: 0.5, at: 'x', by: 'หัวหน้า' } }] })).toMatchObject({ ok: true, denied: [] });
    expect(call(s, sales, 'push', { ops: [{ k: 'cproj/p1/1.2', v: { pr: 1, at: 'x', by: 'x' } }] }).denied).toEqual(['cproj/p1/1.2']);
    const prog = (call(s, sales, 'pull', { since: 0 }).rows as { k: string; v: unknown; del?: boolean }[]).find((r) => r.k === 'cproj/p1/1.1');
    expect(prog?.del).toBe(true);
    expect(JSON.stringify(prog)).not.toContain('หัวหน้า');
  });
  it('a grant of cs.view lets an account read them; cs.edit lets it write', () => {
    const s = createGasSim({ kdfIter: 1000 });
    const admin = s.bootstrapAdmin({ u: 'lead', name: 'หัวหน้า', pw: 'lead-password-1' });
    const tok = member(s, admin, 'nong', 'viewer');
    call(s, admin, 'push', { ops: [{ k: 'cproj/p1', v: proj('p1') }] });
    expect(call(s, admin, 'grant_save', { u: 'nong', c: [{ k: 'cs.view' }] })).toMatchObject({ ok: true });
    const got = (call(s, tok, 'pull', { since: 0 }).rows as { k: string; del?: boolean }[]).find((r) => r.k === 'cproj/p1');
    expect(got?.del).toBeFalsy();
    expect(call(s, tok, 'push', { ops: [{ k: 'cproj/p2', v: proj('p2') }] })).toMatchObject({ ok: false });
    expect(call(s, admin, 'grant_save', { u: 'nong', c: [{ k: 'cs.view' }, { k: 'cs.edit' }] })).toMatchObject({ ok: true });
    expect(call(s, tok, 'push', { ops: [{ k: 'cproj/p2', v: proj('p2') }] })).toMatchObject({ ok: true, denied: [] });
  });
});

describe('from one browser to another', () => {
  const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
  const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
  let sim: GasSim;
  let A: GccEngine, B: GccEngine;
  beforeAll(async () => {
    const g = json('gcc.json'), c = json('gcc-certs.json');
    const base: Dataset = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' };
    const R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
    sim = createGasSim({ teamKey: 'test-key-123' });
    const mk = () => {
      const e = new GccEngine();
      e.base = structuredClone(base);
      e.R = R;
      e.ref = '2026-12-03';
      e.rebuild();
      e.loading = false;
      e.transport = async (_u, body) => sim.post(body);
      e.fileTransport = async (_u, body) => sim.post(body);
      e.store = memoryStore();
      return e;
    };
    A = mk();
    B = mk();
    expect(await A.teamConnect('https://script.google.com/macros/s/s/exec', 'test-key-123')).toBe(true);
    expect(await B.teamConnect('https://script.google.com/macros/s/s/exec', 'test-key-123')).toBe(true);
  });
  afterAll(() => {
    A.dispose();
    B.dispose();
  });
  it('a project added on one browser comes to the other with its plan; deleting it removes it there too', async () => {
    const p = A.addProject({ name: 'บริษัท ข | CFO', client: 'บริษัท ข จำกัด', gid: null, deal: '', owner: 'ฝน', tpl: 'cfo', start: '2026-12-14', budget: 120000 });
    expect(p).not.toBeNull();
    await A.teamSync();
    await B.teamSync();
    expect(B.projects().map((x) => [x.name, x.budget, x.phases.flatMap((ph) => ph.tasks).length])).toEqual([['บริษัท ข | CFO', 120000, 25]]);
    // a task's progress, set on B, comes to A on its own: the project is กำลังทำ there
    expect(B.setTaskProgress(p!.id, '1.1', 0.5)).toBe(true);
    expect(B.setTaskProgress(p!.id, '9.9', 0.5)).toBe(false); // no such task
    await B.teamSync();
    await A.teamSync();
    const onA = A.projectOf(A.projects()[0]);
    expect(onA.status).toBe('going');
    expect(onA.phases[0].tasks.find((t) => t.wbs === '1.1')!.pr).toBe(0.5);
    // two people on two tasks of one project at once: neither writes over the other
    A.setTaskProgress(p!.id, '1.2', 1);
    B.setTaskProgress(p!.id, '1.3', 0.25);
    await A.teamSync();
    await B.teamSync();
    await A.teamSync();
    for (const E of [A, B]) {
      const ts = E.projectOf(E.projects()[0]).phases[0].tasks;
      expect(['1.1', '1.2', '1.3'].map((w) => ts.find((t) => t.wbs === w)!.pr)).toEqual([0.5, 1, 0.25]);
    }
    // a task moved and handed over, the tasks after it moved along: everything else of the project as it was
    const t14 = A.projectOf(A.projects()[0]).phases[0].tasks.find((t) => t.wbs === '1.4')!;
    const after = A.projectOf(A.projects()[0]).phases.flatMap((ph) => ph.tasks).filter((t) => t.start > t14.end);
    const moved = [{ wbs: '1.4', start: t14.start, end: addDays(t14.end, 3), owner: 'ฝน' }, ...after.map((t) => ({ wbs: t.wbs, start: addDays(t.start, 3), end: addDays(t.end, 3) }))];
    expect(A.setTasks(p!.id, moved)).toBe(true);
    expect(A.setTasks(p!.id, [{ wbs: '1.4', start: '2026-12-20', end: '2026-12-01' }])).toBe(false); // ends before it starts
    for (const x of [{ end: '2027-02-30' }, { aStart: '2026-13-01' }, { aEnd: '2026-12-00' }]) expect(A.setTasks(p!.id, [{ wbs: '1.4', ...x }]), JSON.stringify(x)).toBe(false); // days on no calendar
    await A.teamSync();
    await B.teamSync();
    const onB = B.projectOf(B.projects()[0]).phases.flatMap((ph) => ph.tasks);
    expect(onB.find((t) => t.wbs === '1.4')).toMatchObject({ end: addDays(t14.end, 3), owner: 'ฝน' });
    expect(onB.find((t) => t.wbs === after[0].wbs)!.start).toBe(addDays(after[0].start, 3));
    expect(onB.find((t) => t.wbs === '1.1')!.pr).toBe(0.5); // its progress kept
    // พักไว้ and back; a job that does not exist is no link
    expect(A.updateProject(p!.id, { status: 'hold' })).toBe(true);
    expect(A.projectOf(A.projects()[0]).status).toBe('hold');
    expect(A.updateProject(p!.id, { status: 'done' })).toBe(false);
    expect(A.updateProject(p!.id, { deal: 'no-such-job' })).toBe(false);
    expect(A.updateProject(p!.id, { status: 'open' })).toBe(true);
    expect(A.projectOf(A.projects()[0]).status).toBe('going');
    // the project handed to someone else, and its person's unfinished tasks with it; never to no one
    const was = A.projectOf(A.projects()[0]);
    const hand = handOver(was, was.owner, 'ต้น');
    expect(hand.length).toBeGreaterThan(0);
    expect(A.setTasks(p!.id, hand)).toBe(true);
    expect(A.updateProject(p!.id, { owner: '  ต้น ' })).toBe(true);
    expect(A.updateProject(p!.id, { owner: '   ' })).toBe(false);
    await A.teamSync();
    await B.teamSync();
    const handed = B.projectOf(B.projects()[0]);
    expect(handed.owner).toBe('ต้น');
    expect(handed.phases.flatMap((ph) => ph.tasks).filter((t) => hand.some((x) => x.wbs === t.wbs)).every((t) => t.owner === 'ต้น')).toBe(true);
    expect(handed.phases[0].tasks.find((t) => t.wbs === '1.2')!.pr).toBe(1); // progress kept
    // a figure put, then taken away as if nobody had said; actual days kept and taken away; a finish before the start refused
    expect(A.setTasks(p!.id, [{ wbs: '1.3', pr: 0.3, aStart: '2026-12-15' }])).toBe(true);
    expect(A.projectOf(A.projects()[0]).phases[0].tasks.find((t) => t.wbs === '1.3')).toMatchObject({ pr: 0.3, prSet: true, aStart: '2026-12-15' });
    expect(A.setTasks(p!.id, [{ wbs: '1.3', aEnd: '2026-12-10' }])).toBe(false);
    expect(A.setTasks(p!.id, [{ wbs: '1.3', pr: null, aStart: '' }])).toBe(true);
    const back = A.projectOf(A.projects()[0]).phases[0].tasks.find((t) => t.wbs === '1.3')!;
    expect(back).toMatchObject({ pr: 0, prSet: false });
    expect(back.aStart).toBeUndefined();
    // the team: a role's lead takes its tasks
    expect(A.updateProject(p!.id, { team: { ca: ['ฝน', 'ต้น'] } })).toBe(true);
    await A.teamSync();
    await B.teamSync();
    expect(B.projectOf(B.projects()[0]).phases.flatMap((ph) => ph.tasks).filter((t) => t.role === 'ca').every((t) => t.owner === 'ฝน')).toBe(true);
    // แก้ไขโครงการ: name, client, ความสำคัญ, ความซับซ้อน, value; a new start moves every plan day (the template's and a
    // task's own), actual days stay; nothing empty or unknown
    expect(A.setTasks(p!.id, [{ wbs: '1.1', aStart: '2026-12-02' }])).toBe(true);
    const pre = A.projectOf(A.projects()[0]).phases.flatMap((ph) => ph.tasks);
    const r0 = A.cproj[p!.id];
    expect(A.updateProject(p!.id, { name: '  โครงการใหม่ ', client: 'บริษัท ใหม่ จำกัด', priority: 'สูง', level: 'ระดับ 2', budget: 120000, start: addDays(r0.start, 7) })).toBe(true);
    for (const bad of [{ name: ' ' }, { client: '' }, { priority: 'ด่วนมาก' }, { level: 'ระดับ 9' }, { budget: -1 }, { start: '8/12/2026' }, { start: '2026-02-30' }]) expect(A.updateProject(p!.id, bad), JSON.stringify(bad)).toBe(false);
    await A.teamSync();
    await B.teamSync();
    const ed = B.projectOf(B.projects()[0]);
    expect(ed).toMatchObject({ name: 'โครงการใหม่', client: 'บริษัท ใหม่ จำกัด', priority: 'สูง', level: 'ระดับ 2' });
    expect(B.cproj[p!.id]).toMatchObject({ start: addDays(r0.start, 7), budget: 120000, gid: null });
    const post = ed.phases.flatMap((ph) => ph.tasks);
    for (const w of ['1.1', '1.4', after[0].wbs]) {
      const a = pre.find((t) => t.wbs === w)!, b = post.find((t) => t.wbs === w)!;
      expect([b.start, b.end], w).toEqual([addDays(a.start, 7), addDays(a.end, 7)]);
    }
    expect(post.find((t) => t.wbs === '1.1')!.aStart).toBe('2026-12-02'); // actual days stay
    expect(A.updateProject(p!.id, { priority: '', level: '' })).toBe(true); // ไม่ระบุ again
    expect(A.projectOf(A.projects()[0])).toMatchObject({ priority: '', level: '' });
    expect(A.cproj[p!.id].priority).toBeUndefined();
    // deleting the project takes its tasks' progress with it
    A.deleteProject(p!.id);
    await A.teamSync();
    await B.teamSync();
    expect(B.projects()).toEqual([]);
    expect(Object.keys(B.cprog)).toEqual([]);
  });
  /** A project of its own on A, and its tasks as either browser shows them. */
  const own = (x: Partial<Parameters<GccEngine['addProject']>[0]> = {}) => {
    const { id } = A.addProject({ name: 'บริษัท ค | CFO', client: 'บริษัท ค จำกัด', gid: null, deal: '', owner: 'ฝน', tpl: 'cfo', start: '2026-12-14', budget: 0, ...x })!;
    const tasks = (E = A) => E.projectOf(E.cproj[id]).phases.flatMap((ph) => ph.tasks);
    return { id, tasks, task: (wbs: string, E = A) => tasks(E).find((t) => t.wbs === wbs)! };
  };
  it('the form of a task left open sends what was changed in it: what a teammate said in the meantime stays', async () => {
    const { id, task } = own();
    await A.teamSync();
    await B.teamSync();
    const was = formOf(task('1.2'));
    expect(B.setTasks(id, [{ wbs: '1.2', pr: 0.75, aStart: '2026-12-15' }])).toBe(true);
    await B.teamSync();
    await A.teamSync();
    expect(A.setTasks(id, changesOf('1.2', was, { ...was, owner: 'ต้น' }, []))).toBe(true);
    await A.teamSync();
    await B.teamSync();
    for (const E of [A, B]) expect(task('1.2', E)).toMatchObject({ pr: 0.75, aStart: '2026-12-15', owner: 'ต้น' });
    A.deleteProject(id);
  });
  it('a task that is less than done has no day it was finished on; two changes to one task in one go are both kept', () => {
    const { id, task } = own();
    expect(A.setTasks(id, [{ wbs: '1.2', pr: 1, aStart: '2026-12-15', aEnd: '2026-12-16' }])).toBe(true);
    expect(A.setTaskProgress(id, '1.2', 0.5)).toBe(true);
    expect(A.cprog[progKey(id, '1.2')]).toMatchObject({ pr: 0.5, aStart: '2026-12-15' });
    expect(A.cprog[progKey(id, '1.2')].aEnd).toBeUndefined();
    // (done again: not on that day, which nobody has said since)
    expect(A.setTaskProgress(id, '1.2', 1)).toBe(true);
    expect(task('1.2').aEnd).toBeUndefined();
    expect(A.setTasks(id, [{ wbs: '1.3', pr: 0.5 }, { wbs: '1.4', pr: 0.25 }, { wbs: '1.3', owner: 'ต้น' }])).toBe(true);
    expect([task('1.3'), task('1.4')]).toMatchObject([{ pr: 0.5, owner: 'ต้น' }, { pr: 0.25 }]);
    A.deleteProject(id);
  });
  it('a task ticked off on งานของฉัน can be put back while it is as that tick left it, not over what a teammate has said since', async () => {
    const { id, task } = own(), prog = (E = A) => E.cprog;
    const tick = (wbs: string): Ticked => {
      const p = A.projectOf(A.cproj[id]), ph = p.phases.find((x) => x.tasks.some((t) => t.wbs === wbs))!, t = ph.tasks.find((x) => x.wbs === wbs)!;
      expect(A.setTaskProgress(id, wbs, 1)).toBe(true);
      return { x: { p, ph, t }, prev: t.prSet ? t.pr : null, at: A.cprog[progKey(id, wbs)].at };
    };
    const done = [tick('1.2'), tick('1.3')], left = () => stillTicked(done, prog()).map((y) => y.x.t.wbs);
    await A.teamSync();
    expect(left()).toEqual(['1.2', '1.3']); // (as the team's script gives it back)
    await B.teamSync();
    expect(B.setTasks(id, [{ wbs: '1.3', pr: 0.5 }])).toBe(true);
    await B.teamSync();
    await A.teamSync();
    expect(left()).toEqual(['1.2']);
    expect(task('1.3').pr).toBe(0.5);
    // put back: as if nobody had said, and no longer among them
    expect(A.setTask(id, '1.2', { pr: done[0].prev })).toBe(true);
    expect([!!task('1.2').prSet, left()]).toEqual([false, []]);
    // nor is one of a project that is gone
    const last = tick('1.4');
    A.deleteProject(id);
    expect(stillTicked([last], prog())).toEqual([]);
  });
  it('a project in new hands: what is not done goes along, what is done keeps the one who did it', () => {
    const { id, tasks } = own({ team: { ca: ['หมิว'] } }), first = (role: string) => tasks().find((t) => t.role === role)!.wbs, done = ['cb', 'ca', 'cc'].map(first);
    done.forEach((wbs) => expect(A.setTaskProgress(id, wbs, 1)).toBe(true));
    const was = A.projectOf(A.cproj[id]), owner = 'ต้น', team = { ca: ['นก'], cc: ['เอ'] };
    expect(A.updateProject(id, { owner, team })).toBe(true);
    expect(A.setTasks(id, newHands(was, owner, team))).toBe(true);
    const by = (t: { wbs: string }) => tasks().find((x) => x.wbs === t.wbs)!.owner, now: Record<string, string> = { cb: 'ต้น', ca: 'นก', cc: 'เอ' };
    // (nobody was named for ที่ปรึกษา C until now: that task is its first name's, whoever does the others)
    expect(done.map((wbs) => by({ wbs }))).toEqual(['ฝน', 'หมิว', 'เอ']);
    const open = was.phases.flatMap((ph) => ph.tasks).filter((t) => t.role && now[t.role] && !done.includes(t.wbs));
    expect(open.length).toBeGreaterThan(6);
    expect(open.filter((t) => by(t) !== now[t.role!])).toEqual([]);
    // nothing changes hands: nothing is sent
    expect(newHands(A.projectOf(A.cproj[id]), owner, team)).toEqual([]);
    A.deleteProject(id);
  });
  it('a client is needed', () => {
    expect(A.addProject({ name: '', client: '  ', gid: null, deal: '', owner: '', tpl: 'cfo', start: '2026-12-14', budget: 0 })).toBeNull();
    expect(A.addProject({ name: '', client: 'บริษัท ก จำกัด', gid: null, deal: '', owner: '', tpl: 'cfo', start: '2026-02-30', budget: 0 })).toBeNull(); // … and a day it starts on
  });
});
