import { useEffect, useRef, type HTMLAttributes } from 'react';

/** Where a box that scrolls stands: something to scroll to, some of it above, some below; and the bar for it in % of its track.
 *  (In a card still closed it has no height, and a finger can pull it past either end) */
export function barOf(top: number, all: number, seen: number) {
  const at = Math.max(0, Math.min(top, all - seen));
  return { long: all - seen > 1, past: at > 1, more: all - seen - at > 1, len: all ? Math.min(100, (seen / all) * 100) : 100, at: all ? (at / all) * 100 : 0 };
}

/**
 * A list in a box of its own that scrolls (owner, 29 Dec 2569: "ใช้เป็นแบบ scoll bar แทนได้มั้ยเพื่อให้เลื่อนไม่ต้องกดแสดงทั้งหมด"). What the css
 * draws of it (owed.css .scr): `data-long` with something to scroll to, `data-past` and `data-more` while some of it is above
 * or below; and for a touch screen, whose own bar is there only while a finger moves it, how long that bar is and where.
 * `cls`: of the box, which gives it its place, its colours and its rows; `still`: no line of it is a button, so that the keyboard
 * needs the box itself to scroll it.
 */
export function Scroller({ cls, still, children, ...p }: HTMLAttributes<HTMLDivElement> & { cls: string; still?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!, out = el.parentElement!;
    const say = () => {
      const b = barOf(el.scrollTop, el.scrollHeight, el.clientHeight);
      out.toggleAttribute('data-long', b.long);
      out.toggleAttribute('data-past', b.past);
      out.toggleAttribute('data-more', b.more);
      out.style.setProperty('--len', b.len + '%');
      out.style.setProperty('--at', b.at + '%');
    };
    const ro = new ResizeObserver(say);
    [el, el.firstElementChild!].forEach((x) => ro.observe(x));
    el.addEventListener('scroll', say, { passive: true });
    return () => (ro.disconnect(), el.removeEventListener('scroll', say));
  }, []);
  const { 'aria-label': name, ...rest } = p, own = still ? { tabIndex: 0, role: 'group', 'aria-label': name } : {};
  return <div className={'scr ' + cls}><div className="scr-x" ref={box} {...own}><div {...(still ? rest : p)}>{children}</div></div><i className="scr-bar" aria-hidden="true" /></div>;
}
