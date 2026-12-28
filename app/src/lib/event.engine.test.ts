/**
 * คอร์สอบรม in the engine with personal accounts, end to end with the real team script in the simulator
 * (team-sync/Code.gs): what ดูคอร์สอบรม (ev.view) opens and closes takes effect while the app is open. Given, the
 * runs arrive by themselves; taken away, they leave this browser at once, with the attendees' phone numbers and
 * e-mails. The same in the browser's other tabs, and for an account signing in again over the app.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { memoryStore, PREF } from './storage';
import { ciKey, orderKey, ordersOf, type EvRecs } from './evStore';
import type { CapId } from './caps';
import type { Dataset, RoundRaw } from './types';

vi.setConfig({ testTimeout: 30000 });
const URL = 'https://script.google.com/macros/s/x/exec';
const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(DATA + '/' + f, 'utf8'));

/** localStorage per browser: each engine reads and writes the one of its browser. */
const LS = new Map<string, Map<string, string>>();
let cur = '';
const ls = () => LS.get(cur) || (LS.set(cur, new Map()), LS.get(cur)!);
vi.stubGlobal('localStorage', {
  getItem: (k: string) => ls().get(k) ?? null,
  setItem: (k: string, v: string) => void ls().set(k, String(v)),
  removeItem: (k: string) => void ls().delete(k),
});

const T0 = new Date('2026-12-22T03:00:00Z');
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

type Store = ReturnType<typeof memoryStore>;
interface Tab { e: GccEngine; browser: string; store: Store; sent: Record<string, unknown>[] }
const tabs: Tab[] = [];
/** While set, every pull reply reaches the browsers without its training rows (none of their deletions either). */
let dropEvRows = false;
/** Browsers that reach nothing for now. */
const cut = new Set<string>();
afterEach(() => {
  tabs.splice(0).forEach((t) => t.e.dispose());
  LS.clear();
  dropEvRows = false;
  cut.clear();
  vi.setSystemTime(T0);
});

/** An engine on `browser` (a second tab of it: pass that tab's store). */
function mk(browser: string, store: Store = memoryStore()): Tab {
  const raw = new GccEngine();
  raw.homeTeam = '';
  raw.base = structuredClone(base);
  raw.R = R.map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  raw.ref = '2026-12-22';
  raw.store = store;
  raw.rebuild();
  raw.loading = false;
  const sent: Record<string, unknown>[] = [];
  const post = async (_u: string, body: Record<string, unknown>) => {
    if (cut.has(browser)) throw new TypeError('Failed to fetch');
    sent.push(body);
    const r = sim.post(body) as Record<string, unknown>;
    if (dropEvRows && body.action === 'pull' && Array.isArray(r.rows)) r.rows = (r.rows as { k: string }[]).filter((x) => !x.k.startsWith('evrun/'));
    return r;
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
  const tab = { e, browser, store, sent };
  tabs.push(tab);
  return tab;
}
const tick = () => new Promise<void>((r) => setImmediate(r));
async function settle(...ts: Tab[]) {
  for (let i = 0; i < 3; i++)
    for (const t of ts) {
      await t.e.teamSyncNow();
      await tick();
    }
}
const event = (t: Tab, key: string) => (t.e as unknown as { teamPrefsChanged: (e: { key: string }) => void }).teamPrefsChanged({ key });

/** The lead's browser, with one run and one registered attendee on the sheet. */
async function lead() {
  sim = createGasSim({ teamKey: '', kdfIter: 1000 });
  sim.setup();
  const L = mk('L');
  expect(await L.e.teamOpen(URL)).toBe('setup');
  await L.e.teamClaim(sim.ownerCode()!, 'lead', 'หมิว', 'lead-pass-123');
  const run = L.e.addRun({ course: 'cfo-basic', start: '2026-12-22', days: 1, time: '09:00–16:00', mode: 'onsite', venue: 'ห้อง ก', seats: 40, normal: 4000, early: 0, earlyDays: 0, hours: 6 })!;
  const o = L.e.saveOrder(run.id, { payer: 'บริษัท ก จำกัด', juristic: true, gcc: '', amount: 4000, pay: 'paid', src: '', consent: { course: true, news: false, sales: false }, people: [{ name: 'คุณก ข', en: '', role: '', table: 1, phone: '081-111-1111', email: 'kor@example.com' }] })!;
  await settle(L);
  return { L, run, pid: o.people[0].id! };
}
/** An account (พนักงานขาย or ดูอย่างเดียว: no ดูคอร์สอบรม of its own) signed in on `browser`, with the extras given first. */
async function member(L: Tab, u: string, extras: CapId[] = [], browser = u, store?: Store, role: 'sales' | 'viewer' = 'sales') {
  const { temp } = await L.e.adminCreate({ u, name: u, role });
  if (extras.length) await give(L, u, ...extras);
  const M = mk(browser, store);
  expect(await M.e.teamOpen(URL)).toBe('accounts');
  await M.e.teamLogin(u, temp, true);
  await M.e.teamChangePassword('', u + '-pass-123');
  await settle(M);
  return M;
}
/** The admin gives an account extras (ให้สิทธิ์เพิ่ม), or takes one away (เอาออก). */
const give = (L: Tab, u: string, ...k: CapId[]) => L.e.grantSave(u, k.map((x) => ({ k: x, s: 'all' as const })));
const take = (L: Tab, u: string, k: CapId) => L.e.grantDel(u, k);
const runsOf = (t: Tab) => t.e.evRuns().map((r) => r.name);
const phones = (t: Tab, run: string) => ordersOf(t.e.ev, run).flatMap((o) => o.people.map((p) => p.phone));
/** The page opened again on the browser of `t`, its account still signed in: it starts from what the browser kept. */
async function reopen(t: Tab) {
  const T = mk(t.browser, t.store);
  T.e.ev = (await t.store.get<EvRecs>('ev')) || {};
  await T.e.teamOpen(URL);
  event(T, PREF.session);
  await settle(T);
  return T;
}
/** What the browser keeps of an account's changes not sent yet. */
const waiting = async (t: Tab, u: string) => (await t.store.get<{ k: string; v?: unknown }[]>(`teamPending:${URL}#${u}`)) || [];
/** An attendee's phone number put right in their registration. */
function fixPhone(t: Tab, run: string, phone: string) {
  const o = ordersOf(t.e.ev, run)[0];
  t.e.saveOrder(run, { ...o, people: [{ ...o.people[0], phone }] });
  return 'evrun/' + orderKey(run, o.id);
}

describe('ดูคอร์สอบรม given or taken away while the app is open', () => {
  it('given: the runs, with their registrations, arrive without signing in again or reloading', async () => {
    const { L, run } = await lead();
    const S = await member(L, 'aek');
    expect([S.e.can('ev.view'), runsOf(S)]).toEqual([false, []]);
    await give(L, 'aek', 'ev.view');
    await settle(S);
    expect(S.e.can('ev.view')).toBe(true);
    expect(runsOf(S)).toEqual(['CFO พื้นฐาน รุ่น 1']);
    expect(phones(S, run.id)).toEqual(['0811111111']);
  });
  it('taken away: the runs, the attendees\' phones and e-mails and the certificates kept here leave this browser at once, not only through the deletions the next pull brings', async () => {
    const { L, run, pid } = await lead();
    await L.e.attachCertFile(run.id, Object.assign(new Blob(['%PDF-1.4 x'], { type: 'application/pdf' }), { name: 'ใบประกาศ.pdf' }), { pages: 1, map: { [pid]: 1 }, how: 'order' });
    await settle(L);
    const S = await member(L, 'aek', ['ev.view']);
    expect(phones(S, run.id)).toEqual(['0811111111']);
    await S.e.certFileBlob(run.id); // opened once: this browser keeps a copy
    await tick();
    expect(await S.store.get('evcert:' + run.id)).not.toBeNull();
    // from here the script's training rows never reach this browser: only hearing of the change can drop them
    dropEvRows = true;
    await take(L, 'aek', 'ev.view');
    await settle(S);
    expect(S.e.can('ev.view')).toBe(false);
    expect(S.e.ev).toEqual({});
    expect(await S.store.get('ev')).toEqual({});
    expect(await S.store.get('evcert:' + run.id)).toBeNull();
  });
  it('taken away, everything is pulled again; given back, the runs return', async () => {
    const { L, run } = await lead();
    const S = await member(L, 'aek', ['ev.view']);
    await take(L, 'aek', 'ev.view');
    S.sent.length = 0;
    await settle(S);
    expect(S.sent.filter((b) => b.action === 'pull').map((b) => b.since)).toContain(0);
    expect(S.e.ev).toEqual({});
    await give(L, 'aek', 'ev.view');
    await settle(S);
    expect(phones(S, run.id)).toEqual(['0811111111']);
  });
  it('a check-in still waiting to be sent when the right goes: the team does not take it, and nothing of the run stays here', async () => {
    const { L, run, pid } = await lead();
    const S = await member(L, 'aek', ['ev.view', 'ev.edit']);
    await take(L, 'aek', 'ev.view');
    expect(S.e.staffCheckIn(run.id, 1, 0, pid, 'คุณก ข', '09:05')).toBe(true); // this browser has not heard yet
    await settle(S);
    expect([S.e.can('ev.edit'), S.e.teamPendingN, S.e.ev]).toEqual([false, 0, {}]);
    expect(S.e.teamNote).toContain('แก้ไม่ได้');
    await settle(L);
    expect(L.e.ev[ciKey(run.id, 1, 0, pid)]).toBeUndefined();
  });
  it('taken away from an account that may change nothing else: its changes not sent yet go too, not kept waiting with the attendees\' numbers in them', async () => {
    const { L, run } = await lead();
    const S = await member(L, 'aek', ['ev.view', 'ev.edit'], 'aek', undefined, 'viewer');
    cut.add('aek');
    const k = fixPhone(S, run.id, '082-222-2222');
    await S.e.teamSyncNow();
    expect((await waiting(S, 'aek')).map((x) => x.k)).toEqual([k]);
    await take(L, 'aek', 'ev.view');
    cut.clear();
    await settle(S);
    expect([S.e.can('ev.view'), S.e.teamPendingN, await waiting(S, 'aek')]).toEqual([false, 0, []]);
    expect(S.e.teamNote).toContain('แก้ไม่ได้');
  });
  it('the same in the other tab where the change was made, as soon as it hears', async () => {
    const { L, run } = await lead();
    const store = memoryStore();
    const T1 = await member(L, 'aek', ['ev.view', 'ev.edit'], 'X', store, 'viewer');
    const T2 = await reopen(T1);
    cut.add('X');
    fixPhone(T2, run.id, '082-222-2222');
    await T2.e.teamSyncNow();
    cut.clear();
    expect(T2.e.teamPendingN).toBe(1);
    await take(L, 'aek', 'ev.view');
    await settle(T1);
    event(T2, PREF.session);
    expect([T2.e.teamPendingN, T2.e.ev]).toEqual([0, {}]); // before its own next round
    await settle(T2);
    expect(await waiting(T2, 'aek')).toEqual([]);
  });
  it('the browser would not delete what it kept: tried again when the page is opened again', async () => {
    const { L, run, pid } = await lead();
    await L.e.attachCertFile(run.id, Object.assign(new Blob(['%PDF-1.4 x'], { type: 'application/pdf' }), { name: 'ใบประกาศ.pdf' }), { pages: 1, map: { [pid]: 1 }, how: 'order' });
    await settle(L);
    const S = await member(L, 'aek', ['ev.view']);
    await S.e.certFileBlob(run.id);
    await tick();
    const held = (await S.store.get('ev')) as object, works = { ...S.store };
    const no = async () => {
      throw new DOMException('Transaction aborted', 'AbortError');
    };
    Object.assign(S.store, { del: no, delAll: no, set: (k: string, v: unknown) => (k === 'ev' ? no() : works.set(k, v)), update: (k: string, fn: never) => (k === 'ev' ? no() : works.update(k, fn)) });
    await take(L, 'aek', 'ev.view');
    await settle(S);
    expect(await S.store.get('ev')).toEqual(held);
    expect(await S.store.get('evcert:' + run.id)).not.toBeNull();
    Object.assign(S.store, works);
    dropEvRows = true; // not through the deletions a pull brings
    await reopen(S);
    expect(await S.store.get('ev')).toEqual({});
    expect(await S.store.get('evcert:' + run.id)).toBeNull();
  });
  it('another account signing in on a shared computer, without ดูคอร์สอบรม: the certificates the one before opened go too', async () => {
    const { L, run, pid } = await lead();
    await L.e.attachCertFile(run.id, Object.assign(new Blob(['%PDF-1.4 x'], { type: 'application/pdf' }), { name: 'ใบประกาศ.pdf' }), { pages: 1, map: { [pid]: 1 }, how: 'order' });
    await settle(L);
    const S = await member(L, 'aek', ['ev.view']);
    await S.e.certFileBlob(run.id);
    await tick();
    await S.e.teamLogout();
    const { temp } = await L.e.adminCreate({ u: 'bee', name: 'bee', role: 'sales' });
    await S.e.teamLogin('bee', temp, false);
    await S.e.teamChangePassword('', 'bee-pass-123');
    await settle(S);
    expect([S.e.me(), S.e.ev, await S.store.get('ev')]).toEqual(['bee', {}, {}]);
    expect(await S.store.get('evcert:' + run.id)).toBeNull();
  });
  it('the browser\'s other tab, which hears of it from this one: the same there', async () => {
    const { L, run } = await lead();
    const store = memoryStore();
    const T1 = await member(L, 'aek', [], 'X', store);
    const T2 = mk('X', store);
    await T2.e.teamOpen(URL);
    event(T2, PREF.session);
    await settle(T2);
    expect([T2.e.auth, T2.e.can('ev.view'), runsOf(T2)]).toEqual(['', false, []]);
    await give(L, 'aek', 'ev.view');
    await settle(T1);
    event(T2, PREF.session);
    await settle(T2);
    expect([T2.e.can('ev.view'), runsOf(T2)]).toEqual([true, ['CFO พื้นฐาน รุ่น 1']]);
    await take(L, 'aek', 'ev.view');
    await settle(T1);
    event(T2, PREF.session);
    expect([T2.e.can('ev.view'), T2.e.ev]).toEqual([false, {}]); // before its own next pull
    await settle(T2);
    expect(phones(T2, run.id)).toEqual([]);
    expect(await store.get('ev')).toEqual({});
  });
  it('changed while the session had ended: signing in again over the app follows it', async () => {
    const { L } = await lead();
    const S = await member(L, 'aek');
    const again = async () => {
      expect(S.e.auth).toBe('expired');
      await S.e.teamLogin('aek', 'aek-pass-123', true);
    };
    await L.e.adminKick('aek');
    await S.e.teamSyncNow();
    await give(L, 'aek', 'ev.view');
    await again();
    await settle(S);
    expect(runsOf(S)).toEqual(['CFO พื้นฐาน รุ่น 1']);
    await L.e.adminKick('aek');
    await S.e.teamSyncNow();
    await take(L, 'aek', 'ev.view');
    await again();
    expect(S.e.ev).toEqual({});
  });
});

describe('ดูงานที่ปรึกษา (cs.view), hidden by the script the same way', () => {
  it('given: the projects arrive while the app is open; taken away, they go', async () => {
    const { L } = await lead();
    const p = L.e.addProject({ name: 'บริษัท ข | CFO', client: 'บริษัท ข จำกัด', gid: null, deal: '', owner: 'หมิว', tpl: 'cfo', start: '2026-12-14', budget: 120000 })!;
    await settle(L);
    const S = await member(L, 'aek');
    expect(S.e.projects()).toEqual([]);
    await give(L, 'aek', 'cs.view');
    await settle(S);
    expect(S.e.projects().map((x) => x.id)).toEqual([p.id]);
    await take(L, 'aek', 'cs.view');
    await settle(S);
    expect(S.e.projects()).toEqual([]);
    expect(await S.store.get('cproj')).toEqual({});
  });
});
