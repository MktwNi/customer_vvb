/**
 * An open stage editor (the table row's, the phone card's, the deal panel's step card) when the stage
 * changes while it is open. A quotation action in or next to it rewrites the QUOTATION note that names
 * the document: a revision (the note moves to the new version), its figures corrected (the note follows
 * the new amount), a version deleted (the note goes back to the previous one, or is cleared). So does a
 * teammate's sync. Pure (no DOM), so the editors' behaviour is unit-tested (stepEditor.test.ts and, with
 * the engine, quotes.engine.test.ts).
 */
import { isoTh } from './format';
import { stepDay, stepOf, type DealStep, type SalesState } from './sales';
import { shown } from './sep';

/** A stage as an editor opens it. `day`: at a PAY step where money came in, the day its date starts from (sales.ts stepDay). */
export type StepAt = DealStep & { day?: string };
export const stepAt = (s: SalesState, id: string, stage: string, today: string): StepAt => ({ ...stepOf(s, id, stage), day: stepDay(s, id, stage, today) });
/** The day an editor's date starts from: that of the money that came in, else the stage's own once it has come, else today. */
export const startDay = (s: StepAt, today: string) => s.day || (s.d && s.d <= today ? s.d : today);

/** What an open editor holds: the stage as it opened (or as it last followed it), and the fields. */
export interface StepEd { init: StepAt; note: string; date: string }
/** What the fields show for a stage when nothing was typed (each editor has its own date rule). */
export type StepFields = (s: StepAt) => { note: string; date: string };

/** The stage is no longer the one the editor holds: somebody changed it, or the money there. */
export const stepMoved = (init: StepAt, live: StepAt) => init.d !== live.d || init.n !== live.n || (init.day || '') !== (live.day || '');
/** What saving asks first ('' nothing): a change by somebody else would be written over, or money that came in meanwhile would
 *  move to `date`, the day the editor writes. */
const movedWords = (init: StepAt, live: StepAt, date: string): string =>
  init.d !== live.d || init.n !== live.n ? `มีคนแก้ขั้นนี้ระหว่างที่เปิดอยู่:\n"${shown(live.n) || '(ว่าง)'}"\n\nบันทึกของคุณทับหรือไม่?`
  : live.day && live.day !== init.day && live.day !== date ? `มีเงินเข้าที่ขั้นนี้ระหว่างที่เปิดอยู่ (รับ ${isoTh(live.day)})\n\nบันทึกแล้ววันรับจะเป็น ${isoTh(date)} บันทึกหรือไม่?`
  : '';

/** The user changed the fields (against what they showed for the stage the editor holds). */
export function stepTyped(ed: StepEd, fields: StepFields) {
  const f = fields(ed.init);
  return ed.note !== f.note || ed.date !== f.date;
}

/**
 * The editor after the stage moved to `live` while it was open; the same object when nothing changes, so a React state update
 * with it is a no-op. A field nothing was typed in shows the stage as it is now (the note stays the document's, the date the
 * day the money came in), and saving writes nothing old back. What was typed stays; saving asks where that goes over a change
 * by somebody else, not over one of the editor's own (`own`: a quotation saved, swapped or deleted from it, a file attached
 * from it).
 */
export function followStep(ed: StepEd, live: StepAt, fields: StepFields, own = false): StepEd {
  if (!stepMoved(ed.init, live)) return ed;
  const was = fields(ed.init), now = fields(live), n = !own && ed.note !== was.note ? ed.init : live, d = !own && ed.date !== was.date ? ed.init : live;
  const next: StepEd = { init: { d: d.d, day: d.day, n: n.n }, note: ed.note !== was.note ? ed.note : now.note, date: ed.date !== was.date ? ed.date : now.date };
  return stepMoved(ed.init, next.init) ? next : ed;
}
/** What is saved: the editor on the stage as it is at that moment (`live`), and what is asked first ('' nothing). */
export function stepToSave(ed: StepEd, live: StepAt, fields: StepFields): StepEd & { ask: string } {
  const x = followStep(ed, live, fields);
  return { ...x, ask: movedWords(x.init, live, x.date) };
}
