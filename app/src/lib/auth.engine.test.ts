/**
 * Team accounts in the engine, run against the real team script (team-sync/Code.gs in the simulator):
 * a team-code team switching to accounts with edits still queued, one browser shared by two people,
 * sessions that end, roles that change, tabs that miss each other's sign-ins and outs, files not
 * uploaded yet, and the older script (before the switch, and pasted back after it).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { memoryStore, prefs, PREF } from './storage';
import type { Role, Session, SyncOp, TeamCfg } from './teamSync';
import { closeReady, type DealDoc, type PlanInput, type SalesState } from './sales';
import { BUILTIN_TPL } from './consult';
import type { Dataset, RoundRaw } from './types';

vi.setConfig({ testTimeout: 30000 });
const KEY = 'test-key-123';
const URL = 'https://script.google.com/macros/s/c/exec';
/** The link built into the site (a later deployment of the same script: same sheet, same secret). */
const HOME = 'https://script.google.com/macros/s/home/exec';
const ROOT = join(__dirname, '..', '..', '..');
const DATA = join(ROOT, 'project', 'data');
const V2 = readFileSync(join(ROOT, 'team-sync', 'fixtures', 'Code.v2.gs'), 'utf8');
const json = (f: string) => JSON.parse(readFileSync(DATA + '/' + f, 'utf8'));
const pendKey = (url: string) => 'teamPending:' + url;

/** localStorage per browser: each engine reads and writes the one of its browser. */
const LS = new Map<string, Map<string, string>>();
let cur = '';
const ls = () => LS.get(cur) || (LS.set(cur, new Map()), LS.get(cur)!);
vi.stubGlobal('localStorage', {
  getItem: (k: string) => ls().get(k) ?? null,
  setItem: (k: string, v: string) => void ls().set(k, String(v)),
  removeItem: (k: string) => void ls().delete(k),
});
const at = <T,>(browser: string, fn: () => T) => ((cur = browser), fn());

/** A browser's network, and the actions it sent (file requests as 'file:<action>'). `lost`: the next
 *  push reaches the sheet, its reply doesn't. `hold`: runs before a request is sent (may wait, or throw
 *  as a network error would). `files: 'fail'`: uploads and other file requests fail. */
interface Net { offline: boolean; fail: null | 'drop' | 'lost'; sent: string[]; hold?: (body: Record<string, unknown>) => Promise<void> | void; files?: 'fail' }
type Store = ReturnType<typeof memoryStore>;
interface Tab { e: GccEngine; net: Net; store: Store; browser: string }

let base: Dataset, R: RoundRaw[], sim: GasSim;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-10-06T05:00:00Z'));
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const rows = g.rows.slice(0, 200);
  const ids = new Set(rows.map((r: unknown[]) => r[0]));
  base = { asOf: g.asOf, dicts: g.dicts, rows, cdicts: c.dicts, certs: c.rows.filter((r: unknown[]) => ids.has(r[0])), source: 'file' };
  R = json('rounds.json');
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const tabs: Tab[] = [];
afterEach(() => {
  tabs.splice(0).forEach((t) => t.e.dispose());
  LS.clear();
  slow = null;
});

/** An engine on `browser` (a second tab of it: pass that tab's store). Every call through it uses
 *  that browser's localStorage. */
function mk(browser: string, store: Store = memoryStore()): Tab {
  const raw = new GccEngine();
  raw.homeTeam = ''; // whatever VITE_TEAM_URL says: home-team tests set it (home())
  raw.base = structuredClone(base);
  raw.R = R.map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  raw.ref = '2026-10-06';
  raw.store = store;
  raw.rebuild();
  raw.loading = false;
  const net: Net = { offline: false, fail: null, sent: [] };
  raw.transport = async (_u, body) => {
    if (net.offline) throw new TypeError('Failed to fetch');
    if (net.hold) await net.hold(body);
    net.sent.push(String(body.action));
    if (body.action === 'push' && net.fail) {
      const f = net.fail;
      net.fail = null;
      if (f === 'drop') throw new TypeError('Failed to fetch');
      sim.post(body);
      throw new TypeError('Failed to fetch'); // delivered, reply lost
    }
    return sim.post(body);
  };
  raw.fileTransport = async (_u, body) => {
    if (net.offline || net.files === 'fail') throw new TypeError('Failed to fetch');
    net.sent.push('file:' + String(body.action));
    return sim.post(body);
  };
  const e = new Proxy(raw, {
    get(t, p) {
      cur = browser;
      const v = Reflect.get(t, p, t);
      return typeof v === 'function'
        ? (...a: unknown[]) => {
            cur = browser;
            return (v as (...x: unknown[]) => unknown).apply(t, a);
          }
        : v;
    },
  });
  const tab = { e, net, store, browser };
  tabs.push(tab);
  return tab;
}
/** An engine of the site with the home team's link built in. */
function home(browser: string, store?: Store) {
  const t = mk(browser, store);
  t.e.homeTeam = HOME;
  return t;
}
const tick = () => new Promise<void>((r) => setImmediate(r));
async function settle(...ts: Tab[]) {
  for (let i = 0; i < 3; i++)
    for (const t of ts) {
      await t.e.teamSyncNow();
      await tick();
    }
}
/** The sheet's rows (all, or for one record). */
function rows(k?: string) {
  const sh = sim.sheet();
  return (sh ? sh.rows.slice(1) : [])
    .filter((r) => r[1] && (!k || r[1] === k))
    .map((r) => ({ seq: +r[0], k: r[1], v: r[2] === '' ? null : JSON.parse(r[2]), del: r[3] === '1', by: r[4] }));
}
const stored = (t: Tab) => (t.e as unknown as { pq: Promise<unknown> }).pq;
const queue = async (t: Tab, key: string) => (await t.store.get<SyncOp[]>(key)) || [];
const pref = <T,>(t: Tab, k: string) => at(t.browser, () => prefs.get<T | null>(k, null));
const later = (s: number) => vi.setSystemTime(Date.now() + s * 1000);
/** A company id shared with the team (not one made by the TGO website sync on this device). */
const company = (t: Tab, n = 0) => t.e.B.companies.filter((c) => c.id < 900000 && !c.fl.watch)[n].id;
const pdf = (name: string) => Object.assign(new Blob(['%PDF-1.4 ' + name], { type: 'application/pdf' }), { name });
const quote = { kind: 'quotation', amount: 1000, target: 'forecast', basis: 'total', detected: 1000, docNo: 'Q-1', docDate: '' } as const;
const line = (stage: string, amt: number, o: Partial<PlanInput> = {}): PlanInput => ({ stage, amt, pct: null, due: '', rel: null, how: 'transfer', howT: '', note: '', ...o });
/** A promise, and the function that settles it. */
function gate() {
  let open = () => {};
  const p = new Promise<void>((r) => (open = r));
  return { p, open };
}
const ticks = async (n = 5) => {
  for (let i = 0; i < n; i++) await tick();
};
/** Timers fire with `t`'s browser as the current one (other tabs' timers stopped beforehand). */
const advance = (t: Tab, ms: number) => at(t.browser, () => vi.advanceTimersByTimeAsync(ms));

/** The app's data files, for a page load (load()); gcc.json arrives only once `slow` settles. */
let slow: Promise<void> | null = null;
vi.stubGlobal('fetch', async (u: string) => {
  const f = String(u).split('/').pop();
  if (f === 'gcc.json' && slow) await slow;
  const body = f === 'gcc.json' ? { asOf: base.asOf, dicts: base.dicts, rows: base.rows } : f === 'gcc-certs.json' ? { dicts: base.cdicts, rows: base.certs } : f === 'rounds.json' ? R : [];
  return { json: async () => structuredClone(body) };
});
/** A page load in tab `t`; `wait`: the dataset arrives once it settles. */
function pageLoad(t: Tab, wait?: Promise<void>) {
  slow = wait || null;
  return t.e.load();
}
/** A page load whose data has arrived: let it finish. */
async function loaded(t: Tab, p: Promise<void>) {
  await ticks(20);
  await advance(t, 40);
  await p;
}
/** The lead pastes the older script (team code only) back; the sheet and its rows stay. */
function rollback() {
  const keep = rows();
  sim = createGasSim({ teamKey: KEY, code: V2 });
  sim.post({ action: 'push', key: KEY, ops: keep.map((r) => ({ k: r.k, v: r.v, del: r.del, by: r.by })) });
}
/** The sheet's rows for a record, read with the team code (the older script). */
const codeRows = (k: string) => sim.post({ action: 'pull', key: KEY, since: 0 }).rows!.filter((r) => r.k === k);
const event = (t: Tab, key: string) => (t.e as unknown as { teamPrefsChanged: (e: { key: string }) => void }).teamPrefsChanged({ key });

/** A new team script; the lead claims it from browser L. `key`: a team-code team turning accounts on. */
async function lead(key = '') {
  sim = createGasSim({ teamKey: key, kdfIter: 1000 });
  sim.setup();
  const L = mk('L');
  if (key) {
    expect(await L.e.teamConnect(URL, key)).toBe(true);
    L.e.teamBeginSetup();
  } else expect(await L.e.teamOpen(URL)).toBe('setup');
  expect(L.e.auth).toBe('setup');
  await L.e.teamClaim(sim.ownerCode()!, 'lead', 'หัวหน้า', 'lead-pass-123');
  expect(L.e.auth).toBe('');
  expect(L.e.role()).toBe('admin');
  return L;
}
/** An account made by the admin, signed in on `browser` with its own password set (`rm`: จดจำฉัน). */
async function member(L: Tab, u: string, name: string, role: Role, browser = u, store?: Store, rm = true) {
  const { temp } = await L.e.adminCreate({ u, name, role });
  const M = mk(browser, store);
  expect(await M.e.teamOpen(URL)).toBe('accounts');
  await M.e.teamLogin(u, temp, rm);
  expect(M.e.auth).toBe('change');
  await M.e.teamChangePassword('', u + '-pass-123');
  expect(M.e.auth).toBe('');
  await settle(M);
  return M;
}

describe('the older team script and team-code mode', () => {
  it('an old script (v2): the team code works as before, with the name chosen here', async () => {
    sim = createGasSim({ teamKey: KEY, code: V2 });
    const A = mk('A');
    at('A', () => prefs.set(PREF.me, 'เอ'));
    expect(await A.e.teamOpen(URL)).toBe('legacy');
    expect(await A.e.teamConnect(URL, KEY)).toBe(true);
    expect(A.e.auth).toBe('');
    expect(A.e.me()).toBe('เอ');
    expect(A.e.role()).toBe(null);
    const id = company(A);
    A.e.toggleWatch(id);
    await settle(A);
    expect(rows('watch/' + id)).toEqual([expect.objectContaining({ v: 1, by: 'เอ' })]);
  });

  it('a new script still on the team code: unchanged, and the team card learns it can do accounts', async () => {
    sim = createGasSim({ teamKey: KEY, kdfIter: 1000 });
    const A = mk('A');
    at('A', () => prefs.set(PREF.me, 'เอ'));
    expect(await A.e.teamConnect(URL, KEY)).toBe(true);
    for (let i = 0; i < 5; i++) await tick();
    expect(A.e.caps).toMatchObject({ v: 3, mode: 'legacy' });
    A.e.toggleWatch(company(A));
    await settle(A);
    expect(A.e.teamPendingN).toBe(0);
    A.e.teamBeginSetup();
    expect([A.e.auth, A.e.authUrl]).toEqual(['setup', URL]);
    A.e.teamCancelAuth();
    expect(A.e.auth).toBe('');
    expect(A.e.teamCfg?.url).toBe(URL);
  });
});

describe('switching a team-code team to accounts', () => {
  it('a browser with an edit queued under the team code signs in, and the edit is sent once, in its name', async () => {
    sim = createGasSim({ teamKey: KEY, kdfIter: 1000 });
    sim.setup();
    const A = mk('A');
    at('A', () => prefs.set(PREF.me, 'เอ'));
    expect(await A.e.teamConnect(URL, KEY)).toBe(true);
    await settle(A);
    const id = company(A);
    A.net.offline = true;
    A.e.toggleWatch(id);
    await stored(A);
    expect((await queue(A, pendKey(URL))).map((o) => o.k)).toEqual(['watch/' + id]);

    // the lead claims from another browser
    const L = mk('L');
    expect(await L.e.teamConnect(URL, KEY)).toBe(true);
    L.e.teamBeginSetup();
    await L.e.teamClaim(sim.ownerCode()!, 'lead', 'หัวหน้า', 'lead-pass-123');
    expect(L.e.role()).toBe('admin');

    // A's next round: the team code is refused, so A is asked to sign in; the edit stays queued
    A.net.offline = false;
    await A.e.teamSyncNow();
    expect(A.e.auth).toBe('login');
    expect(pref<TeamCfg>(A, PREF.team)).toMatchObject({ url: URL, mode: 'accounts' });
    expect((await queue(A, pendKey(URL))).length).toBe(1);
    expect(rows('watch/' + id)).toEqual([]);

    const { temp } = await L.e.adminCreate({ u: 'aem', name: 'เอ', role: 'sales' });
    const before = A.net.sent.length;
    await A.e.teamLogin('aem', temp, true);
    expect(A.e.auth).toBe('change'); // nothing is sent before the password is set
    expect(A.net.sent.slice(before).filter((x) => x === 'push' || x === 'pull')).toEqual([]);
    expect((await queue(A, pendKey(URL) + '#aem')).map((o) => [o.k, o.by])).toEqual([['watch/' + id, 'เอ']]);
    expect(await queue(A, pendKey(URL))).toEqual([]);

    const pushed = A.net.sent.filter((x) => x === 'push').length;
    A.net.fail = 'lost'; // the first push arrives, its reply doesn't
    await A.e.teamChangePassword('', 'aem-pass-123');
    expect(A.e.auth).toBe('');
    await settle(A);
    expect(rows('watch/' + id)).toEqual([expect.objectContaining({ v: 1, by: 'เอ' })]);
    expect(A.e.teamPendingN).toBe(0);
    expect(A.net.sent.filter((x) => x === 'push').length - pushed).toBe(1);
    expect(A.e.me()).toBe('เอ');
  });
});

describe('sessions', () => {
  it('two people on one browser: each one\'s unsent edits wait for them and go out in their name', async () => {
    const L = await lead();
    const store = memoryStore();
    const A = await member(L, 'aem', 'เอ', 'sales', 'X', store);
    const id = company(A);
    A.net.offline = true;
    A.e.toggleWatch(id);
    await stored(A);
    await A.e.teamLogout();
    expect(A.e.auth).toBe('login');

    // B signs in on the same browser (same tab): A's edit is not B's to send
    A.net.offline = false;
    const { temp } = await L.e.adminCreate({ u: 'bee', name: 'บี', role: 'sales' });
    await A.e.teamLogin('bee', temp, false);
    await A.e.teamChangePassword('', 'bee-pass-123');
    await settle(A);
    expect(A.e.me()).toBe('บี');
    expect(rows('watch/' + id)).toEqual([]);
    expect((await queue(A, pendKey(URL) + '#aem')).length).toBe(1);

    await A.e.teamLogout();
    await A.e.teamLogin('aem', 'aem-pass-123', true);
    await settle(A);
    expect(rows('watch/' + id)).toEqual([expect.objectContaining({ v: 1, by: 'เอ' })]);
    expect(await queue(A, pendKey(URL) + '#aem')).toEqual([]);
  });

  it('signed out by an admin: edits keep queuing, and after signing in again they are sent once', async () => {
    const L = await lead();
    const A = await member(L, 'aem', 'เอ', 'sales');
    await L.e.adminKick('aem');
    await A.e.teamSyncNow();
    expect(A.e.auth).toBe('expired');
    expect(pref<Session>(A, PREF.session)?.tok).toBe('');
    const gen = (A.e as unknown as { teamGen: number }).teamGen;
    const id = company(A);
    A.e.toggleWatch(id);
    await stored(A);
    expect(A.e.teamPendingN).toBe(1);
    later(60);
    await A.e.teamSyncNow();
    expect(rows('watch/' + id)).toEqual([]); // nothing is sent while signed out

    await A.e.teamLogin('aem', 'aem-pass-123', true);
    await settle(A);
    expect(A.e.auth).toBe('');
    expect((A.e as unknown as { teamGen: number }).teamGen).toBe(gen);
    expect(rows('watch/' + id)).toHaveLength(1);
  });

  it('renaming an account before its first sign-in renames it in the team list too', async () => {
    const L = await lead();
    const { user } = await L.e.adminCreate({ u: 'lek', name: 'เล็ก ยังไม่เข้า', role: 'sales' });
    expect(L.e.crm.team).toContain('เล็ก ยังไม่เข้า');
    const r = await L.e.adminRename(user, 'เล็ก ใจเย็น');
    expect(r.name).toBe('เล็ก ใจเย็น');
    expect(L.e.crm.team).toContain('เล็ก ใจเย็น');
    expect(L.e.crm.team).not.toContain('เล็ก ยังไม่เข้า');
    expect(L.e.legacyNames().map((x) => x.name)).not.toContain('เล็ก ยังไม่เข้า');
  });

  it('a disabled account stops syncing', async () => {
    const L = await lead();
    const A = await member(L, 'aem', 'เอ', 'sales');
    await L.e.adminUpdate('aem', { on: 0 });
    await A.e.teamSyncNow();
    expect(A.e.auth).toBe('disabled');
  });

  it('made ดูอย่างเดียว with edits queued: nothing is sent, and they can be dropped', async () => {
    const L = await lead();
    const A = await member(L, 'aem', 'เอ', 'sales');
    const id = company(A);
    A.net.offline = true;
    A.e.toggleWatch(id);
    await stored(A);
    await L.e.adminUpdate('aem', { role: 'viewer' });
    A.net.offline = false;
    await settle(A);
    expect(A.e.role()).toBe('viewer');
    expect(A.e.can('edit.cust')).toBe(false);
    expect(A.e.canWrite()).toBe(false);
    expect(A.e.teamPendingN).toBe(1);
    expect(A.e.teamNote).toMatch(/ดูอย่างเดียว/);
    expect(rows('watch/' + id)).toEqual([]);
    expect(A.e.crm.watch).toContain(id);

    await A.e.teamDropUnsent();
    await settle(A);
    expect(A.e.teamPendingN).toBe(0);
    expect(A.e.crm.watch).not.toContain(id);
  });

  it('must change the password: no sync until it is set; the temporary password\'s session ends', async () => {
    const L = await lead();
    const { temp } = await L.e.adminCreate({ u: 'aem', name: 'เอ', role: 'sales' });
    const A = mk('A');
    await A.e.teamOpen(URL);
    await A.e.teamLogin('aem', temp, false);
    expect(A.e.auth).toBe('change');
    expect(A.e.knowsTempPassword).toBe(true);
    expect(A.net.sent.filter((x) => x === 'pull' || x === 'push')).toEqual([]);
    const old = A.e.session!.tok;
    await A.e.teamChangePassword('', 'aem-pass-123');
    expect(A.e.auth).toBe('');
    expect(A.net.sent).toContain('pull');
    expect(sim.post({ action: 'pull', since: 0, cv: 3, tok: old })).toMatchObject({ ok: false, error: 'session_expired' });
  });
});

describe('what each role may change', () => {
  it('an admin made sales with list and team edits queued: refused, and the team\'s values come back', async () => {
    const L = await lead();
    const B = await member(L, 'boss', 'บอส', 'admin');
    const was = [...B.e.sales.cfg.sources];
    B.net.offline = true;
    B.e.setSalesList('sources', [...was, 'งานแฟร์']);
    B.e.addTeam('คนนอก');
    await stored(B);
    await L.e.adminUpdate('boss', { role: 'sales' });
    B.net.offline = false;
    await settle(B);
    expect(B.e.role()).toBe('sales');
    expect(B.e.teamPendingN).toBe(0);
    expect(B.e.sales.cfg.sources).toEqual(was);
    expect(B.e.crm.team).not.toContain('คนนอก');
    expect(rows('team/คนนอก')).toEqual([]);
  });

  it('sales: deleting a deal, lists, dedup decisions and the team list are refused here', async () => {
    const L = await lead();
    const d = L.e.addDeal({ client: 'บริษัท ทดสอบ จำกัด' });
    await settle(L);
    const A = await member(L, 'aem', 'เอ', 'sales');
    expect(A.e.sales.deals[d.id]).toBeTruthy();
    const pushes = () => A.net.sent.filter((x) => x === 'push' || x === 'delfile').length;
    const n = pushes();
    A.e.deleteDeal(d.id);
    A.e.setSalesList('sources', ['x']);
    A.e.addTeam('คนนอก');
    A.e.decide('1|2', 'merge');
    expect(A.e.sales.deals[d.id]).toBeTruthy();
    expect(A.e.teamPendingN).toBe(0);
    expect(A.e.teamNote).toMatch(/ไม่มีสิทธิ์/);
    await settle(A);
    expect(pushes()).toBe(n);
    // and editing works
    A.e.updateDeal(d.id, { referral: 'คุณสมชาย' });
    await settle(A);
    expect(rows('deal/' + d.id).at(-1)?.by).toBe('เอ');
  });

  it('a viewer sends nothing; a change made anyway is put back', async () => {
    const L = await lead();
    const V = await member(L, 'vee', 'วี', 'viewer');
    const id = company(V);
    V.e.toggleWatch(id);
    expect(V.e.teamPendingN).toBe(0);
    await settle(V);
    expect(V.e.crm.watch).not.toContain(id);
    expect(V.net.sent).not.toContain('push');
    expect(V.net.sent).not.toContain('upload');
  });
});

describe('two tabs of one browser', () => {
  it('a sign-in, a new token, a sign-out and a different person in the other tab', async () => {
    const L = await lead();
    const { temp } = await L.e.adminCreate({ u: 'aem', name: 'เอ', role: 'sales' });
    const store = memoryStore();
    const T1 = mk('X', store), T2 = mk('X', store);
    await T1.e.teamOpen(URL);
    await T2.e.teamOpen(URL);
    expect(T2.e.auth).toBe('login');
    await T1.e.teamLogin('aem', temp, true);
    await T1.e.teamChangePassword('', 'aem-pass-123');
    event(T2, PREF.session);
    await settle(T2);
    expect(T2.e.auth).toBe('');
    expect(T2.e.me()).toBe('เอ');
    expect(T2.net.sent).toContain('pull');

    // a renewed token: taken in place
    const gen = (T2.e as unknown as { teamGen: number }).teamGen;
    at('X', () => prefs.set(PREF.session, { ...pref<Session>(T1, PREF.session)!, tok: 'g1.renewed.x', exp: Date.now() + 9e8 }));
    event(T2, PREF.session);
    expect((T2.e as unknown as { teamGen: number }).teamGen).toBe(gen);
    expect([T2.e.auth, T2.e.session?.tok]).toEqual(['', 'g1.renewed.x']);

    await T1.e.teamLogout();
    event(T2, PREF.session);
    expect(T2.e.auth).toBe('login');
    expect(T2.e.authMsg).toMatch(/ออกจากระบบ/);

    // T2 signs in again; then someone else signs in in T1: T2 reloads
    await T2.e.teamLogin('aem', 'aem-pass-123', true);
    await settle(T2);
    expect(T2.e.auth).toBe('');
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    try {
      at('X', () => prefs.set(PREF.session, { ...pref<Session>(T2, PREF.session)!, u: 'bee', name: 'บี' }));
      event(T2, PREF.session);
      expect(reload).toHaveBeenCalled();
    } finally {
      vi.stubGlobal('location', undefined);
    }
  });
});

describe('going back and leaving', () => {
  it('the older script pasted back: unsent edits go back to the team-code queue', async () => {
    const L = await lead();
    const A = await member(L, 'aem', 'เอ', 'sales');
    const id = company(A);
    A.net.offline = true;
    A.e.toggleWatch(id);
    await stored(A);
    sim = createGasSim({ teamKey: KEY, code: V2 });
    A.net.offline = false;
    await A.e.teamSyncNow();
    for (let i = 0; i < 5; i++) await tick();
    expect(A.e.teamNeedKey).toBe(true);
    expect(A.e.session).toBe(null);
    expect(pref(A, PREF.session)).toBe(null);
    expect((await queue(A, pendKey(URL))).map((o) => [o.k, o.by])).toEqual([['watch/' + id, 'เอ']]);
    expect(await queue(A, pendKey(URL) + '#aem')).toEqual([]);
    expect(await A.e.teamSetKey(KEY)).toBe(true);
    await settle(A);
    expect(sim.post({ action: 'pull', key: KEY, since: 0 }).rows!.filter((r) => r.k === 'watch/' + id)).toEqual([expect.objectContaining({ by: 'เอ' })]);
  });

  it('signing out on a shared computer clears the team\'s data here; the next sign-in only downloads', async () => {
    const L = await lead();
    L.e.addDeal({ client: 'บริษัท ทดสอบ จำกัด' });
    await settle(L);
    const A = await member(L, 'aem', 'เอ', 'sales');
    expect(Object.keys(A.e.sales.deals).length).toBeGreaterThan(0);
    expect(pref(A, PREF.lastUser)).toMatchObject({ u: 'aem' });
    await A.e.teamLogout({ wipe: true });
    for (const k of ['sales', 'people', 'customCos', 'dedup']) expect(await A.store.get(k)).toBe(null);
    // a shared computer: the sign-in screen doesn't greet the person who was here
    expect(pref(A, PREF.lastUser)).toBe(null);
    expect(pref<TeamCfg>(A, PREF.team)).toMatchObject({ url: URL, seq: 0, seeded: true, mode: 'accounts' });
    expect(pref(A, PREF.wipe)).toBeTruthy();

    // the page reloads after a wipe: a new engine on the same browser
    const A2 = mk('A', A.store);
    await A2.e.teamOpen(URL);
    const n = rows().length;
    await A2.e.teamLogin('aem', 'aem-pass-123', true);
    await settle(A2);
    expect(A2.net.sent).not.toContain('push');
    expect(rows().length).toBe(n);
    expect(Object.keys(A2.e.sales.deals).length).toBeGreaterThan(0);
  });
});

describe('signing out', () => {
  it('a wipe keeps a document whose file is not uploaded yet (the dialog counts it), and the next sign-in uploads it', async () => {
    const L = await lead();
    const d = L.e.addDeal({ client: 'บริษัท ทดสอบ จำกัด' });
    await settle(L);
    const A = await member(L, 'aem', 'เอ', 'sales', 'X', undefined, false); // a shared computer: not remembered
    A.net.files = 'fail'; // the upload fails (or is still running); the record reaches the team
    A.e.docQuiet = []; // (no quiet second tries here: uploadRetry.engine.test.ts has them)
    const doc = await A.e.attachDoc(d.id, pdf('q.pdf'), quote);
    await settle(A);
    const k = d.id + '/' + doc.id;
    expect(rows('ddoc/' + k)).toHaveLength(1);
    expect(A.e.teamPendingN).toBe(0);
    expect(A.e.docsUnsent).toBe(1);
    await A.e.teamLogout({ wipe: true });
    expect(await A.store.get('sales')).toBe(null);
    expect(await A.store.get('docblob:' + doc.id)).toBeTruthy();

    // the page reloads after the wipe; the same person signs in again, and the upload works now
    const A2 = mk('X', A.store);
    await A2.e.teamOpen(URL);
    await A2.e.teamLogin('aem', 'aem-pass-123', false);
    await settle(A2);
    await A2.e.uploadDocs();
    await settle(A2, L);
    expect(A2.net.sent).toContain('file:upload');
    expect((rows('ddoc/' + k).at(-1)?.v as DealDoc).fileId).toBeTruthy();
    expect((await L.e.docBlob(L.e.sales.docs[k])).size).toBeGreaterThan(0);
  });
});

describe('signing out with ลบข้อมูลทีมที่เก็บไว้ในเครื่องนี้', () => {
  it('leaves nothing of the team in the browser: the training runs with the attendees\' numbers, the projects, the registry\'s contacts, the review queues, the rounds', async () => {
    const L = await lead();
    const keys = new Set<string>(), { set, update } = L.store;
    Object.assign(L.store, { set: (k: string, v: unknown) => (keys.add(k), set(k, v)), update: (k: string, fn: never) => (keys.add(k), update(k, fn)) });
    const M = 'ของทีมนี้'; // in every record the team has below: where it is found in the browser
    const held = async () => {
      const out: string[] = [];
      for (const k of keys) if ((JSON.stringify(await L.store.get(k)) || '').includes(M)) out.push(k);
      return out.sort();
    };
    const run = L.e.addRun({ course: 'cfo-basic', start: '2026-10-06', days: 1, time: '09:00–16:00', mode: 'onsite', venue: 'ห้อง ก ' + M, seats: 40, normal: 4000, early: 0, earlyDays: 0, hours: 6 })!;
    const o = L.e.saveOrder(run.id, { payer: 'บริษัท ก จำกัด', juristic: true, gcc: '', amount: 4000, pay: 'paid', src: '', consent: { course: true, news: false, sales: false }, people: [{ name: 'คุณก ข', en: '', role: '', table: 1, phone: '081-111-1111', email: 'kor@example.com' }] })!;
    await L.e.attachCertFile(run.id, pdf('ใบประกาศ.pdf'), { pages: 1, map: { [o.people[0].id!]: 1 }, how: 'order' });
    const p = L.e.addProject({ name: M, client: 'บริษัท ข จำกัด', gid: null, deal: '', owner: 'หมิว', tpl: 'cfo', start: '2026-10-12', budget: 120000 })!;
    expect(L.e.setTask(p.id, p.phases[0].tasks[0].wbs, { owner: M })).toBe(true);
    expect(L.e.saveTemplate({ ...structuredClone(BUILTIN_TPL[0]), title: M }).ok).toBeTruthy();
    L.e.addDeal({ client: 'บริษัท ค จำกัด ' + M });
    L.e.addPerson({ name: 'คุณค ' + M });
    const cert = { cert: 'TGO CFO FY26-999', org: 'บริษัท ง จำกัด ' + M };
    expect(sim.post({ action: 'push', cv: 5, tok: L.e.session!.tok, ops: [
      { k: 'pdata/0', v: { v: 1, n: 0, of: 1, set: '2026-10-01', asOf: '2026-10-01', co: { 1: ['02-000-1234', M] }, ce: {}, fa: {} } },
      { k: 'tgo/r1', v: { ...cert, st: 'p', id: '999' } },
      { k: 'sheetrev/s1', v: { ...cert, st: 'p', id: 's1', f: {} } },
      { k: 'tround/9-2580', v: { no: '9/2580', ann: '2037-06-30', doc: '2037-05-30', annNote: M } },
    ] })).toMatchObject({ ok: true, denied: [], rejected: [] });
    await settle(L);
    expect(await held()).toEqual(['cprog', 'cproj', 'ctpl', 'ev', 'pdata', 'people', 'sales', 'sheetrev', 'tgoRecs', 'tround']);
    expect(await L.store.get('evcert:' + run.id)).not.toBe(null);
    await L.e.teamLogout({ wipe: true });
    expect(await held()).toEqual([]);
    expect(await L.store.get('evcert:' + run.id)).toBe(null);
  });
  it('done with an older version, which left some of it: that goes when the page is opened again', async () => {
    const L = await lead();
    const A = await member(L, 'aem', 'เอ', 'sales');
    await A.e.teamLogout({ wipe: true });
    const left = ['ev', 'pdata', 'tgoRecs', 'evcert:r1'];
    for (const k of left) await A.store.set(k, { r1: 'x' });
    const again = mk(A.browser, A.store);
    await loaded(again, pageLoad(again));
    expect(again.e.auth).toBe('login');
    for (const k of left) expect(await A.store.get(k)).toBe(null);
  });
  it('signed out without it: what the browser keeps is there when the page is opened again', async () => {
    const L = await lead();
    L.e.addDeal({ client: 'บริษัท ทดสอบ จำกัด' });
    await settle(L);
    const A = await member(L, 'aem', 'เอ', 'sales');
    await A.e.teamLogout({ wipe: true });
    await A.e.teamLogin('aem', 'aem-pass-123', true);
    await settle(A);
    await A.e.teamLogout();
    const again = mk(A.browser, A.store);
    await loaded(again, pageLoad(again));
    expect(again.e.auth).toBe('login');
    expect(Object.keys((await A.store.get<SalesState>('sales'))!.deals)).toHaveLength(1);
  });
});

describe('what a team-code browser queued, sent by an account', () => {
  it('a deal deleted with the team code, taken over by a sales account: neither it nor its notes, documents or file are deleted', async () => {
    sim = createGasSim({ teamKey: KEY, kdfIter: 1000 });
    sim.setup();
    const A = mk('A');
    at('A', () => prefs.set(PREF.me, 'เอ'));
    expect(await A.e.teamConnect(URL, KEY)).toBe(true);
    const d = A.e.addDeal({ client: 'บริษัท ทดสอบ จำกัด' });
    A.e.setStep(d.id, 'PROPOSAL', { d: '2026-10-01', n: 'นัดคุยแล้ว' });
    A.e.setPlan(d.id, [line('PAY1', 1000, { note: 'มัดจำ' })]);
    const act = A.e.addAct(d.id, { type: 'call', note: 'โทรตามเอกสาร' })!;
    const doc = await A.e.attachDoc(d.id, pdf('qt.pdf'), quote);
    await settle(A);
    await A.e.uploadDocs();
    await settle(A);
    const k = d.id + '/' + doc.id, fileId = A.e.sales.docs[k].fileId;
    expect(fileId).toBeTruthy();
    // deleted offline with the team code (allowed then): its Drive file waits to be trashed
    A.net.offline = true;
    A.e.deleteDeal(d.id);
    await stored(A);
    await ticks();
    expect(await A.store.get('docDelQueue')).toEqual([fileId]);

    // the lead turns accounts on and makes A a sales account
    const L = mk('L');
    expect(await L.e.teamConnect(URL, KEY)).toBe(true);
    L.e.teamBeginSetup();
    await L.e.teamClaim(sim.ownerCode()!, 'lead', 'หัวหน้า', 'lead-pass-123');
    const { temp } = await L.e.adminCreate({ u: 'aem', name: 'เอ', role: 'sales' });
    A.net.offline = false;
    await A.e.teamSyncNow();
    expect(A.e.auth).toBe('login');
    await A.e.teamLogin('aem', temp, true);
    await A.e.teamChangePassword('', 'aem-pass-123');
    await settle(A);
    await A.e.uploadDocs();
    await settle(A, L);
    for (const x of ['deal/' + d.id, `dstep/${d.id}/PROPOSAL`, 'ddoc/' + k, `dpay/${d.id}/PAY1`, `dact/${d.id}/${act.id}`]) expect(rows(x).map((r) => r.del)).not.toContain(true);
    for (const t of [A, L]) {
      expect(t.e.sales.deals[d.id]).toBeTruthy();
      expect(t.e.sales.acts![`${d.id}/${act.id}`]?.note).toBe('โทรตามเอกสาร');
      expect(t.e.sales.steps[d.id + '/PROPOSAL']?.n).toBe('นัดคุยแล้ว');
      expect(t.e.sales.pays[d.id + '/PAY1']?.note).toBe('มัดจำ');
      expect(t.e.sales.docs[k]?.fileId).toBe(fileId);
    }
    expect(Object.values(A.e.sales.log).some((x) => x.deal === d.id && x.action === 'ลบลูกค้า')).toBe(false);
    expect(A.net.sent).not.toContain('file:delfile');
    expect(sim.drive.list().find((f) => f.id === fileId)?.trashed).toBe(false);
    expect(A.e.teamPendingN).toBe(0);
    expect(A.e.teamNote).toMatch(/แก้ไม่ได้/);
  });

  it('a document attached with the team code under another name (or none) is uploaded after signing in', async () => {
    sim = createGasSim({ teamKey: KEY, kdfIter: 1000 });
    sim.setup();
    const A = mk('A'); // "ฉันคือ" never chosen here
    expect(await A.e.teamConnect(URL, KEY)).toBe(true);
    const d = A.e.addDeal({ client: 'บริษัท ทดสอบ จำกัด' });
    await settle(A);
    A.net.offline = true;
    A.e.docQuiet = []; // (no quiet second tries here: uploadRetry.engine.test.ts has them)
    const doc = await A.e.attachDoc(d.id, pdf('qt.pdf'), quote);
    await stored(A);
    expect(doc.by).toBe('');
    const L = mk('L');
    expect(await L.e.teamConnect(URL, KEY)).toBe(true);
    L.e.teamBeginSetup();
    await L.e.teamClaim(sim.ownerCode()!, 'lead', 'หัวหน้า', 'lead-pass-123');
    const { temp } = await L.e.adminCreate({ u: 'aem', name: 'เอ', role: 'sales' });
    A.net.offline = false;
    await A.e.teamSyncNow();
    await A.e.teamLogin('aem', temp, true);
    await A.e.teamChangePassword('', 'aem-pass-123');
    await settle(A);
    await A.e.uploadDocs();
    await settle(A);
    expect(A.net.sent).toContain('file:upload');
    expect((rows(`ddoc/${d.id}/${doc.id}`).at(-1)?.v as DealDoc).fileId).toBeTruthy();
  });

  it('edits an older app tab queues with the team code after the sign-in are sent by the account', async () => {
    const L = await lead();
    const store = memoryStore();
    const A = await member(L, 'aem', 'เอ', 'sales', 'X', store);
    const id = company(A);
    await store.update<SyncOp[]>(pendKey(URL), (cur) => [...(cur || []), { id: 'old-tab-1', t: Date.now(), k: 'watch/' + id, v: 1, by: '' }]);
    await settle(A);
    expect(rows('watch/' + id)).toEqual([expect.objectContaining({ v: 1, by: 'เอ' })]);
    expect(await queue(A, pendKey(URL))).toEqual([]);
    expect(A.e.crm.watch).toContain(id);
  });
});

describe('sessions in more than one tab', () => {
  it('changing the password while a sync is on the wire keeps the new session', async () => {
    const L = await lead();
    const A = await member(L, 'aem', 'เอ', 'sales');
    L.e.dispose();
    const held = gate();
    let n = 0;
    A.net.hold = async (b) => {
      if (b.action === 'pull' && !n++) await held.p;
    };
    const round = A.e.teamSyncNow();
    await ticks();
    expect(n).toBe(1);
    await A.e.teamChangePassword('aem-pass-123', 'aem-new-pass-456');
    held.open(); // the pull reaches the script after the change: session_expired, for the old token
    await round;
    await ticks();
    expect(A.e.auth).toBe('');
    expect(A.e.session?.tok).toBeTruthy();
    expect(pref<Session>(A, PREF.session)?.tok).toBe(A.e.session?.tok);
    await advance(A, 100); // and runs again with the new one
    await ticks();
    expect(A.e.team.status).toBe('ok');
  });

  it('another tab\'s request with the old token does not sign out the tab that changed the password', async () => {
    const L = await lead();
    L.e.dispose();
    const store = memoryStore();
    const T1 = await member(L, 'aem', 'เอ', 'sales', 'X', store);
    const T2 = mk('X', store);
    await T2.e.teamOpen(URL);
    event(T2, PREF.session);
    await settle(T2);
    expect(T2.e.auth).toBe('');
    const held = gate();
    let n = 0;
    T2.net.hold = async (b) => {
      if (b.action === 'pull' && !n++) await held.p;
    };
    const round = T2.e.teamSyncNow();
    await ticks();
    await T1.e.teamChangePassword('aem-pass-123', 'aem-new-pass-456');
    held.open(); // before T2 hears of the new token
    await round;
    await ticks();
    const tok = T1.e.session?.tok;
    expect(pref<Session>(T1, PREF.session)?.tok).toBe(tok);
    event(T1, PREF.session);
    expect([T1.e.auth, T2.e.auth]).toEqual(['', '']);
    await advance(T2, 100);
    await ticks();
    expect([T2.e.session?.tok, T2.e.team.status]).toEqual([tok, 'ok']);
  });

  it('a tab loading while another signs out follows the sign-out instead of syncing as that account', async () => {
    const L = await lead();
    L.e.dispose();
    const store = memoryStore();
    const T1 = await member(L, 'aem', 'เอ', 'sales', 'X', store);
    const data = gate();
    const T2 = mk('X', store);
    const p = pageLoad(T2, data.p); // reads the session, then waits for the dataset
    await ticks();
    await T1.e.teamLogout(); // T2 has no storage listener yet
    data.open();
    await loaded(T2, p);
    expect([T2.e.auth, T2.e.me()]).toEqual(['login', '']);
    const n = T2.net.sent.length;
    await advance(T2, 31000);
    expect(T2.net.sent.slice(n).filter((x) => x === 'pull' || x === 'push')).toEqual([]);
  });

  it('a tab back from the back/forward cache, or that missed the event, follows a sign-out; its token renewal does not sign anyone in', async () => {
    const L = await lead();
    L.e.dispose();
    const store = memoryStore();
    const T1 = await member(L, 'aem', 'เอ', 'sales', 'X', store);
    const follow = async () => {
      const T = mk('X', store);
      await T.e.teamOpen(URL);
      event(T, PREF.session);
      await settle(T);
      expect(T.e.me()).toBe('เอ');
      return T;
    };
    const T2 = await follow();
    await T1.e.teamLogout(); // T2 is in the back/forward cache: no storage event
    (T2.e as unknown as { teamPageShow: (e: { persisted: boolean }) => void }).teamPageShow({ persisted: true });
    expect([T2.e.auth, T2.e.me()]).toEqual(['login', '']);

    // T3 misses the sign-out during a request whose reply renews the token (under 15 days left)
    await T1.e.teamLogin('aem', 'aem-pass-123', true);
    const T3 = await follow();
    later(16 * 86400);
    const held = gate();
    let n = 0;
    T3.net.hold = async (b) => {
      if (b.action === 'pull' && !n++) await held.p;
    };
    const round = T3.e.teamSyncNow();
    await ticks();
    await T1.e.teamLogout();
    held.open();
    await round;
    expect(pref(T1, PREF.session)).toBe(null);
    expect(T3.e.auth).toBe('login');
    event(T1, PREF.session);
    expect(T1.e.auth).toBe('login');
  });

  it('the invite link opened while the page loads, on a browser signed in to the team: no sign-in screen, and it syncs', async () => {
    const L = await lead();
    const store = memoryStore();
    const M = await member(L, 'aem', 'เอ', 'sales', 'X', store);
    M.e.dispose();
    const data = gate();
    const T = mk('X', store);
    const p = pageLoad(T, data.p);
    const opened = T.e.teamOpen(URL); // the app runs load() and the invite link's handler together
    await ticks();
    data.open();
    await loaded(T, p);
    expect(await opened).toBe('accounts');
    expect(T.e.auth).toBe('');
    const id = company(L, 3);
    L.e.toggleWatch(id);
    await settle(L);
    L.e.dispose();
    await advance(T, 31000);
    await ticks();
    expect(T.e.crm.watch).toContain(id);
  });

  it('back to the app from a sign-in screen: syncing runs again, or the expired session asks to sign in', async () => {
    const L = await lead();
    const A = await member(L, 'aem', 'เอ', 'sales');
    const priv = A.e as unknown as { stopTeam: () => void; auth: string; teamTimer: unknown };
    priv.stopTeam(); // a sign-in screen that came up before this page started syncing
    priv.auth = 'login';
    const n = A.net.sent.length;
    A.e.teamCancelAuth();
    await ticks();
    expect(A.e.auth).toBe('');
    expect(priv.teamTimer).not.toBe(null);
    expect(A.net.sent.slice(n)).toContain('pull');

    await L.e.adminKick('aem');
    await A.e.teamSyncNow();
    expect(A.e.auth).toBe('expired');
    expect(await A.e.teamOpen(URL)).toBe('accounts');
    expect(A.e.auth).toBe('login');
    A.e.teamCancelAuth();
    expect(A.e.auth).toBe('expired');
  });
});

describe('the older script pasted back', () => {
  /** A signed in, with an un-star of a company the lead starred still queued. */
  async function unsent() {
    const L = await lead();
    const A = await member(L, 'aem', 'เอ', 'sales');
    const id = company(L, 4);
    L.e.toggleWatch(id);
    await settle(L);
    await settle(A);
    A.net.offline = true;
    A.e.toggleWatch(id);
    await stored(A);
    return { L, A, id };
  }

  it('a failed check right after: syncing goes on and asks again, then goes back to the team code; polling resumes with it', async () => {
    const { L, A, id } = await unsent();
    L.e.dispose();
    rollback();
    A.net.offline = false;
    let fail = true;
    A.net.hold = (b) => {
      if (b.action === 'hello' && fail) {
        fail = false;
        throw new TypeError('Failed to fetch');
      }
    };
    await A.e.teamSyncNow();
    await ticks();
    expect([A.e.auth, A.e.team.status]).toEqual(['', 'error']);
    await A.e.teamSyncNow();
    await ticks();
    expect(A.e.teamNeedKey).toBe(true);
    expect((await queue(A, pendKey(URL))).map((o) => [o.k, !!o.del, o.by])).toEqual([['watch/' + id, true, 'เอ']]);
    expect(await A.e.teamSetKey(KEY)).toBe(true);
    expect(codeRows('watch/' + id).at(-1)).toMatchObject({ del: true, by: 'เอ' });
    // a teammate's change arrives with the next poll
    sim.post({ action: 'push', key: KEY, ops: [{ k: 'team/คนใหม่', v: 1, by: 'หัวหน้า' }] });
    await advance(A, 31000);
    await ticks();
    expect(A.e.crm.team).toContain('คนใหม่');
  });

  it('signed out meanwhile: signing in goes back to the team code, and the account\'s unsent edits are sent', async () => {
    const { A, id } = await unsent();
    await A.e.teamLogout();
    A.net.offline = false;
    rollback();
    (A.e as unknown as { caps: unknown }).caps = null; // a later page load
    await A.e.teamLogin('aem', 'aem-pass-123', true);
    expect([A.e.auth, A.e.teamNeedKey, A.e.me()]).toEqual(['', true, 'เอ']);
    expect(await queue(A, pendKey(URL) + '#aem')).toEqual([]);
    expect(await A.e.teamSetKey(KEY)).toBe(true);
    expect(codeRows('watch/' + id).at(-1)).toMatchObject({ del: true, by: 'เอ' });
  });

  it('the session ended meanwhile: signing in again goes back to the team code', async () => {
    const { L, A, id } = await unsent();
    A.net.offline = false;
    await L.e.adminKick('aem');
    await A.e.teamSyncNow();
    expect([A.e.auth, A.e.teamPendingN]).toEqual(['expired', 1]);
    rollback();
    await A.e.teamLogin('aem', 'aem-pass-123', true); // the expired dialog (the script's answer from before is cached)
    expect([A.e.auth, A.e.teamNeedKey, A.e.teamPendingN]).toEqual(['', true, 1]);
    expect(await A.e.teamSetKey(KEY)).toBe(true);
    expect(codeRows('watch/' + id).at(-1)).toMatchObject({ del: true, by: 'เอ' });
  });

  it('a page load on the sign-in screen finds out, and goes back to the team code', async () => {
    const { A } = await unsent();
    await A.e.teamLogout();
    A.net.offline = false;
    rollback();
    const A2 = mk(A.browser, A.store);
    await loaded(A2, pageLoad(A2));
    await ticks();
    expect([A2.e.auth, A2.e.teamNeedKey, A2.e.teamPendingN]).toEqual(['', true, 1]);
  });

  it('connecting with the team code again takes over the accounts\' unsent edits', async () => {
    const { A, id } = await unsent();
    await A.e.teamLogout();
    A.net.offline = false;
    rollback();
    A.e.teamForget();
    expect(await A.e.teamOpen(URL)).toBe('legacy');
    expect(await A.e.teamConnect(URL, KEY)).toBe(true);
    await settle(A);
    expect(codeRows('watch/' + id).at(-1)).toMatchObject({ del: true, by: 'เอ' });
    expect(await queue(A, pendKey(URL) + '#aem')).toEqual([]);
    expect(A.e.crm.watch).not.toContain(id);
  });
});

describe('a team-code team', () => {
  it('the team card learns that the lead updated the script, without a reload', async () => {
    sim = createGasSim({ teamKey: KEY, code: V2 });
    const A = mk('A');
    expect(await A.e.teamConnect(URL, KEY)).toBe(true);
    await ticks();
    expect(A.e.caps).toMatchObject({ v: 2 });
    // the lead pastes the new script (keeping TEAM_KEY), runs setup and deploys a new version
    sim = createGasSim({ teamKey: KEY, kdfIter: 1000 });
    sim.setup();
    await advance(A, 31000);
    await ticks();
    expect(A.e.caps).toMatchObject({ v: 2 }); // not asked at every poll
    vi.setSystemTime(Date.now() + 10 * 60000);
    await advance(A, 31000);
    await ticks();
    expect(A.e.caps).toMatchObject({ v: 3, mode: 'legacy' });
  });
});

describe('one browser, two people', () => {
  it('the next person does not see, or send, what the previous one made and has not sent', async () => {
    const L = await lead();
    const store = memoryStore();
    const A = await member(L, 'aem', 'เอ', 'sales', 'X', store);
    A.net.offline = true;
    const d = A.e.addDeal({ client: 'ลูกค้าของเอ (ยังไม่ส่ง)' });
    await stored(A);
    await A.e.teamLogout(); // remembered: the team data stays in this browser
    A.net.offline = false;
    const { temp } = await L.e.adminCreate({ u: 'bee', name: 'บี', role: 'sales' });
    await A.e.teamLogin('bee', temp, true);
    await A.e.teamChangePassword('', 'bee-pass-123');
    await settle(A);
    expect(A.e.me()).toBe('บี');
    expect(A.e.sales.deals[d.id]).toBeUndefined();
    expect((await store.get<SalesState>('sales'))?.deals[d.id]).toBeUndefined();
    expect(rows('deal/' + d.id)).toEqual([]);
    expect((await queue(A, pendKey(URL) + '#aem')).map((o) => o.k)).toContain('deal/' + d.id);

    // it waits for A, and goes out as A made it
    await A.e.teamLogout();
    await A.e.teamLogin('aem', 'aem-pass-123', true);
    await settle(A);
    expect(rows('deal/' + d.id)).toEqual([expect.objectContaining({ by: 'เอ' })]);
    expect(A.e.sales.deals[d.id]?.client).toBe('ลูกค้าของเอ (ยังไม่ส่ง)');
  });
});

describe('viewers and new deals', () => {
  it('a viewer cannot send starred companies to the Sales Tracker, and a deal made here anyway goes away', async () => {
    const L = await lead();
    const id = company(L, 2);
    L.e.toggleWatch(id);
    await settle(L);
    const V = await member(L, 'vee', 'วี', 'viewer');
    expect(V.e.addDealsFromCompanies([id], { year: '2569' })).toMatchObject({ added: 0, skipped: 0 });
    const d = V.e.addDeal({ gid: id, year: '2569' });
    await settle(V);
    expect(V.e.sales.deals[d.id]).toBeUndefined();
    expect(rows('deal/' + d.id)).toEqual([]);
    expect(V.net.sent).not.toContain('push');
  });

  it('dropping what a sales account made offline before it was made a viewer removes its new deal here', async () => {
    const L = await lead();
    const A = await member(L, 'aem', 'เอ', 'sales');
    A.net.offline = true;
    const d = A.e.addDeal({ client: 'บริษัท ใหม่ จำกัด' });
    await stored(A);
    await L.e.adminUpdate('aem', { role: 'viewer' });
    A.net.offline = false;
    await settle(A);
    expect(A.e.role()).toBe('viewer');
    await A.e.teamDropUnsent();
    await settle(A);
    expect(A.e.sales.deals[d.id]).toBeUndefined();
    expect(rows('deal/' + d.id)).toEqual([]);
  });
});

describe('payment plans and roles', () => {
  /** A won deal of the lead's, with a one-installment plan the team has. */
  async function wonDeal(L: Tab) {
    const d = L.e.addDeal({ client: 'บริษัท แผนชำระ จำกัด' });
    L.e.setStep(d.id, 'CLOSED DEAL', { d: '2026-10-01', n: 'YES' });
    L.e.setPlan(d.id, [line('PAY1', 1000)]);
    await settle(L);
    return d;
  }

  it('a sales account sets a plan, records a payment and removes an installment; the team gets them in its name', async () => {
    const L = await lead();
    const d = await wonDeal(L);
    const A = await member(L, 'aem', 'เอ', 'sales');
    A.e.setPlan(d.id, [line('PAY1', 1000), line('PAY2', 500)]);
    expect(A.e.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: null })).toBe(false);
    A.e.clearPlan(d.id); // PAY2 goes, the received PAY1 stays
    await settle(A, L);
    expect(rows(`dpay/${d.id}/PAY1`).at(-1)).toMatchObject({ del: false, by: 'เอ', v: { rcv: '2026-10-05', amt: 1000 } });
    expect(rows(`dpay/${d.id}/PAY2`).at(-1)).toMatchObject({ del: true, by: 'เอ' });
    expect(L.e.sales.pays[`${d.id}/PAY1`]).toMatchObject({ rcv: '2026-10-05' });
    expect(L.e.sales.pays[`${d.id}/PAY2`]).toBeUndefined();
    expect(closeReady(L.e.sales, L.e.sales.deals[d.id], '2026-10-06')).toBe(true);
    expect(A.e.teamPendingN).toBe(0);
  });

  it('a viewer cannot change a plan or record a payment: nothing changes here and nothing is sent', async () => {
    const L = await lead();
    const d = await wonDeal(L);
    const V = await member(L, 'vee', 'วี', 'viewer');
    const before = JSON.stringify(V.e.sales);
    expect(V.e.setPlan(d.id, [line('PAY1', 5)])).toEqual({ kept: [] });
    expect(V.e.quickPlan(d.id, 2)).toBeNull();
    V.e.updatePayLine(d.id, 'PAY1', { note: 'x' });
    expect(V.e.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: null })).toBe(false);
    expect(V.e.setPayFull(d.id, 'PAY1', true)).toBe(false);
    V.e.unmarkPaid(d.id, 'PAY1');
    V.e.clearPlan(d.id);
    await expect(V.e.attachDoc(d.id, pdf('rc.pdf'), { ...quote, kind: 'receipt', target: 'actual', stage: 'PAY1' })).rejects.toThrow(/แนบเอกสารไม่ได้/);
    expect(JSON.stringify(V.e.sales)).toBe(before);
    expect(V.e.teamNote).toMatch(/ไม่มีสิทธิ์/);
    expect(V.e.teamPendingN).toBe(0);
    await settle(V);
    expect(V.net.sent).not.toContain('push');
    expect(rows(`dpay/${d.id}/PAY1`)).toHaveLength(1);
  });

  it('a sales account made a viewer with a payment queued: it is not sent, and dropping it puts the team\'s plan back', async () => {
    const L = await lead();
    const d = await wonDeal(L);
    const A = await member(L, 'aem', 'เอ', 'sales');
    A.net.offline = true;
    A.e.markPaid(d.id, 'PAY1', { date: '2026-10-05', amount: null });
    A.e.setPlan(d.id, [line('PAY1', 1000), line('PAY3', 500)]);
    expect(A.e.sales.steps[`${d.id}/PAY1`]?.n).toBe('รับชำระแล้ว 1,000 บาท · โอน');
    await stored(A);
    await L.e.adminUpdate('aem', { role: 'viewer' });
    A.net.offline = false;
    await settle(A);
    expect(A.e.role()).toBe('viewer');
    expect(rows(`dpay/${d.id}/PAY1`).at(-1)!.v).toMatchObject({ rcv: '' });
    expect(rows(`dpay/${d.id}/PAY3`)).toEqual([]);
    await A.e.teamDropUnsent();
    await settle(A);
    expect(A.e.sales.pays[`${d.id}/PAY1`]).toMatchObject({ rcv: '', amt: 1000 });
    expect(A.e.sales.pays[`${d.id}/PAY3`]).toBeUndefined();
    expect(A.e.sales.steps[`${d.id}/PAY1`]).toBeUndefined(); // the note the payment filled in goes too
    expect(A.net.sent.filter((x) => x === 'push')).toHaveLength(0);
  });
});

describe('contacts beyond the stages with accounts (dact records)', () => {
  it('a sales account adds and removes its own (sent in its name), not another\'s; the lead removes any', async () => {
    const L = await lead();
    const d = L.e.addDeal({ client: 'บริษัท ติดต่อหลายครั้ง จำกัด' });
    const la = L.e.addAct(d.id, { type: 'call', note: 'หัวหน้าโทร' })!;
    await settle(L);
    const A = await member(L, 'aem', 'เอ', 'sales');
    const aa = A.e.addAct(d.id, { type: 'meet', note: 'เอไปพบลูกค้า', d: '2026-10-05' })!;
    expect(aa).toMatchObject({ by: 'เอ', type: 'meet' });
    await settle(A, L);
    expect(rows(`dact/${d.id}/${aa.id}`)).toEqual([expect.objectContaining({ by: 'เอ', v: expect.objectContaining({ by: 'เอ', note: 'เอไปพบลูกค้า' }) })]);
    expect(L.e.sales.acts![`${d.id}/${aa.id}`]).toMatchObject({ by: 'เอ' });
    // the lead's is not the seller's to remove: nothing happens, and it is said why
    expect(A.e.canDelAct(A.e.sales.acts![`${d.id}/${la.id}`])).toBe(false);
    A.e.delAct(d.id, la.id);
    expect(A.e.sales.acts![`${d.id}/${la.id}`]).toBeDefined();
    expect(A.e.teamNote).toMatch(/ไม่มีสิทธิ์/);
    A.e.delAct(d.id, aa.id);
    await settle(A, L);
    expect(rows(`dact/${d.id}/${aa.id}`).at(-1)).toMatchObject({ del: true, by: 'เอ' });
    expect(L.e.sales.acts![`${d.id}/${aa.id}`]).toBeUndefined();
    // the lead (admin) removes anyone's
    const ab = A.e.addAct(d.id, { type: 'email', note: 'อีกครั้ง' })!;
    await settle(A, L);
    expect(L.e.canDelAct(L.e.sales.acts![`${d.id}/${ab.id}`])).toBe(true);
    L.e.delAct(d.id, ab.id);
    await settle(L, A);
    expect(A.e.sales.acts![`${d.id}/${ab.id}`]).toBeUndefined();
  });

  it('a viewer adds and removes nothing: nothing changes here and nothing is sent', async () => {
    const L = await lead();
    const d = L.e.addDeal({ client: 'บริษัท ดูอย่างเดียว จำกัด' });
    const la = L.e.addAct(d.id, { type: 'call', note: 'โทรแล้ว' })!;
    await settle(L);
    const V = await member(L, 'vee', 'วี', 'viewer');
    const before = JSON.stringify(V.e.sales);
    expect(V.e.addAct(d.id, { type: 'call', note: 'x' })).toBeNull();
    expect(V.e.canDelAct(V.e.sales.acts![`${d.id}/${la.id}`])).toBe(false);
    V.e.delAct(d.id, la.id);
    expect(JSON.stringify(V.e.sales)).toBe(before);
    expect(V.e.teamNote).toMatch(/ไม่มีสิทธิ์/);
    expect(V.e.teamPendingN).toBe(0);
    await settle(V);
    expect(V.net.sent).not.toContain('push');
    expect(rows(`dact/${d.id}/${la.id}`)).toHaveLength(1);
  });
});

describe('a site with its home team built in', () => {
  it('a new browser: the gate shows before anything else, then the team\'s sign-in, with no way around it', async () => {
    const L = await lead();
    const { temp } = await L.e.adminCreate({ u: 'aem', name: 'เอ', role: 'sales' });
    const A = home('A');
    const p = pageLoad(A);
    expect([A.e.auth, A.e.authUrl]).toEqual(['connect', HOME]); // from the first frame
    await loaded(A, p);
    expect([A.e.auth, A.e.authUrl]).toEqual(['login', HOME]);
    expect(pref<TeamCfg>(A, PREF.team)).toMatchObject({ url: HOME, mode: 'accounts' });
    A.e.teamCancelAuth();
    A.e.teamForget();
    expect(A.e.auth).toBe('login');
    expect(pref<TeamCfg>(A, PREF.team)?.url).toBe(HOME);
    await A.e.teamLogin('aem', temp, true);
    await A.e.teamChangePassword('', 'aem-pass-123');
    await settle(A);
    expect([A.e.auth, A.e.me(), A.e.teamCfg?.url, A.e.team.status]).toEqual(['', 'เอ', HOME, 'ok']);
  });

  it('a new browser of a team without its first admin: the setup screen, and ลองอีกครั้ง once the lead is done', async () => {
    sim = createGasSim({ teamKey: '', kdfIter: 1000 });
    sim.setup();
    const A = home('A');
    await loaded(A, pageLoad(A));
    expect(A.e.auth).toBe('setup');
    const L = mk('L');
    expect(await L.e.teamOpen(URL)).toBe('setup');
    await L.e.teamClaim(sim.ownerCode()!, 'lead', 'หัวหน้า', 'lead-pass-123');
    expect(await A.e.teamRetry()).toBe('accounts');
    expect([A.e.auth, A.e.authUrl]).toEqual(['login', HOME]);
  });

  it('a new browser of a team-code team (or the older script): the app, with the team code to enter; it stays connected', async () => {
    for (const code of ['', V2]) {
      sim = createGasSim(code ? { teamKey: KEY, code } : { teamKey: KEY, kdfIter: 1000 });
      const A = home(code ? 'A2' : 'A');
      const p = pageLoad(A);
      expect(A.e.auth).toBe('connect');
      await loaded(A, p);
      expect([A.e.auth, A.e.authUrl, A.e.teamJoinUrl]).toEqual(['', '', HOME]);
      expect(pref(A, PREF.team)).toBe(null);
      expect(await A.e.teamConnect(HOME, KEY)).toBe(true);
      expect(A.e.teamJoinUrl).toBe('');
      A.e.teamDisconnect(); // the site belongs to its team
      expect(A.e.teamCfg?.url).toBe(HOME);
      expect(pref<TeamCfg>(A, PREF.team)).toMatchObject({ url: HOME, key: KEY });
    }
  });

  it('offline: the gate waits and says why; ลองอีกครั้ง goes on to the sign-in', async () => {
    await lead();
    const A = home('A');
    A.net.offline = true;
    await loaded(A, pageLoad(A));
    expect(A.e.auth).toBe('connect');
    expect(A.e.authMsg).toMatch(/ติดต่อ Google Sheet ของทีมไม่ได้/);
    expect(A.e.team).toMatchObject({ status: 'off', msg: '' }); // said on the gate only
    A.net.offline = false;
    expect(await A.e.teamRetry()).toBe('accounts');
    expect([A.e.auth, A.e.authMsg]).toEqual(['login', '']);
  });

  it('another team\'s invite link is ignored', async () => {
    await lead();
    const A = home('A');
    await loaded(A, pageLoad(A));
    expect(A.e.auth).toBe('login');
    const n = A.net.sent.length;
    expect([A.e.foreign(URL), A.e.foreign(HOME)]).toEqual([true, false]);
    expect(await A.e.teamOpen(URL)).toBe('');
    expect(await A.e.teamConnect(URL, KEY)).toBe(false);
    expect(A.net.sent.length).toBe(n);
    expect([A.e.auth, A.e.authUrl, A.e.teamJoinUrl]).toEqual(['login', HOME, '']);
    expect(pref<TeamCfg>(A, PREF.team)?.url).toBe(HOME);
  });

  it('a team-code browser on the older link moves to the home link: its queued edit is sent once, also with two tabs loading at once', async () => {
    sim = createGasSim({ teamKey: KEY, kdfIter: 1000 });
    const store = memoryStore();
    const A = mk('A', store);
    at('A', () => prefs.set(PREF.me, 'เอ'));
    expect(await A.e.teamConnect(URL, KEY)).toBe(true);
    await settle(A);
    const id = company(A);
    A.net.offline = true;
    A.e.toggleWatch(id);
    await stored(A);
    A.e.dispose();
    const [op, ...more] = await queue(A, pendKey(URL));
    expect([op.k, more]).toEqual(['watch/' + id, []]);

    // the site with the home link built in, opened in two tabs at once (offline, so neither sends yet)
    const T1 = home('A', store), T2 = home('A', store);
    T1.net.offline = T2.net.offline = true;
    const p1 = pageLoad(T1), p2 = pageLoad(T2);
    expect([T1.e.auth, T2.e.auth]).toEqual(['', '']); // a team-code team: the app, no gate
    await loaded(T1, p1);
    await loaded(T2, p2);
    expect(await queue(T1, pendKey(URL))).toEqual([]);
    expect((await queue(T1, pendKey(HOME))).map((o) => o.id)).toEqual([op.id]);
    expect(pref<TeamCfg>(T1, PREF.team)).toMatchObject({ url: HOME, key: KEY });
    expect(T1.e.teamCfg?.url).toBe(HOME);
    T2.e.dispose();
    T1.net.offline = false;
    await settle(T1);
    expect(rows('watch/' + id)).toEqual([expect.objectContaining({ v: 1, by: 'เอ' })]);
    expect(await queue(T1, pendKey(HOME))).toEqual([]);
    expect(T1.net.sent.filter((x) => x === 'push')).toHaveLength(1);
  });

  it('a browser signed in on the older link: each account\'s queue moves, and the session goes on', async () => {
    const L = await lead();
    const store = memoryStore();
    const A = await member(L, 'aem', 'เอ', 'sales', 'X', store);
    const [id1, id2] = [company(A, 0), company(A, 1)];
    A.net.offline = true;
    A.e.toggleWatch(id1);
    await stored(A);
    await A.e.teamLogout(); // remembered: the team data stays in this browser
    A.net.offline = false;
    const { temp } = await L.e.adminCreate({ u: 'bee', name: 'บี', role: 'sales' });
    await A.e.teamLogin('bee', temp, true);
    await A.e.teamChangePassword('', 'bee-pass-123');
    await settle(A);
    A.net.offline = true;
    A.e.toggleWatch(id2);
    await stored(A);
    A.e.dispose();
    const tok = pref<Session>(A, PREF.session)!.tok;

    // the site with the home link built in: บี is still signed in, on the home link
    const B = home('X', store);
    await loaded(B, pageLoad(B));
    expect(B.e.auth).toBe('');
    expect(B.e.session).toMatchObject({ u: 'bee', url: HOME, tok });
    expect(pref<Session>(B, PREF.session)).toMatchObject({ u: 'bee', url: HOME, tok });
    expect(pref<TeamCfg>(B, PREF.team)).toMatchObject({ url: HOME, mode: 'accounts' });
    for (const x of ['', '#aem', '#bee']) expect(await queue(B, pendKey(URL) + x)).toEqual([]);
    expect((await queue(B, pendKey(HOME) + '#aem')).map((o) => o.k)).toEqual(['watch/' + id1]);
    expect((await store.get<{ u: string }[]>('teamAccts:' + HOME))?.map((a) => a.u).sort()).toEqual(['aem', 'bee']);
    expect(await store.get('teamAccts:' + URL)).toBe(null);
    await settle(B);
    expect(B.e.team.status).toBe('ok');
    expect(rows('watch/' + id2)).toEqual([expect.objectContaining({ v: 1, by: 'บี' })]);
    expect(await queue(B, pendKey(HOME) + '#bee')).toEqual([]);
    expect(rows('watch/' + id1)).toEqual([]); // เอ's: waits for เอ, out of บี's view
    expect(B.e.crm.watch).not.toContain(id1);

    await B.e.teamLogout();
    await B.e.teamLogin('aem', 'aem-pass-123', true);
    await settle(B);
    expect(rows('watch/' + id1)).toEqual([expect.objectContaining({ v: 1, by: 'เอ' })]);
    expect(await queue(B, pendKey(HOME) + '#aem')).toEqual([]);
  });

  it('a browser that left the team on the older site: what it queued there is sent after signing in at the gate', async () => {
    // team code: disconnected with an edit queued, then the lead turned accounts on
    sim = createGasSim({ teamKey: KEY, kdfIter: 1000 });
    const store = memoryStore();
    const id = await disconnectedWithEdit('A', store);
    const L = await turnOnAccounts();
    const { temp } = await L.e.adminCreate({ u: 'aem', name: 'เอ', role: 'sales' });
    const B = home('A', store);
    await loaded(B, pageLoad(B));
    expect([B.e.auth, B.e.authUrl]).toEqual(['login', HOME]);
    expect(await queue(B, pendKey(URL))).toEqual([]);
    await B.e.teamLogin('aem', temp, true);
    await B.e.teamChangePassword('', 'aem-pass-123');
    await settle(B);
    expect(rows('watch/' + id).at(-1)).toMatchObject({ del: true, by: 'เอ' });
    expect(B.e.crm.watch).not.toContain(id);

    // accounts: signed out, then "ใช้งานแบบไม่เชื่อมทีม" with an edit of เอ's still queued
    const C = await member(L, 'cee', 'ซี', 'sales', 'X', memoryStore());
    const id2 = company(C, 3);
    C.e.toggleWatch(id2);
    await settle(C);
    C.net.offline = true;
    C.e.toggleWatch(id2);
    await stored(C);
    await C.e.teamLogout();
    C.e.teamForget();
    C.e.dispose();
    const D = home('X', C.store);
    await loaded(D, pageLoad(D));
    expect(D.e.auth).toBe('login');
    expect(await queue(D, pendKey(URL) + '#cee')).toEqual([]);
    await D.e.teamLogin('cee', 'cee-pass-123', true);
    await settle(D);
    expect(rows('watch/' + id2).at(-1)).toMatchObject({ del: true, by: 'ซี' });
  });

  it('the team code first, accounts later: an edit queued under the older link before disconnecting is still sent', async () => {
    sim = createGasSim({ teamKey: KEY, kdfIter: 1000 });
    const store = memoryStore();
    const id = await disconnectedWithEdit('A', store);
    const B = home('A', store);
    await loaded(B, pageLoad(B));
    expect([B.e.auth, B.e.teamJoinUrl]).toEqual(['', HOME]); // the code is not entered
    B.e.dispose();
    const L = await turnOnAccounts();
    const { temp } = await L.e.adminCreate({ u: 'aem', name: 'เอ', role: 'sales' });
    const C = home('A', store);
    await loaded(C, pageLoad(C));
    await C.e.teamLogin('aem', temp, true);
    await C.e.teamChangePassword('', 'aem-pass-123');
    await settle(C);
    expect(rows('watch/' + id).at(-1)).toMatchObject({ del: true });
  });

  it('storage that fails on the first page of the new site: nothing is moved, and the next page load sends the edit', async () => {
    // stored with the older link: stays on it
    sim = createGasSim({ teamKey: KEY, kdfIter: 1000 });
    const store = memoryStore();
    const A = mk('A', store);
    at('A', () => prefs.set(PREF.me, 'เอ'));
    expect(await A.e.teamConnect(URL, KEY)).toBe(true);
    const id = company(A);
    A.e.toggleWatch(id);
    await settle(A);
    A.net.offline = true;
    A.e.toggleWatch(id);
    await stored(A);
    A.e.dispose();
    for (const broken of [brokenIdb(), unreadable(store, pendKey(URL))]) {
      const T1 = home('A', broken);
      T1.net.offline = true;
      await loaded(T1, pageLoad(T1));
      expect(pref<TeamCfg>(T1, PREF.team)?.url).toBe(URL);
      expect(at('A', () => prefs.getRaw(PREF.teamLast))).toBe(URL);
      T1.e.dispose();
    }
    expect(await queue(A, pendKey(URL))).toHaveLength(1);
    const T2 = home('A', store);
    await loaded(T2, pageLoad(T2));
    await settle(T2);
    expect(T2.e.teamCfg?.url).toBe(HOME);
    expect(rows('watch/' + id).at(-1)).toMatchObject({ del: true });

    // left on the older site (nothing stored): the gate keeps the older link as the last one until it moved
    sim = createGasSim({ teamKey: KEY, kdfIter: 1000 });
    const s2 = memoryStore();
    const id2 = await disconnectedWithEdit('B', s2);
    const L = await turnOnAccounts();
    const { temp } = await L.e.adminCreate({ u: 'bee', name: 'บี', role: 'sales' });
    const G1 = home('B', brokenIdb());
    await loaded(G1, pageLoad(G1));
    expect(G1.e.auth).toBe('login');
    expect(at('B', () => prefs.getRaw(PREF.teamLast))).toBe(URL);
    G1.e.dispose();
    const G2 = home('B', s2);
    await loaded(G2, pageLoad(G2));
    expect(at('B', () => prefs.getRaw(PREF.teamLast))).toBe(HOME);
    await G2.e.teamLogin('bee', temp, true);
    await G2.e.teamChangePassword('', 'bee-pass-123');
    await settle(G2);
    expect(rows('watch/' + id2).at(-1)).toMatchObject({ del: true });
  });

  it('a page load on the ตั้งรหัสผ่านของคุณ screen shows it from the first frame, with the name', async () => {
    const L = await lead();
    const { temp } = await L.e.adminCreate({ u: 'aem', name: 'เอ', role: 'sales' });
    const store = memoryStore();
    const A = home('A', store);
    await loaded(A, pageLoad(A));
    await A.e.teamLogin('aem', temp, true);
    expect(A.e.auth).toBe('change');
    A.e.dispose();
    const B = home('A', store);
    const p = pageLoad(B);
    expect([B.e.auth, B.e.session?.name]).toEqual(['change', 'เอ']); // before the data has loaded
    await loaded(B, p);
    expect(B.e.auth).toBe('change');
    await B.e.teamChangePassword(temp, 'aem-pass-123');
    await settle(B);
    expect([B.e.auth, B.e.team.status]).toEqual(['', 'ok']);
  });

  it('the lead who claims the first admin is in the ผู้รับผิดชอบ list', async () => {
    const L = await lead();
    expect(L.e.crm.team).toContain('หัวหน้า');
    await settle(L);
    expect(rows('team/หัวหน้า')).toEqual([expect.objectContaining({ v: 2 })]); // (the name of an account: teamSync TEAM_ON)
  });
});

describe('the greeting after signing in, and the account\'s own picture', () => {
  const pic = (x: string) => ({ d: 'data:image/webp;base64,' + x, cut: false });

  it('each sign-in on the sign-in screen is greeted once; a session that goes on, a reload or another tab is not', async () => {
    const L = await lead();
    expect(L.e.hellos).toBe(1); // the first admin, on the setup screen
    const { temp } = await L.e.adminCreate({ u: 'aem', name: 'เอ', role: 'sales' });
    const store = memoryStore();
    const A = mk('A', store), other = mk('A', store);
    await A.e.teamOpen(URL);
    await other.e.teamOpen(URL);
    // a temporary password: greeted once the own one is set, not before
    await A.e.teamLogin('aem', temp, true);
    expect([A.e.auth, A.e.hellos]).toEqual(['change', 0]);
    await A.e.teamChangePassword('', 'aem-pass-123');
    expect([A.e.auth, A.e.hellos]).toEqual(['', 1]);
    event(other, PREF.session);
    expect([other.e.auth, other.e.hellos]).toEqual(['', 0]);
    // a new password from the account's menu is no sign-in
    await A.e.teamChangePassword('aem-pass-123', 'aem-pass-456');
    expect(A.e.hellos).toBe(1);
    // the session ended and goes on, over the app
    await L.e.adminKick('aem');
    await A.e.teamSyncNow();
    expect(A.e.auth).toBe('expired');
    await A.e.teamLogin('aem', 'aem-pass-456', true);
    expect([A.e.auth, A.e.hellos]).toEqual(['', 1]);
    // out and in again: greeted again
    await A.e.teamLogout();
    await A.e.teamLogin('aem', 'aem-pass-456', true);
    expect([A.e.auth, A.e.hellos]).toEqual(['', 2]);
  });

  it('a session that ended because an admin gave a new password goes on too, once the own one is set: not greeted', async () => {
    const L = await lead();
    const A = await member(L, 'aem', 'เอ', 'sales');
    const was = A.e.hellos;
    const { temp } = await L.e.adminReset('aem');
    await A.e.teamSyncNow();
    expect(A.e.auth).toBe('expired');
    await A.e.teamLogin('aem', temp, true);
    expect([A.e.auth, A.e.hellos]).toEqual(['change', was]);
    await A.e.teamChangePassword('', 'aem-pass-456');
    expect([A.e.auth, A.e.hellos]).toEqual(['', was]);
    // the next sign-in is one again, with a new password given meanwhile too
    await A.e.teamLogout();
    const again = await L.e.adminReset('aem');
    await A.e.teamLogin('aem', again.temp, true);
    await A.e.teamChangePassword('', 'aem-pass-789');
    expect([A.e.auth, A.e.hellos]).toEqual(['', was + 1]);
  });

  it('a page opened on a browser that is signed in is not greeted, and shows the picture from the first frame', async () => {
    const L = await lead();
    const { temp } = await L.e.adminCreate({ u: 'aem', name: 'เอ', role: 'sales' });
    const store = memoryStore();
    const A = home('A', store);
    await loaded(A, pageLoad(A));
    await A.e.teamLogin('aem', temp, true);
    await A.e.teamChangePassword('', 'aem-pass-123');
    await A.e.setPhoto(pic('AAAA'));
    A.e.dispose();
    const B = home('A', store);
    await loaded(B, pageLoad(B));
    expect([B.e.auth, B.e.hellos]).toEqual(['', 0]);
    expect(B.e.photo).toEqual(pic('AAAA'));
  });

  it('the picture is there when the greeting starts, belongs to the account, and stays when signing out', async () => {
    const L = await lead();
    const store = memoryStore();
    const A = await member(L, 'aem', 'เอ', 'sales', 'X', store);
    expect(A.e.photo).toBe(null);
    await A.e.setPhoto(pic('AAAA'));
    expect(A.e.photo).toEqual(pic('AAAA'));
    await A.e.teamLogout();
    expect(A.e.photo).toBe(null);
    // someone else on the same browser: their own (none yet)
    const { temp } = await L.e.adminCreate({ u: 'bee', name: 'บี', role: 'sales' });
    await A.e.teamLogin('bee', temp, false);
    await A.e.teamChangePassword('', 'bee-pass-123');
    expect(A.e.photo).toBe(null);
    await A.e.teamLogout();
    // back again: at the moment the sign-in screen goes, the picture is known
    const seen: unknown[] = [];
    const off = A.e.subscribe(() => A.e.auth === '' && seen.push(A.e.photo));
    await A.e.teamLogin('aem', 'aem-pass-123', true);
    off();
    expect(seen[0]).toEqual(pic('AAAA'));
    // taken away: the letter of the name again, also at the next sign-in
    await A.e.setPhoto(null);
    expect(A.e.photo).toBe(null);
    await A.e.teamLogout();
    await A.e.teamLogin('aem', 'aem-pass-123', true);
    expect(A.e.photo).toBe(null);
  });

  it('signing out with the team\'s data deleted takes the pictures of everyone here along', async () => {
    const L = await lead();
    const store = memoryStore();
    const A = await member(L, 'aem', 'เอ', 'sales', 'X', store);
    await A.e.setPhoto(pic('AAAA'));
    await A.e.teamLogout();
    const { temp } = await L.e.adminCreate({ u: 'bee', name: 'บี', role: 'sales' });
    await A.e.teamLogin('bee', temp, false);
    await A.e.teamChangePassword('', 'bee-pass-123');
    await A.e.setPhoto(pic('BBBB'));
    expect(await store.get('photos')).toEqual({ aem: pic('AAAA'), bee: pic('BBBB') });
    await A.e.teamLogout({ wipe: true });
    expect(await store.get('photos')).toBe(null);
  });

  it('a picture the browser has no room for: said, and the one before stays', async () => {
    const L = await lead();
    const A = await member(L, 'aem', 'เอ', 'sales');
    await A.e.setPhoto(pic('AAAA'));
    const update = A.store.update;
    A.store.update = async () => Promise.reject(new Error('QuotaExceededError'));
    await expect(A.e.setPhoto(pic('BBBB'))).rejects.toThrow();
    A.store.update = update;
    expect(A.e.photo).toEqual(pic('AAAA'));
  });
});

/** The lead turns accounts on for a team-code script (same sim, so the sheet keeps its rows). */
async function turnOnAccounts() {
  sim.setup();
  const L = mk('L');
  expect(await L.e.teamConnect(URL, KEY)).toBe(true);
  L.e.teamBeginSetup();
  await L.e.teamClaim(sim.ownerCode()!, 'lead', 'หัวหน้า', 'lead-pass-123');
  expect(L.e.role()).toBe('admin');
  return L;
}
/** A team-code browser on the older link (the older site: no home team) with an edit queued offline,
 *  then disconnected ("queued changes are sent with the next connect"). */
async function disconnectedWithEdit(browser: string, store: Store) {
  const A = mk(browser, store);
  at(browser, () => prefs.set(PREF.me, 'เอ'));
  expect(await A.e.teamConnect(URL, KEY)).toBe(true);
  await settle(A);
  const id = company(A);
  A.e.toggleWatch(id);
  await settle(A);
  A.net.offline = true;
  A.e.toggleWatch(id); // un-watched, queued
  await stored(A);
  A.e.teamDisconnect();
  A.e.dispose();
  expect(await queue(A, pendKey(URL))).toHaveLength(1);
  expect(at(browser, () => prefs.getRaw(PREF.teamLast))).toBe(URL);
  return id;
}
/** IndexedDB that could not be opened in this page: reads give null (as indexedDbStore.get does), writes fail. */
function brokenIdb(): Store {
  const no = async () => {
    throw new DOMException('Connection to Indexed Database server lost', 'UnknownError');
  };
  return { get: async () => null, set: no, del: no, delAll: no, keys: no, update: no };
}
/** `inner`, except that `key` reads as nothing once (a failed read). */
function unreadable(inner: Store, key: string): Store {
  let n = 1;
  return {
    ...inner,
    get: async <T,>(k: string) => (k === key && n-- > 0 ? null : inner.get<T>(k)),
    update: async <T,>(k: string, fn: (c: T | null) => T) => {
      if (k === key && n-- > 0) throw new DOMException('Transaction aborted', 'AbortError');
      return inner.update<T>(k, fn);
    },
  };
}
