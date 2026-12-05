import type { Tab, UIState } from '../state';
import type { GccEngine } from './engine';
import { VVB_URL } from '../components/Systems';
import { ownerOf, sampleProjects, type Project } from './consult';
import { addDays } from './format';
import { weekStart } from './dateRange';

/**
 * Master Plan's one shape for the plan of every service (owner, Dec 2569: "มีหลายบริการมากเลย ทั้งที่ปรึกษา ทวนสอบ
 * งานอบรม หรืออื่นๆ เพราะงั้น Master plan อ่ะครับจะดึงแผนทั้งหมดมาใส่ คุณลองออกแบบให้เข้าใจง่ายดูง่ายหน่อย").
 *
 * A service (งานที่ปรึกษา, งานทวนสอบ, งานอบรม, the next one) hands its jobs over as PlanJob: a consulting project, a
 * verification case, a training round. A job has stages, a stage has dated items. The page (tabs/MasterPlan.tsx)
 * reads only this, so a new service is one more PlanSource in PLAN_SOURCES and no change to the page. Plans are
 * still made and changed at their service: Master Plan only shows them.
 */
export type PlanStatus = 'going' | 'open' | 'hold' | 'done';
/** Where a job or a service opens: a page of this app, or another site (the VVB system has its own accounts). */
export type PlanLink = { tab: Tab; ui?: Partial<UIState> } | { url: string };
export interface PlanItem {
  id: string;
  /** its number in the job's plan, as the service shows it (a consulting task's WBS "3.2") */
  code?: string;
  name: string;
  /** who does it, as a name to show */
  owner?: string;
  /** ISO dates, both days in */
  start: string; end: string;
  /** done, 0 to 1 */
  pr: number;
  /** a date that matters on its own: a deliverable, a training day, a statement issued */
  milestone?: boolean;
}
export interface PlanStage { name: string; short?: string; items: PlanItem[] }
export interface PlanJob { id: string; name: string; client?: string; owner?: string; status: PlanStatus; stages: PlanStage[]; link?: PlanLink }
/** real: the team's own plans; sample: made-up jobs, each marked so; none: nothing to show (no right, not connected). */
export type PlanFrom = 'real' | 'sample' | 'none';
export interface PlanService {
  key: string; name: string; color: string; source: PlanFrom;
  /** what one job is called: โครงการ, เคส, รุ่น (default งาน) */
  unit?: string;
  /** why it is samples or none, said on the page */
  note?: string;
  link?: PlanLink; linkLabel?: string;
  jobs: PlanJob[];
}
/** A service's plans as this account may see them; null leaves the service off the page. */
export type PlanSource = (e: GccEngine, today: string) => PlanService | null;

// ---------------------------------------------------------------- what the page works out

export type ItemState = 'done' | 'late' | 'going' | 'todo';
/** As งานที่ปรึกษา's taskState: a job on hold has nothing late. */
export const itemState = (t: PlanItem, today: string, hold = false): ItemState =>
  t.pr >= 1 ? 'done' : !hold && t.end < today ? 'late' : t.pr > 0 ? 'going' : 'todo';

export interface StageView { no: number; name: string; short: string; from: string; to: string; pct: number; late: boolean; state: 'done' | 'now' | 'todo' }
export interface JobView { from: string; to: string; progress: number; done: number; total: number; late: number; stages: StageView[]; marks: PlanItem[] }

export function jobView(j: PlanJob, today: string): JobView {
  const hold = j.status === 'hold';
  const items = j.stages.flatMap((s) => s.items);
  const stages: StageView[] = j.stages.filter((s) => s.items.length).map((s, i) => {
    const pct = s.items.reduce((n, t) => n + Math.min(1, t.pr), 0) / s.items.length;
    return {
      no: i + 1, name: s.name, short: s.short || s.name,
      from: s.items.reduce((m, t) => (t.start < m ? t.start : m), '9999'), to: s.items.reduce((m, t) => (t.end > m ? t.end : m), '0000'),
      pct, late: s.items.some((t) => itemState(t, today, hold) === 'late'), state: pct >= 1 ? 'done' : pct > 0 ? 'now' : 'todo',
    };
  });
  return {
    from: stages.reduce((m, s) => (s.from < m ? s.from : m), '9999'), to: stages.reduce((m, s) => (s.to > m ? s.to : m), '0000'),
    progress: items.length ? items.reduce((n, t) => n + Math.min(1, t.pr), 0) / items.length : 0,
    done: items.filter((t) => t.pr >= 1).length, total: items.length,
    late: items.filter((t) => itemState(t, today, hold) === 'late').length,
    stages, marks: items.filter((t) => t.milestone),
  };
}

/** One item with the job, stage and service it belongs to. */
export interface ItemAt { svc: PlanService; job: PlanJob; stage: PlanStage; no: number; item: PlanItem }

/** Does this person have a hand in the job: it is theirs, or an item still open is. */
export const jobHas = (j: PlanJob, who: string) => !who || j.owner === who || j.stages.some((s) => s.items.some((t) => t.owner === who && t.pr < 1));

/**
 * What to do now, of the jobs under way: late, due by this Sunday, due the week after. `who` keeps one person's items.
 */
export function planTodo(svcs: PlanService[], today: string, who = ''): { late: ItemAt[]; week: ItemAt[]; next: ItemAt[] } {
  const at: ItemAt[] = svcs.flatMap((svc) =>
    svc.jobs.filter((j) => j.status === 'going').flatMap((job) =>
      job.stages.flatMap((stage, i) => stage.items.filter((t) => t.pr < 1 && (!who || t.owner === who)).map((item) => ({ svc, job, stage, no: i + 1, item })))));
  const sun = addDays(weekStart(today), 6), sun2 = addDays(sun, 7);
  const by = (a: ItemAt, b: ItemAt) => a.item.end.localeCompare(b.item.end) || a.job.name.localeCompare(b.job.name, 'th');
  return {
    late: at.filter((x) => x.item.end < today).sort(by),
    week: at.filter((x) => x.item.end >= today && x.item.end <= sun).sort(by),
    next: at.filter((x) => x.item.end > sun && x.item.end <= sun2).sort(by),
  };
}

/** Everyone with an item still open in a job not finished, for "ของใคร". */
export function planOwners(svcs: PlanService[]): string[] {
  const s = new Set<string>();
  for (const v of svcs) for (const j of v.jobs) if (j.status !== 'done') for (const st of j.stages) for (const t of st.items) if (t.owner && t.pr < 1) s.add(t.owner);
  return [...s].sort((a, b) => a.localeCompare(b, 'th'));
}

/** A service's tile: jobs under way, items late, items due by Sunday. */
export function svcCounts(s: PlanService, today: string, who = '') {
  const t = planTodo([s], today, who);
  return { going: s.jobs.filter((j) => j.status === 'going' && jobHas(j, who)).length, late: t.late.length, week: t.week.length };
}

// ---------------------------------------------------------------- the services

/** งานที่ปรึกษา: the team's projects (cproj/), or its samples while it has none, as งานที่ปรึกษา shows them. */
export const CONSULT = { key: 'consult', name: 'งานที่ปรึกษา', color: '#0F766E', unit: 'โครงการ' } as const;
export const VERIFY = { key: 'verify', name: 'งานทวนสอบ', color: '#B45309', unit: 'เคส' } as const;
export const TRAINING = { key: 'event', name: 'งานอบรม', color: '#B4235A', unit: 'รุ่น' } as const;

export function projectJob(p: Project): PlanJob {
  return {
    id: p.id, name: p.name, client: p.client, owner: ownerOf(p.owner).name, status: p.status,
    link: { tab: 'consult', ui: { csPage: 'list', csProj: p.id } },
    stages: p.phases.map((ph) => ({
      name: ph.name, short: ph.short,
      items: ph.tasks.map((t) => ({ id: t.wbs, code: t.wbs, name: t.name, owner: ownerOf(t.owner).name, start: t.start, end: t.end, pr: t.pr, milestone: t.deliver })),
    })),
  };
}

export const consultPlans: PlanSource = (e, today) => {
  const base = { ...CONSULT, link: { tab: 'consult', ui: { csPage: 'dash' } } as PlanLink, linkLabel: 'เปิดงานที่ปรึกษา' };
  if (!e.can('cs.view')) return { ...base, link: undefined, source: 'none', note: 'บัญชีนี้ยังไม่มีสิทธิ์ ดูงานที่ปรึกษา', jobs: [] };
  const recs = e.projects();
  if (recs.length) return { ...base, source: 'real', jobs: recs.map((r) => projectJob(e.projectOf(r))) };
  return { ...base, source: 'sample', note: 'ทีมยังไม่มีโครงการที่ปรึกษาจริง', jobs: sampleProjects(today).map(projectJob) };
};

/** A sample job's items from [stage, its short name, [name, owner, from day, days, milestone?]]: done before today,
 *  under way where today falls, still open where `late` names it (so it shows late). */
type Row = [string, string, number, number, boolean?];
function sampleStages(day0: string, today: string, plan: [string, string, Row[]][], late: string[] = []): PlanStage[] {
  return plan.map(([name, short, rows], i) => ({
    name, short,
    items: rows.map(([n, owner, d, days, ms], k) => {
      const start = addDays(day0, d), end = addDays(day0, d + days - 1);
      const pr = late.includes(n) ? 0.5 : end < today ? 1 : start <= today ? 0.4 : 0;
      return { id: `${i + 1}.${k + 1}`, name: n, owner, start, end, pr, milestone: !!ms };
    }),
  }));
}

/**
 * The verification case's plan, in the steps of the GCC forms (F-GCC-30 to 39). Samples until the VVB system (its own
 * site, accounts and database) gives a summary this site may read: its cases are opened there.
 */
const VV_PLAN: [string, string, Row[]][] = [
  ['รับงานและทบทวนเอกสาร', 'ทบทวนเอกสาร', [['ทบทวนเอกสาร F-GCC-30', 'ผู้ทวนสอบ A', 0, 6], ['ประเมินความเสี่ยง SARA F-GCC-31', 'ผู้ทวนสอบ A', 5, 5]]],
  ['วางแผนการทวนสอบ', 'วางแผน', [['จัดทำแผนการทวนสอบ F-GCC-32', 'ผู้ทวนสอบ A', 10, 4], ['ส่งแผนและนัดวันตรวจกับลูกค้า', 'ผู้ทวนสอบ A', 14, 3, true]]],
  ['ตรวจหน้างาน', 'หน้างาน', [['ตรวจประเมินหน้างาน', 'ผู้ทวนสอบ B', 17, 2, true], ['บันทึกหน้างาน F-GCC-34', 'ผู้ทวนสอบ B', 18, 4]]],
  ['ข้อแก้ไขและปิดประเด็น', 'ปิดประเด็น', [['แจ้งข้อแก้ไขให้ลูกค้า', 'ผู้ทวนสอบ B', 22, 3], ['ปิดประเด็น F-GCC-36', 'ผู้ทวนสอบ A', 25, 12]]],
  ['รายงานและ Independent Review', 'รายงาน', [['ร่างรายงานทวนสอบ F-GCC-38', 'ผู้ทวนสอบ A', 37, 5], ['Independent Review', 'ผู้ทบทวนอิสระ', 42, 5], ['ออกถ้อยแถลงทวนสอบ F-GCC-39', 'ผู้ทวนสอบ A', 47, 3, true]]],
];

export const verifyPlans: PlanSource = (e, today) => {
  const base = { ...VERIFY, link: { url: VVB_URL } as PlanLink, linkLabel: 'เปิดระบบงาน VVB GCC' };
  if (!e.can('mp.view')) return { ...base, link: undefined, source: 'none', note: 'บัญชีนี้ยังไม่มีสิทธิ์ ดูงานทวนสอบ', jobs: [] };
  const job = (id: string, name: string, client: string, from: number, status: PlanStatus, late: string[] = []): PlanJob =>
    ({ id, name, client, owner: 'ผู้ทวนสอบ A', status, link: { url: VVB_URL }, stages: sampleStages(addDays(today, from), today, VV_PLAN, late) });
  return {
    ...base, source: 'sample', note: 'ระบบงาน VVB GCC ยังไม่ส่งแผนเข้ามา เคสจริงดูที่ระบบนั้น',
    jobs: [
      job('v1', 'เคสตัวอย่าง P · ทวนสอบ CFO', 'บริษัท ตัวอย่าง P จำกัด', -38, 'going', ['ปิดประเด็น F-GCC-36']),
      job('v2', 'เคสตัวอย่าง Q · ทวนสอบ CFO', 'บริษัท ตัวอย่าง Q จำกัด', -12, 'going'),
      job('v3', 'เคสตัวอย่าง R · ทวนสอบ CFO ปีที่ 2', 'บริษัท ตัวอย่าง R จำกัด', 16, 'open'),
    ],
  };
};

/**
 * A training round's plan, counted from its first day (T-60 to T+30, the Event module's run plan). Samples until the
 * training system is open: it hands its rounds over through its own PlanSource, put in PLAN_SOURCES in place of this.
 */
const TR_PLAN: [string, string, Row[]][] = [
  ['ตั้งรุ่นและเปิดรับสมัคร', 'ตั้งรุ่น', [['สร้างรุ่น ตั้งราคาและที่นั่ง', 'ฝ่ายจัดงาน', -60, 4], ['จองห้องและยืนยันวิทยากร', 'ฝ่ายจัดงาน', -57, 10], ['เปิดหน้าสมัคร', 'การตลาด', -45, 1, true]]],
  ['โปรโมตและยิงแอด', 'โปรโมต', [['โพสต์เปิดตัวและอีเมลลูกค้าเดิม', 'การตลาด', -45, 3], ['ยิงโฆษณาและติดตามผล', 'การตลาด', -35, 28]]],
  ['รับสมัครและการเงิน', 'รับสมัคร', [['ออกใบแจ้งหนี้ผู้สมัครองค์กร', 'บัญชี', -35, 21], ['ปิด Early bird', 'การตลาด', -14, 1, true], ['ตามยอดค้างชำระ', 'บัญชี', -14, 11]]],
  ['เตรียมวันอบรม', 'เตรียมงาน', [['ส่งเอกสารก่อนเรียนและวิธีเข้าร่วม', 'ฝ่ายจัดงาน', -7, 1], ['พิมพ์เอกสาร ป้ายชื่อ ผังที่นั่ง', 'ฝ่ายจัดงาน', -3, 3]]],
  ['วันอบรม', 'วันอบรม', [['เช็กอินและอบรม 2 วัน', 'ฝ่ายจัดงาน', 0, 2, true]]],
  ['หลังอบรม', 'หลังอบรม', [['ส่งแบบประเมินและสไลด์', 'ฝ่ายจัดงาน', 2, 2], ['ออกใบประกาศและส่งรายชื่อให้ฝ่ายขาย', 'ฝ่ายจัดงาน', 7, 1, true], ['ปิดงบของรุ่น', 'บัญชี', 14, 1], ['ทบทวนผลของรุ่น', 'ฝ่ายจัดงาน', 30, 1]]],
];

export const trainingPlans: PlanSource = (_e, today) => {
  const job = (id: string, name: string, day0: number, late: string[] = []): PlanJob =>
    ({ id, name, client: 'คอร์สเปิดรับทั่วไป', owner: 'ฝ่ายจัดงาน', status: 'going', stages: sampleStages(addDays(today, day0), today, TR_PLAN, late) });
  return {
    ...TRAINING, source: 'sample', note: 'ระบบงานอบรมยังไม่เปิด',
    jobs: [
      job('t2', 'คอร์ส CFO พื้นฐาน รุ่น 2', -9, ['ออกใบประกาศและส่งรายชื่อให้ฝ่ายขาย']),
      job('t3', 'คอร์ส CFO พื้นฐาน รุ่น 3', 12),
      job('t4', 'คอร์ส CFO สำหรับผู้บริหาร รุ่น 1', 55),
    ],
  };
};

/** Every service whose plans Master Plan shows, in the order of its lanes. A new service: one more entry. */
export const PLAN_SOURCES: PlanSource[] = [consultPlans, verifyPlans, trainingPlans];

export const planServices = (e: GccEngine, today: string, from: PlanSource[] = PLAN_SOURCES): PlanService[] =>
  from.map((f) => f(e, today)).filter((s): s is PlanService => !!s);
