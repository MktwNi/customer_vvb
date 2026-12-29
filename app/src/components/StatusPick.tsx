import { useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useApp } from '../state';
import { isoTh, todayISO } from '../lib/format';
import { NO_WAIT_DAY, closeReady, custStatus, dealMoney, fmtMoney, jointRole, waitOf, type Deal, type DealSteps, type WaitView } from '../lib/sales';
import { ST_DESC, ST_KIND, ST_PICKS, ST_WORD, WHY_MAX, type CustSt } from '../lib/custStatus';
import { afterPick, moveSays, pickSays, pickWrites, waitChips } from '../lib/statusPick';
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

/** What stands beside the word in a row, or under it on a card: a Waiting customer's day, a card's payments. A row says
 *  that the day has come in its ติดต่อล่าสุด column. */
function sideOf(sv: StatusView, w: WaitView | null, today: string, card: boolean): { text: string; bad?: boolean } | null {
  if (w?.state === 'ahead') return { text: `ถึง\u00a0${waitDay(w.day, today)}` };
  if (w?.state === 'due') return card ? { text: 'ถึงวันติดต่อแล้ว', bad: true } : null;
  if (w) return { text: card ? NO_WAIT_DAY : 'ยังไม่ใส่วัน' };
  const pay = card && sv.st === 'won' ? (sv.ready ? 'รับครบแล้ว' : sv.sub) : '';
  return pay ? { text: pay } : null;
}

/** The status in words, pressed to change it. Plain words for an account that may not edit the job (`ro`), for a closed
 *  job, and for a company in a joint quotation (its status is the quotation's, changed there). `card`: a pill with its
 *  second line under it. */
export function StatusWord({ d, ro, card = false, t, sv: known }: { d: Deal; ro: boolean; card?: boolean; t?: DealSteps; sv?: StatusView }) {
  const { engine: e } = useApp();
  const S = e.sales, today = todayISO();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const sv = known || statusView(S, d, today, t), w = waitOf(S, d, today), side = sideOf(sv, w, today, card);
  // (a closed job reads as its card does: "ปิดงาน" when nobody wrote how it ended)
  const word = d.jobStatus === 'closed' ? sv.word : ST_WORD[sv.st];
  const can = !ro && d.jobStatus === 'open' && jointRole(S, d) !== 'member';
  const tip = [word, sv.sub, w?.why, can && 'กดเพื่อเปลี่ยนสถานะ'].filter(Boolean).join(' | ');
  const small = side && <small className={side.bad ? 'bad' : undefined}>{side.text}</small>;
  const inner = <><Status kind={sv.kind}>{word}</Status>{card ? can && <Chevron size={13} /> : small}</>;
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
      {open && can && <StatusPick d={d} anchor={btn} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Every status on the page that can be pressed, in order. */
const words = () => [...document.querySelectorAll<HTMLElement>('[data-cst]')];

/** The five statuses, what Waiting needs, and what the pick does: a popover on the word, a sheet on a phone. */
function StatusPick({ d, anchor, onClose }: { d: Deal; anchor: RefObject<HTMLElement | null>; onClose: () => void }) {
  const { engine: e } = useApp();
  const acts = useSalesActs();
  const uid = useId();
  const S = e.sales, today = todayISO(), from = custStatus(S, d, today), w = waitOf(S, d, today);
  const [to, setTo] = useState<CustSt | ''>(from === 'new' ? '' : from);
  // (a day that has come is over: Waiting on needs another)
  const [day, setDay] = useState(w?.state === 'ahead' ? w.day : '');
  const [why, setWhy] = useState(w?.why || '');
  const rec = to ? pickWrites(S, d, to, today, { day, why }).rec : [];
  // Waiting without a day would never come back to anyone: it is asked for, and nothing is chosen for them
  const lack = to !== 'wait' ? '' : day ? recontactErr(day, today) : 'เลือกก่อนว่าจะติดต่อใหม่เมื่อไร';
  const fc = e.can('view.money') ? dealMoney(S, d).forecast : null;
  const also = pickSays(rec), name = jobName(d);
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    if (!to || !rec.length || lack) return;
    onClose();
    // (the words of the table in their order: a row that moves to another group leaves its place to the next one)
    const at = words().indexOf(anchor.current!);
    // (accounting asked first when the change touches money it has checked: a result taken back, or given)
    askPay(e, { d, after: afterPick(e.sales, d.id, rec), kind: 'edit', title: 'เปลี่ยนสถานะเป็น ' + ST_WORD[to], verb: 'บันทึก', run: () => {
      const again = to === 'wait' ? waitDay(day, today) : '';
      const said = from === to ? `บันทึกวันติดต่อใหม่ของ ${name} แล้ว | ${again}` : [`${name} เป็น ${ST_WORD[to]} แล้ว`, again && 'ติดต่อใหม่ ' + again].filter(Boolean).join(' | ');
      const result = to === 'won' || to === 'lost', was = closeReady(e.sales, d, today);
      const u = result ? e.pickResult(d.id, to) : to === 'new' ? null : e.setCustStatus(d.id, to, { day, why });
      if (!u) return;
      acts.say(said, { ms: 9000 });
      // (then what a result asks for in its place: the plan, what is missing, or closing the job)
      if (result) acts.afterResult(d, was);
      acts.more({ label: 'เลิกทำ', act: 'stUndo', st: u });
      // the keyboard stays where it was: on this word, or on the one that took its place
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return;
        const all = words(), here = anchor.current?.isConnected ? anchor.current : all[at] || all[all.length - 1];
        here?.focus({ preventScroll: true });
      });
    } });
  };
  return (
    <Pop anchor={anchor} onClose={onClose} align="end" width={432} kind="dialog" className="cst-pop" label={`เปลี่ยนสถานะของ ${name}`} title={`สถานะของ ${name}`}>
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
                  <span className="cst-lab" id={uid + 'when'}>จะติดต่อใหม่เมื่อไร</span>
                  <span className="cst-chips" role="group" aria-labelledby={uid + 'when'}>
                    {waitChips(today).map((x) => <button key={x.label} type="button" className="cst-chip" aria-pressed={day === x.day} onClick={() => setDay(x.day)} title={isoTh(x.day)}>{x.label}</button>)}
                    <DateChip value={day} onChange={setDay} label="วันที่จะติดต่อใหม่" empty="เลือกวันที่" />
                  </span>
                  <label className="cst-lab" htmlFor={uid + 'why'}>รออะไรอยู่ (ไม่ใส่ก็ได้)</label>
                  <input id={uid + 'why'} className="fld" value={why} maxLength={WHY_MAX} onChange={(ev) => setWhy(ev.target.value)} placeholder="เช่น รองบประมาณปีหน้า" autoComplete="off" />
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
