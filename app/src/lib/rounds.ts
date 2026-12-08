import type { Round, RoundRaw } from './types';

/**
 * รอบ อบก. that the team keeps (owner, Dec 2569: "รอบอบก. ควรเพิ่มได้เองมั้ย", picked: แอดมินเพิ่มและแก้รอบเองในเว็บ).
 * The rounds come from project/data/rounds.json (TGO's table as the site was built); an account that manages users
 * (set.users) adds a round, changes a round's dates, or takes a round away on หมายเหตุ, and the whole team sees it.
 * Each is one record, tround/<id> (id = the round's number with '-' for '/', "2/2570" → "2-2570"): the round as it
 * should be, or { no, off: 1 } for a round of the file taken away. A record wins over the file's round of the same
 * number; deleting the record brings the file's round back.
 */
export interface RoundRec extends RoundRaw { off?: 1; by?: string; at?: string }

/** The fields a person sets on หมายเหตุ, in the order of TGO's table. */
export const ROUND_FIELDS: { k: 'm1' | 'ann' | 'doc' | 'docOff' | 'fee' | 'dl'; label: string; req: boolean }[] = [
  { k: 'doc', label: 'ส่งเอกสารภายใน', req: true },
  { k: 'docOff', label: 'ส่งเอกสารกิจกรรมชดเชยคาร์บอน', req: false },
  { k: 'fee', label: 'ชำระค่าธรรมเนียมภายใน', req: true },
  { k: 'm1', label: 'ประชุมครั้งที่ 1', req: true },
  { k: 'ann', label: 'ประชุมครั้งที่ 2 / ประกาศผล', req: true },
  { k: 'dl', label: 'ดาวน์โหลดสัญญา / ใบรับรอง', req: false },
];

export const ROUND_NO_RE = /^([1-9]|1[0-2])\/(25\d\d)$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A record's id for round `no` ("2/2570" → "2-2570"). */
export const roundId = (no: string) => no.trim().replace('/', '-');

/** A pulled tround/ value as a record, or null when it does not read (it is then skipped). */
export function toRoundRec(id: string, v: unknown): RoundRec | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const no = typeof o.no === 'string' ? o.no : '';
  if (!ROUND_NO_RE.test(no) || roundId(no) !== id) return null;
  const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '');
  const meta = { ...(str('by') ? { by: str('by') } : {}), ...(str('at') ? { at: str('at') } : {}) };
  if (o.off) return { no, m1: '', ann: '', doc: '', fee: '', dl: '', off: 1, ...meta };
  const r: RoundRec = { no, m1: str('m1'), ann: str('ann'), doc: str('doc'), fee: str('fee'), dl: str('dl'), ...meta };
  if (str('docOff')) r.docOff = str('docOff');
  (['annNote', 'feeNote', 'cer'] as const).forEach((k) => str(k) && (r[k] = str(k)));
  return DAY_RE.test(r.ann) && DAY_RE.test(r.doc) ? r : null;
}

/** The rounds the site uses: the file's, with the team's records over them, sorted by the day of the result. */
export function mergeRounds(file: RoundRaw[], recs: Record<string, RoundRec>): Round[] {
  const m = new Map<string, RoundRaw>(file.map((r) => [r.no, r]));
  Object.values(recs).forEach((rec) => {
    if (rec.off) m.delete(rec.no);
    else {
      const { off: _o, by: _b, at: _a, ...r } = rec;
      m.set(rec.no, r);
    }
  });
  return [...m.values()].map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) })).sort((a, b) => a.annT - b.annT);
}

/** What is wrong with round `r` before it is saved (in Thai), or '' when it may be saved. `others`: the other
 *  rounds' numbers (a number is used once). */
export function roundProblem(r: RoundRaw, others: string[]): string {
  const no = r.no.trim();
  if (!no) return 'ใส่เลขรอบ เช่น 3/2570';
  if (!ROUND_NO_RE.test(no)) return 'เลขรอบเป็น ลำดับ/ปี พ.ศ. เช่น 3/2570';
  if (others.includes(no)) return `มีรอบ ${no} อยู่แล้ว`;
  const miss = ROUND_FIELDS.find((f) => f.req && !DAY_RE.test(r[f.k] || ''));
  if (miss) return `ใส่วัน${miss.label.replace(/ภายใน$/, '')}`;
  if (r.doc > r.ann) return 'วันส่งเอกสารต้องไม่หลังวันประกาศผล';
  if (r.m1 > r.ann) return 'วันประชุมครั้งที่ 1 ต้องไม่หลังวันประกาศผล';
  if (r.dl && r.dl < r.ann) return 'วันดาวน์โหลดต้องไม่ก่อนวันประกาศผล';
  return '';
}

/**
 * The records that save round `r` (null: take the round away) in place of the round numbered `prev` (null: a new
 * round). `file`: the file's rounds, `recs`: the team's records. Returns [id, value] pairs; value null deletes the
 * record. A file round taken away (or renumbered) leaves { no, off: 1 }; a round only the team has loses its record.
 */
export function roundWrites(prev: string | null, r: RoundRaw | null, file: RoundRaw[], recs: Record<string, RoundRec>, meta: { by: string; at: string }): [string, RoundRec | null][] {
  const out: [string, RoundRec | null][] = [];
  const inFile = (no: string) => file.some((x) => x.no === no);
  const drop = (no: string) => out.push([roundId(no), inFile(no) ? { no, m1: '', ann: '', doc: '', fee: '', dl: '', off: 1, ...meta } : null]);
  if (prev && (!r || r.no.trim() !== prev)) drop(prev);
  if (r) {
    const no = r.no.trim();
    const rec: RoundRec = { no, m1: r.m1, ann: r.ann, doc: r.doc, fee: r.fee, dl: r.dl || '', ...meta };
    if (r.docOff) rec.docOff = r.docOff;
    (['annNote', 'feeNote', 'cer'] as const).forEach((k) => r[k] && (rec[k] = r[k]));
    out.push([roundId(no), rec]);
  }
  // a record the same as nothing (a removal of a round no one has) is left out
  return out.filter(([id, v]) => v || recs[id]);
}
