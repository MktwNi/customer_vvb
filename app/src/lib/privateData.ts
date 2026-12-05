/**
 * เบอร์โทรและอีเมลของทะเบียน เปิดเฉพาะคนที่เข้าสู่ระบบ (owner, Dec 2569, option ก: "ซ่อนเฉพาะข้อมูลติดต่อ"). The public
 * data files (gcc.json, gcc-certs.json, gcc-detail/) are on the open web; the phone numbers and email addresses in them
 * move into the team's records instead, pdata/<n> (written with set.users, read by every account of the team), and
 * are laid back onto the registry here (core.build, core.getDetail) for whoever has them.
 *
 * What they cover, as the public files have them:
 *   co: a registry row (gcc.json, by its id) → [phone, email]
 *   ce: a certificate row (gcc-certs.json, by its place in the file) → [its cert number, phone, email]; laid back
 *       only while the row there is still that certificate
 *   fa: a company's factory rows (gcc-detail/<n>.json, f) → [place, registration number, phone, x6]; the same check
 */
import type { Dataset } from './types';

export interface PrivRec {
  v: 1;
  /** part n of `of`, all of one import (`set`) */
  n: number;
  of: number;
  set: string;
  asOf: string;
  co: Record<string, [string, string]>;
  ce: Record<string, [string, string, string]>;
  fa: Record<string, [number, string, string, string][]>;
  at: string;
  by: string;
}
export interface Priv {
  co: Map<number, [string, string]>;
  ce: Map<number, [string, string, string]>;
  fa: Map<number, Map<number, [string, string, string]>>;
  set: string;
  asOf: string;
  parts: number;
  of: number;
}

/** Where the public files keep them: gcc.json columns, gcc-certs.json columns, a factory row's places. */
export const CO_PHONE = 21, CO_EMAIL = 22;
export const CE_CERT = 1, CE_PHONE = 16, CE_EMAIL = 17;
export const FA_REG = 1, FA_PHONE = 5, FA_X6 = 6;
/** A part's value stays well under what one cell of the team's sheet holds (teamSync SHEET_VALUE_MAX). */
export const PART_MAX = 38000;
export const PARTS_MAX = 40;

const str = (x: unknown, n = 200) => (typeof x === 'string' ? x.slice(0, n) : '');
const isRec = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** A part read from the team: null when it does not read as one; entries that do not read are left out. */
export function toPrivRec(v: unknown): PrivRec | null {
  if (!isRec(v) || v.v !== 1 || !Number.isInteger(v.n) || !Number.isInteger(v.of) || (v.of as number) < 1 || (v.of as number) > PARTS_MAX) return null;
  if ((v.n as number) < 0 || (v.n as number) >= (v.of as number) || !str(v.set, 40)) return null;
  const co: PrivRec['co'] = {}, ce: PrivRec['ce'] = {}, fa: PrivRec['fa'] = {};
  if (isRec(v.co)) for (const [k, x] of Object.entries(v.co)) if (/^\d+$/.test(k) && Array.isArray(x)) co[k] = [str(x[0]), str(x[1])];
  if (isRec(v.ce)) for (const [k, x] of Object.entries(v.ce)) if (/^\d+$/.test(k) && Array.isArray(x) && str(x[0])) ce[k] = [str(x[0]), str(x[1]), str(x[2])];
  if (isRec(v.fa))
    for (const [k, xs] of Object.entries(v.fa)) {
      if (!/^\d+$/.test(k) || !Array.isArray(xs)) continue;
      const rows = xs.filter((x): x is unknown[] => Array.isArray(x) && Number.isInteger(x[0]) && (x[0] as number) >= 0).map((x) => [x[0] as number, str(x[1], 40), str(x[2]), str(x[3])] as [number, string, string, string]);
      if (rows.length) fa[k] = rows;
    }
  return { v: 1, n: v.n as number, of: v.of as number, set: str(v.set, 40), asOf: str(v.asOf, 20), co, ce, fa, at: str(v.at, 40), by: str(v.by, 80) };
}

/** The team's parts as one: those of the latest import (its `set`); null when there are none. */
export function mergePriv(recs: Record<string, PrivRec> | undefined): Priv | null {
  const all = Object.values(recs || {});
  if (!all.length) return null;
  const set = all.map((r) => r.set).sort().pop()!;
  const mine = all.filter((r) => r.set === set);
  const p: Priv = { co: new Map(), ce: new Map(), fa: new Map(), set, asOf: mine[0].asOf, parts: new Set(mine.map((r) => r.n)).size, of: mine[0].of };
  for (const r of mine) {
    for (const [k, x] of Object.entries(r.co)) p.co.set(+k, x);
    for (const [k, x] of Object.entries(r.ce)) p.ce.set(+k, x);
    for (const [k, xs] of Object.entries(r.fa)) {
      const m = p.fa.get(+k) || new Map();
      xs.forEach(([i, reg, ph, x6]) => m.set(i, [reg, ph, x6]));
      p.fa.set(+k, m);
    }
  }
  return p;
}

/** How many phone numbers and email addresses the public files still have (0 once they are taken out). */
export function publicContacts(base: Pick<Dataset, 'rows' | 'certs'>): number {
  let n = 0;
  for (const r of base.rows) if (r[CO_PHONE] || r[CO_EMAIL]) n++;
  for (const r of (base.certs || []) as unknown[][]) if (Array.isArray(r) && (r[CE_PHONE] || r[CE_EMAIL])) n++;
  return n;
}

/**
 * The parts to keep for the team, from the registry as loaded (its rows and certificates) and its detail files (every
 * block, by raw id): each under PART_MAX as JSON. `set` names the import (its time), so a later one replaces it whole.
 */
export function packPriv(base: Pick<Dataset, 'rows' | 'certs' | 'asOf'>, details: Record<string, Record<string, unknown[][]>>, set: string): Omit<PrivRec, 'at' | 'by'>[] {
  type Entry = ['co', string, [string, string]] | ['ce', string, [string, string, string]] | ['fa', string, [number, string, string, string][]];
  const es: Entry[] = [];
  for (const r of base.rows) if (r[CO_PHONE] || r[CO_EMAIL]) es.push(['co', String(r[0]), [str(r[CO_PHONE]), str(r[CO_EMAIL])]]);
  ((base.certs || []) as unknown[][]).forEach((r, i) => {
    if (Array.isArray(r) && (r[CE_PHONE] || r[CE_EMAIL])) es.push(['ce', String(i), [str(r[CE_CERT]), str(r[CE_PHONE]), str(r[CE_EMAIL])]]);
  });
  for (const [id, d] of Object.entries(details)) {
    const rows = (d.f || []).map((x, i) => [i, str(x[FA_REG], 40), str(x[FA_PHONE]), str(x[FA_X6])] as [number, string, string, string]).filter((x) => x[2] || x[3]);
    if (rows.length) es.push(['fa', id, rows]);
  }
  const parts: Omit<PrivRec, 'at' | 'by' | 'n' | 'of'>[] = [];
  let cur = { v: 1 as const, set, asOf: base.asOf || '', co: {}, ce: {}, fa: {} } as Omit<PrivRec, 'at' | 'by' | 'n' | 'of'>;
  let size = 200;
  for (const [kind, k, x] of es) {
    const add = JSON.stringify(k).length + JSON.stringify(x).length + 2;
    if (size + add > PART_MAX && size > 200) {
      parts.push(cur);
      cur = { v: 1, set, asOf: base.asOf || '', co: {}, ce: {}, fa: {} };
      size = 200;
    }
    (cur[kind] as Record<string, unknown>)[k] = x;
    size += add;
  }
  if (size > 200 || !parts.length) parts.push(cur);
  return parts.map((p, n) => ({ ...p, n, of: parts.length }));
}

/** A factory row with its phone back (core.getDetail): the same row when the team has nothing for it. */
export function factoryRow(p: Priv | null, id: number, i: number, x: unknown[]): unknown[] {
  const e = p?.fa.get(id)?.get(i);
  if (!e || e[0] !== str(x[FA_REG], 40) || (x[FA_PHONE] && x[FA_X6])) return x;
  const y = x.slice();
  if (!y[FA_PHONE]) y[FA_PHONE] = e[1];
  if (!y[FA_X6]) y[FA_X6] = e[2];
  return y;
}
