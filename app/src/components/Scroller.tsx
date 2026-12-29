import { useEffect, useRef, type HTMLAttributes } from 'react';
import { lessMotion } from './motion';

/** A turn of the wheel in pixels: a mouse may be set to count lines or whole pages (`seen`: what the window shows of one). */
export const wheelBy = ({ deltaMode, deltaY }: Pick<WheelEvent, 'deltaMode' | 'deltaY'>, seen: number) => deltaY * [1, 20, seen][deltaMode];

/** How far the page goes for a turn of the wheel `by` over a box of which `under` px stand under the end of the window, the
 *  page having `left` to go: a low window shows a few of the box's rows, and they would run by there with the rest of it out of
 *  sight. No further than to the end of the box. 0: the turn is the box's own (upwards the browser hands it on by itself, at
 *  the box's top). */
export const pageTurn = (by: number, under: number, left: number) => (by > 0 && under > 1 ? Math.min(by, Math.ceil(under), Math.max(0, left)) : 0);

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
 * needs the box itself to scroll it, by the list's name (the list, where it has a role of its own, keeps it too); `pageFirst`: the wheel over it brings all of the box in sight before it moves its rows
 * (pageTurn).
 */
export function Scroller({ cls, still, pageFirst, children, ...p }: HTMLAttributes<HTMLDivElement> & { cls: string; still?: boolean; pageFirst?: boolean }) {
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
  useEffect(() => {
    const el = box.current!, page = pageFirst && el.closest<HTMLElement>('#scroller');
    if (!page) return;
    let to = 0, last = 0;
    const turn = (ev: WheelEvent) => {
      const by = wheelBy(ev, page.clientHeight), at = page.scrollTop, left = page.scrollHeight - page.clientHeight - at;
      const under = el.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom;
      if (ev.ctrlKey || !pageTurn(by, under, left)) return;
      ev.preventDefault();
      // (a mouse's wheel turns by whole notches: they add up while the page is still gliding to the one before)
      if (ev.timeStamp - last > 200) to = at;
      last = ev.timeStamp;
      to = at + pageTurn(Math.max(to - at, 0) + by, under, left);
      page.scrollTo({ top: to, behavior: by > 60 && !lessMotion() ? 'smooth' : 'instant' });
    };
    el.addEventListener('wheel', turn, { passive: false });
    return () => el.removeEventListener('wheel', turn);
  }, [pageFirst]);
  const { 'aria-label': name, ...rest } = p, own = still ? { tabIndex: 0, role: 'group', 'aria-label': name } : {};
  return <div className={'scr ' + cls}><div className="scr-x" ref={box} {...own}><div {...(still && !p.role ? rest : p)}>{children}</div></div><i className="scr-bar" aria-hidden="true" /></div>;
}
