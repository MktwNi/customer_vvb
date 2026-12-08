/**
 * Master Plan's one shape for every service's plan (owner, Dec 2569: "มีหลายบริการมากเลย ทั้งที่ปรึกษา ทวนสอบ งานอบรม
 * หรืออื่นๆ ... Master plan อ่ะครับจะดึงแผนทั้งหมดมาใส่"): each service hands its jobs over the same way, the page
 * works out late / this week / next week and each job's stages from that alone.
 */
import { describe, expect, it } from 'vitest';
import { sampleProjects } from './consult';
import { addDays } from './format';
import {
  PLAN_SOURCES, consultPlans, jobView, planOwners, planServices, planTodo, projectJob, svcCounts, trainingPlans, verifyPlans,
  type PlanJob, type PlanService, type PlanSource,
} from './masterPlan';
import type { GccEngine } from './engine';
import { makeRun } from './evStore';

const TODAY = '2026-12-05'; // a Saturday: this week ends tomorrow, next week is 7 to 13 Dec
const fake = (caps: string[], projects: unknown[] = []) =>
  ({ can: (k: string) => caps.includes(k), projects: () => projects, projectOf: (r: unknown) => r, evRuns: () => [], ev: {} }) as unknown as GccEngine;

const job = (id: string, status: PlanJob['status'], items: [string, string, string, number, string?][]): PlanJob => ({
  id, name: 'งาน ' + id, status, owner: 'เจ้าของ',
  stages: [{ name: 'ช่วงเดียว', items: items.map(([n, start, end, pr, owner]) => ({ id: n, name: n, start, end, pr, owner })) }],
});
const svc = (key: string, jobs: PlanJob[]): PlanService => ({ key, name: 'บริการ ' + key, color: '#000', source: 'real', jobs });

describe('a consulting project as a plan job', () => {
  const p = sampleProjects(TODAY).find((x) => x.id === 'g')!;
  const j = projectJob(p);
  it('its phases are the stages, its tasks the items, with their WBS, owners by name and deliverables as milestones', () => {
    expect(j.stages.map((s) => s.short)).toEqual(p.phases.map((ph) => ph.short));
    expect(j.stages[0].items[0]).toMatchObject({ id: '1.1', code: '1.1', owner: expect.not.stringMatching(/^c[a-d]$/) });
    expect(j.stages.flatMap((s) => s.items).filter((t) => t.milestone).map((t) => t.code)).toEqual(['2.4', '2.5', '2.6', '3.6', '5.4']);
  });
  it('it opens on its project in งานที่ปรึกษา', () => {
    expect(j.link).toEqual({ tab: 'consult', ui: { csPage: 'list', csProj: 'g' } });
  });
});

describe('what to do now, across services', () => {
  const S = [
    svc('a', [job('1', 'going', [['เลย', '2026-11-20', '2026-12-01', 0.5, 'ก'], ['เสาร์', '2026-12-01', '2026-12-05', 0, 'ข'], ['อาทิตย์', '2026-12-06', '2026-12-06', 0, 'ก'], ['จันทร์หน้า', '2026-12-07', '2026-12-07', 0, 'ข'], ['อีกสองสัปดาห์', '2026-12-14', '2026-12-14', 0, 'ก'], ['เสร็จแล้ว', '2026-11-01', '2026-11-02', 1, 'ก']])]),
    svc('b', [job('2', 'open', [['ยังไม่เริ่มงาน', '2026-11-01', '2026-12-02', 0, 'ก']]), job('3', 'going', [['ของบริการ b', '2026-12-08', '2026-12-13', 0, 'ค']])]),
  ];
  it('late, due by Sunday, due the week after; only the jobs under way; done and later work left out', () => {
    const t = planTodo(S, TODAY);
    expect(t.late.map((x) => x.item.name)).toEqual(['เลย']);
    expect(t.week.map((x) => x.item.name)).toEqual(['เสาร์', 'อาทิตย์']);
    expect(t.next.map((x) => [x.svc.key, x.item.name])).toEqual([['a', 'จันทร์หน้า'], ['b', 'ของบริการ b']]);
  });
  it('one person: only their items; everyone with work open is offered', () => {
    expect(planTodo(S, TODAY, 'ข').week.map((x) => x.item.name)).toEqual(['เสาร์']);
    expect(planOwners(S)).toEqual(['ก', 'ข', 'ค']);
  });
  it('a service tile counts its jobs under way, its late items and those due by Sunday', () => {
    expect(svcCounts(S[0], TODAY)).toEqual({ going: 1, late: 1, week: 2 });
    expect(svcCounts(S[1], TODAY)).toEqual({ going: 1, late: 0, week: 0 });
  });
});

describe('a job on a day', () => {
  it('its span, progress and late items; a job on hold has nothing late', () => {
    const j = job('1', 'going', [['ก', '2026-11-01', '2026-11-10', 1], ['ข', '2026-11-05', '2026-12-01', 0.5]]);
    expect(jobView(j, TODAY)).toMatchObject({ from: '2026-11-01', to: '2026-12-01', progress: 0.75, done: 1, total: 2, late: 1 });
    expect(jobView({ ...j, status: 'hold' }, TODAY).late).toBe(0);
  });
});

describe('the services', () => {
  it('งานที่ปรึกษา: the team\'s projects; its samples while it has none; nothing without ดูงานที่ปรึกษา', () => {
    const real = sampleProjects(TODAY).slice(0, 2);
    expect(consultPlans(fake(['cs.view'], real), TODAY)).toMatchObject({ source: 'real', jobs: [{ id: 'e' }, { id: 'f' }] });
    expect(consultPlans(fake(['cs.view']), TODAY)).toMatchObject({ source: 'none', jobs: [], note: 'ยังไม่มีโครงการที่ปรึกษา' });
    expect(consultPlans(fake([]), TODAY)).toMatchObject({ source: 'none', jobs: [], note: 'บัญชีนี้ยังไม่มีสิทธิ์ ดูงานที่ปรึกษา' });
  });
  it('งานทวนสอบ and งานอบรม: samples, each saying why, with something late and something due', () => {
    for (const f of [verifyPlans, trainingPlans]) {
      const s = f(fake(['mp.view', 'ev.view']), TODAY)!;
      expect(s.source).toBe('sample');
      expect(s.note).toBeTruthy();
      const c = svcCounts(s, TODAY);
      expect(c.going).toBeGreaterThan(0);
      expect(c.late).toBeGreaterThan(0);
      expect(planTodo([s], TODAY).next.length).toBeGreaterThan(0);
    }
  });
  it('งานอบรม: the team\'s runs once it has one, each opening on its Checklist; nothing without ดูคอร์สอบรม', () => {
    const rec = makeRun({ id: 'run1', course: 'cfo-basic', start: '2027-01-14', days: 2, time: '09:00–16:00', mode: 'onsite', venue: 'ห้อง A', seats: 40, normal: 4000, early: 0, earlyDays: 0, no: 1, at: '', by: '', ck: 'x'.repeat(24), hours: 12 });
    const e = { can: (k: string) => k === 'ev.view', evRuns: () => [rec], ev: { run1: rec } } as unknown as GccEngine;
    const s = trainingPlans(e, TODAY)!;
    expect(s).toMatchObject({ source: 'real', jobs: [{ id: 'run1', name: 'CFO พื้นฐาน รุ่น 1', client: 'CFO พื้นฐาน', status: 'open' }] });
    expect(s.jobs[0].link).toEqual({ tab: 'event', ui: { evPage: 'batches', evBatch: 'run1', evTab: 'task' } });
    expect(s.note).toBeUndefined();
    expect(trainingPlans(fake([]), TODAY)).toMatchObject({ source: 'none', jobs: [], note: 'บัญชีนี้ยังไม่มีสิทธิ์ ดูคอร์สอบรม' });
  });
  it('the samples move with today, so they never go stale', () => {
    const later = addDays(TODAY, 98); // the same weekday, 14 weeks on
    const ev = fake(['ev.view']);
    expect(svcCounts(trainingPlans(ev, later)!, later)).toEqual(svcCounts(trainingPlans(ev, TODAY)!, TODAY));
    expect(svcCounts(trainingPlans(ev, TODAY)!, TODAY).going).toBeGreaterThan(0);
  });
  it('a new service is one more source: it shows with the others, in order; a source may leave itself out', () => {
    const extra: PlanSource = () => svc('new', []);
    const none: PlanSource = () => null;
    expect(planServices(fake(['cs.view', 'mp.view', 'ev.view']), TODAY, [...PLAN_SOURCES, none, extra]).map((s) => s.key)).toEqual(['consult', 'verify', 'event', 'new']);
  });
});
