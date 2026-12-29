/** What the page of a consulting project draws of its plan (lib/projPage.ts): the time, the bars on it, and their few words. Made-up plans. */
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
/** The time a plan of 10 months is drawn over, for the bars. */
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
  it('where there is little room the names a year begins at stay, then those that stand clear of them and of the end', () => {
    const stay = (from: string, to: string) => planScale(plan(task(from, to)), TODAY).ticks.filter((k) => k.label && k.spare == null).map((k) => (k.year || '') + k.label);
    expect(stay('2026-09-21', '2027-06-05')).toEqual(['2569ก.ย.', 'พ.ย.', '2570ม.ค.', 'มี.ค.', 'พ.ค.']);
    expect(stay('2026-10-05', '2027-06-19')).toEqual(['2569ต.ค.', '2570ม.ค.', 'มี.ค.', 'พ.ค.']);
    expect(stay('2026-01-05', '2029-01-15')).toEqual(['2569ม.ค.', '2570ม.ค.', '2571ม.ค.']);
    expect(stay('2026-12-21', '2027-02-14')).toEqual(['256921 ธ.ค.', '25704 ม.ค.', '18 ม.ค.', '1 ก.พ.']);
    expect(stay('2026-12-21', '2027-01-24')).toEqual(['256921 ธ.ค.', '25704 ม.ค.']); // (five weeks, all named where there is room)
    // a spare one knows the room it has: to the name next to it, or to the end where that is nearer
    const s = planScale(plan(task('2026-01-15', '2027-05-20')), TODAY), near = s.ticks.filter((k) => k.spare != null);
    expect(near.length).toBeGreaterThan(3);
    for (const k of near) expect(k.spare! * 100, k.day).toBeLessThanOrEqual(100 - k.at + 1e-9);
    expect(near.at(-1)!.spare! * 100).toBeCloseTo(100 - near.at(-1)!.at);
  });
  it('holds the days the work really took, before the plan or after it', () => {
    const s = planScale(plan(task('2026-10-05', '2027-01-20', { aStart: '2026-09-28' }), task('2026-11-02', '2026-11-04', { aStart: '2026-11-02', aEnd: '2027-03-02', pr: 1, prSet: true })), TODAY);
    expect([s.from, s.to]).toEqual(['2026-09-01', '2027-03-31']);
  });
});

/** Where a bar ends, on the plan's time (0 to 100); `part`: of one that is deep only so far. */
const end = (b: P.PlanBar, part = 1) => b.left + b.width * part;
/** … and where a day does. */
const dayEnd = (iso: string, s = YEAR) => s.at(iso) + 100 / s.days;

describe('a task on the plan', () => {
  it('still open: a pale bar on the days of its plan, deep as far as it is done', () => {
    const { plan, ...none } = mark(task('2027-02-01', '2027-04-30')).bars;
    expect(plan!.left).toBeCloseTo(YEAR.at('2027-02-01'));
    expect(end(plan!)).toBeCloseTo(dayEnd('2027-04-30'));
    expect(none).toEqual({});
    // as planned: deep up to today
    const on = mark(task('2026-10-19', '2027-01-29')).bars;
    expect(end(on.plan!, on.part)).toBeCloseTo(dayEnd(TODAY), 0);
    // behind: short of today; ahead: past it
    const part = (pr: number, x: Partial<Task> = {}) => { const { bars, state } = mark(task('2026-10-19', '2027-01-29', { pr, prSet: true, ...x })); return { state, bars, to: end(bars.plan!, bars.part) }; };
    expect(part(0.55)).toMatchObject({ state: 'going', bars: { part: 0.55 } });
    expect(part(0.55).to).toBeLessThan(YEAR.at(TODAY));
    expect(part(0.9).to).toBeGreaterThan(dayEnd(TODAY));
    // the day it really began is no other bar: that is said on pointing
    expect(part(0.55, { aStart: '2026-10-26' }).bars).toEqual(part(0.55).bars);
    expect(mark(task('2026-10-19', '2027-01-29', { aStart: '2026-10-26', pr: 0.55, prSet: true }))).toMatchObject({ when: '19 ต.ค. ถึง 29 ม.ค.', tip: expect.stringContaining('จริง 26 ต.ค. ถึง 29 ธ.ค. (ยังไม่เสร็จ)') });
    // nothing done, its days over: that is late, unless the project is on hold
    expect(mark(task('2026-12-14', '2026-12-18', { pr: 0, prSet: true }), true).bars).not.toHaveProperty('part');
  });
  it('done: deep on the days it really took, and its plan a thin one under it only where the two are plainly apart', () => {
    const { bars, ...over } = mark(task('2026-10-05', '2026-10-09', { aStart: '2026-10-05', aEnd: '2026-11-13', pr: 1, prSet: true }));
    expect(over).toMatchObject({ state: 'done', when: '5 ต.ค. ถึง 13 พ.ย.' });
    expect(over.tip).toBe('1.1 งานตัวอย่าง | แผน 5 ถึง 9 ต.ค. | จริง 5 ต.ค. ถึง 13 พ.ย. | ช้ากว่าแผน 35 วัน | คืบหน้า 100% ใส่เอง');
    expect(bars.plan).toBeUndefined();
    expect(end(bars.real!)).toBeCloseTo(dayEnd('2026-11-13'));
    expect(bars.under!.left).toBeCloseTo(YEAR.at('2026-10-05'));
    expect(bars.under!.width).toBeCloseTo((5 / YEAR.days) * 100);
    // a few days more or less, or no real days known: the one bar
    for (const x of [{ aStart: '2026-10-06', aEnd: '2026-10-12', pr: 1, prSet: true }, {}]) expect(Object.keys(mark(task('2026-10-05', '2026-10-09', x)).bars)).toEqual(['real']);
    // so too where a bar no longer than can be seen hides the difference: there is a week between them, and both are drawn as long
    expect(mark(task('2026-12-01', '2026-12-02', { aStart: '2026-12-01', aEnd: '2026-12-09', pr: 1, prSet: true })).bars).not.toHaveProperty('under');
  });
  it('late: from the day it began to today, and its plan under it', () => {
    const { bars } = mark(task('2026-11-02', '2026-11-20', { pr: 0.4, prSet: true, aStart: '2026-11-09' }));
    expect(bars.real!.left).toBeCloseTo(YEAR.at('2026-11-09'));
    expect(end(bars.real!)).toBeCloseTo(dayEnd(TODAY));
    expect(end(bars.under!)).toBeCloseTo(dayEnd('2026-11-20'));
    expect(mark(task('2026-11-02', '2026-11-20', { pr: 0.4, prSet: true })).bars.real!.left).toBeCloseTo(YEAR.at('2026-11-02'));
  });
  it('knows which days are over: a bar drawn longer than they are, to be seen, then stops at today', () => {
    expect(mark(task('2026-12-28', '2026-12-28')).bars.real!.over).toBe(true);
    expect(mark(task('2026-12-28', '2026-12-29')).bars.real!.over).toBe(true);
    expect(mark(task('2026-12-28', '2026-12-30')).bars.plan!.over).toBe(false);
    // (today: the middle of its day)
    expect(P.nowAt(YEAR, TODAY)).toBeCloseTo((YEAR.at(TODAY) + dayEnd(TODAY)) / 2);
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
  it('has its words where there is room for them: right of its bars, else left of them, else on them', () => {
    expect(mark(task('2026-09-07', '2026-09-09')).side).toBe('r');
    expect(mark(task('2027-06-14', '2027-06-14')).side).toBe('l');
    expect(mark(task('2026-10-05', '2027-06-14')).side).toBe('on');
    // more words need more room, and a wider screen has more
    const t = task('2027-02-22', '2027-03-31'), said = task('2026-12-20', '2027-03-20', { pr: 0.01, prSet: true });
    expect([mark(t).side, planMark(t, YEAR, TODAY, false, 40).side]).toEqual(['l', 'r']);
    expect([planMark(task('2026-12-20', '2027-03-20'), YEAR, TODAY, false, 48).side, planMark(said, YEAR, TODAY, false, 48).side]).toEqual(['r', 'l']);
    // no room anywhere: on the side that has more
    const s = planScale(plan(task('2026-12-21', '2027-01-17')), TODAY);
    expect(planMark(task('2026-12-25', '2027-01-12'), s, TODAY, false).side).toBe('on');
    expect(planMark(task('2026-12-26', '2026-12-30', { pr: 0.1, prSet: true }), planScale(plan(task('2026-12-21', '2027-01-03')), TODAY), TODAY, false).side).toBe('l');
  });
  it('knows how wide its words are, a little to spare: as measured in the page, in em of their size', () => {
    const measured = { '28 พ.ย.': 3.3, '14 ถึง 18 ธ.ค.': 6, '5 ต.ค. ถึง 27 พ.ย.': 7.6, '26 ต.ค. ถึง 29 ธ.ค.': 8.07, '15 พ.ย. 71 ถึง 13 ม.ค. 72': 11.02, 'เลยกำหนด 32 วัน': 7.23, 'เลยกำหนด 1,123 วัน': 8.7, 'ช้ากว่าแผน 15%': 6.89, 'ช้ากว่าแผน 100%': 7.49 };
    // (4px of 13 before them and after them)
    for (const [t, em] of Object.entries(measured)) (expect(P.wide(t), t).toBeGreaterThan(em + 8 / 13), expect(P.wide(t), t).toBeLessThan(em + 8 / 13 + 0.5));
    expect(P.wide('')).toBe(0);
  });
  it('names the years in a plan of more than a year, in which a day and its month come twice', () => {
    const s = planScale(plan(task('2026-01-05', '2029-01-15')), TODAY), m = planMark(task('2028-11-15', '2029-01-13'), s, TODAY, false);
    expect(m.when).toBe('15 พ.ย. 71 ถึง 13 ม.ค. 72');
    expect(m.tip).toContain('แผน 15 พ.ย. 71 ถึง 13 ม.ค. 72');
    expect(mark(task('2027-02-01', '2027-02-02')).when).toBe('1 ถึง 2 ก.พ.');
  });
});

describe('the work of the whole project, planned and real', () => {
  const read = (p: Project) => { const s = P.planScale(p.phases, TODAY); return { s, w: P.workLines(p, s, TODAY), v: projectView(p, TODAY) }; };
  const rises = (l: [number, number][]) => l.every(([x, y], i) => !i || (x > l[i - 1][0] && y >= l[i - 1][1]));
  it('as planned from nothing to all of it, as done up to today: both through the figures the page says', () => {
    const p = project('2026-10-05', { 1.3: { pr: 0 }, 1.4: { pr: 0 } }), { s, w, v } = read(p), now = s.at(TODAY) + 100 / s.days;
    expect(w.plan[0]).toEqual([0, 0]);
    expect(w.plan.at(-1)).toEqual([100, 100]);
    expect(w.plan.find(([x]) => Math.abs(x - now) < 1e-6)![1]).toBeCloseTo(planProgress(p, TODAY) * 100);
    expect(w.real[0]).toEqual([0, 0]);
    expect(w.real.at(-1)![0]).toBeCloseTo(now);
    expect(w.real.at(-1)![1]).toBeCloseTo(v.progress * 100);
    expect(rises(w.plan) && rises(w.real)).toBe(true);
    // a point at the end of each month, and today
    expect(w.plan).toHaveLength(s.ticks.length + 2);
  });
  it('a task counts over the days it really took; on its plan where nobody said otherwise', () => {
    const t = task('2026-10-01', '2026-10-31', { aStart: '2026-11-01', aEnd: '2026-11-30', pr: 1, prSet: true }), by = (d: string) => P.doneBy(t, d, TODAY);
    expect(['2026-10-31', '2026-11-15', '2026-11-30', TODAY].map(by)).toEqual([0, 0.5, 1, 1]);
    expect(P.doneBy(task('2026-10-01', '2026-10-10'), '2026-10-05', TODAY)).toBe(0.5);
    expect(P.doneBy(task('2027-02-01', '2027-02-10'), TODAY, TODAY)).toBe(0);
    // a figure put without its days: from the plan's first day; to today while the work goes on, to the plan's last day once it is done
    expect(P.doneBy(task('2026-12-20', '2026-12-24', { pr: 0.4, prSet: true }), '2026-12-24', TODAY)).toBeCloseTo(0.2);
    expect(P.doneBy(task('2026-12-20', '2026-12-24', { pr: 1, prSet: true }), '2026-12-24', TODAY)).toBe(1);
    // nothing done, and done before its days came: nothing until today
    expect(P.doneBy(task('2026-12-01', '2026-12-10', { pr: 0, prSet: true }), '2026-12-20', TODAY)).toBe(0);
    expect([P.doneBy(task('2027-02-01', '2027-02-10', { pr: 1, prSet: true }), '2026-12-20', TODAY), P.doneBy(task('2027-02-01', '2027-02-10', { pr: 1, prSet: true }), TODAY, TODAY)]).toEqual([0, 1]);
  });
  it('one not begun has no line of work done; one whose plan is over ends with what is done', () => {
    expect(read(project('2027-01-26')).w.real).toEqual([]);
    const { w, v } = read(project('2026-01-05', { 5.4: { pr: 0.5 } }));
    expect(w.real.at(-1)).toEqual([100, v.progress * 100]);
    expect(read(project('2025-10-06')).w.real.at(-1)).toEqual([100, 100]);
  });
  it('a soft line through its points, which never leaves the room between two of them', () => {
    const pts: [number, number][] = [[0, 0], [10, 16], [20, 17], [30, 17], [40, 80], [100, 100]], d = P.risePath(pts), n = d.match(/-?[\d.]+/g)!.map(Number);
    expect(d).toMatch(/^M0 100C/);
    expect((d.match(/C/g) || []).length).toBe(5);
    pts.slice(1).forEach(([x, y], i) => {
      const [x1, y1, x2, y2, x3, y3] = n.slice(2 + i * 6, 8 + i * 6), [x0, y0] = pts[i];
      expect([x3, y3]).toEqual([x, 100 - y]);
      for (const k of [y1, y2]) (expect(100 - k).toBeGreaterThanOrEqual(y0 - 1e-6), expect(100 - k).toBeLessThanOrEqual(y + 1e-6));
      for (const k of [x1, x2]) (expect(k).toBeGreaterThanOrEqual(x0), expect(k).toBeLessThanOrEqual(x));
    });
    expect([P.risePath([[0, 0]]), P.risePath([])]).toEqual(['', '']);
  });
  it('is one line with the plan while the work is on it, also in a plan of years named by the half', () => {
    const long = plan(...Array.from({ length: 24 }, (_, i) => { const d = `${2026 + Math.floor(i / 8)}-${String((i % 8) + 1).padStart(2, '0')}-05`; return task(d, d); }));
    for (const p of [project('2026-10-05'), project('2026-01-26'), { ...project('2026-10-05'), phases: long }]) {
      const { w } = read(p);
      expect(P.risePath(w.plan).startsWith(P.risePath(w.real, w.next)), String(p.phases.length)).toBe(true);
    }
    // behind it, the line of the work ends below the other and goes no further than today
    const { w } = read(project('2026-10-05', { 1.3: { pr: 0 } }));
    expect(P.risePath(w.real, w.next).match(/C/g)).toHaveLength(w.real.length - 1);
  });
  it('a phase: what its plan says for today, and the days worked on it', () => {
    const p = project('2026-10-05', { 2.1: { pr: 1, aStart: '2026-10-20', aEnd: '2026-10-21' }, 2.2: { pr: 0.3 } }), [one, two, three] = p.phases;
    expect(P.planOf(one.tasks, TODAY)).toBe(1);
    expect(P.planOf(two.tasks, TODAY)).toBeCloseTo(two.tasks.reduce((n, t) => n + planPct(t, TODAY), 0) / two.tasks.length);
    expect(P.workDays(two.tasks, TODAY)).toEqual({ from: '2026-10-20', to: TODAY });
    expect(P.workDays(one.tasks, TODAY)!.to < '2026-11-30').toBe(true);
    expect(P.workDays(three.tasks, TODAY)).toBeNull();
  });
});

describe('a phase on the plan', () => {
  /** The bars of one phase of these tasks, and where the deep part of an open one ends. */
  const bars = (...ts: Task[]) => {
    const [ph] = plan(...ts), v = { from: ts.map((t) => t.start).sort()[0], to: ts.map((t) => t.end).sort().at(-1)!, pct: ts.reduce((n, t) => n + t.pr, 0) / ts.length }, b = P.phaseBars(ph, v, YEAR, TODAY);
    return { ...b, to: b.plan && b.part !== undefined ? end(b.plan, b.part) : undefined };
  };
  const put = (pr: number): Partial<Task> => ({ pr, prSet: true });
  const oct: [string, string] = ['2026-10-05', '2026-10-30'], now: [string, string] = ['2026-12-01', '2027-01-31'], mar: [string, string] = ['2027-03-01', '2027-03-31'];
  it('as planned: deep up to today, however its tasks lie in it', () => {
    for (const ts of [[task(...oct), task(...now)], [task(...oct), task(...now), task(...mar)], [task(...oct), task(...mar)], [task('2026-12-29', '2027-02-28')]]) {
      const b = bars(...ts);
      expect(b.to, JSON.stringify(ts.map((t) => t.start))).toBeCloseTo(dayEnd(TODAY));
      expect(b.plan!.left).toBeCloseTo(YEAR.at(ts[0].start));
      expect(b).not.toHaveProperty('real');
    }
  });
  it('behind: up to the last day by which its plan had no more done than is done; ahead: to the first that has as much', () => {
    // half of October's task is left: the work stands where the plan had it by the middle of that month
    expect(bars(task(...oct, put(0.5)), task(...now, put(0))).to).toBeCloseTo(dayEnd('2026-10-17'));
    // October's is done, December's not begun: it was as planned up to the day before that was to begin
    expect(bars(task(...oct, put(1)), task(...now, put(0))).to).toBeCloseTo(dayEnd('2026-11-30'));
    expect(bars(task(...oct, put(1)), task(...now, put(1)), task(...mar)).to).toBeCloseTo(dayEnd('2027-01-31'));
    expect(bars(task('2027-02-01', '2027-02-28', put(0.5))).to).toBeCloseTo(dayEnd('2027-02-14'));
    // its days are over and not all of it is done
    expect(bars(task(...oct, put(0.5))).to).toBeCloseTo(dayEnd('2026-10-17'));
  });
  it('of one task: as that task is', () => {
    for (const t of [task(...now), task(...now, put(0.2)), task(...now, put(0.9))]) expect(bars(t).part!).toBeCloseTo(mark(t).bars.part!, 1);
  });
  it('nothing done: pale; all done: deep on the days it took, its plan under it where they are others', () => {
    expect(Object.keys(bars(task(...mar)))).toEqual(['plan', 'to']);
    expect(Object.keys(bars(task(...oct, put(0))))).toEqual(['plan', 'to']);
    expect(Object.keys(bars(task(...oct)))).toEqual(['real', 'to']);
    const b = bars(task(...oct, { ...put(1), aStart: '2026-10-05', aEnd: '2026-12-04' }));
    expect(end(b.real!)).toBeCloseTo(dayEnd('2026-12-04'));
    expect(end(b.under!)).toBeCloseTo(dayEnd('2026-10-30'));
  });
});

describe('the project against its plan', () => {
  it('begun: behind, ahead or on it, in whole percents', () => {
    const on = project('2026-10-05', { 1.1: { pr: 1 } });
    expect(planProgress(on, TODAY)).toBeCloseTo(projectView(on, TODAY).progress);
    expect(againstPlan(on, projectView(on, TODAY), TODAY)).toBe('ตามแผน');
    const behind = project('2026-10-05', { 1.3: { pr: 0 }, 1.4: { pr: 0 } });
    expect(againstPlan(behind, projectView(behind, TODAY), TODAY)).toBe('ช้ากว่าแผน 8%');
    const ahead = project('2026-10-05', { 2.4: { pr: 1 }, 2.5: { pr: 1 } });
    expect(againstPlan(ahead, projectView(ahead, TODAY), TODAY)).toBe('เร็วกว่าแผน 8%');
  });
  it('while nobody has said how far any task is: that it only follows its plan', () => {
    const none = project('2026-10-05');
    expect(planProgress(none, TODAY)).toBeCloseTo(projectView(none, TODAY).progress);
    expect(againstPlan(none, projectView(none, TODAY), TODAY)).toBe('ยังไม่มีใครใส่ผลจริง นับตามแผน');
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
    const phases = newPlan('cfo', '2026-10-05', 'cb'), s = planScale(phases, TODAY), all = phases.flatMap((p) => p.tasks).flatMap((t) => Object.values(planMark(t, s, TODAY, false).bars).filter((x) => typeof x === 'object'));
    expect(all.length).toBeGreaterThanOrEqual(25);
    for (const b of all) (expect(b.left).toBeGreaterThanOrEqual(0), expect(end(b)).toBeLessThanOrEqual(100.0001));
  });
});
