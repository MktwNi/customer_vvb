/**
 * A customer's status in the Sales Tracker (owner, 29 Dec 2569: "waiting … คือลูกค้าที่เราคาดว่าจะมีโอกาสซื้อ … อาจจะต้องมี filter
 * หรือการแบ่งกลุ่มลูกค้าว่า Waiting หรือ กำลังพูดคุย"; the look picked: the boxes over the table). Six words, in the order
 * every screen lists them:
 *
 *   ยังไม่เริ่ม | กำลังพูดคุย | เสนอราคาแล้ว | ได้งาน | Waiting | ไม่ได้งาน
 *
 * The first four make Forecast รวม. Waiting and ไม่ได้งาน stand apart (ST_APART): the money of someone who may buy one
 * day is shown beside the total, never inside it, and a lost job's is not counted.
 *
 * A status is read from what is recorded (lib/sales.ts custStatus): the result at CLOSE, a quotation, a contact. Only
 * what nobody can read from the steps is kept, in one mark per job: it is Waiting (until which day, and what it waits
 * for); it is back to talking though a quotation went out; or, on a joint quotation, it is all still being talked about
 * or quoted though one of its companies had said YES by itself. The mark is a step record under a name no stage has
 * (`dstep/<deal>/@STATUS`: `d` the day, `n` the word), so it syncs, merges and goes with its job as the steps do, and a
 * browser on an older build passes it by.
 *
 * Words and the mark's written form only: this file imports nothing (lib/sales.ts builds the rules on top of it).
 */
import type { StageKey } from './types';

export type CustSt = 'new' | 'talk' | 'quoted' | 'won' | 'wait' | 'lost';
/** In the order the screens list them. */
export const CUST_STS: readonly CustSt[] = ['new', 'talk', 'quoted', 'won', 'wait', 'lost'];
/** Beside Forecast รวม, not in it. */
export const ST_APART: readonly CustSt[] = ['wait', 'lost'];
/** Talks go on: no answer yet, and nobody has put it off. */
export const ST_ASKED: readonly CustSt[] = ['new', 'talk', 'quoted'];
/** What a person can pick (ยังไม่เริ่ม is only ever read: nothing is recorded yet). */
export const ST_PICKS: readonly CustSt[] = ['talk', 'quoted', 'won', 'wait', 'lost'];

export const ST_WORD: Record<CustSt, string> = {
  new: 'ยังไม่เริ่ม',
  talk: 'กำลังพูดคุย',
  quoted: 'เสนอราคาแล้ว',
  won: 'ได้งาน',
  wait: 'Waiting',
  lost: 'ไม่ได้งาน',
};
/** One line under the word where it is picked. */
export const ST_DESC: Record<CustSt, string> = {
  new: 'เพิ่มเข้าตารางแล้ว ยังไม่ได้ติดต่อ',
  talk: 'ติดต่อแล้ว ยังคุยกันอยู่',
  quoted: 'ส่งใบเสนอราคาแล้ว ลูกค้ากำลังตัดสินใจ',
  won: 'ลูกค้าตกลงซื้อแล้ว',
  wait: 'คาดว่ามีโอกาสซื้อ รอติดต่อใหม่ตามวันที่ตั้งไว้',
  lost: 'ลูกค้าไม่ซื้อ',
};
/** Its mark (components/ui.tsx Status): ○ ● ● ✓ ◐ ■ */
export const ST_KIND: Record<CustSt, 'neutral' | 'info' | 'ok' | 'warn' | 'closed'> = { new: 'neutral', talk: 'info', quoted: 'info', won: 'ok', wait: 'warn', lost: 'closed' };

/** The stage name the mark is stored under. No stage of a team has it: a stage's name is typed by people. */
export const STATUS_KEY = '@STATUS';
/** The longest "รออะไรอยู่". */
export const WHY_MAX = 200;
/** What a person said about the status: Waiting (`day` to contact again, '' none; `why` what it waits for), back to
 *  talking since `day`, or, of a joint quotation, เสนอราคาแล้ว for all of it since `day`. */
export interface StMark { st: 'wait' | 'talk' | 'quoted'; day: string; why: string }

const WAITING = 'WAITING', TALKING = 'TALKING', QUOTED = 'QUOTED';
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, WHY_MAX);

/** The mark a record holds; null for none, or for a text this app did not write. */
export function markOf(rec: { d: string; n: string } | undefined): StMark | null {
  const n = (rec?.n || '').trim();
  if (n === TALKING) return { st: 'talk', day: rec!.d, why: '' };
  if (n === QUOTED) return { st: 'quoted', day: rec!.d, why: '' };
  if (n === WAITING || n.startsWith(WAITING + ':')) return { st: 'wait', day: rec!.d, why: oneLine(n.slice(WAITING.length + 1)) };
  return null;
}
/** The record a mark is written as. */
export function markRec(m: StMark): { d: string; n: string } {
  const why = m.st === 'wait' ? oneLine(m.why) : '';
  return { d: m.day, n: m.st === 'talk' ? TALKING : m.st === 'quoted' ? QUOTED : why ? `${WAITING}: ${why}` : WAITING };
}

/** Do two step records say the same (null = no record). */
export const sameStep = (a: { d: string; n: string } | null, b: { d: string; n: string } | null) => a === b || (!!a && !!b && a.d === b.d && a.n === b.n);

/** What a change of status wrote (engine setCustStatus), so that "เลิกทำ" puts it back: the job's step records before and
 *  after it (`k` the stage; null = no record), and the company's stage in แผนติดต่อ when that moved too. */
export interface StUndo {
  id: string;
  from: CustSt;
  to: CustSt;
  rec: { k: string; was: { d: string; n: string } | null; now: { d: string; n: string } | null }[];
  stage?: { gid: number; was: StageKey; now: StageKey };
}
/** What the tab Waiting just saved (engine setWaitDay, contacted, setAgain), so that "เลิกทำ" puts it back: the Waiting
 *  customers' marks, the days that closed jobs are kept until, and the contact recorded with them. */
export interface WaitUndo {
  st: StUndo[];
  kept: { id: string; was: string; now: string }[];
  act?: { deal: string; id: string };
}
