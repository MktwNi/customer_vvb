import { joinAm, orgKey } from './core';
import { fmtN, gccCode } from './format';
import { certFaults, provName, type TgoRow } from './tgoSync';

/**
 * The review queue's page (components/TgoQueue.tsx), the parts that need no screen: the groups its certificates fall into by what
 * accepting them does, finding and picking companies among thousands, when a decision asks first and in what words, the row the
 * keyboard goes to after one, and the line that says what it did.
 */
export type QRow = TgoRow;
/** Companies the registry has, new ones, and those with something a person has to look at first. */
export type Kind = 'have' | 'new' | 'look';
/** One line of a list: a company and its waiting certificates. */
export interface QCo {
  key: string;
  /** as its first certificate writes it */
  org: string;
  rows: QRow[];
  /** the company they go to; null: a new one, or not known */
  gid: number | null;
  /** what its certificates lack, in words */
  faults: string[];
  /** the companies that have its name, for a person to say which */
  same: number[];
  /** a sheet's rows whose company was not found */
  lost: boolean;
  provs: string[];
  /** what the find field looks in */
  text: string;
}
/** `n`: its certificates */
export interface QGroup { kind: Kind; cos: QCo[]; n: number }

const KINDS: Kind[] = ['have', 'new', 'look'];
const uniq = <T,>(a: T[]) => [...new Set(a)];
/** A text as it is looked for: "อำ" as one letter, small letters, no spaces. */
const plain = (s: string) => joinAm(s).toLowerCase().replace(/\s+/g, '');

/** What makes certificates one line: they go the same way when accepted, to one company, to one of the same several, to a new one of
 *  that name, or nowhere yet. */
const keyOf = ({ gid, same, lost, rec: { org } }: QRow) =>
  gid != null ? 'c' + gid : same.length ? 's' + same.join() : (lost ? 'l' : 'n') + orgKey(org);

/** The waiting certificates (in the order given) by company, and the companies by what accepting them does. A company is one line,
 *  however its certificates write its name, and in one group: with one certificate to look at, all of them are there. */
export function queueGroups(rows: QRow[]): QGroup[] {
  const cos = new Map<string, QRow[]>();
  rows.forEach((r) => {
    const key = keyOf(r), have = cos.get(key);
    if (have) have.push(r);
    else cos.set(key, [r]);
  });
  const groups = KINDS.map((kind): QGroup => ({ kind, cos: [], n: 0 }));
  cos.forEach((of, key) => {
    const { gid, same, lost, rec: { org } } = of[0], provs = uniq(of.map((r) => provName(r.rec.changwat || r.rec.prov)).filter(Boolean));
    const co: QCo = {
      key, org, rows: of, gid, same, lost, provs, faults: uniq(of.flatMap((r) => certFaults(r.rec))),
      text: [...(gid != null ? [gid] : same).map(gccCode), ...provs, ...of.flatMap((r) => [r.rec.org, r.rec.cert, r.rec.prov])].map(plain).join('\n'),
    };
    const g = groups[co.faults.length || co.same.length || co.lost ? 2 : gid != null ? 0 : 1];
    g.cos.push(co);
    g.n += of.length;
  });
  return groups.filter((g) => g.cos.length);
}

/** What a person said of the certificates whose name several companies have: the company each goes to, by certificate. */
export type Chosen = ReadonlyMap<string, number>;
/** The company of the registry a certificate goes to when it is accepted now; null: a new one is made, or nobody has said which yet. */
export const goesTo = (r: QRow, to: Chosen): number | null => r.gid ?? r.same.find((id) => id === to.get(r.rid)) ?? null;

/** Where a company's certificates go, in words; '' for a new one when that is all there is to say (its group says so). */
export function whereTo(co: QCo, to: Chosen = new Map()): string {
  if (co.gid != null) return gccCode(co.gid);
  if (co.lost) return 'ไม่พบบริษัทนี้ในทะเบียน';
  if (!co.same.length) return co.faults.length ? 'บริษัทใหม่' : '';
  const ids = uniq(co.rows.map((r) => goesTo(r, to)));
  if (ids.includes(null)) return `ชื่อตรงกับ ${fmtN(co.same.length)} บริษัท`;
  return 'เข้า ' + (ids.length === 1 ? gccCode(ids[0]!) : `${fmtN(ids.length)} บริษัท`);
}
/** A company's grey line: what its certificates lack, where they go, and the province. */
export function midText(co: QCo, to?: Chosen): string {
  const [first, ...rest] = co.provs;
  const prov = !first ? 'ไม่ระบุจังหวัด' : first + (rest.length ? ` และอีก ${fmtN(rest.length)} จังหวัด` : '');
  return [...co.faults, whereTo(co, to), prov].filter(Boolean).join(' | ');
}
/** A company's certificates in the parts a person is asked about: those whose name several companies have by the address on them
 *  (each can be another of the companies), any others in one. */
export function byAddress(co: QCo): { addr: string; rows: QRow[] }[] {
  const parts = new Map<string, { addr: string; rows: QRow[] }>();
  co.rows.forEach((r) => {
    const addr = (co.same.length && r.rec.addr) || '', part = parts.get(plain(addr));
    if (part) part.rows.push(r);
    else parts.set(plain(addr), { addr, rows: [r] });
  });
  return [...parts.values()];
}

/* ---------- finding and picking ---------- */

/** The groups with only the companies that have every word typed, in a name, a certificate's number, a province or the GCC code. */
export function findIn(groups: QGroup[], q: string): QGroup[] {
  const words = q.split(/\s+/).map(plain).filter(Boolean);
  if (!words.length) return groups;
  return groups.flatMap((g) => {
    const cos = g.cos.filter((c) => words.every((w) => c.text.includes(w)));
    return cos.length ? [{ kind: g.kind, cos, n: cos.reduce((n, c) => n + c.rows.length, 0) }] : [];
  });
}

/** A company's tick: all of its certificates are picked, some (one came in since), or none. */
export function tickOf(co: QCo, picked: ReadonlySet<string>): boolean | 'mixed' {
  const n = co.rows.filter((r) => picked.has(r.rid)).length;
  return n === co.rows.length || (n > 0 && 'mixed');
}
/** The tick for all of the companies listed. */
export function ticksOf(cos: QCo[], picked: ReadonlySet<string>): boolean | 'mixed' {
  const ticks = cos.map((c) => tickOf(c, picked));
  return ticks.some(Boolean) && (ticks.every((t) => t === true) || 'mixed');
}
/** What is picked in a group: the certificates still waiting there, and their companies. */
export function pickedIn(g: QGroup, picked: ReadonlySet<string>): { cos: QCo[]; rids: string[] } {
  const cos = g.cos.filter((c) => tickOf(c, picked));
  return { cos, rids: cos.flatMap((c) => c.rows.map((r) => r.rid).filter((id) => picked.has(id))) };
}

/* ---------- a decision ---------- */

const NOT_FOUND = 'ไม่พบบริษัทในทะเบียน';

/** The certificates that can be accepted, those that wait for a person to say which of the companies with their name it is, and those
 *  whose company was not found. */
export function ready(rows: QRow[], to: Chosen): { go: QRow[]; unset: QRow[]; lost: QRow[] } {
  const out = { go: [] as QRow[], unset: [] as QRow[], lost: [] as QRow[] };
  rows.forEach((r) => out[r.lost ? 'lost' : r.same.length && goesTo(r, to) == null ? 'unset' : 'go'].push(r));
  return out;
}

/** Whether a decision on certificates asks first: when one of them is not in front of the person (`seen`: those of the companies on
 *  the page now), and when more than one is turned down, as none of them comes back. */
export const asksFirst = (kind: 'a' | 'r', rids: string[], seen: ReadonlySet<string>) => (kind === 'r' && rids.length > 1) || rids.some((id) => !seen.has(id));

/** What a decision on certificates comes to: `n` are decided, of `cos` companies; accepted, they go into `have` companies of the registry
 *  and `fresh` new ones, `bad` of them lacking something. `unset` and `lost` stay (ready). */
export interface Sum { n: number; cos: number; have: number; fresh: number; bad: number; unset: number; lost: number }
/** That of certificates as they stand now; `go`: the ones it decides. */
export function weigh(kind: 'a' | 'r', rows: QRow[], to: Chosen): Sum & { go: QRow[] } {
  const { go, unset, lost } = kind === 'a' ? ready(rows, to) : { go: rows, unset: [], lost: [] };
  return {
    go, n: go.length, unset: unset.length, lost: lost.length, cos: uniq(go.map(keyOf)).length,
    have: uniq(go.map((r) => goesTo(r, to))).filter((id) => id != null).length, fresh: uniq(go.filter((r) => goesTo(r, to) == null).map(keyOf)).length,
    bad: go.filter((r) => certFaults(r.rec).length).length,
  };
}
/** The question before a decision; `name`: the certificates' company when they are of one. With none left to decide it says why, and has
 *  nothing to press (`ok`: the button). */
export function askWords(kind: 'a' | 'r', d: Sum, name = ''): { title: string; body: string[]; ok: string } {
  const n = `${fmtN(d.n)} ใบ`, of = name && ` ของ ${name}`;
  const stay = (k: number, why: string) => k > 0 && `${d.n ? 'อีก ' : ''}${fmtN(k)} ใบจะยังรอตรวจอยู่ เพราะ${why}`;
  const stays = [stay(d.unset, 'ยังไม่ได้เลือกว่าเข้าบริษัทไหน'), stay(d.lost, NOT_FOUND)].filter((s): s is string => !!s);
  if (!d.n) return { title: stays.length ? 'ยังรับใบเหล่านี้ไม่ได้' : 'มีคนตัดสินใบเหล่านี้ไปแล้ว', body: stays, ok: '' };
  if (kind === 'r') return { title: `ไม่รับ ${n}${of || ` จาก ${fmtN(d.cos)} บริษัท`}`, body: ['ใบที่ไม่รับจะไม่เข้าทะเบียน และไม่กลับมาในรายการรอตรวจอีก แม้อยู่ในไฟล์ใหม่'], ok: `ไม่รับ ${n}` };
  const goes = ['ใบรับรองเข้าทะเบียน', d.have && `ไปอยู่กับบริษัทเดิม ${fmtN(d.have)} บริษัท`, d.fresh && `และระบบสร้างบริษัทใหม่ ${fmtN(d.fresh)} บริษัทให้ทั้งทีม`];
  return {
    title: `รับใบรับรอง ${n}${of}`,
    body: [
      goes.filter(Boolean).join(' '), ...(d.bad ? [`ในจำนวนนี้มี ${fmtN(d.bad)} ใบที่ข้อมูลไม่ครบ`] : []), ...stays,
      'รับแล้วย้อนกลับไม่ได้ ถ้ายังไม่แน่ใจ กดยกเลิกแล้วเปิดดูรายชื่อก่อน',
    ],
    ok: `รับ ${n}`,
  };
}
/** The row the keyboard goes to after a decision: the next one down the list that is there now, else the one before; after all of a
 *  page, the top of the page there now; null with none left. `before`: the page's rows as they were, `after`: as they are (what
 *  comes up from the next page, or came in meanwhile, is in it). */
export function nextInQueue(before: string[], after: string[]): string | null {
  const there = new Set(after), from = before.findIndex((id) => !there.has(id));
  for (let i = from - 1; i >= 0; i--) {
    const at = after.indexOf(before[i]);
    if (at >= 0) return after[at + 1] ?? after[at];
  }
  return after[0] ?? null;
}

/** What a decision did: `n` certificates of `cos` companies, and `made` companies were made. Of the others asked for, a teammate had
 *  decided `gone` before it, and `lost` and `unset` still wait (ready). `cert`: the certificate, when it was one's own button;
 *  `name`: the company, when they are of one. `left`: how many wait now. */
export interface Did { kind: 'a' | 'r'; n: number; cos: number; made: number; gone: number; lost: number; unset: number; cert: string; name: string; left: number }
export function decidedText(d: Did): string {
  const what = (n: number, of = '') => d.cert || `${fmtN(n)} ใบ${d.name ? `ของ ${d.name}` : of}`;
  const did = d.n
    ? [
        `${d.kind === 'a' ? 'รับแล้ว' : 'ไม่รับแล้ว'} ${what(d.n, ` จาก ${fmtN(d.cos)} บริษัท`)}`,
        d.made && `สร้างบริษัทใหม่ ${fmtN(d.made)} บริษัท`,
        d.gone && `อีก ${fmtN(d.gone)} ใบมีคนตัดสินไปแล้ว`,
        d.lost && `อีก ${fmtN(d.lost)} ใบรับไม่ได้ เพราะ${NOT_FOUND}`,
        d.unset && `อีก ${fmtN(d.unset)} ใบต้องเลือกก่อนว่าเข้าบริษัทไหน`,
      ]
    : [
        d.gone && `${what(d.gone)} มีคนตัดสินไปแล้ว`,
        d.lost && `รับ ${what(d.lost)} ไม่ได้ เพราะ${NOT_FOUND}`,
        d.unset && `เลือกก่อนว่า ${what(d.unset)} เข้าบริษัทไหน แล้วกดรับอีกครั้ง`,
      ];
  return [...did, d.left ? `เหลือรอตรวจ ${fmtN(d.left)} ใบ` : 'ไม่มีใบที่รอตรวจแล้ว'].filter(Boolean).join(' | ');
}
