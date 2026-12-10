import { addDays, daysBetween } from './format';
import {
  ASSET_DAY_MAX, ASSET_DAY_MIN, ASSET_STAGES, EV_SERVICE, okUrl, planJob, runPlan, SAMPLE_COURSES,
  type Asset, type AssetStage, type Attendee, type EvMode, type Material, type MatKind, type Order, type PayState, type Run, type RunStatus,
} from './event';
import type { Project } from './consult';
import type { CheckRec } from './evCheckin';
import { csvCell, csvPhone } from './sales';
import type { GccEngine } from './engine';
import type { PlanLink, PlanSource } from './masterPlan';

/**
 * คอร์สอบรม, phase 2 (owner, Dec 2569: "ทำต่อทั้งหมดได้เลย" after the self check-in): real runs kept in the team's sheet,
 * every record under evrun/ (team-sync/Code.gs KEY_CAP: written and deleted with ev.edit; pull leaves them out without
 * ev.view), each piece its own record so two people working on one run never write over each other:
 *
 *   evrun/<run>                    the run (RunRec): its course, dates, place, seats, prices, and `ck`, the secret its
 *                                  check-in QR codes are made from (evCheckin.ts realKey; the script checks them)
 *   evrun/<run>/o.<order>          a registration (OrderRec): who pays, how much, paid or not, and its attendees (each
 *                                  with an id, and the phone or e-mail self check-in finds them by)
 *   evrun/<run>/t.<wbs>            a step of the run's plan as the team moved it on (StepRec: its progress)
 *   evrun/<run>/c.<day>.<part>.<p> a check-in (CiRec): attendee p (or a walk-in) on that day, morning (0) or afternoon
 *                                  (1); written by the team (push) or by the attendee's phone through the script's
 *                                  public ci_check / ci_walk, which check the day's QR and the time first
 *   evrun/<run>/a.<piece>          a piece of its promotion (AssetRec, แผนโปรโมต): what it is, where and on which day it
 *                                  goes out, and how far it is from brief to posted (the script needs nothing new: any
 *                                  key under evrun/ is ev.edit's)
 *   evrun/<run>/g.<k>              a certificate the attendees may download themselves (CertRec, lib/evCertGive.ts):
 *                                  what it says, its file for one made outside, hashes of the contacts it is found by;
 *                                  the team script's public ci_cert reads them while the run's cg is on
 *   evrun/<run>/d.<k>              when that certificate was first looked at (SeenRec), written by ci_cert
 *
 * The engine keeps them as they came (key after "evrun/" → value, validated by `toEvVal`); the screens read them through
 * the functions below. The samples (lib/event.ts) show only while the team has no run.
 */

export type EvKind = 'run' | 'order' | 'step' | 'ci' | 'asset' | 'cert' | 'seen';
export interface RunRec {
  id: string; course: string; name: string; no: number; start: string; end: string; time: string; mode: EvMode; venue: string;
  seats: number; status: RunStatus; price: { normal: number; early: number; earlyEnd: string }; hours: number; certPct: number;
  /** the check-in secret (evCheckin.ts realKey): made with the run, never shown */
  ck: string;
  /** check-in open before the run's day too, to rehearse (the script lets any time through) */
  rehearse?: boolean;
  /** เอกสารประกอบการบรรยาย: what an attendee's phone shows once checked in (the script hands the links out only then) */
  mats?: Material[];
  /** ใบประกาศ: who signs it, one or two people (tabs/EvCert.tsx) */
  sign?: Signer[];
  /** ใบประกาศ made outside the system and attached (tabs/EvCertFile.tsx): one PDF, a page a person */
  cf?: CertFile;
  /** ใบประกาศ the attendees download themselves (lib/evCertGive.ts): open or closed, which kind, what every one says */
  cg?: CertGive;
  at: string; by: string;
}
export const MATS_MAX = 12;
/**
 * The run's certificates made outside the system (owner, Dec 10 2569: "ใบประกาศขอให้มีการทำด้านนอกแล้วแนบเข้าไปได้"; in
 * Canva or Word from the list to download, then attached as one PDF): the file in the team's Drive (`id`, the documents
 * folder the script keeps; '' while it is only in the browser that attached it, a browser on no team), its name, size and
 * pages, and whose certificate each page is (`map`: a row of the attendance, lib/evCert.ts AttendRow.k, to its page, from
 * 1), matched by the name found on the page or by the list's order (`how`).
 */
export interface CertFile { id: string; name: string; size: number; pages: number; map: Record<string, number>; how: 'name' | 'order'; at: string; by: string }
export const CERT_FILE_PAGES = 500;
/** An attached certificate file as read back: null when it does not read (no pages, a page that is not in it). */
export function toCertFile(v: unknown): CertFile | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const pages = typeof o.pages === 'number' && Number.isInteger(o.pages) ? o.pages : 0;
  if (pages < 1 || pages > CERT_FILE_PAGES || typeof o.id !== 'string' || !/^[\w-]{0,200}$/.test(o.id) || !o.map || typeof o.map !== 'object') return null;
  const map: Record<string, number> = {};
  for (const [k, n] of Object.entries(o.map as Record<string, unknown>).slice(0, CERT_FILE_PAGES)) {
    if (!/^[A-Za-z0-9_-]{1,41}$/.test(k) || typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > pages) return null;
    map[k] = n;
  }
  return {
    id: o.id, name: str(o.name, 120).trim() || 'ใบประกาศ.pdf', size: Math.round(num(o.size, 0, 1e9)), pages, map,
    how: o.how === 'name' ? 'name' : 'order', at: str(o.at, 40), by: str(o.by, 80),
  };
}
/** A signer of a run's certificates: their name and position, printed under the line they sign on. */
/**
 * The run's certificates as its attendees download them (owner, Dec 10 2569: "เราจะให้คนที่มาอบรมเข้ามาดาวน์โหลดได้ยังไง",
 * then "ทำต่อทั้งหมด" on ลิงก์โหลดเอง): whether the link the team sends takes requests (`on`), whether a certificate is
 * made on the attendee's page from what it says (src 'sys', as พิมพ์จากระบบ prints it) or is the page of the file made
 * outside (src 'file', cut from the attached file `fid`), and what every certificate of the run says alike (`doc`).
 * Each person's own is a record of its own (CertRec).
 */
export interface CertGive {
  on: boolean; src: 'sys' | 'file'; fid?: string;
  doc: { course: string; batch: string; when: string; where: string; issued: string; signers: Signer[] };
  at: string; by: string;
}
export function toCertGive(v: unknown): CertGive | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>, d = (o.doc || {}) as Record<string, unknown>;
  if (typeof o.on !== 'boolean' || typeof d !== 'object') return null;
  const signers = Array.isArray(d.signers) ? (d.signers as unknown[]).slice(0, SIGN_MAX).map(toSigner).filter((x): x is Signer => !!x) : [];
  const g: CertGive = {
    on: o.on, src: o.src === 'file' ? 'file' : 'sys',
    doc: { course: str(d.course, 200), batch: str(d.batch, 40), when: str(d.when, 120), where: str(d.where, 220), issued: str(d.issued, 80), signers },
    at: str(o.at, 40), by: str(o.by, 80),
  };
  if (g.src === 'file' && typeof o.fid === 'string' && /^[\w-]{1,200}$/.test(o.fid)) g.fid = o.fid;
  return g;
}
/** One person's certificate to download (evrun/<run>/g.<k>, k = lib/evCert.ts AttendRow.k): the name as it is written on
 *  it (prefix joined), the English name, the hours and its number; `h`, the contacts it is found by, hashed with the run's
 *  secret (lib/evCertGive.ts contactHash: the phone numbers and e-mails stay in the registrations); for one made outside,
 *  its page of the attached file (`pg`) and that page's own PDF in the team's Drive (`f`, `sz`). */
export interface CertRec { h: string[]; name: string; en: string; hours: string; no: string; pg?: number; f?: string; sz?: number }
export const CERT_HASH_MAX = 6;
/** When the attendee first looked at their certificate (yyyy-mm-dd HH:mm, Bangkok): the script writes it. */
export interface SeenRec { at: string }
export interface Signer { name: string; title: string }
export const SIGN_MAX = 2, SIGN_NAME_MAX = 80, SIGN_TITLE_MAX = 80;
/** A signer as read back: null without a name. */
export function toSigner(v: unknown): Signer | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim().replace(/\s+/g, ' ').slice(0, SIGN_NAME_MAX) : '';
  const title = typeof o.title === 'string' ? o.title.trim().replace(/\s+/g, ' ').slice(0, SIGN_TITLE_MAX) : '';
  return name ? { name, title } : null;
}
const MAT_KINDS: MatKind[] = ['slide', 'doc', 'sheet', 'form', 'link'];
/** A document of the run (lib/event.ts Material) as read back: null when it does not read (no title, not https). */
export function toMaterial(v: unknown): Material | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const t = typeof o.t === 'string' ? o.t.trim().slice(0, 120) : '', url = typeof o.url === 'string' ? o.url.trim() : '';
  if (!t || !okUrl(url) || typeof o.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(o.id)) return null;
  return { id: o.id, t, url, kind: MAT_KINDS.includes(o.kind as MatKind) ? (o.kind as MatKind) : 'link', when: o.when === 'end' ? 'end' : 'ci' };
}
export interface OrderRec {
  id: string; payer: string; juristic: boolean; gcc: string; amount: number; pay: PayState; src: string;
  people: Attendee[]; consent: { course: boolean; news: boolean; sales: boolean }; at: string; by: string;
}
export interface StepRec { pr: number; at: string; by: string }
/** A check-in: when (HH:MM, Bangkok), by the attendee's own phone or the team, the person (or a walk-in's details).
 *  `fix`: the name for the certificate and the e-mail as the attendee confirmed them at the door (only what differs from
 *  the registration); `ok`: they acknowledged the photos and videos taken during the course. */
export interface CiRec {
  at: string; by: 'self' | 'staff'; name: string; pid: string; who?: string; walk?: { co: string; phone: string; email?: string };
  pre?: string; fix?: { name?: string; email?: string }; ok?: boolean;
}
/** A piece of a run's promotion (lib/event.ts Asset) with who changed it last. */
export interface AssetRec extends Asset { at: string; by: string }
export type EvVal = RunRec | OrderRec | StepRec | CiRec | AssetRec | CertRec | SeenRec;
export const ASSET_TITLE_MAX = 120, ASSET_NOTE_MAX = 500;

export const RUN_NAME_MAX = 120, PAYER_MAX = 200, PEOPLE_MAX = 60;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const MODES: EvMode[] = ['onsite', 'online', 'hybrid'];
const STATUSES: RunStatus[] = ['draft', 'open', 'full', 'closed', 'done', 'cancel'];
// a registration stored before amounts-only (ออกใบแจ้งหนี้, เลยกำหนดโอน) reads as not paid yet; its document number and
// withholding tax are no longer read
const PAYS: PayState[] = ['reg', 'paid', 'wait', 'cancel'];

/** What a key after "evrun/" is: the run, one of its orders, steps or check-ins; null when it is none of them. */
export function evKind(rest: string): { kind: EvKind; run: string; sub: string } | null {
  const [run, sub, ...more] = rest.split('/');
  if (!ID.test(run || '') || more.length) return null;
  if (sub === undefined) return { kind: 'run', run, sub: '' };
  if (/^o\.[A-Za-z0-9_-]{1,40}$/.test(sub)) return { kind: 'order', run, sub: sub.slice(2) };
  if (/^t\.[0-9.]{1,10}$/.test(sub)) return { kind: 'step', run, sub: sub.slice(2) };
  if (/^c\.\d{1,2}\.[01]\.[A-Za-z0-9_-]{1,40}$/.test(sub)) return { kind: 'ci', run, sub: sub.slice(2) };
  if (/^a\.[A-Za-z0-9_-]{1,40}$/.test(sub)) return { kind: 'asset', run, sub: sub.slice(2) };
  if (/^g\.[A-Za-z0-9_-]{1,41}$/.test(sub)) return { kind: 'cert', run, sub: sub.slice(2) };
  if (/^d\.[A-Za-z0-9_-]{1,41}$/.test(sub)) return { kind: 'seen', run, sub: sub.slice(2) };
  return null;
}

const str = (x: unknown, n = 300) => (typeof x === 'string' ? x.slice(0, n) : '');
const num = (x: unknown, min = 0, max = 1e9) => (typeof x === 'number' && isFinite(x) ? Math.min(max, Math.max(min, x)) : min);

export function toAttendee(v: unknown): Attendee | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const name = str(o.name, 120).trim();
  if (!name) return null;
  const a: Attendee = { name, en: str(o.en, 120), role: str(o.role, 120), table: typeof o.table === 'number' && o.table >= 1 && o.table <= 99 ? Math.round(o.table) : null };
  if (typeof o.id === 'string' && ID.test(o.id)) a.id = o.id;
  if (str(o.pre, 30).trim()) a.pre = str(o.pre, 30).trim();
  if (o.online === true) a.online = true;
  const phone = str(o.phone, 20).replace(/\D/g, '');
  if (phone) a.phone = phone;
  const email = str(o.email, 120).trim().toLowerCase();
  if (email) a.email = email;
  return a;
}

/** A record read from the team (or this browser), by its key after "evrun/": null when it does not read. */
export function toEvVal(rest: string, v: unknown): EvVal | null {
  const kd = evKind(rest);
  if (!kd || !v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (kd.kind === 'run') {
    if (o.id !== kd.run || !ISO.test(str(o.start)) || !ISO.test(str(o.end)) || str(o.end) < str(o.start) || daysBetween(str(o.start), str(o.end)) > 30) return null;
    if (typeof o.ck !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(o.ck)) return null;
    const p = (o.price || {}) as Record<string, unknown>;
    const r: RunRec = {
      id: kd.run, course: str(o.course, 40), name: str(o.name, RUN_NAME_MAX), no: Math.round(num(o.no, 0, 999)), start: str(o.start), end: str(o.end),
      time: str(o.time, 40), mode: MODES.includes(o.mode as EvMode) ? (o.mode as EvMode) : 'onsite', venue: str(o.venue, 200), seats: Math.round(num(o.seats, 0, 10000)),
      status: STATUSES.includes(o.status as RunStatus) ? (o.status as RunStatus) : 'draft',
      price: { normal: num(p.normal), early: num(p.early), earlyEnd: ISO.test(str(p.earlyEnd)) ? str(p.earlyEnd) : '' },
      hours: num(o.hours, 0, 200), certPct: Math.round(num(o.certPct, 0, 100)), ck: o.ck, at: str(o.at, 40), by: str(o.by, 80),
    };
    if (o.rehearse === true) r.rehearse = true;
    const mats = Array.isArray(o.mats) ? (o.mats as unknown[]).slice(0, MATS_MAX).map(toMaterial).filter((x): x is Material => !!x) : [];
    if (mats.length) r.mats = mats;
    const sign = Array.isArray(o.sign) ? (o.sign as unknown[]).slice(0, SIGN_MAX).map(toSigner).filter((x): x is Signer => !!x) : [];
    if (sign.length) r.sign = sign;
    const cf = toCertFile(o.cf);
    if (cf) r.cf = cf;
    const cg = toCertGive(o.cg);
    if (cg) r.cg = cg;
    return r;
  }
  if (kd.kind === 'cert') {
    const h = Array.isArray(o.h) ? (o.h as unknown[]).filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{16}$/.test(x)).slice(0, CERT_HASH_MAX) : [];
    const name = str(o.name, 160).trim();
    if (!h.length || !name) return null;
    const c: CertRec = { h, name, en: str(o.en, 120), hours: str(o.hours, 40), no: str(o.no, 40) };
    if (typeof o.pg === 'number' && o.pg >= 1 && o.pg <= CERT_FILE_PAGES) c.pg = Math.round(o.pg);
    if (typeof o.f === 'string' && /^[\w-]{1,200}$/.test(o.f)) {
      c.f = o.f;
      c.sz = Math.round(num(o.sz, 0, 1e9));
    }
    return c;
  }
  if (kd.kind === 'seen') return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(str(o.at)) ? { at: str(o.at) } : null;
  if (kd.kind === 'order') {
    if (o.id !== kd.sub || !Array.isArray(o.people)) return null;
    const people = (o.people as unknown[]).slice(0, PEOPLE_MAX).map(toAttendee).filter((x): x is Attendee => !!x);
    const c = (o.consent || {}) as Record<string, unknown>;
    return {
      id: kd.sub, payer: str(o.payer, PAYER_MAX), juristic: o.juristic === true, gcc: str(o.gcc, 40), amount: num(o.amount),
      pay: PAYS.includes(o.pay as PayState) ? (o.pay as PayState) : 'reg',
      src: str(o.src, 120), people, consent: { course: c.course !== false, news: c.news === true, sales: c.sales === true }, at: str(o.at, 40), by: str(o.by, 80),
    };
  }
  if (kd.kind === 'asset') {
    const title = str(o.title, ASSET_TITLE_MAX).trim();
    if (o.id !== kd.sub || !title || typeof o.d !== 'number' || !isFinite(o.d)) return null;
    const a: AssetRec = {
      id: kd.sub, title, kind: str(o.kind, 40).trim(), ch: str(o.ch, 40).trim(), d: Math.round(num(o.d, ASSET_DAY_MIN, ASSET_DAY_MAX)),
      stage: ASSET_STAGES.some(([k]) => k === o.stage) ? (o.stage as AssetStage) : 'brief', at: str(o.at, 40), by: str(o.by, 80),
    };
    const url = str(o.url, 500).trim();
    if (url && okUrl(url)) a.url = url;
    const note = str(o.note, ASSET_NOTE_MAX).trim();
    if (note) a.note = note;
    return a;
  }
  if (kd.kind === 'step') {
    if (typeof o.pr !== 'number' || !isFinite(o.pr)) return null;
    return { pr: Math.min(1, Math.max(0, Math.round(o.pr * 100) / 100)), at: str(o.at, 40), by: str(o.by, 80) };
  }
  if (!/^\d{2}:\d{2}$/.test(str(o.at)) || (o.by !== 'self' && o.by !== 'staff')) return null;
  const pid = kd.sub.split('.')[2];
  const r: CiRec = { at: str(o.at), by: o.by, name: str(o.name, 120), pid };
  if (typeof o.who === 'string' && o.who) r.who = o.who.slice(0, 80);
  if (o.walk && typeof o.walk === 'object') {
    const w = o.walk as Record<string, unknown>;
    r.walk = { co: str(w.co, 200), phone: str(w.phone, 20).replace(/\D/g, '') };
    if (str(w.email, 120)) r.walk.email = str(w.email, 120).toLowerCase();
  }
  if (str(o.pre, 30)) r.pre = str(o.pre, 30);
  if (o.fix && typeof o.fix === 'object') {
    const f = o.fix as Record<string, unknown>, fix: CiRec['fix'] = {};
    if (str(f.name, 120).trim()) fix.name = str(f.name, 120).trim();
    if (str(f.email, 120).trim()) fix.email = str(f.email, 120).trim().toLowerCase();
    if (fix.name || fix.email) r.fix = fix;
  }
  if (o.ok === true) r.ok = true;
  return r;
}

// ---------------------------------------------------------------- reading the records

export type EvRecs = Record<string, EvVal>;
export const runKey = (id: string) => id;
export const orderKey = (run: string, id: string) => `${run}/o.${id}`;
export const stepKey = (run: string, wbs: string) => `${run}/t.${wbs}`;
export const ciKey = (run: string, day: number, part: 0 | 1, pid: string) => `${run}/c.${day}.${part}.${pid}`;
export const assetKey = (run: string, id: string) => `${run}/a.${id}`;
export const giveKey = (run: string, k: string) => `${run}/g.${k}`;
export const seenKey = (run: string, k: string) => `${run}/d.${k}`;

export function runRecs(ev: EvRecs): RunRec[] {
  return Object.entries(ev)
    .filter(([k]) => !k.includes('/'))
    .map(([, v]) => v as RunRec)
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}
const under = (ev: EvRecs, run: string, kind: string) => Object.entries(ev).filter(([k]) => k.startsWith(`${run}/${kind}.`));
export const ordersOf = (ev: EvRecs, run: string): Order[] =>
  under(ev, run, 'o')
    .map(([, v]) => ({ ...(v as OrderRec), run }))
    .sort((a, b) => (a as OrderRec & Order).at.localeCompare((b as OrderRec & Order).at) || a.id.localeCompare(b.id));
export const stepsOf = (ev: EvRecs, run: string): Record<string, number> =>
  Object.fromEntries(under(ev, run, 't').map(([k, v]) => [k.slice(run.length + 3), (v as StepRec).pr]));
/** The pieces of a run's promotion, by the day they go out (then the order they were made in). */
/** The run's certificates to download, by AttendRow.k. */
export const givenOf = (ev: EvRecs, run: string): Record<string, CertRec> => Object.fromEntries(under(ev, run, 'g').map(([k, v]) => [k.slice(run.length + 3), v as CertRec]));
/** When each certificate was first looked at, by AttendRow.k. */
export const seenOf = (ev: EvRecs, run: string): Record<string, string> => Object.fromEntries(under(ev, run, 'd').map(([k, v]) => [k.slice(run.length + 3), (v as SeenRec).at]));
export const assetsOf = (ev: EvRecs, run: string): AssetRec[] =>
  under(ev, run, 'a')
    .map(([, v]) => v as AssetRec)
    .sort((a, b) => a.d - b.d || a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
/** The check-ins of a run's day, newest first, with their session. */
export function checksOf(ev: EvRecs, run: string, day: number): (CiRec & { part: 0 | 1; key: string })[] {
  return under(ev, run, 'c')
    .map(([k, v]) => ({ k, v: v as CiRec, parts: k.slice(run.length + 3).split('.') }))
    .filter((x) => +x.parts[0] === day)
    .map((x) => ({ ...x.v, part: (+x.parts[1] ? 1 : 0) as 0 | 1, key: x.k }))
    .sort((a, b) => b.at.localeCompare(a.at) || b.part - a.part);
}

/** Whoever will be there counts: the people of orders not on the waitlist and not cancelled. */
const live = (o: Order) => o.pay !== 'wait' && o.pay !== 'cancel';
const courseOf = (id: string) => SAMPLE_COURSES.find((c) => c.id === id);
const courseTitle = (id: string) => courseOf(id)?.title || '';

/** A run as the screens show it (lib/event.ts Run): its registrations, paid seats and money counted from its orders. */
export function runOf(r: RunRec, orders: Order[]): Run {
  const ok = orders.filter(live);
  const paid = ok.filter((o) => o.pay === 'paid');
  const n = (os: Order[]) => os.reduce((s, o) => s + o.people.length, 0);
  const sum = (os: Order[]) => os.reduce((s, o) => s + o.amount, 0);
  const code = (courseOf(r.course)?.code || 'RUN-') + String(r.no || 0).padStart(2, '0');
  return {
    id: r.id, code, course: r.course, name: r.name, no: r.no, start: r.start, end: r.end, time: r.time, mode: r.mode, venue: r.venue, seats: r.seats,
    status: r.status, price: { early: r.price.early || r.price.normal, earlyEnd: r.price.earlyEnd, normal: r.price.normal, group: r.price.normal, alumni: r.price.normal },
    certPct: r.certPct, hours: r.hours, agenda: [], budget: [], reg: n(ok), paid: n(paid), revenue: sum(paid), due: sum(ok) - sum(paid),
  };
}

/** A real run's plan: its steps as the team moved them on (no step counts as done by its date alone). */
export const realPlan = (r: Run, ev: EvRecs, today: string): Project => runPlan(r, today, stepsOf(ev, r.id), false);

/** The team's runs as the screens show them: each run with its registrations counted, its plan and its orders. */
export function evData(ev: EvRecs, today: string): { runs: Run[]; plans: Project[]; orders: Order[] } {
  const recs = runRecs(ev);
  const orders = recs.flatMap((r) => ordersOf(ev, r.id));
  const runs = recs.map((r) => runOf(r, orders.filter((o) => o.run === r.id)));
  return { runs, plans: runs.map((r) => realPlan(r, ev, today)), orders };
}

/** งานอบรม in Master Plan (lib/masterPlan.ts PLAN_SOURCES): the team's runs and their plans; nothing while the team has
 *  none (no made-up runs, owner Dec 8 2569) or for an account without ดูคอร์สอบรม (ev.view). */
export const trainingPlans: PlanSource = (e: GccEngine, today) => {
  const base = { ...EV_SERVICE, link: { tab: 'event', ui: { evPage: 'dash' } } as PlanLink, linkLabel: 'เปิดคอร์สอบรม' };
  if (!e.can('ev.view')) return { ...base, link: undefined, source: 'none', note: 'บัญชีนี้ยังไม่มีสิทธิ์ ดูคอร์สอบรม', jobs: [] };
  if (e.evRuns().length) return { ...base, source: 'real', jobs: evData(e.ev, today).plans.map(planJob) };
  return { ...base, source: 'none', note: 'ยังไม่มีรุ่นอบรม', jobs: [] };
};

/** A new record's id: 10 random letters and digits (short, so the day's QR stays easy to scan). */
export function shortId(): string {
  const b = new Uint8Array(10);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]).join('');
}

/** The secret a new run's check-in codes are made from: 24 random characters. */
export function newSecret(): string {
  const b = new Uint8Array(18);
  globalThis.crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A new run of a course (its first draft): the course's hours, days and price; the next number after its runs. */
export function makeRun(x: { id: string; course: string; start: string; days: number; time: string; mode: EvMode; venue: string; seats: number; normal: number; early: number; earlyDays: number; no: number; at: string; by: string; ck: string; hours: number; name?: string }): RunRec {
  const title = courseTitle(x.course) || 'คอร์สอบรม';
  return {
    id: x.id, course: x.course, name: (x.name || `${title} รุ่น ${x.no}`).trim().slice(0, RUN_NAME_MAX), no: x.no, start: x.start, end: addDays(x.start, Math.max(1, x.days) - 1),
    time: x.time, mode: x.mode, venue: x.venue.trim().slice(0, 200), seats: Math.max(0, Math.round(x.seats) || 0), status: 'draft',
    price: { normal: Math.max(0, Math.round(x.normal) || 0), early: Math.max(0, Math.round(x.early) || 0), earlyEnd: x.early > 0 && x.earlyDays > 0 ? addDays(x.start, -x.earlyDays) : '' },
    hours: x.hours, certPct: 80, ck: x.ck, at: x.at, by: x.by,
  };
}

/** The next run number of a course: one past the highest the team has. */
export const nextNo = (runs: RunRec[], course: string) => runs.filter((r) => r.course === course).reduce((n, r) => Math.max(n, r.no), 0) + 1;

/** A stored check-in as the day's list and its CSV read one (lib/evCheckin.ts CheckRec). */
export const checkRecOf = (c: CiRec & { part: 0 | 1 }): CheckRec => ({
  name: c.name, at: c.at, part: c.part, by: c.by, pid: c.pid, pre: c.pre, fix: c.fix, ok: c.ok,
  walkIn: c.walk ? { co: c.walk.co, phone: c.walk.phone, email: c.walk.email } : undefined,
});

export const ORDERS_CSV_HEAD = [
  'ผู้จ่ายเงิน', 'ประเภท', 'คำนำหน้าชื่อ', 'ชื่อ - นามสกุล', 'ชื่อภาษาอังกฤษ', 'ตำแหน่ง', 'เบอร์โทรศัพท์', 'อีเมล', 'โต๊ะ', 'เรียนออนไลน์',
  'ยอดเงิน (บาท)', 'สถานะ', 'มาจาก',
];
/** A run's registrations as a CSV, one attendee a line (the order's amount on its first attendee's line only). */
export function ordersCsv(os: Order[], payTh: Record<PayState, string>): string {
  const lines = [ORDERS_CSV_HEAD.map(csvCell).join(',')];
  for (const o of os)
    o.people.forEach((p, i) => {
      lines.push([
        csvCell(o.payer), csvCell(o.juristic ? 'นิติบุคคล' : 'บุคคลธรรมดา'), csvCell(p.pre || ''), csvCell(p.name), csvCell(p.en), csvCell(p.role),
        csvPhone(p.phone || ''), csvCell(p.email || ''), csvCell(p.table ?? ''), csvCell(p.online ? 'ใช่' : ''),
        csvCell(i === 0 ? o.amount : ''), csvCell(payTh[o.pay]), csvCell(o.src),
      ].join(','));
    });
  return lines.join('\r\n');
}
