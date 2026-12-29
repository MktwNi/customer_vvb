/**
 * An opened job of the Sales Tracker (แบบ B แนวนอน, owner's pick, 28 Dec 2569): its steps on one line from left to right,
 * light to deep up to where the job stands. On the table (OpenJob) each step holds its own under its mark, the next one its
 * buttons, the payment every installment; whatever is typed or listed opens in one place under the line, one thing at a
 * time. A phone's card (OpenCard) has the marks alone on the line and one step at a time in a band under it. The foot
 * records a contact and says when the job can be closed. The stops and their words are lib/jobLine.ts.
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { daysBetween, dmTh, isoTh } from '../lib/format';
import {
  ACT_TH, KIND_TH, docMismatch, fmtMoney, hasPlan, jointHeadOf, jointRole, mismatchText, overdueDays, payState, type Deal, type DealAct, type DealDoc, type DealSteps, type StepView,
} from '../lib/sales';
import { JOINT_PAID, closingView, jobName, lineMeta, nextStepView, stageFig, stepEdit, stepLines } from '../lib/salesUi';
import { PAY_SHOWN, bandOf, closeWords, dayWords, depthAt, frontOf, payWindow, payWords, stopsOf, type Bit, type Stop } from '../lib/jobLine';
import { lensWhere } from '../lib/cashUi';
import { recvWord } from '../lib/planPays';
import { qtFigWords, qtView } from '../lib/quotes';
import { shown } from '../lib/sep';
import { Bits } from '../components/Bits';
import { StopMark, type StopLook } from '../components/StopMark';
import { Th } from '../components/Th';
import { Status } from '../components/ui';
import { QtCheckLine } from '../components/QtCheckSheet';
import { ActForm, actCode, delActFocus } from '../components/DealActs';
import { openDocFile } from '../components/DocAttach';
import { ExpMini } from '../components/ExpCard';
import { CardEditor, ContactBar, QuickPlan, ResultSeg, StepBar } from './SalesOpenEdit';
import { editWords, isAutoNote, isContactStep, isFilled, lineWord, thShort, useTk, type SLine } from './salesTk';

const HELP_PAY = 'หลังได้งาน | ตั้งแผนกี่งวด ขั้น PAY จะขึ้นตามจำนวนงวด';

/** The line's colour at a stop: pale at the first, the brand's deep blue where the job stands. */
const shadeOf = (depth: number) => `color-mix(in srgb, var(--brand-deep) ${Math.round(depth * 100)}%, #6C92E8)`;
const Tone = ({ b }: { b: Bit }) => (b.tone ? <span className={'t-' + b.tone}>{b.text}</span> : <>{b.text}</>);
/** "นัด 14 ต.ค." and how far off it is. */
const bookedIn = (iso: string, today: string) => {
  const n = daysBetween(today, iso);
  return n === 0 ? 'วันนี้' : n === 1 ? 'พรุ่งนี้' : `อีก ${n} วัน`;
};

/** What the parts of an opened job share: the job, its steps, its stops, and what each may offer. */
interface Job {
  d: Deal; t: DealSteps; stops: Stop[];
  /** in a phone's card: one step at a time, its contacts listed where its newest one stands */
  phone: boolean;
  /** won: its installments are owed */
  won: boolean;
  /** nothing done for too long: the next step is red */
  late: boolean;
  /** the joint quotation it is a company of (its header deal's id), or '' */
  hid: string;
  /** the step whose editor is open: the stored stage ('' none) */
  editing: string;
}
function useJob(d: Deal, t: DealSteps, phone = false): Job {
  const { S, today, ro, edit } = useTk();
  return {
    d, t, phone, stops: stopsOf(t), won: t.result === 'YES', late: overdueDays(S, d, today, t) != null,
    hid: jointRole(S, d) === 'member' ? jointHeadOf(S, d.id) : '',
    editing: !ro && edit?.id === d.id && !edit.act ? edit.stage : '',
  };
}
/** The step an open editor writes into: its own record, or an older stage's that it reads (CALL2). */
const editedStep = (j: Job) => (j.editing ? j.t.steps.find((v) => v.id === j.editing || v.aliases.includes(j.editing)) : undefined);

// ------------------------------------------------------------------ what a stop is drawn as and says

const lookOf = (x: Stop, j: Job): StopLook => {
  if (x.now) return j.late || (x.v.line?.lateDays || 0) > 0 ? 'late' : 'now';
  if (x.pays) return x.past ? 'done' : 'todo';
  const s = x.v.state;
  return s === 'done' ? 'done' : s === 'yes' ? 'yes' : s === 'no' ? 'no' : s === 'planned' ? 'book' : 'todo';
};
const planN = (x: Stop) => (x.pays || []).filter((v) => v.line).length;
const codeOf = (x: Stop) => (x.pays ? 'PAY' : x.v.code);
const nameOf = (x: Stop) => (x.pays ? 'ชำระเงิน' : thShort(x.v.th));
const NEXT = 'ถัดไป';
/** The word beside a stop's name: its day, what it waits for, or why it holds nothing. */
function wordOf(x: Stop, today: string) {
  const v = x.v, day = dayWords(v.date, today);
  if (x.now) return v.state === 'wait' ? 'รอผล' + (day ? 'ตั้งแต่ ' + day : '') : NEXT;
  if (x.pays && (v.outside === 'joint' || v.state === 'off') && !x.past) return 'ไม่ต้องทำ';
  if (x.pays && listed(x)) return x.past ? 'รับครบแล้ว' : planN(x) ? `แผน ${planN(x)} งวด` : '';
  return v.state === 'skipped' ? 'ข้าม' : v.state === 'off' ? 'ไม่ต้องทำ' : v.state === 'planned' ? 'นัด ' + day : day;
}
/** Its name and that word. */
function Caption({ x, j }: { x: Stop; j: Job }) {
  const { today } = useTk();
  const name = nameOf(x), word = wordOf(x, today);
  return <Bits className="oj-cap">{name && <Th>{name}</Th>}{x.now ? <span className={toneOf(x, j)}>{word}</span> : word}</Bits>;
}
/** The next step's word is blue, red once it is late. */
const toneOf = (x: Stop, j: Job) => (lookOf(x, j) === 'late' ? 't-bad' : 't-link');
/** The state in words for a screen reader, where the line under the code does not say it. */
const stateWord = (x: Stop) => (x.now ? '' : x.pays ? (x.past ? 'ทำแล้ว' : x.v.state === 'off' || x.v.outside === 'joint' ? '' : 'ยังไม่ถึง') : x.v.state === 'done' ? 'ทำแล้ว' : x.v.state === 'future' ? 'ยังไม่ถึง' : '');
/** A stop in words: the marks of a phone's line have only the step's code beside them. */
const stopLabel = (x: Stop, today: string) => {
  const s = x.now ? '' : x.v.state;
  const state = x.pays && x.past && listed(x) ? '' : s === 'yes' ? 'ได้งาน' : s === 'no' ? 'ไม่ได้งาน' : stateWord(x);
  return [codeOf(x), nameOf(x), state, wordOf(x, today)].filter(Boolean).join(' ');
};
/** The payment as a list: a plan, or more than one installment (not a joint quotation's company's: its payer pays). */
const listed = (x: Stop) => !!x.pays && x.v.outside !== 'joint' && (x.pays.length > 1 || !!x.pays[0].line);

/** Has a stop one record that "แก้ไข" corrects: not a list of installments (each has its own), not a step the job does not
 *  need, nor the next one, whose button is there already (but for a result, and a payment without a plan). */
const oneRecord = (x: Stop) => (!x.pays || !listed(x)) && x.v.state !== 'off' && x.v.outside !== 'joint' && (!x.now || x.v.kind === 'close' || !!x.pays);
/** "แก้ไข" by a step's code (or an installment of the plan): what its line shows, edited where it is stored; a contact
 *  record has no editor, so there it records one more ("บันทึกเพิ่ม"). While the step holds nothing "บันทึก", at the next
 *  one "ใส่โน้ต" (beside its results "บันทึก" would read as the button that saves them). */
function EditBtn({ v, d, now }: { v: StepView; d: Deal; now?: boolean }) {
  const tk = useTk();
  if (tk.ro) return null;
  const se = stepEdit(v), empty = v.line || isFilled(v.own) || v.entries.length ? '' : now ? 'ใส่โน้ต' : 'บันทึก';
  return (
    <button type="button" className="lnk oj-ed" data-qa={d.id + ':' + v.id + ':kid'} onClick={(ev) => tk.openEditor(d.id, se.stage, ev.currentTarget, se.act)} aria-label={empty ? `${empty}ที่ ${v.code}` : editWords(v, se)}>
      {empty || se.label}
    </button>
  );
}
const NoteBtn = ({ d, stage, cls = 'btn sm' }: { d: Deal; stage: string; cls?: string }) => {
  const tk = useTk();
  return <button type="button" className={cls} data-qa={d.id + ':' + stage + ':add'} onClick={(ev) => tk.openEditor(d.id, stage, ev.currentTarget)}>บันทึกวันที่และโน้ต</button>;
};

/** A note: three lines of it, the rest on asking (the whole of it is in the title too). */
function Note({ text, word, auto }: { text: string; word?: string; auto?: boolean }) {
  const p = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false), [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = p.current;
    if (!el || open) return;
    const look = () => setCut(el.scrollHeight > el.clientHeight + 2);
    look();
    if (typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(look);
    o.observe(el);
    return () => o.disconnect();
  }, [text, open]);
  return (
    <>
      <p ref={p} className={'oj-note' + (open ? ' all' : '') + (auto ? ' auto' : '')} title={cut && !open ? text : undefined}>
        {word && <b>{word}</b>} <Th>{text}</Th>
      </p>
      {(cut || open) && <button type="button" className="lnk" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'ย่อ' : 'อ่านต่อ'}</button>}
    </>
  );
}

/** A document's amount: it opens the file; beside it the document's number, a quotation's version, or that the figure
 *  counted is the user's own ("ไม่ตรงเอกสาร", both in its title). Several at one payment: their sum, named by the latest. */
function Figure({ fig, ver }: { fig: { doc: DealDoc; sum: number; n: number }; ver?: { text: string; title: string } | null }) {
  const { e } = useTk();
  const { doc, sum, n } = fig, kind = KIND_TH[doc.kind], no = doc.docNo || kind;
  const mm = n === 1 ? docMismatch(doc) : null;
  return (
    <span className="oj-fig">
      <button type="button" className="oj-amt hv-tx" onClick={() => openDocFile(e, doc)} title={n > 1 ? `${n} ใบรวม ${fmtMoney(sum)} บาท | ล่าสุด ${no} เปิดไฟล์` : `${kind} ${doc.docNo}${ver ? ' ' + ver.text : ''} | ${fmtMoney(doc.amount)} บาท เปิดไฟล์`}>{fmtMoney(sum)}</button>{' '}
      {n > 1 ? <small>{no} และอีก {n - 1} ใบ</small>
        : mm ? <small className="t-warn" title={`${kind} ${doc.docNo}: ${mismatchText(mm.doc, mm.kept, 'ยอดที่นับ')}`}>ไม่ตรงเอกสาร</small>
        : ver ? <small title={ver.title}>{ver.text}</small>
        : <small title={'จากเอกสาร ' + no}>{no}</small>}
    </span>
  );
}

// ------------------------------------------------------------------ what each step holds

/** What a step has under its caption, and whether that is anything at all: the next step's buttons may run on under a
 *  step that holds nothing yet. `list` opens the contacts of a step (`open`): under the line, on a phone in their place. */
function useBody(j: Job, list: (id: string) => void, open: string) {
  const tk = useTk();
  const { e, S, today, ro } = tk;
  const { d, won, hid } = j;
  const more = (id: string, label: string, title: string) => {
    const here = j.phone && open === id;
    return (
      <>
        {here && <ContactLog j={j} id={id} />}
        <button type="button" className="lnk" data-list={d.id + ':' + id} aria-expanded={open === id} onClick={() => list(id)} aria-label={here ? undefined : title}>{here ? 'ย่อ' : label}</button>
      </>
    );
  };
  const booked = (iso: string) => <Bits className="oj-book"><b>นัด {dayWords(iso, today)}</b>{bookedIn(iso, today)}</Bits>;
  /** the note typed at a step; one that a document wrote only where its figure does not show */
  const typed = (v: StepView, figure = false) => {
    const auto = isAutoNote(S, d, v.id);
    return v.own.n.trim() && !(auto && figure) ? <Note text={shown(v.own.n)} auto={auto} /> : null;
  };
  /** contacts filed at a step that is not one of contacts */
  const contacts = (v: StepView[], id: string) => {
    const n = v.reduce((a, x) => a + x.entries.length, 0);
    return n > 0 && more(id, `ติดต่อ ${n} ครั้ง`, `การติดต่อที่ ${id} ${n} ครั้ง`);
  };
  return (x: Stop): ReactNode[] => {
    const v = x.v, ahead = v.ahead || (v.state === 'planned' ? v.date : '');
    // (the open editor has the step's buttons)
    const acts = x.now && !ro && !(j.editing && editedStep(j) === v);
    let out: ReactNode[] = [];
    if (isContactStep(v)) {
      const lines = stepLines(v), top = j.phone && open === v.id && lines.length > 1 ? undefined : lines[0];
      out = [
        x.now && ahead && booked(ahead),
        top && (shown(top.note) || lineWord(top) || top.kind === 'old') && <Note text={shown(top.note) || (top.kind === 'old' ? 'บันทึกเดิม ' + top.stage : '')} word={lineWord(top)} />,
        lines.length > 1 && more(v.id, `รวม ${lines.length} ครั้ง`, `ดูการติดต่อทั้ง ${lines.length} ครั้งในขั้น ${v.code}`),
        acts && <Acts><NoteBtn d={d} stage={nextStepView(S, d, today, j.t).stage || v.id} cls="btn sm pri" /></Acts>,
      ];
    } else if (v.kind === 'quote') {
      const fig = hid ? null : stageFig(S, d, v.id), qv = hid ? null : qtView(S, d), chk = qv?.head ? e.qtCheckFor(qv.head.doc) : null;
      out = [
        x.now && ahead && booked(ahead),
        fig && <Figure fig={fig} ver={qv ? qtFigWords(qv, fig.doc.id) : null} />,
        typed(v, !!fig),
        (chk || (qv?.head && !ro)) && (
          <span className="oj-links">
            {chk && <QtCheckLine doc={qv!.head!.doc} v={chk} bare />}
            {!ro && <button type="button" className="lnk" onClick={() => tk.attach(d, { at: 'quote', revise: qv!.head!.doc.id })} aria-label={`แนบใบเสนอราคาฉบับแก้ไขของ ${jobName(d)}`}>แนบฉบับแก้ไข</button>}
          </span>
        ),
        // (its quotation is the joint one's)
        hid && v.state === 'done' && <button type="button" className="lnk" onClick={() => tk.openPanel(hid)}>เปิดใบเสนอราคาร่วม</button>,
        !ro && !hid && !qv?.head && v.state === 'done' && <button type="button" className="lnk" onClick={() => tk.attach(d, { at: 'quote' })} title="ยอดจะเป็น Forecast">แนบใบเสนอราคา</button>,
        contacts([v], v.id),
        acts && (
          <Acts>
            {hid ? <button type="button" className="btn sm" onClick={() => tk.openPanel(hid)}>เปิดใบเสนอราคาร่วม</button> : !qv?.head && <button type="button" className="btn sm pri" onClick={() => tk.attach(d, { at: 'quote' })} title="ยอดจะเป็น Forecast">แนบใบเสนอราคา</button>}
            <NoteBtn d={d} stage={v.id} />
          </Acts>
        ),
      ];
    } else if (v.kind === 'close') {
      const s = v.state, own = v.own.n.trim();
      out = [
        x.now && ahead && booked(ahead),
        (s === 'yes' || s === 'no') && <Status kind={s === 'yes' ? 'ok' : 'closed'}>{s === 'yes' ? 'ได้งาน' : 'ไม่ได้งาน'}</Status>,
        s === 'wait' && own !== 'รอผล' && typed(v),
        contacts([v], v.id),
        acts && <Acts><ResultSeg d={d} state={s} /></Acts>,
      ];
    } else if (x.pays) {
      out = payBody(x);
    } else {
      out = [x.now && ahead && booked(ahead), typed(v), contacts([v], v.id), acts && <Acts><NoteBtn d={d} stage={v.id} cls="btn sm pri" /></Acts>];
    }
    // (each piece keeps its own place: the button that opens a list keeps the keys while the line above it goes)
    return out.map((n, i) => n && <Fragment key={i}>{n}</Fragment>).filter(Boolean);
  };

  function payBody(x: Stop): ReactNode[] {
    const v = x.v, pays = x.pays!, line = v.line;
    if (v.outside === 'joint') return [won && JOINT_PAID, typed(v), contacts(pays, x.id)];
    // before the win a payment without a plan holds nothing; a plan typed in advance shows
    const acts = x.now && won && !ro && !(j.editing && pays.some((p) => p.id === j.editing));
    const receipt = (cls: string) => <button type="button" className={cls} onClick={() => tk.attach(d, { at: 'pay', stage: v.id })} title="ยอดจะรวมเข้า Actual">แนบใบเสร็จ</button>;
    const canPlan = !hasPlan(S, d.id) && e.can('view.money') && e.canDeal('edit.pay', d);
    const buttons = !acts ? null
      : line ? (
        <Acts>
          {line.status === 'part' ? (
            <>
              <button type="button" className="btn sm pri" onClick={() => tk.recv(d, line.stage)}>{recvWord(line)}</button>
              {receipt('btn sm')}
              <button type="button" className="btn sm" onClick={() => { const r = e.setPayFull(d.id, line.stage, true); if (r) tk.acts.prompt(d, 'payment'); else tk.acts.say(`ถือว่ารับครบ ${line.code} แล้ว`); }}>ถือว่ารับครบ</button>
            </>
          ) : (
            <>
              <button type="button" className="btn sm pri" onClick={() => tk.recv(d, line.stage)}>{recvWord(line)}</button>
              {receipt('btn sm')}
            </>
          )}
        </Acts>
      ) : !listed(x) && canPlan ? <><QuickPlan d={d} /><Acts>{receipt('btn sm')}</Acts></>
      : <Acts>{receipt('btn sm pri')}<NoteBtn d={d} stage={v.id} /></Acts>;
    if (!listed(x)) {
      const fig = stageFig(S, d, v.id);
      return [
        v.state === 'planned' && x.now && booked(v.date),
        fig && <Figure fig={fig} />,
        typed(v, !!fig),
        contacts(pays, x.id),
        buttons,
      ];
    }
    return [
      <PayList x={x} j={j} />,
      contacts(pays, x.id),
      buttons,
    ];
  }
}
/** The next step's buttons, side by side. */
const Acts = ({ children }: { children: ReactNode }) => <span className="oj-acts">{children}</span>;

/** Every installment in the payment's column: which, how much, and its day in words. The next one stands out; a long plan
 *  shows five round it. An amount with a document opens the file. */
function PayList({ x, j }: { x: Stop; j: Job }) {
  const tk = useTk();
  const { e, S, today, ro } = tk;
  const { d, won } = j;
  const [all, setAll] = useState(false);
  const pays = x.pays!, at = pays.indexOf(x.v);
  const list = all ? pays : payWindow(pays, at);
  return (
    <>
      <ul className="oj-pay">
        {list.map((v) => {
          const l = v.line, next = x.now && v === x.v, off = !!v.outside;
          const fig = l || off ? null : stageFig(S, d, v.id);
          const lw = l && tk.cash ? lensWhere(tk.cash, d, l.stage) : null, out = !!lw?.text && !lw.inYear;
          const got = l?.status === 'paid' || l?.status === 'part';
          const sum = lw?.text ? fmtMoney(lw.amt) : l ? (l.line.amt == null && !got ? '' : fmtMoney(got ? l.got : l.amt)) : v.short != null && e.can('view.money') ? fmtMoney(v.short) : fig ? fmtMoney(fig.sum) : '';
          const doc = l ? (l.docs.length === 1 && !l.hand ? l.doc : null) : fig?.n === 1 ? fig.doc : null, mm = doc ? docMismatch(doc) : null;
          // where the money came from, and its terms: the amount's title
          const from = !l ? (fig ? fig.doc.docNo || KIND_TH[fig.doc.kind] : '') : !got ? 'ยอดตามแผน' : l.doc && (l.hand || l.docs.length > 1) ? (l.hand ? 'เอกสาร + รับเอง' : `${l.docs.length} ใบ`) : l.doc ? KIND_TH[l.doc.kind] + ' ' + l.doc.docNo : 'รับเอง';
          const title = [from, l && lineMeta(l.line), l && got && l.due ? 'ครบกำหนด ' + isoTh(l.due) : ''].filter(Boolean).join(' | ');
          const bits: Bit[] = l ? payWords(l, today, next)
            : off ? [{ text: 'นอกแผนชำระ' }, ...(v.date ? [{ text: dayWords(v.date, today) }] : [])]
            : v.state === 'done' ? [{ text: v.date ? 'รับ ' + dayWords(v.date, today) : 'รับแล้ว' }]
            : v.state === 'planned' ? [{ text: 'นัด ' + dayWords(v.date, today) }]
            : won && (v.rest || v.short != null) ? [{ text: 'ยังค้างรับ' }] : [];
          if (mm) bits.push({ text: 'ไม่ตรงเอกสาร', tone: 'warn' });
          if (lw?.text) bits.push(...lw.text.split(' | ').map((text) => ({ text })));
          const look: StopLook = v.state === 'done' && !off ? 'done' : won && l && l.lateDays > 0 ? 'late' : next ? (j.late ? 'late' : 'now') : 'todo';
          const own = v.own.n.trim() && !isAutoNote(S, d, v.id) ? shown(v.own.n) : '';
          return (
            <li key={v.id} className={(next ? 'now' : '') + (out ? ' out' : '')} data-stage-pay={v.id}>
              <StopMark look={look} size={14} />
              <span>{payName(v, pays.length)}</span>
              {doc ? <button type="button" className="oj-amt hv-tx" onClick={() => openDocFile(e, doc)} title={`${mm ? mismatchText(mm.doc, mm.kept, 'ยอดที่นับ') : title} | เปิดไฟล์`}>{sum}</button> : <b title={title || undefined}>{sum}</b>}
              <Bits className="oj-pay-w">{bits.map((b, i) => <Tone key={i} b={b} />)}</Bits>
              {!ro && !j.phone && <EditBtn v={v} d={d} />}
              {/* (the terms of the next one are in sight, those of the others in the amount's title) */}
              {next && l && lineMeta(l.line) && <span className="oj-pay-n"><Note text={lineMeta(l.line)} auto /></span>}
              {own && <span className="oj-pay-n"><Note text={own} /></span>}
            </li>
          );
        })}
      </ul>
      {pays.length > PAY_SHOWN && <button type="button" className="lnk" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'ย่อ' : `ดูครบ ${pays.length} งวด`}</button>}
    </>
  );
}
/** "งวด 2", "งวดเดียว"; without a plan the first payment and what is left of it. */
const payName = (v: StepView, n: number) => (v.rest ? 'ส่วนที่เหลือ' : v.code === 'PAY' ? (n === 1 ? 'งวดเดียว' : 'งวดแรก') : /^PAY\d+$/.test(v.code) ? 'งวด ' + v.code.slice(3) : v.code);

// ------------------------------------------------------------------ the one place under the line

/** Whose contacts are listed: of the steps the job no longer has. */
const OTHER = '-';
/** The contacts of a step (a stop's id, or OTHER), newest first. */
function linesAt(t: DealSteps, id: string): SLine[] {
  if (id === OTHER) return t.other.acts.map((a) => ({ kind: 'act', d: a.d, at: a.at, stage: a.stage, note: a.note, act: a }));
  const v = t.steps.find((y) => y.id === id);
  return v ? stepLines(v).filter((l) => isContactStep(v) || l.kind !== 'own') : t.steps.filter((y) => y.kind === 'pay').flatMap((y) => stepLines(y).filter((l) => l.kind !== 'own'));
}
/** Each with its day, type and note, who wrote it, and what may be done to it. */
function ContactLog({ j, id }: { j: Job; id: string }) {
  const tk = useTk();
  const { e, S, today, ro } = tk;
  const { d, t } = j;
  const v = t.steps.find((y) => y.id === id);
  return (
    <ul className="oj-log">
      {linesAt(t, id).map((l) => {
        const a = l.act;
        return (
          <li key={l.kind + (a?.id || l.stage)}>
            <span>{l.d ? dayWords(l.d, today) : 'ไม่ระบุวันที่'}</span>
            <b>{lineWord(l) || 'บันทึก'}</b>
            <span>{shown(l.note) ? <Th>{shown(l.note)}</Th> : <span className="t-muted">ไม่มีโน้ต</span>}</span>
            <Bits className="oj-log-by">{l.kind === 'old' ? 'บันทึกเดิม ' + l.stage : id === OTHER || !v ? actCode(S, { deal: d.id, stage: l.stage }, today) || l.stage : null}{a?.by || null}</Bits>
            {a ? e.canDelAct(a) && <button type="button" className="quiet" data-del-act={a.deal + '/' + a.id} onClick={(ev) => delActFocus(e, a, ev.currentTarget)} aria-label={`ลบการติดต่อ ${ACT_TH[a.type]} ${isoTh(a.d)}`}>ลบ</button>
              : !ro && <button type="button" className="lnk" data-qa={d.id + ':' + l.stage + ':line'} onClick={(ev) => tk.openEditor(d.id, l.stage, ev.currentTarget)} aria-label={`แก้ไข${l.kind === 'old' ? 'บันทึกเดิม ' + l.stage : ' ' + v?.code}`}>แก้ไข</button>}
          </li>
        );
      })}
    </ul>
  );
}
/** They under their step's name, with the way out. */
function ContactList({ j, id, close }: { j: Job; id: string; close: () => void }) {
  const n = linesAt(j.t, id).length;
  if (!n) return null;
  const v = j.t.steps.find((y) => y.id === id), code = id === OTHER ? 'การติดต่อนอกขั้นตอน' : v ? v.code : 'PAY';
  return (
    <div className="oj-pane" role="group" aria-label={`การติดต่อที่ ${code}`}>
      <div className="oj-ph">
        <Bits><span><b>{code}</b> {id === OTHER ? '' : v ? thShort(v.th) : 'ชำระเงิน'}</span>{`${n} ครั้ง`}</Bits>
        <button type="button" className="lnk" onClick={close}>ซ่อน</button>
      </div>
      <ContactLog j={j} id={id} />
    </div>
  );
}

/** The last line: one more contact, how many there are, the job's details; at the right when it can be closed, or the
 *  button once it can. (A phone's card has that button over the line already, and its name opens the details.) */
function Foot({ j, list, open }: { j: Job; list: (id: string) => void; open: string }) {
  const tk = useTk();
  const { S, today, ro } = tk;
  const { d, t } = j;
  const cv = closingView(S, d, today, ro, t), adding = tk.edit?.id === d.id && !!tk.edit.act, other = t.other.acts.length;
  const p = cv.progress;
  return (
    <div className="oj-foot">
      <Bits>
        {!ro && !adding && <button type="button" className="lnk" data-qa={d.id + ':act'} onClick={(ev) => tk.openEditor(d.id, '', ev.currentTarget, true)}>บันทึกการติดต่อ</button>}
        {t.contacts ? `ติดต่อแล้ว ${t.contacts} ครั้ง` : 'ยังไม่ได้ติดต่อ'}
        {other > 0 && <button type="button" className="lnk" data-list={d.id + ':' + OTHER} aria-expanded={open === OTHER} onClick={() => list(OTHER)} title="ขั้นที่ไม่อยู่ในขั้นตอนแล้ว">นอกขั้นตอน {other} ครั้ง</button>}
        {!j.phone && <button type="button" className="lnk" onClick={() => tk.openPanel(d.id)}>รายละเอียดทั้งหมด</button>}
      </Bits>
      <span className="oj-close" title={p ? `รับแล้ว ${p.pct}%${p.left > 0 ? ' | เหลือ ' + fmtMoney(p.left) + ' บาท' : ''}` : undefined}>
        <Bits>{closeWords(cv, payState(S, d, today, t), ro).map((w) => <Th key={w}>{w}</Th>)}</Bits>
        {cv.ready && !ro && !j.phone && <button type="button" className="btn pri xs" onClick={() => tk.acts.close(d.id)}>ปิดงาน</button>}
      </span>
    </div>
  );
}

/** Whose contacts are listed ('' none): one list at a time. */
function useList(d: Deal) {
  const [listOf, setListOf] = useState('');
  const list = (id: string) => setListOf(listOf === id ? '' : id);
  // (its "ซ่อน" goes with it: the keys back to the link that opened it)
  const hide = () => {
    document.querySelector<HTMLElement>(`[data-list="${CSS.escape(d.id + ':' + listOf)}"]`)?.focus({ preventScroll: true });
    setListOf('');
  };
  return { listOf, list, hide, clear: () => setListOf('') };
}
/** The record an open editor writes: what it is called and what may be typed there. An older stage's record (CALL2) goes
 *  by where it is stored, in the step that reads it. */
const editorOf = (j: Job, v: StepView) => {
  const own = j.editing === v.id;
  return { d: j.d, stage: j.editing, name: own ? thShort(v.th) : 'บันทึกเดิม ' + j.editing, kind: own ? v.kind : ('contact' as const), line: own ? v.line : null, won: j.won };
};

// ------------------------------------------------------------------ on the table

/** A job's row opened: one cell across the table. */
export function OpenJob({ d, t }: { d: Deal; t: DealSteps }) {
  const tk = useTk();
  const j = useJob(d, t);
  const { stops } = j;
  const { listOf, list, hide } = useList(d);
  const adding = !tk.ro && tk.edit?.id === d.id && !!tk.edit.act, ed = editedStep(j);
  const body = useBody(j, list, ed || adding ? '' : listOf), bodies = stops.map(body);
  const front = frontOf(stops), many = stops.length > 5;
  // a line of many steps can be wider than its row: it opens with the step the job is at in sight, and follows it
  const scroll = useRef<HTMLDivElement>(null), nowAt = stops.find((x) => x.now)?.id;
  useLayoutEffect(() => {
    const box = scroll.current, li = box?.querySelector('.oj-s.now');
    if (!box || !li || box.scrollWidth <= box.clientWidth) return;
    const B = box.getBoundingClientRect(), L = li.getBoundingClientRect();
    box.scrollLeft += L.left - B.left - Math.max(0, (B.width - L.width) / 2);
  }, [nowAt]);
  // (the payment holds the most: its installments, or the plans to pick from after the win)
  const cols = stops.map((x) => (x.pays && (listed(x) || (x.now && j.won)) ? 'minmax(var(--oj-pay),1.9fr)' : 'minmax(min-content,1fr)')).join(' ');
  return (
    <tr className="og ogl oj-r" id={`k-${d.id}`} data-deal={d.id}>
      <td colSpan={10}>
        <div className={'oj' + (many ? ' many' : '')}>
          <div className="oj-scroll" ref={scroll}>
            <ol className="oj-line" style={{ gridTemplateColumns: cols }} aria-label={'ขั้นตอนของ ' + jobName(d)}>
              {stops.map((x, i) => {
                const on = i < front;
                // the next step's buttons run on under the step after it while that one holds nothing
                const run = x.now && !many && i + 1 < stops.length && !bodies[i + 1].length;
                return (
                  <li
                    key={x.id}
                    className={'oj-s' + (x.now ? ' now' : x.past ? ' past' : '') + (on ? ' on' : '') + (run ? ' run' : '')}
                    data-deal={d.id}
                    data-stage={x.id}
                    aria-current={x.now ? 'step' : undefined}
                    style={on ? ({ '--a': shadeOf(depthAt(i, front)), '--b': shadeOf(depthAt(i + 1, front)) } as CSSProperties) : undefined}
                    title={x.pays && !x.now && !x.past && !j.won && t.result !== 'NO' && !listed(x) && !x.v.outside ? HELP_PAY : undefined}
                  >
                    <StopMark look={lookOf(x, j)} shade={shadeOf(depthAt(i, front))} />
                    <span className="oj-h">
                      <b>{codeOf(x)}</b>
                      {stateWord(x) && <span className="sr-only">{stateWord(x)}</span>}
                      {oneRecord(x) && <EditBtn v={x.v} d={d} now={x.now} />}
                    </span>
                    <Caption x={x} j={j} />
                    {bodies[i].length > 0 && <div className="oj-b">{bodies[i]}</div>}
                  </li>
                );
              })}
            </ol>
          </div>
          {ed ? <StepBar key={j.editing} {...editorOf(j, ed)} code={ed.code} />
            : adding ? <ContactBar d={d} stage={tk.edit!.stage} />
            : listOf && <ContactList j={j} id={listOf} close={hide} />}
          <Foot j={j} list={list} open={ed || adding ? '' : listOf} />
        </div>
      </td>
    </tr>
  );
}

// ------------------------------------------------------------------ on a phone

/** A job's card opened: the line with its marks alone, a band with one step (the next one, or the one tapped), the step
 *  done before it, the expenses, the foot. What is typed at a step takes the place of what the step holds. */
export function OpenCard({ d, t }: { d: Deal; t: DealSteps }) {
  const tk = useTk();
  const { e, S, today } = tk;
  const j = useJob(d, t, true);
  const { stops } = j;
  const { listOf, list, hide, clear } = useList(d);
  const [pick, setPick] = useState('');
  const adding = !tk.ro && tk.edit?.id === d.id && !!tk.edit.act, ed = editedStep(j);
  const { at, before } = bandOf(stops, pick, ed), front = frontOf(stops);
  const body = useBody(j, list, listOf);
  // another step than the one tapped is typed in (the button "ถัดไป" of the card): from then on the band follows the job
  const other = !!ed && at.id !== pick;
  useEffect(() => {
    if (other) setPick('');
  }, [other]);
  const tap = (x: Stop) => {
    setPick(x.now ? '' : x.id);
    clear();
  };
  const added = (a: DealAct | null) => {
    tk.closeEditor();
    if (a) tk.acts.say(`บันทึกการติดต่อแล้ว | ${ACT_TH[a.type]} ${dmTh(a.d)}${a.stage ? ' ที่ ' + actCode(S, a, today) : ''}`);
  };
  const half = (i: number) => shadeOf(depthAt(i, front));
  return (
    <div className="oj oj-card" id={`mk-${d.id}`}>
      <div className={'oj-stops' + (stops.length > 5 ? ' many' : '')} role="group" aria-label={'ขั้นตอนของ ' + jobName(d)}>
        {stops.map((x, i) => (
          <button
            key={x.id}
            type="button"
            className={'oj-stop' + (x.now ? ' now' : x.past ? ' past' : '') + (i <= front ? ' in' : '') + (i < front ? ' on' : '')}
            data-stage={x.id}
            aria-pressed={x === at}
            aria-current={x.now ? 'step' : undefined}
            aria-label={stopLabel(x, today)}
            onClick={() => tap(x)}
            style={{ '--a': half(i - 0.5), '--b': half(i), '--c': half(i + 0.5) } as CSSProperties}
          >
            <StopMark look={lookOf(x, j)} shade={half(i)} />
            <b>{codeOf(x)}</b>
          </button>
        ))}
      </div>
      <Band x={at} j={j} ed={ed} body={body} />
      {before && <Band x={before} j={j} body={body} was />}
      {/* ค่าใช้จ่ายของงาน: the panel's card in short (only with ดูยอดเงิน and ดูค่าใช้จ่าย) */}
      {e.can('view.money') && <ExpMini d={d} onOpen={() => tk.openPanel(d.id)} />}
      {adding ? (
        <div className="oj-pane">
          <div className="oj-ph"><b>บันทึกการติดต่อ</b></div>
          <ActForm d={d} stage={tk.edit!.stage || undefined} onDone={added} compact />
        </div>
      ) : listOf === OTHER && <ContactList j={j} id={OTHER} close={hide} />}
      <Foot j={j} list={list} open={adding ? '' : listOf} />
    </div>
  );
}
/** One step of the card: its name and day, "แก้ไข" at the right, what it holds; or its editor. `was`: the step before the
 *  next one, under the band. */
function Band({ x, j, ed, body, was }: { x: Stop; j: Job; ed?: StepView; body: (x: Stop) => ReactNode[]; was?: boolean }) {
  const { today } = useTk();
  if (ed) {
    const { name, ...to } = editorOf(j, ed), l = to.line;
    return (
      <div className="oj-at">
        <div className="oj-th"><span><b>{ed.code}</b> {name}</span></div>
        {l && <Bits className="oj-cap">{l.line.amt != null && fmtMoney(l.amt)}{payWords(l, today, true).map((b, i) => <Tone key={i} b={b} />)}</Bits>}
        <CardEditor key={to.stage} {...to} code={to.stage === ed.id ? ed.code : to.stage} />
      </div>
    );
  }
  const name = nameOf(x), word = wordOf(x, today), lead = x.now && word === NEXT, holds = body(x);
  // a step still to come says so; the payment, how it gets its installments
  const none = holds.length || stateWord(x) !== 'ยังไม่ถึง' ? '' : x.pays && !j.won ? HELP_PAY : 'ยังไม่ถึงขั้นนี้';
  return (
    <div className={was ? 'oj-was' : 'oj-at'}>
      <div className="oj-th">
        <Bits>
          <span>{lead && <span className={toneOf(x, j) + ' oj-nx'}>{word}</span>} <b>{codeOf(x)}</b> {name && <Th>{name}</Th>}</span>
          {!lead && (x.now ? <span className={toneOf(x, j)}>{word}</span> : word)}
        </Bits>
        {oneRecord(x) && <EditBtn v={x.v} d={j.d} now={x.now} />}
      </div>
      {(holds.length > 0 || none) && <div className="oj-b">{holds}{none && <span className="t-muted">{none}</span>}</div>}
    </div>
  );
}
