/**
 * The daily run (lib/tgoDaily.ts) against the real team script in the simulator (team-sync/Code.gs): an account with nobody at the
 * screen signs in, saves the newest TGO file and signs out. Every company, number and address is made up.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { DAILY_USER } from './constants';
import { GccEngine } from './engine';
import { CO_PHONE } from './privateData';
import { json } from './registryXlsx.engine.helpers';
import { memoryStore } from './storage';
import type { Role } from './teamSync';
import { dailyRun, siteRegistry, type DailyOpts } from './tgoDaily';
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
vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({}) })); // (the registry's detail files: none)
const ONE = 'บริษัท ตัวอย่างหนึ่ง จำกัด', TWO = 'บริษัท ทดสอบสอง จำกัด', NEW = 'บริษัท ยังไม่มีในระบบ จำกัด';
/** The registry as the site has it (no phone in it), and as it was before its phones moved to the team's data. */
let base: Dataset, full: Dataset, sim: GasSim;
/** What the daily run asked the team's script for. */
let asked: { action: string; ops?: { k: string; by: string }[] }[] = [];
/** Actions the script does not answer, how many times each. */
let down: Record<string, number> = {};
const tabs: GccEngine[] = [];

beforeAll(() => {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const co = (phone: string) => (id: number, name: string) => g.rows[0].map((x: unknown, i: number) => (i === 0 ? id : i === 1 ? name : i === CO_PHONE && id === 2 ? phone : typeof x === 'number' ? 0 : ''));
  const ds = (row: (id: number, name: string) => unknown[]): Dataset => ({ asOf: g.asOf, dicts: g.dicts, rows: [row(1, ONE), row(2, TWO)], cdicts: c.dicts, certs: [], source: 'file' });
  base = ds(co(''));
  full = ds(co('0-2000-3333'));
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  tabs.splice(0).forEach((e) => e.dispose());
  LS.clear();
});

const src = (v: string, s = 'เว็บบริษัท') => ({ v, src: s });
const row = (org: string, id: string, c: Partial<FileContact> | null = null): FileRow => ({
  rowNo: +id, ct: c && { phones: [], emails: [], web: '', line: '', fb: '', ...c },
  it: { id, cert: 'TGO CFO FY27-' + id, org, act: '', branch: '', prov: '', apBE: '', exBE: '', ap: '2026-12-23', ex: '2027-12-22', fy: 'FY27', addr: 'ที่อยู่ตัวอย่าง' },
});
/** Yesterday's file, which the lead saved by hand; today's has it all, two new certificates and a new organisation's. */
const OLD = { pulled: '2026-12-24', skipped: 0, rows: Array.from({ length: 20 }, (_, i) => row(ONE, String(9000 + i))) };
const FILE = {
  pulled: '2026-12-25', skipped: 0,
  rows: [...OLD.rows, row(ONE, '9100', { phones: [src('02-000-1234')], emails: [src('info@example.com')], line: '@example' }), row(TWO, '9101', { phones: [src('02-000-4444')] }), row(NEW, '9102', { phones: [src('02-000-7777')] })],
};

/** One browser: its own local store, talking to the simulated script. */
function mk(browser: string, ds = base): GccEngine {
  const e = new GccEngine();
  e.homeTeam = '';
  e.base = structuredClone(ds);
  e.R = [];
  e.store = memoryStore();
  e.rebuild();
  e.loading = false;
  e.transport = async (_u, body) => sim.post(body) as Record<string, unknown>;
  tabs.push(e);
  cur = browser;
  return e;
}
/** The lead's browser: the team set up, the registry's phones moved to it, and yesterday's file in. */
let lead: GccEngine;
async function team(o: { phones?: boolean; old?: boolean } = {}) {
  sim = createGasSim({ teamKey: '', kdfIter: 1000 });
  sim.setup();
  lead = mk('lead', full);
  expect(await lead.teamOpen(URL)).toBe('setup');
  await lead.teamClaim(sim.ownerCode()!, 'lead', 'หมิว', 'lead-pass-123');
  if (o.phones !== false) expect((await lead.importPriv()).ok).toBeTruthy();
  if (o.old !== false) expect((await lead.applyTgoFile(OLD)).ok).toBe(true);
  await lead.teamSyncNow();
}
/** An account of the team; with `pw`, its own password is set. */
async function account(u: string, role: Role, pw?: string) {
  cur = 'lead';
  const { temp } = await lead.adminCreate({ u, name: u === DAILY_USER ? 'ไฟล์ อบก.' : u, role });
  if (pw) {
    const e = mk('set ' + u);
    await e.teamOpen(URL);
    await e.teamLogin(u, temp, false);
    await e.teamChangePassword('', pw);
    await e.teamLogout();
  }
  return temp;
}
/** The daily run, on a machine of its own. */
function run(o: Partial<DailyOpts> = {}) {
  asked = [];
  LS.delete('robot');
  cur = 'robot';
  return dailyRun({
    base: structuredClone(base), url: URL, user: DAILY_USER, pass: 'robot-pass-123', file: FILE, pause: 1, ...o,
    transport: async (_u, body) => {
      const action = String(body.action);
      if (down[action]) {
        down[action]--;
        throw new Error('offline');
      }
      asked.push(structuredClone(body) as (typeof asked)[number]);
      return sim.post(body) as Record<string, unknown>;
    },
  });
}
const wrote = () => asked.flatMap((b) => b.ops ?? []);
/** The lead's browser, with what the team has now. */
async function look() {
  cur = 'lead';
  await lead.teamSyncNow();
  return lead;
}

describe('the daily run', () => {
  beforeEach(async () => {
    down = {};
    await team();
    await account(DAILY_USER, 'sales', 'robot-pass-123');
  });

  it('saves the file in its account\'s name, writes nothing else, and signs out', async () => {
    expect(await run()).toEqual({
      ok: true, saved: true, msg: 'บันทึกแล้ว ใบรับรองใหม่เข้าระบบ 2 ใบ · รอตรวจ 1 ใบ · เพิ่มข้อมูลติดต่อ 2 บริษัท',
      file: { pulled: '2026-12-25', rows: 23, skipped: 0 },
      plan: { known: 20, accept: { n: 2, names: [ONE, TWO] }, wait: { n: 1, names: [NEW] }, contacts: { n: 2, phone: 2, email: 1, web: 0, line: 1, fb: 0 }, doubt: { n: 0, names: [] } },
    });
    expect(wrote().map((o) => o.k).sort()).toEqual(['contact/1', 'contact/2', 'tgo/9100', 'tgo/9101', 'tgo/9102', 'tgo/_file']);
    expect(asked.at(-1)!.action).toBe('logout');
    const L = await look();
    expect((L.certsBy.get(2) || []).map((x) => x.cert)).toEqual(['TGO CFO FY27-9101']);
    expect(L.tgoRows('p').map((x) => x.rec.org)).toEqual([NEW]);
    expect(L.contacts[1]).toMatchObject({ phone: '02-000-1234', email: 'info@example.com', line: '@example' });
    expect(L.B.byId.get(2)!.phone).toBe('0-2000-3333 | 02-000-4444'); // after the registry's own, which only the team's data has
    expect(L.tgoFile).toMatchObject({ d: '2026-12-25', by: 'ไฟล์ อบก.', a: 2, p: 1, c: 2 });
  });

  it('a dry run says what the file would bring and writes nothing', async () => {
    const r = await run({ dry: true });
    expect(r).toMatchObject({ ok: true, saved: false, msg: 'ลองดูอย่างเดียว ยังไม่ได้บันทึก: ใบรับรองใหม่เข้าระบบ 2 ใบ · รอตรวจ 1 ใบ · เพิ่มข้อมูลติดต่อ 2 บริษัท', plan: { accept: { n: 2 }, wait: { n: 1 } } });
    expect(wrote()).toEqual([]);
    expect(asked.at(-1)!.action).toBe('logout');
  });

  it('a file saved already is left alone; a newer one with nothing new leaves its date', async () => {
    await run();
    expect(await run()).toMatchObject({ ok: true, saved: false, msg: 'ไฟล์วันที่ 25 ธ.ค. 2569 เข้าระบบแล้ว ไม่มีอะไรใหม่' });
    expect(wrote()).toEqual([]);
    expect(await run({ file: { ...FILE, pulled: '2026-12-26' } })).toMatchObject({ ok: true, saved: true, msg: 'ไม่มีอะไรใหม่ในไฟล์นี้ ข้อมูลในระบบครบแล้ว' });
    expect(wrote().map((o) => o.k)).toEqual(['tgo/_file']);
    // an older file (the wrong one picked) does not take the date back
    expect(await run()).toMatchObject({ ok: true, saved: false, msg: 'ไฟล์วันที่ 25 ธ.ค. 2569 เก่ากว่าไฟล์ล่าสุดในระบบ (26 ธ.ค. 2569) จึงไม่ได้บันทึก' });
    expect((await look()).tgoFile!.d).toBe('2026-12-26');
  });

  it('stops at a file that does not say its day, or says one still to come', async () => {
    expect(await run({ file: { ...FILE, pulled: '' } })).toMatchObject({ ok: false, saved: false, msg: 'ไม่พบวันที่ดึงข้อมูลในไฟล์นี้ จึงยังไม่ได้บันทึก ให้เปิดไฟล์นี้ดูในหน้าอัปเดตข้อมูลก่อน' });
    expect(await run({ file: { ...FILE, pulled: '2999-01-30' } })).toMatchObject({ ok: false, saved: false, msg: 'วันที่ดึงข้อมูลในไฟล์นี้ (30 ม.ค. 3542) ยังมาไม่ถึง จึงยังไม่ได้บันทึก ให้เปิดไฟล์นี้ดูในหน้าอัปเดตข้อมูลก่อน' });
    expect(wrote()).toEqual([]);
  });

  it('a last file dated a day still to come does not keep today\'s out', async () => {
    const L = await look();
    (L as unknown as { op(k: string, v: unknown): void }).op('tgo/_file', { ...L.tgoFile, d: '2999-01-30' });
    await L.teamSyncNow();
    expect(await run()).toMatchObject({ ok: true, saved: true });
    expect((await look()).tgoFile!.d).toBe('2026-12-25');
  });

  it('the same file again brings what a person has let in since', async () => {
    await run();
    const L = await look();
    expect(L.approveTgo([L.tgoRows('p')[0].rid])).toBe(1);
    await L.teamSyncNow();
    expect(await run()).toMatchObject({ ok: true, saved: true, msg: 'บันทึกแล้ว เพิ่มข้อมูลติดต่อ 1 บริษัท' });
  });

  it('says what to do when its account cannot sign in or save, and saves nothing', async () => {
    expect(await run({ pass: 'not-the-one' })).toMatchObject({ ok: false, saved: false, msg: expect.stringMatching(/^เข้าสู่ระบบด้วยบัญชี tgo-file ไม่ได้: ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง/) });
    const temp = await account('new', 'sales');
    expect(await run({ user: 'new', pass: temp })).toMatchObject({
      ok: false, saved: false, msg: 'บัญชี new ยังใช้รหัสผ่านชั่วคราว ให้เข้าเว็บด้วยบัญชีนี้หนึ่งครั้งเพื่อตั้งรหัสใหม่ แล้วใส่รหัสใหม่ในค่าที่ตั้งไว้',
    });
    await account('look', 'viewer', 'viewer-pass-123');
    expect(await run({ user: 'look', pass: 'viewer-pass-123' })).toMatchObject({
      ok: false, saved: false, msg: 'บัญชี look ยังแก้ข้อมูลลูกค้าไม่ได้ ให้ผู้ดูแลเปิดสิทธิ์ "ลูกค้าและผู้ติดต่อ" ให้บัญชีนี้ในหน้าผู้ใช้และสิทธิ์',
    });
    expect(wrote()).toEqual([]);
    expect(asked.at(-1)!.action).toBe('logout');
  });

  it('its account is not offered as a person in charge, as a teammate\'s is', async () => {
    await account('new', 'sales');
    expect((await look()).crm.team).toEqual(expect.arrayContaining(['หมิว', 'new']));
    expect(lead.crm.team).not.toContain('ไฟล์ อบก.');
  });

  it('stops for a person when too many of the certificates are new, or the file has none', async () => {
    const many = { ...FILE, rows: FILE.rows.map((r) => ({ ...r, it: { ...r.it, id: '', cert: r.it.cert.replace('CFO', 'CFO-2') } })) };
    expect(await run({ file: many })).toMatchObject({
      ok: false, saved: false, msg: 'ใบรับรองใหม่ 23 ใบจาก 23 ใบในไฟล์ มากผิดปกติ จึงยังไม่ได้บันทึก ให้เปิดไฟล์นี้ดูในหน้าอัปเดตข้อมูลก่อน', plan: { known: 0 },
    });
    expect(await run({ file: { pulled: '', skipped: 3, rows: [] } })).toMatchObject({ ok: false, saved: false, msg: 'ไม่พบใบรับรองในไฟล์นี้' });
    expect(wrote()).toEqual([]);
  });

  it('sends again what did not go through, and says what is left when it cannot', async () => {
    down = { push: 1 };
    expect(await run()).toMatchObject({ ok: true, saved: true });
    expect((await look()).tgoFile!.d).toBe('2026-12-25');
    down = { push: 99 };
    const r = await run({ file: { ...FILE, pulled: '2026-12-26', rows: [...FILE.rows, row(TWO, '9103')] } });
    expect(r).toMatchObject({ ok: false, saved: false, msg: 'ส่งเข้าข้อมูลของทีมไม่ครบ เหลือ 2 รายการ รอบถัดไปจะใส่ส่วนที่เหลือให้เอง' });
    down = {};
    expect(await run({ file: { ...FILE, pulled: '2026-12-26', rows: [...FILE.rows, row(TWO, '9103')] } })).toMatchObject({ ok: true, saved: true, msg: 'บันทึกแล้ว ใบรับรองใหม่เข้าระบบ 1 ใบ' });
  });

  it('reads the team\'s data again when the first try fails, and stops when it never comes', async () => {
    down = { pull: 1 };
    expect(await run({ dry: true })).toMatchObject({ ok: true, plan: { known: 20 } });
    down = { pull: 99 };
    expect(await run()).toMatchObject({ ok: false, saved: false, msg: expect.stringMatching(/^อ่านข้อมูลของทีมไม่ได้: ./) });
    down = { hello: 99 };
    expect(await run()).toMatchObject({ ok: false, saved: false, msg: expect.stringMatching(/^เชื่อมต่อข้อมูลของทีมไม่ได้: ./) });
    expect(wrote()).toEqual([]);
  });
});

it('the daily run stops when the registry\'s phones are not in the team\'s data: a contact saved without them would hide them', async () => {
  down = {};
  await team({ phones: false });
  await account(DAILY_USER, 'sales', 'robot-pass-123');
  expect(await run()).toMatchObject({ ok: false, saved: false, msg: 'ข้อมูลของทีมยังไม่มีเบอร์โทรของทะเบียน จึงยังไม่ได้บันทึก ให้ผู้ดูแลดูการ์ด "เบอร์โทรและอีเมลของทะเบียน" ในหน้าอัปเดตข้อมูลก่อน' });
  expect(wrote()).toEqual([]);
});

describe('the registry as the site has it', () => {
  const answer = (files: Record<string, unknown>) => async (url: string) => {
    const f = url.split('/').at(-1)!;
    return { ok: f in files, status: f in files ? 200 : 404, json: async () => files[f] } as Response;
  };
  it('is its two files, as the app loads them', async () => {
    const r = await siteRegistry('https://example.com/data/', answer({ 'gcc.json': { asOf: base.asOf, dicts: base.dicts, rows: base.rows }, 'gcc-certs.json': { dicts: base.cdicts, rows: [] } }));
    expect(r).toEqual({ asOf: base.asOf, dicts: base.dicts, rows: base.rows, cdicts: base.cdicts, certs: [], source: 'file' });
  });
  it('is not a file that is missing or holds no companies: nothing is saved on such a one', async () => {
    const c = { dicts: base.cdicts, rows: [] };
    await expect(siteRegistry('https://example.com/data/', answer({ 'gcc-certs.json': c }))).rejects.toThrow('อ่านทะเบียนของเว็บไม่ได้ (gcc.json 404)');
    for (const g of [{}, { rows: [] }, { error: 'x' }, null]) await expect(siteRegistry('https://example.com/data/', answer({ 'gcc.json': g, 'gcc-certs.json': c }))).rejects.toThrow('อ่านทะเบียนของเว็บไม่ได้ (gcc.json ไม่มีรายชื่อบริษัท)');
    await expect(siteRegistry('https://example.com/data/', answer({ 'gcc.json': { asOf: '', dicts: base.dicts, rows: base.rows }, 'gcc-certs.json': {} }))).rejects.toThrow('อ่านทะเบียนของเว็บไม่ได้ (gcc-certs.json ไม่มีรายการใบรับรอง)');
  });
  it('says so when the site does not answer', async () => {
    const dead = (e: Error) => () => Promise.reject(e);
    await expect(siteRegistry('https://example.com/data/', dead(new DOMException('x', 'TimeoutError')))).rejects.toThrow('อ่านทะเบียนของเว็บไม่ได้ (gcc.json ไม่ตอบกลับใน 60 วินาที)');
    await expect(siteRegistry('https://example.com/data/', dead(new TypeError('fetch failed')))).rejects.toThrow('อ่านทะเบียนของเว็บไม่ได้ (gcc.json เชื่อมต่อไม่ได้)');
  });
});
