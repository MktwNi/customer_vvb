import { addDays, daysBetween } from './format';
import { ns } from './uat';
import { csvCell, csvPhone } from './sales';
import { SAMPLE_MATS, sampleOrders, sampleRuns, type Attendee, type Material, type MatKind, type Order, type Run } from './event';

/**
 * Self check-in for a training run (owner, Dec 2569: "Gen แต่ละงานนั้น ๆ ... ให้ลูกค้าแสกนเช็คอิน ... ไม่งั้นต้องมีการ
 * ซื้อเครื่องแสกน qr code"): no scanner and no app. Each day of a run has one QR, shown on a screen or a stand at the door;
 * an attendee scans it with their own phone's camera, types the phone number or e-mail they registered with, and is
 * checked in. The team watches the count on เช็กอินวันงาน and checks in by hand whoever has no phone with them.
 *
 * A day's QR is a link to this site, #checkin=<run>.<day>.<key>: good on that day only (07:00 to 17:30), a new one each
 * day, so a photo of yesterday's QR does nothing. A morning scan counts the morning, a scan after the lunch break the
 * afternoon (the attendance table's two sessions a day).
 *
 * Checking in asks what the team's paper-free registration form asked on the day (owner, Dec 2569: the Google Form
 * "แบบฟอร์มลงทะเบียนเข้าร่วมอบรม (วันอบรม)", kept for the course hours on the certificate): คำนำหน้าชื่อ, the name, the
 * phone, the e-mail, the company, the session (here from the time of the scan), and that photos and videos are taken
 * during the course (รับทราบ). A registered attendee only confirms them (the registration has them); a walk-in types
 * them. Once in, the phone lists the run's เอกสารประกอบการบรรยาย (lib/event.ts Material).
 *
 * The attendee's page talks to a Desk: what it asks and what it gets back, the same for the sample runs (sampleDesk:
 * the key made here, check-ins kept in this browser, so the team's screen counts the scans made in another tab of the
 * same browser only) and for real runs (the team sheet answers, team-sync/Code.gs ci_*).
 */

/** `real`: a stored run's pass (the team script answers it), else a sample run's. */
export interface Pass { run: string; day: number; key: string; real?: boolean }
export type PassState = 'ok' | 'early' | 'over' | 'bad';
/** Who checked in: one of the run's attendees (`name` as registered), or a walk-in (registered at the door, to pay
 *  there). `pre`, `fix`: คำนำหน้า and what the attendee corrected for the certificate (the name, the e-mail it goes to);
 *  `ok`: they acknowledged the photos and videos. */
export interface CheckRec {
  name: string; at: string; part: 0 | 1; by: 'self' | 'staff';
  /** a stored run's attendee (lib/evStore.ts CiRec pid): found by it rather than the name */
  pid?: string;
  walkIn?: { co: string; phone: string; email?: string };
  pre?: string; fix?: { name?: string; email?: string }; ok?: boolean;
}

export const OPEN_AT = '07:00', CLOSE_AT = '17:30', PM_FROM = '12:00';

/** The run's days, as dates. */
export const runDays = (r: Run) => Array.from({ length: daysBetween(r.start, r.end) + 1 }, (_, i) => addDays(r.start, i));
/** Two sessions a day (เช้า, บ่าย), or one for a half-day run (as the attendance table counts them). */
export const twoParts = (r: Run) => r.hours > 3;

/** A day's key: the same for the same run and date, another for any other day. (Real runs: made and checked by the
 *  team sheet, from a secret of its own, so it cannot be worked out from the link.) */
export function passKey(run: string, date: string): string {
  let h = 5381;
  for (const ch of `${run}|${date}|gcc-checkin`) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return h.toString(36).padStart(7, '0').slice(-7);
}

export const passHash = (r: Run, day: number) => `#checkin=${r.id}.${day}.${passKey(r.id, runDays(r)[day - 1])}`;
/** The link a day's QR opens: this copy of the site, its check-in page. */
export const passLink = (base: string, r: Run, day: number) => base.replace(/#.*$/, '') + passHash(r, day);

/** A scanned link: a sample run's (a 7-letter key made here) or a stored run's (12 characters, from its secret: the
 *  team script checks it, realKey). */
export function parsePass(hash: string): Pass | null {
  const m = /^#checkin=([A-Za-z0-9_-]{1,40})\.(\d{1,2})\.([A-Za-z0-9_-]{12}|[a-z0-9]{7})$/i.exec(hash.trim());
  if (!m || +m[2] < 1) return null;
  return m[3].length === 12 ? { run: m[1], day: +m[2], key: m[3], real: true } : { run: m[1].toLowerCase(), day: +m[2], key: m[3].toLowerCase() };
}

/** A stored run's key for a day (team-sync/Code.gs ciKey_): the first 12 characters of base64url(SHA-256 of the run's
 *  secret, its id and the date). Only accounts that see คอร์สอบรม receive the secret, so only they can make the QR. */
export async function realKey(ck: string, run: string, date: string): Promise<string> {
  const d = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ck}|${run}|${date}`)));
  return btoa(String.fromCharCode(...d)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 12);
}
/** The link a stored run's day QR opens. */
export const realLink = async (base: string, run: { id: string; ck: string; start: string }, day: number) =>
  `${base.replace(/#.*$/, '')}#checkin=${run.id}.${day}.${await realKey(run.ck, run.id, addDays(run.start, day - 1))}`;

/** A scanned pass as on `date` at `time`: good, before its day, after its day (or its hours), or not one of this run's. */
export function passState(r: Run | undefined, p: Pass, date: string, time: string): PassState {
  const days = r ? runDays(r) : [];
  const day = days[p.day - 1];
  if (!r || !day || passKey(r.id, day) !== p.key) return 'bad';
  if (date < day || (date === day && time < OPEN_AT)) return 'early';
  if (date > day || time > CLOSE_AT) return 'over';
  return 'ok';
}

export const partAt = (time: string): 0 | 1 => (time < PM_FROM ? 0 : 1);
export const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
/** HH:MM on the team's clock (Bangkok, where the script records a self check-in), whatever zone this device is set to:
 *  a check-in by hand then counts for the same morning or afternoon as one made by phone. */
export const bkkHhmm = (d: Date = new Date()) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

/** Digits only, a +66 number as 0…; an e-mail in lower case. */
export function normContact(s: string): string {
  const t = s.trim().toLowerCase();
  if (t.includes('@')) return t;
  const d = t.replace(/\D/g, '');
  return d.startsWith('66') && d.length === 11 ? '0' + d.slice(2) : d;
}

export type Seat = Attendee & { o: Order };
/** The run's attendees who will be there (orders not cancelled and not waiting to be confirmed). */
export const runPeople = (orders: Order[], run: string): Seat[] =>
  orders.filter((o) => o.run === run && o.pay !== 'wait' && o.pay !== 'cancel').flatMap((o) => o.people.map((p) => ({ ...p, o })));

/** The attendee whose registered phone or e-mail this is; a number needs all 9 or 10 digits. */
export function findByContact(ppl: Seat[], typed: string): Seat | null {
  const q = normContact(typed);
  if (!q || (!q.includes('@') && q.length < 9)) return null;
  return ppl.find((p) => (q.includes('@') ? normContact(p.email || '') === q : normContact(p.phone || '').endsWith(q.replace(/^0/, '')))) || null;
}

/** "080-000-0001": a number shown as typed on forms. */
export const phoneTh = (s = '') => (s.length === 10 ? `${s.slice(0, 3)}-${s.slice(3, 6)}-${s.slice(6)}` : s);

// ---------------------------------------------------------------- kept in this browser (phase 1)

const KEY = ns('gcc-ev-checkin');
const dayKey = (run: string, day: number) => `${run}.${day}`;
function readAll(): Record<string, CheckRec[]> {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
export const loadChecks = (run: string, day: number): CheckRec[] => readAll()[dayKey(run, day)] || [];

/** Adds a check-in, newest first, unless the person is already in for that session; the list as kept. */
export function addCheck(run: string, day: number, rec: CheckRec): CheckRec[] {
  const all = readAll();
  const cur = all[dayKey(run, day)] || [];
  if (cur.some((x) => x.name === rec.name && x.part === rec.part)) return cur;
  const next = [rec, ...cur];
  all[dayKey(run, day)] = next;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage full or off: the check-in still shows on this page */
  }
  return next;
}

export function clearChecks(run: string, day: number): void {
  const all = readAll();
  delete all[dayKey(run, day)];
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(all));
  } catch {
    /* nothing kept */
  }
}

/** Calls back when another tab of this browser checks someone in. */
export function onChecks(f: () => void): () => void {
  const h = (e: StorageEvent) => e.key === KEY && f();
  window.addEventListener('storage', h);
  return () => window.removeEventListener('storage', h);
}

/** Checked in for a session: everyone on the list for it, once each. */
export const inFor = (recs: CheckRec[], part: 0 | 1) => new Set(recs.filter((x) => x.part === part).map((x) => x.name));
/** Checked in at all that day (either session). */
export const inToday = (recs: CheckRec[]) => new Set(recs.map((x) => x.name));

// ---------------------------------------------------------------- what the attendee confirms (the day's form)

/** คำนำหน้าชื่อ as the form offers them; any other (ดร., ผศ., …) is typed. */
export const PREFIXES = ['นาย', 'นาง', 'นางสาว'] as const;
export const PRE_MAX = 30;
/** An e-mail address as the team script takes one (team-sync/Code.gs EMAIL_RE). */
export const okEmail = (s: string) => /^[^\s@<>()"',;:\\[\]]+@[^\s@<>()"',;:\\[\]]+\.[^\s@<>()"',;:\\[\]]+$/.test(s.trim());
/** A name as it goes on the certificate: without the คุณ a list puts in front, single spaces. */
export const bareName = (s: string) => s.trim().replace(/^คุณ\s*/, '').replace(/\s+/g, ' ');
/** An e-mail shown back to whoever typed the phone number: s•••@example.com (the script answers the same). */
export const maskEmail = (em = '') => {
  const i = em.indexOf('@');
  return i < 1 ? '' : em[0] + '•••' + em.slice(i);
};
/** The phone as digits, +66 as 0…: 9 to 15 of them. */
export const okPhone = (s: string) => {
  const d = normContact(s);
  return !d.includes('@') && d.length >= 9 && d.length <= 15;
};
/** The session as the form names it: รอบเช้า or รอบบ่าย (a half-day run: by the time it starts). */
export const partTh = (two: boolean, part: 0 | 1, time = '') => (two ? (part ? 'รอบบ่าย' : 'รอบเช้า') : time.slice(0, 5) >= PM_FROM ? 'รอบบ่าย' : 'รอบเช้า');
export const withPre = (pre: string | undefined, name: string) => (pre ? `${pre} ${name}` : name);

// ---------------------------------------------------------------- the desk the attendee's page talks to

/** The run as the attendee's page shows it, and whether its QR takes check-ins now. */
export interface CiRun {
  name: string; venue: string; date: string; day: number; two: boolean; time: string; st: 'ok' | 'early' | 'over'; sample?: boolean;
  /** the session a check-in now counts for, on the script's Bangkok clock (a stored run); a sample uses this device's */
  part?: 0 | 1;
}
/** The attendee a phone number or e-mail found, as registered: the e-mail masked. */
export interface CiWho { pre: string; name: string; co: string; em: string }
/** A document as the phone lists it: the link only for those open from check-in. */
export interface DocLink { t: string; kind: MatKind; url?: string }
/** Checked in: when, which session, the name for the certificate, the seat, money still owed, the documents. */
export interface CiDone {
  at: string; part: 0 | 1; pre?: string; name: string; table: number | null; due: boolean; walk?: boolean; again?: boolean;
  /** where the certificate and the later documents go, masked */
  em?: string;
  mats: DocLink[]; later: DocLink[];
}
export interface CiForm { pre: string; name: string; email: string; ok: boolean }
export interface WalkForm extends CiForm { phone: string; co: string }
export type CiErr = 'bad_pass' | 'closed' | 'not_found' | 'need_ok' | 'bad_email' | 'bad_walk' | 'busy' | 'offline';
export type CiRes<T> = { ok: true; v: T } | { ok: false; error: CiErr };
export interface Desk {
  /** the run, known at once (the samples) or null until the team answers `open` */
  first: CiRes<CiRun> | null;
  open(): Promise<CiRes<CiRun>>;
  /** who typed this: to confirm, or already checked in for this session (straight to the documents) */
  find(c: string): Promise<CiRes<{ who: CiWho } | { done: CiDone }>>;
  check(c: string, f: CiForm): Promise<CiRes<CiDone>>;
  walk(f: WalkForm): Promise<CiRes<CiDone>>;
}

/** The documents as the phone lists them. */
export function docLinks(mats: Material[]): { mats: DocLink[]; later: DocLink[] } {
  return {
    mats: mats.filter((m) => m.when === 'ci').map((m) => ({ t: m.t, kind: m.kind, url: m.url })),
    later: mats.filter((m) => m.when === 'end').map((m) => ({ t: m.t, kind: m.kind })),
  };
}

/** Why a form cannot be sent yet, in the words the page shows; '' when it can. `needEmail`: no e-mail on the
 *  registration (or a walk-in), so one must be typed; `phone`: a walk-in's. */
export function formMiss(f: CiForm, x: { needEmail?: boolean; phone?: string } = {}): string {
  if (!f.pre.trim()) return 'เลือกคำนำหน้าชื่อ';
  if (!bareName(f.name)) return 'กรอกชื่อ - นามสกุล';
  if (x.phone != null && !okPhone(x.phone)) return 'กรอกเบอร์โทรศัพท์ 9 หลักขึ้นไป';
  if (x.needEmail && !f.email.trim()) return 'กรอกอีเมล';
  if (f.email.trim() && !okEmail(f.email)) return 'กรอกอีเมลให้ถูกต้อง';
  if (!f.ok) return 'กดรับทราบเรื่องการบันทึกภาพและวีดีโอ';
  return '';
}

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The sample runs' desk: the run open 40 days ahead and its sample registrations, check-ins kept in this browser. A
 * sample's QR takes check-ins at any time (the page says when a real one would), so the team can try it today.
 */
export function sampleDesk(pass: Pass, clock: () => Date = () => new Date()): Desk {
  const today = isoOf(clock());
  const r = sampleRuns(today).find((x) => x.id === pass.run);
  const ppl = r ? runPeople(sampleOrders(), r.id) : [];
  const docs = docLinks(SAMPLE_MATS);
  const st = passState(r, pass, today, hhmm(clock()));
  const first: CiRes<CiRun> =
    !r || st === 'bad'
      ? { ok: false, error: 'bad_pass' }
      : { ok: true, v: { name: r.name, venue: r.venue, date: runDays(r)[pass.day - 1], day: pass.day, two: twoParts(r), time: r.time, st, sample: true } };
  const now = () => ({ at: hhmm(clock()), part: (r && twoParts(r) ? partAt(hhmm(clock())) : 0) as 0 | 1 });
  const had = (name: string, part: 0 | 1) => loadChecks(pass.run, pass.day).find((x) => x.name === name && x.part === part);
  const doneOf = (rec: CheckRec, p: Seat | null, again: boolean): CiDone => ({
    at: rec.at, part: rec.part, pre: rec.pre, name: rec.fix?.name || bareName(rec.name), table: p?.table ?? null,
    due: !p || p.o.pay !== 'paid', walk: !p || undefined, again: again || undefined,
    em: maskEmail(rec.fix?.email || rec.walkIn?.email || p?.email || ''), ...docs,
  });
  const ok = <T>(v: T): CiRes<T> => ({ ok: true, v });
  const no = (error: CiErr): CiRes<never> => ({ ok: false, error });
  return {
    first,
    open: async () => first,
    async find(c) {
      if (!first.ok) return first;
      const p = findByContact(ppl, c);
      if (!p) return no('not_found');
      const rec = had(p.name, now().part);
      return ok(rec ? { done: doneOf(rec, p, true) } : { who: { pre: p.pre || '', name: bareName(p.name), co: p.o.payer, em: maskEmail(p.email) } });
    },
    async check(c, f) {
      if (!first.ok) return first;
      const p = findByContact(ppl, c);
      if (!p) return no('not_found');
      const { at, part } = now();
      const rec0 = had(p.name, part);
      if (rec0) return ok(doneOf(rec0, p, true));
      if (!f.ok) return no('need_ok');
      if (f.email.trim() && !okEmail(f.email)) return no('bad_email');
      const name = bareName(f.name), email = f.email.trim().toLowerCase();
      const fix: CheckRec['fix'] = {};
      if (name && name !== bareName(p.name)) fix.name = name;
      if (email && email !== (p.email || '')) fix.email = email;
      const rec: CheckRec = { name: p.name, at, part, by: 'self', ok: true };
      if (f.pre.trim()) rec.pre = f.pre.trim().slice(0, PRE_MAX);
      if (fix.name || fix.email) rec.fix = fix;
      addCheck(pass.run, pass.day, rec);
      return ok(doneOf(rec, p, false));
    },
    async walk(f) {
      if (!first.ok) return first;
      const name = bareName(f.name), phone = normContact(f.phone), email = f.email.trim().toLowerCase();
      if (!name || !okPhone(phone) || !okEmail(email)) return no('bad_walk');
      if (!f.ok) return no('need_ok');
      const { at, part } = now();
      const same = loadChecks(pass.run, pass.day).find((x) => x.walkIn && x.walkIn.phone === phone && x.part === part);
      if (same) return ok(doneOf(same, null, true));
      const rec: CheckRec = { name, at, part, by: 'self', walkIn: { co: f.co.trim().slice(0, 200), phone, email }, ok: true };
      if (f.pre.trim()) rec.pre = f.pre.trim().slice(0, PRE_MAX);
      addCheck(pass.run, pass.day, rec);
      return ok(doneOf(rec, null, false));
    },
  };
}

// ---------------------------------------------------------------- the day's list, as the old form's sheet

/** The headings of the team's day-of Google Form, in its order, and what the team adds: who checked them in, and the
 *  name as registered when the attendee corrected it at the door. */
export const CHECK_CSV_HEAD = [
  'วันที่', 'เวลา', 'คำนำหน้าชื่อ', 'ชื่อ - นามสกุล', 'เบอร์โทรศัพท์', 'อีเมล ผู้เข้าร่วมอบรม', 'ชื่อสถานที่ทำงาน/บริษัท/องค์กร', 'รอบเวลาเข้าร่วมอบรม',
  'การบันทึก/เผยแพร่รูปภาพและวีดีโอ', 'เช็กอินโดย', 'ชื่อตามใบสมัคร (ถ้าแก้)', 'ลงทะเบียน',
];

/** A day's check-ins as a CSV the old form's sheet would have had (the earliest first), for the course hours. */
export function checkCsv(date: string, two: boolean, time: string, recs: CheckRec[], ppl: Seat[]): string {
  const lines = [CHECK_CSV_HEAD.map(csvCell).join(',')];
  [...recs].sort((a, b) => a.part - b.part || a.at.localeCompare(b.at)).forEach((x) => {
    const p = x.walkIn ? null : ppl.find((y) => (x.pid ? y.id === x.pid : y.name === x.name)) || null;
    const name = x.fix?.name || bareName(x.name);
    lines.push([
      csvCell(date), csvCell(x.at), csvCell(x.pre || p?.pre || ''), csvCell(name), csvPhone(x.walkIn?.phone || p?.phone || ''),
      csvCell(x.fix?.email || x.walkIn?.email || p?.email || ''), csvCell(x.walkIn ? x.walkIn.co : p?.o.payer || ''), csvCell(partTh(two, x.part, time)),
      csvCell(x.ok ? 'รับทราบ' : ''), csvCell(x.by === 'self' ? 'สแกนเอง' : 'ทีมเช็กอินให้'), csvCell(x.fix?.name ? bareName(x.name) : ''),
      csvCell(x.walkIn ? 'หน้างาน' : 'ลงทะเบียนล่วงหน้า'),
    ].join(','));
  });
  return lines.join('\r\n');
}

// ---------------------------------------------------------------- a stored run: the team script answers

type Post = (url: string, body: Record<string, unknown>) => Promise<Record<string, unknown>>;
const ERRS: CiErr[] = ['bad_pass', 'closed', 'not_found', 'need_ok', 'bad_email', 'bad_walk', 'busy'];
const KINDS: MatKind[] = ['slide', 'doc', 'sheet', 'form', 'link'];
const txt = (x: unknown, n = 200) => (typeof x === 'string' ? x.slice(0, n) : '');

/** The run as the script answers it (ci_open, and every other ci_ action with it). */
function runOfReply(x: unknown): CiRun | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const st = o.st === 'ok' || o.st === 'early' || o.st === 'over' ? o.st : null;
  if (!st || !/^\d{4}-\d{2}-\d{2}$/.test(txt(o.date))) return null;
  return { name: txt(o.name, 120), venue: txt(o.venue), date: txt(o.date), day: Number(o.day) || 1, two: !!o.two, time: txt(o.time, 40), st, part: o.two && o.part === 1 ? 1 : 0 };
}
function docsOfReply(x: unknown, link: boolean): DocLink[] {
  return (Array.isArray(x) ? x : []).slice(0, 12).flatMap((m): DocLink[] => {
    if (!m || typeof m !== 'object') return [];
    const o = m as Record<string, unknown>;
    const t = txt(o.t, 120), url = txt(o.url, 500), kind = KINDS.includes(o.kind as MatKind) ? (o.kind as MatKind) : 'link';
    if (!t) return [];
    if (!link) return [{ t, kind }];
    return /^https:\/\/[^\s"<>]+$/.test(url) ? [{ t, kind, url }] : [];
  });
}
function doneOfReply(x: unknown): CiDone | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (!/^\d{2}:\d{2}$/.test(txt(o.at))) return null;
  const d: CiDone = {
    at: txt(o.at), part: o.part === 1 ? 1 : 0, name: bareName(txt(o.name, 120)), table: typeof o.table === 'number' ? o.table : null, due: !!o.due,
    mats: docsOfReply(o.mats, true), later: docsOfReply(o.later, false),
  };
  if (txt(o.pre, PRE_MAX)) d.pre = txt(o.pre, PRE_MAX);
  if (txt(o.em, 120)) d.em = txt(o.em, 120);
  if (o.walk) d.walk = true;
  if (o.again) d.again = true;
  return d;
}

/**
 * A stored run's desk: every step asks the team script (team-sync/Code.gs ci_*), which checks the day's key and the
 * time, finds the attendee and writes the check-in. `post`: the team script's transport (lib/teamSync.ts
 * fetchTransport); a failure to reach it is 'offline'.
 */
export function remoteDesk(pass: Pass, url: string, post: Post): Desk {
  const base = { run: pass.run, day: pass.day, key: pass.key };
  const ask = async <T>(action: string, extra: Record<string, unknown>, read: (r: Record<string, unknown>) => T | null): Promise<CiRes<T>> => {
    if (!url) return { ok: false, error: 'offline' };
    let r: Record<string, unknown>;
    try {
      r = await post(url, { action, ...base, ...extra });
    } catch {
      return { ok: false, error: 'offline' };
    }
    if (!r || r.ok !== true) return { ok: false, error: ERRS.includes(r?.error as CiErr) ? (r.error as CiErr) : 'offline' };
    const v = read(r);
    return v == null ? { ok: false, error: 'offline' } : { ok: true, v };
  };
  const form = (f: CiForm) => ({ pre: f.pre.trim().slice(0, PRE_MAX), name: bareName(f.name), email: f.email.trim(), ok: f.ok });
  return {
    first: null,
    open: () => ask('ci_open', {}, (r) => runOfReply(r.run)),
    find: (c) =>
      ask('ci_find', { c }, (r) => {
        if (r.d) {
          const done = doneOfReply(r.d);
          return done ? { done } : null;
        }
        const p = (r.p || null) as Record<string, unknown> | null;
        return p ? { who: { pre: txt(p.pre, PRE_MAX), name: bareName(txt(p.name, 120)), co: txt(p.co), em: txt(p.em, 120) } } : null;
      }),
    check: (c, f) => ask('ci_check', { c, ...form(f) }, (r) => doneOfReply(r.d)),
    walk: (f) => ask('ci_walk', { ...form(f), phone: normContact(f.phone), co: f.co.trim().slice(0, 200) }, (r) => doneOfReply(r.d)),
  };
}
