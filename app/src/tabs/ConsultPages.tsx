import { useState, type ReactNode } from 'react';
import { useApp, useEngineVersion } from '../state';
import { Icon } from '../components/icons';
import { TplEditor, blankDraft, draftOf, type Draft } from '../components/TplEditor';
import { Segmented, Status, type StatusKind } from '../components/ui';
import { csLabel } from '../components/Sidebar';
import { wonWaiting } from '../components/ConsultNew';
import { ProgressLine } from '../components/ProgressLine';
import { TH_M, addDays, daysBetween, dmTh, fmtN, isoTh } from '../lib/format';
import { dealMoney } from '../lib/sales';
import { ownersShort } from '../lib/owners';
import { projMoney } from '../lib/money';
import { daysWords } from '../lib/projPage';
import {
  PR_STEPS, STATUS_TH, dashTodo, isBuiltin, progKey, stillTicked, templateList, tplRec, deliverSoon, dueWords, ganttWindow, newPlan, ownerOf, percent, phaseState, projectView, taskOwners, taskState, tasksOf,
  templateOf, weekLoad, type Project, type ProjStatus, type TaskAt, type TemplateId, type Ticked,
} from '../lib/consult';

/**
 * งานที่ปรึกษา's pages besides โครงการ and วางบิล (tabs/Consult.tsx; the designs the owner took, Dec 2569: "แบบ 1 ครับแล้ว
 * เขียนเริ่มทำได้เลย UAT ก่อน"): ภาพรวม, แผนงานรวม, งานของฉัน and แม่แบบแผนงาน, all read from the team's projects
 * (with none, Consult.tsx shows CsEmpty instead).
 */

const ST_KIND: Record<ProjStatus, StatusKind> = { going: 'doing', open: 'todo', hold: 'wait', done: 'done' };
const pct = (x: number) => `${percent(x)}%`;
const Own = ({ k, tpl }: { k: string; tpl?: boolean }) => {
  const o = ownerOf(k);
  return <span className={'cs-own ' + o.group}>{tpl && k === 'cb' ? 'ที่ปรึกษาของโครงการ' : o.name}</span>;
};
const byP = (xs: TaskAt[]) => new Set(xs.map((x) => x.p.id)).size;

/** A task in a list: where it is (`sys`: the system's name first, on Master Plan), who does it, when it is due; opens its project. */
export function TaskRow({ x, today, openP, who = true, sys }: { x: TaskAt; today: string; openP: (id: string) => void; who?: boolean; sys?: string }) {
  const late = taskState(x.t, today, x.p.status === 'hold') === 'late';
  return (
    <button type="button" className="csx-task" onClick={() => openP(x.p.id)}>
      <i className={'csx-dot' + (late ? ' late' : '')} aria-hidden="true" />
      <span className="csx-tt"><b>{x.t.wbs} {x.t.name}</b><small>{sys ? sys + ' | ' : ''}{x.p.name} | ช่วงที่ {x.ph.no}</small></span>
      {who && <Own k={x.t.owner} />}
      <span className={'csx-due' + (late ? ' late' : '')}>{dueWords(x.t.end, today)}</span>
    </button>
  );
}

// ---------------------------------------------------------------- ภาพรวม

export function CsDash({ projects, today, openP, onAdd }: { projects: Project[]; today: string; openP: (id: string) => void; onAdd?: () => void }) {
  const { engine: e, set } = useApp();
  const going = projects.filter((p) => p.status === 'going');
  const { late, week } = dashTodo(projects, today);
  const deliver = deliverSoon(projects, today);
  const todo = [...late, ...week];
  const load = weekLoad(projects, today);
  const loadMax = Math.max(1, ...load.map((x) => x.n));
  // jobs won in the Sales Tracker waiting to start
  const won = wonWaiting(e);
  const money = e.can('view.money');
  const [all, setAll] = useState(false);
  // installments of the projects' jobs late or due within a week (วางบิลและค่าใช้จ่าย has them all)
  const dueIn = money
    ? projects.flatMap((p) => {
        const r = e.cproj[p.id];
        const x = r ? projMoney(e.sales, r, today) : null;
        return x?.deal ? x.dueSoon.map((l) => ({ p, l })) : [];
      }).sort((a, b) => b.l.lateDays - a.l.lateDays || a.l.due.localeCompare(b.l.due))
    : [];
  return (
    <>
      <div className="cs-h">
        <div>
          <h1 id="page-title">ภาพรวมงานที่ปรึกษา</h1>
          <p>{isoTh(today)} | งานที่ต้องตาม ความคืบหน้าของแต่ละโครงการ และงานที่ได้จาก Sales Tracker ที่รอเริ่ม</p>
        </div>
        {onAdd && <button type="button" className="btn pri" onClick={onAdd}>เพิ่มโครงการ</button>}
      </div>
      <section className="cs-kpis" aria-label="ภาพรวม">
        <div className="cs-kpi hero"><span>กำลังทำ</span><b>{fmtN(going.length)}</b><small>โครงการ</small></div>
        <div className={'cs-kpi' + (late.length ? ' late' : '')}><span>งานเลยกำหนด</span><b>{fmtN(late.length)}</b><small>{late.length ? `งาน ใน ${fmtN(byP(late))} โครงการ` : 'งาน'}</small></div>
        <div className="cs-kpi"><span>ถึงกำหนดสัปดาห์นี้</span><b>{fmtN(week.length)}</b><small>งาน ถึงวันอาทิตย์</small></div>
        <div className="cs-kpi"><span>ส่งมอบภายในเดือนหน้า</span><b>{fmtN(deliver.length)}</b><small>รายงาน เอกสาร และใบรับรอง</small></div>
      </section>
      <div className="cs-grid">
        <div className="csx-col">
          <section className="card cs-card" aria-labelledby="csx-todo-t">
            <div className="cs-sec">
              <h2 id="csx-todo-t">ต้องตามก่อน</h2>
              <button type="button" className="lnk" onClick={() => set({ csPage: 'mine' })}>ดูงานของฉัน</button>
            </div>
            <p className="cs-note">งานที่เลยกำหนดและถึงกำหนดสัปดาห์นี้ ของโครงการที่กำลังทำ</p>
            {todo.length ? (all ? todo : todo.slice(0, 8)).map((x) => <TaskRow key={x.p.id + x.t.wbs} x={x} today={today} openP={openP} />) : <p className="cs-empty">ไม่มีงานเลยกำหนดหรือถึงกำหนดสัปดาห์นี้</p>}
            {todo.length > 8 && <button type="button" className="lnk csx-more" onClick={() => setAll(!all)}>{all ? 'แสดงน้อยลง' : `แสดงทั้งหมด ${fmtN(todo.length)} งาน`}</button>}
          </section>
          <section className="card cs-card" aria-labelledby="csx-going-t">
            <div className="cs-sec">
              <h2 id="csx-going-t">โครงการที่กำลังทำ</h2>
              <button type="button" className="lnk" onClick={() => set({ csPage: 'gantt' })}>ดูแผนงานรวม</button>
            </div>
            {going.length ? going.map((p) => {
              const v = projectView(p, today);
              return (
                <button type="button" className="csx-prog" key={p.id} onClick={() => openP(p.id)}>
                  <span className="csx-tt"><b className="csx-link">{p.name}</b><small>{ownerOf(p.owner).name} | ช่วงที่ {fmtN(Math.min(v.phaseNow, v.phases.length))} {v.phases[v.phaseNow - 1]?.short || ''}</small></span>
                  <ProgressLine p={v.progress} />
                  <b className="csx-num">{pct(v.progress)}</b>
                </button>
              );
            }) : <p className="cs-empty">ยังไม่มีโครงการที่กำลังทำ โครงการนับเป็นกำลังทำตั้งแต่วันเริ่มตามแผน หรือเมื่อมีงานแรกที่บันทึกความคืบหน้า</p>}
          </section>
        </div>
        <aside className="cs-side">
          {won.length > 0 && (
            <section className="card cs-card" aria-labelledby="csx-won-t">
              <h2 id="csx-won-t">รอเริ่มโครงการ</h2>
              <p className="cs-note">งานที่ได้ (YES) ใน Sales Tracker ที่ยังไม่ได้เริ่มเป็นโครงการ</p>
              {won.slice(0, 6).map((d) => {
                const m = dealMoney(e.sales, d), v = m.actual ?? m.forecast;
                return (
                  <div className="csx-won" key={d.id}>
                    <span className="csx-tt"><b title={d.client}>{d.client}</b><small>{[d.service.join(' '), money && v ? `${fmtN(Math.round(v))} บาท` : '', ownersShort(d)].filter(Boolean).join(' | ')}</small></span>
                    {onAdd && <button type="button" className="btn csx-sm" onClick={() => set({ csAdd: d.id })}>เริ่มโครงการ</button>}
                  </div>
                );
              })}
              {won.length > 6 && <small className="cs-note">และอีก {fmtN(won.length - 6)} งาน (เลือกได้ในเพิ่มโครงการ)</small>}
            </section>
          )}
          {dueIn.length > 0 && (
            <section className="card cs-card" aria-labelledby="csx-due-t">
              <div className="cs-sec">
                <h2 id="csx-due-t">ถึงรอบรับเงิน</h2>
                <button type="button" className="lnk" onClick={() => set({ csPage: 'bill' })}>{csLabel('bill', e)}</button>
              </div>
              {dueIn.slice(0, 5).map(({ p, l }) => (
                <button type="button" className="csx-won csx-open" key={p.id + l.stage} onClick={() => set({ csPage: 'bill' })}>
                  <span className="csx-tt"><b>{p.name}</b><small className={l.status === 'late' ? 'late' : ''}>{l.code} | {l.status === 'late' ? `เลยกำหนด ${fmtN(l.lateDays)} วัน` : `ครบกำหนด ${dmTh(l.due)}`}</small></span>
                  <b className="csx-num">{fmtN(Math.round(l.left))}</b>
                </button>
              ))}
            </section>
          )}
          <section className="card cs-card" aria-labelledby="csx-load-t">
            <h2 id="csx-load-t">งานของทีมสัปดาห์นี้</h2>
            <p className="cs-note">งานที่ยังไม่เสร็จในสัปดาห์นี้ (จันทร์ถึงอาทิตย์) ของโครงการที่กำลังทำ</p>
            {load.length ? load.map((x) => (
              <div className="cs-load" key={x.owner}>
                <span>{x.name}</span><b>{fmtN(x.n)} งาน</b>
                <span className="cs-meter" aria-hidden="true"><i style={{ width: `${(x.n / loadMax) * 100}%` }} /></span>
              </div>
            )) : <p className="cs-empty">สัปดาห์นี้ไม่มีงานของทีม</p>}
          </section>
        </aside>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- แผนงานรวม

const SPANS = { '3': 1, '6': 2, '12': 3 } as const;

export function CsGantt({ projects, today, openP }: { projects: Project[]; today: string; openP: (id: string) => void }) {
  const [span, setSpan] = useState<GanttSpan>('6');
  return (
    <>
      <div className="cs-h">
        <div>
          <h1 id="page-title">แผนงานรวม</h1>
          <p>ทุกโครงการบนเส้นเวลาเดียวกัน แถบคือช่วงงาน เส้นแดงคือวันนี้ จุดคือวันส่งมอบรายงานหรือเอกสาร กดชื่อโครงการเพื่อดูแผนโครงการ</p>
        </div>
        <SpanPick value={span} onChange={setSpan} />
      </div>
      <ProjTimeline projects={projects} today={today} openP={openP} span={span} />
    </>
  );
}

export type GanttSpan = keyof typeof SPANS;
export const SpanPick = ({ value, onChange }: { value: GanttSpan; onChange: (v: GanttSpan) => void }) => (
  <Segmented label="ช่วงเวลา" value={value} onChange={onChange} options={[{ v: '3', label: '3 เดือน' }, { v: '6', label: '6 เดือน' }, { v: '12', label: '12 เดือน' }]} />
);

/** On a row of a time line with nothing of it in the months shown (`spans`, its phases): where it stands, so that the row is not empty;
 *  with those months between two of its phases, when the next one starts. */
export function GanttOut({ of, v, spans, W, today }: { of: Pick<Project, 'status'>; v: { from: string; to: string }; spans: { from: string; to: string }[]; W: ReturnType<typeof ganttWindow>; today: string }) {
  if (spans.some((x) => W.has(x.from, x.to))) return null;
  const next = spans.map((x) => x.from).filter((d) => d >= W.to).sort()[0], going = of.status === 'going';
  return (
    <small className={'csx-g-out' + (next ? ' r' : going ? ' late' : '')}>
      {next > v.from && going ? `ช่วงถัดไปเริ่มในอีก ${fmtN(daysBetween(today, next))} วัน` : daysWords(of, v, today)}
    </small>
  );
}

/**
 * The projects on one time line (แผนงานรวม here, and Master Plan's, tabs/MasterPlan.tsx): a row a project, a bar a phase,
 * today's line, the deliverables. `group` names the rows' system above them, `after` adds rows of another system,
 * `empty` says why there is no project.
 */
export function ProjTimeline({ projects, today, openP, span, heading, group, after, empty = 'ไม่มีโครงการในช่วงนี้' }: {
  projects: Project[]; today: string; openP: (id: string) => void; span: GanttSpan; heading?: string; group?: string; after?: ReactNode; empty?: string;
}) {
  const [done, setDone] = useState(false);
  const W = ganttWindow(today, +span, SPANS[span]);
  const rows = projects
    .filter((p) => done || p.status !== 'done')
    .map((p) => ({ p, v: projectView(p, today) }))
    .sort((a, b) => a.v.from.localeCompare(b.v.from) || a.p.name.localeCompare(b.p.name, 'th'));
  const nDone = projects.filter((p) => p.status === 'done').length;
  const yy = (iso: string) => String(+iso.slice(0, 4) + 543).slice(-2);
  const title = heading || 'แผนงานรวม';
  return (
    <section className="card cs-card" aria-labelledby="csx-g-t">
      <div className="cs-sec">
        <h2 id="csx-g-t" className={heading ? undefined : 'sr-only'}>{title}</h2>
        <div className="csx-legend" aria-hidden="true">
          <span><i className="done" />ช่วงที่เสร็จแล้ว</span><span><i className="now" />ช่วงที่กำลังทำ</span><span><i className="todo" />ยังไม่เริ่ม</span><span><i className="late" />มีงานเลยกำหนด</span><span><i className="dl" />ส่งมอบ</span>
        </div>
        {nDone > 0 && (
          <label className="csx-check"><input type="checkbox" checked={done} onChange={(ev) => setDone(ev.target.checked)} /> แสดงโครงการที่เสร็จแล้ว ({fmtN(nDone)})</label>
        )}
      </div>
      <div className="csx-gwrap">
        <div className="csx-gantt" role="table" aria-label={`${title} ${TH_M[+W.months[0].slice(5, 7) - 1]} ถึง ${TH_M[+W.months[W.months.length - 1].slice(5, 7) - 1]}`}>
          <div className="csx-g-h" role="row">
            <span className="csx-g-name" role="columnheader">{group ? 'งาน' : 'โครงการ'}</span>
            <span className="csx-g-track" role="columnheader">
              {W.months.map((mo, i) => (
                <span key={mo} className="csx-g-m" style={{ left: `${W.at(mo) * 100}%` }}>
                  {TH_M[+mo.slice(5, 7) - 1]}{i === 0 || mo.slice(5, 7) === '01' ? ' ' + yy(mo) : ''}
                </span>
              ))}
            </span>
          </div>
          {group && <div className="csx-g-grp" role="row"><span role="rowheader">{group}</span></div>}
          {rows.map(({ p, v }) => (
            <div className="csx-g-row" role="row" key={p.id}>
              <span className="csx-g-name" role="rowheader">
                <button type="button" className="lnk csx-link" onClick={() => openP(p.id)}>{p.name}</button>
                <small>{ownerOf(p.owner).name} <Status kind={ST_KIND[p.status]} chip>{STATUS_TH[p.status]}</Status></small>
              </span>
              <span className="csx-g-track" role="cell" aria-label={`${isoTh(v.from)} ถึง ${isoTh(v.to)}`}>
                {W.months.map((mo) => <i key={mo} className="csx-g-grid" style={{ left: `${W.at(mo) * 100}%` }} aria-hidden="true" />)}
                {v.phases.map((ph) => {
                  const a = W.at(ph.from), b = W.at(addDays(ph.to, 1));
                  if (b <= 0 || a >= 1 || b - a <= 0) return null;
                  const lateHere = p.status !== 'hold' && p.phases[ph.no - 1].tasks.some((t) => taskState(t, today) === 'late'), st = phaseState(p, v, ph, today);
                  const cls = lateHere ? 'late' : st === 'done' ? 'done' : st === 'now' && p.status === 'going' ? 'now' : 'todo';
                  return (
                    <span key={ph.no} className={'csx-g-bar ' + cls} style={{ left: `${a * 100}%`, width: `max(6px, ${(b - a) * 100}%)` }} title={`${ph.no}. ${ph.short} ${dmTh(ph.from)} ถึง ${dmTh(ph.to)}`}>
                      {b - a > 0.09 && <em>{ph.no}. {ph.short}</em>}
                    </span>
                  );
                })}
                {p.phases.flatMap((ph) => ph.tasks).filter((t) => t.deliver && W.has(t.end)).map((t) => <i key={t.wbs} className={'csx-g-dl' + (t.pr >= 1 ? ' done' : '')} style={{ left: `${W.at(t.end) * 100}%` }} title={`${t.wbs} ${t.name} ${dmTh(t.end)}`} aria-hidden="true" />)}
                <GanttOut of={p} v={v} spans={v.phases} W={W} today={today} />
              </span>
            </div>
          ))}
          {!rows.length && <p className="cs-empty csx-g-empty">{empty}</p>}
          {after}
          <i className="csx-g-today" style={{ left: `calc(var(--g-name) + (100% - var(--g-name)) * ${W.at(today)})` }} aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- งานของฉัน

type MineF = 'all' | 'late' | 'week' | 'next';
/** A row leaves its list with the button that was pressed: the keyboard goes to the row that took its place, not to a button of it (a
 *  second Enter, or one held down, ticks nothing off). */
function toNextRow(btn?: HTMLElement) {
  const rows = () => [...document.querySelectorAll<HTMLElement>('.csx-mine')], at = rows().findIndex((r) => r.contains(btn ?? null));
  if (at < 0) return;
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) (rows()[at] ?? rows().at(-1))?.focus({ preventScroll: true });
  });
}

export function CsMine({ projects, today, openP }: { projects: Project[]; today: string; openP: (id: string) => void }) {
  const { engine: e, set } = useApp();
  const me = e.me();
  const owners = taskOwners(projects.filter((p) => p.status !== 'done')), first = () => (owners.includes(me) ? me : owners.find((k) => ownerOf(k).group === 'gcc') || owners[0] || '');
  const [pick, setWho] = useState(first), who = pick || first();
  // (whose tasks are shown stays among the names, also once their last one is done)
  const names = !who || owners.includes(who) ? owners : [...owners, who];
  const [f, setF] = useState<MineF>('all');
  // tasks ticked off here: they leave the list, so they stay under เพิ่งทำเสร็จ to be put back, as long as nobody has changed them since
  const [recent, setRecent] = useState<Ticked[]>([]);
  const edit = e.can('cs.edit'), back = edit ? stillTicked(recent, e.cprog) : [];
  const T = tasksOf(projects, who, today);
  const groups: [Exclude<MineF, 'all'>, string, TaskAt[]][] = [['late', 'เลยกำหนด', T.late], ['week', 'สัปดาห์นี้', T.week], ['next', 'ถัดไป', T.next]];
  const setPr = (x: TaskAt, v: number, btn?: HTMLElement) => {
    if (!edit) return;
    const prev = x.t.prSet ? x.t.pr : null; // (null: nobody had said)
    toNextRow(btn);
    if (!e.setTaskProgress(x.p.id, x.t.wbs, v)) return;
    if (v >= 1) {
      setRecent((r) => [{ x, prev, at: e.cprog[progKey(x.p.id, x.t.wbs)]?.at || '' }, ...r.filter((y) => y.x.p.id !== x.p.id || y.x.t.wbs !== x.t.wbs)].slice(0, 5));
      set((s) => ({ slToast: { text: `บันทึกว่าเสร็จแล้ว: ${x.t.wbs} ${x.t.name}`, ms: 4000, n: (s.slToast?.n || 0) + 1 } }));
    }
  };
  const undo = (y: Ticked, btn: HTMLElement) => {
    toNextRow(btn);
    if (stillTicked([y], e.cprog).length && e.setTask(y.x.p.id, y.x.t.wbs, { pr: y.prev })) setRecent((r) => r.filter((z) => z !== y));
  };
  return (
    <>
      <div className="cs-h">
        <div>
          <h1 id="page-title">งานของฉัน</h1>
          <p>งานที่ยังไม่เสร็จของ {ownerOf(who).name || 'คุณ'} ในทุกโครงการ{edit ? ' | กดวงกลมเมื่องานเสร็จ หรือเลือกความคืบหน้า' : ''}</p>
        </div>
        {names.length > 0 && (
          <label className="csx-who">
            <span>ดูงานของ</span>
            <select className="fld" value={who} onChange={(ev) => (setWho(ev.target.value), setRecent([]))}>
              {names.map((k) => <option key={k} value={k}>{ownerOf(k).name}{k === me ? ' (ฉัน)' : ''}</option>)}
            </select>
          </label>
        )}
      </div>
      {!edit && <p className="cs-note">บัญชีนี้ดูได้อย่างเดียว การบันทึกความคืบหน้าต้องมีสิทธิ์ แก้ไขงานที่ปรึกษา</p>}
      <Segmented
        label="แสดง"
        value={f}
        onChange={setF}
        options={[{ v: 'all', label: 'ทั้งหมด', n: T.late.length + T.week.length + T.next.length }, ...groups.map(([k, l, xs]) => ({ v: k, label: l, n: xs.length, od: k === 'late' && xs.length > 0 }))]}
      />
      {groups.filter(([k, , xs]) => (f === 'all' || f === k) && xs.length).map(([k, l, xs]) => (
        <section className="card cs-card" key={k} aria-label={l}>
          <h2 className={k === 'late' ? 'csx-late-h' : ''}>{l} <small>{fmtN(xs.length)} งาน</small></h2>
          {xs.map((x) => (
            <div className="csx-mine" key={x.p.id + x.t.wbs} tabIndex={-1}>
              <button type="button" className="csx-chk" disabled={!edit} onClick={(ev) => setPr(x, 1, ev.currentTarget)} aria-label={`ทำเครื่องหมายว่า ${x.t.wbs} ${x.t.name} เสร็จ | ${x.p.name}`} title={edit ? 'งานนี้เสร็จแล้ว' : undefined} />
              <button type="button" className="csx-tt csx-open" onClick={() => openP(x.p.id)}><b>{x.t.wbs} {x.t.name}</b><small>{x.p.name} | ช่วงที่ {x.ph.no} {x.ph.short}</small></button>
              <span className="csx-dates">{dmTh(x.t.start)}{x.t.start !== x.t.end ? ` ถึง ${dmTh(x.t.end)}` : ''}</span>
              <span className="csx-pr" role="group" aria-label={`ความคืบหน้า ${x.t.wbs} | ${x.p.name}`}>
                {PR_STEPS.filter((v) => v < 1).map((v) => (
                  <button key={v} type="button" disabled={!edit} aria-pressed={Math.round(x.t.pr * 100) === v * 100} onClick={() => setPr(x, v)}>{pct(v)}</button>
                ))}
              </span>
              <span className={'csx-due' + (k === 'late' ? ' late' : '')}>{x.p.status === 'hold' ? 'โครงการพักไว้' : dueWords(x.t.end, today)}</span>
            </div>
          ))}
        </section>
      ))}
      {!T.late.length && !T.week.length && !T.next.length && <p className="cs-empty">{who ? 'ไม่มีงานที่ยังไม่เสร็จ' : 'ยังไม่มีงานในโครงการ'}</p>}
      {back.length > 0 && (
        <section className="card cs-card" aria-label="เพิ่งทำเสร็จ">
          <h2>เพิ่งทำเสร็จ</h2>
          {back.map((y) => (
            <div className="csx-mine done" key={y.x.p.id + y.x.t.wbs} tabIndex={-1}>
              <span className="csx-chk on" aria-hidden="true" />
              <span className="csx-tt"><b>{y.x.t.wbs} {y.x.t.name}</b><small>{y.x.p.name}</small></span>
              <button type="button" className="lnk" aria-label={`เลิกทำ ${y.x.t.wbs} ${y.x.t.name} | ${y.x.p.name}`} onClick={(ev) => undo(y, ev.currentTarget)}>เลิกทำ</button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- แม่แบบแผนงาน

export function CsTpl() {
  const { engine: e } = useApp();
  useEngineVersion();
  const list = templateList();
  const [pick, setPick] = useState<TemplateId>('cfo');
  const [edit, setEdit] = useState<{ d: Draft; isNew: boolean } | null>(null);
  const [said, setSaid] = useState('');
  const id = list.some((x) => x.id === pick) ? pick : list[0].id;
  const rec = tplRec(id)!;
  const canEdit = e.can('cs.edit');
  const team = e.ctpl[id], builtin = isBuiltin(id);
  const plan = newPlan(id, '2027-01-04', 'cb');
  const ts = plan.flatMap((p) => p.tasks);
  const first = ts.map((t) => t.start).sort()[0];
  const last = ts.map((t) => t.end).sort().pop()!;
  const t = templateOf(id);
  const days = daysBetween(first, last) + 1;
  const used = e.can('cs.view') ? e.projects().filter((p) => p.tpl === id).length : 0;
  const choose = (x: TemplateId) => {
    setPick(x);
    setSaid('');
  };
  const done = (x: string | null, saved: boolean) => {
    setEdit(null);
    if (x) setPick(x);
    setSaid(saved ? 'บันทึกแม่แบบแล้ว โครงการใหม่จากนี้ใช้แผนนี้ ส่วนโครงการที่มีอยู่ยังใช้แผนเดิม' : '');
  };
  const copy = () => {
    const d = draftOf(rec);
    setEdit({ d: { ...d, id: blankDraft().id, code: '', title: `${rec.title} (สำเนา)` }, isNew: true });
  };
  const remove = () => {
    const q = builtin
      ? `คืนแม่แบบ ${rec.code} เป็นแผนตั้งต้นของระบบ? ที่ทีมแก้ไว้จะหายไป โครงการที่มีอยู่ยังใช้แผนเดิม`
      : `ลบแม่แบบ ${rec.code}? โครงการที่สร้างจากแม่แบบนี้ยังใช้แผนเดิม`;
    if (!window.confirm(q)) return;
    e.deleteTemplate(id);
    setSaid(builtin ? `คืนแม่แบบ ${rec.code} เป็นแผนตั้งต้นแล้ว` : `ลบแม่แบบ ${rec.code} แล้ว`);
    if (!builtin) setPick('cfo');
  };
  return (
    <>
      <div className="cs-h">
        <div>
          <h1 id="page-title">แม่แบบแผนงาน</h1>
          <p>แผนตั้งต้นของโครงการใหม่: เลือกแม่แบบตอนเพิ่มโครงการ แล้วระบบเลื่อนวันของทุกงานตามวันเริ่ม งานของ ที่ปรึกษาของโครงการ ไปเป็นของผู้รับผิดชอบที่เลือก</p>
        </div>
        {canEdit && !edit && (
          <button type="button" className="btn pri" onClick={() => setEdit({ d: blankDraft(), isNew: true })}><Icon name="plus" />สร้างแม่แบบใหม่</button>
        )}
      </div>
      <div className="csx-tpl">
        <div className="csx-tpl-list" role="radiogroup" aria-label="แม่แบบ">
          {list.map((x) => (
            <label key={x.id} className={'cn-card' + (x.id === id && !edit?.isNew ? ' on' : '')}>
              <input type="radio" name="csx-tpl" checked={x.id === id} disabled={!!edit} onChange={() => choose(x.id)} />
              <b>{x.code}{!isBuiltin(x.id) ? <em className="te-tag">ของทีม</em> : e.ctpl[x.id] ? <em className="te-tag">แก้แล้ว</em> : null}</b>
              <span>{fmtN(x.phases)} ช่วง | {fmtN(x.tasks)} งาน</span>
              <small>{x.title}</small>
            </label>
          ))}
        </div>
        {edit ? (
          <TplEditor key={edit.d.id + (edit.isNew ? 'n' : '')} start={edit.d} isNew={edit.isNew} onDone={done} />
        ) : (
          <section className="card cs-card" aria-labelledby="csx-tpl-t">
            <div className="te-view-h">
              <div>
                <h2 id="csx-tpl-t">{t.title}</h2>
                <p className="cs-note">
                  {fmtN(t.phases)} ช่วง {fmtN(t.tasks)} งาน | ระยะรวม {fmtN(days)} วัน (ประมาณ {fmtN(Math.max(1, Math.round(days / 30)))} เดือน)
                  {used > 0 && <> | ใช้กับ {fmtN(used)} โครงการ</>}
                  {team && <> | แก้ล่าสุด {dmTh(team.at.slice(0, 10))}{team.by && ` โดย ${team.by}`}</>}
                </p>
              </div>
              {canEdit && (
                <span className="te-tools">
                  <button type="button" className="btn" onClick={() => setEdit({ d: draftOf(rec), isNew: false })}>แก้ไขแม่แบบ</button>
                  <button type="button" className="btn" onClick={copy}><Icon name="copy" />ทำสำเนาเป็นแม่แบบใหม่</button>
                  {team && <button type="button" className="quiet" onClick={remove}>{builtin ? 'คืนค่าแผนตั้งต้น' : 'ลบแม่แบบ'}</button>}
                </span>
              )}
            </div>
            {said && <p className="te-said" role="status"><Icon name="check" />{said}</p>}
            <div className="csx-tt-tbl" role="table" aria-label={`งานในแม่แบบ ${t.code}`}>
              <div className="csx-tt-r csx-tt-th" role="row"><span role="columnheader">WBS</span><span role="columnheader">งาน</span><span role="columnheader">ผู้รับผิดชอบ</span><span role="columnheader">เริ่ม</span><span role="columnheader">ระยะ</span></div>
              {plan.map((ph) => (
                <div key={ph.no} role="rowgroup">
                  <div className="csx-tt-ph" role="row"><span role="cell">{ph.no}. {ph.name}</span></div>
                  {ph.tasks.map((x) => (
                    <div className="csx-tt-r" role="row" key={x.wbs}>
                      <span role="cell">{x.wbs}</span>
                      <span role="cell">{x.name}{x.deliver && <em className="csx-dl">ส่งมอบ</em>}</span>
                      <span role="cell"><Own k={x.owner} tpl /></span>
                      <span role="cell">วันที่ {fmtN(daysBetween(first, x.start) + 1)}</span>
                      <span role="cell">{fmtN(daysBetween(x.start, x.end) + 1)} วัน</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            {!canEdit && <p className="cs-note">แก้ไขหรือสร้างแม่แบบได้เฉพาะบัญชีที่มีสิทธิ์ แก้ไขงานที่ปรึกษา</p>}
          </section>
        )}
      </div>
    </>
  );
}
