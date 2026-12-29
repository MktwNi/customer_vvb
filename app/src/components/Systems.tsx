import { useRef, useState } from 'react';
import { useApp, type Tab } from '../state';
import type { GccEngine } from '../lib/engine';
import { CONFIG } from '../lib/constants';
import { Icon, type IconName } from './icons';
import { menuKeys, usePopover } from './usePopover';
import { crossFade, useLeave } from './motion';

/**
 * The systems of the company (lib/systems.ts; owner's pick B, Dec 2569): their tiles on หน้าแรก and the top bar's
 * ระบบงาน grid. Each opens for the accounts allowed to use it; one not built yet says so.
 */
export type SysId = 'sales' | 'consult' | 'money' | 'mp' | 'verify' | 'event';
export interface SysDef { key: SysId; name: string; sub: string; icon: IconName; color: string; tab?: Tab }
export const SYSTEMS: SysDef[] = [
  { key: 'sales', name: 'ฐานลูกค้าและงานขาย', sub: 'Sales Tracker ผู้ติดต่อ แผนติดต่อ', icon: 'sales', color: '#1F5BD8', tab: 'overview' },
  { key: 'consult', name: 'งานที่ปรึกษา', sub: 'โครงการ แผนงาน วางบิล', icon: 'briefcase', color: '#0F766E', tab: 'consult' },
  { key: 'money', name: 'การเงินรวม', sub: 'ยอดเงินของทุกงาน', icon: 'summary', color: '#334155', tab: 'money' },
  { key: 'mp', name: 'Master Plan', sub: 'งานที่ต้องทำของทุกระบบ', icon: 'audit', color: '#5B4BC4', tab: 'mp' },
  { key: 'verify', name: 'งานทวนสอบ', sub: 'ระบบงาน VVB GCC', icon: 'audit', color: '#B45309' },
  { key: 'event', name: 'คอร์สอบรม & Event', sub: 'รุ่นอบรม ผู้สมัคร เช็กอิน โปรโมต', icon: 'ticket', color: '#B4235A', tab: 'event' },
];

/**
 * ระบบงานทวนสอบ GCC (owner, Nov 2569: "งานทวนสอบให้ลิงค์ไปที่ ระบบงาน VVB GCC ... แล้วล๊อคสิทธิไว้"): its own site (repo
 * MktwNi/gcc-case-demo) with its own invited accounts, so its tile only opens the way for the accounts given mp.view here
 * (the verification work); signing in there is still that system's own ("ไม่ต้องเอาไปรวม ... แยกกันเลย").
 */
export const VVB_URL = 'https://mktwni.github.io/gcc-case-demo/app/';

/** A system for this account: open here, a link to its own site, not this account's, or not built yet. */
export type SysState = 'open' | 'link' | 'locked' | 'soon';
export function sysState(e: Pick<GccEngine, 'can'>, k: SysId): SysState {
  if (k === 'sales') return 'open';
  if (k === 'consult') return e.can('cs.view') ? 'open' : 'locked';
  if (k === 'mp') return e.can('mp.view') ? 'open' : 'locked';
  if (k === 'verify') return e.can('mp.view') ? 'link' : 'locked';
  if (k === 'money') return e.can('view.money') ? 'open' : 'locked';
  // คอร์สอบรม & Event (tabs/Event.tsx): the team's runs, with their attendees' phones and e-mails
  if (k === 'event') return e.can('ev.view') ? 'open' : 'locked';
  return 'soon';
}

/**
 * A system locked for an admin: an admin holds every capability the team script knows, so the script is older than
 * the system's capability (cs.view, mp.view, ev.view came later). Asking would be refused ("an admin already has everything",
 * Code.gs reqSend_): the way to update the script instead, its section of the setup guide.
 */
const GUIDE: Partial<Record<SysId, string>> = { consult: 'อัปเดตสคริปต์-งานที่ปรึกษา', mp: 'อัปเดตสคริปต์-master-plan', verify: 'อัปเดตสคริปต์-master-plan', event: 'อัปเดตสคริปต์-คอร์สอบรม' };
export const scriptGuide = (k: SysId) => `${CONFIG.teamGuideUrl}${GUIDE[k] ? '#' + GUIDE[k] : ''}`;
/** The section for a script that may still send job expenses to others than the admins and whoever checks quotations. */
export const EXP_GUIDE = `${CONFIG.teamGuideUrl}#อัปเดตสคริปต์-ค่าใช้จ่ายของงาน`;
/** The section for a script that does not know ผู้ดูแลรอง. */
export const CO_GUIDE = `${CONFIG.teamGuideUrl}#อัปเดตสคริปต์-ผู้ดูแลรอง`;
export const OLD_SCRIPT = 'สคริปต์ทีมยังไม่รู้จักระบบนี้ | ดูวิธีอัปเดต';
/**
 * The systems the team script is too old for, as an admin sees them (the same rule as OLD_SCRIPT): [] for any other
 * account, whose locked systems are only theirs not to see. หน้าอัปเดตข้อมูล says which, with the sheet's code to check
 * the update reached the link this site calls (owner, Dec 2569: updated the script, the tiles stayed locked).
 */
export function scriptLacks(e: Pick<GccEngine, 'can' | 'session'>): SysDef[] {
  if (!e.session || !e.can('set.users')) return [];
  return SYSTEMS.filter((s) => (s.key === 'consult' || s.key === 'mp' || s.key === 'event') && sysState(e, s.key) === 'locked');
}

/** Open a system (its first page) or, locked, ask for it where this account can ask (not an admin: see GUIDE). */
export function useOpenSystem() {
  const { engine: e, go, set } = useApp();
  const admin = !!e.session && e.can('set.users');
  const canAsk = !!e.session && e.rolesLive && !admin;
  return {
    canAsk,
    admin,
    open: (s: SysDef) => {
      const st = sysState(e, s.key);
      if (st === 'open' && s.tab) crossFade(() => go(s.tab!));
      else if (st === 'locked' && canAsk) set({ acctDlg: 'request', reqInit: { k: 'caps' } });
    },
  };
}

/** The top bar's ระบบงาน grid: every system, the one open marked; หน้าแรก under them. */
export function AppGrid({ cur }: { cur: SysId }) {
  const { engine: e, go } = useApp();
  const { open: openSys, canAsk, admin } = useOpenSystem();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  usePopover(open, () => setOpen(false), btn, pop);
  // it opens from the button and fades out on its way (components/motion.ts, systems.css apps-in / apps-out)
  const { shown, leaving } = useLeave(open, 140);
  return (
    <div className="apps">
      <button ref={btn} type="button" className="tb-round" aria-label="สลับระบบงาน" title="สลับระบบงาน" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="overview" />
      </button>
      {shown && (
        <div ref={pop} className={'apps-pop' + (leaving ? ' leave' : '')} role="menu" aria-label="ระบบงาน" aria-hidden={leaving || undefined} onKeyDown={menuKeys}>
          <span className="apps-h">ระบบงาน GCC</span>
          <div className="apps-grid">
            {SYSTEMS.map((s) => {
              const st = sysState(e, s.key);
              const here = s.key === cur;
              const body = (
                <>
                  <span className="sys-ic" style={{ background: st === 'soon' || st === 'locked' ? '#A7B1C2' : s.color }}><Icon name={st === 'locked' ? 'lock' : s.icon} /></span>
                  <b>{s.name}</b>
                  <small>{here ? 'กำลังใช้อยู่' : st === 'soon' ? 'กำลังพัฒนา' : st === 'locked' ? (admin ? OLD_SCRIPT : canAsk ? 'ยังไม่มีสิทธิ์ | ขอสิทธิ์' : 'ยังไม่มีสิทธิ์') : st === 'link' ? 'เปิดแท็บใหม่' : s.sub}</small>
                </>
              );
              if (st === 'locked' && admin)
                return <a key={s.key} role="menuitem" className="apps-i" href={scriptGuide(s.key)} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>{body}</a>;
              if (st === 'link')
                return <a key={s.key} role="menuitem" className="apps-i" href={VVB_URL} target="_blank" rel="noopener" onClick={() => setOpen(false)}>{body}</a>;
              const off = st === 'soon' || (st === 'locked' && !canAsk);
              return (
                <button key={s.key} type="button" role="menuitem" className={'apps-i' + (here ? ' cur' : '') + (off ? ' off' : '')} aria-disabled={off || undefined} aria-current={here || undefined} onClick={() => {
                  if (off) return;
                  setOpen(false);
                  if (!here) openSys(s);
                }}>
                  {body}
                </button>
              );
            })}
          </div>
          <button type="button" role="menuitem" className="apps-home" onClick={() => (setOpen(false), crossFade(() => go('home')))}>
            <Icon name="home" />
            ไปหน้าแรก
          </button>
        </div>
      )}
    </div>
  );
}
