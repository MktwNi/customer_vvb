import { useMemo, useState, type ReactNode } from 'react';
import { scrollTop, useApp, useEngineVersion } from '../state';
import { Icon } from '../components/icons';
import { NewProject } from '../components/ConsultNew';
import { Ava, TeamPicker } from '../components/ConsultTeam';
import { CsDash, CsGantt, CsMine, CsTpl } from './ConsultPages';
import { CsBill, LinkDeal, ProjMoneyBlock } from '../components/ConsultMoney';
import { projMoney } from '../lib/money';
import { DateField, Segmented, Status, type StatusKind } from '../components/ui';
import { TH_M, addDays, daysBetween, dmTh, dtTh, fmtN, isoTh, todayISO } from '../lib/format';
import {
  LEVELS, PRIORITIES, PROJ_CLIENT_MAX, PROJ_NAME_MAX, STATUS_TH, TEAM_ROLES, actualSpan, dueWords, handOver, planPct, roleOwner, teamPeople, teamRoles, templateList, moneyTotals, ownerOf, projectView, sampleBills, sampleProjects, taskState, templateOf, weekLoad,
  type OwnerGroup, type Project, type ProjRec, type ProjStatus, type Task, type TaskChange, type Team,
} from '../lib/consult';

const ST_KIND: Record<ProjStatus, StatusKind> = { going: 'doing', open: 'todo', hold: 'wait', done: 'done' };
type StF = 'all' | ProjStatus;
type GroupF = 'all' | 'gcc' | 'client' | 'ext';
const inGroup = (g: OwnerGroup, f: GroupF) => f === 'all' || (f === 'ext' ? g === 'ext' || g === 'tgo' : g === f);
const pctW = (x: number) => `${Math.round(x * 100)}%`;
const shortDate = (iso: string, today: string) => dmTh(iso) + (iso.slice(0, 4) === today.slice(0, 4) ? '' : ' ' + String(+iso.slice(0, 4) + 543).slice(-2));

/**
 * งานที่ปรึกษา, a system of its own (lib/systems.ts; owner's pick B, Dec 2569): its menu (components/Sidebar CS_NAV) opens
 * ภาพรวม, โครงการ (a project with its plan, แผนโครงการ), แผนงานรวม, งานของฉัน, วางบิลและค่าใช้จ่าย (the module's only page
 * with money, owner: "ตัวเลขเงินไม่ต้องอยู่ในทุกหน้า จัดกลุ่มไว้ที่เดียว", for the accounts that see amounts) and แม่แบบแผนงาน.
 * Where the systems are on (lib/uat.ts SYSTEMS_ON). The team's projects (cproj/, engine.projects; their tasks' progress, cprog) for the accounts with
 * ดูงานที่ปรึกษา (cs.view), added (เพิ่มโครงการ, owner's pick B) and updated with แก้ไขงานที่ปรึกษา (cs.edit); the sample
 * projects show while the team has none, and say so. Billing is the next step: real projects have their value only.
 */
export function Consult() {
  const { engine: e, ui, set } = useApp();
  const ver = useEngineVersion();
  const today = todayISO();
  const canView = e.can('cs.view'), canEdit = e.can('cs.edit');
  const recs = canView ? e.projects() : [];
  const real = recs.length > 0;
  const projects = useMemo(() => (real ? recs.map((r) => e.projectOf(r)) : sampleProjects(today)), [ver, today, real]); // eslint-disable-line react-hooks/exhaustive-deps
  const money = e.can('view.money');
  const page = ui.csPage;
  const open = page === 'list' && ui.csProj ? projects.find((p) => p.id === ui.csProj) || null : null;
  const openP = (id: string | null) => {
    set({ csPage: 'list', csProj: id });
    scrollTop();
  };
  const del = (id: string) => {
    const p = e.cproj[id];
    if (!p || !window.confirm(`ลบโครงการ “${p.name}” และแผนงานทั้งหมด? ลบแล้วกู้คืนไม่ได้`)) return;
    e.deleteProject(id);
    set((s) => ({ csProj: null, slToast: { text: `ลบโครงการ ${p.name} แล้ว`, ms: 4000, n: (s.slToast?.n || 0) + 1 } }));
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
      {!real && (
        <div className="cs-sample" role="note">
          <span><b>ข้อมูลตัวอย่าง</b> ทีมยังไม่มีโครงการจริง ทุกหน้าของงานที่ปรึกษาจึงแสดงโครงการตัวอย่างไว้ให้ลองดู{canEdit ? ' กด เพิ่มโครงการ เพื่อเริ่มโครงการจริง' : ''}</span>
          {add && <button type="button" className="btn" onClick={add}>เพิ่มโครงการ</button>}
        </div>
      )}
      {page === 'dash' && <CsDash projects={projects} real={real} today={today} openP={openP} onAdd={add} />}
      {page === 'list' &&
        (open ? (
          <ProjectPage p={open} rec={real ? e.cproj[open.id] : undefined} today={today} back={() => openP(null)} onDelete={real && canEdit ? () => del(open.id) : undefined} />
        ) : (
          <ProjectList projects={projects} today={today} openP={openP} toMoney={money ? () => set({ csPage: 'bill' }) : undefined} onAdd={add} />
        ))}
      {page === 'gantt' && <CsGantt projects={projects} today={today} openP={openP} />}
      {page === 'mine' && <CsMine projects={projects} real={real} today={today} openP={openP} />}
      {page === 'bill' && (real && money ? <CsBill recs={recs} projects={projects} today={today} openP={openP} /> : <Finance projects={projects} today={today} money={money} openP={openP} sample={!real} />)}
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
          <p>แต่ละโครงการใช้แผนจากแม่แบบ CFO หรือ CF-Event กดชื่อโครงการเพื่อดูแผนโครงการ{toMoney && <> · ยอดเงินอยู่ที่ <button type="button" className="lnk" onClick={toMoney}>วางบิลและค่าใช้จ่าย</button></>}</p>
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
              const v = views.get(p.id)!, tpl = templateOf(p.tpl);
              const nx = p.status === 'done' ? null : v.next[0];
              const late = !!nx && taskState(nx, today, p.status === 'hold') === 'late';
              return (
                <div className="cs-tr one" role="row" key={p.id}>
                  <span role="cell" className="cs-name">
                    <button type="button" className="lnk" onClick={() => openP(p.id)} title={`${p.name} · ${tpl.code} ${tpl.phases} ช่วง`}>{p.name}</button>
                    <small>{tpl.code} · {tpl.phases} ช่วง</small>
                  </span>
                  <span role="cell">{ownerOf(p.owner).name}</span>
                  <span role="cell"><Status kind={ST_KIND[p.status]} chip>{STATUS_TH[p.status]}</Status></span>
                  <span role="cell" className="cs-ph" title={v.phaseNow > v.phases.length ? 'เสร็จครบทุกช่วง' : `ช่วงที่ ${v.phaseNow} จาก ${v.phases.length}`}>
                    <span className="cs-dots" aria-hidden="true">
                      {v.phases.map((ph) => <i key={ph.no} className={ph.state === 'done' ? 'done' : ph.no === v.phaseNow && p.status !== 'open' ? 'now' : ''} />)}
                    </span>
                    <small>{v.phaseNow > v.phases.length ? 'เสร็จครบทุกช่วง' : `ช่วงที่ ${v.phaseNow} จาก ${v.phases.length}`}</small>
                  </span>
                  <span role="cell" className="cs-pr">
                    <small>{pctW(v.progress)}</small>
                    <span className="cs-meter" aria-hidden="true"><i style={{ width: pctW(v.progress) }} /></span>
                  </span>
                  <span role="cell" className="cs-nx" title={p.status === 'done' ? `เสร็จทุกงาน · ปิดเมื่อ ${isoTh(v.to)}` : nx ? `${nx.wbs} ${nx.name} · ${p.status === 'hold' ? p.holdNote : p.status === 'open' ? `เริ่ม ${shortDate(v.from, today)}` : `${dueWords(nx.end, today)} (${shortDate(nx.end, today)})`}` : undefined}>
                    {late && <span className="st urgent em">{dueWords(nx!.end, today)}</span>}
                    {p.status === 'done' ? (
                      <><b>เสร็จทุกงาน</b><small>ปิดเมื่อ {isoTh(v.to)}</small></>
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
                <small>{t.phases} ช่วง {t.tasks} งาน · {t.flow}</small>
              </div>
            ))}
          </section>
        </aside>
      </div>
    </>
  );
}

const BAR_CLS = { done: 'done', going: 'going', late: 'late', todo: 'todo' } as const;

/** 3B: one project, its phases and its plan as a timeline, what is late or next, and its deliverables. */
function ProjectPage({ p, rec, today, back, onDelete }: { p: Project; rec?: ProjRec; today: string; back: () => void; onDelete?: () => void }) {
  const { engine: e } = useApp();
  const [grp, setGrp] = useState<GroupF>('all');
  const edit = !!rec && e.can('cs.edit');
  const [ed, setEd] = useState<string | null>(null); // the task being changed (its wbs)
  const [pe, setPe] = useState(false); // แก้ไขโครงการ open
  const v = projectView(p, today), tpl = templateOf(p.tpl), hold = p.status === 'hold';
  // the timeline: the 1st of the plan's first month to the end of its last
  const from = v.from.slice(0, 8) + '01';
  const lastM = new Date(Date.UTC(+v.to.slice(0, 4), +v.to.slice(5, 7), 0)).toISOString().slice(0, 10);
  const span = daysBetween(from, lastM) + 1;
  const at = (iso: string) => (daysBetween(from, iso) / span) * 100;
  const months: { left: number; label: string }[] = [];
  for (let d = from; d <= lastM; d = addDays(d, 1)) if (d.endsWith('-01')) months.push({ left: at(d), label: TH_M[+d.slice(5, 7) - 1] + ' ' + String(+d.slice(0, 4) + 543).slice(-2) });
  // today's line, drawn in every row's timeline (none when the plan is all before or after today)
  const now = today >= from && today <= lastM ? <i className="cs-now" style={{ left: `${at(today) + 50 / span}%` }} aria-hidden="true" /> : null;
  const deliver = p.phases.flatMap((ph) => ph.tasks).filter((t) => t.deliver);
  const bar = (s: string, e: string) => ({ left: `${at(s)}%`, width: `${Math.max(0.6, ((daysBetween(s, e) + 1) / span) * 100)}%` });

  return (
    <>
      <button type="button" className="lnk cs-back" onClick={back}>กลับไปรายการโครงการ</button>
      <section className="card cs-card cs-proj" aria-labelledby="page-title">
        {/* แก้ไขโครงการ (owner, Dec 8 2569: "แก้ไขข้อมูลโครงการยังไง"): one button, everything about the project changed in place */}
        {edit && rec && pe ? <ProjectEditor p={p} rec={rec} today={today} onClose={() => setPe(false)} /> : <>
        <div className="cs-sec">
          <div>
            <h1 id="page-title">{p.name}</h1>
            <div className="cs-chips">
              <Status kind={ST_KIND[p.status]} chip>{STATUS_TH[p.status]}</Status>
              {p.priority && <span className="cs-chip">ความสำคัญ {p.priority}</span>}
              {p.level && <span className="cs-chip">ความซับซ้อน {p.level}</span>}
              <span className="cs-chip">แม่แบบ {tpl.code} · {tpl.phases} ช่วง {tpl.tasks} งาน</span>
            </div>
          </div>
          {edit && !pe && <button type="button" className="btn csx-sm" onClick={() => setPe(true)}>แก้ไขโครงการ</button>}
        </div>
        <dl className="cs-dl">
          <div><dt>ลูกค้า</dt><dd>{p.client}</dd></div>
          <div>
            <dt>ผู้รับผิดชอบโครงการ</dt>
            <dd>{ownerOf(p.owner).name}</dd>
          </div>
          <div className="cs-dl-team">
            <dt>ทีมโครงการ</dt>
            <dd>
              {[...new Set([...teamRoles(p.phases), ...TEAM_ROLES.filter((k) => p.team?.[k]?.length)])].map((k) => (
                <span key={k} className="cs-team-m">
                  <small>{ownerOf(k).name}</small>
                  {p.team?.[k]?.length ? p.team[k].map((n) => <span key={n} className="cs-team-p"><Ava name={n} />{n}</span>) : <i>ยังไม่ระบุ</i>}
                </span>
              ))}
            </dd>
          </div>
          <div><dt>ช่วงโครงการตามแผน</dt><dd>{isoTh(v.from)} ถึง {isoTh(v.to)}</dd></div>
          {hold && <div><dt>หมายเหตุ</dt><dd>{p.holdNote}</dd></div>}
        </dl>
        </>}
        {(edit || onDelete) && !pe && (
          <div className="cs-tools">
            {edit && rec && (rec.status === 'hold'
              ? <button type="button" className="btn csx-sm" onClick={() => e.updateProject(rec.id, { status: 'open' })}>ทำงานต่อ</button>
              : <button type="button" className="btn csx-sm" onClick={() => e.updateProject(rec.id, { status: 'hold' })} title="งานของโครงการที่พักไว้ไม่นับว่าเลยกำหนด">พักโครงการ</button>)}
            {edit && rec && <LinkDeal rec={rec} compact />}
            {onDelete && <button type="button" className="lnk cs-del" onClick={onDelete}>ลบโครงการ</button>}
          </div>
        )}
        <div className="cs-kpis sm">
          <div className="cs-kpi"><span>ความคืบหน้าเฉลี่ย</span><b>{pctW(v.progress)}</b><span className="cs-meter" aria-hidden="true"><i style={{ width: pctW(v.progress) }} /></span></div>
          <div className="cs-kpi"><span>งานเสร็จ</span><b>{fmtN(v.done)}</b><small>จาก {fmtN(v.total)} งาน</small></div>
          <div className={'cs-kpi' + (v.late.length ? ' late' : '')}><span>เลยกำหนด</span><b>{fmtN(v.late.length)}</b><small>งาน</small></div>
        </div>
        <ol className="cs-steps" aria-label="ช่วงของโครงการ">
          {v.phases.map((ph) => (
            <li key={ph.no} className={ph.state}>
              <small>ช่วงที่ {ph.no}</small>
              <b>{ph.short}</b>
              <span className="cs-meter" aria-hidden="true"><i style={{ width: pctW(ph.pct) }} /></span>
              <span>{shortDate(ph.from, today)} ถึง {shortDate(ph.to, today)} · {ph.state === 'done' ? 'เสร็จ' : ph.state === 'now' ? `กำลังทำ ${pctW(ph.pct)}` : 'ยังไม่เริ่ม'}</span>
            </li>
          ))}
        </ol>
      </section>

      {rec && e.can('view.money') && (
        <section className="card cs-card" aria-label="การเงินของโครงการ">
          <ProjMoneyBlock rec={rec} p={p} x={projMoney(e.sales, rec, today)} />
        </section>
      )}

      <section className="card cs-card" aria-labelledby="cs-plan-t">
        <div className="cs-sec">
          <div>
            <h2 id="cs-plan-t">แผนโครงการ</h2>
            <p className="cs-note">ตามแม่แบบ {tpl.title} · แถบสีคือช่วงวันของแต่ละงาน เส้นแดงคือวันนี้ · % สีเทาคิดจากวันตามแผน{edit ? ' · กดชื่องานเพื่อแก้' : ''}</p>
          </div>
          <Segmented label="ผู้ทำงาน" value={grp} onChange={setGrp} options={[{ v: 'all', label: 'ทั้งหมด' }, { v: 'gcc', label: 'ทีม GCC' }, { v: 'client', label: 'ลูกค้า' }, { v: 'ext', label: 'ผู้ทวนสอบและ อบก.' }]} />
        </div>
        <div className="cs-legend" aria-hidden="true">
          <span><i className="ph" />ช่วงงาน</span><span><i className="done" />เสร็จ</span><span><i className="going" />กำลังทำ</span>
          <span><i className="late" />เลยกำหนด</span><span><i className="todo" />ยังไม่เริ่ม</span><span><i className="pl" />แผน (งานที่ใส่วันจริง)</span>
        </div>
        <div className="cs-gantt">
          <div className="cs-g">
            <div className="cs-gr cs-gh">
              <span>WBS</span><span>งาน</span><span>ผู้รับผิดชอบ</span><span>%</span>
              <span className="cs-gt">
                {months.map((m) => <span key={m.label} className="cs-gm" style={{ left: `${m.left}%` }}>{m.label}</span>)}
                {now}
              </span>
            </div>
            {p.phases.map((ph) => {
              const ts = ph.tasks.filter((t) => inGroup(ownerOf(t.owner).group, grp));
              if (!ts.length) return null;
              const pv = v.phases.find((x) => x.no === ph.no)!;
              return (
                <div key={ph.no} role="rowgroup" className="cs-gp">
                  <div className="cs-gr ph">
                    <b>{ph.no}. {ph.name}</b><span>{pctW(pv.pct)}</span>
                    <span className="cs-gt"><i className="ph" style={bar(pv.from, pv.to)} />{now}</span>
                  </div>
                  {ts.map((t) => (
                    <div key={t.wbs} role="presentation">
                      <PlanRow t={t} today={today} hold={hold} bar={bar(t.start, t.end)} barOf={bar} now={now} onEdit={edit ? () => setEd(ed === t.wbs ? null : t.wbs) : undefined} open={ed === t.wbs} />
                      {edit && rec && ed === t.wbs && <TaskEditor pid={rec.id} p={p} t={t} onClose={() => setEd(null)} />}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <div className="cs-3">
        <section className="card cs-card" aria-labelledby="cs-nx-t">
          <h2 id="cs-nx-t">เลยกำหนดและถัดไป</h2>
          {v.next.length ? v.next.map((t) => {
            const late = taskState(t, today, hold) === 'late';
            return (
              <div className={'cs-nxr' + (late ? ' late' : '')} key={t.wbs}>
                <b>{t.wbs} {t.name}</b>
                <small>{ownerOf(t.owner).name} · {hold ? 'โครงการพักไว้' : `${dueWords(t.end, today)} (${shortDate(t.end, today)})`}</small>
              </div>
            );
          }) : <p className="cs-empty">เสร็จทุกงานแล้ว</p>}
        </section>
        <section className="card cs-card" aria-labelledby="cs-dv-t">
          <h2 id="cs-dv-t">เอกสารส่งมอบ</h2>
          {deliver.length ? deliver.map((t) => (
            <div className="cs-dv" key={t.wbs}>
              <span>{t.name}<small>งาน {t.wbs} · ครบกำหนด {shortDate(t.end, today)}</small></span>
              <Status kind={t.pr >= 1 ? 'ok' : 'neutral'} chip>{t.pr >= 1 ? 'ส่งแล้ว' : 'ยังไม่ส่ง'}</Status>
            </div>
          )) : <p className="cs-empty">แม่แบบนี้ไม่มีเอกสารส่งมอบ</p>}
        </section>
        <section className="card cs-card" aria-labelledby="cs-rk-t">
          <h2 id="cs-rk-t">ความเสี่ยงและประเด็น</h2>
          <p className="cs-empty">ยังไม่มีประเด็นในโครงการนี้ ขั้นต่อไปจะบันทึกได้ 5 แบบ: แก้ไข ปัญหา ความเสี่ยง คำถาม และอื่นๆ</p>
        </section>
      </div>
    </>
  );
}

type Bar = { left: string; width: string };
function PlanRow({ t, today, hold, bar, barOf, now, onEdit, open }: { t: Task; today: string; hold: boolean; bar: Bar; barOf: (s: string, e: string) => Bar; now: ReactNode; onEdit?: () => void; open?: boolean }) {
  const o = ownerOf(t.owner), s = taskState(t, today, hold), a = actualSpan(t, today);
  const when = (f: string, e: string) => shortDate(f, today) + (f === e ? '' : ' ถึง ' + shortDate(e, today));
  const tip = `${t.wbs} ${t.name} · แผน ${when(t.start, t.end)}` + (a ? ` · จริง ${when(a.from, a.to)}${t.aEnd ? '' : ' (ยังไม่เสร็จ)'}` : '');
  return (
    <div className={'cs-gr' + (s === 'late' ? ' late' : '') + (open ? ' open' : '')}>
      <span className="cs-wbs">{t.wbs}</span>
      {onEdit ? (
        <button type="button" className="cs-tn cs-tn-ed" title={`แก้งาน ${t.name}`} aria-expanded={!!open} onClick={onEdit}>
          {t.name}
        </button>
      ) : (
        <span className="cs-tn" title={t.name}>{t.name}</span>
      )}
      <span><span className={'cs-own ' + o.group}>{o.name}</span></span>
      <span className={'cs-pr' + (t.prSet ? ' put' : '') + (t.prSet && t.prPlan != null && t.pr < t.prPlan ? ' behind' : '')} title={t.prSet ? 'ใส่เอง' : 'คำนวณจากวันตามแผน'}>
        {pctW(t.pr)}
        {t.prSet && t.prPlan != null && Math.round(t.pr * 100) !== Math.round(t.prPlan * 100) && <small>แผน {pctW(t.prPlan)}</small>}
      </span>
      <span className="cs-gt">
        {a ? (
          <>
            <i className="pl" style={bar} title={tip} />
            <i className={'act ' + (t.aEnd ? 'done' : 'going') + (a.late ? ' over' : '')} style={barOf(a.from, a.to)} title={tip} />
          </>
        ) : (
          <i className={BAR_CLS[s]} style={bar} title={tip} />
        )}
        {now}
      </span>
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
 * team, and its progress, which follows the plan's days until someone puts the real figure (0 to 100) because the work
 * is ahead or behind. Moved later or sooner, the tasks after it can move with it.
 */
function TaskEditor({ pid, p, t, onClose }: { pid: string; p: Project; t: Task; onClose: () => void }) {
  const { engine: e } = useApp();
  const today = todayISO();
  const [start, setStart] = useState(t.start);
  const [end, setEnd] = useState(t.end);
  const [owner, setOwner] = useState(t.owner);
  const [put, setPut] = useState(!!t.prSet); // the real figure, or the plan's
  const [pr, setPr] = useState(Math.round(t.pr * 100));
  const [aStart, setAStart] = useState(t.aStart || '');
  const [aEnd, setAEnd] = useState(t.aEnd || '');
  const [shift, setShift] = useState(true);
  const plan = Math.round(planPct({ start, end }, today) * 100);
  const delta = daysBetween(t.end, end);
  const later = p.phases.flatMap((ph) => ph.tasks).filter((x) => x.wbs !== t.wbs && x.start > t.end && x.pr < 1);
  const ok = start <= end && !(aStart && aEnd && aEnd < aStart);
  const people = projectPeople(p, [t.owner]);
  // a figure put: the actual days it implies, unless already set (begun today; done today)
  const figure = (x: number) => {
    const v = Math.max(0, Math.min(100, Math.round(x) || 0));
    setPr(v);
    if (v > 0 && !aStart) setAStart(aEnd && aEnd < today ? aEnd : today);
    if (v >= 100 && !aEnd) setAEnd(aStart && aStart > today ? aStart : today);
  };
  // a finish day means the work is done
  const finished = (v: string) => {
    setAEnd(v);
    if (v) (setPut(true), setPr(100));
    if (v && aStart > v) setAStart(v);
  };
  const save = () => {
    const ch: TaskChange[] = [{ wbs: t.wbs, pr: put ? pr / 100 : null, start, end, owner, aStart, aEnd }];
    if (shift && delta) later.forEach((x) => ch.push({ wbs: x.wbs, start: addDays(x.start, delta), end: addDays(x.end, delta) }));
    if (e.setTasks(pid, ch)) onClose();
  };
  const behind = put && pr < plan;
  return (
    <div className="cs-ted cs-tq" role="group" aria-label={`แก้งาน ${t.wbs} ${t.name}`}>
      {/* minimal (owner: "ใหญ่รกไปหมด"): no title, the open row above is the task; small fields, each name on its left */}
      <div className="cs-tq-g">
        <span className="cs-tq-l">แผน</span>
        <span className="cs-tq-c">
          <DateField value={start} onChange={(v) => v && (setStart(v), v > end && setEnd(v))} label={`วันเริ่มตามแผน ${t.wbs}`} />
          <i className="cs-tq-to" aria-hidden="true">–</i>
          <DateField value={end} onChange={(v) => v && setEnd(v)} label={`วันเสร็จตามแผน ${t.wbs}`} />
          <small className="cs-tq-n">{daysTh(start, end)}</small>
        </span>

        <span className="cs-tq-l">จริง</span>
        <span className="cs-tq-c">
          <DateField value={aStart} onChange={(v) => setAStart(v)} label={`วันเริ่มจริง ${t.wbs}`} placeholder="ยังไม่เริ่ม" />
          <i className="cs-tq-to" aria-hidden="true">–</i>
          <DateField value={aEnd} onChange={finished} label={`วันเสร็จจริง ${t.wbs}`} placeholder="ยังไม่เสร็จ" />
          {(aStart || aEnd) && <button type="button" className="lnk cs-ted-clr" aria-label="ล้างวันจริง" onClick={() => (setAStart(''), setAEnd(''))}>ล้าง</button>}
        </span>

        <span className="cs-tq-l" id={`own-${t.wbs}`}>ผู้รับผิดชอบ</span>
        <span className="cs-tq-c">
          <select className="fld cs-tq-w" value={owner} onChange={(ev) => setOwner(ev.target.value)} aria-labelledby={`own-${t.wbs}`} title="คนในทีมโครงการ">
            {people.map((k) => <option key={k} value={k}>{ownerOf(k).name}</option>)}
          </select>
        </span>

        <span className="cs-tq-l">ความคืบหน้า</span>
        <span className="cs-tq-c">
          <Segmented
            label="ความคืบหน้า"
            value={put ? 'put' : 'plan'}
            onChange={(v) => (setPut(v === 'put'), v === 'put' && !put && setPr(plan))}
            options={[
              { v: 'plan', label: `ตามแผน ${plan}%`, title: 'คำนวณจากวันตามแผน' },
              { v: 'put', label: 'ใส่เอง', title: 'ใส่เองเมื่องานไม่เป็นไปตามแผน' },
            ]}
          />
          {put && (
            <span className="cs-ted-sl">
              <input type="range" min={0} max={100} step={5} value={pr} onChange={(ev) => figure(+ev.target.value)} aria-label={`ความคืบหน้า ${t.wbs}`} />
              <input className="fld cs-ted-n" type="number" inputMode="numeric" min={0} max={100} value={pr} onChange={(ev) => figure(+ev.target.value)} aria-label={`ความคืบหน้า ${t.wbs} เป็นตัวเลข`} />
              <span>%</span>
              <small className={behind ? 'cs-ted-behind' : 'cs-tq-n'}>{pr === plan ? 'เท่ากับแผน' : behind ? `ช้ากว่าแผน ${plan - pr}%` : `เร็วกว่าแผน ${pr - plan}%`}</small>
            </span>
          )}
        </span>
      </div>
      {delta !== 0 && later.length > 0 && (
        <label className="cs-ted-shift">
          <input type="checkbox" checked={shift} onChange={(ev) => setShift(ev.target.checked)} />
          เลื่อนงานที่ตามมาอีก {fmtN(later.length)} งาน {delta > 0 ? 'ช้าลง' : 'เร็วขึ้น'} {fmtN(Math.abs(delta))} วันด้วย
        </label>
      )}
      {!ok && <small className="cs-ted-bad">วันเสร็จต้องไม่ก่อนวันเริ่ม</small>}
      <div className="cs-ted-ft">
        <small>
          {t.deliver && 'มีเอกสารส่งมอบ · '}
          {t.upd?.by ? `บันทึกล่าสุดโดย ${t.upd.by}${t.upd.at ? ' · ' + dtTh(t.upd.at) : ''}` : 'ยังไม่มีใครแก้งานนี้'}
        </small>
        <span className="cs-ted-btns">
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn xs pri" disabled={!ok} onClick={save}>บันทึก</button>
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
function ProjectEditor({ p, rec, today, onClose }: { p: Project; rec: ProjRec; today: string; onClose: () => void }) {
  const { engine: e } = useApp();
  const pid = rec.id;
  const roles = teamRoles(p.phases);
  const money = e.can('view.money');
  const [name, setName] = useState(rec.name);
  const [client, setClient] = useState(rec.client);
  const [priority, setPriority] = useState(rec.priority || '');
  const [level, setLevel] = useState(rec.level || '');
  const [start, setStart] = useState(rec.start);
  const [budget, setBudget] = useState(rec.budget ? String(rec.budget) : '');
  const [owner, setOwner] = useState(p.owner);
  const [team, setTeam] = useState<Team>(() => ({ ...p.team }));
  const names = [...new Set([...e.crm.team, e.me(), p.owner, ...teamPeople(p.team)].filter(Boolean))];
  const all = p.phases.flatMap((ph) => ph.tasks);
  const shift = daysBetween(rec.start, start);
  const end = addDays(projectView(p, today).to, shift);
  const ok = !!name.trim() && !!client.trim();
  const save = () => {
    const ch: TaskChange[] = [];
    // a finished task keeps the person who did it
    const keep = (k: string, was: string) => all.filter((t) => t.role === k && t.pr >= 1).forEach((t) => ch.push({ wbs: t.wbs, owner: was }));
    if (owner !== p.owner) {
      keep('cb', p.owner);
      handOver(p, p.owner, owner).forEach((x) => ch.push(x)); // plans made before the team
    }
    roles.forEach((k) => roleOwner({ owner, team }, k) !== roleOwner(p, k) && keep(k, roleOwner(p, k)));
    if (ch.length && !e.setTasks(pid, ch)) return;
    const value = money ? Number(budget) || 0 : rec.budget;
    if (e.updateProject(pid, { name, client, priority, level, start, budget: value, owner, team })) onClose();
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
          <small className="cs-tq-n">ถึง {isoTh(end)}{shift ? ` · เลื่อนทั้งแผน${shift > 0 ? 'ช้าลง' : 'เร็วขึ้น'} ${fmtN(Math.abs(shift))} วัน` : ''}</small>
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
          <small className="cs-who-note">งานที่ยังไม่เสร็จเป็นของคนหลักของตำแหน่ง งานที่เสร็จแล้วยังเป็นชื่อเดิม · แก้ทีละงานได้ด้วยการกดชื่องาน</small>
        </div>
      )}
      <div className="cs-ted-ft">
        <small>{shift ? 'วันเริ่มใหม่เลื่อนวันตามแผนของทุกงาน วันจริงที่ใส่ไว้ไม่เปลี่ยน' : ''}</small>
        <span className="cs-ted-btns">
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn xs pri" disabled={!ok} onClick={save}>บันทึก</button>
        </span>
      </div>
    </div>
  );
}

/** 3C: the money of every project in one place: value, billed, received, still owed, expenses; invoices; expenses. */
function Finance({ projects, today, money, openP, sample }: { projects: Project[]; today: string; money: boolean; openP: (id: string) => void; sample: boolean }) {
  if (!money)
    return (
      <section className="card cs-card cs-lock">
        <span className="cs-mark" aria-hidden="true"><Icon name="lock" /></span>
        <h1 id="page-title">วางบิลและค่าใช้จ่าย</h1>
        <p>หน้านี้รวมยอดเงินของงานที่ปรึกษาทั้งหมด เปิดได้เฉพาะบัญชีที่มีสิทธิ์ดูยอดเงิน เช่น ผู้บริหารและบัญชี</p>
      </section>
    );
  const T = moneyTotals(projects);
  // billing is the next step: the team's projects have their value only, no invoice or expense yet
  const { invoices, expenses } = sample ? sampleBills(today) : { invoices: [], expenses: [] };
  const nameOf = (id: string) => projects.find((p) => p.id === id)?.name || id;
  const m = (x: number) => fmtN(x);
  return (
    <>
      <div className="cs-h">
        <div>
          <h1 id="page-title">วางบิลและค่าใช้จ่าย</h1>
          <p>ยอดเงินของงานที่ปรึกษาทั้งหมดอยู่ที่หน้านี้หน้าเดียว · หน่วยเป็นบาท</p>
        </div>
      </div>
      <section className="cs-kpis five" aria-label="ยอดรวม">
        <div className="cs-kpi hero"><span>มูลค่าโครงการรวม</span><b>{m(T.budget)}</b></div>
        <div className="cs-kpi"><span>วางบิลแล้ว</span><b>{m(T.billed)}</b><small>{pctW(T.billedShare)} ของมูลค่า</small></div>
        <div className="cs-kpi"><span>รับเงินแล้ว</span><b>{m(T.paid)}</b></div>
        <div className={'cs-kpi' + (T.due ? ' late' : '')}><span>ค้างรับ</span><b>{m(T.due)}</b><small>วางบิลแล้ว ยังไม่ได้รับ</small></div>
        <div className="cs-kpi"><span>ค่าใช้จ่าย</span><b>{m(T.exp)}</b></div>
      </section>
      <section className="card cs-card" aria-labelledby="cs-mp-t">
        <h2 id="cs-mp-t">รายโครงการ</h2>
        <div className="cs-tbl money" role="table" aria-label="ยอดเงินรายโครงการ">
          <div className="cs-tr cs-th" role="row">
            <span role="columnheader">โครงการ</span><span role="columnheader">มูลค่า</span><span role="columnheader">วางบิลแล้ว</span>
            <span role="columnheader">รับแล้ว</span><span role="columnheader">ค้างรับ</span><span role="columnheader">ยังไม่วางบิล</span><span role="columnheader">ค่าใช้จ่าย</span>
          </div>
          {projects.map((p) => {
            const x = p.money, due = x.billed - x.paid;
            return (
              <div className="cs-tr" role="row" key={p.id}>
                <span role="cell" className="cs-name"><button type="button" className="lnk" onClick={() => openP(p.id)}>{p.name}</button><small>{ownerOf(p.owner).name}</small></span>
                <span role="cell" className="num">{x.budget ? m(x.budget) : 'ยังไม่กำหนด'}</span>
                <span role="cell" className="num cs-pr">
                  <small>{m(x.billed)}</small>
                  <span className="cs-meter" aria-hidden="true"><i style={{ width: x.budget ? pctW(Math.min(1, x.billed / x.budget)) : '0%' }} /></span>
                </span>
                <span role="cell" className="num">{m(x.paid)}</span>
                <span role="cell" className={'num' + (due > 0 ? ' due' : '')}>{m(due)}</span>
                <span role="cell" className="num">{m(Math.max(0, x.budget - x.billed))}</span>
                <span role="cell" className="num">{m(x.exp)}</span>
              </div>
            );
          })}
        </div>
      </section>
      <div className="cs-2">
        <section className="card cs-card" aria-labelledby="cs-inv-t">
          <h2 id="cs-inv-t">ใบแจ้งหนี้</h2>
          {invoices.map((v) => (
            <div className="cs-li" key={v.no}>
              <span><b>{v.no}</b><small>{nameOf(v.project)} · {isoTh(v.date)} · {v.terms}</small></span>
              <span className="num"><b>{m(v.amount)}</b><small className={v.amount - v.paid > 0 ? 'due' : ''}>{v.amount - v.paid > 0 ? `ค้างรับ ${m(v.amount - v.paid)}` : 'รับครบแล้ว'}</small></span>
            </div>
          ))}
        </section>
        <section className="card cs-card" aria-labelledby="cs-exp-t">
          <h2 id="cs-exp-t">ค่าใช้จ่าย</h2>
          {expenses.map((x, i) => (
            <div className="cs-li" key={i}>
              <span><b>{x.item}</b><small>{nameOf(x.project)} · {isoTh(x.date)}</small></span>
              <span className="num"><b>{m(x.amount)}</b></span>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
