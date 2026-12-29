import { describe, expect, it } from 'vitest';
import { STATUS_KEY, markRec } from './custStatus';
import { afterPick, contactSays, moveSays, pickSays, pickWrites, remindSays, savedSays, undoneSays, waitChips } from './statusPick';
import { custStatus, emptySales, newDeal, type Deal, type SalesState } from './sales';

const T = '2026-12-29';
const deal = (id: string, p: Partial<Deal> = {}): Deal => newDeal({ id, client: 'บริษัท ' + id, year: '2569', ...p }, 'me', '2026-12-20T03:00:00.000Z');
const state = (steps: SalesState['steps'] = {}): SalesState => ({ ...emptySales(), deals: { a: deal('a') }, steps });
const wait = markRec({ st: 'wait', day: '2027-01-04', why: 'รองบ' });

describe('what a pick writes', () => {
  const go = (S: SalesState, to: Parameters<typeof pickWrites>[2], o?: { day?: string; why?: string }) => {
    const { from, rec } = pickWrites(S, S.deals.a, to, T, o);
    return { from, rec: Object.fromEntries(rec.map((r) => [r.k, r.now])), then: custStatus(afterPick(S, 'a', rec), S.deals.a, T), says: pickSays(rec) };
  };
  it('from nothing recorded', () => {
    expect(go(state(), 'talk')).toEqual({ from: 'new', rec: { CONTACT: { d: T, n: '' } }, then: 'talk', says: 'จะบันทึกว่าติดต่อวันนี้' });
    expect(go(state(), 'quoted')).toEqual({ from: 'new', rec: { QUOTATION: { d: T, n: '' } }, then: 'quoted', says: 'จะบันทึกว่าส่งใบเสนอราคาวันนี้' });
    expect(go(state(), 'won')).toEqual({ from: 'new', rec: { 'CLOSED DEAL': { d: T, n: 'YES' } }, then: 'won', says: 'จะบันทึกผลการขายเป็น YES วันนี้' });
    expect(go(state(), 'lost')).toEqual({ from: 'new', rec: { 'CLOSED DEAL': { d: T, n: 'NO' } }, then: 'lost', says: 'จะบันทึกผลการขายเป็น NO วันนี้' });
    expect(go(state(), 'wait', { day: '2027-01-04', why: 'รองบ' })).toEqual({ from: 'new', rec: { [STATUS_KEY]: wait }, then: 'wait', says: '' });
  });
  it('a quotation sent already is not dated again; back to talking over it is a mark', () => {
    const S = state({ 'a/QUOTATION': { d: '2026-12-01', n: 'ส่งทางอีเมล' }, ['a/' + STATUS_KEY]: wait });
    expect(go(S, 'quoted')).toEqual({ from: 'wait', rec: { [STATUS_KEY]: null }, then: 'quoted', says: '' });
    expect(go(S, 'talk')).toEqual({ from: 'wait', rec: { [STATUS_KEY]: markRec({ st: 'talk', day: T, why: '' }) }, then: 'talk', says: '' });
    // planned for a later day: sent today, its note kept
    expect(go(state({ 'a/QUOTATION': { d: '2027-01-15', n: 'รอราคา' } }), 'quoted').rec).toEqual({ QUOTATION: { d: T, n: 'รอราคา' } });
  });
  it('a result is taken back, and said so; a free note at CLOSE stays', () => {
    const S = state({ 'a/CONTACT': { d: '2026-12-01', n: '' }, 'a/CLOSED DEAL': { d: '2026-12-10', n: 'yes' } });
    expect(go(S, 'talk')).toEqual({ from: 'won', rec: { 'CLOSED DEAL': null }, then: 'talk', says: 'จะเอาผลการขาย YES ที่บันทึกไว้ออก' });
    expect(go(S, 'quoted').says).toBe('จะเอาผลการขาย YES ที่บันทึกไว้ออก | จะบันทึกว่าส่งใบเสนอราคาวันนี้');
    expect(go(S, 'lost')).toEqual({ from: 'won', rec: { 'CLOSED DEAL': { d: T, n: 'NO' } }, then: 'lost', says: 'จะบันทึกผลการขายเป็น NO วันนี้' });
    expect(go(state({ 'a/CLOSED DEAL': { d: '2026-12-10', n: 'Waiting List' } }), 'wait', { day: '2027-01-04', why: 'รองบ' }).rec).toEqual({ [STATUS_KEY]: wait });
  });
  it('a joint quotation one of whose companies had said YES by itself: the pick is marked, so that it is of every company', () => {
    const joint = (steps: SalesState['steps']): SalesState => ({
      ...state(steps), deals: { a: deal('a'), m: deal('m'), n: deal('n') },
      jqt: { a: { title: 'ร่วม', at: '1', by: 'me' } }, jqm: { 'a/m': { share: null, pct: null, at: '1', by: 'me' }, 'a/n': { share: null, pct: null, at: '2', by: 'me' } },
    });
    const YES = { d: '2026-12-10', n: 'YES' }, sent = { 'a/QUOTATION': { d: '2026-12-01', n: '' } };
    const every = (S: SalesState, to: 'talk' | 'quoted' | 'wait' | 'won' | 'lost') => {
      const { rec } = pickWrites(S, S.deals.a, to, T, { day: '2027-01-04', why: 'รองบ' }), then = afterPick(S, 'a', rec);
      return [Object.fromEntries(rec.map((r) => [r.k, r.now])), ['a', 'm', 'n'].map((id) => custStatus(then, then.deals[id], T))];
    };
    const won = joint({ ...sent, 'a/CLOSED DEAL': YES, 'm/CLOSED DEAL': YES, 'n/CLOSED DEAL': YES });
    const mark = (st: 'talk' | 'quoted') => markRec({ st, day: T, why: '' });
    expect(every(won, 'talk')).toEqual([{ 'CLOSED DEAL': null, [STATUS_KEY]: mark('talk') }, ['talk', 'talk', 'talk']]);
    expect(every(won, 'quoted')).toEqual([{ 'CLOSED DEAL': null, [STATUS_KEY]: mark('quoted') }, ['quoted', 'quoted', 'quoted']]);
    expect(every(won, 'wait')).toEqual([{ 'CLOSED DEAL': null, [STATUS_KEY]: wait }, ['wait', 'wait', 'wait']]);
    expect(every(won, 'lost')).toEqual([{ 'CLOSED DEAL': { d: T, n: 'NO' } }, ['lost', 'lost', 'lost']]);
    // no quotation recorded on it: talking needs the word all the same, and a quotation is dated today
    const bare = joint({ 'a/CLOSED DEAL': YES, 'm/CLOSED DEAL': YES });
    expect(every(bare, 'talk')).toEqual([{ 'CLOSED DEAL': null, [STATUS_KEY]: mark('talk') }, ['talk', 'talk', 'talk']]);
    expect(every(bare, 'quoted')).toEqual([{ 'CLOSED DEAL': null, QUOTATION: { d: T, n: '' }, [STATUS_KEY]: mark('quoted') }, ['quoted', 'quoted', 'quoted']]);
    // none of them had: nothing to mark
    expect(every(joint({ ...sent, 'a/CLOSED DEAL': YES }), 'quoted')).toEqual([{ 'CLOSED DEAL': null }, ['quoted', 'quoted', 'quoted']]);
  });
  it("the same status again writes nothing, but for a Waiting customer's day and reason", () => {
    expect(go(state({ 'a/CLOSED DEAL': { d: '2026-12-10', n: 'YES' } }), 'won').rec).toEqual({});
    expect(go(state({ 'a/CONTACT': { d: T, n: '' } }), 'talk').rec).toEqual({});
    const S = state({ ['a/' + STATUS_KEY]: wait });
    expect(go(S, 'wait', { day: '2027-01-04', why: 'รองบ' }).rec).toEqual({});
    expect(go(S, 'wait', { day: '2027-02-01', why: 'รองบ' }).rec).toEqual({ [STATUS_KEY]: markRec({ st: 'wait', day: '2027-02-01', why: 'รองบ' }) });
  });
});

it('what a pick does to Forecast รวม', () => {
  expect(moveSays('quoted', 'wait')).toBe('จะแยกไปอยู่กับ Waiting ไม่นับใน Forecast รวม');
  expect(moveSays('wait', 'wait')).toBe('อยู่กับ Waiting ไม่นับใน Forecast รวม');
  expect(moveSays('wait', 'lost')).toBe('จะแยกไปอยู่กับ ไม่ได้งาน ไม่นับใน Forecast รวม');
  expect(moveSays('lost', 'talk')).toBe('จะกลับมานับใน Forecast รวม');
  expect(moveSays('talk', 'quoted')).toBe('ยังนับใน Forecast รวม');
});

it('the days offered fall on working days, each once', () => {
  expect(waitChips(T)).toEqual([{ label: 'อีก 1 เดือน', day: '2027-01-29' }, { label: 'อีก 3 เดือน', day: '2027-03-29' }, { label: 'ต้นปีหน้า', day: '2027-01-04' }]);
  // a Saturday goes to the Monday; one month from 4 December is ต้นปีหน้า's own day
  expect(waitChips('2026-11-14')[0]).toEqual({ label: 'อีก 1 เดือน', day: '2026-12-14' });
  expect(waitChips('2026-12-04').map((x) => x.label)).toEqual(['อีก 1 เดือน', 'อีก 3 เดือน']);
});

describe('what is said once a pick is saved', () => {
  const says = (...a: Parameters<typeof savedSays>) => savedSays(...a).replace(/\u00a0/g, ' ');
  it('names the new status, and the day of a customer who waits', () => {
    expect(says('ก', 'talk', 'quoted', null, { day: '', why: '' }, T)).toBe('ก เปลี่ยนเป็น เสนอราคาแล้ว');
    expect(says('ก', 'talk', 'wait', null, { day: '2027-01-04', why: 'รองบ' }, T)).toBe('ก เปลี่ยนเป็น Waiting | ติดต่อใหม่ 4 ม.ค.');
  });
  it('of one who was waiting already, says what changed: the day, what it waits for, or both', () => {
    const was = { day: '2027-01-04', why: 'รองบ' }, on = (day: string, why: string) => says('ก', 'wait', 'wait', was, { day, why }, T);
    expect(on('2027-03-29', 'รองบ')).toBe('บันทึกวันติดต่อใหม่ 29 มี.ค. แล้ว | ก');
    expect(on('2027-01-04', 'รอผู้บริหาร')).toBe('บันทึกเรื่องที่รอแล้ว | ก');
    expect(on('2027-03-29', 'รอผู้บริหาร')).toBe('บันทึกวันติดต่อใหม่ 29 มี.ค. และเรื่องที่รอแล้ว | ก');
  });
});

describe('what is said in the tab Waiting', () => {
  const plain = (x: string) => x.replace(/\u00a0/g, ' ');
  it('of a customer just contacted: the next day, or the new status and the table it is in now', () => {
    expect(plain(contactSays('ก', 'wait', '2027-01-04', T))).toBe('ติดต่อ ก แล้ว | ติดต่อใหม่ 4 ม.ค.');
    expect(contactSays('ก', 'quoted', '', T)).toBe('ติดต่อ ก แล้ว | เปลี่ยนเป็น เสนอราคาแล้ว');
    expect(contactSays('ก', 'talk', '', T, '2568')).toBe('ติดต่อ ก แล้ว | เปลี่ยนเป็น กำลังพูดคุย | อยู่ในตารางปี 2568');
  });
  it('of a finished job that is kept: when it is asked again, contacted or not', () => {
    expect(plain(remindSays('ก', '2027-03-29', T, true))).toBe('ติดต่อ ก แล้ว | เตือนอีกครั้ง 29 มี.ค.');
    expect(remindSays('ก', '', T, true)).toBe('ติดต่อ ก แล้ว | ไม่ต้องเตือนต่องานแล้ว');
    expect(plain(remindSays('ก', '2027-03-29', T, false))).toBe('จะเตือนต่องาน ก วันที่ 29 มี.ค.');
    expect(remindSays('ก', '', T, false)).toBe('ไม่เตือนต่องาน ก แล้ว');
  });
  it('of what was taken back: who, how many, and those somebody has changed since', () => {
    const u = (n: number, kept = 0) => ({ st: Array.from({ length: n }, (_, i) => ({ id: 's' + i, from: 'wait' as const, to: 'wait' as const, rec: [] })), kept: Array.from({ length: kept }, (_, i) => ({ id: 'k' + i, was: '', now: T })) });
    expect(undoneSays(u(1), 1, 'ก')).toBe('เลิกทำแล้ว | ก กลับเป็นแบบเดิม');
    expect(undoneSays(u(0), 1, 'ก')).toBe('เลิกทำแล้ว | ก กลับเป็นแบบเดิม');
    expect(undoneSays(u(10, 2), 12, '')).toBe('เลิกทำแล้ว | ทุกรายกลับเป็นแบบเดิม');
    expect(undoneSays(u(10, 2), 9, '')).toBe('เลิกทำแล้ว 9 ราย | อีก 3 รายมีการแก้หลังจากนั้น จึงไม่ได้ย้อนกลับ');
    expect(undoneSays(u(1), 0, 'ก')).toBe('มีการแก้หลังจากนั้นแล้ว จึงไม่ได้ย้อนกลับ');
  });
});
