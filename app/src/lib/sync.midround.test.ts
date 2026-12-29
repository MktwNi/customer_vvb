/**
 * A person goes on working while this browser talks to the team: a change made in the few milliseconds in which a round
 * (engine syncRoundBody) puts what it read together with the queue. Found by ticking names one after the other (29 Dec
 * 2569, ผู้ดูแลรอง): the second name went off the screen again, and the next pick was made without it. Run against the real
 * team script (team-sync/Code.gs in the simulator), with a browser store that takes a moment to write, as IndexedDB does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { json } from './registryXlsx.engine.helpers';
import { memoryStore, type KVStore } from './storage';
import type { Deal, SalesState } from './sales';
import type { RoundRaw } from './types';

vi.setConfig({ testTimeout: 60000 });
const KEY = 'test-key-123';
const URL = 'https://script.google.com/macros/s/m/exec';

let sim: GasSim, A: GccEngine, B: GccEngine;
/** What A's browser keeps. */
let kept: KVStore;
/** Runs once, at that moment of A's next round: when its queue has just been read, when the team's answer to the pull is
 *  there, or when the queue, put right by what was pulled, has just been written. */
let atRead: (() => void) | null = null, atPull: (() => void) | null = null, atWrite: (() => void) | null = null, pulled = false;
const turn = () => new Promise<void>((ok) => setImmediate(ok));

const mk = (watched: boolean, disk = memoryStore()) => {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const rows = g.rows.slice(0, 60), ids = new Set(rows.map((r: unknown[]) => r[0]));
  const e = new GccEngine();
  e.base = { asOf: g.asOf, dicts: g.dicts, rows, cdicts: c.dicts, certs: c.rows.filter((r: unknown[]) => ids.has(r[0])), source: 'file' };
  e.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  e.ref = '2026-10-06';
  e.rebuild();
  e.loading = false;
  e.transport = async (_u, body) => {
    const r = sim.post(body);
    if (watched && body.action === 'pull') {
      pulled = true;
      const f = atPull;
      atPull = null;
      f?.();
    }
    return r;
  };
  e.fileTransport = async (_u, body) => sim.post(body);
  const store = { ...disk }, update = store.update, get = store.get;
  store.get = (async (k: string) => {
    const out = await get(k);
    if (watched && atRead && /pend/i.test(k)) {
      const f = atRead;
      atRead = null;
      f();
    }
    return out;
  }) as typeof store.get;
  store.update = (async (k: string, fn: (cur: unknown) => unknown) => {
    await turn();
    const out = await update(k, fn as never);
    if (watched && pulled && atWrite && /pend/i.test(k)) {
      const f = atWrite;
      atWrite = null;
      f();
    }
    return out;
  }) as typeof store.update;
  e.store = store;
  return e;
};
const inSheet = (id: string) => sim.post({ action: 'pull', since: 0, key: KEY }).rows!.filter((r) => r.k === 'deal/' + id).at(-1)!.v as Deal;
const settle = async () => {
  for (const e of [A, B, A, B, A]) await e.teamSync();
};
const D = (e: GccEngine, id: string) => e.sales.deals[id];
const who = (d: Deal) => [d.resp, ...(d.co || [])].join(', ');

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-10-06T05:00:00Z'));
  atRead = atPull = atWrite = null;
  pulled = false;
  sim = createGasSim({ teamKey: KEY });
  A = mk(true, (kept = memoryStore()));
  B = mk(false);
  for (const e of [A, B]) expect(await e.teamConnect(URL, KEY)).toBe(true);
});
afterEach(() => {
  A.dispose();
  B.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
/** Two jobs of the team's, which both browsers have read. */
const jobs = async () => {
  const ids = ['บริษัท หนึ่ง', 'บริษัท สอง'].map((client) => A.addDeal({ client, year: '2569', section: 'SET/mai', resp: 'สมหญิง', forecast: 1000 }).id);
  await settle();
  pulled = false;
  return ids;
};

describe('a change made while a round puts the team\'s records and the queue together', () => {
  it('two names ticked one after the other: the second stays on the screen, and both reach the team', async () => {
    const [id] = await jobs();
    B.updateDeal(id, { forecast: 5000 });
    await B.teamSync();
    A.updateDeal(id, { resp: 'สมหญิง', co: ['ก้อง'] });
    atWrite = () => A.updateDeal(id, { resp: 'สมหญิง', co: ['ก้อง', 'มาลี'] });
    await A.teamSync();
    expect(atWrite).toBeNull(); // (it was made at that moment)
    expect(who(D(A, id))).toBe('สมหญิง, ก้อง, มาลี');
    await settle();
    for (const d of [D(A, id), D(B, id), inSheet(id)]) expect([who(d), d.forecast]).toEqual(['สมหญิง, ก้อง, มาลี', 5000]);
  });

  it('a name picked on what is on the screen then loses nobody', async () => {
    const [id] = await jobs();
    B.updateDeal(id, { forecast: 5000 });
    await B.teamSync();
    A.updateDeal(id, { resp: 'สมหญิง', co: ['ก้อง'] });
    atWrite = () => A.updateDeal(id, { resp: 'สมหญิง', co: ['ก้อง', 'มาลี'] });
    await A.teamSync();
    expect(atWrite).toBeNull();
    const { co = [] } = D(A, id);
    A.updateDeal(id, { resp: 'ก้อง', co: co.map((x) => (x === 'ก้อง' ? 'สมหญิง' : x)) });
    await settle();
    expect(who(inSheet(id))).toBe('ก้อง, สมหญิง, มาลี');
  });

  it('the first change to a record, made then: the teammate\'s change to it stays too', async () => {
    const [id, other] = await jobs();
    B.updateDeal(id, { forecast: 5000 });
    B.updateDeal(other, { forecast: 7000 });
    await B.teamSync();
    A.updateDeal(id, { co: ['ก้อง'] });
    atWrite = () => A.updateDeal(other, { co: ['มาลี'] });
    await A.teamSync();
    expect(atWrite).toBeNull();
    await settle();
    for (const d of [D(A, other), D(B, other), inSheet(other)]) expect([who(d), d.forecast]).toEqual(['สมหญิง, มาลี', 7000]);
  });

  it('a second change just before the answer comes, not yet in the stored queue: the first one is not lost', async () => {
    const [id] = await jobs();
    B.updateDeal(id, { forecast: 5000 });
    await B.teamSync();
    A.updateDeal(id, { actual: 800 });
    await turn();
    await turn();
    atPull = () => A.updateDeal(id, { co: ['ก้อง'] });
    await A.teamSync();
    expect(atPull).toBeNull();
    expect([who(D(A, id)), D(A, id).actual]).toEqual(['สมหญิง, ก้อง', 800]);
    await settle();
    for (const d of [D(A, id), D(B, id), inSheet(id)]) expect([who(d), d.forecast, d.actual]).toEqual(['สมหญิง, ก้อง', 5000, 800]);
  });

  it('a change made just as the round reads the queue: it stays on the screen beside the teammate\'s', async () => {
    const [id] = await jobs();
    B.updateDeal(id, { forecast: 5000 });
    await B.teamSync();
    atRead = () => A.updateDeal(id, { co: ['ก้อง'] });
    await A.teamSync();
    expect(atRead).toBeNull();
    expect([who(D(A, id)), D(A, id).forecast]).toEqual(['สมหญิง, ก้อง', 5000]);
    await settle();
    for (const d of [D(A, id), D(B, id), inSheet(id)]) expect([who(d), d.forecast]).toEqual(['สมหญิง, ก้อง', 5000]);
  });

  it('made in this browser\'s other tab: both tabs\' names reach the team, and are there when the page opens again', async () => {
    for (const at of ['read', 'write'] as const) {
      const [id] = await jobs();
      const T = mk(false, kept); // the other tab: the same browser store
      expect(await T.teamConnect(URL, KEY)).toBe(true);
      B.updateDeal(id, { forecast: 5000 });
      await B.teamSync();
      A.updateDeal(id, { co: ['ก้อง'] });
      const tick = () => T.updateDeal(id, { co: ['มาลี'] }); // (it does not show ก้อง yet)
      if (at === 'read') atRead = tick;
      else atWrite = tick;
      await A.teamSync();
      expect([atRead, atWrite]).toEqual([null, null]);
      for (const e of [T, A, B, T]) await e.teamSync();
      for (const d of [D(A, id), D(T, id), D(B, id), inSheet(id)]) expect([at, who(d).split(', ').sort(), d.resp, d.forecast]).toEqual([at, ['ก้อง', 'มาลี', 'สมหญิง'], 'สมหญิง', 5000]);
      T.dispose();
      expect(who((await kept.get<SalesState>('sales'))!.deals[id]).split(', ').sort()).toEqual(['ก้อง', 'มาลี', 'สมหญิง']);
    }
  });

  it('puts it together again, but sends a file to the bin once', async () => {
    const [id] = await jobs();
    const doc = { id: 'd1', kind: 'other', name: 'a.pdf', mime: 'application/pdf', size: 1, at: '2026-10-06T05:00:00Z', by: '', fileId: '' };
    const team = (v: unknown) => sim.post({ action: 'push', key: KEY, ops: [{ k: `ddoc/${id}/d1`, v, by: 'B' }] });
    team(doc);
    await settle();
    pulled = false;
    const bin: unknown[] = [];
    A.fileTransport = async (_u, body) => (bin.push([body.action, body.fileId]), sim.post(body));
    A.deleteDoc(id, 'd1');
    team({ ...doc, fileId: 'drive-1' }); // (its file got there meanwhile)
    B.updateDeal(id, { forecast: 5000 });
    await B.teamSync();
    A.updateDeal(id, { co: ['ก้อง'] });
    atWrite = () => A.updateDeal(id, { co: ['ก้อง', 'มาลี'] });
    await A.teamSync();
    expect(atWrite).toBeNull();
    expect(bin).toEqual([['delfile', 'drive-1']]);
  });

  it('a job a teammate deleted stays deleted, whatever is changed on it at that moment', async () => {
    const [id] = await jobs();
    B.deleteDeal(id);
    await B.teamSync();
    A.updateDeal(id, { co: ['ก้อง'] });
    atWrite = () => A.updateDeal(id, { co: ['ก้อง', 'มาลี'] });
    await A.teamSync();
    expect(atWrite).toBeNull();
    await settle();
    expect([D(A, id), D(B, id)]).toEqual([undefined, undefined]);
    expect(sim.post({ action: 'pull', since: 0, key: KEY }).rows!.filter((r) => r.k === 'deal/' + id).at(-1)!.del).toBe(true);
  });
});
