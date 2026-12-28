/**
 * TGO's CFO certificates as the app's review queue keeps them: one record per certificate, the same key in every browser,
 * and the values TGO's lists write in several ways (ids, dates, province names) read as one. They come in from files
 * (lib/tgoFile.ts, lib/registryXlsx.ts). Until 28 Dec 2569 the app also pulled TGO's list from the web itself; the records
 * that pull made are still among the team's, so what reads a record here reads those too.
 */
import { pad } from './format';

export interface TgoItem {
  cert: string; act: string; org: string; branch: string; prov: string; apBE: string; exBE: string; ap: string; ex: string; fy: string; id: string;
  /** missing on a record made from TGO's list page, which has no details */
  addr?: string; zip?: string; changwat?: string; ind?: string; size?: string; s1?: number | null; s2?: number | null; s3?: number | null;
}

/** A certificate in the shared review queue (tgo/<id>): 'p' waits for a decision, 'a' is accepted (its company and
 *  certificate are in the registry), 'r' is rejected (kept, so a later file never adds it again). */
export type TgoSt = 'p' | 'a' | 'r';
export interface TgoRec extends TgoItem { st: TgoSt; gid: number | null; by: string; at: string; note: string }
/** Where a waiting certificate goes when it is accepted: to the company `gid`. Without one: `same` are the companies that have its
 *  organisation's name, for a person to say which; `lost`: its company was not found, and none is made for it (a sheet's row);
 *  neither: a new company is made. */
export interface TgoPlace { gid: number | null; same: number[]; lost: boolean }
/** A row of the queue. `gid` of an accepted one: the company it went to; a rejected one has none. */
export interface TgoRow extends TgoPlace { rid: string; rec: TgoRec }

/** The last daily file saved (lib/tgoFile.ts), for the whole team, kept beside the queue as tgo/_file: the day its data was
 *  pulled, when and by whom it was saved, and what it did (certificates into the registry, certificates to the queue,
 *  companies whose contacts it added to). */
export const TGO_FILE = '_file';
export interface TgoFileRec { d: string; at: string; by: string; a: number; p: number; c: number }
/** The record as the team stores it, read tolerantly; null when it is not one. */
export function toTgoFileRec(v: unknown): TgoFileRec | null {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || typeof o.d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.d) || typeof o.at !== 'string') return null;
  const n = (x: unknown) => (typeof x === 'number' && isFinite(x) ? x : 0);
  return { d: o.d, at: o.at, by: typeof o.by === 'string' ? o.by : '', a: n(o.a), p: n(o.p), c: n(o.c) };
}

/** An id as the sheet shows it: "32,040", 32040, "32040.0" → "32040". */
export const idOf = (v: unknown) => String(v ?? '').trim().replace(/,/g, '').replace(/\.0+$/, '');

/** A date as yyyy-mm-dd (Bangkok's calendar day): yyyy-mm-dd as is; dd/mm/yyyy (Buddhist or Gregorian year); a JSON or
 *  Date string with a zone (read as the Bangkok day, UTC+7); a clock time without a zone as its own day. '' if unknown. */
export function dateOf(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dm = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (dm) return be2iso(s);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) return s.slice(0, 10);
  const t = Date.parse(s);
  if (isNaN(t)) return '';
  const zoned = /(Z|GMT[+-]\d{4}|UTC|[+-]\d{2}:?\d{2})\s*(\(.*\))?$/.test(s);
  const d = zoned ? new Date(t + 7 * 36e5) : new Date(t);
  const part = zoned ? [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()] : [d.getFullYear(), d.getMonth() + 1, d.getDate()];
  return `${part[0]}-${pad(part[1])}-${pad(part[2])}`;
}

/** A short, deterministic hash of a text (two 32-bit hashes, base 36): the same value in every browser. */
export function shortHash(s: string): string {
  let a = 0x811c9dc5, b = 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x2c1b3c6d) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}
/** The queue key of a certificate: its TGO id, else a short hash of its certificate no. + organisation (a sheet
 *  key holds 500 characters, and a Thai organisation name takes up to nine per character once encoded). */
export const ridOf = (it: Pick<TgoItem, 'id' | 'cert' | 'org'>) => (it.id ? it.id : 'h' + shortHash(key(it.cert, it.org)));

/** A queue record as the sheet or this browser stores it, read tolerantly; null when it is not one. */
export function toTgoRec(v: unknown): TgoRec | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const st = o.st === 'p' || o.st === 'a' || o.st === 'r' ? o.st : null;
  if (!st || typeof o.cert !== 'string' || typeof o.org !== 'string') return null;
  const s = (x: unknown) => (x == null ? '' : String(x));
  const sh = (x: unknown) => (typeof x === 'number' && isFinite(x) ? x : null);
  const out: TgoRec = {
    st, gid: typeof o.gid === 'number' && isFinite(o.gid) ? o.gid : null, by: s(o.by), at: s(o.at), note: s(o.note),
    cert: o.cert, act: s(o.act), org: o.org, branch: s(o.branch), prov: s(o.prov), apBE: s(o.apBE), exBE: s(o.exBE), ap: s(o.ap), ex: s(o.ex), fy: s(o.fy), id: s(o.id),
  };
  if (o.addr != null) Object.assign(out, { addr: s(o.addr), zip: s(o.zip), changwat: s(o.changwat), ind: s(o.ind), size: s(o.size), s1: sh(o.s1), s2: sh(o.s2), s3: sh(o.s3) });
  return out;
}

/** TGO's lists say "กรุงเทพฯ"; the registry's dictionaries spell it out. */
export const provName = (s: string) => {
  const t = String(s || '').replace(/^จ(?:\.|ังหวัด)\s*/, '').trim();
  return /^(กรุงเทพฯ|กรุงเทพ|กทม\.?)$/.test(t) ? 'กรุงเทพมหานคร' : t;
};

/** "31/08/2569" (Buddhist or Gregorian year) → "2026-08-31" */
const be2iso = (s: string) => {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s || '');
  if (!m) return '';
  let y = +m[3];
  if (y > 2400) y -= 543;
  return `${y}-${pad(m[2])}-${pad(m[1])}`;
};
// a repeated บริษัท prefix counts once, as a sheet's organisation name is read (core fixName), so both sources key alike
export const normOrg = (s: string) => String(s || '').trim().replace(/^(บริษัท\s*)+(?=บริษัท)/, '').replace(/\s+/g, '').toLowerCase();
export const key = (cert: string, org: string) => String(cert || '').replace(/\s+/g, '').toUpperCase() + '|' + normOrg(org);
/** A certificate's number; '' for what TGO's list has in its place when there is none ("-", a name): nothing with a digit. */
export const certNo = (cert: string) => (/\d/.test(cert) ? cert : '');
/** What a certificate lacks for the registry, in words; none when it is whole. A file takes only a whole one in by itself, and the
 *  review queue says what a person has to look at in the others. */
export function certFaults(it: Pick<TgoItem, 'cert' | 'ap' | 'ex'>): string[] {
  const out = [];
  if (!certNo(it.cert)) out.push('ไม่มีเลขที่ใบรับรอง');
  if (!it.ap) out.push('ไม่มีวันที่อนุมัติ');
  if (!it.ex) out.push('ไม่มีวันที่หมดอายุ');
  if (it.ap && it.ex && it.ex <= it.ap) out.push(it.ex === it.ap ? 'วันที่หมดอายุเป็นวันเดียวกับวันที่อนุมัติ' : 'วันที่หมดอายุมาก่อนวันที่อนุมัติ');
  return out;
}
/** A certificate as a list on screen names it: its number, or without one its web id. */
export const certName = (it: Pick<TgoItem, 'cert' | 'id'>) => certNo(it.cert) || 'ไม่มีเลขที่ใบรับรอง' + (it.id ? ` (รหัสเว็บ ${it.id})` : '');
/** What tells one certificate of TGO's list from another: its number and organisation, or without a number its web id. */
export const listKey = (it: Pick<TgoItem, 'cert' | 'org' | 'id'>) => (it.id && !certNo(it.cert) ? 'id|' + it.id : key(it.cert, it.org));
