import { useEffect, useRef, useState } from 'react';
import { useApp, useEngineVersion, type Tab } from '../state';
import { fmtN, isoTh, todayISO } from '../lib/format';
import { Icon, type IconName } from './icons';
import { overdueDays } from '../lib/sales';
import mark from '../assets/gcc-mark.png';
import { useSlide } from './useSlide';
import { RoleChip, nameLetter } from './Login';
import { menuKeys, usePopover } from './usePopover';
import type { GccEngine } from '../lib/engine';
import type { CapId } from '../lib/caps';
import { UAT } from '../lib/uat';
import { PREF, prefs } from '../lib/storage';
import { latestNews, newsFor } from '../lib/whatsNew';
import type { CsPage, SysKey } from '../lib/systems';
import { SECTIONS, tabsOf, useOpenSection } from './Sections';

/** `cap`: shown only to an account holding it (lib/caps.ts); `accounts`: only in a team that signs in
 *  with accounts. The registry's pages (ภาพรวม ค้นหา ติดตาม แผนที่ หมายเหตุ) are public data: always there. */
export interface NavItem { key: Tab; label: string; icon: IconName; cap?: CapId; accounts?: boolean }

/**
 * Main navigation, grouped like a CRM sidebar. To add a feature: add its key to `Tab` (state.tsx),
 * render it in App.tsx, and add an entry here (in an existing group or a new one). A group with no
 * title stands apart at the foot of the menu (the help center: not a page of data).
 */
/** The UAT copy's systems (lib/systems.ts): their pages open from หน้าแรก and the top bar's ระบบงาน grid, not this menu. */
const SYS_GROUP = 'ระบบงาน GCC';
export const NAV: { title: string; items: NavItem[] }[] = [
  // หน้าแรก: the systems this account may open and today across them (tabs/Home.tsx) —
  // on the UAT copy of the site only for now (lib/uat.ts)
  ...(UAT
    ? [{ title: SYS_GROUP, items: [{ key: 'home', label: 'หน้าแรก', icon: 'home' }, { key: 'consult', label: 'งานที่ปรึกษา', icon: 'briefcase' }, { key: 'mp', label: 'Master Plan (CFO)', icon: 'audit', cap: 'mp.view' }, { key: 'money', label: 'การเงินรวม', icon: 'summary', cap: 'view.money' }] as NavItem[] }]
    : []),
  {
    title: 'งานขาย',
    items: [
      { key: 'overview', label: 'ภาพรวม', icon: 'overview' },
      { key: 'exec', label: 'สรุปผู้บริหาร', icon: 'summary', cap: 'view.sales' },
      { key: 'sales', label: 'Sales Tracker', icon: 'sales', cap: 'view.sales' },
      { key: 'people', label: 'ผู้ติดต่อ', icon: 'people', cap: 'view.sales' },
      { key: 'search', label: 'ค้นหา', icon: 'search' },
      { key: 'track', label: 'ติดตาม', icon: 'track' },
      { key: 'plan', label: 'แผนติดต่อ', icon: 'plan', cap: 'view.plan' },
      { key: 'map', label: 'แผนที่', icon: 'map' },
    ],
  },
  {
    title: 'จัดการข้อมูล',
    items: [
      { key: 'dedup', label: 'ตรวจข้อมูลซ้ำ', icon: 'dedup' },
      { key: 'update', label: 'อัปเดตข้อมูล', icon: 'update' },
      { key: 'notes', label: 'หมายเหตุ', icon: 'notes' },
      { key: 'users', label: 'ผู้ใช้และสิทธิ์', icon: 'shield', cap: 'set.users', accounts: true },
    ],
  },
  { title: '', items: [{ key: 'news', label: 'มีอะไรใหม่', icon: 'spark' }, { key: 'help', label: 'คู่มือการใช้งาน', icon: 'info' }] },
];
/** งานที่ปรึกษา's own menu (tabs/Consult.tsx): its pages, วางบิล for the accounts that see amounts. */
export const CS_NAV: { title: string; items: { cs: CsPage; label: string; icon: IconName; cap?: CapId }[] }[] = [
  {
    title: 'งานที่ปรึกษา',
    items: [
      { cs: 'dash', label: 'ภาพรวม', icon: 'overview' },
      { cs: 'list', label: 'โครงการ', icon: 'briefcase' },
      { cs: 'gantt', label: 'แผนงานรวม', icon: 'plan' },
      { cs: 'mine', label: 'งานของฉัน', icon: 'check' },
    ],
  },
  { title: 'การเงิน', items: [{ cs: 'bill', label: 'วางบิลและค่าใช้จ่าย', icon: 'sales', cap: 'view.money' }] },
  { title: 'ตั้งค่า', items: [{ cs: 'tpl', label: 'แม่แบบแผนงาน', icon: 'notes' }] },
];
export const csLabel = (k: CsPage) => CS_NAV.flatMap((g) => g.items).find((i) => i.cs === k)?.label || 'งานที่ปรึกษา';
/** A line of the menu as drawn: a page of the open system. */
interface Entry { id: string; label: string; icon: IconName; on: boolean; open: () => void; b: number; rq: boolean; nw: boolean }

export const TABS: [Tab, string][] = NAV.flatMap((g) => g.items.map((i): [Tab, string] => [i.key, i.label]));
const ITEM = new Map(NAV.flatMap((g) => g.items.map((i): [Tab, NavItem] => [i.key, i])));
/** May this account open page `t`? (the menu shows it, App renders it, the help center links to it) */
export function pageOk(e: Pick<GccEngine, 'can' | 'role'>, t: Tab) {
  if (t === 'home' || t === 'consult') return UAT;
  // Master Plan (CFO), moved in from its own site: on UAT for now, for the accounts given ดู Master Plan
  if (t === 'mp') return UAT && e.can('mp.view');
  // การเงินรวม (tabs/Money.tsx): every job's money, for the accounts that see amounts
  if (t === 'money') return UAT && e.can('view.money');
  const it = ITEM.get(t);
  if (!it) return true;
  if (it.accounts && e.role() == null) return false;
  return !it.cap || e.can(it.cap);
}

/** Matches the CSS breakpoint where the sidebar becomes a slide-out drawer. */
export const MOBILE_NAV = '(max-width: 900px)';
/** From this width the full menu can stay docked beside the page. */
export const WIDE_NAV = '(min-width: 1280px)';
export function useMedia(q: string) {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(q).matches;
  const [m, setM] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

/** One line describing the loaded data (shown in the top bar, and in the drawer on phones). */
export function useDataLine() {
  const { engine: e } = useApp();
  if (!e.ready) return 'กำลังโหลด…';
  const src = e.base.source === 'upload' ? `ไฟล์ที่อัปโหลด ${e.base.fileName || ''}` : 'ไฟล์ข้อมูลต้นฉบับของเว็บ';
  return `ข้อมูล ณ ${isoTh(e.base.asOf)} · ${src} · ${fmtN(e.B.companies.length)} บริษัท · ${fmtN(e.B.certs.length)} ใบรับรอง CFO`;
}

/**
 * Wide screens: the full menu docked beside the page (☰ in the top bar folds it to an icon rail).
 * 901–1279px: an icon rail; ☰ slides the full menu out over the page, and choosing an item, clicking
 * outside or Escape folds it back. Phones (<= 900px): a drawer opened from the top bar.
 */
export function Sidebar({ open, docked, mobile, onClose, sys = 'sales' }: { open: boolean; docked: boolean; mobile: boolean; onClose: () => void; sys?: SysKey }) {
  const { engine: e, ui, go, set } = useApp();
  useEngineVersion();
  const closeRef = useRef<HTMLButtonElement>(null);
  const ready = e.ready;
  const rail = !mobile && !docked && !open; // icons only
  const mode = mobile ? '' : docked ? ' dock tabs' : open ? ' over' : ' rail tabs';
  // the open page's tab slides to the page chosen (folding the menu just moves it, see useSlide)
  const navRef = useRef<HTMLElement>(null);
  const role = e.role();
  const s = e.session;

  // the Sales Tracker's overdue follow-ups (red), and for whoever approves them the permission requests
  // waiting (brand ink: information, not something late)
  const badges: Partial<Record<Tab, number>> = {};
  if (ready) {
    const today = todayISO();
    const yearDeals = Object.values(e.sales.deals).filter((d) => d.year === ui.slYear);
    badges.sales = yearDeals.filter((d) => overdueDays(e.sales, d, today) != null).length;
  }
  if (s && e.can('set.users')) badges.users = s.rq || 0;
  // มีอะไรใหม่: "ใหม่" until this browser opens the newest round (lib/whatsNew.ts)
  const latest = latestNews(newsFor(UAT));
  const [seen, setSeen] = useState(() => prefs.get<string>(PREF.news, ''));
  useEffect(() => {
    if (ui.tab !== 'news' || !latest || seen === latest) return;
    prefs.set(PREF.news, latest);
    setSeen(latest);
  }, [ui.tab, latest, seen]);
  const fresh = !!latest && seen !== latest;
  const cs = sys === 'consult';
  const openSection = useOpenSection();
  const addCo = cs ? e.can('cs.edit') : e.can('edit.cust') || e.can('edit.deal');

  // the menu of the system open (lib/systems.ts): the registry's and the Sales Tracker's pages this account has, or
  // งานที่ปรึกษา's own; มีอะไรใหม่ and คู่มือ at the foot of every system's
  const tabEntry = (it: NavItem): Entry => {
    const b = badges[it.key] || 0;
    return { id: it.key, label: it.label, icon: it.icon, on: ready && ui.tab === it.key, open: () => go(it.key), b, rq: it.key === 'users', nw: it.key === 'news' && fresh };
  };
  const groups: { title: string; items: Entry[] }[] = [
    ...(cs
      ? CS_NAV.map((g) => ({
          title: g.title,
          items: g.items.filter((it) => !it.cap || e.can(it.cap)).map((it): Entry => ({ id: 'cs-' + it.cs, label: it.label, icon: it.icon, on: ready && ui.tab === 'consult' && ui.csPage === it.cs, open: () => go('consult', { csPage: it.cs, csProj: null }), b: 0, rq: false, nw: false })),
        }))
      : // เมนูแบบ A (components/Sections.tsx): five entries, the pages of each are tabs on the page
        [{
          title: 'งานขาย',
          items: SECTIONS.filter((x) => tabsOf(e, x).length).map((x): Entry => {
            const rq = x.tabs.includes('users') && (badges.users || 0) > 0;
            const b = x.tabs.reduce((n, t) => n + (badges[t] || 0), 0);
            return { id: 'sec-' + x.id, label: x.label, icon: x.icon, on: ready && x.tabs.includes(ui.tab), open: () => openSection(x), b, rq, nw: false };
          }),
        }]),
    ...NAV.filter((g) => !g.title).map((g) => ({ title: '', items: g.items.filter((it) => pageOk(e, it.key)).map(tabEntry) })),
  ];
  // the open page's tab slides to the page chosen; an item that comes or goes places the highlight again
  const shown = groups.flatMap((g) => g.items.map((i) => i.id)).join(',');
  useSlide(navRef, '.side-item[aria-current=page]', ready ? ui.tab + '|' + ui.csPage + '|' + shown : '');

  // open menu: Escape folds it and focus returns to the button that opened it;
  // on phones focus also moves into the drawer
  useEffect(() => {
    if (!open) return;
    if (mobile) closeRef.current?.focus();
    else (document.querySelector<HTMLElement>('#side-nav .side-item[aria-current=page]') || document.querySelector<HTMLElement>('#side-nav .side-item'))?.focus();
    const kd = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.stopPropagation();
      onClose();
      document.getElementById(mobile ? 'menu-btn' : 'rail-btn')?.focus();
    };
    document.addEventListener('keydown', kd, true);
    return () => document.removeEventListener('keydown', kd, true);
  }, [open, mobile, onClose]);

  return (
    <>
      <div className={'side-backdrop' + (open ? ' open' : '')} onClick={onClose} />
      <aside id="side-nav" className={'side' + mode + (open ? ' open' : '')} aria-label="เมนูหลัก">
        <div className="side-brand">
          <img className="side-mark" src={mark} alt="Global Carbon Corporation" width={36} height={36} />
          <span className="side-brand-text lbl">
            <b className="brand-word"><span className="bw">Global Carbon</span> <span className="bw">Corporation</span></b>
            <small>ฐานข้อมูลลูกค้า GCC</small>
          </span>
          <button ref={closeRef} className="side-close" onClick={onClose} aria-label="ปิดเมนู">
            <Icon name="close" />
          </button>
        </div>
        <div className="side-cta">
          {addCo && cs ? (
            <button type="button" className="side-add" disabled={!ready} title={rail ? 'เพิ่มโครงการ' : undefined} aria-label={rail ? 'เพิ่มโครงการ' : undefined} onClick={() => (onClose(), set({ csAdd: '' }))}>
              <Icon name="plus" />
              <span className="lbl">เพิ่มโครงการ</span>
            </button>
          ) : addCo ? (
            <AddMenu rail={rail} ready={ready} onDone={onClose} />
          ) : cs || !e.canWrite() ? (
            // a view-only account adds nothing: say so where the add button would be
            <span className="side-ro" title="บัญชีนี้ดูข้อมูลได้ แต่แก้ไขไม่ได้" aria-label={rail ? 'ดูอย่างเดียว: บัญชีนี้ดูข้อมูลได้ แต่แก้ไขไม่ได้' : undefined} role={rail ? 'img' : undefined}>
              <Icon name="eye" />
              <span className="lbl">ดูอย่างเดียว</span>
            </span>
          ) : null}
        </div>
        <nav className="side-nav" ref={navRef}>
          <span className="slide-ind" aria-hidden="true" />
          {groups.map((g, gi) => (
            <div key={g.title || gi} className={'side-group' + (g.title ? '' : ' foot')} role={g.title ? 'group' : undefined} aria-label={g.title || undefined}>
              {g.title && <span className="side-group-title lbl" aria-hidden="true">{g.title}</span>}
              {g.items.map((it) => {
                const { on, b, rq, nw } = it;
                const bWord = rq ? `คำขอสิทธิ์รออนุมัติ ${fmtN(b)}` : `ค้างติดตาม ${fmtN(b)} ราย`;
                return (
                  <button
                    key={it.id}
                    className="side-item"
                    aria-current={on ? 'page' : undefined}
                    title={rail ? it.label + (b ? ` (${bWord})` : nw ? ' (มีเรื่องใหม่)' : '') : undefined}
                    aria-label={rail ? it.label + (b ? ` ${bWord}` : nw ? ' มีเรื่องใหม่' : '') : b ? `${it.label} ${bWord}` : nw ? `${it.label} มีเรื่องใหม่` : undefined}
                    onClick={() => {
                      if (ready) it.open();
                      onClose();
                    }}
                  >
                    <span className="side-ico">
                      <Icon name={it.icon} />
                      {rail && b > 0 && <span className={'side-dot' + (rq ? ' rq' : '')}>{b > 99 ? '99+' : fmtN(b)}</span>}
                      {rail && nw && <span className="side-dot new" aria-hidden="true" />}
                    </span>
                    <span className="side-label lbl">{it.label}</span>
                    {!rail && b > 0 && <span className={'side-badge' + (rq ? ' rq' : '')} title={bWord} aria-hidden="true">{fmtN(b)}</span>}
                    {!rail && nw && <span className="side-badge new" aria-hidden="true">ใหม่</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        {/* phones: the top bar has no room for the account, so it is here */}
        {mobile && s && role && (
          <div className="side-acct">
            <div className="side-acct-who">
              <span className="acct-ava" aria-hidden="true">{nameLetter(s.name)}</span>
              <span className="side-acct-t">
                <b>{s.name}</b>
                <small>@{s.u}</small>
              </span>
              <RoleChip name={e.roleName()} admin={e.can('set.users')} />
            </div>
            <div className="side-acct-btns">
              <button
                className="rl-side-my"
                onClick={() => {
                  onClose();
                  document.getElementById('menu-btn')?.focus();
                  set({ acctDlg: 'perms' });
                }}
              >
                สิทธิ์ของฉัน
              </button>
              <button
                className="rl-side-my"
                onClick={() => {
                  onClose();
                  document.getElementById('menu-btn')?.focus();
                  set({ acctDlg: 'notify' });
                }}
              >
                การแจ้งเตือนของฉัน
              </button>
              <button
                onClick={() => {
                  onClose();
                  document.getElementById('menu-btn')?.focus();
                  set({ acctDlg: 'passwd' });
                }}
              >
                เปลี่ยนรหัสผ่าน
              </button>
              <button
                className="out"
                onClick={() => {
                  onClose();
                  document.getElementById('menu-btn')?.focus();
                  set({ acctDlg: 'logout' });
                }}
              >
                ออกจากระบบ
              </button>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}

/**
 * The shell's add button (outlined; the page's own primary is the filled one): two ways to add a
 * customer, the same as the Sales Tracker's. Placed beside the button, so the icon rail doesn't clip it.
 */
function AddMenu({ rail, ready, onDone }: { rail: boolean; ready: boolean; onDone: () => void }) {
  const { engine: e, set, go } = useApp();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState({ left: 0, top: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  usePopover(open, () => setOpen(false), btn, pop);
  const toggle = () => {
    const r = btn.current?.getBoundingClientRect();
    // beside the rail's round button; under the full-width one
    if (r) setAt(rail ? { left: r.right + 10, top: r.top } : { left: r.left, top: r.bottom + 8 });
    setOpen(!open);
  };
  const pick = (f: () => void) => {
    setOpen(false);
    onDone();
    f();
  };
  return (
    <>
      <button
        ref={btn}
        className="side-add"
        disabled={!ready}
        title={rail ? 'เพิ่มลูกค้าใหม่' : undefined}
        aria-label={rail ? 'เพิ่มลูกค้าใหม่' : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      >
        <Icon name="plus" />
        <span className="lbl">เพิ่มลูกค้าใหม่</span>
      </button>
      {open && (
        <div ref={pop} role="menu" aria-label="เพิ่มลูกค้าใหม่" className="menu side-addmenu" style={at} onKeyDown={menuKeys}>
          {e.can('edit.deal') && (
            <button role="menuitem" className="menu-i" onClick={() => pick(() => { go('search'); setTimeout(() => document.getElementById('search-q')?.focus(), 60); })}>
              ค้นหาบริษัทในทะเบียน<small>แล้วส่งเข้า Sales Tracker</small>
            </button>
          )}
          {e.can('edit.cust') && (
            <button role="menuitem" className="menu-i" onClick={() => pick(() => set({ addCust: { deal: false } }))}>
              ลูกค้าใหม่ (ไม่มีในทะเบียน)<small>กรอกข้อมูลเอง</small>
            </button>
          )}
        </div>
      )}
    </>
  );
}
