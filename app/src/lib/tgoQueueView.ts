import { joinAm, norm } from './core';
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
  gid != null ? 'c' + gid : same.length ? 's' + same.join() : (lost ? 'l' : 'n') + (norm(joinAm(org)) || org);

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
      text: [gid != null ? gccCode(gid) : '', ...provs, ...of.flatMap((r) => [r.rec.org, r.rec.cert, r.rec.prov])].map(plain).join('\n'),
    };
    const g = groups[co.faults.length || co.same.length || co.lost ? 2 : gid != null ? 0 : 1];
    g.cos.push(co);
    g.n += of.length;
  });
  return groups.filter((g) => g.cos.length);
}

/** A company's grey line: what there is to look at, else where its certificates go and its province. `to`: the company a person
 *  chose of those that have its name. */
export function midText(co: QCo, to?: number): string {
  const look = [...co.faults];
  if (co.same.length) look.push(to != null ? `เข้า ${gccCode(to)}` : `ชื่อตรงกับ ${fmtN(co.same.length)} บริษัท`);
  if (co.lost) look.push('ไม่พบบริษัทนี้ในทะเบียน');
  if (look.length) return look.join(' | ');
  const [first, ...rest] = co.provs;
  const prov = !first ? 'ไม่ระบุจังหวัด' : first + (rest.length ? ` และอีก ${fmtN(rest.length)} จังหวัด` : '');
  return co.gid != null ? `${gccCode(co.gid)} | ${prov}` : prov;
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
/** What is picked in a group: the certificates still waiting there, and their companies. */
export function pickedIn(g: QGroup, picked: ReadonlySet<string>): { cos: QCo[]; rids: string[] } {
  const cos = g.cos.filter((c) => tickOf(c, picked));
  return { cos, rids: cos.flatMap((c) => c.rows.map((r) => r.rid).filter((id) => picked.has(id))) };
}
/** The companies that can be accepted, those that wait for a person to say which of the companies with their name it is (`to`: said
 *  so far, by the line's key), and those whose company was not found. */
export function ready(cos: QCo[], to: ReadonlyMap<string, number>): { go: QCo[]; unset: QCo[]; lost: QCo[] } {
  const out = { go: [] as QCo[], unset: [] as QCo[], lost: [] as QCo[] };
  cos.forEach((c) => out[c.lost ? 'lost' : c.same.length && !to.has(c.key) ? 'unset' : 'go'].push(c));
  return out;
}

/* ---------- a decision ---------- */

/** Whether a decision asks first. Accepting does when a company of it is not in front of the person (`seen`: the lines on the page
 *  now); turning down does for more than one certificate, as none of them comes back. */
export const asksFirst = (kind: 'a' | 'r', cos: QCo[], n: number, seen: ReadonlySet<string>) => (kind === 'a' ? cos.some((c) => !seen.has(c.key)) : n > 1);

/** What accepting takes in: `n` certificates, `bad` of them lacking something, to `have` companies of the registry and `fresh` new
 *  ones; `unset` and `lost` companies stay (ready). */
export interface AskA { n: number; have: number; fresh: number; unset: number; lost: number; bad: number }
export interface AskR { n: number; cos: number }
/** The question before a decision. */
export function askWords(kind: 'a', d: AskA): { title: string; body: string[]; ok: string };
export function askWords(kind: 'r', d: AskR): { title: string; body: string[]; ok: string };
export function askWords(kind: 'a' | 'r', d: AskA | AskR) {
  const n = `${fmtN(d.n)} ใบ`;
  if (kind === 'r') return { title: `ไม่รับ ${n} จาก ${fmtN((d as AskR).cos)} บริษัท`, body: ['ใบที่ไม่รับจะไม่เข้าทะเบียน และไม่กลับมาในรายการรอตรวจอีก แม้อยู่ในไฟล์ใหม่'], ok: `ไม่รับ ${n}` };
  const { have, fresh, unset, lost, bad } = d as AskA;
  const stay = (n: number, why: string) => n && `อีก ${fmtN(n)} บริษัทจะยังรอตรวจอยู่ เพราะ${why}`;
  const goes = ['ใบรับรองเข้าทะเบียน', have && `ไปอยู่กับบริษัทเดิม ${fmtN(have)} บริษัท`, fresh && `และระบบสร้างบริษัทใหม่ ${fmtN(fresh)} บริษัทให้ทั้งทีม`];
  return {
    title: `รับใบรับรอง ${n}`,
    body: [
      goes.filter(Boolean).join(' '),
      bad && `ในจำนวนนี้มี ${fmtN(bad)} ใบที่ข้อมูลไม่ครบ`,
      stay(unset, 'ยังไม่ได้เลือกว่าเข้าบริษัทไหน'),
      stay(lost, 'ไม่พบบริษัทในทะเบียน'),
      'รับแล้วย้อนกลับไม่ได้ ถ้ายังไม่แน่ใจ กดยกเลิกแล้วเปิดดูรายชื่อก่อน',
    ].filter((s): s is string => !!s),
    ok: `รับ ${n}`,
  };
}

/** The row the keyboard goes to after a decision: the next one down the list that is there now, else the one before; null with none
 *  left. `before`: the page's rows as they were, `after`: as they are (what comes up from the next page, or came in meanwhile, is
 *  in it). */
export function nextInQueue(before: string[], gone: string[], after: string[]): string | null {
  const from = before.findIndex((id) => gone.includes(id));
  for (let i = from - 1; i >= 0; i--) {
    const at = after.indexOf(before[i]);
    if (at >= 0) return after[at + 1] ?? after[at];
  }
  // none above it: the first; a page left empty shows the page before it, so its last
  return (before.some((id) => after.includes(id)) ? after[0] : after[after.length - 1]) ?? null;
}

/** What a decision did, and what is left, so two in a row never read the same. `n` of the `of` certificates asked for were decided, of
 *  `cos` companies, and `made` companies were made; still waiting: `stuck`, whose company was not found, and `unset`, with a name
 *  several companies have. `name`: the certificate, or the company of several; '' when they are of several companies. */
export interface Did { kind: 'a' | 'r'; n: number; of: number; cos: number; made: number; stuck: number; unset: number; name: string; left: number }
export function decidedText(d: Did): string {
  const what = (n: number, of = '') => (d.of === 1 ? d.name : `${fmtN(n)} ใบ${d.name ? `ของ ${d.name}` : of}`);
  const why = 'เพราะไม่พบบริษัทของใบในทะเบียน';
  const did: string[] = [];
  if (d.n) {
    did.push(`${d.kind === 'a' ? 'รับแล้ว' : 'ไม่รับแล้ว'} ${what(d.n, ` จาก ${fmtN(d.cos)} บริษัท`)}`);
    if (d.made) did.push(`สร้างบริษัทใหม่ ${fmtN(d.made)} บริษัท`);
    if (d.stuck) did.push(`อีก ${fmtN(d.stuck)} ใบรับไม่ได้ ${why}`);
    if (d.unset) did.push(`อีก ${fmtN(d.unset)} ใบต้องเลือกก่อนว่าเข้าบริษัทไหน`);
  } else {
    if (d.stuck) did.push(`รับ ${what(d.stuck)} ไม่ได้ ${why}`);
    if (d.unset) did.push(`เลือกก่อนว่า ${what(d.unset)} เข้าบริษัทไหน แล้วกดรับอีกครั้ง`);
    if (!did.length) did.push(`${what(d.of)} มีคนตัดสินไปแล้ว`);
  }
  return [...did, d.left ? `เหลือรอตรวจ ${fmtN(d.left)} ใบ` : 'ไม่มีใบที่รอตรวจแล้ว'].join(' | ');
}
