/**
 * คอร์สอบรม & Event, the training courses GCC runs (owner, Dec 2569: "งาน Event นี้คืองานที่ GCC ใช้จัดงาน Event เป็นการบรรยาย
 * การสอนเรื่อง CFO ... มีคนลงทะเบียน มีคนเข้ามาอบรม มีการจัดที่นั่ง มีการวางเอกสาร มี QR Code ... online ด้วย ... อินโฟโปรโมท ยิงแอด";
 * the prototype taken: "ลองทำเข้า UAT ให้หน่อย", and its plan in Master Plan: "มีแผนงานเหมือนกัน เพราะงั้นต้องเอาไปใส่ใน Master plan").
 *
 * The data: a course (หลักสูตร) is run as course runs (รุ่น, Batch) with real dates; a run has sessions (วัน/ช่วง), orders
 * (the company or person who pays: the amount, whether it is paid, consent) each with its attendees, its documents, its
 * promotion and its plan. The plan is the run's checklist written as days before (T-60) and after the run, so every run
 * of a course gets the same plan from its own dates (runPlan), in the shape of a consulting project's plan
 * (lib/consult.ts Project) so Master Plan and its time line read both alike.
 *
 * Phase 1 (this file): sample runs only, made here and kept nowhere, so the team can try the screens before the team
 * script stores real ones (as งานที่ปรึกษา began). Every sample date is counted from today, so the samples keep their
 * shape on any day: one run open 40 days ahead, one online, a draft, three finished.
 */
import { addDays, daysBetween } from './format';
import type { Phase, Project, Task } from './consult';
import type { PlanJob } from './masterPlan';

export type EvMode = 'onsite' | 'online' | 'hybrid';
export const MODE_TH: Record<EvMode, string> = { onsite: 'Onsite', online: 'Online', hybrid: 'Hybrid' };
export type RunStatus = 'draft' | 'open' | 'full' | 'closed' | 'done' | 'cancel';
export const RUN_TH: Record<RunStatus, string> = { draft: 'ร่าง', open: 'เปิดรับสมัคร', full: 'เต็มแล้ว', closed: 'ปิดรับสมัคร', done: 'จบแล้ว', cancel: 'ยกเลิก' };

/** `code`: the start of its runs' codes (CFO-B05 is CFO พื้นฐาน's fifth run). */
export interface Course { id: string; code: string; title: string; days: number; hours: number; modes: EvMode[]; price: number; runs: number; people: number }
export interface Agenda { day: number; time: string; title: string; who?: string }
export interface Price { early: number; earlyEnd: string; normal: number; group: number; alumni: number }
export interface Budget { item: string; plan: number; actual: number }
export interface Run {
  id: string; code: string; course: string; name: string; no: number;
  start: string; end: string; time: string; mode: EvMode; venue: string; seats: number; status: RunStatus;
  price: Price; certPct: number; hours: number; agenda: Agenda[]; budget: Budget[];
  /** registrations and paid seats (the samples' counts; real runs count their orders) */
  reg: number; paid: number; revenue: number; due: number;
}

/** Who pays: a company or a person; its attendees. Only the amount and whether it is paid are kept: no receipts, tax
 *  invoices or withholding tax (the team's choice, 2026-12-07: the course is not run as accounting). */
export type PayState = 'reg' | 'paid' | 'wait' | 'cancel';
export const PAY_TH: Record<PayState, string> = { reg: 'สมัครแล้ว', paid: 'ชำระแล้ว', wait: 'Waitlist', cancel: 'ยกเลิก / โอนรุ่น' };
/** `phone` and `email`: as typed on the registration form; self check-in finds a person by either (lib/evCheckin.ts).
 *  `pre`: คำนำหน้าชื่อ (นาย นาง นางสาว ดร. …), as on the certificate; `id`: a stored attendee's (lib/evStore.ts), the
 *  key of their check-ins. */
export interface Attendee { name: string; en: string; role: string; table: number | null; online?: boolean; phone?: string; email?: string; pre?: string; id?: string }
export interface Order {
  id: string; run: string; payer: string; juristic: boolean; gcc: string; amount: number;
  pay: PayState; src: string; people: Attendee[];
  consent: { course: boolean; news: boolean; sales: boolean };
}

/**
 * เอกสารประกอบการบรรยาย (owner, Dec 2569: "QR code ต้องมีเรื่องของเอกสารประกอบการบรรยายด้วย"): the run's documents an
 * attendee's phone lists once they have checked in from the QR at the door, so no QR per table and no paper to hand out
 * for them. A document opens right after check-in ('ci': its link is shown), or is sent by e-mail once the run is over
 * ('end': the title shows, the link does not).
 */
export type MatKind = 'slide' | 'doc' | 'sheet' | 'form' | 'link';
export const MAT_KIND_TH: Record<MatKind, string> = { slide: 'สไลด์', doc: 'เอกสาร', sheet: 'ไฟล์ Excel', form: 'แบบฟอร์ม', link: 'ลิงก์' };
export interface Material { id: string; t: string; url: string; kind: MatKind; when: 'ci' | 'end' }
export const MAT_WHEN_TH: Record<Material['when'], string> = { ci: 'เปิดได้ทันทีหลังเช็กอิน', end: 'ส่งทางอีเมลหลังจบอบรม' };
/** A link an attendee may be sent to: https only. */
export const okUrl = (u: string) => /^https:\/\/[^\s"<>]+$/.test(u) && u.length <= 500;
/** The sample runs' documents (example.com links: nothing real behind them). */
export const SAMPLE_MATS: Material[] = [
  { id: 'm1', t: 'สไลด์บรรยาย ฉบับ PDF', url: 'https://example.com/gcc/cfo-slides.pdf', kind: 'slide', when: 'ci' },
  { id: 'm2', t: 'Workbook Excel คำนวณ CFO', url: 'https://example.com/gcc/cfo-workbook.xlsx', kind: 'sheet', when: 'ci' },
  { id: 'm3', t: 'สรุปขั้นตอนขอขึ้นทะเบียน CFO', url: 'https://example.com/gcc/cfo-steps.pdf', kind: 'doc', when: 'ci' },
  { id: 'm4', t: 'แบบประเมินหลังอบรม', url: 'https://example.com/gcc/survey', kind: 'form', when: 'end' },
  { id: 'm5', t: 'ตาราง Emission Factor', url: 'https://example.com/gcc/ef-table.xlsx', kind: 'sheet', when: 'end' },
];

// ---------------------------------------------------------------- the run's plan (checklist), as days from the run

/** A step of the plan: who (a team, as words), from how many days before the run (negative) or after its last day
 *  (`after`), for how many days. Day 0 is the run itself (its days). The phases follow one another, so a run's plan
 *  reads as one row on a time line (Master Plan, ปฏิทินอบรม). */
interface Step { wbs: string; name: string; owner: string; day: number; days: number; after?: boolean; deliver?: boolean }
interface StepPhase { name: string; short: string; steps: Step[] }
export const RUN_PLAN: StepPhase[] = [
  { name: 'ตั้งรุ่นและเปิดรับสมัคร', short: 'ตั้งรุ่น', steps: [
    { wbs: '1.1', name: 'ตั้งรุ่น ราคา ที่นั่ง และกำหนดการ', owner: 'ฝ่ายจัดงาน', day: -60, days: 1 },
    { wbs: '1.2', name: 'เปิดหน้าสมัคร และลิงก์ UTM แยกช่องทาง', owner: 'การตลาด', day: -59, days: 2 },
    { wbs: '1.3', name: 'ยืนยันวิทยากรและหัวข้อ', owner: 'ฝ่ายจัดงาน', day: -55, days: 5 },
    { wbs: '1.4', name: 'จองห้องและอาหาร', owner: 'ฝ่ายจัดงาน', day: -50, days: 5 },
    { wbs: '1.5', name: 'ส่งข้อมูลคอร์สให้สภาอุตฯ และสมาคม', owner: 'การตลาด', day: -55, days: 5 },
  ] },
  { name: 'โปรโมตและรับสมัคร', short: 'โปรโมต', steps: [
    { wbs: '2.1', name: 'Infographic เปิดตัว และอีเมลฐานลูกค้า', owner: 'การตลาด', day: -45, days: 1 },
    { wbs: '2.2', name: 'บันทึกยอดชำระของผู้สมัคร', owner: 'บัญชี', day: -45, days: 31 },
    { wbs: '2.3', name: 'แนะนำวิทยากร', owner: 'การตลาด', day: -35, days: 1 },
    { wbs: '2.4', name: 'ยิงแอด Facebook และ LinkedIn', owner: 'การตลาด', day: -35, days: 21 },
    { wbs: '2.5', name: 'เตือนปิด Early bird', owner: 'การตลาด', day: -21, days: 1 },
  ] },
  { name: 'เตรียมวันอบรม', short: 'เตรียมงาน', steps: [
    { wbs: '3.1', name: 'สไลด์และ Workbook จากวิทยากร', owner: 'วิทยากร', day: -14, days: 4 },
    { wbs: '3.2', name: 'ตามเงินค้างจ่ายให้ครบก่อนวันอบรม', owner: 'บัญชี', day: -14, days: 14 },
    { wbs: '3.3', name: 'Last call และ Story นับถอยหลัง', owner: 'การตลาด', day: -7, days: 7 },
    { wbs: '3.4', name: 'ส่งเอกสารก่อนเรียน (Pre-reading)', owner: 'ฝ่ายจัดงาน', day: -7, days: 1 },
    { wbs: '3.5', name: 'จัดผังที่นั่ง พิมพ์เอกสาร ป้ายชื่อ และป้าย QR เช็กอิน', owner: 'ฝ่ายจัดงาน', day: -4, days: 3 },
    { wbs: '3.6', name: 'ทดสอบ Zoom และส่งลิงก์ห้อง', owner: 'IT', day: -1, days: 1 },
  ] },
  { name: 'วันอบรม', short: 'อบรม', steps: [
    { wbs: '4.1', name: 'อบรม และให้ผู้เรียนสแกน QR เช็กอินทุกช่วง', owner: 'ฝ่ายจัดงาน', day: 0, days: 0 },
  ] },
  { name: 'หลังอบรม', short: 'หลังอบรม', steps: [
    { wbs: '5.1', name: 'ส่งแบบประเมิน', owner: 'ฝ่ายจัดงาน', day: 1, days: 1, after: true },
    { wbs: '5.2', name: 'ออกใบประกาศ (e-Certificate)', owner: 'ฝ่ายจัดงาน', day: 2, days: 2, after: true, deliver: true },
    { wbs: '5.3', name: 'ส่งต่อผู้สนใจให้ฝ่ายขาย', owner: 'การตลาด', day: 3, days: 5, after: true },
    // 5.4 (withholding-tax certificates) was dropped; its number is not reused, so a tick a team stored on it never
    // shows as another step's
    { wbs: '5.5', name: 'Recap และคำรับรอง', owner: 'การตลาด', day: 3, days: 7, after: true },
  ] },
];

/** A step's dates for a run: before-the-run steps count from its first day, after-the-run ones from its last;
 *  the run itself spans its days. */
export function stepDates(st: Pick<Step, 'day' | 'days' | 'after'>, start: string, end: string): { start: string; end: string } {
  if (st.day === 0 && !st.after) return { start, end };
  const from = addDays(st.after ? end : start, st.day);
  return { start: from, end: addDays(from, Math.max(0, st.days - 1)) };
}

/** "T-40", "วันอบรม", "T+3": a day's place from the run. */
export function tWords(day: string, start: string, end: string): string {
  if (day >= start && day <= end) return 'วันอบรม';
  const n = day < start ? daysBetween(start, day) : daysBetween(end, day);
  return n < 0 ? `T${n}` : `T+${n}`;
}

/**
 * A run's plan as a project (lib/consult.ts Project): its phases and tasks with their dates, each task's progress as
 * given in `pr` (by wbs). A task not given is done when it ended before today (a run under way does its steps on
 * time unless it says otherwise), else not started; a draft has started nothing. The plan is ยังไม่เริ่ม for a draft,
 * พักไว้ for a cancelled run, เสร็จ when every task is done, else กำลังทำ (a run that has ended still has its
 * certificates and its leads to finish).
 */
/** `past`: a step whose days are over counts as done unless `pr` says otherwise (the samples); a real run's steps are
 *  done only when the team says so (lib/evStore.ts realPlan). */
export function runPlan(r: Run, today: string, pr: Record<string, number> = {}, past = true): Project {
  const draft = r.status === 'draft';
  const phases: Phase[] = RUN_PLAN.map((ph, i) => ({
    no: i + 1, name: ph.name, short: ph.short,
    tasks: ph.steps.map((st): Task => {
      const d = stepDates(st, r.start, r.end);
      const p = pr[st.wbs] ?? (past && !draft && d.end < today ? 1 : 0);
      return { wbs: st.wbs, name: st.name, owner: st.owner, start: d.start, end: d.end, pr: p, deliver: !!st.deliver };
    }),
  }));
  const all = phases.every((ph) => ph.tasks.every((t) => t.pr >= 1));
  const status: Project['status'] = draft ? 'open' : r.status === 'cancel' ? 'hold' : all ? 'done' : 'going';
  return {
    id: r.id, name: r.name, client: r.course, owner: 'ฝ่ายจัดงาน', status, tpl: 'run',
    priority: 'ปานกลาง', level: '', phases, money: { budget: 0, billed: 0, paid: 0, exp: 0 },
  };
}

// ---------------------------------------------------------------- samples (anonymous names, dates from today)

export const SAMPLE_COURSES: Course[] = [
  { id: 'cfo-basic', code: 'CFO-B', title: 'CFO พื้นฐาน', days: 2, hours: 12, modes: ['onsite', 'online'], price: 4000, runs: 4, people: 207 },
  { id: 'cfo-verify', code: 'CFO-V', title: 'เตรียมรับการทวนสอบ CFO', days: 1, hours: 6, modes: ['hybrid'], price: 4500, runs: 1, people: 34 },
  { id: 'cfo-exec', code: 'CFO-X', title: 'CFO สำหรับผู้บริหาร', days: 1, hours: 3, modes: ['online'], price: 1500, runs: 1, people: 71 },
];

const AGENDA: Agenda[] = [
  { day: 1, time: '08:30', title: 'สแกน QR หน้าห้องเช็กอิน รับเอกสาร' },
  { day: 1, time: '09:00', title: 'หลักการและมาตรฐาน CFO (ISO 14064-1 แนวทาง อบก.)', who: 'วิทยากร 1' },
  { day: 1, time: '10:30', title: 'ขอบเขตองค์กรและการระบุแหล่งปล่อย', who: 'วิทยากร 1' },
  { day: 1, time: '13:00', title: 'Workshop 1: เก็บข้อมูลกิจกรรม Scope 1 และ 2', who: 'วิทยากร 2 · กลุ่มโต๊ะ' },
  { day: 2, time: '09:00', title: 'Scope 3 และค่า Emission Factor', who: 'วิทยากร 2' },
  { day: 2, time: '13:00', title: 'Workshop 2: คำนวณและทำรายงาน', who: 'กลุ่มโต๊ะ' },
  { day: 2, time: '15:00', title: 'แบบทดสอบ 30 นาที และแบบประเมิน' },
];
const BUDGET: Budget[] = [
  { item: 'ห้องและอาหาร', plan: 45000, actual: 42000 },
  { item: 'โฆษณา', plan: 25000, actual: 16900 },
  { item: 'วิทยากร', plan: 20000, actual: 10000 },
  { item: 'งานพิมพ์', plan: 6000, actual: 0 },
  { item: 'ของที่ระลึก', plan: 6000, actual: 6000 },
];

/** The sample runs as on `today`. */
export function sampleRuns(today: string): Run[] {
  const d = (n: number) => addDays(today, n);
  const price = (n: number, early: string): Price => ({ early: Math.round(n * 0.9), earlyEnd: early, normal: n, group: Math.round(n * 0.85), alumni: Math.round(n * 0.8) });
  const run = (x: Partial<Run> & Pick<Run, 'id' | 'code' | 'course' | 'name' | 'no' | 'start' | 'end' | 'mode' | 'venue' | 'seats' | 'status' | 'reg' | 'paid'>): Run => ({
    time: '09:00–16:00', price: price(4000, addDays(x.start, -21)), certPct: 80, hours: 12, agenda: AGENDA, budget: BUDGET, revenue: x.paid * 4000, due: (x.reg - x.paid) * 4000, ...x,
  });
  return [
    run({ id: 'r5', code: 'CFO-B05', course: 'cfo-basic', name: 'CFO พื้นฐาน รุ่น 5', no: 5, start: d(40), end: d(41), mode: 'onsite', venue: 'โรงแรมตัวอย่าง สุขุมวิท ห้อง A', seats: 60, status: 'open', reg: 43, paid: 31 }),
    run({ id: 'r6', code: 'CFO-B06', course: 'cfo-basic', name: 'CFO พื้นฐาน รุ่น 6 (ออนไลน์)', no: 6, start: d(68), end: d(69), mode: 'online', venue: 'Zoom', seats: 80, status: 'open', reg: 24, paid: 16 }),
    run({ id: 'v2', code: 'CFO-V02', course: 'cfo-verify', name: 'เตรียมรับการทวนสอบ CFO รุ่น 2', no: 2, start: d(89), end: d(89), mode: 'hybrid', venue: 'ห้องอบรม GCC และ Zoom', seats: 40, status: 'draft', reg: 2, paid: 0, hours: 6, price: price(4500, d(68)) }),
    run({ id: 'r4', code: 'CFO-B04', course: 'cfo-basic', name: 'CFO พื้นฐาน รุ่น 4', no: 4, start: d(-2), end: d(-1), mode: 'onsite', venue: 'โรงแรมตัวอย่าง สีลม', seats: 60, status: 'done', reg: 60, paid: 60 }),
    run({ id: 'x1', code: 'CFO-X01', course: 'cfo-exec', name: 'CFO สำหรับผู้บริหาร (ครึ่งวัน)', no: 1, start: d(-29), end: d(-29), mode: 'online', venue: 'Zoom', seats: 100, status: 'done', reg: 71, paid: 71, hours: 3, time: '13:00–16:00', revenue: 71 * 1500, price: price(1500, d(-50)) }),
    run({ id: 'r3', code: 'CFO-B03', course: 'cfo-basic', name: 'CFO พื้นฐาน รุ่น 3', no: 3, start: d(-78), end: d(-77), mode: 'onsite', venue: 'ห้องอบรม GCC', seats: 40, status: 'done', reg: 38, paid: 38 }),
  ];
}

/** The sample runs' progress where it is not on time: the run open 40 days ahead has its room still to book (late)
 *  and its payments being noted; the run that ended yesterday has its survey out and its certificates and leads still
 *  to do. */
const SAMPLE_PR: Record<string, Record<string, number>> = {
  r5: { '1.4': 0.5, '2.2': 0.4 },
  r4: { '5.1': 1, '5.3': 0.3 },
};

/** The sample runs' plans as on `today` (Master Plan reads the runs under way). */
export function samplePlans(today: string): Project[] {
  return sampleRuns(today).map((r) => runPlan(r, today, SAMPLE_PR[r.id]));
}

/**
 * The runs' plans for Master Plan, in the shape of its PlanJob (lib/masterPlan.ts: a job, its stages, their dated
 * items): a run is a job, a phase a stage, a step an item; the run's days and its certificate are its milestones. A run
 * opens on its Checklist. Master Plan's training lane is trainingPlans (lib/evStore.ts), one of its PLAN_SOURCES: the
 * team's runs, or these samples while it has none.
 */
export const EV_SERVICE = { key: 'event', name: 'งานอบรม', color: '#B4235A', unit: 'รุ่น' } as const;
export const courseTitle = (id: string) => SAMPLE_COURSES.find((c) => c.id === id)?.title || id;
export function planJob(p: Project): PlanJob {
  return {
    id: p.id, name: p.name, client: courseTitle(p.client), owner: p.owner, status: p.status,
    link: { tab: 'event', ui: { evPage: 'batches', evBatch: p.id, evTab: 'task' } },
    stages: p.phases.map((ph) => ({
      name: ph.name, short: ph.short,
      items: ph.tasks.map((t) => ({ id: t.wbs, code: t.wbs, name: t.name, owner: t.owner, start: t.start, end: t.end, pr: t.pr, milestone: t.deliver || t.wbs === '4.1' })),
    })),
  };
}
export const runJobs = (today: string): PlanJob[] => samplePlans(today).map(planJob);

/** The sample orders of the run open 40 days ahead. */
export function sampleOrders(): Order[] {
  const p = (name: string, en: string, role: string, table: number | null, online = false): Attendee => ({ name, en, role, table, online });
  const yes = { course: true, news: true, sales: false };
  const list: Order[] = [
    { id: 'o1', run: 'r5', payer: 'บริษัท ตัวอย่างพลาสติก จำกัด', juristic: true, gcc: 'GCC-000412', amount: 12000, pay: 'paid', src: 'Facebook แอด · EARLY5', consent: yes,
      people: [p('คุณตัวอย่าง หนึ่ง', 'Sample One', 'ผู้จัดการความยั่งยืน', 3), p('คุณตัวอย่าง สอง', 'Sample Two', 'วิศวกรสิ่งแวดล้อม', 5), p('คุณตัวอย่าง สาม', '', 'เจ้าหน้าที่ ESG', null)] },
    { id: 'o2', run: 'r5', payer: 'บริษัท ตัวอย่างอาหาร จำกัด (มหาชน)', juristic: true, gcc: 'GCC-000088', amount: 18000, pay: 'paid', src: 'LINE OA', consent: { course: true, news: true, sales: true },
      people: [p('คุณตัวอย่าง สี่', 'Sample Four', 'ผู้จัดการโรงงาน', 1), p('คุณตัวอย่าง ห้า', 'Sample Five', 'หัวหน้าแผนกพลังงาน', 2), p('คุณตัวอย่าง หก', 'Sample Six', 'เจ้าหน้าที่ความปลอดภัย', 4), p('คุณตัวอย่าง เจ็ด', 'Sample Seven', 'วิศวกร', 6), p('คุณตัวอย่าง แปด', '', 'นักวิเคราะห์', 7)] },
    { id: 'o3', run: 'r5', payer: 'บริษัท ตัวอย่างเคมีภัณฑ์ จำกัด', juristic: true, gcc: '', amount: 8000, pay: 'reg', src: 'ฝ่ายขาย', consent: yes,
      people: [p('คุณตัวอย่าง เก้า', 'Sample Nine', 'ผู้จัดการฝ่ายผลิต', null), p('คุณตัวอย่าง สิบ', 'Sample Ten', 'วิศวกรกระบวนการ', null)] },
    { id: 'o4', run: 'r5', payer: 'บริษัท ตัวอย่างบรรจุภัณฑ์ จำกัด', juristic: true, gcc: 'GCC-000233', amount: 14400, pay: 'reg', src: 'LinkedIn', consent: yes,
      people: [p('คุณตัวอย่าง สิบเอ็ด', 'Sample Eleven', 'ผู้จัดการคุณภาพ', 8), p('คุณตัวอย่าง สิบสอง', 'Sample Twelve', 'เจ้าหน้าที่ ESG', 3), p('คุณตัวอย่าง สิบสาม', 'Sample Thirteen', 'วิศวกร', 5), p('คุณตัวอย่าง สิบสี่', 'Sample Fourteen', 'นักบัญชี', 6)] },
    { id: 'o5', run: 'r5', payer: 'คุณตัวอย่าง ใจดี (บุคคลธรรมดา)', juristic: false, gcc: '', amount: 4000, pay: 'reg', src: 'ศิษย์เก่าแนะนำ', consent: { course: true, news: false, sales: false },
      people: [p('คุณตัวอย่าง ใจดี', 'Sample Jaidee', 'ที่ปรึกษาอิสระ', null)] },
    { id: 'o6', run: 'r5', payer: 'บริษัท ตัวอย่างเหล็ก จำกัด', juristic: true, gcc: 'GCC-000517', amount: 7200, pay: 'paid', src: 'สภาอุตฯ', consent: yes,
      people: [p('คุณตัวอย่าง สิบห้า', 'Sample Fifteen', 'ผู้จัดการพลังงาน', 2), p('คุณตัวอย่าง สิบหก', 'Sample Sixteen', 'วิศวกร', 7, true)] },
    { id: 'o7', run: 'r5', payer: 'บริษัท ตัวอย่างสิ่งทอ จำกัด', juristic: true, gcc: 'GCC-000671', amount: 8000, pay: 'wait', src: 'Facebook แอด', consent: yes,
      people: [p('คุณตัวอย่าง สิบเจ็ด', 'Sample Seventeen', 'ผู้จัดการโรงงาน', null), p('คุณตัวอย่าง สิบแปด', '', 'วิศวกร', null)] },
  ];
  // made-up numbers in order (080-000-0001, …) and example.com addresses, so self check-in can be tried
  let n = 0;
  return list.map((o) => ({
    ...o,
    people: o.people.map((x) => ({ ...x, phone: '0800000' + String(++n).padStart(3, '0'), email: x.en ? x.en.toLowerCase().replace(/\s+/g, '.') + '@example.com' : undefined })),
  }));
}

/** The orders by what they wait for: the counts of each tab of ผู้สมัคร. */
export function orderCounts(os: Order[]) {
  const n = (f: (o: Order) => boolean) => os.filter(f).reduce((k, o) => k + o.people.length, 0);
  return {
    all: n((o) => o.pay !== 'cancel' && o.pay !== 'wait'),
    due: n((o) => o.pay === 'reg'),
    paid: n((o) => o.pay === 'paid'),
    wait: n((o) => o.pay === 'wait'),
  };
}

/** The promotion of a run on its time line: a lane a channel, items as days from the run (a point when one day). */
export interface PromoItem { lane: string; from: number; to: number; label: string; state: 'done' | 'doing' | 'todo' }
export const SAMPLE_PROMO: PromoItem[] = [
  { lane: 'วางแผน', from: -60, to: -45, label: 'ตั้งรุ่น หน้าสมัคร สมาคม', state: 'done' },
  { lane: 'Facebook / IG', from: -45, to: -36, label: 'Infographic', state: 'done' },
  { lane: 'Facebook / IG', from: -35, to: -8, label: 'แอด Lead form · 12,000 บาท', state: 'doing' },
  { lane: 'Facebook / IG', from: -7, to: 0, label: 'Story', state: 'todo' },
  { lane: 'LinkedIn', from: -36, to: -31, label: 'วิทยากร', state: 'done' },
  { lane: 'LinkedIn', from: -30, to: -7, label: 'แอดกลุ่ม ESG · 8,000 บาท', state: 'doing' },
  { lane: 'LINE OA', from: -45, to: -45, label: 'เปิดตัว', state: 'done' },
  { lane: 'LINE OA', from: -21, to: -21, label: 'ปิด Early bird', state: 'todo' },
  { lane: 'LINE OA', from: -7, to: -7, label: 'Last call', state: 'todo' },
  { lane: 'LINE OA', from: -1, to: -1, label: '', state: 'todo' },
  { lane: 'LINE OA', from: 2, to: 2, label: 'Recap', state: 'todo' },
  { lane: 'อีเมล', from: -44, to: -44, label: 'ลูกค้า CFO ใกล้หมดอายุ', state: 'done' },
  { lane: 'อีเมล', from: -28, to: 0, label: 'อีเมลยืนยันและวิธีเช็กอินอัตโนมัติ', state: 'todo' },
  { lane: 'หลังอบรม', from: 0, to: 30, label: 'รูป Recap ใบประกาศ ส่งต่อขาย เปิดรุ่นถัดไป', state: 'todo' },
];

/** ชิ้นงานโปรโมต (owner, Dec 2569: "แก้ไขยังไงหรอครับ" about the board): a piece of promotion of a run, from its brief to
 *  posted. `d`: the day it goes out, counted from the run's first day (-21 = T-21), so it moves with the run's date;
 *  `ch`: where it goes out (a lane of the time line); `kind`: what it is (the label on its thumbnail). */
export type AssetStage = 'brief' | 'design' | 'review' | 'sched' | 'posted';
export interface Asset { id: string; title: string; kind: string; ch: string; d: number; stage: AssetStage; url?: string; note?: string }
export const ASSET_STAGES: [AssetStage, string][] = [['brief', 'Brief'], ['design', 'กำลังออกแบบ'], ['review', 'รออนุมัติ'], ['sched', 'ตั้งเวลาแล้ว'], ['posted', 'โพสต์แล้ว']];
export const ASSET_STAGE_TH = Object.fromEntries(ASSET_STAGES) as Record<AssetStage, string>;
/** The channels a piece goes out on, in the order of the time line's lanes. */
export const ASSET_CHANNELS = ['Facebook / IG', 'LinkedIn', 'LINE OA', 'อีเมล', 'เว็บไซต์', 'ทุกช่องทาง'];
/** What a piece usually is (suggestions: any other words do too). */
export const ASSET_KINDS = ['Infographic', 'Story', 'Speaker card', 'LINE', 'อีเมล', 'FAQ', 'วิดีโอ', 'บทความ', 'Recap'];
export const ASSET_DAY_MIN = -365, ASSET_DAY_MAX = 365;
/** The stage after this one; none after โพสต์แล้ว. */
export function nextStage(s: AssetStage): AssetStage | null {
  const i = ASSET_STAGES.findIndex(([k]) => k === s);
  return i >= 0 && i < ASSET_STAGES.length - 1 ? ASSET_STAGES[i + 1][0] : null;
}
/** A piece on the time line: posted is done, still a brief is not started, anything between is under way. */
export const assetState = (s: AssetStage): PromoItem['state'] => (s === 'posted' ? 'done' : s === 'brief' ? 'todo' : 'doing');
/** The time line of a run's pieces: one point a piece, a lane a channel (in ASSET_CHANNELS order, others after). */
export function assetPromo(xs: Pick<Asset, 'ch' | 'd' | 'title' | 'stage'>[]): PromoItem[] {
  const lane = (c: string) => (ASSET_CHANNELS.includes(c) ? ASSET_CHANNELS.indexOf(c) : ASSET_CHANNELS.length);
  return [...xs]
    .sort((a, b) => lane(a.ch) - lane(b.ch) || a.ch.localeCompare(b.ch) || a.d - b.d)
    .map((a) => ({ lane: a.ch, from: a.d, to: a.d, label: a.title, state: assetState(a.stage) }));
}
/** "T-21", "วันอบรม", "T+2". */
export const tDay = (d: number) => (d === 0 ? 'วันอบรม' : d > 0 ? `T+${d}` : `T${d}`);
/** The pieces most runs need, to start a run's board from (ชุดมาตรฐาน): all briefs, each on its usual day; the
 *  early-bird one on the day the early price ends, and only when the run has one. */
export function starterAssets(r: { start: string; price: { early: number; earlyEnd: string } }): Omit<Asset, 'id'>[] {
  const eb = r.price.early > 0 && r.price.earlyEnd ? daysBetween(r.start, r.price.earlyEnd) : null;
  const xs: (Omit<Asset, 'id'> | null)[] = [
    { title: 'Infographic เปิดรับสมัคร 4:5', kind: 'Infographic', ch: 'Facebook / IG', d: -45, stage: 'brief' },
    { title: 'LINE เปิดรับสมัคร', kind: 'LINE', ch: 'LINE OA', d: -45, stage: 'brief' },
    { title: 'อีเมลเชิญลูกค้า CFO', kind: 'อีเมล', ch: 'อีเมล', d: -44, stage: 'brief' },
    { title: 'แนะนำวิทยากร', kind: 'Speaker card', ch: 'LinkedIn', d: -35, stage: 'brief' },
    eb != null && eb < 0 ? { title: 'วันสุดท้ายราคา Early bird', kind: 'LINE', ch: 'LINE OA', d: Math.max(ASSET_DAY_MIN, eb), stage: 'brief' } : null,
    { title: 'FAQ ค่าอบรมและการชำระเงิน', kind: 'FAQ', ch: 'ทุกช่องทาง', d: -14, stage: 'brief' },
    { title: 'Story นับถอยหลัง 9:16', kind: 'Story', ch: 'Facebook / IG', d: -7, stage: 'brief' },
    { title: 'Recap ภาพบรรยากาศ', kind: 'Recap', ch: 'ทุกช่องทาง', d: 2, stage: 'brief' },
  ];
  return xs.filter((x): x is Omit<Asset, 'id'> => !!x);
}
export const SAMPLE_ASSETS: Asset[] = [
  { id: 's1', title: 'Story นับถอยหลัง 9:16', kind: 'Story', ch: 'Facebook / IG', d: -7, stage: 'brief' },
  { id: 's2', title: 'FAQ ค่าอบรมและการชำระเงิน', kind: 'FAQ', ch: 'ทุกช่องทาง', d: -14, stage: 'brief' },
  { id: 's3', title: 'Speaker card วิทยากร 2', kind: 'Speaker card', ch: 'LinkedIn', d: -30, stage: 'design' },
  { id: 's4', title: 'LINE rich message ปิด Early bird', kind: 'LINE', ch: 'LINE OA', d: -21, stage: 'review', note: '1040x1040' },
  { id: 's5', title: 'อีเมลปิด Early bird', kind: 'อีเมล', ch: 'อีเมล', d: -21, stage: 'sched', note: 'ตั้งส่ง 09:00' },
  { id: 's6', title: 'Infographic เปิดตัว 4:5', kind: 'Infographic', ch: 'Facebook / IG', d: -45, stage: 'posted', note: 'reach 18,240' },
  { id: 's7', title: 'แนะนำวิทยากร 1', kind: 'Speaker card', ch: 'LinkedIn', d: -35, stage: 'posted' },
];

export interface Campaign { name: string; channel: string; span: string; budget: number; spent: number; clicks: number; reg: number; paid: number; state: 'doing' | 'done' }
export const SAMPLE_CAMPAIGNS: Campaign[] = [
  { name: 'Lead form · ผู้จัดการโรงงาน', channel: 'Facebook / IG', span: 'T-35 ถึง T-8', budget: 12000, spent: 9800, clicks: 1140, reg: 18, paid: 13, state: 'doing' },
  { name: 'กลุ่ม ESG และความยั่งยืน', channel: 'LinkedIn', span: 'T-30 ถึง T-7', budget: 8000, spent: 5820, clicks: 210, reg: 7, paid: 6, state: 'doing' },
  { name: 'Broadcast ฐานเพื่อน', channel: 'LINE OA', span: '4 ครั้ง', budget: 1280, spent: 1280, clicks: 390, reg: 11, paid: 8, state: 'done' },
  { name: 'ลูกค้า CFO ใกล้หมดอายุ', channel: 'อีเมลและฝ่ายขาย', span: 'T-44', budget: 0, spent: 0, clicks: 212, reg: 7, paid: 4, state: 'done' },
  { name: 'รายชื่อสมาชิก', channel: 'สภาอุตฯ และสมาคม', span: 'T-55', budget: 0, spent: 0, clicks: 96, reg: 6, paid: 5, state: 'done' },
];
/** Cost per paid seat: what was spent over the seats it brought that were paid ('' with nothing spent or none paid). */
export const perSeat = (c: Pick<Campaign, 'spent' | 'paid'>) => (c.spent > 0 && c.paid > 0 ? Math.round(c.spent / c.paid) : null);

export interface Lead { company: string; from: string; want: string; when: string; budget: string; gcc: string; state: 'sent' | 'new' | 'quote' | 'won' }
export const LEAD_TH: Record<Lead['state'], string> = { new: 'รอส่งต่อ', sent: 'ส่งต่อแล้ว', quote: 'ส่งใบเสนอราคา', won: 'ได้งาน' };
export const SAMPLE_LEADS: Lead[] = [
  { company: 'บริษัท ตัวอย่างอาหาร จำกัด (มหาชน)', from: 'CFO พื้นฐาน รุ่น 4', want: 'ทวนสอบ CFO', when: 'ไตรมาส 1', budget: 'มีแล้ว', gcc: 'GCC-000088', state: 'won' },
  { company: 'บริษัท ตัวอย่างพลาสติก จำกัด', from: 'CFO พื้นฐาน รุ่น 4', want: 'ที่ปรึกษาจัดทำ CFO', when: 'ภายใน 6 เดือน', budget: 'กำลังของบ', gcc: 'GCC-000412', state: 'quote' },
  { company: 'บริษัท ตัวอย่างบรรจุภัณฑ์ จำกัด', from: 'CFO พื้นฐาน รุ่น 4', want: 'ที่ปรึกษาและทวนสอบ', when: 'ไตรมาส 2', budget: 'มีแล้ว', gcc: 'GCC-000233', state: 'new' },
  { company: 'บริษัท ตัวอย่างเคมีภัณฑ์ จำกัด', from: 'CFO พื้นฐาน รุ่น 4', want: 'ที่ปรึกษาจัดทำ CFO', when: 'ยังไม่แน่นอน', budget: '—', gcc: '', state: 'new' },
  { company: 'บริษัท ตัวอย่างเหล็ก จำกัด', from: 'CFO พื้นฐาน รุ่น 4', want: 'ทวนสอบ CFO ปีที่ 2', when: 'ไตรมาส 1', budget: 'มีแล้ว', gcc: 'GCC-000517', state: 'new' },
  { company: 'บริษัท ตัวอย่างสิ่งทอ จำกัด', from: 'CFO สำหรับผู้บริหาร', want: 'ทวนสอบ CFO ปีที่ 2', when: 'ไตรมาส 2', budget: 'มีแล้ว', gcc: 'GCC-000671', state: 'sent' },
];

/** From seeing the course to a consulting deal, the finished runs of the year (samples). */
export const SAMPLE_FUNNEL: [string, number][] = [['เข้าหน้าสมัคร', 8420], ['สมัคร', 231], ['ชำระเงิน', 206], ['เข้าอบรม', 194], ['ได้ใบประกาศ', 183], ['สนใจที่ปรึกษาหรือทวนสอบ', 23], ['ปิดดีลได้', 4]];
export const SAMPLE_SOURCES: [string, number][] = [['Facebook / IG แอด', 24], ['LINE OA', 17], ['ฝ่ายขายชวน', 11], ['LinkedIn', 8], ['สภาอุตฯ และสมาคม', 6], ['ศิษย์เก่าแนะนำ', 3]];
