import { Fragment, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Segmented } from './ui';
import { Th } from './Th';
import { tickAt } from './ProjTop';
import { ownerOf, percent, type OwnerGroup, type Phase, type Project, type ProjectView, type Task } from '../lib/consult';
import { ROOM, nowAt, phaseBars, planMark, planNow, planOf, planScale, spanShort, wide, type PlanBar, type PlanBars, type PlanScale } from '../lib/projPage';

type Who = 'all' | 'gcc' | 'client' | 'ext';
const WHO: { v: Who; label: string }[] = [{ v: 'all', label: 'ทั้งหมด' }, { v: 'gcc', label: 'ทีม GCC' }, { v: 'client', label: 'ลูกค้า' }, { v: 'ext', label: 'ผู้ทวนสอบและ อบก.' }];
const of = (g: OwnerGroup, w: Who) => w === 'all' || (w === 'ext' ? g === 'ext' || g === 'tgo' : g === w);
const pct = (x: number) => `${percent(x)}%`;
const css = (x: Record<string, string | number>) => x as CSSProperties;
/** Words beside a bar that go where there is less room than this for them (proj.css). */
const need = (em: number) => css({ '--need': `${+em.toFixed(2)}em` });

/** Where a bar begins and how long it is: never shorter than can be seen as a bar (`--min`, proj.css), and for that never past the
 *  end of the time, nor past today when its days are over. */
function place(x: PlanBar) {
  const w = `max(${x.width}%,var(--min))`;
  return { l: `min(${x.left}%,calc(${x.over ? 'min(100%,var(--now))' : '100%'} - ${w}))`, w };
}
/** The bars of a row (lib/projPage's PlanBars). What is done of a plan lies inside its bar and takes its own share of that, however
 *  short the bar is. */
function Bars({ b }: { b: PlanBars }) {
  const bar = (x: PlanBar | undefined, cls: string, part?: number) => {
    if (!x) return null;
    const { l, w } = place(x);
    return <i className={'pjt-b ' + cls} style={{ left: l, width: w }}>{part !== undefined && <i className="is" style={{ width: `${+(part * 100).toFixed(2)}%` }} />}</i>;
  };
  return <>{bar(b.plan, 'to', b.part)}{bar(b.real, 'is')}{bar(b.under, 'un')}</>;
}
/** Where all the bars of a row begin and end, for the words beside them. (Never min() or max() of one thing alone: Chrome takes such
 *  a one apart, and `100% - max(a + b)` came out as `100% - a + b`: words on a bar had no room at all.) */
function ends(b: PlanBars) {
  const all = [b.plan, b.real, b.under].filter((x) => x !== undefined).map(place);
  return css({ '--from': `min(100%,${all.map((x) => x.l).join()})`, '--to': `max(0%,${all.map((x) => `calc(${x.l} + ${x.w})`).join()})` });
}

/** What every row has of the plan's time: a hair line where each name of it starts, and today. */
const Lines = ({ s, now }: { s: PlanScale; now: boolean }) => <>{s.ticks.map((k) => <i key={k.at} className="pjt-l" style={{ left: `${k.at}%` }} />)}{now && <i className="pjt-now" />}</>;

/**
 * แผนโครงการ as a bar chart (owner, 29 Dec 2569, of the dots and the line that stood here for a day: "เอาเป็นกราฟแท่งเหมือนเดิมแหละครับ
 * แต่แค่ปรับสีสไตล์ให้ดีขึ้น"; and of the bars before them: "เส้น timeline ไม่สวยเลย ดูเด็กมากเลย"): a list to read, phase by phase, and beside each phase
 * and task a round bar on its days, pale as planned and deep as far as it is done, with the days in words; what is late the only
 * thing in another colour. On a phone the bar stands under the words of its row, over the whole width (proj.css). `editor`: of
 * the task that is open, right under its row, which stays whoever's tasks are picked.
 */
export function ProjPlan({ p, v, today, open, onOpen, editor }: { p: Project; v: ProjectView; today: string; open: string | null; onOpen?: (wbs: string | null) => void; editor: (t: Task) => ReactNode }) {
  const [who, setWho] = useState<Who>('all');
  // the form of a task is in sight, also of a row at the foot of the screen; closed from inside, it gives the keyboard back to its row,
  // or to the filter where that row is not one of the group shown
  const root = useRef<HTMLElement>(null), was = useRef(open);
  useEffect(() => {
    const id = was.current;
    was.current = open;
    if (open) root.current?.querySelector('.pjt-ed')?.scrollIntoView?.({ block: 'nearest' });
    if (id && !open && !root.current?.contains(document.activeElement)) (root.current?.querySelector<HTMLElement>(`[data-wbs="${CSS.escape(id)}"]`) || root.current?.querySelector<HTMLElement>('.pjt-top [aria-pressed="true"]'))?.focus({ preventScroll: true });
  }, [open]);
  // how much room the time has, for the side the words of a task stand on
  const [room, setRoom] = useState(ROOM);
  const time = useCallback((el: HTMLElement | null) => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const say = () => setRoom(Math.floor(el.clientWidth / parseFloat(getComputedStyle(el).fontSize)) || ROOM);
    const ro = new ResizeObserver(say);
    say();
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const s = planScale(p.phases, today), now = today >= s.from && today <= s.to;
  const phases = p.phases.map((ph) => ({ ph, ts: ph.tasks.filter((t) => of(ownerOf(t.owner).group, who) || t.wbs === open) })).filter((x) => x.ts.length);
  return (
    <section className="pj-card pjt" aria-labelledby="cs-plan-t" ref={root}>
      <div className="pjt-top">
        <h2 id="cs-plan-t">แผนโครงการ</h2>
        <Segmented label="ผู้ทำงาน" value={who} onChange={setWho} options={WHO} />
      </div>
      {phases.length ? (
        <div className={'pjt-g' + (now ? ' on' : '')} style={css({ '--now': `${nowAt(s, today)}%` })} role="table" aria-labelledby="cs-plan-t">
          <div className="pjt-r pjt-hd" role="row">
            <span className="pjt-n" role="columnheader">งาน</span>
            <span className="pjt-o" role="columnheader">ผู้รับผิดชอบ</span>
            {/* (said over the figures of each phase, so read out here only) */}
            <span className="pjt-p" role="columnheader"><span className="sr-only">จริง</span></span>
            <span className="pjt-q" role="columnheader"><span className="sr-only">แผน</span></span>
            <span className="pjt-w" role="columnheader"><span className="sr-only">วันที่</span></span>
            <span className={'pjt-t' + (s.unit === 'week' ? ' wide' : '')} aria-hidden="true" ref={time}>
              {s.ticks.map((k) => k.label && <span key={k.at} {...tickAt(k)}>{k.year && <small>{k.year}</small>}{k.label}</span>)}
              {now && <b className="pjt-now">วันนี้</b>}
            </span>
          </div>
          {phases.map(({ ph, ts }) => <PhaseRows key={ph.no} hold={p.status === 'hold'} {...{ ph, ts, v, s, today, now, room, open, onOpen, editor }} />)}
        </div>
      ) : <p className="pjt-none">ไม่มีงานของกลุ่มนี้ในแผน</p>}
    </section>
  );
}

function PhaseRows({ ph, ts, v, s, today, hold, now, room, open, onOpen, editor }: { ph: Phase; ts: Task[]; v: ProjectView; s: PlanScale; today: string; hold: boolean; now: boolean; room: number; open: string | null; onOpen?: (wbs: string | null) => void; editor: (t: Task) => ReactNode }) {
  const pv = v.phases.find((x) => x.no === ph.no)!;
  return (
    <div className="pjt-ph" role="rowgroup">
      <div className="pjt-r pjt-h" role="row">
        <h3 role="rowheader" aria-colspan={2} title={ph.name === ph.short ? undefined : ph.name}>{ph.no}. <Th>{ph.short}</Th></h3>
        <span className="pjt-p" role="cell"><small>จริง</small> {pct(pv.pct)}</span>
        <span className="pjt-q" role="cell"><small>แผน</small> {pct(planOf(ph.tasks, today))}</span>
        <span className="sr-only" role="cell">{spanShort(pv.from, pv.to, today)}</span>
        <span className="pjt-t" aria-hidden="true"><Lines s={s} now={now} /><Bars b={phaseBars(ph, pv, s, today, room)} /></span>
      </div>
      {ts.map((t) => {
        const m = planMark(t, s, today, hold, room), is = open === t.wbs, due = planNow(t, today), told = today >= t.start || t.pr > 0 || !!t.aStart; // (nothing to compare before its days)
        return (
          <Fragment key={t.wbs}>
            <div className={`pjt-r ${m.state}${told ? '' : ' yet'}${onOpen ? ' ed' : ''}${is ? ' open' : ''}`} role="row" title={onOpen ? undefined : m.tip}>
              <span className="pjt-n" role="rowheader">
                <small>{t.wbs}</small>
                {onOpen ? <button type="button" data-wbs={t.wbs} title={m.tip} aria-expanded={is} onClick={() => onOpen(is ? null : t.wbs)}><Th>{t.name}</Th></button> : <span><Th>{t.name}</Th></span>}
              </span>
              <span className="pjt-o" role="cell">{ownerOf(t.owner).name}</span>
              <span className={'pjt-p' + (t.prSet || t.pr > 0 ? ' put' : '')} role="cell">{told && pct(t.pr)}</span>
              <span className="pjt-q" role="cell">{told && pct(due)}</span>
              <span className={`pjt-w ${m.side}`} role="cell" style={ends(m.bars)}><span><span style={need(wide(m.when) + wide(m.say))}>{m.when}</span>{m.say && <b style={need(wide(m.say))}>{m.say}</b>}</span></span>
              <span className="pjt-t" aria-hidden="true">
                <Lines s={s} now={now} />
                <Bars b={m.bars} />
              </span>
            </div>
            {is && <div className="pjt-ed" role="row"><div role="cell" aria-colspan={5}>{editor(t)}</div></div>}
          </Fragment>
        );
      })}
    </div>
  );
}
