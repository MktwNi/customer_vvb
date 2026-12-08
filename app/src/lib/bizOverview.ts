/**
 * ภาพรวมธุรกิจ (owner, Dec 2569: "อยากให้มีสรุปอีกหน้าว่าตอนนี้มีเคสเท่าไหร่ ประเภทไหนบ้าง ... ให้ผู้บริหารเห็นภาพทั้งหมด
 * ต้องเอามาจากที่ปรึกษาด้วย แล้วก็อบรม"): every job of the year in one picture, by line of business and service, by
 * where it stands (เสนอขาย, กำลังทำ, เสร็จแล้ว) and its money, read from the Sales Tracker, งานที่ปรึกษา and คอร์สอบรม.
 * Pure: the records in, the figures out, nothing written.
 *
 * Where a job comes from, each counted once:
 * - Sales Tracker: the year's customers (a joint quotation's header is not one). Its line and row are its first
 *   service (jobServices). Lost jobs (ผลการขาย NO, or closed without YES) are not in the three states: `lost` counts them.
 * - งานที่ปรึกษา: a project is the work of a consulting job once won. A won job of the tracker that a project was made
 *   from (ProjRec.deal) is that project: the project says where it stands, the job keeps its money. A project made
 *   without a job counts on its own, its money its budget (Forecast) and what was paid (Actual).
 * - คอร์สอบรม: a run of a course is one job in the year it starts. Before its first day it is เปิดรับสมัคร (เสนอขาย),
 *   then กำลังทำ until its last day, then เสร็จแล้ว; a cancelled run is left out. Its Forecast is what its registrations
 *   come to (not the waitlist, not cancelled), its Actual what was paid.
 */
import { beYear, customersOf, dealResult, dealSteps, filterDeals, jobServices, jointRole, moneySum, overdueDays, svcKey, withActIndex, type Deal, type SalesState } from './sales';
import { teamSteps } from './steps';
import { projectView, ownerOf, templateOf, type Project } from './consult';
import { courseTitle, RUN_TH, type Run } from './event';

export type BizLineKey = 'verify' | 'consult' | 'train' | 'other';
export type BizState = 'sell' | 'doing' | 'done';
export interface BizLineDef { key: BizLineKey; name: string; unit: string }
export const BIZ_LINES: BizLineDef[] = [
  { key: 'verify', name: 'งานทวนสอบ (VVB)', unit: 'เคส' },
  { key: 'consult', name: 'งานที่ปรึกษา', unit: 'งาน' },
  { key: 'train', name: 'คอร์สอบรม', unit: 'งาน' },
  { key: 'other', name: 'บริการอื่น', unit: 'งาน' },
];
/** The consulting services of the tracker's list (svcKey); a VVB- service is verification. */
const CONSULT_SVC = new Set(['cf', 'cfo', 'cfp', 'less', 't-ver', 'cc', 'program development']);
const TRAIN_SVC = new Set(['course training', 'cf-event']);
/** The line a service is sold under: VVB… is งานทวนสอบ, a course or an event คอร์สอบรม, the consulting list งานที่ปรึกษา,
 *  anything else (GCT, a service the team added, none) บริการอื่น. */
export function lineOf(service: string): BizLineKey {
  const k = svcKey(service);
  if (k.startsWith('vvb')) return 'verify';
  if (TRAIN_SVC.has(k) || k.includes('course') || k.includes('event') || k.includes('อบรม')) return 'train';
  if (CONSULT_SVC.has(k)) return 'consult';
  return 'other';
}
/** ลูกค้าตามบริการ on the Sales Tracker's Dashboard, grouped by line (owner's team, Dec 2569: "จัดกลุ่มให้แยกหมวด
 *  ที่ปรึกษากับทวนสอบ"): each line its customers (a customer once, however many of the line's services it lists) and
 *  its services with how many customers list each, most first. A joint quotation's header is not a customer. Lines in
 *  BIZ_LINES order, the same as ภาพรวมธุรกิจ; a line no customer lists is left out. */
export interface SvcGroup { key: BizLineKey; name: string; n: number; rows: [string, number][] }
export function servicesByLine(S: SalesState, deals: Deal[]): SvcGroup[] {
  const svc = new Map<string, number>();
  const cust = new Map<BizLineKey, number>();
  for (const d of deals) {
    if (jointRole(S, d) === 'header') continue;
    const seen = new Set<BizLineKey>();
    for (const x of jobServices(S, d)) {
      if (!x.trim()) continue;
      svc.set(x, (svc.get(x) || 0) + 1);
      seen.add(lineOf(x));
    }
    seen.forEach((k) => cust.set(k, (cust.get(k) || 0) + 1));
  }
  return BIZ_LINES.filter((l) => cust.get(l.key)).map((l) => ({
    key: l.key,
    name: l.name,
    n: cust.get(l.key)!,
    rows: [...svc].filter(([x]) => lineOf(x) === l.key).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'th')),
  }));
}

/** A row with no service is shown as this. */
export const NO_SERVICE = 'ไม่ระบุบริการ';

/** `sellFc`: the Forecast of the jobs still being sold; `wonFc`: of the jobs won (กำลังทำ and เสร็จแล้ว). */
export interface BizCount { sell: number; doing: number; done: number; fc: number; ac: number; sellFc: number; wonFc: number }
export interface BizRow extends BizCount { name: string }
export interface BizLine extends BizLineDef, BizCount { rows: BizRow[] }
/** A job under way (or a run taking registrations), as the list shows it. */
export interface BizActive {
  key: string; line: BizLineKey; name: string; sub: string;
  /** where it stands now, in words */
  step: string;
  /** 0 to 1 */
  pct: number;
  /** the date it is due ('' none) */
  due: string;
  late: boolean;
  /** what a late one says: "เลยกำหนด" (a plan's date passed), "ค้างติดตาม" (a sold job not followed up in time) */
  lateWord: string;
  who: string;
  open: { kind: 'deal'; id: string } | { kind: 'project'; id: string } | { kind: 'run'; id: string };
}
export interface BizStage { label: string; n: number; fc: number; ac: number; pay: boolean }
export interface BizOverview {
  year: string;
  lines: BizLine[];
  total: BizCount;
  lost: number;
  late: number;
  stages: BizStage[];
  active: BizActive[];
}

/** What the overview reads; `projects` and `runs` are empty for an account that may not see them. */
export interface BizSrc {
  sales: SalesState;
  projects: { p: Project; deal: string }[];
  runs: Run[];
}

const zero = (): BizCount => ({ sell: 0, doing: 0, done: 0, fc: 0, ac: 0, sellFc: 0, wonFc: 0 });
const add = (a: BizCount, s: BizState, fc: number, ac: number) => {
  a[s]++; a.fc += fc; a.ac += ac;
  if (s === 'sell') a.sellFc += fc;
  else a.wonFc += fc;
};
const plus = (a: BizCount, b: BizCount): BizCount => ({
  sell: a.sell + b.sell, doing: a.doing + b.doing, done: a.done + b.done, fc: a.fc + b.fc, ac: a.ac + b.ac, sellFc: a.sellFc + b.sellFc, wonFc: a.wonFc + b.wonFc,
});
/** The jobs under way a line's card lists; the rest are counted under them. */
export const ACTIVE_MAX = 3;

export function bizOverview(src: BizSrc, today: string, year = beYear(today)): BizOverview {
  const S = src.sales;
  return withActIndex(S, () => build(src, S, today, year));
}

function build(src: BizSrc, S: SalesState, today: string, year: string): BizOverview {
  const rows = new Map<string, BizRow & { line: BizLineKey }>();
  const rowOf = (line: BizLineKey, name: string) => {
    const k = line + '|' + name;
    let r = rows.get(k);
    if (!r) rows.set(k, (r = { line, name, ...zero() }));
    return r;
  };
  const active: BizActive[] = [];
  let lost = 0;

  // ---- the tracker's jobs of the year
  const pop = customersOf(S, filterDeals(S, { year }, today));
  const byDeal = new Map(src.projects.filter((x) => x.deal).map((x) => [x.deal, x.p]));
  const steps = teamSteps(S.cfg);
  const stages: BizStage[] = steps.map((x) => ({ label: x.kind === 'close' ? 'ได้งาน รอชำระ' : x.th, n: 0, fc: 0, ac: 0, pay: x.kind === 'pay' }));
  const stageIx = (kind: string) => steps.findIndex((x) => x.kind === kind);
  const usedProjects = new Set<string>();
  for (const d of pop) {
    const svc = jobServices(S, d)[0] || '';
    const line = lineOf(svc);
    const name = svc.trim() || NO_SERVICE;
    const r = dealResult(S, d);
    // a job's money: its own, or its part of a joint quotation (moneySum reads a member as its part)
    const m = moneySum(S, [d]);
    const won = r === 'YES';
    if (r === 'NO' || (d.jobStatus === 'closed' && !won)) { lost++; continue; }
    const proj = won ? byDeal.get(d.id) : undefined;
    let state: BizState = !won ? 'sell' : d.jobStatus === 'closed' ? 'done' : 'doing';
    if (proj) {
      usedProjects.add(proj.id);
      state = proj.status === 'done' ? 'done' : state === 'done' ? 'done' : 'doing';
    }
    add(rowOf(line, name), state, m.fc, m.ac);

    // where the job stands in the sales steps: the furthest step it has reached
    const t = dealSteps(S, d, today);
    let at = 0;
    t.steps.forEach((v) => {
      const i = steps.findIndex((x) => x.id === v.id || (x.kind === 'pay' && v.kind === 'pay'));
      if (i < 0) return;
      const reached = v.kind === 'pay' ? v.counted && v.state === 'done' : v.kind === 'close' ? won : v.filled;
      if (reached && i > at) at = i;
    });
    if (won && at < stageIx('close')) at = stageIx('close');
    const g = stages[at];
    if (g) { g.n++; g.fc += m.fc; g.ac += m.ac; }

    if (state === 'doing' && !proj) {
      active.push({
        key: 'd:' + d.id, line, name: d.client || '(ไม่มีชื่อ)', sub: name,
        step: t.next ? t.next.th : 'ทำครบทุกขั้น', pct: t.total ? t.done / t.total : 0,
        due: t.next?.date && t.next.date >= today ? t.next.date : '', late: overdueDays(S, d, today) != null, lateWord: 'ค้างติดตาม',
        who: d.resp, open: { kind: 'deal', id: d.id },
      });
    }
  }

  // ---- consulting projects (the ones a won job of the year was not counted for)
  for (const { p, deal } of src.projects) {
    const v = projectView(p, today);
    const fromDeal = usedProjects.has(p.id);
    if (!fromDeal) {
      // a project made from a job of another year, or of no job: on its own; a finished one only in the year it ended
      if (deal && S.deals[deal] && S.deals[deal].year !== year) continue;
      if (p.status === 'done' && beYear(v.to) !== year) continue;
      const state: BizState = p.status === 'done' ? 'done' : 'doing';
      add(rowOf('consult', templateName(p)), state, p.money.budget, p.money.paid);
    }
    if (p.status !== 'done') {
      const ph = v.phases[v.phaseNow - 1];
      const late = p.status !== 'hold' && v.late.length > 0;
      active.push({
        key: 'p:' + p.id, line: 'consult', name: p.name, sub: p.client,
        step: p.status === 'hold' ? 'พักไว้' : p.status === 'open' ? 'ยังไม่เริ่ม' : ph ? `${ph.no} ${ph.short}` : 'ทำครบทุกขั้น',
        pct: v.progress, due: late ? v.late[0].end : v.next[0]?.end || v.to, late, lateWord: 'เลยกำหนด',
        who: ownerOf(p.owner).name, open: { kind: 'project', id: p.id },
      });
    }
  }

  // ---- training runs of the year
  for (const run of src.runs) {
    if (run.status === 'cancel' || beYear(run.start) !== year) continue;
    const state: BizState = run.status === 'done' || run.end < today ? 'done' : run.start <= today ? 'doing' : 'sell';
    add(rowOf('train', courseTitle(run.course)), state, run.revenue + run.due, run.revenue);
    if (state !== 'done') {
      active.push({
        key: 'r:' + run.id, line: 'train', name: run.name || `${courseTitle(run.course)} รุ่น ${run.no}`,
        sub: `สมัคร ${run.reg} จาก ${run.seats} ที่นั่ง`,
        step: state === 'doing' ? 'กำลังอบรม' : RUN_TH[run.status], pct: run.seats ? Math.min(1, run.reg / run.seats) : 0,
        due: run.start, late: false, lateWord: '', who: '', open: { kind: 'run', id: run.id },
      });
    }
  }

  const lines: BizLine[] = BIZ_LINES.map((def) => {
    const rs = [...rows.values()].filter((r) => r.line === def.key).map(({ line: _l, ...r }) => r);
    rs.sort((a, b) => b.sell + b.doing + b.done - (a.sell + a.doing + a.done) || a.name.localeCompare(b.name, 'th'));
    const c = rs.reduce(plus, zero());
    return { ...def, ...c, rows: rs };
  }).filter((l) => l.rows.length > 0 || l.key !== 'other');
  const total = lines.reduce<BizCount>(plus, zero());

  active.sort((a, b) => Number(b.late) - Number(a.late) || (a.due || '9999').localeCompare(b.due || '9999') || a.name.localeCompare(b.name, 'th'));
  return { year, lines, total, lost, late: active.filter((a) => a.late).length, stages, active };
}

/** A project's row: the template it was made from ("CFO", "CFP" …), as a service is named. */
function templateName(p: Project): string {
  const t = templateOf(p.tpl);
  return t.code || t.title || NO_SERVICE;
}
