/**
 * Being reminded of a finished job's next one (เตือนต่องาน) and starting its next cycle (เปิดรอบใหม่).
 *
 * - A job closed with a day to be reminded on (components/CloseJob.tsx) keeps that date (`recontact`, ISO). It is still a
 *   closed job (the ปิดงาน tab, the counts, สรุปผู้บริหาร), its result and its amounts as they were; the tab Waiting lists it
 *   among the customers to contact again (lib/waitList.ts). Those once closed with "ปิดแต่เก็บไว้ติดตาม" hold the same date. A
 *   job reopened loses it; clearing it returns the job to a plain ปิดงาน.
 * - เปิดรอบใหม่ starts a NEW job of the same company for a later year (`from`: the job it continues). It takes the
 *   company, the contact details, who looks after it, where it sits and its services; nothing of the work (steps,
 *   documents, quotations, payments, the plan, the result). The old job is not changed beyond its history line and the
 *   day it was kept until, which ends with the cycle it was for.
 * - A joint quotation is one job of all its companies: one day, on its payer's row (never on a company's), and one new
 *   cycle, a joint quotation again with the companies still in it (engine newCycle, lib/joint.ts jointCycle).
 * Pure functions only (no engine, no DOM).
 */
import { isoTh, pad } from './format';
import { beYear, jointRole, type Deal, type SalesState } from './sales';

/** Its words, the same wherever they are read. */
export const AGAIN_WORD = 'เตือนต่องาน';
export const AGAIN_LABEL = 'เตือนต่องานปีหน้า';
export const AGAIN_HINT = 'ผลยังเป็นได้งาน ยอดไม่เปลี่ยน ถึงวันแล้วขึ้นเตือนในแท็บ Waiting';
/** The same of a joint quotation: one reminder, however many companies it has. */
export const AGAIN_HINT_JOINT = 'เตือนครั้งเดียวทั้งใบ ' + AGAIN_HINT;
export const AGAIN_DAY = 'วันที่เตือนต่องาน';
export const CYCLE_LABEL = 'เปิดรอบใหม่';

/** A real calendar date written yyyy-mm-dd, or '' (anything else, 2569-02-30 included). */
export function isoDay(v: unknown): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return '';
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? v : '';
}

/** The same day one year later; 29 February goes to 28 February. */
export function yearLater(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate(); // the last day of month m in the next year
  return `${y + 1}-${pad(m)}-${pad(Math.min(d, last))}`;
}

/** What is wrong with a day typed to contact a customer again, or to be reminded of a finished job: '' when it is fine. One
 *  already past makes no sense for what is still to be done. */
export function recontactErr(v: string, today: string): string {
  if (!v) return 'ใส่วันที่ก่อน';
  if (!isoDay(v)) return 'วันที่ไม่ถูกต้อง';
  if (v < today) return 'เลือกวันนี้หรือวันหลังจากนี้';
  return '';
}

/** The same of the next day, asked for as a contact made today is saved: today is done, so it has to be a later one (on the
 *  day itself nobody would be reminded: lib/sales.ts waitOf 'used'). */
export const nextErr = (v: string, today: string) => recontactErr(v, today) || (v === today ? 'วันนี้ติดต่อไปแล้ว เลือกวันหลังจากวันนี้' : '');

/** A job's recontact date: set on a closed job (a joint quotation's on its payer's row), a real date; '' otherwise (an
 *  open job, a company of a joint quotation, a date that is not one). */
export function recontactOf(s: SalesState, d: Pick<Deal, 'id' | 'jobStatus' | 'recontact'>): string {
  return d.jobStatus === 'closed' && jointRole(s, d) !== 'member' ? isoDay(d.recontact) : '';
}

/** The line of a job that is kept: "เตือนต่องาน 6 ต.ค. 2570". */
export const keptLine = (date: string) => `${AGAIN_WORD} ${isoTh(date)}`;

/** The years a new cycle may start in: the tracker's years and the next year, each once, in order, and only those
 *  after the job's own year (a new cycle is a later job, never a second one in the same year). */
export function cycleYears(deals: readonly Pick<Deal, 'year'>[], from: string, next: string): string[] {
  const ys = new Set([...deals.map((d) => d.year), next]);
  return [...ys].filter((y) => /^\d{4}$/.test(y) && +y > +from).sort((a, b) => +a - +b);
}

/** The year a new cycle starts in when the person changes nothing: the next year, when it is offered. */
export const cycleDefault = (years: readonly string[], next: string) => (years.includes(next) ? next : years[0] || '');

/** The next year as the tracker writes years (Buddhist era), counted from `iso` (today). */
export const nextYear = (iso?: string) => String(+beYear(iso) + 1);

/** Why this job may not start a new cycle, said plainly; '' when it may. The account's right is checked by the
 *  engine (edit.deal on its own work), so a viewer reads the same reason here as the engine refuses with. */
export function cycleBlock(s: SalesState, d: Pick<Deal, 'id' | 'jobStatus'>): string {
  if (d.jobStatus !== 'closed') return 'งานนี้ยังเปิดอยู่ ปิดงานก่อนจึงเปิดรอบใหม่ได้';
  if (jointRole(s, d) === 'member') return 'ใบเสนอราคาร่วมเปิดรอบใหม่ทั้งใบที่แถวของผู้จ่าย';
  return '';
}

/** The fields a new cycle takes from the job it continues (`from`): the company and its contact, who looks after
 *  it, where it sits, its services and sources. contactDate is empty, the job is open, nothing else is copied. */
export function cycleFields(d: Deal, year: string): Partial<Deal> {
  return {
    year,
    section: d.section,
    gid: d.gid,
    client: d.client,
    contactName: d.contactName,
    phone: d.phone,
    email: d.email,
    resp: d.resp,
    ...(d.co?.length ? { co: d.co.slice() } : {}),
    referral: d.referral,
    source: d.source.slice(),
    service: d.service.slice(),
    contactDate: '',
    jobStatus: 'open',
    closedDate: '',
    from: d.id,
  };
}

/** The history lines of a new cycle: the old job "เปิดรอบใหม่ปี <year>", the new one "ต่อจากรอบปี <old year>". */
export const cycleLogs = (oldYear: string, year: string) => ({ old: `เปิดรอบใหม่ปี ${year}`, next: `ต่อจากรอบปี ${oldYear}` });

/** A stable 53-bit hash of a text, in base 36: the same on every browser (the way customIdOf hashes a company name). */
function hashId(text: string): string {
  let h1 = 0x811c9dc5, h2 = 0x5bd1e995;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    h1 = Math.imul(h1 ^ cp, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ cp, 0x2c1b3c6d) >>> 0;
  }
  return (h1 * 0x200000 + (h2 & 0x1fffff)).toString(36);
}
/** The id of the job a new cycle starts: the same on every browser for one old job and year. So two browsers that start
 *  the same cycle before they sync write the same record, create-only (engine newCycle): it is one job, not two. */
export const cycleIdOf = (from: string, year: string) => `cy-${hashId(JSON.stringify([from, year]))}`;
/** The id of one history line of a cycle: 'old' on the old job, 'next' on the new one. The same on every browser. */
export const cycleLogIdOf = (from: string, year: string, side: 'old' | 'next') => `cl-${hashId(JSON.stringify([from, year, side]))}`;
/** A new cycle's job keeps the year it started in: its id is the cycle of its old job for that year (cycleIdOf), so a job
 *  moved to another year would hold the id of the year it left, and a new cycle of that year would be refused for a job
 *  that is no longer there. */
export const isCycleJob = (d: { id: string; year: string; from?: string }) => !!d.from && d.id === cycleIdOf(d.from, d.year);
/** Why a new cycle's job cannot change its year (engine updateDeal and jointYearBlock, DealPanel), and how to take back one
 *  started in the wrong year ('' for any other job): of a joint quotation the rows made with it go, never one of that year
 *  that was there before and was taken along (lib/joint.ts jointCycle). */
export const cycleStuck = (s: SalesState, d: Deal) =>
  isCycleJob(d) ? `งานรอบใหม่ย้ายปีไม่ได้ | ถ้าเปิดผิดปี ให้ผู้ดูแลระบบ${jointRole(s, d) === 'plain' ? 'ลบงานนี้' : 'ยกเลิกใบเสนอราคาร่วมนี้ และลบเฉพาะแถวที่สร้างพร้อมใบนี้'} แล้วเปิดรอบใหม่ในปีที่ถูกต้อง` : '';
