/**
 * What the Sales Tracker's table shares with its rows, its phone cards and the opened job (tabs/Sales.tsx, SalesOpen.tsx,
 * SalesOpenEdit.tsx): the engine and the state of the table (one table at a time), and the small words they all use.
 */
import { createContext, useContext } from 'react';
import type { UIState, useApp } from '../state';
import { daysBetween, fmtN, todayISO } from '../lib/format';
import { ACT_TH, docsOf, paidNote, planOf, stepOf, type Deal, type DealStep, type SalesState, type StepView } from '../lib/sales';
import type { StepLine, stepEdit } from '../lib/salesUi';
import type { DateBasis, DateF, Range } from '../lib/dateRange';
import type { AttachEntry } from '../lib/attachPlan';
import type { CashLens } from '../lib/cashUi';
import type { useSalesActs } from '../components/SalesToast';
import { oldWord } from '../components/DealActs';

export type Engine = ReturnType<typeof useApp>['engine'];
/** The date filter in force: its basis and today's range of it (a named preset is worked out again). */
export interface DateIn { f: DateF; basis: DateBasis; r: Range }

/** What the rows, child rows and phone cards share (one table at a time). */
export interface Tk {
  e: Engine; S: SalesState; today: string; ro: boolean; team: string[];
  /** the date filter in force: the rows show its date (the contact column keeps its editor on the default basis) */
  date: DateIn | null; year: string;
  /** the lens "เงินเข้าตามปี": the money cells count the year's installments (null = by the deal's year) */
  cash: CashLens | null;
  /** the deal being worked on (open, or opened last) */
  cur: string | undefined;
  edit: UIState['slEdit'];
  menu: string; setMenu: (id: string) => void;
  pop: string; setPop: (id: string) => void;
  toggle: (id: string, focusChev?: boolean) => void;
  /** `act`: the quick-add of a contact record (at `stage`) instead of the stage's own editor */
  openEditor: (id: string, stage: string, trigger?: HTMLElement | null, act?: boolean) => void;
  closeEditor: () => void;
  /** the file picker for a document of the deal (lib/attachPlan AttachEntry: the button says what it is) */
  attach: (deal: Deal, entry: AttachEntry) => void;
  /** "รับเงินแล้ว": recorded in one tap (components/AttachProvider useAttach().recv) */
  recv: (deal: Deal, stage: string) => void;
  openPanel: (id: string, plan?: UIState['dpPlan']) => void;
  acts: ReturnType<typeof useSalesActs>;
  /** the rows this one may repeat (the soft "อาจซ้ำ"), or null */
  dup: (d: Deal) => Deal[] | null;
  /** does the row's company have another row in the year (the row then says that it lists no service) */
  multi: (d: Deal) => boolean;
}
export const TkCtx = createContext<Tk | null>(null);
export const useTk = () => useContext(TkCtx)!;
/** Notes typed in a stage editor and left with Escape: back when it opens again (this session only). */
export const drafts = new Map<string, string>();

/** Something recorded at a stored stage: its date or its note. */
export const isFilled = (x: DealStep) => !!(x.d || x.n.trim());
export const agoTh = (iso: string, today: string) => {
  const n = daysBetween(iso, today);
  return n === 0 ? 'วันนี้' : n === 1 ? 'เมื่อวาน' : n > 1 ? `${fmtN(n)} วันก่อน` : `อีก ${fmtN(-n)} วัน`;
};
/** A stage note a document or "รับเงินแล้ว" wrote (shown muted, and not repeated next to the document). */
export const isAutoNote = (S: SalesState, d: Deal, stage: string) => {
  const n = stepOf(S, d.id, stage).n;
  const line = planOf(S, d, todayISO())?.lines.find((l) => l.stage === stage);
  return !!n && (docsOf(S, d.id).some((x) => x.stage === stage && x.auto?.n === n) || (!!line && n === paidNote(line.line)));
};
/** A step's Thai name in the tracker (CLOSE says "ผลการขาย": its buttons say YES / NO). */
export const thShort = (th: string) => th.replace(/\s*\(YES \/ NO\)$/, '');

/** What a CONTACT / FOLLOW step holds, newest first (salesUi stepLines): its own record, its contact records, the
 *  older stages' records it reads (CALL2, CALL1 …). The newest is the step's line in the table and the card. */
export type SLine = StepLine;
/** The word before a line: the contact's type (โทร, อีเมล, นัดพบ …), an older stage's (CALL: โทร, FOLLOW: ติดตาม). */
export const lineWord = (l: SLine) => (l.kind === 'act' && l.act ? ACT_TH[l.act.type] : l.kind === 'old' ? oldWord(l.stage) : '');
/** CONTACT and FOLLOW: a step whose contacts are its lines (the others show their own note). */
export const isContactStep = (v: Pick<StepView, 'kind'>) => v.kind === 'contact' || v.kind === 'follow';
/** The step button's words (stepEdit): "แก้ไข CONTACT ติดต่อประสานงาน", "แก้ไขบันทึกเดิม CALL2 ในขั้น CONTACT",
 *  "บันทึกการติดต่อเพิ่มที่ CONTACT". */
export const editWords = (v: StepView, se: ReturnType<typeof stepEdit>) =>
  se.act ? `บันทึกการติดต่อเพิ่มที่ ${v.code}` : se.old ? `แก้ไขบันทึกเดิม ${se.stage} ในขั้น ${v.code}` : `แก้ไข ${v.code} ${thShort(v.th)}`;
