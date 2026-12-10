/**
 * การเข้าเรียน and ใบประกาศ of a team's run, from its check-ins (lib/evStore.ts checksOf): one row a registered attendee,
 * then the walk-ins (registered at the door, one row a phone). Each row has its time in each session (ขาด for a session
 * that has passed without a check-in), the share of sessions attended and the hours that makes, and the name and e-mail
 * for the certificate as the attendee confirmed them at the door (the latest check-in's), else as registered.
 *
 * The certificate's line: the run's certPct of its sessions, judged once the run is over (passes). The hours on a
 * certificate are the run's hours shared out over its sessions (a morning and an afternoon a day when the run is longer
 * than half a day, lib/evCheckin.ts twoParts), counted for the sessions attended.
 */
import { bareName, runDays, runPeople, twoParts } from './evCheckin';
import { checksOf, type CiRec, type EvRecs, type RunRec, type Signer } from './evStore';
import { SAMPLE_COURSES, type Order, type Run } from './event';
import { csvCell } from './sales';

export interface Session { day: number; part: 0 | 1; date: string; label: string }
/** The sessions of a run: a morning and an afternoon a day, or one a day for a run of half a day or less. */
export function sessionsOf(r: Run): Session[] {
  const two = twoParts(r);
  return runDays(r).flatMap((date, i) =>
    two ? [{ day: i + 1, part: 0 as const, date, label: `วัน ${i + 1} เช้า` }, { day: i + 1, part: 1 as const, date, label: `วัน ${i + 1} บ่าย` }] : [{ day: i + 1, part: 0 as const, date, label: `วัน ${i + 1}` }],
  );
}

export interface AttendRow {
  /** the attendee's id, or 'w' and the phone of a walk-in */
  k: string;
  /** as registered, with the prefix */
  name: string;
  co: string; walk: boolean;
  /** a session's check-in time (HH:MM), ขาด when it has passed without one, — when it is still to come */
  cells: string[];
  /** sessions attended, of all; the share as a whole percent; the hours that makes (one decimal) */
  n: number; of: number; pct: number; hours: number;
  /** for the certificate: the prefix, the Thai name and the e-mail as confirmed at the door, else as registered */
  cert: { pre: string; name: string; en: string; email: string };
  /** the attendee corrected their name at the door */
  fixed: boolean;
}

const attended = (c: string) => c !== 'ขาด' && c !== '—';
const hoursOf = (r: Run, n: number, of: number) => Math.round((r.hours * n * 10) / Math.max(1, of)) / 10;

/** The rows of a run's attendance (see the top of this file), the registered first in their order, then walk-ins. */
export function attendRows(ev: EvRecs, r: Run, os: Order[], today: string): AttendRow[] {
  const ss = sessionsOf(r);
  const ppl = runPeople(os, r.id);
  const ins = ss.map((x) => checksOf(ev, r.id, x.day).filter((c) => c.part === x.part));
  const byPid = ins.map((l) => new Map(l.map((c) => [c.pid, c])));
  const cell = (i: number, c: CiRec | undefined) => (c ? c.at : ss[i].date < today ? 'ขาด' : '—');
  // the latest session's check-in is the one whose corrections stand
  const last = (cs: (CiRec | undefined)[]) => [...cs].reverse().find((c): c is CiRec => !!c);
  const row = (k: string, name: string, co: string, walk: boolean, cs: (CiRec | undefined)[], reg: { pre: string; name: string; en: string; email: string }): AttendRow => {
    const cells = cs.map((c, i) => cell(i, c));
    const n = cells.filter(attended).length;
    const l = last(cs);
    return {
      k, name, co, walk, cells, n, of: ss.length, pct: Math.round((n * 100) / Math.max(1, ss.length)), hours: hoursOf(r, n, ss.length),
      cert: { pre: l?.pre || reg.pre, name: l?.fix?.name || reg.name, en: reg.en, email: l?.fix?.email || reg.email },
      fixed: !!l?.fix?.name,
    };
  };
  const out = ppl.map((p) =>
    row(p.id || p.name, p.pre ? `${p.pre} ${p.name}` : p.name, p.o.payer, false, ss.map((_, i) => (p.id ? byPid[i].get(p.id) : undefined)), {
      pre: p.pre || '', name: bareName(p.name), en: p.en || '', email: p.email || '',
    }),
  );
  // walk-ins: one row a phone (a walk-in gets a new check-in each session)
  const walks = new Map<string, CiRec>();
  ins.flat().forEach((c) => c.walk && !walks.has(c.walk.phone) && walks.set(c.walk.phone, c));
  for (const [ph, w] of walks) {
    const name = bareName(w.name);
    out.push(row('w' + ph, w.pre ? `${w.pre} ${name}` : name, w.walk!.co, true, ins.map((l) => l.find((c) => c.walk?.phone === ph)), {
      pre: w.pre || '', name, en: '', email: w.walk!.email || '',
    }));
  }
  return out;
}

/** Whether a row gets the certificate: the run is over and it attended the run's line of sessions. */
export const passes = (r: Run, x: AttendRow, today: string) => today > r.end && x.pct >= r.certPct;

/** The course's title (หลักสูตร) for the certificate; a run of no known course has its own name. */
export const courseName = (r: Run) => SAMPLE_COURSES.find((c) => c.id === r.course)?.title || r.name;

export const CERT_CSV_HEAD = ['ลำดับ', 'คำนำหน้า', 'ชื่อ - นามสกุล', 'ชื่อภาษาอังกฤษ', 'บริษัท', 'อีเมล', 'หลักสูตร', 'รุ่น', 'วันที่อบรม', 'ชั่วโมงที่เข้าเรียน', 'เข้าเรียน (%)'];
/** The rows of the certificates to make (a mail merge's list): one a person, numbered. */
export function certCsv(r: Run, rows: AttendRow[], dates: string): string {
  const lines = [CERT_CSV_HEAD.map(csvCell).join(',')];
  rows.forEach((x, i) =>
    lines.push([
      csvCell(i + 1), csvCell(x.cert.pre), csvCell(x.cert.name), csvCell(x.cert.en), csvCell(x.co), csvCell(x.cert.email),
      csvCell(courseName(r)), csvCell(r.no), csvCell(dates), csvCell(x.hours), csvCell(x.pct),
    ].join(',')),
  );
  return lines.join('\r\n');
}

// ---------------------------------------------------------------- the printed certificate (tabs/EvCert.tsx)

export const TH_MONTH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
/** "13 มกราคม 2570": a day as a certificate writes it (the month in full, the Buddhist year). */
export const longTh = (iso: string) => `${+iso.slice(8, 10)} ${TH_MONTH[+iso.slice(5, 7) - 1]} ${+iso.slice(0, 4) + 543}`;
/** "เมื่อวันที่ 12 มกราคม 2570", "ระหว่างวันที่ 12–13 มกราคม 2570", "ระหว่างวันที่ 30 มกราคม – 2 กุมภาพันธ์ 2570". */
export function longSpanTh(start: string, end: string) {
  if (start === end) return `เมื่อวันที่ ${longTh(start)}`;
  const dm = (iso: string) => `${+iso.slice(8, 10)} ${TH_MONTH[+iso.slice(5, 7) - 1]}`;
  if (start.slice(0, 7) === end.slice(0, 7)) return `ระหว่างวันที่ ${+start.slice(8, 10)}–${longTh(end)}`;
  if (start.slice(0, 4) === end.slice(0, 4)) return `ระหว่างวันที่ ${dm(start)} – ${longTh(end)}`;
  return `ระหว่างวันที่ ${longTh(start)} – ${longTh(end)}`;
}
/** The name as a certificate writes it: a Thai prefix joined to the name (นายสมชาย ใจดี, ดร.มาลี ใจงาม), another with a space. */
export const certName = (pre: string, name: string) => (!pre ? name : /[\u0E00-\u0E7F.]$/.test(pre) ? pre + name : `${pre} ${name}`);
/** "12", "10.5": the hours as a certificate writes them. */
const hoursTh = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1));

/** What one certificate says (CertPage). */
export interface CertDoc {
  k: string; name: string; en: string;
  /** หลักสูตร, and รุ่นที่ N when the run is of a known course (else the run's own name says it) */
  course: string; batch: string;
  /** "ระหว่างวันที่ …", "ณ <venue>" or "ในรูปแบบออนไลน์", "รวม 12 ชั่วโมง" */
  when: string; where: string; hours: string;
  /** ให้ไว้ ณ วันที่: the run's last day */
  issued: string;
  /** เลขที่: the run's code and the certificate's place in the list (as the download's ลำดับ) */
  no: string;
  signers: Signer[];
}
/** The certificates of these rows (those who passed, in the list's order), signed by these signers. */
export function certDocs(r: Run, rows: AttendRow[], signers: Signer[]): CertDoc[] {
  const known = SAMPLE_COURSES.some((c) => c.id === r.course);
  return rows.map((x, i) => ({
    k: x.k, name: certName(x.cert.pre, x.cert.name), en: x.cert.en,
    course: courseName(r), batch: known && r.no ? `รุ่นที่ ${r.no}` : '',
    when: longSpanTh(r.start, r.end), where: r.mode === 'online' ? 'ในรูปแบบออนไลน์' : r.venue ? `ณ ${r.venue}` : '',
    hours: `รวม ${hoursTh(x.hours)} ชั่วโมง`, issued: `ให้ไว้ ณ วันที่ ${longTh(r.end)}`,
    no: `${r.code}-${String(i + 1).padStart(3, '0')}`, signers,
  }));
}
/** A new run's signers: the latest other run's that has some (the same people sign run after run), else none. */
export function lastSigners(recs: RunRec[], except: string): Signer[] {
  const had = recs.filter((x) => x.id !== except && x.sign?.length).sort((a, b) => b.start.localeCompare(a.start) || b.at.localeCompare(a.at));
  return had[0]?.sign?.map((s) => ({ ...s })) || [];
}
