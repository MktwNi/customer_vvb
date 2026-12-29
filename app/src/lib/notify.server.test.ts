/**
 * E-mail notifications and the quotation check in the team script (team-sync/Code.gs), run through the
 * simulator: setupNotify, the account's e-mail settings (notify_me / notify_verify / notify_test /
 * notify_status, user_save em), qt_check, the time-driven notifyTick (quotations, results, requests,
 * the weekday digest, reminders) and the Code.gs port of sales.ts payDue / lineView, compared with the
 * web app's own functions on random data. Addresses are example.com; every secret is generated here.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasMail, type GasSim } from '../../../team-sync/sim.mjs';
import { applyRow, noEffects, type SharedState, type SyncRow } from './teamSync';
import { DEFAULT_STAGES, emptySales, lineView, payDue, planLines, type Deal } from './sales';
import { parseNotifyStatus } from './notify';
import type { Crm } from './types';

type Caps = Record<string, 1 | 'own'>;

// Monday 12 Oct 2026, 06:00 in Bangkok (a weekday before anyone's digest time)
const T0 = Date.parse('2026-10-11T23:00:00.000Z');
const MIN = 60000, H = 60 * MIN, DAY = 24 * H;
const at = (ms: number) => vi.setSystemTime(T0 + ms);
const iso = (ms = 0) => new Date(T0 + ms).toISOString();
const SITE = 'https://gcc.example.com/app/';

// ------------------------------------------------------------------ helpers

const seen: { s: GasSim; replies: string[] }[] = [];
function mk(opts: Parameters<typeof createGasSim>[0] = {}): GasSim {
  const s = createGasSim({ kdfIter: 1000, ...opts });
  const rec = { s, replies: [] as string[] };
  seen.push(rec);
  const post = s.post;
  s.post = (body) => {
    const r = post(body);
    rec.replies.push(JSON.stringify(r));
    return r;
  };
  return s;
}
const call = (s: GasSim, tok: string, action: string, extra: Record<string, unknown> = {}) => s.post({ action, cv: 5, tok, ...extra });
const login = (s: GasSim, u: string, pw: string) => s.post({ action: 'login', cv: 5, u, pk: s.pk(u, pw), rm: true });
function member(s: GasSim, admin: string, u: string, name: string, role: string) {
  expect(call(s, admin, 'user_save', { create: true, u, name, role, pk: s.pk(u, 'temp-' + u) })).toMatchObject({ ok: true });
  const t = login(s, u, 'temp-' + u);
  const r = call(s, String(t.tok), 'passwd', { old: s.pk(u, 'temp-' + u), pk: s.pk(u, 'own-' + u) });
  expect(r).toMatchObject({ ok: true });
  return String(r.tok);
}
const VIEW = ['view.sales', 'view.plan', 'view.money', 'view.cash', 'docs.open'];
const ones = (l: string[]): Caps => Object.fromEntries(l.map((c) => [c, 1]));
const HEAD: Caps = ones([...VIEW, 'edit.cust', 'edit.deal', 'edit.task', 'edit.pay', 'docs.up', 'edit.ctag', 'edit.jqt', 'notify.mail', 'view.comm', 'edit.share', 'del.rec', 'del.log', 'qt.check']);
const ACCT: Caps = ones([...VIEW, 'view.comm', 'edit.pay', 'docs.up', 'qt.check', 'pay.check', 'notify.mail', 'set.units']);
const lastMailTo = (s: GasSim, to: string) => [...s.mail.sent].reverse().find((m) => m.to === to);
const codeOf = (m: GasMail | undefined) => (/รหัสยืนยันอีเมล: (\d{6})/.exec(String(m?.subject)) || [])[1];
/** Give account `tok` the address `em` and verify it with the code mailed there. */
function verify(s: GasSim, tok: string, em: string) {
  expect(call(s, tok, 'notify_me', { em })).toMatchObject({ ok: true, sent: 1 });
  const code = codeOf(lastMailTo(s, em));
  expect(code).toMatch(/^\d{6}$/);
  expect(call(s, tok, 'notify_verify', { code })).toMatchObject({ ok: true, me: { notify: { em, ok: 1 } } });
}
/**
 * The mockups' team: หัวหน้า (admin), มินท์ (หัวหน้าฝ่ายขาย, checks quotations), เอก (sales), ฝน
 * (บัญชี/การเงิน, checks quotations), ปลา (viewer); every address verified. The team settings point
 * the links at SITE. Returns the tokens. `now`: a push mails its quotations itself (the default of the
 * script); off here (NOTIFY_NOW '0'), so the notifyTick tests below see the timer alone, the safety net.
 */
function crew(o: { verified?: boolean; now?: boolean } = {}) {
  at(0);
  const s = mk();
  if (!o.now) s.props.NOTIFY_NOW = '0';
  const lead = s.bootstrapAdmin({ u: 'lead', name: 'หัวหน้า', pw: 'lead-password-1' });
  const head = String(call(s, lead, 'role_save', { n: 'หัวหน้าฝ่ายขาย', c: HEAD }).id);
  const acct = String(call(s, lead, 'role_save', { n: 'บัญชี/การเงิน', c: ACCT }).id);
  const t = {
    s,
    lead,
    mint: member(s, lead, 'mint', 'มินท์', head),
    ek: member(s, lead, 'eak', 'เอก', 'sales'), // usernames are 3+ characters; the address is ek@example.com
    fon: member(s, lead, 'fon', 'ฝน', acct),
    pla: member(s, lead, 'pla', 'ปลา', 'viewer'),
  };
  if (o.verified !== false) for (const u of ['lead', 'mint', 'ek', 'fon', 'pla'] as const) verify(s, t[u], u + '@example.com');
  expect(call(s, lead, 'push', { ops: [{ k: 'scfg/notify.cfg', v: { site: SITE + 'index.html', sender: 'GCC Sales Tracker' } }] })).toMatchObject({ ok: true, n: 1 });
  s.mail.sent.length = 0;
  s.mail.calls.length = 0;
  return t;
}
type Crew = ReturnType<typeof crew>;
const push = (s: GasSim, tok: string, ops: unknown[]) => {
  const r = call(s, tok, 'push', { ops });
  expect(r).toMatchObject({ ok: true, denied: [] });
  return r;
};
const tick = (s: GasSim) => s.run<Record<string, unknown>>('notifyTick');
const now = () => new Date().toISOString();
const deal = (id: string, o: Record<string, unknown> = {}) => ({ k: 'deal/' + id, v: { client: 'บริษัท ดูราฟลอร์ จำกัด', resp: 'เอก', jobStatus: 'open', year: '2569', at: now(), by: 'เอก', ...o } });
const QT = { kind: 'quotation', target: 'forecast', amount: 101650, detected: 101650, basis: 'total', docNo: 'QT-2569-021', docDate: '2026-10-12', name: 'QT-2569-021.pdf', mime: 'application/pdf', size: 37702, fileId: '1abcFILE', stage: 'QUOTATION', by: 'เอก' };
const qt = (dealId: string, docId: string, o: Record<string, unknown> = {}) => ({ k: `ddoc/${dealId}/${docId}`, v: { ...QT, at: now(), cAt: now(), ...o } });
const fp = (o: Record<string, unknown> = {}) => {
  const v = { ...QT, ...o } as typeof QT;
  return { a: v.amount, n: v.docNo, d: v.docDate, f: v.name + '|' + v.size };
};
const rowsOf = (s: GasSim, tok: string) => call(s, tok, 'pull', { since: 0 }).rows!;
const latest = (s: GasSim, tok: string, k: string) => [...rowsOf(s, tok)].reverse().find((r) => r.k === k);
const logOf = (s: GasSim) => (s.sheetOf('notify')?.rows || []).slice(1).filter((r) => r[0]).map((r) => ({ at: r[0], kind: r[1], u: r[2], key: r[3], fp: r[4], result: r[5] }));
const sentTo = (s: GasSim) => s.mail.sent.map((m) => m.to);
/** The s= part of the quotation link in a mail. */
const linkOf = (m: GasMail | undefined) => {
  const h = /href="([^"]*#go=qt&amp;doc=[^"]*)"/.exec(String(m?.htmlBody))?.[1].replace(/&amp;/g, '&');
  return h ? Object.fromEntries(new URLSearchParams(h.slice(h.indexOf('#') + 1))) : null;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(0);
});
afterEach(() => {
  vi.useRealTimers();
});

// ------------------------------------------------------------------ setupNotify and hello

describe('setupNotify', () => {
  it('installs one trigger and the notify tab, never mails what the sheet already holds, and is safe to run again', () => {
    const s = mk({ teamKey: 'test-key-123' });
    expect(s.post({ action: 'hello', cv: 5 })).toMatchObject({ notify: { on: 0, since: '' } });
    s.post({ action: 'push', key: 'test-key-123', cv: 5, ops: [{ k: 'stage/1', v: 'won' }, { k: 'stage/2', v: 'lost' }] });
    s.run('setupNotify');
    expect(s.triggers.map((t) => [t.getHandlerFunction(), t.every])).toEqual([['notifyTick', 10]]);
    expect(s.sheetOf('notify')!.rows[0]).toEqual(['at', 'kind', 'u', 'key', 'fp', 'result']);
    expect(s.props).toMatchObject({ NOTIFY_ON: '1', NOTIFY_SINCE: '2026-10-12', NOTIFY_SEQ: '2' });
    expect(s.logs.at(-1)).toMatch(/^การแจ้งเตือนทางอีเมลพร้อมใช้งาน: ใบเสนอราคาส่งทันทีที่แนบหรือแก้ เรื่องอื่น \(งวดเงิน นัดหมาย สรุปประจำวัน\) ตรวจทุก 10 นาที วันนี้ส่งได้อีก 100 ฉบับ/);
    expect(s.post({ action: 'hello', cv: 5 })).toMatchObject({ notify: { on: 1, since: '2026-10-12' } });
    // again, two days and some rows later: still one trigger, the go-live day and the position stay
    at(2 * DAY);
    s.post({ action: 'push', key: 'test-key-123', cv: 5, ops: [{ k: 'stage/3', v: 'won' }] });
    s.run('setupNotify');
    expect(s.triggers).toHaveLength(1);
    expect(s.props).toMatchObject({ NOTIFY_SINCE: '2026-10-12', NOTIFY_SEQ: '2' });
  });

  it('setup() installs it too (an owner who runs setup after pasting), and with accounts hello reads it from the cache', () => {
    const s = mk();
    s.bootstrapAdmin({ u: 'lead', name: 'หัวหน้า', pw: 'lead-password-1' });
    expect(s.triggers).toHaveLength(1);
    expect(s.logs).toContain('การแจ้งเตือนทางอีเมลพร้อมใช้งาน (ใบเสนอราคาส่งทันทีที่แนบหรือแก้ เรื่องอื่นตรวจทุก 10 นาที)');
    s.stats.propRead = 0;
    expect(s.post({ action: 'hello', cv: 5 })).toMatchObject({ mode: 'accounts', notify: { on: 1, since: '2026-10-12' } });
    expect(s.stats.propRead).toBe(0);
    // without the mail permission setup still does its own work and says what to do; no trigger is left half-made
    const n = mk({ teamKey: '' });
    n.mail.fail = 'You do not have permission to call MailApp.getRemainingDailyQuota';
    n.setup();
    expect(n.logs).toContainEqual(expect.stringMatching(/^ยังเปิดการแจ้งเตือนทางอีเมลไม่ได้: .* — เลือก setupNotify แล้วกด Run และกดอนุญาต$/));
    expect(n.ownerCode()).toMatch(/^\d{4}-\d{4}$/);
    expect(n.triggers).toEqual([]);
    expect(() => n.run('setupNotify')).toThrow('permission');
    expect(n.post({ action: 'hello', cv: 5 })).toMatchObject({ notify: { on: 0 } });
  });

  it('a run without accounts, or before setup, mails nothing', () => {
    const s = mk({ teamKey: 'test-key-123' });
    expect(tick(s)).toMatchObject({ ok: 1, sent: 0 });
    s.run('setupNotify');
    expect(tick(s)).toMatchObject({ ok: 1, sent: 0 });
    expect(s.mail.sent).toEqual([]);
  });
});

// ------------------------------------------------------------------ one's own e-mail settings

describe('notify_me / notify_verify (one\'s own address and choices)', () => {
  it('me.notify has the defaults: everything but the 1-hour reminder, 07:30, the whole team for admins, own work for others', () => {
    const t = crew({ verified: false });
    const base = { em: '', ok: 0, on: { qt: 1, res: 1, dg: 1, pre: 0 }, t: '07:30' };
    expect(call(t.s, t.lead, 'me').me).toMatchObject({ notify: { ...base, sc: 'team' } });
    expect(call(t.s, t.ek, 'ping').me).toMatchObject({ notify: { ...base, sc: 'mine' } });
    expect(call(t.s, t.pla, 'notify_me', { get: true })).toMatchObject({ ok: true, me: { notify: { ...base, sc: 'mine' } } });
  });

  it('changes the choices; refuses bad ones', () => {
    const t = crew({ verified: false });
    const r = call(t.s, t.ek, 'notify_me', { on: { dg: 0, pre: true }, t: '08:30', sc: 'team' });
    expect(r).toMatchObject({ ok: true, me: { notify: { on: { qt: 1, res: 1, dg: 0, pre: 1 }, t: '08:30', sc: 'team' } } });
    expect(r).not.toHaveProperty('sent');
    for (const bad of [{ on: { dg: 2 } }, { on: { x: 1 } }, { on: [1] }, { t: '07:15' }, { t: '10:00' }, { sc: 'all' }]) expect(call(t.s, t.ek, 'notify_me', bad)).toMatchObject({ ok: false, error: 'bad_notify' });
    for (const em of ['nope', 'a@b', 'a b@example.com', 'x@example.com, y@example.com', 'a@'.padEnd(300, 'x') + '.com']) expect(call(t.s, t.ek, 'notify_me', { em })).toMatchObject({ ok: false, error: 'bad_email' });
    expect(call(t.s, t.ek, 'me').me).toMatchObject({ notify: { on: { dg: 0, pre: 1 }, t: '08:30', sc: 'team', em: '' } });
  });

  it('a new address gets a 6-digit code by mail, only to that address; the code verifies it', () => {
    const t = crew({ verified: false });
    const r = call(t.s, t.ek, 'notify_me', { em: '  EK@Example.com ' });
    expect(r).toMatchObject({ ok: true, sent: 1, me: { notify: { em: 'ek@example.com', ok: 0 } } });
    expect(sentTo(t.s)).toEqual(['ek@example.com']);
    const m = t.s.mail.sent[0];
    expect(m).toMatchObject({ name: 'GCC Sales Tracker', subject: expect.stringMatching(/^รหัสยืนยันอีเมล: \d{6}$/) });
    expect(m.htmlBody).toContain(codeOf(m));
    // only a hash of the code is stored
    expect(t.s.props.NCODE).not.toContain(codeOf(m)!);
    const wrong = String((Number(codeOf(m)) + 1) % 1e6).padStart(6, '0');
    expect(call(t.s, t.ek, 'notify_verify', { code: wrong })).toMatchObject({ ok: false, error: 'code_wrong' });
    expect(call(t.s, t.ek, 'notify_verify', { code: '12' })).toMatchObject({ ok: false, error: 'code_wrong' });
    expect(call(t.s, t.ek, 'notify_verify', { code: codeOf(m) })).toMatchObject({ ok: true, me: { notify: { em: 'ek@example.com', ok: 1 } } });
    // used up
    expect(call(t.s, t.ek, 'notify_verify', { code: codeOf(m) })).toMatchObject({ ok: false, error: 'code_expired' });
    // the same address again: nothing to verify, no mail
    expect(call(t.s, t.ek, 'notify_me', { em: 'ek@example.com' })).toMatchObject({ ok: true, me: { notify: { ok: 1 } } });
    expect(t.s.mail.sent).toHaveLength(1);
  });

  it('a code lasts 15 minutes and 5 wrong tries; at most 3 codes an hour', () => {
    const t = crew({ verified: false });
    call(t.s, t.ek, 'notify_me', { em: 'ek@example.com' });
    const c1 = codeOf(lastMailTo(t.s, 'ek@example.com'));
    at(16 * MIN);
    expect(call(t.s, t.ek, 'notify_verify', { code: c1 })).toMatchObject({ ok: false, error: 'code_expired' });
    expect(call(t.s, t.ek, 'notify_me', { resend: true })).toMatchObject({ ok: true, sent: 1 });
    const c2 = codeOf(lastMailTo(t.s, 'ek@example.com'))!;
    const wrong = String((Number(c2) + 1) % 1e6).padStart(6, '0');
    for (let i = 0; i < 5; i++) expect(call(t.s, t.ek, 'notify_verify', { code: wrong }).error).toBe('code_wrong');
    expect(call(t.s, t.ek, 'notify_verify', { code: c2 })).toMatchObject({ ok: false, error: 'code_expired' });
    expect(call(t.s, t.ek, 'notify_me', { em: 'ek2@example.com' })).toMatchObject({ ok: true, sent: 1 });
    expect(call(t.s, t.ek, 'notify_me', { em: 'ek3@example.com' })).toMatchObject({ ok: false, error: 'too_many_codes' });
    expect(call(t.s, t.ek, 'me').me).toMatchObject({ notify: { em: 'ek2@example.com', ok: 0 } }); // nothing changed by the refusal
    at(16 * MIN + H + MIN);
    expect(call(t.s, t.ek, 'notify_me', { em: 'ek3@example.com' })).toMatchObject({ ok: true, sent: 1 });
    // a code mailed to an address that is no longer the account's does not verify the new one
    const c3 = codeOf(lastMailTo(t.s, 'ek3@example.com'));
    call(t.s, t.ek, 'notify_me', { em: '' });
    expect(call(t.s, t.ek, 'me').me).toMatchObject({ notify: { em: '', ok: 0 } });
    expect(call(t.s, t.ek, 'notify_verify', { code: c3 })).toMatchObject({ ok: false, error: 'code_expired' });
  });

  it('a viewer manages its own address; an account that must change its password, or the team code, may not', () => {
    const t = crew({ verified: false });
    verify(t.s, t.pla, 'pla@example.com');
    expect(call(t.s, t.lead, 'user_save', { create: true, u: 'newbie', name: 'มือใหม่', role: 'sales', pk: t.s.pk('newbie', 'temp-1') }).ok).toBe(true);
    const mc = String(login(t.s, 'newbie', 'temp-1').tok);
    for (const a of ['notify_me', 'notify_verify', 'notify_test', 'qt_check']) expect(call(t.s, mc, a, { em: 'n@example.com' })).toMatchObject({ ok: false, error: 'must_change_password' });
    const legacy = mk({ teamKey: 'test-key-123' });
    for (const a of ['notify_me', 'notify_verify', 'notify_test', 'notify_status', 'qt_check']) expect(legacy.post({ action: a, cv: 5, key: 'test-key-123' })).toEqual({ ok: false, error: 'login_required' });
  });

  it('an admin sets an account\'s address (user_save em): the code goes to that address, the account verifies it', () => {
    const t = crew({ verified: false });
    const r = call(t.s, t.lead, 'user_save', { u: 'eak', em: 'ek@example.com' });
    expect(r).toMatchObject({ ok: true, sent: 1, user: { u: 'eak', em: 'ek@example.com', ok: 0, notify: { em: 'ek@example.com', ok: 0, sc: 'mine' } } });
    expect(sentTo(t.s)).toEqual(['ek@example.com']);
    expect(call(t.s, t.lead, 'user_save', { u: 'eak', em: 'not an address' })).toMatchObject({ ok: false, error: 'bad_email' });
    expect(call(t.s, t.ek, 'notify_verify', { code: codeOf(t.s.mail.sent[0]) })).toMatchObject({ ok: true });
    const users = call(t.s, t.lead, 'users').users as { u: string; em: string; ok: number }[];
    expect(users.map((x) => [x.u, x.em, x.ok])).toEqual([['lead', '', 0], ['mint', '', 0], ['eak', 'ek@example.com', 1], ['fon', '', 0], ['pla', '', 0]]);
    // a new account with its address in the same save
    expect(call(t.s, t.lead, 'user_save', { create: true, u: 'nok', name: 'นก', role: 'sales', pk: t.s.pk('nok', 'tmp'), em: 'nok@example.com' })).toMatchObject({ ok: true, sent: 1, user: { u: 'nok', em: 'nok@example.com', ok: 0 } });
    // the mail can't go out: saved anyway, and the reply says so
    t.s.mail.quota = 0;
    expect(call(t.s, t.lead, 'user_save', { u: 'pla', em: 'pla@example.com' })).toMatchObject({ ok: true, sent: 0, mail: 'no_quota', user: { em: 'pla@example.com', ok: 0 } });
  });
});

describe('notify_test / notify_status', () => {
  it('a test mail goes to one\'s own verified address, needs notify.mail, and keeps the reserve for quotations', () => {
    const t = crew();
    expect(call(t.s, t.pla, 'notify_test')).toMatchObject({ ok: false, error: 'forbidden' }); // viewers get no mail
    expect(call(t.s, t.ek, 'notify_test')).toMatchObject({ ok: true });
    expect(t.s.mail.sent.map((m) => [m.to, m.subject])).toEqual([['ek@example.com', 'อีเมลทดสอบจาก Sales Tracker']]);
    expect(t.s.mail.sent[0].htmlBody).toContain(SITE + 'icon-192.png');
    call(t.s, t.ek, 'notify_me', { em: '' });
    expect(call(t.s, t.ek, 'notify_test')).toMatchObject({ ok: false, error: 'no_email' });
    t.s.mail.quota = 5;
    expect(call(t.s, t.lead, 'notify_test')).toMatchObject({ ok: false, error: 'no_quota' });
    t.s.mail.quota = 50;
    t.s.mail.fail = 'You do not have permission to call MailApp.sendEmail';
    expect(call(t.s, t.lead, 'notify_test')).toMatchObject({ ok: false, error: 'mail_failed' });
  });

  it('3 test mails an hour and 6 a day per account; a test waits from 10 mails left and a code from 5, so neither eats the quotations\' share', () => {
    const t = crew();
    let ok = 0;
    for (let i = 0; i < 200; i++) if (call(t.s, t.ek, 'notify_test').ok) ok++;
    expect(ok).toBe(3);
    expect(call(t.s, t.ek, 'notify_test')).toMatchObject({ ok: false, error: 'too_many_tests' });
    expect(call(t.s, t.lead, 'notify_test')).toMatchObject({ ok: true }); // each account its own
    at(61 * MIN);
    for (let i = 0; i < 3; i++) expect(call(t.s, t.ek, 'notify_test')).toMatchObject({ ok: true });
    at(5 * H);
    expect(call(t.s, t.ek, 'notify_test')).toMatchObject({ ok: false, error: 'too_many_tests' }); // 6 within 24 hours
    at(DAY + MIN);
    expect(call(t.s, t.ek, 'notify_test')).toMatchObject({ ok: true });
    expect(sentTo(t.s).filter((x) => x === 'ek@example.com')).toHaveLength(7);
    expect(t.s.mail.quota).toBeGreaterThan(80);
    t.s.mail.quota = 10;
    expect(call(t.s, t.mint, 'notify_test')).toMatchObject({ ok: false, error: 'no_quota' });
    t.s.mail.quota = 5;
    expect(call(t.s, t.pla, 'notify_me', { em: 'pla2@example.com' })).toMatchObject({ ok: true, sent: 0, mail: 'no_quota' });
    // what was kept is there for a new quotation
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1')]);
    expect(tick(t.s)).toMatchObject({ sent: 3, deferred: 0 });
  });

  it('the status card: on with its trigger, the quota left, mails sent today, the last run; admins only', () => {
    const t = crew();
    expect(call(t.s, t.ek, 'notify_status')).toMatchObject({ ok: false, error: 'forbidden' });
    // before the trigger's first run: the card says it works (no failed run is made up from last: {})
    const r0 = call(t.s, t.lead, 'notify_status');
    expect(r0).toMatchObject({ ok: true, on: 1, last: {} });
    expect(parseNotifyStatus(r0)).toMatchObject({ on: true, last: null });
    call(t.s, t.lead, 'notify_test');
    tick(t.s);
    const r = call(t.s, t.lead, 'notify_status');
    expect(r).toMatchObject({ ok: true, on: 1, since: '2026-10-12', triggers: 1, every: 10, quotaLeft: 94, last: { at: iso(), ok: 1, sent: 0, deferred: 0, err: '' } });
    // the codes of crew() and the test mail were sent today
    expect(r.sentToday).toBe(6);
    t.s.triggers.length = 0; // the owner deleted the trigger
    expect(call(t.s, t.lead, 'notify_status')).toMatchObject({ on: 0, triggers: 0 });
  });
});

// ------------------------------------------------------------------ qt_check

describe('qt_check', () => {
  function withQt(o: Record<string, unknown> = {}) {
    const t = crew();
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1', o)]);
    return t;
  }

  it('only holders of qt.check; a bad key or status is refused', () => {
    const t = withQt();
    const k = 'ddoc/d1/q1';
    expect(call(t.s, t.ek, 'qt_check', { k, st: 'ok', fp: fp() })).toMatchObject({ ok: false, error: 'forbidden' });
    expect(call(t.s, t.pla, 'qt_check', { k, st: 'ok', fp: fp() })).toMatchObject({ ok: false, error: 'forbidden' });
    for (const bad of [{ k: 'deal/d1' }, { k: 'ddoc/d1' }, { k: 'ddoc/d1/q1/x' }, { st: 'yes' }, { st: undefined }]) expect(call(t.s, t.mint, 'qt_check', { k, st: 'ok', fp: fp(), ...bad })).toMatchObject({ ok: false, error: 'bad_req' });
    push(t.s, t.ek, [{ k: 'ddoc/d1/i1', v: { ...QT, kind: 'invoice', target: 'actual', stage: 'PAY1' } }]);
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/i1', st: 'ok', fp: fp() })).toMatchObject({ ok: false, error: 'bad_req' });
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/none', st: 'ok', fp: fp() })).toMatchObject({ ok: false, error: 'changed' });
  });

  it('writes the check and a deal-history row with the next seqs, in the checker\'s name and the server\'s time', () => {
    const t = withQt();
    at(5 * MIN);
    const before = Number(t.s.props.SEQ);
    const r = call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp(), by: 'someone else', at: '2020-01-01' });
    const rec = { st: 'ok', by: 'มินท์', at: iso(5 * MIN), fp: fp(), via: 'app', u: 'mint' };
    expect(r).toMatchObject({ ok: true, seq: before + 2, chk: rec });
    const rows = rowsOf(t.s, t.lead).slice(-2);
    expect(rows).toEqual([
      { seq: before + 1, k: 'qchk/q1', v: rec, del: false, by: 'มินท์', at: iso(5 * MIN) },
      {
        seq: before + 2, k: expect.stringMatching(/^dlog\/qc-q1-/), del: false, by: 'มินท์', at: iso(5 * MIN),
        v: { id: rows[1].k.slice(5), at: iso(5 * MIN), by: 'มินท์', action: 'ตรวจใบเสนอราคาแล้ว', client: 'บริษัท ดูราฟลอร์ จำกัด', detail: 'QT-2569-021', deal: 'd1' },
      },
    ]);
    // a later push gets the seq after them
    expect(push(t.s, t.ek, [{ k: 'stage/1', v: 'won' }]).seq).toBe(before + 3);
    // sent back: a note is required, and goes into the record and the history
    expect(call(t.s, t.fon, 'qt_check', { k: 'ddoc/d1/q1', st: 'back', fp: fp() })).toMatchObject({ ok: false, error: 'req_note' });
    expect(call(t.s, t.fon, 'qt_check', { k: 'ddoc/d1/q1', st: 'back', fp: fp(), note: 'x'.repeat(301) })).toMatchObject({ ok: false, error: 'req_note' });
    expect(call(t.s, t.fon, 'qt_check', { k: 'ddoc/d1/q1', st: 'back', fp: fp(), note: ' VAT ผิด ' })).toMatchObject({ ok: true, chk: { st: 'back', by: 'ฝน', note: 'VAT ผิด', u: 'fon' } });
    expect(latest(t.s, t.lead, 'qchk/q1')!.v).toMatchObject({ st: 'back', note: 'VAT ผิด' });
    expect(rowsOf(t.s, t.lead).at(-1)!.v).toMatchObject({ action: 'ส่งใบเสนอราคากลับแก้ไข', detail: 'QT-2569-021 · VAT ผิด' });
  });

  it('nobody pushes a check: refused for an admin, a checker and the team code alike', () => {
    const t = withQt();
    const op = { k: 'qchk/q1', v: { st: 'ok', by: 'หัวหน้า', at: iso(), fp: fp(), via: 'app', u: 'lead' } };
    expect(call(t.s, t.lead, 'push', { ops: [op] })).toMatchObject({ ok: true, n: 0, denied: ['qchk/q1'] });
    expect(call(t.s, t.mint, 'push', { ops: [op] })).toMatchObject({ ok: true, n: 0, denied: ['qchk/q1'] });
    const legacy = mk({ teamKey: 'test-key-123' });
    expect(legacy.post({ action: 'push', key: 'test-key-123', cv: 5, ops: [op] })).toMatchObject({ ok: true, n: 0, rejected: ['qchk/q1'] });
  });

  it('the attacher, or whoever wrote the record last, may not check it, unless the team allows it', () => {
    const t = withQt();
    // fon has qt.check and docs.up: attached by เอก, then fon corrected the amount
    push(t.s, t.mint, [qt('d1', 'q2', { by: 'มินท์' })]);
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q2', st: 'ok', fp: fp() })).toMatchObject({ ok: false, error: 'self_check' });
    push(t.s, t.fon, [qt('d1', 'q1', { amount: 95000 })]);
    expect(call(t.s, t.fon, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp({ amount: 95000 }) })).toMatchObject({ ok: false, error: 'self_check' });
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp({ amount: 95000 }) })).toMatchObject({ ok: true });
    push(t.s, t.lead, [{ k: 'scfg/notify.cfg', v: { site: SITE, self: true } }]);
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q2', st: 'ok', fp: fp() })).toMatchObject({ ok: true });
  });

  it('the attacher is whoever pushed the document, not a name written into it: the mails and the self-check follow', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1', { by: 'มินท์' })]);
    expect(latest(t.s, t.lead, 'ddoc/d1/q1')!.v).toMatchObject({ by: 'เอก' });
    tick(t.s);
    expect(sentTo(t.s)).toEqual(['lead@example.com', 'mint@example.com', 'fon@example.com']);
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp() })).toMatchObject({ ok: true });
    // a checker who attaches one in another's name may not check it, also once someone else wrote it last
    push(t.s, t.mint, [qt('d1', 'q2', { by: 'เอก', docNo: 'QT-2' })]);
    push(t.s, t.ek, [qt('d1', 'q2', { by: 'เอก', docNo: 'QT-2', docDate: '2026-10-11' })]);
    expect(latest(t.s, t.lead, 'ddoc/d1/q2')!.v).toMatchObject({ by: 'มินท์', docDate: '2026-10-11' });
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q2', st: 'ok', fp: fp({ docNo: 'QT-2', docDate: '2026-10-11' }) })).toMatchObject({ ok: false, error: 'self_check' });
  });

  it('the record must be what the checker saw: the fingerprint, and the latest live key of that document', () => {
    const t = withQt();
    for (const f of [fp({ amount: 95000 }), fp({ docNo: 'QT-2569-022' }), fp({ docDate: '2026-10-13' }), fp({ size: 1 }), fp({ name: 'other.pdf' }), null, 'x'])
      expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: f })).toMatchObject({ ok: false, error: 'changed' });
    // a new file id (the upload backfill) is not part of it; a number sent as text is the same number
    push(t.s, t.ek, [qt('d1', 'q1', { fileId: '1otherFILE' })]);
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: { ...fp(), a: '101650' } })).toMatchObject({ ok: true });
    // merged into a joint quotation: the record moved to the header deal under the same id
    push(t.s, t.lead, [deal('h1', { client: 'มจพ' })]);
    push(t.s, t.ek, [{ k: 'ddoc/d1/q1', del: true }, qt('h1', 'q1')]);
    expect(call(t.s, t.fon, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp() })).toMatchObject({ ok: false, error: 'changed' });
    expect(call(t.s, t.fon, 'qt_check', { k: 'ddoc/h1/q1', st: 'ok', fp: fp() })).toMatchObject({ ok: true, chk: { by: 'ฝน' } });
    expect(rowsOf(t.s, t.lead).at(-1)!.v).toMatchObject({ client: 'มจพ', deal: 'h1' });
  });

  it('undo: one\'s own latest check within 10 minutes; it removes the check and its history row', () => {
    const t = withQt();
    const r = call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp() });
    const lid = rowsOf(t.s, t.lead).at(-1)!.k;
    expect(call(t.s, t.fon, 'qt_check', { k: 'ddoc/d1/q1', st: 'undo' })).toMatchObject({ ok: false, error: 'changed' });
    at(9 * MIN);
    const u = call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'undo' });
    expect(u).toMatchObject({ ok: true, seq: Number(r.seq) + 2 });
    expect(rowsOf(t.s, t.lead).slice(-2).map((x) => [x.k, x.del, x.v])).toEqual([['qchk/q1', true, null], [lid, true, null]]);
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'undo' })).toMatchObject({ ok: false, error: 'changed' });
    // too late
    call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp() });
    at(20 * MIN);
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'undo' })).toMatchObject({ ok: false, error: 'too_late' });
    // checked again by someone else since: not one's own latest any more
    call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp() });
    call(t.s, t.fon, 'qt_check', { k: 'ddoc/d1/q1', st: 'back', fp: fp(), note: 'ขาดลายเซ็น' });
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'undo' })).toMatchObject({ ok: false, error: 'changed' });
  });

  it('without view.money the check\'s amount is hidden like the document\'s, and money in its note is "…"', () => {
    const t = withQt();
    const blind = String(call(t.s, t.lead, 'role_save', { n: 'ไม่เห็นยอด', c: ones(['view.sales', 'view.plan']) }).id);
    const nm = member(t.s, t.lead, 'nomoney', 'ไม่เห็นเงิน', blind);
    call(t.s, t.fon, 'qt_check', { k: 'ddoc/d1/q1', st: 'back', fp: fp(), note: 'ควรเป็น 95,000 บาท' });
    const mine = latest(t.s, nm, 'qchk/q1')!.v as { fp: { a: unknown; n: string }; note: string };
    expect(mine.fp).toEqual({ ...fp(), a: null });
    expect(mine.note).toBe('ควรเป็น …');
    expect((latest(t.s, nm, 'ddoc/d1/q1')!.v as { amount: unknown }).amount).toBeNull();
    expect(JSON.stringify(rowsOf(t.s, nm))).not.toMatch(/101,?650|95,?000/);
    expect((latest(t.s, t.ek, 'qchk/q1')!.v as { fp: { a: number } }).fp.a).toBe(101650);
  });

  it('via: "mail" only with a valid link for this document as it is now; a forwarded link works and is logged', () => {
    const t = withQt();
    tick(t.s); // mails mint and fon (screen 01)
    const lm = linkOf(lastMailTo(t.s, 'mint@example.com'))!;
    const lf = linkOf(lastMailTo(t.s, 'fon@example.com'))!;
    expect(lm).toMatchObject({ go: 'qt', doc: 'q1', s: expect.stringMatching(/^[0-9a-z]+\.[\w-]{22}\.mint$/) });
    const check = (tok: string, s: string, o: Record<string, unknown> = {}) => call(t.s, tok, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp(), s, ...o });
    const [exp, sig] = lm.s.split('.');
    const swap = (i: number, x: string) => lm.s.split('.').map((p, j) => (j === i ? x : p)).join('.');
    expect(check(t.mint, swap(2, 'fon'))).toMatchObject({ chk: { via: 'app' } }); // another account
    expect(check(t.mint, swap(0, (parseInt(exp, 36) + 1).toString(36)))).toMatchObject({ chk: { via: 'app' } }); // a longer life
    expect(check(t.mint, swap(1, sig.slice(0, -1) + (sig.endsWith('A') ? 'B' : 'A')))).toMatchObject({ chk: { via: 'app' } });
    expect(check(t.mint, 'junk')).toMatchObject({ chk: { via: 'app' } });
    expect(check(t.mint, lm.s)).toMatchObject({ chk: { via: 'mail', u: 'mint' } });
    // a link for another document does not count for this one
    push(t.s, t.ek, [qt('d1', 'q9')]);
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q9', st: 'ok', fp: fp(), s: lm.s })).toMatchObject({ chk: { via: 'app' } });
    // forwarded: fon's link used by mint, allowed with mint's own qt.check, logged
    expect(check(t.mint, lf.s)).toMatchObject({ chk: { via: 'mail', u: 'mint', by: 'มินท์' } });
    expect(logOf(t.s).filter((r) => r.kind === 'fwd')).toMatchObject([{ u: 'mint', key: expect.stringMatching(/^qchk\/q1:/), result: 'via:fon' }]);
    // the document changed since the mail: the old link no longer matches it
    push(t.s, t.ek, [qt('d1', 'q1', { amount: 99000 })]);
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp({ amount: 99000 }), s: lm.s })).toMatchObject({ chk: { via: 'app' } });
    // expired after 30 days
    push(t.s, t.ek, [qt('d1', 'q1')]);
    at(31 * DAY);
    const again = String(login(t.s, 'mint', 'own-mint').tok);
    expect(check(again, lm.s)).toMatchObject({ chk: { via: 'app' } });
  });
});

// ------------------------------------------------------------------ notifyTick: quotations and results

describe('notifyTick: new quotations to the checkers', () => {
  it('mails every checker once per version (screen 01), never the attacher, a viewer or an unverified address; the link opens the check', () => {
    const t = crew();
    call(t.s, t.fon, 'notify_me', { em: 'fon2@example.com' }); // now unverified
    t.s.mail.sent.length = 0;
    push(t.s, t.lead, [deal('d1', { email: 'customer@example.com' })]);
    at(2 * MIN);
    push(t.s, t.ek, [qt('d1', 'q1')]);
    at(5 * MIN);
    expect(tick(t.s)).toMatchObject({ ok: 1, sent: 2, deferred: 0 });
    expect(sentTo(t.s).sort()).toEqual(['lead@example.com', 'mint@example.com']);
    const m = lastMailTo(t.s, 'mint@example.com')!;
    expect(m).toMatchObject({ subject: 'ใบเสนอราคาใหม่รอตรวจ: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021 | 101,650 บาท', name: 'GCC Sales Tracker', replyTo: 'ek@example.com' });
    expect(m.htmlBody).toContain('ตรวจและอนุมัติ');
    expect(m.htmlBody).toContain('เอก แนบเมื่อ 12 ต.ค. 2569 06:02');
    expect(m.htmlBody).toContain('ส่งให้ หัวหน้า ด้วย คนใดคนหนึ่งตรวจก็พอ');
    expect(m.htmlBody).toContain(SITE + '#go=notify');
    expect(m.body).toContain('ตรวจและอนุมัติ: ' + SITE + '#go=qt&doc=q1&s=');
    // the button signs the check in as coming from the mail
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp(), s: linkOf(m)!.s })).toMatchObject({ chk: { via: 'mail' } });
    // once only; mint's check reaches เอก 10 minutes after it was made
    at(15 * MIN);
    tick(t.s);
    expect(t.s.mail.sent.map((m) => m.subject).slice(2)).toEqual(['ใบเสนอราคาตรวจแล้ว: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021']);
    expect(JSON.stringify(t.s.mail.sent)).not.toContain('customer@example.com');
    // each mail is claimed in the log before it goes out (a push may be sending the same one), then logged sent
    expect(logOf(t.s).filter((r) => r.kind === 'qt').map((r) => [r.u, r.result])).toEqual([['lead', 'claim'], ['mint', 'claim'], ['lead', 'sent'], ['mint', 'sent']]);
  });

  it('an amount edit or a revision (a new document) mails again; a new file id alone does not', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1')]);
    tick(t.s);
    expect(sentTo(t.s)).toEqual(['lead@example.com', 'mint@example.com', 'fon@example.com']);
    at(10 * MIN);
    push(t.s, t.ek, [qt('d1', 'q1', { fileId: '1newFILE' })]);
    tick(t.s);
    expect(t.s.mail.sent).toHaveLength(3);
    at(20 * MIN);
    push(t.s, t.ek, [qt('d1', 'q1', { amount: 95000, cAt: iso(20 * MIN) })]);
    tick(t.s);
    // an edit says so, and what changed
    expect(t.s.mail.sent.slice(3).map((m) => m.subject)).toEqual(Array(3).fill('ใบเสนอราคาแก้ไขรอตรวจ: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021 | 95,000 บาท'));
    expect(t.s.mail.sent[3].htmlBody).toContain('แก้ยอด จาก 101,650 เป็น 95,000 บาท');
    expect(t.s.mail.sent[3].body).toContain('เอก แก้เมื่อ 12 ต.ค. 2569 06:20');
    at(30 * MIN);
    push(t.s, t.ek, [qt('d1', 'q1', { target: 'none', at: iso(0) }), qt('d1', 'q1v2', { docNo: 'QT-2569-021/1', at: iso(30 * MIN), cAt: iso(30 * MIN) })]);
    tick(t.s);
    // a revision names the version it replaces
    expect(t.s.mail.sent.slice(6).map((m) => m.subject)).toEqual(Array(3).fill('ใบเสนอราคาฉบับแก้ไขรอตรวจ: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021/1 | 101,650 บาท'));
    expect(t.s.mail.sent[6].body).toContain('แทนฉบับเดิม QT-2569-021 | 101,650 บาท');
  });

  it('waits for the file to reach Drive, up to 30 minutes', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1'), deal('d2', { client: 'บริษัท เบทาโกร จำกัด' })]);
    push(t.s, t.ek, [qt('d1', 'q1', { fileId: '' }), qt('d2', 'q2', { fileId: '' })]);
    tick(t.s);
    expect(t.s.mail.sent).toEqual([]);
    at(10 * MIN);
    push(t.s, t.ek, [qt('d1', 'q1', { fileId: '1q1FILE' })]); // uploaded
    tick(t.s);
    expect(t.s.mail.sent.map((m) => m.subject)).toEqual(Array(3).fill(expect.stringContaining('ดูราฟลอร์')));
    at(25 * MIN);
    tick(t.s);
    expect(t.s.mail.sent).toHaveLength(3);
    at(31 * MIN);
    tick(t.s);
    expect(t.s.mail.sent.slice(3).map((m) => m.subject)).toEqual(Array(3).fill(expect.stringContaining('เบทาโกร')));
  });

  it('nothing for quotations before the go-live day, on closed deals, not the Forecast, already checked, or older than 48 hours', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1'), deal('d2', { jobStatus: 'closed' })]);
    push(t.s, t.ek, [
      qt('d1', 'old', { at: '2026-10-10T03:00:00.000Z', cAt: '2026-10-10T03:00:00.000Z' }), // before NOTIFY_SINCE
      qt('d2', 'closed'),
      qt('d1', 'none', { target: 'none' }),
      qt('d1', 'inv', { kind: 'invoice', target: 'actual', stage: 'PAY1' }),
      qt('d1', 'other', { stage: 'FOLLOW1' }),
      qt('d1', 'chk'),
    ]);
    call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/chk', st: 'ok', fp: fp() });
    tick(t.s);
    expect(t.s.mail.sent).toEqual([]);
    expect(logOf(t.s).filter((r) => r.kind === 'qt')).toMatchObject([{ key: expect.stringMatching(/^qt:chk:/), result: 'checked' }]);
    // confirmed 3 days ago, synced only now (a device that was offline): not news any more
    at(3 * DAY);
    push(t.s, t.ek, [qt('d1', 'late', { at: iso(), cAt: iso() })]);
    at(3 * DAY + 5 * MIN);
    tick(t.s);
    expect(t.s.mail.sent.filter((m) => m.subject.startsWith('ใบเสนอราคาใหม่'))).toEqual([]);
    expect(logOf(t.s).filter((r) => r.key.startsWith('qt:late:'))).toMatchObject([{ result: 'skipped-old' }]);
  });

  it('an import (more than 20 at once) is logged and not mailed, then or later', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, Array.from({ length: 21 }, (_, i) => qt('d1', 'imp' + i)));
    tick(t.s);
    at(40 * MIN);
    tick(t.s);
    expect(t.s.mail.sent).toEqual([]);
    expect(logOf(t.s).filter((r) => r.result === 'skipped-bulk')).toHaveLength(21);
  });

  it('the lock is never held while mail goes out, and pushes during a run are not lost', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1')]);
    t.s.mail.log = () => {
      // a teammate's push while the mail is sent: possible only because the run holds no lock
      expect(call(t.s, t.ek, 'push', { ops: [{ k: 'stage/9', v: 'won' }] })).toMatchObject({ ok: true });
    };
    tick(t.s);
    expect(t.s.mail.calls.length).toBe(3);
    expect(t.s.mail.calls.every((c) => !c.locked)).toBe(true);
    // the run's position is from before those pushes: the next run looks at them
    t.s.mail.log = null;
    push(t.s, t.ek, [qt('d1', 'q2')]);
    at(10 * MIN);
    tick(t.s);
    expect(t.s.mail.calls.length).toBe(6);
    expect(t.s.mail.calls.every((c) => !c.locked)).toBe(true);
  });

  it('the result goes to the attacher 10 minutes after the check; an undone check sends nothing', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1'), qt('d1', 'q2', { docNo: 'QT-2569-030' })]);
    tick(t.s);
    t.s.mail.sent.length = 0;
    at(2 * MIN);
    call(t.s, t.fon, 'qt_check', { k: 'ddoc/d1/q1', st: 'back', fp: fp(), note: 'VAT ผิด' });
    call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q2', st: 'ok', fp: fp({ docNo: 'QT-2569-030' }) });
    at(5 * MIN);
    tick(t.s);
    expect(t.s.mail.sent).toEqual([]);
    call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q2', st: 'undo' });
    at(13 * MIN);
    tick(t.s);
    expect(t.s.mail.sent.map((m) => [m.to, m.subject, m.replyTo])).toEqual([['ek@example.com', 'ใบเสนอราคาถูกส่งกลับแก้ไข: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021', 'fon@example.com']]);
    expect(t.s.mail.sent[0].htmlBody).toContain('VAT ผิด');
    expect(t.s.mail.sent[0].htmlBody).toContain(SITE + '#go=deal&amp;id=d1');
    at(30 * MIN);
    tick(t.s);
    expect(t.s.mail.sent).toHaveLength(1);
  });
});

describe('notifyTick: a result to an attacher who may no longer see money', () => {
  it('leaves out the amount, and amounts in the checker\'s note are "…"', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1')]);
    tick(t.s);
    t.s.mail.sent.length = 0;
    at(MIN);
    call(t.s, t.fon, 'qt_check', { k: 'ddoc/d1/q1', st: 'back', fp: fp(), note: 'ยอดควรเป็น 95,000 บาท' });
    const coord = String(call(t.s, t.lead, 'role_save', { n: 'ประสานงาน', c: ones(['view.sales', 'view.plan', 'edit.cust', 'edit.task', 'notify.mail']) }).id);
    expect(call(t.s, t.lead, 'user_save', { u: 'eak', role: coord })).toMatchObject({ ok: true });
    at(12 * MIN);
    tick(t.s);
    const m = lastMailTo(t.s, 'ek@example.com')!;
    expect(m.subject).toBe('ใบเสนอราคาถูกส่งกลับแก้ไข: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021');
    expect(String(m.htmlBody) + String(m.body)).not.toMatch(/101,?650|95,?000/);
    expect(m.htmlBody).toContain('ยอดควรเป็น …');
    expect(m.body).toContain('ข้อความ: ยอดควรเป็น …');
  });

  it('with view.money the amount and the note are as written', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1')]);
    tick(t.s);
    t.s.mail.sent.length = 0;
    at(MIN);
    call(t.s, t.fon, 'qt_check', { k: 'ddoc/d1/q1', st: 'back', fp: fp(), note: 'ยอดควรเป็น 95,000 บาท' });
    at(12 * MIN);
    tick(t.s);
    const m = lastMailTo(t.s, 'ek@example.com')!;
    expect(m.htmlBody).toContain('QT-2569-021 | 101,650 บาท');
    expect(m.htmlBody).toContain('ยอดควรเป็น 95,000 บาท');
  });
});

describe('notifyTick: the send log and the quota', () => {
  it('a quotation mail that found no quota left is sent on a later run, once', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1')]);
    t.s.mail.quota = 0;
    expect(tick(t.s)).toMatchObject({ sent: 0, deferred: 3, err: 'quota' });
    at(10 * MIN);
    push(t.s, t.ek, [{ k: 'stage/1', v: 'won' }]); // other rows after it do not move it out of reach
    t.s.mail.quota = 100;
    expect(tick(t.s)).toMatchObject({ sent: 3, deferred: 0, err: '' });
    at(20 * MIN);
    expect(tick(t.s)).toMatchObject({ sent: 0 });
    expect(sentTo(t.s)).toEqual(['lead@example.com', 'mint@example.com', 'fon@example.com']);
  });

  it('mails out, then the lock stays busy for the log: nothing goes out twice, and the next run writes the log', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1')]);
    at(90 * MIN); // 07:30: the quotation mails and three digests
    let release: (() => void) | null = null;
    t.s.mail.log = () => {
      if (!release) release = t.s.holdLock(); // another execution takes the lock while this one mails
    };
    const first = tick(t.s);
    release!();
    t.s.mail.log = null;
    const n = t.s.mail.sent.length;
    expect(t.s.mail.sent.map((m) => /^(ใบเสนอราคาใหม่รอตรวจ|สรุปวันนี้)/.exec(m.subject)?.[1]).sort()).toEqual(['ใบเสนอราคาใหม่รอตรวจ', 'ใบเสนอราคาใหม่รอตรวจ', 'ใบเสนอราคาใหม่รอตรวจ', 'สรุปวันนี้', 'สรุปวันนี้', 'สรุปวันนี้'].sort());
    expect(first).toMatchObject({ ok: 1, sent: n, err: 'busy' });
    expect(logOf(t.s).filter((r) => (r.kind === 'qt' || r.kind === 'dg') && r.result !== 'claim')).toEqual([]);
    expect((JSON.parse(t.s.props.NOTIFY_PEND) as string[][]).filter((x) => x[4] === 'sent')).toHaveLength(n);
    // only the Script Properties copy left (the cache dropped)
    t.s.evictCache();
    at(100 * MIN);
    expect(tick(t.s)).toMatchObject({ ok: 1, sent: 0, err: '' });
    expect(t.s.mail.sent).toHaveLength(n);
    expect(logOf(t.s).filter((r) => r.result === 'sent' && (r.kind === 'qt' || r.kind === 'dg'))).toHaveLength(n);
    expect(t.s.props.NOTIFY_PEND).toBeUndefined();
    at(110 * MIN);
    tick(t.s);
    expect(t.s.mail.sent).toHaveLength(n);
  });

  it('keeps 90 days of log rows (what was sent, and what was decided not to send)', () => {
    const t = crew();
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1')]);
    tick(t.s);
    const n = logOf(t.s).length;
    expect(n).toBeGreaterThan(5);
    at(91 * DAY);
    call(t.s, String(login(t.s, 'lead', 'lead-password-1').tok), 'notify_test');
    expect(logOf(t.s).length).toBe(n + 1);
    at(91 * DAY + 10 * MIN);
    tick(t.s);
    expect(logOf(t.s).map((r) => r.kind)).toEqual(['test']);
  });
});

// ------------------------------------------------------------------ a push mails its quotations itself

type QtOut = { id: string; k: string; fp: string; what: string; to: string[]; later: string[]; bell: string[]; skip: { n: string; r: string }[]; why: string };
const qtOf = (r: Record<string, unknown>) => (r.qt || []) as QtOut[];
const fpH = (s: GasSim, o: Record<string, unknown> = {}) => s.run<string>('fpHash_', fp(o));
const subjects = (s: GasSim, from = 0) => s.mail.sent.slice(from).map((m) => m.subject);
/** The log rows pushes left in NOTIFY_PEND_<id> (the lock was busy), in key order. */
const pushPend = (s: GasSim) =>
  Object.keys(s.props)
    .filter((k) => k.startsWith('NOTIFY_PEND_'))
    .sort()
    .flatMap((k) => JSON.parse(s.props[k]) as string[][]);

describe('a push mails a new quotation\'s checkers at once (the timer is the safety net)', () => {
  it('right after saving, outside the lock: every checker but the attacher; the reply says who; notifyTick sends nothing more', () => {
    const t = crew({ now: true });
    expect(t.s.post({ action: 'hello', cv: 5 })).toMatchObject({ notify: { on: 1, now: 1 } });
    push(t.s, t.lead, [deal('d1', { email: 'customer@example.com' })]);
    at(2 * MIN);
    const r = push(t.s, t.ek, [qt('d1', 'q1')]);
    expect(qtOf(r)).toEqual([{ id: 'q1', k: 'ddoc/d1/q1', fp: fpH(t.s), what: 'new', to: ['หัวหน้า', 'มินท์', 'ฝน'], later: [], bell: ['หัวหน้า', 'มินท์', 'ฝน'], skip: [], why: '' }]);
    expect(sentTo(t.s)).toEqual(['lead@example.com', 'mint@example.com', 'fon@example.com']);
    expect(t.s.mail.calls.every((c) => !c.locked)).toBe(true);
    const m = lastMailTo(t.s, 'mint@example.com')!;
    expect(m).toMatchObject({ subject: 'ใบเสนอราคาใหม่รอตรวจ: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021 | 101,650 บาท', replyTo: 'ek@example.com' });
    expect(m.htmlBody).toContain('เอก แนบเมื่อ 12 ต.ค. 2569 06:02');
    // the signed link works as the timer's does
    expect(call(t.s, t.mint, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp(), s: linkOf(m)!.s })).toMatchObject({ chk: { via: 'mail' } });
    expect(logOf(t.s).filter((x) => x.kind === 'qt').map((x) => [x.u, x.result])).toEqual([['lead', 'claim'], ['mint', 'claim'], ['fon', 'claim'], ['lead', 'sent'], ['mint', 'sent'], ['fon', 'sent']]);
    at(5 * MIN);
    expect(tick(t.s)).toMatchObject({ ok: 1, sent: 0 });
    at(15 * MIN);
    tick(t.s);
    // only the check's result to เอก followed; never a customer
    expect(subjects(t.s, 3)).toEqual(['ใบเสนอราคาตรวจแล้ว: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021']);
    expect(JSON.stringify(t.s.mail.sent)).not.toContain('customer@example.com');
  });

  it('an admin who attached it and is the only checker: nobody is mailed, the reply and the log say there is no other checker', () => {
    at(0);
    const s = mk();
    const lead = s.bootstrapAdmin({ u: 'mkorn', name: 'มกร', pw: 'lead-password-1' });
    const ek = member(s, lead, 'eak', 'เอก', 'sales');
    verify(s, lead, 'owner2@example.com');
    verify(s, ek, 'ek@example.com');
    s.mail.sent.length = 0;
    push(s, lead, [deal('d1')]);
    const r = push(s, lead, [qt('d1', 'q1', { by: 'มกร' })]);
    expect(qtOf(r)).toMatchObject([{ id: 'q1', to: [], later: [], bell: [], why: 'nochk' }]);
    expect(s.mail.sent).toEqual([]);
    expect(logOf(s).filter((x) => x.kind === 'qt')).toMatchObject([{ key: `qt:q1:${fpH(s)}:none`, result: 'none:nochk' }]);
    // the timer says it once, and sends nothing either
    tick(s);
    expect(s.mail.sent).toEqual([]);
    expect(logOf(s).filter((x) => x.kind === 'qt')).toHaveLength(1);
    expect(call(s, lead, 'notify_status').recent).toMatchObject([{ doc: 'q1', u: '', result: 'none:nochk' }]);
    // sales attaches (another job): the admin (verified) gets it within the same request
    at(MIN);
    const r2 = push(s, ek, [deal('d2', { resp: 'เอก' }), qt('d2', 'q2', { docNo: 'QT-2569-022' })]);
    expect(qtOf(r2)).toMatchObject([{ id: 'q2', to: ['มกร'], why: '' }]);
    expect(s.mail.sent.map((m) => [m.to, m.subject])).toEqual([['owner2@example.com', 'ใบเสนอราคาใหม่รอตรวจ: บริษัท ดูราฟลอร์ จำกัด | QT-2569-022 | 101,650 บาท']]);
  });

  it('checkers who cannot get mail are named with why: no address, not verified, mails turned off, a role without e-mail', () => {
    const t = crew({ now: true, verified: false });
    call(t.s, t.lead, 'notify_me', { em: 'lead@example.com' }); // not verified yet
    verify(t.s, t.fon, 'fon@example.com');
    call(t.s, t.fon, 'notify_me', { on: { qt: 0 } });
    const nomail = String(call(t.s, t.lead, 'role_save', { n: 'ตรวจอย่างเดียว', c: ones([...VIEW, 'qt.check']) }).id);
    const kai = member(t.s, t.lead, 'kai', 'ไก่', nomail);
    expect(kai).toBeTruthy();
    t.s.mail.sent.length = 0;
    push(t.s, t.lead, [deal('d1')]);
    const r = push(t.s, t.ek, [qt('d1', 'q1')]);
    expect(qtOf(r)).toMatchObject([{
      to: [], later: [], why: 'nomail', bell: ['หัวหน้า', 'มินท์', 'ฝน', 'ไก่'],
      skip: [{ n: 'หัวหน้า', r: 'unverified' }, { n: 'มินท์', r: 'noem' }, { n: 'ฝน', r: 'off' }, { n: 'ไก่', r: 'role' }],
    }]);
    expect(t.s.mail.sent).toEqual([]);
    expect(logOf(t.s).filter((x) => x.kind === 'qt').map((x) => x.result)).toEqual(['none:nomail']);
  });

  it('an edit mails again at once and says what changed; a new file id alone does not; another file ("เปลี่ยนไฟล์") is an edit too', () => {
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1', { at: iso(0), cAt: iso(0) })]);
    expect(t.s.mail.sent).toHaveLength(3);
    at(10 * MIN);
    // the upload's Drive id: the same version, nothing new; the reply says it went to them already
    const r1 = push(t.s, t.ek, [qt('d1', 'q1', { at: iso(0), cAt: iso(0), fileId: '1newFILE' })]);
    expect(qtOf(r1)).toMatchObject([{ to: ['หัวหน้า', 'มินท์', 'ฝน'], later: [], why: '' }]);
    expect(t.s.mail.sent).toHaveLength(3);
    // the amount and the number corrected by a checker: the other two hear of it, not the one who changed it
    at(20 * MIN);
    const r2 = push(t.s, t.mint, [qt('d1', 'q1', { at: iso(0), cAt: iso(20 * MIN), amount: 95000, docNo: 'QT-2569-021A' })]);
    expect(qtOf(r2)).toMatchObject([{ what: 'edit', to: ['หัวหน้า', 'ฝน'], bell: ['หัวหน้า', 'ฝน'] }]);
    expect(subjects(t.s, 3)).toEqual(Array(2).fill('ใบเสนอราคาแก้ไขรอตรวจ: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021A | 95,000 บาท'));
    expect(t.s.mail.sent[3].body).toContain('แก้ยอด จาก 101,650 เป็น 95,000 บาท | เลขที่ จาก QT-2569-021 เป็น QT-2569-021A');
    expect(t.s.mail.sent[3].body).toContain('มินท์ แก้เมื่อ 12 ต.ค. 2569 06:20 | แนบโดย เอก');
    // another file for the same quotation: a new record with its values, the old one deleted in the same push
    at(30 * MIN);
    const v = { at: iso(0), cAt: iso(20 * MIN), amount: 95000, docNo: 'QT-2569-021A' };
    const r3 = push(t.s, t.ek, [qt('d1', 'q1b', { ...v, name: 'QT-2569-021A-signed.pdf', size: 41000 }), { k: 'ddoc/d1/q1', del: true }]);
    expect(qtOf(r3)).toMatchObject([{ id: 'q1b', what: 'edit', to: ['หัวหน้า', 'มินท์', 'ฝน'] }]);
    expect(t.s.mail.sent.slice(5).map((m) => m.subject)).toEqual(Array(3).fill('ใบเสนอราคาแก้ไขรอตรวจ: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021A | 95,000 บาท'));
    expect(t.s.mail.sent[5].body).toContain('แก้ไฟล์ใหม่ QT-2569-021A-signed.pdf');
    // a revision names the version it replaces
    at(40 * MIN);
    const r4 = push(t.s, t.ek, [qt('d1', 'q1b', { ...v, name: 'QT-2569-021A-signed.pdf', size: 41000, target: 'none' }), qt('d1', 'q2', { docNo: 'QT-2569-021/2', amount: 98000, at: iso(40 * MIN), cAt: iso(40 * MIN) })]);
    expect(qtOf(r4)).toMatchObject([{ id: 'q2', what: 'rev', to: ['หัวหน้า', 'มินท์', 'ฝน'] }]);
    expect(t.s.mail.sent[8].subject).toBe('ใบเสนอราคาฉบับแก้ไขรอตรวจ: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021/2 | 98,000 บาท');
    expect(t.s.mail.sent[8].body).toContain('แทนฉบับเดิม QT-2569-021A | 95,000 บาท');
    // the timer sends none of these again
    at(50 * MIN);
    expect(tick(t.s)).toMatchObject({ sent: 0 });
    expect(t.s.mail.sent).toHaveLength(11);
  });

  it('waits for the file to reach Drive: the push that brings its Drive id mails', () => {
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1')]);
    const r = push(t.s, t.ek, [qt('d1', 'q1', { fileId: '' })]);
    expect(qtOf(r)).toMatchObject([{ to: [], later: ['หัวหน้า', 'มินท์', 'ฝน'], why: 'file' }]);
    expect(t.s.mail.sent).toEqual([]);
    expect(tick(t.s)).toMatchObject({ sent: 0 }); // the timer waits for it too
    at(MIN);
    const r2 = push(t.s, t.ek, [qt('d1', 'q1', { fileId: '1q1FILE' })]);
    expect(qtOf(r2)).toMatchObject([{ to: ['หัวหน้า', 'มินท์', 'ฝน'], later: [], why: '' }]);
    expect(t.s.mail.sent).toHaveLength(3);
    at(40 * MIN);
    tick(t.s);
    expect(t.s.mail.sent).toHaveLength(3);
  });

  it('at most 3 mails from one push; the others go with the next notifyTick, once', () => {
    const t = crew({ now: true });
    const head = String(call(t.s, t.lead, 'role_save', { n: 'ผู้ตรวจ', c: HEAD }).id);
    for (const [u, n] of [['nok', 'นก'], ['nam', 'น้ำ']]) verify(t.s, member(t.s, t.lead, u, n, head), u + '@example.com');
    t.s.mail.sent.length = 0;
    push(t.s, t.lead, [deal('d1')]);
    const r = push(t.s, t.ek, [qt('d1', 'q1')]);
    expect(qtOf(r)).toMatchObject([{ to: ['หัวหน้า', 'มินท์', 'ฝน'], later: ['นก', 'น้ำ'], why: '' }]);
    expect(sentTo(t.s)).toEqual(['lead@example.com', 'mint@example.com', 'fon@example.com']);
    at(5 * MIN);
    expect(tick(t.s)).toMatchObject({ sent: 2 });
    expect(sentTo(t.s).slice(3)).toEqual(['nok@example.com', 'nam@example.com']);
    at(15 * MIN);
    expect(tick(t.s)).toMatchObject({ sent: 0 });
  });

  it('a slow mail service: the push stops sending after 6 seconds, the rest go with notifyTick', () => {
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1')]);
    t.s.mail.log = () => vi.setSystemTime(Date.now() + 4000); // each mail takes 4 seconds
    const r = push(t.s, t.ek, [qt('d1', 'q1')]);
    t.s.mail.log = null;
    expect(qtOf(r)).toMatchObject([{ to: ['หัวหน้า', 'มินท์'], later: ['ฝน'], why: '' }]);
    expect(logOf(t.s).filter((x) => x.kind === 'qt').map((x) => [x.u, x.result])).toEqual([['lead', 'claim'], ['mint', 'claim'], ['fon', 'claim'], ['lead', 'sent'], ['mint', 'sent'], ['fon', 'retry']]);
    at(5 * MIN);
    expect(tick(t.s)).toMatchObject({ sent: 1 });
    expect(sentTo(t.s)).toEqual(['lead@example.com', 'mint@example.com', 'fon@example.com']);
  });

  it('the day\'s quota runs out within the push: the rest wait for the quota, and the reply says so', () => {
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1')]);
    t.s.mail.quota = 1;
    const r = push(t.s, t.ek, [qt('d1', 'q1')]);
    expect(qtOf(r)).toMatchObject([{ to: ['หัวหน้า'], later: ['มินท์', 'ฝน'], why: 'quota' }]);
    expect(sentTo(t.s)).toEqual(['lead@example.com']);
    // with quota to spare and more checkers than one push sends, the rest are not "quota"
    const u = crew({ now: true });
    const head = String(call(u.s, u.lead, 'role_save', { n: 'ผู้ตรวจ', c: HEAD }).id);
    verify(u.s, member(u.s, u.lead, 'nok', 'นก', head), 'nok@example.com');
    push(u.s, u.lead, [deal('d1')]);
    u.s.mail.quota = 50;
    expect(qtOf(push(u.s, u.ek, [qt('d1', 'q1')]))).toMatchObject([{ to: ['หัวหน้า', 'มินท์', 'ฝน'], later: ['นก'], why: '' }]);
  });

  it('no quota left: the push sends nothing and says so; notifyTick sends once the quota is back', () => {
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1')]);
    t.s.mail.quota = 0;
    const r = push(t.s, t.ek, [qt('d1', 'q1')]);
    expect(qtOf(r)).toMatchObject([{ to: [], later: ['หัวหน้า', 'มินท์', 'ฝน'], why: 'quota' }]);
    expect(tick(t.s)).toMatchObject({ sent: 0, deferred: 3, err: 'quota' });
    at(10 * MIN);
    t.s.mail.quota = 100;
    expect(tick(t.s)).toMatchObject({ sent: 3, deferred: 0 });
    at(20 * MIN);
    expect(tick(t.s)).toMatchObject({ sent: 0 });
    expect(sentTo(t.s)).toEqual(['lead@example.com', 'mint@example.com', 'fon@example.com']);
  });

  it('a claimed mail that did not go is sent by notifyTick even after its run moved past the row (NOTIFY_REDO), once', () => {
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1')]);
    t.s.mail.log = () => void (t.s.mail.quota = 0); // the quota runs out after the first mail
    const r = push(t.s, t.ek, [qt('d1', 'q1')]);
    t.s.mail.log = null;
    expect(qtOf(r)).toMatchObject([{ to: ['หัวหน้า'], later: ['มินท์', 'ฝน'], why: 'quota' }]);
    expect(t.s.props.NOTIFY_REDO).toBe(String(r.seq));
    // a run that read past the row while the push was sending (its position is after the row)
    t.s.props.NOTIFY_SEQ = String(r.seq);
    t.s.mail.quota = 100;
    at(10 * MIN);
    expect(tick(t.s)).toMatchObject({ sent: 2 });
    expect(t.s.props.NOTIFY_REDO).toBeUndefined();
    at(20 * MIN);
    expect(tick(t.s)).toMatchObject({ sent: 0 });
    expect(sentTo(t.s)).toEqual(['lead@example.com', 'mint@example.com', 'fon@example.com']);
  });

  it('never twice with notifyTick: a claim in flight is honoured both ways; one left by an execution that died is retried after 15 minutes', () => {
    // the timer has claimed หัวหน้า's mail and is sending it: the push leaves it alone
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1')]);
    t.s.run('logNotify_', [['qt', 'lead', `qt:q1:${fpH(t.s)}:lead`, fpH(t.s), 'claim']]);
    const r = push(t.s, t.ek, [qt('d1', 'q1')]);
    expect(qtOf(r)).toMatchObject([{ to: ['หัวหน้า', 'มินท์', 'ฝน'], later: [] }]);
    expect(sentTo(t.s)).toEqual(['mint@example.com', 'fon@example.com']);
    // the push claimed มินท์'s and is sending it: the timer leaves it alone (a claim older than 15 minutes it does not)
    const u = crew();
    push(u.s, u.lead, [deal('d1')]);
    push(u.s, u.ek, [qt('d1', 'q1')]);
    u.s.run('logNotify_', [['qt', 'mint', `qt:q1:${fpH(u.s)}:mint`, fpH(u.s), 'claim']]);
    tick(u.s);
    expect(sentTo(u.s)).toEqual(['lead@example.com', 'fon@example.com']);
    // the run keeps its place at that row while the claim is out, so a later run looks at it again
    at(10 * MIN);
    push(u.s, u.ek, [{ k: 'stage/1', v: 'won' }]);
    tick(u.s);
    expect(sentTo(u.s)).toHaveLength(2);
    at(16 * MIN);
    tick(u.s);
    expect(sentTo(u.s)).toEqual(['lead@example.com', 'fon@example.com', 'mint@example.com']);
    at(30 * MIN);
    tick(u.s);
    expect(sentTo(u.s)).toHaveLength(3);
  });

  it('the lock is free while the push mails (a teammate\'s push meanwhile is saved); a busy lock for the log loses nothing and sends nothing twice', () => {
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1')]);
    let release: (() => void) | null = null;
    t.s.mail.log = () => {
      if (release) return;
      expect(call(t.s, t.lead, 'push', { ops: [{ k: 'stage/9', v: 'won' }] })).toMatchObject({ ok: true });
      release = t.s.holdLock(); // then another execution holds the lock while the results are written
    };
    const r = push(t.s, t.ek, [qt('d1', 'q1')]);
    t.s.mail.log = null;
    release!();
    expect(r).toMatchObject({ ok: true, n: 1 });
    expect(qtOf(r)).toMatchObject([{ to: ['หัวหน้า', 'มินท์', 'ฝน'] }]);
    // (the first mail went with the lock free; the others while the other execution held it)
    expect(t.s.mail.calls[0].locked).toBe(false);
    expect(rowsOf(t.s, t.lead).some((x) => x.k === 'stage/9')).toBe(true);
    // the results wait in a Script Property of their own (NOTIFY_PEND_<id>); the next run writes them, removes
    // it and sends nothing again
    expect(pushPend(t.s).map((x) => x[4])).toEqual(['sent', 'sent', 'sent']);
    expect(t.s.props.NOTIFY_PEND).toBeUndefined();
    at(20 * MIN);
    expect(tick(t.s)).toMatchObject({ sent: 0 });
    expect(logOf(t.s).filter((x) => x.kind === 'qt' && x.result === 'sent')).toHaveLength(3);
    expect(t.s.mail.sent).toHaveLength(3);
    expect(pushPend(t.s)).toEqual([]);
  });

  it('a push\'s results waiting for the log survive a run that clears its own: a run that read none of them leaves them, nobody is mailed twice', () => {
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1'), deal('d2')]);
    // an earlier run's rows wait in NOTIFY_PEND (the lock was busy for its log)
    t.s.props.NOTIFY_PEND = JSON.stringify([['qt', 'x', 'qt:old:1:x', '1', 'sent']]);
    // the run has read the Script Properties; before it takes the lock to write that pend, a push mails a quotation
    // while another execution holds the lock, so the push's results wait too
    t.s.beforeLock(() => {
      let release: (() => void) | null = null;
      t.s.mail.log = () => void (release ||= t.s.holdLock());
      expect(qtOf(push(t.s, t.ek, [qt('d2', 'q2')]))).toMatchObject([{ to: ['หัวหน้า', 'มินท์', 'ฝน'] }]);
      t.s.mail.log = null;
      release!();
    });
    tick(t.s);
    // the run cleared what it logged (NOTIFY_PEND), not the push's rows it never read
    expect(t.s.props.NOTIFY_PEND).toBeUndefined();
    expect(pushPend(t.s).map((x) => [x[1], x[4]])).toEqual([['lead', 'sent'], ['mint', 'sent'], ['fon', 'sent']]);
    for (const m of [10, 20, 30, 40]) {
      at(m * MIN);
      tick(t.s);
    }
    expect(sentTo(t.s)).toEqual(['lead@example.com', 'mint@example.com', 'fon@example.com']);
    expect(logOf(t.s).filter((x) => x.key.startsWith('qt:q2:')).map((x) => [x.u, x.result])).toEqual([['lead', 'claim'], ['mint', 'claim'], ['fon', 'claim'], ['lead', 'sent'], ['mint', 'sent'], ['fon', 'sent']]);
    expect(pushPend(t.s)).toEqual([]);
  });

  it('only what the account may store, and only quotations in the check: refused ops, a viewer, the team code, other documents, an import', () => {
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1'), deal('d2', { jobStatus: 'closed' })]);
    // a coordinator without แนบเอกสาร: the op is refused, nothing stored, nobody mailed
    const coord = String(call(t.s, t.lead, 'role_save', { n: 'ประสานงาน', c: ones(['view.sales', 'view.plan', 'edit.cust', 'edit.task', 'notify.mail']) }).id);
    const co = member(t.s, t.lead, 'coord', 'ประสาน', coord);
    const denied = call(t.s, co, 'push', { ops: [qt('d1', 'qx')] });
    expect(denied).toMatchObject({ ok: true, denied: ['ddoc/d1/qx'] });
    expect(denied.qt).toBeUndefined();
    expect(call(t.s, t.pla, 'push', { ops: [qt('d1', 'qv')] })).toMatchObject({ ok: false, error: 'forbidden' });
    // documents outside the check say nothing
    const r = push(t.s, t.ek, [qt('d2', 'closed'), qt('d1', 'inv', { kind: 'invoice', target: 'actual', stage: 'PAY1' }), qt('d1', 'other', { stage: 'FOLLOW1' }), qt('d1', 'none', { target: 'none' })]);
    expect(r.qt).toBeUndefined();
    // confirmed 3 days ago and synced only now: not news
    at(3 * DAY);
    expect(qtOf(push(t.s, t.ek, [qt('d1', 'late', { at: iso(), cAt: iso() })]))).toMatchObject([{ id: 'late', why: 'old', to: [] }]);
    // an import: nobody is mailed, the timer logs it
    at(3 * DAY + MIN);
    const imp = push(t.s, t.ek, Array.from({ length: 21 }, (_, i) => qt('d1', 'imp' + i)));
    expect(qtOf(imp).map((x) => x.why)).toEqual(Array(21).fill('bulk'));
    tick(t.s);
    expect(t.s.mail.sent).toEqual([]);
    expect(logOf(t.s).filter((x) => x.result === 'skipped-bulk')).toHaveLength(21);
    // the team code (no accounts) never mails from a push
    const legacy = mk({ teamKey: 'test-key-123' });
    legacy.run('setupNotify');
    const lr = legacy.post({ action: 'push', key: 'test-key-123', cv: 5, ops: [deal('d1'), qt('d1', 'q1')] });
    expect(lr).toMatchObject({ ok: true });
    expect(lr.qt).toBeUndefined();
    expect(legacy.mail.sent).toEqual([]);
  });

  it('a quotation that enters the check only now (its amount confirmed later) is new to the checkers, not an edit', () => {
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1')]);
    expect(push(t.s, t.ek, [qt('d1', 'q1', { amount: null, target: 'none' })]).qt).toBeUndefined();
    at(5 * MIN);
    const r = push(t.s, t.ek, [qt('d1', 'q1')]);
    expect(qtOf(r)).toMatchObject([{ what: 'new', to: ['หัวหน้า', 'มินท์', 'ฝน'] }]);
    expect(subjects(t.s)).toEqual(Array(3).fill('ใบเสนอราคาใหม่รอตรวจ: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021 | 101,650 บาท'));
    expect(t.s.mail.sent[0].body).not.toContain('แก้');
    // the timer words it the same way
    const u = crew();
    push(u.s, u.lead, [deal('d1')]);
    push(u.s, u.ek, [qt('d1', 'q1', { amount: null, target: 'none' })]);
    tick(u.s);
    at(5 * MIN);
    push(u.s, u.ek, [qt('d1', 'q1')]);
    at(10 * MIN);
    tick(u.s);
    expect(subjects(u.s)).toEqual(Array(3).fill('ใบเสนอราคาใหม่รอตรวจ: บริษัท ดูราฟลอร์ จำกัด | QT-2569-021 | 101,650 บาท'));
  });

  it('with "the attacher may check their own" on: nobody else to mail is "self", not "nochk"; whoever changed it is never mailed about it', () => {
    at(0);
    const s = mk();
    const lead = s.bootstrapAdmin({ u: 'mkorn', name: 'มกร', pw: 'lead-password-1' });
    const ek = member(s, lead, 'eak', 'เอก', 'sales');
    verify(s, lead, 'owner2@example.com');
    push(s, lead, [{ k: 'scfg/notify.cfg', v: { site: SITE, self: true } }, deal('d1'), deal('d2')]);
    s.mail.sent.length = 0;
    // the admin, the only checker, attaches: he may check it himself
    const r = push(s, lead, [qt('d1', 'q1', { by: 'มกร' })]);
    expect(qtOf(r)).toMatchObject([{ to: [], bell: [], why: 'self' }]);
    expect(call(s, lead, 'qt_check', { k: 'ddoc/d1/q1', st: 'ok', fp: fp() })).toMatchObject({ ok: true });
    // sales edits the admin's quotation: the admin (who attached it) may check it; no mail to anyone
    at(MIN);
    push(s, lead, [qt('d2', 'q2', { by: 'มกร', docNo: 'QT-2' })]);
    at(2 * MIN);
    expect(qtOf(push(s, ek, [qt('d2', 'q2', { by: 'มกร', docNo: 'QT-2', amount: 9000 })]))).toMatchObject([{ what: 'edit', to: [], why: 'self' }]);
    // the timer logs the same reason, and mails nobody
    at(10 * MIN);
    tick(s);
    expect(s.mail.sent).toEqual([]);
    expect(logOf(s).filter((x) => x.result.startsWith('none:')).map((x) => x.result)).toEqual(['none:self', 'none:self', 'none:self']); // q1, q2, q2 as edited
    // turned off: the same case is "nochk" again
    push(s, lead, [{ k: 'scfg/notify.cfg', v: { site: SITE, self: false } }]);
    at(11 * MIN);
    expect(qtOf(push(s, lead, [qt('d1', 'q3', { by: 'มกร', docNo: 'QT-3' })]))).toMatchObject([{ why: 'nochk' }]);
    // a checker who corrects someone else's quotation is not mailed about it, now or by the timer (self on)
    const t = crew({ now: true });
    push(t.s, t.lead, [{ k: 'scfg/notify.cfg', v: { site: SITE, self: true } }, deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1', { at: iso(0), cAt: iso(0) })]);
    at(20 * MIN);
    const n = t.s.mail.sent.length;
    const e = push(t.s, t.mint, [qt('d1', 'q1', { at: iso(0), cAt: iso(20 * MIN), amount: 95000 })]);
    expect(qtOf(e)).toMatchObject([{ what: 'edit', to: ['หัวหน้า', 'ฝน'], bell: ['หัวหน้า', 'ฝน'] }]);
    expect(sentTo(t.s).slice(n)).toEqual(['lead@example.com', 'fon@example.com']);
    const v = crew();
    push(v.s, v.lead, [{ k: 'scfg/notify.cfg', v: { site: SITE, self: true } }, deal('d1')]);
    push(v.s, v.mint, [qt('d1', 'q1', { by: 'เอก' })]);
    at(25 * MIN);
    tick(v.s);
    expect(sentTo(v.s).sort()).toEqual(['fon@example.com', 'lead@example.com']);
  });

  it('an edit of a quotation in the check is news even days later; NOTIFY_NOW "0" leaves the mail to the timer', () => {
    const t = crew({ now: true });
    push(t.s, t.lead, [deal('d1')]);
    push(t.s, t.ek, [qt('d1', 'q1', { at: iso(0), cAt: iso(0) })]);
    expect(t.s.mail.sent).toHaveLength(3);
    at(3 * DAY);
    const r = push(t.s, t.ek, [qt('d1', 'q1', { at: iso(0), cAt: iso(0), docDate: '2026-10-13' })]);
    expect(qtOf(r)).toMatchObject([{ what: 'edit', to: ['หัวหน้า', 'มินท์', 'ฝน'], why: '' }]);
    expect(t.s.mail.sent[3].body).toContain('แก้ลงวันที่ จาก 12 ต.ค. 2569 เป็น 13 ต.ค. 2569');
    // turned off by the owner: the reply says the timer sends it, and it does
    t.s.props.NOTIFY_NOW = '0';
    at(3 * DAY + MIN);
    const r2 = push(t.s, t.ek, [qt('d1', 'q1', { at: iso(0), cAt: iso(0), docDate: '2026-10-14' })]);
    expect(qtOf(r2)).toMatchObject([{ to: [], later: ['หัวหน้า', 'มินท์', 'ฝน'], why: 'timer' }]);
    expect(t.s.mail.sent).toHaveLength(6);
    at(3 * DAY + 10 * MIN);
    expect(tick(t.s)).toMatchObject({ sent: 3 });
    expect(t.s.mail.sent[6].subject).toMatch(/^ใบเสนอราคาแก้ไขรอตรวจ: /);
    expect(call(t.s, t.lead, 'notify_status')).toMatchObject({ now: 0, recent: expect.arrayContaining([{ at: expect.any(String), doc: 'q1', u: 'fon', result: 'sent' }]) });
  });
});

// ------------------------------------------------------------------ notifyTick: requests

describe('notifyTick: permission requests to the admins', () => {
  it('each admin with a verified address gets one mail per request; the requester and other accounts none', () => {
    const t = crew();
    const lead2 = member(t.s, t.lead, 'boss2', 'รองหัวหน้า', 'admin');
    verify(t.s, lead2, 'boss2@example.com');
    t.s.mail.sent.length = 0;
    expect(call(t.s, t.ek, 'req_send', { k: 'caps', caps: ['qt.check'], note: 'ช่วยตรวจใบเสนอราคาช่วงหัวหน้าลา', until: '2026-10-31' })).toMatchObject({ ok: true });
    tick(t.s);
    expect(t.s.mail.sent.map((m) => [m.to, m.subject]).sort()).toEqual([
      ['boss2@example.com', 'คำขอสิทธิ์จาก เอก: ขอสิทธิ์ ตรวจ/อนุมัติใบเสนอราคา'],
      ['lead@example.com', 'คำขอสิทธิ์จาก เอก: ขอสิทธิ์ ตรวจ/อนุมัติใบเสนอราคา'],
    ]);
    expect(t.s.mail.sent[0].htmlBody).toContain('ช่วยตรวจใบเสนอราคาช่วงหัวหน้าลา');
    expect(t.s.mail.sent[0].htmlBody).toContain('ถึง 31 ต.ค. 2569');
    at(10 * MIN);
    tick(t.s);
    expect(t.s.mail.sent).toHaveLength(2);
    // an admin's own request does not exist; a role request names the role
    expect(call(t.s, t.pla, 'req_send', { k: 'role', role: 'sales', note: 'ขอแก้ข้อมูลลูกค้า' })).toMatchObject({ ok: true });
    tick(t.s);
    expect(t.s.mail.sent.slice(2).map((m) => m.subject)).toEqual(Array(2).fill('คำขอสิทธิ์จาก ปลา: ขอบทบาท พนักงานขาย'));
  });
});

// ------------------------------------------------------------------ notifyTick: the digest

describe('notifyTick: the weekday digest "สรุปวันนี้"', () => {
  /** The team with the demo's money and appointments (screen 02), on Monday 12 Oct. */
  function demo() {
    const t = crew();
    push(t.s, t.lead, [
      deal('d1', { client: 'บริษัท ไทยออยล์ เอนเนอร์ยี่ จำกัด', resp: 'เอก' }),
      { k: 'dstep/d1/CLOSED DEAL', v: { d: '2026-09-01', n: 'YES' } },
      { k: 'dpay/d1/PAY1', v: { amt: 80250, due: '2026-10-08' } }, // late 4 days
      { k: 'dpay/d1/PAY2', v: { amt: 49000, due: '2026-10-15' } }, // due in 3 days
      deal('d2', { client: 'บริษัท เบทาโกร ฟู้ด จำกัด', resp: 'มินท์' }),
      { k: 'dstep/d2/CLOSED DEAL', v: { d: '2026-09-20', n: 'YES' } },
      { k: 'dpay/d2/PAY1', v: { amt: 12000, rel: 22 } }, // 20 Sep + 22 days = today
      deal('d3', { client: 'บริษัท ปิดงานแล้ว จำกัด', resp: 'เอก', jobStatus: 'closed' }),
      { k: 'dstep/d3/CLOSED DEAL', v: { d: '2026-08-01', n: 'YES' } },
      { k: 'dpay/d3/PAY1', v: { amt: 5000, due: '2026-10-11' } }, // a closed job still owing, late 1 day
      deal('d4', { client: 'บริษัท ไม่ได้งาน จำกัด', resp: 'เอก' }),
      { k: 'dstep/d4/CLOSED DEAL', v: { d: '2026-09-01', n: 'NO' } },
      { k: 'dpay/d4/PAY1', v: { amt: 7000, due: '2026-10-09' } },
      deal('d5', { client: 'บริษัท ซากิโนมิยะ ประเทศไทย จำกัด', resp: 'หัวหน้า' }),
      { k: 'dstep/d5/FOLLOW1', v: { d: '2026-10-13', n: '' } }, // a planned follow-up tomorrow
      { k: 'dstep/d5/QUOTATION', v: { d: '2026-10-12', n: 'ใบเสนอราคา QT-2569-021 · ส่งแล้ว' } }, // recorded today: done, not to do
      { k: 'owner/101', v: 'เอก' },
      { k: 'task/t1', v: { gid: 101, title: 'บริษัท ฝาจีบ จำกัด (มหาชน)', type: 'call', date: '2026-10-12', time: '', note: 'ตามผลบอร์ด', done: false } },
      { k: 'task/t2', v: { gid: 101, title: 'บริษัท ฝาจีบ จำกัด (มหาชน)', type: 'call', date: '2026-10-09', time: '14:00', note: 'โทรตามใบเสนอราคา', done: false } },
      { k: 'task/t3', v: { gid: 101, title: 'บริษัท ฝาจีบ จำกัด (มหาชน)', type: 'meet', date: '2026-10-12', time: '10:00', note: 'ทำแล้ว', done: true } },
    ]);
    push(t.s, t.ek, [qt('d5', 'q5', { at: iso(-H), cAt: iso(-H) })]);
    tick(t.s); // the quotation mails
    t.s.mail.sent.length = 0;
    return t;
  }
  const digest = (t: Crew, u: string) => t.s.mail.sent.find((m) => m.to === u + '@example.com' && m.subject.startsWith('สรุปวันนี้'));

  it('goes out at each person\'s time, once a day, weekdays only, and not when there is nothing', () => {
    const t = demo();
    call(t.s, t.mint, 'notify_me', { t: '08:00' });
    at(85 * MIN); // 07:25
    tick(t.s);
    expect(t.s.mail.sent).toEqual([]);
    at(95 * MIN); // 07:35
    tick(t.s);
    // ปลา (viewer): no notify.mail; มินท์: 08:00
    expect(t.s.mail.sent.map((m) => m.to).sort()).toEqual(['ek@example.com', 'fon@example.com', 'lead@example.com']);
    at(105 * MIN);
    tick(t.s);
    expect(t.s.mail.sent).toHaveLength(3);
    at(125 * MIN); // 08:05
    tick(t.s);
    expect(t.s.mail.sent.map((m) => m.to)).toContain('mint@example.com');
    // Saturday: none
    t.s.mail.sent.length = 0;
    at(5 * DAY + 95 * MIN);
    tick(t.s);
    expect(t.s.mail.sent.filter((m) => m.subject.startsWith('สรุปวันนี้'))).toEqual([]);
    // nothing to say: no mail, logged as empty
    const q = crew();
    at(95 * MIN);
    tick(q.s);
    expect(q.s.mail.sent).toEqual([]);
    expect(logOf(q.s).filter((r) => r.kind === 'dg').map((r) => r.result)).toEqual(Array(4).fill('empty'));
  });

  it('the whole team for an admin: quotations to check, instalments late / today / soon with the total, appointments (screen 02)', () => {
    const t = demo();
    at(95 * MIN);
    tick(t.s);
    const m = digest(t, 'lead')!;
    expect(m.subject).toBe('สรุปวันนี้ จ. 12 ต.ค.: รอตรวจ 1 | งวดเงิน 4 | นัดหมาย 3');
    const h = m.htmlBody!;
    expect(h).toContain('สรุปวันนี้ | จันทร์ 12 ต.ค. 2569');
    expect(h).toContain('สวัสดีตอนเช้า หัวหน้า | งานของทั้งทีม');
    expect(h).toContain('QT-2569-021 | เอก แนบ 12 ต.ค.');
    expect(h).toContain('รวม 146,250 บาท'); // 80,250 + 5,000 + 12,000 + 49,000
    expect(h).toContain('PAY1 | ครบกำหนด 8 ต.ค. | เอก');
    expect(h).toContain('เลยกำหนด 4 วัน');
    expect(h).toContain('บริษัท ปิดงานแล้ว จำกัด'); // still owing after the job was closed
    expect(h).toContain('ครบกำหนดวันนี้');
    expect(h).toContain('PAY2 | ครบกำหนด พฤ. 15 ต.ค. | เอก');
    expect(h).toContain('ถึงกำหนด 3 วัน');
    expect(h).not.toContain('ไม่ได้งาน');
    expect(h).toContain('โทร | ตามผลบอร์ด | เอก');
    // (an older stage's planned follow-up, named as the web app's steps name it: FOLLOW1 → FOLLOW)
    expect(h).toContain('FOLLOW ติดตามผล | หัวหน้า');
    expect(h).not.toContain('FOLLOW1');
    expect(h).not.toContain('QUOTATION'); // the stage written today is done
    expect(h).toContain('เกินกำหนด 3 วัน');
    expect(h).not.toContain('ทำแล้ว');
    expect(h).toContain(SITE + '#go=deal&amp;id=d1');
    expect(h).toContain(SITE + '#go=plan&amp;d=2026-10-09');
    expect(m.body).toContain('งวดเงิน 4 รายการ รวม 146,250 บาท');
  });

  it('the five steps: planned CONTACT / FOLLOW (what builds since then write) are listed, named as the web app names them', () => {
    // review: stepsDue_ kept only the stored list's stages (CALL1 … PAY2), so a call or a follow-up planned with a
    // build of the five steps (dstep/<deal>/CONTACT, FOLLOW) never reached the digest
    const t = crew();
    push(t.s, t.lead, [
      deal('d1', { client: 'บริษัท เก่าหนึ่ง จำกัด', resp: 'เอก' }),
      { k: 'dstep/d1/FOLLOW1', v: { d: '2026-10-13', n: '' } }, // an older tab's planned follow-up
      deal('d2', { client: 'บริษัท ใหม่สอง จำกัด', resp: 'เอก' }),
      { k: 'dstep/d2/FOLLOW', v: { d: '2026-10-13', n: '' } },
      deal('d3', { client: 'บริษัท ใหม่สาม จำกัด', resp: 'เอก' }),
      { k: 'dstep/d3/CONTACT', v: { d: '2026-10-12', n: '' } },
      deal('d4', { client: 'บริษัท เก่าสี่ จำกัด', resp: 'เอก' }),
      { k: 'dstep/d4/CALL2', v: { d: '2026-10-12', n: '' } },
      // both stores of one step planned for the same day: listed once
      deal('d5', { client: 'บริษัท สองที่ จำกัด', resp: 'เอก' }),
      { k: 'dstep/d5/CALL2', v: { d: '2026-10-13', n: '' } },
      { k: 'dstep/d5/CONTACT', v: { d: '2026-10-13', n: 'นัดโทร' } },
      // done today (a note): not to do; a stage nobody reads: not listed
      deal('d6', { client: 'บริษัท ทำแล้ว จำกัด', resp: 'เอก' }),
      { k: 'dstep/d6/CONTACT', v: { d: '2026-10-12', n: 'โทรแล้ว' } },
      { k: 'dstep/d6/WHATEVER', v: { d: '2026-10-13', n: '' } },
      // a plan of one instalment: "PAY", as the web app names it
      deal('d7', { client: 'บริษัท งวดเดียว จำกัด', resp: 'เอก' }),
      { k: 'dstep/d7/CLOSED DEAL', v: { d: '2026-09-01', n: 'YES' } },
      { k: 'dpay/d7/PAY1', v: { amt: 5000, due: '2026-10-14' } },
    ]);
    call(t.s, t.lead, 'notify_me', { t: '07:30' });
    push(t.s, t.lead, [{ k: 'scfg/notify.cfg', v: { site: SITE, appt: 'today+1' } }]);
    at(95 * MIN);
    tick(t.s);
    const m = digest(t, 'lead')!;
    expect(m.subject).toBe('สรุปวันนี้ จ. 12 ต.ค.: งวดเงิน 1 | นัดหมาย 5');
    const h = m.htmlBody!;
    for (const c of ['เก่าหนึ่ง', 'ใหม่สอง', 'ใหม่สาม', 'เก่าสี่', 'สองที่']) expect(h).toContain('บริษัท ' + c + ' จำกัด');
    expect(h).not.toContain('ทำแล้ว จำกัด');
    expect(h).toContain('FOLLOW ติดตามผล | เอก');
    expect(h).toContain('CONTACT ติดต่อประสานงาน | เอก');
    expect(h).not.toMatch(/CALL2|FOLLOW1|WHATEVER/);
    expect(h.split('บริษัท สองที่ จำกัด').length - 1).toBe(1);
    expect(h).toContain('PAY | ครบกำหนด พ. 14 ต.ค. | เอก');
    expect(m.body).toContain('- บริษัท ใหม่สอง จำกัด | FOLLOW | 13 ต.ค.');
    expect(m.body).toContain('- บริษัท งวดเดียว จำกัด | PAY | ครบกำหนด 14 ต.ค.');
  });

  it('own work only for sales (scope mine), no quotation section without qt.check; the team scope on request', () => {
    const t = demo();
    at(95 * MIN);
    tick(t.s);
    const m = digest(t, 'ek')!;
    expect(m.subject).toBe('สรุปวันนี้ จ. 12 ต.ค.: งวดเงิน 3 | นัดหมาย 2');
    expect(m.htmlBody).not.toContain('เบทาโกร');
    expect(m.htmlBody).not.toContain('ใบเสนอราคารอตรวจ');
    expect(m.htmlBody).toContain('สวัสดีตอนเช้า เอก | งานที่ฉันรับผิดชอบ');
    // fon checks quotations, scope mine: only the quotations section matters to her
    expect(digest(t, 'fon')!.subject).toBe('สรุปวันนี้ จ. 12 ต.ค.: รอตรวจ 1');
    call(t.s, t.ek, 'notify_me', { sc: 'team' });
    at(DAY + 95 * MIN);
    t.s.mail.sent.length = 0;
    tick(t.s);
    expect(digest(t, 'ek')!.htmlBody).toContain('เบทาโกร');
  });

  it('own work is every job one is on: ผู้ดูแลรอง get its instalments and steps too, the row names everyone; an old job\'s one text is its names', () => {
    const t = demo();
    push(t.s, t.lead, [
      deal('d2', { client: 'บริษัท เบทาโกร ฟู้ด จำกัด', resp: 'มินท์', co: ['เอก'] }), // เอก is one of the others now
      deal('d5', { client: 'บริษัท ซากิโนมิยะ ประเทศไทย จำกัด', resp: 'หัวหน้า, เอก' }), // saved before ผู้ดูแลรอง
    ]);
    at(95 * MIN);
    tick(t.s);
    const m = digest(t, 'ek')!;
    expect(m.subject).toBe('สรุปวันนี้ จ. 12 ต.ค.: งวดเงิน 4 | นัดหมาย 3');
    expect(m.htmlBody).toContain('| มินท์, เอก</');
    expect(m.htmlBody).toContain('| หัวหน้า, เอก</');
  });

  it('late instalments: every day, Mondays and the first late day, or the first late day only', () => {
    const t = demo();
    const late = (mode: string, day: number) => {
      push(t.s, t.lead, [{ k: 'scfg/notify.cfg', v: { site: SITE, late: mode } }]);
      at(day * DAY + 95 * MIN);
      t.s.mail.sent.length = 0;
      tick(t.s);
      const h = digest(t, 'lead')?.htmlBody || '';
      // ไทยออยล์ PAY1 was due on the 8th, the closed job's PAY1 on the 11th
      return ['ครบกำหนด 8 ต.ค.', 'ครบกำหนด 11 ต.ค.'].filter((x) => h.includes(x));
    };
    expect(late('once', 0)).toEqual(['ครบกำหนด 11 ต.ค.']); // Monday: only what became late since Friday's digest
    expect(late('mon', 1)).toEqual([]); // Tuesday: both have been late for days
    expect(late('daily', 2)).toEqual(['ครบกำหนด 8 ต.ค.', 'ครบกำหนด 11 ต.ค.']);
    expect(late('mon', 7)).toEqual(['ครบกำหนด 8 ต.ค.', 'ครบกำหนด 11 ต.ค.']); // the next Monday
  });

  it('waits when the day\'s quota is down to the reserve; quotations still go out; sent on a later run', () => {
    const t = demo();
    at(95 * MIN);
    t.s.mail.quota = 5;
    push(t.s, t.ek, [qt('d5', 'q6', { docNo: 'QT-2569-040', at: iso(95 * MIN), cAt: iso(95 * MIN) })]);
    const r = tick(t.s);
    // the three checkers got the new quotation; the four digests wait
    expect(r).toMatchObject({ ok: 1, sent: 3, deferred: 4, err: 'quota' });
    expect(t.s.mail.sent.map((m) => m.subject)).toEqual(Array(3).fill(expect.stringContaining('QT-2569-040')));
    expect(logOf(t.s).at(-1)).toMatchObject({ kind: 'quota', key: 'quota:2026-10-12' });
    t.s.mail.quota = 100;
    at(105 * MIN);
    expect(tick(t.s)).toMatchObject({ ok: 1, sent: 4, deferred: 0 });
    expect(t.s.mail.sent.slice(3).every((m) => m.subject.startsWith('สรุปวันนี้'))).toBe(true);
    expect(call(t.s, t.lead, 'notify_status')).toMatchObject({ last: { sent: 4, err: '' } });
  });

  it('the reminder about an hour before a timed appointment, once, for whoever chose it', () => {
    const t = demo();
    call(t.s, t.ek, 'notify_me', { on: { pre: 1, dg: 0 } });
    push(t.s, t.lead, [{ k: 'task/t9', v: { gid: 101, title: 'บริษัท ฝาจีบ จำกัด (มหาชน)', type: 'meet', date: '2026-10-12', time: '11:00', note: 'นำเสนอ', done: false } }]);
    at(3 * H + 45 * MIN); // 09:45: 75 minutes before
    tick(t.s);
    expect(t.s.mail.sent.filter((m) => m.to === 'ek@example.com')).toEqual([]);
    at(3 * H + 55 * MIN); // 09:55
    tick(t.s);
    expect(t.s.mail.sent.filter((m) => m.to === 'ek@example.com').map((m) => m.subject)).toEqual(['อีกประมาณ 1 ชั่วโมง: บริษัท ฝาจีบ จำกัด (มหาชน) 11:00 น.']);
    at(4 * H + 5 * MIN);
    tick(t.s);
    expect(t.s.mail.sent.filter((m) => m.to === 'ek@example.com')).toHaveLength(1);
  });

  it('with reminders on, a run reads the whole sheet only when an appointment of today is about an hour away, or new ones came in', () => {
    const t = crew();
    for (const k of ['lead', 'mint', 'fon'] as const) call(t.s, t[k], 'notify_me', { on: { dg: 0 } });
    call(t.s, t.ek, 'notify_me', { on: { pre: 1, dg: 0 } });
    const sh = t.s.sheet()! as unknown as { getRange: (r: number, c: number, nr: number, nc: number) => unknown };
    const orig = sh.getRange.bind(sh);
    let reads: boolean[] = []; // one per whole read: was the lock held
    sh.getRange = (r, c, nr, nc) => {
      if (r === 2 && c === 1 && nc === 6) {
        let held = false;
        try {
          t.s.holdLock()();
        } catch {
          held = true;
        }
        reads.push(held);
      }
      return orig(r, c, nr, nc);
    };
    const run = (ms: number) => {
      at(ms);
      reads = [];
      tick(t.s);
      return reads;
    };
    expect(run(10 * MIN)).toEqual([true]); // nothing known yet: read once
    expect(run(20 * MIN)).toEqual([]);
    expect(run(30 * MIN)).toEqual([]);
    push(t.s, t.lead, [{ k: 'task/t9', v: { gid: 101, title: 'บริษัท ฝาจีบ จำกัด (มหาชน)', type: 'meet', date: '2026-10-12', time: '11:00', note: '', done: false } }, { k: 'owner/101', v: 'เอก' }]);
    expect(run(40 * MIN)).toEqual([true]); // a new appointment
    expect(run(50 * MIN)).toEqual([]);
    expect(run(3 * H + 45 * MIN)).toEqual([]); // 09:45: 75 minutes before
    expect(run(3 * H + 55 * MIN)).toEqual([true]); // 09:55: due
    expect(t.s.mail.sent.filter((m) => m.to === 'ek@example.com').map((m) => m.subject)).toEqual(['อีกประมาณ 1 ชั่วโมง: บริษัท ฝาจีบ จำกัด (มหาชน) 11:00 น.']);
    expect(run(4 * H + 15 * MIN)).toEqual([]); // 10:15: past the window
    // another person turns reminders on: the times are read again once
    call(t.s, t.mint, 'notify_me', { on: { pre: 1 } });
    expect(run(4 * H + 25 * MIN)).toEqual([true]);
    expect(run(4 * H + 35 * MIN)).toEqual([]);
    sh.getRange = orig;
    expect(t.s.mail.sent.filter((m) => m.to === 'ek@example.com')).toHaveLength(1);
  });

  it('without a site address the mails still go out, without links or the logo', () => {
    const t = demo();
    push(t.s, t.lead, [{ k: 'scfg/notify.cfg', v: { sender: 'ทีมขาย GCC' } }]);
    at(95 * MIN);
    tick(t.s);
    const m = digest(t, 'lead')!;
    expect(m.name).toBe('ทีมขาย GCC');
    expect(m.htmlBody).not.toMatch(/href=|<img/);
  });
});

// ------------------------------------------------------------------ parity with sales.ts

describe('parity: Code.gs payDue_ / lineView_ = sales.ts payDue / lineView', () => {
  /** A small seeded generator, so a failure can be replayed. */
  function rng(seed: number) {
    let a = seed >>> 0;
    const next = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pick = <T,>(l: T[]) => l[Math.floor(next() * l.length)];
    const day = (base: string, span: number) => {
      const d = new Date(base + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() + Math.floor(next() * (2 * span + 1)) - span);
      return d.toISOString().slice(0, 10);
    };
    return { next, pick, day };
  }
  const emptyCrm = (): Crm => ({ stages: {}, notes: {}, tasks: [], watch: [], owners: {}, team: [], log: {} });

  /** One random tracker as sync rows: deals, results, plans, documents, the stage list. */
  function caseOf(seed: number) {
    const R = rng(seed);
    const today = R.day('2026-10-12', 60);
    const rows: { k: string; v: unknown }[] = [];
    rows.push({ k: 'scfg/stages', v: R.pick([DEFAULT_STAGES, [...DEFAULT_STAGES, 'PAY3'], ['CALL1', 'QUOTATION', 'CLOSED DEAL', 'PAY1'], ['CALL1', 'PAY1'], DEFAULT_STAGES]) });
    const n = 1 + Math.floor(R.next() * 6);
    for (let i = 0; i < n; i++) {
      const id = 'd' + i;
      rows.push({ k: 'deal/' + id, v: { client: R.pick(['ก บริษัท', 'ข บริษัท', 'ก บริษัท', '', 'ABC Co']), resp: R.pick(['เอก', 'มินท์']), jobStatus: R.pick(['open', 'open', 'closed']), at: '2026-01-0' + (1 + (i % 9)) + 'T00:00:00Z' } });
      rows.push({ k: `dstep/${id}/CLOSED DEAL`, v: { d: R.pick([R.day(today, 90), '', 'bad']), n: R.pick(['YES', 'yes ', 'YES', 'NO', 'รอผู้บริหาร', '']) } });
      const lines = Math.floor(R.next() * 5);
      for (let j = 0; j < lines; j++) {
        const stage = R.pick(['PAY1', 'PAY2', 'PAY3', 'PAY10', 'PAYX', 'PAY2']);
        // several amounts by hand, some with a document as their receipt, one now and then not readable
        const ps = Array.from({ length: R.pick([0, 0, 1, 2, 3]) }, () => ({
          id: R.pick(['h', 'p1', 'p2', 'p3', 'no good']), d: R.pick([R.day(today, 20), R.day(today, 20), '']), amt: R.pick([3000, 5000.25, 7000, '2500', null, -1]), ...(R.next() < 0.4 ? { doc: R.pick([`a${j}`, 'gone']) } : {}),
        }));
        const kept = ps.filter((x, i) => x.id !== 'no good' && x.d && x.amt != null && +x.amt >= 0 && ps.findIndex((z) => z.id === x.id && z.d && z.amt != null && +z.amt >= 0) === i);
        // the day and the sum such a list is written with, most of the time
        const said = kept.length && R.next() < 0.8 ? { rcv: kept.map((x) => x.d).sort().at(-1), got: kept.reduce((a, x) => a + (x.doc && R.next() < 0.5 ? 0 : +x.amt!), 0) } : {};
        rows.push({
          k: `dpay/${id}/${stage}`,
          v: {
            amt: R.pick([10000, 53500.5, null, '20000', -5, 0, 7777]),
            pct: R.pick([null, 50]),
            due: R.pick([R.day(today, 30), R.day(today, 5), '', 'soon', R.day(today, 400)]),
            rel: R.pick([null, 0, 30, 15, 1.5, 900, '7']),
            rcv: R.pick(['', '', R.day(today, 20)]),
            got: R.pick([null, null, 5000, 10000, 0]),
            full: R.pick([false, true, 'yes']),
            fullAt: R.pick([null, 5000, 10000]),
            add: R.pick([false, true]),
            ...(ps.length ? { parts: ps } : {}),
            ...said,
          },
        });
        if (R.next() < 0.4)
          rows.push({
            k: `ddoc/${id}/a${j}`,
            v: { kind: R.pick(['invoice', 'receipt', 'quotation']), target: R.pick(['actual', 'actual', 'forecast', 'none', 'bogus']), amount: R.pick([10000, 3000, null, '2500', 'x']), stage, at: '2026-0' + (1 + j) + '-01T00:00:00Z', name: 'a.pdf', size: 1 },
          });
      }
      // later rows: deletions, and records that can't be read (the one before stays)
      if (R.next() < 0.15) rows.push({ k: `dpay/${id}/PAY1`, v: null });
      if (R.next() < 0.1) rows.push({ k: `ddoc/${id}/a0`, v: null });
      if (R.next() < 0.1) rows.push({ k: 'deal/' + id, v: 'not a record' });
      if (R.next() < 0.1) rows.push({ k: `dpay/${id}/PAY2`, v: [1, 2] });
      if (R.next() < 0.08) rows.push({ k: `dstep/${id}/CLOSED DEAL`, v: null });
      if (R.next() < 0.05) rows.push({ k: 'deal/' + id, v: null });
    }
    if (R.next() < 0.3) rows.push({ k: 'scfg/stages', v: 'not a list' });
    return { rows, today, from: R.pick(['', today, R.day(today, 10)]), to: R.day(today, 40) };
  }

  it('the same instalments, statuses, amounts and order on 200 random trackers', () => {
    const s = mk();
    let lines = 0, due = 0, several = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const c = caseOf(seed);
      // the web app: rows applied the way a pull applies them
      const sh: SharedState = { crm: emptyCrm(), contacts: {}, dec: {}, sales: emptySales(), custom: {}, people: {} };
      const fx = noEffects();
      const rows: SyncRow[] = c.rows.map((r, i) => ({ seq: i + 1, k: r.k, v: r.v, del: r.v == null, by: 'x', at: '' }));
      rows.forEach((row) => applyRow(sh, row, fx));
      const S = sh.sales;
      const deals = Object.keys(S.deals).sort().map((id) => S.deals[id]);
      // Code.gs: the same rows, the latest of each key
      const G = s.run<Record<string, unknown> & { deals: Record<string, Deal> }>('salesOf_', rows);
      const gDeals = Object.keys(G.deals).sort().map((id) => G.deals[id]);
      const pick = (l: { deal: { id: string }; line: { stage: string; due: string; status: string; left: number; lateDays: number; amt: number; got: number } }[]) =>
        l.map((e) => [e.deal.id, e.line.stage, e.line.due, e.line.status, e.line.left, e.line.lateDays, e.line.amt, e.line.got]);
      const want = pick(payDue(S, deals, c.from, c.to, c.today));
      expect([seed, pick(s.run('payDue_', G, gDeals, c.from, c.to, c.today))]).toEqual([seed, want]);
      due += want.length;
      // every line of every plan, paid and cancelled ones included
      for (const d of deals) {
        const pl = planLines(S, d) || [];
        const gl = s.run<{ stage: string }[] | null>('planLines_', G, G.deals[d.id]) || [];
        expect([seed, d.id, gl.map((x) => x.stage)]).toEqual([seed, d.id, pl.map((x) => x.stage)]);
        pl.forEach((x, i) => {
          const a = lineView(S, d, x, c.today);
          const b = s.run<Record<string, unknown>>('lineView_', G, G.deals[d.id], gl[i], c.today);
          expect([seed, d.id, x.stage, b]).toEqual([seed, d.id, x.stage, { stage: a.stage, n: a.n, inList: a.inList, amt: a.amt, due: a.due, got: a.got, status: a.status, left: a.left, lateDays: a.lateDays }]);
          lines++;
          if (a.hands.length > 1) several++;
        });
      }
    }
    // the cases cover something
    expect(lines).toBeGreaterThan(300);
    expect(due).toBeGreaterThan(50);
    expect(several).toBeGreaterThan(30);
  });

  it('an installment paid by hand in two amounts, whose receipt of one is deleted afterwards, is still paid in full for the digest', () => {
    const s = mk();
    const parts = [{ id: 'h', d: '2026-10-01', amt: 30000, doc: 'r1' }, { id: 'p2', d: '2026-10-08', amt: 60000 }];
    const line = { amt: 90000, due: '2026-10-01', rcv: '2026-10-08', got: 60000, add: true, parts };
    const rows = (doc: unknown) => ([
      { k: 'deal/d1', v: { client: 'ก' } }, { k: 'dstep/d1/CLOSED DEAL', v: { d: '2026-09-01', n: 'YES' } }, { k: 'dpay/d1/PAY1', v: line },
      { k: 'ddoc/d1/r1', v: { kind: 'receipt', target: 'actual', amount: 30000, stage: 'PAY1', at: '2026-10-01T03:00:00Z' } }, { k: 'ddoc/d1/r1', v: doc },
    ] as { k: string; v: unknown }[]).map((r, i) => ({ seq: i + 1, k: r.k, v: r.v, del: r.v == null, by: '', at: '' }));
    const got = (doc: unknown) => {
      const G = s.run<{ deals: Record<string, unknown> }>('salesOf_', rows(doc));
      return s.run<{ got: number; status: string; left: number }>('lineView_', G, G.deals.d1, s.run<unknown[]>('planLines_', G, G.deals.d1)[0], '2026-10-12');
    };
    expect(got({ kind: 'receipt', target: 'actual', amount: 30000, stage: 'PAY1', at: '2026-10-01T03:00:00Z' })).toMatchObject({ got: 90000, status: 'paid', left: 0 });
    expect(got(null)).toMatchObject({ got: 90000, status: 'paid', left: 0 });
  });

  it('a joint quotation\'s member pays nothing of its own (quotes design); the header carries the plan once', () => {
    const s = mk();
    const rows = (
      [
        { k: 'deal/h1', v: { client: 'มจพ' } },
        { k: 'deal/m1', v: { client: 'สมาชิก' } },
        { k: 'jqt/h1', v: { title: 'CFP มจพ' } },
        { k: 'jqm/h1/m1', v: { share: 50 } },
        { k: 'dstep/h1/CLOSED DEAL', v: { d: '2026-10-01', n: 'YES' } },
        { k: 'dstep/m1/CLOSED DEAL', v: { d: '2026-10-01', n: 'YES' } },
        { k: 'dpay/h1/PAY1', v: { amt: 1000, due: '2026-10-10' } },
        { k: 'dpay/m1/PAY1', v: { amt: 500, due: '2026-10-10' } },
      ] as { k: string; v: unknown }[]
    ).map((r, i) => ({ seq: i + 1, k: r.k, v: r.v, del: false, by: '', at: '' }));
    const G = s.run<{ deals: Record<string, unknown> }>('salesOf_', rows);
    const out = s.run<{ deal: { id: string } }[]>('payDue_', G, [G.deals.h1, G.deals.m1], '', '2026-12-31', '2026-10-12');
    expect(out.map((e) => e.deal.id)).toEqual(['h1']);
  });
});

// ------------------------------------------------------------------ the manifest

describe('appsscript.json', () => {
  const TS = join(__dirname, '..', '..', '..', 'team-sync');
  const code = readFileSync(join(TS, 'Code.gs'), 'utf8');
  const man = JSON.parse(readFileSync(join(TS, 'appsscript.json'), 'utf8'));

  it('asks for exactly what the code uses: this sheet, Drive, sending mail, the timer; a web app as its owner for anyone', () => {
    const G = 'https://www.googleapis.com/auth/';
    expect(man.oauthScopes).toEqual([G + 'spreadsheets.currentonly', G + 'drive', G + 'script.send_mail', G + 'script.scriptapp']);
    expect(man).toMatchObject({ timeZone: 'Asia/Bangkok', runtimeVersion: 'V8', webapp: { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' } });
    expect(code).toMatch(/^\/\*\* @OnlyCurrentDoc \*\//);
    for (const svc of ['SpreadsheetApp', 'DriveApp', 'MailApp', 'ScriptApp']) expect(code).toContain(svc + '.');
    // a service that needs another permission would make the owner's consent screen differ from the README
    expect(code).not.toMatch(/\b(UrlFetchApp|GmailApp|CalendarApp|DocumentApp|FormApp|SlidesApp|ContactsApp|Session\.get(Active|Effective)User)\b/);
    // the TEAM_KEY line stays empty in the repo
    expect(code).toMatch(/^const TEAM_KEY = '';$/m);
  });
});

// ------------------------------------------------------------------ secrets

describe('secrets', () => {
  it('no reply or mail contained the token secret, a code hash or a password hash', () => {
    for (const { s, replies } of seen) {
      const all = replies.join('\n') + JSON.stringify(s.mail.sent);
      const bad = [s.props.AUTH_SECRET, ...Object.values(JSON.parse(s.props.NCODE || '{}') as Record<string, { h?: string }>).map((c) => c.h)].filter((x): x is string => !!x && x.length >= 8);
      if (s.props.USERS) for (const x of Object.values(JSON.parse(s.props.USERS).users as Record<string, { s: string; h: string }>)) bad.push(x.s, x.h);
      for (const b of bad) expect(all.includes(b)).toBe(false);
      expect(all).not.toMatch(/@(?!example\.com)[a-z0-9.-]+\.[a-z]{2,}/i);
    }
  });
});
