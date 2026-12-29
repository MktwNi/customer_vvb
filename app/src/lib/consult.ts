/**
 * งานที่ปรึกษา, the consulting module (owner, Nov 2569: "ทำออกมาเป็น Module เพื่อแยกกันเข้าใช้งาน", designs 3A 3B 3C on
 * the design canvas; "เริ่มได้เลย" for the UAT copy). Phase 1: sample projects only, made here and kept nowhere, so the
 * team can try the screens before the team script stores real ones. Each project's plan (แผนโครงการ) follows its
 * template, the steps of the consulting plan workbook of 2026; no client, person or amount comes from that workbook.
 *
 * Every sample date is written as it was on ANCHOR and moved by the days since, so the sample keeps its shape on any
 * day: one task a day late, the next ones coming, one project finished.
 *
 * Phase 2 (owner, Dec 2569: เพิ่มโครงการ, pick B): real projects, one record each under cproj/<id> in the team's sheet
 * (team-sync/Code.gs KEY_CAP: written and deleted with cs.edit; pull leaves them out without cs.view). A project starts
 * from a template (newPlan); the samples show only while the team has none.
 *
 * Phase 3 (owner, Dec 2569: งานที่ปรึกษา as a system of its own, pick B): a task's progress is a record of its own,
 * cproj/<id>/<wbs> (TaskProg), so two people updating tasks of one project never write over each other; a project is
 * กำลังทำ from the first day of its plan, or of the work on it, and เสร็จ when every task is done (derived, recToProject).
 */
import { addDays, daysBetween } from './format';
import { isDay, weekStart } from './dateRange';
import { shown } from './sep';

/** Who does a task: GCC's team, the client, the verifier, or TGO (อบก.). The plan can be shown for one side only. */
export type OwnerGroup = 'gcc' | 'client' | 'ext' | 'tgo';
export interface Owner { name: string; group: OwnerGroup }
export const OWNERS: Record<string, Owner> = {
  exec: { name: 'ผู้บริหาร', group: 'gcc' },
  ca: { name: 'ที่ปรึกษา A', group: 'gcc' },
  cb: { name: 'ที่ปรึกษา B', group: 'gcc' },
  cc: { name: 'ที่ปรึกษา C', group: 'gcc' },
  cd: { name: 'ที่ปรึกษา D', group: 'gcc' },
  it: { name: 'ทีม IT', group: 'gcc' },
  org: { name: 'ลูกค้า', group: 'client' },
  ver: { name: 'ผู้ทวนสอบ', group: 'ext' },
  tgo: { name: 'อบก.', group: 'tgo' },
};
export const ownerOf = (k: string): Owner => OWNERS[k] || { name: k, group: 'gcc' };

/** A template's id: 'cfo' and 'event' are the built-in ones (the consulting plan workbook of 2026); the team adds its
 *  own (TplRec, cproj/tpl.<id>), or keeps its own version of a built-in one under its id. */
export type TemplateId = string;
export interface Template { id: TemplateId; code: string; title: string; phases: number; tasks: number; flow: string }

export interface Task {
  wbs: string; name: string; owner: string; start: string; end: string; /** 0 to 1 */ pr: number; /** a deliverable to the client or to TGO */ deliver: boolean;
  /** Actual (owner, Dec 2569: "Plan Actual ต้องใส่ยังไง"): the day the work really began and really finished; start/end stay the plan */
  aStart?: string; aEnd?: string;
  /** What its plan expects of it by today (0 to 1, from its days), beside `pr`, what is done; prSet: someone put that figure */
  prPlan?: number; prSet?: boolean;
  /** The template role the task follows (the project team's person for it), when it was not handed to someone else */
  role?: string;
  /** who last changed it and when */
  upd?: { at: string; by: string };
}
export interface Phase { no: number; name: string; short: string; tasks: Task[] }
export type ProjStatus = 'going' | 'open' | 'hold' | 'done';
export interface Money { budget: number; billed: number; paid: number; exp: number }
export interface Project {
  id: string; name: string; client: string; owner: string; status: ProjStatus; tpl: TemplateId;
  priority: string; level: string; holdNote?: string; phases: Phase[]; money: Money;
  /** ทีมโครงการ: the people in each of the template's GCC roles (ที่ปรึกษาของโครงการ is `owner`) */
  team?: Team;
}
export interface Invoice { no: string; project: string; date: string; amount: number; paid: number; terms: string }
export interface Expense { item: string; project: string; date: string; amount: number }

export const STATUS_TH: Record<ProjStatus, string> = { going: 'กำลังทำ', open: 'ยังไม่เริ่ม', hold: 'พักไว้', done: 'เสร็จ' };

// ---- the templates' steps (consulting plan workbook 2026), as planned for the sample project E on ANCHOR

const ANCHOR = '2026-11-20';
type Row = [wbs: string, name: string, owner: string, start: string, end: string];
const DELIVER = /\((Verification Sheet|GHG Report|GHG Presentation|Verification Statement)\)|E-certificate|ใบประกาศเกียรติคุณ/;

const CFO: { no: number; name: string; short: string; rows: Row[] }[] = [
  { no: 1, name: 'กำหนดขอบข่าย ขอบเขต เตรียมการ ชี้แจง และสำรวจข้อมูล', short: 'เตรียมการและสำรวจข้อมูล', rows: [
    ['1.1', 'อบรมความรู้เกี่ยวกับการจัดการก๊าซเรือนกระจก', 'exec', '2026-11-11', '2026-11-11'],
    ['1.2', 'สำรวจแหล่งก่อเกิด (GHG Source)', 'exec', '2026-10-30', '2026-10-30'],
    ['1.3', 'สรุปข้อมูลกิจกรรมก่อเกิดก๊าซเรือนกระจก (Activity Data)', 'ca', '2026-11-16', '2026-11-16'],
    ['1.4', 'กำหนดขอบข่ายองค์กร ขอบเขตรายงานผ่านแพลทฟอร์ม GCT', 'it', '2026-11-17', '2026-11-19'],
  ] },
  { no: 2, name: 'การบันทึกผล คำนวณหาค่าก๊าซเรือนกระจก และทำรายงาน', short: 'บันทึกผล คำนวณ ทำรายงาน', rows: [
    ['2.1', 'อบรมการบันทึกข้อมูล ผ่านโปรแกรม Global Carbon Tech', 'exec', '2026-11-26', '2026-11-26'],
    ['2.2', 'บันทึกข้อมูลกิจกรรมก่อเกิดก๊าซเรือนกระจก (ม.ค. ถึง ธ.ค. 69)', 'org', '2026-11-27', '2027-04-05'],
    ['2.3', 'ตรวจสอบการบันทึกข้อมูลครั้งสุดท้าย', 'cb', '2027-04-07', '2027-04-09'],
    ['2.4', 'จัดทำบัญชีก๊าซเรือนกระจก (Verification Sheet)', 'cb', '2027-04-19', '2027-04-20'],
    ['2.5', 'จัดทำรายงานการปล่อยก๊าซเรือนกระจก (GHG Report)', 'cb', '2027-04-21', '2027-04-22'],
    ['2.6', 'ไฟล์นำเสนอข้อมูลการปล่อย (GHG Presentation)', 'cb', '2027-04-23', '2027-04-23'],
    ['2.7', 'ส่งชุดเอกสารและข้อมูลให้ผู้ทวนสอบ (Document Review)', 'cb', '2027-04-23', '2027-04-23'],
    ['2.8', 'ให้คำแนะนำ และซ้อมเพื่อรับการทวนสอบ (Verification Prepare)', 'cc', '2027-04-29', '2027-04-29'],
  ] },
  { no: 3, name: 'กระบวนการทวนสอบ', short: 'รับการทวนสอบ', rows: [
    ['3.1', 'รับการทวนสอบจาก VVB', 'ver', '2027-04-30', '2027-04-30'],
    ['3.2', 'แก้ไขประเด็นความไม่สอดคล้อง MM MS NC', 'cb', '2027-05-03', '2027-05-04'],
    ['3.3', 'ปิดประเด็นความไม่สอดคล้อง MM MS NC', 'ver', '2027-05-05', '2027-05-05'],
    ['3.4', 'จัดทำร่างรายงานการทวนสอบ (Verification Statement Draft)', 'ver', '2027-05-06', '2027-05-07'],
    ['3.5', 'ส่งรายงานไปยังผู้ทวนสอบอิสระ (Independent Review)', 'ver', '2027-05-10', '2027-05-18'],
    ['3.6', 'ออกรายงานและถ้อยแถลงการทวนสอบ (Verification Statement)', 'ver', '2027-05-19', '2027-05-19'],
  ] },
  { no: 4, name: 'กระบวนการด้านเอกสาร และการลงทะเบียน', short: 'เอกสารและลงทะเบียน', rows: [
    ['4.1', 'ยื่นเอกสารไปยัง อบก. เพื่อขอการพิจารณารับรอง', 'ver', '2027-05-24', '2027-05-24'],
    ['4.2', 'ติดตามยืนยันความเรียบร้อยของเอกสาร', 'cb', '2027-05-25', '2027-05-25'],
    ['4.3', 'ชำระค่าธรรมเนียม ลงทะเบียนรับรอง CFO', 'cb', '2027-05-26', '2027-05-26'],
  ] },
  { no: 5, name: 'กระบวนการพิจารณาของ อบก.', short: 'อบก. พิจารณารับรอง', rows: [
    ['5.1', 'ประชุมคณะอนุกรรมการพิจารณารับรอง', 'tgo', '2027-06-09', '2027-06-09'],
    ['5.2', 'ประชุมคณะกรรมการพิจารณารับรอง', 'tgo', '2027-06-23', '2027-06-23'],
    ['5.3', 'ประกาศผลอย่างเป็นทางการ', 'tgo', '2027-06-23', '2027-06-23'],
    ['5.4', 'ดาวน์โหลด E-certificate', 'cb', '2027-07-14', '2027-07-14'],
  ] },
];

const EVENT: typeof CFO = [
  { no: 1, name: 'กระบวนการก่อนเริ่มงานอีเวนท์', short: 'ก่อนจัดงาน', rows: [
    ['1.1', 'ประมาณการก่อเกิดก๊าซเรือนกระจก ก่อนเริ่มงาน', 'cd', '2026-12-01', '2026-12-01'],
    ['1.2', 'ยื่นขออนุมัติใช้ฉลากคาร์บอนนิวทรัล (Self Declaration) ก่อนเริ่มงาน', 'cd', '2026-12-02', '2026-12-03'],
    ['1.3', 'จัดทำระบบเอกสารฐานข้อมูลเพื่อเก็บข้อมูลกิจกรรมปล่อยก๊าซเรือนกระจก', 'cd', '2026-12-04', '2026-12-07'],
  ] },
  { no: 2, name: 'กระบวนการขณะจัดงานอีเวนท์', short: 'ขณะจัดงาน', rows: [
    ['2.1', 'เก็บบันทึกข้อมูลกิจกรรมการปล่อยก๊าซเรือนกระจกจากงาน', 'org', '2026-12-14', '2026-12-14'],
  ] },
  { no: 3, name: 'กระบวนการหลังจัดงานอีเวนท์', short: 'หลังจัดงาน', rows: [
    ['3.1', 'คำนวณการก่อเกิดก๊าซเรือนกระจกที่เกิดขึ้นจริงจากงาน', 'cd', '2026-12-15', '2026-12-15'],
    ['3.2', 'ส่งข้อมูลไปยัง อบก. เพื่อตรวจรับรอง', 'cd', '2026-12-16', '2026-12-17'],
    ['3.3', 'จัดซื้อจัดหาคาร์บอนเครดิตตามงบประมาณเพื่อชดเชยการปล่อยก๊าซเรือนกระจก', 'cd', '2026-12-18', '2026-12-18'],
    ['3.4', 'ยื่นชดเชยในระบบของ อบก.', 'cd', '2026-12-21', '2026-12-21'],
    ['3.5', 'ยื่นขอการรับรองและขึ้นทะเบียนผู้ร่วมโครงการ', 'cd', '2026-12-22', '2026-12-22'],
    ['3.6', 'ดาวน์โหลดโลโก้คาร์บอนนิวทรัล และใบประกาศเกียรติคุณของงานอีเวนท์', 'cd', '2026-12-23', '2026-12-23'],
  ] },
];

// ---- templates as data (owner, Dec 2569: "แก้และสร้างแม่แบบแผนงาน")

/** A template's task: what, its WBS, who does it (a role key, or a person's name; cb = the project's own consultant),
 *  from which day of the project (1 = the day it starts) and for how many days, and whether it is a deliverable. */
export interface TplTask { wbs: string; name: string; owner: string; day: number; days: number; deliver: boolean }
export interface TplPhase { name: string; short: string; tasks: TplTask[] }
/** A template as the team keeps it (cproj/tpl.<id>): written with แก้ไขงานที่ปรึกษา, as the projects are. */
export interface TplRec { id: string; code: string; title: string; phases: TplPhase[]; at: string; by: string }
export const TPL_PHASE_MAX = 12;
export const TPL_TASK_MAX = 120;
export const TPL_DAY_MAX = 1500;
export const TPL_ID = /^[A-Za-z0-9_-]{1,40}$/;

function fromRows(id: string, code: string, title: string, src: typeof CFO): TplRec {
  const first = src.flatMap((p) => p.rows.map((r) => r[3])).sort()[0];
  return {
    id, code, title, at: '', by: '',
    phases: src.map((p) => ({ name: p.name, short: p.short, tasks: p.rows.map(([wbs, name, owner, start, end]) => ({ wbs, name, owner, day: daysBetween(first, start) + 1, days: daysBetween(start, end) + 1, deliver: DELIVER.test(name) })) })),
  };
}
/** The built-in templates, from the workbook. */
export const BUILTIN_TPL: TplRec[] = [
  fromRows('cfo', 'CFO', 'CFO รับรองคาร์บอนฟุตพริ้นท์องค์กร', CFO),
  fromRows('event', 'CF-Event', 'CF-Event งานอีเวนท์คาร์บอนนิวทรัล', EVENT),
];
export const isBuiltin = (id: string) => BUILTIN_TPL.some((b) => b.id === id);

/** The team's templates (the engine sets them as they come: lib/engine.ts). */
let TEAM_TPL: Record<string, TplRec> = {};
export function setTeamTemplates(m: Record<string, TplRec>) {
  TEAM_TPL = m;
}
/** Every template: the built-in ones (the team's version where it keeps one), then the team's own by code. */
export function templateRecs(): TplRec[] {
  return [
    ...BUILTIN_TPL.map((b) => TEAM_TPL[b.id] || b),
    ...Object.values(TEAM_TPL).filter((t) => !isBuiltin(t.id)).sort((a, b) => a.code.localeCompare(b.code, 'th') || a.id.localeCompare(b.id)),
  ];
}
export const tplRec = (id: TemplateId): TplRec | undefined => TEAM_TPL[id] || BUILTIN_TPL.find((b) => b.id === id);
const summary = (t: TplRec): Template => ({
  id: t.id, code: t.code, title: t.title, phases: t.phases.length, tasks: t.phases.reduce((n, p) => n + p.tasks.length, 0), flow: t.phases.map((p) => p.short).join(' | '),
});
/** The built-in templates as listed (the samples and the tests); templateList() has the team's too. */
export const TEMPLATES: Template[] = BUILTIN_TPL.map(summary);
export const templateList = (): Template[] => templateRecs().map(summary);
/** A template as listed; one deleted since still names itself (a project keeps the plan it was made with). */
export const templateOf = (id: TemplateId): Template => {
  const t = tplRec(id);
  return t ? summary(t) : { id, code: id, title: 'แม่แบบที่ถูกลบแล้ว', phases: 0, tasks: 0, flow: '' };
};

/** A template read from the team: null when it does not read as one. */
export function toTplRec(v: unknown): TplRec | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const str = (x: unknown, n: number) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
  const int = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= TPL_DAY_MAX ? x : 0);
  if (typeof o.id !== 'string' || !TPL_ID.test(o.id) || !str(o.code, 16) || !Array.isArray(o.phases) || !o.phases.length || o.phases.length > TPL_PHASE_MAX) return null;
  const phases: TplPhase[] = [];
  let n = 0;
  for (const p0 of o.phases as unknown[]) {
    const p = (p0 || {}) as Record<string, unknown>;
    if (!Array.isArray(p.tasks) || !p.tasks.length) return null;
    const tasks: TplTask[] = [];
    for (const t0 of p.tasks as unknown[]) {
      const t = (t0 || {}) as Record<string, unknown>;
      const day = int(t.day), days = int(t.days), name = str(t.name, 300);
      if (!day || !days || !name || ++n > TPL_TASK_MAX) return null;
      tasks.push({ wbs: str(t.wbs, 20), name, owner: str(t.owner, 80), day, days, deliver: t.deliver === true });
    }
    phases.push({ name: str(p.name, 200), short: str(p.short, 80) || str(p.name, 80), tasks });
  }
  return { id: o.id, code: str(o.code, 16), title: str(o.title, 120), phases, at: str(o.at, 40), by: str(o.by, 80) };
}

/** A template ready to keep: its WBS numbered again (phase.task), names trimmed; the problem when it cannot be kept. */
export function tidyTemplate(t: Omit<TplRec, 'at' | 'by'>): { rec?: Omit<TplRec, 'at' | 'by'>; err?: string } {
  if (!t.code.trim()) return { err: 'ใส่รหัสแม่แบบ เช่น T-VER' };
  if (!t.title.trim()) return { err: 'ใส่ชื่อแม่แบบ' };
  const phases = t.phases.map((p, i) => ({
    name: p.name.trim() || `ช่วงที่ ${i + 1}`,
    short: (p.short || p.name).trim().slice(0, 80) || `ช่วงที่ ${i + 1}`,
    tasks: p.tasks.filter((x) => x.name.trim()).map((x, j) => ({ ...x, wbs: `${i + 1}.${j + 1}`, name: x.name.trim(), owner: x.owner.trim() })),
  })).filter((p) => p.tasks.length);
  if (!phases.length) return { err: 'แม่แบบต้องมีอย่างน้อย 1 งาน' };
  if (phases.length > TPL_PHASE_MAX) return { err: `มีได้ไม่เกิน ${TPL_PHASE_MAX} ช่วง` };
  const all = phases.flatMap((p) => p.tasks);
  if (all.length > TPL_TASK_MAX) return { err: `มีได้ไม่เกิน ${TPL_TASK_MAX} งาน` };
  const bad = all.find((x) => !(Number.isInteger(x.day) && x.day >= 1 && x.day <= TPL_DAY_MAX && Number.isInteger(x.days) && x.days >= 1 && x.days <= TPL_DAY_MAX));
  if (bad) return { err: `งาน ${bad.wbs} ${bad.name}: วันที่เริ่มและจำนวนวันต้องเป็นเลข 1 ถึง ${TPL_DAY_MAX}` };
  return { rec: { id: t.id, code: t.code.trim().slice(0, 16), title: t.title.trim().slice(0, 120), phases } };
}

/**
 * A plan from a template: its dates moved by `shift` days, the first `done` tasks finished, the next one `part` done
 * (0 to 1). The workbook's owners stay, except the project's own consultant (`cons`) in place of ที่ปรึกษา B.
 */
function plan(src: typeof CFO, shift: number, done: number, part = 0, cons = 'cb'): Phase[] {
  let i = 0;
  return src.map((ph) => ({
    no: ph.no, name: ph.name, short: ph.short,
    tasks: ph.rows.map(([wbs, name, owner, start, end]) => {
      const k = i++;
      return { wbs, name, owner: owner === 'cb' ? cons : owner, start: addDays(start, shift), end: addDays(end, shift), pr: k < done ? 1 : k === done ? part : 0, deliver: DELIVER.test(name) };
    }),
  }));
}

/** A new project's plan: the template's tasks from `start` (its day 1), nothing done yet; the project's consultant
 *  (`cons`) takes the tasks of ที่ปรึกษาของโครงการ (cb). */
export function newPlan(tpl: TemplateId, start: string, cons: string): Phase[] {
  const t = tplRec(tpl) || BUILTIN_TPL[0];
  return t.phases.map((ph, i) => ({
    no: i + 1, name: ph.name, short: ph.short,
    tasks: ph.tasks.map((x) => ({ wbs: x.wbs, name: x.name, owner: x.owner === 'cb' ? cons : x.owner, start: addDays(start, x.day - 1), end: addDays(start, x.day + x.days - 2), pr: 0, deliver: x.deliver })),
  }));
}

/** The first start and the last end of a plan. */
export function planSpan(phases: Phase[]): { from: string; to: string } {
  const ts = phases.flatMap((p) => p.tasks);
  return { from: ts.map((t) => t.start).sort()[0] || '', to: ts.map((t) => t.end).sort().pop() || '' };
}

/** The sample projects (anonymous names; 3A's six), their plans as on `today`. */
export function sampleProjects(today: string): Project[] {
  const d = daysBetween(ANCHOR, today);
  const at = (iso: string) => daysBetween(ANCHOR, iso) + d; // a shift that puts that sample day on the same day before today
  return [
    { id: 'e', name: 'บริษัท ตัวอย่าง E | CFO', client: 'บริษัท ตัวอย่าง E จำกัด', owner: 'cb', status: 'going', tpl: 'cfo', priority: 'ปานกลาง', level: 'ระดับ 1', phases: plan(CFO, d, 3, 0.6), money: { budget: 95000, billed: 47500, paid: 0, exp: 0 } },
    { id: 'f', name: 'บริษัท ตัวอย่าง F | CFO', client: 'บริษัท ตัวอย่าง F จำกัด', owner: 'cc', status: 'going', tpl: 'cfo', priority: 'ปานกลาง', level: 'ระดับ 1', phases: plan(CFO, at('2026-09-25'), 5, 0.1, 'cc'), money: { budget: 60000, billed: 0, paid: 0, exp: 0 } },
    { id: 'g', name: 'บริษัท ตัวอย่าง G | CFO ปีที่ 2', client: 'บริษัท ตัวอย่าง G จำกัด', owner: 'cc', status: 'going', tpl: 'cfo', priority: 'สูง', level: 'ระดับ 2', phases: plan(CFO, at('2026-06-06'), 13, 0.5, 'cc'), money: { budget: 55000, billed: 55000, paid: 38500, exp: 3100 } },
    { id: 'h', name: 'บริษัท ตัวอย่าง H | CFO', client: 'บริษัท ตัวอย่าง H จำกัด', owner: 'cb', status: 'done', tpl: 'cfo', priority: 'ปานกลาง', level: 'ระดับ 1', phases: plan(CFO, at('2026-02-20'), 25), money: { budget: 80000, billed: 80000, paid: 80000, exp: 0 } },
    { id: 'j', name: 'บริษัท ตัวอย่าง J | CFO', client: 'บริษัท ตัวอย่าง J จำกัด', owner: 'cc', status: 'hold', tpl: 'cfo', priority: 'ต่ำ', level: 'ระดับ 1', holdNote: 'พักไว้ตามที่ลูกค้าขอ', phases: plan(CFO, at('2026-11-02'), 2, 0, 'cc'), money: { budget: 160000, billed: 0, paid: 0, exp: 0 } },
    { id: 'k', name: 'งานอีเวนท์ ตัวอย่าง | CF-Event', client: 'หน่วยงาน ตัวอย่าง K', owner: 'cd', status: 'open', tpl: 'event', priority: 'ปานกลาง', level: 'ระดับ 1', phases: plan(EVENT, d, 0), money: { budget: 0, billed: 0, paid: 0, exp: 0 } },
  ];
}

/** 3C's invoices and expenses (sample), their dates as on `today`. */
export function sampleBills(today: string): { invoices: Invoice[]; expenses: Expense[] } {
  const d = daysBetween(ANCHOR, today);
  const m = (iso: string) => addDays(iso, d);
  return {
    invoices: [
      { no: 'GCCIN-ตัวอย่าง-0011', project: 'h', date: m('2026-09-09'), amount: 80000, paid: 80000, terms: 'จ่ายครั้งเดียว ภายใน 30 วัน' },
      { no: 'GCCIN-ตัวอย่าง-0004', project: 'g', date: m('2026-10-02'), amount: 55000, paid: 38500, terms: 'จ่าย 2 งวด 70% และ 30%' },
      { no: 'GCCIN-ตัวอย่าง-0002', project: 'e', date: m('2026-11-12'), amount: 47500, paid: 0, terms: 'งวดแรก 50% เมื่อเริ่มงาน' },
    ],
    expenses: [
      { item: 'ค่าเดินทาง อาหาร เบี้ยเลี้ยง', project: 'g', date: m('2026-09-04'), amount: 450 },
      { item: 'ค่าเครื่องดื่ม', project: 'g', date: m('2026-09-17'), amount: 250 },
      { item: 'ค่าอุปกรณ์', project: 'g', date: m('2026-09-18'), amount: 850 },
      { item: 'ค่าเดินทาง', project: 'g', date: m('2026-09-21'), amount: 350 },
      { item: 'ค่าเลี้ยงรับรอง', project: 'g', date: m('2026-09-22'), amount: 1200 },
    ],
  };
}

// ---- what the screens read

/** A share of the work in whole percents, as every page says it. 100 is all of it: with the least still to do, 99. */
export const percent = (x: number) => (x >= 1 ? 100 : Math.min(99, Math.round(x * 100)));
export type TaskState = 'done' | 'late' | 'going' | 'todo';
/** A task on `today`: done; late (not done, its end passed); started; or not started. A project on hold has no late task. */
export function taskState(t: Task, today: string, hold = false): TaskState {
  if (t.pr >= 1) return 'done';
  if (!hold && t.end < today) return 'late';
  return t.pr > 0 ? 'going' : 'todo';
}
const allTasks = (p: Project) => p.phases.flatMap((ph) => ph.tasks);

export interface PhaseView { no: number; name: string; short: string; from: string; to: string; pct: number; state: 'done' | 'now' | 'todo' }
export interface ProjectView {
  /** 0 to 1, the tasks' average */
  progress: number;
  done: number; total: number;
  late: Task[];
  /** the late tasks, then the next two not started or under way (by their end) */
  next: Task[];
  /** the phase under way (1-based); phases + 1 when every task is done */
  phaseNow: number;
  from: string; to: string;
  phases: PhaseView[];
}
export function projectView(p: Project, today: string): ProjectView {
  const ts = allTasks(p), hold = p.status === 'hold';
  const progress = ts.length ? ts.reduce((n, t) => n + Math.min(1, t.pr), 0) / ts.length : 0;
  const late = ts.filter((t) => taskState(t, today, hold) === 'late').sort((a, b) => a.end.localeCompare(b.end));
  const coming = ts.filter((t) => t.pr < 1 && !late.includes(t)).sort((a, b) => a.end.localeCompare(b.end) || a.wbs.localeCompare(b.wbs, undefined, { numeric: true }));
  const phases: PhaseView[] = p.phases.map((ph) => {
    const pct = ph.tasks.reduce((n, t) => n + Math.min(1, t.pr), 0) / ph.tasks.length;
    return {
      no: ph.no, name: ph.name, short: ph.short,
      from: ph.tasks.reduce((m, t) => (t.start < m ? t.start : m), '9999'), to: ph.tasks.reduce((m, t) => (t.end > m ? t.end : m), '0000'),
      pct, state: pct >= 1 ? 'done' : pct > 0 ? 'now' : 'todo',
    };
  });
  const firstOpen = phases.findIndex((ph) => ph.state !== 'done');
  return {
    progress, done: ts.filter((t) => t.pr >= 1).length, total: ts.length, late, next: [...late, ...coming.slice(0, 2)],
    phaseNow: firstOpen < 0 ? phases.length + 1 : firstOpen + 1,
    from: phases.reduce((m, ph) => (ph.from < m ? ph.from : m), '9999'), to: phases.reduce((m, ph) => (ph.to > m ? ph.to : m), '0000'),
    phases,
  };
}

/** The day a finished project was closed on: the last one a task of it was finished on, that of its plan where nobody said the real one
 *  (`real`: someone did). */
export function closedOn(p: Project): { day: string; real: boolean } {
  return allTasks(p).reduce<{ day: string; real: boolean }>((m, t) => {
    const day = t.aEnd || t.end;
    return day > m.day || (day === m.day && t.aEnd) ? { day, real: !!t.aEnd } : m;
  }, { day: '', real: false });
}

/** Where a phase stands on the pages of its project: one under way is in its first phase not done, from the day that is to begin, also
 *  while nobody has said how far it is. */
export const phaseState = (p: Project, v: ProjectView, ph: PhaseView, today: string): PhaseView['state'] => (p.status === 'going' && ph.no === v.phaseNow && ph.from <= today ? 'now' : ph.state);

/** "เลยกำหนด 2 วัน", "ครบกำหนดวันนี้", "อีก 5 วัน": a task's end from `today`. */
export function dueWords(end: string, today: string): string {
  const n = daysBetween(today, end);
  return n < 0 ? `เลยกำหนด ${-n} วัน` : n === 0 ? 'ครบกำหนดวันนี้' : `อีก ${n} วัน`;
}

/** The tasks of GCC's people this week (Monday to Sunday), across the projects under way: who carries how many. */
export function weekLoad(ps: Project[], today: string): { owner: string; name: string; n: number }[] {
  const from = weekStart(today), to = addDays(from, 6);
  const by = new Map<string, number>();
  ps.filter((p) => p.status === 'going').forEach((p) =>
    allTasks(p).forEach((t) => {
      if (t.pr >= 1 || t.end < from || t.start > to || ownerOf(t.owner).group !== 'gcc') return;
      by.set(t.owner, (by.get(t.owner) || 0) + 1);
    }),
  );
  return [...by].map(([owner, n]) => ({ owner, name: ownerOf(owner).name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

/** 3C's totals: value, billed, received, still to receive (billed and not paid), not billed yet, expenses. */
export function moneyTotals(ps: Project[]) {
  const sum = (k: keyof Money) => ps.reduce((n, p) => n + p.money[k], 0);
  const budget = sum('budget'), billed = sum('billed'), paid = sum('paid');
  return { budget, billed, paid, due: billed - paid, left: ps.reduce((n, p) => n + Math.max(0, p.money.budget - p.money.billed), 0), exp: sum('exp'), billedShare: budget ? billed / budget : 0 };
}

// ---- real projects (cproj/<id>)

/** A consulting project as the team keeps it. `owner`: the consultant's name (the team's people); `deal`: the job of
 *  the Sales Tracker it came from ('' typed in); `gid`: its company in the registry, if picked there. */
export interface ProjRec {
  id: string; name: string; client: string; gid: number | null; deal: string; owner: string; status: ProjStatus; tpl: TemplateId;
  start: string; budget: number; phases: Phase[]; at: string; by: string;
  /** ทีมโครงการ, set when the project is made (owner, Dec 2569: "ผู้รับผิดชอบ อยากให้อ้างอิงจากการสร้างตั้งแต่เริ่มโครงการ";
   *  then "เลือกก่อนว่าตำแหน่งอะไร แล้วเลือกอีกครั้งว่าใครบ้าง"): each role (exec, ca, cc, cd, it) and the people in it, the
   *  first leading. The plan keeps the role keys, so a task follows its role's lead. */
  team?: Team;
  /** ความสำคัญ and ความซับซ้อน, set with แก้ไขโครงการ (PRIORITIES, LEVELS; none until then) */
  priority?: string; level?: string;
}
export type Team = Record<string, string[]>;
/** ความสำคัญ of a project, low to high. */
export const PRIORITIES = ['ต่ำ', 'ปานกลาง', 'สูง'];
/** ความซับซ้อน of a project. */
export const LEVELS = ['ระดับ 1', 'ระดับ 2', 'ระดับ 3'];
/** The GCC roles a project team fills (ที่ปรึกษาของโครงการ, cb, is the project's owner). */
export const TEAM_ROLES = ['exec', 'ca', 'cc', 'cd', 'it'];
/** People in one role, at most. */
export const TEAM_ROLE_MAX = 10;
/** The template's GCC roles this plan uses, in TEAM_ROLES order. */
export function teamRoles(phases: Phase[]): string[] {
  const used = new Set(phases.flatMap((ph) => ph.tasks.map((t) => t.role || t.owner)));
  return TEAM_ROLES.filter((k) => used.has(k));
}
/** Who does a role's tasks in a project: ที่ปรึกษาของโครงการ is its owner, the others the role's lead (the role itself while no one is named). */
export const roleOwner = (r: { owner: string; team?: Team }, k: string) => (k === 'cb' ? r.owner || 'cb' : r.team?.[k]?.[0] || k);
/** Everyone in a team, each once, in role order. */
export const teamPeople = (team: Team | undefined) => [...new Set(TEAM_ROLES.flatMap((k) => team?.[k] || []))];
/** A team as kept: known roles, names of at most 80 characters, each once, no empty roles (a name alone, as kept before, is a role of one). */
export function tidyTeam(v: unknown): Team | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const out: Team = {};
  for (const k of TEAM_ROLES) {
    const n = (v as Record<string, unknown>)[k];
    const list = (Array.isArray(n) ? n : [n]).filter((x): x is string => typeof x === 'string').map((x) => x.trim().slice(0, 80)).filter(Boolean);
    if (list.length) out[k] = [...new Set(list)].slice(0, TEAM_ROLE_MAX);
  }
  return Object.keys(out).length ? out : undefined;
}
/**
 * The progress a task's plan expects on `today`: none before its start, all of it from its last day, and in between the
 * share of its days begun (owner, Dec 2569: "กำหนดวันที่เริ่ม-ถึงแล้วคำนวณความคืบหน้าได้เองก่อน"). Whole percents.
 */
export function planPct(t: Pick<Task, 'start' | 'end'>, today: string): number {
  if (today < t.start) return 0;
  if (today >= t.end) return 1;
  const all = daysBetween(t.start, t.end) + 1;
  return percent((daysBetween(t.start, today) + 1) / all) / 100;
}
export const PROJ_NAME_MAX = 120;
export const PROJ_CLIENT_MAX = 200;
const STATUSES: ProjStatus[] = ['going', 'open', 'hold', 'done'];

/** A record read from the team (or this browser): null when it does not read as a project. */
export function toProjRec(v: unknown): ProjRec | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const str = (x: unknown, n = 300) => (typeof x === 'string' ? x.slice(0, n) : '');
  if (typeof o.id !== 'string' || !o.id || typeof o.tpl !== 'string' || !TPL_ID.test(o.tpl) || !isDay(o.start) || !Array.isArray(o.phases)) return null;
  const phases: Phase[] = [];
  for (const ph of o.phases as unknown[]) {
    if (!ph || typeof ph !== 'object') return null;
    const p = ph as Record<string, unknown>;
    if (!Array.isArray(p.tasks)) return null;
    const tasks: Task[] = [];
    for (const t0 of p.tasks as unknown[]) {
      const t = (t0 || {}) as Record<string, unknown>;
      if (!isDay(t.start) || !isDay(t.end)) return null;
      const pr = typeof t.pr === 'number' && isFinite(t.pr) ? Math.min(1, Math.max(0, t.pr)) : 0;
      tasks.push({ wbs: str(t.wbs, 20), name: str(t.name), owner: str(t.owner, 80), start: str(t.start), end: str(t.end), pr, deliver: t.deliver === true });
    }
    if (tasks.length) phases.push({ no: typeof p.no === 'number' ? p.no : phases.length + 1, name: str(p.name), short: str(p.short, 80), tasks });
  }
  if (!phases.length) return null;
  const budget = typeof o.budget === 'number' && isFinite(o.budget) && o.budget >= 0 ? o.budget : 0;
  return {
    id: o.id, name: str(o.name, PROJ_NAME_MAX), client: str(o.client, PROJ_CLIENT_MAX), gid: typeof o.gid === 'number' && isFinite(o.gid) ? o.gid : null,
    deal: str(o.deal, 80), owner: str(o.owner, 80), status: STATUSES.includes(o.status as ProjStatus) ? (o.status as ProjStatus) : 'open', tpl: o.tpl,
    start: str(o.start), budget, phases, at: str(o.at, 40), by: str(o.by, 80), ...(tidyTeam(o.team) ? { team: tidyTeam(o.team) } : {}),
    ...(PRIORITIES.includes(o.priority as string) ? { priority: o.priority as string } : {}), ...(LEVELS.includes(o.level as string) ? { level: o.level as string } : {}),
  };
}

/** A new project from a template: its plan starts on `start`, its consultant (`owner`) takes ที่ปรึกษา B's tasks. */
export function makeProject(x: { id: string; name: string; client: string; gid: number | null; deal: string; owner: string; tpl: TemplateId; start: string; budget: number; at: string; by: string; team?: Team }): ProjRec {
  const team = tidyTeam(x.team);
  return {
    ...(team ? { team } : {}),
    id: x.id, name: x.name.trim().slice(0, PROJ_NAME_MAX), client: x.client.trim().slice(0, PROJ_CLIENT_MAX), gid: x.gid, deal: x.deal, owner: x.owner,
    status: 'open', tpl: x.tpl, start: x.start, budget: Math.max(0, Math.round(x.budget) || 0), phases: newPlan(x.tpl, x.start, 'cb'), at: x.at, by: x.by,
  };
}

/** A task as the team changed it (cproj/<project id>/<wbs>): its progress (0 to 1) and, when moved or handed over, its
 *  dates and who does it (the template's otherwise); who changed it and when. */
/** A change to a task (engine.setTasks): any of its progress (null: as if nobody had said), plan days, person and actual days ('' takes an actual day away). */
export interface TaskChange { wbs: string; pr?: number | null; start?: string; end?: string; owner?: string; aStart?: string; aEnd?: string }
/**
 * Where a task's actual bar runs on the plan (แผนคู่จริง): from the day it really began (or finished, when only that is
 * known) to the day it really finished, or to today while it is under way; done, and nobody has said on what day, to the end
 * of its plan. Late: finished, or still going, after the plan's end. Null when no actual day is known.
 */
export function actualSpan(t: Task, today: string): { from: string; to: string; late: boolean } | null {
  if (!t.aStart && !t.aEnd) return null;
  const from = t.aStart || t.aEnd!, open = t.pr >= 1 && t.end < today ? t.end : today;
  const to = t.aEnd || (open > from ? open : from);
  return { from, to, late: to > t.end };
}

/** set: `pr` is a figure someone put (else nobody has said, and it is 0); records from before it count a figure above 0 as put. */
export interface TaskProg { pr: number; set?: boolean; start?: string; end?: string; owner?: string; aStart?: string; aEnd?: string; at: string; by: string }
/** Was this task's progress put by someone? */
export const prPut = (p: TaskProg | undefined) => !!p && (p.set ?? p.pr > 0);
/** The key of a task's progress among a project's (`<project id>/<wbs>`). */
export const progKey = (pid: string, wbs: string) => `${pid}/${wbs}`;
/** The progress steps a person picks (งานของฉัน): 0, a quarter, half, three quarters, done. */
export const PR_STEPS = [0, 0.25, 0.5, 0.75, 1] as const;

/** A progress record read from the team: null when it does not read. */
export function toTaskProg(v: unknown): TaskProg | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.pr !== 'number' || !isFinite(o.pr)) return null;
  const r: TaskProg = { pr: Math.min(1, Math.max(0, Math.round(o.pr * 100) / 100)), at: typeof o.at === 'string' ? o.at.slice(0, 40) : '', by: typeof o.by === 'string' ? o.by.slice(0, 80) : '' };
  // moved: both dates, the end not before the start (else the template's stand)
  if (isDay(o.start) && isDay(o.end) && o.end >= o.start) [r.start, r.end] = [o.start, o.end];
  if (typeof o.owner === 'string' && o.owner.trim()) r.owner = o.owner.trim().slice(0, 80);
  if (typeof o.set === 'boolean') r.set = o.set;
  // actual: either day alone, the finish not before the start
  if (isDay(o.aStart)) r.aStart = o.aStart;
  if (isDay(o.aEnd) && !(r.aStart && o.aEnd < r.aStart)) r.aEnd = o.aEnd;
  return r;
}

/**
 * A record as the screens show a project (no billing yet: the money is its value), its tasks' progress from `prog`
 * (keyed progKey): the figure someone put, and none while nobody has said, whatever the plan expects by now. (Until 29 Dec
 * 2569 such a task counted as planned; asked whether it should be 0%, "เพื่อไม่ให้ผู้บริหารเข้าใจผิด", the owner said "โอเครครับ".)
 * The day it was finished says that it is done. Its status follows the days and the work: ยังไม่เริ่ม becomes กำลังทำ on the
 * first day of its plan, or once a task has begun, and either becomes เสร็จ when every task is done; พักไว้ stays as it was set.
 */
export function recToProject(r: ProjRec, prog: Record<string, TaskProg> = {}, today?: string): Project {
  const phases = r.phases.map((ph) => ({ ...ph, tasks: ph.tasks.map((t0): Task => {
    const p = prog[progKey(r.id, t0.wbs)];
    // the plan's role keys become the project team's people, unless the task was handed to someone
    const role = !p?.owner && t0.owner in OWNERS && ownerOf(t0.owner).group === 'gcc' ? t0.owner : undefined;
    const t: Task = { ...t0, owner: p?.owner || roleOwner(r, t0.owner), ...(role ? { role } : {}) };
    if (p) {
      if (p.start && p.end) [t.start, t.end] = [p.start, p.end];
      // a real day is one that has come: one put for later says nothing yet
      if (p.aStart && (!today || p.aStart <= today)) t.aStart = p.aStart;
      if (p.aEnd && (!today || p.aEnd <= today) && !(prPut(p) && p.pr < 1)) t.aEnd = p.aEnd; // (nor was it finished then, when less than all is done)
      t.upd = { at: p.at, by: p.by };
    }
    const put = prPut(p);
    t.pr = put ? p!.pr : t.aEnd ? 1 : 0;
    if (today) [t.prPlan, t.prSet] = [planPct(t, today), put];
    return t;
  }) }));
  const ts = phases.flatMap((ph) => ph.tasks);
  const status: ProjStatus = r.status === 'hold' ? 'hold' : ts.length && ts.every((t) => t.pr >= 1) ? 'done' : ts.some((t) => t.pr > 0 || (!!today && (t.start <= today || !!t.aStart))) ? 'going' : 'open';
  return { id: r.id, name: shown(r.name), client: r.client, owner: r.owner, status, tpl: r.tpl, priority: r.priority || '', level: r.level || '', phases, money: { budget: r.budget, billed: 0, paid: 0, exp: 0 }, ...(r.team ? { team: r.team } : {}) };
}

// ---- the system's pages (tabs/ConsultPages.tsx)

/** A task with where it is: its project and phase. */
export interface TaskAt { p: Project; ph: Phase; t: Task }
const tasksAt = (ps: Project[]) => ps.flatMap((p) => p.phases.flatMap((ph) => ph.tasks.map((t) => ({ p, ph, t }))));
const byEnd = (a: TaskAt, b: TaskAt) => a.t.end.localeCompare(b.t.end) || a.p.name.localeCompare(b.p.name, 'th') || a.t.wbs.localeCompare(b.t.wbs, undefined, { numeric: true });

/** ภาพรวม's "ต้องตามก่อน": the late tasks of the projects under way, then those due by Sunday, the earliest first. */
export function dashTodo(ps: Project[], today: string): { late: TaskAt[]; week: TaskAt[] } {
  const going = tasksAt(ps.filter((p) => p.status === 'going'));
  const sun = addDays(weekStart(today), 6);
  return {
    late: going.filter((x) => taskState(x.t, today) === 'late').sort(byEnd),
    week: going.filter((x) => x.t.pr < 1 && x.t.end >= today && x.t.end <= sun).sort(byEnd),
  };
}

/** The deliverables (รายงาน เอกสาร ใบรับรอง) not done yet, due by the end of next month. */
export function deliverSoon(ps: Project[], today: string): TaskAt[] {
  const [y, m] = today.split('-').map(Number);
  const end = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10); // the last day of next month
  return tasksAt(ps.filter((p) => p.status !== 'hold' && p.status !== 'done')).filter((x) => x.t.deliver && x.t.pr < 1 && x.t.end <= end).sort(byEnd);
}

/** งานของฉัน: a person's tasks not done in the projects not finished, as เลยกำหนด, สัปดาห์นี้ (to Sunday) and ถัดไป. */
export function tasksOf(ps: Project[], who: string, today: string): { late: TaskAt[]; week: TaskAt[]; next: TaskAt[] } {
  const mine = tasksAt(ps.filter((p) => p.status !== 'done')).filter((x) => x.t.owner === who && x.t.pr < 1);
  const sun = addDays(weekStart(today), 6);
  const hold = (x: TaskAt) => x.p.status === 'hold';
  return {
    late: mine.filter((x) => !hold(x) && x.t.end < today).sort(byEnd),
    week: mine.filter((x) => (hold(x) ? x.t.end <= sun : x.t.end >= today && x.t.end <= sun)).sort(byEnd),
    next: mine.filter((x) => x.t.end > sun).sort(byEnd),
  };
}

/** A task ticked off on งานของฉัน, there for a while to be put back: `prev`, what had been said of it (null: nothing); `at`, the stamp
 *  that tick gave its record. */
export interface Ticked { x: TaskAt; prev: number | null; at: string }
/** … those still as the tick left them: what a teammate has said since is not put back over. */
export const stillTicked = (xs: Ticked[], prog: Record<string, TaskProg>) => xs.filter(({ x, at }) => prog[progKey(x.p.id, x.t.wbs)]?.at === at);

/** Everyone who has a task in these projects: GCC's people first (the team's names as they are), then the others. */
export function taskOwners(ps: Project[]): string[] {
  const ks = [...new Set(tasksAt(ps).map((x) => x.t.owner).filter(Boolean))];
  const rank = (k: string) => ['gcc', 'client', 'ext', 'tgo'].indexOf(ownerOf(k).group);
  return ks.sort((a, b) => rank(a) - rank(b) || ownerOf(a).name.localeCompare(ownerOf(b).name, 'th'));
}

/** A handover: every unfinished task of `from` in the project goes to `to` (setTasks' changes; none when the two are one). */
export function handOver(p: Project, from: string, to: string): { wbs: string; owner: string }[] {
  const who = to.trim();
  if (!from || !who || from === who) return [];
  return p.phases.flatMap((ph) => ph.tasks).filter((t) => t.pr < 1 && t.owner === from).map((t) => ({ wbs: t.wbs, owner: who }));
}

/**
 * When a project gets another consultant or team (แก้ไขโครงการ): setTasks' changes, for when the project itself has been changed. Its
 * tasks follow their role's person by themselves, so a finished one is given to the one who did it; and a plan made before the
 * team has its consultant's name on the tasks themselves: those not done go to the new one.
 */
export function newHands(p: Project, owner: string, team: Team): TaskChange[] {
  const other = (k: string) => { const was = roleOwner(p, k); return was !== k && was !== roleOwner({ owner, team }, k); };
  return [...p.phases.flatMap((ph) => ph.tasks).filter((t) => t.pr >= 1 && t.role && other(t.role)).map((t) => ({ wbs: t.wbs, owner: t.owner })), ...handOver(p, p.owner, owner)];
}

/** แผนงานรวม's window: from the first of the month `back` months before today's, `n` months; where a day falls (0 to 1). */
export function ganttWindow(today: string, n: number, back: number) {
  const first = today.slice(0, 7) + '-01';
  const mo = (k: number) => {
    const [y, m] = first.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + k, 1));
    return d.toISOString().slice(0, 10);
  };
  const from = mo(-back), to = mo(n - back);
  const days = daysBetween(from, to);
  return {
    from, to,
    months: Array.from({ length: n }, (_, i) => mo(i - back)),
    at: (iso: string) => Math.max(0, Math.min(1, daysBetween(from, iso) / days)),
    /** Is any of these days in it? */
    has: (a: string, b = a) => b >= from && a < to,
  };
}
