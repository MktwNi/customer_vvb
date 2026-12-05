/**
 * Plan templates as data (lib/consult.ts TplRec): the two built-in ones from the workbook, the team's own and its
 * version of a built-in one (cproj/tpl.<id>, written with cs.edit), and a new project's plan from any of them.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { memoryStore } from './storage';
import { daysBetween } from './format';
import { BUILTIN_TPL, newPlan, planSpan, setTeamTemplates, templateList, templateOf, tidyTemplate, toTplRec, tplRec, type TplRec } from './consult';
import type { Dataset, RoundRaw } from './types';

const tver = (over: Partial<TplRec> = {}): TplRec => ({
  id: 'tver1', code: 'T-VER', title: 'T-VER ขึ้นทะเบียนโครงการ', at: '2026-12-04T03:00:00.000Z', by: 'หัวหน้า',
  phases: [
    { name: 'สำรวจและออกแบบโครงการ', short: 'สำรวจ', tasks: [
      { wbs: '1.1', name: 'สำรวจพื้นที่โครงการ', owner: 'cb', day: 1, days: 3, deliver: false },
      { wbs: '1.2', name: 'จัดทำ PDD', owner: 'cb', day: 4, days: 10, deliver: true },
    ] },
    { name: 'ยื่นขึ้นทะเบียน', short: 'ขึ้นทะเบียน', tasks: [{ wbs: '2.1', name: 'ยื่น อบก.', owner: 'ผู้จัดการ', day: 20, days: 30, deliver: false }] },
  ],
  ...over,
});
afterEach(() => setTeamTemplates({}));

describe('the built-in templates', () => {
  it('are the workbook: CFO 5 phases 25 tasks, CF-Event 3 phases 10 tasks, day 1 the first task', () => {
    expect(templateList().map((t) => [t.code, t.phases, t.tasks])).toEqual([['CFO', 5, 25], ['CF-Event', 3, 10]]);
    for (const b of BUILTIN_TPL) expect(Math.min(...b.phases.flatMap((p) => p.tasks.map((t) => t.day)))).toBe(1);
    expect(BUILTIN_TPL[0].phases.flatMap((p) => p.tasks).filter((t) => t.deliver).length).toBeGreaterThan(0);
  });
});

describe('a template record', () => {
  it('reads back as it was; one that does not read is none', () => {
    expect(toTplRec(JSON.parse(JSON.stringify(tver())))).toEqual(tver());
    expect(toTplRec(null)).toBeNull();
    expect(toTplRec({ ...tver(), id: 'has space' })).toBeNull();
    expect(toTplRec({ ...tver(), code: '' })).toBeNull();
    expect(toTplRec({ ...tver(), phases: [] })).toBeNull();
    expect(toTplRec({ ...tver(), phases: [{ name: 'x', short: 'x', tasks: [{ name: 'a', owner: '', day: 0, days: 1 }] }] })).toBeNull();
    expect(toTplRec({ ...tver(), phases: [{ name: 'x', short: 'x', tasks: [{ name: 'a', owner: '', day: 1, days: 1.5 }] }] })).toBeNull();
  });
  it('is tidied before it is kept: WBS numbered again, empty rows and phases dropped, the problem named', () => {
    const t = tver();
    t.phases[0].tasks.splice(1, 0, { wbs: '', name: '  ', owner: '', day: 1, days: 1, deliver: false });
    t.phases.push({ name: 'ว่าง', short: '', tasks: [] });
    t.phases[1].tasks[0].wbs = '9.9';
    const { rec } = tidyTemplate(t);
    expect(rec!.phases.map((p) => p.tasks.map((x) => x.wbs))).toEqual([['1.1', '1.2'], ['2.1']]);
    expect(tidyTemplate({ ...tver(), code: ' ' }).err).toMatch('รหัส');
    expect(tidyTemplate({ ...tver(), phases: [{ name: 'a', short: '', tasks: [{ wbs: '', name: 'x', owner: '', day: 0, days: 2, deliver: false }] }] }).err).toMatch('1 ถึง');
  });
});

describe("the team's templates", () => {
  it('a new one is listed after the built-in ones; a project from it has its plan from the start day', () => {
    setTeamTemplates({ tver1: tver() });
    expect(templateList().map((t) => t.code)).toEqual(['CFO', 'CF-Event', 'T-VER']);
    const p = newPlan('tver1', '2027-01-04', 'หมิว');
    expect(p.map((ph) => [ph.no, ph.short, ph.tasks.length])).toEqual([[1, 'สำรวจ', 2], [2, 'ขึ้นทะเบียน', 1]]);
    expect(p[0].tasks[0]).toMatchObject({ start: '2027-01-04', end: '2027-01-06', owner: 'หมิว', pr: 0 });
    expect(p[0].tasks[1]).toMatchObject({ start: '2027-01-07', end: '2027-01-16', deliver: true });
    expect(planSpan(p)).toEqual({ from: '2027-01-04', to: '2027-02-21' });
  });
  it("the team's version of a built-in one is used in its place; a deleted one still names itself", () => {
    const cfo = structuredClone(BUILTIN_TPL[0]);
    cfo.phases[0].tasks[0].days = 9;
    setTeamTemplates({ cfo });
    expect(templateList().map((t) => t.code)).toEqual(['CFO', 'CF-Event']);
    expect(tplRec('cfo')!.phases[0].tasks[0].days).toBe(9);
    expect(templateOf('gone1')).toMatchObject({ code: 'gone1', title: 'แม่แบบที่ถูกลบแล้ว' });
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
      e.ref = '2026-12-04';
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
  it('a template made on one browser comes to the other, and a project can be made from it there', async () => {
    const { ok } = A.saveTemplate(tver());
    expect(ok).toBeTruthy();
    expect(A.saveTemplate({ ...tver(), id: 'tver2', code: 't-ver' }).err).toMatch('ใช้กับแม่แบบ'); // the same code
    const huge = tver({ id: 'huge1', code: 'HUGE' });
    huge.phases[0].tasks = Array.from({ length: 110 }, (_, i) => ({ wbs: '', name: 'ง'.repeat(290) + i, owner: 'cb', day: 1, days: 1, deliver: false }));
    expect(A.saveTemplate(huge).err).toMatch('ยาวเกิน'); // the team sheet could not hold it, or a project from it
    await A.teamSync();
    await B.teamSync();
    expect(B.ctpl.tver1).toMatchObject({ code: 'T-VER', title: 'T-VER ขึ้นทะเบียนโครงการ' });
    const p = B.addProject({ name: 'บริษัท ค · T-VER', client: 'บริษัท ค จำกัด', gid: null, deal: '', owner: 'ฝน', tpl: 'tver1', start: '2027-01-04', budget: 0 });
    expect(p!.phases.flatMap((ph) => ph.tasks).map((t) => t.name)).toEqual(['สำรวจพื้นที่โครงการ', 'จัดทำ PDD', 'ยื่น อบก.']);
    await B.teamSync();
    await A.teamSync();
    expect(A.projects()[0].tpl).toBe('tver1');
    // the template changed later: the project keeps the plan it was made with
    const t = structuredClone(A.ctpl.tver1);
    t.phases[0].tasks.push({ wbs: '', name: 'ประชุมเปิดโครงการ', owner: 'cb', day: 2, days: 1, deliver: false });
    expect(A.saveTemplate(t).ok!.phases[0].tasks.map((x) => x.wbs)).toEqual(['1.1', '1.2', '1.3']);
    await A.teamSync();
    await B.teamSync();
    expect(B.ctpl.tver1.phases[0].tasks).toHaveLength(3);
    expect(B.projects()[0].phases.flatMap((ph) => ph.tasks)).toHaveLength(3);
    // deleted: gone on the other browser too
    A.deleteTemplate('tver1');
    await A.teamSync();
    await B.teamSync();
    expect(B.ctpl).toEqual({});
  });
  it("the team's version of CFO is used for new projects; deleting it brings the workbook's back", async () => {
    const cfo = structuredClone(BUILTIN_TPL[0]);
    cfo.title = 'CFO ฉบับทีม';
    cfo.phases[0].tasks[0].days = 9;
    expect(A.saveTemplate(cfo).ok).toBeTruthy();
    await A.teamSync();
    await B.teamSync();
    expect(templateOf('cfo').title).toBe('CFO ฉบับทีม');
    const p = B.addProject({ name: 'x', client: 'บริษัท ง จำกัด', gid: null, deal: '', owner: '', tpl: 'cfo', start: '2027-01-04', budget: 0 });
    const t11 = p!.phases[0].tasks[0];
    expect(daysBetween(t11.start, t11.end)).toBe(8);
    A.deleteTemplate('cfo');
    await A.teamSync();
    await B.teamSync();
    expect(templateOf('cfo').title).toBe(BUILTIN_TPL[0].title);
  });
});
