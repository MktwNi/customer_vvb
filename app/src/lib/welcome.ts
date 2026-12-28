import { dow } from './format';

/**
 * The greeting after signing in (components/Welcome.tsx; owner, 28 Dec 2569: "ตอนเข้าสู่ระบบเสร็จมีการแจ้งชื่ออะไรมาแบบนี้เหมือน
 * ค่อยๆพิม"): its words, and when each letter of them appears. หน้าแรก says the same words (tabs/Home.tsx).
 */

const DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
export const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
/** "อังคาร 8 ธันวาคม 2569" */
export const longDate = (d: string) => `${DAYS[dow(d)]} ${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(0, 4) + 543}`;
/** สวัสดีตอนเช้า before noon, ตอนบ่าย until five, ตอนเย็น after, by the hour of the clock */
export const greetOf = (hour: number) => (hour < 12 ? 'สวัสดีตอนเช้า' : hour < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น');

/** A name without the "คุณ" before it (typed twice: without both). One that a vowel or a mark goes on from is the name's own:
 *  "คุณากร" keeps it. */
export const bareName = (name: string) => name.trim().replace(/^(?:คุณ(?!$|[\u0e30-\u0e3a\u0e45\u0e47-\u0e4e])\s*)+/, '').trim() || name.trim();
/** The name with one คุณ in front, a space before Latin letters; '' for no name. */
export function khun(name: string) {
  const n = bareName(name);
  return n && `คุณ${/^[\u0e00-\u0e7f]/.test(n) ? '' : ' '}${n}`;
}

/** The text in the pieces that are typed one at a time: a letter with the vowels and tone marks on it (น้ำ is one). */
export const letters = (text: string) => text.match(/\P{M}?[\p{M}\u0e33]*/gu)!.filter(Boolean);

/** In ms: the hand first, the greeting's letters, a breath in which the picture comes, the name's letters (at most
 *  `nameMax` for all of them), then the date, the time to read it, and the way out. */
export const PACE = { start: 460, hi: 54, gap: 380, ava: 60, name: 96, nameMax: 1750, sub: 160, hold: 1200, out: 560 } as const;
/** When each thing happens, in ms from the start. */
export interface Plan { hi: number[]; ava: number; name: number[]; sub: number; out: number; end: number }

/** Nobody types to a beat: each step a little longer or shorter than the last. They add up to their number. */
const SWAY = [1, 0.82, 1.14, 0.92, 1.2, 0.86, 1.06];

export function typePlan(hi: number, name: number): Plan {
  const from = (t0: number, n: number, step: number) => {
    let t = t0;
    return Array.from({ length: n }, (_, i) => (i ? (t += Math.round(step * SWAY[i % SWAY.length])) : t));
  };
  const a = from(PACE.start, hi, PACE.hi);
  const typed = a[a.length - 1] ?? PACE.start;
  const b = from(typed + PACE.gap, name, Math.min(PACE.name, PACE.nameMax / (name + 1)));
  const sub = (b[b.length - 1] ?? typed) + PACE.sub;
  const out = sub + PACE.hold;
  return { hi: a, ava: typed + PACE.ava, name: b, sub, out, end: out + PACE.out };
}
/** How many letters of each line stand at `t` ms. */
export const typedAt = (p: Plan, t: number) => ({ hi: p.hi.filter((x) => x <= t).length, name: p.name.filter((x) => x <= t).length });
