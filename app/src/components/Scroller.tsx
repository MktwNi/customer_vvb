import { useEffect, useRef, type HTMLAttributes } from 'react';
import { lessMotion } from './motion';

/** How far the page goes for a turn of the wheel `by` over a box of which `under` px stand under the end of the window, the
 *  page having `left` to go: a low window shows a few of the box's rows, and they would run by there with the rest of it out of
 *  sight. 0: the turn is the box's own (upwards the browser hands it on by itself, at the box's top). */
export const pageTurn = (by: number, under: number, left: number) => (by > 0 && under > 1 ? Math.min(by, Math.max(0, left)) : 0);

/**
 * A list in a box of its own that scrolls (owner, 29 Dec 2569: "ใช้เป็นแบบ scoll bar แทนได้มั้ยเพื่อให้เลื่อนไม่ต้องกดแสดงทั้งหมด"). What the css
 * draws of it (owed.css .scr): `data-long` with something to scroll to, `data-past` and `data-more` while some of it is above
 * or below; and for a touch screen, whose own bar is there only while a finger moves it, how long that bar is and where.
 * `cls`: of the box, which gives it its place, its colours and its rows. `pageFirst`: the wheel over it brings all of the box in
 * sight before it moves its rows (pageTurn).
 */
export function Scroller({ cls, pageFirst, children, ...p }: HTMLAttributes<HTMLDivElement> & { cls: string; pageFirst?: boolean }) {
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
  useEffect(() => {
    const el = box.current!, page = pageFirst && el.closest<HTMLElement>('#scroller');
    if (!page) return;
    let to = 0, last = 0;
    const turn = (ev: WheelEvent) => {
      const by = ev.deltaMode ? ev.deltaY * 20 : ev.deltaY, at = page.scrollTop, left = page.scrollHeight - page.clientHeight - at;
      if (ev.ctrlKey || !pageTurn(by, el.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom, left)) return;
      ev.preventDefault();
      // (a mouse's wheel turns by whole notches: they add up while the page is still gliding to the one before)
      if (ev.timeStamp - last > 200) to = at;
      last = ev.timeStamp;
      to = Math.min(Math.max(to, at) + by, at + left);
      page.scrollTo({ top: to, behavior: by > 60 && !lessMotion() ? 'smooth' : 'instant' });
    };
    el.addEventListener('wheel', turn, { passive: false });
    return () => el.removeEventListener('wheel', turn);
  }, [pageFirst]);
  return <div className={'scr ' + cls}><div className="scr-x" ref={box}><div {...p}>{children}</div></div><i className="scr-bar" aria-hidden="true" /></div>;
}
