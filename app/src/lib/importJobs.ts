/**
 * What an import makes of a file's rows (lib/trackerFile.ts): which of them are jobs already here (matchRows), the
 * records a new one becomes (recordsOf), which jobs already here get the file's installments (fillOf), and what it all
 * comes to (importView). Pure: the engine writes it (importTrackerData) and the page shows it before that, from the
 * same functions, so what was shown is what is saved.
 */
import { norm } from './core';
import { fmtN } from './format';
import { surelyOther } from './jobs';
import { SAVED_SEP } from './sep';
import {
  cashLines, countsActual, dealMoney, dealResult, docsOf, emptySales, fmtMoney, hasPlan, importId, importJobId, importKey, jointRole, newDeal, paidNote, stepOf, svcSig, toPay,
  type Deal, type DealStep, type PayLine, type SalesState, type TrackerClient, type TrackerData, type TrackerPay,
} from './sales';
import type { TrackerRead } from './trackerFile';

/** A row and the job it is: `new`; `here` (`deal`), an earlier import made it; `gone`, the team deleted it since; `hand`,
 *  a job added by hand (or sent from the registry) that this row may be. */
export interface ImportRow { c: TrackerClient; year: string; id: string; state: 'new' | 'here' | 'gone' | 'hand'; deal?: Deal }

/**
 * Each row's id: the nth row of that client with those services (importJobId), so a row added above another in a newer
 * download, or a row of another service, is never taken for one imported before. Rows imported before a company's rows
 * were told apart by their services have the id of the nth row of that client (importId): one of them stands for the row
 * of the file with the same services (wherever it now is), else for the row at its place unless the two name services
 * and share none. A name whose typing was tidied since (TrackerClient.was) is looked for as it was typed, first. One
 * deleted since stays deleted.
 */
export function matchRows(S: SalesState, t: TrackerData): ImportRow[] {
  const gone = (x: string) => !!S.gone[x] && !S.undone[x];
  const count = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) || 0) + 1).get(k)!;
  type Row = ImportRow & { n: number };
  const taken = new Set<string>(), per = new Map<string, number>(), typedS = new Map<string, number>(), typedN = new Map<string, number>();
  const take = (r: Row, x: string) => {
    taken.add(x);
    r.state = S.deals[x] ? 'here' : 'gone';
    r.deal = S.deals[x];
  };
  const rows = t.clients.map((c): Row => ({ c, year: t.year, id: '', n: 0, state: 'new' }));
  /** An older row of this client with the same services, wherever it was. */
  const sameServices = (r: Row, key: string, most: number) => {
    for (let k = 1; k <= most && r.state === 'new'; k++) {
      const x = importId(t.year, r.c, k, key), d = S.deals[x];
      if (d && !taken.has(x) && svcSig(d.service) === svcSig(r.c.service)) take(r, x);
    }
  };
  t.clients.forEach((c) => [importKey(c), c.was].forEach((k) => k && count(per, k)));
  for (const r of rows) {
    const key = r.c.was ?? importKey(r.c), m = count(typedS, key + '|' + svcSig(r.c.service)), n = count(typedN, key);
    if (!r.c.was) continue;
    const x = importJobId(t.year, r.c, m, key), old = importId(t.year, r.c, n, key);
    if (S.deals[x] || gone(x)) take(r, x);
    else sameServices(r, key, (per.get(key) || 0) + 20);
    if (r.state === 'new' && gone(old)) take(r, old);
  }
  const nth = new Map<string, number>(), nthS = new Map<string, number>();
  for (const r of rows) {
    if (r.state !== 'new') continue;
    const key = importKey(r.c);
    r.n = count(nth, key);
    r.id = importJobId(t.year, r.c, count(nthS, key + '|' + svcSig(r.c.service)));
    if (S.deals[r.id] || gone(r.id)) take(r, r.id);
  }
  for (const r of rows) sameServices(r, importKey(r.c), (per.get(importKey(r.c)) || 0) + 20);
  for (const r of rows) {
    if (r.state !== 'new') continue;
    const x = importId(t.year, r.c, r.n), d = S.deals[x];
    if (!taken.has(x) && ((d && !surelyOther(d.service, r.c.service)) || gone(x))) take(r, x);
  }
  // clients this year already tracked here, e.g. sent from the registry before importing: each such row stands for one
  // row of the file, the first of that client it may be (lib/jobs.ts surelyOther: a row of another service is another
  // job, imported beside it; a row without a service may be any)
  const have = new Map<string, Deal[]>();
  Object.values(S.deals).forEach((d) => {
    if (d.year !== t.year || d.id.startsWith('imp')) return;
    const k = norm(d.client);
    if (k) (have.get(k) || have.set(k, []).get(k)!).push(d);
  });
  for (const r of rows) {
    const l = r.state === 'new' ? have.get(norm(r.c.client)) : undefined, i = l ? l.findIndex((d) => !surelyOther(d.service, r.c.service)) : -1;
    if (i < 0) continue;
    r.state = 'hand';
    r.deal = l!.splice(i, 1)[0];
  }
  return rows;
}

/** What a row says that its job does not take over (an amount like "50,000-80,000", money without a day), as lines of the
 *  job's history: a line holds 300 characters, so what is longer goes on in the next. */
export function keptOf(c: TrackerClient): string[] {
  const end = ' — ตรวจตัวเลขอีกครั้ง', most = 300 - end.length, out: string[] = [];
  [c.forecastText && `Forecast เดิม "${c.forecastText}"`, c.actualText && `Actual เดิม "${c.actualText}"`, ...(c.old || [])].forEach((s) => {
    const last = out.length - 1;
    if (!s) return;
    if (last >= 0 && out[last].length + SAVED_SEP.length + s.length <= most) out[last] += SAVED_SEP + s;
    else for (let i = 0; i < s.length; i += most) out.push(s.slice(i, i + most));
  });
  return out.map((s) => s + end);
}

/** An installment as the plan keeps it (lib/sales.ts PayLine). */
const lineOf = (p: TrackerPay, at: string, by: string) => toPay({ amt: p.amt, due: p.due, note: p.note, rcv: p.rcv, got: p.got, at, by })!;
/** What came in of one (nothing said of how much: as planned). */
const came = (l: PayLine) => (l.rcv ? (l.got ?? l.amt ?? 0) : 0);
/** Two amounts differ, if only by a satang; none is 0. */
const differ = (a: number | null, b: number | null) => Math.round((a || 0) * 100) !== Math.round((b || 0) * 100);
/** The step of an installment that came in: its own words stay, one without any gets those "รับเงินแล้ว" writes. null:
 *  nothing to change. */
const stepFor = (l: PayLine, st: DealStep | undefined): DealStep | null =>
  !l.rcv || (st?.n.trim() && st.d) ? null : { d: st?.n.trim() ? l.rcv : st?.d || l.rcv, n: st?.n.trim() ? st.n : paidNote(l) };

export interface JobRecords { deal: Deal; steps: Record<string, DealStep>; pays: Record<string, PayLine> }
/** The records a new row becomes: the job, its steps, its installments (`may`: whether this account may set them). */
export function recordsOf(r: ImportRow, o: { by: string; at: string; gid: number | null; order: number; batch: string; may: (d: Deal) => boolean }): JobRecords {
  const { c } = r;
  const deal = newDeal(
    {
      id: r.id, client: c.client || c.contactName || 'ลูกค้า', year: r.year, section: c.section, gid: o.gid, contactName: c.contactName, phone: c.phone, email: c.email,
      resp: c.resp, co: c.co, referral: c.referral, contactDate: c.contactDate, jobStatus: c.jobStatus, closedDate: c.closedDate, forecast: c.forecast, actual: c.actual,
      source: c.source, service: c.service, order: o.order, imp: o.batch,
    },
    o.by, o.at,
  );
  const x: JobRecords = { deal, steps: { ...c.progress }, pays: {} };
  if (c.pays && o.may(deal))
    c.pays.forEach((p) => {
      const l = (x.pays['PAY' + p.n] = lineOf(p, o.at, o.by)), st = stepFor(l, x.steps['PAY' + p.n]);
      if (st) x.steps['PAY' + p.n] = st;
    });
  return x;
}

/**
 * The installments a job already here gets from its row, and the steps of those that came in. Only a job an import made
 * (never one that is here by its name alone), without a plan, outside a joint quotation, and only where its Forecast and
 * what came in are the file's, to the satang, so that neither changes: a job somebody worked on since is not set right by
 * an old file. A string: why it is left. null: nothing to fill in.
 */
export function fillOf(S: SalesState, r: ImportRow, o: { by: string; at: string }): Pick<JobRecords, 'pays' | 'steps'> | string | null {
  const d = r.deal, P = r.c.pays;
  if (r.state !== 'here' || !d || !P || hasPlan(S, d.id) || jointRole(S, d) !== 'plain') return null;
  if (docsOf(S, d.id).some(countsActual)) return 'มีเอกสารรับเงินแนบอยู่แล้ว';
  const m = dealMoney(S, d), pays = Object.fromEntries(P.map((p) => ['PAY' + p.n, lineOf(p, o.at, o.by)]));
  const got = Object.values(pays).reduce((a, l) => a + came(l), 0);
  if (differ(m.forecast, r.c.forecast)) return `FORECAST ในระบบ ${fmtMoney(m.forecast || 0)} ไม่ตรงกับไฟล์ ${fmtMoney(r.c.forecast || 0)}`;
  if (differ(m.actual, got)) return `ในระบบรับแล้ว ${fmtMoney(m.actual || 0)} ไม่ตรงกับไฟล์ ${fmtMoney(got)}`;
  const steps: JobRecords['steps'] = {};
  Object.entries(pays).forEach(([p, l]) => {
    const st = stepFor(l, stepOf(S, d.id, p));
    if (st) steps[p] = st;
  });
  return { pays, steps };
}

/** An import before it is made. Money as Cashflow shows it (jobs won), of the jobs to add. */
export interface ImportView {
  /** jobs to add, and rows left out: the job is here, or the team deleted it since */
  add: number; here: number; gone: number;
  /** jobs to add that somebody looks after beside their ผู้ดูแลหลัก */
  shared: number;
  /** jobs to add with money said to be received that nothing dates, and how much of it (TrackerRead.wait: what becomes of it) */
  noDay: { jobs: number; sum: number };
  /** jobs to add that get a payment plan, its installments, and jobs whose installments this account may not set */
  plans: number; lines: number; noPay: number;
  /** jobs already here that get the file's installments */
  fill: { jobs: number; lines: number };
  got: number; owed: number;
  /** of `owed`: past its due date; without one */
  late: number; undated: number;
  /** installments still to come of jobs whose result is not known yet, neither YES nor NO: owed once it is YES */
  notWon: { jobs: number; sum: number };
  /** rows somebody should look at: what of them, in words */
  look: { no: string; client: string; year: string; text: string[] }[];
}
/** `may`: whether this account may set the installments of a job it adds; `mayFill`: of one that is here. */
export function importView(S: SalesState, data: TrackerData[], o: { fill: boolean; today: string; may: (d: Deal) => boolean; mayFill: (d: Deal) => boolean }): ImportView {
  const v: ImportView = { add: 0, here: 0, gone: 0, shared: 0, noDay: { jobs: 0, sum: 0 }, plans: 0, lines: 0, noPay: 0, fill: { jobs: 0, lines: 0 }, got: 0, owed: 0, late: 0, undated: 0, notWon: { jobs: 0, sum: 0 }, look: [] };
  const N: SalesState = { ...emptySales(), cfg: S.cfg }, by = { by: '', at: new Date().toISOString() };
  data.forEach((t) =>
    matchRows(S, t).forEach((r) => {
      const say = (text: string[]) => v.look.push({ no: r.c.no || '', client: r.c.client || r.c.contactName, year: t.year, text });
      if (r.state !== 'new') {
        v[r.state === 'gone' ? 'gone' : 'here']++;
        const f = o.fill && r.deal && o.mayFill(r.deal) ? fillOf(S, r, by) : null;
        if (typeof f === 'string') say([`มีงานนี้อยู่แล้ว ไม่ได้เติมงวด เพราะ${/^[ก-๙]/.test(f) ? '' : ' '}${f}`]);
        else if (f) {
          v.fill.jobs++;
          v.fill.lines += Object.keys(f.pays).length;
          if (r.c.look) say(r.c.look);
        }
        return;
      }
      const x = recordsOf(r, { ...by, gid: null, order: 0, batch: '', may: o.may }), L = Object.values(x.pays);
      v.add++;
      if (x.deal.co) v.shared++;
      if (r.c.noDay) (v.noDay.jobs++, (v.noDay.sum += r.c.noDay));
      if (L.length) (v.plans++, (v.lines += L.length));
      else if (r.c.pays) v.noPay++;
      if (r.c.look) say(r.c.look);
      N.deals[x.deal.id] = x.deal;
      Object.entries(x.steps).forEach(([p, st]) => (N.steps[`${x.deal.id}/${p}`] = st));
      Object.entries(x.pays).forEach(([p, l]) => (N.pays[`${x.deal.id}/${p}`] = l));
      if (['YES', 'NO'].includes(dealResult(N, x.deal))) return;
      const left = L.reduce((a, l) => a + Math.max(0, (l.amt || 0) - came(l)), 0);
      if (left > 0) (v.notWon.jobs++, (v.notWon.sum += left));
    }),
  );
  cashLines(N, Object.values(N.deals), o.today).forEach((l) => {
    if (l.kind === 'got') v.got += l.amt;
    else {
      v.owed += l.amt;
      if (l.status === 'late') v.late += l.amt;
      if (!l.date) v.undated += l.amt;
    }
  });
  (['got', 'owed', 'late', 'undated'] as const).forEach((k) => (v[k] = Math.round(v[k] * 100) / 100));
  [v.notWon, v.noDay].forEach((x) => (x.sum = Math.round(x.sum * 100) / 100));
  return v;
}

/** What a file says and what importing it would do, for a person to read before saving (components/ImportJobs.tsx). `can`:
 *  the jobs already here that could get the file's installments, whether or not they are to. */
export interface ImpPlan { read: TrackerRead; view: ImportView; can: ImportView['fill'] }
export function previewOf(read: TrackerRead, viewOf: (data: TrackerData[], fill: boolean) => ImportView, fill: boolean): ImpPlan {
  const all = viewOf(read.data, true);
  return { read, view: fill ? all : viewOf(read.data, false), can: all.fill };
}
/** What the import button does, all of it, in its own words; '' when there is nothing to do. */
export function importLabel(p: ImpPlan, fill: boolean): string {
  const more = fill ? p.can.jobs : 0;
  if (p.view.add) return `นำเข้า ${fmtN(p.view.add)} งาน${more ? ` และเติมงวด ${fmtN(more)} งาน` : ''}`;
  return more ? `เติมงวดให้ ${fmtN(more)} งาน` : '';
}
