/**
 * Closing a joint quotation as one (owner: "one quotation for 10 companies, closed once, every company in the
 * ปิดงาน list, the money once, and how many companies we worked for"), in the engine against the real team
 * script (team-sync/Code.gs in the simulator), two browsers:
 * - the companies without a result get the payer's (YES or NO) in the same push as the closing, dated as the
 *   payer's, written only over what this browser saw (a teammate's result saved meanwhile wins);
 * - "เลิกทำ" puts back exactly what each company had (unless changed since) and reopens what it closed;
 * - the payer's result recorded after the closing reaches the companies the same way;
 * - a company's ปิดงาน is the whole quotation's; reopening brings back the whole group;
 * - closed with a day to be reminded of its next round: the payer's row holds it, once for all of it;
 * - an account that may not edit one of its rows is refused, told which row and whose (own-work roles);
 * - the counts (lib/sales workTally) on both browsers. No new records or fields: dstep/<member>/CLOSED DEAL;
 * - its next round (เปิดรอบใหม่): a joint quotation of the later year with the companies still in it, made once however many
 *   browsers ask for it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { memoryStore } from './storage';
import { BUILTIN } from './caps';
import { actsOf, closeReady, filterDeals, jointOf, jointRole, quickMatch, stepOf, type Deal, type SalesState } from './sales';
import { jointCloseOf } from './joint';
import { recontactOf } from './recontact';
import type { Role } from './teamSync';
import type { Dataset, RoundRaw } from './types';

vi.setConfig({ testTimeout: 30000 });
const KEY = 'test-key-123';
const URL = 'https://script.google.com/macros/s/jc/exec';
const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(DATA + '/' + f, 'utf8'));
const TODAY = '2026-10-12';
const PAYER = 'มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ';
const CD = 'CLOSED DEAL';

// each browser its own localStorage (an account's session lives there)
const LS = new Map<string, Map<string, string>>();
let cur = '';
const ls = () => LS.get(cur) || (LS.set(cur, new Map()), LS.get(cur)!);
vi.stubGlobal('localStorage', {
  getItem: (k: string) => ls().get(k) ?? null,
  setItem: (k: string, v: string) => void ls().set(k, String(v)),
  removeItem: (k: string) => void ls().delete(k),
});

let base: Dataset, R: RoundRaw[], sim: GasSim;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-10-12T03:00:00Z'));
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const rows = g.rows.slice(0, 120);
  const ids = new Set(rows.map((r: unknown[]) => r[0]));
  base = { asOf: g.asOf, dicts: g.dicts, rows, cdicts: c.dicts, certs: c.rows.filter((r: unknown[]) => ids.has(r[0])), source: 'file' };
  R = json('rounds.json');
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const all: GccEngine[] = [];
afterEach(() => {
  all.splice(0).forEach((e) => e.dispose());
  LS.clear();
  vi.setSystemTime(new Date('2026-10-12T03:00:00Z'));
});

/** What each browser pushed: the record keys of each push. */
const pushes = new Map<GccEngine, string[][]>();
/** A browser; `name` plays the person using it (a team key has no accounts). */
function mk(browser: string, name?: string): GccEngine {
  const raw = new GccEngine();
  raw.homeTeam = '';
  raw.base = structuredClone(base);
  raw.R = R.map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  raw.ref = TODAY;
  raw.store = memoryStore();
  if (name) (raw as unknown as { me: () => string }).me = () => name;
  raw.rebuild();
  raw.loading = false;
  const log: string[][] = [];
  const post = async (_u: string, body: Record<string, unknown>) => {
    if (body.action === 'push') log.push((body.ops as { k: string }[]).map((o) => o.k));
    return sim.post(body) as Record<string, unknown>;
  };
  raw.transport = post;
  raw.fileTransport = post;
  const e = new Proxy(raw, {
    get(t, p) {
      cur = browser;
      const v = Reflect.get(t, p, t);
      return typeof v === 'function' ? (...a: unknown[]) => ((cur = browser), (v as (...x: unknown[]) => unknown).apply(t, a)) : v;
    },
  });
  pushes.set(e, log);
  all.push(e);
  return e;
}
async function team() {
  sim = createGasSim({ teamKey: KEY });
  const A = mk('A', 'หมิว'), B = mk('B', 'มินท์');
  for (const e of [A, B]) expect(await e.teamConnect(URL, KEY)).toBe(true);
  return [A, B] as const;
}
const tick = () => new Promise<void>((r) => setImmediate(r));
async function settle(...es: GccEngine[]) {
  for (let i = 0; i < 3; i++)
    for (const e of es) {
      await e.teamSyncNow();
      await tick();
    }
}
/** The record as the sheet has it now (null: deleted; undefined: never written). */
function sheet(k: string, tok?: string): unknown {
  const r = sim.post({ action: 'pull', since: 0, ...(tok ? { tok, cv: 5 } : { key: KEY }) }).rows!.filter((x) => x.k === k);
  const l = r[r.length - 1];
  return !l ? undefined : l.del ? null : l.v;
}
const later = (ms = 60000) => vi.setSystemTime(Date.now() + ms);
const deal = (e: GccEngine, client: string, p: Partial<Deal> = {}) => e.addDeal({ client, section: 'Event Exhibition', year: '2569', ...p });
const NAMES = ['บางกอกสตีล เวิร์คส์', 'อุดร ไบโอแมส', 'ไทยเท็กซ์ไทล์ อินดัสตรี', 'สยามฟู้ดส์ แปรรูป', 'คงธนา เซอร์วิส'];
const OWNERS = ['หมิว', 'คุณบี', 'ปลา', 'มกร', 'มกร'];
/** A joint quotation of 5 companies, 1,000,000 typed, made by A and seen by B. */
async function made(A: GccEngine, B: GccEngine | null, o: { resp?: string; owners?: string[] } = {}) {
  const ms = NAMES.map((n, i) => deal(A, n, { resp: (o.owners || OWNERS)[i] }));
  later();
  const { hid } = await A.createJoint({
    title: 'CFP 5 บริษัท (มจพ)', payer: PAYER, payerGid: null, year: '2569', section: 'Event Exhibition', resp: o.resp || 'หมิว', service: ['CFP'],
    total: 1000000, docNo: 'QT-2569-099', docDate: '2026-10-01', members: ms.map((d) => ({ deal: d.id, share: null, pct: null })),
  });
  if (B) await settle(A, B);
  return { hid, ids: ms.map((d) => d.id) };
}
const res = (S: SalesState, ids: string[]) => ids.map((id) => stepOf(S, id, CD).n || '');
const status = (S: SalesState, ids: string[]) => ids.map((id) => S.deals[id].jobStatus);
const closedList = (e: GccEngine) => filterDeals(e.sales, { year: '2569', job: 'closed' }, TODAY);

describe('closing a joint quotation records the payer\'s result for its companies', () => {
  it('the companies without a result get the payer\'s YES, dated as the payer\'s, in the same push as the closing; a NO (withdrew) and a YES stay; the counts on both browsers', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    A.setStep(ids[1], CD, { d: '2026-09-20', n: 'NO' }); // withdrew
    A.setStep(ids[2], CD, { d: '2026-10-03', n: 'YES' }); // recorded on its own
    A.setStep(ids[3], CD, { d: '2026-09-30', n: 'รอผล งบปีหน้า' });
    await settle(A, B);
    pushes.get(A)!.length = 0;
    later();
    expect(A.jointCloseBlock(hid)).toBe('');
    expect(A.closeJoint(hid)).toBe(6);
    const S = A.sales;
    expect(status(S, [hid, ...ids])).toEqual(Array(6).fill('closed'));
    expect(res(S, ids)).toEqual(['YES', 'NO', 'YES', 'YES', 'YES']);
    expect([0, 3, 4].map((i) => S.steps[`${ids[i]}/${CD}`])).toEqual(Array(3).fill({ d: '2026-10-05', n: 'YES' }));
    expect(S.steps[`${ids[2]}/${CD}`]).toEqual({ d: '2026-10-03', n: 'YES' });
    // one history entry on the quotation for the results, none per company
    const logs = Object.values(S.log).filter((l) => l.action === 'บันทึกผล');
    expect(logs.map((l) => [l.deal, l.detail])).toEqual([[hid, 'ได้งาน 3 บริษัทตามผู้จ่าย']]);
    await settle(A, B);
    // one push: the closing and the results together
    const sent = pushes.get(A)!.filter((p) => p.some((k) => k.startsWith('deal/') || k.startsWith('dstep/')));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual(expect.arrayContaining([`deal/${hid}`, ...ids.map((id) => `deal/${id}`), ...[0, 3, 4].map((i) => `dstep/${ids[i]}/${CD}`)]));
    expect(sent[0]).not.toContain(`dstep/${ids[1]}/${CD}`);
    expect(sheet(`dstep/${ids[0]}/${CD}`)).toEqual({ d: '2026-10-05', n: 'YES' });
    expect(res(B.sales, ids)).toEqual(['YES', 'NO', 'YES', 'YES', 'YES']);
    expect(status(B.sales, [hid, ...ids])).toEqual(Array(6).fill('closed'));
    // 1 job, 4 companies worked for (the payer is none), the one that withdrew lost: the same on both
    for (const e of [A, B]) expect(e.workTally(closedList(e))).toMatchObject({ jobs: 1, worked: 4, lost: 1, noResult: 0 });
  });

  it('the payer\'s NO: every company without a result is NO; no result from the payer: nothing is recorded', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    A.setStep(hid, CD, { d: '2026-10-05', n: 'NO' });
    A.closeJoint(hid);
    expect(res(A.sales, ids)).toEqual(Array(5).fill('NO'));
    expect(A.workTally(closedList(A))).toMatchObject({ jobs: 1, worked: 0, lost: 5 });
    const x = await made(A, B);
    A.setStep(x.hid, CD, { d: '2026-10-05', n: 'รอผล' });
    expect(A.closeJoint(x.hid)).toBe(6);
    expect(res(A.sales, x.ids)).toEqual(Array(5).fill(''));
    expect(Object.keys(A.sales.steps).filter((k) => x.ids.some((id) => k.startsWith(id + '/' + CD)))).toEqual([]);
  });

  it('a teammate\'s NO saved meanwhile is not overwritten by the closing\'s YES (the browser had not seen it)', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    await settle(A, B);
    // B records that a company withdrew; A closes before hearing of it
    B.setStep(ids[0], CD, { d: '2026-10-11', n: 'NO' });
    await settle(B);
    later();
    A.closeJoint(hid);
    expect(res(A.sales, ids)[0]).toBe('YES'); // what this browser knew
    await settle(A, B);
    await settle(A, B);
    expect(sheet(`dstep/${ids[0]}/${CD}`)).toEqual({ d: '2026-10-11', n: 'NO' });
    for (const e of [A, B]) {
      expect(res(e.sales, ids)).toEqual(['NO', 'YES', 'YES', 'YES', 'YES']);
      expect(e.workTally(closedList(e))).toMatchObject({ jobs: 1, worked: 4, lost: 1 });
    }
    // and a teammate's note written meanwhile (รอผล …) keeps too
    const x = await made(A, B);
    A.setStep(x.hid, CD, { d: '2026-10-05', n: 'YES' });
    await settle(A, B);
    B.setStep(x.ids[1], CD, { d: '2026-10-11', n: 'รอเอกสารยืนยัน' });
    await settle(B);
    A.closeJoint(x.hid);
    await settle(A, B);
    await settle(A, B);
    expect(res(A.sales, x.ids)).toEqual(['YES', 'รอเอกสารยืนยัน', 'YES', 'YES', 'YES']);
  });
});

describe('"เลิกทำ" right after closing', () => {
  it('puts back exactly what each company had (none, a note, a NO) and reopens what the closing moved; on the sheet and the teammate\'s browser too', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    A.setStep(ids[1], CD, { d: '2026-09-20', n: 'NO' });
    A.setStep(ids[3], CD, { d: '2026-09-30', n: 'รอผล งบปีหน้า' });
    // a company closed alone earlier (by an older build): the closing did not move it, the undo leaves it
    vi.setSystemTime(new Date('2026-10-02T03:00:00Z'));
    A.updateDeal(ids[4], { jobStatus: 'closed' });
    vi.setSystemTime(new Date('2026-10-12T03:00:00Z'));
    await settle(A, B);
    const before = Object.fromEntries(ids.map((id) => [id, A.sales.steps[`${id}/${CD}`]]));
    expect(A.closeJoint(hid)).toBe(5);
    expect(res(A.sales, ids)).toEqual(['YES', 'NO', 'YES', 'YES', 'YES']);
    await settle(A, B);
    expect(A.undoCloseJoint(hid)).toBe(5);
    expect(status(A.sales, [hid, ...ids])).toEqual(['open', 'open', 'open', 'open', 'open', 'closed']);
    expect(Object.fromEntries(ids.map((id) => [id, A.sales.steps[`${id}/${CD}`]]))).toEqual(before);
    expect(before[ids[0]]).toBeUndefined();
    expect(A.sales.steps[`${ids[3]}/${CD}`]).toEqual({ d: '2026-09-30', n: 'รอผล งบปีหน้า' });
    await settle(A, B);
    expect(sheet(`dstep/${ids[0]}/${CD}`)).toBeNull();
    expect(sheet(`dstep/${ids[3]}/${CD}`)).toEqual({ d: '2026-09-30', n: 'รอผล งบปีหน้า' });
    expect(res(B.sales, ids)).toEqual(['', 'NO', '', 'รอผล งบปีหน้า', '']);
    expect(status(B.sales, [hid, ...ids])).toEqual(['open', 'open', 'open', 'open', 'open', 'closed']);
  });

  it('a result changed since the closing (here by a teammate) stays as it is', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    await settle(A, B);
    A.closeJoint(hid);
    await settle(A, B);
    B.setStep(ids[2], CD, { d: '2026-10-12', n: 'NO' });
    await settle(B, A);
    A.undoCloseJoint(hid);
    expect(res(A.sales, ids)).toEqual(['', '', 'NO', '', '']);
    await settle(A, B);
    expect(res(B.sales, ids)).toEqual(['', '', 'NO', '', '']);
    expect(status(B.sales, [hid, ...ids])).toEqual(Array(6).fill('open'));
  });

  it('before it was even sent: one change goes out (nothing for a company that had nothing)', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    await settle(A, B);
    A.closeJoint(hid);
    A.undoCloseJoint(hid);
    await settle(A, B);
    expect(sheet(`dstep/${ids[0]}/${CD}`) ?? null).toBeNull();
    expect(res(B.sales, ids)).toEqual(Array(5).fill(''));
    expect(status(B.sales, [hid, ...ids])).toEqual(Array(6).fill('open'));
  });

  it('the companies\' stages in แผนติดต่อ go back with their results, but for one somebody has set since and one that another job of the company has won', async () => {
    const [A] = await team();
    const cs = A.B.companies.slice(0, 4), stages = () => cs.map((c) => A.crm.stages[c.id] || 'none');
    const ms = cs.map((c) => deal(A, c.name, { gid: c.id })), other = deal(A, cs[3].name, { gid: cs[3].id, year: '2568' });
    A.setStage(cs[0].id, 'proposal');
    later();
    const { hid } = await A.createJoint({
      title: 'CFP 4 บริษัท', payer: PAYER, payerGid: null, year: '2569', section: 'Event Exhibition', resp: 'หมิว', service: ['CFP'],
      total: 1000000, docNo: 'QT-2569-099', docDate: '2026-10-01', members: ms.map((d) => ({ deal: d.id, share: null, pct: null })),
    });
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    expect(A.closeJoint(hid)).toBe(5);
    expect(stages()).toEqual(['won', 'won', 'won', 'won']);
    A.setStage(cs[1].id, 'interested');
    A.setStep(other.id, CD, { d: '2026-10-10', n: 'YES' });
    expect(A.undoCloseJoint(hid)).toBe(5);
    expect(res(A.sales, ms.map((d) => d.id))).toEqual(['', '', '', '']);
    expect(stages()).toEqual(['proposal', 'interested', 'none', 'won']);
  });
});

describe('closed with a day to be reminded of its next round', () => {
  const DAY = '2027-10-12';
  const days = (e: GccEngine, ids: string[]) => ids.map((id) => e.sales.deals[id].recontact || '');
  it('the payer\'s row alone holds the day, on both browsers and in the closing\'s own push; its history says the day; the results and the sums are as without one', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    await settle(A, B);
    pushes.get(A)!.length = 0;
    expect(A.closeJoint(hid, DAY)).toBe(6);
    expect(Object.values(A.sales.log).filter((l) => l.action === 'ปิดงาน' && l.detail).map((l) => [l.deal, l.detail])).toContainEqual([hid, 'เตือนต่องาน 12 ต.ค. 2570']);
    await settle(A, B);
    for (const e of [A, B]) {
      expect(status(e.sales, [hid, ...ids])).toEqual(Array(6).fill('closed'));
      expect(days(e, [hid, ...ids])).toEqual([DAY, '', '', '', '', '']);
      expect(recontactOf(e.sales, e.sales.deals[hid])).toBe(DAY);
      expect(res(e.sales, ids)).toEqual(Array(5).fill('YES'));
      expect(e.workTally(closedList(e))).toMatchObject({ jobs: 1, worked: 5, lost: 0, noResult: 0 });
    }
    expect(pushes.get(A)!.filter((p) => p.some((k) => k.startsWith('deal/')))).toHaveLength(1);
  });

  it('the file of the jobs (CSV) says the day at every row it is for, and at none that withdrew', async () => {
    const [A] = await team();
    const { hid, ids } = await made(A, null);
    A.setStep(ids[4], CD, { d: '2026-09-20', n: 'NO' });
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    A.closeJoint(hid, DAY);
    const [head, ...rows] = A.salesCsv([hid, ...ids].map((id) => A.sales.deals[id])).split('\r\n').map((x) => x.slice(1, -1).split('","'));
    const at = head.indexOf('ติดต่อใหม่'), who = head.indexOf('POTENTIAL CLIENT');
    expect(Object.fromEntries(rows.map((r) => [r[who], r[at]]))).toEqual({ [PAYER]: DAY, ...Object.fromEntries(NAMES.map((n, i) => [n, i === 4 ? '' : DAY])) });
  });

  it('a day that is not one, or has passed, closes nothing', async () => {
    const [A] = await team();
    const { hid, ids } = await made(A, null);
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    for (const day of ['2026-10-11', '2027-02-30', 'x']) expect(A.closeJoint(hid, day)).toBe(0);
    expect(status(A.sales, [hid, ...ids])).toEqual(Array(6).fill('open'));
    expect(res(A.sales, ids)).toEqual(Array(5).fill(''));
  });

  it('opened again, by "เลิกทำ" or later, it is not kept any more; closed again without a day it keeps none', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    A.closeJoint(hid, DAY);
    expect(A.undoCloseJoint(hid)).toBe(6);
    expect(days(A, [hid, ...ids])).toEqual(Array(6).fill(''));
    A.closeJoint(hid, DAY);
    await settle(A, B);
    expect(B.reopenJoint(hid)).toBe(6);
    await settle(B, A);
    for (const e of [A, B]) expect([status(e.sales, [hid])[0], days(e, [hid])[0]]).toEqual(['open', '']);
    A.closeJoint(hid);
    await settle(A, B);
    for (const e of [A, B]) expect([status(e.sales, [hid])[0], days(e, [hid])[0]]).toEqual(['closed', '']);
  });

  it('"เลิกทำ" leaves it closed when somebody has set another day since, and says so', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    A.closeJoint(hid, DAY);
    await settle(A, B);
    B.setAgain(hid, '2027-06-01');
    await settle(B, A);
    expect(A.undoCloseJoint(hid)).toBe(0);
    expect(A.teamNote).toBe('มีการแก้หลังจากนั้นแล้ว จึงไม่ได้ย้อนกลับ');
    // (pressed again it is refused again: the whole group never comes back over the new day)
    expect(A.undoCloseJoint(hid)).toBe(0);
    expect(status(A.sales, [hid, ...ids])).toEqual(Array(6).fill('closed'));
    expect(days(A, [hid])).toEqual(['2027-06-01']);
    // the day is back as it was: so is the way back
    A.setAgain(hid, DAY);
    expect(A.undoCloseJoint(hid)).toBe(6);
    expect(res(A.sales, ids)).toEqual(Array(5).fill(''));
  });
});

describe('the payer answers after the closing', () => {
  it('its result recorded on the closed quotation reaches the companies without one (a teammate\'s browser records it here)', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    A.setStep(ids[4], CD, { d: '2026-09-20', n: 'NO' });
    expect(A.closeJoint(hid)).toBe(6);
    expect(res(A.sales, ids)).toEqual(['', '', '', '', 'NO']);
    expect(A.workTally(closedList(A))).toMatchObject({ jobs: 1, worked: 0, noResult: 4 });
    await settle(A, B);
    later();
    expect(B.setStep(hid, CD, { d: '2026-10-14', n: 'YES' })).toBe(4);
    expect(res(B.sales, ids)).toEqual(['YES', 'YES', 'YES', 'YES', 'NO']);
    expect(B.sales.steps[`${ids[0]}/${CD}`]).toEqual({ d: '2026-10-14', n: 'YES' });
    await settle(B, A);
    for (const e of [A, B]) expect(e.workTally(closedList(e))).toMatchObject({ jobs: 1, worked: 4, lost: 1, noResult: 0 });
    // changing the payer's answer later leaves the companies' results (each is changed on its own row)
    expect(B.setStep(hid, CD, { d: '2026-10-14', n: 'NO' })).toBe(0);
    expect(res(B.sales, ids)).toEqual(['YES', 'YES', 'YES', 'YES', 'NO']);
  });
  it('an open quotation: the payer\'s result waits for the closing (nothing is written to the companies yet)', async () => {
    const [A] = await team();
    const { hid, ids } = await made(A, null);
    expect(A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' })).toBe(0);
    expect(res(A.sales, ids)).toEqual(Array(5).fill(''));
  });
});

describe('closed and reopened as one', () => {
  it('a company\'s ปิดงาน is the whole quotation\'s: the same dialog, which closes all of it at once; ready only when the payer is', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    // what a company's ปิดงาน (the table row, its ⋯ menu, its panel, its phone card) opens: the quotation's closing
    expect(ids.map((id) => jointCloseOf(A.sales, A.sales.deals[id]))).toEqual(Array(5).fill(hid));
    expect(jointCloseOf(A.sales, A.sales.deals[hid])).toBe(hid);
    const plain = deal(A, 'บริษัท เดี่ยว จำกัด');
    expect(jointCloseOf(A.sales, plain)).toBe('');
    // a company that withdrew is not ready on its own any more; the quotation is when the payer is
    A.setStep(ids[1], CD, { d: '2026-09-20', n: 'NO' });
    expect(closeReady(A.sales, A.sales.deals[ids[1]], TODAY)).toBe(false);
    A.updatePayLine(hid, 'PAY1', { amt: 1000000, rel: 30 });
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    expect(closeReady(A.sales, A.sales.deals[ids[0]], TODAY)).toBe(false);
    A.markPaid(hid, 'PAY1', { date: '2026-10-10', amount: 1000000, how: 'transfer' });
    const ready = filterDeals(A.sales, { year: '2569', job: 'open' }, TODAY).filter((d) => quickMatch(A.sales, d, 'ready', TODAY));
    expect(ready.map((d) => d.id).sort()).toEqual([hid, ...ids].sort());
    expect(A.workTally(ready).jobs).toBe(1);
    // closing from the second company's row
    expect(A.closeJoint(jointCloseOf(A.sales, A.sales.deals[ids[1]]))).toBe(6);
    expect(status(A.sales, [hid, ...ids])).toEqual(Array(6).fill('closed'));
    expect(res(A.sales, ids)).toEqual(['YES', 'NO', 'YES', 'YES', 'YES']);
  });

  it('reopening brings back every company (one closed on another day too) and keeps the results; from a company it is the same', async () => {
    const [A, B] = await team();
    const { hid, ids } = await made(A, B);
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    vi.setSystemTime(new Date('2026-10-03T03:00:00Z'));
    A.updateDeal(ids[0], { jobStatus: 'closed' }); // an older build closed it alone
    vi.setSystemTime(new Date('2026-10-12T03:00:00Z'));
    A.closeJoint(hid);
    await settle(A, B);
    expect(B.reopenJoint(jointCloseOf(B.sales, B.sales.deals[ids[3]]))).toBe(6);
    expect(status(B.sales, [hid, ...ids])).toEqual(Array(6).fill('open'));
    expect(res(B.sales, ids)).toEqual(Array(5).fill('YES'));
    await settle(B, A);
    expect(status(A.sales, [hid, ...ids])).toEqual(Array(6).fill('open'));
    // closed again once: one group, closed the same day
    A.closeJoint(hid);
    expect(new Set(ids.map((id) => A.sales.deals[id].closedDate))).toEqual(new Set([TODAY]));
  });
});

describe('its next round (เปิดรอบใหม่)', () => {
  const DAY = '2027-10-12';
  const group = (e: GccEngine, hid: string) => jointOf(e.sales, { id: hid })!;
  const history = (e: GccEngine, id: string) => Object.values(e.sales.log).filter((l) => l.deal === id).sort((a, b) => a.at.localeCompare(b.at)).map((l) => (l.detail ? `${l.action}: ${l.detail}` : l.action));
  const heads = (e: GccEngine, year: string) => Object.values(e.sales.deals).filter((d) => d.year === year && jointRole(e.sales, d) === 'header');
  /** made(), won and closed, kept until DAY. */
  async function won(A: GccEngine, B: GccEngine | null) {
    const x = await made(A, B);
    A.setStep(x.hid, CD, { d: '2026-10-05', n: 'YES' });
    A.closeJoint(x.hid, DAY);
    if (B) await settle(A, B);
    later();
    return x;
  }

  it('one press makes the joint quotation of the new year with every company, and nothing of the work; the old one keeps everything but its day; one push, the same on both browsers', async () => {
    const [A, B] = await team();
    const { hid, ids } = await won(A, B);
    const { recontact: _day, ...head } = structuredClone(A.sales.deals[hid]), rows = structuredClone(ids.map((id) => A.sales.deals[id]));
    pushes.get(A)!.length = 0;
    const h = A.newCycle(hid, '2570')!;
    expect(h).toMatchObject({ client: PAYER, year: '2570', section: 'Event Exhibition', resp: 'หมิว', service: ['CFP'], from: hid, jobStatus: 'open', forecast: null });
    await settle(A, B);
    for (const e of [A, B]) {
      const S = e.sales, g = group(e, h.id), made2570 = [h.id, ...g.members.map((x) => x.deal.id)];
      expect([jointRole(S, g.head), g.qt.title]).toEqual(['header', 'CFP 5 บริษัท (มจพ)']);
      expect(g.members.map((x) => [x.deal.client, x.deal.year, x.deal.resp, x.deal.from, x.m.share, x.m.pct])).toEqual(NAMES.map((n, i) => [n, '2570', OWNERS[i], ids[i], null, null]));
      expect([...Object.keys(S.steps), ...Object.keys(S.pays), ...Object.keys(S.acts || {}), ...Object.values(S.docs).map((x) => x.deal + '/')].filter((k) => made2570.some((id) => k.startsWith(id + '/')))).toEqual([]);
      expect(S.deals[hid]).toEqual(head);
      expect(ids.map((id) => S.deals[id])).toEqual(rows);
      expect(group(e, hid).members.map((x) => x.deal.id)).toEqual(ids);
      expect(history(e, hid).at(-1)).toBe('เปิดรอบใหม่ปี 2570: 5 บริษัท');
      made2570.forEach((id) => expect(history(e, id)).toEqual(['ต่อจากรอบปี 2569: Event Exhibition']));
    }
    expect(pushes.get(A)!.filter((p) => p.some((k) => /^(deal|jqt|jqm)\//.test(k)))).toHaveLength(1);
  });

  it('one that withdrew stays behind; a row of that year with nothing of its own is used; one with a job of its own is left alone; typed parts go along as the % they were', async () => {
    const [A] = await team();
    const { hid, ids } = await made(A, null);
    A.setJointMembers(hid, ids.map((id, i) => ({ deal: id, share: i ? null : 500000, pct: null })));
    A.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    A.setStep(ids[1], CD, { d: '2026-10-05', n: 'NO' });
    A.closeJoint(hid, DAY);
    const row = deal(A, NAMES[2], { year: '2570', service: ['CFP'], phone: '02-000-0000' }), own = deal(A, NAMES[3], { year: '2570', service: ['CFP'] });
    A.updatePayLine(own.id, 'PAY1', { amt: 5000, rel: 30 });
    later();
    const g = group(A, A.newCycle(hid, '2570')!.id);
    expect(g.members.map((x) => [x.deal.client, x.deal.id === row.id, x.m.share, x.m.pct])).toEqual([[NAMES[0], false, null, 60], [NAMES[2], true, null, 20], [NAMES[4], false, null, 20]]);
    expect(A.sales.deals[row.id]).toMatchObject({ phone: '02-000-0000', client: NAMES[2] });
    expect(history(A, row.id).at(-1)).toBe('เข้าร่วมใบเสนอราคาร่วม: CFP 5 บริษัท (มจพ) · ต่อจากรอบปี 2569');
    expect(jointRole(A.sales, own)).toBe('plain');
    expect(history(A, hid).at(-1)).toBe('เปิดรอบใหม่ปี 2570: 3 บริษัท');
  });

  it('not twice for one year, not beside one made by hand for the same payer and company, not when every company has a job of that year; said why', async () => {
    const [A] = await team();
    const { hid, ids } = await won(A, null), old = A.sales.deals[hid];
    const no = (year: string, why: string) => {
      const n = Object.keys(A.sales.deals).length;
      expect(A.cycleTaken(old, year)).toBe(why);
      expect(A.newCycle(hid, year)).toBeNull();
      expect(A.teamNote).toBe(why + ' จึงเปิดรอบใหม่ปีนี้ไม่ได้');
      expect(Object.keys(A.sales.deals)).toHaveLength(n);
    };
    expect(A.cycleTaken(old, '2570')).toBe('');
    A.newCycle(hid, '2570');
    no('2570', 'มีใบเสนอราคาร่วมปี 2570 แล้ว');
    const hand = (year: string, payer: string, service: string[]) => A.createJoint({ title: 'ทำเอง', payer, payerGid: null, year, section: 'Event Exhibition', resp: 'หมิว', service, total: 1000, docNo: 'QT-1', docDate: '2026-10-01', members: [{ name: NAMES[0], share: null, pct: null }] });
    await hand('2571', PAYER, ['CFP']);
    no('2571', 'มีใบเสนอราคาร่วมปี 2571 แล้ว');
    // another service of that payer, or another payer with one of the companies: not this one; that company is taken by the second
    await hand('2572', PAYER, ['CFO']);
    expect(A.cycleTaken(old, '2572')).toBe('');
    await hand('2573', 'ผู้จ่ายอื่น', ['CFP']);
    expect(group(A, A.newCycle(hid, '2573')!.id).members.map((x) => x.deal.client)).toEqual(NAMES.slice(1));
    NAMES.forEach((n) => A.updateDeal(deal(A, n, { year: '2574', service: ['CFP'] }).id, { jobStatus: 'closed' }));
    no('2574', 'ทุกบริษัทมีงานปี 2574 แล้ว');
    // one of its companies never starts a round by itself
    expect(A.newCycle(ids[0], '2575')).toBeNull();
  });

  it('a payer or a company linked to the registry since is the same one still', async () => {
    const [A] = await team();
    const { hid, ids } = await won(A, null), [c1, c2] = A.B.companies;
    await A.createJoint({ title: 'ทำเอง', payer: PAYER, payerGid: null, year: '2570', section: 'Event Exhibition', resp: 'หมิว', service: ['CFP'], total: 1000, docNo: 'QT-1', docDate: '2026-10-01', members: [{ name: NAMES[0], share: null, pct: null }] });
    A.updateDeal(hid, { gid: c1.id });
    A.updateDeal(ids[0], { gid: c2.id });
    expect(A.sales.deals[hid]).toMatchObject({ client: PAYER, gid: c1.id });
    expect(A.cycleTaken(A.sales.deals[hid], '2570')).toBe('มีใบเสนอราคาร่วมปี 2570 แล้ว');
  });

  it('the contacts go along, those linked from ผู้ติดต่อ too; a row of that year keeps a contact it has, linked or typed', async () => {
    const [A, B] = await team();
    const { hid, ids } = await won(A, null);
    const link = (id: string, name: string) => A.linkPerson(id, A.addPerson({ name, phone: '081-000-0000' }), { dealCompany: false });
    [hid, ...ids.slice(0, 4)].forEach((id, i) => expect(link(id, ['คุณผู้จ่าย', 'คุณหนึ่ง', 'คุณสอง', 'คุณสาม', 'คุณสี่'][i])).toBe(true));
    // rows of 2570 three of them have already: one with a contact linked, one with none, one with a contact typed
    const [linked] = [1, 2, 3].map((i) => deal(A, NAMES[i], { year: '2570', service: ['CFP'], ...(i === 3 ? { contactName: 'คุณพิมพ์เอง' } : {}) }));
    link(linked.id, 'คุณคนใหม่');
    later();
    const h = A.newCycle(hid, '2570')!;
    await settle(A, B);
    for (const e of [A, B]) {
      const who = (id: string) => e.dealPeople(id).map((p) => p.name);
      expect(who(h.id)).toEqual(['คุณผู้จ่าย']);
      expect(group(e, h.id).members.map((x) => who(x.deal.id))).toEqual([['คุณหนึ่ง'], ['คุณคนใหม่'], ['คุณสาม'], [], []]);
      expect(who(ids[0])).toEqual(['คุณหนึ่ง']);
    }
  });

  it('deleted by a teammate, who has not been heard of yet, and a row edited before anything is sent: all of it is there for everyone', async () => {
    const [A, B] = await team();
    const { hid } = await won(A, B);
    const first = A.newCycle(hid, '2570')!, rows = group(A, first.id).members.map((x) => x.deal.id);
    await settle(A);
    A.cancelJoint(first.id);
    rows.forEach((id) => A.deleteDeal(id));
    await settle(A);
    later();
    const h = B.newCycle(hid, '2570')!;
    B.updateDeal(rows[0], { phone: '02-111-1111' });
    B.updateDeal(h.id, { phone: '02-222-2222' });
    await settle(B, A);
    for (const e of [A, B]) {
      expect(group(e, h.id)?.members.map((x) => x.deal.id)).toEqual(rows);
      expect([rows[0], h.id].map((id) => e.sales.deals[id].phone)).toEqual(['02-111-1111', '02-222-2222']);
    }
  });

  it('two browsers ask for it before they hear of each other: one joint quotation, each company in it once, one line in each history', async () => {
    const [A, B] = await team();
    const { hid } = await won(A, B);
    const a = A.newCycle(hid, '2570')!, b = B.newCycle(hid, '2570')!;
    expect(b.id).toBe(a.id);
    await settle(A, B);
    await settle(A, B);
    for (const e of [A, B]) {
      expect(heads(e, '2570').map((d) => d.id)).toEqual([a.id]);
      expect(group(e, a.id).members.map((x) => x.deal.client)).toEqual(NAMES);
      expect(Object.values(e.sales.deals).filter((d) => d.year === '2570')).toHaveLength(6);
      expect(history(e, hid).filter((x) => x.startsWith('เปิดรอบใหม่'))).toHaveLength(1);
      expect(history(e, a.id)).toHaveLength(1);
    }
  });

  it('it keeps its year, as every new round does, also with companies whose rows were there before; cancelled, it can be opened again on the same rows', async () => {
    const [A] = await team();
    const { hid } = await won(A, null);
    const rows = NAMES.map((n) => deal(A, n, { year: '2570', service: ['CFP'] }).id);
    later();
    const h = A.newCycle(hid, '2570')!;
    expect(group(A, h.id).members.map((x) => x.deal.id)).toEqual(rows);
    expect(A.jointYearBlock(A.sales.deals[h.id])).toMatch(/^งานรอบใหม่ย้ายปีไม่ได้/);
    A.updateDeal(h.id, { year: '2571' });
    expect([h.id, ...rows].map((id) => A.sales.deals[id].year)).toEqual(Array(6).fill('2570'));
    A.cancelJoint(h.id);
    expect(A.sales.deals[h.id]).toBeUndefined();
    later();
    expect(group(A, A.newCycle(hid, '2570')!.id).members.map((x) => x.deal.id)).toEqual(rows);
  });

  it('a contact made as it is opened is noted on the old payer\'s row, with it', async () => {
    const [A] = await team();
    const { hid } = await won(A, null);
    A.newCycle(hid, '2570', { type: 'call', note: 'ลูกค้าขอใบใหม่' });
    expect(actsOf(A.sales, hid).map((x) => [x.type, x.note, x.d])).toEqual([['call', 'ลูกค้าขอใบใหม่', TODAY]]);
    expect(recontactOf(A.sales, A.sales.deals[hid])).toBe('');
  });
});

describe('an account that may not edit one of its rows (own work only)', () => {
  /** A team whose lead (หมิว) claimed the admin account, and เอก with a role that edits his own deals only. */
  async function accounts() {
    sim = createGasSim({ teamKey: '', kdfIter: 1000 });
    sim.setup();
    const L = mk('L');
    expect(await L.teamOpen(URL)).toBe('setup');
    await L.teamClaim(sim.ownerCode()!, 'lead', 'หมิว', 'lead-pass-123');
    const { id } = await L.roleSave({ n: 'ขายเฉพาะงานตัวเอง', d: '', c: { ...BUILTIN.sales.c, 'edit.deal': 'own', 'edit.pay': 'own' } });
    const { temp } = await L.adminCreate({ u: 'aek', name: 'เอก', role: id as Role });
    const S = mk('S');
    expect(await S.teamOpen(URL)).toBe('accounts');
    await S.teamLogin('aek', temp, true);
    await S.teamChangePassword('', 'aek-pass-123');
    await settle(S);
    expect(S.myCaps()!['edit.deal']).toBe('own');
    return { L, S };
  }

  it('closing is refused, naming the row and whose it is; nothing changes; the lead closes it as one', async () => {
    const { L, S } = await accounts();
    const { hid, ids } = await made(L, null, { resp: 'เอก', owners: ['เอก', 'เอก', 'หมิว', 'เอก', 'เอก'] });
    L.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    await settle(L, S);
    expect(S.canDeal('edit.deal', S.sales.deals[hid])).toBe(true);
    const why = S.jointCloseBlock(hid);
    expect(why).toBe(`ปิดงานไม่ได้: ${NAMES[2]} เป็นงานของ หมิว บัญชีของคุณแก้ไขแถวนั้นไม่ได้ ใบเสนอราคาร่วมปิดพร้อมกันทั้งใบ ให้ผู้รับผิดชอบแถวนั้นหรือหัวหน้าปิดงาน`);
    expect(S.closeJoint(hid)).toBe(0);
    expect(S.teamNote).toBe(why);
    expect(status(S.sales, [hid, ...ids])).toEqual(Array(6).fill('open'));
    expect(res(S.sales, ids)).toEqual(Array(5).fill(''));
    expect(S.teamPendingN).toBe(0);
    // the row it would change is the one that matters: closed and with its result already, it no longer stops it
    L.setStep(ids[2], CD, { d: '2026-10-05', n: 'YES' });
    L.updateDeal(ids[2], { jobStatus: 'closed' });
    await settle(L, S);
    expect(S.jointCloseBlock(hid)).toBe('');
    // the lead may edit every row: closed as one, the results recorded
    L.updateDeal(ids[2], { jobStatus: 'open' });
    await settle(L, S);
    expect(L.closeJoint(hid)).toBe(6);
    await settle(L, S);
    expect(status(S.sales, [hid, ...ids])).toEqual(Array(6).fill('closed'));
    expect(res(S.sales, ids)).toEqual(Array(5).fill('YES'));
    // reopening is refused the same way
    expect(S.reopenJoint(hid)).toBe(0);
    expect(S.teamNote).toBe(`เปิดงานอีกครั้งไม่ได้: ${NAMES[2]} เป็นงานของ หมิว บัญชีของคุณแก้ไขแถวนั้นไม่ได้ ใบเสนอราคาร่วมเปิดกลับพร้อมกันทั้งใบ ให้ผู้รับผิดชอบแถวนั้นหรือหัวหน้าเปิดงานอีกครั้ง`);
    expect(status(S.sales, [hid, ...ids])).toEqual(Array(6).fill('closed'));
    expect(jointOf(S.sales, { id: hid })!.members).toHaveLength(5);
  });

  it('"เลิกทำ" is for all of it or none: a row that has become somebody else\'s since is named and nothing moves; back in their hands, it is undone', async () => {
    const { L, S } = await accounts();
    const { hid, ids } = await made(L, null, { resp: 'เอก', owners: Array(5).fill('เอก') });
    L.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    await settle(L, S);
    expect(S.closeJoint(hid)).toBe(6);
    await settle(S, L);
    L.updateDeal(ids[2], { resp: 'หมิว' });
    await settle(L, S);
    expect(S.undoCloseJoint(hid)).toBe(0);
    expect(S.teamNote).toBe(`เปิดงานอีกครั้งไม่ได้: ${NAMES[2]} เป็นงานของ หมิว บัญชีของคุณแก้ไขแถวนั้นไม่ได้ ใบเสนอราคาร่วมเปิดกลับพร้อมกันทั้งใบ ให้ผู้รับผิดชอบแถวนั้นหรือหัวหน้าเปิดงานอีกครั้ง`);
    expect([status(S.sales, [hid, ...ids]), res(S.sales, ids), S.teamPendingN]).toEqual([Array(6).fill('closed'), Array(5).fill('YES'), 0]);
    L.updateDeal(ids[2], { resp: 'เอก' });
    await settle(L, S);
    expect(S.undoCloseJoint(hid)).toBe(6);
    await settle(S, L);
    expect([status(L.sales, [hid, ...ids]), res(L.sales, ids)]).toEqual([Array(6).fill('open'), Array(5).fill('')]);
  });

  it('its next round is refused the same way, naming the company and whose it is; not for one that had withdrawn; nor without the right to make joint quotations', async () => {
    const { L, S } = await accounts();
    const { hid, ids } = await made(L, null, { resp: 'เอก', owners: ['เอก', 'เอก', 'หมิว', 'เอก', 'เอก'] });
    L.setStep(hid, CD, { d: '2026-10-05', n: 'YES' });
    L.closeJoint(hid);
    await settle(L, S);
    const why = `เปิดรอบใหม่ไม่ได้: ${NAMES[2]} เป็นงานของ หมิว บัญชีของคุณแก้ไขแถวนั้นไม่ได้ ให้ผู้รับผิดชอบแถวนั้นหรือหัวหน้าเปิดรอบใหม่`;
    expect(S.cycleDeny(S.sales.deals[hid], '2570')).toBe(why);
    expect(S.newCycle(hid, '2570')).toBeNull();
    expect([S.teamNote, S.teamPendingN, Object.values(S.sales.deals).filter((d) => d.year === '2570').length]).toEqual([why, 0, 0]);
    L.setStep(ids[2], CD, { d: '2026-10-06', n: 'NO' });
    await settle(L, S);
    expect(S.cycleDeny(S.sales.deals[hid], '2570')).toBe('');
    const h = S.newCycle(hid, '2570')!;
    await settle(S, L);
    expect(jointOf(L.sales, h)!.members.map((x) => [x.deal.client, x.deal.resp])).toEqual([0, 1, 3, 4].map((i) => [NAMES[i], 'เอก']));
    // a role that may edit jobs but make no joint quotation
    const { 'edit.jqt': _jqt, ...caps } = BUILTIN.sales.c;
    const { id } = await L.roleSave({ n: 'ไม่ทำใบร่วม', d: '', c: caps });
    const { temp } = await L.adminCreate({ u: 'bee', name: 'บี', role: id as Role });
    const N = mk('N');
    expect(await N.teamOpen(URL)).toBe('accounts');
    await N.teamLogin('bee', temp, true);
    await N.teamChangePassword('', 'bee-pass-123');
    await settle(N);
    expect(N.newCycle(hid, '2571')).toBeNull();
    expect(N.teamNote).toBe('บัญชีของคุณสร้างใบเสนอราคาร่วมไม่ได้');
  });

  it('a quotation of another person: refused, said whose', async () => {
    const { L, S } = await accounts();
    const { hid } = await made(L, null, { resp: 'หมิว', owners: ['เอก', 'เอก', 'เอก', 'เอก', 'เอก'] });
    await settle(L, S);
    expect(S.jointCloseBlock(hid)).toBe('ปิดงานไม่ได้: ใบเสนอราคาร่วมนี้เป็นงานของ หมิว บัญชีของคุณแก้ไขแถวนั้นไม่ได้');
    expect(S.closeJoint(hid)).toBe(0);
  });
});
