/**
 * ภาพรวมธุรกิจ (owner, Dec 2569: "อยากให้มีสรุปอีกหน้าว่าตอนนี้มีเคสเท่าไหร่ ประเภทไหนบ้าง ... ให้ผู้บริหารเห็นภาพทั้งหมด
 * ต้องเอามาจากที่ปรึกษาด้วย แล้วก็อบรม"; then, with the Sales Tracker's Dashboard beside it saying other figures: "อยากให้มีแค่
 * หน้าเดียว"): every job of the year in one picture, by line of business and service, by where it stands (เสนอขาย, กำลังทำ,
 * เสร็จแล้ว, Waiting, ไม่ได้งาน) and its money, read from the Sales Tracker, งานที่ปรึกษา and คอร์สอบรม. Pure: the records in, the
 * figures out, nothing written.
 *
 * One way of counting for the whole page: each job once, with its own money, in one pass, so the lines, the sales steps,
 * the people and the totals add up to the same figures.
 * - Sales Tracker: the year's customers (a joint quotation's payer is not one: its companies are, each with its part of the
 *   quotation's money, so the quotation counts once). A company without a result of its own has its payer's, as closing the
 *   quotation records it (lib/joint jointFill). A job's line and row are its first service (jobServices). Lost: ผลการขาย NO,
 *   or closed without YES. Waiting: put there by hand (lib/custStatus). The Forecast of both is kept apart (`lostFc`,
 *   `waitFc`), in no other sum, as the tracker's own Forecast รวม counts (lib/sales statusSums, countedFc).
 * - งานที่ปรึกษา: a project is the work of a consulting job once won. The job of the tracker it was made from
 *   (ProjRec.deal; a joint quotation's payer: its companies) is the one counted, never the project beside it: while won,
 *   the project says where it stands and the job keeps its money; no longer won, it is what the tracker says. A project
 *   made without a job counts on its own, its money its budget (Forecast) and what was paid (Actual), in the year it
 *   ended or, while it is open, in this one.
 * - คอร์สอบรม: a run of a course is one job in the year it starts. Before its first day it is เปิดรับสมัคร (เสนอขาย),
 *   then กำลังทำ until its last day, then เสร็จแล้ว; a cancelled run is left out. Its Forecast is what its registrations
 *   come to (not the waitlist, not cancelled), its Actual what was paid.
 * With a filter besides the year only the tracker's jobs that pass are counted: a project without a job and a training run
 * have no ผู้รับผิดชอบ, SOURCE or dates of the tracker to be filtered by.
 */
import {
  beYear, callDue, custStatus, DEAL_STAGE, dealResult, dealSteps, filterDeals, jobServices, jointOf, jointRole, lastContact, moneySum, NONE, normSalesFilter, payerDeal, stepOf, svcKey, withActIndex,
  type CallDue, type Deal, type SalesFilterIn, type SalesState,
} from './sales';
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
/** A row with no service is shown as this. */
export const NO_SERVICE = 'ไม่ระบุบริการ';

/** Jobs by where they stand, and their money: `fc` the Forecast that counts (`sellFc` still being sold + `wonFc` won),
 *  `waitFc` and `lostFc` of the ones that stand apart, Waiting and lost, `ac` what came in. */
export interface BizCount { sell: number; doing: number; done: number; wait: number; lost: number; fc: number; ac: number; sellFc: number; wonFc: number; waitFc: number; lostFc: number }
/** Every job of a count, those that stand apart too. */
export const allJobs = (c: BizCount) => c.sell + c.doing + c.done + c.wait + c.lost;
export interface BizRow extends BizCount { name: string }
export interface BizLine extends BizLineDef, BizCount { rows: BizRow[] }
/** A job under way (or a run taking registrations), as the list shows it; a joint quotation is one line. */
export interface BizActive {
  key: string; line: BizLineKey; name: string; sub: string;
  /** how many jobs the line is (a joint quotation: its companies) */
  jobs: number;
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
/** The tracker's jobs of one person, SOURCE or REFERRAL: how many, won, lost (NO), the Forecast that counts (not of those
 *  Waiting or lost) and what came in. */
export interface BizGroup { name: string; n: number; won: number; no: number; fc: number; ac: number }
/** A job won: the day of its result, and what came in (`fc`: nothing yet, so its Forecast). */
export interface BizWin { id: string; name: string; svc: string; who: string; at: string; amt: number; fc: boolean }
/** A job to follow up: its last contact, and why it is to be contacted now (sales callDue; null = in time). */
export interface BizFollow { id: string; name: string; svc: string; who: string; last: string; call: CallDue | null }
/** The sales side, from the tracker's jobs alone. */
export interface BizSales {
  /** every job counted: won, not won (NO), closed without a result, and the ones still open without one */
  jobs: number;
  won: number;
  /** ผลการขาย NO (a job closed without a result is lost, and not in here: nobody knows its result) */
  no: number;
  /** jobs to contact now (callDue): nothing recorded for more than 14 days, or Waiting and its day has come (`due` of them) */
  overdue: number; due: number;
  /** the most received first, then the largest Forecast; nobody named (ไม่ระบุ) last */
  people: BizGroup[]; referrals: BizGroup[];
  /** the most jobs first; a job counts in every SOURCE it lists */
  sources: BizGroup[];
  /** the latest WINS_MAX, newest first */
  wins: BizWin[];
  /** open jobs: the ones to contact now first, then those with no result yet, the longest without a contact first; one Waiting
   *  for a day still to come (or without one) is not among them */
  follow: BizFollow[];
}
export interface BizOverview {
  year: string;
  /** a filter besides the year is on */
  filtered: boolean;
  lines: BizLine[];
  total: BizCount;
  /** consulting projects behind their plan, and with the tracker's overdue jobs how many jobs need a hand (each once) */
  lateProjects: number; need: number;
  stages: BizStage[];
  active: BizActive[];
  sales: BizSales;
}

/** What the overview reads; `projects` and `runs` are empty for an account that may not see them. */
export interface BizSrc {
  sales: SalesState;
  projects: { p: Project; deal: string }[];
  runs: Run[];
}

const zero = (): BizCount => ({ sell: 0, doing: 0, done: 0, wait: 0, lost: 0, fc: 0, ac: 0, sellFc: 0, wonFc: 0, waitFc: 0, lostFc: 0 });
const add = (a: BizCount, s: BizState | 'wait' | 'lost', fc: number, ac: number) => {
  a[s]++; a.ac += ac;
  if (s === 'lost') { a.lostFc += fc; return; }
  if (s === 'wait') { a.waitFc += fc; return; }
  a.fc += fc;
  if (s === 'sell') a.sellFc += fc;
  else a.wonFc += fc;
};
const plus = (a: BizCount, b: BizCount): BizCount => {
  const o = zero();
  for (const k of Object.keys(o) as (keyof BizCount)[]) o[k] = a[k] + b[k];
  return o;
};
/** The jobs under way a line's card lists; the rest are counted under them. */
export const ACTIVE_MAX = 3;
/** The latest wins the page lists. */
export const WINS_MAX = 3;

/** A job's result: its own, or its payer's for a company of a joint quotation with neither YES nor NO. */
function resultOf(S: SalesState, d: Deal, payer: Deal) {
  const r = dealResult(S, d);
  if (payer === d || r === 'YES' || r === 'NO') return r;
  const h = dealResult(S, payer);
  return h === 'YES' || h === 'NO' ? h : r;
}
/** The jobs counted: the customers (sales customersOf), and a joint quotation with no company yet under its payer. */
export const jobsOf = (S: SalesState, deals: Deal[]) => deals.filter((d) => jointRole(S, d) !== 'header' || !jointOf(S, d)?.members.length);

/** The year a project made without a job is counted in: the one its last task was finished in; still open, this one, or the
 *  one it starts in when that is to come. */
function projectYear(p: Project, from: string, today: string): string {
  if (p.status !== 'done') return beYear(from > today ? from : today);
  const end = p.phases.flatMap((ph) => ph.tasks).reduce((m, t) => ((t.aEnd || t.end) > m ? t.aEnd || t.end : m), '');
  return beYear(end < today ? end : today);
}

/** `F`: the year, and the Sales Tracker's filters the page is read through. */
export function bizOverview(src: BizSrc, today: string, F: SalesFilterIn = { year: beYear(today) }): BizOverview {
  const S = src.sales;
  return withActIndex(S, () => build(src, S, today, F));
}

function build(src: BizSrc, S: SalesState, today: string, Fin: SalesFilterIn): BizOverview {
  const F = normSalesFilter(Fin), year = F.year;
  const filtered = Object.entries(F).some(([k, v]) => k !== 'year' && !!v);
  const rows = new Map<string, BizRow & { line: BizLineKey }>();
  const rowOf = (line: BizLineKey, name: string) => {
    const k = line + '|' + name;
    let r = rows.get(k);
    if (!r) rows.set(k, (r = { line, name, ...zero() }));
    return r;
  };
  const active: BizActive[] = [];

  // ---- the tracker's jobs
  const byDeal = new Map(src.projects.filter((x) => x.deal).map((x) => [x.deal, x.p]));
  const steps = teamSteps(S.cfg), closeIx = steps.findIndex((x) => x.kind === 'close'), payIx = steps.findIndex((x) => x.kind === 'pay');
  const stages: BizStage[] = steps.map((x) => ({ label: x.kind === 'close' ? 'ได้งาน รอชำระ' : x.th || x.code, n: 0, fc: 0, ac: 0, pay: x.kind === 'pay' }));
  /** how many jobs counted are each project's work */
  const worked = new Map<string, number>();
  const overdue = new Set<string>(), quotes = new Map<string, BizActive>();
  const people = new Map<string, BizGroup>(), sources = new Map<string, BizGroup>(), referrals = new Map<string, BizGroup>();
  const wins: BizWin[] = [], follow: BizFollow[] = [];
  let nJobs = 0, nWon = 0, nNo = 0, nDue = 0;
  for (const d of jobsOf(S, filterDeals(S, F, today))) {
    const svc = jobServices(S, d)[0] || '';
    const name = svc.trim() || NO_SERVICE, client = d.client || '(ไม่มีชื่อ)';
    // a company of a joint quotation has its payer's result while it has none, its part of the money, its payer's payments
    const payer = payerDeal(S, d);
    const r = resultOf(S, d, payer), won = r === 'YES', isLost = r === 'NO' || (d.jobStatus === 'closed' && !won);
    const isWait = !won && !isLost && custStatus(S, d, today) === 'wait';
    const m = moneySum(S, [d], true);
    const proj = won ? byDeal.get(d.id) || byDeal.get(payer.id) : undefined;
    if (proj) worked.set(proj.id, (worked.get(proj.id) || 0) + 1);
    // (a project is made only from a consulting job, one with no service named yet too)
    const line = proj ? 'consult' : lineOf(svc);
    const state: BizState = !won ? 'sell' : (proj ? proj.status === 'done' : d.jobStatus === 'closed') ? 'done' : 'doing';
    add(rowOf(line, name), isLost ? 'lost' : isWait ? 'wait' : state, m.fc, m.ac);

    nJobs++;
    if (won) nWon++;
    if (r === 'NO') nNo++;
    const group = (g: Map<string, BizGroup>, k: string) => {
      const x = g.get(k) || g.set(k, { name: k, n: 0, won: 0, no: 0, fc: 0, ac: 0 }).get(k)!;
      x.n++; x.ac += m.ac;
      if (won) x.won++;
      if (r === 'NO') x.no++;
      if (!isLost && !isWait) x.fc += m.fc;
    };
    group(people, d.resp || NONE);
    group(referrals, d.referral || NONE);
    d.source.forEach((x) => group(sources, x));
    const call = callDue(S, d, today);
    if (call) overdue.add(d.id);
    if (call?.why === 'day') nDue++;
    const job = { id: d.id, name: client, svc: name, who: d.resp };
    if (won) wins.push({ ...job, at: stepOf(S, d.id, DEAL_STAGE).d || stepOf(S, payer.id, DEAL_STAGE).d || d.closedDate || '', amt: m.ac || m.fc, fc: !m.ac });
    if (d.jobStatus === 'open' && ((!won && r !== 'NO' && !isWait) || call)) follow.push({ ...job, last: lastContact(S, d, today) || '', call });
    if (isLost || isWait) continue;

    // where the job stands in the sales steps: the furthest one it reached, ชำระเงิน once any money came in (an installment
    // received, its payer's for a company of a joint quotation, or an Actual typed without one)
    const t = dealSteps(S, d, today), pt = payer === d ? t : dealSteps(S, payer, today);
    let at = won ? Math.max(0, closeIx) : 0;
    t.steps.forEach((v) => {
      const i = steps.findIndex((x) => x.id === v.id);
      if (v.kind !== 'pay' && v.kind !== 'close' && v.filled && i > at) at = i;
    });
    if (payIx > at && (m.ac > 0 || pt.steps.some((v) => v.kind === 'pay' && v.counted && v.state === 'done'))) at = payIx;
    const g = stages[at];
    if (g) { g.n++; g.fc += m.fc; g.ac += m.ac; }

    if (state !== 'doing' || proj) continue;
    // a joint quotation under way is one line, whatever number of its companies it holds
    const q = quotes.get(payer.id);
    if (q) { q.jobs++; continue; }
    const a: BizActive = {
      key: 'd:' + payer.id, line, name: payer.client || '(ไม่มีชื่อ)', sub: name, jobs: 1,
      step: pt.next ? pt.next.th || pt.next.code : 'ทำครบทุกขั้น', pct: pt.total ? pt.done / pt.total : 0,
      due: pt.next?.date && pt.next.date >= today ? pt.next.date : '', late: !!call, lateWord: 'ค้างติดตาม',
      who: payer.resp, open: { kind: 'deal', id: payer.id },
    };
    quotes.set(payer.id, a);
    active.push(a);
  }

  // ---- consulting projects: the work of the won jobs above, and the ones made without a job
  let lateProjects = 0;
  let need = overdue.size;
  for (const { p, deal } of src.projects) {
    const jobs = worked.get(p.id) || 0;
    // (made from a job not counted as won above: of another year, left out by the filter, or no longer won)
    if (!jobs && (filtered || S.deals[deal])) continue;
    const v = projectView(p, today);
    if (!jobs) {
      if (projectYear(p, v.from, today) !== year) continue;
      add(rowOf('consult', templateName(p)), p.status === 'done' ? 'done' : 'doing', p.money.budget, p.money.paid);
    }
    if (p.status !== 'done') {
      const ph = v.phases[v.phaseNow - 1];
      const late = p.status !== 'hold' && v.late.length > 0;
      if (late) {
        lateProjects++;
        if (!overdue.has(deal)) need++;
      }
      active.push({
        key: 'p:' + p.id, line: 'consult', name: p.name, sub: p.client, jobs: jobs || 1,
        step: p.status === 'hold' ? 'พักไว้' : p.status === 'open' ? 'ยังไม่เริ่ม' : ph ? `${ph.no} ${ph.short}` : 'ทำครบทุกขั้น',
        pct: v.progress, due: late ? v.late[0].end : v.next[0]?.end || v.to, late, lateWord: 'เลยกำหนด',
        who: ownerOf(p.owner).name, open: { kind: 'project', id: p.id },
      });
    }
  }

  // ---- training runs of the year
  for (const run of filtered ? [] : src.runs) {
    if (run.status === 'cancel' || beYear(run.start) !== year) continue;
    const state: BizState = run.status === 'done' || run.end < today ? 'done' : run.start <= today ? 'doing' : 'sell';
    add(rowOf('train', courseTitle(run.course)), state, run.revenue + run.due, run.revenue);
    if (state !== 'done') {
      active.push({
        key: 'r:' + run.id, line: 'train', name: run.name || `${courseTitle(run.course)} รุ่น ${run.no}`,
        sub: `สมัคร ${run.reg} จาก ${run.seats} ที่นั่ง`, jobs: 1,
        step: state === 'doing' ? 'กำลังอบรม' : RUN_TH[run.status], pct: run.seats ? Math.min(1, run.reg / run.seats) : 0,
        due: run.start, late: false, lateWord: '', who: '', open: { kind: 'run', id: run.id },
      });
    }
  }

  const lines: BizLine[] = BIZ_LINES.map((def) => {
    const rs = [...rows.values()].filter((r) => r.line === def.key).map(({ line: _l, ...r }) => r);
    rs.sort((a, b) => allJobs(b) - allJobs(a) || a.name.localeCompare(b.name, 'th'));
    const c = rs.reduce(plus, zero());
    return { ...def, ...c, rows: rs };
  }).filter((l) => l.rows.length > 0 || l.key !== 'other');
  const total = lines.reduce<BizCount>(plus, zero());

  active.sort((a, b) => Number(b.late) - Number(a.late) || (a.due || '9999').localeCompare(b.due || '9999') || a.name.localeCompare(b.name, 'th'));
  const byMoney = (g: Map<string, BizGroup>) => [...g.values()].sort((a, b) => Number(a.name === NONE) - Number(b.name === NONE) || b.ac - a.ac || b.fc - a.fc || b.n - a.n || a.name.localeCompare(b.name, 'th'));
  return {
    year, filtered, lines, total, lateProjects, need, stages, active,
    sales: {
      jobs: nJobs, won: nWon, no: nNo, overdue: overdue.size, due: nDue, people: byMoney(people), referrals: byMoney(referrals),
      sources: [...sources.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'th')),
      wins: wins.sort((a, b) => b.at.localeCompare(a.at)).slice(0, WINS_MAX),
      follow: follow.sort((a, b) => (b.call?.n ?? -1) - (a.call?.n ?? -1) || (a.last || '0').localeCompare(b.last || '0')),
    },
  };
}

/** A project's row: the template it was made from ("CFO", "CFP" …), as a service is named. */
function templateName(p: Project): string {
  const t = templateOf(p.tpl);
  return t.code || t.title || NO_SERVICE;
}
