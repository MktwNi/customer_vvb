import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useApp } from '../state';
import { wonWaiting } from './ConsultNew';
import { Bits, SubBits } from './Bits';
import { Pop } from './Pop';
import { Scroller } from './Scroller';
import { SelList } from './Select';
import { Status, type StatusKind } from './ui';
import { Th } from './Th';
import { STATUS_TH, TEAM_ROLES, dueWords, ownerOf, percent, phaseState, taskState, teamRoles, templateOf, type PhaseView, type Project, type ProjRec, type ProjStatus, type ProjectView, type Task } from '../lib/consult';
import { fmtN, isoTh } from '../lib/format';
import { svcText } from '../lib/jobs';
import type { ProjMoney } from '../lib/money';
import type { Deal, LineView } from '../lib/sales';
import { rcvWords } from '../lib/receipts';
import { YEARS_FROM, againstPlan, allUntold, dayShort, daysWords, planOf, planProgress, planScale, risePath, workLines, type PlanTick } from '../lib/projPage';

const ST_KIND: Record<ProjStatus, StatusKind> = { going: 'doing', open: 'todo', hold: 'wait', done: 'done' };
const baht = (n: number) => fmtN(Math.round(n));
const jobWords = (d: Deal) => [`ปี ${d.year}`, svcText(d.service)].filter(Boolean).join(' | ');

/** The job of the Sales Tracker a project comes from: its whole name, opening the job, and a quiet word to change it. */
export function JobLink({ rec, ask }: { rec: ProjRec; ask?: string }) {
  const { engine: e, set } = useApp();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const cur = rec.deal ? e.sales.deals[rec.deal] : undefined;
  const may = e.can('cs.edit') && e.can('view.sales');
  const won = open || !cur ? wonWaiting(e) : [];
  const jobs = cur && !won.some((d) => d.id === cur.id) ? [cur, ...won] : won;
  const none = !cur && !won.length;
  const pick = (id: string) => (setOpen(false), id !== (cur?.id || '') && e.updateProject(rec.id, { deal: id }));
  return (
    <span className="pj-job">
      {ask == null && (cur ? <button type="button" className="lnk" title="เปิดงานนี้ใน Sales Tracker" onClick={() => set({ deal: cur.id, dpPlan: '' })}><Th>{cur.client}</Th></button> : <span className="pj-no">{none ? 'ยังไม่มีงานที่ได้ (YES) ให้ผูก' : 'ยังไม่ผูก'}</span>)}
      {ask == null && cur && <Bits>{`ปี ${cur.year}`}{svcText(cur.service)}</Bits>}
      {may && !none && <button ref={btn} type="button" className="lnk" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>{ask ?? (cur ? 'เปลี่ยน' : 'เลือกงาน')}</button>}
      {may && open && (
        <Pop anchor={btn} onClose={() => setOpen(false)} label="งานที่ได้ (YES) ใน Sales Tracker" kind="list" role="none" className="sel" width={460}>
          <SelList id={`pj-job-${rec.id}`} value={cur?.id || ''} label="งานที่ได้ (YES)" search={jobs.length > 8} seed="" onPick={pick}
            options={[...jobs.map((d) => ({ v: d.id, label: d.client, sub: jobWords(d) })), ...(cur ? [{ v: '', label: 'ไม่ผูกกับงานใด' }] : [])]} />
        </Pop>
      )}
    </span>
  );
}

/** The top of the page: whose project it is and how it stands, what can be done with it, and its few facts. */
export function ProjHead({ p, rec, acts }: { p: Project; rec: ProjRec; acts?: ReactNode }) {
  const { engine: e } = useApp();
  const roles = [...new Set([...teamRoles(p.phases), ...TEAM_ROLES.filter((k) => p.team?.[k]?.length)])], on = roles.filter((k) => p.team?.[k]?.length), off = roles.length - on.length;
  return (
    <header className="pj-h">
      <div className="pj-h1">
        <div>
          <h1 id="page-title"><Th>{p.name}</Th></h1>
          <div className="pj-st"><Status kind={ST_KIND[p.status]} chip>{STATUS_TH[p.status]}</Status><Bits>{`แม่แบบ ${templateOf(p.tpl).code}`}{p.priority && `ความสำคัญ ${p.priority}`}{p.level && `ความซับซ้อน ${p.level}`}{p.holdNote}</Bits></div>
        </div>
        {acts && <div className="pj-acts">{acts}</div>}
      </div>
      <dl className="pj-f">
        <div><dt>ลูกค้า</dt><dd><Th>{p.client}</Th></dd></div>
        <div><dt>ผู้รับผิดชอบโครงการ</dt><dd>{ownerOf(p.owner).name}</dd></div>
        {roles.length > 0 && (
          <div className="pj-f-t">
            <dt>ทีมโครงการ</dt>
            <dd>{on.map((k) => <span key={k}><small>{ownerOf(k).name}</small> {p.team![k].join(', ')}</span>)}{off > 0 && <span className="pj-no">{on.length ? `อีก ${fmtN(off)} ตำแหน่งยังไม่ระบุ` : 'ยังไม่ระบุ'}</span>}</dd>
          </div>
        )}
        {e.can('view.sales') && <div><dt>งานใน Sales Tracker</dt><dd><JobLink rec={rec} /></dd></div>}
      </dl>
    </header>
  );
}

/** A stop on the line of the phases, white on the card. */
function Stop({ state }: { state: PhaseView['state'] }) {
  return (
    <svg className="pj-mk" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r={state === 'todo' ? 7.5 : 11} fill={state === 'done' ? '#fff' : 'var(--pj-in)'} stroke={state === 'todo' ? '#9CCFC8' : '#fff'} strokeWidth={state === 'todo' ? 2 : 2.4} />
      {state === 'done' && <path d="M7.4 12.4 10.6 15.6 16.8 8.9" fill="none" stroke="var(--brand-deep)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}
      {state === 'now' && <circle cx="12" cy="12" r="5" fill="#fff" />}
    </svg>
  );
}

/** Where a name of the time stands; a spare one goes by itself where there is no room for it (proj.css). */
export const tickAt = (k: PlanTick) => ({ className: k.spare == null ? undefined : 'pj-spare', style: { left: `${k.at}%`, '--room': k.spare } as CSSProperties });
const at = (x: number, y: number) => ({ left: `${x}%`, bottom: `${y}%` });
/** The work over the plan's time: a pale line as planned, to its end, and over it a white one as done, up to today. The figures
 *  beside it say the same of today, so it is only drawn; pointed at, it says those of every stretch of the time (what was done by a day
 *  gone by is worked out, nobody wrote it down: "ราว"). */
function WorkChart({ p, today }: { p: Project; today: string }) {
  const s = planScale(p.phases, today), { days, plan, real, next } = workLines(p, s, today), done = risePath(real, next), i = p.status === 'done' ? -1 : days.indexOf(today);
  const now = i < 0 ? null : { x: real[i + 1][0], y: real[i + 1][1], due: plan[i + 1][1], top: Math.max(real[i + 1][1], plan[i + 1][1]) };
  const apart = !!now && Math.abs(now.y - now.due) >= 9, long = s.days >= YEARS_FROM; // (closer, the two dots would be one)
  return (
    <div className={'pj-w' + (now && now.top > 92 ? ' hi' : '')} aria-hidden="true">
      <div className="pj-w-p">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
          <linearGradient id="pj-wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".34" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
          {done && <path className="a" d={`${done}V100H0Z`} fill="url(#pj-wg)" />}
          <path className="p" d={risePath(plan)} />
          {done && <path className="r" d={done} />}
        </svg>
        {now && (
          <>
            <i className="n" style={{ left: `${now.x}%`, height: `${now.top}%` }} />
            {apart && <i className="d p" style={at(now.x, now.due)} />}
            <i className="d" style={at(now.x, now.y)} />
            <b style={{ '--x': `${now.x}%`, bottom: `${now.top}%` } as CSSProperties}>วันนี้</b>
          </>
        )}
        {days.map((d, k) => <i key={d} className="h" style={{ left: `${plan[k][0]}%`, width: `${plan[k + 1][0] - plan[k][0]}%` }} title={[d === today ? 'วันนี้' : `สิ้นวันที่ ${dayShort(d, today)}`, real[k + 1] && `${d === today || !real[k + 1][1] ? 'จริง' : 'จริงราว'} ${percent(real[k + 1][1] / 100)}%`, `แผน ${percent(plan[k + 1][1] / 100)}%`].filter(Boolean).join(' | ')} />)}
      </div>
      <div className={'pj-w-x' + (s.unit === 'week' || long ? ' wide' : '')}>{s.ticks.map((k) => k.label && <span key={k.day} {...tickAt(k)}>{k.label}{k.year && long && ` ${k.year.slice(-2)}`}</span>)}</div>
    </div>
  );
}

/** How far the project has come, against its plan (owner, 29 Dec 2569: "ผู้บริหารต้องการเห็นเป็นผลงานรวม actual plan"): the big card, both
 *  figures, the work by the month, and its phases the stops of one line. */
export function ProjHero({ p, v, today }: { p: Project; v: ProjectView; today: string }) {
  const n = v.phases.length, against = againstPlan(p, v, today), across = n > 7 ? Math.ceil(n / 2) : n; // (more than seven stand on two lines)
  return (
    <section className="pj-big" aria-label="ผลงานรวมของโครงการ">
      <div className="pj-b1">
        <div className="pj-sum">
          <span className="pj-l">ผลงานรวม</span>
          <dl className="pj-vs">
            <div><dt>จริง</dt><dd className="pj-v">{percent(v.progress)}<small>%</small></dd></div>
            <div className="p"><dt>แผนถึงวันนี้</dt><dd className="pj-v">{percent(planProgress(p, today))}<small>%</small></dd></div>
          </dl>
          <span className="pj-s"><Bits>{against}{allUntold(p) ? 'ยังไม่มีใครใส่ผลจริง' : `เสร็จ ${fmtN(v.done)} จาก ${fmtN(v.total)} งาน`}</Bits></span>
        </div>
        <div className="pj-time">
          <div className="pj-when">
            <span className="pj-l">{daysWords(p, v, today)}</span>
            <span className="pj-s">{isoTh(v.from)}{v.to !== v.from && ` ถึง ${isoTh(v.to)}`}</span>
          </div>
          <WorkChart p={p} today={today} />
        </div>
      </div>
      <ol className="pj-ps" style={{ '--n': across } as CSSProperties} aria-label="ช่วงของโครงการ">
        {v.phases.map((ph, i) => {
          const due = planOf(p.phases[i].tasks, today), state = phaseState(p, v, ph, today);
          return (
            <li key={ph.no} className={state + ((i + 1) % across && i + 1 < n ? '' : ' end')} style={{ '--p': Math.round(ph.pct * 100) / 100, '--q': Math.round(due * 100) / 100 } as CSSProperties}>
              <i />
              <Stop state={state} />
              <b><Th>{ph.short}</Th></b>
              <span>{state === 'done' ? 'เสร็จแล้ว' : ph.pct > 0 || ph.from <= today ? <Bits><em>จริง {percent(ph.pct)}%</em>{`แผน ${percent(due)}%`}{`ถึง ${dayShort(ph.to, today)}`}</Bits> : `เริ่ม ${dayShort(ph.from, today)}`}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** One of the white cards: its name, its figure, how far that is along, and its rows, three in sight (the others scroll). */
function Card({ name, label, fig, unit, late, part, rows, press, children }: { name: string; label?: string; fig: ReactNode; unit?: string; late?: boolean; part?: number; rows?: ReactNode[]; press?: boolean; children?: ReactNode }) {
  const list = rows?.length ? (rows.length > 3 ? <Scroller cls="pj-rows" still={!press} aria-label={label || name}>{rows}</Scroller> : <div className="pj-rows">{rows}</div>) : null;
  return (
    <section className={'pj-c' + (part == null && list ? ' flat' : '')} aria-label={label || name}>
      <span className="pj-l">{name}</span>
      <b className={'pj-v' + (late ? ' late' : '')}>{fig}{unit && <> <small>{unit}</small></>}</b>
      {part != null && <i className="pj-line" aria-hidden="true"><i style={{ width: `${Math.min(1, part) * 100}%` }} /></i>}
      {list}
      {children && <p>{children}</p>}
    </section>
  );
}
const Row = ({ name, sub, right, late, act }: { name: string; sub?: ReactNode; right: string; late?: boolean; act?: ReactNode }) => (
  <div className="pj-row"><span><Th>{name}</Th>{sub && <small>{sub}</small>}</span><span className="pj-r"><span className={late ? 'late' : undefined}>{right}</span>{act}</span></div>
);

/** Where an installment stands, in words. */
function payWords(l: LineView, today: string): string {
  if (l.left <= 0) return `รับแล้ว ${rcvWords(l, (d) => dayShort(d, today))}`.trim();
  const due = l.lateDays > 0 ? `เลยกำหนด ${fmtN(l.lateDays)} วัน` : l.due ? `ครบกำหนด ${dayShort(l.due, today)}` : 'ยังไม่กำหนดวัน';
  return l.got > 0 ? `รับแล้ว ${baht(l.got)} | ${due}` : due;
}

/** The white cards: what to do next, the documents to hand over, the money come in (`x`: for who may see amounts). */
export function ProjCards({ p, rec, v, x, today }: { p: Project; rec: ProjRec; v: ProjectView; x: ProjMoney | null; today: string }) {
  const { engine: e, set } = useApp();
  const hold = p.status === 'hold', n = v.late.length, d = x?.deal, may = e.can('view.sales') && !!d && e.canDeal('edit.pay', d);
  const isLate = (t: Task) => taskState(t, today, hold) === 'late', due = (t: Task) => (isLate(t) ? dueWords(t.end, today) : dayShort(t.end, today));
  // what is still to be handed over first
  const docs = p.phases.flatMap((ph) => ph.tasks).filter((t) => t.deliver).sort((a, b) => +(a.pr >= 1) - +(b.pr >= 1) || a.end.localeCompare(b.end)), sent = docs.filter((t) => t.pr >= 1).length;
  const open = (dpPlan: 'edit' | `recv:${string}`) => d && set({ deal: d.id, dpPlan });
  return (
    <div className="pj-cs">
      <Card name={n ? 'เลยกำหนด' : hold ? 'งานที่เหลือ' : 'งานถัดไป'} label={n ? 'งานที่เลยกำหนดและงานถัดไป' : undefined} late={n > 0} unit={n || (hold && v.next.length) ? 'งาน' : undefined}
        fig={n ? fmtN(n) : !v.next.length ? 'ครบแล้ว' : hold ? fmtN(v.total - v.done) : dueWords(v.next[0].end, today)}
        rows={v.next.map((t) => <Row key={t.wbs} name={t.name} late={isLate(t)} right={due(t)} />)}>
        {!v.next.length && 'ทุกงานในแผนเสร็จแล้ว'}
      </Card>
      {docs.length > 0 && (
        <Card name="เอกสารส่งมอบ" fig={fmtN(sent)} unit={`จาก ${fmtN(docs.length)} ฉบับ`} part={sent / docs.length}
          rows={docs.map((t) => <Row key={t.wbs} name={t.name} late={isLate(t)} right={t.pr >= 1 ? 'ส่งแล้ว' : due(t)} />)} />
      )}
      {x && (d ? (
        <Card name="รับเงินแล้ว" fig={baht(x.got)} unit={`จาก ${baht(x.value)} บาท`} part={x.value ? x.got / x.value : 0} press={may && !!x.lines?.some((l) => l.left > 0)}
          rows={x.lines?.map((l, _, all) => (
            <Row key={l.stage} name={l.line.note || (all.length > 1 ? `งวดที่ ${fmtN(l.n)}` : 'งวดเดียว')} sub={<SubBits w={[l.code, payWords(l, today)]} />} right={baht(l.amt)} late={l.lateDays > 0}
              act={may && l.left > 0 && <button type="button" className="lnk" aria-label={`บันทึกรับเงิน ${l.code}`} onClick={() => open(`recv:${l.stage}`)}>บันทึกรับเงิน</button>} />
          ))}>
          {!x.lines && <>งานนี้ยังไม่ได้แบ่งงวดชำระ{may && <> <button type="button" className="lnk" onClick={() => open('edit')}>ตั้งงวดชำระ</button></>}</>}
        </Card>
      ) : (
        <Card name="มูลค่างาน" fig={x.value ? baht(x.value) : 'ยังไม่ระบุ'} unit={x.value ? 'บาท' : undefined}>ผูกกับงานใน Sales Tracker แล้วจะเห็นงวดชำระและเงินที่รับ <JobLink rec={rec} ask="เลือกงาน" /></Card>
      ))}
    </div>
  );
}
