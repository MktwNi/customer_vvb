import { useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useApp, useEngineVersion } from '../state';
import { fmtN, isoTh, todayISO } from '../lib/format';
import { callDue, closeReady, custStatus, dealMoney, fmtMoney, jointRole, noWaitDay, waitOf, type Deal, type DealSteps } from '../lib/sales';
import { ST_DESC, ST_PICKS, ST_WORD, WHY_MAX, type CustSt } from '../lib/custStatus';
import { afterPick, movedSays, moveSays, pickSays, pickWrites, savedSays, standingOf, stillAsked, waitAsked, waitChips } from '../lib/statusPick';
import { jobName, statusView, waitDay, type StatusView } from '../lib/salesUi';
import { askPay } from './PayChk';
import { useSalesActs } from './SalesToast';
import { DateChip } from './DateChip';
import { Pop, Radio } from './Pop';
import { Chevron } from './StageTrack';
import { StIcon, StWord } from './StIcon';

/**
 * A customer's status where it is read, and the one place it is changed (owner's pick "A กล่องสถานะ", 29 Dec 2569): the
 * mark of a row, a phone's card or a joint quotation's band opens a small list of the five a person can pick
 * (lib/custStatus.ts), says what the pick does before it is saved, and offers "เลิกทำ" after. What each writes is
 * lib/statusPick.ts; the engine saves it.
 */

/** Where it stands: at the end of a table's row and on a phone's card the mark is alone (owner, the same day: "คำมันยาวๆ",
 *  then "ไม่ต้องมีคำพูด ใช้แค่ icon"); at the head of the job's page its word is beside it. */
type Look = 'row' | 'card' | 'head';
const SIZE: Record<Look, number> = { row: 20, card: 24, head: 17 };

/** The status, pressed to change it. For the eye alone where an account may not edit the job (`ro`), where the job is
 *  closed, and for a company in a joint quotation (its status is the quotation's, changed there). What the mark leaves
 *  unsaid (the word, how much is paid, what a Waiting customer waits for) is in its tooltip and said to who listens. */
export function StatusMark({ d, ro, look = 'row', t, sv: known }: { d: Deal; ro: boolean; look?: Look; t?: DealSteps; sv?: StatusView }) {
  const { engine: e } = useApp();
  const S = e.sales, today = todayISO();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const sv = known || statusView(S, d, today, t), closed = d.jobStatus === 'closed';
  // (a closed job reads as its card does: "ปิดงาน" when nobody wrote how it ended, which no mark says)
  const word = closed ? sv.word : ST_WORD[sv.st], alone = look !== 'head' && sv.mark;
  const may = !ro && !closed, can = may && jointRole(S, d) !== 'member';
  const tip = [word, sv.sub, waitOf(S, d, today)?.why, can ? 'กดเพื่อเปลี่ยนสถานะ' : may && 'เปลี่ยนสถานะได้ที่หัวใบเสนอราคาร่วม'].filter(Boolean).join(' | ');
  const inner = alone ? <StIcon st={alone} size={SIZE[look]} /> : <><StWord st={sv.mark}>{word}</StWord>{can && <Chevron size={13} />}</>;
  const cls = 'cst-b at-' + look;
  if (!can) return <span className={cls + ' ro'} {...(alone && { role: 'img', 'aria-label': 'สถานะ ' + word })} title={tip}>{inner}</span>;
  return (
    <>
      <button ref={btn} type="button" className={cls + ' hv'} data-cst={d.id} aria-haspopup="dialog" aria-expanded={open} aria-label={`สถานะ ${word} ของ ${jobName(d)} เปลี่ยนสถานะ`} title={tip} onClick={() => setOpen(!open)}>
        {inner}
      </button>
      {open && <StatusPick d={d} anchor={btn} align={look === 'head' ? 'start' : 'end'} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The status at the head of a job's page: its mark and word, pressed to change it, then a line for each thing there is to add: who
 *  is to be contacted now, when a Waiting customer is and what for, how much of the payment is in. `rest` is said where
 *  there is nothing to add, and always with `keep` (a closed job says `rest` alone). */
export function StatusHead({ d, ro, rest, keep }: { d: Deal; ro: boolean; rest: ReactNode; keep?: boolean }) {
  const { engine: e } = useApp();
  const S = e.sales, today = todayISO(), sv = statusView(S, d, today), w = waitOf(S, d, today), c = callDue(S, d, today);
  const now = w?.state === 'due' ? `ถึงวันติดต่อ | ${waitDay(w.day, today)}` : c && `ไม่ได้ติดต่อ ${fmtN(c.n)} วัน`;
  const next = w && w.state !== 'due' && (w.state === 'ahead' ? 'ติดต่อใหม่ ' + waitDay(w.day, today) : noWaitDay(w));
  const paid = d.jobStatus === 'open' && sv.st === 'won' && (sv.ready ? 'รับครบแล้ว' : sv.sub);
  return (
    <>
      <StatusMark d={d} ro={ro} sv={sv} look="head" />
      {now && <small className="bad">{now}</small>}
      {next && <small>{next}</small>}
      {w?.why && <small className="cst-why" title={w.why}>{w.why}</small>}
      {paid && <small>{paid}</small>}
      {(keep || !(now || next || paid)) && rest}
    </>
  );
}

/** When a customer is contacted again: days that are often meant, or one from the calendar. None is chosen for anyone.
 *  `date`: what the calendar's day is, for a screen reader. */
export function WhenChips({ label, day, onDay, today, date }: { label: string; day: string; onDay: (day: string) => void; today: string; date: string }) {
  const id = useId();
  return (
    <>
      <span className="cst-lab" id={id}>{label}</span>
      <span className="cst-chips" role="group" aria-labelledby={id}>
        {waitChips(today).map((x) => <button key={x.label} type="button" className="cst-chip" aria-pressed={day === x.day} onClick={() => onDay(x.day)} title={isoTh(x.day)}>{x.label}</button>)}
        <DateChip value={day} onChange={onDay} label={date} empty="เลือกวันที่" />
      </span>
    </>
  );
}
/** What a Waiting customer waits for. */
export function WhyField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const id = useId() + 'why';
  return (
    <>
      <label className="cst-lab" htmlFor={id}>รออะไรอยู่ (ไม่ใส่ก็ได้)</label>
      <input id={id} className="fld" value={value} maxLength={WHY_MAX} onChange={(ev) => onChange(ev.target.value)} placeholder="เช่น รองบประมาณปีหน้า" autoComplete="off" />
    </>
  );
}

/** A question about one customer, left open while the team works on: what somebody has changed since it was opened (`says`:
 *  saving goes over it), and whether it can be saved at all any more (`off`: the job was closed, opened again, or is gone). */
export interface Moved { says: string; off: boolean }
export function useMoved(id: string): Moved {
  const { engine: e } = useApp();
  useEngineVersion();
  const today = todayISO(), now = standingOf(e.sales, id, today), [was] = useState(now);
  return { says: movedSays(was, now, today), off: !stillAsked(was, now) };
}
/** Its foot: what somebody has changed since, then what is still to be chosen, or what saving does. */
export const AskSays = ({ moved, lack, children }: { moved: Moved; lack: string; children?: ReactNode }) => (
  <>
    {moved.says && <span className="t-warn">{moved.says}</span>}
    {!moved.off && (lack ? <span className="t-warn">{lack}</span> : children)}
  </>
);
/** The word on its button: it says so when somebody's change is saved over. */
export const saveWord = (moved: Moved) => (moved.says && !moved.off ? 'บันทึกทับ' : 'บันทึก');

/** Saves a status that was picked. Accounting is asked first when it touches money they have checked (a result taken back, or
 *  given); what was done is said with its way back, and then what a result asks for in its place: the plan, what is missing,
 *  or closing the job. `then`: once it is saved. */
export function useSavePick() {
  const { engine: e } = useApp();
  const acts = useSalesActs();
  return (d: Deal, to: CustSt, o: { day: string; why: string }, then?: () => void) => {
    const S = e.sales, today = todayISO(), from = custStatus(S, d, today), w = waitOf(S, d, today), at = standingOf(S, d.id, today);
    askPay(e, { d, after: afterPick(S, d.id, pickWrites(S, d, to, today, o).rec), kind: 'edit', title: 'เปลี่ยนสถานะเป็น ' + ST_WORD[to], verb: 'บันทึก', run: () => {
      if (acts.moved(d.id, at)) return;
      const said = savedSays(jobName(d), from, to, w, o, today);
      const result = to === 'won' || to === 'lost', was = closeReady(e.sales, d, today);
      const u = result ? e.pickResult(d.id, to) : to === 'new' ? null : e.setCustStatus(d.id, to, o);
      if (!u) return acts.unsaved();
      acts.say(said, { ms: 9000 });
      if (result) acts.afterResult(d, was, true);
      // (they left the table they were in: where they are now)
      if (to === 'wait' && from !== 'wait') acts.more({ label: `ดูแท็บ ${ST_WORD.wait}`, act: 'goWait', deal: d.id, day: o.day });
      acts.more({ label: 'เลิกทำ', act: 'stUndo', st: u });
      then?.();
    } });
  };
}

/** Every status on the page that can be pressed, in order. */
const marks = () => [...document.querySelectorAll<HTMLElement>('[data-cst]')];
/** The box over the table that is pressed, or the first: where the keyboard goes when no row is left to press. */
const boxOf = () => document.querySelector<HTMLElement>('.cst-c[aria-pressed="true"]') || document.querySelector<HTMLElement>('.cst-c');

/** The five statuses, what Waiting needs, and what the pick does: a popover on the mark, a sheet on a phone. */
function StatusPick({ d, anchor, align, onClose }: { d: Deal; anchor: RefObject<HTMLElement | null>; align: 'start' | 'end'; onClose: () => void }) {
  const { engine: e } = useApp();
  const savePick = useSavePick(), uid = useId();
  const moved = useMoved(d.id), S = e.sales, today = todayISO(), from = custStatus(S, d, today), w = waitOf(S, d, today);
  const [to, setTo] = useState<CustSt | ''>(from === 'new' ? '' : from);
  // (a day that has come is over: Waiting on needs another)
  const [day, setDay] = useState(w?.state === 'ahead' ? w.day : '');
  const [why, setWhy] = useState(w?.why || '');
  const asked = to === 'wait' ? waitAsked(S, d, { day, why }, today) : { day: '', lack: '' }, lack = asked.lack, pick = { day: asked.day, why };
  const rec = to ? pickWrites(S, d, to, today, pick).rec : [];
  const fc = e.can('view.money') ? dealMoney(S, d).forecast : null;
  const also = pickSays(rec);
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    if (!to || !rec.length || lack || moved.off) return;
    onClose();
    // (the marks of the table in their order: a row that moves to another group, or out of the table, leaves its place to
    // the next one)
    const at = marks().indexOf(anchor.current!);
    // the keyboard stays where it was: on this mark, or on the one that took its place
    savePick(d, to, pick, () => requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const all = marks(), here = anchor.current?.isConnected ? anchor.current : all[at] || all[all.length - 1] || boxOf();
      here?.focus({ preventScroll: true });
    }));
  };
  return (
    <Pop anchor={anchor} onClose={onClose} align={align} width={432} kind="dialog" className="cst-pop" label={`เปลี่ยนสถานะของ ${jobName(d)}`} title={`สถานะของ ${jobName(d)}`}>
      <form className="cst-form" onSubmit={save}>
        <div className="cst-list" role="radiogroup" aria-label="สถานะลูกค้า">
          {ST_PICKS.map((k) => (
            <div key={k} className={'cst-o' + (to === k ? ' on' : '')}>
              <label className={'fck' + (to === k ? ' on' : '')}>
                <input type="radio" className="sr-only" name={uid + 'st'} checked={to === k} onChange={() => setTo(k)} data-autofocus={to === k ? '' : undefined} />
                <Radio />
                <span className="cst-t">
                  <span className="cst-l1"><StWord st={k}>{ST_WORD[k]}</StWord>{k === from && <em>ตอนนี้</em>}</span>
                  <small>{ST_DESC[k]}</small>
                </span>
              </label>
              {k === 'wait' && to === k && (
                <div className="cst-wait">
                  <WhenChips label="จะติดต่อใหม่เมื่อไร" day={day} onDay={setDay} today={today} date="วันที่จะติดต่อใหม่" />
                  <WhyField value={why} onChange={setWhy} />
                  <span className="cst-hint">ระบบจะไม่ขึ้นว่าค้าง จนกว่าจะถึงวันที่ใส่ไว้</span>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="fval-foot">
          <span className="pop-sum" role="status">
            <AskSays moved={moved} lack={lack}>
              {to && fc != null && <span><b>{fmtMoney(Math.round(fc)) || '0'} บาท</b> {moveSays(S, d, from, to)}</span>}
              {also && <span>{also}</span>}
            </AskSays>
          </span>
          <button type="button" className="quiet fval-cancel" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn pri sm" disabled={!rec.length || !!lack || moved.off}>{saveWord(moved)}</button>
        </div>
      </form>
    </Pop>
  );
}
