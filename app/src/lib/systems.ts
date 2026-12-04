import type { Tab } from '../state';

/**
 * The company's systems (owner, Dec 2569: "อยากให้แยกงานที่ปรึกษาเป็นอีกอันนึงเลย ... แยกฟังค์ชั่นออกจากกัน", pick B; "ยอดเงิน
 * เอามารวมกัน แต่ตอนทำงานให้ทำแยกกัน"): each system has its own menu and colour, the top bar's ระบบงาน grid moves between
 * them, and หน้าแรก stands above them all. On the UAT copy of the site only for now (lib/uat.ts); the real site stays
 * the one system it has always been (ฐานลูกค้าและงานขาย).
 *
 *  portal   หน้าแรก: choose a system; today across them (no system menu); การเงินรวม, the money of them all
 *  sales    ฐานลูกค้าและงานขาย: every page of the registry and the Sales Tracker
 *  consult  งานที่ปรึกษา: its own pages (CsPage), its own menu
 *  mp       Master Plan (CFO): its one page, the whole window (no menu)
 */
export type SysKey = 'portal' | 'sales' | 'consult' | 'mp';

/** งานที่ปรึกษา's pages (tabs/Consult.tsx). */
export type CsPage = 'dash' | 'list' | 'gantt' | 'mine' | 'bill' | 'tpl';
export const CS_PAGES: CsPage[] = ['dash', 'list', 'gantt', 'mine', 'bill', 'tpl'];

/**
 * The system page `tab` is in, `cur` the one open: มีอะไรใหม่ and คู่มือการใช้งาน belong to every system, so they open
 * in the one open (Master Plan has no menu to open them from: they open in หน้าแรก's frame).
 */
export function sysOf(tab: Tab, cur: SysKey): SysKey {
  if (tab === 'home' || tab === 'money') return 'portal';
  if (tab === 'consult') return 'consult';
  if (tab === 'mp') return 'mp';
  if (tab === 'news' || tab === 'help') return cur === 'mp' ? 'portal' : cur;
  return 'sales';
}

/** A system with no menu beside its pages. */
export const noMenu = (s: SysKey) => s === 'portal' || s === 'mp';
