import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Photo } from '../lib/photo';
import { PACE, greetOf, khun, letters, longDate, typePlan, typedAt } from '../lib/welcome';
import { todayISO } from '../lib/format';
import { PocketAva } from './PocketAva';
import { lessMotion } from './motion';

/** The picture was clicked: the greeting stays this much longer from then on. */
const PLAY = 1700;

/** Not with less motion, not in a tab behind another, and not when a link from an e-mail waits: its page opens at once. */
export const greets = (o: { less: boolean; hidden: boolean; busy: boolean }) => !o.less && !o.hidden && !o.busy;

/**
 * The greeting after signing in (owner, 28 Dec 2569, with a picture of one: "ตอนเข้าสู่ระบบเสร็จมีการแจ้งชื่ออะไรมาแบบนี้เหมือน
 * ค่อยๆพิมอ่ะครับ เท่ดี"): the sign-in card opens into the whole window, a hand waves, and the greeting and the name are typed
 * letter by letter, the person's picture between them. Then it clears, the picture goes to its place on หน้าแรก, and the
 * page that was there underneath all along rises. A click or a key goes straight there; a click on the picture plays with
 * it (components/PocketAva.tsx). Only after a sign-in on this page (engine.ts hellos), never on a reload.
 */
export function Welcome({ name, photo, busy, onDone }: { name: string; photo: Photo | null; busy: () => boolean; onDone: () => void }) {
  const [plays] = useState(() => greets({ less: lessMotion(), hidden: typeof document !== 'undefined' && document.hidden, busy: busy() }));
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!plays) done.current();
  }, [plays]);
  return plays ? <Greeting name={name} photo={photo} onDone={() => done.current()} /> : null;
}

/** The keys that go on to the page: not a shortcut of the browser, nor a key still held down from the sign-in. */
const goesOn = (ev: KeyboardEvent) => !ev.repeat && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !/^(Shift|Control|Alt|Meta|CapsLock|F\d+)$/.test(ev.key);

/** The key that skipped the greeting, still held down, goes on repeating, long after the greeting is gone: the page does not
 *  hear that (หน้าแรก would scroll away), until it is let go or another one is pressed. */
export function hush(code: string, on: EventTarget = window) {
  const at = { capture: true }; // before anything of the page
  const hear = (e: Event) => {
    const ev = e as KeyboardEvent, down = ev.type === 'keydown';
    if (down && ev.repeat && ev.code === code) return ev.preventDefault(), ev.stopImmediatePropagation();
    if (down || ev.code === code) for (const t of ['keydown', 'keyup']) on.removeEventListener(t, hear, at);
  };
  for (const t of ['keydown', 'keyup']) on.addEventListener(t, hear, at);
}

function Greeting({ name, photo, onDone }: { name: string; photo: Photo | null; onDone: () => void }) {
  const [words] = useState(() => ({ hi: greetOf(new Date().getHours()), who: khun(name), day: longDate(todayISO()) }));
  const plan = useMemo(() => typePlan(letters(words.hi).length, letters(words.who).length), [words]);
  const [t, setT] = useState(0); // the last moment of the plan that has come
  const [fly, setFly] = useState<CSSProperties | null>(null); // on its way out, and the picture's way home
  const box = useRef<HTMLDivElement>(null);
  const until = useRef(plan.out);
  const t0 = useRef(0);
  const leave = useRef(() => {});
  useEffect(() => {
    const steps = [...plan.hi, plan.ava, ...plan.name, plan.sub].sort((a, b) => a - b);
    let raf = 0;
    let end: ReturnType<typeof setTimeout> | undefined;
    const key = (ev: KeyboardEvent) => {
      if (!goesOn(ev) && !ev.repeat) return;
      ev.preventDefault(); // it is for the greeting, not for the page underneath
      ev.stopPropagation();
      if (ev.repeat) return;
      hush(ev.code);
      leave.current();
    };
    window.addEventListener('keydown', key, true);
    leave.current = () => {
      if (end) return;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', key, true); // the page is theirs from here on
      setFly(wayHome(box.current));
      end = setTimeout(onDone, PACE.out);
    };
    t0.current = performance.now();
    const step = (now: number) => {
      const ms = now - t0.current;
      setT(steps.filter((x) => x <= ms).pop() ?? 0);
      if (ms >= until.current) leave.current();
      else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => (cancelAnimationFrame(raf), clearTimeout(end), window.removeEventListener('keydown', key, true));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it comes
  }, []);
  const play = () => (until.current = Math.max(until.current, performance.now() - t0.current + PLAY));
  return <GreetingView {...words} name={name} photo={photo} at={{ ...typedAt(plan, t), ava: t >= plan.ava, sub: t >= plan.sub }} fly={fly} boxRef={box} onSkip={() => leave.current()} onPoke={play} />;
}

/** The picture's way from the greeting to its place on หน้าแรก: when it has come, and that is the page underneath and in sight. */
function wayHome(box: HTMLElement | null): CSSProperties {
  const pk = box?.querySelector<HTMLElement>('.wlc-ava.on .pk'), a = pk?.getBoundingClientRect(), b = document.querySelector('.hm-hello .pk')?.getBoundingClientRect();
  if (!pk || !a?.width || !b?.width || b.bottom < 0 || b.top > innerHeight) return {};
  // it may still be growing into its place: its own size (offsetWidth), not the one it has at this moment
  return { '--fx': `${b.left + b.width / 2 - a.left - a.width / 2}px`, '--fy': `${b.top + b.height / 2 - a.top - a.height / 2}px`, '--fk': b.width / pk.offsetWidth } as CSSProperties;
}

interface ViewProps {
  hi: string; who: string; day: string;
  name: string; photo: Photo | null;
  /** letters typed of each line; whether the picture and the day have come */
  at: { hi: number; name: number; ava: boolean; sub: boolean };
  /** set: on its way out */
  fly?: CSSProperties | null;
  boxRef?: React.Ref<HTMLDivElement>;
  onSkip?: () => void; onPoke?: () => void;
}
/** One moment of the greeting. All of it is laid out from the start, so nothing moves over when a part of it comes. */
export function GreetingView({ hi, who, day, name, photo, at, fly, boxRef, onSkip, onPoke }: ViewProps) {
  const second = at.name > 0;
  return (
    <div className={'wlc' + (fly ? ' out' : '') + (fly && '--fk' in fly ? ' fly' : '')} ref={boxRef} aria-hidden="true" onClick={onSkip}>
      <div className="wlc-c">
        <Hand />
        <div className="wlc-hi">
          <span><Typed text={hi} n={at.hi} caret={!second} /></span>
          <span className={'wlc-ava' + (at.ava ? ' on' : '')} style={fly ?? undefined} onClick={(ev) => at.ava && ev.stopPropagation()}>
            <PocketAva photo={photo} name={name} up={at.ava} onPoke={onPoke} />
          </span>
        </div>
        {who && <div className="wlc-name"><Typed text={who} n={at.name} caret={second} /></div>}
        <div className={'wlc-day' + (at.sub ? ' on' : '')}>{day}</div>
      </div>
    </div>
  );
}

/** A line with its first `n` letters typed: the newest comes in softly, the rest hold their place. */
export function Typed({ text, n, caret }: { text: string; n: number; caret?: boolean }) {
  const all = letters(text), on = all.slice(0, n), rest = all.slice(n).join('');
  const last = on.pop();
  return (
    <>
      <span className={'wlc-on' + (caret ? (last && rest ? ' at' : ' at idle') : '')}>{on.join('')}{last && <i key={n}>{last}</i>}</span>
      {rest && <span className="wlc-rest">{rest}</span>}
    </>
  );
}

/** The waving hand: drawn here, soft and rounded; the short lines beside it show only while it waves. */
function Hand() {
  const parts = (
    <>
      <path d="M63,62L68,27" strokeWidth="12.6" />
      <path d="M51.6,58L53,18.4" strokeWidth="13" />
      <path d="M40,60L38,22.6" strokeWidth="12.6" />
      <path d="M30,68L24.4,38" strokeWidth="11.4" />
      <path d="M65,88C73,82 77.6,73 80,62.6C81.2,57.4 84.4,53.6 88.6,52.4" fill="none" strokeWidth="12.8" />
      <path d="M24.4,66C23,80 25,90.6 34,97C43,103.2 58.6,103.4 67.6,96.4C75.4,90.2 77.4,81.6 76,72L69,58L32,60Z" strokeWidth=".01" />
    </>
  );
  return (
    <span className="wlc-hand">
      <svg className="wlc-wave" viewBox="-4 -4 112 116" focusable="false">
        <defs>
          <linearGradient id="wlc-g" gradientUnits="userSpaceOnUse" x1="34" y1="14" x2="66" y2="100">
            <stop offset="0" stopColor="#FFF0DF" />
            <stop offset=".6" stopColor="#FCDDBF" />
            <stop offset="1" stopColor="#F2C197" />
          </linearGradient>
          {/* a soft shade at the lower right, a light at the upper left, a thin line round it */}
          <filter id="wlc-f" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceAlpha" stdDeviation="2.6" result="b" />
            <feOffset in="b" dx="-1.6" dy="-2.6" result="o1" />
            <feComposite in="SourceAlpha" in2="o1" operator="out" result="r1" />
            <feFlood floodColor="#C57F4E" floodOpacity=".7" />
            <feComposite in2="r1" operator="in" result="shade" />
            <feOffset in="b" dx="1.4" dy="2.4" result="o2" />
            <feComposite in="SourceAlpha" in2="o2" operator="out" result="r2" />
            <feFlood floodColor="#fff" floodOpacity=".75" />
            <feComposite in2="r2" operator="in" result="light" />
            <feMorphology in="SourceAlpha" operator="erode" radius=".55" result="e" />
            <feComposite in="SourceAlpha" in2="e" operator="out" result="ln" />
            <feFlood floodColor="#C57F4E" floodOpacity=".55" />
            <feComposite in2="ln" operator="in" result="line" />
            <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="shade" /><feMergeNode in="light" /><feMergeNode in="line" /></feMerge>
          </filter>
        </defs>
        <g transform="rotate(-30 52 70)">
          <g filter="url(#wlc-f)" stroke="url(#wlc-g)" fill="url(#wlc-g)" strokeLinecap="round" strokeLinejoin="round">{parts}</g>
        </g>
      </svg>
      <svg className="wlc-marks" viewBox="-4 -4 112 116" focusable="false" fill="none" stroke="#6F7687" strokeWidth="3" strokeLinecap="round">
        <path d="M74.5,12.5C80.5,16.4 84.8,21.8 87,28.2M81.4,5.4C88.8,10.2 94.2,16.8 97,24.8M12.4,75C13.6,81.8 16.8,87.8 21.8,92.2M3.2,76.8C4.6,85.4 8.8,93 15.2,98.6" />
      </svg>
    </span>
  );
}
