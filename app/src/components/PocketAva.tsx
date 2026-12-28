import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type Ref } from 'react';
import type { Photo } from '../lib/photo';
import { DUCK, PEEK, REST, look, poke, still, tick, type Fig } from '../lib/poke';
import { nameLetter } from './Login';
import { lessMotion } from './motion';

/** What the card is called where it can be clicked. With less motion it stays as it is, so nothing is promised. */
export const pokeLabel = () => 'รูปโปรไฟล์ของคุณ' + (lessMotion() ? '' : ' กดแล้วขยับได้');

/** Six quick clicks: it has had enough and hides in the pocket for a moment. */
const ENOUGH = { clicks: 6, within: 1700, away: 620 };

/** The spring of one card (lib/poke.ts): it writes the figure's place on the card's element a frame at a time, and stops
 *  once the figure is still. With less motion the figure only ever stands in its place. */
function springOn(el: () => HTMLElement | null, y: number) {
  let f: Fig = { ...REST, y }, home = 0, to = y, raf = 0, last = 0, clicks: number[] = [];
  let hid: ReturnType<typeof setTimeout> | undefined;
  const draw = () => {
    for (const [k, v] of Object.entries(look(f))) el()?.style.setProperty(k, v);
  };
  const step = (now: number) => {
    f = tick(f, now - last, to);
    last = now;
    raf = still(f, to) ? 0 : requestAnimationFrame(step);
    if (!raf) f = { ...REST, y: to };
    draw();
  };
  const go = (y: number) => {
    to = y;
    if (lessMotion()) return (f = { ...REST, y }), draw();
    if (!raf) (last = performance.now()), (raf = requestAnimationFrame(step));
  };
  return {
    /** its place from now on: 0, or PEEK while the mouse is over it */
    rest: (y: number) => void ((home = y), hid || go(y)),
    hide: () => go(DUCK),
    hit(side: number) {
      if (lessMotion()) return;
      const t = performance.now();
      clicks = [...clicks.filter((c) => t - c < ENOUGH.within), t];
      if (clicks.length >= ENOUGH.clicks) {
        clicks = [];
        clearTimeout(hid);
        hid = setTimeout(() => ((hid = undefined), go(home)), ENOUGH.away);
        return go(DUCK);
      }
      f = poke(f, side);
      go(to);
    },
    stop: () => (cancelAnimationFrame(raf), (raf = 0), clearTimeout(hid), (hid = undefined)),
  };
}

interface Props {
  photo: Photo | null;
  /** whose picture: its letter stands in for one that was not chosen */
  name: string;
  /** what a screen reader calls it: it is a button then. Without one it is only a picture (the greeting). */
  label?: string;
  /** false: the figure waits down in the pocket; it comes up when this turns true */
  up?: boolean;
  /** where the picture sits in its frame while it is being chosen (components/PhotoDialog.tsx) */
  at?: CSSProperties;
  onPoke?: () => void;
}

/**
 * The profile picture in a pocket (owner, 28 Dec 2569, with a picture of one: "รูปโปรไฟล์แบบขยับได้ตอนเอาเม้าคลิกๆก้เท่น่ะ"): a
 * white card whose lower part is the front of a pocket, a little see-through. A person cut out of their background stands
 * in it, a photo is a print in it, and without a picture the letter of the name is. A click makes it jump and lean away
 * from the finger; under the mouse it looks up a little; clicked and clicked, it hides.
 */
export function PocketAva({ photo, name, label, up = true, at, onPoke }: Props) {
  const el = useRef<HTMLElement>(null);
  const id = useId().replace(/[^\w-]/g, '');
  const [first] = useState(() => look({ ...REST, y: up ? 0 : DUCK }) as CSSProperties); // the spring writes it from here on
  const [spring] = useState(() => springOn(() => el.current, up ? 0 : DUCK));
  useEffect(() => (up ? spring.rest(0) : spring.hide()), [up, spring]);
  useEffect(() => spring.stop, [spring]);
  const kind = photo ? (photo.cut ? 'cut' : 'print') : 'print letter';
  const pic = photo ? <img src={photo.d} alt="" draggable={false} style={at} /> : <b>{nameLetter(name)}</b>;
  const fig = <span className="pk-fig">{photo?.cut ? pic : <span className="pk-paper">{photo ? <span className="pk-pic">{pic}</span> : pic}</span>}</span>;
  const on = {
    className: 'pk ' + kind,
    style: first,
    onPointerEnter: (ev: PointerEvent) => ev.pointerType === 'mouse' && up && spring.rest(PEEK),
    onPointerLeave: () => up && spring.rest(0),
    onClick: (ev: MouseEvent) => {
      if (!up) return;
      const r = el.current!.getBoundingClientRect();
      spring.hit(ev.detail ? ((ev.clientX - r.left) / r.width) * 2 - 1 : 0); // a key has no place: as if in the middle
      onPoke?.();
    },
  };
  const card = (
    <>
      {/* the two shapes in parts of the card, so they fit it at any size: all that may show (the figure leans out over the
          card above the pocket, never out of its lower corners), and the front of the pocket with its dip */}
      <svg width="0" height="0" focusable="false" aria-hidden="true">
        <clipPath id={`${id}a`} clipPathUnits="objectBoundingBox">
          <path d="M-.4,-.8H1.4V.645H1V.76A.24,.24 0 0 1 .76,1H.24A.24,.24 0 0 1 0,.76V.645H-.4Z" />
        </clipPath>
        <clipPath id={`${id}b`} clipPathUnits="objectBoundingBox">
          <path d="M0,.645H.2C.32,.645 .36,.77 .5,.77S.68,.645 .8,.645H1V1H0Z" />
        </clipPath>
      </svg>
      <span className="pk-in" style={{ clipPath: `url(#${id}a)` }}>
        {fig}
        <span className="pk-front">
          <span className="pk-glass" style={{ clipPath: `url(#${id}b)` }}>{fig}</span>
        </span>
      </span>
    </>
  );
  return label ? (
    <button type="button" {...on} aria-label={label} ref={el as Ref<HTMLButtonElement>}>{card}</button>
  ) : (
    <span {...on} ref={el}>{card}</span>
  );
}
