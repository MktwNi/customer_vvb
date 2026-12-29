/**
 * A customer's status in the engine, end to end with the real team script (team-sync/Code.gs in the simulator): what each
 * pick records, "เลิกทำ", the history line, a quotation after "back to talking", two browsers on one job, who may do it, the
 * company's stage in แผนติดต่อ, and the CSV.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { STATUS_KEY, type CustSt } from './custStatus';
import { GccEngine } from './engine';
import { custStatus, filterDeals, stepOf, waitOf } from './sales';
import { shown } from './sep';
import { memoryStore } from './storage';
import type { Role } from './teamSync';
import type { Company, Dataset, RoundRaw } from './types';

vi.setConfig({ testTimeout: 30000 });
const URL = 'https://script.google.com/macros/s/cs/exec';
const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(DATA + '/' + f, 'utf8'));

const LS = new Map<string, Map<string, string>>();
let cur = '';
const ls = () => LS.get(cur) || (LS.set(cur, new Map()), LS.get(cur)!);
vi.stubGlobal('localStorage', {
  getItem: (k: string) => ls().get(k) ?? null,
  setItem: (k: string, v: string) => void ls().set(k, String(v)),
  removeItem: (k: string) => void ls().delete(k),
});

const T0 = new Date('2026-12-29T03:00:00Z'), T = '2026-12-29';
let base: Dataset, R: RoundRaw[], sim: GasSim;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(T0);
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const rows = g.rows.slice(0, 60);
  const ids = new Set(rows.map((r: unknown[]) => r[0]));
  base = { asOf: g.asOf, dicts: g.dicts, rows, cdicts: c.dicts, certs: c.rows.filter((r: unknown[]) => ids.has(r[0])), source: 'file' };
  R = json('rounds.json');
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open: GccEngine[] = [];
afterEach(() => {
  open.splice(0).forEach((e) => e.dispose());
  LS.clear();
  vi.setSystemTime(T0);
});
function mk(browser: string): GccEngine {
  const raw = new GccEngine();
  raw.homeTeam = '';
  raw.base = structuredClone(base);
  raw.R = R.map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  raw.ref = T;
  raw.store = memoryStore();
  raw.rebuild();
  raw.loading = false;
  raw.transport = raw.fileTransport = async (_u: string, body: Record<string, unknown>) => sim.post(body) as Record<string, unknown>;
  const e = new Proxy(raw, {
    get(t, p) {
      cur = browser;
      const v = Reflect.get(t, p, t);
      return typeof v === 'function' ? (...a: unknown[]) => ((cur = browser), (v as (...x: unknown[]) => unknown).apply(t, a)) : v;
    },
  });
  open.push(e);
  return e;
}
const tick = () => new Promise<void>((r) => setImmediate(r));
async function settle(...es: GccEngine[]) {
  for (let i = 0; i < 3; i++)
    for (const e of es) {
      await e.teamSyncNow();
      await tick();
    }
}
async function lead() {
  sim = createGasSim({ teamKey: '', kdfIter: 1000 });
  sim.setup();
  const L = mk('L');
  expect(await L.teamOpen(URL)).toBe('setup');
  await L.teamClaim(sim.ownerCode()!, 'lead', 'หัวหน้า', 'lead-pass-123');
  return L;
}
async function member(L: GccEngine, u: string, name: string, role: Role) {
  const { temp } = await L.adminCreate({ u, name, role });
  const M = mk(u);
  expect(await M.teamOpen(URL)).toBe('accounts');
  await M.teamLogin(u, temp, true);
  await M.teamChangePassword('', u + '-pass-123');
  await settle(M);
  return M;
}
/** An engine with no team: the rules of what a pick records need no script. */
const solo = () => mk('S');
const co = (e: GccEngine, i = 0): Company => e.B.companies.filter((c) => !e.dealsOf(c.id).length)[i];
const job = (e: GccEngine, name = 'ทดลอง') => e.addDeal({ client: name, year: '2569', section: 'TGO', resp: 'หัวหน้า' })!.id;
const st = (e: GccEngine, id: string): CustSt => custStatus(e.sales, e.sales.deals[id], T);
const steps = (e: GccEngine, id: string) => Object.fromEntries(Object.entries(e.sales.steps).filter(([k]) => k.startsWith(id + '/')).map(([k, v]) => [k.slice(id.length + 1), v]));
const said = (e: GccEngine, id: string) => Object.values(e.sales.log).filter((l) => l.deal === id && l.action === 'เปลี่ยนสถานะ').sort((a, b) => a.at.localeCompare(b.at)).map((l) => shown(l.detail));
const pdf = (n = 'q.pdf') => new File([new Uint8Array([37, 80, 68, 70])], n, { type: 'application/pdf' });
const quote = (e: GccEngine, id: string) => e.attachDoc(id, pdf(), { kind: 'quotation', amount: 1000, target: 'forecast', basis: 'total', detected: 1000, docNo: 'QT-1', docDate: '', stage: 'QUOTATION' });

describe('what a pick records', () => {
  it('กำลังคุย and เสนอราคา on a job with nothing: the step itself, dated today', () => {
    const e = solo(), a = job(e, 'ก'), b = job(e, 'ข');
    expect(st(e, a)).toBe('new');
    // (the result and the mark, which decide a status, are always in it: "เลิกทำ" asks whether they stand as the pick left them)
    expect(e.setCustStatus(a, 'talk')).toEqual({ id: a, from: 'new', to: 'talk', rec: [{ k: 'CONTACT', was: null, now: { d: T, n: '' } }, { k: 'CLOSED DEAL', was: null, now: null }, { k: STATUS_KEY, was: null, now: null }] });
    expect([st(e, a), steps(e, a)]).toEqual(['talk', { CONTACT: { d: T, n: '' } }]);
    e.setCustStatus(b, 'quoted');
    expect([st(e, b), steps(e, b)]).toEqual(['quoted', { QUOTATION: { d: T, n: '' } }]);
    expect(said(e, a)).toEqual(['จาก ยังไม่เริ่ม เป็น กำลังคุย']);
  });
  it('Waiting: the day and what it waits for, in one record; picking it again changes them', () => {
    const e = solo(), a = job(e);
    e.setCustStatus(a, 'talk');
    e.setCustStatus(a, 'wait', { day: '2027-01-04', why: ' รองบ\nประมาณปีหน้า ' });
    expect(steps(e, a)).toEqual({ CONTACT: { d: T, n: '' }, [STATUS_KEY]: { d: '2027-01-04', n: 'WAITING: รองบ ประมาณปีหน้า' } });
    expect(waitOf(e.sales, e.sales.deals[a], T)).toEqual({ day: '2027-01-04', why: 'รองบ ประมาณปีหน้า', state: 'ahead' });
    e.setCustStatus(a, 'wait', { day: '2027-02-01', why: '' });
    expect(steps(e, a)[STATUS_KEY]).toEqual({ d: '2027-02-01', n: 'WAITING' });
    // the same again writes nothing
    expect(e.setCustStatus(a, 'wait', { day: '2027-02-01' })).toBeNull();
    expect(said(e, a)).toEqual(['จาก ยังไม่เริ่ม เป็น กำลังคุย', 'จาก กำลังคุย เป็น Waiting | ติดต่อใหม่ 4 ม.ค. 2570 | รองบ ประมาณปีหน้า', 'Waiting | ติดต่อใหม่ 1 ก.พ. 2570']);
  });
  it('a day that is not one is not written', () => {
    const e = solo(), a = job(e);
    expect(e.setCustStatus(a, 'wait', { day: '2027-02-30' })).toBeNull();
    expect(e.setCustStatus(a, 'wait', { day: 'พรุ่งนี้' })).toBeNull();
    expect(steps(e, a)).toEqual({});
  });
  it('of one who waits already, what it waits for can change alone: the day it has stays, also one that has passed', () => {
    const e = solo(), a = job(e);
    e.sales.steps[`${a}/${STATUS_KEY}`] = { d: '2026-12-01', n: 'WAITING: รองบ' };
    expect(e.setCustStatus(a, 'wait', { day: '2026-12-01', why: 'รอผู้บริหาร' })).not.toBeNull();
    expect(steps(e, a)[STATUS_KEY]).toEqual({ d: '2026-12-01', n: 'WAITING: รอผู้บริหาร' });
    // another day that has passed is still none
    expect(e.setCustStatus(a, 'wait', { day: '2026-12-02', why: 'รอผู้บริหาร' })).toBeNull();
  });
  it('a day typed for Waiting has no say in another status', () => {
    const e = solo(), a = job(e);
    expect(e.setCustStatus(a, 'talk', { day: '2026-01-01' })).not.toBeNull();
    expect(st(e, a)).toBe('talk');
  });
  it('back from Waiting: what was recorded says the rest', async () => {
    const e = solo(), a = job(e, 'ก'), b = job(e, 'ข'), c = job(e, 'ค');
    e.setCustStatus(a, 'talk');
    await quote(e, b);
    for (const id of [a, b, c]) e.setCustStatus(id, 'wait', { day: '2027-01-04' });
    e.setCustStatus(a, 'talk');
    expect(steps(e, a)).toEqual({ CONTACT: { d: T, n: '' } });
    e.setCustStatus(b, 'quoted');
    expect(Object.keys(steps(e, b))).toEqual(['QUOTATION']);
    e.setCustStatus(c, 'talk'); // nothing was recorded: the contact is
    expect(steps(e, c)).toEqual({ CONTACT: { d: T, n: '' } });
    expect([st(e, a), st(e, b), st(e, c)]).toEqual(['talk', 'quoted', 'talk']);
  });
  it('back to talking over a quotation holds, until the next quotation goes out', async () => {
    const e = solo(), a = job(e, 'ก'), b = job(e, 'ข');
    await quote(e, a);
    e.setCustStatus(a, 'talk');
    expect(steps(e, a)[STATUS_KEY]).toEqual({ d: T, n: 'TALKING' });
    expect(st(e, a)).toBe('talk');
    // its note corrected, or the day it had gone out: still the old quotation
    e.setStep(a, 'QUOTATION', { d: stepOf(e.sales, a, 'QUOTATION').d, n: 'แก้คำผิด' });
    expect(st(e, a)).toBe('talk');
    const c = job(e, 'ค');
    e.setStep(c, 'QUOTATION', { d: '2026-12-01', n: '' });
    e.setCustStatus(c, 'talk');
    e.setStep(c, 'QUOTATION', { d: '2026-12-05', n: '' });
    expect(st(e, c)).toBe('talk');
    await quote(e, a); // sent again, the same day
    expect([st(e, a), steps(e, a)[STATUS_KEY]]).toEqual(['quoted', undefined]);
    // the step dated by hand does the same
    e.setStep(b, 'QUOTATION', { d: '2026-12-01', n: '' });
    e.setCustStatus(b, 'talk');
    e.setStep(b, 'QUOTATION', { d: T, n: '' });
    expect([st(e, b), steps(e, b)]).toEqual(['quoted', { QUOTATION: { d: T, n: '' } }]);
  });
  it('a quotation planned for a later day is sent today', () => {
    const e = solo(), a = job(e);
    e.setStep(a, 'QUOTATION', { d: '2027-01-10', n: 'นัดส่ง' });
    expect(st(e, a)).toBe('talk');
    e.setCustStatus(a, 'quoted');
    expect([st(e, a), steps(e, a)]).toEqual(['quoted', { QUOTATION: { d: T, n: 'นัดส่ง' } }]);
  });
  it('a result is taken back; a free note at CLOSE stays', () => {
    const e = solo(), a = job(e, 'ก'), b = job(e, 'ข');
    e.setStep(a, 'CLOSED DEAL', { d: '2026-12-20', n: 'NO' });
    e.setStep(b, 'CLOSED DEAL', { d: '2026-12-20', n: 'รอผู้บริหาร' });
    e.setCustStatus(a, 'wait', { day: '2027-01-04' });
    e.setCustStatus(b, 'wait', { day: '2027-01-04' });
    expect(steps(e, a)).toEqual({ [STATUS_KEY]: { d: '2027-01-04', n: 'WAITING' } });
    expect(stepOf(e.sales, b, 'CLOSED DEAL')).toEqual({ d: '2026-12-20', n: 'รอผู้บริหาร' });
    expect([st(e, a), st(e, b)]).toEqual(['wait', 'wait']);
    // a result recorded afterwards wins over the mark, which waits under it
    e.setStep(a, 'CLOSED DEAL', { d: T, n: 'YES' });
    expect(st(e, a)).toBe('won');
  });
  /** A payer's row and one company of its joint quotation. */
  const joint = (e: GccEngine) => {
    const h = job(e, 'ผู้จ่าย'), m = job(e, 'บริษัทร่วม');
    e.sales.jqt = { [h]: { title: 'ร่วม', at: '1', by: '' } };
    e.sales.jqm = { [`${h}/${m}`]: { share: null, pct: null, at: '1', by: '' } };
    return { h, m };
  };
  it("a closed job, a joint quotation's company and a job that is gone have no status to pick", () => {
    const e = solo(), a = job(e, 'ก'), { h, m } = joint(e);
    e.updateDeal(a, { jobStatus: 'closed' });
    expect([a, m, 'nope'].map((id) => e.setCustStatus(id, 'talk'))).toEqual([null, null, null]);
    expect([a, m, 'nope'].map((id) => e.pickResult(id, 'won'))).toEqual([null, null, null]);
    expect([steps(e, a), steps(e, m)]).toEqual([{}, {}]);
    expect(e.setCustStatus(h, 'wait', { day: '2027-01-04' })).not.toBeNull();
    expect([st(e, h), st(e, m)]).toEqual(['wait', 'wait']);
  });
  it('the result it has already keeps its day', () => {
    const e = solo(), a = job(e);
    e.setStep(a, 'CLOSED DEAL', { d: '2026-12-20', n: 'YES' });
    expect(e.pickResult(a, 'won')).toBeNull();
    expect(steps(e, a)).toEqual({ 'CLOSED DEAL': { d: '2026-12-20', n: 'YES' } });
  });
  it('a joint quotation won before, of whose companies each has its YES: talked about again, then quoted again, all of it', async () => {
    const e = solo(), { h, m } = joint(e);
    e.setStep(m, 'CLOSED DEAL', { d: '2026-12-20', n: 'YES' });
    e.setStep(h, 'CLOSED DEAL', { d: '2026-12-20', n: 'YES' });
    expect([st(e, h), st(e, m)]).toEqual(['won', 'won']);
    e.setCustStatus(h, 'talk');
    expect([st(e, h), st(e, m)]).toEqual(['talk', 'talk']);
    await quote(e, h);
    expect([st(e, h), st(e, m)]).toEqual(['quoted', 'quoted']);
    // the company's own answer was never touched; what went out to it is the joint quotation (engine quoteJoint)
    expect(steps(e, m)).toEqual({ 'CLOSED DEAL': { d: '2026-12-20', n: 'YES' }, QUOTATION: { d: T, n: 'ใบเสนอราคาร่วม QT-1' } });
  });
});

describe('เลิกทำ', () => {
  it('puts back every record the pick changed, and says so in the history', () => {
    const e = solo(), a = job(e);
    e.setStep(a, 'QUOTATION', { d: '2026-12-01', n: 'ส่งแล้ว' });
    e.setStep(a, 'CLOSED DEAL', { d: '2026-12-20', n: 'NO' });
    const before = steps(e, a);
    const u = e.setCustStatus(a, 'talk')!;
    expect(st(e, a)).toBe('talk');
    expect(e.undoCustStatus(u)).toBe(true);
    expect([st(e, a), steps(e, a)]).toEqual(['lost', before]);
    expect(said(e, a)).toEqual(['จาก ไม่ได้งาน เป็น กำลังคุย', 'เลิกทำ | กลับเป็น ไม่ได้งาน']);
    // once
    expect(e.undoCustStatus(u)).toBe(false);
  });
  it('a result picked as a status goes back too: the record at CLOSE, and the stage the company had', () => {
    const e = solo(), c = co(e), a = e.addDeal({ gid: c.id, year: '2569', section: 'TGO' })!.id;
    e.setStep(a, 'CLOSED DEAL', { d: '2026-12-20', n: 'รอผู้บริหาร' });
    e.setStage(c.id, 'proposal');
    const before = steps(e, a);
    const u = e.pickResult(a, 'lost')!;
    expect([st(e, a), stepOf(e.sales, a, 'CLOSED DEAL'), e.crm.stages[c.id]]).toEqual(['lost', { d: T, n: 'NO' }, 'lost']);
    // the same result again is no change
    expect(e.pickResult(a, 'lost')).toBeNull();
    expect(e.undoCustStatus(u)).toBe(true);
    expect([st(e, a), steps(e, a), e.crm.stages[c.id]]).toEqual(['talk', before, 'proposal']);
    // a company nobody had set a stage for: none again
    const b = e.addDeal({ gid: co(e).id, year: '2569', section: 'TGO' })!;
    const w = e.pickResult(b.id, 'won')!;
    expect([st(e, b.id), e.crm.stages[b.gid!]]).toEqual(['won', 'won']);
    e.undoCustStatus(w);
    expect([st(e, b.id), e.crm.stages[b.gid!] || 'none']).toEqual(['new', 'none']);
  });
  it('never over what somebody changed since', () => {
    const e = solo(), a = job(e);
    const u = e.setCustStatus(a, 'wait', { day: '2027-01-04' })!;
    e.setCustStatus(a, 'wait', { day: '2027-03-01' });
    expect(e.undoCustStatus(u)).toBe(false);
    expect(waitOf(e.sales, e.sales.deals[a], T)?.day).toBe('2027-03-01');
  });
  it('nor once a quotation has gone out since: the steps say more than the pick did', async () => {
    const e = solo(), a = job(e), u = e.setCustStatus(a, 'talk')!;
    await quote(e, a);
    expect([e.undoCustStatus(u), st(e, a)]).toEqual([false, 'quoted']);
    expect(steps(e, a).CONTACT).toEqual({ d: T, n: '' });
  });
  it('the history says who they are then: with a contact noted since, they are talked to all the same', () => {
    const e = solo(), a = job(e), u = e.setCustStatus(a, 'talk')!;
    e.addAct(a, { type: 'call', note: 'คุยแล้ว' });
    expect([e.undoCustStatus(u), st(e, a), said(e, a).at(-1)]).toEqual([true, 'talk', 'เลิกทำ | กลับเป็น กำลังคุย']);
  });
  it("nor when a result or a mark that the pick had not touched was recorded since: it would not go back to what it says", () => {
    const e = solo(), a = job(e, 'ก'), b = job(e, 'ข');
    const u = e.setCustStatus(a, 'wait', { day: '2027-01-04' })!;
    e.setStep(a, 'CLOSED DEAL', { d: T, n: 'YES' });
    const w = e.pickResult(b, 'lost')!;
    e.sales.steps[`${b}/${STATUS_KEY}`] = { d: '2027-01-04', n: 'WAITING' }; // (a teammate's, pulled meanwhile)
    const was = [steps(e, a), steps(e, b)];
    expect([e.undoCustStatus(u), e.undoCustStatus(w)]).toEqual([false, false]);
    expect([steps(e, a), steps(e, b)]).toEqual(was);
  });
});

describe("the company's stage in แผนติดต่อ", () => {
  it('follows a result taken back, and เลิกทำ', () => {
    const e = solo(), c = co(e), a = e.addDeal({ gid: c.id, year: '2569', section: 'TGO' })!.id;
    e.setStep(a, 'CLOSED DEAL', { d: T, n: 'NO' });
    expect(e.crm.stages[c.id]).toBe('lost');
    const u = e.setCustStatus(a, 'wait', { day: '2027-01-04' })!;
    expect(e.crm.stages[c.id]).toBe('interested');
    e.undoCustStatus(u);
    expect(e.crm.stages[c.id]).toBe('lost');
    // one the result did not set is left alone
    e.setStep(a, 'CLOSED DEAL', { d: '', n: '' });
    e.setStage(c.id, 'proposal');
    e.setCustStatus(a, 'wait', { day: '2027-01-04' });
    expect(e.crm.stages[c.id]).toBe('proposal');
  });
  it('stays ได้งาน while another job of the company is won', () => {
    const e = solo(), c = co(e), a = e.addDeal({ gid: c.id, year: '2569', section: 'TGO', service: ['CFO'] })!.id, b = e.addDeal({ gid: c.id, year: '2570', section: 'TGO', service: ['CFP'] })!.id;
    e.setStep(a, 'CLOSED DEAL', { d: T, n: 'YES' });
    e.setStep(b, 'CLOSED DEAL', { d: T, n: 'YES' });
    e.setCustStatus(b, 'talk');
    expect(e.crm.stages[c.id]).toBe('won');
  });
  it('and เลิกทำ of the first win leaves it so', () => {
    const e = solo(), c = co(e), a = e.addDeal({ gid: c.id, year: '2569', section: 'TGO', service: ['CFO'] })!.id, b = e.addDeal({ gid: c.id, year: '2570', section: 'TGO', service: ['CFP'] })!.id;
    const u = e.pickResult(a, 'won')!;
    e.setStep(b, 'CLOSED DEAL', { d: T, n: 'YES' });
    expect(e.undoCustStatus(u)).toBe(true);
    expect([st(e, a), e.crm.stages[c.id]]).toEqual(['new', 'won']);
  });
});

describe('with the team', () => {
  it('reaches the others, goes with its job, and a viewer cannot', async () => {
    const L = await lead(), A = await member(L, 'aem', 'เอ', 'sales'), V = await member(L, 'vee', 'วี', 'viewer');
    const a = L.addDeal({ client: 'ทดลอง', year: '2569', section: 'TGO', resp: 'เอ' })!.id;
    await settle(L, A, V);
    A.setCustStatus(a, 'wait', { day: '2027-01-04', why: 'รองบ' });
    await settle(A, L, V);
    expect([L, A, V].map((e) => waitOf(e.sales, e.sales.deals[a], T))).toEqual(Array(3).fill({ day: '2027-01-04', why: 'รองบ', state: 'ahead' }));
    expect(V.setCustStatus(a, 'talk')).toBeNull();
    await settle(V, L);
    expect(st(L, a)).toBe('wait');
    // the stage list of the team is not touched by it, and nobody can name a stage or an installment so
    L.setSalesList('stages', [...L.sales.cfg.stages, STATUS_KEY]);
    expect(L.sales.cfg.stages).not.toContain(STATUS_KEY);
    L.setPlan(a, [{ stage: STATUS_KEY, amt: 100 }] as Parameters<GccEngine['setPlan']>[1]);
    expect(L.sales.pays).toEqual({});
    L.deleteDeal(a);
    await settle(L, A);
    expect(Object.keys(A.sales.steps).filter((k) => k.startsWith(a))).toEqual([]);
  });
  it('two people at once: one whole pick stands, never the day of one with the reason of the other', async () => {
    const L = await lead(), A = await member(L, 'aem', 'เอ', 'sales'), B = await member(L, 'bee', 'บี', 'sales');
    const a = L.addDeal({ client: 'ทดลอง', year: '2569', section: 'TGO', resp: 'เอ' })!.id;
    await settle(L, A, B);
    A.setCustStatus(a, 'wait', { day: '2027-01-04', why: 'รองบ' });
    B.setCustStatus(a, 'wait', { day: '2027-03-01', why: 'รอผู้บริหารคนใหม่' });
    await settle(A, B, L, A, B);
    const seen = [L, A, B].map((e) => waitOf(e.sales, e.sales.deals[a], T));
    expect(seen).toEqual(Array(3).fill({ day: '2027-03-01', why: 'รอผู้บริหารคนใหม่', state: 'ahead' }));
    // one sets a day, the other goes back to talking meanwhile
    A.setCustStatus(a, 'wait', { day: '2027-05-01' });
    B.setCustStatus(a, 'talk');
    await settle(A, B, L, A, B);
    expect(new Set([L, A, B].map((e) => st(e, a))).size).toBe(1);
  });
  it('taken back at once, before the pick has reached the team: the team keeps the customer as they were', async () => {
    const L = await lead(), A = await member(L, 'aem', 'เอ', 'sales');
    const a = L.addDeal({ client: 'ทดลอง', year: '2569', section: 'TGO', resp: 'เอ' })!.id;
    await settle(L, A);
    A.setCustStatus(a, 'wait', { day: '2027-01-04', why: 'รองบ' });
    await settle(A, L);
    // the pick takes the mark away; "เลิกทำ" is pressed while that still waits in the queue
    for (const slow of [false, true]) {
      const u = A.setCustStatus(a, 'talk')!;
      if (slow) await tick();
      expect(A.undoCustStatus(u)).toBe(true);
      await settle(A, L, A);
      expect([A, L].map((e) => waitOf(e.sales, e.sales.deals[a], T)), slow ? 'the pick stored first' : 'in one go').toEqual(Array(2).fill({ day: '2027-01-04', why: 'รองบ', state: 'ahead' }));
    }
  });
  it('a step cleared and written again at once reaches the team as it was written last', async () => {
    const L = await lead(), A = await member(L, 'aem', 'เอ', 'sales');
    const a = L.addDeal({ client: 'ทดลอง', year: '2569', section: 'TGO', resp: 'เอ' })!.id;
    L.setStep(a, 'QUOTATION', { d: '2026-12-01', n: 'ส่งแล้ว' });
    await settle(L, A);
    A.setStep(a, 'QUOTATION', { d: '', n: '' });
    await tick();
    A.setStep(a, 'QUOTATION', { d: '2026-12-20', n: '' });
    await settle(A, L, A);
    expect([A, L].map((e) => stepOf(e.sales, a, 'QUOTATION'))).toEqual(Array(2).fill({ d: '2026-12-20', n: '' }));
  });
  it('taken back over what a teammate has picked since, before that is seen here: theirs stands', async () => {
    const L = await lead(), A = await member(L, 'aem', 'เอ', 'sales');
    const a = L.addDeal({ client: 'ทดลอง', year: '2569', section: 'TGO', resp: 'เอ' })!.id;
    await settle(L, A);
    for (const [mine, theirs] of [['2027-01-04', '2027-03-01'], ['2027-02-04', '2027-04-01']]) {
      const u = A.setCustStatus(a, 'wait', { day: mine })!;
      await settle(A, L);
      L.setCustStatus(a, 'wait', { day: theirs, why: 'รอผู้บริหารคนใหม่' });
      await settle(L);
      A.undoCustStatus(u);
      await settle(A, L, A);
      expect([A, L].map((e) => waitOf(e.sales, e.sales.deals[a], T))).toEqual(Array(2).fill({ day: theirs, why: 'รอผู้บริหารคนใหม่', state: 'ahead' }));
    }
    // a teammate who took the mark away has the last word too
    const u = A.setCustStatus(a, 'wait', { day: '2027-05-01' })!;
    await settle(A, L);
    L.setCustStatus(a, 'talk');
    await settle(L);
    A.undoCustStatus(u);
    await settle(A, L, A);
    expect([st(A, a), st(L, a)]).toEqual(['talk', 'talk']);
  });
});

describe('the CSV and the search', () => {
  const unq = (x: string) => x.replace(/^"|"$/g, '');
  const cell = (csv: string, k: string) => {
    const [head, row] = csv.split('\r\n').map((l) => l.split('","').map(unq));
    return row[head.indexOf(k)];
  };
  it('says the status, the day and the reason in columns of their own, never among "ขั้นตอนอื่น"', () => {
    const e = solo(), a = job(e);
    e.setCustStatus(a, 'wait', { day: '2027-01-04', why: 'รองบประมาณปีหน้า' });
    const csv = e.salesCsv([e.sales.deals[a]]);
    expect(['สถานะ', 'ติดต่อใหม่', 'รออะไรอยู่', 'ขั้นตอนอื่น'].map((k) => cell(csv, k))).toEqual(['Waiting', '2027-01-04', 'รองบประมาณปีหน้า', '']);
    const head = csv.split('\r\n')[0].split('","').map(unq);
    expect(head.slice(-4)).toEqual(['แผนชำระ', 'ติดต่อใหม่', 'ผู้ดูแลรอง', 'รออะไรอยู่']);
    e.setCustStatus(a, 'quoted');
    expect(['สถานะ', 'ติดต่อใหม่', 'รออะไรอยู่'].map((k) => cell(e.salesCsv([e.sales.deals[a]]), k))).toEqual(['เสนอราคา', '', '']);
  });
  it('a job closed without an answer is ปิดงาน in both columns, with no space after it when no day was set', () => {
    const e = solo(), a = job(e, 'ก'), b = job(e, 'ข'), c = job(e, 'ค');
    e.setStep(b, 'CLOSED DEAL', { d: T, n: 'NO' });
    for (const [id, closedDate] of [[a, T], [b, T], [c, '2026-12-28']]) e.updateDeal(id, { jobStatus: 'closed', closedDate });
    e.sales.deals[a] = { ...e.sales.deals[a], closedDate: '' }; // (from a file that had none)
    expect([a, b, c].map((id) => ['สถานะงาน', 'สถานะ'].map((k) => cell(e.salesCsv([e.sales.deals[id]]), k)))).toEqual([['ปิดงาน', 'ปิดงาน'], ['ปิดงาน ' + T, 'ไม่ได้งาน'], ['ปิดงาน 2026-12-28', 'ปิดงาน']]);
  });
  it('finds a customer by what it waits for', () => {
    const e = solo(), a = job(e, 'ก');
    job(e, 'ข');
    e.setCustStatus(a, 'wait', { day: '', why: 'รองบประมาณปีหน้า' });
    expect(filterDeals(e.sales, { year: '2569', q: 'งบประมาณ' }, T).map((d) => d.id)).toEqual([a]);
    expect(filterDeals(e.sales, { year: '2569', q: 'waiting:' }, T)).toEqual([]);
  });
});
