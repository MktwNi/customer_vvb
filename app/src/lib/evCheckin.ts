import { addDays, daysBetween } from './format';
import { ns } from './uat';
import type { Attendee, Order, Run } from './event';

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
 * Phase 1 (UAT, sample runs): the key is made here and check-ins are kept in this browser, so the team's screen counts
 * the scans made in another tab of the same browser only. Real runs need the team sheet to keep runs and check-ins and
 * to answer the attendee's page, which is open to anyone with the QR (no sign-in).
 */

export interface Pass { run: string; day: number; key: string }
export type PassState = 'ok' | 'early' | 'over' | 'bad';
/** Who checked in: one of the run's attendees, or a walk-in (registered at the door, to pay there). */
export interface CheckRec {
  name: string; at: string; part: 0 | 1; by: 'self' | 'staff';
  walkIn?: { co: string; phone: string };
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

export function parsePass(hash: string): Pass | null {
  const m = /^#checkin=([a-z0-9-]+)\.(\d{1,2})\.([a-z0-9]{7})$/i.exec(hash.trim());
  return m ? { run: m[1], day: +m[2], key: m[3].toLowerCase() } : null;
}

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
