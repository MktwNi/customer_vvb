/**
 * The line of an opened job (lib/jobLine.ts): what its stops are, where the job stands on it, and the words beside a
 * date, an installment and the closing. Made-up jobs only.
 */
import { describe, expect, it } from 'vitest';
import { bandOf, closeWords, dayWords, depthAt, frontOf, payWindow, payWords, stopsOf } from './jobLine';
import { dealSteps, emptySales, newDeal, payState, planOf, setMoneyHidden, type Deal, type PayLine, type SalesState } from './sales';
import { closingView } from './salesUi';

const TODAY = '2026-12-28';
/** (a date keeps its day and month together with a hard space: format.dmTh) */
const sp = (x: string) => x.replace(/\u00a0/g, ' ');
const deal = (p: Partial<Deal> = {}): Deal => newDeal({ id: 'a', client: 'บริษัท ตัวอย่าง จำกัด', year: '2569', ...p }, 'ทดสอบ', '2026-10-01T00:00:00.000Z');
const line = (p: Partial<PayLine> = {}): PayLine => ({ amt: 40000, pct: null, due: '', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, by: 'ทดสอบ', at: '2026-10-01T00:00:00.000Z', ...p }) as PayLine;
/** One job: its steps' dates and notes, its installments, the team's stages. */
function job(steps: Record<string, [string, string?]> = {}, pays: Record<string, Partial<PayLine>> = {}, p: Partial<Deal> = {}, stages?: string[]) {
  const S: SalesState = { ...emptySales(), deals: { a: deal(p) } };
  for (const [k, [d, n = '']] of Object.entries(steps)) S.steps[`a/${k}`] = { d, n };
  S.pays = Object.fromEntries(Object.entries(pays).map(([k, l]) => [`a/${k}`, line(l)]));
  if (stages) S.cfg = { ...S.cfg, stages };
  return S;
}
const stops = (S: SalesState, id = 'a') => stopsOf(dealSteps(S, S.deals[id], TODAY));
/** "CONTACT past | QUOTATION now | FOLLOW | …" */
const say = (S: SalesState, id = 'a') => stops(S, id).map((x) => x.id + (x.now ? ' now' : x.past ? ' past' : '')).join(' | ');
const WON: Record<string, [string, string?]> = { CONTACT: ['2026-10-05'], QUOTATION: ['2026-10-12'], FOLLOW: ['2026-10-26'], 'CLOSED DEAL': ['2026-11-03', 'YES'] };

describe('the stops of a job', () => {
  it('has one stop a step and the job stands at its next one', () => {
    expect(say(job())).toBe('CONTACT now | QUOTATION | FOLLOW | CLOSED DEAL | PAY');
    expect(say(job({ CONTACT: ['2026-12-15'] }))).toBe('CONTACT past | QUOTATION now | FOLLOW | CLOSED DEAL | PAY');
    expect(frontOf(stops(job()))).toBe(0);
    expect(frontOf(stops(job({ CONTACT: ['2026-12-15'] })))).toBe(1);
  });
  it('puts every installment at one stop, named by the one to work on', () => {
    const S = job(WON, { PAY1: { rcv: '2026-12-01', due: '2026-12-03' }, PAY2: { due: '2027-01-15' }, PAY3: { due: '2027-02-15' } });
    const pay = stops(S)[4];
    expect(say(S)).toBe('CONTACT past | QUOTATION past | FOLLOW past | CLOSED DEAL past | PAY now');
    expect(pay.pays!.map((v) => v.id)).toEqual(['PAY1', 'PAY2', 'PAY3']);
    expect(pay.v.id).toBe('PAY2');
    // before the win nothing is received: the first one stands for them all
    expect(stops(job({}, { PAY1: {}, PAY2: {} }))[4].v.id).toBe('PAY1');
  });
  it('is behind the job at PAY only when every installment that counts is in', () => {
    const paid = job(WON, { PAY1: { rcv: '2026-12-01' }, PAY2: { rcv: '2026-12-20' } });
    expect(say(paid)).toBe('CONTACT past | QUOTATION past | FOLLOW past | CLOSED DEAL past | PAY past');
    expect(frontOf(stops(paid))).toBe(4);
    expect(stops(paid)[4].v.id).toBe('PAY2');
    // an installment the plan no longer has holds nothing back
    const S = job({ ...WON, PAY3: ['', 'ยกเลิกงวดนี้'] }, { PAY1: { rcv: '2026-12-01' } });
    expect(stops(S)[4].pays!.map((v) => v.outside || '')).toEqual(['', 'plan']);
    expect(stops(S)[4].past).toBe(true);
  });
  it('ends at a lost result: what was left out is passed over, the payment is not reached', () => {
    const S = job({ CONTACT: ['2026-11-01'], 'CLOSED DEAL': ['2026-12-20', 'NO'] });
    expect(say(S)).toBe('CONTACT past | QUOTATION past | FOLLOW past | CLOSED DEAL past | PAY');
    expect(stops(S).map((x) => x.v.state)).toEqual(['done', 'skipped', 'skipped', 'no', 'off']);
    expect(frontOf(stops(S))).toBe(3);
  });
  it('waits at CLOSE while the result is awaited', () => {
    expect(say(job({ CONTACT: ['2026-11-01'], 'CLOSED DEAL': ['2026-12-20', 'รอผล'] }))).toBe('CONTACT past | QUOTATION past | FOLLOW past | CLOSED DEAL now | PAY');
  });
  it('stays at the result asked for when money came in before it', () => {
    const S = job({ CONTACT: ['2026-11-01'], PAY1: ['2026-12-01', 'มัดจำ'] });
    expect(say(S)).toBe('CONTACT past | QUOTATION past | FOLLOW past | CLOSED DEAL now | PAY past');
    expect(frontOf(stops(S))).toBe(3);
  });
  it("keeps a stage of the team's own in its place, after the payments too", () => {
    const st = ['CONTACT', 'สำรวจหน้างาน', 'QUOTATION', 'FOLLOW', 'CLOSED DEAL', 'PAY1', 'PAY2', 'ส่งมอบ'];
    expect(say(job({ CONTACT: ['2026-12-15'] }, {}, {}, st))).toBe('CONTACT past | สำรวจหน้างาน now | QUOTATION | FOLLOW | CLOSED DEAL | PAY | ส่งมอบ');
    const S = job({ ...WON, สำรวจหน้างาน: ['2026-10-08'] }, { PAY1: { rcv: '2026-12-01' } }, {}, st);
    expect(say(S)).toBe('CONTACT past | สำรวจหน้างาน past | QUOTATION past | FOLLOW past | CLOSED DEAL past | PAY past | ส่งมอบ now');
  });
  it("leaves the payment of a joint quotation's company to its header", () => {
    const S = job();
    S.deals.h = deal({ id: 'h', client: 'บริษัท ผู้จ่าย จำกัด' });
    S.jqt = { h: { title: 'CFP', at: '2026-10-01T00:00:00.000Z', by: 'ทดสอบ' } };
    S.jqm = { 'h/a': { share: 40000, pct: null, at: '2026-10-01T00:00:00.000Z', by: 'ทดสอบ' } };
    S.steps['h/CLOSED DEAL'] = S.steps['a/CLOSED DEAL'] = { d: '2026-11-03', n: 'YES' };
    expect(say(S)).toBe('CONTACT past | QUOTATION past | FOLLOW past | CLOSED DEAL past | PAY');
    expect(stops(S)[4].v.outside).toBe('joint');
    expect(frontOf(stops(S))).toBe(3);
  });
  it('shows the installments of a plan to an account that sees no money', () => {
    const S = job(WON, { PAY1: { rcv: '2026-12-01' }, PAY2: {} });
    setMoneyHidden(S, true);
    expect(stops(S)[4].pays!.map((v) => [v.id, v.line, v.state === 'done'])).toEqual([['PAY1', null, true], ['PAY2', null, false]]);
  });
});

describe("what a phone's card shows under the line", () => {
  const look = (S: SalesState, pick = '', editing = '') => {
    const xs = stops(S), v = editing ? dealSteps(S, S.deals.a, TODAY).steps.find((x) => x.id === editing) : undefined;
    const b = bandOf(xs, pick, v && xs.flatMap((x) => x.pays || [x.v]).find((x) => x.id === v.id));
    return b.at.id + (b.before ? ' after ' + b.before.id : '');
  };
  it('is the next step, with the step done before it', () => {
    expect(look(job())).toBe('CONTACT');
    expect(look(job({ CONTACT: ['2026-12-15'] }))).toBe('QUOTATION after CONTACT');
  });
  it('passes over a step that was left out', () => {
    expect(look(job({ CONTACT: ['2026-11-01'], 'CLOSED DEAL': ['2026-12-20', 'รอผล'] }))).toBe('CLOSED DEAL after CONTACT');
    expect(look(job({ 'CLOSED DEAL': ['2026-12-20', 'รอผล'] }))).toBe('CLOSED DEAL');
  });
  it('is the last step of a job with none to come', () => {
    expect(look(job({ CONTACT: ['2026-11-01'], FOLLOW: ['2026-11-20'], 'CLOSED DEAL': ['2026-12-20', 'NO'] }))).toBe('CLOSED DEAL after FOLLOW');
    expect(look(job(WON, { PAY1: { rcv: '2026-12-01' } }))).toBe('PAY');
  });
  it('leaves the payment to itself: its installments fill the band', () => {
    expect(look(job(WON, { PAY1: {}, PAY2: {} }))).toBe('PAY');
  });
  it('is the stop picked, by itself; picking the next one is the start again', () => {
    const S = job({ CONTACT: ['2026-12-15'] });
    expect(look(S, 'CONTACT')).toBe('CONTACT');
    expect(look(S, 'PAY')).toBe('PAY');
    expect(look(S, 'QUOTATION')).toBe('QUOTATION after CONTACT');
    // (a stop the job no longer has)
    expect(look(S, 'ส่งมอบ')).toBe('QUOTATION after CONTACT');
  });
  it('is the step being typed in, whatever was picked', () => {
    const S = job(WON, { PAY1: {}, PAY2: {} });
    expect(look(S, 'CONTACT', 'QUOTATION')).toBe('QUOTATION');
    expect(look(S, 'CONTACT', 'PAY2')).toBe('PAY');
  });
});

describe('how deep the line is', () => {
  it('goes from pale at the first stop to deep where the job stands', () => {
    expect([0, 1, 2, 3, 4].map((i) => depthAt(i, 4))).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(depthAt(5, 4)).toBe(1); // money in before the result: as deep as it gets
    expect(depthAt(0, 0)).toBe(1); // the first stop is where it stands
    expect(depthAt(0, -1)).toBe(1);
  });
});

describe('a date beside a step', () => {
  it('leaves the year out while it cannot be mistaken', () => {
    expect(sp(dayWords('2026-12-15', TODAY))).toBe('15 ธ.ค.');
    expect(sp(dayWords('2027-02-15', TODAY))).toBe('15 ก.พ.');
    expect(sp(dayWords('2026-01-20', TODAY))).toBe('20 ม.ค. 2569');
    expect(sp(dayWords('2028-01-05', TODAY))).toBe('5 ม.ค. 2571');
    expect(dayWords('', TODAY)).toBe('');
  });
});

describe('an installment in words', () => {
  const at = (l: Partial<PayLine>, won = true, next = true) => {
    const S = job(won ? WON : {}, { PAY1: l });
    return payWords(planOf(S, S.deals.a, TODAY)!.lines[0], TODAY, next);
  };
  const say = (xs: ReturnType<typeof at>) => sp(xs.map((x) => (x.tone ? `${x.text} (${x.tone})` : x.text)).join(' | '));
  it('says when it came in', () => {
    expect(say(at({ rcv: '2026-12-01', due: '2026-12-03' }))).toBe('รับ 1 ธ.ค.');
    expect(say(at({ rcv: '2026-12-01', got: 45500 }))).toBe('รับ 1 ธ.ค. | เกินแผน 5,500 (warn)');
    expect(say(at({ rcv: '2026-12-01', got: 38800, full: true }))).toBe('รับ 1 ธ.ค. | ถือว่ารับครบ');
  });
  it('paid on two days: both; on more, how many times and the last', () => {
    const S = job(WON, { PAY1: { rcv: '2026-12-01', got: 10000, add: true } });
    const doc = (id: string, amount: number, docDate: string) => { S.docs['a/' + id] = { id, deal: 'a', kind: 'receipt', name: id, mime: 'application/pdf', size: 1, fileId: '', docNo: id, docDate, amount, target: 'actual', detected: null, basis: 'total', stage: 'PAY1', at: `${docDate}T03:00:00.000Z`, by: 'x' }; };
    const words = () => say(payWords(planOf(S, S.deals.a, TODAY)!.lines[0], TODAY, true));
    doc('r1', 30000, '2026-12-15');
    expect(words()).toBe('รับ 1 ธ.ค. และ 15 ธ.ค.');
    // (a day of long ago says its year)
    S.docs['a/r1'].docDate = '2025-12-15';
    expect(words()).toBe('รับ 15 ธ.ค. 2568 และ 1 ธ.ค.');
    S.docs['a/r1'].docDate = '2026-12-15';
    doc('r2', 500, '2026-12-20');
    expect(words()).toBe('รับ 3 ครั้ง ล่าสุด 20 ธ.ค. | เกินแผน 500 (warn)');
  });
  it('says what is still owed on a part-paid one', () => {
    expect(say(at({ rcv: '2026-12-01', got: 10000, due: '2027-01-15' }))).toBe('จาก 40,000 | ครบ 15 ม.ค. | อีก 18 วัน');
    expect(say(at({ rcv: '2026-12-01', got: 10000, due: '2026-12-20' }))).toBe('จาก 40,000 | ครบ 20 ธ.ค. | เลยมา 8 วัน (bad)');
  });
  it('says when it is due, and how far off the next one is', () => {
    expect(say(at({ due: '2027-01-15' }))).toBe('ครบ 15 ม.ค. | อีก 18 วัน');
    expect(say(at({ due: '2027-02-15' }, true, false))).toBe('ครบ 15 ก.พ.');
    expect(say(at({ due: TODAY }))).toBe('ครบ 28 ธ.ค. | วันนี้ (warn)');
    expect(say(at({ due: '2026-12-31' }, true, false))).toBe('ครบ 31 ธ.ค. | อีก 3 วัน (warn)');
    expect(say(at({ due: '2026-12-23' }, true, false))).toBe('ครบ 23 ธ.ค. | เลยมา 5 วัน (bad)');
    expect(say(at({}))).toBe('ยังไม่กำหนดวัน');
    // 30 days after the win of 3 Nov is a day of its own
    expect(say(at({ rel: 90 }))).toBe('ครบ 1 ก.พ. | อีก 35 วัน');
  });
  it('is a plan before the win: its day, or how long after the win', () => {
    expect(say(at({ due: '2027-01-15' }, false))).toBe('ครบ 15 ม.ค.');
    expect(say(at({ rel: 30 }, false))).toBe('30 วันหลังได้งาน');
    expect(say(at({}, false))).toBe('ยังไม่กำหนดวัน');
  });
});

describe('a long plan', () => {
  const n = (k: number) => Array.from({ length: k }, (_, i) => i + 1);
  it('shows five installments round the next one', () => {
    expect(payWindow(n(5), 2)).toEqual([1, 2, 3, 4, 5]);
    expect(payWindow(n(12), 0)).toEqual([1, 2, 3, 4, 5]);
    expect(payWindow(n(12), 1)).toEqual([1, 2, 3, 4, 5]);
    expect(payWindow(n(12), 6)).toEqual([6, 7, 8, 9, 10]);
    expect(payWindow(n(12), 11)).toEqual([8, 9, 10, 11, 12]);
  });
});

describe('what the closing says', () => {
  const at = (S: SalesState, ro = false) => {
    const d = S.deals.a, t = dealSteps(S, d, TODAY);
    return closeWords(closingView(S, d, TODAY, ro, t), payState(S, d, TODAY, t), ro).join(' | ');
  };
  it('says when the job can be closed', () => {
    expect(at(job())).toBe('ปิดงานได้เมื่อผลเป็น NO หรือรับเงินครบ');
    expect(at(job(WON))).toBe('ยังไม่ได้รับเงิน | ปิดงานได้เมื่อรับครบ');
    expect(at(job(WON, { PAY1: { rcv: '2026-12-01' }, PAY2: {}, PAY3: {} }))).toBe('รับแล้ว 1 จาก 3 งวด | ปิดงานได้เมื่อรับครบ');
    expect(at(job(WON, { PAY1: {} }))).toBe('ยังไม่ได้รับเงิน | ปิดงานได้เมื่อรับครบ');
    expect(at(job(WON, { PAY1: { rcv: '2026-12-01', got: 100 } }))).toBe('รับแล้วบางส่วน | ปิดงานได้เมื่อรับครบ');
  });
  it('says why it is ready', () => {
    expect(at(job({ 'CLOSED DEAL': ['2026-12-20', 'NO'] }))).toBe('ผลเป็น NO');
    expect(at(job(WON, { PAY1: { rcv: '2026-12-01' } }))).toBe('รับเงินครบแล้ว');
  });
  it('says what is owed of a payment without a plan', () => {
    const S = job({ ...WON, PAY1: ['2026-12-01', 'โอนแล้ว'] }, {}, { forecast: 100000, actual: 40000 });
    expect(at(S)).toBe('ค้างรับ 60,000 บาท | ปิดงานได้เมื่อรับครบ');
  });
  it('tells an account that only reads where the job stands, not what to press', () => {
    expect(at(job(), true)).toBe('ยังไม่มีผลการขาย');
    expect(at(job(WON), true)).toBe('ยังไม่ได้รับเงิน');
    expect(at(job(WON, { PAY1: { rcv: '2026-12-01' }, PAY2: {} }), true)).toBe('รับแล้ว 1 จาก 2 งวด');
    expect(at(job({ 'CLOSED DEAL': ['2026-12-20', 'NO'] }), true)).toBe('ผลเป็น NO | พร้อมปิดงาน');
  });
  it("closes a joint quotation's company with the whole quotation", () => {
    const S = job();
    S.deals.h = deal({ id: 'h', client: 'บริษัท ผู้จ่าย จำกัด' });
    S.jqt = { h: { title: 'CFP', at: '2026-10-01T00:00:00.000Z', by: 'ทดสอบ' } };
    S.jqm = { 'h/a': { share: 40000, pct: null, at: '2026-10-01T00:00:00.000Z', by: 'ทดสอบ' } };
    S.steps['h/CLOSED DEAL'] = S.steps['a/CLOSED DEAL'] = { d: '2026-11-03', n: 'YES' };
    S.pays = { 'h/PAY1': line({ rcv: '2026-12-01' }), 'h/PAY2': line() };
    expect(at(S)).toBe('ผู้จ่ายชำระ 1 จาก 2 งวด | ปิดได้เมื่อผู้จ่ายชำระครบ');
    S.pays['h/PAY2'] = line({ rcv: '2026-12-20' });
    expect(at(S)).toBe('ผู้จ่ายชำระครบแล้ว');
  });
});
