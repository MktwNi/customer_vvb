import { normContact, okEmail, realKey, type Seat } from './evCheckin';
import type { AttendRow, CertDoc } from './evCert';
import { CERT_HASH_MAX, type CertFile, type CertGive, type CertRec, type Signer } from './evStore';

/**
 * ใบประกาศ the attendees download themselves (owner, Dec 10 2569: "เราจะให้คนที่มาอบรมเข้ามาดาวน์โหลดได้ยังไง", then
 * "ทำต่อทั้งหมด" on ลิงก์โหลดเอง). Once the run is over the team opens its certificates and sends one link to everyone
 * (e-mail, LINE, a QR on the last slide): #cert=<run>.<key>, the key made from the run's secret as a day's check-in key
 * is (only accounts that see คอร์สอบรม can make it). An attendee opens it on their phone, types the phone number or
 * e-mail they registered with, and gets their own certificate: made there from what it says (as พิมพ์จากระบบ prints
 * it), or the page of the file the team made outside (a PDF of its own, cut from the attached file when the team opened
 * the link). The team script answers (team-sync/Code.gs ci_cert), and only while the team keeps the link open.
 *
 * What the script is given, a record a certificate (lib/evStore.ts CertRec): what it says and only hashes of the
 * contacts it is found by, so the phone numbers and e-mails stay in the registrations.
 */

export interface CertPass { run: string; key: string }

/** A run's certificate key (team-sync/Code.gs ccKey_): a day key made with 'cert' in place of the date. */
export const ccKey = (ck: string, run: string) => realKey(ck, run, 'cert');
/** The link the team sends: this copy of the site, its certificate page. */
export const certLink = async (base: string, run: { id: string; ck: string }) => `${base.replace(/#.*$/, '')}#cert=${run.id}.${await ccKey(run.ck, run.id)}`;
/** An opened link: the run and its key (the script checks it). */
export function parseCertPass(hash: string): CertPass | null {
  const m = /^#cert=([A-Za-z0-9_-]{1,40})\.([A-Za-z0-9_-]{12})$/.exec(hash.trim());
  return m ? { run: m[1], key: m[2] } : null;
}

/** A contact as a certificate is found by it (team-sync/Code.gs ccHash_): an e-mail in full, a phone number by its last 9
 *  digits, hashed with the run's secret. `c` as normContact makes it. */
export async function contactHash(ck: string, run: string, c: string): Promise<string> {
  const n = c.includes('@') ? c : c.slice(-9);
  const d = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ck}|${run}|c|${n}`)));
  return btoa(String.fromCharCode(...d)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 16);
}

/** The contacts a row's certificate is found by: the registration's phone and e-mail, the e-mail confirmed at the door,
 *  a walk-in's phone; each as normContact makes it, those that read only. */
export function contactsOf(row: AttendRow, ppl: Seat[]): string[] {
  const p = row.walk ? null : ppl.find((x) => x.id === row.k);
  const raw = row.walk ? [row.k.slice(1), row.cert.email] : [p?.phone || '', p?.email || '', row.cert.email];
  const out = raw.map((x) => normContact(x || '')).filter((c) => (c.includes('@') ? okEmail(c) : c.length >= 9 && c.length <= 15));
  return [...new Set(out)].slice(0, CERT_HASH_MAX);
}

/** What every certificate of the run says alike. */
export const docOf = (d: CertDoc | undefined, signers: Signer[]): CertGive['doc'] => ({
  course: d?.course || '', batch: d?.batch || '', when: d?.when || '', where: d?.where || '', issued: d?.issued || '', signers: signers.map((s) => ({ ...s })),
});

export interface GiveItem { k: string; rec: CertRec }
/** The certificates to give out, and who cannot get theirs this way: no phone or e-mail to be found by (`noContact`),
 *  or no page of the attached file (`noPage`, src 'file'). `docs` and `rows` as the print makes them (those who passed). */
export interface GivePlan { src: CertGive['src']; doc: CertGive['doc']; list: GiveItem[]; noContact: string[]; noPage: string[] }
export async function givePlan(run: { id: string; ck: string }, rows: AttendRow[], docs: CertDoc[], ppl: Seat[], signers: Signer[], src: CertGive['src'], cf?: CertFile): Promise<GivePlan> {
  const plan: GivePlan = { src, doc: docOf(docs[0], signers), list: [], noContact: [], noPage: [] };
  for (const d of docs) {
    const row = rows.find((x) => x.k === d.k);
    if (!row) continue;
    const pg = src === 'file' ? cf?.map[d.k] : undefined;
    if (src === 'file' && !pg) {
      plan.noPage.push(d.name);
      continue;
    }
    const cs = contactsOf(row, ppl);
    if (!cs.length) {
      plan.noContact.push(d.name);
      continue;
    }
    const h = [...new Set(await Promise.all(cs.map((c) => contactHash(run.ck, run.id, c))))];
    const rec: CertRec = { h, name: d.name, en: d.en, hours: d.hours, no: d.no };
    if (pg) rec.pg = pg;
    plan.list.push({ k: d.k, rec });
  }
  return plan;
}

const sameRec = (a: CertRec, b: CertRec) =>
  a.name === b.name && a.en === b.en && a.hours === b.hours && a.no === b.no && (a.pg || 0) === (b.pg || 0) && a.h.length === b.h.length && a.h.every((x, i) => x === b.h[i]);
const sameDoc = (a: CertGive['doc'], b: CertGive['doc']) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What opening (or bringing up to date) the link changes: the records to write (new or changed), those to take away
 * (no longer passing, no contact left), and which need their page's PDF made and sent again (src 'file': a new record,
 * another page, another attached file, or one never sent). Nothing when all is as given out already.
 */
export function giveDiff(plan: GivePlan, had: Record<string, CertRec>, cg: CertGive | undefined, cf?: CertFile) {
  const newFile = plan.src === 'file' && (!cg || cg.src !== 'file' || cg.fid !== cf?.id);
  const put = plan.list.filter((x) => !had[x.k] || !sameRec(had[x.k], x.rec) || (plan.src === 'file' && (newFile || !had[x.k].f)) || (plan.src === 'sys' && !!had[x.k].f));
  const upload = plan.src === 'file' ? put.map((x) => x.k) : [];
  const drop = Object.keys(had).filter((k) => !plan.list.some((x) => x.k === k));
  return { put, upload, drop, doc: !cg || cg.src !== plan.src || !sameDoc(cg.doc, plan.doc) || newFile };
}
/** The link is open and what it hands out is no longer what the attendance says (a name corrected, someone now passing,
 *  new signers, another attached file): the team brings it up to date. */
export function giveStale(plan: GivePlan, had: Record<string, CertRec>, cg: CertGive | undefined, cf?: CertFile): boolean {
  if (!cg?.on) return false;
  const d = giveDiff(plan, had, cg, cf);
  return d.doc || d.put.length > 0 || d.drop.length > 0;
}

// ---------------------------------------------------------------- the attendee's page asks the team script

export type CcErr = 'bad_pass' | 'closed' | 'not_found' | 'not_ready' | 'busy' | 'offline';
export type CcRes<T> = { ok: true; v: T } | { ok: false; error: CcErr; run?: CcRun };
/** The run as the attendee's page shows it. */
export interface CcRun { name: string; course: string; when: string; src: 'sys' | 'file' }
/** A certificate a contact found: what it says on it; `file`, made outside (its PDF is asked for on its own). */
export interface CcCert { k: string; name: string; en: string; hours: string; no: string; file: boolean }
export interface CcFound { certs: CcCert[]; doc: CertGive['doc'] }
type Post = (url: string, body: Record<string, unknown>) => Promise<Record<string, unknown>>;
const ERRS: CcErr[] = ['bad_pass', 'closed', 'not_found', 'not_ready', 'busy'];
const txt = (x: unknown, n = 200) => (typeof x === 'string' ? x.slice(0, n) : '');

function runOf(x: unknown): CcRun | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const o = x as Record<string, unknown>;
  return { name: txt(o.name, 120), course: txt(o.course), when: txt(o.when, 120), src: o.src === 'file' ? 'file' : 'sys' };
}
function foundOf(r: Record<string, unknown>): CcFound | null {
  if (!Array.isArray(r.certs) || !r.doc || typeof r.doc !== 'object') return null;
  const d = r.doc as Record<string, unknown>;
  const certs = (r.certs as unknown[]).slice(0, 20).flatMap((c): CcCert[] => {
    if (!c || typeof c !== 'object') return [];
    const o = c as Record<string, unknown>;
    const k = txt(o.k, 41), name = txt(o.name, 160);
    return /^[A-Za-z0-9_-]{1,41}$/.test(k) && name ? [{ k, name, en: txt(o.en, 120), hours: txt(o.hours, 40), no: txt(o.no, 40), file: o.file === 1 || o.file === true }] : [];
  });
  const signers = (Array.isArray(d.signers) ? d.signers : []).slice(0, 2).flatMap((s): Signer[] => {
    const o = (s || {}) as Record<string, unknown>;
    return txt(o.name, 80) ? [{ name: txt(o.name, 80), title: txt(o.title, 80) }] : [];
  });
  return certs.length ? { certs, doc: { course: txt(d.course), batch: txt(d.batch, 40), when: txt(d.when, 120), where: txt(d.where, 220), issued: txt(d.issued, 80), signers } } : null;
}
function blobOf(b64: string, mime: string): Blob {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: mime });
}

/** What the attendee's page asks the team script: the run, the certificates of a contact, the PDF of one. */
export interface CertDesk {
  open(): Promise<CcRes<CcRun>>;
  find(c: string): Promise<CcRes<CcFound>>;
  file(c: string, k: string): Promise<CcRes<{ blob: Blob; name: string }>>;
}
/** `post`: the team script's transport (lib/teamSync.ts fetchTransport); a failure to reach it is 'offline'. */
export function certDesk(pass: CertPass, url: string, post: Post): CertDesk {
  const ask = async <T>(extra: Record<string, unknown>, read: (r: Record<string, unknown>) => T | null): Promise<CcRes<T>> => {
    if (!url) return { ok: false, error: 'offline' };
    let r: Record<string, unknown>;
    try {
      r = await post(url, { action: 'ci_cert', run: pass.run, key: pass.key, ...extra });
    } catch {
      return { ok: false, error: 'offline' };
    }
    if (!r || r.ok !== true) {
      const error = ERRS.includes(r?.error as CcErr) ? (r.error as CcErr) : 'offline';
      return { ok: false, error, run: runOf(r?.run) };
    }
    const v = read(r);
    return v == null ? { ok: false, error: 'offline' } : { ok: true, v };
  };
  return {
    open: () => ask({}, (r) => runOf(r.run) || null),
    find: (c) => ask({ c: normContact(c) }, foundOf),
    file: (c, k) =>
      ask({ c: normContact(c), k }, (r) => {
        const f = (r.file || null) as Record<string, unknown> | null;
        if (!f || typeof f.data !== 'string') return null;
        const blob = blobOf(f.data, 'application/pdf');
        return blob.size === Number(f.size) ? { blob, name: txt(f.name, 200) || 'ใบประกาศ.pdf' } : null;
      }),
  };
}
