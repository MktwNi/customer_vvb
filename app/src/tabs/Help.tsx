import { useApp } from '../state';
import { Help } from '../components/Help';
import { TABS, pageOk } from '../components/Sidebar';
import { sysState, type SysId } from '../components/Systems';
import type { GccEngine } from '../lib/engine';
import type { Tutorial, TutSys } from '../lib/tutorials';

const NAMES = new Map(TABS);

/** The system a วิดีโอสอน clip needs open (เริ่มต้น and the Sales Tracker are everyone's). */
const CLIP_SYS: Partial<Record<TutSys, SysId>> = { consult: 'consult', money: 'money', mp: 'mp', event: 'event' };

/** The clips this account sees: those of the systems it can open, and the admin's to whoever manages the team. */
export function clipOk(e: Pick<GccEngine, 'can'>, t: Tutorial): boolean {
  if (t.sys === 'admin') return e.can('set.users');
  const k = CLIP_SYS[t.sys];
  return !k || sysState(e, k) === 'open';
}

/** คู่มือการใช้งาน in the app: the help center, with "ไปที่หน้านี้" to the pages this account can open. */
export function HelpPage() {
  const { engine: e, go } = useApp();
  // "ไปที่หน้านี้" only to the pages this account has (lib/caps.ts: pageOk); the one-time team setup is
  // for whoever can manage the team (an admin, or anyone without accounts)
  return (
    <Help
      onGo={(t) => go(t)}
      canGo={(t) => NAMES.has(t) && pageOk(e, t)}
      tabName={(t) => NAMES.get(t) || ''}
      setup={e.can('set.users')}
      videoOk={(t) => clipOk(e, t)}
    />
  );
}
