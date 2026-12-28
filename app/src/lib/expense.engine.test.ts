/**
 * Job expenses in the engine, end to end with the real team script in the simulator (team-sync/Code.gs): the
 * records reach the browsers of the accounts that may see them (the admins and whoever checks quotations, the owner's
 * decision of 28 Dec 2569) and are kept in shared state (lib/expense.ts), an expense's month check apart from the
 * income checks; an account that loses the check drops them at once and pulls again; the role editor names the two
 * capabilities (0 when off); deleting a deal takes its expenses. A script deployed before that decision sends them to
 * พนักงานขาย too: this app neither shows nor keeps them there.
 * Against the script deployed before capabilities (Code.v3.gs) no account gets them: lib/roles.engine.test.ts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { memoryStore, PREF, type KVStore } from './storage';
import { BUILTIN, CAPS, type CapSet } from './caps';
import { expensesOf } from './expense';
import { cashLines } from './sales';
import { chkRows } from './payCheck';
import type { SalesState } from './sales';
import type { Role } from './teamSync';
import type { Dataset, RoundRaw } from './types';

vi.setConfig({ testTimeout: 30000 });
const URL = 'https://script.google.com/macros/s/x/exec';
const ROOT = join(__dirname, '..', '..', '..');
const DATA = join(ROOT, 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(DATA + '/' + f, 'utf8'));

const LS = new Map<string, Map<string, string>>();
let cur = '';
const ls = () => LS.get(cur) || (LS.set(cur, new Map()), LS.get(cur)!);
vi.stubGlobal('localStorage', {
  getItem: (k: string) => ls().get(k) ?? null,
  setItem: (k: string, v: string) => void ls().set(k, String(v)),
  removeItem: (k: string) => void ls().delete(k),
});

const T0 = new Date('2026-10-19T03:00:00Z');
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

const sent: Record<string, unknown>[] = [];
interface Tab { e: GccEngine; browser: string; store: KVStore }
const tabs: Tab[] = [];
/** While set, every pull reply reaches the browsers without its job-expense rows (none of their deletions either). */
let dropExpRows = false;
/** While set, the script's hello has no xq, as the one deployed before job expenses came with the quotation check. */
let noXq = false;
/** While set, the script's next answer to hello waits for it (an answer long on its way). */
let slow: Promise<void> | null = null;
/** While set, a pull brings this many rows a page. */
let page = 0;
/** Called with each answer to a pull before the browser gets it. */
let onPull: ((browser: string, body: Record<string, unknown>, r: Record<string, unknown>) => Promise<void>) | null = null;
const EXP_ROW = /^(?:dexp\/|dlog\/exp\.|dchk\/[^/]+\/exp\.|mclose\/[^/]+\/)/;
afterEach(() => {
  tabs.splice(0).forEach((t) => t.e.dispose());
  LS.clear();
  sent.length = 0;
  dropExpRows = false;
  noXq = false;
  slow = null;
  page = 0;
  onPull = null;
  vi.setSystemTime(T0);
});

function mk(browser: string, store: KVStore = memoryStore()): Tab {
  const raw = new GccEngine();
  raw.homeTeam = '';
  raw.base = structuredClone(base);
  raw.R = R.map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  raw.ref = '2026-10-19';
  raw.store = store;
  raw.rebuild();
  raw.loading = false;
  const post = async (_u: string, body: Record<string, unknown>) => {
    sent.push(body);
    const r = sim.post(page && body.action === 'pull' ? { ...body, limit: page } : body) as Record<string, unknown>;
    if (noXq && body.action === 'hello') delete r.xq;
    if (slow && body.action === 'hello') {
      const w = slow;
      slow = null;
      await w;
    }
    if (dropExpRows && body.action === 'pull' && Array.isArray(r.rows)) r.rows = (r.rows as { k: string }[]).filter((x) => !EXP_ROW.test(x.k));
    if (onPull && body.action === 'pull') await onPull(browser, body, r);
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
  const tab = { e, browser, store };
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
async function lead(code?: string) {
  sim = createGasSim({ teamKey: '', kdfIter: 1000, code });
  sim.setup();
  const L = mk('L');
  expect(await L.e.teamOpen(URL)).toBe('setup');
  await L.e.teamClaim(sim.ownerCode()!, 'lead', 'หมิว', 'lead-pass-123');
  return L;
}
async function member(L: Tab, u: string, name: string, role: Role) {
  const { temp } = await L.e.adminCreate({ u, name, role });
  const M = mk(u);
  expect(await M.e.teamOpen(URL)).toBe('accounts');
  await M.e.teamLogin(u, temp, true);
  await M.e.teamChangePassword('', u + '-pass-123');
  await settle(M);
  return M;
}
/** The admin writes records straight to the script (the expense screens come in the next step). */
const put = (L: Tab, ops: { k: string; v?: unknown; del?: boolean }[]) => {
  const r = sim.post({ action: 'push', cv: 5, tok: L.e.session!.tok, ops });
  expect(r).toMatchObject({ ok: true, denied: [] });
};
const pulls = () => sent.filter((b) => b.action === 'pull');
const exp = (o: Record<string, unknown> = {}) => ({ c: 'ค่าเดินทาง', amt: 3500, d: '2026-10-05', by: 'หมิว', at: '2026-10-19T03:00:00.000Z', ...o });
const SALES = BUILTIN.sales.c;
/** The role of a salesperson who checks quotations, and so sees and records job expenses (`own`: their own deals' only). */
const HEAD = (own = false): CapSet => ({ ...SALES, 'qt.check': 'all', 'view.exp': 'all', 'edit.exp': own ? 'own' : 'all' });
async function headRole(L: Tab, own = false) {
  return (await L.e.roleSave({ n: 'หัวหน้าฝ่ายขาย', d: '', c: HEAD(own) })).id as Role;
}
const saveHead = (L: Tab, id: string, c: CapSet) => L.e.roleSave({ id, n: 'หัวหน้าฝ่ายขาย', d: '', c });
/** Everything about job expenses a browser holds: [expenses, their checks, months closed, their history lines]. */
const held = (t: Tab) => [Object.keys(t.e.sales.exp || {}), Object.keys(t.e.sales.xchk || {}), Object.keys(t.e.sales.mcloseOut || {}), Object.keys(t.e.sales.log).filter((k) => k.startsWith('exp.'))];
const NOTHING = [[], [], [], []];
/** One deal's expense, its history line, its check and its month closed, on the sheet. */
const putAll = (L: Tab, d: { id: string; client: string }) =>
  put(L, [
    { k: `dexp/${d.id}/e1`, v: exp({ c: 'ผู้รับเหมา', amt: 35000, paid: '2026-10-06', file: { id: 'F1', name: 'บิล.pdf', mime: 'application/pdf', size: 3 } }) },
    { k: 'dlog/exp.h1', v: { action: 'บันทึกค่าใช้จ่าย', detail: 'ผู้รับเหมา 35,000 บาท', deal: d.id, client: d.client, by: 'หมิว', at: '2026-10-19T03:00:00.000Z' } },
    { k: `dchk/${d.id}/exp.e1`, v: { s: 'ok', amt: 35000, d: '2026-10-06', f: 'F1' } },
    { k: 'mclose/2026-10/out', v: { n: 1, amt: 35000 } },
  ]);
const ALL = (d: { id: string }) => [[`${d.id}/e1`], [`${d.id}/e1`], ['2026-10'], ['exp.h1']];

describe('job expenses in the engine (Code.gs v4 with expenses)', () => {
  it('reach whoever checks quotations, in shared state, and no other account; an expense\'s check never reads as an income check', async () => {
    const L = await lead();
    const H = await member(L, 'aek', 'เอก', await headRole(L, true));
    const S = await member(L, 'kob', 'กบ', 'sales');
    const V = await member(L, 'pla', 'ปลา', 'viewer');
    const d = L.e.addDeal({ client: 'บริษัท ค่าใช้จ่าย จำกัด', resp: 'กบ', forecast: 100000 });
    const o = L.e.addDeal({ client: 'บริษัท อื่น จำกัด', resp: 'เอก' });
    await settle(L);
    putAll(L, d);
    put(L, [{ k: `dexp/${d.id}/e2`, v: exp({ d: '2026-10-01', amt: 1200 }) }, { k: `dexp/${o.id}/e3`, v: exp() }]);
    sent.length = 0;
    await settle(H, S, V);
    // every pull says this build knows job expenses
    expect(pulls().length).toBeGreaterThan(0);
    expect(pulls().every((b) => b.xp === 1)).toBe(true);
    expect(H.e.can('view.exp')).toBe(true);
    expect(expensesOf(H.e.sales, d.id).map((x) => [x.id, x.amt, x.c])).toEqual([['e2', 1200, 'ค่าเดินทาง'], ['e1', 35000, 'ผู้รับเหมา']]);
    expect(expensesOf(H.e.sales, o.id).map((x) => x.id)).toEqual(['e3']);
    expect(H.e.sales.xchk).toEqual({ [`${d.id}/e1`]: expect.objectContaining({ s: 'ok', amt: 35000 }) });
    expect(H.e.sales.mcloseOut).toEqual({ '2026-10': expect.objectContaining({ n: 1, amt: 35000 }) });
    expect(H.e.sales.log['exp.h1']).toMatchObject({ action: 'บันทึกค่าใช้จ่าย' });
    // the income month check knows nothing of them: no check, and so no cancelled line
    expect(Object.keys(H.e.sales.pchk || {})).toEqual([]);
    expect(Object.keys(H.e.sales.mclose || {})).toEqual([]);
    expect(chkRows(H.e.sales, cashLines(H.e.sales, Object.values(H.e.sales.deals), '2026-10-19'), H.e.sales.pchk || {}, '2026-01-01').filter((r) => r.kind === 'orphan')).toEqual([]);
    // recording: this role's own deals only (as the script decides)
    expect(H.e.canWriteKey(`dexp/${o.id}/e9`, false)).toBe(true);
    expect(H.e.canWriteKey(`dexp/${d.id}/e9`, false)).toBe(false);
    expect(H.e.can('edit.exp', 'เอก')).toBe(true);
    // the salesperson (the deal is their own) and the viewer: none of it reached the browser
    for (const t of [S, V]) {
      expect([t.browser, t.e.can('view.exp'), t.e.canExp(d), t.e.canWriteKey(`dexp/${d.id}/e9`, false)]).toEqual([t.browser, false, false, false]);
      expect(held(t)).toEqual(NOTHING);
      expect(JSON.stringify(await t.store.get('sales'))).not.toContain('ผู้รับเหมา');
    }
  });

  it('losing the quotation check drops them here at once and pulls everything again; given back, they return', async () => {
    const L = await lead();
    const id = await headRole(L);
    const S = await member(L, 'aek', 'เอก', id);
    const d = L.e.addDeal({ client: 'บริษัท ค่าใช้จ่าย จำกัด', resp: 'เอก' });
    await settle(L);
    putAll(L, d);
    await settle(S);
    expect(held(S)).toEqual(ALL(d));
    // the role editor names both capabilities: off is 0 (the script keeps them for a save that leaves them out)
    sent.length = 0;
    await saveHead(L, id, SALES);
    expect(sent.find((b) => b.action === 'role_save')).toMatchObject({ c: { 'view.exp': 0, 'edit.exp': 0, 'view.money': 1 } });
    sent.length = 0;
    await settle(S);
    expect(S.e.can('view.exp')).toBe(false);
    expect(pulls().map((b) => Number(b.since))).toContain(0);
    expect(held(S)).toEqual(NOTHING);
    // given back: everything again
    await saveHead(L, id, HEAD());
    await settle(S);
    expect(S.e.can('view.exp')).toBe(true);
    expect(held(S)).toEqual(ALL(d));
  });

  it('losing it empties them here at once, not only through the deletions the next pull brings', async () => {
    const L = await lead();
    const id = await headRole(L);
    const S = await member(L, 'aek', 'เอก', id);
    const d = L.e.addDeal({ client: 'บริษัท ค่าใช้จ่าย จำกัด', resp: 'เอก' });
    await settle(L);
    putAll(L, d);
    await settle(S);
    expect(held(S)).toEqual(ALL(d));
    // from here the script's rows about expenses never reach this browser: only the purge can drop them
    dropExpRows = true;
    await saveHead(L, id, SALES);
    await settle(S);
    expect(S.e.can('view.exp')).toBe(false);
    expect([S.e.sales.exp, S.e.sales.xchk, S.e.sales.mcloseOut, S.e.sales.log['exp.h1']]).toEqual([undefined, undefined, undefined, undefined]);
    expect(expensesOf(S.e.sales, d.id)).toEqual([]);
  });

  it('losing it between two pages of one pull: what the page before brought is not kept either', async () => {
    const L = await lead();
    const id = await headRole(L);
    const S = await member(L, 'aek', 'เอก', id);
    const d = L.e.addDeal({ client: 'บริษัท ค่าใช้จ่าย จำกัด', resp: 'เอก' });
    await settle(L);
    await settle(S);
    putAll(L, d);
    put(L, [{ k: `dstep/${d.id}/QT`, v: { d: '2026-10-19', n: 'หลังค่าใช้จ่าย' } }]);
    page = 4; // the four rows of putAll, then the rest
    const pages: { n: number; more: unknown; right: unknown }[] = [];
    onPull = async (browser, _b, r) => {
      if (browser !== 'aek') return;
      pages.push({ n: (r.rows as unknown[]).length, more: r.more, right: (r.me as { caps: Record<string, unknown> }).caps['view.exp'] });
      if (pages.length === 1) await saveHead(L, id, SALES); // while the first page is on its way
      cur = browser;
    };
    await S.e.teamSyncNow();
    // the first page came with the expenses and the right; the second said that the right is gone
    expect(pages).toEqual([{ n: 4, more: true, right: 1 }, { n: 1, more: false, right: undefined }]);
    // this round alone, before the next one pulls everything again
    expect([S.e.can('view.exp'), held(S)]).toEqual([false, NOTHING]);
    expect(S.e.sales.steps[`${d.id}/QT`]).toMatchObject({ n: 'หลังค่าใช้จ่าย' }); // the rest of it came
    expect(JSON.stringify(await S.store.get('sales'))).not.toContain('ผู้รับเหมา');
  });

  it('a copy of a bill that the browser failed to delete then goes when the page is opened again; a bill that only this browser has stays', async () => {
    const L = await lead();
    const id = await headRole(L);
    const S = await member(L, 'aek', 'เอก', id);
    const d = L.e.addDeal({ client: 'บริษัท ค่าใช้จ่าย จำกัด', resp: 'เอก' });
    await settle(L);
    putAll(L, d);
    await settle(S);
    const copy = (o: object) => ({ name: 'บิล.pdf', mime: 'application/pdf', data: new ArrayBuffer(3), by: '', ...o });
    await S.store.set('expblob:e1', copy({ fid: 'F1' })); // opened here: downloaded and kept
    await S.store.set('expblob:e8', copy({ by: 'เอก' })); // attached here, not in the team's Drive yet
    const { del } = S.store;
    S.store.del = async (k) => {
      if (k.startsWith('expblob:')) throw new DOMException('Connection to Indexed Database server lost', 'UnknownError');
      return del(k);
    };
    await saveHead(L, id, SALES);
    await settle(S);
    expect([S.e.can('view.exp'), held(S)]).toEqual([false, NOTHING]);
    expect(await S.store.get('expblob:e1')).toBeTruthy(); // still there, and no record names it any more
    // a download that ended after the right went leaves one the same way
    await S.store.set('expblob:e2', copy({ fid: 'F2' }));
    S.store.del = del;
    const T = await reopen(S);
    expect([await T.store.get('expblob:e1'), await T.store.get('expblob:e2')]).toEqual([null, null]);
    expect(await T.store.get('expblob:e8')).toBeTruthy();
  });

  it('an expense recorded and not sent yet when the right goes: the script refuses it, it leaves the queue and the person is told', async () => {
    const L = await lead();
    const id = await headRole(L);
    const S = await member(L, 'aek', 'เอก', id);
    const d = L.e.addDeal({ client: 'บริษัท ค่าใช้จ่าย จำกัด', resp: 'เอก' });
    await settle(L);
    await settle(S);
    expect(S.e.addExpense(d.id, { c: 'ค่าแล็บ', amt: 900, d: '2026-10-07' })).toBeTruthy();
    expect(S.e.teamPendingN).toBeGreaterThan(0);
    await saveHead(L, id, SALES);
    await settle(S, L);
    expect([S.e.can('view.exp'), S.e.teamPendingN, held(S)]).toEqual([false, 0, NOTHING]);
    expect(S.e.teamNote).toMatch(/มี \d+ รายการที่บัญชีของคุณแก้ไม่ได้/);
    expect(expensesOf(L.e.sales, d.id)).toEqual([]);
    for (const k of ['sales', 'teamPending:' + URL + '#aek']) expect(JSON.stringify(await S.store.get(k)), k).not.toContain('ค่าแล็บ');
  });

  it('the quotation check given to one salesperson until a day: job expenses come with it, and go when it has run out', async () => {
    const L = await lead();
    const S = await member(L, 'aek', 'เอก', 'sales');
    const d = L.e.addDeal({ client: 'บริษัท ค่าใช้จ่าย จำกัด', resp: 'หมิว' });
    await settle(L);
    putAll(L, d);
    await L.e.grantSave('aek', [{ k: 'qt.check', s: 'all', until: '2026-10-20' }]);
    await settle(S);
    expect([S.e.can('qt.check'), S.e.can('view.exp'), S.e.canExp(d), held(S)]).toEqual([true, true, true, ALL(d)]);
    vi.setSystemTime(new Date('2026-10-21T03:00:00Z'));
    await settle(S);
    expect([S.e.can('qt.check'), S.e.can('view.exp'), S.e.canExp(d), held(S)]).toEqual([false, false, false, NOTHING]);
  });

  it('deleting a deal: its expenses go here and on the sheet (also for an admin who queued them), their checks stay', async () => {
    const L = await lead();
    const S = await member(L, 'aek', 'เอก', await headRole(L));
    const d = L.e.addDeal({ client: 'บริษัท ลบ จำกัด', resp: 'เอก' });
    await settle(L);
    put(L, [{ k: `dexp/${d.id}/e1`, v: exp() }, { k: `dchk/${d.id}/exp.e1`, v: { s: 'ok', amt: 3500, d: '2026-10-06', f: '' } }]);
    await settle(L, S);
    expect(expensesOf(L.e.sales, d.id)).toHaveLength(1);
    L.e.deleteDeal(d.id);
    expect(expensesOf(L.e.sales, d.id)).toEqual([]);
    await settle(L, S);
    expect(expensesOf(S.e.sales, d.id)).toEqual([]);
    const rows = sim.post({ action: 'pull', since: 0, cv: 5, xp: 1, tok: L.e.session!.tok }).rows!;
    expect(rows.filter((r) => r.k === `dexp/${d.id}/e1`).at(-1)).toMatchObject({ del: true });
    // one deletion row for it: the web app's own, the script adds none on top
    expect(rows.filter((r) => r.k === `dexp/${d.id}/e1` && r.del)).toHaveLength(1);
    expect(S.e.sales.xchk).toHaveProperty(`${d.id}/e1`);
  });
});

const CODE = readFileSync(join(ROOT, 'team-sync', 'Code.gs'), 'utf8');
/** The page opened again on the browser of `t`, its account still signed in: it starts from what the browser kept. */
async function reopen(t: Tab) {
  const T = mk(t.browser, t.store);
  T.e.sales = (await t.store.get<SalesState>('sales'))!;
  await T.e.teamOpen(URL);
  (T.e as unknown as { teamPrefsChanged: (e: { key: string }) => void }).teamPrefsChanged({ key: PREF.session });
  await settle(T);
  return T;
}

describe('the team script deployed before that decision (each role\'s own choice, on for พนักงานขาย), until it is updated', () => {
  const WAS = CODE.replace("needs: 'qt.check', auto: 1, d: [1, 0, 0]", "needs: 'view.money', d: [1, 1, 0]").replace("needs: 'view.exp', auto: 1, d: [1, 0, 0]", "needs: 'view.exp', d: [1, 'own', 0]");
  /** A team on that script: its lead, and a salesperson with a deal of their own that has expenses. */
  async function team() {
    const L = await lead(WAS);
    const S = await member(L, 'aek', 'เอก', 'sales');
    const d = L.e.addDeal({ client: 'บริษัท ค่าใช้จ่าย จำกัด', resp: 'เอก' });
    await settle(L);
    putAll(L, d);
    return { L, S, d };
  }

  it('it sends พนักงานขาย every expense: this app shows none of them and keeps none', async () => {
    const { S, d } = await team();
    const r = sim.post({ action: 'pull', since: 0, cv: 5, xp: 1, tok: S.e.session!.tok });
    expect(r.rows!.find((x) => x.k === `dexp/${d.id}/e1`)).toMatchObject({ del: false, v: { amt: 35000 } });
    expect((r.me as { caps: object }).caps).toMatchObject({ 'view.exp': 1, 'edit.exp': 'own' });
    await settle(S);
    expect(S.e.sales.deals[d.id]).toBeTruthy();
    expect([S.e.can('view.exp'), S.e.can('edit.exp'), S.e.canExp(d), held(S)]).toEqual([false, false, false, NOTHING]);
    expect(S.e.addExpense(d.id, { c: 'ค่าเดินทาง', amt: 1, d: '2026-10-05' })).toBeNull();
    expect(JSON.stringify(await S.store.get('sales'))).not.toContain('ผู้รับเหมา');
  });

  it('what an earlier version of this app kept there, the copies of the bills too, goes as soon as the page opens', async () => {
    const { L, S, d } = await team();
    await settle(L, S);
    // as that version left it: the records in the browser's store, and the copy of a bill opened there once
    const all = (await L.store.get<SalesState>('sales'))!, mine = (await S.store.get<SalesState>('sales'))!;
    expect(Object.keys(all.exp || {})).toEqual([`${d.id}/e1`]);
    await S.store.set('sales', { ...mine, exp: all.exp, xchk: all.xchk, mcloseOut: all.mcloseOut, log: { ...mine.log, 'exp.h1': all.log['exp.h1'] } });
    await S.store.set('expblob:e1', { name: 'บิล.pdf', mime: 'application/pdf', data: new ArrayBuffer(3), by: '', fid: 'F1' });
    dropExpRows = true; // not through the rows a pull brings
    const T = await reopen(S);
    expect(held(T)).toEqual(NOTHING);
    expect(JSON.stringify(await T.store.get('sales'))).not.toContain('ผู้รับเหมา');
    expect(await T.store.get('expblob:e1')).toBeNull();
  });

  it('the admin hears that this script still sends them, until it is updated: asked again when they sync by hand', async () => {
    noXq = true;
    const { L, S } = await team();
    await settle(L, S);
    expect([L.e.expScriptOld, S.e.expScriptOld]).toEqual([true, false]);
    noXq = false; // the new one deployed
    await settle(L); // the rounds in between do not ask each time
    expect(L.e.expScriptOld).toBe(true);
    L.e.askScript();
    await tick();
    expect(L.e.expScriptOld).toBe(false);
  });

  it('an answer to a question asked before the update that comes after it does not bring the notice back', async () => {
    noXq = true;
    const { L } = await team();
    await settle(L);
    let arrive!: () => void;
    slow = new Promise<void>((r) => (arrive = r));
    L.e.askScript(); // the old script's answer, still on its way
    await tick();
    noXq = false; // the new one deployed, and asked
    vi.setSystemTime(Date.now() + 2000);
    L.e.askScript();
    await tick();
    expect(L.e.expScriptOld).toBe(false);
    arrive();
    for (let i = 0; i < 3; i++) await tick();
    expect(L.e.expScriptOld).toBe(false);
  });

  it('what a salesperson recorded before this app was updated and had not sent still reaches the team through that script', async () => {
    const { L, S, d } = await team();
    await settle(L, S);
    await S.store.set('teamPending:' + URL + '#aek', [{ id: 'q1', t: Date.now(), k: `dexp/${d.id}/e5`, v: exp({ c: 'ค่าแล็บ', by: 'เอก' }), by: 'เอก' }]);
    const T = await reopen(S);
    await settle(T, L);
    expect([T.e.teamPendingN, held(T)]).toEqual([0, NOTHING]);
    expect(expensesOf(L.e.sales, d.id).map((x) => [x.c, x.by])).toContainEqual(['ค่าแล็บ', 'เอก']);
  });

  it('whoever checks quotations sees and records them there too, once the role is saved from this app', async () => {
    const { L, d } = await team();
    const H = await member(L, 'mint', 'มินท์', await headRole(L));
    expect([H.e.can('view.exp'), H.e.canExp(d), held(H)]).toEqual([true, true, ALL(d)]);
    expect(H.e.addExpense(d.id, { c: 'ค่าแล็บ', amt: 900, d: '2026-10-07' })).toBeTruthy();
    await settle(H, L);
    expect(expensesOf(L.e.sales, d.id).map((x) => x.c).sort()).toEqual(['ค่าแล็บ', 'ผู้รับเหมา'].sort());
  });
});

describe('a team script with configurable roles from before job expenses (v4, no view.exp / edit.exp)', () => {
  const BEFORE = CODE.replace(/^\s*\{ id: '(?:view|edit)\.exp'.*\n/gm, '');

  it('the role editor, extras, requests and สิทธิ์ของฉัน leave the two out (that script refuses them); everything else is offered and saves', async () => {
    expect(BEFORE).not.toBe(CODE);
    const L = await lead(BEFORE);
    const S = await member(L, 'aek', 'เอก', 'sales');
    const ids = (e: GccEngine) => e.capsShown().map((c) => c.id);
    const rest = CAPS.map((c) => c.id).filter((k) => k !== 'view.exp' && k !== 'edit.exp'); // the two this script lacks
    // the admin page reads the roles: its ผู้ดูแลระบบ has every capability the script knows
    const dir = await L.e.adminDir();
    expect(ids(L.e)).toEqual(rest);
    expect(L.e.expScriptOld).toBe(false); // it has no job expenses to send
    // a role saved from what the script sent: the two go as 0, which that script accepts
    const sales = dir.roles.find((r) => r.id === 'sales')!;
    const { 'edit.task': _t, ...noTask } = sales.c;
    sent.length = 0;
    await expect(L.e.roleSave({ id: 'sales', n: sales.n, d: sales.d, c: noTask })).resolves.toMatchObject({ id: 'sales' });
    expect(sent.find((b) => b.action === 'role_save')).toMatchObject({ c: { 'view.exp': 0, 'edit.exp': 0 } });
    // a role that checks quotations: that script is not asked for the two that come with it here, so the role saves
    sent.length = 0;
    await expect(headRole(L)).resolves.toBeTruthy();
    expect(sent.find((b) => b.action === 'role_save')).toMatchObject({ c: { 'qt.check': 1, 'view.exp': 0, 'edit.exp': 0 } });
    // one it does not know asked for anyway (an older tab): its refusal says the script needs updating
    await expect(L.e.grantSave('aek', [{ k: 'view.exp', s: 'all' }])).rejects.toThrow(/อัปเดต Code\.gs/);
    // an account's own screens read the roles through me
    expect(S.e.can('view.exp')).toBe(false);
    await S.e.teamRoles();
    expect(ids(S.e)).toEqual(rest);
  });

  it('this script (with them): all of them', async () => {
    const L = await lead();
    await L.e.adminDir();
    expect(L.e.capsShown().map((c) => c.id)).toEqual(CAPS.map((c) => c.id));
  });
});
