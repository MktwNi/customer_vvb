/**
 * Whom work can be given to (owner, 29 Dec 2569: "ตั้งเป็นต้องมีสิทก่อนถึงจะมีชื่อ"): the people who have an account. Only an
 * admin's browser can read the accounts, so it tells the team's list (team/<name>) who has one, and every browser offers those.
 * Names that jobs hold already stay on them. Run against the real team script (team-sync/Code.gs in the simulator).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine, type TeamUser } from './engine';
import { DAILY_USER } from './constants';
import { json } from './registryXlsx.engine.helpers';
import { isOwner } from './owners';
import { memoryStore } from './storage';
import { call, TEAM_NAME, teamMark, type Role } from './teamSync';
import type { RoundRaw } from './types';

vi.setConfig({ testTimeout: 30000 });
const URL = 'https://script.google.com/macros/s/s/exec', KEY = 'test-key-123';

/** localStorage per browser */
const LS = new Map<string, Map<string, string>>();
let cur = '';
const ls = () => LS.get(cur) || (LS.set(cur, new Map()), LS.get(cur)!);
interface Tab { e: GccEngine; sent: string[]; store: ReturnType<typeof memoryStore> }
let sim: GasSim;
const tabs: Tab[] = [];
beforeAll(() => {
  vi.stubGlobal('localStorage', { getItem: (k: string) => ls().get(k) ?? null, setItem: (k: string, v: string) => void ls().set(k, String(v)), removeItem: (k: string) => void ls().delete(k) });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-10-06T05:00:00Z'));
});
afterEach(() => {
  tabs.splice(0).forEach((t) => t.e.dispose());
  LS.clear();
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
/** A page open in `browser` (its own localStorage; `store`: what an earlier page of it kept). */
function page(browser: string, store = memoryStore()): Tab {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const rows = g.rows.slice(0, 20), ids = new Set(rows.map((r: unknown[]) => r[0]));
  const raw = new GccEngine();
  raw.homeTeam = '';
  raw.base = { asOf: g.asOf, dicts: g.dicts, rows, cdicts: c.dicts, certs: c.rows.filter((r: unknown[]) => ids.has(r[0])), source: 'file' };
  raw.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  raw.ref = '2026-10-06';
  raw.store = store;
  raw.rebuild();
  raw.loading = false;
  const sent: string[] = [];
  raw.transport = async (_u, body) => (sent.push(String(body.action)), sim.post(body));
  raw.fileTransport = async (_u, body) => sim.post(body);
  const e = new Proxy(raw, {
    get(t, p) {
      cur = browser;
      const v = Reflect.get(t, p, t);
      return typeof v === 'function' ? (...a: unknown[]) => ((cur = browser), (v as (...x: unknown[]) => unknown).apply(t, a)) : v;
    },
  });
  const tab = { e, sent, store };
  tabs.push(tab);
  return tab;
}
const tick = () => new Promise<void>((r) => setImmediate(r));
const settle = async (...ts: Tab[]) => {
  for (let i = 0; i < 3; i++)
    for (const t of ts) {
      await t.e.teamSyncNow();
      await tick();
      await tick();
    }
};
async function lead() {
  sim = createGasSim({ teamKey: '', kdfIter: 1000 });
  sim.setup();
  const L = page('L');
  expect(await L.e.teamOpen(URL)).toBe('setup');
  await L.e.teamClaim(sim.ownerCode()!, 'lead', 'หัวหน้า', 'lead-pass-123');
  await settle(L);
  return L;
}
async function member(L: Tab, u: string, name: string, role: Role = 'sales') {
  const { temp } = await L.e.adminCreate({ u, name, role });
  await settle(L);
  const M = page(u);
  expect(await M.e.teamOpen(URL)).toBe('accounts');
  await M.e.teamLogin(u, temp, true);
  await M.e.teamChangePassword('', u + '-pass-123');
  await settle(M);
  return M;
}
/** The team's list as builds before this wrote it: names alone. */
const asBefore = (L: Tab, ...names: string[]) => call(async (_u, body) => sim.post(body), URL, { tok: L.e.session!.tok }, { action: 'push', ops: names.map((n) => ({ k: 'team/' + n, v: 1 })) });
const account = async (L: Tab, u: string) => (await L.e.adminUsers()).find((x) => x.u === u) as TeamUser;

describe('whom work can be given to', () => {
  it('people with an account, on every browser at once; a name alone on the team\'s list is not offered, and stays there', async () => {
    const L = await lead();
    L.e.addTeam('คนเก่า');
    const M = await member(L, 'aem', 'เอ');
    for (const t of [L, M]) {
      expect(t.e.staff).toEqual(['หัวหน้า', 'เอ']);
      expect(['หัวหน้า', 'เอ', 'คนเก่า', 'คนในงานเก่า'].map((n) => t.e.noAcct(n))).toEqual(['', '', 'none', 'none']);
      expect(t.e.crm.team).toContain('คนเก่า');
    }
  });

  it('a name that jobs hold gets an account: it is offered, and the jobs need no change', async () => {
    const L = await lead();
    const { id } = L.e.addDeal({ client: 'บริษัท หนึ่ง', year: '2569', section: 'Partner', resp: 'กานดา' });
    expect([L.e.staff, L.e.noAcct('กานดา')]).toEqual([['หัวหน้า'], 'none']);
    const M = await member(L, 'kul', 'กานดา');
    expect([M.e.staff, M.e.noAcct('กานดา')]).toEqual([['หัวหน้า', 'กานดา'], '']);
    expect(isOwner(M.e.sales.deals[id], M.e.me())).toBe(true);
  });

  it('an account switched off is not offered and said to be off; switched on again it is back', async () => {
    const L = await lead(), M = await member(L, 'aem', 'เอ'), N = await member(L, 'bee', 'บี');
    await L.e.adminUpdate('aem', { on: 0 });
    await settle(L, N);
    for (const t of [L, N]) expect([t.e.staff, t.e.noAcct('เอ')]).toEqual([['หัวหน้า', 'บี'], 'off']);
    await L.e.adminUpdate('aem', { on: 1 });
    await settle(L, N, M);
    for (const t of [L, N]) expect([t.e.staff, t.e.noAcct('เอ')]).toEqual([['หัวหน้า', 'เอ', 'บี'], '']);
  });

  it('a display name changed before the first sign-in: the new one is offered, the old one is a name without an account', async () => {
    const L = await lead();
    await L.e.adminCreate({ u: 'aem', name: 'เอม', role: 'sales' });
    await L.e.adminRename(await account(L, 'aem'), 'เอมอร');
    expect([L.e.staff, L.e.noAcct('เอม'), L.e.noAcct('เอมอร')]).toEqual([['หัวหน้า', 'เอมอร'], 'none', '']);
  });

  it('a name put on the list again keeps what is known of its account', async () => {
    const L = await lead();
    await member(L, 'aem', 'เอ');
    await member(L, 'bee', 'บี');
    await L.e.adminUpdate('bee', { on: 0 });
    for (const n of ['เอ', 'บี']) L.e.addTeam(n);
    expect([L.e.staff, L.e.noAcct('เอ'), L.e.noAcct('บี')]).toEqual([['หัวหน้า', 'เอ'], '', 'off']);
    // the only account of all that is known: still not everyone on the list
    const one = await lead();
    one.e.addTeam('คนเก่า');
    one.e.addTeam('หัวหน้า');
    expect(one.e.staff).toEqual(['หัวหน้า']);
  });

  it('a name that is also a word of the language the page is written in has no account either', async () => {
    const L = await lead();
    L.e.addTeam('constructor');
    expect([L.e.staff, L.e.noAcct('constructor')]).toEqual([['หัวหน้า'], 'none']);
    expect(teamMark(L.e.crm, 'constructor')).toBe(TEAM_NAME);
  });

  it('the robot that reads TGO\'s file is nobody to give work to', async () => {
    const L = await lead();
    await L.e.adminCreate({ u: DAILY_USER, name: 'ไฟล์ อบก.', role: 'viewer' });
    await L.e.adminDir();
    expect(L.e.staff).toEqual(['หัวหน้า']);
  });

  it('without accounts (a team code), the whole list, and nothing is said of anyone', async () => {
    sim = createGasSim({ teamKey: KEY });
    const A = page('A');
    expect(await A.e.teamConnect(URL, KEY)).toBe(true);
    A.e.addTeam('เอ');
    A.e.addTeam('บี');
    await settle(A);
    expect([A.e.staff, A.e.noAcct('เอ'), A.e.noAcct('ใครก็ได้')]).toEqual([['เอ', 'บี'], '', '']);
    expect(A.sent).not.toContain('users');
  });
});

describe('a team whose list was written before this', () => {
  it('everyone on the list is offered until an admin\'s page has told who has an account: asked once, by that page alone', async () => {
    const L = await lead(), M = await member(L, 'aem', 'เอ');
    L.e.addTeam('คนเก่า');
    await settle(L);
    await asBefore(L, 'หัวหน้า', 'เอ', 'คนเก่า');
    await settle(M);
    expect([M.e.staff, M.e.noAcct('คนเก่า')]).toEqual([['หัวหน้า', 'เอ', 'คนเก่า'], '']);
    expect(M.sent).not.toContain('users');

    L.e.dispose();
    const again = page('L', L.store);
    expect(await again.e.teamOpen(URL)).toBe('accounts');
    await again.e.teamLogin('lead', 'lead-pass-123', true);
    await settle(again, M);
    for (const t of [again, M]) expect([t.e.staff, t.e.noAcct('คนเก่า')]).toEqual([['หัวหน้า', 'เอ'], 'none']);
    expect(again.sent.filter((x) => x === 'users')).toHaveLength(1);
    await settle(again);
    expect(again.sent.filter((x) => x === 'users')).toHaveLength(1);
  });

  it('when everyone on the list has an account nothing is asked; the admin\'s own page of accounts puts it right too', async () => {
    const L = await lead();
    await member(L, 'aem', 'เอ');
    L.sent.length = 0;
    await settle(L);
    expect(L.sent).not.toContain('users');
    await asBefore(L, 'เอ');
    await settle(L);
    await L.e.adminDir();
    await settle(L);
    expect(L.e.staff).toEqual(['หัวหน้า', 'เอ']);
    expect(sim.sheet()!.rows.filter((r) => r[1] === 'team/เอ').map((r) => r[2]).at(-1)).toBe('2');
  });

  it('no answer to that question: asked again with the next rounds, three times in all', async () => {
    const L = await lead();
    await member(L, 'aem', 'เอ');
    await asBefore(L, 'หัวหน้า', 'เอ', 'คนเก่า');
    L.e.dispose();
    const again = async (fails: number) => {
      const P = page('L', L.store), to = P.e.transport, asked = () => P.sent.filter((x) => x === 'users').length;
      P.e.transport = async (u, body) => {
        const r = await to(u, body);
        if (body.action === 'users' && fails-- > 0) throw new TypeError('Failed to fetch');
        return r;
      };
      expect(await P.e.teamOpen(URL)).toBe('accounts');
      await P.e.teamLogin('lead', 'lead-pass-123', true);
      for (let i = 0; i < 3; i++) await settle(P);
      P.e.dispose();
      return { staff: P.e.staff, asked: asked() };
    };
    expect(await again(9)).toEqual({ staff: ['หัวหน้า', 'เอ', 'คนเก่า'], asked: 3 });
    expect(await again(1)).toEqual({ staff: ['หัวหน้า', 'เอ'], asked: 2 });
  });

  it('an answer without the accounts changes nothing', async () => {
    const L = await lead();
    await member(L, 'aem', 'เอ');
    const was = L.e.transport;
    L.e.transport = async (u, body) => (body.action === 'users' ? { ok: true, users: [] } : was(u, body));
    await L.e.adminDir();
    expect([L.e.staff, L.e.noAcct('เอ')]).toEqual([['หัวหน้า', 'เอ'], '']);
  });
});

describe('the names in the team\'s data without an account', () => {
  it('say how many jobs and companies each has, the busiest first', async () => {
    const L = await lead();
    L.e.addDeal({ client: 'บริษัท หนึ่ง', year: '2569', section: 'Partner', resp: 'กานดา', co: ['อารี'] });
    L.e.addDeal({ client: 'บริษัท สอง', year: '2569', section: 'Partner', resp: 'กานดา' });
    L.e.setOwner(L.e.B.companies[0].id, 'อารี');
    L.e.addTeam('คนเก่า');
    expect(L.e.legacyNames().filter((x) => x.name !== 'หัวหน้า')).toEqual([
      { name: 'กานดา', jobs: 2, cos: 0 }, { name: 'อารี', jobs: 1, cos: 1 }, { name: 'คนเก่า', jobs: 0, cos: 0 },
    ]);
  });
  it('one person whatever the spaces and capitals of the name, as it stands first', async () => {
    const L = await lead();
    L.e.addTeam('Somchai J');
    L.e.addDeal({ client: 'บริษัท หนึ่ง', year: '2569', section: 'Partner', resp: 'somchai  j' });
    L.e.addDeal({ client: 'บริษัท สอง', year: '2569', section: 'Partner', resp: 'กานดา', co: ['SOMCHAI J'] });
    expect(L.e.legacyNames().filter((x) => x.name !== 'หัวหน้า')).toEqual([{ name: 'Somchai J', jobs: 2, cos: 0 }, { name: 'กานดา', jobs: 1, cos: 0 }]);
  });
});
