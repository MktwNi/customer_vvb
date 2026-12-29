import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Segmented } from './ui';
import { Th } from './Th';
import { tickAt } from './ProjTop';
import { ownerOf, type OwnerGroup, type Phase, type Project, type ProjectView, type Task } from '../lib/consult';
import { planMark, planNow, planOf, planScale, workDays, type PlanMark, type PlanScale } from '../lib/projPage';

type Who = 'all' | 'gcc' | 'client' | 'ext';
const WHO: { v: Who; label: string }[] = [{ v: 'all', label: 'ทั้งหมด' }, { v: 'gcc', label: 'ทีม GCC' }, { v: 'client', label: 'ลูกค้า' }, { v: 'ext', label: 'ผู้ทวนสอบและ อบก.' }];
const of = (g: OwnerGroup, w: Who) => w === 'all' || (w === 'ext' ? g === 'ext' || g === 'tgo' : g === w);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const css = (x: Record<string, string | number>) => x as CSSProperties;

/** The soft line from a task to the next: each row draws its own two halves of it, so that nothing has to be measured. */
function Flow({ prev, m, next }: { prev?: PlanMark; m: PlanMark; next?: PlanMark }) {
  const half = (cls: string, to: PlanMark, d: string) => (
    <svg className={`pjt-f ${cls}${to.state === 'done' && m.state === 'done' ? ' done' : ''}`} viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false"><path d={d} /></svg>
  );
  const near = (x: number, to: number) => x * 0.75 + to * 0.25, mid = (x: number, to: number) => (x + to) / 2;
  return (
    <>
      {prev && half('up', prev, `M${mid(prev.out, m.into)} 0C${near(m.into, prev.out)} 25 ${m.into} 50 ${m.into} 100`)}
      {next && half('down', next, `M${m.out} 0C${m.out} 50 ${near(m.out, next.into)} 75 ${mid(m.out, next.into)} 100`)}
    </>
  );
}

/** What every row has of the plan's time: a hair line where each name of it starts, and today. */
const Lines = ({ s, now }: { s: PlanScale; now: boolean }) => <>{s.ticks.map((k) => <i key={k.at} className="pjt-l" style={{ left: `${k.at}%` }} />)}{now && <i className="pjt-now" />}</>;

/**
 * แผนโครงการ as a timeline (owner, 29 Dec 2569, of the one before it: "เส้น timeline ไม่สวยเลย ดูเด็กมากเลย ปรับหน่อยนะครับ"): a list to read,
 * phase by phase, and beside each task its mark in time, one colour from pale (to do) to deep (done), what is late the
 * only thing in another, with its days in words; a soft line leads from each task to the next. On a phone every phase is one
 * line from top to bottom with its tasks as the stops on it (proj.css). `editor`: of the task that is open, right under its row.
 */
export function ProjPlan({ p, v, today, open, onOpen, editor }: { p: Project; v: ProjectView; today: string; open: string | null; onOpen?: (wbs: string | null) => void; editor: (t: Task) => ReactNode }) {
  const [who, setWho] = useState<Who>('all');
  // the form of a task is in sight, also of a row at the foot of the screen; closed from inside, it gives the keyboard back to its row
  const root = useRef<HTMLElement>(null), was = useRef(open);
  useEffect(() => {
    const id = was.current;
    was.current = open;
    if (open) root.current?.querySelector('.pjt-ed')?.scrollIntoView?.({ block: 'nearest' });
    if (id && !open && !root.current?.contains(document.activeElement)) root.current?.querySelector<HTMLElement>(`[data-wbs="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  }, [open]);
  const s = planScale(p.phases, today), now = today >= s.from && today <= s.to;
  const phases = p.phases.map((ph) => ({ ph, ts: ph.tasks.filter((t) => of(ownerOf(t.owner).group, who)) })).filter((x) => x.ts.length);
  return (
    <section className="pj-card pjt" aria-labelledby="cs-plan-t" ref={root}>
      <div className="pjt-top">
        <h2 id="cs-plan-t">แผนโครงการ</h2>
        <Segmented label="ผู้ทำงาน" value={who} onChange={setWho} options={WHO} />
      </div>
      {phases.length ? (
        <div className={'pjt-g' + (now ? ' on' : '')} style={css({ '--now': `${s.at(today) + 50 / s.days}%` })} role="table" aria-labelledby="cs-plan-t">
          <div className="pjt-r pjt-hd" role="row">
            <span className="pjt-n" role="columnheader">งาน</span>
            <span className="pjt-o" role="columnheader">ผู้รับผิดชอบ</span>
            {/* (said over the figures of each phase, so read out here only) */}
            <span className="pjt-p" role="columnheader"><span className="sr-only">จริง</span></span>
            <span className="pjt-q" role="columnheader"><span className="sr-only">แผน</span></span>
            <span className="pjt-w" role="columnheader"><span className="sr-only">วันที่</span></span>
            <span className={'pjt-t' + (s.unit === 'week' ? ' wide' : '')} aria-hidden="true">
              {s.ticks.map((k) => k.label && <span key={k.at} {...tickAt(k)}>{k.year && <small>{k.year}</small>}{k.label}</span>)}
              {now && <b className="pjt-now">วันนี้</b>}
            </span>
          </div>
          {phases.map(({ ph, ts }) => <PhaseRows key={ph.no} hold={p.status === 'hold'} {...{ ph, ts, v, s, today, now, open, onOpen, editor }} />)}
        </div>
      ) : <p className="pjt-none">ไม่มีงานของกลุ่มนี้ในแผน</p>}
    </section>
  );
}

function PhaseRows({ ph, ts, v, s, today, hold, now, open, onOpen, editor }: { ph: Phase; ts: Task[]; v: ProjectView; s: PlanScale; today: string; hold: boolean; now: boolean; open: string | null; onOpen?: (wbs: string | null) => void; editor: (t: Task) => ReactNode }) {
  const pv = v.phases.find((x) => x.no === ph.no)!, ms = ts.map((t) => planMark(t, s, today, hold)), did = workDays(ph.tasks, today);
  const line = (a: string, b: string) => ({ left: `${s.at(a)}%`, width: `${s.at(b) + 100 / s.days - s.at(a)}%` });
  return (
    <div className="pjt-ph" role="rowgroup">
      <div className="pjt-r pjt-h" role="row">
        <h3 role="rowheader" title={ph.name === ph.short ? undefined : ph.name}>{ph.no}. <Th>{ph.short}</Th></h3>
        <span className="pjt-p" role="cell"><small>จริง</small> {pct(pv.pct)}</span>
        <span className="pjt-q" role="cell"><small>แผน</small> {pct(planOf(ph.tasks, today))}</span>
        <span className="pjt-t" aria-hidden="true"><Lines s={s} now={now} />{did && <i className="pjt-sp did" style={line(did.from, did.to)} />}<i className="pjt-sp" style={line(pv.from, pv.to)} /></span>
      </div>
      {ts.map((t, i) => {
        const m = ms[i], is = open === t.wbs, end = m.left + m.width, due = planNow(t, today), told = due > 0 || t.pr > 0; // (nothing to compare before its days)
        return (
          <Fragment key={t.wbs}>
            <div className={`pjt-r ${m.state}${onOpen ? ' ed' : ''}${is ? ' open' : ''}`} role="row" title={onOpen ? undefined : m.tip}>
              <span className="pjt-n" role="rowheader">
                <small>{t.wbs}</small>
                {onOpen ? <button type="button" data-wbs={t.wbs} title={m.tip} aria-expanded={is} onClick={() => onOpen(is ? null : t.wbs)}><Th>{t.name}</Th></button> : <span><Th>{t.name}</Th></span>}
              </span>
              <span className="pjt-o" role="cell">{ownerOf(t.owner).name}</span>
              <span className={'pjt-p' + (t.prSet ? ' put' : '')} role="cell">{told && pct(t.pr)}</span>
              <span className="pjt-q" role="cell">{told && pct(due)}</span>
              <span className={`pjt-w ${m.side}${m.dot ? ' dot' : ''}`} role="cell" style={css({ '--l': `${m.dot ? m.into : m.left}%`, '--r': `${m.dot ? m.into : end}%` })}><span>{m.when}{m.say && <b>{m.say}</b>}</span></span>
              <span className="pjt-t" aria-hidden="true">
                <Lines s={s} now={now} />
                <Flow prev={ms[i - 1]} m={m} next={ms[i + 1]} />
                {m.plan && <i className="pjt-pl" style={{ left: `${m.plan.left}%`, width: `${m.plan.width}%` }} />}
                <i className={'pjt-m' + (m.dot ? ' dot' : '')} style={css({ left: `${m.left + m.width / 2}%`, ...(m.dot ? {} : { width: `${m.width}%` }), '--p': m.fill })} />
              </span>
            </div>
            {is && <div className="pjt-ed" role="row"><div role="cell" aria-colspan={5}>{editor(t)}</div></div>}
          </Fragment>
        );
      })}
    </div>
  );
}
