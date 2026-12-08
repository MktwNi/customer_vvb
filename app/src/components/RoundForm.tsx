import { useState, type CSSProperties, type FormEvent } from 'react';
import { useApp } from '../state';
import { ROUND_FIELDS, roundProblem } from '../lib/rounds';
import type { RoundRaw } from '../lib/types';
import { DateField } from './ui';
import { Modal } from './Dialog';

/** TGO's own table of rounds (the source of every date here). */
export const TGO_ROUNDS_URL = 'https://thaicarbonlabel.tgo.or.th/index.php?lang=TH&mod=WVdOMGFYWnBkSGs9&action=YkdsemRBPT0';

const field: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: 'var(--ink-2)', minWidth: 0 };
const EMPTY: RoundRaw = { no: '', m1: '', ann: '', doc: '', docOff: '', fee: '', dl: '' };

/**
 * Add a รอบ อบก. (`round` null) or change one, on หมายเหตุ (lib/rounds.ts; an account that manages users). Saving
 * writes it for the whole team; each company's round to file in is worked out again at once. A round of the
 * file taken away comes back by adding it again.
 */
export function RoundForm({ round, onClose }: { round: RoundRaw | null; onClose: () => void }) {
  const { engine: e } = useApp();
  const [r, setR] = useState<RoundRaw>(() => (round ? { ...EMPTY, ...round } : EMPTY));
  const [err, setErr] = useState('');
  const [sure, setSure] = useState(false);
  const others = e.R.map((x) => x.no).filter((no) => no !== round?.no);
  const put = (k: keyof RoundRaw, v: string) => {
    setR((x) => ({ ...x, [k]: v }));
    setErr('');
  };
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    const x = { ...r, no: r.no.trim() };
    const why = roundProblem(x, others) || e.saveRound(round ? round.no : null, x);
    if (why) setErr(why);
    else onClose();
  };
  const remove = () => {
    const why = e.saveRound(round!.no, null);
    if (why) setErr(why);
    else onClose();
  };

  return (
    <Modal title={round ? `แก้ไขรอบ ${round.no}` : 'เพิ่มรอบ อบก.'} onClose={onClose} width={560} focus="field">
      <form onSubmit={save} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <span className="t-sec" style={{ lineHeight: 1.6 }}>
          {'ใส่วันตาม'}
          <a href={TGO_ROUNDS_URL} target="_blank" rel="noreferrer" className="lnk">ตารางของ อบก.</a>
          {' บันทึกแล้วทุกคนในทีมเห็น และรอบที่แต่ละบริษัทต้องยื่นคำนวณใหม่ทันที'}
        </span>
        <label style={{ ...field, maxWidth: 200 }}>
          เลขรอบ
          <input className="fld" name="no" value={r.no} onChange={(ev) => put('no', ev.target.value)} placeholder="เช่น 3/2570" inputMode="numeric" autoComplete="off" />
        </label>
        <div className="rnd-grid">
          {ROUND_FIELDS.map((f) => (
            <label key={f.k} style={field}>
              <span>
                {f.label}
                {!f.req && <span className="t-meta"> (ถ้ามี)</span>}
              </span>
              <DateField name={f.k} value={r[f.k] || ''} onChange={(v) => put(f.k, v)} />
            </label>
          ))}
        </div>
        {err && <span role="alert" className="note err">{err}</span>}
        {sure ? (
          <div className="dlg-act" role="group" aria-label="ยืนยันการลบรอบ">
            <span className="t-sec" style={{ marginRight: 'auto' }}>{`ลบรอบ ${round!.no} ออกจากตารางของทีม?`}</span>
            <button type="button" onClick={() => setSure(false)} className="quiet">ไม่ลบ</button>
            <button type="button" onClick={remove} className="btn danger">ลบรอบนี้</button>
          </div>
        ) : (
          <div className="dlg-act">
            {round && <button type="button" onClick={() => setSure(true)} className="quiet" style={{ marginRight: 'auto' }}>ลบรอบนี้</button>}
            <button type="button" onClick={onClose} className="quiet">ยกเลิก</button>
            <button type="submit" className="btn pri">{round ? 'บันทึก' : 'เพิ่มรอบ'}</button>
          </div>
        )}
      </form>
    </Modal>
  );
}
