import { useEffect, useMemo, useRef, useState } from 'react';
import { scrollTop, useApp, useEngineVersion } from '../state';
import { Bits, SubBits } from '../components/Bits';
import { Icon } from '../components/icons';
import { NewProject, wonWaiting } from '../components/ConsultNew';
import { ProjCards, ProjHead, ProjHero } from '../components/ProjTop';
import { ProjPlan } from '../components/ProjPlan';
import { TeamPicker } from '../components/ConsultTeam';
import { CsDash, CsGantt, CsMine, CsTpl } from './ConsultPages';
import { CsBill } from '../components/ConsultMoney';
import { projMoney } from '../lib/money';
import { dealMoney } from '../lib/sales';
import { ownersShort } from '../lib/owners';
import { savedOf, shown as savedWords } from '../lib/sep';
import { DateField, Segmented, Status, type StatusKind } from '../components/ui';
import { ProgressLine } from '../components/ProgressLine';
import { addDays, daysBetween, dmTh, dtTh, fmtN, isoTh, todayISO } from '../lib/format';
import { changesOf, clearDays, doneOf, formBad, formOf, movedBy, putEnd, putFigure, putStart, tasksAfter, type TaskForm } from '../lib/taskForm';
import {
  LEVELS, PRIORITIES, PROJ_CLIENT_MAX, PROJ_NAME_MAX, STATUS_TH, closedOn, dueWords, newHands, percent, planPct, teamPeople, teamRoles, templateList, tidyTeam, ownerOf, projectView, taskState, templateOf, weekLoad,
  type Project, type ProjRec, type ProjStatus, type Task, type Team,
} from '../lib/consult';

const ST_KIND: Record<ProjStatus, StatusKind> = { going: 'doing', open: 'todo', hold: 'wait', done: 'done' };
type StF = 'all' | ProjStatus;
const pctW = (x: number) => `${percent(x)}%`;
const shortDate = (iso: string, today: string) => dmTh(iso) + (iso.slice(0, 4) === today.slice(0, 4) ? '' : ' ' + String(+iso.slice(0, 4) + 543).slice(-2));

/**
 * งานที่ปรึกษา, a system of its own (lib/systems.ts; owner's pick B, Dec 2569): its menu (components/Sidebar CS_NAV) opens
 * ภาพรวม, โครงการ (a project with its plan, แผนโครงการ, and one card of its money), แผนงานรวม, งานของฉัน, วางบิลและค่าใช้จ่าย (the
 * money of all of them, owner: "ตัวเลขเงินไม่ต้องอยู่ในทุกหน้า จัดกลุ่มไว้ที่เดียว") and แม่แบบแผนงาน; money for the accounts that see amounts.
 * Where the systems are on (lib/uat.ts SYSTEMS_ON). The team's projects (cproj/, engine.projects; their tasks' progress, cprog) for the accounts with
 * ดูงานที่ปรึกษา (cs.view), added (เพิ่มโครงการ, owner's pick B) and updated with แก้ไขงานที่ปรึกษา (cs.edit). With none
 * yet, every page but แม่แบบแผนงาน is one quiet card that starts the first (CsEmpty; no made-up projects any more).
 */
export function Consult() {
  const { engine: e, ui, set } = useApp();
  const ver = useEngineVersion();
  const today = todayISO();
  const canView = e.can('cs.view'), canEdit = e.can('cs.edit');
  const recs = canView ? e.projects() : [];
  const real = recs.length > 0;
  const projects = useMemo(() => recs.map((r) => e.projectOf(r)), [ver, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const money = e.can('view.money');
  const page = ui.csPage;
  const open = page === 'list' && ui.csProj ? projects.find((p) => p.id === ui.csProj) || null : null;
  const openP = (id: string | null) => {
    set({ csPage: 'list', csProj: id });
    scrollTop();
  };
  const del = (id: string) => {
    const p = e.cproj[id];
    if (!p || !window.confirm(`ลบโครงการ “${savedWords(p.name)}” และแผนงานทั้งหมด? ลบแล้วกู้คืนไม่ได้`)) return;
    e.deleteProject(id);
    set((s) => ({ csProj: null, slToast: { text: `ลบโครงการ ${savedWords(p.name)} แล้ว`, ms: 4000, n: (s.slToast?.n || 0) + 1 } }));
  };

  if (!canView) {
    // the module's own capability: an admin of a team script that does not know it yet is told what to do
    const oldScript = e.can('set.users');
    return (
      <section className="card cs-card cs-lock">
        <span className="cs-mark" aria-hidden="true"><Icon name="lock" /></span>
        <h1 id="page-title">งานที่ปรึกษา</h1>
        <p>
          {oldScript
            ? 'สคริปต์ของทีมยังไม่รู้จักสิทธิ์ ดูงานที่ปรึกษา: อัปเดต Code.gs แล้ว Deploy เวอร์ชันใหม่ ตามหัวข้อ อัปเดตสคริปต์: งานที่ปรึกษา ในคู่มือตั้งค่าสคริปต์ทีม'
            : 'หน้านี้เปิดได้เฉพาะบัญชีที่มีสิทธิ์ ดูงานที่ปรึกษา ขอสิทธิ์นี้ได้จากผู้ดูแลระบบ'}
        </p>
      </section>
    );
  }

  const add = canEdit ? () => set({ csAdd: '' }) : undefined;
  return (
    <div className="cs">
      {!real && page !== 'tpl' && <CsEmpty onAdd={add} />}
      {real && page === 'dash' && <CsDash projects={projects} today={today} openP={openP} onAdd={add} />}
      {real && page === 'list' &&
        (open ? (
          <ProjectPage key={open.id} p={open} rec={e.cproj[open.id]} today={today} back={() => openP(null)} onDelete={() => del(open.id)} />
        ) : (
          <ProjectList projects={projects} today={today} openP={openP} toMoney={money ? () => set({ csPage: 'bill' }) : undefined} onAdd={add} />
        ))}
      {real && page === 'gantt' && <CsGantt projects={projects} today={today} openP={openP} />}
      {real && page === 'mine' && <CsMine projects={projects} today={today} openP={openP} />}
      {real && page === 'bill' && (money ? <CsBill recs={recs} projects={projects} today={today} openP={openP} /> : <MoneyLock />)}
      {page === 'tpl' && <CsTpl />}
      {ui.csAdd != null && <NewProject deal={ui.csAdd} onClose={() => set({ csAdd: null })} onMade={(id) => (set({ csAdd: null }), openP(id))} />}
    </div>
  );
}

/** 3A: every project of the year, its phase, progress and next task; the team's week; the templates. */
function ProjectList({ projects, today, openP, toMoney, onAdd }: { projects: Project[]; today: string; openP: (id: string) => void; toMoney?: () => void; onAdd?: () => void }) {
  const [st, setSt] = useState<StF>('all');
  const [q, setQ] = useState('');
  const views = new Map(projects.map((p) => [p.id, projectView(p, today)]));
  const n = (k: ProjStatus) => projects.filter((p) => p.status === k).length;
  const going = projects.filter((p) => p.status === 'going');
  const lateTasks = going.reduce((s, p) => s + views.get(p.id)!.late.length, 0);
  const lateProjects = going.filter((p) => views.get(p.id)!.late.length).length;
  const qq = q.trim().toLowerCase();
  const shown = projects.filter((p) => (st === 'all' || p.status === st) && (!qq || [p.name, p.client, ownerOf(p.owner).name].some((s) => s.toLowerCase().includes(qq))));
  const load = weekLoad(projects, today);
  const loadMax = Math.max(1, ...load.map((x) => x.n));
  const year = +today.slice(0, 4) + 543;

  return (
    <>
      <div className="cs-h">
        <div>
          <h1 id="page-title">โครงการที่ปรึกษา ปี {year}</h1>
          <p>แต่ละโครงการใช้แผนจากแม่แบบ CFO หรือ CF-Event กดชื่อโครงการเพื่อดูแผนโครงการ{toMoney && <> | ยอดเงินอยู่ที่ <button type="button" className="lnk" onClick={toMoney}>วางบิลและค่าใช้จ่าย</button></>}</p>
        </div>
        <input className="fld cs-q" type="search" value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="ค้นหาโครงการ ลูกค้า หรือผู้รับผิดชอบ" aria-label="ค้นหาโครงการ" />
        {onAdd && <button type="button" className="btn pri" onClick={onAdd}>เพิ่มโครงการ</button>}
      </div>

      <section className="cs-kpis" aria-label="ภาพรวมโครงการ">
        <div className="cs-kpi hero"><span>กำลังทำ</span><b>{fmtN(n('going'))}</b><small>โครงการ</small></div>
        <div className="cs-kpi"><span>ยังไม่เริ่มและพักไว้</span><b>{fmtN(n('open') + n('hold'))}</b><small>โครงการ</small></div>
        <div className={'cs-kpi' + (lateTasks ? ' late' : '')}><span>งานเลยกำหนด</span><b>{fmtN(lateTasks)}</b><small>{lateTasks ? `งาน ใน ${fmtN(lateProjects)} โครงการ` : 'งาน'}</small></div>
      </section>

      <div className="cs-grid">
        <section className="card cs-card" aria-labelledby="cs-all-t">
          <div className="cs-sec">
            <h2 id="cs-all-t">โครงการทั้งหมด</h2>
            <Segmented
              label="สถานะโครงการ"
              value={st}
              onChange={setSt}
              options={[{ v: 'all', label: 'ทั้งหมด', n: projects.length }, ...(['going', 'open', 'hold', 'done'] as ProjStatus[]).map((k) => ({ v: k, label: STATUS_TH[k], n: n(k) }))]}
            />
          </div>
          <div className="cs-tbl" role="table" aria-label="โครงการ">
            <div className="cs-tr cs-th" role="row">
              <span role="columnheader">โครงการ</span><span role="columnheader">ผู้รับผิดชอบ</span><span role="columnheader">สถานะ</span>
              <span role="columnheader">ช่วงงาน</span><span role="columnheader">ความคืบหน้า</span><span role="columnheader">งานถัดไป</span>
            </div>
            {shown.map((p) => {
              const v = views.get(p.id)!, code = templateOf(p.tpl).code, n = v.phases.length;
              const nx = p.status === 'done' ? null : v.next[0];
              const late = !!nx && taskState(nx, today, p.status === 'hold') === 'late';
              const shut = p.status === 'done' ? closedOn(p) : null, closed = shut && `${shut.real ? 'ปิดเมื่อ' : 'แผนสิ้นสุด'} ${isoTh(shut.day)}`;
              return (
                <div className="cs-tr one" role="row" key={p.id}>
                  <span role="cell" className="cs-name">
                    <button type="button" className="lnk" onClick={() => openP(p.id)} title={`${p.name} | ${code} ${n} ช่วง`}>{p.name}</button>
                    <small>{code} | {n} ช่วง</small>
                  </span>
                  <span role="cell" className="cs-who" title={ownerOf(p.owner).name}>{ownerOf(p.owner).name}</span>
                  <span role="cell"><Status kind={ST_KIND[p.status]} chip>{STATUS_TH[p.status]}</Status></span>
                  <span role="cell" className="cs-ph" title={v.phaseNow > n ? 'เสร็จครบทุกช่วง' : `ช่วงที่ ${v.phaseNow} จาก ${n}`}>
                    <small>{v.phaseNow > n ? 'ครบทุกช่วง' : <><span className="cs-ph-w">ช่วงที่ </span>{v.phaseNow} จาก {n}</>}</small>
                  </span>
                  <span role="cell" className="cs-pr">
                    <small>{pctW(v.progress)}</small>
                    <ProgressLine p={v.progress} />
                  </span>
                  <span role="cell" className="cs-nx" title={closed ? `เสร็จทุกงาน | ${closed}` : nx ? `${nx.wbs} ${nx.name} | ${p.status === 'hold' ? p.holdNote : p.status === 'open' ? `เริ่ม ${shortDate(v.from, today)}` : `${dueWords(nx.end, today)} (${shortDate(nx.end, today)})`}` : undefined}>
                    {late && <span className="st urgent em">{dueWords(nx!.end, today)}</span>}
                    {closed ? (
                      <><b>เสร็จทุกงาน</b><small>{closed}</small></>
                    ) : nx ? (
                      <><b>{nx.wbs} {nx.name}</b><small className={late ? 'late' : ''}>{p.status === 'hold' ? p.holdNote : p.status === 'open' ? `เริ่ม ${shortDate(v.from, today)}` : `${dueWords(nx.end, today)} (${shortDate(nx.end, today)})`}</small></>
                    ) : null}
                  </span>
                </div>
              );
            })}
            {!shown.length && <p className="cs-empty">ไม่พบโครงการที่ตรงกับที่เลือก</p>}
          </div>
        </section>

        <aside className="cs-side">
          <section className="card cs-card" aria-labelledby="cs-load-t">
            <h2 id="cs-load-t">งานของทีมสัปดาห์นี้</h2>
            <p className="cs-note">งานที่ยังไม่เสร็จในสัปดาห์นี้ (จันทร์ถึงอาทิตย์) ของโครงการที่กำลังทำ</p>
            {load.length ? load.map((x) => (
              <div className="cs-load" key={x.owner}>
                <span>{x.name}</span><b>{fmtN(x.n)} งาน</b>
                <span className="cs-meter" aria-hidden="true"><i style={{ width: `${(x.n / loadMax) * 100}%` }} /></span>
              </div>
            )) : <p className="cs-empty">สัปดาห์นี้ไม่มีงานของทีม</p>}
          </section>
          <section className="card cs-card" aria-labelledby="cs-tpl-t">
            <h2 id="cs-tpl-t">แม่แบบแผนงาน</h2>
            {templateList().map((t) => (
              <div className="cs-tpl" key={t.id}>
                <b>{t.title}</b>
                <small><SubBits w={[`${t.phases} ช่วง ${t.tasks} งาน`, t.flow]} /></small>
              </div>
            ))}
          </section>
        </aside>
      </div>
    </>
  );
}

/** 3B: one project on one page (owner, 29 Dec 2569: "ปรับใหม่ ไม่สวยเลยครับ"): its head, how far it has come, what is next, its
 *  documents and its money, and its plan as a timeline (components/ProjTop, components/ProjPlan; proj.css). */
function ProjectPage({ p, rec, today, back, onDelete }: { p: Project; rec: ProjRec; today: string; back: () => void; onDelete: () => void }) {
  const { engine: e } = useApp();
  const edit = e.can('cs.edit'), hold = rec.status === 'hold';
  const [ed, setEd] = useState<string | null>(null); // the task being changed (its wbs)
  const [pe, setPe] = useState(false); // แก้ไขโครงการ open
  // the form opens from its top, clear of the bar a phone keeps there (it can be taller than the screen); closed, the keyboard is on its button again
  const form = useRef<HTMLElement>(null), btn = useRef<HTMLButtonElement>(null), was = useRef(false);
  useEffect(() => {
    const f = form.current;
    if (pe && f) {
      if (f.getBoundingClientRect().top < parseFloat(getComputedStyle(f).scrollMarginTop)) f.scrollIntoView({ block: 'start' });
      f.focus({ preventScroll: true });
    } else if (was.current) btn.current?.focus({ preventScroll: true });
    was.current = pe;
  }, [pe]);
  const v = projectView(p, today);
  return (
    <div className="pj">
      <button type="button" className="lnk cs-back" onClick={back}>กลับไปรายการโครงการ</button>
      {/* แก้ไขโครงการ (owner, Dec 8 2569: "แก้ไขข้อมูลโครงการยังไง"): one button, everything about the project changed in place */}
      {edit && pe ? (
        <section className="pj-card pj-ed" aria-label="แก้ไขโครงการ" ref={form} tabIndex={-1}><ProjectEditor p={p} rec={rec} today={today} onClose={() => setPe(false)} onDelete={onDelete} /></section>
      ) : (
        <ProjHead p={p} rec={rec} acts={edit && (
          <>
            {p.status !== 'done' && <button type="button" className="btn" title={hold ? undefined : 'งานของโครงการที่พักไว้ไม่นับว่าเลยกำหนด'} onClick={() => e.updateProject(rec.id, { status: hold ? 'open' : 'hold' })}>{hold ? 'ทำงานต่อ' : 'พักโครงการ'}</button>}
            <button type="button" className="btn" ref={btn} onClick={() => setPe(true)}>แก้ไขโครงการ</button>
          </>
        )} />
      )}
      <ProjHero p={p} v={v} today={today} />
      <ProjCards p={p} rec={rec} v={v} x={e.can('view.money') ? projMoney(e.sales, rec, today) : null} today={today} />
      <ProjPlan p={p} v={v} today={today} open={edit ? ed : null} onOpen={edit ? setEd : undefined} editor={(t) => <TaskEditor pid={rec.id} p={p} t={t} onClose={() => setEd(null)} />} />
    </div>
  );
}

/** Who may be put on a task of this project: its team as set when it was made (owner, Dec 2569: "อ้างอิงจากการสร้างตั้งแต่
 *  เริ่มโครงการ ว่าในแต่ละโครงการมีใครบ้าง"), the roles still unnamed, then the client, the verifier and TGO. */
function projectPeople(p: Project, also: string[] = []): string[] {
  const open = teamRoles(p.phases).filter((k) => !p.team?.[k]?.length); // roles no one is in yet
  return [...new Set([...also, p.owner, ...teamPeople(p.team), ...open, 'org', 'ver', 'tgo'].filter(Boolean))];
}
const daysTh = (s: string, e: string) => `${fmtN(daysBetween(s, e) + 1)} วัน`;

/**
 * A task changed on the plan (owner, Dec 2569): its plan days, its actual days (แผนคู่จริง), who does it from the project
 * team, and how much of it is done (0 to 100): none until someone says, with what its plan expects by today beside it.
 * Moved later or sooner, the tasks after it can move with it. How its fields go together, and what of it is sent: lib/taskForm.
 */
export function TaskEditor({ pid, p, t, onClose }: { pid: string; p: Project; t: Task; onClose: () => void }) {
  const { engine: e } = useApp();
  const today = todayISO();
  const [was] = useState(() => formOf(t)); // (as it was opened: a teammate's change may come in under it)
  const [f, setF] = useState(was);
  const [shift, setShift] = useState(true);
  const [no, setNo] = useState(false);
  const pr = doneOf(f), plan = percent(planPct(f, today)), delta = movedBy(was, f), later = tasksAfter(p, t.wbs, was);
  const bad = formBad(f, today) || (no ? 'บันทึกไม่ได้ มีคนแก้วันของงานนี้ไปแล้ว ปิดแล้วเปิดใหม่อีกครั้ง' : '');
  const people = projectPeople(p, [f.owner]);
  const put = (x: TaskForm) => { setNo(false); setF(x); };
  const figure = (x: string) => put(putFigure(f, was, x === '' ? null : +x, today));
  const save = () => (e.setTasks(pid, changesOf(t.wbs, was, f, shift ? later : [])) ? onClose() : setNo(true));
  return (
    <div className="cs-ted cs-tq" role="group" aria-label={`แก้งาน ${t.wbs} ${t.name}`}>
      {/* minimal (owner: "ใหญ่รกไปหมด"): no title, the open row above is the task; small fields, each name on its left */}
      <div className="cs-tq-g">
        <span className="cs-tq-l">แผน</span>
        <span className="cs-tq-c">
          <DateField value={f.start} onChange={(v) => v && put({ ...f, start: v, end: v > f.end ? v : f.end })} label={`วันเริ่มตามแผน ${t.wbs}`} />
          <i className="cs-tq-to" aria-hidden="true">–</i>
          <DateField value={f.end} onChange={(v) => v && put({ ...f, end: v })} label={`วันเสร็จตามแผน ${t.wbs}`} />
          <small className="cs-tq-n">{daysTh(f.start, f.end)}</small>
        </span>

        <span className="cs-tq-l">จริง</span>
        <span className="cs-tq-c">
          <DateField value={f.aStart} onChange={(v) => put(putStart(f, v))} max={today} label={`วันเริ่มจริง ${t.wbs}`} placeholder="ยังไม่เริ่ม" />
          <i className="cs-tq-to" aria-hidden="true">–</i>
          <DateField value={f.aEnd} onChange={(v) => put(putEnd(f, v))} max={today} label={`วันเสร็จจริง ${t.wbs}`} placeholder="ยังไม่เสร็จ" />
          {(f.aStart || f.aEnd) && <button type="button" className="lnk cs-ted-clr" aria-label="ล้างวันจริง" onClick={() => put(clearDays(f))}>ล้าง</button>}
        </span>

        <span className="cs-tq-l" id={`own-${t.wbs}`}>ผู้รับผิดชอบ</span>
        <span className="cs-tq-c">
          <select className="fld cs-tq-w" value={f.owner} onChange={(ev) => put({ ...f, owner: ev.target.value })} aria-labelledby={`own-${t.wbs}`} title="คนในทีมโครงการ">
            {people.map((k) => <option key={k} value={k}>{ownerOf(k).name}</option>)}
          </select>
        </span>

        <span className="cs-tq-l">ความคืบหน้า</span>
        <span className="cs-tq-c">
          <span className="cs-ted-sl">
            {/* (by fives, but from a figure between them by ones: it stands on that figure, and says so) */}
            <input type="range" min={0} max={100} step={pr % 5 ? 1 : 5} value={pr} onChange={(ev) => figure(ev.target.value)} aria-label={`ความคืบหน้า ${t.wbs}`} />
            <input className="fld cs-ted-n" type="number" inputMode="numeric" min={0} max={100} value={f.put == null && !f.aEnd ? '' : pr} placeholder="0" onChange={(ev) => figure(ev.target.value)} aria-label={`ความคืบหน้า ${t.wbs} เป็นตัวเลข`} />
            <span>%</span>
            <small className="cs-tq-n"><Bits>{`แผนถึงวันนี้ ${plan}%`}{pr > 0 && pr < plan && <span className="cs-ted-behind">ช้ากว่าแผน {plan - pr}%</span>}{pr > plan && `เร็วกว่าแผน ${pr - plan}%`}</Bits></small>
          </span>
        </span>
      </div>
      {delta !== 0 && later.length > 0 && (
        <label className="cs-ted-shift">
          <input type="checkbox" checked={shift} onChange={(ev) => setShift(ev.target.checked)} />
          เลื่อนงานที่ตามมาอีก {fmtN(later.length)} งาน {delta > 0 ? 'ช้าลง' : 'เร็วขึ้น'} {fmtN(Math.abs(delta))} วันด้วย
        </label>
      )}
      {bad && <small className="cs-ted-bad" role="alert">{bad}</small>}
      <div className="cs-ted-ft">
        <small>
          {t.deliver && 'มีเอกสารส่งมอบ | '}
          {t.upd?.by ? `บันทึกล่าสุดโดย ${t.upd.by}${t.upd.at ? ' | ' + dtTh(t.upd.at) : ''}` : 'ยังไม่มีใครแก้งานนี้'}
        </small>
        <span className="cs-ted-btns">
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn xs pri" disabled={!!formBad(f, today)} onClick={save}>บันทึก</button>
        </span>
      </div>
    </div>
  );
}

/**
 * แก้ไขโครงการ (owner, Dec 8 2569: "แก้ไขข้อมูลโครงการยังไง"): the project's name, client, ความสำคัญ, ความซับซ้อน, start
 * (the whole plan moves with it; actual days stay), value (for the accounts that see amounts), its consultant and ทีมโครงการ
 * (Dec 2569: role first, then its people, TeamPicker). Changed here, a role's unfinished tasks follow its new lead and its
 * finished tasks keep the one who did them; plans made before the team move their consultant's unfinished tasks too.
 */
function ProjectEditor({ p, rec, today, onClose, onDelete }: { p: Project; rec: ProjRec; today: string; onClose: () => void; onDelete: () => void }) {
  const { engine: e } = useApp();
  const pid = rec.id;
  const roles = teamRoles(p.phases);
  const money = e.can('view.money');
  const [was] = useState(() => ({ name: savedWords(rec.name), client: rec.client, priority: rec.priority || '', level: rec.level || '', start: rec.start, budget: rec.budget ? String(rec.budget) : '', owner: p.owner, team: { ...p.team } as Team }));
  const [name, setName] = useState(was.name);
  const [client, setClient] = useState(was.client);
  const [priority, setPriority] = useState(was.priority);
  const [level, setLevel] = useState(was.level);
  const [start, setStart] = useState(was.start);
  const [budget, setBudget] = useState(was.budget);
  const [owner, setOwner] = useState(was.owner);
  const [team, setTeam] = useState<Team>(was.team);
  const names = [...new Set([...e.staff, e.me(), p.owner, ...teamPeople(p.team)].filter(Boolean))];
  const all = p.phases.flatMap((ph) => ph.tasks);
  const shift = start === was.start ? 0 : daysBetween(rec.start, start);
  const end = addDays(projectView(p, today).to, shift);
  const ok = !!name.trim() && !!client.trim();
  const save = () => {
    // what was changed here, and nothing else: a teammate may have changed the rest since it was opened
    const other = JSON.stringify(tidyTeam(team)) !== JSON.stringify(tidyTeam(was.team)), patch: Parameters<typeof e.updateProject>[1] = {
      ...(name !== was.name && { name: savedOf(name, rec.name) }), ...(client !== was.client && { client }), ...(priority !== was.priority && { priority }), ...(level !== was.level && { level }),
      ...(start !== was.start && { start }), ...(money && budget !== was.budget && { budget: Number(budget) || 0 }), ...(owner !== was.owner && { owner }), ...(other && { team }),
    };
    // (its tasks after it: they go by who the project has now)
    const hands = newHands(p, patch.owner ?? p.owner, patch.team ?? p.team ?? {});
    if (e.updateProject(pid, patch) && e.setTasks(pid, hands)) onClose();
  };
  const opts = (xs: string[]) => [{ v: '', label: 'ไม่ระบุ' }, ...xs.map((x) => ({ v: x, label: x }))];
  return (
    <div className="cs-pe" role="group" aria-label="แก้ไขโครงการ">
      <input className="fld cs-pe-name" value={name} maxLength={PROJ_NAME_MAX} onChange={(ev) => setName(ev.target.value)} aria-label="ชื่อโครงการ" placeholder="ชื่อโครงการ" />
      <div className="cs-pe-g">
        <label className="cs-tq-l" htmlFor="pe-client">ลูกค้า</label>
        <input id="pe-client" className="fld" value={client} maxLength={PROJ_CLIENT_MAX} onChange={(ev) => setClient(ev.target.value)} placeholder="ชื่อบริษัทหรือหน่วยงาน" />
        <label className="cs-tq-l" htmlFor="pe-owner">ผู้รับผิดชอบโครงการ</label>
        <select id="pe-owner" className="fld" value={owner} onChange={(ev) => setOwner(ev.target.value)}>
          {names.map((k) => <option key={k} value={k}>{ownerOf(k).name}</option>)}
        </select>

        <span className="cs-tq-l">ความสำคัญ</span>
        <Segmented label="ความสำคัญ" value={priority} onChange={setPriority} options={opts(PRIORITIES)} />
        <span className="cs-tq-l">ความซับซ้อน</span>
        <Segmented label="ความซับซ้อน" value={level} onChange={setLevel} options={opts(LEVELS)} />

        <span className="cs-tq-l">วันเริ่มโครงการ</span>
        <span className="cs-tq-c">
          <DateField value={start} onChange={(v) => v && setStart(v)} label="วันเริ่มโครงการ" />
          <small className="cs-tq-n">ถึง {isoTh(end)}{shift ? ` | เลื่อนทั้งแผน${shift > 0 ? 'ช้าลง' : 'เร็วขึ้น'} ${fmtN(Math.abs(shift))} วัน` : ''}</small>
        </span>
        {money && (
          <>
            <label className="cs-tq-l" htmlFor="pe-budget">มูลค่างาน</label>
            <span className="cs-tq-c">
              <input id="pe-budget" className="fld cs-pe-num" inputMode="numeric" value={budget} onChange={(ev) => setBudget(ev.target.value.replace(/[^\d]/g, '').slice(0, 12))} placeholder="0" />
              <small className="cs-pe-u">บาท</small>
            </span>
          </>
        )}
      </div>
      {roles.length > 0 && (
        <div className="cs-pe-team">
          <span className="cs-tq-l">ทีมโครงการ</span>
          <TeamPicker value={team} onChange={setTeam} roles={roles} names={names} tasks={(k) => all.filter((t) => t.role === k).length} />
          <small className="cs-who-note">งานที่ยังไม่เสร็จเป็นของคนหลักของตำแหน่ง งานที่เสร็จแล้วยังเป็นชื่อเดิม | แก้ทีละงานได้ด้วยการกดชื่องาน</small>
        </div>
      )}
      <div className="cs-ted-ft">
        <button type="button" className="lnk cs-del" onClick={onDelete}>ลบโครงการ</button>
        {shift !== 0 && <small>วันเริ่มใหม่เลื่อนวันตามแผนของทุกงาน วันจริงที่ใส่ไว้ไม่เปลี่ยน</small>}
        <span className="cs-ted-btns">
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn xs pri" disabled={!ok} onClick={save}>บันทึก</button>
        </span>
      </div>
    </div>
  );
}

/**
 * No project yet (owner, Dec 2569: "ถ้าไม่มีโครงการจริงๆ ไม่ต้องเอามาแสดง ลบออกเลย"): no made-up projects, one quiet card on
 * every page but แม่แบบแผนงาน: how to start, and the jobs won in the Sales Tracker that wait to become one.
 */
function CsEmpty({ onAdd }: { onAdd?: () => void }) {
  const { engine: e, set } = useApp();
  const won = wonWaiting(e);
  const money = e.can('view.money');
  return (
    <section className="card cs-card cs-lock cs-none" aria-labelledby="page-title">
      <span className="cs-mark" aria-hidden="true"><Icon name="briefcase" /></span>
      <h1 id="page-title">ยังไม่มีโครงการ</h1>
      <p>{onAdd ? 'เพิ่มโครงการแรกจากงานที่ได้ใน Sales Tracker หรือกรอกเอง' : 'เมื่อทีมเพิ่มโครงการ จะแสดงที่หน้านี้ การเพิ่มโครงการต้องมีสิทธิ์ แก้ไขงานที่ปรึกษา'}</p>
      {onAdd && <button type="button" className="btn pri" onClick={onAdd}>เพิ่มโครงการ</button>}
      {won.length > 0 && (
        <div className="cs-none-won" aria-labelledby="cs-none-won">
          <h2 id="cs-none-won">รอเริ่มโครงการ <small>งานที่ได้ (YES) ใน Sales Tracker</small></h2>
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
        </div>
      )}
    </section>
  );
}

/** วางบิลและค่าใช้จ่าย for an account that sees no amounts (the others get CsBill, components/ConsultMoney.tsx). */
function MoneyLock() {
  return (
    <section className="card cs-card cs-lock">
      <span className="cs-mark" aria-hidden="true"><Icon name="lock" /></span>
      <h1 id="page-title">วางบิล</h1>
      <p>หน้านี้รวมยอดเงินของงานที่ปรึกษาทั้งหมด เปิดได้เฉพาะบัญชีที่มีสิทธิ์ดูยอดเงิน เช่น ผู้บริหารและบัญชี</p>
    </section>
  );
}
