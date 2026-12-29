import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CUST_STS, markOf, markRec, STATUS_KEY, ST_APART, ST_DESC, ST_PICKS, ST_WORD, WHY_MAX, type StMark } from './custStatus';
import { callDue, countedFc, custResult, custStatus, emptySales, filterDeals, moneySum, newDeal, normSalesFilter, overdueDays, salesStats, statusSums, statusWord, trackerStatus, waitDays, waitOf, type Deal, type DealAct, type DealDoc, type SalesFilterIn, type SalesState } from './sales';
import { liveCount, monthCounts, tableFilter, trackerFields } from './salesUi';
import { closedTabRows, workCardRows } from './workUi';

// (a day read off a time is the day in Thailand)
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));

const T = '2026-12-29';
const deal = (id: string, p: Partial<Deal> = {}): Deal => newDeal({ id, client: 'บริษัท ' + id, year: '2569', ...p }, 'me', '2026-12-20T03:00:00.000Z');
const state = (deals: Deal[], steps: SalesState['steps'] = {}): SalesState => ({ ...emptySales(), deals: Object.fromEntries(deals.map((d) => [d.id, d])), steps });
const mark = (st: StMark['st'], day = '', why = '') => markRec({ st, day, why });
const doc = (id: string, dealId: string, at: string, p: Partial<DealDoc> = {}): DealDoc => ({ id, deal: dealId, kind: 'quotation', name: 'q.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: 'QT-1', docDate: '', amount: 1000, target: 'forecast', detected: 1000, basis: 'total', stage: 'QUOTATION', at, by: '', ...p });
const act = (id: string, dealId: string, d: string): DealAct => ({ id, deal: dealId, type: 'call', d, t: '', note: '', stage: 'CONTACT', by: 'me', at: d + 'T03:00:00.000Z' }) as unknown as DealAct;

describe('the six words', () => {
  it('each has a word and a meaning; two stand apart; ยังไม่เริ่ม is never picked', () => {
    expect(CUST_STS.map((k) => ST_WORD[k])).toEqual(['ยังไม่เริ่ม', 'กำลังคุย', 'เสนอราคา', 'ได้งาน', 'Waiting', 'ไม่ได้งาน']);
    expect(CUST_STS.every((k) => ST_DESC[k])).toBe(true);
    expect(ST_APART).toEqual(['wait', 'lost']);
    expect(ST_PICKS).toEqual(CUST_STS.filter((k) => k !== 'new'));
  });
});

describe('the mark as it is written', () => {
  it('goes there and back', () => {
    for (const m of [{ st: 'wait', day: '2027-01-04', why: 'รองบประมาณปีหน้า' }, { st: 'wait', day: '', why: '' }, { st: 'talk', day: T, why: '' }, { st: 'quoted', day: T, why: '' }] as StMark[]) expect(markOf(markRec(m))).toEqual(m);
    expect(markRec({ st: 'wait', day: '2027-01-04', why: ' รอ\n บอร์ด: อนุมัติ ' })).toEqual({ d: '2027-01-04', n: 'WAITING: รอ บอร์ด: อนุมัติ' });
    expect(markRec({ st: 'wait', day: '', why: 'ก'.repeat(500) }).n).toHaveLength('WAITING: '.length + WHY_MAX);
  });
  it('a text nobody wrote as a mark is none', () => {
    for (const n of ['', 'Waiting', 'waiting list', 'WAITINGLIST', 'talking', 'quoted', 'รอ']) expect(markOf({ d: T, n })).toBeNull();
    expect(markOf(undefined)).toBeNull();
  });
});

describe('custStatus: read from what is recorded', () => {
  it('nothing, a contact, a quotation, a result', () => {
    const S = state([deal('a'), deal('b'), deal('c'), deal('d'), deal('e'), deal('f'), deal('g')], {
      'b/CONTACT': { d: '2026-12-21', n: '' },
      'd/QUOTATION': { d: '2026-12-22', n: '' },
      'e/CLOSED DEAL': { d: '2026-12-23', n: ' yes ' },
      'f/CLOSED DEAL': { d: '2026-12-23', n: 'NO' },
      // a quotation planned for a later day is not sent yet
      'g/QUOTATION': { d: '2027-01-05', n: '' },
    });
    S.acts = { 'c/1': act('1', 'c', '2026-12-22') };
    const of = (id: string) => custStatus(S, S.deals[id], T);
    expect(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(of)).toEqual(['new', 'talk', 'talk', 'quoted', 'won', 'lost', 'talk']);
    S.docs = { 'b/q': doc('q', 'b', '2026-12-24T03:00:00.000Z') };
    expect(of('b')).toBe('quoted');
  });

  it('a contact date typed on the job is a contact, one still to come is not', () => {
    const S = state([deal('a', { contactDate: '2026-12-21' }), deal('b', { contactDate: T }), deal('c', { contactDate: '2027-01-05' })]);
    expect(['a', 'b', 'c'].map((id) => custStatus(S, S.deals[id], T))).toEqual(['talk', 'talk', 'new']);
  });

  it('a free note at CLOSE decides nothing: the old file wrote "รอ" and "Waiting List" there', () => {
    const S = state([deal('a'), deal('b')], {
      'a/CLOSED DEAL': { d: '2026-12-23', n: 'Waiting List' },
      'b/CLOSED DEAL': { d: '2026-12-23', n: 'รอ / กำลังตัดสินใจ' }, 'b/QUOTATION': { d: '2026-12-01', n: '' },
    });
    expect(custStatus(S, S.deals.a, T)).toBe('talk');
    expect(custStatus(S, S.deals.b, T)).toBe('quoted');
  });

  it('Waiting is said by a person, whatever is recorded, until a result is', () => {
    const S = state([deal('a'), deal('b'), deal('c'), deal('d')], {
      ['a/' + STATUS_KEY]: mark('wait'),
      ['b/' + STATUS_KEY]: mark('wait', '2027-01-04', 'รองบ'), 'b/QUOTATION': { d: '2026-12-01', n: '' },
      ['c/' + STATUS_KEY]: mark('wait'), 'c/CLOSED DEAL': { d: T, n: 'YES' },
      ['d/' + STATUS_KEY]: mark('wait'), 'd/CLOSED DEAL': { d: T, n: 'NO' },
    });
    expect(['a', 'b', 'c', 'd'].map((id) => custStatus(S, S.deals[id], T))).toEqual(['wait', 'wait', 'won', 'lost']);
  });

  it('back to talking holds until a later quotation', () => {
    const S = state([deal('a')], { 'a/QUOTATION': { d: '2026-12-10', n: '' }, ['a/' + STATUS_KEY]: mark('talk', '2026-12-20') });
    const st = () => custStatus(S, S.deals.a, T);
    expect(st()).toBe('talk');
    S.steps['a/QUOTATION'] = { d: '2026-12-20', n: '' }; // the same day: the person said it last
    expect(st()).toBe('talk');
    S.steps['a/QUOTATION'] = { d: '2026-12-21', n: '' };
    expect(st()).toBe('quoted');
    S.steps['a/QUOTATION'] = { d: '2026-12-10', n: '' };
    S.docs = { 'a/q': doc('q', 'a', '2026-12-22T03:00:00.000Z') }; // a quotation attached since
    expect(st()).toBe('quoted');
    // nothing else recorded: the word is still what was said
    expect(custStatus(state([deal('b')], { ['b/' + STATUS_KEY]: mark('talk', T) }), deal('b'), T)).toBe('talk');
  });

  it('a closed job is won or not', () => {
    const S = state([deal('a', { jobStatus: 'closed' }), deal('b', { jobStatus: 'closed' }), deal('c', { jobStatus: 'closed' })], {
      'a/CLOSED DEAL': { d: T, n: 'YES' }, 'b/QUOTATION': { d: T, n: '' }, ['c/' + STATUS_KEY]: mark('wait', '2027-01-04'),
    });
    expect(['a', 'b', 'c'].map((id) => custStatus(S, S.deals[id], T))).toEqual(['won', 'lost', 'lost']);
  });
});

describe('a joint quotation: its companies follow the payer', () => {
  const joint = () => {
    const S = state([deal('h'), deal('m1'), deal('m2'), deal('x')]);
    S.jqt = { h: { title: 'ร่วม', at: '2026-12-20T03:00:00.000Z', by: 'me' } };
    S.jqm = { 'h/m1': { share: null, pct: null, at: '1', by: 'me' }, 'h/m2': { share: null, pct: null, at: '2', by: 'me' } };
    return S;
  };
  const all = (S: SalesState) => ['h', 'm1', 'm2'].map((id) => custStatus(S, S.deals[id], T));
  it('the payer decides, one that said NO is out by itself', () => {
    const S = joint();
    expect(all(S)).toEqual(['new', 'new', 'new']);
    S.steps['m1/CONTACT'] = { d: '2026-12-21', n: '' }; // one company called: the quotation is being talked about
    expect(all(S)).toEqual(['talk', 'talk', 'talk']);
    S.docs = { 'h/q': doc('q', 'h', '2026-12-22T03:00:00.000Z') };
    expect(all(S)).toEqual(['quoted', 'quoted', 'quoted']);
    S.steps['h/' + STATUS_KEY] = mark('wait', '2027-01-04');
    expect(all(S)).toEqual(['wait', 'wait', 'wait']);
    S.steps['m2/CLOSED DEAL'] = { d: T, n: 'NO' };
    expect(all(S)).toEqual(['wait', 'wait', 'lost']);
    S.steps['h/CLOSED DEAL'] = { d: T, n: 'YES' };
    expect(all(S)).toEqual(['won', 'won', 'lost']);
    S.steps['h/CLOSED DEAL'] = { d: T, n: 'NO' };
    expect(all(S)).toEqual(['lost', 'lost', 'lost']);
  });
  it('one that said YES by itself is won, until something is said of the whole quotation', () => {
    const S = joint();
    S.steps['m1/CLOSED DEAL'] = { d: '2026-12-21', n: 'YES' };
    expect(all(S)).toEqual(['talk', 'won', 'talk']);
    // a person's word on the payer's row is about every company
    S.steps['h/' + STATUS_KEY] = mark('wait', '2027-01-04');
    expect(all(S)).toEqual(['wait', 'wait', 'wait']);
    S.steps['h/' + STATUS_KEY] = mark('talk', T);
    expect(all(S)).toEqual(['talk', 'talk', 'talk']);
    S.docs = { 'h/q': doc('q', 'h', '2026-12-22T03:00:00.000Z') };
    S.steps['h/' + STATUS_KEY] = mark('quoted', T);
    expect(all(S)).toEqual(['quoted', 'quoted', 'quoted']);
    // and so is the payer's answer
    S.steps['h/CLOSED DEAL'] = { d: T, n: 'NO' };
    expect(all(S)).toEqual(['lost', 'lost', 'lost']);
    expect(callDue(S, S.deals.m1, '2027-06-01')).toBeNull();
    S.steps['h/CLOSED DEAL'] = { d: T, n: 'YES' };
    expect(all(S)).toEqual(['won', 'won', 'won']);
    // closed without the payer's answer: the one that said YES was won, whatever the mark says
    delete S.steps['h/CLOSED DEAL'];
    for (const id of ['h', 'm1', 'm2']) S.deals[id] = { ...S.deals[id], jobStatus: 'closed' };
    expect(all(S)).toEqual(['lost', 'won', 'lost']);
  });
  it('who is counted as won and as lost follows the same words', () => {
    const S = joint(), res = () => ['h', 'm1', 'm2'].map((id) => custResult(S, S.deals[id], T));
    const st = () => {
      const x = salesStats(S, Object.values(S.deals), T);
      return [x.yes, x.no, x.decided, x.winRate];
    };
    ['m1', 'm2'].forEach((id) => (S.deals[id] = { ...S.deals[id], source: ['Event'] }));
    expect([res(), st()]).toEqual([['', '', ''], [0, 0, 0, 0]]);
    // the payer's YES is every company's, before anybody records it on each
    S.steps['h/CLOSED DEAL'] = { d: T, n: 'YES' };
    expect([res(), st()]).toEqual([['YES', 'YES', 'YES'], [2, 0, 2, 100]]);
    S.steps['m2/CLOSED DEAL'] = { d: T, n: 'NO' };
    expect([res(), st()]).toEqual([['YES', 'YES', 'NO'], [1, 1, 2, 50]]);
    expect(salesStats(S, Object.values(S.deals), T).bySource.Event).toMatchObject({ n: 2, yes: 1, decided: 2 });
    S.steps['h/CLOSED DEAL'] = { d: T, n: 'NO' };
    S.steps['m1/CLOSED DEAL'] = { d: T, n: 'YES' };
    expect([res(), st()]).toEqual([['NO', 'NO', 'NO'], [0, 2, 2, 0]]);
    // Waiting again: neither, though one had said YES
    S.steps['h/' + STATUS_KEY] = mark('wait');
    delete S.steps['h/CLOSED DEAL'];
    expect([res(), st()]).toEqual([['', '', 'NO'], [0, 1, 1, 0]]);
  });
  it("its money counts once, each company's part under that company's status", () => {
    const S = joint();
    S.docs = { 'h/q': doc('q', 'h', '2026-12-22T03:00:00.000Z', { amount: 90000, detected: 90000 }) };
    S.jqm!['h/m1'].share = 60000;
    const see = (attr = false, ids = ['h', 'm1', 'm2', 'x']) => {
      const by = statusSums(S, ids.map((id) => S.deals[id]), T, attr);
      return [CUST_STS.filter((k) => by[k].n || by[k].fc).map((k) => [k, by[k].n, by[k].fc]), countedFc(by)];
    };
    expect(see()).toEqual([[['new', 1, 0], ['quoted', 2, 90000]], 90000]);
    // one said NO: the others have the whole of it
    S.steps['m2/CLOSED DEAL'] = { d: T, n: 'NO' };
    expect(see()).toEqual([[['new', 1, 0], ['quoted', 1, 90000], ['lost', 1, 0]], 90000]);
    delete S.steps['m2/CLOSED DEAL'];
    S.steps['h/' + STATUS_KEY] = mark('wait');
    expect(see()).toEqual([[['new', 1, 0], ['wait', 2, 90000]], 0]);
    // one of them said YES by itself, before its payer did: counted, unless the whole is Waiting
    S.steps['m1/CLOSED DEAL'] = { d: T, n: 'YES' };
    expect(see()).toEqual([[['new', 1, 0], ['wait', 2, 90000]], 0]);
    delete S.steps['h/' + STATUS_KEY];
    expect(see()).toEqual([[['new', 1, 0], ['quoted', 1, 30000], ['won', 1, 60000]], 90000]);
    S.steps['h/' + STATUS_KEY] = mark('wait');
    // under a filter by person only the parts of the companies listed
    expect(see(true, ['m2'])).toEqual([[['wait', 1, 30000]], 0]);
    // no company in it yet: the payer's row holds the money, and is no customer
    S.jqm = {};
    expect(see(false, ['h'])).toEqual([[['wait', 0, 90000]], 0]);
  });
  it("its day is the payer's, and one contact answers it for the whole quotation", () => {
    const at = (steps: SalesState['steps'], t = T) => {
      const S = joint();
      ['h', 'm1', 'm2'].forEach((id) => (S.deals[id] = { ...S.deals[id], at: '2026-10-01T03:00:00.000Z' }));
      S.steps = { ['h/' + STATUS_KEY]: mark('wait', '2026-12-10'), ...steps };
      return ['h', 'm1', 'm2'].map((id) => [waitOf(S, S.deals[id], t)?.state, callDue(S, S.deals[id], t)]);
    };
    const day = { why: 'day', n: 19 }, called = { d: '2026-12-15', n: '' };
    // (the payer's row is not a customer: nobody is to be called there)
    expect(at({})).toEqual([['due', null], ['due', day], ['due', day]]);
    for (const id of ['h', 'm1', 'm2']) expect(at({ [id + '/CONTACT']: called })).toEqual([['used', null], ['used', null], ['used', null]]);
    // forgotten after that: 14 days from the last contact with any of them
    const late = { why: 'late', n: 15 };
    expect(at({ 'm1/CONTACT': { d: '2026-12-14', n: '' } })).toEqual([['used', null], ['used', late], ['used', late]]);
    // one that withdrew answers for nobody
    expect(at({ 'm2/CLOSED DEAL': { d: '2026-12-15', n: 'NO' } })).toEqual([['due', null], ['due', day], [undefined, null]]);
  });
});

describe('Forecast รวม: the first four, open or closed', () => {
  const S = state(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id, i) => deal(id, { forecast: 10 ** i, actual: id === 'd' || id === 'f' ? 3 : null, source: ['Event'], resp: i % 2 ? 'หมิว' : 'เอก', jobStatus: i > 5 ? 'closed' : 'open' })), {
    'b/CONTACT': { d: '2026-12-21', n: '' }, 'c/QUOTATION': { d: '2026-12-21', n: '' }, 'd/CLOSED DEAL': { d: T, n: 'YES' },
    ['e/' + STATUS_KEY]: mark('wait'), 'f/CLOSED DEAL': { d: T, n: 'NO' }, 'g/CLOSED DEAL': { d: T, n: 'YES' },
  });
  const all = Object.values(S.deals), by = statusSums(S, all, T);
  it('each status with its customers and their money', () => {
    expect(CUST_STS.map((k) => [k, by[k].n, by[k].fc])).toEqual([['new', 1, 1], ['talk', 1, 10], ['quoted', 1, 100], ['won', 2, 1001000], ['wait', 1, 10000], ['lost', 2, 10100000]]);
    expect(countedFc(by)).toBe(1001111);
  });
  it('nothing falls between: counted, Waiting and ไม่ได้งาน make the whole', () => {
    expect(countedFc(by) + by.wait.fc + by.lost.fc).toBe(moneySum(S, all).fc);
    const part = (xs: Deal[]) => countedFc(statusSums(S, xs, T));
    expect(part(all.filter((d) => d.jobStatus === 'open')) + part(all.filter((d) => d.jobStatus === 'closed'))).toBe(countedFc(by));
  });
  it('the figures of the year count it so: the total, its per cent, each person and channel; what came in stays whole', () => {
    const st = salesStats(S, all, T);
    expect(st.byStatus).toEqual(by);
    expect([st.forecast, st.actual, st.achieved, st.total, st.yes, st.no]).toEqual([1001111, 6, 0, 8, 2, 1]);
    expect([st.byResp['หมิว'].forecast, st.byResp['เอก'].forecast, st.byResp['หมิว'].actual, st.bySource.Event.forecast]).toEqual([10 + 1000, 1 + 100 + 1000000, 6, 1001111]);
    expect([st.bySource.Event.n, st.byResp['หมิว'].n]).toEqual([8, 4]);
  });
});

describe('waitDays: whose day is still to come, or has come', () => {
  it('open jobs of every year, a joint quotation once, the earliest first', () => {
    const S = state([deal('a'), deal('b', { year: '2568' }), deal('c'), deal('d'), deal('e', { jobStatus: 'closed' }), deal('h'), deal('m1'), deal('m2')], {
      ['a/' + STATUS_KEY]: mark('wait', '2027-01-04', 'รองบ'), ['b/' + STATUS_KEY]: mark('wait', '2026-12-20'), ['c/' + STATUS_KEY]: mark('wait'),
      // called since: answered
      ['d/' + STATUS_KEY]: mark('wait', '2026-12-20'), 'd/CONTACT': { d: '2026-12-21', n: '' },
      ['e/' + STATUS_KEY]: mark('wait', '2027-01-04'), ['h/' + STATUS_KEY]: mark('wait', T),
    });
    S.jqt = { h: { title: 'ร่วม', at: '2026-12-20T03:00:00.000Z', by: 'me' } };
    S.jqm = { 'h/m1': { share: null, pct: null, at: '1', by: 'me' }, 'h/m2': { share: null, pct: null, at: '2', by: 'me' } };
    expect(waitDays(S, T).map((x) => [x.d.id, x.day, x.why, x.due])).toEqual([['b', '2026-12-20', '', true], ['h', T, '', true], ['a', '2027-01-04', 'รองบ', false]]);
  });
});

describe('waitOf and callDue: Waiting is silent until its day', () => {
  const wait = (day: string, last = '') => state([deal('a', { at: '2026-10-01T03:00:00.000Z' })], { ['a/' + STATUS_KEY]: mark('wait', day, 'รองบ'), ...(last ? { 'a/CONTACT': { d: last, n: '' } } : {}) });
  const see = (S: SalesState, t = T) => ({ w: waitOf(S, S.deals.a, t)?.state, due: callDue(S, S.deals.a, t), n: overdueDays(S, S.deals.a, t) });
  it('no day yet, or a day ahead: nothing to do, however long ago the last contact was', () => {
    expect(see(wait('', '2026-10-02'))).toEqual({ w: 'none', due: null, n: null });
    expect(see(wait('2027-01-04', '2026-10-02'))).toEqual({ w: 'ahead', due: null, n: null });
    expect(waitOf(wait('2027-01-04'), wait('2027-01-04').deals.a, T)).toEqual({ day: '2027-01-04', why: 'รองบ', state: 'ahead' });
  });
  it('from its day on it is to be called, until somebody has', () => {
    expect(see(wait(T, '2026-10-02'))).toEqual({ w: 'due', due: { why: 'day', n: 0 }, n: 0 });
    expect(see(wait('2026-12-20', '2026-12-19'))).toEqual({ w: 'due', due: { why: 'day', n: 9 }, n: 9 });
    expect(see(wait('2026-12-20', '2026-12-20'))).toEqual({ w: 'used', due: null, n: null });
    expect(see(wait('2026-12-20', T))).toEqual({ w: 'used', due: null, n: null });
  });
  it('called on the day and forgotten after it: late 15 days after that call, as any customer', () => {
    expect(see(wait('2026-12-10', '2026-12-15')).due).toBeNull(); // 14 days
    expect(see(wait('2026-12-10', '2026-12-14')).due).toEqual({ why: 'late', n: 15 });
  });
  it('counts from the day it was added in Thailand, not in Greenwich', () => {
    // 15 Dec 01:30 in Bangkok, still the 14th there
    const S = state([deal('a', { at: '2026-12-14T18:30:00.000Z' })]);
    expect([overdueDays(S, S.deals.a, T), overdueDays(S, S.deals.a, '2026-12-30')]).toEqual([null, 15]);
  });
  it('only a Waiting customer has one', () => {
    const S = wait('2026-12-20');
    S.steps['a/CLOSED DEAL'] = { d: T, n: 'YES' };
    expect(waitOf(S, S.deals.a, T)).toBeNull();
    expect(waitOf(state([deal('b')]), deal('b'), T)).toBeNull();
  });
  it('the others as before: late after 14 days, not when lost or closed', () => {
    const old = { at: '2026-10-01T03:00:00.000Z' };
    const S = state([deal('a', old), deal('b', old), deal('c', old), deal('d', { ...old, jobStatus: 'closed' }), deal('e', old)], {
      'b/CONTACT': { d: '2026-12-14', n: '' }, 'c/CLOSED DEAL': { d: '2026-10-02', n: 'NO' }, 'e/CONTACT': { d: '2026-12-15', n: '' },
    });
    expect(['a', 'b', 'c', 'd', 'e'].map((id) => callDue(S, S.deals[id], T))).toEqual([{ why: 'late', n: 89 }, { why: 'late', n: 15 }, null, null, null]);
  });
});

describe('the status as a filter', () => {
  const S = () => state([deal('a'), deal('b'), deal('c'), deal('d'), deal('e'), deal('z', { jobStatus: 'closed' }), deal('y', { jobStatus: 'closed' })], {
    'b/CONTACT': { d: '2026-12-21', n: '' }, 'c/QUOTATION': { d: '2026-12-21', n: '' }, ['d/' + STATUS_KEY]: mark('wait', '2027-01-04'), 'e/CLOSED DEAL': { d: T, n: 'NO' }, 'z/CLOSED DEAL': { d: T, n: 'YES' },
  });
  const ids = (f: Partial<SalesFilterIn>) => filterDeals(S(), { year: '2569', job: 'open', ...f }, T).map((d) => d.id);
  it('keeps the rows of that status', () => {
    expect(CUST_STS.map((st) => ids({ st }).join())).toEqual(['a', 'b', 'c', '', 'd', 'e']);
    expect(ids({ job: '', st: 'won' })).toEqual(['z']);
  });
  it('a value that is none is dropped, an old quick view too: nothing hides rows without saying so', () => {
    expect(normSalesFilter({ year: '2569', st: 'wait' })).toEqual({ year: '2569', st: 'wait' });
    for (const st of ['', 'WAIT', 'x'] as unknown as 'wait'[]) expect(normSalesFilter({ year: '2569', st })).toEqual({ year: '2569' });
    for (const quick of ['notstarted', 'active', 'x'] as unknown as 'overdue'[]) expect(normSalesFilter({ year: '2569', quick })).toEqual({ year: '2569' });
    expect(normSalesFilter({ year: '2569', quick: 'overdue' }).quick).toBe('overdue');
  });
  it('is about open work: the ปิดงาน tab does not read it, the counts in the pickers do', () => {
    const s = S(), F = normSalesFilter({ year: '2569', st: 'wait' });
    expect(closedTabRows(s, F, T).map((d) => d.id).sort()).toEqual(['y', 'z']);
    expect(liveCount(s, normSalesFilter({ year: '2569', st: 'talk' }), 'resp', null, 'open', T)).toBe(1);
    expect(liveCount(s, F, 'resp', null, 'closed', T)).toBe(2);
    // สรุปผู้บริหาร has no such filter: what was worked for is not narrowed by one left over
    expect(workCardRows(s, F, T).some((d) => d.id === 'z')).toBe(true);
    expect(tableFilter(F)).toEqual({ st: 'wait' });
  });
});

describe('the table without those Waiting', () => {
  const S = () => state([deal('a'), deal('w', { source: ['งานแสดงสินค้า'] }), deal('v', { source: ['งานแสดงสินค้า'] })], { ['w/' + STATUS_KEY]: mark('wait', '2027-01-04') });
  it('they have a tab of their own: neither its rows nor the counts of its filters have them', () => {
    const s = S(), F = normSalesFilter({ year: '2569' });
    expect(filterDeals(s, { year: '2569', job: 'open', noWait: true }, T).map((d) => d.id)).toEqual(['a', 'v']);
    expect(liveCount(s, F, 'resp', null, 'open', T)).toBe(2);
    expect(monthCounts(s, F, 'added', 2026, 'open', T).reduce((a, n) => a + n, 0)).toBe(2);
    const source = trackerFields(s, F, { yearDeals: Object.values(s.deals), job: 'open', me: '', today: T }).find((f) => f.key === 'source')!;
    expect(source.options.find((o) => o.v === 'งานแสดงสินค้า')?.n).toBe(1);
  });
  it('the other pages read every job of the year, as before', () => {
    expect(filterDeals(S(), { year: '2569' }, T)).toHaveLength(3);
    expect(liveCount(S(), normSalesFilter({ year: '2569' }), 'resp', null, '', T)).toBe(3);
  });
});

describe('the one line of a job elsewhere', () => {
  it('its status, and what goes with it', () => {
    const S = state([deal('a'), deal('b'), deal('c'), deal('d', { jobStatus: 'closed' })], {
      'a/QUOTATION': { d: '2026-12-21', n: '' }, ['b/' + STATUS_KEY]: mark('wait', '2027-01-04', 'รองบ'), ['c/' + STATUS_KEY]: mark('wait'), 'd/CLOSED DEAL': { d: T, n: 'YES' },
    });
    expect(['a', 'b', 'c', 'd'].map((id) => trackerStatus(S, S.deals[id], T))).toEqual(['เสนอราคา | ขั้นล่าสุด QUOTATION', 'Waiting | ติดต่อใหม่ 4 ม.ค. 2570', 'Waiting | ยังไม่ใส่วันติดต่อ', 'ปิดงาน | ผล YES']);
    // a day that was answered is not one to come
    S.steps['b/' + STATUS_KEY] = mark('wait', '2026-12-20');
    S.steps['b/CONTACT'] = { d: '2026-12-21', n: '' };
    expect(trackerStatus(S, S.deals.b, T)).toBe('Waiting | ยังไม่ใส่วันใหม่');
  });
  it('a job closed without an answer is ปิดงาน: nobody said it was lost', () => {
    const S = state([deal('a'), deal('b', { jobStatus: 'closed' }), deal('c', { jobStatus: 'closed' }), deal('d', { jobStatus: 'closed' })], {
      'a/QUOTATION': { d: '2026-12-21', n: '' }, 'b/CLOSED DEAL': { d: T, n: 'YES' }, 'c/CLOSED DEAL': { d: T, n: 'no' }, 'd/CLOSED DEAL': { d: T, n: 'รอ' },
    });
    expect(['a', 'b', 'c', 'd'].map((id) => statusWord(S, S.deals[id], T))).toEqual(['เสนอราคา', 'ได้งาน', 'ไม่ได้งาน', 'ปิดงาน']);
    expect(['a', 'b', 'c', 'd'].map((id) => custResult(S, S.deals[id], T))).toEqual(['', 'YES', 'NO', '']);
  });
});
