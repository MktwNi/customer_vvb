/**
 * A day picked on หน้าแรก's calendar (tabs/Home.tsx), listed under it: the TGO round dates that fall on it, the jobs
 * whose date to contact again it is (closed and kept for a follow-up: ปิดแต่เก็บไว้ติดตาม, lib/recontact.ts; or Waiting
 * for that day: lib/sales waitDays), then its appointments of แผนติดต่อ by time. Pure, so the list and the calendar's dots
 * agree.
 */
import { ST_WORD } from './custStatus';
import type { Round, Task } from './types';

/** The dates of a TGO round the team works to (named as on the company drawer's round card). */
export const TGO_DATES = [['doc', 'ส่งเอกสารภายใน'], ['fee', 'ชำระค่าธรรมเนียม'], ['ann', 'ประกาศผล']] as const;

/** A closed job kept for a follow-up, or (`wait`) a customer Waiting, `why` what for: its company's name, its year and the
 *  date to contact again. */
export interface KeptJob { id: string; name: string; year: string; date: string; wait?: boolean; why?: string }

/** One line of a day under the calendar: an appointment of แผนติดต่อ, a date of a TGO round, or a kept job
 *  (`deal`: it opens the job, where เปิดรอบใหม่ is). */
export interface DayItem { k: string; tm: string; t: string; sub: string; tgo: boolean; deal?: string }

/** A day's TGO round dates, its kept jobs by name, then its appointments by time (no time = ทั้งวัน, last). */
export function dayItems(d: string, tasks: Task[], R: Round[], who: (t: Task) => string, kind: (t: Task) => string, kept: KeptJob[] = []): DayItem[] {
  const tgo = R.flatMap((r) => TGO_DATES.filter(([k]) => r[k] === d).map(([k, l]) => ({ k: `tgo-${r.no}-${k}`, tm: 'TGO', t: `TGO รอบ ${r.no}`, sub: l, tgo: true })));
  const rc = kept
    .filter((x) => x.date === d)
    .sort((a, b) => a.name.localeCompare(b.name, 'th') || a.id.localeCompare(b.id))
    .map((x) => ({ k: 'rc-' + x.id, tm: 'ติดต่อใหม่', t: x.name, sub: [`งานปี ${x.year}`, x.wait ? ST_WORD.wait : 'ปิดแต่เก็บไว้ติดตาม', x.why].filter(Boolean).join(' | '), tgo: false, deal: x.id }));
  const apps = tasks.filter((t) => t.date === d).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  return [...tgo, ...rc, ...apps.map((t) => ({ k: t.id, tm: t.time || 'ทั้งวัน', t: who(t), sub: kind(t) + (t.done ? ' | ทำแล้ว' : ''), tgo: false }))];
}

/** The days with a TGO round date (the calendar's second dot). */
export const tgoDaySet = (R: Round[]) => new Set(R.flatMap((r) => TGO_DATES.map(([k]) => r[k])));
