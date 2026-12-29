/**
 * The payments of an installment as the plan card lists them (lib/planPays.ts, components/PlanPays.tsx), and the form that
 * records one more amount by hand or puts one right: what it starts from, and what the whole installment is once it is saved.
 */
import { describe, expect, it } from 'vitest';
import { dealChecks } from './payCheck';
import { asShown, fixOpen, formAt, formOf, isListed, lastOpen, planPays, recvAfter, recvForm, recvNow, recvWord, sameRecv, type RecvTyped } from './planPays';
import { dealMoney, emptySales, newDeal, planOf, type DealDoc, type HandPart, type PayLine, type SalesState } from './sales';
import { handText, lineStatusView } from './salesUi';

const TODAY = '2026-12-29', AT = '2026-11-28T03:00:00.000Z';
const L = (p: Partial<PayLine> = {}): PayLine => ({ amt: 100000, pct: null, due: '2026-12-10', rel: null, how: 'transfer', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: AT, by: 'มาลี', ...p });
const P = (id: string, d: string, amt: number, x: Partial<HandPart> = {}): HandPart => ({ id, d, amt, how: 'transfer', at: AT, by: 'มาลี', ...x });
function mk(pay: Partial<PayLine>, docs: (Partial<DealDoc> & { id: string })[] = []) {
  const s: SalesState = emptySales();
  s.deals.x = newDeal({ id: 'x', client: 'บริษัท ตัวอย่าง จำกัด', year: '2569', forecast: 100000 }, 'มาลี', AT);
  s.steps['x/CLOSED DEAL'] = { d: '2026-10-03', n: 'YES' };
  s.pays['x/PAY1'] = L(pay);
  docs.forEach((x, i) => (s.docs['x/' + x.id] = { deal: 'x', kind: 'receipt', name: x.id + '.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: x.id.toUpperCase(), docDate: '', amount: null, target: 'actual', detected: null, basis: 'total', stage: 'PAY1', at: `2026-12-0${i + 1}T03:00:00.000Z`, by: 'มาลี', ...x }));
  return s;
}
const line = (s: SalesState) => planOf(s, s.deals.x, TODAY)!.lines[0];
const one = { rcv: '2026-11-28', got: 40000 };
const two = { rcv: '2026-12-05', got: 100000, parts: [P('h', '2026-11-28', 40000), P('b', '2026-12-05', 60000, { how: 'cheque' })] };

describe('what the plan card has open (UIState.dpPlan)', () => {
  it('money received at an installment, or one payment there put right', () => {
    expect(formAt('recv:PAY1')).toEqual({ stage: 'PAY1', of: '' });
    expect(formAt(fixOpen('PAY2', 'h'))).toEqual({ stage: 'PAY2', of: 'h' });
    expect(formAt('')).toBeNull();
    expect(formAt('edit')).toBeNull();
  });
});

describe('which installment shows the form', () => {
  const lost = mk(two);
  lost.steps['x/CLOSED DEAL'] = { d: '2026-12-20', n: 'NO' };
  it('the one it was opened at, while money may be recorded there and the payment to put right is there', () => {
    const l = line(mk(two));
    expect([formOf(l, formAt('recv:PAY1'), true), formOf(l, formAt('fix:b/PAY1'), true)]).toEqual(['', 'b']);
    expect([formOf(l, formAt('fix:gone/PAY1'), true), formOf(l, formAt('recv:PAY2'), true), formOf(l, null, true)]).toEqual([null, null, null]);
  });
  it('not at a job that is not won any more, or for an account that may not (GPT P6-14)', () => {
    expect([formOf(line(lost), formAt('recv:PAY1'), true), formOf(line(mk(two)), formAt('recv:PAY1'), false)]).toEqual([null, null]);
  });
});

describe('the way in from elsewhere', () => {
  it('"แก้ยอด / วันที่" of the message: the money by hand recorded last, else new money', () => {
    const at = (s: SalesState) => lastOpen(line(s), 'PAY1');
    expect([at(mk(one)), at(mk({})), lastOpen(undefined, 'PAY1')]).toEqual(['fix:h/PAY1', 'recv:PAY1', 'recv:PAY1']);
    // recorded last, whatever day it came in; one whose receipt came since is not by hand any more
    expect(at(mk({ ...two, parts: [{ ...two.parts[0], at: '2026-12-20T03:00:00.000Z' }, two.parts[1]] }))).toBe('fix:h/PAY1');
    expect(at(mk({ ...two, got: 40000, add: true, parts: [two.parts[0], { ...two.parts[1], doc: 'r', at: '2026-12-20T03:00:00.000Z' }] }, [{ id: 'r', amount: 60000 }]))).toBe('fix:h/PAY1');
  });
  it('…the very money the message is about while it is there, though a teammate has recorded more since (GPT P6-08)', () => {
    const later = '2026-12-20T03:00:00.000Z', l = line(mk({ ...two, parts: [two.parts[0], { ...two.parts[1], at: later }] }));
    expect([lastOpen(l, 'PAY1', two.parts[0]), lastOpen(l, 'PAY1', P('gone', '', 1, { at: '2026-01-01T03:00:00.000Z' }))]).toEqual(['fix:h/PAY1', 'fix:b/PAY1']);
    // put right by a teammate since: still that one. The first of an installment, recorded by both at once: the one of them
    // that got another id when they were put together (receipts editParts) is known by when it was recorded
    expect([lastOpen(l, 'PAY1', { ...two.parts[0], at: '2026-01-01T03:00:00.000Z' }), lastOpen(l, 'PAY1', { ...two.parts[0], at: later })]).toEqual(['fix:h/PAY1', 'fix:b/PAY1']);
    // its receipt came since: only its day is still to put right, in the same form
    const paid = line(mk({ rcv: '2026-11-28', got: 0, add: true, parts: [P('h', '2026-11-28', 40000, { doc: 'r' })] }, [{ id: 'r', amount: 40000 }]));
    expect(lastOpen(paid, 'PAY1', P('h', '2026-11-28', 40000))).toBe('fix:h/PAY1');
  });
  it('the button says whether some of it came in already', () => {
    expect([recvWord(line(mk({}))), recvWord(line(mk(one)))]).toEqual(['รับเงินแล้ว', 'รับเงินเพิ่ม']);
  });
});

describe('the payments listed under an installment', () => {
  const list = (s: SalesState) => planPays(line(s), []).map((p) => [p.d, p.amt, p.doc?.id ?? null, p.hand?.id ?? null]);
  it('paid at once: nothing to list, its row says it', () => {
    expect(list(mk({ rcv: '2026-12-08', got: 100000 }))).toEqual([]);
    expect(list(mk({}, [{ id: 'a', amount: 100000, docDate: '2026-12-08' }]))).toEqual([]);
    expect(list(mk({}))).toEqual([]);
  });
  it('part of it, or paid more than once: each payment with its day', () => {
    expect(list(mk(one))).toEqual([['2026-11-28', 40000, null, 'h']]);
    expect(list(mk(two))).toEqual([['2026-11-28', 40000, null, 'h'], ['2026-12-05', 60000, null, 'b']]);
    expect(list(mk({ ...one, add: true }, [{ id: 'a', amount: 35000, docDate: '2026-12-05' }]))).toEqual([['2026-11-28', 40000, null, 'h'], ['2026-12-05', 35000, 'a', null]]);
  });
  it('listed or not is known without the list', () => {
    expect([mk({}), mk({ rcv: '2026-12-08', got: 100000 }), mk(one), mk(two)].map((s) => isListed(line(s)))).toEqual([false, false, true, true]);
  });
  it('an amount by hand whose receipt came later: one payment, by hand and with its receipt', () => {
    const s = mk({ rcv: '2026-12-05', got: 60000, add: true, parts: [P('h', '2026-11-28', 40000, { doc: 'a' }), P('b', '2026-12-05', 60000)] }, [{ id: 'a', amount: 40000, docDate: '2026-11-30' }]);
    expect(list(s)).toEqual([['2026-11-28', 40000, 'a', 'h'], ['2026-12-05', 60000, null, 'b']]);
  });
  it('a job lost since: the installment is cancelled, nothing is listed', () => {
    const s = mk(two);
    s.steps['x/CLOSED DEAL'] = { d: '2026-12-20', n: 'NO' };
    expect(list(s)).toEqual([]);
  });
  it('each with its own day’s check; the check’s note once, under the last payment of the day', () => {
    const s = mk({ ...two, got: 130000, amt: 130000, parts: [...two.parts, P('c', '2026-12-05', 30000)] });
    const back = { s: 'back' as const, by: 'ฝน', at: '2026-12-06T03:00:00.000Z', amt: 90000, d: '2026-12-05', f: '', note: 'ขอใบเสร็จ' };
    const rows = dealChecks(s, s.deals.x, { 'x/PAY1~b': back }, '2026-01-01', TODAY);
    expect(planPays(line(s), rows).map((p) => [p.id, p.chk?.state, p.end])).toEqual([['h', 'wait', true], ['b', 'back', false], ['c', 'back', true]]);
  });
});

describe('the words beside the state of an installment', () => {
  it('its payments listed under it: not their days and papers again, only what the list does not say', () => {
    expect(lineStatusView(line(mk(two)), TODAY)).toMatchObject({ word: 'รับแล้ว', sub: 'รับ 28\u00a0พ.ย. และ 5\u00a0ธ.ค. | บันทึกเอง' });
    expect(lineStatusView(line(mk(two)), TODAY, true)).toMatchObject({ word: 'รับแล้ว', sub: '' });
    expect(lineStatusView(line(mk({ ...two, amt: 90000 })), TODAY, true)).toMatchObject({ word: 'รับแล้ว', sub: 'รับเกินแผน 10,000' });
    expect(lineStatusView(line(mk({ ...two, amt: 103000, full: true, fullAt: 100000 })), TODAY, true)).toMatchObject({ word: 'รับแล้ว', sub: '100,000 (ถือว่าครบ)' });
    expect(lineStatusView(line(mk(one)), TODAY, true)).toMatchObject({ word: 'รับบางส่วน', sub: '40,000 จาก 100,000 | เลยกำหนด 19 วัน' });
  });
});

describe('the money by hand, said where the documents of its step show', () => {
  const say = (pay: Partial<PayLine>, docs: (Partial<DealDoc> & { id: string })[] = []) => handText(line(mk(pay, docs))).replace(/\u00a0/g, ' ');
  it('on top of the documents counted there, with each of its days', () => {
    expect(say({ ...one, add: true }, [{ id: 'a', amount: 35000 }])).toBe('บันทึกรับเงินเองอีก 40,000 บาท | 28 พ.ย. 2569 | ยังไม่มีใบเสร็จ');
    expect(say({ ...two, amt: 200000, add: true }, [{ id: 'a', amount: 35000 }])).toBe('บันทึกรับเงินเองอีก 100,000 บาท | 28 พ.ย. และ 5 ธ.ค. 2569 | ยังไม่มีใบเสร็จ');
  });
  it('the money itself where what is attached there does not count; nothing without any', () => {
    expect(say(one, [{ id: 'a', amount: 35000, target: 'none' }])).toBe('รับเงิน 40,000 บาท บันทึกเอง | 28 พ.ย. 2569 | เอกสารที่แนบที่นี่ไม่ได้นับเป็นเงินรับ');
    expect(say({}, [{ id: 'a', amount: 35000 }])).toBe('');
  });
});

describe('the form: what it starts from', () => {
  const form = (s: SalesState, of = '') => {
    const { kind, d, amt, how, others } = recvForm(line(s), of, TODAY);
    return [kind, d, amt, how, others];
  };
  it('nothing received yet: today, the planned amount', () => {
    expect(form(mk({}))).toEqual(['first', TODAY, 100000, 'transfer', 0]);
    expect(form(mk({ amt: null, how: 'cheque' }))).toEqual(['first', TODAY, null, 'cheque', 0]);
  });
  it('some received, by hand or by a document: one more, what is left of the installment', () => {
    expect(form(mk({ ...one, how: 'cheque' }))).toEqual(['more', TODAY, 60000, 'cheque', 40000]);
    expect(form(mk({}, [{ id: 'a', amount: 35000, docDate: '2026-12-05' }]))).toEqual(['more', TODAY, 65000, 'transfer', 35000]);
    expect(form(mk(two))).toEqual(['more', TODAY, null, 'transfer', 100000]); // nothing left: no amount to propose
  });
  it('an amount by hand put right: as it was recorded', () => {
    expect(form(mk(one), 'h')).toEqual(['fix', '2026-11-28', 40000, 'transfer', 0]);
    expect(form(mk(two), 'b')).toEqual(['fix', '2026-12-05', 60000, 'cheque', 40000]);
  });
  it('a payment with its document: its day alone, the amount is the document’s', () => {
    const s = mk({ ...one, add: true }, [{ id: 'a', amount: 35000, docDate: '2026-12-05' }]);
    expect(form(s, 'a')).toEqual(['day', '2026-12-05', 35000, 'transfer', 40000]);
  });
  it('the payment to put right is gone (a teammate cancelled it): as for a new amount', () => {
    expect(form(mk(one), 'gone')).toEqual(['more', TODAY, 60000, 'transfer', 40000]);
    expect(form(mk({}), 'h')).toEqual(['first', TODAY, 100000, 'transfer', 0]);
  });
});

describe('the form: the installment once it is saved', () => {
  const after = (s: SalesState, of: string, amt: number | null) => {
    const l = line(s);
    return recvAfter(l, recvForm(l, of, TODAY), amt);
  };
  it('one more: with what came in before', () => {
    expect(after(mk(one), '', 60000)).toEqual({ got: 100000, short: 0, over: 0, wht: null });
    expect(after(mk(one), '', 50000)).toEqual({ got: 90000, short: 10000, over: 0, wht: null });
    expect(after(mk(one), '', 70000)).toEqual({ got: 110000, short: 0, over: 10000, wht: null });
  });
  it('what is short of it as a whole may be the tax withheld, whichever payment lacks it', () => {
    const wht = Math.round((100000 / 1.07) * 0.03); // 3% of the amount before VAT
    expect(after(mk(one), '', 60000 - wht)).toEqual({ got: 100000 - wht, short: wht, over: 0, wht: 3 });
  });
  it('one put right: in the place of what it was', () => {
    expect(after(mk(two), 'b', 50000)).toEqual({ got: 90000, short: 10000, over: 0, wht: null });
    expect(after(mk(one), 'h', 45000)).toEqual({ got: 45000, short: 55000, over: 0, wht: null });
  });
  it('the first: no amount typed is as planned; no plan, nothing short', () => {
    expect(after(mk({}), '', null)).toEqual({ got: 100000, short: 0, over: 0, wht: null });
    expect(after(mk({ amt: null }), '', 5000)).toEqual({ got: 5000, short: 0, over: 0, wht: null });
  });
});

describe('the form while it is open: what is typed, on the installment as it is now', () => {
  const at = (s: SalesState, of = '', t: RecvTyped = {}) => recvNow(line(s), of, t, dealMoney(s, s.deals.x), TODAY);
  const WHT = Math.round((100000 / 1.07) * 0.03); // 3% of the amount before VAT
  it('what nobody touched follows the installment: a teammate’s change of it is not written back (GPT P6-05, P6-13)', () => {
    // the way put right here while a teammate put the amount right
    expect(at(mk({ ...one, got: 45000 }), 'h', { how: 'cash' })).toMatchObject({ kind: 'fix', date: '2026-11-28', text: '45,000', sum: 45000, how: 'cash', ok: true });
    // one more, while a teammate records 30,000: what is left now is proposed; an amount typed stays
    expect(at(mk(one))).toMatchObject({ kind: 'more', text: '60,000', sum: 60000 });
    const more = mk({ rcv: '2026-12-05', got: 70000, parts: [P('h', '2026-11-28', 40000), P('b', '2026-12-05', 30000)] });
    expect(at(more)).toMatchObject({ text: '30,000', sum: 30000, over: '' });
    expect(at(more, '', { amt: '60,000' })).toMatchObject({ text: '60,000', sum: 60000, over: 'รวมแล้วรับ 130,000 บาท เกินแผน 30,000 บาท' });
  });
  it('an amount emptied, or none, is not saved, and never as planned (GPT P6-04, P6-12)', () => {
    for (const s of [mk({}), mk(one)])
      for (const amt of ['', '0', '0.001', '  ']) expect(at(s, s.pays['x/PAY1'].rcv ? 'h' : '', { amt })).toMatchObject({ sum: 0, ok: false, bad: 'พิมพ์ยอดที่รับ เช่น 53,500' });
    expect(at(mk({}), '', { amt: '5-6 หมื่น' })).toMatchObject({ sum: 0, ok: false, bad: 'อ่านยอดไม่ได้ พิมพ์ตัวเลขเดียว เช่น 53,500' });
    // nothing planned, nothing typed yet: nothing to save, and nothing to blame
    expect(at(mk({ amt: null }))).toMatchObject({ text: '', ok: false, bad: '' });
    expect(at(mk({}), '', { date: '2026-12-30' })).toMatchObject({ ok: false, late: true });
  });
  it('counted complete stays chosen only for the sum it was granted for (GPT P6-02)', () => {
    const s = mk({ rcv: '2026-11-28', got: 97500, full: true, fullAt: 97500 }), full = (t: RecvTyped) => at(s, 'h', t).full;
    expect([full({}), full({ date: '2026-11-20' }), full({ amt: '50,000' }), full({ amt: '100,000' })]).toEqual([true, true, false, false]);
    // short by the tax withheld: chosen as before
    expect(full({ amt: String(100000 - WHT) })).toBe(true);
    // what a person chose is for the shortfall they saw: another amount is asked anew
    expect(full({ amt: '96,000', full: { on: true, short: 4000 } })).toBe(true);
    expect(full({ amt: '60,000', full: { on: true, short: 4000 } })).toBe(false);
    expect(full({ full: { on: false, short: 2500 } })).toBe(false);
  });
  it('past the plan is said for a first or only payment too; past the Forecast with what to do (GPT P6-11)', () => {
    const s = mk({});
    s.deals.x.forecast = 150000;
    expect(at(s, '', { amt: '101,000' }).over).toBe('รับ 101,000 บาท เกินแผน 1,000 บาท');
    expect(at(s, '', { amt: '100,000' }).over).toBe('');
    expect(at(s, '', { amt: '200,000' }).over).toContain('ตรวจยอดก่อนบันทึก');
    // nothing planned: only the Forecast is there to pass
    const none = mk({ amt: null });
    none.deals.x.forecast = 150000;
    expect(at(none, '', { amt: '101,000' }).over).toBe('');
  });
  it('a payment with its document: its day alone, whatever was typed before the document came', () => {
    const s = mk({ ...one, add: true }, [{ id: 'a', amount: 35000, docDate: '2026-12-05' }]);
    expect(at(s, 'a', { amt: '', date: '2026-12-04' })).toMatchObject({ kind: 'day', date: '2026-12-04', sum: 35000, ok: true, bad: '', over: '', short: 0 });
  });
  it('what is saved after a question is what the form showed when it was pressed', () => {
    const was = at(mk(one)), later = mk({ rcv: '2026-12-05', got: 70000, parts: [P('h', '2026-11-28', 40000), P('b', '2026-12-05', 30000)] });
    expect([sameRecv(was, at(mk(one))), sameRecv(was, at(later)), sameRecv(at(mk(one), '', { amt: '60,000' }), at(later, '', { amt: '60,000' }))]).toEqual([true, false, false]);
  });
});

describe('a payment to cancel, as it was shown', () => {
  it('still so, changed since, or gone', () => {
    const x = line(mk(one)).receipts[0];
    expect([asShown(line(mk(one)), x), asShown(line(mk({ ...one, got: 45000 })), x), asShown(line(mk({})), x), asShown(undefined, x)]).toEqual(['', 'เงินก้อนนี้เพิ่งมีคนแก้ ตรวจแล้วลองอีกครั้ง', 'เงินก้อนนี้ถูกลบไปแล้ว', 'เงินก้อนนี้ถูกลบไปแล้ว']);
    // its receipt came meanwhile: it is not money by hand alone any more
    expect(asShown(line(mk(one, [{ id: 'a', amount: 40000, docDate: '2026-11-28' }])), x)).toBe('เงินก้อนนี้ถูกลบไปแล้ว');
  });
});
