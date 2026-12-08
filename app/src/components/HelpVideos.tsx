import { useEffect, useMemo, useRef, useState } from 'react';
import { TUT_GROUPS, siteTutorials, tutMinutes, tutPoster, tutTime, tutVideo, type Tutorial } from '../lib/tutorials';
import { PREF, prefs } from '../lib/storage';
import { Icon } from './icons';

/** The clip open last, kept while the reader visits another page and comes back (in the app and over the sign-in screen apart). */
const saved: Record<'page' | 'ov', { n: number }> = { page: { n: 0 }, ov: { n: 0 } };

/** A clip counts as watched from 90% on (the last seconds are the "จบบท" card). */
const SEEN_AT = 0.9;

export interface HelpVideosProps {
  /** Whether this person sees a clip (the systems they can open); left out, every clip of this copy of the site. */
  ok?: (t: Tutorial) => boolean;
  overlay?: boolean;
}

/**
 * วิดีโอสอน in คู่มือการใช้งาน: one player and the list of clips by system, in the order they are meant to be watched.
 * A clip picked from the list plays at once; the player says which one it is and has บทก่อนหน้า / บทถัดไป. This browser
 * remembers the clips watched (a ✓ in the list, "ดูแล้ว 3 จาก 16 บท"), and opens on the first one not watched yet.
 * Only the clip in the player loads, and only its start until it is played (preload metadata: the player shows its
 * length); the others are a line in the list.
 */
export function HelpVideos({ ok, overlay }: HelpVideosProps) {
  const list = useMemo(() => siteTutorials().filter((t) => !ok || ok(t)), [ok]);
  const keep = saved[overlay ? 'ov' : 'page'];
  const [seen, setSeen] = useState<number[]>(() => prefs.get<number[]>(PREF.tutSeen, []));
  const [pick, setPick] = useState<{ n: number; play: boolean }>(() => ({
    n: list.some((t) => t.n === keep.n) ? keep.n : (list.find((t) => !seen.includes(t.n)) || list[0])?.n || 0,
    play: false,
  }));
  const vidRef = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const i = Math.max(0, list.findIndex((t) => t.n === pick.n));
  const cur = list[i];
  const prev = list[i - 1];
  const next = list[i + 1];

  useEffect(() => {
    if (cur) keep.n = cur.n;
  }, [keep, cur]);

  useEffect(() => {
    if (!pick.play) return;
    // (picked by a click: the browser lets it play with sound)
    vidRef.current?.play().catch(() => {});
    const box = boxRef.current;
    if (!box) return;
    // (phones: the player sits above the list, under the sticky top bar: bring it back into view)
    const r = box.getBoundingClientRect();
    const bar = parseFloat(getComputedStyle(box).scrollMarginTop) || 0;
    if (r.top < bar - 1 || r.top > window.innerHeight * 0.5) {
      const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      box.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    }
  }, [pick]);

  if (!cur) return null;

  const markSeen = (n: number) => {
    if (seen.includes(n)) return;
    const s = [...seen, n].sort((a, b) => a - b);
    setSeen(s);
    prefs.set(PREF.tutSeen, s);
  };
  const go = (n: number) => setPick({ n, play: true });
  const nSeen = list.filter((t) => seen.includes(t.n)).length;
  const groups = TUT_GROUPS.map((g) => ({ ...g, list: list.filter((t) => t.sys === g.id) })).filter((g) => g.list.length);

  return (
    <section className="hp-sec" aria-labelledby="hpv-h">
      {/* (the switch above says วิดีโอสอน: the heading is for screen readers) */}
      <h2 id="hpv-h" className="sr-only">
        วิดีโอสอน
      </h2>
      <div className="hpv">
        <div className="card hpv-play" ref={boxRef}>
          <video
            key={cur.n}
            ref={vidRef}
            className="hpv-vid"
            src={tutVideo(cur.n)}
            poster={tutPoster(cur.n)}
            controls
            preload="metadata"
            playsInline
            aria-label={`บทที่ ${cur.n} ${cur.title}`}
            onTimeUpdate={(ev) => {
              const v = ev.currentTarget;
              if (v.duration > 0 && v.currentTime / v.duration >= SEEN_AT) markSeen(cur.n);
            }}
            onEnded={() => markSeen(cur.n)}
          />
          <div className="hpv-info">
            <div className="hpv-what">
              <span className="hpv-meta">
                บทที่ {cur.n}
                {seen.includes(cur.n) ? ' · ดูแล้ว' : ''}
              </span>
              <h3 className="hpv-t">{cur.title}</h3>
              <p className="hpv-c">{cur.covers}</p>
            </div>
            {(prev || next) && (
              <div className="hpv-nav">
                {prev && (
                  <button type="button" className="btn sm" onClick={() => go(prev.n)} title={`บทที่ ${prev.n} ${prev.title}`}>
                    บทก่อนหน้า
                  </button>
                )}
                {next && (
                  <button type="button" className="btn sm pri" onClick={() => go(next.n)} title={`บทที่ ${next.n} ${next.title}`}>
                    บทถัดไป
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="card hpv-list" role="navigation" aria-label="รายการวิดีโอสอน">
          <div className="hpv-sum">
            <span className="hpv-sum-t">
              {list.length} บท · ราว {tutMinutes(list)} นาที
            </span>
            <span className="hpv-prog">
              ดูแล้ว {nSeen}/{list.length}
            </span>
            <span className="hpv-sum-s">มีเสียงพากย์และคำบรรยาย ใช้ข้อมูลตัวอย่าง</span>
          </div>
          {groups.map((g) => (
            <div key={g.id} className="hpv-g">
              <h3 className="hpv-gh">{g.name}</h3>
              <ol className="hpv-ol">
                {g.list.map((t) => {
                  const on = t.n === cur.n;
                  const done = seen.includes(t.n);
                  return (
                    <li key={t.n}>
                      <button type="button" className={'hpv-row hv' + (on ? ' on' : '')} aria-current={on ? 'true' : undefined} onClick={() => go(t.n)}>
                        <span className={'hpv-n' + (done ? ' done' : '')} aria-hidden="true">
                          {done ? <Icon name="check" /> : t.n}
                        </span>
                        <span className="hpv-rt">
                          <span className="sr-only">บทที่ {t.n} </span>
                          {t.title}
                          {done && <span className="sr-only"> (ดูแล้ว)</span>}
                        </span>
                        <span className="hpv-d">{tutTime(t.sec)}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
