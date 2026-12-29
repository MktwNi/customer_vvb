/**
 * ผู้ดูแลหลักและผู้ดูแลรอง in the engine (lib/owners.ts), end to end with the real team script in the simulator: a job
 * saved with several names in one text is read as its people and saved so at its next edit, two people changing who looks
 * after a job at the same time never lose anyone, and what copies a job (a new cycle, a joint quotation) copies them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { json } from './registryXlsx.engine.helpers';
import { memoryStore } from './storage';
import { newDeal, type Deal } from './sales';
import type { RoundRaw } from './types';

vi.setConfig({ testTimeout: 60000 });
const KEY = 'test-key-123';
const URL = 'https://script.google.com/macros/s/o/exec';

let sim: GasSim, A: GccEngine, B: GccEngine;
let offline = false;
/** A browser on the first rows of the registry, its page load done: enough for the Sales Tracker's own records. */
const mk = (store = memoryStore()) => {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const rows = g.rows.slice(0, 60), ids = new Set(rows.map((r: unknown[]) => r[0]));
  const e = new GccEngine();
  e.base = { asOf: g.asOf, dicts: g.dicts, rows, cdicts: c.dicts, certs: c.rows.filter((r: unknown[]) => ids.has(r[0])), source: 'file' };
  e.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  e.ref = '2026-10-06';
  e.rebuild();
  e.loading = false;
  e.transport = async (_u, body) => {
    if (offline) throw new TypeError('Failed to fetch');
    return sim.post(body);
  };
  e.fileTransport = async (_u, body) => sim.post(body);
  e.store = store;
  return e;
};
const syncAll = async () => {
  for (const e of [A, B, A, B]) await e.teamSync();
};
/** What the team's sheet holds of a job. */
const inSheet = (id: string) => sim.post({ action: 'pull', since: 0, key: KEY }).rows!.filter((r) => r.k === 'deal/' + id).at(-1)!.v as Deal;
const people = (e: GccEngine, id: string) => [e.sales.deals[id].resp, e.sales.deals[id].co || []];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-10-06T05:00:00Z'));
  offline = false;
  sim = createGasSim({ teamKey: KEY });
  A = mk();
  B = mk();
  for (const e of [A, B]) expect(await e.teamConnect(URL, KEY)).toBe(true);
});
afterEach(() => {
  A.dispose();
  B.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
/** A job the team has, with these people, that both browsers have read. */
const job = async (p: Partial<Deal>) => {
  const d = A.addDeal({ client: 'ลูกค้าทดสอบ', section: 'Partner', year: '2569', ...p });
  await syncAll();
  return d.id;
};
/** Both change the job before either hears of the other: A's reaches the sheet first. */
const atOnce = async (a: () => void, b: () => void) => {
  offline = true;
  a();
  vi.setSystemTime(Date.now() + 1000);
  b();
  offline = false;
  await syncAll();
  await syncAll();
};

describe('a job saved before ผู้ดูแลรอง, several names in one text', () => {
  const old = (id: string, resp: string) => ({ ...newDeal({ id, client: 'งานเก่า', year: '2569', section: 'Partner', phone: '02-000-0000' }, 'สมชาย', '2026-09-01T03:00:00.000Z'), resp });

  it('is read as its main one and the others, and nothing is written for it', async () => {
    sim.post({ action: 'push', key: KEY, by: 'สมชาย', ops: [{ k: 'deal/old1', v: old('old1', 'สมชาย.สมหญิง,วิชัย') }] });
    await syncAll();
    for (const e of [A, B]) {
      expect(people(e, 'old1')).toEqual(['สมชาย', ['สมหญิง', 'วิชัย']]);
      expect(e.teamPendingN).toBe(0);
    }
    expect(inSheet('old1').resp).toBe('สมชาย.สมหญิง,วิชัย');
  });

  it('is saved in the new shape at its next edit, whatever is edited', async () => {
    sim.post({ action: 'push', key: KEY, by: 'สมชาย', ops: [{ k: 'deal/old1', v: old('old1', 'สมชาย, มาลี') }] });
    await syncAll();
    A.updateDeal('old1', { phone: '02-111-1111' });
    await syncAll();
    expect(inSheet('old1')).toMatchObject({ resp: 'สมชาย', co: ['มาลี'], phone: '02-111-1111' });
    expect(people(B, 'old1')).toEqual(['สมชาย', ['มาลี']]);
  });

  it('two people change its people at once: what each did stands', async () => {
    sim.post({ action: 'push', key: KEY, by: 'สมชาย', ops: [{ k: 'deal/old1', v: old('old1', 'สมชาย, มาลี') }] });
    await syncAll();
    // the sheet still holds the one text when B's change meets a teammate's row: A only wrote a phone number
    await atOnce(
      () => sim.post({ action: 'push', key: KEY, by: 'สมชาย', ops: [{ k: 'deal/old1', v: { ...old('old1', 'สมชาย, มาลี'), phone: '02-222-2222' } }] }),
      () => B.updateDeal('old1', { co: ['มาลี', 'วิชัย'] }),
    );
    for (const e of [A, B]) expect(e.sales.deals.old1).toMatchObject({ resp: 'สมชาย', co: ['มาลี', 'วิชัย'], phone: '02-222-2222' });
  });

  it('and so is one whose other fields two people change at once: it is saved in the new shape', async () => {
    sim.post({ action: 'push', key: KEY, by: 'สมชาย', ops: [{ k: 'deal/old1', v: old('old1', 'สมชาย, มาลี') }] });
    await syncAll();
    await atOnce(
      () => sim.post({ action: 'push', key: KEY, by: 'สมชาย', ops: [{ k: 'deal/old1', v: { ...old('old1', 'สมชาย, มาลี'), phone: '02-222-2222' } }] }),
      () => B.updateDeal('old1', { email: 'a@example.com' }),
    );
    expect(inSheet('old1')).toMatchObject({ resp: 'สมชาย', co: ['มาลี'], phone: '02-222-2222', email: 'a@example.com' });
  });

  it('kept in this browser: read the same when the page opens', async () => {
    const ls = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, String(v)), removeItem: (k: string) => void ls.delete(k) });
    vi.stubGlobal('fetch', async (u: string) => {
      try {
        return new Response(JSON.stringify(json(String(u).split('/').pop()!)));
      } catch {
        return new Response('', { status: 404 });
      }
    });
    const e = new GccEngine();
    e.homeTeam = '';
    e.store = memoryStore();
    const one = newDeal({ id: 'd2', client: 'งานเดียว', year: '2569', resp: 'ฝ่ายขาย/การตลาด' }, 'สมชาย', '2026-09-01T03:00:00.000Z');
    await e.store.set('sales', { deals: { old1: old('old1', 'สมชาย, มาลี'), d2: one } });
    const p = e.load();
    await vi.advanceTimersByTimeAsync(100);
    await p;
    expect(people(e, 'old1')).toEqual(['สมชาย', ['มาลี']]);
    expect(e.sales.deals.d2).toEqual(one); // a job with one name is left as it is
    e.dispose();
  });
});

it('a file imported with several names in one cell (lib/importJobs): its main one and the others, for the whole team', async () => {
  const f = Object.assign(new Blob(['\ufeffลูกค้า,บริการ,ผู้รับผิดชอบ\r\nบริษัท ตัวอย่างหนึ่ง จำกัด,CFO,"สมชาย, มาลี"\r\nบริษัท ตัวอย่างสอง จำกัด,CFO,วิชัย\r\n']), { name: 'งานขาย.csv' }) as File;
  expect((await A.importTracker(f, '2569')).deals).toBe(2);
  await syncAll();
  for (const e of [A, B]) {
    const of = (client: string) => people(e, Object.values(e.sales.deals).find((d) => d.client === client)!.id);
    expect(of('บริษัท ตัวอย่างหนึ่ง จำกัด')).toEqual(['สมชาย', ['มาลี']]);
    expect(of('บริษัท ตัวอย่างสอง จำกัด')).toEqual(['วิชัย', []]);
  }
});

describe('changing who looks after a job', () => {
  it('the main one alone, the others alone, or both at once: the job and its history say so', async () => {
    const id = await job({ resp: 'สมชาย' });
    const last = () => Object.values(A.sales.log).filter((l) => l.deal === id).sort((x, y) => x.at.localeCompare(y.at)).at(-1)!;
    const step = (p: Partial<Deal>) => {
      vi.setSystemTime(Date.now() + 3600000); // (edits close together are one history line)
      A.updateDeal(id, p);
      return [...people(A, id), last().action, last().detail];
    };
    expect(step({ co: ['มาลี'] })).toEqual(['สมชาย', ['มาลี'], 'แก้ไข', 'ผู้ดูแลรอง']);
    expect(step({ resp: 'มาลี', co: ['สมชาย'] })).toEqual(['มาลี', ['สมชาย'], 'แก้ไข', 'ผู้ดูแลหลัก, ผู้ดูแลรอง']);
    expect(step({ co: [] })).toEqual(['มาลี', [], 'แก้ไข', 'ผู้ดูแลรอง']);
    expect('co' in A.sales.deals[id]).toBe(false);
    expect(step({ resp: 'วิชัย' })).toEqual(['วิชัย', [], 'แก้ไข', 'ผู้ดูแลหลัก']);
    await syncAll();
    expect(inSheet(id).resp).toBe('วิชัย');
    expect('co' in inSheet(id)).toBe(false);
    expect(people(B, id)).toEqual(['วิชัย', []]);
  });

  it('several names typed as the main one are the main one and the others', async () => {
    const id = await job({ resp: 'สมชาย' });
    A.updateDeal(id, { resp: 'มาลี, วิชัย' });
    expect(people(A, id)).toEqual(['มาลี', ['วิชัย']]);
    await syncAll();
    expect(inSheet(id)).toMatchObject({ resp: 'มาลี', co: ['วิชัย'] });
    // taking the main one off while others are on the job: the first of them steps up
    A.updateDeal(id, { resp: '' });
    expect(people(A, id)).toEqual(['วิชัย', []]);
    // the same people again change nothing
    const n = Object.keys(A.sales.log).length;
    A.updateDeal(id, { resp: 'วิชัย', co: ['วิชัย'] });
    expect(Object.keys(A.sales.log).length).toBe(n);
  });

  it('the main one named and nothing said of the others: one of them changes places with the old one', async () => {
    const id = await job({ resp: 'สมชาย', co: ['มาลี', 'วิชัย'] });
    A.updateDeal(id, { resp: 'วิชัย' });
    expect(people(A, id)).toEqual(['วิชัย', ['มาลี', 'สมชาย']]);
    A.updateDeal(id, { resp: 'สุดา' });
    expect(people(A, id)).toEqual(['สุดา', ['มาลี', 'สมชาย']]);
  });
});

describe('two people change it at the same time', () => {
  it('one adds a person, the other takes another off: both stand', async () => {
    const id = await job({ resp: 'สมชาย', co: ['มาลี'] });
    await atOnce(() => A.updateDeal(id, { co: [] }), () => B.updateDeal(id, { co: ['มาลี', 'วิชัย'] }));
    for (const e of [A, B]) expect(people(e, id)).toEqual(['สมชาย', ['วิชัย']]);
  });

  it('one adds a person, the other makes one of them the main one: everyone is on the job once', async () => {
    const id = await job({ resp: 'สมชาย', co: ['มาลี'] });
    await atOnce(() => A.updateDeal(id, { co: ['มาลี', 'วิชัย'] }), () => B.updateDeal(id, { resp: 'มาลี', co: ['สมชาย'] }));
    for (const e of [A, B]) {
      expect(e.sales.deals[id].resp).toBe('มาลี');
      expect([...e.sales.deals[id].co!].sort()).toEqual(['วิชัย', 'สมชาย'].sort());
    }
  });

  it('both pick another main one: the later pick is the main one, and nobody is off the job', async () => {
    const id = await job({ resp: 'สมชาย', co: ['มาลี', 'วิชัย'] });
    await atOnce(() => A.updateDeal(id, { resp: 'วิชัย', co: ['มาลี', 'สมชาย'] }), () => B.updateDeal(id, { resp: 'มาลี', co: ['สมชาย', 'วิชัย'] }));
    for (const e of [A, B]) {
      expect(e.sales.deals[id].resp).toBe('มาลี');
      expect([...e.sales.deals[id].co!].sort()).toEqual(['วิชัย', 'สมชาย'].sort());
    }
  });

  it('both pick someone who was not on the job: the later pick is the main one, the other one\'s is a ผู้ดูแลรอง', async () => {
    const id = await job({ resp: 'สมชาย' });
    await atOnce(() => A.updateDeal(id, { resp: 'มาลี' }), () => B.updateDeal(id, { resp: 'วิชัย' }));
    for (const e of [A, B]) expect(people(e, id)).toEqual(['วิชัย', ['มาลี']]);
    expect(inSheet(id)).toMatchObject({ resp: 'วิชัย', co: ['มาลี'] });
    // a pick made with the other one on the screen takes their place, as always
    A.updateDeal(id, { resp: 'สุดา' });
    await syncAll();
    for (const e of [A, B]) expect(people(e, id)).toEqual(['สุดา', ['มาลี']]);
  });

  it('one picks another main one, the other takes the old one off: the one picked looks after it', async () => {
    const id = await job({ resp: 'สมชาย' });
    await atOnce(() => A.updateDeal(id, { resp: 'มาลี' }), () => B.updateDeal(id, { resp: '' }));
    for (const e of [A, B]) expect(people(e, id)).toEqual(['มาลี', []]);
  });

  it('nine others, and each adds one more: both are on it, though ten are the most to pick', async () => {
    const nine = Array.from({ length: 9 }, (_, i) => 'คน ' + i), id = await job({ resp: 'สมชาย', co: nine });
    await atOnce(() => A.updateDeal(id, { co: [...nine, 'มาลี'] }), () => B.updateDeal(id, { co: [...nine, 'วิชัย'] }));
    for (const e of [A, B]) expect(people(e, id)).toEqual(['สมชาย', [...nine, 'มาลี', 'วิชัย']]);
    expect(inSheet(id).co).toHaveLength(11);
  });

  it('one adds a person whom the other makes the main one: the main one is not one of the others too', async () => {
    const id = await job({ resp: 'สมชาย' });
    await atOnce(() => A.updateDeal(id, { resp: 'มาลี' }), () => B.updateDeal(id, { co: ['มาลี'] }));
    for (const e of [A, B]) expect(people(e, id)).toEqual(['มาลี', []]);
  });

  it('a change to something else leaves the people as the other one put them', async () => {
    const id = await job({ resp: 'สมชาย', co: ['มาลี'] });
    await atOnce(() => A.updateDeal(id, { resp: 'มาลี', co: ['สมชาย'] }), () => B.updateDeal(id, { phone: '02-333-3333' }));
    for (const e of [A, B]) expect(e.sales.deals[id]).toMatchObject({ resp: 'มาลี', co: ['สมชาย'], phone: '02-333-3333' });
  });
});

describe('two changes waiting in one browser', () => {
  it('its two tabs, before either is sent: both stand, and a job without the others holds no empty list', async () => {
    const id = await job({ resp: 'สมชาย', co: ['มาลี'] });
    const T = mk(A.store); // the same browser's other tab
    expect(await T.teamConnect(URL, KEY)).toBe(true);
    offline = true;
    A.updateDeal(id, { resp: 'มาลี', co: ['สมชาย'] });
    await (A as unknown as { pq: Promise<unknown> }).pq;
    vi.setSystemTime(Date.now() + 1000);
    T.updateDeal(id, { co: ['มาลี', 'วิชัย'] }); // this tab still shows สมชาย as the main one
    await (T as unknown as { pq: Promise<unknown> }).pq;
    offline = false;
    for (const e of [T, A, B, T]) await e.teamSync();
    expect(inSheet(id)).toMatchObject({ resp: 'มาลี', co: ['สมชาย', 'วิชัย'] });
    offline = true;
    A.updateDeal(id, { co: ['สมชาย'] });
    A.updateDeal(id, { co: [] });
    offline = false;
    await syncAll();
    expect('co' in inSheet(id)).toBe(false);
    T.dispose();
  });
});

describe('two tabs of one browser that each pick another main one before either is sent', () => {
  const twoTabs = async () => {
    const id = await job({ resp: 'สมชาย' }), T = mk(A.store);
    expect(await T.teamConnect(URL, KEY)).toBe(true);
    const wrote = (e: GccEngine) => (e as unknown as { pq: Promise<unknown> }).pq;
    offline = true;
    A.updateDeal(id, { resp: 'มาลี' });
    await wrote(A);
    vi.setSystemTime(Date.now() + 1000);
    T.updateDeal(id, { resp: 'วิชัย' }); // this tab still shows สมชาย as the main one
    await wrote(T);
    offline = false;
    return { id, T };
  };
  it('the later one is the main one, the other one a ผู้ดูแลรอง', async () => {
    const { id, T } = await twoTabs();
    for (const e of [T, A, B, T]) await e.teamSync();
    for (const e of [A, B, T]) expect(people(e, id)).toEqual(['วิชัย', ['มาลี']]);
    T.dispose();
  });
  it('and a teammate\'s change that comes first takes neither off', async () => {
    const { id, T } = await twoTabs();
    B.updateDeal(id, { phone: '02-444-4444' });
    for (const e of [B, T, A, B, T]) await e.teamSync();
    for (const e of [A, B, T]) expect(e.sales.deals[id]).toMatchObject({ resp: 'วิชัย', co: ['มาลี'], phone: '02-444-4444' });
    T.dispose();
  });
});

describe('what is made from a job has its people', () => {
  it('a new cycle', async () => {
    const id = await job({ resp: 'สมชาย', co: ['มาลี'], jobStatus: 'closed', closedDate: '2026-10-01' });
    const d = A.newCycle(id, '2570')!;
    expect(people(A, d.id)).toEqual(['สมชาย', ['มาลี']]);
    A.updateDeal(d.id, { co: [] });
    expect(people(A, id)).toEqual(['สมชาย', ['มาลี']]); // the old one's are its own
  });

  it('a joint quotation made from it, and a company\'s new row made like its own', async () => {
    const from = await job({ client: 'บริษัท ต้นทาง จำกัด', resp: 'สมชาย', co: ['มาลี'], forecast: 1000 });
    await A.attachDoc(from, Object.assign(new Blob(['%PDF-1.4 q'], { type: 'application/pdf' }), { name: 'q.pdf' }), { kind: 'quotation', amount: 1000, target: 'forecast', basis: 'total', detected: 1000, docNo: 'QT-1', docDate: '' });
    const last = await job({ client: 'บริษัท ปีก่อน จำกัด', year: '2568', resp: 'วิชัย', co: ['สมหญิง'] });
    const spec = { payer: 'ผู้จ่าย', payerGid: null, title: '', year: '2569', section: 'Partner', resp: 'สมชาย', service: [], total: 1000, docNo: 'QT-1', docDate: '' };
    const { hid } = await A.createJoint({ ...spec, from, members: [{ deal: from, share: null, pct: null }, { like: last, share: null, pct: null }] });
    expect(people(A, hid)).toEqual(['สมชาย', ['มาลี']]);
    const row = Object.values(A.sales.deals).find((d) => d.client === 'บริษัท ปีก่อน จำกัด' && d.year === '2569')!;
    expect(people(A, row.id)).toEqual(['วิชัย', ['สมหญิง']]);
    // with another main one picked in the form, the job's others are not taken along
    const from2 = await job({ client: 'บริษัท ต้นทางสอง จำกัด', resp: 'สมชาย', co: ['มาลี'] });
    const two = await A.createJoint({ ...spec, resp: 'วิชัย', members: [{ deal: from2, share: null, pct: null }] });
    expect(people(A, two.hid)).toEqual(['วิชัย', []]);
  });
});

describe('เลิกทำ after companies were sent to the table', () => {
  it('leaves the row that someone has been put on as ผู้ดูแลรอง since: that is a change like any other', () => {
    const ids = A.B.companies.slice(0, 3).map((c) => c.id);
    A.setOwners(ids, 'สมชาย');
    const r = A.addDealsFromCompanies(ids, { year: '2569' });
    A.updateDeal(r.ids[1], { co: ['มาลี'] });
    expect(people(A, r.ids[1])).toEqual(['สมชาย', ['มาลี']]);
    expect(A.undoSent(r.k)).toEqual({ removed: 2, kept: 1 });
    expect(Object.keys(A.sales.deals)).toEqual([r.ids[1]]);
  });
});

describe('a file from the old tracker', () => {
  it('a row that names several people is a job with its ผู้ดูแลหลัก and ผู้ดูแลรอง at once, here and in the sheet', async () => {
    const f = Object.assign(new Blob([JSON.stringify({ rows: [{ type: 'section', name: 'TGO' }, { type: 'client', client: 'ลูกค้าจากไฟล์', resp: 'สมชาย, มาลี' }] })]), { name: 'x.json' }) as File;
    await A.importTracker(f, '2569');
    const d = Object.values(A.sales.deals).find((x) => x.client === 'ลูกค้าจากไฟล์')!;
    expect(people(A, d.id)).toEqual(['สมชาย', ['มาลี']]);
    await syncAll();
    expect(inSheet(d.id)).toMatchObject({ resp: 'สมชาย', co: ['มาลี'] });
    expect(people(B, d.id)).toEqual(['สมชาย', ['มาลี']]);
  });
});

describe('the export', () => {
  it('RESPONSIBLE is the main one; the others have a column of their own, after every older one', async () => {
    const a = await job({ client: 'งานสองคน', resp: 'สมชาย', co: ['มาลี', 'วิชัย'] }), b = await job({ client: 'งานคนเดียว', resp: 'มาลี' });
    const [head, x, y] = A.salesCsv([A.sales.deals[a], A.sales.deals[b]]).split('\r\n').map((l) => l.slice(1, -1).split('","'));
    const at = head.indexOf('RESPONSIBLE'), co = head.indexOf('ผู้ดูแลรอง');
    expect(head[co - 1]).toBe('ติดต่อใหม่');
    expect([x[at], x[co], y[at], y[co]]).toEqual(['สมชาย', 'มาลี, วิชัย', 'มาลี', '']);
  });

  it('the names used in the data include the others\' (who needs an account)', async () => {
    await job({ resp: 'สมชาย', co: ['มาลี'] });
    expect(A.legacyNames().map((x) => x.name)).toEqual(expect.arrayContaining(['สมชาย', 'มาลี']));
  });
});
