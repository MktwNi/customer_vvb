/**
 * Picking a customer's status (components/StatusPick.tsx shows it, engine.setCustStatus writes it): what a pick writes,
 * worked out before anything is written so that the picker can say it first; the days it offers for Waiting; and what the
 * pick does to Forecast รวม. Pure (no engine, no DOM).
 */
import { addMonths, fmtN, nextWork } from './format';
import { CONTACT_STEP } from './steps';
import { STATUS_KEY, ST_APART, ST_WORD, markRec, sameStep, type CustSt, type StUndo, type WaitUndo } from './custStatus';
import { waitDay } from './salesUi';
import { DEAL_STAGE, QUOTE_STAGE, custStatus, dealResult, jointOf, stepOf, waitOf, type Deal, type DealStep, type SalesState } from './sales';
import { nextErr, recontactErr, recontactOf } from './recontact';

/** One step record a pick changes: as it was, as it will be (null: none). */
export type StRec = StUndo['rec'][number];

/** Has a company of this joint quotation said YES by itself. Its own word stands while nothing is said of the whole
 *  (custStatus), so what is said of the whole then has to be written down. False for any other job. */
export const companySaidYes = (s: SalesState, d: Deal) => !!s.jqt?.[d.id] && !!jointOf(s, d)?.members.some((x) => dealResult(s, x.deal) === 'YES');

/**
 * The step records a pick changes, so that the steps and the status never disagree:
 * - กำลังคุย: a contact today when nothing was recorded; over a quotation, the mark "back to talking";
 * - เสนอราคา: the QUOTATION step dated today, unless one was sent already;
 * - Waiting: the mark, with the day to contact again (`day`, '' none yet) and what it waits for (`why`);
 * - ได้งาน / ไม่ได้งาน: the result at CLOSE, dated today.
 * The first three take back a YES / NO; a free note at CLOSE stays. The same status again changes nothing, but for a
 * Waiting customer's day and reason. `d` is the row whose status it is (a joint quotation's payer: payerDeal): the pick
 * is of every company in it, so where one had said YES by itself (`yes`) กำลังคุย and เสนอราคา are marked too.
 */
export function pickWrites(s: SalesState, d: Deal, to: CustSt, today: string, o: { day?: string; why?: string } = {}): { from: CustSt; rec: StRec[] } {
  const id = d.id, from = custStatus(s, d, today), next = new Map<string, DealStep | null>();
  if (from === to && to !== 'wait') return { from, rec: [] };
  if (to === 'won' || to === 'lost') next.set(DEAL_STAGE, { d: today, n: to === 'won' ? 'YES' : 'NO' });
  else {
    if (['YES', 'NO'].includes(dealResult(s, d))) next.set(DEAL_STAGE, null);
    next.set(STATUS_KEY, to === 'wait' ? markRec({ st: 'wait', day: o.day || '', why: o.why || '' }) : null);
    if (to !== 'wait') {
      // what the steps say by themselves once the result and the mark are gone
      const steps = { ...s.steps };
      next.forEach((_, k) => delete steps[`${id}/${k}`]);
      const bare = custStatus({ ...s, steps }, d, today);
      if (to === 'talk' && bare === 'new') next.set(CONTACT_STEP, { d: today, n: '' });
      if (to === 'quoted' && bare !== 'quoted') next.set(QUOTE_STAGE, { d: today, n: stepOf(s, id, QUOTE_STAGE).n });
      if (companySaidYes(s, d) || (to === 'talk' && bare === 'quoted')) next.set(STATUS_KEY, markRec({ st: to === 'talk' ? 'talk' : 'quoted', day: today, why: '' }));
    }
  }
  const at = (k: string) => {
    const x = s.steps[`${id}/${k}`];
    return x ? { d: x.d, n: x.n } : null;
  };
  return { from, rec: [...next].map(([k, now]) => ({ k, was: at(k), now })).filter((r) => !sameStep(r.was, r.now)) };
}

/** The state as a pick will leave it (accounting's question before a change to money it has checked: PayChk askPay). */
export function afterPick(s: SalesState, id: string, rec: readonly StRec[]): SalesState {
  const steps = { ...s.steps };
  rec.forEach((r) => {
    if (r.now) steps[`${id}/${r.k}`] = r.now;
    else delete steps[`${id}/${r.k}`];
  });
  return { ...s, steps };
}

/**
 * The day and the reason typed for Waiting, before they are saved: `day` the day it will hold, `lack` what has to be chosen
 * first ('' nothing). Waiting without a day would never come back to anyone, so a customer new to it needs one, today or
 * later. One who waits already may have what they wait for changed alone: the day they have stays, past or not. `met`: they
 * were contacted just now, so a next day it is, after today.
 */
export function waitAsked(s: SalesState, d: Deal, typed: { day: string; why: string }, today: string, met = false): { day: string; lack: string } {
  const w = waitOf(s, d, today), day = typed.day;
  if (met) return { day, lack: day ? nextErr(day, today) : WHEN_FIRST };
  if (day) return { day, lack: day === w?.day ? '' : recontactErr(day, today) };
  return w && typed.why.trim() !== w.why ? { day: w.day, lack: '' } : { day, lack: WHEN_FIRST };
}
const WHEN_FIRST = 'เลือกก่อนว่าจะติดต่อใหม่เมื่อไร';

/** What a question about a customer is asked on the strength of: their status, or that their job is closed or gone; the day
 *  they are to be contacted (a closed job's: to be reminded on), and what for. */
export interface Standing { st: CustSt | 'closed' | 'gone'; day: string; why: string }
export function standingOf(s: SalesState, id: string, today: string): Standing {
  const d = s.deals[id];
  if (!d) return { st: 'gone', day: '', why: '' };
  if (d.jobStatus === 'closed') return { st: 'closed', day: recontactOf(s, d), why: '' };
  const w = waitOf(s, d, today);
  return { st: custStatus(s, d, today), day: w?.day || '', why: w?.why || '' };
}
/** Can the question still be answered: not once the job has been closed, opened again or taken away. */
export const stillAsked = (was: Standing, now: Standing) => now.st !== 'gone' && (was.st === 'closed') === (now.st === 'closed');
/** What somebody has made of a customer while a question about them was open ('' nothing): saving would go over it, or cannot
 *  be done any more (stillAsked). */
export function movedSays(was: Standing, now: Standing, today: string): string {
  const day = now.day && waitDay(now.day, today), why = now.why;
  if (!stillAsked(was, now)) return `เพิ่งมีคน${now.st === 'gone' ? 'ลบงานนี้' : now.st === 'closed' ? 'ปิดงานนี้' : 'เปิดงานนี้อีกครั้ง'} จึงบันทึกไม่ได้`;
  if (now.st !== was.st) return ['เพิ่งมีคนเปลี่ยนเป็น ' + ST_WORD[now.st as CustSt], day && 'ติดต่อใหม่ ' + day, why].filter(Boolean).join(' | ');
  const when = now.st === 'closed' ? 'วันเตือนต่องาน' : 'วันติดต่อใหม่';
  if (now.day !== was.day) return [`เพิ่งมีคน${day ? `แก้${when}เป็น ${day}` : `เอา${when}ออก`}`, why !== was.why && why].filter(Boolean).join(' | ');
  return why !== was.why ? `เพิ่งมีคนแก้เรื่องที่รอเป็น “${why}”` : '';
}

/** What a pick writes besides the status itself, in words, said before it is saved ('' nothing). */
export function pickSays(rec: readonly StRec[]): string {
  const at = (k: string) => rec.find((r) => r.k === k), res = at(DEAL_STAGE);
  // (a note typed at CLOSE that is not a result: the result takes its place)
  const note = (res?.was?.n || '').replace(/\s+/g, ' ').trim(), over = note && !['YES', 'NO'].includes(note.toUpperCase()) ? ` แทนข้อความเดิม “${note}”` : '';
  return [
    res && (res.now ? `จะบันทึกผลการขายเป็น ${res.now.n} วันนี้${over}` : `จะเอาผลการขาย ${note.toUpperCase()} ที่บันทึกไว้ออก`),
    at(CONTACT_STEP) && 'จะบันทึกว่าติดต่อวันนี้',
    at(QUOTE_STAGE) && 'จะบันทึกว่าส่งใบเสนอราคาวันนี้',
  ].filter(Boolean).join(' | ');
}

/** What a pick does to the job's Forecast (read after its amount: "81,868 บาท จะแยกไปอยู่กับ Waiting …"). A joint
 *  quotation's is its companies' (jointParts): once all of them have withdrawn it is with those, whatever is picked. */
export function moveSays(s: SalesState, d: Deal, from: CustSt, to: CustSt): string {
  const co = s.jqt?.[d.id] ? jointOf(s, d)?.members || [] : [];
  if (co.length && co.every((x) => dealResult(s, x.deal) === 'NO')) return `ยังอยู่กับ ${ST_WORD.lost} เพราะทุกบริษัทถอนตัวแล้ว`;
  if (ST_APART.includes(to)) return `${from === to ? 'อยู่กับ' : 'จะแยกไปอยู่กับ'} ${ST_WORD[to]} ไม่นับใน Forecast รวม`;
  return ST_APART.includes(from) ? 'จะกลับมานับใน Forecast รวม' : 'ยังนับใน Forecast รวม';
}

/** What is said once a pick is saved. Of a customer who was Waiting already (`was`: its day and what it waited for), what
 *  of the two changed. */
export function savedSays(name: string, from: CustSt, to: CustSt, was: { day: string; why: string } | null, now: { day: string; why: string }, today: string): string {
  const day = to === 'wait' && now.day ? waitDay(now.day, today) : '';
  if (from !== to) return [`${name} เปลี่ยนเป็น ${ST_WORD[to]}`, day && 'ติดต่อใหม่ ' + day].filter(Boolean).join(' | ');
  const newDay = was?.day !== now.day, newWhy = (was?.why || '').trim() !== now.why.trim();
  const what = [newDay && `วันติดต่อใหม่ ${day} `, newWhy && 'เรื่องที่รอ'].filter(Boolean).join('และ');
  return `บันทึก${what}แล้ว | ${name}`;
}

/** What the tab Waiting says once a contact made today is saved with what comes after it. `year`: the job's, when it goes
 *  back to the table of another year than the one shown. */
export const contactSays = (name: string, to: CustSt, day: string, today: string, year = '') =>
  [`ติดต่อ ${name} แล้ว`, to === 'wait' ? 'ติดต่อใหม่ ' + waitDay(day, today) : 'เปลี่ยนเป็น ' + ST_WORD[to], year && 'อยู่ในตารางปี ' + year].filter(Boolean).join(' | ');
/** The same of a closed job kept to be asked again (`day` '': no more), `met`: contacted just now. */
export function remindSays(name: string, day: string, today: string, met: boolean): string {
  if (met) return `ติดต่อ ${name} แล้ว | ${day ? 'เตือนอีกครั้ง ' + waitDay(day, today) : 'ไม่ต้องเตือนต่องานแล้ว'}`;
  return day ? `จะเตือนต่องาน ${name} วันที่ ${waitDay(day, today)}` : `ไม่เตือนต่องาน ${name} แล้ว`;
}
/** What is said once it is taken back (engine undoWait): `n` of them went back as they were; `noted`: the contact saved with
 *  it stays, as the account may not delete one. */
export function undoneSays(u: WaitUndo, n: number, name: string, noted = false): string {
  const rest = u.st.length + u.kept.length, all = Math.max(1, rest);
  if (!n) return noted && !rest ? 'เลิกทำไม่ได้ เพราะบัญชีนี้ลบบันทึกการติดต่อไม่ได้' : 'มีการแก้หลังจากนั้นแล้ว จึงไม่ได้ย้อนกลับ';
  if (n < all) return `เลิกทำแล้ว ${fmtN(n)} ราย | อีก ${fmtN(all - n)} รายมีการแก้หลังจากนั้น จึงไม่ได้ย้อนกลับ`;
  return `เลิกทำแล้ว | ${all > 1 ? 'ทุกราย' : name + ' '}กลับเป็นแบบเดิม${noted ? ' | บันทึกการติดต่อยังอยู่ เพราะบัญชีนี้ลบบันทึกไม่ได้' : ''}`;
}

/** Days offered for "จะติดต่อใหม่เมื่อไร", each on a working day; ต้นปีหน้า is the first one after New Year. A day two of
 *  them share is offered once. */
export function waitChips(today: string): { label: string; day: string }[] {
  const all = [
    { label: 'อีก 1 เดือน', day: nextWork(addMonths(today, 1)) },
    { label: 'อีก 3 เดือน', day: nextWork(addMonths(today, 3)) },
    { label: 'ต้นปีหน้า', day: nextWork(`${+today.slice(0, 4) + 1}-01-02`) },
  ];
  return all.filter((x, i) => all.findIndex((y) => y.day === x.day) === i);
}
