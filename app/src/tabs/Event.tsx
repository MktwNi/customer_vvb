import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { scrollTop, useApp, useEngineVersion } from '../state';
import { Bits } from '../components/Bits';
import { Icon } from '../components/icons';
import { Kpi, Segmented, Status, type StatusKind } from '../components/ui';
import { commitFocus, isTopDialog, useDialog } from '../components/useDialog';
import { ProjTimeline, SpanPick, TaskRow, type GanttSpan } from './ConsultPages';
import { dashTodo, dueWords, projectView, taskState, type Project, type TaskState } from '../lib/consult';
import { TH_M, addDays, daysBetween, dmTh, dow, downloadBlob, fmtN, isoTh, stampTh, todayISO } from '../lib/format';
import {
  ASSET_STAGES, ASSET_STAGE_TH, LEAD_TH, MAT_KIND_TH, MAT_WHEN_TH, MODE_TH, PAY_TH, RUN_PLAN, RUN_TH, SAMPLE_ASSETS, SAMPLE_CAMPAIGNS, SAMPLE_COURSES, SAMPLE_FUNNEL,
  SAMPLE_LEADS, SAMPLE_MATS, SAMPLE_PROMO, SAMPLE_SOURCES, assetPromo, nextStage, orderCounts, perSeat, sampleOrders, samplePlans, sampleRuns, starterAssets, stepDates, tDay, tWords,
  type Asset, type AssetStage, type EvMode, type Lead, type Order, type PayState, type PromoItem, type Run, type RunStatus,
} from '../lib/event';
import { evShown, type EvPage, type EvTab } from '../lib/systems';
import {
  CLOSE_AT, OPEN_AT, addCheck, bareName, bkkHhmm, checkCsv, clearChecks, hhmm, inFor, inToday, loadChecks, normContact, onChecks, partAt, passLink, phoneTh,
  realLink, runDays, runPeople, twoParts, withPre, type CheckRec, type Seat,
} from '../lib/evCheckin';
import { QrCode } from '../components/QrCode';
import { DoorPoster } from './EvPoster';
import { CertScreen } from './EvCert';
import { CertAttach, CertView } from './EvCertFile';
import { GIVE_SUB, GiveBody } from './EvCertGive';
import { assetsOf, checkRecOf, checksOf, evData, ordersCsv, seenOf, type AssetRec, type RunRec } from '../lib/evStore';
import { attendRows, certCsv, passes, sessionsOf } from '../lib/evCert';
import { CONFIG } from '../lib/constants';
import { AssetForm, MatsEdit, NewRun, OrderForm, RunForm } from './EventEdit';
import { ImportPanel } from './EvImport';
import { ProgressLine } from '../components/ProgressLine';

/**
 * คอร์สอบรม & Event, a system of its own (lib/systems.ts; owner, Dec 2569: the training courses GCC runs, "มีคน
 * ลงทะเบียน มีคนเข้ามาอบรม มีการจัดที่นั่ง มีการวางเอกสาร มี QR Code ... online ด้วย ... อินโฟโปรโมท ยิงแอด"; the
 * prototype taken into the app: "ลองทำเข้า UAT ให้หน่อย"). Its menu (components/Sidebar EV_NAV) opens ภาพรวม, รุ่นอบรม
 * (a run with its tabs: ผู้สมัคร, การเข้าเรียน, ผังที่นั่ง, เอกสาร, หลังอบรม, Checklist และงบ, ตั้งค่ารุ่น), ปฏิทินอบรม
 * (and every run's plan on one time line), เช็กอินวันงาน, แผนโปรโมต, แคมเปญและลิงก์สมัคร, ผู้เรียนทั้งหมด,
 * ส่งต่อฝ่ายขาย and หลักสูตรและแม่แบบ.
 *
 * The team's runs (lib/evStore.ts, evrun/) for the accounts with ดูคอร์สอบรม (ev.view), made and changed with
 * แก้ไขคอร์สอบรม (ev.edit; tabs/EventEdit.tsx). With none yet every page is one quiet card that starts the first (EvEmpty;
 * owner, Dec 8 2569: no made-up data on the site, "เอาออกทุกระบบ"). The pages not kept yet (แคมเปญ, ส่งต่อฝ่ายขาย, หลักสูตร;
 * lib/systems.ts EV_DRAFT) are off the menu. `demo` draws every page on the sample runs (lib/event.ts), as designed, for
 * the tests and the next step of those pages; แผนโปรโมต keeps a run's pieces. A run's
 * plan is its checklist counted from its dates (runPlan), the same shape as a consulting project's, so Master Plan
 * reads it too.
 */
export function Event({ demo: demoOn = false }: { demo?: boolean } = {}) {
  const { engine: e, ui, set } = useApp();
  const ver = useEngineVersion();
  const today = todayISO();
  const canView = e.can('ev.view'), canEdit = e.can('ev.edit');
  const real = canView && e.evRuns().length > 0;
  const sample = useMemo(() => ({ runs: sampleRuns(today), plans: samplePlans(today), orders: sampleOrders() }), [today]);
  const data = useMemo(() => (real ? evData(e.ev, today) : sample), [ver, today, real, sample]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!canView) {
    // the module's own capability: an admin of a team script that does not know it yet is told what to do
    const oldScript = e.can('set.users');
    return (
      <section className="card cs-card cs-lock">
        <span className="cs-mark" aria-hidden="true"><Icon name="lock" /></span>
        <h1 id="page-title">คอร์สอบรม &amp; Event</h1>
        <p>
          {oldScript
            ? 'สคริปต์ของทีมยังไม่รู้จักสิทธิ์ ดูคอร์สอบรม: อัปเดต Code.gs แล้ว Deploy เวอร์ชันใหม่ ตามหัวข้อ อัปเดตสคริปต์: คอร์สอบรม ในคู่มือตั้งค่าสคริปต์ทีม'
            : 'หน้านี้เปิดได้เฉพาะบัญชีที่มีสิทธิ์ ดูคอร์สอบรม ขอสิทธิ์นี้ได้จากผู้ดูแลระบบ'}
        </p>
      </section>
    );
  }
  const page = demoOn ? ui.evPage : evShown(ui.evPage);
  const run = page === 'batches' && ui.evBatch ? data.runs.find((r) => r.id === ui.evBatch) || null : null;
  const openRun = (id: string | null, tab: EvTab = 'ov') => {
    set({ evPage: 'batches', evBatch: id, evTab: tab });
    scrollTop();
  };
  const goPage = (p: EvPage, run: string | null = null) => {
    set({ evPage: p, evBatch: run });
    scrollTop();
  };
  const onAdd = canEdit ? () => set({ evAdd: true }) : undefined;
  const ctx: Ctx = { today, ...data, real, canEdit, onAdd, openRun, goPage, pick: ui.evBatch };
  // the pages not kept yet show the sample runs, in either mode
  const demo: Ctx = { ...ctx, ...sample, real: false, canEdit: false, onAdd: undefined };
  const demoPage = page === 'ads' || page === 'leads' || page === 'courses';
  if (!real && !demoOn)
    return (
      <div className="ev">
        <EvEmpty onAdd={onAdd} />
        {ui.evAdd && canEdit && <NewRun onClose={() => set({ evAdd: false })} onMade={(id) => (set({ evAdd: false }), openRun(id))} />}
      </div>
    );
  return (
    <div className="ev">
      {!real ? (
        <div className="ev-sample" role="note">
          <span><b>ข้อมูลตัวอย่าง</b> ทีมยังไม่มีรุ่นอบรมจริง ทุกหน้าจึงแสดงรุ่นตัวอย่างไว้ให้ลองใช้ ชื่อบริษัท ผู้เรียน และตัวเลขทั้งหมดสมมติขึ้น{onAdd ? ' กด สร้างรุ่นใหม่ เพื่อเริ่มรุ่นจริง' : ''}</span>
          {onAdd && <button type="button" className="btn" onClick={onAdd}>สร้างรุ่นใหม่</button>}
        </div>
      ) : demoPage ? (
        <div className="ev-sample" role="note">
          <span><b>หน้านี้ยังเป็นตัวอย่าง</b> ยังไม่เก็บข้อมูลจริงของหน้านี้ รุ่นจริงของทีมอยู่ที่ รุ่นอบรม และ เช็กอินวันงาน</span>
        </div>
      ) : null}
      {page === 'dash' && <EvDash {...ctx} />}
      {page === 'batches' && (run ? <RunPage {...ctx} r={run} tab={ui.evTab} setTab={(t) => set({ evTab: t })} /> : <Runs {...ctx} />)}
      {page === 'cal' && <Calendar {...ctx} />}
      {page === 'checkin' && (real ? <RealCheckIn {...ctx} /> : <CheckIn {...ctx} />)}
      {page === 'promo' && <Promo {...(real ? ctx : demo)} />}
      {page === 'ads' && <Ads {...demo} />}
      {page === 'people' && <People {...ctx} />}
      {page === 'leads' && <Leads />}
      {page === 'courses' && <Courses {...demo} />}
      {ui.evAdd && canEdit && <NewRun onClose={() => set({ evAdd: false })} onMade={(id) => (set({ evAdd: false }), openRun(id))} />}
    </div>
  );
}

/** No run yet: one quiet card, สร้างรุ่นใหม่ for an account that may make one. */
function EvEmpty({ onAdd }: { onAdd?: () => void }) {
  return (
    <section className="card cs-card cs-lock cs-none ev-none" aria-labelledby="page-title">
      <span className="cs-mark" aria-hidden="true"><Icon name="ticket" /></span>
      <h1 id="page-title">ยังไม่มีรุ่นอบรม</h1>
      <p>{onAdd ? 'สร้างรุ่นแรกแล้วรับผู้สมัคร เช็กอิน และวางแผนโปรโมตได้ที่นี่' : 'เมื่อทีมสร้างรุ่นอบรม จะแสดงที่หน้านี้ การสร้างรุ่นต้องมีสิทธิ์ แก้ไขคอร์สอบรม'}</p>
      {onAdd && <button type="button" className="btn pri" onClick={onAdd}>สร้างรุ่นใหม่</button>}
    </section>
  );
}

export interface Ctx {
  today: string; runs: Run[]; plans: Project[]; orders: Order[];
  /** the team's runs (else the samples); this account may make and change them */
  real: boolean; canEdit: boolean; onAdd?: () => void;
  openRun: (id: string | null, tab?: EvTab) => void; goPage: (p: EvPage, run?: string | null) => void;
  /** the run a page was opened for (เช็กอินวันงาน from a run) */
  pick: string | null;
}

// ---------------------------------------------------------------- pieces

const RUN_KIND: Record<RunStatus, StatusKind> = { draft: 'todo', open: 'doing', full: 'wait', closed: 'wait', done: 'closed', cancel: 'closed' };
const PAY_KIND: Record<PayState, StatusKind> = { reg: 'todo', paid: 'done', wait: 'todo', cancel: 'closed' };
const TASK_KIND: Record<TaskState, StatusKind> = { done: 'done', late: 'urgent', going: 'doing', todo: 'todo' };
const TASK_TH: Record<TaskState, string> = { done: 'เสร็จ', late: 'เลยกำหนด', going: 'กำลังทำ', todo: 'ยังไม่เริ่ม' };
const MODE_CHIP: Record<EvMode, string> = { onsite: 'chip pick', online: 'chip info', hybrid: 'chip warn' };
const live = (r: Run) => r.status === 'open' || r.status === 'full' || r.status === 'closed';
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

/** "14–15 ม.ค. 2570", "4 มี.ค. 2570", "30 ม.ค. – 2 ก.พ. 2570": a run's days. */
export function spanTh(start: string, end: string) {
  if (start === end) return isoTh(start);
  if (start.slice(0, 7) === end.slice(0, 7)) return `${+start.slice(8)}–${isoTh(end)}`;
  return `${dmTh(start)} – ${isoTh(end)}`;
}
/** "อีก 40 วัน", "วันนี้", "จบไปแล้ว 3 วัน". */
export function whenWords(r: Pick<Run, 'start' | 'end'>, today: string) {
  if (today < r.start) return `อีก ${daysBetween(today, r.start)} วัน`;
  if (today <= r.end) return 'วันนี้';
  return `จบไปแล้ว ${daysBetween(r.end, today)} วัน`;
}

function Head({ title, sub, right, crumb }: { title: string; sub?: ReactNode; right?: ReactNode; crumb?: ReactNode }) {
  return (
    <div className="ev-h">
      <div className="ev-h-t">
        {crumb && <div className="ev-crumb">{crumb}</div>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {right && <div className="ev-acts">{right}</div>}
    </div>
  );
}
function Card({ title, sub, link, children, flush, id }: { title?: string; sub?: ReactNode; link?: ReactNode; children: ReactNode; flush?: boolean; id?: string }) {
  return (
    <section className={'card ev-card' + (flush ? ' flush' : '')} aria-labelledby={title ? id : undefined}>
      {title && (
        <div className="ev-sec">
          <h2 id={id}>{title}</h2>
          {sub && <span className="ev-sec-sub">{sub}</span>}
          {link && <span className="ev-sec-link">{link}</span>}
        </div>
      )}
      {children}
    </section>
  );
}
const Mode = ({ m }: { m: EvMode }) => <span className={MODE_CHIP[m]}>{MODE_TH[m]}</span>;
function Seats({ r }: { r: Run }) {
  return (
    <span className="ev-mt">
      <ProgressLine p={r.reg / r.seats} />
      <span>{fmtN(r.reg)}/{fmtN(r.seats)} | ชำระ {fmtN(r.paid)}</span>
    </span>
  );
}
function Bars({ rows, unit = '' }: { rows: [string, number][]; unit?: string }) {
  const max = Math.max(1, ...rows.map(([, v]) => v));
  return (
    <div className="ev-bars">
      {rows.map(([l, v]) => (
        <div className="ev-bar" key={l}>
          <span>{l}</span>
          <span className="ev-tr" aria-hidden="true"><i style={{ width: `${Math.max(2, (v / max) * 100)}%` }} /></span>
          <span className="ev-v">{fmtN(v)}{unit}</span>
        </div>
      ))}
    </div>
  );
}
/** A funnel: its first step as words (visits are many times the rest), the others as bars of the registrations, each
 *  with its share of them. */
function Funnel({ rows }: { rows: [string, number][] }) {
  const [[l0, v0], [l1, v1], ...rest] = rows;
  return (
    <div className="ev-stack">
      <p className="ev-note">{l0} <b className="ev-nm">{fmtN(v0)}</b> ครั้ง | {l1} {fmtN(v1)} คน ({((v1 / Math.max(1, v0)) * 100).toFixed(1)}%)</p>
      <div className="ev-bars">
        {[[l1, v1] as [string, number], ...rest].map(([l, v]) => (
          <div className="ev-bar" key={l}>
            <span>{l}</span>
            <span className="ev-tr" aria-hidden="true"><i style={{ width: `${Math.max(2, (v / Math.max(1, v1)) * 100)}%` }} /></span>
            <span className="ev-v">{fmtN(v)} | {pct(v, v1)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
function Check({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span className="ev-ck">
      <span className={'ev-ckb' + (on ? ' on' : '')} aria-hidden="true">{on && <Icon name="check" size={14} />}</span>
      <span>{children}<span className="sr-only">{on ? ' (ใช่)' : ' (ไม่)'}</span></span>
    </span>
  );
}
function DateBlock({ iso }: { iso: string }) {
  return (
    <span className="ev-date" aria-hidden="true">
      <b>{+iso.slice(8)}</b>
      <small>{TH_M[+iso.slice(5, 7) - 1]}</small>
    </span>
  );
}

// ---------------------------------------------------------------- ภาพรวม

function EvDash({ today, runs, plans, real, onAdd, openRun, goPage }: Ctx) {
  const open = runs.filter(live);
  const reg = open.reduce((n, r) => n + r.reg, 0), paid = open.reduce((n, r) => n + r.paid, 0);
  const got = open.reduce((n, r) => n + r.revenue, 0), due = open.reduce((n, r) => n + r.due, 0);
  const left = open.reduce((n, r) => n + Math.max(0, r.seats - r.reg), 0);
  const eb = open.map((r) => r.price.earlyEnd).filter((d) => d && d >= today).sort()[0];
  const won = SAMPLE_LEADS.filter((l) => l.state === 'won').length;
  const coming = runs.filter((r) => r.end >= today && r.status !== 'cancel').sort((a, b) => a.start.localeCompare(b.start));
  // late, then due in the next two weeks (a run's steps come a few at a time: a week ahead is often empty)
  const { late } = dashTodo(plans, today);
  const soon = plans
    .filter((p) => p.status === 'going')
    .flatMap((p) => p.phases.flatMap((ph) => ph.tasks.map((t) => ({ p, ph, t }))))
    .filter((x) => x.t.pr < 1 && x.t.end >= today && x.t.end <= addDays(today, 14))
    .sort((a, b) => a.t.end.localeCompare(b.t.end) || a.p.name.localeCompare(b.p.name, 'th'));
  const todo = [...late, ...soon];
  return (
    <>
      <Head
        title="ภาพรวมคอร์สอบรม"
        sub={`${isoTh(today)} | รุ่นที่เปิดรับสมัครและกำลังจะจัด และงานที่ต้องทำก่อนวันอบรม`}
        right={onAdd && <button type="button" className="btn pri" onClick={onAdd}>สร้างรุ่นใหม่</button>}
      />
      <div className={'kpis' + (real ? ' k3' : '')}>
        <Kpi hero label="ผู้สมัคร รุ่นที่เปิดอยู่" value={fmtN(reg)} unit="คน" foot={<>ชำระแล้ว <b>{fmtN(paid)}</b> | <span className="warn">ค้างจ่าย {fmtN(reg - paid)}</span></>} />
        <Kpi label="รายได้ที่รับแล้ว" value={fmtN(got)} unit="บาท" foot={<>รอรับ <b>{fmtN(due)}</b> บาท</>} />
        <Kpi label="ที่นั่งว่าง" value={fmtN(left)} unit="ที่" foot={<>จาก {fmtN(open.length)} รุ่น{eb && <> | <span className="bad">Early bird ปิดอีก {daysBetween(today, eb)} วัน</span></>}</>} />
        {!real && <Kpi label="Lead จากคอร์ส ปีนี้" value={fmtN(SAMPLE_LEADS.length)} unit="บริษัท" foot={<>ปิดดีลแล้ว <b>{fmtN(won)}</b> | <button type="button" className="lnk" onClick={() => goPage('leads')}>ดูทั้งหมด</button></>} />}
      </div>
      <div className="ev-g2">
        <Card title="รุ่นที่กำลังจะถึง" id="ev-coming" link={<button type="button" className="lnk" onClick={() => goPage('batches')}>ดูทุกรุ่น</button>}>
          {coming.length ? (
            <div className="ev-list">
              {coming.slice(0, 4).map((r) => (
                <button type="button" key={r.id} className="ev-li ev-li-btn" onClick={() => openRun(r.id)}>
                  <DateBlock iso={r.start} />
                  <span className="ev-grow">
                    <b className="ev-nm">{r.name}</b>
                    <small className="ev-t2">{spanTh(r.start, r.end)} | {r.venue} | {whenWords(r, today)}</small>
                  </span>
                  <Mode m={r.mode} />
                  <Seats r={r} />
                  <span className="ev-stw"><Status kind={RUN_KIND[r.status]}>{RUN_TH[r.status]}</Status></span>
                </button>
              ))}
            </div>
          ) : (
            <p className="ev-empty">ยังไม่มีรุ่นที่กำลังจะจัด{onAdd ? ' กด สร้างรุ่นใหม่ เพื่อตั้งรุ่นถัดไป' : ''}</p>
          )}
        </Card>
        <Card title="ต้องทำตอนนี้" id="ev-todo" sub="เลยกำหนด และครบกำหนดใน 14 วัน ทุกรุ่น">
          {todo.length ? (
            <div className="csx-list">
              {todo.slice(0, 6).map((x) => <TaskRow key={x.p.id + x.t.wbs} x={x} today={today} openP={(id) => openRun(id, 'task')} />)}
            </div>
          ) : (
            <p className="ev-empty">ไม่มีงานเลยกำหนดหรือครบกำหนดใน 14 วัน</p>
          )}
          {todo.length > 6 && <p className="ev-note">อีก {fmtN(todo.length - 6)} งาน ดูได้ที่ Checklist ของแต่ละรุ่น และใน Master Plan</p>}
        </Card>
      </div>
      {!real && (
        <div className="ev-g2e">
          <Card title="จากคนเห็นโฆษณา ถึงดีลที่ปรึกษา" id="ev-funnel" sub="รุ่นที่จบแล้วในปีนี้">
            <Funnel rows={SAMPLE_FUNNEL} />
          </Card>
          <Card title="ผู้สมัครมาจากไหน" id="ev-src" sub="รุ่นที่เปิดอยู่ | จากลิงก์และโค้ดส่วนลดแยกช่องทาง">
            <Bars rows={SAMPLE_SOURCES} unit=" คน" />
          </Card>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- รุ่นอบรม

type RunF = 'all' | 'open' | 'draft' | 'done';
function Runs({ today, runs, onAdd, openRun, goPage }: Ctx) {
  const [f, setF] = useState<RunF>('all');
  const n = (g: RunF) => runs.filter((r) => g === 'all' || (g === 'open' ? live(r) : g === 'draft' ? r.status === 'draft' : r.status === 'done')).length;
  const shown = runs.filter((r) => f === 'all' || (f === 'open' ? live(r) : f === 'draft' ? r.status === 'draft' : r.status === 'done'));
  return (
    <>
      <Head
        title="รุ่นอบรม"
        sub="หนึ่งแถวคือหนึ่งรุ่น กดเพื่อเปิดผู้สมัคร การเข้าเรียน ที่นั่ง เอกสาร และ Checklist ของรุ่น"
        right={
          <>
            <button type="button" className="btn" onClick={() => goPage('cal')}><Icon name="plan" size={18} />ปฏิทิน</button>
            {onAdd && <button type="button" className="btn pri" onClick={onAdd}>สร้างรุ่นใหม่</button>}
          </>
        }
      />
      <Segmented
        label="สถานะรุ่น"
        value={f}
        onChange={setF}
        options={[{ v: 'all', label: 'ทั้งหมด', n: n('all') }, { v: 'open', label: 'เปิดรับสมัคร', n: n('open') }, { v: 'draft', label: 'ร่าง', n: n('draft') }, { v: 'done', label: 'จบแล้ว', n: n('done') }]}
      />
      <div className="card ev-tw">
        <table className="ev-tbl ev-stk ev-stk-runs">
          <thead>
            <tr><th>รุ่น</th><th>วันที่</th><th>รูปแบบ</th><th>สถานที่</th><th>ที่นั่ง</th><th className="num">รายได้ (บาท)</th><th>สถานะ</th></tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="ev-click" onClick={() => openRun(r.id)}>
                <td><button type="button" className="lnk ev-nm" onClick={(ev) => (ev.stopPropagation(), openRun(r.id))}>{r.name}</button><small className="ev-t2">{r.code}</small></td>
                <td>{spanTh(r.start, r.end)}<small className="ev-t2">{whenWords(r, today)}</small></td>
                <td><Mode m={r.mode} /></td>
                <td>{r.venue}</td>
                <td><Seats r={r} /></td>
                <td className="num"><span className="ev-ph">รายได้ </span>{fmtN(r.revenue)}<span className="ev-ph"> บาท</span></td>
                <td><Status kind={RUN_KIND[r.status]}>{RUN_TH[r.status]}</Status></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="ev-empty ev-pad">ไม่มีรุ่นในกลุ่มนี้</p>}
      </div>
    </>
  );
}

const TABS: [EvTab, string][] = [['ov', 'ภาพรวม'], ['reg', 'ผู้สมัคร'], ['att', 'การเข้าเรียน'], ['seat', 'ผังที่นั่ง'], ['doc', 'เอกสาร'], ['post', 'หลังอบรม'], ['task', 'Checklist และงบ'], ['set', 'ตั้งค่ารุ่น']];
/** A team's run: no หลังอบรม (not kept yet) and no budget (not kept yet) */
const TABS_REAL: [EvTab, string][] = [['ov', 'ภาพรวม'], ['reg', 'ผู้สมัคร'], ['att', 'การเข้าเรียน'], ['seat', 'ผังที่นั่ง'], ['doc', 'เอกสาร'], ['post', 'หลังอบรม'], ['task', 'Checklist'], ['set', 'ตั้งค่ารุ่น']];

export function RunPage(props: Ctx & { r: Run; tab: EvTab; setTab: (t: EvTab) => void }) {
  const { r, tab: tab0, setTab, today, openRun, goPage, plans, orders, real, canEdit } = props;
  const { engine: e } = useApp();
  const rec = real ? (e.ev[r.id] as RunRec | undefined) : undefined;
  const tabs = rec ? TABS_REAL : TABS;
  const tab = tabs.some(([k]) => k === tab0) ? tab0 : 'ov';
  const plan = plans.find((p) => p.id === r.id)!;
  const os = orders.filter((o) => o.run === r.id);
  const open = projectView(plan, today);
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(`https://gcc.example/course/${r.code.toLowerCase()}?utm_source=share`).catch(() => undefined);
    setCopied(true);
  };
  const n: Partial<Record<EvTab, number>> = { reg: r.reg, task: open.total - open.done };
  return (
    <>
      <Head
        crumb={<><button type="button" className="lnk" onClick={() => openRun(null)}>รุ่นอบรม</button> / {r.code}</>}
        title={r.name}
        sub={<>{spanTh(r.start, r.end)} | {r.time} | {r.venue} | {whenWords(r, today)}{rec && <> <Status kind={RUN_KIND[r.status]}>{RUN_TH[r.status]}</Status></>}</>}
        right={
          rec ? (
            <>
              <button type="button" className="btn" onClick={() => goPage('promo', r.id)}><Icon name="mega" size={18} />แผนโปรโมต</button>
              <button type="button" className="btn" onClick={() => goPage('checkin', r.id)}><Icon name="qr" size={18} />เปิดหน้าเช็กอิน</button>
            </>
          ) : (
            <>
              <button type="button" className="btn" onClick={copy}><Icon name="link" size={18} />{copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์สมัคร'}</button>
              <button type="button" className="btn" onClick={() => goPage('checkin')}><Icon name="qr" size={18} />เปิดหน้าเช็กอิน</button>
              <button type="button" className="btn pri" onClick={() => goPage('promo')}>แผนโปรโมต</button>
            </>
          )
        }
      />
      <div className="utabs" role="tablist" aria-label="ส่วนของรุ่น">
        {tabs.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {l}
            {n[k] != null && n[k]! > 0 && <span className="n">{fmtN(n[k]!)}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="ev-panel">
        {tab === 'ov' && <RunOverview r={r} rec={rec} os={os} plan={plan} today={today} setTab={setTab} goCheckin={() => goPage('checkin', r.id)} />}
        {tab === 'reg' && <Registrations r={r} os={os} rec={rec} canEdit={canEdit} />}
        {tab === 'att' && (rec ? <RealAttendance r={r} os={os} today={today} goCheckin={() => goPage('checkin', r.id)} /> : <Attendance r={r} os={os} today={today} goPage={goPage} />)}
        {tab === 'seat' && <SeatPlan r={r} os={os} real={!!rec} />}
        {tab === 'doc' && (rec ? <RealDocs r={r} rec={rec} /> : <Docs r={r} today={today} />)}
        {tab === 'post' && (rec ? <RealAfterRun r={r} os={os} today={today} /> : <AfterRun r={r} today={today} />)}
        {tab === 'task' && <Checklist r={r} plan={plan} today={today} real={!!rec} canEdit={canEdit} />}
        {tab === 'set' && (rec ? <RunForm key={rec.id} rec={rec} onDeleted={() => openRun(null)} /> : <RunSettings r={r} />)}
      </div>
    </>
  );
}

function NoOrders({ real }: { real?: boolean }) {
  return <p className="ev-empty card ev-card">{real ? 'รุ่นนี้ยังไม่มีผู้สมัคร ใส่รายชื่อได้ที่แท็บ ผู้สมัคร' : 'รุ่นตัวอย่างนี้ไม่มีรายชื่อผู้สมัคร ดูตัวอย่างรายชื่อได้ที่ CFO พื้นฐาน รุ่น 5'}</p>;
}

/**
 * A team's run, step by step to its day (owner: "งานทั้งหมดผมต้องการที่เป็นขั้นตอน ... เข้าใจง่าย เข้าถึงง่าย"): each
 * step done or not from the run itself, the next one marked, each with the tab where it is done.
 */
function RunSteps({ r, rec, os, today, setTab, goCheckin }: { r: Run; rec: RunRec; os: Order[]; today: string; setTab: (t: EvTab) => void; goCheckin: () => void }) {
  const { engine: e } = useApp();
  const checks = Object.keys(e.ev).some((k) => k.startsWith(r.id + '/c.'));
  const steps: { t: string; sub: string; done: boolean; go: () => void; b: string }[] = [
    { t: 'ตั้งรุ่น', sub: 'วัน เวลา สถานที่ ที่นั่ง และราคา', done: true, go: () => setTab('set'), b: 'ตั้งค่ารุ่น' },
    { t: 'เปิดรับสมัคร', sub: 'เปลี่ยนสถานะรุ่นจาก ร่าง เป็น เปิดรับสมัคร', done: r.status !== 'draft', go: () => setTab('set'), b: 'เปลี่ยนสถานะ' },
    { t: 'ใส่รายชื่อผู้สมัคร', sub: 'ทีละรายหรือนำเข้าจาก Excel พร้อมเบอร์มือถือหรืออีเมลของแต่ละคน ใช้ค้นหาชื่อตอนเช็กอิน', done: os.length > 0, go: () => setTab('reg'), b: 'ผู้สมัคร' },
    { t: 'ใส่เอกสารประกอบการบรรยาย', sub: 'ลิงก์สไลด์และ Workbook ผู้เรียนเปิดได้หลังเช็กอิน', done: (rec.mats?.length || 0) > 0, go: () => setTab('doc'), b: 'เอกสาร' },
    { t: 'ซ้อมเช็กอินด้วยมือถือ', sub: 'เปิดโหมดซ้อมที่ตั้งค่ารุ่น ลองสแกน QR แล้วยกเลิกเช็กอินที่ซ้อม', done: checks || today >= r.start, go: () => setTab('set'), b: 'โหมดซ้อม' },
    { t: 'วันอบรม: เปิดจอ QR หน้าห้อง', sub: 'ผู้เรียนสแกนเช็กอินเอง ยอดขึ้นที่หน้าเช็กอินวันงาน', done: today > r.end, go: goCheckin, b: 'หน้าเช็กอิน' },
  ];
  const next = steps.findIndex((x) => !x.done);
  return (
    <Card title="เตรียมรุ่นนี้ทีละขั้น" id="ev-steps" sub={next < 0 ? 'ครบทุกขั้นแล้ว' : `ทำแล้ว ${fmtN(next < 0 ? steps.length : steps.filter((x) => x.done).length)} จาก ${fmtN(steps.length)} ขั้น`}>
      <ol className="ev-rsteps">
        {steps.map((x, i) => (
          <li key={x.t} className={x.done ? 'done' : i === next ? 'now' : ''} aria-current={i === next ? 'step' : undefined}>
            <span className="ev-rs-n" aria-hidden="true">{x.done ? <Icon name="check" size={14} /> : i + 1}</span>
            <span className="ev-grow">
              <b className="ev-nm">{x.t}</b>
              <small className="ev-t2">{x.sub}</small>
            </span>
            <span className="sr-only">{x.done ? '(ทำแล้ว)' : i === next ? '(ขั้นถัดไป)' : ''}</span>
            <button type="button" className={i === next ? 'btn sm pri' : 'lnk'} onClick={x.go}>{x.b}</button>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function RunOverview({ r, rec, os, plan, today, setTab, goCheckin }: { r: Run; rec?: RunRec; os: Order[]; plan: Project; today: string; setTab: (t: EvTab) => void; goCheckin: () => void }) {
  const cost = r.budget.reduce((n, b) => n + b.actual, 0);
  const each = r.price.normal || 1;
  const even = Math.ceil(r.budget.reduce((n, b) => n + b.plan, 0) / each);
  const c = orderCounts(os);
  const noEn = os.flatMap((o) => o.people).filter((p) => !p.en).length;
  // only what needs chasing: a zero row is noise, and none at all says so plainly
  const follow = ([
    [noEn, 'wait', 'ยังไม่กรอกชื่อภาษาอังกฤษ', `${fmtN(noEn)} คน | ใช้ในใบประกาศ`],
    [c.wait, 'wait', 'Waitlist รอที่นั่ง', `${fmtN(c.wait)} คน`],
  ] as const).filter(([n]) => n > 0).map(([, k, a, b]) => [k, a, b] as const);
  const v = projectView(plan, today);
  const days = [...new Set(r.agenda.map((a) => a.day))].filter((d) => d <= Math.max(1, daysBetween(r.start, r.end) + 1));
  return (
    <div className="ev-stack">
      <div className={'kpis' + (rec ? ' k3' : '')}>
        <Kpi hero label="ผู้สมัคร" value={fmtN(r.reg)} unit={`/ ${fmtN(r.seats)} ที่`} foot={<>ชำระแล้ว <b>{fmtN(r.paid)}</b> | <span className="warn">ค้างจ่าย {fmtN(r.reg - r.paid)}</span></>} />
        <Kpi label="รายได้ที่รับแล้ว" value={fmtN(r.revenue)} unit="บาท" foot={<>รอรับ <b>{fmtN(r.due)}</b> บาท</>} />
        {!rec && <Kpi label="ต้นทุนถึงวันนี้" value={fmtN(cost)} unit="บาท" foot={<>จุดคุ้มทุน <b>{fmtN(even)} คน</b> | {r.paid >= even ? <span className="ok">ผ่านแล้ว</span> : <span className="warn">ยังขาด {fmtN(even - r.paid)} คน</span>}</>} />}
        <Kpi label="คาดว่ามาจริง" value={`~${fmtN(Math.round(r.reg * 0.83))}`} unit="คน" foot="ใช้อัตราไม่มา 17% ของคอร์สเสียเงิน" />
      </div>
      <div className="ev-g2">
        {rec ? <RunSteps r={r} rec={rec} os={os} today={today} setTab={setTab} goCheckin={goCheckin} /> : (
        <Card title="กำหนดการ" id="ev-agenda" link={<button type="button" className="lnk" onClick={() => setTab('set')}>แก้ไข</button>}>
          <div className="ev-list ev-agenda">
            {days.map((d) => (
              <div key={d} className="ev-day">
                <span className="chip pick">วันที่ {d} | {dmTh(addDays(r.start, d - 1))}</span>
                {r.agenda.filter((a) => a.day === d).map((a) => (
                  <div className="ev-li" key={a.time + a.title}>
                    <span className="ev-tm">{a.time}</span>
                    <span className="ev-grow">{a.title}{a.who && <small className="ev-t2">{a.who}</small>}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Card>
        )}
        <div className="ev-stack">
          <Card title="ต้องตาม" id="ev-follow">
            {follow.length ? (
              <div className="ev-list">
                {follow.map(([k, a, b]) => (
                  <div className="ev-li" key={a}>
                    <span className="ev-grow"><Status kind={k}>{a}</Status><small className="ev-t2">{b}</small></span>
                    <button type="button" className="lnk" onClick={() => setTab('reg')}>ดู</button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="ev-empty">ยังไม่มีเรื่องต้องตาม</p>
            )}
          </Card>
          <Card title="แผนงานของรุ่น" id="ev-plan" sub={`เสร็จ ${fmtN(v.done)} จาก ${fmtN(v.total)} งาน`} link={<button type="button" className="lnk" onClick={() => setTab('task')}>Checklist</button>}>
            <div className="ev-list">
              {v.phases.map((ph) => (
                <div className="ev-li" key={ph.no}>
                  <span className="ev-grow"><b className="ev-nm">{ph.no}. {ph.name}</b><small className="ev-t2">{tWords(ph.from, r.start, r.end)} ถึง {tWords(ph.to, r.start, r.end)} | {dmTh(ph.from)} ถึง {dmTh(ph.to)}</small></span>
                  <Status kind={ph.state === 'done' ? 'done' : ph.state === 'now' ? 'doing' : 'todo'}>{ph.state === 'done' ? 'เสร็จ' : ph.state === 'now' ? `${pct(ph.pct, 1)}%` : 'ยังไม่เริ่ม'}</Status>
                </div>
              ))}
            </div>
            {v.late.length > 0 && <p className="ev-note bad">เลยกำหนด {fmtN(v.late.length)} งาน: {v.late.map((t) => `${t.wbs} ${t.name}`).join(', ')}</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}

type RegF = 'all' | 'due' | 'paid' | 'wait';
/** ผู้สมัคร: one row a payer. A team's run: added and changed in a panel (tabs/EventEdit.tsx OrderForm), downloaded as
 *  a CSV; a sample run's open read-only. */
function Registrations({ r, os, rec, canEdit }: { r: Run; os: Order[]; rec?: RunRec; canEdit: boolean }) {
  const [f, setF] = useState<RegF>('all');
  // the payer open: its id, '' for a new one (a team's run only)
  const [openId, setOpenId] = useState<string | null>(null);
  const edit = !!rec && canEdit;
  // นำเข้าจาก Excel: its panel open, and what the last import added (said above the list until another change)
  const [imp, setImp] = useState(false);
  const [added, setAdded] = useState<{ people: number; orders: number } | null>(null);
  const o = openId ? os.find((x) => x.id === openId) || null : null;
  const importer = imp && edit && (
    <ImportPanel
      run={r.id}
      price={r.price.normal}
      others={os}
      onClose={() => setImp(false)}
      onDone={(m) => {
        setImp(false);
        setAdded(m);
        setF('all');
      }}
    />
  );
  const openImp = () => {
    setAdded(null);
    setImp(true);
  };
  const panel =
    openId == null ? null : edit && (openId === '' || o) ? (
      <OrderForm run={r.id} price={r.price.normal} hybrid={r.mode === 'hybrid'} o={o} others={os.filter((x) => x.id !== openId)} onClose={() => setOpenId(null)} />
    ) : o ? (
      <OrderPanel o={o} real={!!rec} onClose={() => setOpenId(null)} />
    ) : null;
  if (!os.length)
    return rec ? (
      <section className="card ev-card ev-first">
        <b className="ev-nm">ยังไม่มีผู้สมัคร</b>
        <p className="ev-note">ใส่รายชื่อทีละผู้จ่ายเงิน (บริษัทหรือบุคคล) หรือนำเข้าทั้งรายชื่อจากไฟล์ Excel พร้อมเบอร์มือถือหรืออีเมลของผู้เรียนแต่ละคน ผู้เรียนใช้เบอร์หรืออีเมลนี้ค้นหาชื่อตอนสแกน QR หน้าห้อง</p>
        {edit && (
          <div className="ev-acts">
            <button type="button" className="btn pri" onClick={() => setOpenId('')}><Icon name="plus" size={18} />เพิ่มผู้สมัคร</button>
            <button type="button" className="btn" onClick={openImp}><Icon name="upload" size={18} />นำเข้าจาก Excel</button>
          </div>
        )}
        {panel}
        {importer}
      </section>
    ) : (
      <NoOrders />
    );
  const c = orderCounts(os);
  const keep = (o: Order) =>
    f === 'all' ? o.pay !== 'wait' && o.pay !== 'cancel' : f === 'due' ? o.pay === 'reg' : f === 'paid' ? o.pay === 'paid' : o.pay === 'wait';
  const shown = os.filter(keep);
  const csv = () => downloadBlob(new Blob(['\ufeff' + ordersCsv(os, PAY_TH)], { type: 'text/csv;charset=utf-8' }), `ผู้สมัคร_${r.name}.csv`);
  return (
    <div className="ev-stack">
      <div className="pg-row">
        <Segmented
          label="ผู้สมัคร"
          value={f}
          onChange={setF}
          options={[
            { v: 'all', label: 'ทั้งหมด', n: c.all },
            { v: 'due', label: 'ค้างจ่าย', n: c.due, od: true },
            { v: 'paid', label: 'ชำระแล้ว', n: c.paid },
            { v: 'wait', label: 'Waitlist', n: c.wait },
          ]}
        />
        <div className="ev-acts">
          {rec ? (
            <>
              <button type="button" className="btn sm" onClick={csv}><Icon name="download" size={18} />ดาวน์โหลดรายชื่อ</button>
              {edit && <button type="button" className="btn sm" onClick={openImp}><Icon name="upload" size={18} />นำเข้าจาก Excel</button>}
              {edit && <button type="button" className="btn pri sm" onClick={() => setOpenId('')}><Icon name="plus" size={18} />เพิ่มผู้สมัคร</button>}
            </>
          ) : (
            <>
              <button type="button" className="btn sm" disabled title="ใช้ได้เมื่อระบบเก็บรุ่นจริง"><Icon name="download" size={18} />ส่งออก</button>
              <button type="button" className="btn sm" disabled title="ใช้ได้เมื่อระบบเก็บรุ่นจริง">ส่งอีเมลยืนยันและวิธีเช็กอิน</button>
            </>
          )}
        </div>
      </div>
      {added && (
        <p className="ev-ok ev-added" role="status">
          นำเข้าแล้ว {fmtN(added.people)} คน เป็น {fmtN(added.orders)} รายการผู้จ่ายเงิน สถานะ สมัครแล้ว เมื่อได้รับเงินแล้ว กดแถวนั้นเพื่อเปลี่ยนเป็น ชำระแล้ว
          <button type="button" className="lnk" onClick={() => setAdded(null)}>ปิด</button>
        </p>
      )}
      <div className="card ev-tw">
        <table className="ev-tbl ev-stk ev-stk-reg">
          <thead>
            <tr><th>ผู้จ่าย</th><th>ผู้เรียน</th><th className="num">ยอด (บาท)</th><th>มาจาก</th><th>สถานะ</th></tr>
          </thead>
          <tbody>
            {shown.map((x) => (
              <tr key={x.id} className="ev-click" onClick={() => setOpenId(x.id)}>
                <td>
                  <button type="button" className="lnk ev-nm" onClick={(ev) => (ev.stopPropagation(), setOpenId(x.id))}>{x.payer}</button>
                  <small className="ev-t2">{rec ? (x.juristic ? 'นิติบุคคล' : 'บุคคลธรรมดา') : x.gcc || (x.juristic ? <span className="ev-warn">ยังไม่ผูกกับฐานลูกค้า</span> : 'บุคคลธรรมดา')}</small>
                </td>
                <td>{fmtN(x.people.length)} คน</td>
                <td className="num">{fmtN(x.amount)}<span className="ev-ph"> บาท</span></td>
                <td className={x.src ? undefined : 'ev-ph-no'}>{x.src ? <><span className="ev-ph">มาจาก </span>{x.src}</> : '—'}</td>
                <td><Status kind={PAY_KIND[x.pay]}>{PAY_TH[x.pay]}</Status></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="ev-empty ev-pad">ไม่มีผู้สมัครในกลุ่มนี้</p>}
      </div>
      <p className="ev-note">
        {rec
          ? `หนึ่งแถวคือหนึ่งผู้จ่ายเงิน (บริษัทหรือบุคคล) กดแถวเพื่อ${edit ? 'ดูและแก้' : 'ดู'}ผู้เรียน การชำระเงิน และความยินยอม | Waitlist และยกเลิก ไม่นับเป็นผู้สมัคร และเช็กอินด้วย QR ไม่ได้`
          : `หนึ่งแถวคือหนึ่งผู้จ่ายเงิน (บริษัทหรือบุคคล) กดแถวเพื่อดูผู้เรียน การชำระเงิน และความยินยอม PDPA | ตัวอย่างนี้แสดงผู้สมัครบางส่วน ${fmtN(c.all)} จาก ${fmtN(r.reg)} คนของ ${r.name}`}
      </p>
      {panel}
      {importer}
    </div>
  );
}

function OrderPanel({ o, real, onClose }: { o: Order; real?: boolean; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useDialog(ref, { focus: 'dialog' });
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const kd = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !isTopDialog(ref.current)) return;
      ev.stopPropagation();
      commitFocus();
      close.current();
    };
    document.addEventListener('keydown', kd, true);
    return () => document.removeEventListener('keydown', kd, true);
  }, []);
  return (
    <>
      <div className="ev-dr-back" onClick={onClose} />
      <aside ref={ref} className="ev-drawer" role="dialog" aria-modal="true" aria-label={o.payer} tabIndex={-1}>
        <div className="ev-dr-h">
          <div className="ev-grow">
            <b className="ev-dr-t">{o.payer}</b>
            <small className="ev-t2">{real ? (o.juristic ? 'นิติบุคคล' : 'บุคคลธรรมดา') : o.gcc || 'ยังไม่ผูกกับฐานลูกค้า'} | {fmtN(o.people.length)} คน | {fmtN(o.amount)} บาท</small>
          </div>
          <button type="button" className="dlg-x" onClick={onClose} aria-label="ปิด"><Icon name="close" size={18} /></button>
        </div>
        <div className="ev-dr-b">
          <div>
            <h3 className="ev-h3">ผู้เรียน</h3>
            <div className="ev-list">
              {o.people.map((p) => (
                <div className="ev-li" key={p.id || p.name}>
                  <span className="ev-ava" aria-hidden="true">{p.name.replace('คุณ', '').trim().slice(0, 1)}</span>
                  <span className="ev-grow">
                    <b className="ev-nm">{withPre(p.pre, p.name)}</b>
                    <small className="ev-t2">{[p.role, real && phoneTh(p.phone), real && p.email].filter(Boolean).join(' | ')}{p.role || real ? ' | ' : ''}ใบประกาศ: {p.en || <span className="ev-warn">ยังไม่กรอกชื่อภาษาอังกฤษ</span>}{p.online ? ' | เรียนออนไลน์' : ''}</small>
                  </span>
                  <span className="chip">{p.table ? `โต๊ะ ${p.table}` : 'ยังไม่จัดที่นั่ง'}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="ev-box">
            <h3 className="ev-h3">การชำระเงิน</h3>
            <dl className="ev-kv">
              <dt>ยอดเงิน</dt><dd>{fmtN(o.amount)} บาท</dd>
              <dt>สถานะ</dt><dd><Status kind={PAY_KIND[o.pay]}>{PAY_TH[o.pay]}</Status></dd>
              <dt>มาจาก</dt><dd>{o.src || '—'}</dd>
            </dl>
          </div>
          <div className="ev-box">
            <h3 className="ev-h3">ความยินยอม (PDPA)</h3>
            <div className="ev-cks">
              <Check on={o.consent.course}>ใช้ข้อมูลเพื่อจัดอบรมและออกใบประกาศ</Check>
              <Check on={o.consent.news}>รับข่าวคอร์สถัดไปทางอีเมลหรือ LINE</Check>
              <Check on={o.consent.sales}>ให้ฝ่ายขายติดต่อเรื่องที่ปรึกษาหรือทวนสอบ</Check>
            </div>
            {!real && <small className="ev-t2">บันทึกจากหน้าสมัคร พร้อมฉบับของข้อความยินยอม</small>}
          </div>
          <p className="ev-note">{real ? 'แก้ผู้สมัครได้เมื่อมีสิทธิ์ แก้ไขคอร์สอบรม' : 'เปลี่ยนตัวผู้เรียน โอนไปรุ่นถัดไป และยกเลิกหรือคืนเงิน ทำได้เมื่อระบบเก็บรุ่นจริง'}</p>
        </div>
      </aside>
    </>
  );
}

const SESSIONS = (r: Run) => {
  const days = daysBetween(r.start, r.end) + 1;
  const half = r.hours <= 3;
  return Array.from({ length: days }, (_, i) => (half ? [`วัน ${i + 1}`] : [`วัน ${i + 1} เช้า`, `วัน ${i + 1} บ่าย`])).flat();
};
/** A sample attendance: the same for the same person (made from their name), some late, one out early, one online. */
function sampleAtt(name: string, k: number, online: boolean): { cells: string[]; pct: number } {
  const seed = [...name].reduce((n, ch) => n + ch.charCodeAt(0), 0);
  const cells = Array.from({ length: k }, (_, i) => {
    if (online) return `${(2.6 + ((seed + i) % 6) / 10).toFixed(1)} ชม.`;
    const v = (seed + i * 7) % 13;
    return v === 0 ? 'ขาด' : v === 1 ? 'สาย 09:22' : v === 2 && i % 2 === 1 ? 'ออก 14:30' : `${i % 2 ? '12' : '08'}:${String(35 + (v % 25)).padStart(2, '0')}`;
  });
  const miss = cells.filter((c) => c === 'ขาด').length, part = cells.filter((c) => c.startsWith('สาย') || c.startsWith('ออก')).length;
  return { cells, pct: Math.round(100 - (miss * 100) / k - (part * 12) / k) };
}

function Attendance({ r, os, today, goPage }: { r: Run; os: Order[]; today: string; goPage: (p: EvPage) => void }) {
  const ss = SESSIONS(r);
  const [s, setS] = useState('all');
  if (!os.length) return <NoOrders />;
  const ppl = os.filter((o) => o.pay !== 'wait' && o.pay !== 'cancel').flatMap((o) => o.people.map((p) => ({ ...p, co: o.payer.replace(/^บริษัท |จำกัด.*$/g, '').trim() })));
  const rows = ppl.map((p) => ({ p, a: sampleAtt(p.name, ss.length, !!p.online) }));
  const at = (i: number) => rows.filter((x) => x.a.cells[i] !== 'ขาด').length;
  const pass = rows.filter((x) => x.a.pct >= r.certPct).length;
  return (
    <div className="ev-stack">
      {today < r.start && <p className="ev-note">ตารางนี้เติมเองจากการเช็กอินและรายงาน Zoom ในวันอบรม ภาพนี้แสดงตัวอย่างหน้าตา</p>}
      <div className="pg-row">
        <Segmented label="ช่วงอบรม" value={s} onChange={setS} options={[{ v: 'all', label: 'ทุกช่วง' }, ...ss.map((x, i) => ({ v: String(i), label: x }))]} />
        <div className="ev-acts">
          <button type="button" className="btn sm" disabled title="ใช้ได้เมื่อระบบเก็บรุ่นจริง">นำเข้ารายงาน Zoom หรือ Teams</button>
          <button type="button" className="btn pri sm" onClick={() => goPage('checkin')}><Icon name="qr" size={18} />เปิดหน้าเช็กอิน</button>
        </div>
      </div>
      <div className="kpis">
        <Kpi hero label={`มาแล้ว | ${s === 'all' ? ss[0] : ss[+s]}`} value={fmtN(at(s === 'all' ? 0 : +s))} unit={`/ ${fmtN(rows.length)}`} foot={<>ยังไม่มา <b>{fmtN(rows.length - at(s === 'all' ? 0 : +s))}</b></>} />
        <Kpi label={`ผ่านเกณฑ์ ${r.certPct}%`} value={fmtN(pass)} unit="คน" foot={<>ไม่ถึงเกณฑ์ <b>{fmtN(rows.length - pass)}</b> คน</>} />
        <Kpi label="Walk-in" value="1" unit="คน" foot="ชำระหน้างาน" />
        <Kpi label="เรียนออนไลน์" value={fmtN(rows.filter((x) => x.p.online).length)} unit="คน" foot="นับชั่วโมงจากรายงาน Zoom" />
      </div>
      <div className="card ev-tw">
        <table className="ev-tbl ev-mx">
          <thead>
            <tr><th>ผู้เรียน</th><th>บริษัท</th>{ss.map((x, i) => (s === 'all' || +s === i) && <th key={x} className="c">{x}</th>)}<th className="num">เข้าเรียน</th><th>ใบประกาศ</th></tr>
          </thead>
          <tbody>
            {rows.map(({ p, a }) => (
              <tr key={p.name}>
                <td className="ev-nm">{p.name}{p.online && <small className="ev-t2">Zoom</small>}</td>
                <td>{p.co}</td>
                {a.cells.map((c, i) => (s === 'all' || +s === i) && <td key={i} className={'c ' + (c === 'ขาด' ? 'x' : c.startsWith('สาย') || c.startsWith('ออก') ? 'w' : 'y')}>{c}</td>)}
                <td className="num">{a.pct}%</td>
                <td><Status kind={a.pct >= r.certPct ? 'done' : 'urgent'}>{a.pct >= r.certPct ? 'ผ่าน' : `ไม่ถึง ${r.certPct}%`}</Status></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** A team's run's sessions: each day, morning and afternoon (one a day when the run is 3 hours or less). */
/**
 * การเข้าเรียน of a team's run, from its check-ins (lib/evStore.ts checksOf): each attendee's time in each session, ขาด
 * for a session that has passed without one; walk-ins (registered at the door) after them. The certificate's line
 * (certPct of the sessions) is said once the run is over.
 */
function RealAttendance({ r, os, today, goCheckin }: { r: Run; os: Order[]; today: string; goCheckin: () => void }) {
  const { engine: e } = useApp();
  const ss = sessionsOf(r);
  const [s, setS] = useState('all');
  const rows = attendRows(e.ev, r, os, today);
  const walks = rows.filter((x) => x.walk);
  const over = today > r.end;
  const si = s === 'all' ? Math.max(0, ss.findIndex((x) => x.date >= today)) : +s;
  const at = (i: number) => rows.filter((x) => x.cells[i] !== 'ขาด' && x.cells[i] !== '—').length;
  const pass = rows.filter((x) => x.pct >= r.certPct).length;
  if (!rows.length) return <NoOrders real />;
  return (
    <div className="ev-stack">
      {today < r.start && <p className="ev-note">ตารางนี้เติมเองจากการเช็กอินในวันอบรม ทั้งผู้เรียนที่สแกน QR เองและที่ทีมเช็กอินให้</p>}
      <div className="pg-row">
        <Segmented label="ช่วงอบรม" value={s} onChange={setS} options={[{ v: 'all', label: 'ทุกช่วง' }, ...ss.map((x, i) => ({ v: String(i), label: x.label }))]} />
        <div className="ev-acts">
          <button type="button" className="btn pri sm" onClick={goCheckin}><Icon name="qr" size={18} />เปิดหน้าเช็กอิน</button>
        </div>
      </div>
      <div className="kpis k3">
        <Kpi hero label={`มาแล้ว | ${ss[si].label}`} value={fmtN(at(si))} unit={`/ ${fmtN(rows.length)}`} foot={<>ยังไม่มา <b>{fmtN(rows.length - at(si))}</b></>} />
        <Kpi label="Walk-in" value={fmtN(walks.length)} unit="คน" foot="ลงทะเบียนหน้างาน" />
        <Kpi label={`ผ่านเกณฑ์ ${r.certPct}%`} value={over ? fmtN(pass) : '—'} unit={over ? 'คน' : undefined} foot={over ? <>ไม่ถึงเกณฑ์ <b>{fmtN(rows.length - pass)}</b> คน</> : 'นับเมื่อจบอบรม'} />
      </div>
      <div className="card ev-tw">
        <table className="ev-tbl ev-mx">
          <thead>
            <tr><th>ผู้เรียน</th><th>บริษัท</th>{ss.map((x, i) => (s === 'all' || +s === i) && <th key={x.label} className="c">{x.label}</th>)}<th className="num">เข้าเรียน</th><th>ใบประกาศ</th></tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.k}>
                <td className="ev-nm">{x.name}{x.walk && <small className="ev-t2">Walk-in</small>}</td>
                <td>{x.co}</td>
                {x.cells.map((c, i) => (s === 'all' || +s === i) && <td key={i} className={'c ' + (c === 'ขาด' ? 'x' : c === '—' ? '' : 'y')}>{c}</td>)}
                <td className="num">{x.pct}%</td>
                <td>{over ? <Status kind={x.pct >= r.certPct ? 'done' : 'urgent'}>{x.pct >= r.certPct ? 'ผ่าน' : `ไม่ถึง ${r.certPct}%`}</Status> : <Status kind="todo">รอจบอบรม</Status>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const CO_COLORS = ['#1F5BD8', '#0F766E', '#B45309', '#6D28D9', '#475569', '#B4235A', '#0E7490'];
function SeatPlan({ r, os, real }: { r: Run; os: Order[]; real?: boolean }) {
  const [lay, setLay] = useState('group');
  if (!os.length) return <NoOrders real={real} />;
  const live = os.filter((o) => o.pay !== 'wait' && o.pay !== 'cancel');
  const color = new Map(live.map((o, i) => [o.id, CO_COLORS[i % CO_COLORS.length]]));
  const seated = live.flatMap((o) => o.people.filter((p) => p.table).map((p) => ({ ...p, o })));
  const none = live.flatMap((o) => o.people.filter((p) => !p.table).map((p) => ({ ...p, o })));
  const tables = Array.from({ length: 8 }, (_, i) => seated.filter((p) => p.table === i + 1));
  const short = (o: Order) => o.payer.replace(/^บริษัท |จำกัด.*$|\(.*\)/g, '').trim();
  return (
    <div className="ev-stack">
      <div className="pg-row">
        <Segmented label="รูปแบบห้อง" value={lay} onChange={setLay} options={[{ v: 'group', label: 'กลุ่มโต๊ะ 6 คน' }, { v: 'class', label: 'Classroom' }, { v: 'u', label: 'U-shape' }, { v: 'theatre', label: 'Theatre' }]} />
        <div className="ev-acts">
          {!real && <button type="button" className="btn sm" disabled title="ใช้ได้เมื่อระบบเก็บรุ่นจริง">จัดอัตโนมัติ: คละบริษัท</button>}
          <button type="button" className="btn pri sm" onClick={() => window.print()}><Icon name="print" size={18} />พิมพ์ผังและป้ายชื่อ</button>
        </div>
      </div>
      {lay !== 'group' && <p className="ev-note">{real ? 'หน้านี้แสดงผังแบบกลุ่มโต๊ะ' : 'ตัวอย่างนี้แสดงผังแบบกลุ่มโต๊ะ'} ผังแบบอื่นใช้รายชื่อชุดเดียวกัน</p>}
      {real && <p className="ev-note">จัดโต๊ะของแต่ละคนได้ในฟอร์มผู้สมัคร (ตำแหน่ง ชื่อภาษาอังกฤษ และที่นั่ง)</p>}
      <div className="ev-g2 wide">
        <Card>
          <div className="ev-stage">หน้าห้อง | วิทยากร | จอโปรเจกเตอร์ | {r.venue}</div>
          <div className="ev-room">
            {tables.map((t, i) => (
              <div className="ev-table" key={i}>
                <b>โต๊ะ {i + 1}<small className="ev-t2">{t.length}/6</small></b>
                <div className="ev-seats">
                  {Array.from({ length: 6 }, (_, k) => {
                    const p = t[k];
                    return p ? (
                      <span key={k} className="ev-seat" style={{ background: color.get(p.o.id) }} title={`${p.name} | ${short(p.o)}`}>{bareName(p.name.replace('คุณตัวอย่าง ', '')).slice(0, 4)}</span>
                    ) : (
                      <span key={k} className="ev-seat e">ว่าง</span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="ev-legend">
            {live.map((o) => <span key={o.id}><i style={{ background: color.get(o.id) }} />{short(o)}</span>)}
          </div>
        </Card>
        <Card title="ยังไม่มีที่นั่ง" id="ev-noseat" sub={`${fmtN(none.length)} คน`}>
          <div className="ev-list">
            {none.map((p) => (
              <div className="ev-li" key={p.id || p.name}>
                <i className="ev-dot" style={{ background: color.get(p.o.id) }} aria-hidden="true" />
                <span className="ev-grow">{p.name}<small className="ev-t2">{short(p.o)}</small></span>
              </div>
            ))}
          </div>
          {!real && <div className="ev-box">
            <h3 className="ev-h3">กติกาจัดอัตโนมัติ</h3>
            <div className="ev-cks">
              <Check on>คนบริษัทเดียวกันไม่เกิน 2 คนต่อโต๊ะ</Check>
              <Check on>ให้ฝ่ายขายนั่งโต๊ะที่มีลูกค้าเป้าหมาย</Check>
              <Check on={false}>แยกโต๊ะผู้เรียนออนไลน์ (Hybrid)</Check>
            </div>
          </div>}
        </Card>
      </div>
    </div>
  );
}

export function Docs({ r, today }: { r: Run; today: string }) {
  const at = (d: number, after = false) => stepDates({ day: d, days: 1, after }, r.start, r.end).start;
  const when = (d: number, time: string, after = false) => `${tWords(at(d, after), r.start, r.end)} | ${dmTh(at(d, after))} ${time}`;
  const onsite = r.mode !== 'online', online = r.mode !== 'onsite';
  const copies = Math.ceil(r.reg * 1.1) + 2;
  const rows: [string, string, string, string, string, StatusKind, string][] = [
    ['คู่มือเตรียมตัว และแบบสอบถามก่อนเรียน', 'Pre-reading | PDF', when(-7, '09:00'), onsite ? 'อีเมล' : '—', online ? 'อีเมลและ LINE' : '—', 'wait', 'ตั้งเวลาไว้'],
    ['ลิงก์ห้อง Zoom และวิธีเข้า', 'Logistics', when(-1, '16:00'), '—', online ? 'อีเมลและ LINE' : '—', 'wait', 'ตั้งเวลาไว้'],
    ['สไลด์บรรยาย ชุดพิมพ์', 'Handout | 84 หน้า', 'วันอบรม | วางบนโต๊ะ', onsite ? `พิมพ์ ${fmtN(copies)} ชุด` : '—', 'PDF ในหน้าผู้เรียน', 'doing', `ส่งโรงพิมพ์ ${dmTh(at(-4))}`],
    ['Workbook Excel คำนวณ CFO', 'Workshop', 'วันอบรม', 'ลิงก์หลังเช็กอิน', 'ลิงก์ดาวน์โหลด', 'done', 'พร้อม'],
    ['ตาราง Emission Factor', 'อ้างอิง', 'หลังอบรม', 'ปลดล็อกเมื่อส่งแบบประเมิน', 'ปลดล็อกเมื่อส่งแบบประเมิน', 'todo', 'รอวันอบรม'],
    ['ใบประกาศ (e-Certificate)', 'QR ตรวจสอบได้', when(2, '', true), 'อีเมล', 'อีเมล', 'todo', 'รอผลเข้าเรียน'],
  ];
  const done = today > r.end;
  return (
    <div className="ev-stack">
      <Mats r={r} />
      <Card title="กำหนดส่งและวางเอกสาร" id="ev-docplan" sub="ก่อนวันอบรม วันอบรม และหลังอบรม" flush>
        <div className="ev-tw">
          <table className="ev-tbl">
            <thead><tr><th>เอกสาร</th><th>ส่งหรือวางเมื่อ</th><th>Onsite</th><th>Online</th><th>สถานะ</th></tr></thead>
            <tbody>
              {rows.map(([a, b, c, d, e, k, s]) => (
                <tr key={a}>
                  <td><b className="ev-nm">{a}</b><small className="ev-t2">{b}</small></td>
                  <td>{c}</td><td>{d}</td><td>{e}</td>
                  <td><Status kind={done ? 'done' : k}>{done ? 'ส่งแล้ว' : s}</Status></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {onsite && (
        <div className="ev-g2e">
          <Card title="งานพิมพ์" id="ev-print" sub={`ผู้สมัคร ${fmtN(r.reg)} คน สำรอง 10% และทีมงาน 2`}>
            <div className="ev-list">
              {[['สไลด์บรรยาย', `${fmtN(copies)} ชุด`], ['ป้ายชื่อตั้งโต๊ะ', `${fmtN(r.reg)} ใบ`], ['ผังที่นั่งติดหน้าห้อง', '2 แผ่น A3'], ['ป้าย QR เช็กอินหน้าห้อง', `${fmtN(daysBetween(r.start, r.end) + 1)} ป้าย วันละใบ`]].map(([a, b]) => (
                <div className="ev-li" key={a}><span className="ev-grow">{a}</span><b className="ev-nm">{b}</b></div>
              ))}
            </div>
          </Card>
          <Card title="วางเอกสารวันอบรม" id="ev-place" sub="เช็กตามผังที่นั่ง">
            <div className="ev-cks">
              {Array.from({ length: 8 }, (_, i) => <Check key={i} on={done}>{`โต๊ะ ${i + 1} | สไลด์และป้ายชื่อ`}</Check>)}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

/** เอกสารประกอบการบรรยาย: what an attendee's phone lists once checked in from the QR at the door (lib/event.ts Material). */
function Mats({ r }: { r: Run }) {
  const now = SAMPLE_MATS.filter((m) => m.when === 'ci').length;
  const host = (u: string) => u.replace(/^https:\/\//, '').split(/[/?#]/)[0];
  const try1 = r.mode !== 'online' ? passLink(typeof location === 'undefined' ? '' : location.href, r, 1) : '';
  return (
    <Card
      title="เอกสารประกอบการบรรยาย"
      id="ev-mats"
      sub={`ผู้เรียนเห็นรายการนี้ทันทีที่สแกน QR หน้าห้องและเช็กอิน เปิดได้ทันที ${fmtN(now)} รายการ ไม่ต้องติด QR แยกบนโต๊ะ`}
      link={
        <span className="ev-acts">
          {try1 && <a className="btn xs" href={try1} target="_blank" rel="noopener noreferrer"><Icon name="link" size={16} />ดูหน้าที่ผู้เรียนเห็น</a>}
          <button type="button" className="btn xs" disabled title="ใช้ได้เมื่อระบบเก็บรุ่นจริง"><Icon name="plus" size={16} />เพิ่มเอกสาร</button>
        </span>
      }
      flush
    >
      <div className="ev-tw">
        <table className="ev-tbl">
          <thead><tr><th>เอกสาร</th><th>ผู้เรียนได้เมื่อ</th><th>ลิงก์</th></tr></thead>
          <tbody>
            {SAMPLE_MATS.map((m) => (
              <tr key={m.id}>
                <td><b className="ev-nm">{m.t}</b><small className="ev-t2">{MAT_KIND_TH[m.kind]}</small></td>
                <td><Status kind={m.when === 'ci' ? 'done' : 'wait'}>{MAT_WHEN_TH[m.when]}</Status></td>
                <td><span className="ev-t2">{host(m.url)} (ตัวอย่าง)</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** เอกสาร of a team's run: its documents (edited here) and its print run, counted from its registrations. */
function RealDocs({ r, rec }: { r: Run; rec: RunRec }) {
  const [try1, setTry1] = useState('');
  useEffect(() => {
    let on = true;
    void realLink(typeof location === 'undefined' ? '' : location.href, rec, 1).then((l) => on && setTry1(l));
    return () => void (on = false);
  }, [rec]);
  const copies = Math.ceil(r.reg * 1.1) + 2;
  return (
    <div className="ev-stack">
      <MatsEdit rec={rec} tryLink={try1 || undefined} />
      {r.mode !== 'online' && (
        <Card title="งานพิมพ์" id="ev-print" sub={`ผู้สมัคร ${fmtN(r.reg)} คน สำรอง 10% และทีมงาน 2`}>
          <div className="ev-list">
            {[['สไลด์บรรยาย', `${fmtN(copies)} ชุด`], ['ป้ายชื่อตั้งโต๊ะ', `${fmtN(r.reg)} ใบ`], ['ป้าย QR เช็กอินหน้าห้อง', `${fmtN(daysBetween(r.start, r.end) + 1)} ป้าย วันละใบ`]].map(([a, b]) => (
              <div className="ev-li" key={a}><span className="ev-grow">{a}</span><b className="ev-nm">{b}</b></div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function AfterRun({ r, today }: { r: Run; today: string }) {
  const before = today <= r.end;
  return (
    <div className="ev-stack">
      {before && <p className="ev-sample-in"><b>ตัวอย่างจากรุ่น 4</b> แท็บนี้ใช้ได้หลังวันอบรม ภาพนี้แสดงผลของรุ่นที่จบแล้วให้เห็นหน้าตา</p>}
      <div className="kpis">
        <Kpi hero label="ตอบแบบประเมิน" value="52" unit="/ 58" foot={<>คะแนนเฉลี่ย <b>4.6</b> / 5 | NPS <b>+48</b></>} />
        <Kpi label="ได้ใบประกาศ" value="55" unit="คน" foot={<span className="warn">ไม่ถึงเกณฑ์ 3 คน</span>} />
        <Kpi label="สนใจที่ปรึกษาหรือทวนสอบ" value="9" unit="บริษัท" foot={<>ส่งต่อแล้ว <b>6</b></>} />
        <Kpi label="ยินยอมให้ใช้คำรับรอง" value="14" unit="คน" foot="ใช้ในโพสต์ Recap" />
      </div>
      <div className="ev-g2e">
        <Card title="ใบประกาศ" id="ev-cert">
          <dl className="ev-kv">
            <dt>เกณฑ์</dt><dd>เข้าเรียนอย่างน้อย {r.certPct}% และส่งแบบประเมิน</dd>
            <dt>บนใบประกาศ</dt><dd>ชื่อไทยและอังกฤษ หลักสูตร รุ่น วันที่ {r.hours} ชั่วโมง และ QR ตรวจสอบ</dd>
            <dt>ผู้ลงนาม</dt><dd>กรรมการผู้จัดการ</dd>
          </dl>
          <div className="ev-acts"><button type="button" className="btn pri sm" disabled title="ใช้ได้เมื่อระบบเก็บรุ่นจริง">ออกและส่งทั้งหมด</button></div>
        </Card>
        <Card title="คะแนนรายหัวข้อ" id="ev-score" sub="เต็ม 5">
          <div className="ev-bars">
            {([['วิทยากร', 4.8], ['เนื้อหา', 4.6], ['Workshop', 4.5], ['สถานที่และอาหาร', 4.2], ['เอกสาร', 4.4]] as const).map(([l, v]) => (
              <div className="ev-bar" key={l}><span>{l}</span><span className="ev-tr" aria-hidden="true"><i style={{ width: `${v * 20}%` }} /></span><span className="ev-v">{v.toFixed(1)}</span></div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

type CertF = 'pass' | 'short' | 'all';
/**
 * หลังอบรม of a team's run: who gets the certificate. Each attendee (walk-ins too) with the name and e-mail for the
 * certificate as confirmed at the door, the sessions and hours attended (lib/evCert.ts attendRows); once the run is
 * over, who reached its line (certPct), the list of them to download, and their certificates to print (tabs/EvCert.tsx;
 * before then, the signers to set and a sample page).
 */
function RealAfterRun({ r, os, today }: { r: Run; os: Order[]; today: string }) {
  const { engine: e } = useApp();
  const over = today > r.end;
  const [f, setF] = useState<CertF>('pass');
  const [print, setPrint] = useState(false);
  const [attach, setAttach] = useState(false);
  const [view, setView] = useState<{ k: string; name: string } | null>(null);
  const rows = attendRows(e.ev, r, os, today);
  const rec = e.ev[r.id] as RunRec | undefined;
  const why = e.certFileWhy();
  const unattach = () => rec?.cf && window.confirm(`เอาไฟล์ใบประกาศ “${rec.cf.name}” ออกจากรุ่นนี้?`) && e.removeCertFile(r.id);
  const ss = sessionsOf(r);
  const seen = seenOf(e.ev, r.id);
  if (!rows.length) return <NoOrders real />;
  const ok = rows.filter((x) => passes(r, x, today));
  const short = over ? rows.filter((x) => !passes(r, x, today)) : [];
  const shown = !over || f === 'all' ? rows : f === 'pass' ? ok : short;
  const each = Math.round((r.hours * 10) / Math.max(1, ss.length)) / 10;
  const csv = () => downloadBlob(new Blob(['\ufeff' + certCsv(r, ok, spanTh(r.start, r.end))], { type: 'text/csv;charset=utf-8' }), `ใบประกาศ_${r.name}.csv`);
  return (
    <div className="ev-stack">
      {!over && (
        <p className="ev-note">
          หลังวันอบรม ({spanTh(r.start, r.end)}) หน้านี้บอกว่าใครได้ใบประกาศ คิดจากการเช็กอินแต่ละช่วง ตอนนี้ตรวจชื่อที่จะขึ้นใบประกาศล่วงหน้าได้
        </p>
      )}
      <div className="kpis k3">
        {over ? (
          <Kpi hero label="ได้ใบประกาศ" value={fmtN(ok.length)} unit={`/ ${fmtN(rows.length)} คน`} foot={<>ไม่ถึงเกณฑ์ <b>{fmtN(short.length)}</b> คน</>} />
        ) : (
          <Kpi hero label="ได้ใบประกาศ" value="—" foot="นับเมื่อจบอบรม" />
        )}
        <Kpi label="เกณฑ์" value={`${r.certPct}%`} foot={`ของ ${fmtN(ss.length)} ช่วงอบรม`} />
        <Kpi label="ชั่วโมงบนใบประกาศ" value={fmtN(r.hours)} unit="ชม." foot={ss.length > 1 ? `ช่วงละ ${each} ชม. นับเฉพาะช่วงที่เข้าเรียน` : 'เมื่อเข้าเรียน'} />
      </div>
      {rec && (
        <Card title="ทำใบประกาศ" id="ev-mk" sub="เลือกทางที่สะดวก ทางใดทางหนึ่ง">
          <div className="evm-g">
            <div className="evm-w">
              <b className="evm-h">ก. พิมพ์จากระบบ</b>
              <p className="evm-p">ใช้แบบใบประกาศของ GCC ใส่ชื่อผู้ลงนาม แล้วพิมพ์หรือบันทึกเป็น PDF ได้ทันที</p>
              <div className="ev-acts">
                {over ? (
                  <button type="button" className="btn sm" onClick={() => setPrint(true)} disabled={!ok.length}><Icon name="print" size={18} />พิมพ์ใบประกาศ</button>
                ) : (
                  <button type="button" className="btn sm" onClick={() => setPrint(true)}><Icon name="print" size={18} />ตั้งผู้ลงนามและดูตัวอย่าง</button>
                )}
              </div>
            </div>
            <div className="evm-w">
              <b className="evm-h">ข. ทำเองแล้วแนบไฟล์</b>
              <ol className="evm-steps">
                <li>ดาวน์โหลดรายชื่อ</li>
                <li>ทำใน Canva หรือ Word 1 คน 1 หน้า เรียงตามรายชื่อ</li>
                <li>แนบเป็น PDF ไฟล์เดียว ระบบจับคู่หน้ากับชื่อให้</li>
              </ol>
              {rec.cf && (
                <p className="evm-file">
                  <Status kind="done">แนบแล้ว</Status>
                  <span>{rec.cf.name} | {fmtN(Object.keys(rec.cf.map).length)} ใบ จาก {fmtN(rec.cf.pages)} หน้า | {stampTh(rec.cf.at)}</span>
                </p>
              )}
              <div className="ev-acts">
                <button type="button" className="btn sm" onClick={csv} disabled={!over || !ok.length}><Icon name="download" size={18} />ดาวน์โหลดรายชื่อ</button>
                <button type="button" className="btn sm" onClick={() => setAttach(true)} disabled={!over || !ok.length || !!why.up}><Icon name="upload" size={18} />{rec.cf ? 'แนบไฟล์ใหม่' : 'แนบไฟล์ PDF'}</button>
                {rec.cf && !why.up && <button type="button" className="quiet ev-del" onClick={unattach}>เอาไฟล์ออก</button>}
              </div>
              {!over ? <small className="ev-t2">ดาวน์โหลดรายชื่อและแนบไฟล์ได้หลังจบอบรม เมื่อรู้ว่าใครได้ใบประกาศ</small> : why.up && <small className="ev-t2">{why.up}</small>}
            </div>
          </div>
        </Card>
      )}
      {rec && (
        <Card title="ให้ผู้เรียนโหลดใบประกาศเอง" id="ev-give" sub={GIVE_SUB}>
          <GiveBody r={r} rec={rec} ok={ok} os={os} over={over} onSign={() => setPrint(true)} />
        </Card>
      )}
      {over && (
        <div className="pg-row">
          <Segmented
            label="ใบประกาศ"
            value={f}
            onChange={setF}
            options={[
              { v: 'pass', label: 'ได้ใบประกาศ', n: ok.length },
              { v: 'short', label: 'ไม่ถึงเกณฑ์', n: short.length, od: true },
              { v: 'all', label: 'ทั้งหมด', n: rows.length },
            ]}
          />
        </div>
      )}
      <div className="card ev-tw">
        <table className="ev-tbl ev-stk ev-stk-cert">
          <thead>
            <tr><th>ชื่อบนใบประกาศ</th><th>บริษัท</th><th>เข้าเรียน</th><th>อีเมล</th><th>ใบประกาศ</th></tr>
          </thead>
          <tbody>
            {shown.map((x) => (
                <tr key={x.k}>
                  <td>
                    <b className="ev-nm">{withPre(x.cert.pre, x.cert.name)}</b>
                    <small className="ev-t2">{[x.cert.en, x.walk && 'Walk-in', x.fixed && 'แก้ชื่อตอนเช็กอิน'].filter(Boolean).join(' | ')}</small>
                  </td>
                  <td>{x.co || '—'}</td>
                  <td>{fmtN(x.n)}/{fmtN(x.of)} ช่วง | {x.hours} ชม.</td>
                  <td className={x.cert.email ? undefined : 'ev-ph-no'}>{x.cert.email || '—'}</td>
                  <td>
                    {over ? <Status kind={passes(r, x, today) ? 'done' : 'urgent'}>{passes(r, x, today) ? 'ได้' : `ไม่ถึง ${r.certPct}%`}</Status> : <Status kind="todo">รอจบอบรม</Status>}
                    {over && rec?.cf?.map[x.k] && passes(r, x, today) && (
                      <button type="button" className="lnk evm-open" onClick={() => setView({ k: x.k, name: withPre(x.cert.pre, x.cert.name) })} disabled={!!why.open} title={why.open || undefined}>เปิดใบประกาศ</button>
                    )}
                    {over && seen[x.k] && passes(r, x, today) && <small className="ev-t2 evg-saw">ผู้เรียนเปิดดูแล้ว {dmTh(seen[x.k].slice(0, 10))}</small>}
                  </td>
                </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="ev-empty ev-pad">ไม่มีผู้เรียนในกลุ่มนี้</p>}
      </div>
      <p className="ev-note">ชื่อและอีเมลบนใบประกาศใช้ตามที่ผู้เรียนยืนยันตอนสแกน QR หน้าห้อง ถ้าไม่ได้แก้ใช้ตามใบสมัคร | แก้ชื่อในใบสมัครได้ที่แท็บ ผู้สมัคร</p>
      {print && rec && <CertScreen r={r} rec={rec} rows={over ? ok : rows} over={over} onClose={() => setPrint(false)} />}
      {attach && rec && <CertAttach rec={rec} rows={ok} onList={csv} onClose={() => setAttach(false)} />}
      {view && rec?.cf && <CertView rec={rec} row={view} onClose={() => setView(null)} />}
    </div>
  );
}

/** A run's plan phase by phase: one plain register on a white sheet, the columns' names once at its top, each phase under a dark
 *  line of its own (owner, 29 Dec 2569, of a band of colour between the groups of a list: "ไม่ชอบที่คั่นด้วยสีแบบนี้เลย", and of a
 *  card a group: "ไม่เอาเหมือน ai มาๆเลยครับ"). `rows`: a row's four cells; a phone sets them on two lines (event.css .ev-parts). */
function Phases({ title, id, sub, cols, list }: { title: string; id: string; sub: string; cols: string[]; list: { name: string; n: string; rows: ReactNode[][] }[] }) {
  return (
    <section className="ev-parts" aria-labelledby={id}>
      <div className="ev-sec">
        <h2 id={id}>{title}</h2>
        <span className="ev-sec-sub">{sub}</span>
      </div>
      <div className="card ev-sheet">
        <div className="ev-names" aria-hidden="true">{cols.map((c) => <span key={c}>{c}</span>)}</div>
        {list.map((ph, i) => {
          const pid = `${id}-${i + 1}`;
          return (
            <section key={ph.name} className="ev-part" aria-labelledby={pid}>
              <h3 className="ev-grp" id={pid}>{ph.name} <small>{ph.n}</small></h3>
              <table className="ev-tbl" aria-labelledby={pid}>
                <thead><tr>{cols.map((c) => <th key={c} scope="col"><span className="sr-only">{c}</span></th>)}</tr></thead>
                <tbody>{ph.rows.map((r, k) => <tr key={k}>{r.map((x, m) => <td key={m}>{x}</td>)}</tr>)}</tbody>
              </table>
            </section>
          );
        })}
      </div>
    </section>
  );
}

function Checklist({ r, plan, today, real, canEdit }: { r: Run; plan: Project; today: string; real?: boolean; canEdit?: boolean }) {
  const { engine: e } = useApp();
  const plan0 = r.budget.reduce((n, b) => n + b.plan, 0), act = r.budget.reduce((n, b) => n + b.actual, 0);
  const hold = plan.status === 'hold';
  const tick = real && canEdit;
  const list = (
    <Phases
      title="Checklist ของรุ่น"
      id="ev-check"
      sub={`จากแม่แบบแผนงานรุ่น วันครบกำหนดคิดจากวันอบรม เปลี่ยนวันอบรมแล้ววันของทุกงานเลื่อนตาม${tick ? ' | ติ๊กช่องเมื่องานเสร็จ' : ''}`}
      cols={['งาน', 'ครบกำหนด', 'ผู้รับผิดชอบ', 'สถานะ']}
      list={plan.phases.map((ph) => ({
        name: `${ph.no}. ${ph.name}`,
        n: `เสร็จ ${ph.tasks.filter((t) => t.pr >= 1).length} จาก ${ph.tasks.length}`,
        rows: ph.tasks.map((t) => {
          // (how late it is stands once in the row, by its state: "เลย 16 วัน")
          const st = taskState(t, today, hold), word = <Status kind={TASK_KIND[st]}>{st === 'going' ? `${pct(t.pr, 1)}%` : st === 'late' ? dueWords(t.end, today).replace('เลยกำหนด', 'เลย') : TASK_TH[st]}</Status>;
          return [
            <><span className="ev-wbs">{t.wbs}</span> {t.name}{t.deliver && <small className="ev-t2">ส่งมอบให้ผู้เรียน</small>}</>,
            <Bits className="ev-due">{tWords(t.end, r.start, r.end)}{dmTh(t.end)}{st !== 'done' && st !== 'late' && <small>{dueWords(t.end, today)}</small>}</Bits>,
            t.owner,
            tick ? (
              <label className="ev-tick">
                <input type="checkbox" checked={t.pr >= 1} onChange={(ev) => e.setRunStep(r.id, t.wbs, ev.target.checked ? 1 : 0)} aria-label={`${t.wbs} ${t.name} เสร็จแล้ว`} />
                {word}
              </label>
            ) : (
              word
            ),
          ];
        }),
      }))}
    />
  );
  if (real) return list;
  return (
    <div className="ev-g2">
      {list}
      <Card title="งบประมาณ" id="ev-budget" sub="ประมาณการเทียบจ่ายจริง (บาท)">
        <div className="ev-bars">
          {r.budget.map((b) => (
            <div className="ev-mt wide" key={b.item}>
              <span className="ev-mt-h"><span>{b.item}</span><span>{fmtN(b.actual)} / {fmtN(b.plan)}</span></span>
              <ProgressLine p={b.actual / b.plan} />
            </div>
          ))}
        </div>
        <dl className="ev-kv ev-kv-sum">
          <dt>ต้นทุนประมาณการ</dt><dd>{fmtN(plan0)} บาท</dd>
          <dt>จ่ายแล้ว</dt><dd>{fmtN(act)} บาท</dd>
          <dt>รายได้คาดการณ์</dt><dd>{fmtN(r.revenue + r.due)} บาท</dd>
        </dl>
      </Card>
    </div>
  );
}

function RunSettings({ r }: { r: Run }) {
  const course = SAMPLE_COURSES.find((c) => c.id === r.course);
  const fld = (l: string, v: ReactNode, full = false) => (
    <div className={'ev-fld' + (full ? ' full' : '')} key={l}><span>{l}</span><span className="ev-in">{v}</span></div>
  );
  return (
    <div className="ev-stack">
      <p className="ev-note">ตัวอย่างนี้แสดงฟอร์มตั้งค่ารุ่นแบบอ่านอย่างเดียว เมื่อระบบเก็บรุ่นจริง สร้างรุ่นใหม่และแก้ไขได้จากหน้านี้</p>
      <Card title="ข้อมูลรุ่น" id="ev-set">
        <div className="ev-fm">
          {fld('หลักสูตร', course ? `${course.title} (${course.days} วัน)` : r.course)}
          {fld('รุ่นที่', r.no)}
          {fld('วันอบรม', spanTh(r.start, r.end))}
          {fld('เวลา', r.time)}
          {fld('รูปแบบ', MODE_TH[r.mode])}
          {fld('ที่นั่ง', fmtN(r.seats))}
          {fld('สถานที่', r.venue, true)}
          {fld('ลิงก์ออนไลน์ (Online และ Hybrid)', r.mode === 'onsite' ? 'ไม่ใช้' : 'Zoom Meeting ID และ Passcode ส่งให้ผู้เรียนที่ T-1', true)}
        </div>
      </Card>
      <Card title="ราคา" id="ev-price">
        <div className="ev-price">
          {([['Early bird', r.price.early, `ถึง ${dmTh(r.price.earlyEnd)}`], ['ปกติ', r.price.normal, 'ต่อคน'], ['กลุ่ม 3 คนขึ้นไป', r.price.group, 'ต่อคน'], ['ลูกค้า GCC และศิษย์เก่า', r.price.alumni, 'ใส่โค้ด']] as const).map(([a, b, c]) => (
            <div key={a}><small className="ev-t2">{a}</small><b>{fmtN(b)}</b><small className="ev-t2">{c}</small></div>
          ))}
        </div>
      </Card>
      <div className="ev-g2e">
        <Card title="เกณฑ์ใบประกาศ" id="ev-crit">
          <div className="ev-fm">
            {fld('เข้าเรียนอย่างน้อย', `${r.certPct}%`)}
            {fld('คะแนนสอบขั้นต่ำ', 'ไม่ใช้')}
            {fld('ชั่วโมงอบรม', `${r.hours} ชั่วโมง`)}
            {fld('ต้องส่งแบบประเมิน', 'ใช่')}
          </div>
        </Card>
        <Card title="วิทยากร" id="ev-spk">
          <div className="ev-list">
            {[['วิทยากร 1', 'ผู้ทวนสอบ CFO | หัวข้อมาตรฐานและขอบเขต'], ['วิทยากร 2', 'ที่ปรึกษา | Workshop คำนวณ']].map(([a, b]) => (
              <div className="ev-li" key={a}><span className="ev-ava" aria-hidden="true">ว</span><span className="ev-grow"><b className="ev-nm">{a}</b><small className="ev-t2">{b}</small></span></div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- ปฏิทินอบรม

const DOW = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
interface CalEv { day: string; label: string; kind: 'run' | 'eb' | 'step'; run: string }
function calEvents(runs: Run[], plans: Project[]): CalEv[] {
  const out: CalEv[] = [];
  const ONE = new Set(['1.1', '2.1', '2.3', '3.4', '3.6', '5.1']);
  for (const r of runs) {
    const n = daysBetween(r.start, r.end) + 1;
    for (let i = 0; i < n; i++) out.push({ day: addDays(r.start, i), label: n > 1 ? `${r.code} วันที่ ${i + 1}` : r.code, kind: 'run', run: r.id });
    if (r.status !== 'done' && r.status !== 'cancel') out.push({ day: r.price.earlyEnd, label: `${r.code} ปิด Early bird`, kind: 'eb', run: r.id });
    const p = plans.find((x) => x.id === r.id);
    p?.phases.forEach((ph) => ph.tasks.filter((t) => ONE.has(t.wbs)).forEach((t) => out.push({ day: t.start, label: `${r.code} ${t.name}`, kind: 'step', run: r.id })));
  }
  return out;
}
function Calendar({ today, runs, plans, openRun }: Ctx) {
  const m0 = today.slice(0, 7);
  const months = [0, 1, 2, 3].map((i) => {
    const [y, m] = m0.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return d.toISOString().slice(0, 7);
  });
  const [mo, setMo] = useState(months[0]);
  const [span, setSpan] = useState<GanttSpan>('6');
  const evs = useMemo(() => calEvents(runs, plans), [runs, plans]);
  const first = mo + '-01';
  const lead = (dow(first) + 6) % 7; // Monday first
  const last = new Date(Date.UTC(+mo.slice(0, 4), +mo.slice(5, 7), 0)).getUTCDate();
  const cells = Math.ceil((lead + last) / 7) * 7;
  const label = (ym: string) => `${TH_M[+ym.slice(5, 7) - 1]} ${+ym.slice(0, 4) + 543}`;
  return (
    <>
      <Head
        title="ปฏิทินอบรม"
        sub="วันอบรม วันปิด Early bird และงานสำคัญของทุกรุ่น กดรายการเพื่อเปิดรุ่น"
        right={<Segmented label="เดือน" value={mo} onChange={setMo} options={months.map((x) => ({ v: x, label: label(x) }))} />}
      />
      <div className="card ev-cal" role="grid" aria-label={`ปฏิทิน ${label(mo)}`}>
        {DOW.map((d) => <div key={d} className="ev-cal-h" role="columnheader">{d}</div>)}
        {Array.from({ length: cells }, (_, i) => {
          const day = addDays(first, i - lead);
          const inMo = day.slice(0, 7) === mo;
          const list = inMo ? evs.filter((x) => x.day === day) : [];
          return (
            <div key={day} className={'ev-cal-d' + (inMo ? '' : ' out') + (day === today ? ' now' : '')} role="gridcell">
              <span className="ev-cal-n">{+day.slice(8)}</span>
              {list.slice(0, 3).map((x) => (
                <button type="button" key={x.label} className={'ev-cal-e ' + x.kind} onClick={() => openRun(x.run, x.kind === 'step' ? 'task' : 'ov')} title={x.label}>{x.label}</button>
              ))}
              {list.length > 3 && <small className="ev-t2">อีก {list.length - 3} รายการ</small>}
            </div>
          );
        })}
      </div>
      <div className="ev-legend">
        <span><i className="run" />วันอบรม</span><span><i className="eb" />ปิด Early bird</span><span><i className="step" />งานในแผนของรุ่น</span>
      </div>
      <div className="ev-h ev-h-sub">
        <p className="ev-note">แผนงานของทุกรุ่น (แผนเดียวกับที่ขึ้นใน Master Plan) แถบคือช่วงงานของรุ่น จุดคือวันส่งใบประกาศ เส้นแดงคือวันนี้ กดชื่อรุ่นเพื่อเปิด Checklist</p>
        <SpanPick value={span} onChange={setSpan} />
      </div>
      <ProjTimeline projects={plans} today={today} openP={(id) => openRun(id, 'task')} span={span} heading="แผนงานทุกรุ่น" group="คอร์สอบรม" empty="ไม่มีรุ่นในช่วงนี้" />
    </>
  );
}

// ---------------------------------------------------------------- เช็กอินวันงาน

function CheckIn({ runs, orders, today, openRun }: Ctx) {
  const r = runs.find((x) => x.id === 'r5')!;
  const days = runDays(r);
  const [day, setDay] = useState(1);
  const date = days[day - 1];
  const ppl = useMemo(() => runPeople(orders, r.id), [orders, r.id]);
  const [recs, setRecs] = useState<CheckRec[]>(() => loadChecks(r.id, 1));
  useEffect(() => {
    setRecs(loadChecks(r.id, day));
    return onChecks(() => setRecs(loadChecks(r.id, day)));
  }, [r.id, day]);
  const [q, setQ] = useState('');
  const [screen, setScreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = passLink(typeof location === 'undefined' ? '' : location.href, r, day);
  const came = inToday(recs);
  const pm = inFor(recs, 1);
  const walkIns = recs.filter((x) => x.walkIn);
  const unpaid = ppl.filter((p) => came.has(p.name) && p.o.pay !== 'paid').length + walkIns.length;
  const total = ppl.length + walkIns.length;
  const t = q.trim();
  const tq = normContact(t);
  const left = ppl.filter((p) => !came.has(p.name) && (!t || (p.name + p.o.payer).includes(t) || (tq.length > 3 && normContact(p.phone || '').includes(tq))));
  const byStaff = (p: Seat) => setRecs(addCheck(r.id, day, { name: p.name, at: hhmm(new Date()), part: partAt(hhmm(new Date())), by: 'staff' }));
  const copy = () => void navigator.clipboard?.writeText(link).then(() => setCopied(true), () => setCopied(false));
  const mats = SAMPLE_MATS.filter((m) => m.when === 'ci').length, later = SAMPLE_MATS.length - mats;
  const csv = () => downloadBlob(new Blob(['\ufeff' + checkCsv(date, twoParts(r), r.time, recs, ppl)], { type: 'text/csv;charset=utf-8' }), `เช็กอิน_${r.name}_วันที่${day}_${date}.csv`);
  return (
    <>
      <Head
        title="เช็กอินวันงาน"
        sub={`${r.name} | วันที่ ${day} ${dmTh(date)} | ${r.venue}`}
        right={days.length > 1 ? <Segmented label="วันอบรม" value={String(day)} onChange={(v) => (setDay(+v), setCopied(false))} options={days.map((d, i) => ({ v: String(i + 1), label: `วันที่ ${i + 1} | ${dmTh(d)}` }))} /> : undefined}
      />
      <p className="ev-note">
        ตัวอย่าง: กด ลองเป็นผู้เรียน เพื่อเปิดหน้าที่ผู้เรียนเห็นในแท็บใหม่ ลองใส่เบอร์ {phoneTh(ppl[0]?.phone)} ทำตาม 3 ขั้น แล้วกลับมาดูยอดที่หน้านี้ สแกนด้วยมือถือจริงก็เปิดหน้าได้
        แต่ยอดจะยังไม่ส่งกลับมาที่จอนี้จนกว่าระบบจะเก็บรุ่นจริง{today < r.start ? ' รุ่นนี้ยังไม่ถึงวันอบรม หน้าผู้เรียนจึงบอกเวลาที่ QR ใช้ได้ไว้ด้วย' : ''}
      </p>
      <div className="ev-g2 even">
        <div className="ev-stack">
          <Card title={`QR เช็กอิน | วันที่ ${day}`} sub={`ใช้ได้ ${dmTh(date)} ${OPEN_AT}–${CLOSE_AT} น. เท่านั้น`}>
            <div className="ev-qr">
              <QrCode text={link} size={188} label={`QR เช็กอิน ${r.name} วันที่ ${day}`} className="ev-qr-img" />
              <div className="ev-qr-how">
                <ol className="ev-steps">
                  <li>ผู้เรียนสแกน QR หน้าห้องด้วยกล้องมือถือ แล้วใส่เบอร์หรืออีเมลที่ใช้ลงทะเบียน</li>
                  <li>ตรวจคำนำหน้าและชื่อบนใบประกาศ แล้วกดรับทราบเรื่องการบันทึกภาพและวีดีโอ</li>
                  <li>เช็กอินแล้วเปิดเอกสารประกอบการบรรยายได้ทันที ยอดที่หน้านี้เพิ่มทันที</li>
                </ol>
                <p className="ev-t2">ใช้แทนแบบฟอร์มลงทะเบียนวันอบรมเดิม ข้อมูลครบทุกช่อง ไม่ต้องมีเครื่องสแกนหรือลงแอป QR เปลี่ยนทุกวัน รูป QR ของวันก่อนจึงใช้ไม่ได้{twoParts(r) ? ' รอบบ่ายให้สแกน QR เดิมอีกครั้งหลังพักเที่ยง' : ''}</p>
              </div>
            </div>
            <div className="ev-acts ev-qr-acts">
              <button type="button" className="btn pri" onClick={() => setScreen(true)}><Icon name="qr" size={18} />เปิดจอ QR หน้าห้อง</button>
              <button type="button" className="btn" onClick={copy}><Icon name={copied ? 'check' : 'copy'} size={18} />{copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}</button>
              <a className="btn" href={link} target="_blank" rel="noopener noreferrer"><Icon name="link" size={18} />ลองเป็นผู้เรียน</a>
            </div>
            <div className="ev-ci-docs">
              <Icon name="notes" size={18} />
              <span>เอกสารหลังเช็กอิน <b>{fmtN(mats)}</b> รายการเปิดได้ทันที{later ? <> | <b>{fmtN(later)}</b> รายการส่งทางอีเมลหลังอบรม</> : null}</span>
              <button type="button" className="lnk" onClick={() => openRun(r.id, 'doc')}>ดูรายการเอกสาร</button>
            </div>
          </Card>
          <Card title="ยังไม่มา" sub={`${fmtN(ppl.length - ppl.filter((p) => came.has(p.name)).length)} คน | เช็กอินให้คนที่ไม่สะดวกใช้มือถือ`}>
            <label className="ev-q">
              <Icon name="search" size={18} />
              <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="ค้นหาชื่อ บริษัท หรือเบอร์" aria-label="ค้นหาผู้เรียนที่ยังไม่มา" />
            </label>
            {left.length ? (
              <div className="ev-list ev-left">
                {left.slice(0, 8).map((p) => (
                  <div className="ev-li" key={p.name}>
                    <span className="ev-grow">{p.name}<small className="ev-t2">{p.o.payer}{p.table ? ` | โต๊ะ ${p.table}` : ''}</small></span>
                    <button type="button" className="btn xs" onClick={() => byStaff(p)}>เช็กอินให้</button>
                  </div>
                ))}
                {left.length > 8 && <p className="ev-t2 ev-more">และอีก {fmtN(left.length - 8)} คน พิมพ์ชื่อเพื่อค้นหา</p>}
              </div>
            ) : (
              <p className="ev-empty">{t ? 'ไม่พบชื่อนี้ในคนที่ยังไม่มา' : 'มาครบทุกคนแล้ว'}</p>
            )}
          </Card>
        </div>
        <div className="ev-stack ev-ci-side">
          <div className="kpis ev-ci-k" style={{ '--n': twoParts(r) ? 3 : 2 } as CSSProperties}>
            <Kpi hero label="มาแล้ว" value={fmtN(came.size)} unit={`/ ${fmtN(total)}`} foot={<>ยังไม่มา <b>{fmtN(Math.max(0, total - came.size))}</b></>} />
            {twoParts(r) ? (
              <Kpi label="ช่วงบ่าย" value={fmtN(pm.size)} unit="คน" foot="สแกนหลังพักเที่ยง" />
            ) : (
              <Kpi label="Walk-in" value={fmtN(walkIns.length)} unit="คน" foot="สมัครหน้างาน" />
            )}
            <Kpi label="ค้างจ่ายที่มาแล้ว" value={fmtN(unpaid)} unit="คน" foot={unpaid ? <span className="bad">แจ้งบัญชีก่อนพักเที่ยง</span> : 'ไม่มี'} />
            {twoParts(r) && <Kpi label="Walk-in" value={fmtN(walkIns.length)} unit="คน" foot="ชำระที่โต๊ะ" />}
          </div>
          <Card
            title="ล่าสุด"
            id="ev-recent"
            sub={recs.length ? `เช็กอิน ${fmtN(recs.length)} ครั้ง` : undefined}
            link={recs.length ? (
              <span className="ev-acts">
                <button type="button" className="btn xs" onClick={csv} title="คอลัมน์เดียวกับแบบฟอร์มลงทะเบียนวันอบรมเดิม"><Icon name="download" size={16} />ดาวน์โหลดรายชื่อ</button>
                <button type="button" className="btn xs" onClick={() => (clearChecks(r.id, day), setRecs([]))}>ล้างตัวอย่าง</button>
              </span>
            ) : undefined}
          >
            {recs.length ? (
              <div className="ev-list">
                {recs.slice(0, 10).map((x) => {
                  const p = ppl.find((y) => y.name === x.name);
                  const due = x.walkIn || (p && p.o.pay !== 'paid');
                  return (
                    <div className="ev-li" key={x.name + x.part}>
                      <span className="ev-grow">
                        {withPre(x.pre, x.fix?.name || bareName(x.name))}
                        <small className="ev-t2">{x.walkIn ? `Walk-in | ${x.walkIn.co || 'ไม่ระบุบริษัท'}` : p?.o.payer}{p?.table ? ` | โต๊ะ ${p.table}` : ''} | {x.by === 'self' ? 'สแกนเอง' : 'ทีมเช็กอินให้'}</small>
                        {x.fix && <small className="ev-t2 ev-fix">แก้ข้อมูลใบประกาศ: {[x.fix.name && `ชื่อ (เดิม ${bareName(x.name)})`, x.fix.email && 'อีเมล'].filter(Boolean).join(' และ ')}</small>}
                      </span>
                      <Status kind={due ? 'wait' : 'done'}>{twoParts(r) ? (x.part ? 'บ่าย ' : 'เช้า ') : ''}{x.at}{due ? ' | ค้างจ่าย' : ''}</Status>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="ev-empty">ยังไม่มีใครเช็กอินวันนี้ รายชื่อจะขึ้นที่นี่ทันทีที่ผู้เรียนสแกน</p>
            )}
          </Card>
        </div>
      </div>
      {screen && <QrScreen r={r} day={day} date={date} link={link} came={came.size} total={total} onClose={() => setScreen(false)} />}
    </>
  );
}

/** The QR on the screen at the door (or printed for a stand): big, with the run, the day and how many are in. */
function QrScreen({ r, day, date, link, came, total, onClose }: { r: Run; day: number; date: string; link: string; came: number; total: number; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, { focus: 'dialog' });
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const kd = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !isTopDialog(ref.current)) return;
      ev.stopPropagation();
      close.current();
    };
    document.addEventListener('keydown', kd, true);
    return () => document.removeEventListener('keydown', kd, true);
  }, []);
  return createPortal(
    <div ref={ref} className="ev-poster" role="dialog" aria-modal="true" aria-label={`จอ QR เช็กอิน ${r.name}`} tabIndex={-1}>
      <div className="ev-poster-bar">
        <p className="ev-poster-n">มาแล้ว <b>{fmtN(came)}</b> / {fmtN(total)} คน</p>
        <button type="button" className="btn" onClick={() => window.print()}><Icon name="print" size={18} />พิมพ์ป้าย QR (A4)</button>
        <button type="button" className="btn pri" onClick={onClose}>ปิดจอ QR</button>
      </div>
      <DoorPoster name={r.name} venue={r.venue} day={day} date={date} link={link} twoParts={twoParts(r)} />
    </div>,
    document.body,
  );
}

/**
 * เช็กอินวันงาน of the team's runs: the run (the one opened for, else the one under way or the next), its day's QR made
 * from the run's secret (only the accounts that see คอร์สอบรม have it), the check-ins as the team script took them from
 * the attendees' phones (pulled every 10 seconds while this page is open), a check-in by hand for whoever cannot scan
 * (on the run's day, or while it rehearses), one taken back, and the day's list as the old form's sheet.
 */
function RealCheckIn(ctx: Ctx) {
  const { runs, today, pick } = ctx;
  const ok = runs.filter((r) => r.status !== 'cancel');
  const def =
    ok.find((r) => r.start <= today && today <= r.end) ||
    ok.filter((r) => r.start > today).sort((a, b) => a.start.localeCompare(b.start))[0] ||
    [...ok].sort((a, b) => b.end.localeCompare(a.end))[0] ||
    runs[0];
  const [rid, setRid] = useState(pick && runs.some((r) => r.id === pick) ? pick : def?.id || '');
  const r = runs.find((x) => x.id === rid) || def;
  if (!r) return null;
  return <RunCheckIn key={r.id} {...ctx} r={r} setRid={setRid} />;
}

function RunCheckIn({ r, runs, orders, today, openRun, canEdit, setRid }: Ctx & { r: Run; setRid: (id: string) => void }) {
  const { engine: e } = useApp();
  const rec = e.ev[r.id] as RunRec;
  const days = runDays(r);
  const [day, setDay] = useState(() => Math.max(1, days.indexOf(today) + 1));
  const date = days[day - 1] || days[0];
  const [link, setLink] = useState('');
  useEffect(() => {
    let on = true;
    setLink('');
    void realLink(typeof location === 'undefined' ? '' : location.href, rec, day).then((l) => on && setLink(l));
    return () => void (on = false);
  }, [rec.id, rec.ck, rec.start, day]); // eslint-disable-line react-hooks/exhaustive-deps
  // the attendees' check-ins come through the team script: ask it often while the door is open
  useEffect(() => {
    if (!e.teamCfg) return;
    const t = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') void e.teamSyncNow();
    }, 10000);
    return () => clearInterval(t);
  }, [e]);
  const [q, setQ] = useState('');
  const [screen, setScreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const two = twoParts(r);
  const all = checksOf(e.ev, r.id, day);
  const ppl = runPeople(orders, r.id);
  const came = new Set(all.map((x) => x.pid));
  const pm = new Set(all.filter((x) => x.part === 1).map((x) => x.pid));
  const walkN = new Set(all.filter((x) => x.walk).map((x) => x.walk!.phone)).size;
  const cameReg = ppl.filter((p) => p.id && came.has(p.id));
  const total = ppl.length + walkN, cameN = cameReg.length + walkN;
  const unpaid = cameReg.filter((p) => p.o.pay !== 'paid').length + walkN;
  const t = q.trim(), tq = normContact(t);
  const left = ppl.filter((p) => !(p.id && came.has(p.id)) && (!t || (p.name + p.o.payer).toLowerCase().includes(t.toLowerCase()) || (tq.length > 3 && normContact(p.phone || '').includes(tq))));
  const byHand = canEdit && (today === date || !!rec.rehearse);
  const byStaff = (p: Seat) => {
    if (!p.id) return;
    const now = bkkHhmm();
    e.staffCheckIn(r.id, day, two ? partAt(now) : 0, p.id, p.name, now);
  };
  const undo = (x: (typeof all)[number]) => {
    if (window.confirm(`ยกเลิกการเช็กอินของ ${withPre(x.pre, x.fix?.name || bareName(x.name))} (${x.at})?`)) e.undoCheckIn(x.key);
  };
  const copy = () => void navigator.clipboard?.writeText(link).then(() => setCopied(true), () => setCopied(false));
  const mats = rec.mats || [];
  const now = mats.filter((m) => m.when === 'ci').length, later = mats.length - now;
  const csv = () =>
    downloadBlob(new Blob(['\ufeff' + checkCsv(date, two, r.time, all.map(checkRecOf), ppl)], { type: 'text/csv;charset=utf-8' }), `เช็กอิน_${r.name}_วันที่${day}_${date}.csv`);
  const warn = !e.teamCfg
    ? 'เครื่องนี้ยังไม่ได้เชื่อมสคริปต์ทีม ผู้เรียนจะเช็กอินด้วยมือถือไม่ได้ และยอดจะไม่ขึ้นที่นี่'
    : e.teamCfg.url !== CONFIG.teamUrl
      ? 'QR นี้ส่งเช็กอินไปที่สคริปต์ทีมหลักของเว็บนี้ ซึ่งไม่ใช่สคริปต์ที่เครื่องนี้เชื่อมอยู่ ยอดจะไม่ขึ้นที่นี่'
      : r.status === 'cancel'
        ? 'รุ่นนี้ยกเลิกแล้ว QR ใช้เช็กอินไม่ได้'
        : '';
  return (
    <>
      <Head
        title="เช็กอินวันงาน"
        sub={`${r.name} | วันที่ ${day} ${dmTh(date)} | ${r.venue}`}
        right={
          <>
            {runs.length > 1 && (
              <select className="fld ev-pick" value={r.id} onChange={(ev) => setRid(ev.target.value)} aria-label="รุ่น">
                {runs.map((x) => <option key={x.id} value={x.id}>{x.name} | {spanTh(x.start, x.end)}</option>)}
              </select>
            )}
            {days.length > 1 && <Segmented label="วันอบรม" value={String(day)} onChange={(v) => (setDay(+v), setCopied(false))} options={days.map((d, i) => ({ v: String(i + 1), label: `วันที่ ${i + 1} | ${dmTh(d)}` }))} />}
          </>
        }
      />
      {warn && <p className="ev-note bad" role="alert">{warn}</p>}
      <div className="ev-g2 even">
        <div className="ev-stack">
          <Card title={`QR เช็กอิน | วันที่ ${day}`} sub={rec.rehearse ? 'โหมดซ้อมเปิดอยู่: QR ใช้ได้ทุกเวลา ปิดก่อนวันอบรมที่ตั้งค่ารุ่น' : `ใช้ได้ ${dmTh(date)} ${OPEN_AT}–${CLOSE_AT} น. เท่านั้น`}>
            <div className="ev-qr">
              {link ? <QrCode text={link} size={188} label={`QR เช็กอิน ${r.name} วันที่ ${day}`} className="ev-qr-img" /> : <span className="ev-qr-img ev-qr-wait">กำลังสร้าง QR</span>}
              <div className="ev-qr-how">
                <ol className="ev-steps">
                  <li>ผู้เรียนสแกน QR หน้าห้องด้วยกล้องมือถือ แล้วใส่เบอร์หรืออีเมลที่ใช้ลงทะเบียน</li>
                  <li>ตรวจคำนำหน้าและชื่อบนใบประกาศ แล้วกดรับทราบเรื่องการบันทึกภาพและวีดีโอ</li>
                  <li>เช็กอินแล้วเปิดเอกสารประกอบการบรรยายได้ทันที ยอดที่หน้านี้ขึ้นภายในไม่กี่วินาที</li>
                </ol>
                <p className="ev-t2">ใช้แทนแบบฟอร์มลงทะเบียนวันอบรมเดิม ไม่ต้องมีเครื่องสแกนหรือลงแอป QR เปลี่ยนทุกวัน รูป QR ของวันก่อนจึงใช้ไม่ได้{two ? ' รอบบ่ายให้สแกน QR เดิมอีกครั้งหลังพักเที่ยง' : ''}</p>
              </div>
            </div>
            <div className="ev-acts ev-qr-acts">
              <button type="button" className="btn pri" disabled={!link} onClick={() => setScreen(true)}><Icon name="qr" size={18} />เปิดจอ QR หน้าห้อง</button>
              <button type="button" className="btn" disabled={!link} onClick={copy}><Icon name={copied ? 'check' : 'copy'} size={18} />{copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}</button>
              {link && <a className="btn" href={link} target="_blank" rel="noopener noreferrer"><Icon name="link" size={18} />เปิดหน้าผู้เรียน</a>}
            </div>
            <div className="ev-ci-docs">
              <Icon name="notes" size={18} />
              <span>{mats.length ? <>เอกสารหลังเช็กอิน <b>{fmtN(now)}</b> รายการเปิดได้ทันที{later ? <> | <b>{fmtN(later)}</b> รายการส่งทางอีเมลหลังอบรม</> : null}</> : 'ยังไม่มีเอกสารประกอบการบรรยาย ผู้เรียนเช็กอินได้ แต่ยังไม่เห็นเอกสาร'}</span>
              <button type="button" className="lnk" onClick={() => openRun(r.id, 'doc')}>{mats.length ? 'ดูรายการเอกสาร' : 'ใส่เอกสาร'}</button>
            </div>
          </Card>
          <Card title="ยังไม่มา" sub={`${fmtN(ppl.length - cameReg.length)} คน | ${byHand ? 'เช็กอินให้คนที่ไม่สะดวกใช้มือถือ' : canEdit ? 'เช็กอินให้ได้ในวันอบรม' : 'บัญชีนี้ดูได้อย่างเดียว'}`}>
            {ppl.length ? (
              <>
                {(cameReg.length < ppl.length || !!t) && (
                  <label className="ev-q">
                    <Icon name="search" size={18} />
                    <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="ค้นหาชื่อ บริษัท หรือเบอร์" aria-label="ค้นหาผู้เรียนที่ยังไม่มา" />
                  </label>
                )}
                {left.length ? (
                  <div className="ev-list ev-left">
                    {left.slice(0, 8).map((p) => (
                      <div className="ev-li" key={p.id || p.name}>
                        <span className="ev-grow">{withPre(p.pre, p.name)}<small className="ev-t2">{p.o.payer}{p.table ? ` | โต๊ะ ${p.table}` : ''}{p.o.pay !== 'paid' ? ' | ค้างจ่าย' : ''}</small></span>
                        {byHand && <button type="button" className="btn xs" onClick={() => byStaff(p)}>เช็กอินให้</button>}
                      </div>
                    ))}
                    {left.length > 8 && <p className="ev-t2 ev-more">และอีก {fmtN(left.length - 8)} คน พิมพ์ชื่อเพื่อค้นหา</p>}
                  </div>
                ) : (
                  <p className="ev-empty">{t ? 'ไม่พบชื่อนี้ในคนที่ยังไม่มา' : 'มาครบทุกคนแล้ว'}</p>
                )}
              </>
            ) : (
              <p className="ev-empty">รุ่นนี้ยังไม่มีผู้สมัคร <button type="button" className="lnk" onClick={() => openRun(r.id, 'reg')}>ใส่รายชื่อผู้สมัคร</button> ผู้เรียนที่ไม่มีชื่อเช็กอินแบบหน้างานได้</p>
            )}
          </Card>
        </div>
        <div className="ev-stack ev-ci-side">
          <div className="kpis ev-ci-k" style={{ '--n': two ? 3 : 2 } as CSSProperties}>
            <Kpi hero label="มาแล้ว" value={fmtN(cameN)} unit={`/ ${fmtN(total)}`} foot={<>ยังไม่มา <b>{fmtN(Math.max(0, total - cameN))}</b></>} />
            {two ? <Kpi label="รอบบ่าย" value={fmtN(pm.size)} unit="คน" foot="สแกนหลังพักเที่ยง" /> : <Kpi label="Walk-in" value={fmtN(walkN)} unit="คน" foot="ลงทะเบียนหน้างาน" />}
            <Kpi label="ค้างจ่ายที่มาแล้ว" value={fmtN(unpaid)} unit="คน" foot={unpaid ? <span className="bad">แจ้งบัญชีก่อนพักเที่ยง</span> : 'ไม่มี'} />
            {two && <Kpi label="Walk-in" value={fmtN(walkN)} unit="คน" foot="ลงทะเบียนหน้างาน" />}
          </div>
          <Card
            title="ล่าสุด"
            id="ev-recent"
            sub={all.length ? `เช็กอิน ${fmtN(all.length)} ครั้ง` : undefined}
            link={all.length ? <button type="button" className="btn xs" onClick={csv} title="คอลัมน์เดียวกับแบบฟอร์มลงทะเบียนวันอบรมเดิม"><Icon name="download" size={16} />ดาวน์โหลดรายชื่อ</button> : undefined}
          >
            {all.length ? (
              <div className="ev-list">
                {all.slice(0, 12).map((x) => {
                  const p = x.walk ? undefined : ppl.find((y) => y.id === x.pid);
                  const due = !!x.walk || (!!p && p.o.pay !== 'paid');
                  return (
                    <div className="ev-li" key={x.key}>
                      <span className="ev-grow">
                        {withPre(x.pre || p?.pre, x.fix?.name || bareName(x.name))}
                        <small className="ev-t2">{x.walk ? `Walk-in | ${x.walk.co || 'ไม่ระบุบริษัท'}` : p?.o.payer || 'ไม่อยู่ในรายชื่อแล้ว'}{p?.table ? ` | โต๊ะ ${p.table}` : ''} | {x.by === 'self' ? 'สแกนเอง' : `ทีมเช็กอินให้${x.who ? ` (${x.who})` : ''}`}</small>
                        {x.fix && <small className="ev-t2 ev-fix">แก้ข้อมูลใบประกาศ: {[x.fix.name && `ชื่อ (เดิม ${bareName(x.name)})`, x.fix.email && 'อีเมล'].filter(Boolean).join(' และ ')}</small>}
                      </span>
                      <Status kind={due ? 'wait' : 'done'}>{two ? (x.part ? 'บ่าย ' : 'เช้า ') : ''}{x.at}{due ? ' | ค้างจ่าย' : ''}</Status>
                      {canEdit && <button type="button" className="lnk ev-undo" onClick={() => undo(x)} aria-label={`ยกเลิกการเช็กอินของ ${x.fix?.name || bareName(x.name)}`}>ยกเลิก</button>}
                    </div>
                  );
                })}
                {all.length > 12 && <p className="ev-t2 ev-more">และอีก {fmtN(all.length - 12)} ครั้ง ดูทั้งหมดในไฟล์ที่ดาวน์โหลด</p>}
              </div>
            ) : (
              <p className="ev-empty">ยังไม่มีใครเช็กอินวันนี้ รายชื่อจะขึ้นที่นี่ภายในไม่กี่วินาทีหลังผู้เรียนสแกน</p>
            )}
          </Card>
        </div>
      </div>
      {screen && link && <QrScreen r={r} day={day} date={date} link={link} came={cameN} total={total} onClose={() => setScreen(false)} />}
    </>
  );
}

// ---------------------------------------------------------------- แผนโปรโมต

/**
 * แผนโปรโมต of a run: its pieces (ชิ้นงาน) on a board from Brief to โพสต์แล้ว, and on a time line counted from the run's
 * first day, one lane a channel. The team's runs keep their pieces (evStore evrun/<run>/a.; owner, Dec 2569: "แก้ไข
 * ยังไงหรอครับ"): add one, open one to change or delete it, or move it on a stage from its card; an empty board starts from
 * the usual set (starterAssets). The sample run shows its own pieces and its campaigns' spans, read only.
 */
function Promo(ctx: Ctx) {
  return ctx.real ? <RealPromo {...ctx} /> : <PromoView {...ctx} r={ctx.runs.find((x) => x.id === 'r5')!} assets={SAMPLE_ASSETS} items={SAMPLE_PROMO} />;
}

function RealPromo(ctx: Ctx) {
  const { runs, today, pick, canEdit } = ctx;
  const { engine: e } = useApp();
  const ok = runs.filter((r) => r.status !== 'cancel');
  const def = ok.filter((r) => r.end >= today).sort((a, b) => a.start.localeCompare(b.start))[0] || [...ok].sort((a, b) => b.end.localeCompare(a.end))[0] || runs[0];
  const [rid, setRid] = useState(pick && runs.some((r) => r.id === pick) ? pick : def?.id || '');
  const [edit, setEdit] = useState<AssetRec | 'new' | null>(null);
  const r = runs.find((x) => x.id === rid) || def;
  if (!r) return null;
  const assets = assetsOf(e.ev, r.id);
  return (
    <>
      <PromoView
        {...ctx}
        r={r}
        assets={assets}
        items={assetPromo(assets)}
        setRid={runs.length > 1 ? setRid : undefined}
        onAdd={canEdit ? () => setEdit('new') : undefined}
        onEdit={canEdit ? (a) => setEdit(a as AssetRec) : undefined}
        onMove={canEdit ? (a, stage) => void e.saveAsset(r.id, { ...(a as AssetRec), stage }) : undefined}
        onStarter={canEdit ? () => void e.saveAssets(r.id, starterAssets(r)) : undefined}
      />
      {edit && <AssetForm key={r.id} run={r.id} start={r.start} a={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

/** Where a time line of days from the run begins and ends: T-60 to T+30, wider in steps of 15 days for what is outside. */
function promoSpan(items: PromoItem[]): [number, number] {
  const ds = items.flatMap((p) => [p.from, p.to]);
  return [Math.min(-60, Math.floor(Math.min(0, ...ds) / 15) * 15), Math.max(30, Math.ceil(Math.max(0, ...ds) / 15) * 15)];
}
/** Points of one lane on the same day become one (its pieces listed when pointed at; the least far on decides the
 *  colour), each with the room to the next point for its words. */
function lanePoints(xs: PromoItem[], to: number) {
  const rank = { todo: 0, doing: 1, done: 2 } as const;
  const days = [...new Set(xs.map((p) => p.from))].sort((a, b) => a - b);
  return days.map((d, i) => {
    const at = xs.filter((p) => p.from === d);
    const state = at.reduce((s, p) => (rank[p.state] < rank[s] ? p.state : s), at[0].state);
    return { d, at, state, room: (days[i + 1] ?? to + 1) - d };
  });
}

function PromoView({ r, today, assets, items, setRid, runs, onAdd, onEdit, onMove, onStarter, real }: Ctx & {
  r: Run; assets: Asset[]; items: PromoItem[]; setRid?: (id: string) => void;
  onAdd?: () => void; onEdit?: (a: Asset) => void; onMove?: (a: Asset, s: AssetStage) => void; onStarter?: () => void;
}) {
  const [f, setF] = useState<'all' | 'late' | AssetStage>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const lateOf = (a: Asset) => (real && a.stage !== 'posted' && addDays(r.start, a.d) < today ? daysBetween(addDays(r.start, a.d), today) : 0);
  const lateN = assets.filter((a) => lateOf(a) > 0).length;
  const shown = assets.filter((a) => (f === 'all' ? true : f === 'late' ? lateOf(a) > 0 : a.stage === f)).sort((x, y) => x.d - y.d);
  const open = openId ? assets.find((a) => a.id === openId) : undefined;
  const [from, to] = promoSpan(items);
  const at = (d: number) => ((d - from) / (to - from)) * 100;
  const now = daysBetween(r.start, today);
  const eb = r.price.earlyEnd && r.price.early < r.price.normal ? daysBetween(r.start, r.price.earlyEnd) : null;
  const lanes = [...new Set(items.map((p) => p.lane))];
  const ticks = [...new Set([from, -45, -30, -14, -7, 0, 14, to])].filter((t) => t >= from && t <= to).sort((a, b) => a - b);
  const starter = onStarter ? starterAssets(r) : [];
  const line = (cls: string, d: number, label: string) =>
    d >= from && d <= to && <i className={'ev-g-line ' + cls} style={{ left: `calc(var(--g-name) + (100% - var(--g-name)) * ${at(d) / 100})` }} aria-hidden="true"><span>{label}</span></i>;
  return (
    <>
      <Head
        title="แผนโปรโมต"
        sub={`${r.name} | อบรม ${isoTh(r.start)} | วันของชิ้นงานนับจากวันอบรม เลื่อนวันอบรมแล้วเลื่อนตามเอง`}
        right={
          <>
            {setRid && (
              <select className="fld ev-pick" value={r.id} onChange={(ev) => setRid(ev.target.value)} aria-label="รุ่น">
                {runs.map((x) => <option key={x.id} value={x.id}>{x.name} | {spanTh(x.start, x.end)}</option>)}
              </select>
            )}
            {onAdd && assets.length > 0 && <button type="button" className="btn pri" onClick={onAdd}><Icon name="plus" size={16} />เพิ่มชิ้นงาน</button>}
          </>
        }
      />
      {items.length > 0 && (
        <Card title="ไทม์ไลน์" id="ev-gantt" sub={`${tDay(from)} ถึง ${tDay(to)}`}>
          <div className="ev-gw">
            <div className={'ev-gantt' + (real ? ' pt' : '')} role="table" aria-label="แผนโปรโมตตามช่องทาง">
              <div className="ev-g-row ev-g-head" role="row">
                <span role="columnheader">ช่องทาง</span>
                <span className="ev-g-track" role="columnheader">
                  {ticks.map((t) => <span key={t} className="ev-g-tick" style={{ left: `${at(t)}%` }}>{tDay(t)}</span>)}
                </span>
              </div>
              {lanes.map((l) => {
                const xs = items.filter((p) => p.lane === l);
                const spans = xs.filter((p) => p.from !== p.to);
                return (
                  <div className="ev-g-row" role="row" key={l}>
                    <b role="rowheader">{l}</b>
                    <span className="ev-g-track" role="cell">
                      {spans.map((p) => (
                        <span key={'s' + p.from} className={'ev-g-it ' + p.state} style={{ left: `${at(p.from)}%`, width: `${at(p.to + 1) - at(p.from)}%` }} title={`${p.label} | ${dmTh(addDays(r.start, p.from))} ถึง ${dmTh(addDays(r.start, p.to))}`}>{p.label}</span>
                      ))}
                      {lanePoints(xs.filter((p) => p.from === p.to), to).map((g) => {
                        const words = g.at.map((p) => p.label).filter(Boolean);
                        const label = words.length ? words[0] + (words.length > 1 ? ` +${words.length - 1}` : '') : '';
                        return (
                          <span key={g.d} className="ev-g-pt-w" style={{ left: `${at(g.d)}%`, maxWidth: `${at(g.d + g.room) - at(g.d)}%` }} title={`${tDay(g.d)} | ${dmTh(addDays(r.start, g.d))}\n${words.join('\n') || 'โพสต์'}`}>
                            <i className={'ev-g-pt ' + g.state} />
                            {label && g.room >= 4 && <em>{label}</em>}
                          </span>
                        );
                      })}
                    </span>
                  </div>
                );
              })}
              {line('now', now, `วันนี้ ${tDay(now)}`)}
              {eb != null && line('eb', eb, 'ปิด Early bird')}
            </div>
          </div>
          <div className={'ev-legend' + (real ? ' pt' : '')}>
            <span><i className="done" />โพสต์แล้ว</span><span><i className="doing" />กำลังทำ</span><span><i className="todo" />ยังไม่เริ่ม (Brief)</span>
          </div>
        </Card>
      )}
      {assets.length === 0 ? (
        <Card title="ชิ้นงาน" id="ev-assets" sub="ทุกชิ้นที่จะลง พร้อมวันโพสต์และช่องทาง">
          <div className="ev-a-empty">
            <p>{real ? 'รุ่นนี้ยังไม่มีชิ้นงาน' : 'ยังไม่มีชิ้นงาน'}{onStarter ? ` เริ่มจากชุดมาตรฐาน ${fmtN(starter.length)} ชิ้นด้านล่าง ระบบลงวันโพสต์ให้ตามวันอบรม แก้หรือลบทีหลังได้ หรือเพิ่มทีละชิ้นเอง` : ''}</p>
            {onStarter && (
              <div className="ev-box ev-tw flush">
                <table className="ev-tbl">
                  <thead><tr><th>วันโพสต์</th><th>ชิ้นงาน</th><th>ช่องทาง</th></tr></thead>
                  <tbody>
                    {starter.map((x) => (
                      <tr key={x.title}>
                        <td className="ev-a-d"><span>{dmTh(addDays(r.start, x.d))}</span><small className="ev-t2">{tDay(x.d)}</small></td>
                        <td><span className="ev-nm">{x.title}</span><small className="ev-t2">{x.kind}</small></td>
                        <td>{x.ch}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {onStarter && onAdd && (
              <div className="ev-a-go">
                <button type="button" className="btn pri" onClick={onStarter}>เริ่มจากชุดมาตรฐาน {fmtN(starter.length)} ชิ้น</button>
                <button type="button" className="btn" onClick={onAdd}><Icon name="plus" size={16} />เพิ่มทีละชิ้น</button>
              </div>
            )}
          </div>
        </Card>
      ) : (
        <Card title="ชิ้นงาน" id="ev-assets" sub={`${fmtN(assets.length)} ชิ้น | เรียงตามวันโพสต์`} flush>
          <div className="ev-a-bar">
            <Segmented
              label="ขั้นของชิ้นงาน"
              value={f}
              onChange={setF}
              options={[
                { v: 'all', label: 'ทั้งหมด', n: assets.length },
                ...(lateN ? [{ v: 'late' as const, label: 'เลยวันโพสต์', n: lateN, od: true }] : []),
                ...ASSET_STAGES.map(([k, l]) => ({ v: k, label: l, n: assets.filter((a) => a.stage === k).length })),
              ]}
            />
          </div>
          <div className="ev-tw">
            <table className="ev-tbl ev-stk ev-stk-asset">
              <thead><tr><th>วันโพสต์</th><th>ชิ้นงาน</th><th>ช่องทาง</th><th>ขั้น</th><th>ไฟล์</th></tr></thead>
              <tbody>
                {shown.map((a) => {
                  const late = lateOf(a);
                  return (
                    <tr key={a.id} className="ev-click" onClick={() => setOpenId(a.id)}>
                      <td className="ev-a-d">
                        <span>{dmTh(addDays(r.start, a.d))}</span>
                        <small className="ev-t2">{tDay(a.d)}{late > 0 && <> | <span className="ev-a-late">เลยมา {fmtN(late)} วัน</span></>}</small>
                      </td>
                      <td>
                        <button type="button" className="lnk ev-nm" onClick={(ev) => (ev.stopPropagation(), setOpenId(a.id))}>{a.title}</button>
                        <small className="ev-t2">{a.kind || 'ชิ้นงาน'}</small>
                      </td>
                      <td>{a.ch || '—'}</td>
                      <td><Status kind={ASSET_KIND[a.stage]}>{ASSET_STAGE_TH[a.stage]}</Status></td>
                      <td className={a.url ? undefined : 'ev-ph-no'}>{a.url ? <a className="lnk" href={a.url} target="_blank" rel="noopener noreferrer" onClick={(ev) => ev.stopPropagation()}>เปิดไฟล์</a> : <span className="ev-t2">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && <p className="ev-empty ev-pad">ไม่มีชิ้นงานในขั้นนี้</p>}
          </div>
          <p className="ev-note ev-a-foot">กดแถวเพื่อเปิดดูรายละเอียดของชิ้นงาน{onMove ? ' ย้ายไปขั้นถัดไป แก้ไข หรือลบ' : ''}</p>
        </Card>
      )}
      {open && (
        <AssetPanel
          a={open}
          r={r}
          late={lateOf(open)}
          real={!!real}
          onClose={() => setOpenId(null)}
          onMove={onMove && ((s) => onMove(open, s))}
          onEdit={onEdit && (() => (setOpenId(null), onEdit(open)))}
        />
      )}
    </>
  );
}

const ASSET_KIND: Record<AssetStage, StatusKind> = { brief: 'todo', design: 'doing', review: 'wait', sched: 'doing', posted: 'done' };
/** "8 ธ.ค. 2569 เวลา 14:05" for a time a record was saved (Bangkok); '' when it does not read. */
function savedTh(at: string): string {
  const t = new Date(at);
  if (!at || isNaN(t.getTime())) return '';
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(t);
  return `${isoTh(iso)} เวลา ${bkkHhmm(t)} น.`;
}

/**
 * A piece opened from its row (owner, Dec 2569: "จะเปิดเข้าไปดูได้มั้ย"): its stage among the five with the way to the
 * next, when and where it goes out, its file and brief, and who changed it last; แก้ไข opens its form. Read only
 * without แก้ไขคอร์สอบรม (and for the sample).
 */
export function AssetPanel({ a, r, late, real, onClose, onMove, onEdit }: { a: Asset; r: Run; late: number; real: boolean; onClose: () => void; onMove?: (s: AssetStage) => void; onEdit?: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useDialog(ref, { focus: 'dialog' });
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const kd = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !isTopDialog(ref.current)) return;
      ev.stopPropagation();
      commitFocus();
      close.current();
    };
    document.addEventListener('keydown', kd, true);
    return () => document.removeEventListener('keydown', kd, true);
  }, []);
  const at = ASSET_STAGES.findIndex(([k]) => k === a.stage);
  const next = nextStage(a.stage);
  const rec = a as Partial<AssetRec>;
  const saved = rec.at ? savedTh(rec.at) : '';
  return (
    <>
      <div className="ev-dr-back" onClick={onClose} />
      <aside ref={ref} className="ev-drawer" role="dialog" aria-modal="true" aria-label={a.title} tabIndex={-1}>
        <div className="ev-dr-h">
          <div className="ev-grow">
            <b className="ev-dr-t">{a.title}</b>
            <small className="ev-t2">{[a.kind, a.ch].filter(Boolean).join(' | ')}</small>
          </div>
          {onEdit && <button type="button" className="btn sm" onClick={onEdit}>แก้ไขชิ้นงาน</button>}
          <button type="button" className="dlg-x" onClick={onClose} aria-label="ปิด"><Icon name="close" size={18} /></button>
        </div>
        <div className="ev-dr-b">
          <div className="ev-box">
            <h3 className="ev-h3">ขั้นตอน</h3>
            <ol className="ev-pstep" aria-label="ขั้นของชิ้นงาน">
              {ASSET_STAGES.map(([k, l], i) => (
                <li key={k} className={i < at ? 'done' : i === at ? 'now' : undefined} aria-current={i === at ? 'step' : undefined}>
                  <i aria-hidden="true" />
                  <span>{l}</span>
                </li>
              ))}
            </ol>
            {onMove && next ? (
              <div className="ev-pstep-go">
                <span className="ev-t2">ตอนนี้: {ASSET_STAGE_TH[a.stage]}</span>
                <button type="button" className="btn pri sm" onClick={() => onMove(next)}>ย้ายไป {ASSET_STAGE_TH[next]}</button>
              </div>
            ) : (
              <p className="ev-t2 ev-pstep-go">{next ? `ตอนนี้: ${ASSET_STAGE_TH[a.stage]}` : 'โพสต์แล้ว ครบทุกขั้น'}</p>
            )}
          </div>
          <div className="ev-box">
            <h3 className="ev-h3">รายละเอียด</h3>
            <dl className="ev-kv">
              <dt>วันโพสต์</dt>
              <dd>
                {isoTh(addDays(r.start, a.d))} ({tDay(a.d)})
                {late > 0 && <><br /><Status kind="urgent">เลยวันโพสต์มา {fmtN(late)} วัน</Status></>}
              </dd>
              <dt>ช่องทาง</dt><dd>{a.ch || '—'}</dd>
              <dt>ประเภท</dt><dd>{a.kind || '—'}</dd>
              <dt>ไฟล์</dt>
              <dd>{a.url ? <a className="lnk" href={a.url} target="_blank" rel="noopener noreferrer">เปิดไฟล์ ({a.url.replace(/^https:\/\//, '').split(/[/?#]/)[0]})</a> : 'ยังไม่มีลิงก์ไฟล์'}</dd>
              <dt>รุ่น</dt><dd>{r.name}</dd>
            </dl>
          </div>
          <div className="ev-box">
            <h3 className="ev-h3">Brief หรือโน้ต</h3>
            <p className={'ev-a-brief' + (a.note ? '' : ' ev-t2')}>{a.note || 'ยังไม่มี Brief'}</p>
          </div>
          {saved && <p className="ev-note">แก้ไขล่าสุด {saved}{rec.by ? ` โดย ${rec.by}` : ''}</p>}
          {!onEdit && <p className="ev-note">{real ? 'แก้ชิ้นงานได้เมื่อมีสิทธิ์ แก้ไขคอร์สอบรม' : 'ชิ้นงานตัวอย่าง เปิดดูได้อย่างเดียว'}</p>}
        </div>
      </aside>
    </>
  );
}

// ---------------------------------------------------------------- แคมเปญและลิงก์สมัคร

function Ads({ runs }: Ctx) {
  const r = runs.find((x) => x.id === 'r5')!;
  const spent = SAMPLE_CAMPAIGNS.reduce((n, c) => n + c.spent, 0);
  const regs = SAMPLE_CAMPAIGNS.reduce((n, c) => n + c.reg, 0), paid = SAMPLE_CAMPAIGNS.reduce((n, c) => n + c.paid, 0);
  const clicks = SAMPLE_CAMPAIGNS.reduce((n, c) => n + c.clicks, 0);
  const [copied, setCopied] = useState('');
  const links = [['Facebook / IG แอด', 'facebook', 'paid'], ['LinkedIn แอด', 'linkedin', 'paid'], ['LINE OA', 'line', 'broadcast'], ['อีเมลลูกค้า', 'email', 'crm'], ['ฝ่ายขาย', 'sales', 'referral']] as const;
  const url = (src: string, med: string) => `https://gcc.example/course/${r.code.toLowerCase()}?utm_source=${src}&utm_medium=${med}&utm_campaign=${r.code.toLowerCase()}`;
  const copy = (u: string) => {
    void navigator.clipboard?.writeText(u).catch(() => undefined);
    setCopied(u);
  };
  return (
    <>
      <Head title="แคมเปญและลิงก์สมัคร" sub={`${r.name} | ผลของแต่ละช่องทาง นับจากลิงก์ UTM และโค้ดส่วนลดที่ผู้สมัครใช้`} />
      <div className="kpis">
        <Kpi hero label="ค่าโฆษณาที่ใช้แล้ว" value={fmtN(spent)} unit="บาท" foot={<>งบรวม <b>{fmtN(SAMPLE_CAMPAIGNS.reduce((n, c) => n + c.budget, 0))}</b> บาท</>} />
        <Kpi label="คลิกเข้าหน้าสมัคร" value={fmtN(clicks)} unit="ครั้ง" foot={<>สมัคร <b>{fmtN(regs)}</b> คน | {pct(regs, clicks)}%</>} />
        <Kpi label="ชำระเงินแล้ว" value={fmtN(paid)} unit="คน" foot={<>จากผู้สมัครผ่านแคมเปญ {fmtN(regs)} คน</>} />
        <Kpi label="ค่าโฆษณาต่อที่นั่งที่ขายได้" value={fmtN(Math.round(spent / Math.max(1, paid)))} unit="บาท" foot={<>ราคาปกติ <b>{fmtN(r.price.normal)}</b> บาทต่อคน</>} />
      </div>
      <Card title="แคมเปญ" id="ev-camp" flush>
        <div className="ev-tw">
          <table className="ev-tbl">
            <thead><tr><th>แคมเปญ</th><th>ช่องทาง</th><th>ช่วง</th><th className="num">ใช้ไป / งบ (บาท)</th><th className="num">คลิก</th><th className="num">สมัคร</th><th className="num">ชำระ</th><th className="num">ต่อที่นั่ง</th><th>สถานะ</th></tr></thead>
            <tbody>
              {SAMPLE_CAMPAIGNS.map((c) => {
                const ps = perSeat(c);
                return (
                  <tr key={c.name}>
                    <td className="ev-nm">{c.name}</td><td>{c.channel}</td><td>{c.span}</td>
                    <td className="num">{c.budget ? `${fmtN(c.spent)} / ${fmtN(c.budget)}` : 'ไม่มีค่าใช้จ่าย'}</td>
                    <td className="num">{fmtN(c.clicks)}</td><td className="num">{fmtN(c.reg)}</td><td className="num">{fmtN(c.paid)}</td>
                    <td className="num">{ps == null ? '—' : fmtN(ps)}</td>
                    <td><Status kind={c.state === 'doing' ? 'doing' : 'closed'}>{c.state === 'doing' ? 'กำลังยิง' : 'จบแล้ว'}</Status></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="ลิงก์สมัครแยกช่องทาง" id="ev-utm" sub="ใช้ลิงก์ของช่องทางนั้นทุกครั้ง ระบบจึงนับได้ว่าผู้สมัครมาจากไหน">
        <div className="ev-list">
          {links.map(([l, src, med]) => {
            const u = url(src, med);
            return (
              <div className="ev-li" key={src}>
                <span className="ev-grow"><b className="ev-nm">{l}</b><small className="ev-t2 ev-url">{u}</small></span>
                <button type="button" className="btn xs" onClick={() => copy(u)}><Icon name="copy" size={16} />{copied === u ? 'คัดลอกแล้ว' : 'คัดลอก'}</button>
              </div>
            );
          })}
        </div>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- ผู้เรียนทั้งหมด

function People({ orders, runs, openRun }: Ctx) {
  const [q, setQ] = useState('');
  const runOf = (id: string) => runs.find((r) => r.id === id);
  const ppl = orders.flatMap((o) => o.people.map((p) => ({ ...p, o })));
  const shown = q.trim() ? ppl.filter((p) => (p.name + p.en + p.role + p.o.payer).toLowerCase().includes(q.trim().toLowerCase())) : ppl;
  const done = runs.filter((r) => r.status === 'done');
  return (
    <>
      <Head title="ผู้เรียนทั้งหมด" sub={`ทุกคนที่สมัครทุกรุ่น ผูกกับบริษัทในฐานลูกค้า | รุ่นที่จบแล้ว ${fmtN(done.length)} รุ่น ${fmtN(done.reduce((n, r) => n + r.reg, 0))} คน`} />
      <label className="ev-q wide">
        <Icon name="search" size={18} />
        <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="ค้นหาชื่อ ตำแหน่ง หรือบริษัท" aria-label="ค้นหาผู้เรียน" />
      </label>
      <div className="card ev-tw">
        <table className="ev-tbl">
          <thead><tr><th>ผู้เรียน</th><th>บริษัท</th><th>รุ่น</th><th>ใบประกาศ</th><th>รับข่าวคอร์สถัดไป</th><th>ให้ฝ่ายขายติดต่อ</th></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.name}>
                <td><b className="ev-nm">{p.name}</b><small className="ev-t2">{p.role}</small></td>
                <td>{p.o.payer}<small className="ev-t2">{p.o.gcc || 'ยังไม่ผูกกับฐานลูกค้า'}</small></td>
                <td><button type="button" className="lnk" onClick={() => openRun(p.o.run, 'reg')}>{runOf(p.o.run)?.name}</button></td>
                <td>{p.en ? <Status kind="todo">รอวันอบรม</Status> : <Status kind="wait">ขาดชื่อภาษาอังกฤษ</Status>}</td>
                <td><Status kind={p.o.consent.news ? 'done' : 'todo'}>{p.o.consent.news ? 'ยินยอม' : 'ไม่ยินยอม'}</Status></td>
                <td><Status kind={p.o.consent.sales ? 'done' : 'todo'}>{p.o.consent.sales ? 'ยินยอม' : 'ไม่ยินยอม'}</Status></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="ev-empty ev-pad">ไม่พบผู้เรียนที่ตรงกับคำค้น</p>}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- ส่งต่อฝ่ายขาย

const LEAD_KIND: Record<Lead['state'], StatusKind> = { new: 'wait', sent: 'doing', quote: 'doing', won: 'done' };
function Leads() {
  const [f, setF] = useState<'all' | Lead['state']>('all');
  const n = (s: Lead['state']) => SAMPLE_LEADS.filter((l) => l.state === s).length;
  const shown = SAMPLE_LEADS.filter((l) => f === 'all' || l.state === f);
  return (
    <>
      <Head title="ส่งต่อฝ่ายขาย" sub="ผู้เรียนที่ตอบในแบบประเมินว่าสนใจให้ GCC ช่วยเรื่อง CFO ต่อ และยินยอมให้ฝ่ายขายติดต่อ" />
      <Segmented
        label="สถานะ"
        value={f}
        onChange={setF}
        options={[{ v: 'all', label: 'ทั้งหมด', n: SAMPLE_LEADS.length }, { v: 'new', label: LEAD_TH.new, n: n('new'), od: true }, { v: 'sent', label: LEAD_TH.sent, n: n('sent') }, { v: 'quote', label: LEAD_TH.quote, n: n('quote') }, { v: 'won', label: LEAD_TH.won, n: n('won') }]}
      />
      <div className="card ev-tw">
        <table className="ev-tbl">
          <thead><tr><th>บริษัท</th><th>มาจาก</th><th>สนใจเรื่อง</th><th>ช่วงเวลา</th><th>งบประมาณ</th><th>สถานะ</th><th /></tr></thead>
          <tbody>
            {shown.map((l) => (
              <tr key={l.company}>
                <td><b className="ev-nm">{l.company}</b><small className="ev-t2">{l.gcc || 'ยังไม่มีในฐานลูกค้า'}</small></td>
                <td>{l.from}</td><td>{l.want}</td><td>{l.when}</td><td>{l.budget}</td>
                <td><Status kind={LEAD_KIND[l.state]}>{LEAD_TH[l.state]}</Status></td>
                <td className="num">{l.state === 'new' && <button type="button" className="btn xs" disabled title="ใช้ได้เมื่อระบบเก็บรุ่นจริง">ส่งเข้า Sales Tracker</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ev-note">เมื่อระบบเก็บข้อมูลจริง ปุ่ม ส่งเข้า Sales Tracker จะสร้างงานขายให้บริษัทนั้น พร้อมบอกว่ามาจากคอร์สรุ่นไหน</p>
    </>
  );
}

// ---------------------------------------------------------------- หลักสูตรและแม่แบบ

function Courses({ goPage }: Ctx) {
  return (
    <>
      <Head title="หลักสูตรและแม่แบบ" sub="หลักสูตรที่เปิดสอน และแม่แบบแผนงานที่ทุกรุ่นใช้ วันของแต่ละงานคิดจากวันอบรมของรุ่น" />
      <div className="ev-g3">
        {SAMPLE_COURSES.map((c) => (
          <Card key={c.id} title={c.title} id={'ev-c-' + c.id} sub={`${c.days} วัน | ${c.hours} ชั่วโมง`}>
            <dl className="ev-kv">
              <dt>รูปแบบ</dt><dd>{c.modes.map((m) => MODE_TH[m]).join(' และ ')}</dd>
              <dt>ราคาปกติ</dt><dd>{fmtN(c.price)} บาทต่อคน</dd>
              <dt>จัดไปแล้ว</dt><dd>{fmtN(c.runs)} รุ่น | {fmtN(c.people)} คน</dd>
            </dl>
            <div className="ev-acts"><button type="button" className="btn sm" onClick={() => goPage('batches')}>ดูรุ่นของหลักสูตรนี้</button></div>
          </Card>
        ))}
      </div>
      <Phases
        title="แม่แบบแผนงานรุ่น"
        id="ev-tpl"
        sub="ใช้กับทุกรุ่น | T-60 คือ 60 วันก่อนวันอบรม | แผนนี้ขึ้นใน Master Plan ของทุกรุ่น"
        cols={['งาน', 'เริ่ม', 'ใช้เวลา', 'ผู้รับผิดชอบ']}
        list={RUN_PLAN.map((ph, i) => ({
          name: `${i + 1}. ${ph.name}`,
          n: `${ph.steps.length} งาน`,
          rows: ph.steps.map((st) => [
            <><span className="ev-wbs">{st.wbs}</span> {st.name}</>,
            st.day === 0 && !st.after ? 'วันอบรม' : st.after ? `T+${st.day} หลังวันสุดท้าย` : `T${st.day}`,
            st.days ? `${st.days} วัน` : 'ทุกวันอบรม',
            st.owner,
          ]),
        }))}
      />
    </>
  );
}
