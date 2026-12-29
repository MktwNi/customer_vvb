import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useApp, useEngineVersion } from '../state';
import { Status, type StatusKind } from '../components/ui';
import { GanttOut, SpanPick, type GanttSpan } from './ConsultPages';
import { dueWords, ganttWindow, STATUS_TH } from '../lib/consult';
import { weekStart } from '../lib/dateRange';
import { TH_M, addDays, dmTh, fmtN, isoTh, todayISO } from '../lib/format';
import {
  PLAN_SOURCES, jobHas, jobView, planOwners, planServices, planTodo, svcCounts,
  type ItemAt, type PlanJob, type PlanLink, type PlanService, type PlanSource, type PlanStatus,
} from '../lib/masterPlan';

export const MP_NOTE = 'หน้านี้ดูอย่างเดียว แผนของแต่ละงานกรอกและแก้ที่ระบบของบริการนั้น';
export const MP_MORE = 'บริการอื่นที่มีแผนงาน จะขึ้นในหน้านี้เมื่อระบบของบริการนั้นส่งแผนเข้ามา';
const ST_KIND: Record<PlanStatus, StatusKind> = { going: 'doing', open: 'todo', hold: 'wait', done: 'done' };
const BACK = { '3': 1, '6': 2, '12': 3 } as const;
const SHOW = 5;
const svcStyle = (s: PlanService) => ({ '--svc': s.color }) as CSSProperties;
/** "กและข", "ก ข และค" */
const andTh = (a: string[]) => (a.length < 3 ? a.join('และ') : a.slice(0, -1).join(' ') + ' และ' + a[a.length - 1]);

/**
 * Master Plan: the plans of every service on one page (owner, Dec 2569: "มีหลายบริการมากเลย ทั้งที่ปรึกษา ทวนสอบ
 * งานอบรม หรืออื่นๆ เพราะงั้น Master plan อ่ะครับจะดึงแผนทั้งหมดมาใส่ คุณลองออกแบบให้เข้าใจง่ายดูง่ายหน่อย").
 *
 * Read top down: the services (a tile each, pressed to see one), what to do now (late, this week, next week), and every
 * job on one time line, a lane and a colour for each service. Each service hands its plans over in one shape
 * (lib/masterPlan.ts PLAN_SOURCES), so a new service needs no change here. It only shows: a plan is made and changed
 * at its service, and a job or a task opens there.
 */
export function MasterPlan({ sources = PLAN_SOURCES }: { sources?: PlanSource[] }) {
  const { engine: e } = useApp();
  const ver = useEngineVersion();
  const today = todayISO();
  const all = useMemo(() => planServices(e, today, sources), [ver, today, sources]); // eslint-disable-line react-hooks/exhaustive-deps
  // samples: shown while no service has plans of its own, then set aside (made-up work is not mixed in by default)
  const anyReal = all.some((s) => s.source === 'real');
  const sampled = all.filter((s) => s.source === 'sample');
  const [sampleOn, setSampleOn] = useState<boolean | null>(null);
  const samples = sampleOn ?? !anyReal;
  const svcs = useMemo(() => all.map((s) => (s.source === 'sample' && !samples ? { ...s, jobs: [] } : s)), [all, samples]);
  const [pick, setPick] = useState('');
  const [who, setWho] = useState('');
  const [span, setSpan] = useState<GanttSpan>('6');
  const inView = pick ? svcs.filter((s) => s.key === pick) : svcs;
  const owners = planOwners(inView);
  const whoNow = owners.includes(who) ? who : '';
  const todo = planTodo(inView, today, whoNow);
  const sun = addDays(weekStart(today), 6);
  const tot = svcs.map((s) => svcCounts(s, today, whoNow)).reduce((a, c) => ({ going: a.going + c.going, late: a.late + c.late, week: a.week + c.week }), { going: 0, late: 0, week: 0 });
  // a task of a sample service, among the team's own: say so on it
  const mark = anyReal && samples;

  return (
    <div className="cs mpv">
      <div className="cs-h">
        <div>
          <h1 id="page-title">Master Plan</h1>
          <p>{isoTh(today)} | แผนงานของทุกบริการในที่เดียว {MP_NOTE}</p>
        </div>
        <SpanPick value={span} onChange={setSpan} />
      </div>

      {sampled.length > 0 && (
        <div className="cs-sample mpv-sample" role="note">
          <span>
            <b>ข้อมูลตัวอย่าง</b> {andTh(sampled.map((s) => s.name))} ยังไม่มีแผนจริงในหน้านี้
            {samples ? ' งานของบริการเหล่านี้จึงเป็นงานตัวอย่าง' : ' จึงยังไม่แสดงงาน'}
          </span>
          <label className="csx-check"><input type="checkbox" checked={samples} onChange={(ev) => setSampleOn(ev.target.checked)} /> แสดงงานตัวอย่าง</label>
        </div>
      )}

      <section className="card mpv-svcs" aria-label="บริการ">
        <button type="button" className="mpv-svc" aria-pressed={!pick} onClick={() => setPick('')}>
          <span className="mpv-svc-n">ทุกบริการ</span>
          <span className="mpv-svc-k"><b>{fmtN(tot.going)}</b><small>งานที่กำลังทำ</small></span>
          <Counts late={tot.late} week={tot.week} />
        </button>
        {svcs.map((s) => {
          const c = svcCounts(s, today, whoNow);
          const empty = !s.jobs.length;
          return (
            <button key={s.key} type="button" className={'mpv-svc' + (empty ? ' empty' : '')} style={svcStyle(s)} aria-pressed={pick === s.key} onClick={() => setPick(pick === s.key ? '' : s.key)}>
              <span className="mpv-svc-n"><i className="mpv-sw" aria-hidden="true" />{s.name}{s.source === 'sample' && !empty && <SampleTag />}</span>
              {empty ? (
                <small className="mpv-svc-note">{s.source === 'sample' ? `${s.note || ''} ตัวอย่างซ่อนอยู่` : s.note || `ยังไม่มี${s.unit || 'งาน'}`}</small>
              ) : (
                <>
                  <span className="mpv-svc-k"><b>{fmtN(c.going)}</b><small>{s.unit || 'งาน'}ที่กำลังทำ</small></span>
                  <Counts late={c.late} week={c.week} />
                </>
              )}
            </button>
          );
        })}
      </section>

      <section className="card cs-card mpv-todo" aria-labelledby="mpv-todo-t">
        <div className="cs-sec">
          <h2 id="mpv-todo-t">ต้องทำตอนนี้{pick && <small>{inView[0]?.name}</small>}</h2>
          {owners.length > 0 && (
            <label className="csx-who">
              <span>ของใคร</span>
              <select className="fld" value={whoNow} onChange={(ev) => setWho(ev.target.value)}>
                <option value="">ทุกคน</option>
                {owners.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="mpv-cols">
          <TodoCol kind="late" title="เลยกำหนด" list={todo.late} today={today} mark={mark} empty="ไม่มีงานเลยกำหนด" />
          <TodoCol kind="week" title="สัปดาห์นี้" sub={`ถึง ${dmTh(sun)}`} list={todo.week} today={today} mark={mark} empty="ไม่มีงานถึงกำหนดสัปดาห์นี้" />
          <TodoCol kind="next" title="สัปดาห์หน้า" sub={`${dmTh(addDays(sun, 1))} ถึง ${dmTh(addDays(sun, 7))}`} list={todo.next} today={today} mark={mark} empty="ยังไม่มีงานถึงกำหนดสัปดาห์หน้า" />
        </div>
      </section>

      <PlanTimeline svcs={inView} today={today} span={span} who={whoNow} />
    </div>
  );
}

const SampleTag = () => <span className="mpv-tag">ตัวอย่าง</span>;

function Counts({ late, week }: { late: number; week: number }) {
  return (
    <span className="mpv-svc-f">
      {late > 0 ? <span className="late">เลยกำหนด {fmtN(late)}</span> : <span>ไม่มีงานเลยกำหนด</span>}
      <span>สัปดาห์นี้ {fmtN(week)}</span>
    </span>
  );
}

/** A job or a service, opened where it lives: a page here (a button) or its own site (a link); else plain text. */
function Go({ to, className, style, title, children }: { to?: PlanLink; className: string; style?: CSSProperties; title?: string; children: ReactNode }) {
  const { go } = useApp();
  if (!to) return <span className={className + ' off'} style={style} title={title}>{children}</span>;
  if ('url' in to) return <a className={className} style={style} title={title} href={to.url} target="_blank" rel="noopener noreferrer">{children}</a>;
  return <button type="button" className={className} style={style} title={title} onClick={() => go(to.tab, to.ui)}>{children}</button>;
}

function TodoCol({ kind, title, sub, list, today, mark, empty }: { kind: string; title: string; sub?: string; list: ItemAt[]; today: string; mark: boolean; empty: string }) {
  const [more, setMore] = useState(false);
  return (
    <section className={'mpv-col ' + kind} aria-label={title}>
      <h3><span>{title}</span><span className="mpv-n">{fmtN(list.length)}</span>{sub && <small>{sub}</small>}</h3>
      {list.length ? (more ? list : list.slice(0, SHOW)).map((x) => {
        const late = x.item.end < today;
        return (
          <Go key={x.svc.key + x.job.id + x.item.id} to={x.job.link} className="mpv-item" style={svcStyle(x.svc)} title={`${x.svc.name} | ${x.job.name} | ช่วงที่ ${x.no}`}>
            <span className="mpv-item-t">
              <b>{x.item.code ? x.item.code + ' ' : ''}{x.item.name}</b>
              <span className={'mpv-due' + (late ? ' late' : '')}>{late ? dueWords(x.item.end, today).replace('เลยกำหนด', 'เลย') : dueWords(x.item.end, today)}</span>
            </span>
            <span className="mpv-item-m">
              <i className="mpv-sw" aria-hidden="true" />
              <span className="mpv-item-job">{x.svc.name}{mark && x.svc.source === 'sample' ? ' (ตัวอย่าง)' : ''} | {x.job.name}</span>
              {x.item.owner && <span className="mpv-who">{x.item.owner}</span>}
            </span>
          </Go>
        );
      }) : <p className="cs-empty">{empty}</p>}
      {list.length > SHOW && <button type="button" className="lnk csx-more" onClick={() => setMore(!more)}>{more ? 'แสดงน้อยลง' : `แสดงทั้งหมด ${fmtN(list.length)} งาน`}</button>}
    </section>
  );
}

/** Every job on one time line: a lane for each service, in its colour; a bar for each stage, a mark for each date that matters. */
function PlanTimeline({ svcs, today, span, who }: { svcs: PlanService[]; today: string; span: GanttSpan; who: string }) {
  const [done, setDone] = useState(false);
  const W = ganttWindow(today, +span, BACK[span]);
  // a narrow screen scrolls the time line: open it a little before today, not at its first month
  const wrap = useRef<HTMLDivElement>(null);
  const at = W.at(today);
  useEffect(() => {
    const el = wrap.current, g = el?.firstElementChild as HTMLElement | null;
    if (!el || !g || el.scrollWidth <= el.clientWidth) return;
    const name = parseFloat(getComputedStyle(g).getPropertyValue('--g-name')) || 0;
    el.scrollLeft = Math.max(0, (g.offsetWidth - name) * at - 48);
  }, [span, at]);
  const yy = (iso: string) => String(+iso.slice(0, 4) + 543).slice(-2);
  const lanes = svcs.map((s) => ({
    s,
    rows: s.jobs
      .filter((j) => (done || j.status !== 'done') && jobHas(j, who))
      .map((j) => ({ j, v: jobView(j, today) }))
      .filter(({ v }) => v.total > 0)
      .sort((a, b) => a.v.from.localeCompare(b.v.from) || a.j.name.localeCompare(b.j.name, 'th')),
  }));
  const nDone = svcs.reduce((n, s) => n + s.jobs.filter((j) => j.status === 'done').length, 0);
  const m0 = TH_M[+W.months[0].slice(5, 7) - 1], m1 = TH_M[+W.months[W.months.length - 1].slice(5, 7) - 1];
  return (
    <section className="card cs-card mpv-tl" aria-labelledby="mpv-tl-t">
      <div className="cs-sec">
        <h2 id="mpv-tl-t">{svcs.length === 1 ? <>แผนงาน<small>{svcs[0].name}</small></> : 'แผนงานทุกบริการ'}</h2>
        <div className="csx-legend mpv-legend" aria-hidden="true">
          <span><i className="done" />ช่วงที่เสร็จแล้ว</span><span><i className="now" />กำลังทำ</span><span><i className="todo" />ยังไม่ถึง</span><span><i className="late" />มีงานเลยกำหนด</span><span><i className="ms" />วันสำคัญ</span>
        </div>
        {nDone > 0 && (
          <label className="csx-check"><input type="checkbox" checked={done} onChange={(ev) => setDone(ev.target.checked)} /> แสดงงานที่เสร็จแล้ว ({fmtN(nDone)})</label>
        )}
      </div>
      <div className="csx-gwrap" ref={wrap}>
        <div className="csx-gantt mpv-gantt" role="table" aria-label={`แผนงาน ${m0} ถึง ${m1}`}>
          <div className="csx-g-h" role="row">
            <span className="csx-g-name" role="columnheader">งาน</span>
            <span className="csx-g-track" role="columnheader">
              {W.months.map((mo, i) => (
                <span key={mo} className="csx-g-m" style={{ left: `${W.at(mo) * 100}%` }}>
                  {TH_M[+mo.slice(5, 7) - 1]}{i === 0 || mo.slice(5, 7) === '01' ? ' ' + yy(mo) : ''}
                </span>
              ))}
            </span>
          </div>
          {lanes.map(({ s, rows }) => (
            <div key={s.key} className="mpv-lane" role="rowgroup" style={svcStyle(s)}>
              <div className="mpv-grp" role="row">
                <span className="mpv-grp-n" role="rowheader">
                  <i className="mpv-sw" aria-hidden="true" />
                  <b>{s.name}</b>
                  {rows.length > 0 && <small>{fmtN(rows.length)} {s.unit || 'งาน'}</small>}
                  {s.source === 'sample' && s.jobs.length > 0 && <SampleTag />}
                </span>
                {s.link && <span role="cell" className="mpv-grp-go"><Go to={s.link} className="lnk">{s.linkLabel || 'เปิด' + s.name}</Go></span>}
              </div>
              {rows.map(({ j, v }) => <JobRow key={j.id} j={j} v={v} W={W} today={today} />)}
              {!rows.length && (
                <div className="mpv-g-note" role="row">
                  <span role="cell">
                    {s.jobs.length && !s.jobs.some((j) => jobHas(j, who)) ? `${who} ไม่มีงานใน${s.name}` : s.jobs.length ? `ไม่มี${s.unit || 'งาน'}ที่ยังไม่เสร็จ` : s.note || `ยังไม่มี${s.unit || 'งาน'}`}
                  </span>
                </div>
              )}
            </div>
          ))}
          <i className="csx-g-today" style={{ left: `calc(var(--g-name) + (100% - var(--g-name)) * ${W.at(today)})` }} aria-hidden="true" />
        </div>
      </div>
      <p className="cs-note mpv-more">{MP_MORE}</p>
    </section>
  );
}

function JobRow({ j, v, W, today }: { j: PlanJob; v: ReturnType<typeof jobView>; W: ReturnType<typeof ganttWindow>; today: string }) {
  return (
    <div className="csx-g-row" role="row">
      <span className="csx-g-name" role="rowheader">
        <Go to={j.link} className="lnk csx-link mpv-job">{j.name}</Go>
        <small>
          {j.owner && <span>{j.owner}</span>}
          <Status kind={ST_KIND[j.status]} chip>{STATUS_TH[j.status]}</Status>
          <span>{Math.round(v.progress * 100)}%</span>
          {v.late > 0 && j.status !== 'hold' && <span className="mpv-late">เลย {fmtN(v.late)} งาน</span>}
        </small>
      </span>
      <span className="csx-g-track" role="cell" aria-label={`${isoTh(v.from)} ถึง ${isoTh(v.to)}`}>
        {W.months.map((mo) => <i key={mo} className="csx-g-grid" style={{ left: `${W.at(mo) * 100}%` }} aria-hidden="true" />)}
        {v.stages.map((st, i) => {
          // stages may overlap (a round's ads run on while it takes payments): each runs until the next one starts, so
          // the bar reads as one row of steps and the step under today is the one the job is in
          const next = v.stages.slice(i + 1).reduce((m, x) => (x.from < m ? x.from : m), '9999');
          const to = next <= st.to ? addDays(next, -1) : st.to;
          if (to < st.from) return null;
          const a = W.at(st.from), b = W.at(addDays(to, 1));
          if (b <= 0 || a >= 1 || b - a <= 0) return null;
          const cls = st.late && j.status !== 'hold' ? 'late' : st.state === 'done' ? 'done' : st.state === 'now' && j.status === 'going' ? 'now' : 'todo';
          return (
            <span key={st.no} className={'csx-g-bar ' + cls} style={{ left: `${a * 100}%`, width: `max(6px, ${(b - a) * 100}%)` }} title={`${st.no}. ${st.name} ${dmTh(st.from)} ถึง ${dmTh(st.to)}`}>
              <em>{st.no}. {st.short}</em>
            </span>
          );
        })}
        {v.marks.map((t) => {
          const x = W.at(t.end);
          return x > 0 && x < 1 ? <i key={t.id} className={'csx-g-dl mpv-ms' + (t.pr >= 1 ? ' done' : '')} style={{ left: `${x * 100}%` }} title={`${t.code ? t.code + ' ' : ''}${t.name} ${dmTh(t.end)}`} aria-hidden="true" /> : null;
        })}
        <GanttOut of={j} v={v} W={W} today={today} />
      </span>
    </div>
  );
}
