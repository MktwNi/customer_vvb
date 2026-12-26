/**
 * The team lead's daily TGO file on a team, through the real team script in the simulator (team-sync/Code.gs): one account saves
 * it, everyone gets its certificates and contacts, a viewer cannot save it, and nothing a teammate typed is lost.
 * Every company, number and address is made up.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { json } from './registryXlsx.engine.helpers';
import { memoryStore } from './storage';
import type { Role } from './teamSync';
import type { FileContact, FileRow } from './tgoFile';
import type { Dataset } from './types';

vi.setConfig({ testTimeout: 60000 });
const URL = 'https://script.google.com/macros/s/a/exec';
const LS = new Map<string, Map<string, string>>();
let cur = '';
const ls = () => LS.get(cur) || (LS.set(cur, new Map()), LS.get(cur)!);
vi.stubGlobal('localStorage', {
  getItem: (k: string) => ls().get(k) ?? null,
  setItem: (k: string, v: string) => void ls().set(k, String(v)),
  removeItem: (k: string) => void ls().delete(k),
});
const T0 = new Date('2026-12-26T08:00:00Z');
const ONE = 'บริษัท ตัวอย่างหนึ่ง จำกัด', TWO = 'บริษัท ทดสอบสอง จำกัด', NEW = 'บริษัท ยังไม่มีในระบบ จำกัด';
let base: Dataset, sim: GasSim;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const co = (id: number, name: string) => g.rows[0].map((x: unknown, i: number) => (i === 0 ? id : i === 1 ? name : typeof x === 'number' ? 0 : ''));
  base = { asOf: g.asOf, dicts: g.dicts, rows: [co(1, ONE), co(2, TWO)], cdicts: c.dicts, certs: [], source: 'file' };
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
interface Tab { e: GccEngine; raw: GccEngine; off: boolean }
const tabs: Tab[] = [];
afterEach(() => {
  tabs.splice(0).forEach((t) => t.e.dispose());
  LS.clear();
});
/** One browser: its own local store, talking to the simulated script (`off`: no connection). */
function mk(browser: string): Tab {
  const raw = new GccEngine();
  raw.homeTeam = '';
  raw.base = structuredClone(base);
  raw.R = [];
  raw.ref = '2026-12-26';
  raw.store = memoryStore();
  raw.rebuild();
  raw.loading = false;
  const tab: Tab = { raw, e: raw, off: false };
  const post = async (_u: string, body: Record<string, unknown>) => {
    if (tab.off) throw new Error('offline');
    return sim.post(body) as Record<string, unknown>;
  };
  raw.transport = post;
  raw.fileTransport = post;
  tab.e = new Proxy(raw, {
    get(t, p) {
      cur = browser;
      const v = Reflect.get(t, p, t);
      return typeof v === 'function' ? (...a: unknown[]) => ((cur = browser), (v as (...x: unknown[]) => unknown).apply(t, a)) : v;
    },
  });
  tabs.push(tab);
  return tab;
}
const tick = () => new Promise<void>((r) => setImmediate(r));
async function settle(...ts: Tab[]) {
  for (let i = 0; i < 2; i++)
    for (const t of ts) {
      await t.e.teamSyncNow();
      await tick();
    }
}
async function lead() {
  vi.setSystemTime(T0);
  sim = createGasSim({ teamKey: '', kdfIter: 1000 });
  sim.setup();
  const L = mk('L');
  expect(await L.e.teamOpen(URL)).toBe('setup');
  await L.e.teamClaim(sim.ownerCode()!, 'lead', 'หมิว', 'lead-pass-123');
  await settle(L);
  return L;
}
async function member(L: Tab, u: string, name: string, role: Role) {
  const { temp } = await L.e.adminCreate({ u, name, role: 'viewer' });
  if (role !== 'viewer') await L.e.adminUpdate(u, { role });
  const M = mk(u);
  expect(await M.e.teamOpen(URL)).toBe('accounts');
  await M.e.teamLogin(u, temp, true);
  await M.e.teamChangePassword('', u + '-pass-123');
  await settle(M);
  return M;
}
const src = (v: string, s = 'เว็บบริษัท') => ({ v, src: s });
const row = (org: string, id: string, c: Partial<FileContact> | null = null): FileRow => ({
  rowNo: +id, ct: c && { phones: [], emails: [], web: '', line: '', fb: '', ...c },
  it: { id, cert: 'TGO CFO FY27-' + id, org, act: '', branch: '', prov: '', apBE: '', exBE: '', ap: '2026-12-23', ex: '2027-12-22', fy: 'FY27', addr: 'ที่อยู่ตัวอย่าง' },
});
const FILE = { pulled: '2026-12-25', rows: [row(ONE, '9100', { phones: [src('02-000-1234')], line: '@example' }), row(TWO, '9101'), row(NEW, '9102', { phones: [src('02-000-7777')] })] };
const co = (t: Tab, id: number) => t.e.B.byId.get(id)!;
const form = (t: Tab, id: number, over: object) => ({ phone: co(t, id).phone, email: co(t, id).email, web: co(t, id).web, note: t.e.contacts[id]?.note || '', line: t.e.contacts[id]?.line || '', fb: '', ...over });

/** `fn` runs once this browser has read the team's data next, before it writes: a teammate's change it has not seen. */
function afterNextRead(t: Tab, fn: () => Promise<unknown>) {
  const post = t.raw.transport;
  t.raw.transport = async (u, body) => {
    const r = await post(u, body);
    if (body.action === 'pull') {
      t.raw.transport = post;
      await fn();
    }
    return r;
  };
}

describe('team mode: the daily file', () => {
  it('one account saves it and everyone has its certificates, contacts and date; a viewer reads them and cannot save one', async () => {
    const L = await lead();
    const A = await member(L, 'aek', 'เอก', 'sales');
    const V = await member(L, 'vee', 'วี', 'viewer');
    expect(await V.e.applyTgoFile(FILE)).toMatchObject({ ok: false, msg: 'บัญชีนี้นำเข้าข้อมูลไม่ได้ ดูตัวอย่างได้เท่านั้น' });
    expect(V.e.teamPendingN).toBe(0);
    expect(await A.e.applyTgoFile(FILE)).toMatchObject({ ok: true, msg: 'บันทึกแล้ว ใบรับรองใหม่เข้าระบบ 2 ใบ · รอตรวจ 1 ใบ · เพิ่มข้อมูลติดต่อ 1 บริษัท' });
    expect(A.e.teamPendingN).toBe(0);
    await settle(L, V);
    for (const t of [L, V]) {
      expect((t.e.certsBy.get(1) || []).map((x) => x.cert)).toEqual(['TGO CFO FY27-9100']);
      expect(t.e.tgoRows('p').map((x) => x.rid)).toEqual(['9102']);
      expect(co(t, 1)).toMatchObject({ phone: '02-000-1234', hasPh: true });
      expect(t.e.contacts[1]).toMatchObject({ line: '@example', file: { d: '2026-12-25', src: { '020001234': 'เว็บบริษัท' } } });
      expect(t.e.tgoFile).toEqual({ d: '2026-12-25', at: T0.toISOString(), by: 'เอก', a: 2, p: 1, c: 1 });
    }
  });
  it('adds after what a teammate typed a moment ago, which this browser has not read yet', async () => {
    const L = await lead();
    const A = await member(L, 'aek', 'เอก', 'sales');
    A.e.saveContact(co(A, 1), form(A, 1, { phone: '081-000-9999', note: 'คุณบี' }));
    await A.e.teamSyncNow();
    expect(L.e.contacts[1]).toBeUndefined();
    await L.e.applyTgoFile(FILE);
    await settle(A);
    for (const t of [L, A]) expect(t.e.contacts[1]).toMatchObject({ phone: '081-000-9999 | 02-000-1234', note: 'คุณบี', line: '@example' });
  });
  it('the same file the next day writes nothing but its date', async () => {
    const L = await lead();
    await L.e.applyTgoFile(FILE);
    await settle(L); // (its own rows are read back on the next round)
    const seq = L.e.teamCfg!.seq;
    vi.setSystemTime(new Date('2026-12-27T08:00:00Z'));
    expect((await L.e.applyTgoFile(FILE)).msg).toBe('ไม่มีอะไรใหม่ในไฟล์นี้ ข้อมูลในระบบครบแล้ว');
    await settle(L);
    expect(L.e.teamCfg!.seq).toBe(seq + 1);
    expect(L.e.tgoFile).toMatchObject({ at: '2026-12-27T08:00:00.000Z', a: 0, p: 0, c: 0 });
  });
  it('numbers two people take out at the same time both stay out', async () => {
    const L = await lead();
    const A = await member(L, 'aek', 'เอก', 'sales');
    const two = { pulled: '2026-12-25', rows: [row(ONE, '9100', { phones: [src('02-000-1234')], emails: [src('info@example.com')], line: '@example' })] };
    await L.e.applyTgoFile(two);
    await settle(A);
    A.e.saveContact(co(A, 1), form(A, 1, { phone: '' }));
    L.e.saveContact(co(L, 1), form(L, 1, { email: '' }));
    await settle(A, L, A);
    await L.e.applyTgoFile(two);
    await settle(A);
    for (const t of [L, A]) expect(t.e.contacts[1]).toMatchObject({ phone: '', email: '', line: '@example', gone: expect.arrayContaining(['020001234', 'info@example.com']) });
  });
  const NUMBERS = { pulled: '2026-12-25', rows: [row(ONE, '9100', { phones: [src('02-000-1234')] })] };
  const MORE = { pulled: '2026-12-26', rows: [row(ONE, '9100', { phones: [src('02-000-1234'), src('038-000-123')], web: 'https://www.example.com', line: '@example' })] };
  it('a teammate\'s change that lands while a file is being saved stands: the file adds to it, and puts back nothing they took out', async () => {
    const L = await lead();
    const A = await member(L, 'aek', 'เอก', 'sales');
    await L.e.applyTgoFile(NUMBERS);
    await settle(L, A);
    vi.setSystemTime(new Date('2026-12-26T09:00:00Z'));
    afterNextRead(L, async () => {
      A.e.saveContact(co(A, 1), form(A, 1, { phone: '081-000-9999', line: '@team', note: 'คุณบี' }));
      await A.e.teamSyncNow();
      vi.setSystemTime(new Date('2026-12-26T09:01:00Z')); // the file is saved after it
    });
    expect((await L.e.applyTgoFile(MORE)).ok).toBe(true);
    await settle(L, A);
    for (const t of [L, A])
      expect(t.e.contacts[1]).toMatchObject({
        phone: '081-000-9999 | 038-000-123', web: 'https://www.example.com', line: '@team', note: 'คุณบี', gone: ['020001234'], at: '2026-12-26T09:00:00.000Z',
        file: { d: '2026-12-26', src: { '020001234': 'เว็บบริษัท', '038000123': 'เว็บบริษัท' } },
      });
  });
  it('a change made without a connection keeps the numbers a file added meanwhile', async () => {
    const L = await lead();
    const A = await member(L, 'aek', 'เอก', 'sales');
    await L.e.applyTgoFile(NUMBERS);
    await settle(L, A);
    A.off = true;
    A.e.saveContact(co(A, 1), form(A, 1, { phone: '02-000-1234 | 081-000-9999' }));
    A.e.saveContact(co(A, 1), form(A, 1, { phone: '02-000-1234 ต่อ 5 | 081-000-8888' }));
    await L.e.applyTgoFile(MORE);
    A.off = false;
    await settle(A, L);
    for (const t of [L, A]) expect(t.e.contacts[1]).toMatchObject({ phone: '02-000-1234 ต่อ 5 | 038-000-123 | 081-000-8888', line: '@example', gone: ['0810009999'] });
  });
  it('an edit of a company whose file numbers are still to be sent goes with them, on a teammate\'s change', async () => {
    const L = await lead();
    const A = await member(L, 'aek', 'เอก', 'sales');
    await L.e.applyTgoFile(NUMBERS);
    await settle(L, A);
    afterNextRead(L, async () => (L.off = true)); // the connection drops before anything is sent
    expect((await L.e.applyTgoFile(MORE)).msg).toMatch(/จะส่งให้ทีมเองเมื่อเชื่อมต่อได้$/);
    L.e.saveContact(co(L, 1), form(L, 1, { phone: '02-000-1234 | 081-000-7777' }));
    A.e.saveContact(co(A, 1), form(A, 1, { phone: '02-000-1234 | 081-000-9999' }));
    await A.e.teamSyncNow();
    L.off = false;
    await settle(L, A);
    for (const t of [L, A]) expect(t.e.contacts[1]).toMatchObject({ phone: '02-000-1234 | 081-000-9999 | 081-000-7777', line: '@example', web: 'https://www.example.com', gone: ['038000123'] });
  });
  it('saves nothing without the team\'s latest data', async () => {
    const L = await lead();
    L.off = true;
    expect(await L.e.applyTgoFile(FILE)).toMatchObject({ ok: false, msg: 'เชื่อมต่อข้อมูลของทีมไม่ได้ จึงยังไม่ได้บันทึก ลองใหม่อีกครั้ง' });
    expect(L.e.contacts).toEqual({});
    expect(L.e.tgo).toEqual({});
    expect(L.e.teamPendingN).toBe(0);
    // the first round of a page that just opened has not come back yet
    L.off = false;
    L.raw.team = { ...L.raw.team, last: '' };
    expect((await L.e.applyTgoFile(FILE)).ok).toBe(false);
  });
  it('waits for every part of the registry\'s phone numbers, so none is hidden behind a file\'s', async () => {
    const L = await lead();
    const part = (n: number, coRows: Record<string, [string, string]>) => ({ v: 1 as const, n, of: 2, set: 'S', asOf: '', co: coRows, ce: {}, fa: {}, at: '', by: '' });
    const give = (n: number, c: Record<string, [string, string]>) => {
      L.raw.pdata[n] = part(n, c);
      (L.raw as unknown as { privChanged(): void }).privChanged();
      L.raw.rebuild();
    };
    give(0, {});
    expect(await L.e.applyTgoFile(FILE)).toMatchObject({ ok: false, msg: 'เบอร์โทรของทะเบียนยังโหลดไม่ครบ รอสักครู่แล้วกดบันทึกอีกครั้ง' });
    give(1, { 1: ['0-2000-3333', ''] });
    expect((await L.e.applyTgoFile(FILE)).ok).toBe(true);
    expect(co(L, 1).phone).toBe('0-2000-3333 | 02-000-1234');
  });
});
