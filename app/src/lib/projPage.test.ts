/** What the page of a consulting project draws of its plan (lib/projPage.ts): the time, the marks on it, and their few words. Made-up plans. */
import { describe, expect, it } from 'vitest';
import { makeProject, newPlan, planPct, projectView, recToProject, type Phase, type Project, type Task, type TaskProg } from './consult';
import * as P from './projPage';

const { againstPlan, daysWords, planProgress } = P;
/** (a day stays on one line with its month: the space between them is one that no line breaks at) */
const sp = (t: string) => t.replace(/\u00a0/g, ' ');
const dayShort = (...a: Parameters<typeof P.dayShort>) => sp(P.dayShort(...a)), spanShort = (...a: Parameters<typeof P.spanShort>) => sp(P.spanShort(...a));
const planScale = (...a: Parameters<typeof P.planScale>) => { const s = P.planScale(...a); return { ...s, ticks: s.ticks.map((k) => ({ ...k, label: sp(k.label) })) }; };
const planMark = (...a: Parameters<typeof P.planMark>) => { const m = P.planMark(...a); return { ...m, when: sp(m.when), tip: sp(m.tip) }; };

const TODAY = '2026-12-29', AT = '2026-10-01T03:00:00.000Z';
const task = (start: string, end: string, x: Partial<Task> = {}): Task => {
  const prPlan = planPct({ start, end }, TODAY);
  return { wbs: '1.1', name: 'งานตัวอย่าง', owner: 'ทดสอบ', start, end, pr: prPlan, prPlan, prSet: false, deliver: false, ...x };
};
const plan = (...ts: Task[]): Phase[] => [{ no: 1, name: 'ช่วงตัวอย่าง', short: 'ช่วง', tasks: ts.map((t, i) => ({ ...t, wbs: `1.${i + 1}` })) }];
/** A project of the CFO plan from `start`, its tasks as given by hand. */
const project = (start: string, prog: Record<string, Partial<TaskProg>> = {}, status: 'open' | 'hold' = 'open'): Project => {
  const r = { ...makeProject({ id: 'p1', name: 'โครงการตัวอย่าง', client: 'บริษัท ตัวอย่าง จำกัด', gid: null, deal: '', owner: 'ทดสอบ', tpl: 'cfo', start, budget: 0, at: AT, by: 'ทดสอบ' }), status };
  return recToProject(r, Object.fromEntries(Object.entries(prog).map(([wbs, p]) => [`p1/${wbs}`, { pr: 0, set: true, at: AT, by: 'ทดสอบ', ...p }])), TODAY);
};
/** The year the plan of 10 months is drawn over, for the marks. */
const YEAR = planScale(plan(task('2026-09-01', '2027-06-30')), TODAY);
const mark = (t: Task, hold = false) => planMark(t, YEAR, TODAY, hold);

describe('days in few words', () => {
  it('a day, its month and its year never part at a line\'s end', () => {
    expect(P.dayShort('2027-02-07', TODAY)).toBe('7\u00a0ก.พ.\u00a070');
    expect(P.spanShort('2027-02-28', '2027-07-08')).toBe('28\u00a0ก.พ. ถึง 8\u00a0ก.ค.');
  });
  it('say the year only where it is not this one', () => {
    expect(dayShort('2026-02-07', TODAY)).toBe('7 ก.พ.');
    expect(dayShort('2027-02-07', TODAY)).toBe('7 ก.พ. 70');
  });
  it('say what two days share once', () => {
    expect(spanShort('2027-02-07', '2027-02-07')).toBe('7 ก.พ.');
    expect(spanShort('2027-02-13', '2027-02-15')).toBe('13 ถึง 15 ก.พ.');
    expect(spanShort('2027-02-28', '2027-07-08')).toBe('28 ก.พ. ถึง 8 ก.ค.');
    expect(spanShort('2026-02-13', '2027-02-15')).toBe('13 ก.พ. ถึง 15 ก.พ.');
  });
  it('and, for a plan of more than a year, the years that are not this one', () => {
    expect(spanShort('2027-02-07', '2027-02-07', TODAY)).toBe('7 ก.พ. 70');
    expect(spanShort('2027-02-13', '2027-02-15', TODAY)).toBe('13 ถึง 15 ก.พ. 70');
    expect(spanShort('2027-02-28', '2027-07-08', TODAY)).toBe('28 ก.พ. ถึง 8 ก.ค. 70');
    expect(spanShort('2028-11-15', '2029-01-13', TODAY)).toBe('15 พ.ย. 71 ถึง 13 ม.ค. 72');
    expect(spanShort('2026-11-15', '2027-01-13', TODAY)).toBe('15 พ.ย. ถึง 13 ม.ค. 70');
    expect(spanShort('2026-02-13', '2026-02-15', TODAY)).toBe('13 ถึง 15 ก.พ.');
  });
});

describe('the time a plan is drawn over', () => {
  it('whole months from its first day to its last, each named, its year where that begins', () => {
    const s = planScale(plan(task('2026-10-05', '2026-10-05'), task('2026-11-20', '2027-06-19')), TODAY);
    expect([s.from, s.to, s.unit]).toEqual(['2026-10-01', '2027-06-30', 'month']);
    expect(s.ticks.map((k) => k.label)).toEqual(['ต.ค.', 'พ.ย.', 'ธ.ค.', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.']);
    expect(s.ticks.filter((k) => k.year).map((k) => [k.label, k.year])).toEqual([['ต.ค.', '2569'], ['ม.ค.', '2570']]);
    expect(s.at('2026-10-01')).toBe(0);
    expect(s.ticks[1].at).toBeCloseTo((31 / s.days) * 100);
  });
  it('whole weeks, from a Monday, when the plan is under nine weeks long', () => {
    const s = planScale(plan(task('2026-12-22', '2026-12-24'), task('2027-01-12', '2027-01-12')), TODAY);
    expect([s.from, s.to, s.unit, s.days]).toEqual(['2026-12-21', '2027-01-17', 'week', 28]);
    expect(s.ticks.map((k) => k.label)).toEqual(['21 ธ.ค.', '28 ธ.ค.', '4 ม.ค.', '11 ม.ค.']);
    expect(s.ticks.map((k) => k.year)).toEqual(['2569', undefined, '2570', undefined]);
    // (63 days from the first to the last: months again)
    expect(planScale(plan(task('2026-12-01', '2027-02-01')), TODAY).unit).toBe('week');
    expect(planScale(plan(task('2026-12-01', '2027-02-02')), TODAY).unit).toBe('month');
  });
  it('more than six weeks: the first day of every other one', () => {
    const s = planScale(plan(task('2026-12-21', '2027-02-14')), TODAY);
    expect(s.unit).toBe('week');
    expect(s.ticks.map((k) => k.label)).toEqual(['21 ธ.ค.', '4 ม.ค.', '18 ม.ค.', '1 ก.พ.']);
    expect(planScale(plan(task('2026-12-21', '2027-01-31')), TODAY).ticks).toHaveLength(6);
  });
  it('one day: its week', () => {
    const s = planScale(plan(task(TODAY, TODAY)), TODAY);
    expect([s.from, s.to, s.days, s.ticks.length]).toEqual(['2026-12-28', '2027-01-03', 7, 1]);
  });
  it('a long plan names every second, third or sixth month, and its last name never runs past its end', () => {
    const names = (end: string) => planScale(plan(task('2026-01-05', end)), TODAY).ticks.map((k) => (k.year || '') + k.label);
    expect(names('2026-12-31')).toHaveLength(12);
    expect(names('2027-06-30')).toEqual(['2569ม.ค.', 'มี.ค.', 'พ.ค.', 'ก.ค.', 'ก.ย.', 'พ.ย.', '2570ม.ค.', 'มี.ค.', 'พ.ค.']);
    expect(names('2028-06-30')).toEqual(['2569ม.ค.', 'เม.ย.', 'ก.ค.', 'ต.ค.', '2570ม.ค.', 'เม.ย.', 'ก.ค.', 'ต.ค.', '2571ม.ค.', 'เม.ย.']);
    // (three years and half a month: the line of the last January is there, without its name)
    expect(names('2029-01-15')).toEqual(['2569ม.ค.', 'ก.ค.', '2570ม.ค.', 'ก.ค.', '2571ม.ค.', 'ก.ค.', '']);
  });
  it('holds the days the work really took, before the plan or after it', () => {
    const s = planScale(plan(task('2026-10-05', '2027-01-20', { aStart: '2026-09-28' }), task('2026-11-02', '2026-11-04', { aStart: '2026-11-02', aEnd: '2027-03-02', pr: 1, prSet: true })), TODAY);
    expect([s.from, s.to]).toEqual(['2026-09-01', '2027-03-31']);
  });
});

describe('a task on the plan', () => {
  it('stands on its days: a dot when they are few, else as long as they are', () => {
    const dot = mark(task('2027-02-01', '2027-02-02')), bar = mark(task('2027-02-01', '2027-04-30'));
    expect(dot).toMatchObject({ dot: true, state: 'todo', when: '1 ถึง 2 ก.พ.', say: '' });
    expect(dot.into).toBe(dot.out);
    expect(dot.into).toBeCloseTo(dot.left + dot.width / 2);
    expect(bar.dot).toBe(false);
    expect(bar.left).toBeCloseTo(YEAR.at('2027-02-01'));
    expect(bar.left + bar.width).toBeCloseTo(YEAR.at('2027-05-01'));
    // the line comes in at its start and goes out at its end
    expect(bar.into).toBeCloseTo(bar.left + 1);
    expect(bar.out).toBeCloseTo(bar.left + bar.width - 1);
  });
  it('is drawn on the days it really took, and its plan beside it only where the two are plainly apart', () => {
    const over = mark(task('2026-10-05', '2026-10-09', { aStart: '2026-10-05', aEnd: '2026-11-13', pr: 1, prSet: true }));
    expect(over).toMatchObject({ state: 'done', when: '5 ต.ค. ถึง 13 พ.ย.' });
    expect(over.plan!.left).toBeCloseTo(YEAR.at('2026-10-05'));
    expect(over.plan!.width).toBeCloseTo((5 / YEAR.days) * 100);
    expect(over.tip).toBe('1.1 งานตัวอย่าง | แผน 5 ถึง 9 ต.ค. | จริง 5 ต.ค. ถึง 13 พ.ย. | ช้ากว่าแผน 35 วัน | คืบหน้า 100% ใส่เอง');
    expect(mark(task('2026-10-05', '2026-10-09', { aStart: '2026-10-06', aEnd: '2026-10-12', pr: 1, prSet: true })).plan).toBeUndefined();
    expect(mark(task('2026-10-05', '2026-10-09')).plan).toBeUndefined();
    // under way: up to today
    const going = mark(task('2026-10-19', '2027-01-29', { aStart: '2026-10-26', pr: 0.55, prSet: true }));
    expect(going.left + going.width).toBeCloseTo(YEAR.at('2026-12-30'));
    expect(going.tip).toContain('จริง 26 ต.ค. ถึง 29 ธ.ค. (ยังไม่เสร็จ)');
  });
  it('says what is late, and what is behind its plan by a figure someone put; nothing of a task that is done or to come', () => {
    expect(mark(task('2026-12-14', '2026-12-18', { pr: 0.4, prSet: true }))).toMatchObject({ state: 'late', say: 'เลยกำหนด 11 วัน' });
    expect(mark(task('2026-10-19', '2027-01-29', { pr: 0.55, prSet: true }))).toMatchObject({ state: 'going', say: 'ช้ากว่าแผน 15%' });
    expect(mark(task('2026-10-19', '2027-01-29', { pr: 0.9, prSet: true })).say).toBe('');
    expect(mark(task('2026-10-19', '2027-01-29')).say).toBe(''); // (the plan's own figure is on the plan)
    expect(mark(task('2026-10-05', '2026-10-09')).say).toBe('');
    expect(mark(task('2027-02-01', '2027-02-02')).say).toBe('');
    // on hold no task is late or behind
    expect(mark(task('2026-12-14', '2026-12-18', { pr: 0.4, prSet: true }), true)).toMatchObject({ state: 'going', say: '' });
    expect(mark(task('2026-12-14', '2026-12-18', { pr: 0, prSet: true }), true)).toMatchObject({ state: 'todo', say: '' });
  });
  it('has its words where there is room for them: right of it, else left of it, else on it', () => {
    expect(mark(task('2026-09-07', '2026-09-09')).side).toBe('r');
    expect(mark(task('2027-06-14', '2027-06-14')).side).toBe('l');
    expect(mark(task('2026-10-05', '2027-06-14')).side).toBe('on');
    // more words need more room
    const t = task('2027-03-01', '2027-04-10');
    expect(mark(t).side).toBe('l');
    expect(planMark(task('2026-11-16', '2027-01-29', { pr: 0.1, prSet: true }), YEAR, TODAY, false).side).toBe('r');
    // no room anywhere: on the side that has more
    const s = planScale(plan(task('2026-12-21', '2027-01-17')), TODAY);
    expect(planMark(task('2026-12-25', '2027-01-12'), s, TODAY, false).side).toBe('on');
    expect(planMark(task('2026-12-26', '2026-12-30', { pr: 0.1, prSet: true, start: '2026-12-26' }), planScale(plan(task('2026-12-21', '2027-01-03')), TODAY), TODAY, false).side).toBe('l');
  });
  it('names the years in a plan of more than a year, in which a day and its month come twice', () => {
    const s = planScale(plan(task('2026-01-05', '2029-01-15')), TODAY), m = planMark(task('2028-11-15', '2029-01-13'), s, TODAY, false);
    expect(m.when).toBe('15 พ.ย. 71 ถึง 13 ม.ค. 72');
    expect(m.tip).toContain('แผน 15 พ.ย. 71 ถึง 13 ม.ค. 72');
    expect(mark(task('2027-02-01', '2027-02-02')).when).toBe('1 ถึง 2 ก.พ.');
  });
});

describe('the project against its plan', () => {
  it('begun: behind, ahead or on it, in whole percents', () => {
    const on = project('2026-10-05');
    expect(planProgress(on, TODAY)).toBeCloseTo(projectView(on, TODAY).progress);
    expect(againstPlan(on, projectView(on, TODAY), TODAY)).toBe('ตามแผน');
    const behind = project('2026-10-05', { 1.3: { pr: 0 }, 1.4: { pr: 0 } });
    expect(againstPlan(behind, projectView(behind, TODAY), TODAY)).toBe('ช้ากว่าแผน 8%');
    const ahead = project('2026-10-05', { 2.4: { pr: 1 }, 2.5: { pr: 1 } });
    expect(againstPlan(ahead, projectView(ahead, TODAY), TODAY)).toBe('เร็วกว่าแผน 8%');
  });
  it('says nothing of one not begun, on hold or done', () => {
    for (const p of [project('2027-01-26'), project('2026-10-05', { 1.3: { pr: 0 } }, 'hold'), project('2025-10-06')]) expect(againstPlan(p, projectView(p, TODAY), TODAY), p.status).toBe('');
    expect(project('2025-10-06').status).toBe('done');
  });
  it('and its days from today', () => {
    const says = (p: Project) => daysWords(p, projectView(p, TODAY), TODAY);
    expect(says(project('2027-01-26'))).toBe('เริ่มในอีก 28 วัน');
    expect(says(project('2026-10-05'))).toBe('เหลืออีก 172 วัน');
    expect(says(project('2026-10-05', {}, 'hold'))).toBe('พักไว้');
    expect(says(project('2025-10-06'))).toBe('เสร็จครบทุกงาน');
    // the last day, and after it with work still open
    expect(says(project('2026-04-16', { 5.4: { pr: 0.5 } }))).toBe('ครบกำหนดวันนี้');
    expect(says(project('2026-04-06', { 5.4: { pr: 0.5 } }))).toBe('เลยวันเสร็จตามแผน 10 วัน');
  });
  it('the days of the built-in plan stand on the time drawn for it', () => {
    const phases = newPlan('cfo', '2026-10-05', 'cb'), s = planScale(phases, TODAY), all = phases.flatMap((p) => p.tasks).map((t) => planMark(t, s, TODAY, false));
    for (const m of all) (expect(m.left).toBeGreaterThanOrEqual(0), expect(m.left + m.width).toBeLessThanOrEqual(100.0001));
  });
});
