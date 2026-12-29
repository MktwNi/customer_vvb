import { describe, expect, it } from 'vitest';
import { emptySales, newDeal, type DealDoc, type PayLine, type SalesState } from './sales';
import { followStep, stepToSave, startDay, stepAt, stepMoved, stepTyped, type StepAt, type StepEd, type StepFields } from './stepEditor';

const TODAY = '2026-10-12';
// the phone card's and the table row's rule: the stage's note, its date (today when it has none, or a later one)
const fields: StepFields = (s) => ({ note: s.n, date: s.d && s.d <= TODAY ? s.d : TODAY });
const open = (d: string, n: string): StepEd => ({ init: { d, n }, ...fields({ d, n }) });
const V2 = { d: '2026-10-05', n: 'ใบเสนอราคา QT-A | 90,000 บาท' };
const EDITED = { d: '2026-10-05', n: 'ใบเสนอราคา QT-A | 88,000 บาท' };

describe('an open stage editor when the stage changes', () => {
  it('nothing typed: follows the stage, so saving neither asks nor writes the old note back', () => {
    const ed = open(V2.d, V2.n);
    expect(stepTyped(ed, fields)).toBe(false);
    // the quotation's amount corrected in the same editor: the QUOTATION note now names 88,000
    const next = followStep(ed, EDITED, fields);
    expect(next).toEqual({ init: EDITED, note: EDITED.n, date: EDITED.d });
    expect(stepMoved(next.init, EDITED)).toBe(false);
    // by a teammate too: nothing of the user's to keep
    expect(followStep(ed, EDITED, fields, false).note).toBe(EDITED.n);
  });

  it('a version deleted and no other left: the note and the date the document wrote go, the date field is today again', () => {
    const next = followStep(open(V2.d, V2.n), { d: '', n: '' }, fields, true);
    expect(next).toEqual({ init: { d: '', n: '' }, note: '', date: TODAY });
  });

  it('typed in, the editor\'s own action: what was typed stays and saving does not ask', () => {
    const ed = { ...open(V2.d, V2.n), note: 'ส่งอีเมลให้คุณสมชายแล้ว' };
    const next = followStep(ed, EDITED, fields, true);
    expect(next).toEqual({ init: EDITED, note: 'ส่งอีเมลให้คุณสมชายแล้ว', date: V2.d });
    expect(stepMoved(next.init, EDITED)).toBe(false);
    // a changed date is typed in as well
    const dated = { ...open(V2.d, V2.n), date: '2026-10-07' };
    expect(followStep(dated, EDITED, fields, true)).toEqual({ init: EDITED, note: EDITED.n, date: '2026-10-07' });
  });

  it('typed in, someone else changed it: what was typed stays and saving asks', () => {
    const ed = { ...open(V2.d, V2.n), note: 'ส่งอีเมลแล้ว' };
    const next = followStep(ed, EDITED, fields);
    expect(next).toBe(ed);
    expect(stepMoved(next.init, EDITED)).toBe(true);
    expect(stepToSave(ed, EDITED, fields)).toEqual({ ...ed, ask: 'มีคนแก้ขั้นนี้ระหว่างที่เปิดอยู่:\n"ใบเสนอราคา QT-A | 88,000 บาท"\n\nบันทึกของคุณทับหรือไม่?' });
  });

  it('a field left alone is the stage’s as it is now, and only what is typed over somebody’s change is asked about (GPT P6-03)', () => {
    const live = { d: '2026-10-09', n: V2.n }, ed = { ...open(V2.d, V2.n), note: 'ส่งอีเมลแล้ว' };
    // they moved its date, a note was typed here: both stay
    const next = followStep(ed, live, fields);
    expect([next.note, next.date, stepMoved(next.init, live)]).toEqual(['ส่งอีเมลแล้ว', '2026-10-09', false]);
    // their note, a date picked here: the same
    const dated = followStep({ ...open(V2.d, V2.n), date: '2026-10-07' }, EDITED, fields);
    expect([dated.note, dated.date, stepMoved(dated.init, EDITED)]).toEqual([EDITED.n, '2026-10-07', false]);
    // both changed the note: asked, however often it follows, the date still theirs
    const both = followStep(followStep(ed, EDITED, fields), { ...EDITED, d: '2026-10-11' }, fields);
    expect([both.note, both.date, stepMoved(both.init, { ...EDITED, d: '2026-10-11' })]).toEqual(['ส่งอีเมลแล้ว', '2026-10-11', true]);
  });

  it('nothing changed: the same object (a React state update with it does nothing)', () => {
    const ed = open(V2.d, V2.n);
    expect(followStep(ed, { ...V2 }, fields, true)).toBe(ed);
    // only the date moved (a planned date became the document's): followed as well
    expect(followStep(ed, { d: '2026-10-08', n: V2.n }, fields)).toEqual({ init: { d: '2026-10-08', n: V2.n }, note: V2.n, date: '2026-10-08' });
  });

  it('a draft brought back with the editor counts as typed', () => {
    const ed = { ...open(V2.d, V2.n), note: 'ร่างที่ค้างไว้' };
    expect(stepTyped(ed, fields)).toBe(true);
    expect(followStep(ed, EDITED, fields)).toBe(ed);
  });

  it('each editor keeps its own field rule: the panel\'s planned stage shows today, not the planned date', () => {
    const planned: StepFields = (s) => ({ note: s.n, date: TODAY });
    // an appointment that has passed: the panel's card opens on today, the row's editor on that day
    const ed: StepEd = { init: { d: '2026-10-08', n: 'นัดส่งใบเสนอราคา' }, note: 'นัดส่งใบเสนอราคา', date: TODAY };
    expect(stepTyped(ed, planned)).toBe(false);
    expect(stepTyped(ed, fields)).toBe(true);
    expect(followStep(ed, { d: '2026-10-09', n: 'ใบเสนอราคา QT-A | 90,000 บาท' }, planned)).toEqual({ init: { d: '2026-10-09', n: 'ใบเสนอราคา QT-A | 90,000 บาท' }, note: 'ใบเสนอราคา QT-A | 90,000 บาท', date: TODAY });
  });
});

describe('at a PAY step where money came in', () => {
  const rule: StepFields = (s) => ({ note: s.n, date: startDay(s, TODAY) });
  /** A won job with PAY1 of 100,000, and the receipts attached there: [day, amount]. */
  const job = (step: [string, string] | null, ...docs: [string, number][]): SalesState => {
    const s = emptySales();
    s.deals.x = newDeal({ id: 'x', client: 'บริษัท ทดสอบ จำกัด', year: '2569' }, 'หมิว', '2026-08-01T03:00:00.000Z');
    s.steps['x/CLOSED DEAL'] = { d: '2026-08-20', n: 'YES' };
    s.pays['x/PAY1'] = { amt: 100000, pct: null, due: '2026-09-30', rel: null, how: 'transfer', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: '2026-08-21T03:00:00.000Z', by: 'หมิว' } as PayLine;
    if (step) s.steps['x/PAY1'] = { d: step[0], n: step[1] };
    docs.forEach(([docDate, amount], i) => (s.docs[`x/r${i}`] = { id: 'r' + i, deal: 'x', kind: 'receipt', name: 'r.pdf', mime: '', size: 1, fileId: '', docNo: '', docDate, amount, target: 'actual', detected: null, basis: 'total', stage: 'PAY1', at: `${docDate}T0${i}:00:00.000Z`, by: 'ปลา' } as DealDoc));
    return s;
  };
  const at = (s: SalesState) => stepAt(s, 'x', 'PAY1', TODAY);
  it('the date starts from the day received, not from today: the step’s own, else a payment’s', () => {
    expect(startDay(at(job(['2026-09-28', 'ใบเสร็จ'], ['2026-09-27', 40000])), TODAY)).toBe('2026-09-28');
    expect(startDay(at(job(null, ['2026-09-27', 40000])), TODAY)).toBe('2026-09-27');
    expect(startDay(at(job(['2026-10-31', 'นัดรับเช็ค'], ['2026-09-27', 40000])), TODAY)).toBe('2026-09-27'); // booked ahead
  });
  it('nothing received: as at any step, its own day once it has come, else today', () => {
    expect(startDay(at(job(['2026-09-28', 'โทรตาม'])), TODAY)).toBe('2026-09-28');
    expect(startDay(at(job(null)), TODAY)).toBe(TODAY);
    expect(startDay(at(job(['2026-10-31', 'นัดรับเช็ค'])), TODAY)).toBe(TODAY);
  });
  it('a teammate attaches the receipt while the editor is open and untouched: it follows, without asking', () => {
    const before = at(job(null)), ed: StepEd = { init: before, ...rule(before) };
    const live = at(job(['2026-09-27', 'ใบเสร็จ 40,000 บาท'], ['2026-09-27', 40000]));
    expect(stepTyped(ed, rule)).toBe(false);
    expect(followStep(ed, live, rule)).toEqual({ init: live, note: 'ใบเสร็จ 40,000 บาท', date: '2026-09-27' });
  });
  it('a note typed meanwhile takes the day of that receipt: saving it moves no money to today (GPT P6-03, P2-18)', () => {
    const before = at(job(null)), ed: StepEd = { init: before, ...rule(before), note: 'ลูกค้าโอนแล้ว' };
    // attached from the editor itself, or by a teammate; by an account that may not write in the step, it stays empty
    const by = (step: [string, string] | null, own: boolean) => {
      const live = at(job(step, ['2026-09-27', 40000])), x = followStep(ed, live, rule, own);
      return [x.note, x.date, stepMoved(x.init, live)];
    };
    expect(by(['2026-09-27', 'ใบเสร็จ 40,000 บาท'], true)).toEqual(['ลูกค้าโอนแล้ว', '2026-09-27', false]);
    expect(by(null, true)).toEqual(['ลูกค้าโอนแล้ว', '2026-09-27', false]);
    expect(by(null, false)).toEqual(['ลูกค้าโอนแล้ว', '2026-09-27', false]);
  });
  it('a day picked while money came in there: saving would move that money, so it asks (GPT P2-18)', () => {
    const before = at(job(null)), live = at(job(null, ['2026-09-27', 40000])), ed: StepEd = { init: before, note: 'โทรตาม', date: '2026-10-10' };
    const x = followStep(ed, live, rule);
    expect([x.note, x.date, stepMoved(x.init, live)]).toEqual(['โทรตาม', '2026-10-10', true]);
    expect(stepToSave(ed, live, rule).ask).toBe('มีเงินเข้าที่ขั้นนี้ระหว่างที่เปิดอยู่ (รับ 27 ก.ย. 2569)\n\nบันทึกแล้ววันรับจะเป็น 10 ต.ค. 2569 บันทึกหรือไม่?');
    // nothing to ask: the same day picked, that money cancelled, or a day picked for money that was there all along
    const ask = (init: StepAt, now: StepAt, date: string) => stepToSave({ init, note: 'โทรตาม', date }, now, rule).ask;
    expect([ask(before, live, '2026-09-27'), ask(live, before, '2026-10-10'), ask(live, live, '2026-10-10')]).toEqual(['', '', '']);
  });
});
