/**
 * A day picked on หน้าแรก's calendar (tabs/Home.tsx), listed under it: the TGO round dates that fall on it, the customers
 * to contact again on it (as the tab Waiting has them, lib/waitList.ts: Waiting, or a finished job to be reminded of), then
 * its appointments of แผนติดต่อ by time. Pure, so the list and the calendar's dots agree.
 */
import { ST_WORD } from './custStatus';
import { fmtN } from './format';
import { AGAIN_WORD } from './recontact';
import type { Round, Task } from './types';

/** The dates of a TGO round the team works to (named as on the company drawer's round card). */
export const TGO_DATES = [['doc', 'ส่งเอกสารภายใน'], ['fee', 'ชำระค่าธรรมเนียม'], ['ann', 'ประกาศผล']] as const;

/** A finished job to be reminded of, or (`wait`) a customer Waiting, `why` what for: its company's name, its year and the
 *  day. `n`: the customers it stands for, as the tab Waiting counts them (a joint quotation's companies the day is for; else 1). */
export interface KeptJob { id: string; name: string; year: string; date: string; wait?: boolean; why?: string; n?: number }

/** One line of a day under the calendar: an appointment of แผนติดต่อ, a date of a TGO round, a customer to contact again
 *  (`deal`: it opens the job), or all of them (`wait`: it opens the tab Waiting at the place that holds the day). */
export interface DayItem { k: string; tm: string; t: string; sub: string; tgo: boolean; deal?: string; wait?: true }
/** So many customers of one day are lines of their own; more are one line. */
const EACH = 3;

/** A day's TGO round dates, the customers to contact again by name, then its appointments by time (no time = ทั้งวัน, last). */
export function dayItems(d: string, tasks: Task[], R: Round[], who: (t: Task) => string, kind: (t: Task) => string, kept: KeptJob[] = []): DayItem[] {
  const tgo = R.flatMap((r) => TGO_DATES.filter(([k]) => r[k] === d).map(([k, l]) => ({ k: `tgo-${r.no}-${k}`, tm: 'TGO', t: `TGO รอบ ${r.no}`, sub: l, tgo: true })));
  const mine = kept.filter((x) => x.date === d), tm = 'ติดต่อใหม่', count = (l: KeptJob[]) => l.reduce((a, x) => a + (x.n ?? 1), 0);
  const waits = count(mine.filter((x) => x.wait)), again = count(mine) - waits;
  const rc: DayItem[] = mine.length > EACH
    ? [{ k: 'rc', tm, t: `ลูกค้า ${fmtN(waits + again)} ราย`, sub: waits && again ? `${ST_WORD.wait} ${fmtN(waits)} | ${AGAIN_WORD} ${fmtN(again)}` : waits ? ST_WORD.wait : AGAIN_WORD, tgo: false, wait: true }]
    : mine
        .sort((a, b) => a.name.localeCompare(b.name, 'th') || a.id.localeCompare(b.id))
        .map((x) => ({ k: 'rc-' + x.id, tm, t: x.name, sub: [`งานปี ${x.year}`, x.wait ? ST_WORD.wait : AGAIN_WORD, x.why].filter(Boolean).join(' | '), tgo: false, deal: x.id }));
  const apps = tasks.filter((t) => t.date === d).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  return [...tgo, ...rc, ...apps.map((t) => ({ k: t.id, tm: t.time || 'ทั้งวัน', t: who(t), sub: kind(t) + (t.done ? ' | ทำแล้ว' : ''), tgo: false }))];
}

/** The days with a TGO round date (the calendar's second dot). */
export const tgoDaySet = (R: Round[]) => new Set(R.flatMap((r) => TGO_DATES.map(([k]) => r[k])));
