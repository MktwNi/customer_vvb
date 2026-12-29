import { beOf, cashLines, cashYear, cashYears, dealMoney, dealResult, jobServices, jointRole, normSalesFilter, owedNoPlan, planOf, wholeBaht, withActIndex, type CashLine, type Deal, type LineView, type SalesFilter, type SalesState } from './sales';
import { viewCashLines } from './joint';
import { askedRows, yearsIn } from './owed';
import { expLines, expYear } from './expenseMoney';
import type { ProjRec } from './consult';
import { isVvb } from './svcType';

/**
 * การเงินรวม (owner, Dec 2569: "ยอดเงินหรืออะไรเอามารวมกัน แต่ตอนทำงานให้ทำแยกกัน", layout 1): the money of every job of the
 * company in one place, counted once. The Sales Tracker holds it — a job's value, its installments, what came in and its
 * expenses — and a consulting project made from a job uses that job's installments (วางบิลและค่าใช้จ่าย of งานที่ปรึกษา reads
 * and records them there), so nothing is typed twice. A project typed in with no job counts its value only.
 *
 * Money in and out by date as the Sales Tracker's Cashflow counts it (cashLines, expLines: a year's money is what is
 * dated in it, from jobs of any year); a job's value in the year of the job.
 */
export type JobKind = 'cs' | 'vv' | 'tr';
export const KINDS: { k: JobKind; name: string }[] = [
  { k: 'cs', name: 'งานที่ปรึกษา' },
  { k: 'vv', name: 'งานทวนสอบ' },
  { k: 'tr', name: 'อบรมและอื่น ๆ' },
];
export const KIND_RULE = 'แบ่งจากบริการของงานใน Sales Tracker: VVB, VVB-CFO, VVB-CFP และ VVB-T-VER เป็นงานทวนสอบ, Course Training และงานที่ไม่ได้ระบุบริการเป็นอบรมและอื่น ๆ, บริการอื่นทั้งหมดและงานที่เป็นโครงการที่ปรึกษาเป็นงานที่ปรึกษา';

/** The kind of a job: one a consulting project is made from is consulting; else by its services (KIND_RULE). */
export function jobKind(s: SalesState, d: Deal, linked: Set<string>): JobKind {
  if (linked.has(d.id)) return 'cs';
  const sv = jobServices(s, d).map((x) => x.trim().toUpperCase()).filter(Boolean);
  if (isVvb(sv)) return 'vv';
  if (sv.some((x) => x !== 'COURSE TRAINING')) return 'cs';
  return 'tr';
}

/** Money in of a month or a quarter: received, and owed, late and to come (`late`: what of it is past its due date). */
export interface InSum { got: number; owed: number; late: number }
export interface KindSum {
  /** the jobs won in the year (YES), and their value (the quotation's, else what came in) */
  jobs: number; value: number;
  /** money in dated in the year: received, late, still to come (by its due date); owed with no date, of the year's jobs */
  got: number; late: number; wait: number; undated: number;
  /** the dated money by month, and by quarter */
  months: InSum[]; quarters: InSum[];
  /** money out paid in the year (job expenses; 0 unless asked for) */
  exp: number;
  /** the kind's jobs by service (a job's first service, as ภาพรวมธุรกิจ reads it): the jobs won and their value, what came
   *  in during the year; most value first. A project typed in with no job is OWN_SVC. */
  svc: SvcSum[];
}
export interface SvcSum { name: string; jobs: number; value: number; got: number }
/** The row of a job that lists no service, and of a consulting project typed in with no job. */
export const NO_SVC = 'ไม่ระบุบริการ';
export const OWN_SVC = 'โครงการที่กรอกเองในงานที่ปรึกษา';
/** What each kind holds (the ? beside เงินเข้ารายไตรมาส), in KIND_RULE's words. */
export const KIND_HOLDS: Record<JobKind, string> = {
  cs: 'CFO, CFP, T-VER, LESS และบริการอื่นทั้งหมด รวมงานที่เปิดเป็นโครงการที่ปรึกษา และโครงการที่กรอกเอง',
  vv: 'VVB-CFO, VVB-CFP, VVB-T-VER (และงาน VVB เดิม)',
  tr: 'Course Training และงานที่ไม่ได้ระบุบริการ',
};
const in0 = (n: number): InSum[] => Array.from({ length: n }, () => ({ got: 0, owed: 0, late: 0 }));
const sum0 = (): KindSum => ({ jobs: 0, value: 0, got: 0, late: 0, wait: 0, undated: 0, months: in0(12), quarters: in0(4), exp: 0, svc: [] });
const r2 = (n: number) => Math.round(n * 100) / 100;
/** ค้างรับ: owed, dated or not */
export const owedOf = (k: Pick<KindSum, 'late' | 'wait' | 'undated'>) => r2(k.late + k.wait + k.undated);

/** An amount to chase: late, due soon, or received in part, with what it is and its kind. */
export interface FollowLine { id: string; deal: Deal; kind: JobKind; code: string; amt: number; due: string; status: CashLine['status']; lateDays: number }

export interface MoneyYear {
  be: string;
  kinds: Record<JobKind, KindSum>;
  total: KindSum;
  /** consulting projects typed in with no job: their value is in งานที่ปรึกษา's */
  ownValue: number; ownN: number;
  /** how many installments money came in for in the year (of a job without a plan, how many amounts) */
  gotN: number;
  /** owed money of any year: as Cashflow lists it, and to chase, late first, then the soonest */
  owed: CashLine[];
  follow: FollowLine[];
}

/** The consulting projects typed in with no job: one made from a job is that job. */
const ownOf = (s: SalesState, projects: ProjRec[]) => projects.filter((p) => !(p.deal && s.deals[p.deal]));
/**
 * The jobs won in the years `of` takes, each with its value (the quotation's, else what came in), a joint quotation once (on
 * its header); and the consulting projects typed in with no job (`deal` null), in the year they start.
 */
function wonIn(s: SalesState, projects: ProjRec[], of: (be: string) => boolean): { be: string; deal: Deal | null; value: number }[] {
  const jobs = Object.values(s.deals).filter((d) => of(d.year) && dealResult(s, d) === 'YES' && jointRole(s, d) !== 'member');
  const own = ownOf(s, projects).filter((p) => of(beOf(p.start)));
  const valueOf = ({ forecast, actual }: ReturnType<typeof dealMoney>) => forecast ?? actual ?? 0;
  return [...jobs.map((d) => ({ be: d.year, deal: d, value: valueOf(dealMoney(s, d)) })), ...own.map((p) => ({ be: beOf(p.start), deal: null, value: p.budget }))];
}
/** The newest year before `be` whose jobs won have a value, for a year with none yet: how many they are, and their value. */
export function lastWon(s: SalesState, projects: ProjRec[], be: string): { be: string; jobs: number; value: number } | null {
  const before = wonIn(s, projects, (y) => /^\d{4}$/.test(y) && y < be), last = before.filter((x) => x.value > 0).map((x) => x.be).sort().pop();
  if (!last) return null;
  const of = before.filter((x) => x.be === last);
  return { be: last, jobs: of.length, value: r2(of.reduce((a, x) => a + x.value, 0)) };
}

/**
 * One Buddhist-era year of the company's money: by kind and in all. `projects`: the consulting projects (the jobs they
 * come from are consulting; one typed in adds its value); `exp`: count the jobs' expenses (only for those who see them).
 */
export const moneyYear = (s: SalesState, projects: ProjRec[], be: string, today: string, exp = false): MoneyYear => withActIndex(s, () => yearOf(s, projects, be, today, exp));
function yearOf(s: SalesState, projects: ProjRec[], be: string, today: string, exp: boolean): MoneyYear {
  const linked = new Set(projects.map((p) => p.deal).filter((id) => id && s.deals[id]));
  const deals = Object.values(s.deals);
  const kindOf = new Map(deals.map((d) => [d.id, jobKind(s, d, linked)]));
  const kinds = { cs: sum0(), vv: sum0(), tr: sum0() } as Record<JobKind, KindSum>;
  const svcOf = (d: Deal) => jobServices(s, d).map((x) => x.trim()).find(Boolean) || NO_SVC;
  const rows = { cs: new Map(), vv: new Map(), tr: new Map() } as Record<JobKind, Map<string, SvcSum>>;
  const row = (k: JobKind, name: string) => {
    let r = rows[k].get(name);
    if (!r) rows[k].set(name, (r = { name, jobs: 0, value: 0, got: 0 }));
    return r;
  };
  // the value of the year's jobs won, and of the projects typed in
  let ownValue = 0, ownN = 0;
  wonIn(s, projects, (y) => y === be).forEach(({ deal, value }) => {
    const id = deal ? kindOf.get(deal.id)! : 'cs';
    [kinds[id], row(id, deal ? svcOf(deal) : OWN_SVC)].forEach((x) => {
      x.jobs++;
      x.value = r2(x.value + value);
    });
    if (deal) return;
    ownN++;
    ownValue = r2(ownValue + value);
  });
  // money in, as the Cashflow counts it
  const lines = cashLines(s, deals, today);
  const Y = cashYear(lines, be);
  Y.lines.forEach((l) => {
    const id = kindOf.get(l.deal.id) || 'tr', k = kinds[id], i = +l.date.slice(5, 7) - 1, at = [k.months[i], k.quarters[Math.floor(i / 3)]];
    if (l.kind === 'got') [k, row(id, svcOf(l.deal)), ...at].forEach((x) => (x.got = r2(x.got + l.amt)));
    else {
      at.forEach((x) => (x.owed = r2(x.owed + l.amt)));
      if (l.status === 'late') [k, ...at].forEach((x) => (x.late = r2(x.late + l.amt)));
      else k.wait = r2(k.wait + l.amt);
    }
  });
  Y.undated.forEach((l) => {
    if (l.kind !== 'owed') return;
    const k = kinds[kindOf.get(l.deal.id) || 'tr'];
    k.undated = r2(k.undated + l.amt);
  });
  // money out
  if (exp) expYear(expLines(s), be).lines.forEach((x) => {
    if (x.kind !== 'paid') return;
    const k = kinds[kindOf.get(x.deal.id) || 'tr'];
    k.exp = r2(k.exp + x.amt);
  });
  (['cs', 'vv', 'tr'] as JobKind[]).forEach((id) => {
    kinds[id].svc = [...rows[id].values()].sort((a, b) => b.value - a.value || b.jobs - a.jobs || b.got - a.got || a.name.localeCompare(b.name, 'th'));
  });
  const total = sum0();
  (['cs', 'vv', 'tr'] as JobKind[]).forEach((id) => {
    const k = kinds[id];
    (['jobs', 'value', 'got', 'late', 'wait', 'undated', 'exp'] as const).forEach((f) => (total[f] = r2(total[f] + k[f])));
    (['months', 'quarters'] as const).forEach((by) => k[by].forEach((x, i) => (['got', 'owed', 'late'] as const).forEach((f) => (total[by][i][f] = r2(total[by][i][f] + x[f])))));
  });
  // what to chase: owed of any year, late first (the longest), then by due date, undated last
  const owed = lines.filter((l) => l.kind === 'owed');
  const follow: FollowLine[] = owed
    .map((l) => ({ id: l.id, deal: l.deal, kind: kindOf.get(l.deal.id) || 'tr', code: l.code, amt: l.amt, due: l.due, status: l.status, lateDays: l.lateDays }))
    .sort((a, b) => b.lateDays - a.lateDays || (!a.due ? 1 : 0) - (!b.due ? 1 : 0) || a.due.localeCompare(b.due) || a.deal.client.localeCompare(b.deal.client, 'th'));
  // (an installment paid on two days has two lines there, and is one)
  const gotN = new Set(Y.lines.filter((l) => l.kind === 'got').map((l) => (l.src === 'plan' ? `${l.deal.id}/${l.stage}` : l.id))).size;
  return { be, kinds, total, ownValue, ownN, gotN, owed, follow };
}

/** The years to choose from: every year with a job, and this one, the newest first. */
export function moneyYears(s: SalesState, now: string): string[] {
  return [...new Set([now, ...Object.values(s.deals).map((d) => d.year).filter((y) => /^\d{4}$/.test(y))])].sort().reverse();
}
/**
 * The years Cashflow offers, the newest first: beside the years with a job, every year money is received or due in
 * (`exp`: or paid out in, for those who see expenses), as the Sales Tracker's picker does (yearOptions). An installment
 * due next year is money of next year before that year has a job of its own (owner, 29 Dec 2569: "ทำไมไม่มี Data ของปี
 * 2570"); and one that only a job without an answer yet has an installment due in, for its sum is on that year's page
 * (components/AskedMoney.tsx). A consulting project typed in with no job (`projects`) brings the year it starts, whose
 * ภาพรวม has its value. And the one on show (a link leads to any year).
 */
export function cashflowYears(s: SalesState, now: string, today: string, o: { shown?: string; exp?: boolean; projects?: ProjRec[] } = {}): string[] {
  const money = [...cashYears(cashLines(s, Object.values(s.deals), today)), ...(o.exp ? expLines(s).map((l) => beOf(l.date)).filter(Boolean) : [])];
  const years = [...moneyYears(s, now), ...money, ...yearsIn(askedRows(s, Object.values(s.deals), today)), ...ownOf(s, o.projects || []).map((p) => beOf(p.start)), o.shown ?? ''];
  return [...new Set(years.filter((y) => /^\d{4}$/.test(y)))].sort().reverse();
}
/** The list of them behind one button of the page's head: in a row they would only grow (owner, 29 Dec 2569: "ถ้ามี 10
 *  ปีข้างหน้ามันจะยาวมากๆ"). Each says what has come in in it through the page's `filter`, and under its name what is only a
 *  plan: the sums of its cards เงินเข้า and แผนรับเงิน. */
export function cashYearOpts(s: SalesState, now: string, today: string, o: { shown?: string; exp?: boolean; projects?: ProjRec[]; filter?: Omit<SalesFilter, 'year'> } = {}) {
  return cashflowYears(s, now, today, o).map((y) => {
    const T = cashYear(viewCashLines(s, normSalesFilter({ year: y, ...o.filter, money: 'cash' }), today), y).totals, plan = T.late + T.wait;
    return { v: y, label: `ปี ${y}`, sub: [y === now && 'ปีนี้', plan > 0 && `แผนรับเงิน ${wholeBaht(plan)}`].filter(Boolean).join(' | ') || undefined, n: T.got ? `${wholeBaht(T.got)} บาท` : plan ? 'ยังไม่มีเงินเข้า' : 'ไม่มีเงินเข้า' };
  });
}

// ---- a consulting project's money (งานที่ปรึกษา's วางบิลและค่าใช้จ่าย)

export interface ProjMoney {
  /** the job it uses, if it still exists */
  deal: Deal | null;
  /** the job's value (else the project's own) */
  value: number;
  /** the job's installments, null without a plan */
  lines: LineView[] | null;
  got: number;
  /** still owed, as Cashflow counts it: without a plan the Forecast less what came in, unless what is missing is let go (owedNoPlan); the part past its day */
  left: number; late: number;
  /** installments due within a week, or late */
  dueSoon: LineView[];
}
export function projMoney(s: SalesState, p: Pick<ProjRec, 'deal' | 'budget'>, today: string): ProjMoney {
  const d = (p.deal && s.deals[p.deal]) || null;
  if (!d) return { deal: null, value: p.budget, lines: null, got: 0, left: 0, late: 0, dueSoon: [] };
  const m = dealMoney(s, d), plan = planOf(s, d, today);
  const lines = plan ? plan.lines.filter((l) => l.status !== 'off') : null;
  return {
    deal: d,
    value: m.forecast ?? m.actual ?? p.budget,
    lines,
    got: plan ? plan.got : m.actual ?? 0,
    left: plan ? plan.left : owedNoPlan(s, d, today)?.owed ?? 0,
    late: plan ? r2(plan.late.reduce((a, l) => a + l.left, 0)) : 0,
    dueSoon: (lines || []).filter((l) => l.status === 'late' || l.status === 'due'),
  };
}
