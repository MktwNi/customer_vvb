import { useState } from 'react';
import { useApp } from '../state';
import { Icon } from './icons';
import { fmtN, uid } from '../lib/format';
import { TPL_DAY_MAX, ownerOf, type TplRec } from '../lib/consult';

/**
 * แม่แบบแผนงาน edited (owner, Dec 2569: "แก้และสร้างแม่แบบแผนงาน"): its code and name, its phases, and each task's name,
 * who does it, from which day of the project and for how many days, and whether it is a deliverable. Kept for the team
 * with แก้ไขงานที่ปรึกษา (engine.saveTemplate); projects made from it before keep their plan.
 */

/** Who can do a task in a template: the roles of the workbook, ที่ปรึกษาของโครงการ (cb) first. */
export const TPL_ROLES = ['cb', 'exec', 'ca', 'cc', 'cd', 'it', 'org', 'ver', 'tgo'];
export const tplOwner = (k: string) => (k === 'cb' ? 'ที่ปรึกษาของโครงการ' : ownerOf(k).name);

interface DTask { k: string; name: string; owner: string; day: string; days: string; deliver: boolean }
interface DPhase { k: string; name: string; short: string; tasks: DTask[] }
export interface Draft { id: string; code: string; title: string; phases: DPhase[] }

const key = () => uid();
export const draftOf = (t: Pick<TplRec, 'id' | 'code' | 'title' | 'phases'>): Draft => ({
  id: t.id, code: t.code, title: t.title,
  phases: t.phases.map((p) => ({ k: key(), name: p.name, short: p.short, tasks: p.tasks.map((x) => ({ k: key(), name: x.name, owner: x.owner, day: String(x.day), days: String(x.days), deliver: x.deliver })) })),
});
const blankTask = (day = 1): DTask => ({ k: key(), name: '', owner: 'cb', day: String(day), days: '1', deliver: false });
export const blankDraft = (): Draft => ({ id: 't' + uid(), code: '', title: '', phases: [{ k: key(), name: 'ช่วงที่ 1', short: '', tasks: [blankTask()] }] });

const num = (s: string) => (/^\d+$/.test(s.trim()) ? +s : NaN);
const move = <T,>(xs: T[], i: number, d: number) => {
  const j = i + d;
  if (j < 0 || j >= xs.length) return xs;
  const ys = xs.slice();
  [ys[i], ys[j]] = [ys[j], ys[i]];
  return ys;
};

export function TplEditor({ start, isNew, onDone }: { start: Draft; isNew: boolean; onDone: (id: string | null, saved: boolean) => void }) {
  const { engine: e } = useApp();
  const [d, setD] = useState<Draft>(start);
  const [err, setErr] = useState('');
  const owners = [...new Set([...TPL_ROLES, ...e.crm.team, ...d.phases.flatMap((p) => p.tasks.map((x) => x.owner))].filter(Boolean))];
  const setPh = (i: number, f: (p: DPhase) => DPhase) => setD((x) => ({ ...x, phases: x.phases.map((p, j) => (j === i ? f(p) : p)) }));
  const setT = (i: number, j: number, patch: Partial<DTask>) => setPh(i, (p) => ({ ...p, tasks: p.tasks.map((t, n) => (n === j ? { ...t, ...patch } : t)) }));
  const all = d.phases.flatMap((p) => p.tasks).filter((t) => t.name.trim());
  const span = all.reduce((m, t) => Math.max(m, (num(t.day) || 0) + (num(t.days) || 0) - 1), 0);
  const save = () => {
    const r = e.saveTemplate({
      id: d.id, code: d.code, title: d.title,
      phases: d.phases.map((p) => ({ name: p.name, short: p.short, tasks: p.tasks.map((t) => ({ wbs: '', name: t.name, owner: t.owner, day: num(t.day), days: num(t.days), deliver: t.deliver })) })),
    });
    if (r.ok) onDone(r.ok.id, true);
    else setErr(r.err || 'บันทึกไม่ได้');
  };
  return (
    <section className="card cs-card te" aria-labelledby="te-t">
      <div className="te-head">
        <h2 id="te-t">{isNew ? 'แม่แบบใหม่' : `แก้ไขแม่แบบ ${start.code}`}</h2>
        <p className="cs-note">วันที่นับจากวันเริ่มงานของโครงการ: วันที่ 1 คือวันเริ่ม งานของ ที่ปรึกษาของโครงการ ไปเป็นของผู้รับผิดชอบที่เลือกตอนเพิ่มโครงการ</p>
      </div>
      <div className="te-meta">
        <label className="te-f te-code">
          <span>รหัส</span>
          <input className="fld" value={d.code} maxLength={16} placeholder="เช่น T-VER" onChange={(ev) => setD({ ...d, code: ev.target.value })} />
        </label>
        <label className="te-f te-title">
          <span>ชื่อแม่แบบ</span>
          <input className="fld" value={d.title} maxLength={120} placeholder="เช่น T-VER ขึ้นทะเบียนโครงการ" onChange={(ev) => setD({ ...d, title: ev.target.value })} />
        </label>
      </div>
      {d.phases.map((ph, i) => (
        <fieldset className="te-ph" key={ph.k}>
          <legend className="sr-only">ช่วงที่ {i + 1}</legend>
          <div className="te-ph-h">
            <b className="te-no" aria-hidden="true">{i + 1}</b>
            <label className="te-f te-grow">
              <span>ชื่อช่วง</span>
              <input className="fld" value={ph.name} maxLength={200} onChange={(ev) => setPh(i, (p) => ({ ...p, name: ev.target.value }))} />
            </label>
            <label className="te-f te-short">
              <span>ชื่อสั้น (แสดงบนแผน)</span>
              <input className="fld" value={ph.short} maxLength={80} placeholder={ph.name.slice(0, 40)} onChange={(ev) => setPh(i, (p) => ({ ...p, short: ev.target.value }))} />
            </label>
            <span className="te-acts">
              <button type="button" className="te-ic" aria-label={`เลื่อนช่วงที่ ${i + 1} ขึ้น`} disabled={i === 0} onClick={() => setD({ ...d, phases: move(d.phases, i, -1) })}><Icon name="up" /></button>
              <button type="button" className="te-ic" aria-label={`เลื่อนช่วงที่ ${i + 1} ลง`} disabled={i === d.phases.length - 1} onClick={() => setD({ ...d, phases: move(d.phases, i, 1) })}><Icon name="down" /></button>
              <button type="button" className="te-ic bad" aria-label={`ลบช่วงที่ ${i + 1}`} disabled={d.phases.length === 1}
                onClick={() => (ph.tasks.every((t) => !t.name.trim()) || window.confirm(`ลบช่วง “${ph.name || i + 1}” และงาน ${ph.tasks.length} งานในช่วงนี้?`)) && setD({ ...d, phases: d.phases.filter((_, j) => j !== i) })}>
                <Icon name="trash" />
              </button>
            </span>
          </div>
          <div className="te-tbl" role="table" aria-label={`งานในช่วงที่ ${i + 1}`}>
            <div className="te-r te-th" role="row">
              <span role="columnheader">WBS</span><span role="columnheader">งาน</span><span role="columnheader">ผู้รับผิดชอบ</span>
              <span role="columnheader">เริ่มวันที่</span><span role="columnheader">จำนวนวัน</span><span role="columnheader">ส่งมอบ</span><span role="columnheader"><span className="sr-only">จัดการ</span></span>
            </div>
            {ph.tasks.map((t, j) => {
              const w = `${i + 1}.${j + 1}`;
              const bad = (s: string) => !(num(s) >= 1 && num(s) <= TPL_DAY_MAX);
              return (
                <div className="te-r" role="row" key={t.k}>
                  <span role="cell" className="te-wbs"><span className="te-ml">งาน </span>{w}</span>
                  <span role="cell" className="te-name"><input className="fld" value={t.name} maxLength={300} aria-label={`ชื่องาน ${w}`} placeholder="ชื่องาน" onChange={(ev) => setT(i, j, { name: ev.target.value })} /></span>
                  <span role="cell" className="te-own">
                    <select className="fld" value={t.owner} aria-label={`ผู้รับผิดชอบงาน ${w}`} onChange={(ev) => setT(i, j, { owner: ev.target.value })}>
                      {owners.map((k) => <option key={k} value={k}>{tplOwner(k)}</option>)}
                    </select>
                  </span>
                  <span role="cell" className="te-day"><span className="te-ml" aria-hidden="true">เริ่มวันที่</span><input className={'fld' + (bad(t.day) ? ' bad' : '')} inputMode="numeric" value={t.day} aria-label={`งาน ${w} เริ่มวันที่`} onChange={(ev) => setT(i, j, { day: ev.target.value.replace(/\D/g, '') })} /></span>
                  <span role="cell" className="te-days"><span className="te-ml" aria-hidden="true">จำนวนวัน</span><input className={'fld' + (bad(t.days) ? ' bad' : '')} inputMode="numeric" value={t.days} aria-label={`งาน ${w} จำนวนวัน`} onChange={(ev) => setT(i, j, { days: ev.target.value.replace(/\D/g, '') })} /></span>
                  <span role="cell" className="te-dl"><label><input type="checkbox" checked={t.deliver} onChange={(ev) => setT(i, j, { deliver: ev.target.checked })} /><span className="te-dl-l">ส่งมอบ</span></label></span>
                  <span role="cell" className="te-acts">
                    <button type="button" className="te-ic" aria-label={`เลื่อนงาน ${w} ขึ้น`} disabled={j === 0} onClick={() => setPh(i, (p) => ({ ...p, tasks: move(p.tasks, j, -1) }))}><Icon name="up" /></button>
                    <button type="button" className="te-ic" aria-label={`เลื่อนงาน ${w} ลง`} disabled={j === ph.tasks.length - 1} onClick={() => setPh(i, (p) => ({ ...p, tasks: move(p.tasks, j, 1) }))}><Icon name="down" /></button>
                    <button type="button" className="te-ic bad" aria-label={`ลบงาน ${w}`} disabled={ph.tasks.length === 1 && d.phases.length === 1} onClick={() => setPh(i, (p) => ({ ...p, tasks: p.tasks.filter((_, n) => n !== j) }))}><Icon name="close" /></button>
                  </span>
                </div>
              );
            })}
          </div>
          <button type="button" className="te-add" onClick={() => {
            const last = ph.tasks[ph.tasks.length - 1];
            setPh(i, (p) => ({ ...p, tasks: [...p.tasks, blankTask(last ? (num(last.day) || 1) + (num(last.days) || 1) : 1)] }));
          }}><Icon name="plus" />เพิ่มงานในช่วงนี้</button>
        </fieldset>
      ))}
      <button type="button" className="te-add te-add-ph" onClick={() => setD({ ...d, phases: [...d.phases, { k: key(), name: `ช่วงที่ ${d.phases.length + 1}`, short: '', tasks: [blankTask(span + 1)] }] })}>
        <Icon name="plus" />เพิ่มช่วง
      </button>
      <div className="te-foot">
        <span className="te-sum">{fmtN(d.phases.length)} ช่วง · {fmtN(all.length)} งาน · ระยะรวม {fmtN(span)} วัน</span>
        {err && <span className="te-err" role="alert">{err}</span>}
        <span className="te-btns">
          <button type="button" className="quiet" onClick={() => onDone(isNew ? null : start.id, false)}>ยกเลิก</button>
          <button type="button" className="btn pri" onClick={save}>บันทึกแม่แบบ</button>
        </span>
      </div>
    </section>
  );
}
