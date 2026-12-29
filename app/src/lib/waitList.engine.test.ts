/**
 * What the tab Waiting saves, in the engine: one day for several customers at once, "ติดต่อแล้ว" (the contact and what comes
 * after it, as one), its "เลิกทำ", and a new cycle, which ends the reminder of the job it continues. Made-up customers; an
 * engine with no team, and one signed in with rights on its own work only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STATUS_KEY, type CustSt } from './custStatus';
import { GccEngine } from './engine';
import { custStatus, lastContact, waitOf } from './sales';
import { shown } from './sep';
import { memoryStore } from './storage';
import { waitDeals, waitRows, waitSlots } from './waitList';
import type { CapSet } from './caps';
import type { Session } from './teamSync';

const T = '2026-12-29';
beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Bangkok');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${T}T03:00:00Z`));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const mk = () => {
  const e = new GccEngine();
  e.store = memoryStore();
  return e;
};
const job = (e: GccEngine, client: string, p = {}) => e.addDeal({ client, year: '2569', section: 'TGO', resp: 'มาลี', ...p })!.id;
/** A Waiting customer to be contacted on `day` ('' none yet). */
const waiting = (e: GccEngine, client: string, day = '', why = '') => {
  const id = job(e, client);
  e.sales.steps[`${id}/${STATUS_KEY}`] = { d: day, n: why ? 'WAITING: ' + why : 'WAITING' };
  return id;
};
/** A closed job kept to be asked again on `day`; won, unless it is said not to be. */
const kept = (e: GccEngine, client: string, day: string, won = true) => {
  const id = job(e, client);
  e.setStep(id, 'CLOSED DEAL', { d: '2026-12-01', n: won ? 'YES' : 'NO' });
  e.updateDeal(id, { jobStatus: 'closed', recontact: '2027-06-01' });
  e.sales.deals[id].recontact = day; // (one that has come was set before today)
  return id;
};
const st = (e: GccEngine, id: string): CustSt => custStatus(e.sales, e.sales.deals[id], T);
const day = (e: GccEngine, id: string) => waitOf(e.sales, e.sales.deals[id], T);
const again = (e: GccEngine, id: string) => e.sales.deals[id].recontact || '';
const said = (e: GccEngine, id: string) => Object.values(e.sales.log).filter((l) => l.deal === id).sort((a, b) => a.at.localeCompare(b.at)).map((l) => shown([l.action, l.detail].filter(Boolean).join(': ')));
const acts = (e: GccEngine, id: string) => Object.values(e.sales.acts || {}).filter((a) => a.deal === id).map((a) => [a.d, a.type, a.note]);
const due = (e: GccEngine) => waitSlots(waitRows(e.sales, waitDeals(e.sales, T), T), T).due.rows.map((r) => r.d.client);

describe('one day for several customers at once', () => {
  it('sets it for the Waiting ones and for the reminders of closed jobs, keeps what each waits for, and says it in each history', () => {
    const e = mk(), a = waiting(e, 'ก'), b = waiting(e, 'ข', '2026-12-20', 'รองบประมาณ'), k = kept(e, 'ค', '2026-12-28');
    const v = e.getVersion();
    const u = e.setWaitDay([a, b, k], '2027-01-29')!;
    expect(u.st.length + u.kept.length).toBe(3);
    expect(day(e, a)).toEqual({ day: '2027-01-29', why: '', state: 'ahead' });
    expect(day(e, b)).toEqual({ day: '2027-01-29', why: 'รองบประมาณ', state: 'ahead' });
    expect([again(e, k), e.sales.deals[k].jobStatus, st(e, k)]).toEqual(['2027-01-29', 'closed', 'won']);
    expect([a, b, k].map((id) => said(e, id).at(-1))).toEqual([
      'เปลี่ยนสถานะ: Waiting | ติดต่อใหม่ 29 ม.ค. 2570', 'เปลี่ยนสถานะ: Waiting | ติดต่อใหม่ 29 ม.ค. 2570 | รองบประมาณ', 'แก้ไข: ติดต่อใหม่ 29 ม.ค. 2570',
    ]);
    // one change of the page, however many they are
    expect(e.getVersion()).toBe(v + 1);
  });
  it('leaves everyone else alone: a customer talked to, a closed job that is not kept, a job that is gone', () => {
    const e = mk(), t = job(e, 'ก'), c = job(e, 'ข'), w = waiting(e, 'ค');
    e.setCustStatus(t, 'talk');
    e.updateDeal(c, { jobStatus: 'closed' });
    const u = e.setWaitDay([t, c, 'nope', w], '2027-01-29')!;
    expect(u.st.map((x) => x.id)).toEqual([w]);
    expect(u.kept).toEqual([]);
    expect([st(e, t), again(e, c)]).toEqual(['talk', '']);
  });
  it('writes nothing for a day that is not one or has passed, nor where the day is that already', () => {
    const e = mk(), a = waiting(e, 'ก', '2027-01-29');
    const v = e.getVersion();
    expect([e.setWaitDay([a], '2027-02-30'), e.setWaitDay([a], '2026-12-28'), e.setWaitDay([a], ''), e.setWaitDay([a], '2027-01-29')]).toEqual([null, null, null, null]);
    expect([day(e, a)!.day, e.getVersion()]).toEqual(['2027-01-29', v]);
  });
  it('เลิกทำ puts back every one, but for one changed since', () => {
    const e = mk(), a = waiting(e, 'ก'), b = waiting(e, 'ข', '2026-12-20', 'รองบประมาณ'), k = kept(e, 'ค', '2026-12-28'), l = kept(e, 'ง', '2026-12-27');
    const u = e.setWaitDay([a, b, k, l], '2027-01-29')!;
    e.setCustStatus(a, 'wait', { day: '2027-03-01' });
    e.updateDeal(l, { recontact: '2027-04-01' });
    expect(e.undoWait(u)).toBe(2);
    expect([day(e, a)!.day, day(e, b), again(e, k), again(e, l)]).toEqual(['2027-03-01', { day: '2026-12-20', why: 'รองบประมาณ', state: 'due' }, '2026-12-28', '2027-04-01']);
    // once
    expect(e.undoWait(u)).toBe(0);
  });
  it('passes by what the account may not change, without a refusal', () => {
    const e = mk(), a = waiting(e, 'ก', '2026-12-20'), b = waiting(e, 'ข', '2026-12-20'), k = kept(e, 'ค', '2026-12-28');
    e.sales.deals[b].resp = 'สมชาย';
    e.teamCfg = { url: 'https://script.google.com/macros/s/AKfycbyFake/exec', key: '', seq: 0, mode: 'accounts', u: 'mali' };
    e.session = { url: e.teamCfg.url, u: 'mali', name: 'มาลี', role: 'own', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'own', caps: { 'view.sales': 'all', 'view.money': 'all', 'edit.deal': 'own' } as CapSet } as Session;
    const u = e.setWaitDay([a, b, k], '2027-01-29')!;
    expect([u.st.map((x) => x.id), u.kept.map((x) => x.id)]).toEqual([[a], [k]]);
    expect([day(e, b)!.day, e.teamNote || '']).toEqual(['2026-12-20', '']);
  });
});

describe('"ติดต่อแล้ว": the contact and what comes after it, saved as one', () => {
  const CALL = { type: 'call' as const, note: 'ขอคุยอีกครั้งหลังปีใหม่' };
  it('waits on, until another day', () => {
    const e = mk(), a = waiting(e, 'ก', '2026-12-20', 'รองบประมาณ');
    expect(due(e)).toEqual(['ก']);
    const v = e.getVersion();
    const u = e.contacted(a, CALL, { to: 'wait', day: '2027-01-15', why: 'รองบประมาณ' });
    expect(u).not.toBeNull();
    expect(acts(e, a)).toEqual([[T, 'call', 'ขอคุยอีกครั้งหลังปีใหม่']]);
    expect([day(e, a), lastContact(e.sales, e.sales.deals[a], T), due(e)]).toEqual([{ day: '2027-01-15', why: 'รองบประมาณ', state: 'ahead' }, T, []]);
    expect(e.getVersion()).toBe(v + 1);
    // and back: the day that had come, and no contact
    expect(e.undoWait(u!)).toBe(1);
    expect([day(e, a), acts(e, a), due(e)]).toEqual([{ day: '2026-12-20', why: 'รองบประมาณ', state: 'due' }, [], ['ก']]);
  });
  it('is talked to again, quoted, won or lost: out of the list, and the contact is on record', () => {
    const e = mk(), to = ['talk', 'quoted', 'won', 'lost'] as const;
    const ids = to.map((k) => waiting(e, k, '2026-12-20'));
    const us = to.map((k, i) => e.contacted(ids[i], { type: 'meet', note: '' }, { to: k })!);
    expect(ids.map((id) => st(e, id))).toEqual([...to]);
    expect(ids.map((id) => acts(e, id))).toEqual(to.map(() => [[T, 'meet', '']]));
    expect(due(e)).toEqual([]);
    expect(us.map((u) => e.undoWait(u))).toEqual([1, 1, 1, 1]);
    expect(due(e)).toEqual(['lost', 'quoted', 'talk', 'won']);
    expect(ids.flatMap((id) => acts(e, id))).toEqual([]);
  });
  it('a closed job that is kept: reminded again on another day, or no more', () => {
    const e = mk(), a = kept(e, 'ก', '2026-12-20'), b = kept(e, 'ข', '2026-12-21', false);
    const u = e.contacted(a, CALL, { again: '2027-12-01' })!, w = e.contacted(b, CALL, { again: '' })!;
    expect([again(e, a), again(e, b), due(e)]).toEqual(['2027-12-01', '', []]);
    expect([acts(e, a).length, acts(e, b).length, st(e, a), e.sales.deals[a].jobStatus]).toEqual([1, 1, 'won', 'closed']);
    expect([e.undoWait(u), e.undoWait(w)]).toEqual([1, 1]);
    expect([again(e, a), again(e, b), acts(e, a), acts(e, b)]).toEqual(['2026-12-20', '2026-12-21', [], []]);
  });
  it('writes nothing at all where what comes after cannot be written: a day that is not after today, somebody else changed it meanwhile', () => {
    const e = mk(), a = waiting(e, 'ก', '2026-12-20'), k = kept(e, 'ข', '2026-12-20');
    // (today is done with this contact: nobody would be reminded on it)
    for (const day of ['2026-12-01', T]) {
      expect(e.contacted(a, CALL, { to: 'wait', day }), day).toBeNull();
      expect(e.contacted(k, CALL, { again: day }), day).toBeNull();
    }
    e.updateDeal(k, { jobStatus: 'open' });
    expect(e.contacted(k, CALL, { again: '2027-12-01' })).toBeNull();
    expect([acts(e, a), acts(e, k), day(e, a)!.day]).toEqual([[], [], '2026-12-20']);
  });
});

describe('"เลิกทำ" of a contact', () => {
  it('leaves everything where something has been recorded since: a quotation, a result', () => {
    const e = mk(), a = waiting(e, 'ก', '2026-12-20'), b = waiting(e, 'ข', '2026-12-20');
    const [u, w] = [a, b].map((id) => e.contacted(id, { type: 'call', note: '' }, { to: 'talk' })!);
    e.setStep(a, 'QUOTATION', { d: T, n: '' });
    e.setStep(b, 'CLOSED DEAL', { d: T, n: 'YES' });
    expect([e.undoWait(u), e.undoWait(w)]).toEqual([0, 0]);
    expect([st(e, a), acts(e, a).length, st(e, b), acts(e, b).length]).toEqual(['quoted', 1, 'won', 1]);
  });
  it('an account that may not delete one keeps it; the customer goes back, and nothing is refused', () => {
    const e = mk(), a = waiting(e, 'ก', '2026-12-20', 'รองบประมาณ');
    e.teamCfg = { url: 'https://script.google.com/macros/s/AKfycbyFake/exec', key: '', seq: 0, mode: 'accounts', u: 'mali' };
    e.session = { url: e.teamCfg.url, u: 'mali', name: 'มาลี', role: 'own', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'own', caps: { 'view.sales': 'all', 'view.money': 'all', 'edit.deal': 'all' } as CapSet } as Session;
    const u = e.contacted(a, { type: 'call', note: 'คุยแล้ว' }, { to: 'talk' })!;
    expect(e.undoWait(u)).toBe(1);
    expect([st(e, a), acts(e, a), e.teamNote || '']).toEqual(['wait', [[T, 'call', 'คุยแล้ว']], '']);
  });
});

describe('"เลิกทำ" of a contact alone: what came after it was so already (somebody had just saved the same)', () => {
  const own = (e: GccEngine) => {
    e.teamCfg = { url: 'https://script.google.com/macros/s/AKfycbyFake/exec', key: '', seq: 0, mode: 'accounts', u: 'mali' };
    e.session = { url: e.teamCfg.url, u: 'mali', name: 'มาลี', role: 'own', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'own', caps: { 'view.sales': 'all', 'view.money': 'all', 'edit.deal': 'all' } as CapSet } as Session;
  };
  it('takes the contact away, and nothing else', () => {
    const e = mk(), a = waiting(e, 'ก', '2027-01-15', 'รองบประมาณ'), k = kept(e, 'ข', '2027-12-01');
    const u = e.contacted(a, { type: 'call', note: '' }, { to: 'wait', day: '2027-01-15', why: 'รองบประมาณ' })!, w = e.contacted(k, { type: 'call', note: '' }, { again: '2027-12-01' })!;
    expect([acts(e, a).length, acts(e, k).length]).toEqual([1, 1]);
    expect([e.undoWait(u), e.undoWait(w)]).toEqual([1, 1]);
    expect([acts(e, a), acts(e, k), day(e, a), again(e, k)]).toEqual([[], [], { day: '2027-01-15', why: 'รองบประมาณ', state: 'ahead' }, '2027-12-01']);
  });
  it('is not done where the account may not delete one', () => {
    const e = mk(), a = waiting(e, 'ก', '2027-01-15');
    own(e);
    const u = e.contacted(a, { type: 'call', note: '' }, { to: 'wait', day: '2027-01-15' })!;
    expect([e.undoWait(u), acts(e, a).length, e.teamNote || '']).toEqual([0, 1, '']);
  });
});

describe('a reminder that is changed or let go of without a contact', () => {
  it('another day, or none, and back', () => {
    const e = mk(), a = kept(e, 'ก', '2027-03-01');
    const u = e.setAgain(a, '')!;
    expect(again(e, a)).toBe('');
    expect(e.undoWait(u)).toBe(1);
    expect(again(e, a)).toBe('2027-03-01');
    expect([e.setAgain(a, '2027-03-01'), e.setAgain(a, '2026-01-01')]).toEqual([null, null]);
  });
});

describe('เปิดรอบใหม่ ends the reminder of the job it continues', () => {
  it('the closed job has no day any more, and nothing else of it changes', () => {
    const e = mk(), a = kept(e, 'ก', '2026-12-20');
    const { recontact: _day, ...before } = structuredClone(e.sales.deals[a]);
    const n = e.newCycle(a, '2570')!;
    expect(n).toMatchObject({ year: '2570', from: a, jobStatus: 'open' });
    expect(e.sales.deals[a]).toEqual(before);
    expect(due(e)).toEqual([]);
    expect(said(e, a).at(-1)).toBe('เปิดรอบใหม่ปี 2570');
  });
  it('one that is refused leaves it as it is', () => {
    const e = mk(), a = kept(e, 'ก', '2026-12-20');
    expect(e.newCycle(a, '2569')).toBeNull();
    expect(again(e, a)).toBe('2026-12-20');
  });
  it('the contact it came of is saved with it, or not at all', () => {
    const e = mk(), a = kept(e, 'ก', '2026-12-20'), met = { type: 'call' as const, note: 'ทำต่อปีหน้า' };
    expect(e.newCycle(a, '2569', met)).toBeNull();
    expect(acts(e, a)).toEqual([]);
    const v = e.getVersion(), n = e.newCycle(a, '2570', met)!;
    expect([acts(e, a), acts(e, n.id), again(e, a), e.getVersion()]).toEqual([[[T, 'call', 'ทำต่อปีหน้า']], [], '', v + 1]);
  });
});
