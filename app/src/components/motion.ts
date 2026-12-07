import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

/** The OS asks for less motion. */
export const lessMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Something that closes plays its way out before it goes (owner, Dec 2569: "ตอนกดเมนู ขอให้สมูดกว่านี้หน่อย"): it stays
 * `shown` for `ms` after `open` turns false, `leaving` meanwhile (its CSS plays the exit); opening again takes it back.
 * With less motion it goes at once.
 */
export function useLeave(open: boolean, ms: number) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  useEffect(() => {
    if (open || !shown) return;
    const t = setTimeout(() => setShown(false), lessMotion() ? 0 : ms);
    return () => clearTimeout(t);
  }, [open, shown, ms]);
  return { shown: open || shown, leaving: !open && shown };
}

/**
 * Moving to another system: the window as it was cross-fades into the new one, its colours with it (the system's colour
 * is the whole window's, systems.css), where the browser has View Transitions; elsewhere, or with less motion, at once.
 */
export function crossFade(change: () => void) {
  const d = typeof document === 'undefined' ? null : (document as Document & { startViewTransition?: (cb: () => void) => unknown });
  if (!d?.startViewTransition || lessMotion()) return change();
  d.startViewTransition(() => flushSync(change));
}

/**
 * The GCC mark between two systems (components/SysSplash.tsx): it holds the window this long once the new page is there
 * underneath, then fades this long. The page itself is not held back: it opens at once and takes clicks all along.
 */
export const SPLASH = { hold: 520, out: 240 } as const;
