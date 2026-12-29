import { addDays, dow } from './format';
import { QUOTE_STAGE, dealMoney, dealResult, docsOf, hasPlan, jointOf, jointRole, moneyHidden, stepOf, type Deal, type DealDoc, type SalesState } from './sales';
import { noteNo } from './joint';
import { qtView } from './quotes';
import { fcFig } from './salesUi';
import type { DealContact } from './people';

/**
 * งานที่ได้: what it must have (owner, Dec 2569, item 5, pick B + C: "ใบเสนอราคาที่ยืนยันยอด, แผนชำระเงิน, ผู้ติดต่อ"). A job won
 * (YES) and still open shows what it lacks — "ขาด 2" on its row in the Sales Tracker and on its company in แผนติดต่อ —
 * until it has them all (B); recording the YES asks to make an appointment to collect them (C).
 *
 * A company of a joint quotation is paid for by its payer: the payer's confirmed quotation and plan are its own.
 */
export type WonDocKey = 'quote' | 'plan' | 'contact';
export const WON_DOCS: { k: WonDocKey; label: string; fix: string }[] = [
  { k: 'quote', label: 'ใบเสนอราคาที่ยืนยันยอดแล้ว', fix: 'แนบใบเสนอราคา' },
  { k: 'plan', label: 'แผนชำระเงิน', fix: 'ตั้งแผนชำระ' },
  { k: 'contact', label: 'ผู้ติดต่อ: เบอร์โทรหรืออีเมล', fix: 'เพิ่มผู้ติดต่อ' },
];

export interface WonDoc {
  k: WonDocKey; label: string; ok: boolean;
  /** Its state in words: "มีแล้ว", "ยังไม่มี"; a quotation not confirmed says what it still waits for (quoteState). */
  say: string;
  /** The button that sees to it, and the job that is done on (a joint quotation's quotation and plan are its payer's). */
  fix: string; on: string;
  /** The quotation attached already, not confirmed: the button shows it. */
  doc?: string;
}

/** A document's number typed in a note ("QT2026000001pay2 จ่ายวันที่ …" → "QT2026000001"), or the number a joint quotation's
 *  note names; '' without one. (four digits or more after the letters: "ส่ง QT 23/11" is a day, not a number) */
const TYPED_NO = /(?:^|[^A-Za-z])((?:GCC[-./ ]?)?(?:QTN|QUO|QT|QO|INV|IV|BIL|BL|BN)[-./ ]?\d{4,}(?:[-/]\d+)*)/gi;
/** A day or a phone number written where a document's number goes ("QT 2026-11-23", "BL 0812345678"). */
const DAY_OR_PHONE = /(?:^|\D)(?:\d{4}([-/])\d{1,2}\1\d{1,2}|\d{1,2}([-/])\d{1,2}\2\d{2,4}|0[2-9]\d{7,8})$/;
export const typedNo = (note: string) => [noteNo(note), ...[...note.matchAll(TYPED_NO)].map((x) => x[1])].find((x) => /\d/.test(x) && !DAY_OR_PHONE.test(x)) || '';

/** The quotation attached to a job: the version its card is about, else the newest one filed elsewhere (เอกสารอื่น). */
const quotationOf = (s: SalesState, d: Deal) => qtView(s, d).head?.doc || docsOf(s, d.id).filter((x) => x.kind === 'quotation').pop();

/** The quotation of a job, a joint one of its payer's: its number (of the file, else the one typed at QUOTATION; '' without)
 *  and its file. */
export function quoteOf(s: SalesState, d: Deal): { no: string; doc?: DealDoc } {
  const doc = quotationOf(s, d);
  return { no: doc?.docNo || typedNo(stepOf(s, d.id, QUOTE_STAGE).n), doc };
}

/**
 * Whether the quotation confirms the amount, and what it still waits for (owner, 29 Dec 2569: "ทำไมแนบไปแล้วแต่ระบบยังบอกขาดอยู่"):
 * its file, the file's amount, or its place as the Forecast. A number typed at QUOTATION is no file, so it is named. A
 * Forecast typed after the quotation with the same amount is confirmed by it, as the money figures say (salesUi fcFig). An
 * account that may not see amounts can tell only whether the file is there.
 */
function quoteState(s: SalesState, d: Deal, head: Deal): Pick<WonDoc, 'ok' | 'say' | 'doc'> {
  const m = dealMoney(s, head), q = quotationOf(s, head);
  if (m.fcConfirmed || (m.fcOverride && fcFig(s, head).doc?.amount === m.forecast) || (q && moneyHidden(s))) return { ok: true, say: 'มีแล้ว' };
  if (q) return { ok: false, doc: q.id, say: q.amount == null ? 'แนบไฟล์แล้ว ยังไม่ระบุยอด' : q.target === 'forecast' ? 'แนบไฟล์แล้ว แต่ยอดไม่ตรงกับ Forecast' : 'แนบไฟล์แล้ว ยังไม่นับเป็น Forecast' };
  if (head !== d && quotationOf(s, d)) return { ok: false, say: 'แนบไว้ที่บริษัทนี้ ยังไม่ได้แนบที่ใบเสนอราคาร่วม' };
  const no = typedNo(stepOf(s, head.id, QUOTE_STAGE).n) || typedNo(stepOf(s, d.id, QUOTE_STAGE).n);
  return { ok: false, say: no ? `มีเลขที่ ${no} แล้ว ยังไม่ได้แนบไฟล์` : 'ยังไม่ได้แนบไฟล์' };
}

/** A won job's list, or null when the job is not won or is closed (nothing to ask for). */
export function wonDocs(s: SalesState, d: Deal, contact: Pick<DealContact, 'phone' | 'email'>): WonDoc[] | null {
  if (d.jobStatus === 'closed' || dealResult(s, d) !== 'YES') return null;
  const head = jointRole(s, d) === 'member' ? jointOf(s, d)?.head || d : d;
  const has = (ok: boolean) => ({ ok, say: ok ? 'มีแล้ว' : 'ยังไม่มี' });
  const q = quoteState(s, d, head);
  const state: Record<WonDocKey, Partial<WonDoc> & Pick<WonDoc, 'ok' | 'say' | 'on'>> = {
    quote: { ...q, on: head.id, ...(head !== d ? { fix: 'เปิดใบเสนอราคาร่วม' } : q.doc ? { fix: 'ดูใบเสนอราคา' } : {}) },
    plan: { ...has(hasPlan(s, head.id)), on: head.id },
    contact: { ...has(!!(contact.phone || '').trim() || !!(contact.email || '').trim()), on: d.id },
  };
  return WON_DOCS.map((x) => ({ ...x, ...state[x.k] }));
}

/** How many are missing (0 when none, or when the job asks for nothing). */
export const missingN = (docs: WonDoc[] | null) => (docs ? docs.filter((x) => !x.ok).length : 0);
/** What is missing, for "ขาด N" to name: the quotation with its state. */
export const missingWords = (docs: WonDoc[]) => docs.filter((x) => !x.ok).map((x) => (x.k === 'quote' ? `${x.label} (${x.say})` : x.label)).join(', ');

/** `n` working days after `iso` (Monday to Friday): the day the collecting appointment is made for. */
export function workDaysAfter(iso: string, n: number): string {
  let d = iso;
  for (let i = 0; i < n; ) {
    d = addDays(d, 1);
    const w = dow(d);
    if (w !== 0 && w !== 6) i++;
  }
  return d;
}

/** The appointment's note: what to collect. */
export const collectNote = (docs: WonDoc[]) => 'เก็บเอกสารงานที่ได้: ' + docs.filter((x) => !x.ok).map((x) => x.label).join(', ');
