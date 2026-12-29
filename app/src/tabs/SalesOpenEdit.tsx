/**
 * What is typed in an opened job of the Sales Tracker: a step's note and date, its result, one more contact, a payment
 * plan in one click. The table's opened job has them under its line, the phone card in its band (tabs/SalesOpen.tsx).
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { dmTh, isoTh, todayISO } from '../lib/format';
import { ACT_TH, DEAL_STAGE, NOTE_MAX, QUOTE_STAGE, closeReady, dealMoney, dealResult, docsOf, fmtMoney, jointRole, stepOf, type Deal, type StageState, type StepKind, type StepView } from '../lib/sales';
import { jobName } from '../lib/salesUi';
import { followStep, startDay, stepAt, stepToSave, type StepEd, type StepFields } from '../lib/stepEditor';
import { qtView } from '../lib/quotes';
import { recvWord } from '../lib/planPays';
import { savedOf, shown } from '../lib/sep';
import { previewOf } from '../lib/payCheck';
import { askPay } from '../components/PayChk';
import { ActStageSel, ActTypeSeg, actCode, useActForm } from '../components/DealActs';
import { DateChip } from '../components/DateChip';
import { QtPhone, deleteQt } from '../components/QtCard';
import { drafts, useTk } from './salesTk';

/** A click elsewhere leaves an editor (`box`): not one in a dialog or a list it opened, nor the end of a drag that began
 *  inside it (selecting its text). It is the click that counts, not the press: the page stays still under a button until
 *  it has been pressed, and scrolling a phone with a finger leaves the editor open. */
function useLeave(box: RefObject<HTMLElement | null>, leave: () => void) {
  const now = useRef(leave);
  now.current = leave;
  useEffect(() => {
    const own = (t: EventTarget | null) => !box.current || !(t instanceof Element) || box.current.contains(t) || !!t.closest('[role=dialog],.sl-live,[data-pop]');
    let began = false;
    const down = (ev: PointerEvent) => void (began = own(ev.target));
    const click = (ev: MouseEvent) => {
      const inside = began || own(ev.target);
      began = false;
      if (!inside) now.current();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('click', click, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('click', click, true);
    };
  }, [box]);
}

/** The editor's state: the note (a draft left with Escape comes back), the date (today unless the stage
 *  was done earlier), save / cancel / the result. Saving checks that nobody changed the stage meanwhile;
 *  a change while nothing was typed (a quotation action, a teammate) is followed instead (lib/stepEditor). */
function useStepEditor(d: Deal, stage: string, code = stage) {
  const tk = useTk();
  const { e, today } = tk;
  const key = d.id + '/' + stage;
  // what the fields show for a stage: its note (a YES / NO is the result's buttons, not a note), its date (else today)
  const fields: StepFields = (s) => ({ note: stage === DEAL_STAGE && /^(yes|no)$/i.test(s.n.trim()) ? '' : shown(s.n), date: startDay(s, today) });
  const [ed, setEd] = useState<StepEd>(() => {
    const init = stepAt(e.sales, d.id, stage, today), f = fields(init);
    return { init, note: drafts.get(key) ?? f.note, date: f.date };
  });
  const { init, note, date } = ed;
  const setNote = (n: string) => setEd((x) => ({ ...x, note: n }));
  const setDate = (v: string) => setEd((x) => ({ ...x, date: v }));
  // `own`: moved by this editor's own quotation action (what was typed stays, and saving does not ask)
  const follow = (own = false) => setEd((x) => followStep(x, stepAt(e.sales, d.id, stage, today), fields, own));
  const live = stepAt(e.sales, d.id, stage, today);
  useEffect(() => follow(), [live.d, live.n, live.day]); // eslint-disable-line react-hooks/exhaustive-deps
  /** What is saved (the stage as it is now under what was typed); null when it is not to go over a change made meanwhile. */
  const toSave = () => {
    const x = stepToSave(ed, stepAt(e.sales, d.id, stage, today), fields);
    return x.ask && !window.confirm(x.ask) ? null : { date: x.date, n: savedOf(x.note, x.init.n) };
  };
  const save = () => {
    const x = toSave();
    if (!x) return tk.closeEditor();
    const { date, n } = x;
    // a PAY stage's date is the received date of its documents: a checked line is asked about first
    askPay(e, { d, after: previewOf.step(e.sales, d.id, stage, { d: date, n }), kind: 'edit', title: `บันทึก ${code}`, verb: 'บันทึก', run: () => {
      const was = closeReady(e.sales, d, today);
      e.setStep(d.id, stage, { d: date, n });
      drafts.delete(key);
      tk.closeEditor();
      const r = dealResult(e.sales, d);
      if (stage === DEAL_STAGE && (r === 'YES' || r === 'NO')) tk.acts.afterResult(d, was);
      else tk.acts.after(d, was, 'payment', `บันทึก ${code} ของ ${jobName(d)} แล้ว | ${dmTh(date)}`);
    } });
  };
  const cancel = () => {
    if (note.trim() && note !== shown(init.n)) drafts.set(key, note);
    else drafts.delete(key);
    tk.closeEditor();
  };
  const result = (r: 'YES' | 'NO' | 'WAIT') => {
    const x = toSave();
    if (!x) return tk.closeEditor();
    const typed = x.n.trim();
    const v = { d: x.date, n: r === 'WAIT' ? (typed && !/^(yes|no)$/i.test(typed) ? typed : 'รอผล') : r };
    askPay(e, { d, after: previewOf.step(e.sales, d.id, DEAL_STAGE, v), kind: 'edit', title: 'ผลการขาย ' + (r === 'WAIT' ? 'รอผล' : r), verb: 'บันทึกผล', run: () => {
      const was = closeReady(e.sales, d, today);
      e.setStep(d.id, DEAL_STAGE, v);
      drafts.delete(key);
      tk.closeEditor();
      if (r === 'WAIT') tk.acts.say(`บันทึกผลการขายของ ${jobName(d)} เป็น รอผล แล้ว`);
      else tk.acts.afterResult(d, was);
    } });
  };
  // a click elsewhere leaves it, keeping the draft
  const box = useRef<HTMLElement | null>(null);
  useLeave(box, cancel);
  const keys = (ev: ReactKeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      cancel();
    }
  };
  return { note, setNote, date, setDate, save, cancel, result, box, keys, init, follow };
}
const PLACEHOLDER = (kind: StepKind) =>
  kind === 'quote' ? 'หรือพิมพ์โน้ต เช่น ส่งใบเสนอราคาทางอีเมลแล้ว' : kind === 'pay' ? 'หรือพิมพ์โน้ต เช่น ลูกค้าโอนงวดนี้แล้ว' : kind === 'close' ? 'หรือหมายเหตุ เช่น รอผู้บริหารอนุมัติ' : 'โน้ต เช่น คุยกับใคร ได้ข้อมูลอะไร นัดอะไรต่อ';

/** A step's editor in one bar (owner's pick 1A, Dec 2569): the note, its date, what else the step offers, บันทึก and
 *  ยกเลิก side by side at one height. `stage` is the stored stage it writes (the step's own, or an older stage's
 *  record, CALL2, edited in place); `code` what it is called, `name` the words beside it. */
export function StepBar({ d, stage, code, name, kind, line, won }: { d: Deal; stage: string; code: string; name: string; kind: StepKind; line: StepView['line']; won: boolean }) {
  const tk = useTk();
  const { S } = tk;
  const ed = useStepEditor(d, stage, code);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    ed.box.current?.scrollIntoView?.({ block: 'nearest' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const isMoney = kind === 'quote' || kind === 'pay';
  const hasDoc = docsOf(S, d.id).some((x) => x.stage === stage && x.amount != null);
  // a quotation there already: a revised one (compared with it, which stays as "ฉบับเดิม")
  const qh = stage === QUOTE_STAGE ? qtView(S, d).head : null;
  const jm = jointRole(S, d) === 'member';
  const kd = (ev: ReactKeyboardEvent) => {
    if (ev.key !== 'Enter' || ev.shiftKey) return;
    ev.preventDefault();
    ed.save();
  };
  const other = (go: () => void) => () => {
    ed.cancel();
    go();
  };
  return (
    <div className="oj-pane" ref={(el) => void (ed.box.current = el)} role="group" aria-label={`บันทึก ${code}`} onKeyDown={ed.keys}>
      <div className="oj-ph">
        <span><b>{code}</b> {name}</span>
        {/* CLOSED DEAL: the result over the bar (as the contact record's type), so the bar keeps one line */}
        {stage === DEAL_STAGE && <ResultButtons state="" label={'ผลการขาย ' + jobName(d)} onPick={ed.result} />}
      </div>
      <div className="sl-ed">
        <input
          ref={input}
          className="sl-ed-in"
          value={ed.note}
          maxLength={NOTE_MAX}
          placeholder={PLACEHOLDER(kind)}
          aria-label={`${code} โน้ต`}
          aria-keyshortcuts="Enter Escape"
          title="Enter บันทึก | Esc ยกเลิก"
          onChange={(ev) => ed.setNote(ev.target.value)}
          onKeyDown={kd}
        />
        <span className="sl-ed-date"><DateChip value={ed.date} onChange={ed.setDate} label={`วันที่ ${code}`} /></span>
        {line && won && line.status !== 'paid' && tk.e.canDeal('edit.pay', d) && <button type="button" className="btn sm" onClick={other(() => tk.recv(d, stage))}>{recvWord(line)}</button>}
        {stage === QUOTE_STAGE && !tk.ro && !jm && (qh ? (
          <button type="button" className="btn sm" onClick={other(() => tk.attach(d, { at: 'quote', revise: qh.doc.id }))}>แนบฉบับแก้ไข</button>
        ) : !hasDoc && <button type="button" className="btn sm" onClick={other(() => tk.attach(d, { at: 'quote' }))}>แนบใบเสนอราคา</button>)}
        {isMoney && stage !== QUOTE_STAGE && won && !hasDoc && !jm && tk.e.can('docs.up') && <button type="button" className="btn sm" onClick={other(() => tk.attach(d, { at: 'pay', stage }))}>แนบใบเสร็จ</button>}
        <button type="button" className="btn pri sm" onClick={ed.save}>บันทึก</button>
        <button type="button" className="btn quiet sm" onClick={ed.cancel} aria-label="ยกเลิก (Esc)">ยกเลิก</button>
      </div>
    </div>
  );
}

/** One more contact, in a bar like a step's editor: its type over the bar, the note, the day, the step, then บันทึก and
 *  ยกเลิก. Enter saves; Escape or a click elsewhere leaves it. */
export function ContactBar({ d, stage }: { d: Deal; stage: string }) {
  const tk = useTk();
  const f = useActForm(d, stage || undefined);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const save = () => {
    const a = f.save();
    tk.closeEditor();
    if (a) tk.acts.say(`บันทึกการติดต่อ ${jobName(d)} แล้ว | ${ACT_TH[a.type]} ${dmTh(a.d)}${a.stage ? ' ที่ ' + actCode(tk.S, a, tk.today) : ''}`);
  };
  useLeave(box, tk.closeEditor);
  const keys = (ev: ReactKeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();
    tk.closeEditor();
  };
  const who = tk.e.people[f.pid]?.name;
  return (
    <div className="oj-pane" ref={box} role="group" aria-label="บันทึกการติดต่อ" onKeyDown={keys}>
      <div className="oj-ph">
        <b>บันทึกการติดต่อ</b>
        <ActTypeSeg f={f} />
        {/* (who it was with: the deal's contact, as the panel's "กับ" starts) */}
        {who && <span className="sl-ed-with">กับ {who}</span>}
      </div>
      <div className="sl-ed">
        <input
          ref={input}
          className="sl-ed-in"
          value={f.note}
          maxLength={NOTE_MAX}
          placeholder="คุยอะไร ได้ข้อมูลอะไร นัดอะไรต่อ"
          aria-label="โน้ตการติดต่อ"
          aria-keyshortcuts="Enter Escape"
          title="Enter บันทึก | Esc ยกเลิก"
          onChange={(ev) => f.setNote(ev.target.value)}
          onKeyDown={(ev) => ev.key === 'Enter' && !ev.shiftKey && (ev.preventDefault(), save())}
        />
        <span className="sl-ed-date"><DateChip value={f.date} onChange={f.setDate} label="วันที่ติดต่อ" /></span>
        <ActStageSel f={f} d={d} />
        <button type="button" className="btn pri sm" onClick={save}>บันทึก</button>
        <button type="button" className="btn quiet sm" onClick={tk.closeEditor} aria-label="ยกเลิก (Esc)">ยกเลิก</button>
      </div>
    </div>
  );
}

/** The editor in an open phone card: attach first on QUOTATION / a PAY after the win, then the note. `stage` is
 *  the stored stage it writes (an older stage's record, CALL2, in place); `code` what it is called. */
export function CardEditor({ d, stage, code, kind, line, won }: { d: Deal; stage: string; code: string; kind: StepKind; line: StepView['line']; won: boolean }) {
  const tk = useTk();
  const ed = useStepEditor(d, stage, code);
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ta.current?.focus();
    ta.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  // (a file, and the money of an installment without one: each only for an account that may)
  const file = tk.e.can('docs.up'), money = !!line && line.status !== 'paid' && tk.e.canDeal('edit.pay', d);
  // QUOTATION with a quotation: the quotation (a revision, its figures, its file, earlier versions) first
  const qv = stage === QUOTE_STAGE ? qtView(tk.S, d) : null;
  return (
    <div className="oj-ced" ref={(el) => void (ed.box.current = el)} onKeyDown={ed.keys}>
      {stage === DEAL_STAGE && <ResultButtons state="" label="ผลการขาย" onPick={ed.result} />}
      {qv?.head ? (
        <>
          {/* its figures corrected or its file swapped here: the note below follows the new QUOTATION note */}
          <QtPhone d={d} v={qv} onRevise={(id) => { ed.cancel(); tk.attach(d, { at: 'quote', revise: id }); }} onChange={() => ed.follow(true)} />
          <span className="oj-or">โน้ตของขั้นนี้</span>
        </>
      ) : (kind === 'quote' || (kind === 'pay' && won)) && (file || money) && (
        <>
          {file && <button type="button" className="btn wide" onClick={() => { ed.cancel(); tk.attach(d, kind === 'quote' ? { at: 'quote' } : { at: 'pay', stage }); }}>{kind === 'quote' ? 'แนบใบเสนอราคา' : 'แนบใบเสร็จ'}</button>}
          {money && <button type="button" className="btn wide" onClick={() => { ed.cancel(); tk.recv(d, stage); }}>{recvWord(line!)}{file && ' (ไม่มีไฟล์)'}</button>}
          <span className="oj-or">หรือบันทึกโน้ต</span>
        </>
      )}
      <textarea ref={ta} value={ed.note} maxLength={NOTE_MAX} aria-label={`${code} โน้ต`} placeholder={PLACEHOLDER(kind)} onChange={(ev) => ed.setNote(ev.target.value)} className="fld" />
      <div className="oj-ced-r">
        <DateChip value={ed.date} onChange={ed.setDate} label={`วันที่ ${code}`} text={ed.date === tk.today ? 'วันนี้ ' + isoTh(ed.date) : undefined} />
        <button type="button" className="quiet" onClick={ed.cancel}>ยกเลิก</button>
        <button type="button" className="btn pri xs" onClick={ed.save}>บันทึก</button>
      </div>
      {qv?.head && <button type="button" className="quiet qt-mdel" onClick={() => deleteQt(tk.e, d, qv, tk.acts.say) && ed.follow(true)}>ลบใบเสนอราคานี้</button>}
    </div>
  );
}

// ------------------------------------------------------------------ in one press

/** ได้งาน / ไม่ได้งาน / รอผล: saves the result at once (ผลการขาย is not ปิดงาน). */
export function ResultSeg({ d, state }: { d: Deal; state: StageState }) {
  const { e, today, acts } = useTk();
  const save = (r: 'YES' | 'NO' | 'WAIT') => {
    const cur = stepOf(e.sales, d.id, DEAL_STAGE);
    if (dealResult(e.sales, d) === r) return;
    const v = { d: cur.d || today, n: r === 'WAIT' ? 'รอผล' : r };
    askPay(e, { d, after: previewOf.step(e.sales, d.id, DEAL_STAGE, v), kind: 'edit', title: 'ผลการขาย ' + (r === 'WAIT' ? 'รอผล' : r), verb: 'บันทึกผล', run: () => {
      const was = closeReady(e.sales, d, today);
      e.setStep(d.id, DEAL_STAGE, v);
      if (r === 'WAIT') acts.say(`บันทึกผลการขายของ ${jobName(d)} เป็น รอผล แล้ว`);
      else acts.afterResult(d, was);
    } });
  };
  return <ResultButtons state={state} label={'ผลการขาย ' + jobName(d)} onPick={save} />;
}
function ResultButtons({ state, label, onPick }: { state: StageState | ''; label: string; onPick: (r: 'YES' | 'NO' | 'WAIT') => void }) {
  return (
    <span className="sl-yn" role="group" aria-label={label}>
      <button type="button" className="yes" aria-pressed={state === 'yes'} onClick={() => onPick('YES')}>ได้งาน</button>
      <button type="button" className="no" aria-pressed={state === 'no'} onClick={() => onPick('NO')}>ไม่ได้งาน</button>
      <button type="button" className="wait" aria-pressed={state === 'wait'} onClick={() => onPick('WAIT')}>รอผล</button>
    </span>
  );
}

/** Won, no plan yet, the next stage is a PAY: set one up in one click (the panel has the full editor). */
export function QuickPlan({ d }: { d: Deal }) {
  const { e, S, acts, openPanel } = useTk();
  const m = dealMoney(S, d), left = Math.max(0, (m.forecast || 0) - (m.actual || 0));
  // money already received moves onto the plan's stages: a checked line is asked about first
  const go = (n: number) => askPay(e, { d, after: previewOf.firstPlan(S, d.id, todayISO()), kind: 'edit', title: 'ตั้งแผนชำระ', verb: 'ตั้งแผน', run: () => {
    const r = e.quickPlan(d.id, n);
    if (!r) return;
    const amts = r.amounts.every((x) => x != null) ? r.amounts.map((x) => fmtMoney(x)).join(' + ') + ' บาท' : 'ใส่ยอดได้ที่แผนการชำระ';
    acts.say(`ตั้งแผน ${n} งวดแล้ว | ${amts} | งวดแรกครบกำหนด 30 วันหลังได้งาน${n > 1 ? ' แล้วทุก 30 วัน' : ''}`, { ms: 8000, acts: [{ label: 'แก้ไขแผน', act: 'plan', deal: d.id, primary: true }] });
  } });
  return (
    <span className="sl-qp">
      <span className="sl-qp-l">ยังไม่มีแผนชำระ{m.forecast ? ` | ${m.actual ? 'เหลือ ' + fmtMoney(left) : 'จาก Forecast ' + fmtMoney(m.forecast)}` : ''}</span>
      <span className="sl-qp-b">
        <button type="button" className="btn xs" onClick={() => go(1)}>1 งวด</button>
        <button type="button" className="btn xs" onClick={() => go(2)}>2 งวด 50/50</button>
        <button type="button" className="btn xs" onClick={() => go(3)}>3 งวด</button>
        <button type="button" className="lnk" onClick={() => openPanel(d.id, 'edit')}>กำหนดเอง</button>
      </span>
    </span>
  );
}
