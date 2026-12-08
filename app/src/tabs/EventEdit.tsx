import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../state';
import { commitFocus, isTopDialog, useDialog } from '../components/useDialog';
import { DateField, Status } from '../components/ui';
import { Icon } from '../components/icons';
import { addDays, daysBetween, dmTh, fmtN, isoTh, todayISO } from '../lib/format';
import {
  ASSET_CHANNELS, ASSET_DAY_MAX, ASSET_DAY_MIN, ASSET_KINDS, ASSET_STAGES, MAT_KIND_TH, MAT_WHEN_TH, MODE_TH, PAY_TH, RUN_PLAN, RUN_TH, SAMPLE_COURSES, okUrl, stepDates, tDay,
  type AssetStage, type Course, type EvMode, type Material, type MatKind, type Order, type PayState, type RunStatus,
} from '../lib/event';
import { ASSET_NOTE_MAX, ASSET_TITLE_MAX, MATS_MAX, PEOPLE_MAX, nextNo, shortId, type AssetRec, type RunRec } from '../lib/evStore';
import { PREFIXES, okEmail, okPhone } from '../lib/evCheckin';

/**
 * คอร์สอบรม: making and changing the team's runs (lib/evStore.ts, with แก้ไขคอร์สอบรม, ev.edit), each a few plain steps
 * (owner, Dec 2569: "งานทั้งหมดผมต้องการที่เป็นขั้นตอน ไม่รวบรัด ขอให้เข้าใจง่าย เข้าถึงง่ายไม่รก"):
 *
 *   NewRun     สร้างรุ่นใหม่: course, days, place, price, then what will be made (a draft, its checklist) before it is
 *   RunForm    ตั้งค่ารุ่น: the run's details, its status, the rehearsal of check-in, deleting it
 *   MatsEdit   เอกสารประกอบการบรรยาย: the documents an attendee's phone lists once checked in
 *   OrderForm  a registration: who pays, and each attendee with the phone or e-mail they check in with
 *   AssetForm  a piece of the run's promotion (แผนโปรโมต): what it is, where and when it goes out, how far it is
 */

const digits = (s: string, n = 7) => s.replace(/[^\d]/g, '').slice(0, n);
const courseOf = (id: string): Course => SAMPLE_COURSES.find((c) => c.id === id) || SAMPLE_COURSES[0];
const defTime = (c: Course) => (c.hours / c.days <= 3 ? '13:00–16:00' : '09:00–16:00');
const DAYS = [1, 2, 3, 4, 5];
const MODES: EvMode[] = ['onsite', 'online', 'hybrid'];

/** A side panel that closes with Escape (as every dialog of the site). */
export function usePanel(onClose: () => void) {
  const ref = useRef<HTMLElement>(null);
  useDialog(ref);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const kd = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !isTopDialog(ref.current)) return;
      ev.stopPropagation();
      commitFocus();
      closeRef.current();
    };
    document.addEventListener('keydown', kd, true);
    return () => document.removeEventListener('keydown', kd, true);
  }, []);
  return ref;
}

/** One numbered step of a form: its number, what it asks, its fields. */
export function Sec({ n, id, title, hint, children }: { n: number; id: string; title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="ev-sf" role="group" aria-labelledby={id}>
      <h3 id={id} className="ev-sf-h"><span className="ev-sn" aria-hidden="true">{n}</span>{title}</h3>
      {hint && <p className="ev-sf-hint">{hint}</p>}
      {children}
    </div>
  );
}
/** A row of choices, one picked (a radio group that looks like chips). */
function Chips<V extends string>({ name, value, options, onChange, label }: { name: string; value: V; options: [V, string][]; onChange: (v: V) => void; label: string }) {
  return (
    <div className="ev-chs" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <label key={v} className={'cn-chip ev-ch' + (value === v ? ' on' : '')}>
          <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} />
          {l}
        </label>
      ))}
    </div>
  );
}
/** What is missing before a form can be saved, as one line. */
export const Missing = ({ list }: { list: string[] }) => (list.length ? <p className="ev-need" role="status">ยังขาด: {list.join(' · ')}</p> : null);

// ---------------------------------------------------------------- สร้างรุ่นใหม่

/**
 * สร้างรุ่นใหม่: a panel on the right, four steps (the course, its days, where, its price) and what will be made: a
 * draft named after the course and its next number, with its checklist from T-60 (the steps whose day has passed are
 * said to be late, to tick off on its Checklist). Saved as the team's run (engine.addRun), with its own check-in secret.
 */
export function NewRun({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const { engine: e } = useApp();
  const today = todayISO();
  const ref = usePanel(onClose);
  const [cid, setCid] = useState(SAMPLE_COURSES[0].id);
  const c = courseOf(cid);
  const [start, setStart] = useState(addDays(today, 60));
  const [days, setDays] = useState(c.days);
  const [time, setTime] = useState(defTime(c));
  const [mode, setMode] = useState<EvMode>(c.modes[0]);
  const [venue, setVenue] = useState('');
  const [seats, setSeats] = useState('60');
  const [normal, setNormal] = useState(String(c.price));
  const [early, setEarly] = useState('');
  const [ebDays, setEbDays] = useState('21');
  const [err, setErr] = useState('');
  const pick = (id: string) => {
    const k = courseOf(id);
    setCid(id);
    setDays(k.days);
    setTime(defTime(k));
    setMode(k.modes[0]);
    setNormal(String(k.price));
  };
  const no = nextNo(e.evRuns(), cid);
  const name = `${c.title} รุ่น ${no}`;
  const end = addDays(start, days - 1);
  const hours = Math.max(1, Math.round((c.hours / c.days) * days));
  const steps = RUN_PLAN.flatMap((ph) => ph.steps);
  const from = stepDates(RUN_PLAN[0].steps[0], start, end).start;
  const past = steps.filter((st) => stepDates(st, start, end).end < today).length;
  const eb = Number(early) > 0 && Number(ebDays) > 0 ? addDays(start, -Number(ebDays)) : '';
  const miss = [
    !time.trim() && 'เวลาอบรม',
    !venue.trim() && 'สถานที่',
    !(Number(seats) > 0) && 'จำนวนที่นั่ง',
    !(Number(normal) > 0) && 'ราคาปกติ',
    Number(early) > 0 && Number(early) >= Number(normal) && 'ราคา Early bird ต้องต่ำกว่าราคาปกติ',
  ].filter((x): x is string => !!x);
  const make = () => {
    setErr('');
    const rec = e.addRun({ course: cid, start, days, time: time.trim(), mode, venue, seats: Number(seats), normal: Number(normal), early: Number(early) || 0, earlyDays: Number(ebDays) || 0, hours });
    if (rec) onMade(rec.id);
    else setErr('บันทึกไม่ได้ ตรวจวันที่และสถานที่อีกครั้ง หรือบัญชีนี้ยังไม่มีสิทธิ์ แก้ไขคอร์สอบรม');
  };
  return (
    <>
      <div className="dlg-back" onClick={onClose} />
      <aside ref={ref} className="cn-panel ev-pn" role="dialog" aria-modal="true" aria-labelledby="evn-t" tabIndex={-1}>
        <div className="cn-ph">
          <h2 id="evn-t">สร้างรุ่นใหม่</h2>
          <button type="button" className="quiet" onClick={onClose}>ปิด</button>
        </div>
        <p className="ev-pn-lead">รุ่นใหม่เริ่มเป็น ร่าง ก่อน ใส่ผู้สมัครและเอกสารได้หลังสร้าง แล้วค่อยเปลี่ยนเป็น เปิดรับสมัคร ที่แท็บตั้งค่ารุ่น</p>
        <Sec n={1} id="evn-c" title="หลักสูตร">
          <div className="cn-tpl" role="radiogroup" aria-labelledby="evn-c">
            {SAMPLE_COURSES.map((x) => (
              <label key={x.id} className={'cn-card' + (cid === x.id ? ' on' : '')}>
                <input type="radio" name="evn-c" checked={cid === x.id} onChange={() => pick(x.id)} />
                <b>{x.title}</b>
                <span>{fmtN(x.days)} วัน · {fmtN(x.hours)} ชั่วโมง</span>
                <small>{x.modes.map((m) => MODE_TH[m]).join(' / ')} · {fmtN(x.price)} บาท</small>
              </label>
            ))}
          </div>
        </Sec>
        <Sec n={2} id="evn-d" title="วันและเวลาอบรม">
          <div className="cn-row ev-r3">
            <div className="cn-f">
              <span className="cn-l">วันแรก</span>
              <DateField value={start} onChange={(v) => v && setStart(v)} label="วันแรกของการอบรม" />
            </div>
            <label className="cn-f">
              <span className="cn-l">จำนวนวัน</span>
              <select className="fld" value={days} onChange={(ev) => setDays(Number(ev.target.value))}>
                {DAYS.map((d) => <option key={d} value={d}>{d} วัน</option>)}
              </select>
            </label>
            <label className="cn-f">
              <span className="cn-l">เวลา</span>
              <input className="fld" value={time} maxLength={40} onChange={(ev) => setTime(ev.target.value)} placeholder="09:00–16:00" />
            </label>
          </div>
          {start < today && <p className="ev-sf-hint bad">วันแรกผ่านไปแล้ว ใช้ได้ถ้าจะบันทึกรุ่นที่จัดไปแล้ว</p>}
        </Sec>
        <Sec n={3} id="evn-p" title="รูปแบบและสถานที่">
          <Chips name="evn-m" label="รูปแบบ" value={mode} onChange={setMode} options={MODES.map((m) => [m, MODE_TH[m]])} />
          <div className="cn-row">
            <label className="cn-f">
              <span className="cn-l">สถานที่</span>
              <input className="fld" value={venue} maxLength={200} onChange={(ev) => setVenue(ev.target.value)} placeholder={mode === 'online' ? 'เช่น Zoom' : 'โรงแรมหรือห้องอบรม'} />
            </label>
            <label className="cn-f">
              <span className="cn-l">ที่นั่ง</span>
              <input className="fld" inputMode="numeric" value={seats} onChange={(ev) => setSeats(digits(ev.target.value, 5))} />
            </label>
          </div>
        </Sec>
        <Sec n={4} id="evn-$" title="ราคาต่อคน" hint="เว้น Early bird ว่างไว้ถ้าไม่มี">
          <div className="cn-row ev-r3">
            <label className="cn-f">
              <span className="cn-l">ราคาปกติ (บาท)</span>
              <input className="fld" inputMode="numeric" value={normal} onChange={(ev) => setNormal(digits(ev.target.value))} />
            </label>
            <label className="cn-f">
              <span className="cn-l">Early bird (บาท)</span>
              <input className="fld" inputMode="numeric" value={early} onChange={(ev) => setEarly(digits(ev.target.value))} placeholder="ไม่มี" />
            </label>
            <label className="cn-f">
              <span className="cn-l">ปิด Early bird ก่อนอบรม</span>
              <select className="fld" value={ebDays} disabled={!(Number(early) > 0)} onChange={(ev) => setEbDays(ev.target.value)}>
                {['7', '14', '21', '30', '45'].map((d) => <option key={d} value={d}>{d} วัน</option>)}
              </select>
            </label>
          </div>
        </Sec>
        <div className="cn-prev" aria-label="รุ่นที่จะสร้าง">
          <div className="cn-prev-h">
            <b>{name}</b>
            <span><Status kind="todo">ร่าง</Status></span>
          </div>
          <small>{isoTh(start) === isoTh(end) ? isoTh(start) : `${isoTh(start)} ถึง ${isoTh(end)}`} · {time || 'ยังไม่ใส่เวลา'} · {MODE_TH[mode]} · {venue.trim() || 'ยังไม่ใส่สถานที่'} · {fmtN(Number(seats) || 0)} ที่นั่ง · {fmtN(hours)} ชั่วโมง</small>
          <small>ราคา {fmtN(Number(normal) || 0)} บาท{eb ? ` · Early bird ${fmtN(Number(early))} บาท ถึง ${dmTh(eb)}` : ''}</small>
          <small>Checklist {fmtN(steps.length)} งาน เริ่ม {isoTh(from)} (60 วันก่อนอบรม){past ? ` · ${fmtN(past)} งานเลยวันครบกำหนดแล้ว จะขึ้นว่าเลยกำหนดจนกว่าจะติ๊กเสร็จที่แท็บ Checklist` : ''}</small>
        </div>
        <Missing list={miss} />
        {err && <p className="ev-need" role="alert">{err}</p>}
        <div className="cn-foot">
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn pri" disabled={miss.length > 0} onClick={make}>สร้างรุ่น (ร่าง)</button>
        </div>
      </aside>
    </>
  );
}

// ---------------------------------------------------------------- ตั้งค่ารุ่น

interface RunF {
  name: string; start: string; days: string; time: string; mode: EvMode; venue: string; seats: string; hours: string; certPct: string;
  normal: string; early: string; earlyEnd: string; status: RunStatus; rehearse: boolean;
}
const formOf = (r: RunRec): RunF => ({
  name: r.name, start: r.start, days: String(daysBetween(r.start, r.end) + 1), time: r.time, mode: r.mode, venue: r.venue, seats: String(r.seats),
  hours: String(r.hours), certPct: String(r.certPct), normal: String(r.price.normal), early: r.price.early ? String(r.price.early) : '',
  earlyEnd: r.price.earlyEnd, status: r.status, rehearse: !!r.rehearse,
});
const sameF = (a: RunF, b: RunF) => (Object.keys(a) as (keyof RunF)[]).every((k) => a[k] === b[k]);
const STATUS_HINT: Record<RunStatus, string> = {
  draft: 'ยังไม่เปิดรับสมัคร', open: 'รับสมัครอยู่', full: 'ที่นั่งเต็ม รับต่อเป็น Waitlist', closed: 'ปิดรับสมัคร รอวันอบรม', done: 'อบรมเสร็จแล้ว',
  cancel: 'ยกเลิกรุ่นนี้ QR เช็กอินใช้ไม่ได้',
};
const STATUSES: RunStatus[] = ['draft', 'open', 'full', 'closed', 'done', 'cancel'];

/**
 * ตั้งค่ารุ่น of a team's run: its status first (what is done with a run most), then its details and price, the
 * rehearsal of check-in, and deleting it. One บันทึก for all; a change made elsewhere meanwhile shows when this form
 * has nothing of its own. Read-only for an account without แก้ไขคอร์สอบรม.
 */
export function RunForm({ rec, onDeleted }: { rec: RunRec; onDeleted: () => void }) {
  const { engine: e } = useApp();
  const canEdit = e.can('ev.edit');
  const [f, setF] = useState<RunF>(() => formOf(rec));
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const last = useRef(rec);
  useEffect(() => {
    if (last.current === rec) return;
    const prev = formOf(last.current);
    last.current = rec;
    setF((cur) => (sameF(cur, prev) ? formOf(rec) : cur));
  }, [rec]);
  const saved = formOf(rec);
  const dirty = !sameF(f, saved);
  const up = (p: Partial<RunF>) => (setF((x) => ({ ...x, ...p })), setMsg(null));
  const days = Number(f.days) || 0;
  const miss = [
    !f.name.trim() && 'ชื่อรุ่น',
    !f.time.trim() && 'เวลาอบรม',
    !f.venue.trim() && 'สถานที่',
    !(Number(f.seats) > 0) && 'จำนวนที่นั่ง',
    !(days >= 1 && days <= 30) && 'จำนวนวัน 1 ถึง 30',
    !(Number(f.hours) > 0) && 'ชั่วโมงอบรม',
    !(Number(f.certPct) >= 1 && Number(f.certPct) <= 100) && 'เกณฑ์เข้าเรียน 1 ถึง 100%',
    Number(f.early) > 0 && Number(f.early) >= Number(f.normal) && 'ราคา Early bird ต้องต่ำกว่าราคาปกติ',
    Number(f.early) > 0 && !(f.earlyEnd && f.earlyEnd < f.start) && 'วันปิด Early bird ก่อนวันอบรม',
  ].filter((x): x is string => !!x);
  const save = () => {
    const ok = e.updateRun(rec.id, {
      name: f.name.trim(), start: f.start, end: addDays(f.start, days - 1), time: f.time.trim(), mode: f.mode, venue: f.venue.trim(),
      seats: Number(f.seats), hours: Number(f.hours), certPct: Number(f.certPct), status: f.status, rehearse: f.rehearse,
      price: { normal: Number(f.normal) || 0, early: Number(f.early) || 0, earlyEnd: Number(f.early) > 0 ? f.earlyEnd : '' },
    });
    setMsg(ok ? { ok, t: 'บันทึกแล้ว' } : { ok, t: 'บันทึกไม่ได้ ตรวจข้อมูลอีกครั้ง' });
  };
  const del = () => {
    if (!window.confirm(`ลบรุ่น “${rec.name}” พร้อมผู้สมัคร เช็กอิน และ Checklist ทั้งหมด? ลบแล้วกู้คืนไม่ได้`)) return;
    e.deleteRun(rec.id);
    onDeleted();
  };
  return (
    <form className="ev-stack" onSubmit={(ev) => (ev.preventDefault(), !miss.length && dirty && save())}>
      {!canEdit && <p className="ev-note">บัญชีนี้ดูได้อย่างเดียว แก้ตั้งค่ารุ่นได้เมื่อมีสิทธิ์ แก้ไขคอร์สอบรม</p>}
      <fieldset className="ev-fs" disabled={!canEdit}>
        <section className="card ev-card">
          <Sec n={1} id="evf-st" title="สถานะรุ่น" hint={STATUS_HINT[f.status]}>
            <Chips name="evf-st" label="สถานะรุ่น" value={f.status} onChange={(v) => up({ status: v })} options={STATUSES.map((s) => [s, RUN_TH[s]])} />
          </Sec>
        </section>
        <section className="card ev-card">
          <Sec n={2} id="evf-d" title="ข้อมูลรุ่น">
            <label className="cn-f">
              <span className="cn-l">ชื่อรุ่น</span>
              <input className="fld" value={f.name} maxLength={120} onChange={(ev) => up({ name: ev.target.value })} />
            </label>
            <div className="cn-row ev-r3">
              <div className="cn-f">
                <span className="cn-l">วันแรก</span>
                <DateField value={f.start} onChange={(v) => v && up({ start: v })} label="วันแรกของการอบรม" />
              </div>
              <label className="cn-f">
                <span className="cn-l">จำนวนวัน</span>
                <input className="fld" inputMode="numeric" value={f.days} onChange={(ev) => up({ days: digits(ev.target.value, 2) })} />
              </label>
              <label className="cn-f">
                <span className="cn-l">เวลา</span>
                <input className="fld" value={f.time} maxLength={40} onChange={(ev) => up({ time: ev.target.value })} />
              </label>
            </div>
            {f.start !== saved.start && <p className="ev-sf-hint bad">เปลี่ยนวันอบรมแล้ว QR เช็กอินเปลี่ยนตาม ป้าย QR ที่พิมพ์ไว้ต้องพิมพ์ใหม่ และวันของทุกงานใน Checklist เลื่อนตาม</p>}
            <Chips name="evf-m" label="รูปแบบ" value={f.mode} onChange={(v) => up({ mode: v })} options={MODES.map((m) => [m, MODE_TH[m]])} />
            <div className="cn-row ev-r3">
              <label className="cn-f ev-span2">
                <span className="cn-l">สถานที่</span>
                <input className="fld" value={f.venue} maxLength={200} onChange={(ev) => up({ venue: ev.target.value })} />
              </label>
              <label className="cn-f">
                <span className="cn-l">ที่นั่ง</span>
                <input className="fld" inputMode="numeric" value={f.seats} onChange={(ev) => up({ seats: digits(ev.target.value, 5) })} />
              </label>
            </div>
            <div className="cn-row">
              <label className="cn-f">
                <span className="cn-l">ชั่วโมงอบรม (บนใบประกาศ)</span>
                <input className="fld" inputMode="numeric" value={f.hours} onChange={(ev) => up({ hours: digits(ev.target.value, 3) })} />
              </label>
              <label className="cn-f">
                <span className="cn-l">เกณฑ์เข้าเรียนเพื่อรับใบประกาศ (%)</span>
                <input className="fld" inputMode="numeric" value={f.certPct} onChange={(ev) => up({ certPct: digits(ev.target.value, 3) })} />
              </label>
            </div>
            <p className="ev-sf-hint">อบรมเกิน 3 ชั่วโมงต่อรุ่น เช็กอินแยกรอบเช้าและรอบบ่าย ผู้เรียนสแกน QR เดิมอีกครั้งหลังพักเที่ยง</p>
          </Sec>
        </section>
        <section className="card ev-card">
          <Sec n={3} id="evf-p" title="ราคาต่อคน" hint="เว้น Early bird ว่างไว้ถ้าไม่มี">
            <div className="cn-row ev-r3">
              <label className="cn-f">
                <span className="cn-l">ราคาปกติ (บาท)</span>
                <input className="fld" inputMode="numeric" value={f.normal} onChange={(ev) => up({ normal: digits(ev.target.value) })} />
              </label>
              <label className="cn-f">
                <span className="cn-l">Early bird (บาท)</span>
                <input className="fld" inputMode="numeric" value={f.early} onChange={(ev) => up({ early: digits(ev.target.value) })} placeholder="ไม่มี" />
              </label>
              <div className="cn-f">
                <span className="cn-l">ปิด Early bird</span>
                <DateField value={f.earlyEnd} onChange={(v) => up({ earlyEnd: v })} label="วันปิด Early bird" placeholder="เลือกวัน" />
              </div>
            </div>
          </Sec>
        </section>
        <section className="card ev-card">
          <Sec n={4} id="evf-r" title="ซ้อมเช็กอินก่อนวันจริง" hint="เปิดไว้แล้วลองสแกน QR ด้วยมือถือ ระหว่างเปิด QR ทุกวันของรุ่นนี้ใช้ได้ทุกเวลา ปิดก่อนวันอบรม และยกเลิกเช็กอินที่ซ้อมไว้ที่หน้าเช็กอินวันงาน">
            <label className="ev-tog">
              <input type="checkbox" checked={f.rehearse} onChange={(ev) => up({ rehearse: ev.target.checked })} />
              <span>เปิดโหมดซ้อม: สแกน QR เช็กอินได้ทุกเวลา</span>
            </label>
          </Sec>
        </section>
      </fieldset>
      {canEdit && (
        <div className="ev-save">
          <Missing list={miss} />
          {msg && <p className={msg.ok ? 'ev-ok' : 'ev-need'} role="status">{msg.t}</p>}
          <span className="ev-grow" />
          {dirty && <button type="button" className="quiet" onClick={() => (setF(saved), setMsg(null))}>ยกเลิกที่แก้</button>}
          <button type="submit" className="btn pri" disabled={!dirty || miss.length > 0}>บันทึก</button>
        </div>
      )}
      {canEdit && (
        <section className="card ev-card ev-danger">
          <div className="ev-grow">
            <b className="ev-nm">ลบรุ่นนี้</b>
            <small className="ev-t2">ลบพร้อมผู้สมัคร เช็กอิน และ Checklist ของรุ่น กู้คืนไม่ได้ ถ้ารุ่นไม่ได้จัดแล้ว เลือกสถานะ ยกเลิก แทนเพื่อเก็บประวัติไว้</small>
          </div>
          <button type="button" className="btn" onClick={del}><Icon name="trash" size={18} />ลบรุ่น</button>
        </section>
      )}
    </form>
  );
}

// ---------------------------------------------------------------- เอกสารประกอบการบรรยาย

const KINDS: MatKind[] = ['slide', 'doc', 'sheet', 'form', 'link'];
const host = (u: string) => u.replace(/^https:\/\//, '').split(/[/?#]/)[0];

/**
 * เอกสารประกอบการบรรยาย of a team's run: the list an attendee's phone shows once checked in (the team script hands
 * the links out only then), each added, changed or taken away here; a link must be https (a Google Drive or OneDrive
 * link anyone with it may open).
 */
export function MatsEdit({ rec, tryLink }: { rec: RunRec; tryLink?: string }) {
  const { engine: e } = useApp();
  const canEdit = e.can('ev.edit');
  const mats = rec.mats || [];
  const [ed, setEd] = useState<Material | null>(null);
  const [err, setErr] = useState('');
  const now = mats.filter((m) => m.when === 'ci').length;
  const put = (next: Material[]) => {
    const ok = e.updateRun(rec.id, { mats: next });
    setErr(ok ? '' : 'บันทึกไม่ได้ ตรวจชื่อและลิงก์อีกครั้ง');
    return ok;
  };
  const save = (m: Material) => {
    const next = mats.some((x) => x.id === m.id) ? mats.map((x) => (x.id === m.id ? m : x)) : [...mats, m];
    if (put(next)) setEd(null);
  };
  const del = (m: Material) => {
    if (window.confirm(`เอา “${m.t}” ออกจากรายการเอกสาร?`)) put(mats.filter((x) => x.id !== m.id));
  };
  const add = () => setEd({ id: shortId(), t: '', url: '', kind: 'slide', when: 'ci' });
  return (
    <section className="card ev-card flush" aria-labelledby="ev-mats">
      <div className="ev-sec">
        <h2 id="ev-mats">เอกสารประกอบการบรรยาย</h2>
        <span className="ev-sec-sub">ผู้เรียนเห็นรายการนี้ทันทีที่สแกน QR หน้าห้องและเช็กอิน{mats.length ? ` · เปิดได้ทันที ${fmtN(now)} รายการ` : ''}</span>
        <span className="ev-sec-link ev-acts">
          {tryLink && <a className="btn xs" href={tryLink} target="_blank" rel="noopener noreferrer"><Icon name="link" size={16} />ดูหน้าที่ผู้เรียนเห็น</a>}
          {canEdit && !ed && mats.length < MATS_MAX && <button type="button" className="btn xs" onClick={add}><Icon name="plus" size={16} />เพิ่มเอกสาร</button>}
        </span>
      </div>
      {mats.length ? (
        <div className="ev-tw">
          <table className="ev-tbl ev-stk ev-stk-mats">
            <thead><tr><th>เอกสาร</th><th>ผู้เรียนได้เมื่อ</th><th>ลิงก์</th>{canEdit && <th><span className="sr-only">แก้ไข</span></th>}</tr></thead>
            <tbody>
              {mats.map((m) => (
                <tr key={m.id}>
                  <td><b className="ev-nm">{m.t}</b><small className="ev-t2">{MAT_KIND_TH[m.kind]}</small></td>
                  <td><Status kind={m.when === 'ci' ? 'done' : 'wait'}>{MAT_WHEN_TH[m.when]}</Status></td>
                  <td><a className="lnk" href={m.url} target="_blank" rel="noopener noreferrer">{host(m.url)}</a></td>
                  {canEdit && (
                    <td className="ev-row-acts">
                      <button type="button" className="lnk" onClick={() => setEd(m)}>แก้ไข</button>
                      <button type="button" className="lnk" onClick={() => del(m)}>เอาออก</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        !ed && <p className="ev-empty ev-pad">ยังไม่มีเอกสาร{canEdit ? ' กด เพิ่มเอกสาร แล้ววางลิงก์สไลด์หรือ Workbook ผู้เรียนจะเปิดได้จากมือถือหลังเช็กอิน' : ''}</p>
      )}
      {ed && <MatForm key={ed.id} m={ed} onSave={save} onCancel={() => (setEd(null), setErr(''))} />}
      {err && <p className="ev-need ev-pad" role="alert">{err}</p>}
    </section>
  );
}

function MatForm({ m, onSave, onCancel }: { m: Material; onSave: (m: Material) => void; onCancel: () => void }) {
  const [t, setT] = useState(m.t);
  const [url, setUrl] = useState(m.url);
  const [kind, setKind] = useState<MatKind>(m.kind);
  const [when, setWhen] = useState<Material['when']>(m.when);
  const u = url.trim();
  const miss = [!t.trim() && 'ชื่อเอกสาร', !u && 'ลิงก์', u && !okUrl(u) && 'ลิงก์ต้องขึ้นต้นด้วย https://'].filter((x): x is string => !!x);
  return (
    <form className="ev-matf" aria-label={m.t ? `แก้ไข ${m.t}` : 'เพิ่มเอกสาร'} onSubmit={(ev) => (ev.preventDefault(), !miss.length && onSave({ id: m.id, t: t.trim(), url: u, kind, when }))}>
      <div className="cn-row">
        <label className="cn-f">
          <span className="cn-l">ชื่อเอกสาร</span>
          <input className="fld" value={t} maxLength={120} onChange={(ev) => setT(ev.target.value)} placeholder="เช่น สไลด์บรรยาย ฉบับ PDF" autoFocus />
        </label>
        <label className="cn-f">
          <span className="cn-l">ประเภท</span>
          <select className="fld" value={kind} onChange={(ev) => setKind(ev.target.value as MatKind)}>
            {KINDS.map((k) => <option key={k} value={k}>{MAT_KIND_TH[k]}</option>)}
          </select>
        </label>
      </div>
      <div className="cn-f">
        <label className="cn-l" htmlFor={'evm-u-' + m.id}>ลิงก์</label>
        <input id={'evm-u-' + m.id} className="fld" type="url" value={url} maxLength={500} onChange={(ev) => setUrl(ev.target.value)} placeholder="https://drive.google.com/…" aria-describedby={'evm-uh-' + m.id} />
        <small className="ev-t2" id={'evm-uh-' + m.id}>ลิงก์ Google Drive หรือ OneDrive ที่ตั้งให้ ทุกคนที่มีลิงก์ เปิดดูได้</small>
      </div>
      <Chips name={'evm-w-' + m.id} label="ผู้เรียนได้เมื่อ" value={when} onChange={setWhen} options={[['ci', MAT_WHEN_TH.ci], ['end', MAT_WHEN_TH.end]]} />
      <div className="ev-save">
        <Missing list={miss} />
        <span className="ev-grow" />
        <button type="button" className="quiet" onClick={onCancel}>ยกเลิก</button>
        <button type="submit" className="btn pri sm" disabled={miss.length > 0}>บันทึกเอกสาร</button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- ผู้สมัคร

interface PRow { key: string; id?: string; pre: string; name: string; phone: string; email: string; role: string; en: string; table: string; online: boolean }
const rowOf = (p?: Order['people'][number]): PRow => ({
  key: p?.id || shortId(), id: p?.id, pre: p?.pre || '', name: p?.name || '', phone: p?.phone || '', email: p?.email || '', role: p?.role || '', en: p?.en || '',
  table: p?.table ? String(p.table) : '', online: !!p?.online,
});
/** How the team script finds an attendee: the last 9 digits of a phone, an e-mail in lower case. */
const ph9 = (s: string) => s.replace(/\D/g, '').slice(-9);
/**
 * What an attendee's row still lacks: a name, and a phone or an e-mail that reads (the QR page finds them by it), not
 * one an earlier row of the form or another registration of the run already has (the page would find that one).
 */
export function attendeeMiss(r: Pick<PRow, 'name' | 'phone' | 'email'>, earlier: Pick<PRow, 'name' | 'phone' | 'email'>[], others: Order[]): string[] {
  const out: string[] = [];
  const ph = r.phone.trim(), em = r.email.trim().toLowerCase();
  if (!r.name.trim()) out.push('ชื่อ - นามสกุล');
  if (!ph && !em) out.push('เบอร์มือถือหรืออีเมล (ใช้ค้นหาตอนเช็กอิน)');
  if (ph && !okPhone(ph)) out.push('เบอร์มือถือ 9 หลักขึ้นไป');
  if (em && !okEmail(em)) out.push('อีเมลให้ถูกต้อง');
  const owner = (phone: boolean): string | undefined => {
    const want = phone ? ph9(ph) : em;
    const mine = (x: { phone?: string; email?: string }) => (phone ? !!x.phone && ph9(x.phone) === want : !!x.email && x.email.trim().toLowerCase() === want);
    for (const o of others) for (const p of o.people) if (mine(p)) return `${p.name} (${o.payer})`;
    return earlier.find(mine)?.name.trim() || (earlier.some(mine) ? 'คนก่อนหน้าในฟอร์มนี้' : undefined);
  };
  if (ph && okPhone(ph)) {
    const w = owner(true);
    if (w) out.push(`เบอร์นี้ซ้ำกับ ${w}`);
  }
  if (em && okEmail(em)) {
    const w = owner(false);
    if (w) out.push(`อีเมลนี้ซ้ำกับ ${w}`);
  }
  return out;
}
const PAYS: PayState[] = ['reg', 'paid', 'wait', 'cancel'];

/**
 * A registration of a team's run, in a panel: who pays (a company or a person), each attendee with the phone or e-mail
 * they check in with at the door (no two attendees of the run with the same one: the QR page finds one person by it),
 * then the amount and whether it is paid (no receipts or withholding tax), and the consent. Saved with engine.saveOrder; deleted with engine.deleteOrder.
 */
export function OrderForm({ run, price, hybrid, o, others, onClose }: { run: string; price: number; hybrid: boolean; o: Order | null; others: Order[]; onClose: () => void }) {
  const { engine: e } = useApp();
  const ref = usePanel(onClose);
  const [juristic, setJuristic] = useState(o ? o.juristic : true);
  const [payer, setPayer] = useState(o?.payer || '');
  const [rows, setRows] = useState<PRow[]>(() => (o?.people.length ? o.people.map(rowOf) : [rowOf()]));
  const [amount, setAmount] = useState(o ? String(o.amount) : '');
  const [auto, setAuto] = useState(!o);
  const [pay, setPay] = useState<PayState>(o?.pay || 'reg');
  const [src, setSrc] = useState(o?.src || '');
  const [consent, setConsent] = useState(o?.consent || { course: true, news: false, sales: false });
  const [err, setErr] = useState('');
  const amt = auto ? String(price * rows.length) : amount;
  const upRow = (k: string, p: Partial<PRow>) => setRows((rs) => rs.map((r) => (r.key === k ? { ...r, ...p } : r)));
  const perRow = rows.map((r, i) => attendeeMiss(r, rows.slice(0, i), others));
  const miss = [
    !payer.trim() && (juristic ? 'ชื่อบริษัท' : 'ชื่อผู้จ่ายเงิน'),
    perRow.some((x) => x.length) && 'ข้อมูลผู้เรียนที่ทำเครื่องหมายไว้',
  ].filter((x): x is string => !!x);
  const save = () => {
    setErr('');
    const v = e.saveOrder(run, {
      id: o?.id, payer: payer.trim(), juristic, gcc: o?.gcc || '', amount: Number(amt) || 0, pay, src: src.trim(), consent,
      people: rows.map((r) => {
        const p: Order['people'][number] = { name: r.name.trim(), en: r.en.trim(), role: r.role.trim(), table: Number(r.table) >= 1 ? Number(r.table) : null };
        if (r.id) p.id = r.id;
        if (r.pre.trim()) p.pre = r.pre.trim();
        if (r.phone.trim()) p.phone = r.phone.replace(/\D/g, '');
        if (r.email.trim()) p.email = r.email.trim().toLowerCase();
        if (hybrid && r.online) p.online = true;
        return p;
      }),
    });
    if (v) onClose();
    else setErr('บันทึกไม่ได้ ตรวจข้อมูลอีกครั้ง หรือบัญชีนี้ยังไม่มีสิทธิ์ แก้ไขคอร์สอบรม');
  };
  const del = () => {
    if (!o || !window.confirm(`ลบผู้สมัคร “${o.payer}” (${fmtN(o.people.length)} คน)? เช็กอินที่มีอยู่ยังเก็บไว้`)) return;
    e.deleteOrder(run, o.id);
    onClose();
  };
  return (
    <>
      <div className="dlg-back" onClick={onClose} />
      <aside ref={ref} className="cn-panel ev-pn" role="dialog" aria-modal="true" aria-labelledby="evo-t" tabIndex={-1}>
        <div className="cn-ph">
          <h2 id="evo-t">{o ? 'แก้ไขผู้สมัคร' : 'เพิ่มผู้สมัคร'}</h2>
          <button type="button" className="quiet" onClick={onClose}>ปิด</button>
        </div>
        <Sec n={1} id="evo-p" title="ผู้จ่ายเงิน">
          <Chips name="evo-j" label="ประเภทผู้จ่าย" value={juristic ? 'j' : 'p'} onChange={(v) => setJuristic(v === 'j')} options={[['j', 'บริษัท (นิติบุคคล)'], ['p', 'บุคคลธรรมดา']]} />
          <label className="cn-f">
            <span className="cn-l">{juristic ? 'ชื่อบริษัท' : 'ชื่อผู้จ่ายเงิน'}</span>
            <input className="fld" value={payer} maxLength={200} onChange={(ev) => setPayer(ev.target.value)} placeholder={juristic ? 'บริษัท … จำกัด' : 'ชื่อ - นามสกุล'} />
          </label>
        </Sec>
        <Sec n={2} id="evo-a" title={`ผู้เรียน ${fmtN(rows.length)} คน`} hint="ผู้เรียนใส่เบอร์มือถือหรืออีเมลนี้ตอนสแกน QR หน้าห้อง ระบบจึงหาชื่อเจอ">
          {rows.map((r, i) => (
            <div key={r.key} className={'ev-person' + (perRow[i].length ? ' bad' : '')}>
              <div className="ev-person-h">
                <b>คนที่ {i + 1}</b>
                {rows.length > 1 && <button type="button" className="lnk" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>เอาออก</button>}
              </div>
              <div className="ev-r-name">
                <label className="cn-f">
                  <span className="cn-l">คำนำหน้า</span>
                  <input className="fld" list="evo-pre" value={r.pre} maxLength={30} onChange={(ev) => upRow(r.key, { pre: ev.target.value })} placeholder="เลือก" />
                </label>
                <label className="cn-f">
                  <span className="cn-l">ชื่อ - นามสกุล</span>
                  <input className="fld" value={r.name} maxLength={120} onChange={(ev) => upRow(r.key, { name: ev.target.value })} />
                </label>
              </div>
              <div className="cn-row">
                <label className="cn-f">
                  <span className="cn-l">เบอร์มือถือ</span>
                  <input className="fld" inputMode="tel" value={r.phone} maxLength={20} onChange={(ev) => upRow(r.key, { phone: ev.target.value })} placeholder="08x-xxx-xxxx" />
                </label>
                <label className="cn-f">
                  <span className="cn-l">อีเมล</span>
                  <input className="fld" type="email" value={r.email} maxLength={120} onChange={(ev) => upRow(r.key, { email: ev.target.value })} placeholder="name@company.com" />
                </label>
              </div>
              <details className="ev-more-f" open={!!(r.role || r.en || r.table || r.online)}>
                <summary>ตำแหน่ง ชื่อภาษาอังกฤษ และที่นั่ง</summary>
                <div className="cn-row">
                  <label className="cn-f">
                    <span className="cn-l">ตำแหน่ง</span>
                    <input className="fld" value={r.role} maxLength={120} onChange={(ev) => upRow(r.key, { role: ev.target.value })} />
                  </label>
                  <label className="cn-f">
                    <span className="cn-l">ชื่อภาษาอังกฤษ (ใบประกาศ)</span>
                    <input className="fld" value={r.en} maxLength={120} onChange={(ev) => upRow(r.key, { en: ev.target.value })} />
                  </label>
                </div>
                <div className="cn-row">
                  <label className="cn-f">
                    <span className="cn-l">โต๊ะ</span>
                    <input className="fld" inputMode="numeric" value={r.table} onChange={(ev) => upRow(r.key, { table: digits(ev.target.value, 2) })} placeholder="ยังไม่จัด" />
                  </label>
                  {hybrid && (
                    <label className="ev-tog">
                      <input type="checkbox" checked={r.online} onChange={(ev) => upRow(r.key, { online: ev.target.checked })} />
                      <span>เรียนออนไลน์</span>
                    </label>
                  )}
                </div>
              </details>
              {perRow[i].length > 0 && <p className="ev-need">ยังขาด: {perRow[i].join(' · ')}</p>}
            </div>
          ))}
          <datalist id="evo-pre">{[...PREFIXES, 'ดร.'].map((x) => <option key={x} value={x} />)}</datalist>
          {rows.length < PEOPLE_MAX && <button type="button" className="btn sm ev-add-p" onClick={() => setRows((rs) => [...rs, rowOf()])}><Icon name="plus" size={16} />เพิ่มผู้เรียน</button>}
        </Sec>
        <Sec n={3} id="evo-m" title="การชำระเงิน">
          <div className="cn-row">
            <div className="cn-f">
              <label className="cn-l" htmlFor="evo-amt">ยอดเงิน (บาท)</label>
              <input id="evo-amt" className="fld" inputMode="numeric" value={amt} onChange={(ev) => (setAuto(false), setAmount(digits(ev.target.value, 9)))} aria-describedby={auto ? 'evo-amt-h' : undefined} />
              {auto && <small className="ev-t2" id="evo-amt-h">{fmtN(price)} บาท × {fmtN(rows.length)} คน แก้ได้</small>}
            </div>
            <label className="cn-f">
              <span className="cn-l">สถานะ</span>
              <select className="fld" value={pay} onChange={(ev) => setPay(ev.target.value as PayState)}>
                {PAYS.map((x) => <option key={x} value={x}>{PAY_TH[x]}</option>)}
              </select>
            </label>
          </div>
          <label className="cn-f">
            <span className="cn-l">มาจาก (ไม่บังคับ)</span>
            <input className="fld" value={src} maxLength={120} onChange={(ev) => setSrc(ev.target.value)} placeholder="เช่น Facebook, LINE OA, ฝ่ายขาย" />
          </label>
        </Sec>
        <Sec n={4} id="evo-c" title="ความยินยอม (PDPA)">
          <div className="ev-cks">
            <label className="ev-tog"><input type="checkbox" checked={consent.course} onChange={(ev) => setConsent({ ...consent, course: ev.target.checked })} /><span>ใช้ข้อมูลเพื่อจัดอบรมและออกใบประกาศ</span></label>
            <label className="ev-tog"><input type="checkbox" checked={consent.news} onChange={(ev) => setConsent({ ...consent, news: ev.target.checked })} /><span>รับข่าวคอร์สถัดไปทางอีเมลหรือ LINE</span></label>
            <label className="ev-tog"><input type="checkbox" checked={consent.sales} onChange={(ev) => setConsent({ ...consent, sales: ev.target.checked })} /><span>ให้ฝ่ายขายติดต่อเรื่องที่ปรึกษาหรือทวนสอบ</span></label>
          </div>
        </Sec>
        <Missing list={miss} />
        {err && <p className="ev-need" role="alert">{err}</p>}
        <div className="cn-foot">
          {o && <button type="button" className="quiet ev-del" onClick={del}>ลบผู้สมัครนี้</button>}
          <span className="ev-grow" />
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn pri" disabled={miss.length > 0} onClick={save}>{o ? 'บันทึก' : `เพิ่มผู้สมัคร ${fmtN(rows.length)} คน`}</button>
        </div>
      </aside>
    </>
  );
}

/**
 * A piece of a run's promotion (แผนโปรโมต), in a panel: what it is, where and on which day it goes out (kept as days from
 * the run, so it moves with the run's date), how far it is from brief to posted, and its file and brief if any. Saved
 * with engine.saveAsset; deleted with engine.deleteAsset.
 */
export function AssetForm({ run, start, a, onClose }: { run: string; start: string; a: AssetRec | null; onClose: () => void }) {
  const { engine: e } = useApp();
  const ref = usePanel(onClose);
  const [title, setTitle] = useState(a?.title || '');
  const [kind, setKind] = useState(a?.kind || '');
  const [ch, setCh] = useState(a?.ch || ASSET_CHANNELS[0]);
  const [day, setDay] = useState(addDays(start, a ? a.d : -14));
  const [stage, setStage] = useState<AssetStage>(a?.stage || 'brief');
  const [url, setUrl] = useState(a?.url || '');
  const [note, setNote] = useState(a?.note || '');
  const [err, setErr] = useState('');
  const d = daysBetween(start, day);
  const badUrl = !!url.trim() && !okUrl(url.trim());
  const outside = d < ASSET_DAY_MIN || d > ASSET_DAY_MAX;
  const miss = [!title.trim() && 'ชื่อชิ้นงาน', badUrl && 'ลิงก์ไฟล์ที่ขึ้นต้นด้วย https://', outside && 'วันโพสต์ภายใน 1 ปีจากวันอบรม'].filter((x): x is string => !!x);
  const save = () => {
    setErr('');
    const v = e.saveAsset(run, { id: a?.id, title: title.trim(), kind: kind.trim(), ch, d, stage, url: url.trim() || undefined, note: note.trim() || undefined });
    if (v) onClose();
    else setErr('บันทึกไม่ได้ ตรวจข้อมูลอีกครั้ง หรือบัญชีนี้ยังไม่มีสิทธิ์ แก้ไขคอร์สอบรม');
  };
  const del = () => {
    if (!a || !window.confirm(`ลบชิ้นงาน “${a.title}”?`)) return;
    e.deleteAsset(run, a.id);
    onClose();
  };
  return (
    <>
      <div className="dlg-back" onClick={onClose} />
      <aside ref={ref} className="cn-panel ev-pn" role="dialog" aria-modal="true" aria-labelledby="eva-t" tabIndex={-1}>
        <div className="cn-ph">
          <h2 id="eva-t">{a ? 'แก้ไขชิ้นงาน' : 'เพิ่มชิ้นงาน'}</h2>
          <button type="button" className="quiet" onClick={onClose}>ปิด</button>
        </div>
        <Sec n={1} id="eva-w" title="ชิ้นงาน">
          <label className="cn-f">
            <span className="cn-l">ชื่อชิ้นงาน</span>
            <input className="fld" value={title} maxLength={ASSET_TITLE_MAX} onChange={(ev) => setTitle(ev.target.value)} placeholder="เช่น Infographic เปิดรับสมัคร" />
          </label>
          <label className="cn-f">
            <span className="cn-l">ประเภท</span>
            <input className="fld" list="eva-kinds" value={kind} maxLength={40} onChange={(ev) => setKind(ev.target.value)} placeholder="เลือกหรือพิมพ์เอง" />
          </label>
          <datalist id="eva-kinds">{ASSET_KINDS.map((x) => <option key={x} value={x} />)}</datalist>
        </Sec>
        <Sec n={2} id="eva-c" title="ลงที่ไหน วันไหน" hint="วันโพสต์นับจากวันอบรม เลื่อนวันอบรมแล้ววันโพสต์เลื่อนตามเอง">
          <Chips name="eva-ch" label="ช่องทาง" value={ch} onChange={setCh} options={(ASSET_CHANNELS.includes(ch) ? ASSET_CHANNELS : [...ASSET_CHANNELS, ch]).map((x) => [x, x] as [string, string])} />
          <div className="cn-f">
            <span className="cn-l">วันโพสต์</span>
            <DateField value={day} onChange={(v) => v && setDay(v)} label="วันโพสต์" />
            <small className="ev-t2">{tDay(d)}{d < 0 ? ` · ก่อนวันอบรม ${fmtN(-d)} วัน` : d > 0 ? ` · หลังวันอบรม ${fmtN(d)} วัน` : ''}</small>
          </div>
        </Sec>
        <Sec n={3} id="eva-s" title="ถึงขั้นไหนแล้ว">
          <Chips name="eva-st" label="ขั้นของชิ้นงาน" value={stage} onChange={setStage} options={ASSET_STAGES} />
        </Sec>
        <Sec n={4} id="eva-f" title="ไฟล์และ Brief (ไม่บังคับ)">
          <label className="cn-f">
            <span className="cn-l">ลิงก์ไฟล์ (Canva, Google Drive)</span>
            <input className="fld" type="url" inputMode="url" value={url} maxLength={500} onChange={(ev) => setUrl(ev.target.value)} placeholder="https://" />
          </label>
          <label className="cn-f">
            <span className="cn-l">Brief หรือโน้ต</span>
            <textarea className="fld ev-ta" rows={3} value={note} maxLength={ASSET_NOTE_MAX} onChange={(ev) => setNote(ev.target.value)} placeholder="ข้อความหลัก ขนาด สิ่งที่ต้องมีในชิ้นงาน" />
          </label>
        </Sec>
        <Missing list={miss} />
        {err && <p className="ev-need" role="alert">{err}</p>}
        <div className="cn-foot">
          {a && <button type="button" className="quiet ev-del" onClick={del}>ลบชิ้นงานนี้</button>}
          <span className="ev-grow" />
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn pri" disabled={miss.length > 0} onClick={save}>{a ? 'บันทึก' : 'เพิ่มชิ้นงาน'}</button>
        </div>
      </aside>
    </>
  );
}
