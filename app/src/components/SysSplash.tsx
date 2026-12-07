import { useEffect, useState, type CSSProperties } from 'react';
import mark from '../assets/gcc-mark.png';
import type { Tab } from '../state';
import type { SysKey } from '../lib/systems';
import { SYSTEMS, type SysId } from './Systems';
import { SPLASH, lessMotion } from './motion';

/** What the splash can name: one of the systems, or หน้าแรก. */
export type ModKey = SysId | 'portal';

/**
 * The module a page is in: การเงินรวม is a system of its own on หน้าแรก's frame; มีอะไรใหม่ and คู่มือการใช้งาน belong
 * to every system (lib/systems.ts sysOf), so opening them is not a move to another one.
 */
export function modOf(tab: Tab, sys: SysKey): ModKey | null {
  if (tab === 'news' || tab === 'help') return null;
  if (tab === 'money') return 'money';
  return sys;
}

/** The name and colour of a module, as on its card (components/Systems.tsx SYSTEMS); หน้าแรก in the company's blue. */
export function modLook(m: ModKey): { name: string; color: string } {
  const s = m === 'portal' ? null : SYSTEMS.find((x) => x.key === m);
  return s ? { name: s.name, color: s.color } : { name: 'หน้าแรก', color: '#1F5BD8' };
}

/** A move from one module to another, and only that: not the first page, not a page that belongs to every module. */
export const isMove = (seen: ModKey | null, mod: ModKey | null) => !!seen && !!mod && seen !== mod;

/**
 * Moving to another system (owner, 7 Dec 2569: "ตอนเปลี่ยน Module ขอให้มีการแสดง โลโก้ GCC ขึ้นมาเพื่อไม่ให้ดูแข็งเกินไป
 * เหมือนเป็นฟิล loading"): the GCC mark turns into place inside a ring that fills in the colour of the system opening,
 * its name under it, for a moment over the window. It watches the module the window is in, so every way there plays it
 * (the ระบบงาน grid, หน้าแรก's cards, the way back to หน้าแรก, a link to another system's page); where the move
 * cross-fades (motion.ts crossFade) the old page fades into it. The page underneath opens at once and takes clicks;
 * with less motion there is none.
 */
export function SysSplash({ mod }: { mod: ModKey | null }) {
  const [seen, setSeen] = useState(mod);
  const [show, setShow] = useState<{ to: ModKey; n: number; out: boolean } | null>(null);
  // in the same render as the new page, so the splash is in its first frame
  if (mod && mod !== seen) {
    setSeen(mod);
    if (isMove(seen, mod) && !lessMotion()) setShow((s) => ({ to: mod, n: (s?.n ?? 0) + 1, out: false }));
  }
  const n = show?.n;
  useEffect(() => {
    if (n == null) return;
    const a = setTimeout(() => setShow((s) => (s && s.n === n ? { ...s, out: true } : s)), SPLASH.hold);
    const b = setTimeout(() => setShow((s) => (s && s.n === n ? null : s)), SPLASH.hold + SPLASH.out);
    return () => (clearTimeout(a), clearTimeout(b));
  }, [n]);
  if (!show) return null;
  return <SplashView key={show.n} to={show.to} out={show.out} />;
}

export function SplashView({ to, out }: { to: ModKey; out?: boolean }) {
  const { name, color } = modLook(to);
  return (
    <div className={'sys-splash' + (out ? ' out' : '')} style={{ '--to': color } as CSSProperties} aria-hidden="true">
      <div className="sys-splash-c">
        <span className="sys-splash-ring">
          <svg viewBox="0 0 100 100" focusable="false">
            <circle className="tr" cx="50" cy="50" r="46" pathLength={100} />
            <circle className="arc" cx="50" cy="50" r="46" pathLength={100} />
          </svg>
          <img src={mark} alt="" width={64} height={64} />
        </span>
        <b>{name}</b>
      </div>
    </div>
  );
}
