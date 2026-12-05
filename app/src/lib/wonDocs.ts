import { addDays, dow } from './format';
import { dealMoney, dealResult, hasPlan, jointOf, jointRole, type Deal, type SalesState } from './sales';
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

export interface WonDoc { k: WonDocKey; label: string; fix: string; ok: boolean }

/** A won job's list, or null when the job is not won or is closed (nothing to ask for). */
export function wonDocs(s: SalesState, d: Deal, contact: Pick<DealContact, 'phone' | 'email'>): WonDoc[] | null {
  if (d.jobStatus === 'closed' || dealResult(s, d) !== 'YES') return null;
  const head = jointRole(s, d) === 'member' ? jointOf(s, d)?.head || d : d;
  const ok: Record<WonDocKey, boolean> = {
    quote: dealMoney(s, head).fcConfirmed,
    plan: hasPlan(s, head.id),
    contact: !!(contact.phone || '').trim() || !!(contact.email || '').trim(),
  };
  return WON_DOCS.map((x) => ({ ...x, ok: ok[x.k] }));
}

/** How many are missing (0 when none, or when the job asks for nothing). */
export const missingN = (docs: WonDoc[] | null) => (docs ? docs.filter((x) => !x.ok).length : 0);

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
