import type { Tab } from '../state';

/**
 * The company's systems (owner, Dec 2569: "อยากให้แยกงานที่ปรึกษาเป็นอีกอันนึงเลย ... แยกฟังค์ชั่นออกจากกัน", pick B; "ยอดเงิน
 * เอามารวมกัน แต่ตอนทำงานให้ทำแยกกัน"): each system has its own menu and colour, the top bar's ระบบงาน grid moves between
 * them, and หน้าแรก stands above them all. On UAT first, then the real site too (lib/uat.ts SYSTEMS_ON; owner, Dec 8
 * 2569: "อยากให้เวปจริงเหมือน UAT"); with it off a site is the one system it was (ฐานลูกค้าและงานขาย).
 *
 *  portal   หน้าแรก: choose a system; today across them (no system menu); การเงินรวม, the money of them all
 *  sales    ฐานลูกค้าและงานขาย: every page of the registry and the Sales Tracker
 *  consult  งานที่ปรึกษา: its own pages (CsPage), its own menu
 *  mp       Master Plan (CFO): its one page, the whole window (no menu)
 *  event    คอร์สอบรม & Event: the training courses GCC runs (tabs/Event.tsx), its own pages (EvPage), its own menu
 */
export type SysKey = 'portal' | 'sales' | 'consult' | 'mp' | 'event';

/** งานที่ปรึกษา's pages (tabs/Consult.tsx). */
export type CsPage = 'dash' | 'list' | 'gantt' | 'mine' | 'bill' | 'tpl';
export const CS_PAGES: CsPage[] = ['dash', 'list', 'gantt', 'mine', 'bill', 'tpl'];

/** คอร์สอบรม & Event's pages (tabs/Event.tsx); a course run (รุ่น) opens on รุ่นอบรม with its own tabs (EvTab). */
export type EvPage = 'dash' | 'batches' | 'cal' | 'checkin' | 'promo' | 'ads' | 'people' | 'leads' | 'courses';
export const EV_PAGES: EvPage[] = ['dash', 'batches', 'cal', 'checkin', 'promo', 'ads', 'people', 'leads', 'courses'];
/** คอร์สอบรม's pages not built on the team's data yet (แคมเปญและลิงก์สมัคร, ส่งต่อฝ่ายขาย, หลักสูตรและแม่แบบ): kept as
 *  designs on sample runs, off the menu until they are (owner, Dec 8 2569: no made-up data on the site, "เอาออกทุกระบบ"). */
export const EV_DRAFT: EvPage[] = ['ads', 'leads', 'courses'];
/** The page shown for the one kept (a page off the menu opens ภาพรวม). */
export const evShown = (p: EvPage): EvPage => (EV_DRAFT.includes(p) ? 'dash' : p);
export type EvTab = 'ov' | 'reg' | 'att' | 'seat' | 'doc' | 'post' | 'task' | 'set';

/**
 * The system page `tab` is in, `cur` the one open: มีอะไรใหม่ and คู่มือการใช้งาน belong to every system, so they open
 * in the one open (Master Plan has no menu to open them from: they open in หน้าแรก's frame).
 */
export function sysOf(tab: Tab, cur: SysKey): SysKey {
  if (tab === 'home' || tab === 'money') return 'portal';
  if (tab === 'consult') return 'consult';
  if (tab === 'event') return 'event';
  if (tab === 'mp') return 'mp';
  if (tab === 'news' || tab === 'help') return cur === 'mp' ? 'portal' : cur;
  return 'sales';
}

/** A system with no menu beside its pages. */
export const noMenu = (s: SysKey) => s === 'portal' || s === 'mp';
