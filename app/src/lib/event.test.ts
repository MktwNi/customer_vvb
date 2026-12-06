import { describe, expect, it } from 'vitest';
import { dashTodo, projectView } from './consult';
import {
  RUN_PLAN, orderCounts, perSeat, runJobs, runPlan, sampleOrders, samplePlans, sampleRuns, stepDates, tWords, whtOf,
} from './event';

const TODAY = '2026-12-05';

describe('a run\'s plan, counted from its days', () => {
  it('puts before-the-run steps before its first day and after-the-run steps after its last', () => {
    expect(stepDates({ day: -60, days: 1 }, '2027-01-14', '2027-01-15')).toEqual({ start: '2026-11-15', end: '2026-11-15' });
    expect(stepDates({ day: -35, days: 21 }, '2027-01-14', '2027-01-15')).toEqual({ start: '2026-12-10', end: '2026-12-30' });
    expect(stepDates({ day: 0, days: 0 }, '2027-01-14', '2027-01-15')).toEqual({ start: '2027-01-14', end: '2027-01-15' });
    expect(stepDates({ day: 2, days: 2, after: true }, '2027-01-14', '2027-01-15')).toEqual({ start: '2027-01-17', end: '2027-01-18' });
  });
  it('says where a day is from the run', () => {
    expect(tWords('2026-12-05', '2027-01-14', '2027-01-15')).toBe('T-40');
    expect(tWords('2027-01-15', '2027-01-14', '2027-01-15')).toBe('วันอบรม');
    expect(tWords('2027-01-18', '2027-01-14', '2027-01-15')).toBe('T+3');
  });
  it('has its phases one after another, so a run is one row on a time line', () => {
    const r = sampleRuns(TODAY).find((x) => x.id === 'r5')!;
    const v = projectView(runPlan(r, TODAY), TODAY);
    for (let i = 1; i < v.phases.length; i++) expect(v.phases[i].from > v.phases[i - 1].to).toBe(true);
    expect(v.phases[3]).toMatchObject({ from: r.start, to: r.end });
    expect(v.from).toBe('2026-11-15'); // T-60
    expect(RUN_PLAN.flatMap((ph) => ph.steps).filter((s) => s.deliver).map((s) => s.wbs)).toEqual(['5.2']);
  });
  it('takes the progress given, else counts a step that has ended as done on a run under way', () => {
    const r = sampleRuns(TODAY).find((x) => x.id === 'r5')!;
    const p = runPlan(r, TODAY, { '1.4': 0.5 });
    const t = (w: string) => p.phases.flatMap((ph) => ph.tasks).find((x) => x.wbs === w)!;
    expect(t('1.1').pr).toBe(1);
    expect(t('1.4').pr).toBe(0.5);
    expect(t('4.1').pr).toBe(0);
    expect(p.status).toBe('going');
  });
  it('is not started for a draft, on hold when cancelled, done when every step is', () => {
    const [r5, , v2, , x1] = sampleRuns(TODAY);
    expect(runPlan(v2, TODAY).status).toBe('open');
    expect(runPlan(v2, TODAY).phases.flatMap((ph) => ph.tasks).every((t) => t.pr === 0)).toBe(true);
    expect(runPlan({ ...r5, status: 'cancel' }, TODAY).status).toBe('hold');
    expect(runPlan(x1, TODAY).status).toBe('done');
  });
});

describe('the sample runs', () => {
  it('keep their shape on any day: one open run 40 days ahead, the run of yesterday with its work after it', () => {
    for (const day of [TODAY, '2027-03-01']) {
      const plans = samplePlans(day);
      const by = Object.fromEntries(plans.map((p) => [p.id, p.status]));
      expect(by).toEqual({ r5: 'going', r6: 'going', v2: 'open', r4: 'going', x1: 'done', r3: 'done' });
      const { late } = dashTodo(plans, day);
      expect(late.map((x) => `${x.p.id} ${x.t.wbs}`)).toEqual(['r5 1.4']);
    }
  });
  it('hand Master Plan a job a run, opening on its Checklist, its days and certificate marked', () => {
    const jobs = runJobs(TODAY);
    expect(jobs.map((j) => j.id)).toEqual(['r5', 'r6', 'v2', 'r4', 'x1', 'r3']);
    const j = jobs[0];
    expect(j.link).toEqual({ tab: 'event', ui: { evPage: 'batches', evBatch: 'r5', evTab: 'task' } });
    expect(j.client).toBe('CFO พื้นฐาน');
    expect(j.stages).toHaveLength(5);
    expect(j.stages.flatMap((s) => s.items).filter((i) => i.milestone).map((i) => i.code)).toEqual(['4.1', '5.2']);
  });
});

describe('orders', () => {
  it('count the people of each tab of ผู้สมัคร', () => {
    expect(orderCounts(sampleOrders())).toEqual({ all: 17, due: 7, paid: 10, wht: 2, wait: 2 });
  });
  it('withhold 3% from a company, nothing from a person', () => {
    expect(whtOf({ juristic: true, amount: 12000 })).toBe(360);
    expect(whtOf({ juristic: false, amount: 4000 })).toBe(0);
  });
  it('cost per paid seat only when money was spent and seats were paid', () => {
    expect(perSeat({ spent: 9800, paid: 13 })).toBe(754);
    expect(perSeat({ spent: 0, paid: 4 })).toBeNull();
    expect(perSeat({ spent: 100, paid: 0 })).toBeNull();
  });
});
