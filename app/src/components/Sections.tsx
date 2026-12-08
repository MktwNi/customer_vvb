import { useApp, type Tab } from '../state';
import { Icon, type IconName } from './icons';
import { pageOk, TABS } from './Sidebar';
import { fmtN, todayISO } from '../lib/format';
import { overdueDays } from '../lib/sales';
import { SYSTEMS_ON } from '../lib/uat';
import type { GccEngine } from '../lib/engine';
import type { CsPage, EvPage, SysKey } from '../lib/systems';

/**
 * เมนูแบบ A (owner, Dec 2569, from the research on business apps: "5 เมนู + แท็บในหน้า"): the sales system's menu has
 * five entries, and the pages of one entry are tabs at the top of the page (SectionTabs), so every page is still there
 * and its link (go('dedup'), a help article) still opens it. On phones a bar at the foot of the screen (BottomBar)
 * holds the pages used every day and the full menu.
 */
export interface Section { id: string; label: string; icon: IconName; tabs: Tab[] }
export const SECTIONS: Section[] = [
  { id: 'ov', label: 'ภาพรวม', icon: 'overview', tabs: ['overview', 'exec'] },
  { id: 'sales', label: 'Sales Tracker', icon: 'sales', tabs: ['sales'] },
  { id: 'cust', label: 'ลูกค้า', icon: 'company', tabs: ['search', 'people', 'track', 'map'] },
  { id: 'plan', label: 'แผนติดต่อ', icon: 'plan', tabs: ['plan'] },
  { id: 'data', label: 'จัดการข้อมูล', icon: 'update', tabs: ['update', 'dedup', 'notes', 'users'] },
];
export const sectionOf = (t: Tab) => SECTIONS.find((s) => s.tabs.includes(t));
/** The pages of a section this account may open. */
export const tabsOf = (e: Pick<GccEngine, 'can' | 'role'>, s: Section) => s.tabs.filter((t) => pageOk(e, t));
const label = (t: Tab) => TABS.find(([k]) => k === t)?.[1] || t;

/** The page a section opens on: the one of it opened last (this visit), else its first. */
const lastOf: Record<string, Tab> = {};
export function useOpenSection() {
  const { engine: e, go } = useApp();
  return (s: Section) => {
    const ts = tabsOf(e, s);
    const t = ts.includes(lastOf[s.id]) ? lastOf[s.id] : ts[0];
    if (t) go(t);
  };
}

/** The tabs of the open page's section, above the page: none for a section of one page. */
export function SectionTabs() {
  const { engine: e, ui, go } = useApp();
  const s = sectionOf(ui.tab);
  if (!s) return null;
  const ts = tabsOf(e, s);
  if (ts.length < 2 || !ts.includes(ui.tab)) return null;
  lastOf[s.id] = ui.tab;
  return (
    <nav className="sec-tabs" aria-label={`หน้าใน ${s.label}`}>
      <span className="sec-list">
        {ts.map((t) => (
          <button key={t} type="button" className="sec-tab" aria-current={t === ui.tab ? 'page' : undefined} onClick={() => t !== ui.tab && go(t)}>
            {label(t)}
          </button>
        ))}
      </span>
    </nav>
  );
}

interface BarItem { id: string; label: string; icon: IconName; on: boolean; open: () => void; b?: number }

/**
 * Phones: the menu at the foot of the screen (research: "แถบเมนูด้านล่าง 3–5 ปุ่ม"), the open system's pages used
 * every day, then เมนู for the rest (the drawer). หน้าแรก and Master Plan, which have no menu, get the systems.
 */
export function BottomBar({ sys, menuOpen, onMenu }: { sys: SysKey; menuOpen: boolean; onMenu: () => void }) {
  const { engine: e, ui, go } = useApp();
  // the Sales Tracker's overdue follow-ups, as on the menu
  const today = todayISO();
  const overdue = e.ready ? Object.values(e.sales.deals).filter((d) => d.year === ui.slYear && overdueDays(e.sales, d, today) != null).length : 0;
  const openSection = useOpenSection();
  const items: BarItem[] = [];
  const sec = (id: string, b = 0) => {
    const s = SECTIONS.find((x) => x.id === id)!;
    if (!tabsOf(e, s).length) return;
    items.push({ id: 's-' + id, label: s.label === 'Sales Tracker' ? 'งานขาย' : s.label, icon: s.icon, on: !!s.tabs.includes(ui.tab) && sys === 'sales', open: () => openSection(s), b });
  };
  const cs = (k: CsPage, l: string, icon: IconName) => items.push({ id: 'cs-' + k, label: l, icon, on: ui.tab === 'consult' && ui.csPage === k, open: () => go('consult', { csPage: k, csProj: null }) });
  const ev = (k: EvPage, l: string, icon: IconName) => items.push({ id: 'ev-' + k, label: l, icon, on: ui.tab === 'event' && ui.evPage === k, open: () => go('event', { evPage: k, evBatch: null }) });
  const page = (t: Tab, l: string, icon: IconName) => pageOk(e, t) && items.push({ id: t, label: l, icon, on: ui.tab === t, open: () => go(t) });
  if (sys === 'consult') {
    if (SYSTEMS_ON) page('home', 'หน้าแรก', 'home');
    cs('dash', 'ภาพรวม', 'overview');
    cs('list', 'โครงการ', 'briefcase');
    cs('mine', 'งานของฉัน', 'check');
  } else if (sys === 'event') {
    if (SYSTEMS_ON) page('home', 'หน้าแรก', 'home');
    ev('dash', 'ภาพรวม', 'overview');
    ev('batches', 'รุ่นอบรม', 'ticket');
    ev('checkin', 'เช็กอิน', 'qr');
  } else if (sys === 'sales') {
    if (SYSTEMS_ON) page('home', 'หน้าแรก', 'home');
    else sec('ov');
    sec('sales', overdue);
    sec('cust');
    sec('plan');
  } else {
    page('home', 'หน้าแรก', 'home');
    items.push({ id: 'sys-sales', label: 'งานขาย', icon: 'sales', on: false, open: () => go(pageOk(e, 'sales') ? 'sales' : 'overview') });
    page('consult', 'ที่ปรึกษา', 'briefcase');
    page('money', 'การเงิน', 'summary');
    page('mp', 'Master Plan', 'audit');
  }
  const menu = sys === 'sales' || sys === 'consult' || sys === 'event';
  const shown = items.slice(0, menu ? 4 : 5);
  return (
    <nav className="bbar" aria-label="เมนูด้านล่าง">
      {shown.map((it) => (
        <button key={it.id} type="button" className="bbar-it" aria-current={it.on ? 'page' : undefined} onClick={it.open} aria-label={it.b ? `${it.label} ค้างติดตาม ${fmtN(it.b)} ราย` : undefined}>
          <span className="bbar-ico">
            <Icon name={it.icon} />
            {!!it.b && <span className="bbar-dot" aria-hidden="true">{it.b > 99 ? '99+' : fmtN(it.b)}</span>}
          </span>
          <span className="bbar-l">{it.label}</span>
        </button>
      ))}
      {menu && (
        <button id="menu-btn" type="button" className="bbar-it" onClick={onMenu} aria-expanded={menuOpen} aria-controls="side-nav">
          <span className="bbar-ico"><Icon name="menu" /></span>
          <span className="bbar-l">เมนู</span>
        </button>
      )}
    </nav>
  );
}
