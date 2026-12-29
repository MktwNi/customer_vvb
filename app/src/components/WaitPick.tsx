import { useId, useState, type ReactNode } from 'react';
import { useApp } from '../state';
import { todayISO } from '../lib/format';
import { NOTE_MAX, closeReady, custStatus, dealMoney, fmtMoney, waitOf, type ActType, type Deal } from '../lib/sales';
import { ST_WORD, type CustSt, type WaitUndo } from '../lib/custStatus';
import { afterPick, contactSays, moveSays, pickSays, pickWrites, remindSays, savedSays, standingOf, waitAsked } from '../lib/statusPick';
import { CONTACT_STEP } from '../lib/steps';
import { jobName } from '../lib/salesUi';
import { CYCLE_LABEL, nextErr, recontactErr, recontactOf } from '../lib/recontact';
import { ActTypeSeg, actWith } from './DealActs';
import { AskSays, WhenChips, WhyField, saveWord, useMoved, type Moved } from './StatusPick';
import { askPay } from './PayChk';
import { useSalesActs } from './SalesToast';
import { Pop } from './Pop';

/**
 * What the tab Waiting asks (tabs/SalesWait.tsx), in a popover on the row's own button, a sheet on a phone. "ติดต่อแล้ว" on
 * one whose day has come: how, what about, and what comes after it (Waiting on until another day, or a status of the table),
 * saved as one by engine.contacted. Its day or what it waits for alone: engine.setCustStatus. A finished job that is kept has
 * other answers: its next round, another day, or no more. Everything saved here can be taken back ("เลิกทำ").
 */

/** What was pressed: that a customer was contacted, or their day; whose row, and which button. */
export interface WaitAsk { k: 'done' | 'day'; d: Deal; el: HTMLElement }

export function WaitPick(p: { ask: WaitAsk; onClose: () => void }) {
  return p.ask.d.jobStatus === 'closed' ? <AgainPick {...p} /> : <NextPick {...p} />;
}

/** A Waiting customer: when to contact them next and what for, or where they stand now that somebody has. */
const NEXT: Exclude<CustSt, 'new'>[] = ['wait', 'talk', 'quoted', 'won', 'lost'];
function NextPick({ ask, onClose }: { ask: WaitAsk; onClose: () => void }) {
  const { engine: e, ui } = useApp();
  const acts = useSalesActs();
  const S = e.sales, today = todayISO(), d = S.deals[ask.d.id] || ask.d, done = ask.k === 'done', name = jobName(d);
  const from = custStatus(S, d, today), w = waitOf(S, d, today), met = useMet(d), moved = useMoved(d.id);
  const [to, setTo] = useState(NEXT[0]);
  // (a day that has come is over: Waiting on needs another)
  const [day, setDay] = useState(!done && w?.state === 'ahead' ? w.day : '');
  const [why, setWhy] = useState(w?.why || '');
  const asked = to === 'wait' ? waitAsked(S, d, { day, why }, today, done) : { day: '', lack: '' }, lack = asked.lack, next = { day: asked.day, why };
  const rec = pickWrites(S, d, to, today, next).rec;
  const fc = e.can('view.money') ? dealMoney(S, d).forecast : null, also = pickSays(rec.filter((r) => r.k !== CONTACT_STEP));
  const save = () => {
    onClose();
    const stay = keepPlace(ask.el), at = standingOf(e.sales, d.id, today);
    askPay(e, { d, after: afterPick(e.sales, d.id, rec), kind: 'edit', title: 'เปลี่ยนสถานะเป็น ' + ST_WORD[to], verb: 'บันทึก', run: () => {
      if (acts.moved(d.id, at)) return;
      const result = to === 'won' || to === 'lost', was = closeReady(e.sales, d, today);
      const st = done ? null : e.setCustStatus(d.id, 'wait', next);
      const u: WaitUndo | null = done ? e.contacted(d.id, met.act, { to, ...next }) : st && { st: [st], kept: [] };
      if (!u) return acts.unsaved();
      acts.say(done ? contactSays(name, to, next.day, today, to !== 'wait' && d.year !== ui.slYear ? d.year : '') : savedSays(name, from, 'wait', w, next, today), { ms: 9000 });
      // (then what a result asks for in its place: the plan, what is missing, or closing the job)
      if (result) acts.afterResult(d, was, true);
      if (to !== 'wait') acts.more({ label: 'ดูในตาราง', act: 'goSales', year: d.year });
      acts.more({ label: 'เลิกทำ', act: 'waitUndo', wait: u });
      stay();
    } });
  };
  return (
    <Ask
      ask={ask} onClose={onClose} onSave={save} moved={moved} lack={lack} ready={done || !!rec.length}
      label={done ? `ติดต่อ ${name} แล้ว` : `วันติดต่อใหม่ของ ${name}`}
      say={(
        <>
          {to !== 'wait' && fc != null && <span><b>{fmtMoney(Math.round(fc)) || '0'} บาท</b> {moveSays(S, d, from, to)}</span>}
          {also && <span>{also}</span>}
        </>
      )}
    >
      {done && <MetFields met={met} />}
      {done && <Choice label={AND_THEN} value={to} onPick={setTo} of={NEXT.map((k) => [k, ST_WORD[k]])} />}
      {to === 'wait' && (
        <div className="wt-q">
          <WhenChips label="จะติดต่อใหม่เมื่อไร" day={day} onDay={setDay} today={today} date="วันที่จะติดต่อใหม่" />
          <WhyField value={why} onChange={setWhy} />
        </div>
      )}
    </Ask>
  );
}

/** A finished job kept to be asked again on a day (lib/recontact.ts): its result and its amounts stay as they are. */
function AgainPick({ ask, onClose }: { ask: WaitAsk; onClose: () => void }) {
  const { engine: e, set } = useApp();
  const acts = useSalesActs();
  const S = e.sales, today = todayISO(), d = S.deals[ask.d.id] || ask.d, done = ask.k === 'done', name = jobName(d);
  const was = recontactOf(S, d), met = useMet(d), moved = useMoved(d.id);
  const [to, setTo] = useState<'cycle' | 'again' | 'none'>('again');
  const [day, setDay] = useState(!done && was > today ? was : '');
  const lack = to !== 'again' ? '' : day ? (done ? nextErr : recontactErr)(day, today) : 'เลือกก่อนว่าจะเตือนวันไหน';
  const save = () => {
    onClose();
    // (the year is asked for next, and the job of the new round takes over from this one, the contact saved with it:
    // engine.newCycle)
    if (to === 'cycle') return set({ cycleDlg: d.id, cycleMet: done ? met.act : null });
    const stay = keepPlace(ask.el), next = to === 'again' ? day : '', u = done ? e.contacted(d.id, met.act, { again: next }) : e.setAgain(d.id, next);
    if (!u) return acts.unsaved();
    acts.say(remindSays(name, next, today, done), { ms: 9000, acts: [{ label: 'เลิกทำ', act: 'waitUndo', wait: u }] });
    stay();
  };
  return (
    <Ask
      ask={ask} onClose={onClose} onSave={save} moved={moved} lack={lack} ready={done || to !== 'again' || day !== was} verb={to === 'cycle' ? 'ต่อไป' : undefined}
      label={done ? `ติดต่อ ${name} แล้ว` : `เตือนต่องานของ ${name}`}
      say={to === 'cycle' ? <span>{done ? 'เลือกปีของรอบใหม่ในขั้นต่อไป แล้วบันทึกการติดต่อพร้อมกัน' : 'เลือกปีของรอบใหม่ในขั้นต่อไป'}</span> : to === 'none' && <span>งานยังอยู่ในแท็บปิดงาน ผลและยอดไม่เปลี่ยน</span>}
    >
      {done && <MetFields met={met} />}
      <Choice label={done ? AND_THEN : 'จะทำอย่างไรกับงานนี้'} value={to} onPick={setTo} of={[['cycle', CYCLE_LABEL], ['again', done ? 'เตือนอีกครั้ง' : 'เตือนตามวัน'], ['none', 'ไม่ต้องเตือนแล้ว']]} />
      {to === 'again' && <div className="wt-q"><WhenChips label="จะเตือนวันไหน" day={day} onDay={setDay} today={today} date="วันที่จะเตือนต่องาน" /></div>}
    </Ask>
  );
}

// ------------------------------------------------------------------ their parts

const AND_THEN = 'แล้วเป็นอย่างไรต่อ';

/** The frame of both: whom it is about, the questions, what is still to be chosen or what saving does, and บันทึก. */
function Ask({ ask, onClose, onSave, moved, lack, ready, label, say, verb = saveWord(moved), children }: { ask: WaitAsk; onClose: () => void; onSave: () => void; moved: Moved; lack: string; ready: boolean; label: string; say: ReactNode; verb?: string; children: ReactNode }) {
  const can = ready && !lack && !moved.off;
  return (
    <Pop anchor={ask.el} onClose={onClose} align={ask.k === 'done' ? 'end' : 'start'} width={432} kind="dialog" className="cst-pop" label={label}>
      <form className="cst-form" onSubmit={(ev) => (ev.preventDefault(), can && onSave())}>
        <div className="cst-list wt-ask">
          <b className="wt-ask-h">{label}</b>
          {children}
        </div>
        <div className="fval-foot">
          <span className="pop-sum" role="status"><AskSays moved={moved} lack={lack}>{say}</AskSays></span>
          <button type="button" className="quiet fval-cancel" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn pri sm" disabled={!can}>{verb}</button>
        </div>
      </form>
    </Pop>
  );
}

function Choice<K extends string>({ label, value, onPick, of }: { label: string; value: K; onPick: (k: K) => void; of: [K, string][] }) {
  const id = useId();
  return (
    <div className="wt-q">
      <span className="cst-lab" id={id}>{label}</span>
      <span className="cst-chips" role="group" aria-labelledby={id}>
        {of.map(([k, word]) => <button key={k} type="button" className="cst-chip" aria-pressed={value === k} onClick={() => onPick(k)}>{word}</button>)}
      </span>
    </div>
  );
}

/** A contact made just now, one record in the job's history: today, with the job's own contact (said, not asked). */
function useMet(d: Deal) {
  const { engine: e } = useApp();
  const [type, setType] = useState<ActType>('call');
  const [note, setNote] = useState('');
  const [pid] = useState(() => actWith(e, d).pid);
  return { type, setType, note, setNote, who: e.people[pid]?.name || '', act: { type, note, pid } };
}
function MetFields({ met }: { met: ReturnType<typeof useMet> }) {
  return (
    <div className="wt-q">
      <ActTypeSeg f={met} />
      <input className="fld" value={met.note} maxLength={NOTE_MAX} onChange={(ev) => met.setNote(ev.target.value)} placeholder="คุยเรื่องอะไร (ไม่ใส่ก็ได้)" aria-label="คุยเรื่องอะไร" autoComplete="off" data-autofocus="" />
      {met.who && <span className="cst-hint">บันทึกเป็นการติดต่อวันนี้ กับ {met.who}</span>}
    </div>
  );
}

/** The keyboard stays in the list: on the same button of the row that took the place of the one that left, else on the place
 *  of the wave that is open. Called before saving; what it returns, once saved. */
function keepPlace(el: HTMLElement) {
  const like = () => [...document.querySelectorAll<HTMLElement>(`[data-wt="${el.dataset.wt}"]`)], at = like().indexOf(el);
  return () => requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return;
    const all = like();
    (el.isConnected ? el : all[at] || all[all.length - 1] || document.querySelector<HTMLElement>('.wt-s[aria-pressed="true"]'))?.focus({ preventScroll: true });
  });
}
