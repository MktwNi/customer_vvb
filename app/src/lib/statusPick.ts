/**
 * Picking a customer's status (components/StatusPick.tsx shows it, engine.setCustStatus writes it): what a pick writes,
 * worked out before anything is written so that the picker can say it first; the days it offers for Waiting; and what the
 * pick does to Forecast รวม. Pure (no engine, no DOM).
 */
import { addMonths, nextWork } from './format';
import { CONTACT_STEP } from './steps';
import { STATUS_KEY, ST_APART, ST_WORD, markRec, sameStep, type CustSt, type StUndo } from './custStatus';
import { waitDay } from './salesUi';
import { DEAL_STAGE, QUOTE_STAGE, custStatus, dealResult, jointOf, stepOf, type Deal, type DealStep, type SalesState } from './sales';

/** One step record a pick changes: as it was, as it will be (null: none). */
export type StRec = StUndo['rec'][number];

/** Has a company of this joint quotation said YES by itself. Its own word stands while nothing is said of the whole
 *  (custStatus), so what is said of the whole then has to be written down. False for any other job. */
export const companySaidYes = (s: SalesState, d: Deal) => !!s.jqt?.[d.id] && !!jointOf(s, d)?.members.some((x) => dealResult(s, x.deal) === 'YES');

/**
 * The step records a pick changes, so that the steps and the status never disagree:
 * - กำลังพูดคุย: a contact today when nothing was recorded; over a quotation, the mark "back to talking";
 * - เสนอราคาแล้ว: the QUOTATION step dated today, unless one was sent already;
 * - Waiting: the mark, with the day to contact again (`day`, '' none yet) and what it waits for (`why`);
 * - ได้งาน / ไม่ได้งาน: the result at CLOSE, dated today.
 * The first three take back a YES / NO; a free note at CLOSE stays. The same status again changes nothing, but for a
 * Waiting customer's day and reason. `d` is the row whose status it is (a joint quotation's payer: payerDeal): the pick
 * is of every company in it, so where one had said YES by itself (`yes`) กำลังพูดคุย and เสนอราคาแล้ว are marked too.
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

/** What a pick writes besides the status itself, in words, said before it is saved ('' nothing). */
export function pickSays(rec: readonly StRec[]): string {
  const at = (k: string) => rec.find((r) => r.k === k), res = at(DEAL_STAGE);
  return [
    res && (res.now ? `จะบันทึกผลการขายเป็น ${res.now.n} วันนี้` : `จะเอาผลการขาย ${(res.was?.n || '').trim().toUpperCase()} ที่บันทึกไว้ออก`),
    at(CONTACT_STEP) && 'จะบันทึกว่าติดต่อวันนี้',
    at(QUOTE_STAGE) && 'จะบันทึกว่าส่งใบเสนอราคาวันนี้',
  ].filter(Boolean).join(' | ');
}

/** What a pick does to the job's Forecast (read after its amount: "81,868 บาท จะแยกไปอยู่กับ Waiting …"). */
export function moveSays(from: CustSt, to: CustSt): string {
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
