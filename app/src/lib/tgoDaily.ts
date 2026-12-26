/**
 * The daily TGO file (lib/tgoFile.ts) saved into a team with nobody at the screen: a scheduled task runs it once a day through
 * scripts/tgo-daily.ts, with an account of its own. The file goes in by the same rules as one picked on the Update page
 * (engine.applyTgoFile); what a person would stop at in the preview there, this stops at and says.
 */
import { GccEngine } from './engine';
import { fmtN, isoTh, thaiToday } from './format';
import { kv, memoryStore } from './storage';
import { errText, type Transport } from './teamSync';
import { nothingText, planText, type FilePlan, type TgoFile } from './tgoFile';
import type { Dataset } from './types';

export interface DailyOpts {
  /** the registry as the site has it: a company's id is its place there */
  base: Dataset;
  /** the team's web-app link, and the account */
  url: string;
  user: string;
  pass: string;
  file: TgoFile;
  /** say what the file would bring, and save nothing */
  dry?: boolean;
  /** (tests) how the team's script is reached, and the wait in ms before asking it again */
  transport?: Transport;
  pause?: number;
}
export interface DailyResult {
  /** false: a person has something to do, `msg` says what */
  ok: boolean;
  /** everything new in the file is in the team's data now */
  saved: boolean;
  msg: string;
  file: { pulled: string; rows: number; skipped: number };
  plan?: PlanBrief;
}
/** What the file brings, without a number or an address in it: this is printed. */
export interface PlanBrief {
  known: number;
  accept: Names;
  wait: Names;
  contacts: { n: number; phone: number; email: number; web: number; line: number; fb: number };
  doubt: { n: number; names: string[][] };
}
interface Names { n: number; names: string[] }

/** More new certificates than this share of the file is not a round of approvals (275 at most so far, of some 4,800 in the
 *  file, Dec 2569): the file is not what it was, a new numbering or a column that moved. */
const NEW_MAX = 0.2;
/** Names printed of each kind. */
const NAMES_MAX = 20;
/** Times the team's script is asked again. */
const TRIES = 3;

const names = (l: string[]): Names => ({ n: l.length, names: [...new Set(l)].slice(0, NAMES_MAX) });
function brief(p: FilePlan): PlanBrief {
  const has = (f: string) => p.contacts.filter((x) => (x.f as string[]).includes(f)).length;
  return {
    known: p.known,
    accept: names(p.accept.map((x) => x.row.it.org)),
    wait: names(p.wait.map((r) => r.it.org)),
    contacts: { n: p.contacts.length, phone: has('phone'), email: has('email'), web: has('web'), line: has('line'), fb: has('fb') },
    doubt: { n: p.doubt.length, names: p.doubt.slice(0, NAMES_MAX).map((d) => d.names) },
  };
}

/** How long the site may take for one of its files. */
const SITE_WAIT = 60_000;
/** The registry as a site has it, from its data folder (core.loadBase is the app's own way): refused when a file does not come,
 *  or holds no list. On a registry that is not whole every certificate looks new, and a contact would go over the numbers there. */
export async function siteRegistry(data: string, ask: (url: string, init: RequestInit) => Promise<Response> = fetch): Promise<Dataset> {
  const get = async (f: string, none: string, ok: (v: { rows?: unknown } | null) => boolean) => {
    const no = (why: unknown) => new Error(`อ่านทะเบียนของเว็บไม่ได้ (${f} ${why})`);
    const lost = (e: unknown) => Promise.reject(no((e as Error)?.name === 'TimeoutError' ? `ไม่ตอบกลับใน ${SITE_WAIT / 1000} วินาที` : 'เชื่อมต่อไม่ได้'));
    const r = await ask(data + f, { signal: AbortSignal.timeout(SITE_WAIT) }).catch(lost);
    if (!r.ok) throw no(r.status);
    const v = await r.json().catch((e: unknown) => (e instanceof SyntaxError ? null : lost(e)));
    if (!ok(v)) throw no(none);
    return v;
  };
  const [g, c] = await Promise.all([
    get('gcc.json', 'ไม่มีรายชื่อบริษัท', (v) => Array.isArray(v?.rows) && v.rows.length > 0),
    get('gcc-certs.json', 'ไม่มีรายการใบรับรอง', (v) => Array.isArray(v?.rows)),
  ]);
  return { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' };
}

/** Signs in, saves the file, signs out. Needs a `localStorage` (the engine keeps its session there). */
export async function dailyRun(o: DailyOpts): Promise<DailyResult> {
  const { file, user } = o;
  const end = (msg: string, r: Partial<DailyResult> = {}): DailyResult => ({ ok: false, saved: false, msg, file: { pulled: file.pulled, rows: file.rows.length, skipped: file.skipped }, ...r });
  const pause = () => new Promise<void>((r) => setTimeout(r, o.pause ?? 10_000));
  if (!file.rows.length) return end('ไม่พบใบรับรองในไฟล์นี้');
  // the day says which file is the newest: without a true one, nothing here can tell an old file from a new one
  const today = thaiToday(), look = 'จึงยังไม่ได้บันทึก ให้เปิดไฟล์นี้ดูในหน้าอัปเดตข้อมูลก่อน';
  if (!file.pulled) return end('ไม่พบวันที่ดึงข้อมูลในไฟล์นี้ ' + look);
  if (file.pulled > today) return end(`วันที่ดึงข้อมูลในไฟล์นี้ (${isoTh(file.pulled)}) ยังมาไม่ถึง ${look}`);
  const e = new GccEngine();
  e.homeTeam = '';
  e.store = memoryStore(); // nothing of an earlier run
  if (o.transport) e.transport = o.transport;
  try {
    await kv.set('dataset', o.base);
    await e.load();
    if (e.loading) return end(e.loadMsg);
    if ((await e.teamOpen(o.url)) !== 'accounts') return end('เชื่อมต่อข้อมูลของทีมไม่ได้: ' + (e.team.msg || 'ทีมนี้ยังไม่ได้เปิดใช้บัญชีผู้ใช้'));
    try {
      await e.teamLogin(user, o.pass, false);
    } catch (x) {
      return end(`เข้าสู่ระบบด้วยบัญชี ${user} ไม่ได้: ${errText(x, 'home')}`);
    }
    if (e.auth === 'change') return end(`บัญชี ${user} ยังใช้รหัสผ่านชั่วคราว ให้เข้าเว็บด้วยบัญชีนี้หนึ่งครั้งเพื่อตั้งรหัสใหม่ แล้วใส่รหัสใหม่ในค่าที่ตั้งไว้`);
    for (let i = 0; i < TRIES && e.team.status !== 'ok'; i++) {
      await pause();
      await e.teamSyncNow();
    }
    if (e.team.status !== 'ok') return end('อ่านข้อมูลของทีมไม่ได้: ' + e.team.msg);
    if (!e.can('edit.cust')) return end(`บัญชี ${user} ยังแก้ข้อมูลลูกค้าไม่ได้ ให้ผู้ดูแลเปิดสิทธิ์ "ลูกค้าและผู้ติดต่อ" ให้บัญชีนี้ในหน้าผู้ใช้และสิทธิ์`);
    if (e.tgoFileWait()) return end(e.tgoFileWait());
    const phones = e.privState();
    if (!phones.pub && !phones.team) return end('ข้อมูลของทีมยังไม่มีเบอร์โทรของทะเบียน จึงยังไม่ได้บันทึก ให้ผู้ดูแลดูการ์ด "เบอร์โทรและอีเมลของทะเบียน" ในหน้าอัปเดตข้อมูลก่อน');

    const plan = e.tgoFilePlan(file.rows), fresh = plan.accept.length + plan.wait.length;
    if (fresh > plan.read * NEW_MAX) return end(`ใบรับรองใหม่ ${fmtN(fresh)} ใบจาก ${fmtN(plan.read)} ใบในไฟล์ มากผิดปกติ ${look}`, { plan: brief(plan) });
    const day = file.pulled, saved = e.tgoFile?.d ?? '', last = saved <= today ? saved : '';
    if (day < last) return end(`ไฟล์วันที่ ${isoTh(day)} เก่ากว่าไฟล์ล่าสุดในระบบ (${isoTh(last)}) จึงไม่ได้บันทึก`, { ok: true, plan: brief(plan) });
    if (day === last && !planText(plan)) return end(`ไฟล์วันที่ ${isoTh(day)} เข้าระบบแล้ว ไม่มีอะไรใหม่`, { ok: true, plan: brief(plan) });
    if (o.dry) return end('ลองดูอย่างเดียว ยังไม่ได้บันทึก: ' + (planText(plan) || 'ไม่มีอะไรใหม่'), { ok: true, plan: brief(plan) });

    const r = await e.applyTgoFile(file);
    if (!r.ok || !r.plan) return end(r.msg, { plan: brief(plan) });
    for (let i = 0; i < TRIES && e.teamPendingN; i++) {
      await pause();
      await e.teamSyncNow();
    }
    if (e.teamPendingN) return end(`ส่งเข้าข้อมูลของทีมไม่ครบ เหลือ ${fmtN(e.teamPendingN)} รายการ รอบถัดไปจะใส่ส่วนที่เหลือให้เอง`, { plan: brief(r.plan) });
    const done = planText(r.plan);
    return end(done ? 'บันทึกแล้ว ' + done : nothingText(r.plan), { ok: true, saved: true, plan: brief(r.plan) });
  } finally {
    await e.teamLogout().catch(() => {});
    e.dispose();
  }
}
