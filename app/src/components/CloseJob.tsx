import { useId, useState } from 'react';
import { useApp } from '../state';
import { todayISO } from '../lib/format';
import { custStatus, dealResult, waitOf, type Deal } from '../lib/sales';
import { ST_WORD } from '../lib/custStatus';
import { pickSays, pickWrites, waitAsked } from '../lib/statusPick';
import { closeSays, jobName } from '../lib/salesUi';
import { AGAIN_DAY, AGAIN_HINT, AGAIN_LABEL, nextYear, recontactErr, yearLater } from '../lib/recontact';
import { DialogActions, Modal } from './Dialog';
import { Phrases } from './Th';
import { DateField } from './ui';
import { AskSays, WhenChips, WhyField, saveWord, useMoved, useSavePick } from './StatusPick';
import { useSalesActs } from './SalesToast';

/**
 * Closing a single job has one way, ปิดงาน (owner, 29 Dec 2569: "การปิดงานก็คือมีแค่ปิดงานอย่างเดียว"). It says first how the job
 * stands. One that was won can be reminded of its next one a year on (lib/recontact.ts): its result and its amounts stay, and
 * on the day it is in the tab Waiting. For any other, where there is still a chance, Waiting stands in for closing. (A joint
 * quotation closes as one: components/JointQt.tsx JointClose.)
 */
interface Props { d: Deal; onClose: () => void }

export function CloseJob({ d, onClose }: Props) {
  const { engine: e } = useApp();
  const acts = useSalesActs();
  const S = e.sales, today = todayISO(), won = dealResult(S, d) === 'YES', next = nextYear(today);
  // (its next job is there already: nothing to be reminded of, unless the person says so)
  const has = won && !!e.cycleYearBlock(d, next);
  const [again, setAgain] = useState(!has), [day, setDay] = useState(() => yearLater(today)), [instead, setInstead] = useState(false);
  const err = won && again ? recontactErr(day, today) : '';
  if (instead) return <WaitInstead d={d} onClose={onClose} />;
  const waits = custStatus(S, d, today) === 'wait';
  return (
    <Modal title="ปิดงานตอนนี้?" onClose={onClose} focus="dialog">
      {/* a form, so Enter confirms (display: contents keeps the dialog's layout) */}
      <form className="cl" onSubmit={(ev) => { ev.preventDefault(); if (!err) acts.closeNow(d.id, won && again ? day : ''); }}>
        <p><Phrases>{closeSays(S, d, today, jobName(d))}</Phrases></p>
        {won ? (
          <div className="cl-again">
            <label className="cl-sw">
              <span><b>{AGAIN_LABEL}</b><small><Phrases>{has ? `บริษัทนี้มีงานปี ${next} แล้ว` : AGAIN_HINT}</Phrases></small></span>
              <input type="checkbox" role="switch" checked={again} onChange={() => setAgain(!again)} />
            </label>
            {again && <DateField value={day} onChange={setDay} label={AGAIN_DAY} min={today} />}
            {err && <small role="alert" className="t-warn">{err}</small>}
          </div>
        ) : (
          <p className="cl-still">
            ถ้ายังมีโอกาส <button type="button" className="lnk" onClick={() => setInstead(true)}>{waits ? 'ใส่วันติดต่อใหม่' : `เปลี่ยนเป็น ${ST_WORD.wait}`}</button> <Phrases>{waits ? 'แทนการปิด' : 'แล้วใส่วันติดต่อใหม่แทนการปิด'}</Phrases>
          </p>
        )}
        <DialogActions>
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn pri" disabled={!!err}>ปิดงาน</button>
        </DialogActions>
      </form>
    </Modal>
  );
}

/** Waiting in place of closing: when to contact them again, and what for (as the status picker asks it). */
export function WaitInstead({ d, onClose }: Props) {
  const { engine: e } = useApp();
  const savePick = useSavePick(), say = useId(), moved = useMoved(d.id);
  const S = e.sales, today = todayISO(), w = waitOf(S, d, today);
  const [day, setDay] = useState(w?.state === 'ahead' ? w.day : ''), [why, setWhy] = useState(w?.why || '');
  const asked = waitAsked(S, d, { day, why }, today), lack = asked.lack, pick = { day: asked.day, why };
  const rec = pickWrites(S, d, 'wait', today, pick).rec, ready = !lack && !moved.off && rec.length > 0;
  return (
    <Modal title={w ? 'วันติดต่อใหม่' : `เปลี่ยนเป็น ${ST_WORD.wait}`} onClose={onClose} focus="dialog">
      <form className="cl" onSubmit={(ev) => { ev.preventDefault(); if (ready) (onClose(), savePick(d, 'wait', pick)); }}>
        <p><Phrases>{`งาน “${jobName(d)}” ${w ? 'อยู่' : 'จะไปอยู่'}ในแท็บ ${ST_WORD.wait} ${w ? '' : 'และ'}ถึงวันแล้วระบบจะเตือน`}</Phrases></p>
        <div className="wt-q">
          <WhenChips label="จะติดต่อใหม่เมื่อไร" day={day} onDay={setDay} today={today} date="วันที่จะติดต่อใหม่" />
          <WhyField value={why} onChange={setWhy} />
        </div>
        <span className="cl-say" role="status" id={say}><AskSays moved={moved} lack={lack}>{pickSays(rec)}</AskSays></span>
        <DialogActions>
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn pri" disabled={!ready} aria-describedby={say}>{saveWord(moved)}</button>
        </DialogActions>
      </form>
    </Modal>
  );
}
