import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import mark from '../assets/gcc-mark.png';
import { useApp } from '../state';
import { Icon } from '../components/icons';
import { isTopDialog, useDialog } from '../components/useDialog';
import { fmtN, isoTh } from '../lib/format';
import { certDocs, lastSigners, type AttendRow, type CertDoc } from '../lib/evCert';
import { SIGN_MAX, SIGN_NAME_MAX, SIGN_TITLE_MAX, type RunRec, type Signer } from '../lib/evStore';
import type { Run } from '../lib/event';
import { Missing, Sec } from './EventEdit';

/**
 * ใบประกาศ of a team's run, step 2 (owner, Dec 10 2569: "ทำต่อได้เลยครับ", no certificate of their own yet, so GCC's own
 * formal design): one A4 landscape page a person who passed, the same on the screen and on paper. GCC's name, the
 * certificate's title, the name as the attendee confirmed it at the door, the course and its run, the days, the place and
 * the hours they attended, the day it is given, and one or two signers (a line to sign on by hand, their name and
 * position under it; kept on the run, RunRec.sign, so the next print is the same). Every size is a share of the page's
 * width (event.css --u), so the screen shows the very page that prints.
 *
 * CertScreen, step by step: 1 ผู้ลงนาม (a new run starts from the last run's signers), 2 ใบของใคร (everyone who passed, or
 * one person to print again), 3 พิมพ์ (to a printer or as a PDF). Before the run is over it shows one page as a sample,
 * and nothing prints yet.
 */
export function CertPage({ d }: { d: CertDoc }) {
  return (
    <div className="evc">
      <article className="evc-page" aria-label={`ใบประกาศ ${d.name}`}>
        <div className="evc-frame" aria-hidden="true" />
        <div className="evc-in">
          <img src={mark} alt="" className="evc-wm" aria-hidden="true" />
          <header className="evc-top">
            <img src={mark} alt="" className="evc-mark" />
            <span className="evc-co">บริษัท โกลบอล คาร์บอน คอร์ปอเรชั่น จำกัด</span>
            <b className="brand-word">Global Carbon Corporation</b>
          </header>
          <h2 className="evc-t">ประกาศนียบัตร</h2>
          <span className="evc-te">Certificate of Completion</span>
          <i className="evc-rule" aria-hidden="true" />
          <p className="evc-p">ขอมอบประกาศนียบัตรฉบับนี้เพื่อแสดงว่า</p>
          <p className={d.name.length > 34 ? 'evc-n long' : 'evc-n'}>{d.name}</p>
          {d.en && <p className="evc-en">{d.en}</p>}
          <p className="evc-p">ได้ผ่านการอบรมหลักสูตร</p>
          <p className="evc-c">{d.course}{d.batch && <span> {d.batch}</span>}</p>
          <p className="evc-d">{[d.when, d.where, d.hours].filter(Boolean).join(' ')}</p>
          <p className="evc-is">{d.issued}</p>
          <div className="evc-sg">
            {d.signers.map((s, i) => (
              <div className="evc-s" key={i}>
                <i className="evc-sl" aria-hidden="true" />
                <span className="evc-sn">({s.name})</span>
                <span className="evc-st">{s.title}</span>
              </div>
            ))}
          </div>
          <span className="evc-no">เลขที่ {d.no}</span>
        </div>
      </article>
    </div>
  );
}

const clean = (xs: Signer[]) => xs.map((s) => ({ name: s.name.trim().replace(/\s+/g, ' '), title: s.title.trim().replace(/\s+/g, ' ') })).filter((s) => s.name || s.title);
const same = (a: Signer[], b: Signer[]) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));

/**
 * The certificates on the screen to print (see the top of this file). `rows`: the people who passed, in the list's order
 * (their number on the certificate is their place in it); before the run is over, everyone, of whom the first shows as
 * the sample with the run's full hours.
 */
export function CertScreen({ r, rec, rows, over, onClose }: { r: Run; rec: RunRec; rows: AttendRow[]; over: boolean; onClose: () => void }) {
  const { engine: e } = useApp();
  const canEdit = e.can('ev.edit');
  const saved = rec.sign || [];
  const last = saved.length ? [] : lastSigners(e.evRuns(), rec.id);
  const [sign, setSign] = useState<Signer[]>(() => (saved.length ? saved : last.length ? last : [{ name: '', title: '' }]).map((s) => ({ ...s })));
  const [who, setWho] = useState('all');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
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

  const list = clean(sign);
  const dirty = !same(sign, saved);
  const miss = [
    !list.length && 'ชื่อผู้ลงนามอย่างน้อย 1 คน',
    list.some((s) => !s.name) && 'ชื่อผู้ลงนาม',
    list.some((s) => s.name && !s.title) && 'ตำแหน่งของผู้ลงนาม',
  ].filter((x): x is string => !!x);
  const up = (i: number, p: Partial<Signer>) => (setSign((xs) => xs.map((s, j) => (j === i ? { ...s, ...p } : s))), setMsg(null));
  const save = () => {
    const ok = e.updateRun(rec.id, { sign: list });
    setMsg(ok ? { ok, t: 'บันทึกผู้ลงนามแล้ว' } : { ok, t: 'บันทึกไม่ได้ ตรวจชื่อและตำแหน่งอีกครั้ง' });
    return ok;
  };
  const named = list.filter((s) => s.name);
  const docs = over
    ? certDocs(r, rows, named).filter((d) => who === 'all' || d.k === who)
    : certDocs(r, rows.slice(0, 1).map((x) => ({ ...x, hours: r.hours })), named);
  const n = docs.length;
  const print = () => {
    if (canEdit && dirty && !save()) return;
    window.print();
  };
  const blocked = over ? '' : `พิมพ์ได้หลังจบอบรม (หลังวันที่ ${isoTh(r.end)}) เฉพาะคนที่เข้าเรียนถึงเกณฑ์`;

  return createPortal(
    <div ref={ref} className="ev-cert-scr" role="dialog" aria-modal="true" aria-label={`ใบประกาศ ${r.name}`} tabIndex={-1}>
      <div className="evc-bar">
        <div className="ev-grow">
          <b className="ev-dr-t">ใบประกาศ</b>
          <small className="ev-t2">{r.name} · {over ? `${fmtN(rows.length)} คนที่ได้ใบประกาศ` : 'ตัวอย่าง ยังไม่จบอบรม'}</small>
        </div>
        <button type="button" className="btn" onClick={onClose}>ปิด</button>
      </div>
      <div className="evc-body">
        <aside className="evc-side" aria-label="ตั้งค่าและพิมพ์">
          <Sec n={1} id="evc-s1" title="ผู้ลงนาม" hint={canEdit ? 'ชื่อและตำแหน่งพิมพ์ไว้ใต้เส้น ลงนามด้วยปากกาหลังพิมพ์' : undefined}>
            {canEdit ? (
              <>
                {!saved.length && last.length > 0 && <p className="ev-note">ใช้ผู้ลงนามจากรุ่นก่อน แก้ได้ แล้วกด บันทึกผู้ลงนาม</p>}
                {sign.map((s, i) => (
                  <div className="evc-sf" key={i} role="group" aria-label={`ผู้ลงนามคนที่ ${i + 1}`}>
                    <div className="evc-sf-h">
                      <span className="cn-l">ผู้ลงนามคนที่ {i + 1}</span>
                      {sign.length > 1 && <button type="button" className="quiet ev-del" onClick={() => (setSign((xs) => xs.filter((_, j) => j !== i)), setMsg(null))}>เอาออก</button>}
                    </div>
                    <input className="fld" value={s.name} maxLength={SIGN_NAME_MAX} onChange={(ev) => up(i, { name: ev.target.value })} placeholder="ชื่อ - นามสกุล" aria-label={`ชื่อผู้ลงนามคนที่ ${i + 1}`} />
                    <input className="fld" value={s.title} maxLength={SIGN_TITLE_MAX} onChange={(ev) => up(i, { title: ev.target.value })} placeholder="ตำแหน่ง เช่น กรรมการผู้จัดการ" aria-label={`ตำแหน่งผู้ลงนามคนที่ ${i + 1}`} />
                  </div>
                ))}
                {sign.length < SIGN_MAX && (
                  <button type="button" className="btn sm evc-add" onClick={() => (setSign((xs) => [...xs, { name: '', title: '' }]), setMsg(null))}>
                    <Icon name="plus" size={16} />เพิ่มผู้ลงนามคนที่ {sign.length + 1}
                  </button>
                )}
                <Missing list={miss} />
                <div className="evc-row">
                  <button type="button" className="btn sm" disabled={!dirty || miss.length > 0} onClick={save}>บันทึกผู้ลงนาม</button>
                  {msg ? <small className={msg.ok ? 'ev-t2' : 'ev-need'} role="status">{msg.t}</small> : !dirty && saved.length > 0 && <small className="ev-t2">บันทึกไว้กับรุ่นนี้แล้ว</small>}
                </div>
              </>
            ) : list.length ? (
              <ul className="evc-ro">{list.map((s, i) => <li key={i}><b>{s.name}</b><small className="ev-t2">{s.title}</small></li>)}</ul>
            ) : (
              <p className="ev-need">ยังไม่มีผู้ลงนาม ผู้ที่มีสิทธิ์ แก้ไขคอร์สอบรม ใส่ให้ได้ที่หน้านี้</p>
            )}
          </Sec>
          <Sec n={2} id="evc-s2" title="ใบของใคร">
            {over ? (
              <label className="cn-f">
                <span className="cn-l">พิมพ์ใบประกาศของ</span>
                <select className="fld" value={who} onChange={(ev) => setWho(ev.target.value)}>
                  <option value="all">ทุกคนที่ได้ใบประกาศ ({fmtN(rows.length)} ใบ)</option>
                  {certDocs(r, rows, []).map((d) => <option key={d.k} value={d.k}>{d.name}</option>)}
                </select>
              </label>
            ) : (
              <p className="ev-sf-hint">หลังจบอบรมจะมีใบของทุกคนที่เข้าเรียนถึง {r.certPct}% ตอนนี้แสดงใบแรกเป็นตัวอย่าง</p>
            )}
          </Sec>
          <Sec n={3} id="evc-s3" title="พิมพ์" hint={over ? 'เลือกกระดาษ A4 แนวนอน หรือ บันทึกเป็น PDF ในหน้าต่างพิมพ์' : undefined}>
            {blocked && <p className="ev-sf-hint">{blocked}</p>}
            <button type="button" className="btn pri" disabled={!over || !n || miss.length > 0 || (!canEdit && !list.length)} onClick={print}>
              <Icon name="print" size={18} />พิมพ์ใบประกาศ{over ? ` ${fmtN(n)} ใบ` : ''}
            </button>
            {over && canEdit && dirty && !miss.length && <small className="ev-t2">กดพิมพ์แล้วผู้ลงนามจะบันทึกไว้กับรุ่นนี้ด้วย</small>}
          </Sec>
        </aside>
        <div className="evc-pages">
          {docs.map((d) => <CertPage key={d.k} d={d} />)}
        </div>
      </div>
    </div>,
    document.body,
  );
}
