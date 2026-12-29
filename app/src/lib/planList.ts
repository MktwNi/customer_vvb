/**
 * แผนติดต่อ's "รายชื่อที่ต้องติดต่อ" (tabs/Plan.tsx): the team's real work, never a registry list. Its rows are
 * the companies the team follows (crm.watch, "ติดตาม") and the open Sales Tracker jobs of the tracker's year
 * (not closed, not lost, not won-and-paid; a joint quotation's header is not a customer, its member companies
 * are; and of any year one Waiting whose day has come), one row per company: a company followed and in the tracker, or with two jobs, is one row. A job whose
 * client is not linked to a company in the register (deal.gid null, or a company no longer there) is a row of
 * its own, one per client name; an appointment needs a company id, so it is opened in the tracker instead.
 * Pure functions over the engine's state, so they are unit-tested. No DOM.
 */
import { addDays, fmtN } from './format';
import { norm } from './core';
import { OVERDUE_DAYS, dealResult, jointRole, noWaitDay, overdueDays, payDone, waitOf, withActIndex, type Deal, type SalesState } from './sales';
import { nextStepView, waitDay, type NextStepView } from './salesUi';
import { ST_WORD } from './custStatus';
import type { StageKey, Task } from './types';
import { svcText } from './jobs';
import { isOwner, ownersFrom, ownersOf, peopleNames } from './owners';

/** Where the list comes from: ทั้งหมดที่ต้องติดต่อ (both), ที่ติดตาม, Sales Tracker (งานที่ยังเปิดอยู่). */
export type PlanSrc = 'all' | 'watch' | 'sales';
/** ui.plFeed → the list's source. The list used to be a registry feed ('cfoSoon', 'giSoon', …): such a value,
 *  anything unknown or nothing is the default (both); 'watch' was the followed feed and still is. */
export function planSrc(v: unknown): PlanSrc {
  return v === 'watch' || v === 'sales' ? v : 'all';
}

/** One open tracker job on a row: its next step as the tracker's table words it ("ถัดไป FOLLOW ติดตามผล"),
 *  the date it is about ('' none: a step not planned yet), and whether that date has passed (the step's
 *  installment is late, or nobody has contacted the client for more than OVERDUE_DAYS: `idle` days).
 *  A customer Waiting goes by the day it is to be contacted again: `ahead` the day is still to come (its plan), `due` it
 *  has come and nobody has called since; `tag` what the row's tag then says in place of the next step ('' for any other). */
export interface PlanJob { deal: Deal; next: NextStepView; when: string; late: boolean; idle: number | null; ahead: boolean; due: boolean; tag: string }
/** A row: the company (null = a client not linked to the register), its name and phone (the job's when the
 *  register has none), who is responsible (the company's ผู้รับผิดชอบ, else everyone on its jobs: `others` after the
 *  most urgent job's ผู้ดูแลหลัก), its sales status (null
 *  for a client not linked: the status is a company's, so a สถานะการขาย filter never lists it), where it comes
 *  from (followed, its jobs most urgent first), its first open appointment, and the date to act on (the
 *  appointment's or the jobs', the earliest) with whether it has passed. `idle`: days since a job's client
 *  was last contacted when that is too long and no appointment ahead takes care of it (null else); `due`: the day of one
 *  Waiting has come, and no appointment ahead takes care of it. */
export interface PlanRow<C extends PlanCo = PlanCo> {
  key: string;
  c: C | null;
  name: string;
  phone: string;
  owner: string;
  others?: string[];
  stage: StageKey | null;
  watch: boolean;
  jobs: PlanJob[];
  task: Task | null;
  when: string;
  late: boolean;
  idle: number | null;
  due: boolean;
}
/** What the list reads of a company. */
export interface PlanCo { id: number; name: string; phone: string }
export interface PlanIn<C extends PlanCo = PlanCo> {
  /** a company by any of its ids (a merged id resolves to the company it is part of) */
  company: (id: number) => C | undefined;
  /** the ids followed (crm.watch) */
  watch: readonly number[];
  /** every appointment (done ones are skipped) */
  tasks: readonly Task[];
  /** crm.owners / crm.stages, by company id */
  owners: Readonly<Record<string, string>>;
  stages: Readonly<Record<string, StageKey>>;
  /** the Sales Tracker; null for an account that does not see it */
  sales: SalesState | null;
  /** the tracker's year (B.E.) */
  year: string;
  today: string;
  /** a job's contact phone (its linked person's, else typed in it); default: what was typed in the deal */
  phoneOf?: (d: Deal) => string;
}

/** A tracker job still to be worked on, of `year`: open, not lost, not won and fully paid (it needs closing,
 *  not a call, as overdueDays says), and not a joint quotation's header (its members are the customers). */
export function openJob(s: SalesState, d: Deal, year: string, today: string): boolean {
  return d.year === year && d.jobStatus !== 'closed' && dealResult(s, d) !== 'NO' && jointRole(s, d) !== 'header' && !payDone(s, d, today);
}

/** One Waiting whose day has come, of any year: the day is often in the next one, after the tracker has moved to it. */
const waitDue = (s: SalesState, d: Deal, today: string) => d.jobStatus !== 'closed' && jointRole(s, d) !== 'header' && waitOf(s, d, today)?.state === 'due';

function jobOf(s: SalesState, d: Deal, today: string): PlanJob {
  const next = nextStepView(s, d, today), w = waitOf(s, d, today), booked = next.kind === 'planned' ? next.date : '';
  // (a call booked ahead says when, whatever the status)
  const tag = w && !booked ? `${ST_WORD.wait} ${w.state === 'ahead' || w.state === 'due' ? 'ติดต่อใหม่ ' + waitDay(w.day, today) : noWaitDay(w)}` : '';
  if (w && w.state !== 'used') {
    const due = w.state === 'due' && !booked, day = w.state === 'due' && booked ? '' : w.day;
    return { deal: d, next, when: [booked, day].filter(Boolean).sort()[0] || '', late: due && w.day < today, idle: null, ahead: w.state === 'ahead', due, tag };
  }
  // a step planned ahead is in hand, however long ago the last contact was (as the tracker's table says it)
  const idle = next.kind === 'overdue' ? overdueDays(s, d, today) : null;
  let when = '';
  if (next.kind === 'planned') when = next.date;
  else if (next.kind === 'pay' && next.line?.due) when = next.line.due;
  // not contacted for too long: the step was due OVERDUE_DAYS after the last contact
  else if (idle != null) when = addDays(today, OVERDUE_DAYS - idle);
  const late = idle != null || next.tone === 'late' || (!!when && when < today);
  return { deal: d, next, when, late, idle, ahead: false, due: false, tag };
}
/** Most urgent first: late, then by date, then the rest in the tracker's row order. */
const byUrgency = (a: PlanJob, b: PlanJob) =>
  +b.late - +a.late || (a.when ? (b.when ? a.when.localeCompare(b.when) : -1) : b.when ? 1 : 0) || a.deal.order - b.deal.order || a.deal.id.localeCompare(b.deal.id);

/** Every row, in the list's order: what needs action first (a late appointment or job, the oldest first), then
 *  what is dated (an appointment, a step planned in the tracker, an installment's due date: the soonest first),
 *  then what has no date at all (jobs before companies only followed, by name). */
export function planRows<C extends PlanCo>(x: PlanIn<C>): PlanRow<C>[] {
  const rows = new Map<string, PlanRow<C>>();
  const row = (key: string, c: C | null, name: string): PlanRow<C> => {
    let r = rows.get(key);
    if (!r) {
      r = { key, c, name, phone: c?.phone || '', owner: c ? x.owners[c.id] || '' : '', stage: c ? x.stages[c.id] || 'none' : null, watch: false, jobs: [], task: null, when: '', late: false, idle: null, due: false };
      rows.set(key, r);
    }
    return r;
  };
  for (const id of x.watch) {
    const c = x.company(id);
    if (c) row('c' + c.id, c, c.name).watch = true;
  }
  const S = x.sales;
  if (S)
    withActIndex(S, () => {
      for (const d of Object.values(S.deals)) {
        if (!openJob(S, d, x.year, x.today) && !waitDue(S, d, x.today)) continue;
        const c = d.gid != null ? x.company(d.gid) : undefined;
        const k = norm(d.client);
        const r = c ? row('c' + c.id, c, c.name) : row(k ? 'n' + k : 'd' + d.id, null, d.client.trim() || 'ไม่มีชื่อลูกค้า');
        r.jobs.push(jobOf(S, d, x.today));
      }
    });
  // the first open appointment of each company (any of its ids)
  const first = new Map<number, Task>();
  for (const t of x.tasks) {
    if (t.done) continue;
    const c = x.company(t.gid);
    if (!c) continue;
    const f = first.get(c.id);
    if (!f || t.date < f.date || (t.date === f.date && (t.time || '') < (f.time || ''))) first.set(c.id, t);
  }
  const out = [...rows.values()];
  for (const r of out) {
    r.jobs.sort(byUrgency);
    if (!r.phone) r.phone = r.jobs.map((y) => (x.phoneOf ? x.phoneOf(y.deal) : y.deal.phone)).find(Boolean) || '';
    if (!r.owner) {
      // everyone on its jobs, the most urgent one's ผู้ดูแลหลัก in the owner's place
      const { resp, co } = ownersFrom('', r.jobs.flatMap((y) => ownersOf(y.deal)));
      r.owner = resp;
      if (co.length) r.others = co;
    }
    r.task = r.c ? first.get(r.c.id) || null : null;
    const taskLate = !!r.task && r.task.date < x.today;
    // an appointment ahead is the contact a job not contacted for long, or Waiting for a day that has come, needs: in
    // hand, not late (a late installment or a planned step that passed stays late)
    const ahead = !!r.task && !taskLate;
    const open = r.jobs.filter((y) => !(ahead && (y.idle != null || y.due))), lateJobs = open.filter((y) => y.late);
    r.late = taskLate || lateJobs.length > 0;
    r.idle = ahead ? null : r.jobs.find((y) => y.idle != null)?.idle ?? null;
    r.due = open.some((y) => y.due);
    // a late row is dated by what is late (the oldest first); any other by its soonest date
    const dated = r.late ? [taskLate ? r.task!.date : '', ...lateJobs.map((y) => y.when)] : [r.task?.date || '', ...open.map((y) => y.when)];
    r.when = dated.filter(Boolean).sort()[0] || '';
  }
  const group = (r: PlanRow<C>) => (r.late ? 0 : r.when ? 1 : 2);
  return out.sort(
    (a, b) =>
      group(a) - group(b) ||
      (a.when && b.when ? a.when.localeCompare(b.when) : a.when ? -1 : b.when ? 1 : 0) ||
      +!a.jobs.length - +!b.jobs.length ||
      a.name.localeCompare(b.name, 'th') ||
      a.key.localeCompare(b.key),
  );
}

/** Why a row is to be acted on now, in words, the most pressing first: the row shows that one, its tooltip all of them. */
export const rowWarns = (r: Pick<PlanRow, 'task' | 'idle' | 'due'>, today: string): string[] =>
  [r.task && r.task.date < today ? 'นัดเกินกำหนด' : '', r.idle != null ? `ไม่ได้ติดต่อ ${fmtN(r.idle)} วัน` : '', r.due ? 'ถึงวันติดต่อ' : ''].filter(Boolean);

/** The rows of one source. */
export const rowsOf = <R extends Pick<PlanRow, 'watch' | 'jobs'>>(rows: readonly R[], src: PlanSrc): R[] =>
  src === 'watch' ? rows.filter((r) => r.watch) : src === 'sales' ? rows.filter((r) => r.jobs.length > 0) : rows.slice();
/** How many rows each source has (the picker's counts). */
export function srcCounts(rows: readonly Pick<PlanRow, 'watch' | 'jobs'>[]): Record<PlanSrc, number> {
  return { all: rows.length, watch: rows.filter((r) => r.watch).length, sales: rows.filter((r) => r.jobs.length > 0).length };
}

/** Everyone a row is of. */
const rowPeople = (r: Pick<PlanRow, 'owner' | 'others'>) => ({ resp: r.owner, co: r.others });
/** The two filters over the rows: สถานะการขาย (a client not linked has none, so it is left out whenever one is
 *  set) and ผู้รับผิดชอบ (as the main one or not; '-' = nobody: neither the company nor its jobs name one). '' = any. */
export function filterRows<R extends Pick<PlanRow, 'stage' | 'owner' | 'others'>>(rows: readonly R[], stage: StageKey | '', owner: string): R[] {
  return rows.filter((r) => (!stage || r.stage === stage) && (!owner || (owner === '-' ? !r.owner : isOwner(rowPeople(r), owner))));
}
/** The names the ผู้รับผิดชอบ filter offers: the team, then whoever else a row names (someone on a tracker job who is not
 *  on the team's list), so that everyone on a row can be picked. */
export const ownerChoices = (team: readonly string[], rows: readonly Pick<PlanRow, 'owner' | 'others'>[]): string[] => peopleNames(team, rows.map(rowPeople));

/** A row with a plan: an open appointment, or a tracker job whose next step is set on a date ahead ("นัด 20
 *  ต.ค." in its tag: the tracker's plan for that contact) or that is Waiting for a day still to come. An installment's due date or a contact overdue is
 *  not a plan, it is a reason to call. "ยังไม่มีแผน" on the page (the count, and what "นัดรายที่ยังไม่มีแผน"
 *  books) is the rows without one. */
export const hasPlan = (r: Pick<PlanRow, 'task' | 'jobs'>) => !!r.task || r.jobs.some((j) => j.next.kind === 'planned' || j.ahead);
/** The companies "นัดรายที่ยังไม่มีแผน" books, in the list's order: rows with a company of the register (an
 *  appointment needs one) and no plan. */
export function unplanned<C extends PlanCo>(rows: readonly PlanRow<C>[]): C[] {
  return rows.flatMap((r) => (r.c && !hasPlan(r) ? [r.c] : []));
}

/** A job's tag: "Sales Tracker | ถัดไป FOLLOW ติดตามผล" (the tracker table's next-step words: "นัด 20
 *  ต.ค." for a planned step, the installment's state at a PAY stage; "Waiting ติดต่อใหม่ 5 ม.ค." for one Waiting); "Sales Tracker 2 งาน | …" when the
 *  company has more than one (the most urgent one is named). A number stays on the line of the word before
 *  it and of "วัน" after it (no-break spaces), so a narrow tag never ends a line on "ครั้งที่". */
export function jobTag(jobs: readonly (Pick<PlanJob, 'next'> & { tag?: string; deal?: Pick<Deal, 'service'> })[], svcOf?: (d: Deal) => readonly string[]): string {
  if (!jobs.length) return '';
  const n = jobs[0].next;
  // several jobs (a company's CFO and CFP of the year): the one named says its services ("CFP ถัดไป FOLLOW")
  const sv = jobs.length > 1 && jobs[0].deal ? svcText(svcOf ? svcOf(jobs[0].deal as Deal) : jobs[0].deal.service) : '';
  const what = ((sv ? sv + ' ' : '') + (jobs[0].tag || (n.stage ? `ถัดไป ${n.code || n.stage}${n.hint ? ' ' + n.hint : ''}` : n.hint))).replace(/ (?=\d)/g, NBSP).replace(/(\d) (?=วัน)/g, '$1' + NBSP);
  return `Sales Tracker${jobs.length > 1 ? ` ${jobs.length} งาน` : ''}${what.trim() ? ' | ' + what : ''}`;
}
const NBSP = '\u00a0';
