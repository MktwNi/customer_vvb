/**
 * คอร์สอบรม in the team (owner, Dec 2569: "ทำต่อทั้งหมดได้เลย", then the QR's documents and the day-of form): runs,
 * registrations, plan steps and check-ins under evrun/ (written with ev.edit, pulled only by accounts with ev.view), and
 * the public self check-in an attendee's phone calls from the day's QR (team-sync/Code.gs ci_*), run in the simulator.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { memoryStore } from './storage';
import { checksOf, makeRun, newSecret, ordersOf, runOf, toEvVal, type RunRec } from './evStore';
import { realKey, realLink, remoteDesk, parsePass, type CiForm } from './evCheckin';
import type { Dataset, RoundRaw } from './types';

const call = (s: GasSim, tok: string, action: string, extra: Record<string, unknown> = {}) => s.post({ action, cv: 5, tok, ...extra });
const login = (s: GasSim, u: string, pw: string) => s.post({ action: 'login', cv: 5, u, pk: s.pk(u, pw), rm: true });
function member(s: GasSim, admin: string, u: string, role: string) {
  expect(call(s, admin, 'user_save', { create: true, u, name: u, role, pk: s.pk(u, 'temp-' + u) })).toMatchObject({ ok: true });
  const t = login(s, u, 'temp-' + u);
  const r = call(s, String(t.tok), 'passwd', { old: s.pk(u, 'temp-' + u), pk: s.pk(u, 'own-' + u) });
  expect(r).toMatchObject({ ok: true });
  return String(r.tok);
}
type Row = { k: string; v: unknown; del?: boolean; by?: string };
const rows = (r: { rows?: unknown }) => (r.rows || []) as Row[];

// 2027-01-15, the run's first day: 08:30 in Bangkok
const DAY1 = '2027-01-15';
const T0 = Date.parse('2027-01-15T01:30:00.000Z');
const at = (hhmm: string, date = DAY1) => vi.setSystemTime(Date.parse(`${date}T${hhmm}:00+07:00`));

const CK = 'test-secret-0123456789abcdef';
const run = (x: Partial<RunRec> = {}): RunRec => ({
  ...makeRun({ id: 'run1', course: 'cfo-basic', start: DAY1, days: 2, time: '09:00–16:00', mode: 'onsite', venue: 'ห้องอบรม ก', seats: 40, normal: 4000, early: 0, earlyDays: 0, no: 7, at: 'x', by: 'หัวหน้า', ck: CK, hours: 12 }),
  status: 'open',
  mats: [
    { id: 'm1', t: 'สไลด์บรรยาย', url: 'https://example.com/s.pdf', kind: 'slide', when: 'ci' },
    { id: 'm2', t: 'แบบประเมิน', url: 'https://example.com/f', kind: 'form', when: 'end' },
  ],
  ...x,
});
// stored as before amounts-only: a document number, withholding tax, and pay states no longer offered (o.b 'invoiced')
const order = (id: string, pay: string, people: Record<string, unknown>[]) => ({ id, payer: 'บริษัท ' + id, juristic: true, gcc: '', amount: 4000 * people.length, doc: '', pay, wht: 'later', src: '', people, consent: { course: true, news: false, sales: false }, at: 'x', by: 'x' });
const P1 = { id: 'p1', name: 'คุณสมหญิง ใจดี', en: '', role: '', table: 4, phone: '0811111111', email: 'somying@example.com' };
const P2 = { id: 'p2', name: 'คุณสมชาย ตั้งใจ', en: '', role: '', table: null, phone: '0822222222' };
const P3 = { id: 'p3', name: 'คุณรอคิว', en: '', role: '', table: null, phone: '0833333333' };

/** The day's key as the script makes it, worked out here independently. */
const keyOf = (ck: string, rid: string, date: string) => createHash('sha256').update(`${ck}|${rid}|${date}`).digest('base64url').slice(0, 12);

function team() {
  const s = createGasSim({ kdfIter: 1000 });
  const admin = s.bootstrapAdmin({ u: 'lead', name: 'หัวหน้า', pw: 'lead-password-1' });
  expect(call(s, admin, 'push', { ops: [
    { k: 'evrun/run1', v: run() },
    { k: 'evrun/run1/o.a', v: order('a', 'paid', [P1]) },
    { k: 'evrun/run1/o.b', v: order('b', 'invoiced', [P2]) },
    { k: 'evrun/run1/o.c', v: order('c', 'wait', [P3]) },
  ] })).toMatchObject({ ok: true, denied: [] });
  return { s, admin };
}
const ci = (s: GasSim, action: string, extra: Record<string, unknown> = {}, day = 1, date = DAY1) => s.post({ action, run: 'run1', day, key: keyOf(CK, 'run1', date), ...extra });
const ok = { ok: true };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
});
afterEach(() => void vi.useRealTimers());

describe('who sees the runs in the team script', () => {
  it('an admin writes them; sales and viewer accounts get each as a deletion (phones and e-mails never leave) and may not write', () => {
    const { s, admin } = team();
    const sales = member(s, admin, 'somchai', 'sales');
    const viewer = member(s, admin, 'pla', 'viewer');
    expect(rows(call(s, admin, 'pull', { since: 0 })).filter((r) => r.k.startsWith('evrun/') && !r.del)).toHaveLength(4);
    for (const tok of [sales, viewer]) {
      const got = rows(call(s, tok, 'pull', { since: 0 })).filter((r) => r.k.startsWith('evrun/'));
      expect(got.every((r) => r.del)).toBe(true);
      expect(JSON.stringify(got)).not.toMatch(/0811111111|somying|test-secret|ห้องอบรม/);
      const w = call(s, tok, 'push', { ops: [{ k: 'evrun/run2', v: run({ id: 'run2' }) }] });
      if (tok === sales) expect(w.denied).toEqual(['evrun/run2']);
      else expect(w).toMatchObject({ ok: false });
    }
  });
  it('ev.view lets an account read them; ev.edit write them', () => {
    const { s, admin } = team();
    const tok = member(s, admin, 'nong', 'viewer');
    expect(call(s, admin, 'grant_save', { u: 'nong', c: [{ k: 'ev.view' }] })).toMatchObject(ok);
    expect(rows(call(s, tok, 'pull', { since: 0 })).find((r) => r.k === 'evrun/run1')?.del).toBeFalsy();
    expect(call(s, tok, 'push', { ops: [{ k: 'evrun/run2', v: run({ id: 'run2' }) }] })).toMatchObject({ ok: false });
    expect(call(s, admin, 'grant_save', { u: 'nong', c: [{ k: 'ev.view' }, { k: 'ev.edit' }] })).toMatchObject(ok);
    expect(call(s, tok, 'push', { ops: [{ k: 'evrun/run2', v: run({ id: 'run2' }) }] })).toMatchObject({ ok: true, denied: [] });
  });
  it('a piece of the run\'s promotion (แผนโปรโมต) needs nothing new of the script: ev.edit writes it, ev.view reads it, others get a deletion', () => {
    const { s, admin } = team();
    const a = { id: 'x1', title: 'Infographic เปิดรับสมัคร', kind: 'Infographic', ch: 'Facebook / IG', d: -45, stage: 'brief', at: 'x', by: 'x' };
    expect(call(s, admin, 'push', { ops: [{ k: 'evrun/run1/a.x1', v: a }] })).toMatchObject({ ok: true, denied: [] });
    expect(toEvVal('run1/a.x1', rows(call(s, admin, 'pull', { since: 0 })).find((r) => r.k === 'evrun/run1/a.x1')?.v)).toMatchObject({ title: a.title, d: -45 });
    const sales = member(s, admin, 'somchai', 'sales');
    expect(rows(call(s, sales, 'pull', { since: 0 })).find((r) => r.k === 'evrun/run1/a.x1')?.del).toBe(true);
    expect(call(s, sales, 'push', { ops: [{ k: 'evrun/run1/a.x2', v: { ...a, id: 'x2' } }] }).denied).toEqual(['evrun/run1/a.x2']);
  });
  it('the certificate\'s signers (ใบประกาศ) live on the run: nothing new of the script, and no one without ev.view sees them', () => {
    const { s, admin } = team();
    const sign = [{ name: 'นายธนกร ใจกว้าง', title: 'กรรมการผู้จัดการ' }, { name: 'ดร.ปิยะ รักษ์โลก', title: 'วิทยากร' }];
    vi.setSystemTime(T0 + 60_000); // a later change of the run
    expect(call(s, admin, 'push', { ops: [{ k: 'evrun/run1', v: run({ sign }) }] })).toMatchObject({ ok: true, denied: [] });
    const last = (tok: string) => rows(call(s, tok, 'pull', { since: 0 })).filter((r) => r.k === 'evrun/run1').at(-1);
    expect((toEvVal('run1', last(admin)?.v) as RunRec).sign).toEqual(sign);
    expect(last(member(s, admin, 'somchai', 'sales'))?.del).toBe(true);
    expect(ci(s, 'ci_open')).toMatchObject({ ok: true });
    expect(JSON.stringify(ci(s, 'ci_open'))).not.toContain('ธนกร'); // the attendee's page is not given them
  });
  it('says it keeps คอร์สอบรม', () => {
    expect(createGasSim({ kdfIter: 1000 }).post({ action: 'hello' })).toMatchObject({ ok: true, ev: 1 });
  });
});

describe('self check-in from the day\'s QR (public: no account)', () => {
  it('the web app makes the same day key as the script, and a link that reads back as a stored run\'s', async () => {
    expect(await realKey(CK, 'run1', DAY1)).toBe(keyOf(CK, 'run1', DAY1));
    expect(await realKey(CK, 'run1', '2027-01-16')).not.toBe(await realKey(CK, 'run1', DAY1));
    const link = await realLink('https://example.org/uat/#go=x', { id: 'run1', ck: CK, start: DAY1 }, 2);
    expect(link).toBe(`https://example.org/uat/#checkin=run1.2.${keyOf(CK, 'run1', '2027-01-16')}`);
    expect(parsePass(link.slice(link.indexOf('#')))).toEqual({ run: 'run1', day: 2, key: keyOf(CK, 'run1', '2027-01-16'), real: true });
  });
  it('opens with the run, the day and whether it takes check-ins now; another key, run or a cancelled run does not', () => {
    const { s, admin } = team();
    expect(ci(s, 'ci_open')).toEqual({ ok: true, run: { name: 'CFO พื้นฐาน รุ่น 7', venue: 'ห้องอบรม ก', date: DAY1, day: 1, two: 1, time: '09:00–16:00', st: 'ok', open: '07:00', close: '17:30', rehearse: 0, part: 0 } });
    expect(s.post({ action: 'ci_open', run: 'run1', day: 1, key: keyOf('another-secret-0123456', 'run1', DAY1) })).toEqual({ ok: false, error: 'bad_pass' });
    expect(s.post({ action: 'ci_open', run: 'run1', day: 1, key: keyOf(CK, 'run1', '2027-01-16') })).toEqual({ ok: false, error: 'bad_pass' }); // day 2's key on day 1
    expect(s.post({ action: 'ci_open', run: 'nope', day: 1, key: keyOf(CK, 'nope', DAY1) })).toEqual({ ok: false, error: 'bad_pass' });
    expect(ci(s, 'ci_open', {}, 3, '2027-01-17')).toEqual({ ok: false, error: 'bad_pass' }); // past the run's last day
    expect(s.post({ action: 'ci_open', run: 'run1', day: 1, key: 'short' })).toEqual({ ok: false, error: 'bad_pass' });
    call(s, admin, 'push', { ops: [{ k: 'evrun/run1', v: run({ status: 'cancel' }) }] });
    expect(ci(s, 'ci_open')).toEqual({ ok: false, error: 'bad_pass' });
  });
  it('only on its day, 07:00 to 17:30 Bangkok; day 2\'s QR is early on day 1; a rehearsal takes any time', () => {
    const { s, admin } = team();
    at('06:59');
    expect(ci(s, 'ci_open').run).toMatchObject({ st: 'early' });
    expect(ci(s, 'ci_check', { c: '0811111111', ok: true })).toMatchObject({ ok: false, error: 'closed' });
    at('17:31');
    expect(ci(s, 'ci_check', { c: '0811111111', ok: true })).toMatchObject({ ok: false, error: 'closed' });
    at('09:00');
    expect(ci(s, 'ci_open', {}, 2, '2027-01-16').run).toMatchObject({ st: 'early', date: '2027-01-16' });
    call(s, admin, 'push', { ops: [{ k: 'evrun/run1', v: run({ rehearse: true }) }] });
    at('20:00', '2027-01-10');
    expect(ci(s, 'ci_open').run).toMatchObject({ st: 'ok', rehearse: 1 });
  });
  it('step 1: found by the phone or e-mail registered (the e-mail masked); not someone else\'s, nor one waiting to be confirmed', () => {
    const { s } = team();
    expect(ci(s, 'ci_find', { c: '0899999999' })).toMatchObject({ ok: false, error: 'not_found' });
    expect(ci(s, 'ci_find', { c: '0833333333' })).toMatchObject({ ok: false, error: 'not_found' }); // waitlist
    expect(ci(s, 'ci_find', { c: '1111' })).toMatchObject({ ok: false, error: 'not_found' });
    expect(ci(s, 'ci_find', { c: '+66 81 111 1111' })).toMatchObject({ ok: true, p: { pre: '', name: 'คุณสมหญิง ใจดี', co: 'บริษัท a', em: 's•••@example.com' } });
    expect(ci(s, 'ci_find', { c: 'SOMYING@example.com' }).p).toMatchObject({ name: 'คุณสมหญิง ใจดี' });
    expect(JSON.stringify(ci(s, 'ci_find', { c: '0811111111' }))).not.toContain('somying@'); // the address itself never goes back
  });
  it('step 2 then 3: needs รับทราบ; writes the check-in once a session, the team sees it; gives the documents', () => {
    const { s, admin } = team();
    expect(ci(s, 'ci_check', { c: '0811111111', pre: 'นางสาว' })).toMatchObject({ ok: false, error: 'need_ok' });
    expect(ci(s, 'ci_check', { c: '0811111111', ok: true, email: 'bad@' })).toMatchObject({ ok: false, error: 'bad_email' });
    const r = ci(s, 'ci_check', { c: '0811111111', pre: 'นางสาว', name: 'สมหญิง ใจดีมาก', email: 'Ying@Example.com', ok: true });
    expect(r).toMatchObject({ ok: true, d: { at: '08:30', part: 0, pre: 'นางสาว', name: 'สมหญิง ใจดีมาก', table: 4, due: 0, em: 'y•••@example.com' } });
    expect((r.d as { mats: unknown; later: unknown }).mats).toEqual([{ t: 'สไลด์บรรยาย', kind: 'slide', url: 'https://example.com/s.pdf' }]);
    expect((r.d as { mats: unknown; later: unknown }).later).toEqual([{ t: 'แบบประเมิน', kind: 'form' }]);
    const got = rows(call(s, admin, 'pull', { since: 0 })).find((x) => x.k === 'evrun/run1/c.1.0.p1')!;
    expect(got.by).toBe('เช็กอินเอง');
    expect(got.v).toEqual({ at: '08:30', by: 'self', name: 'คุณสมหญิง ใจดี', pid: 'p1', ok: true, pre: 'นางสาว', fix: { name: 'สมหญิง ใจดีมาก', email: 'ying@example.com' } });
    expect(toEvVal('run1/c.1.0.p1', got.v)).toMatchObject({ fix: { name: 'สมหญิง ใจดีมาก' } });
    // again the same morning: straight to the documents from step 1, nothing written
    at('10:15');
    expect(ci(s, 'ci_find', { c: '0811111111' })).toMatchObject({ ok: true, d: { again: 1, at: '08:30', name: 'สมหญิง ใจดีมาก' } });
    expect(ci(s, 'ci_check', { c: '0811111111', ok: true })).toMatchObject({ ok: true, d: { again: 1, at: '08:30' } });
    // after the lunch break: the afternoon, its own record
    at('13:05');
    // the page shows the afternoon from the script's Bangkok clock, whatever zone the phone is set to
    expect(ci(s, 'ci_open').run).toMatchObject({ part: 1 });
    expect(ci(s, 'ci_find', { c: '0811111111' })).toMatchObject({ ok: true, p: { name: 'คุณสมหญิง ใจดี' } });
    expect(ci(s, 'ci_check', { c: '0811111111', ok: true })).toMatchObject({ ok: true, d: { part: 1, at: '13:05' } });
    expect(rows(call(s, admin, 'pull', { since: 0 })).filter((x) => x.k.startsWith('evrun/run1/c.')).map((x) => x.k).sort()).toEqual(['evrun/run1/c.1.0.p1', 'evrun/run1/c.1.1.p1']);
    // not paid yet: told to stop at the desk
    expect(ci(s, 'ci_check', { c: '0822222222', ok: true })).toMatchObject({ ok: true, d: { due: 1, table: null, em: '' } });
  });
  it('a walk-in: every field, รับทราบ, then in; the same phone again the same session is that check-in', () => {
    const { s, admin } = team();
    const w = { pre: 'ดร.', name: 'ทดลอง หน้างาน', co: 'บริษัท ทดลอง', phone: '081-234-5678', email: 'walk@example.com', ok: true };
    expect(ci(s, 'ci_walk', { ...w, email: '' })).toMatchObject({ ok: false, error: 'bad_walk' });
    expect(ci(s, 'ci_walk', { ...w, phone: '12' })).toMatchObject({ ok: false, error: 'bad_walk' });
    expect(ci(s, 'ci_walk', { ...w, ok: false })).toMatchObject({ ok: false, error: 'need_ok' });
    expect(ci(s, 'ci_walk', w)).toMatchObject({ ok: true, d: { walk: 1, due: 1, pre: 'ดร.', name: 'ทดลอง หน้างาน', em: 'w•••@example.com' } });
    expect(ci(s, 'ci_walk', { ...w, name: 'อีกคน' })).toMatchObject({ ok: true, d: { again: 1, name: 'ทดลอง หน้างาน' } });
    const ws = rows(call(s, admin, 'pull', { since: 0 })).filter((x) => x.k.startsWith('evrun/run1/c.1.0.w'));
    expect(ws).toHaveLength(1);
    expect(ws[0].v).toMatchObject({ by: 'self', name: 'ทดลอง หน้างาน', walk: { co: 'บริษัท ทดลอง', phone: '0812345678', email: 'walk@example.com' }, ok: true, pre: 'ดร.' });
  });
  it('a run of guesses is stopped: more than 120 requests a minute for one run-day', () => {
    const { s } = team();
    for (let i = 0; i < 120; i++) ci(s, 'ci_find', { c: '08' + String(i).padStart(8, '0') });
    expect(ci(s, 'ci_find', { c: '0811111111' })).toEqual({ ok: false, error: 'busy' });
    vi.setSystemTime(T0 + 61000);
    expect(ci(s, 'ci_find', { c: '0811111111' })).toMatchObject({ ok: true });
  });
  it('the attendee\'s page, through its desk: the same steps end to end', async () => {
    const { s } = team();
    const pass = { run: 'run1', day: 1, key: keyOf(CK, 'run1', DAY1), real: true };
    const d = remoteDesk(pass, 'https://script.google.com/macros/s/x/exec', async (_u, body) => s.post(body));
    expect(d.first).toBeNull();
    expect(await d.open()).toEqual({ ok: true, v: { name: 'CFO พื้นฐาน รุ่น 7', venue: 'ห้องอบรม ก', date: DAY1, day: 1, two: true, time: '09:00–16:00', st: 'ok', part: 0 } });
    expect(await d.find('0899999999')).toEqual({ ok: false, error: 'not_found' });
    expect(await d.find('0811111111')).toEqual({ ok: true, v: { who: { pre: '', name: 'สมหญิง ใจดี', co: 'บริษัท a', em: 's•••@example.com' } } });
    const f: CiForm = { pre: 'นางสาว', name: 'สมหญิง ใจดี', email: '', ok: true };
    expect(await d.check('0811111111', { ...f, ok: false })).toEqual({ ok: false, error: 'need_ok' });
    const done = await d.check('0811111111', f);
    expect(done).toEqual({ ok: true, v: { at: '08:30', part: 0, pre: 'นางสาว', name: 'สมหญิง ใจดี', table: 4, due: false, em: 's•••@example.com', mats: [{ t: 'สไลด์บรรยาย', kind: 'slide', url: 'https://example.com/s.pdf' }], later: [{ t: 'แบบประเมิน', kind: 'form' }] } });
    const again = await d.find('0811111111');
    expect(again.ok && 'done' in again.v && again.v.done.again).toBe(true);
    expect(await d.walk({ pre: 'นาย', name: 'ก ข', email: 'k@example.com', ok: true, phone: '0855555555', co: '' })).toMatchObject({ ok: true, v: { walk: true, due: true } });
    // no team address, or no answer: offline, never a crash
    expect(await remoteDesk(pass, '', async () => ({})).open()).toEqual({ ok: false, error: 'offline' });
    expect(await remoteDesk(pass, 'https://x', async () => { throw new Error('down'); }).find('0811111111')).toEqual({ ok: false, error: 'offline' });
  });
});

describe('from one browser to another', () => {
  const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
  const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
  let sim: GasSim;
  let A: GccEngine, B: GccEngine;
  beforeAll(async () => {
    const g = json('gcc.json'), c = json('gcc-certs.json');
    const base: Dataset = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' };
    const R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
    sim = createGasSim({ teamKey: 'test-key-123' });
    const mk = () => {
      const e = new GccEngine();
      e.base = structuredClone(base);
      e.R = R;
      e.ref = '2026-12-03';
      e.rebuild();
      e.loading = false;
      e.transport = async (_u, body) => sim.post(body);
      e.fileTransport = async (_u, body) => sim.post(body);
      e.store = memoryStore();
      return e;
    };
    A = mk();
    B = mk();
    expect(await A.teamConnect('https://script.google.com/macros/s/s/exec', 'test-key-123')).toBe(true);
    expect(await B.teamConnect('https://script.google.com/macros/s/s/exec', 'test-key-123')).toBe(true);
  });
  afterAll(() => {
    A.dispose();
    B.dispose();
  });
  it('a run made on one browser, its registration and documents, reach the other; check-ins come back to both', async () => {
    vi.useRealTimers();
    const r = A.addRun({ course: 'cfo-basic', start: '2027-02-10', days: 2, time: '09:00–16:00', mode: 'onsite', venue: 'ห้องอบรม GCC', seats: 40, normal: 4000, early: 3600, earlyDays: 21, hours: 12 });
    expect(r).toMatchObject({ name: 'CFO พื้นฐาน รุ่น 1', no: 1, status: 'draft', end: '2027-02-11', price: { normal: 4000, early: 3600, earlyEnd: '2027-01-20' } });
    expect(r!.ck).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(r!.id).toMatch(/^[a-z0-9]{10}$/);
    expect(A.addRun({ course: 'cfo-basic', start: '2027-02-10', days: 1, time: '', mode: 'onsite', venue: '  ', seats: 0, normal: 0, early: 0, earlyDays: 0, hours: 6 })).toBeNull();
    expect(A.updateRun(r!.id, { status: 'open', mats: [{ id: 'm1', t: 'สไลด์', url: 'https://example.com/s.pdf', kind: 'slide', when: 'ci' }] })).toBe(true);
    expect(A.updateRun(r!.id, { mats: [{ id: 'm2', t: 'ลิงก์ไม่ปลอดภัย', url: 'http://example.com', kind: 'link', when: 'ci' }] })).toBe(false); // https only
    expect(A.updateRun(r!.id, { end: '2027-02-01' })).toBe(false); // before the start
    const o = A.saveOrder(r!.id, { payer: 'บริษัท ก จำกัด', juristic: true, gcc: '', amount: 4000, pay: 'paid', src: 'ฝ่ายขาย', consent: { course: true, news: false, sales: false },
      people: [{ name: 'คุณก ข', en: '', role: '', table: 2, phone: '081-111-1111', email: 'K@Example.com' }] });
    expect(o!.people[0]).toMatchObject({ name: 'คุณก ข', phone: '0811111111', email: 'k@example.com' });
    expect(o!.people[0].id).toMatch(/^[a-z0-9]{10}$/);
    await A.teamSync();
    await B.teamSync();
    expect(B.evRuns().map((x) => [x.name, x.status, x.mats?.length, x.ck === r!.ck])).toEqual([['CFO พื้นฐาน รุ่น 1', 'open', 1, true]]);
    const os = ordersOf(B.ev, r!.id);
    expect(runOf(B.evRuns()[0], os)).toMatchObject({ reg: 1, paid: 1, revenue: 4000 });
    // the attendee scans the run's day-1 QR on the day; the team sees it on its next sync
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.parse('2027-02-10T08:40:00+07:00'));
    const link = await realLink('https://example.org/', B.evRuns()[0], 1);
    const d = remoteDesk(parsePass(link.slice(link.indexOf('#')))!, 'https://script.google.com/macros/s/s/exec', async (_u, body) => sim.post(body));
    expect(await d.check('0811111111', { pre: 'นาย', name: 'ก ข', email: '', ok: true })).toMatchObject({ ok: true, v: { at: '08:40', table: 2 } });
    vi.useRealTimers();
    await A.teamSync();
    expect(checksOf(A.ev, r!.id, 1).map((x) => [x.name, x.by, x.part, x.pre])).toEqual([['คุณก ข', 'self', 0, 'นาย']]);
    // the team checks in someone by hand on B: A sees it; twice is refused; taken back, gone on both
    expect(B.staffCheckIn(r!.id, 1, 1, o!.people[0].id!, 'คุณก ข', '13:10')).toBe(true);
    expect(B.staffCheckIn(r!.id, 1, 1, o!.people[0].id!, 'คุณก ข', '13:12')).toBe(false);
    await B.teamSync();
    await A.teamSync();
    expect(checksOf(A.ev, r!.id, 1).map((x) => [x.by, x.part])).toEqual([['staff', 1], ['self', 0]]);
    A.undoCheckIn(checksOf(A.ev, r!.id, 1)[0].key);
    await A.teamSync();
    await B.teamSync();
    expect(checksOf(B.ev, r!.id, 1)).toHaveLength(1);
    // a step of the plan moved on; then the run deleted with everything under it
    expect(B.setRunStep(r!.id, '1.1', 1)).toBe(true);
    await B.teamSync();
    await A.teamSync();
    expect(A.ev[`${r!.id}/t.1.1`]).toMatchObject({ pr: 1 });
    A.deleteRun(r!.id);
    await A.teamSync();
    await B.teamSync();
    expect(Object.keys(B.ev)).toEqual([]);
  });
  it('certificates made outside and attached on one browser go to the team\'s Drive and open on the other; a new file trashes the old', async () => {
    vi.useRealTimers();
    const r = A.addRun({ course: 'cfo-basic', start: '2026-11-10', days: 1, time: '09:00–16:00', mode: 'onsite', venue: 'ห้อง ก', seats: 40, normal: 4000, early: 0, earlyDays: 0, hours: 6 })!;
    const pdf = new Blob(['%PDF-1.4 two pages'], { type: 'application/pdf' });
    const cf = await A.attachCertFile(r.id, Object.assign(pdf, { name: 'ใบประกาศ รุ่น 1.pdf' }), { pages: 2, map: { p1: 2, p2: 1 }, how: 'name' });
    expect(cf).toMatchObject({ name: 'ใบประกาศ รุ่น 1.pdf', pages: 2, map: { p1: 2, p2: 1 }, how: 'name', size: pdf.size });
    expect(cf.id).not.toBe('');
    await A.teamSync();
    await B.teamSync();
    expect((B.ev[r.id] as RunRec).cf).toMatchObject({ id: cf.id, map: { p1: 2, p2: 1 } });
    expect(await (await B.certFileBlob(r.id)).text()).toBe('%PDF-1.4 two pages'); // downloaded from the Drive
    const next = await A.attachCertFile(r.id, Object.assign(new Blob(['%PDF-1.4 new']), { name: 'ใหม่.pdf' }), { pages: 1, map: { p1: 1 }, how: 'order' });
    expect(next.id).not.toBe(cf.id);
    await new Promise((ok) => setTimeout(ok, 10));
    const drive = (id: string) => sim.drive.list().find((x) => x.id === id);
    expect(drive(cf.id)?.trashed).toBe(true);
    expect(drive(next.id)?.trashed).toBe(false);
    expect(A.removeCertFile(r.id)).toBe(true);
    await new Promise((ok) => setTimeout(ok, 10));
    expect(drive(next.id)?.trashed).toBe(true);
    expect((A.ev[r.id] as RunRec).cf).toBeUndefined();
    await expect(A.certFileBlob(r.id)).rejects.toThrow('รุ่นนี้ยังไม่ได้แนบไฟล์ใบประกาศ');
    A.deleteRun(r.id);
    await A.teamSync();
    await B.teamSync();
  });
});

it('a registration stored before amounts-only reads as not paid yet; its document number and withholding tax are dropped', () => {
  const v = toEvVal('run1/o.b', order('b', 'invoiced', [P2]));
  expect(v).toMatchObject({ id: 'b', pay: 'reg', amount: 4000 });
  expect(v).not.toHaveProperty('doc');
  expect(v).not.toHaveProperty('wht');
  expect(toEvVal('run1/o.b', order('b', 'late', [P2]))).toMatchObject({ pay: 'reg' });
  expect(toEvVal('run1/o.b', order('b', 'paid', [P2]))).toMatchObject({ pay: 'paid' });
  expect(toEvVal('run1/o.b', order('b', 'wait', [P2]))).toMatchObject({ pay: 'wait' });
});

it('a new secret each run', () => {
  expect(newSecret()).not.toBe(newSecret());
});
