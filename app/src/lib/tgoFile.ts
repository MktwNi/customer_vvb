/**
 * The team lead's daily TGO file (OneDrive "รายชื่อ อบก. (TGO)", the workbook with the sheet "องค์กร CFO"): every CFO
 * certificate TGO's site lists, and for the organisations looked up so far their phone numbers, e-mails, web site, LINE and
 * Facebook, each with where it was found.
 *
 * The certificates are read as the feed's rows are (tgoSync.ts), so one certificate is one record whichever way it came in.
 * What a file does is planned here (planTgoFile) and saved by the engine (applyTgoFile):
 *  - a new certificate of the one registry company with its organisation's name goes straight into the registry; any other
 *    (a new organisation, a name two companies have, a row without a number or a date) waits in the review queue for a person;
 *  - contacts only add: an empty field is filled, a new number or address goes after the ones the company has, nothing is
 *    replaced, and what a person took out is not put back;
 *  - a number or address that sits on companies with unrelated names is left out (the search took one company's site for
 *    another's), and listed.
 * The contacts are for the signed-in team only: they are saved to the team's records, never to the web's public files.
 */
import { fmtN } from './format';
import { SHEET_FILE, branchOfName, importNameKey, sheetGrid, type XlsxInput } from './registryXlsx';
import { dateOf, idOf, key, provName, type TgoItem } from './tgoSync';

/** A value and where the file says it was found ("เว็บบริษัท", "เว็บหางาน", …; '' when it does not say). */
export interface Src { v: string; src: string }
export interface FileContact { phones: Src[]; emails: Src[]; web: string; line: string; fb: string }
/** One certificate of the file; `ct`: its organisation's contacts, null when none were found. */
export interface FileRow { rowNo: number; it: TgoItem; ct: FileContact | null }
/** `pulled`: the day the file's data was taken from TGO's site (ISO); `skipped`: rows with no number or no organisation. */
export interface TgoFile { rows: FileRow[]; pulled: string; skipped: number }

/* ---------- numbers and addresses ---------- */

/** A Thai phone number as its digits, however it is written: 9 for a landline (02…, 03…–05…, 07…), 10 for a mobile (06, 08,
 *  09). +66 is 0; an extension and the end of a range ("0-2000-1234-9") are left off. '' when it is not a whole number. */
export function phoneKey(s: string): string {
  let d = String(s ?? '').split(/ต่อ|ext\.?|#|x(?=\s*\d)/i)[0].replace(/\D/g, '');
  if (/^66/.test(d)) d = '0' + d.slice(2).replace(/^0/, '');
  return /^0[2-57]\d{7}/.exec(d)?.[0] ?? /^0[689]\d{8}/.exec(d)?.[0] ?? '';
}
/** A phoneKey as it is written on screen: 02-000-1234, 038-000-123, 081-000-1234. */
export const phoneText = (k: string) => k.replace(/^(02|0\d\d)(\d{3})(\d+)$/, '$1-$2-$3');
/** An e-mail address in lower case, to compare; '' when it is not one whole address. */
export function emailKey(s: string): string {
  const t = String(s ?? '').trim();
  return /^[^\s@|,;<>"]+@[^\s@|,;<>"]+\.[^\s@|,;<>".]+$/.test(t) ? t.toLowerCase() : '';
}
/** Every number and address a company's contact text holds, as keys ("a | b", "a, b", "a / b"). */
export const contactKeys = {
  phones: (s: string) => String(s ?? '').split(/[|,/;\n]/).map(phoneKey).filter(Boolean),
  emails: (s: string) => String(s ?? '').split(/[|,;\s]/).map(emailKey).filter(Boolean),
};
const httpUrl = (s: string) => (/^https?:\/\/[^\s"'<>]+$/i.test(s) && s.length <= 300 ? s : '');
/** The page of a LINE id ("@example") or LINE link; '' for anything else. */
export function lineHref(s: string): string {
  const t = s.trim();
  if (/^@[\w.-]{2,40}$/.test(t)) return 'https://line.me/R/ti/p/' + encodeURIComponent(t);
  return /^https:\/\/(lin\.ee|line\.me|page\.line\.me)\//i.test(t) ? httpUrl(t) : '';
}
/** The secure link of a Facebook or Instagram page, typed with or without https; '' for anything else. */
export function socialHref(s: string): string {
  const t = 'https://' + s.trim().replace(/^https?:\/\//i, '');
  return /^https:\/\/([\w-]+\.)*(facebook\.com|fb\.com|instagram\.com)\/./i.test(t) ? httpUrl(t) : '';
}

/* ---------- reading ---------- */

const COLS = {
  cert: 'เลขที่ใบรับรอง', fy: 'ปีงบประมาณ', act: 'ชื่อ/กิจกรรมที่ขอรับรอง', org: 'บริษัท/องค์กร', prov: 'จังหวัด',
  s1: 'สัดส่วนประเภทที่ 1 - Scope 1 ทางตรง (%)', s2: 'สัดส่วนประเภทที่ 2 - Scope 2 พลังงานทางอ้อม (%)', s3: 'สัดส่วนประเภทที่ 3 - Scope 3 ทางอ้อมอื่นๆ (%)',
  ind: 'อุตสาหกรรม', size: 'ขนาดอุตสาหกรรม', addr: 'ที่อยู่', ap: 'วันที่อนุมัติ (พ.ศ.)', ex: 'วันที่หมดอายุ (พ.ศ.)', id: 'รหัสอ้างอิงบนเว็บ', pulled: 'ดึงข้อมูลเมื่อ',
  web: 'เว็บไซต์', ph1: 'เบอร์ 1', ph1s: 'ที่มาเบอร์ 1', ph2: 'เบอร์ 2', ph2s: 'ที่มาเบอร์ 2', em1: 'อีเมล 1', em1s: 'ที่มาอีเมล 1', em2: 'อีเมล 2', em2s: 'ที่มาอีเมล 2',
  line: 'LINE', fb: 'Facebook/IG', st: 'สถานะข้อมูลติดต่อ',
} as const;
type Col = keyof typeof COLS;
const REQUIRED: Col[] = ['cert', 'org', 'ap', 'ex', 'id'];
/** The contact search's status of a row whose contacts count (the others: not searched yet, not found, for a person to look at). */
const FOUND = 'พบ';
const headKey = (s: string) => s.replace(/\s+/g, '').toLowerCase();
/** A share the file writes in percent (0.06 is 0.06%) as the fraction the app keeps; null when there is none. */
const share = (s: string) => {
  const n = s === '' ? NaN : Number(s);
  return isFinite(n) && n >= 0 ? +(n / 100).toFixed(6) : null;
};
/** "เว็บบริษัท: www.example.com" → "เว็บบริษัท" */
const srcOf = (s: string) => s.split(':')[0].trim().slice(0, 30);

export async function readTgoFile(file: XlsxInput): Promise<TgoFile> {
  const grid = await sheetGrid(file, SHEET_FILE);
  const head = grid.find((r) => r.rowNo === 1);
  if (!head) throw new Error('ไม่พบหัวคอลัมน์ในแถวที่ 1');
  const names = head.cells.map((h) => headKey(h || ''));
  const at = Object.fromEntries(Object.entries(COLS).map(([k, h]) => [k, names.indexOf(headKey(h))])) as Record<Col, number>;
  const missing = REQUIRED.filter((k) => at[k] < 0).map((k) => `"${COLS[k]}"`);
  if (missing.length) throw new Error(`ไม่พบคอลัมน์ ${missing.join(', ')} ในแถวที่ 1 ของชีต ${SHEET_FILE}`);
  const out: TgoFile = { rows: [], pulled: '', skipped: 0 };
  for (const r of grid) {
    if (r.rowNo <= 1) continue;
    const C = (k: Col) => (at[k] < 0 ? '' : (r.cells[at[k]] || '').replace(/\s+/g, ' ').trim());
    const cert = C('cert'), org = C('org'), addr = C('addr'), prov = provName(C('prov'));
    if (!cert || !org) {
      out.skipped++;
      continue;
    }
    const pulled = dateOf(C('pulled').split(' ')[0]);
    if (pulled > out.pulled) out.pulled = pulled;
    out.rows.push({
      rowNo: r.rowNo,
      it: {
        cert, act: C('act'), org, branch: branchOfName(org), prov, apBE: C('ap'), exBE: C('ex'), ap: dateOf(C('ap')), ex: dateOf(C('ex')), fy: C('fy'), id: idOf(C('id')),
        addr, zip: /(\d{5})\s*$/.exec(addr)?.[1] ?? '', changwat: prov, ind: C('ind'), size: C('size'), s1: share(C('s1')), s2: share(C('s2')), s3: share(C('s3')),
      },
      ct: C('st') === FOUND ? contactOf(C) : null,
    });
  }
  return out;
}
function contactOf(C: (k: Col) => string): FileContact | null {
  const list = (pairs: [Col, Col][], keyOf: (s: string) => string, text: (s: string, k: string) => string) => {
    const seen = new Set<string>();
    return pairs.flatMap(([v, s]) => {
      const k = keyOf(C(v));
      if (!k || seen.has(k)) return [];
      seen.add(k);
      return [{ v: text(C(v), k), src: srcOf(C(s)) }];
    });
  };
  const ct: FileContact = {
    phones: list([['ph1', 'ph1s'], ['ph2', 'ph2s']], phoneKey, (_, k) => phoneText(k)),
    emails: list([['em1', 'em1s'], ['em2', 'em2s']], emailKey, (s) => s),
    web: httpUrl(C('web')), line: lineHref(C('line')) && C('line'), fb: socialHref(C('fb')),
  };
  return ct.phones.length || ct.emails.length || ct.web || ct.line || ct.fb ? ct : null;
}

/* ---------- adding to what a company has ---------- */

type Field = 'phone' | 'email' | 'web' | 'line' | 'fb';
/** A company's contacts, a text per field (several numbers or addresses in one, apart by "|"). */
export type ContactValues = Record<Field, string>;
/** What a company has now. `gone`: what a person took out of its contacts (phone and e-mail keys, and "web", "line", "fb"). */
export interface HeldContact extends ContactValues { gone: string[] }
/** The contacts after an addition: every field's value, the source of each number and address added, and the fields changed. */
export interface Added extends ContactValues { src: Record<string, string>; f: Field[] }

/** The keys of what the contacts hold: each number and address, and "web", "line", "fb" where there is one. */
export const valueKeys = (v: ContactValues) => [...contactKeys.phones(v.phone), ...contactKeys.emails(v.email), ...(['web', 'line', 'fb'] as const).filter((f) => v[f].trim())];
/** The keys of what is in `from` and no longer in `to`: what an edit took out. */
export function takenOut(from: ContactValues, to: ContactValues): string[] {
  const left = new Set(valueKeys(to));
  return [...new Set(valueKeys(from))].filter((k) => !left.has(k));
}

/** A file's contacts added to a company's; null when the company has them all, or a person took the rest out. */
export function addContacts(have: HeldContact, ct: FileContact): Added | null {
  const out: Added = { phone: have.phone, email: have.email, web: have.web, line: have.line, fb: have.fb, src: {}, f: [] };
  const gone = new Set(have.gone);
  const append = (f: 'phone' | 'email', list: Src[], keyOf: (s: string) => string, keys: (s: string) => string[]) => {
    const own = new Set(keys(have[f]));
    const fresh = list.filter((x) => {
      const k = keyOf(x.v);
      if (!k || own.has(k) || gone.has(k)) return false;
      own.add(k);
      out.src[k] = x.src;
      return true;
    });
    if (!fresh.length) return;
    out[f] = [have[f].trim(), ...fresh.map((x) => x.v)].filter(Boolean).join(' | ');
    out.f.push(f);
  };
  append('phone', ct.phones, phoneKey, contactKeys.phones);
  append('email', ct.emails, emailKey, contactKeys.emails);
  (['web', 'line', 'fb'] as const).forEach((f) => {
    if (have[f].trim() || !ct[f] || gone.has(f)) return;
    out[f] = ct[f];
    out.f.push(f);
  });
  return out.f.length ? out : null;
}

/* ---------- the plan ---------- */

/** Words many unrelated organisations' names start with: they do not make two names belong together. */
const COMMON = /^((อื่นๆ|โรงพยาบาล|ธนาคาร|โรงแรม|มหาวิทยาลัย|เทศบาล(ตำบล|เมือง|นคร)?|สำนักงาน|องค์การ|การไฟฟ้า|โรงงาน|ห้องเย็น|มูลนิธิ|สถาบัน|กรม)(?=.))+/;
const nameStem = (s: string) => importNameKey(s.replace(/\([^()]*\)/g, ' ')).replace(COMMON, '');
/** Whether the names are one group's: each starts as another of them does (a branch, a plant, a company of the group), or
 *  has another's whole name in it (a unit of an organisation, written before the organisation). */
export function relatedNames(names: string[]): boolean {
  const ks = [...new Set(names.map(nameStem))];
  const near = (a: string, b: string) => {
    if (!a || !b) return false;
    const [long, short] = a.length >= b.length ? [a, b] : [b, a];
    if (long.startsWith(short) || (short.length >= 6 && long.includes(short))) return true;
    let n = 0;
    while (n < short.length && a[n] === b[n]) n++;
    return n >= 5;
  };
  const seen = new Set([0]);
  for (const i of seen) ks.forEach((k, j) => !seen.has(j) && near(ks[i], k) && seen.add(j));
  return seen.size === ks.length || !ks.length;
}

/** What the planner asks the app. Company ids are the ones shown (a merged company's own id). */
export interface FileCtx {
  /** the registry or the review queue has this certificate (waiting, accepted or rejected) */
  known: (it: TgoItem) => boolean;
  /** the company of a certificate the registry has; null when it has none */
  heldCo: (it: TgoItem) => number | null;
  /** the companies the team shares whose name is the organisation's */
  byName: (org: string) => number[];
  name: (co: number) => string;
  contact: (co: number) => HeldContact;
}
export interface ContactAdd { co: number; name: string; from: HeldContact; to: ContactValues; src: Record<string, string>; f: Field[] }
/** A value left out: it sits on organisations whose names have nothing in common. */
export interface Doubt { kind: 'phone' | 'email'; v: string; names: string[] }
export interface FilePlan {
  read: number;
  /** certificates the app has already */
  known: number;
  accept: { row: FileRow; co: number }[];
  wait: FileRow[];
  contacts: ContactAdd[];
  doubt: Doubt[];
}

/** What a plan brings, in words; '' when nothing. */
export const planText = (p: FilePlan) =>
  [
    p.accept.length && `ใบรับรองใหม่เข้าระบบ ${fmtN(p.accept.length)} ใบ`,
    p.wait.length && `รอตรวจ ${fmtN(p.wait.length)} ใบ`,
    p.contacts.length && `เพิ่มข้อมูลติดต่อ ${fmtN(p.contacts.length)} บริษัท`,
  ].filter(Boolean).join(' · ');

export function planTgoFile(rows: FileRow[], ctx: FileCtx): FilePlan {
  const plan: FilePlan = { read: rows.length, known: 0, accept: [], wait: [], contacts: [], doubt: [] };
  const seen = new Set<string>();
  // whose contacts a row's are: a company of the app, or an organisation it does not have (by name)
  const owners = new Map<string, { co: number | null; name: string; cts: FileContact[] }>();
  for (const row of rows) {
    const { it, ct } = row;
    const named = ctx.byName(it.org);
    const k = key(it.cert, it.org);
    if (ctx.known(it)) plan.known++;
    else if (!seen.has(k)) {
      const whole = /\d/.test(it.cert) && it.ap && it.ex;
      if (whole && named.length === 1) plan.accept.push({ row, co: named[0] });
      else plan.wait.push(row);
    }
    seen.add(k);
    if (!ct) continue;
    const co = ctx.heldCo(it) ?? (named.length === 1 ? named[0] : null);
    const id = co != null ? 'c' + co : 'n' + nameStem(it.org);
    const o = owners.get(id) ?? { co, name: co != null ? ctx.name(co) : it.org, cts: [] };
    o.cts.push(ct);
    owners.set(id, o);
  }
  // a value on organisations of unrelated names is one site's own, taken for several
  const doubt = new Set<string>();
  const on = new Map<string, { d: Doubt; names: Set<string> }>();
  owners.forEach((o) => {
    const note = (kind: Doubt['kind'], keyOf: (s: string) => string) => (x: Src) => {
      const k = keyOf(x.v);
      const e = on.get(k) ?? { d: { kind, v: kind === 'phone' ? x.v : k, names: [] }, names: new Set<string>() };
      e.names.add(o.name);
      on.set(k, e);
    };
    o.cts.forEach((ct) => {
      ct.phones.forEach(note('phone', phoneKey));
      ct.emails.forEach(note('email', emailKey));
    });
  });
  on.forEach((e, k) => {
    if (e.names.size < 2 || relatedNames([...e.names])) return;
    doubt.add(k);
    plan.doubt.push({ ...e.d, names: [...e.names] });
  });
  owners.forEach((o) => {
    if (o.co == null) return;
    const first = (f: 'web' | 'line' | 'fb') => o.cts.find((c) => c[f])?.[f] ?? '';
    const ct: FileContact = {
      phones: o.cts.flatMap((c) => c.phones).filter((x) => !doubt.has(phoneKey(x.v))),
      emails: o.cts.flatMap((c) => c.emails).filter((x) => !doubt.has(emailKey(x.v))),
      web: first('web'), line: first('line'), fb: first('fb'),
    };
    const from = ctx.contact(o.co);
    const add = addContacts(from, ct);
    if (!add) return;
    const { src, f, ...to } = add;
    plan.contacts.push({ co: o.co, name: o.name, from, to, src, f });
  });
  return plan;
}
