import { useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useApp } from '../state';
import { fmtN, isoTh, todayISO } from '../lib/format';
import { callDue, closeReady, custStatus, dealMoney, fmtMoney, jointRole, noWaitDay, waitOf, type Deal, type DealSteps, type WaitView } from '../lib/sales';
import { ST_DESC, ST_KIND, ST_PICKS, ST_WORD, WHY_MAX, type CustSt } from '../lib/custStatus';
import { afterPick, moveSays, pickSays, pickWrites, savedSays, waitChips } from '../lib/statusPick';
import { jobName, statusView, waitDay, type StatusView } from '../lib/salesUi';
import { recontactErr } from '../lib/recontact';
import { askPay } from './PayChk';
import { useSalesActs } from './SalesToast';
import { DateChip } from './DateChip';
import { Pop, Radio } from './Pop';
import { Chevron } from './StageTrack';
import { Status } from './ui';

/**
 * A customer's status where it is read, and the one place it is changed (owner's pick "A กล่องสถานะ", 29 Dec 2569): the
 * word of a row, a phone's card or a joint quotation's band opens a small list of the five a person can pick
 * (lib/custStatus.ts), says what the pick does before it is saved, and offers "เลิกทำ" after. What each writes is
 * lib/statusPick.ts; the engine saves it.
 */

/** Where the word stands: in a row of the table, on a phone's card, at the head of the job's page. */
type Look = 'row' | 'card' | 'head';
/** What stands beside the word in a row, or under it on a card: a Waiting customer's day, a card's payments. A row says
 *  that the day has come in its ติดต่อล่าสุด column; the job's page has lines of its own (StatusHead). */
function sideOf(sv: StatusView, w: WaitView | null, today: string, look: Look): { text: string; bad?: boolean } | null {
  if (look === 'head') return null;
  const card = look === 'card';
  if (w?.state === 'ahead') return { text: `ถึง\u00a0${waitDay(w.day, today)}` };
  if (w?.state === 'due') return card ? { text: 'ถึงวันติดต่อ', bad: true } : null;
  if (w) return { text: card || w.state === 'used' ? noWaitDay(w) : 'ยังไม่ใส่วัน' };
  const pay = card && sv.st === 'won' ? (sv.ready ? 'รับครบแล้ว' : sv.sub) : '';
  return pay ? { text: pay } : null;
}

/** The status in words, pressed to change it. Plain words for an account that may not edit the job (`ro`), for a closed
 *  job, and for a company in a joint quotation (its status is the quotation's, changed there). On a card it is a pill
 *  with its second line under it. */
export function StatusWord({ d, ro, look = 'row', t, sv: known }: { d: Deal; ro: boolean; look?: Look; t?: DealSteps; sv?: StatusView }) {
  const { engine: e } = useApp();
  const S = e.sales, today = todayISO();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const sv = known || statusView(S, d, today, t), w = waitOf(S, d, today), card = look === 'card', side = sideOf(sv, w, today, look);
  // (a closed job reads as its card does: "ปิดงาน" when nobody wrote how it ended)
  const word = d.jobStatus === 'closed' ? sv.word : ST_WORD[sv.st];
  const may = !ro && d.jobStatus === 'open', can = may && jointRole(S, d) !== 'member';
  const tip = [word, sv.sub, w?.why, can ? 'กดเพื่อเปลี่ยนสถานะ' : may && 'เปลี่ยนสถานะได้ที่หัวใบเสนอราคาร่วม'].filter(Boolean).join(' | ');
  const small = side && <small className={side.bad ? 'bad' : undefined}>{side.text}</small>;
  const inner = <><Status kind={sv.kind}>{word}</Status>{look === 'row' ? small : can && <Chevron size={13} />}</>;
  const main = can ? (
    <button
      ref={btn}
      type="button"
      className={'cst-b hv' + (card ? ' pill' : '')}
      data-cst={d.id}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={`สถานะ ${word}${side && !card ? ' ' + side.text : ''} ของ ${jobName(d)} เปลี่ยนสถานะ`}
      title={tip}
      onClick={() => setOpen(!open)}
    >
      {inner}
    </button>
  ) : (
    <span className="cst-b ro" title={tip}>{inner}</span>
  );
  return (
    <>
      {card ? <span className="cst-card">{main}{small}</span> : main}
      {open && can && <StatusPick d={d} anchor={btn} align={look === 'head' ? 'start' : 'end'} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The status at the head of a job's page: the word, pressed to change it, then a line for each thing there is to add: who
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
      <StatusWord d={d} ro={ro} sv={sv} look="head" />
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

/** Saves a status that was picked. Accounting is asked first when it touches money they have checked (a result taken back, or
 *  given); what was done is said with its way back, and then what a result asks for in its place: the plan, what is missing,
 *  or closing the job. `then`: once it is saved. */
export function useSavePick() {
  const { engine: e } = useApp();
  const acts = useSalesActs();
  return (d: Deal, to: CustSt, o: { day: string; why: string }, then?: () => void) => {
    const S = e.sales, today = todayISO(), from = custStatus(S, d, today), w = waitOf(S, d, today);
    askPay(e, { d, after: afterPick(S, d.id, pickWrites(S, d, to, today, o).rec), kind: 'edit', title: 'เปลี่ยนสถานะเป็น ' + ST_WORD[to], verb: 'บันทึก', run: () => {
      const said = savedSays(jobName(d), from, to, w, o, today);
      const result = to === 'won' || to === 'lost', was = closeReady(e.sales, d, today);
      const u = result ? e.pickResult(d.id, to) : to === 'new' ? null : e.setCustStatus(d.id, to, o);
      if (!u) return;
      acts.say(said, { ms: 9000 });
      if (result) acts.afterResult(d, was);
      // (they left the table they were in: where they are now)
      if (to === 'wait' && from !== 'wait') acts.more({ label: `ดูแท็บ ${ST_WORD.wait}`, act: 'goWait', deal: d.id, day: o.day });
      acts.more({ label: 'เลิกทำ', act: 'stUndo', st: u });
      then?.();
    } });
  };
}

/** Every status on the page that can be pressed, in order. */
const words = () => [...document.querySelectorAll<HTMLElement>('[data-cst]')];
/** The box over the table that is pressed, or the first: where the keyboard goes when no row is left to press. */
const boxOf = () => document.querySelector<HTMLElement>('.cst-c[aria-pressed="true"]') || document.querySelector<HTMLElement>('.cst-c');

/** The five statuses, what Waiting needs, and what the pick does: a popover on the word, a sheet on a phone. */
function StatusPick({ d, anchor, align, onClose }: { d: Deal; anchor: RefObject<HTMLElement | null>; align: 'start' | 'end'; onClose: () => void }) {
  const { engine: e } = useApp();
  const savePick = useSavePick(), uid = useId();
  const S = e.sales, today = todayISO(), from = custStatus(S, d, today), w = waitOf(S, d, today);
  const [to, setTo] = useState<CustSt | ''>(from === 'new' ? '' : from);
  // (a day that has come is over: Waiting on needs another)
  const [day, setDay] = useState(w?.state === 'ahead' ? w.day : '');
  const [why, setWhy] = useState(w?.why || '');
  const rec = to ? pickWrites(S, d, to, today, { day, why }).rec : [];
  // Waiting without a day would never come back to anyone: it is asked for, and nothing is chosen for them
  const lack = to !== 'wait' ? '' : day ? recontactErr(day, today) : 'เลือกก่อนว่าจะติดต่อใหม่เมื่อไร';
  const fc = e.can('view.money') ? dealMoney(S, d).forecast : null;
  const also = pickSays(rec);
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    if (!to || !rec.length || lack) return;
    onClose();
    // (the words of the table in their order: a row that moves to another group leaves its place to the next one)
    const at = words().indexOf(anchor.current!);
    // the keyboard stays where it was: on this word, or on the one that took its place
    savePick(d, to, { day, why }, () => requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const all = words(), here = anchor.current?.isConnected ? anchor.current : all[at] || all[all.length - 1] || boxOf();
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
                  <span className="cst-l1"><Status kind={ST_KIND[k]}>{ST_WORD[k]}</Status>{k === from && <em>ตอนนี้</em>}</span>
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
            {lack ? <span className="t-warn">{lack}</span> : to && (
              <>
                {fc != null && <span><b>{fmtMoney(Math.round(fc)) || '0'} บาท</b> {moveSays(from, to)}</span>}
                {also && <span>{also}</span>}
              </>
            )}
          </span>
          <button type="button" className="quiet fval-cancel" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn pri sm" disabled={!rec.length || !!lack}>บันทึก</button>
        </div>
      </form>
    </Pop>
  );
}
