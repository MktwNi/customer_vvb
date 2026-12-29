import { useEffect, useRef, type HTMLAttributes } from 'react';

/**
 * A list in a box of its own that scrolls (owner, 29 Dec 2569: "ใช้เป็นแบบ scoll bar แทนได้มั้ยเพื่อให้เลื่อนไม่ต้องกดแสดงทั้งหมด"). What the css
 * draws of it (owed.css .scr): `data-long` with something to scroll to, `data-past` and `data-more` while some of it is above
 * or below; and for a touch screen, whose own bar is there only while a finger moves it, how long that bar is and where.
 * `cls`: of the box, which gives it its place, its colours and its rows.
 */
export function Scroller({ cls, children, ...p }: HTMLAttributes<HTMLDivElement> & { cls: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!, out = el.parentElement!;
    const say = () => {
      const { scrollTop: at, scrollHeight: all, clientHeight: seen } = el;
      out.toggleAttribute('data-long', all - seen > 1);
      out.toggleAttribute('data-past', at > 1);
      out.toggleAttribute('data-more', all - seen - at > 1);
      out.style.setProperty('--len', `${(seen / all) * 100}%`);
      out.style.setProperty('--at', `${(at / all) * 100}%`);
    };
    const ro = new ResizeObserver(say);
    [el, el.firstElementChild!].forEach((x) => ro.observe(x));
    el.addEventListener('scroll', say, { passive: true });
    return () => (ro.disconnect(), el.removeEventListener('scroll', say));
  }, []);
  return <div className={'scr ' + cls}><div className="scr-x" ref={box}><div {...p}>{children}</div></div><i className="scr-bar" aria-hidden="true" /></div>;
}
