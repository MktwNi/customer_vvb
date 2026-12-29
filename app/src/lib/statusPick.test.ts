import { describe, expect, it } from 'vitest';
import { CUST_STS, STATUS_KEY, markRec, type CustSt } from './custStatus';
import { afterPick, contactSays, movedSays, moveSays, pickSays, pickWrites, remindSays, savedSays, standingOf, undoneSays, waitAsked, waitChips } from './statusPick';
import { custStatus, emptySales, newDeal, statusSums, type Deal, type SalesState } from './sales';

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

it('says which free note at CLOSE a result takes the place of', () => {
  const S = state({ 'a/CLOSED DEAL': { d: '2026-12-10', n: ' รอผู้บริหาร\nเซ็น ' } });
  expect(pickSays(pickWrites(S, S.deals.a, 'won', T).rec)).toBe('จะบันทึกผลการขายเป็น YES วันนี้ แทนข้อความเดิม “รอผู้บริหาร เซ็น”');
});

describe('what Waiting asks for', () => {
  const ask = (S: SalesState, day: string, why = '', met = false) => waitAsked(S, S.deals.a, { day, why }, T, met);
  const waits = (day: string) => state({ ['a/' + STATUS_KEY]: markRec({ st: 'wait', day, why: 'รองบ' }) });
  const FIRST = 'เลือกก่อนว่าจะติดต่อใหม่เมื่อไร';
  it('a customer new to it: a day, today or later, whatever is written of what it waits for', () => {
    expect(ask(state(), '')).toEqual({ day: '', lack: FIRST });
    expect(ask(state(), '', 'รองบ')).toEqual({ day: '', lack: FIRST });
    expect(ask(state(), '2026-12-28').lack).toBe('เลือกวันนี้หรือวันหลังจากนี้');
    expect(ask(state(), T)).toEqual({ day: T, lack: '' });
  });
  it('one who waits already: what it waits for can be changed alone, and the day they have stays, past or not', () => {
    for (const day of ['2027-01-04', '2026-12-01', '']) {
      expect(ask(waits(day), '', 'รอผู้บริหาร'), day).toEqual({ day, lack: '' });
      expect(ask(waits(day), '', ' รองบ '), day).toEqual({ day: '', lack: FIRST }); // (nothing changed yet)
    }
    // the day they have, picked again
    expect(ask(waits('2026-12-01'), '2026-12-01', 'รอผู้บริหาร')).toEqual({ day: '2026-12-01', lack: '' });
    expect(ask(waits('2026-12-01'), '2026-12-02').lack).toBe('เลือกวันนี้หรือวันหลังจากนี้');
  });
  it('contacted just now: a later day, as today is done', () => {
    expect(ask(waits('2026-12-20'), T, 'รองบ', true).lack).toBe('วันนี้ติดต่อไปแล้ว เลือกวันหลังจากวันนี้');
    expect(ask(waits('2026-12-20'), '', 'รอผู้บริหาร', true).lack).toBe(FIRST);
    expect(ask(waits(T), T, '', true).lack).toBe('วันนี้ติดต่อไปแล้ว เลือกวันหลังจากวันนี้');
    expect(ask(waits('2026-12-20'), '2026-12-30', '', true)).toEqual({ day: '2026-12-30', lack: '' });
  });
});

describe('a customer somebody changes while a question about them is open', () => {
  const plain = (x: string) => x.replace(/\u00a0/g, ' ');
  const says = (was: SalesState, now: SalesState) => plain(movedSays(standingOf(was, 'a', T), standingOf(now, 'a', T), T));
  const talk = { 'a/CONTACT': { d: '2026-12-01', n: '' } }, on = (day: string, why = '') => state({ ...talk, ['a/' + STATUS_KEY]: markRec({ st: 'wait', day, why }) });
  const won = state({ ...talk, 'a/CLOSED DEAL': { d: T, n: 'YES' } });
  const closed = (recontact?: string): SalesState => ({ ...won, deals: { a: deal('a', { jobStatus: 'closed', recontact }) } });
  it('nothing is said while they stand as they did, whatever else was noted', () => {
    expect(says(on('2027-01-04', 'รองบ'), on('2027-01-04', 'รองบ'))).toBe('');
    expect(says(state(talk), state({ 'a/CONTACT': { d: '2026-12-02', n: 'คุยแล้ว' }, 'a/CLOSED DEAL': { d: '', n: 'รอผู้บริหาร' } }))).toBe('');
  });
  it('who they are now', () => {
    expect(says(on('2026-12-20'), won)).toBe('เพิ่งมีคนเปลี่ยนเป็น ได้งาน');
    expect(says(state(talk), on('2027-01-04', 'รองบ'))).toBe('เพิ่งมีคนเปลี่ยนเป็น Waiting | ติดต่อใหม่ 4 ม.ค. | รองบ');
    expect(says(on('2026-12-20', 'รองบ'), on('2027-01-04', 'รองบ'))).toBe('เพิ่งมีคนแก้วันติดต่อใหม่เป็น 4 ม.ค.');
    expect(says(on('2027-01-04'), on('2027-01-04', 'รองบ'))).toBe('เพิ่งมีคนแก้เรื่องที่รอเป็น “รองบ”');
    expect(says(on('2026-12-20'), on('2027-01-04', 'รองบ'))).toBe('เพิ่งมีคนแก้วันติดต่อใหม่เป็น 4 ม.ค. | รองบ');
    expect(says(on('2027-01-04', 'รองบ'), on('', ''))).toBe('เพิ่งมีคนเอาวันติดต่อใหม่ออก');
  });
  it('a job that is closed, opened again or gone cannot be answered for any more', () => {
    expect(says(on('2026-12-20'), closed())).toBe('เพิ่งมีคนปิดงานนี้ จึงบันทึกไม่ได้');
    expect(says(closed('2027-01-04'), won)).toBe('เพิ่งมีคนเปิดงานนี้อีกครั้ง จึงบันทึกไม่ได้');
    expect(says(on('2026-12-20'), { ...state(), deals: {} })).toBe('เพิ่งมีคนลบงานนี้ จึงบันทึกไม่ได้');
    expect([on(''), won, closed(), { ...state(), deals: {} }].map((S) => standingOf(S, 'a', T).st)).toEqual(['wait', 'won', 'closed', 'gone']);
  });
  it('the day a finished job is kept until', () => {
    expect(says(closed('2026-12-20'), closed('2027-06-01'))).toBe('เพิ่งมีคนแก้วันเตือนต่องานเป็น 1 มิ.ย.');
    expect(says(closed('2026-12-20'), closed())).toBe('เพิ่งมีคนเอาวันเตือนต่องานออก');
  });
});

describe('what a pick does to Forecast รวม', () => {
  it('of a job', () => {
    const says = (from: CustSt, to: CustSt) => moveSays(state(), deal('a'), from, to);
    expect(says('quoted', 'wait')).toBe('จะแยกไปอยู่กับ Waiting ไม่นับใน Forecast รวม');
    expect(says('wait', 'wait')).toBe('อยู่กับ Waiting ไม่นับใน Forecast รวม');
    expect(says('wait', 'lost')).toBe('จะแยกไปอยู่กับ ไม่ได้งาน ไม่นับใน Forecast รวม');
    expect(says('lost', 'talk')).toBe('จะกลับมานับใน Forecast รวม');
    expect(says('talk', 'quoted')).toBe('ยังนับใน Forecast รวม');
  });
  it('of a joint quotation: the whole amount goes with the pick while a company is in it; once all have withdrawn it stays with ไม่ได้งาน, as the sums have it', () => {
    const quotation = (...own: string[]): SalesState => ({
      ...state(Object.fromEntries(own.map((n, i) => [`m${i}/CLOSED DEAL`, { d: '2026-12-05', n }]))),
      deals: Object.fromEntries([deal('a', { forecast: 9000 }), ...own.map((_, i) => deal('m' + i))].map((d) => [d.id, d])),
      jqt: { a: { title: 'ใบเสนอราคาร่วม', at: '1', by: 'me' } },
      jqm: Object.fromEntries(own.map((_, i) => [`a/m${i}`, { share: null, pct: null, at: '' + i, by: 'me' }])),
    });
    const go = (S: SalesState, to: CustSt) => {
      const { from, rec } = pickWrites(S, S.deals.a, to, T, { day: '2027-01-04', why: '' }), x = afterPick(S, 'a', rec), at = statusSums(x, Object.values(x.deals), T);
      return { says: moveSays(S, S.deals.a, from, to), at: CUST_STS.filter((k) => at[k].fc).map((k) => `${k} ${at[k].fc}`).join() };
    };
    expect(go(quotation('NO', ''), 'wait')).toEqual({ says: 'จะแยกไปอยู่กับ Waiting ไม่นับใน Forecast รวม', at: 'wait 9000' });
    expect(go(quotation('NO', ''), 'talk')).toEqual({ says: 'ยังนับใน Forecast รวม', at: 'talk 9000' });
    for (const to of ['talk', 'quoted', 'won', 'wait'] as const) expect(go(quotation('NO', 'NO'), to)).toEqual({ says: 'ยังอยู่กับ ไม่ได้งาน เพราะทุกบริษัทถอนตัวแล้ว', at: 'lost 9000' });
  });
});

it('the days offered fall on working days, each once', () => {
  expect(waitChips(T)).toEqual([{ label: 'อีก 1 เดือน', day: '2027-01-29' }, { label: 'อีก 3 เดือน', day: '2027-03-29' }, { label: 'ต้นปีหน้า', day: '2027-01-04' }]);
  // a Saturday goes to the Monday; one month from 4 December is ต้นปีหน้า's own day
  expect(waitChips('2026-11-14')[0]).toEqual({ label: 'อีก 1 เดือน', day: '2026-12-14' });
  expect(waitChips('2026-12-04').map((x) => x.label)).toEqual(['อีก 1 เดือน', 'อีก 3 เดือน']);
  // a month on from the 31st is within the next month, not days into the one after
  expect(waitChips('2027-01-31')[0]).toEqual({ label: 'อีก 1 เดือน', day: '2027-03-01' }); // (28 February is a Sunday)
  expect(waitChips('2027-08-31')[0]).toEqual({ label: 'อีก 1 เดือน', day: '2027-09-30' });
});

describe('what is said once a pick is saved', () => {
  const says = (...a: Parameters<typeof savedSays>) => savedSays(...a).replace(/\u00a0/g, ' ');
  it('names the new status, and the day of a customer who waits', () => {
    expect(says('ก', 'talk', 'quoted', null, { day: '', why: '' }, T)).toBe('ก เปลี่ยนเป็น เสนอราคา');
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
    expect(contactSays('ก', 'quoted', '', T)).toBe('ติดต่อ ก แล้ว | เปลี่ยนเป็น เสนอราคา');
    expect(contactSays('ก', 'talk', '', T, '2568')).toBe('ติดต่อ ก แล้ว | เปลี่ยนเป็น กำลังคุย | อยู่ในตารางปี 2568');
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
    // (an account that may not delete a contact keeps the one it has just noted)
    expect(undoneSays(u(1), 1, 'ก', true)).toBe('เลิกทำแล้ว | ก กลับเป็นแบบเดิม | บันทึกการติดต่อยังอยู่ เพราะบัญชีนี้ลบบันทึกไม่ได้');
    // (nothing but the contact was saved: there is nothing else to take back)
    expect(undoneSays(u(0), 0, 'ก', true)).toBe('เลิกทำไม่ได้ เพราะบัญชีนี้ลบบันทึกการติดต่อไม่ได้');
    expect(undoneSays(u(1), 0, 'ก', true)).toBe('มีการแก้หลังจากนั้นแล้ว จึงไม่ได้ย้อนกลับ');
  });
});
