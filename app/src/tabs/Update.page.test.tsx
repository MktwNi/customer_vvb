/**
 * The Update page as a whole (tabs/Update.tsx), as markup from the real engine. Owner, 28 Dec 2569: the page repeated itself
 * (three boxes that brought certificates in); two ways in are enough, both by file, and the pull from TGO's web goes. So: the
 * two file cards first, each saying when it is for; then what waits for a person; then, folded, what the system does by
 * itself. A card with nothing to do or to read is not on the page.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { Update } from './Update';
import { GccEngine } from '../lib/engine';
import { CAP_IDS, type CapSet } from '../lib/caps';
import type { Priv } from '../lib/privateData';
import { engine as registry, json, stubBrowserGlobals } from '../lib/registryXlsx.engine.helpers';
import { makeReview } from '../lib/sheetReview';
import { memoryStore } from '../lib/storage';
import type { Session } from '../lib/teamSync';
import { HELP_TOPICS } from '../lib/helpContent';
import type { Dataset } from '../lib/types';

const URL = 'https://script.google.com/macros/s/AKfycbyFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFake/exec';
const caps = (ids: string[]) => Object.fromEntries(ids.map((k) => [k, 'all'])) as CapSet;

/** An engine whose registry is empty: which parts the page has does not depend on the companies in it. */
function bare() {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const e = new GccEngine();
  e.base = { asOf: g.asOf, dicts: g.dicts, rows: [], cdicts: c.dicts, certs: [], source: 'file' } as unknown as Dataset;
  e.store = memoryStore();
  e.rebuild();
  e.loading = false;
  return e;
}
/** …signed in to a team with accounts. */
function signedIn(role: 'admin' | 'sales' | 'viewer' = 'admin') {
  const e = bare();
  const ids = role === 'admin' ? CAP_IDS : role === 'sales' ? CAP_IDS.filter((k) => k !== 'set.users' && k !== 'set.data') : [];
  e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
  e.session = { url: URL, u: 'u1', name: 'ทดสอบ', role, tok: 't', exp: Date.now() + 3600e3, rm: false, rid: role, caps: caps([...ids]) } as Session;
  return e;
}
const page = (e: GccEngine) => renderToStaticMarkup(<AppProvider engine={e}><Update /></AppProvider>);
/** The text a person reads, tags off. */
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/[\s ]+/g, ' ');
/** The titles of the page's cards and folded rows, in order. */
const titles = (h: string) => [...h.matchAll(/class="card-t">([^<]+)</g)].map((m) => m[1]);
const priv = (over: Partial<Priv> = {}): Priv => ({ co: new Map(), ce: new Map(), fa: new Map(), set: '2026-12-09T03:00:00Z', asOf: '2026-10-06', parts: 3, of: 3, ...over });

const DAILY = 'รายชื่อ อบก. จากไฟล์ประจำวัน', EXCEL = 'แก้หรือเพิ่มใบรับรอง CFO ด้วยไฟล์ Excel';

beforeAll(stubBrowserGlobals);

describe('the Update page', () => {
  it('has two ways in, both by file, before anything else', () => {
    const h = page(signedIn());
    expect(titles(h).slice(0, 2)).toEqual([DAILY, EXCEL]);
    expect((h.match(/<input type="file" accept="\.xlsx"/g) || []).length).toBe(2);
  });
  it('no longer pulls from the web: no box, no button, no setting of it', () => {
    const h = page(signedIn());
    for (const gone of ['ดึงใบรับรอง', 'ดึงข้อมูลล่าสุด', 'กำลังดึง', 'รอบอัปเดตอัตโนมัติ', 'Proxy', 'ลิงก์ข้อมูล', 'Google Sheet “TGO”']) expect(h).not.toContain(gone);
  });
  it('each way says when it is for', () => {
    const t = text(page(signedIn()));
    expect(t).toContain('ใช้ทุกครั้งที่มีไฟล์รายชื่อใหม่จากเว็บ อบก.');
    expect(t).toContain('ใช้เมื่อต้องแก้หรือเพิ่มหลายใบพร้อมกัน');
  });
  it('one filled button on the page, the daily file\'s', () => {
    const h = page(signedIn());
    const filled = [...h.matchAll(/<button[^>]*class="btn pri[^"]*"[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(filled).toEqual(['เลือกไฟล์ประจำวัน']);
  });
  it('the head says what the registry holds', () => {
    const e = registry();
    const t = text(page(e));
    expect(t).toContain(`ในระบบมี ${e.B.companies.length.toLocaleString('en-US')} บริษัท และใบรับรอง CFO ${e.B.certs.length.toLocaleString('en-US')} ใบ`);
  });
  it('the rows a sheet could not place have a card only while some wait', () => {
    const e = signedIn();
    expect(titles(page(e))).not.toContain('รอตรวจสอบจากไฟล์ชีต');
    const rec = makeReview(
      { rowNo: 3, f: { cert: 'SYN-1', org: 'บริษัท ทดสอบ จำกัด', branch: '', act: '', addr: '', zip: '', prov: '', ind: '', size: '', ap: '2025-02-01', ex: '2027-02-01', s1: null, s2: null, s3: null, fy: '', note: '', webId: '' }, errors: [] },
      'ไม่พบบริษัทในระบบ', 'synthetic.xlsx', '2026-10-26T03:00:00Z', 'ผู้ทดสอบ',
    );
    e.sheetrev[rec.id] = rec;
    expect(titles(page(e))).toContain('รอตรวจสอบจากไฟล์ชีต');
    e.sheetrev[rec.id] = { ...rec, st: 'r' };
    expect(titles(page(e))).not.toContain('รอตรวจสอบจากไฟล์ชีต');
  });
  it('the phones\' one-time move has a card for the admin until it is done', () => {
    const PHONES = 'เบอร์โทรและอีเมลของทะเบียน';
    const e = signedIn();
    expect(titles(page(e))).toContain(PHONES); // nothing moved yet
    e.priv = priv({ parts: 2 });
    expect(titles(page(e))).toContain(PHONES); // still coming in
    e.priv = priv();
    expect(titles(page(e))).not.toContain(PHONES);
    const sales = signedIn('sales');
    expect(titles(page(sales))).not.toContain(PHONES);
  });
  it('what the system does by itself is at the foot, folded, under one heading', () => {
    const h = page(signedIn());
    const [above, below] = h.split('ระบบทำให้เอง');
    expect(below).toBeTruthy();
    expect(titles(above)).toEqual([DAILY, EXCEL, 'เบอร์โทรและอีเมลของทะเบียน', 'รอตรวจก่อนเข้าระบบ']);
    expect(titles(below)).toEqual(['แชร์ข้อมูลทีม (ทุกเครื่องเห็นเหมือนกัน)', 'ตรวจสถานะหมดอายุอัตโนมัติ']);
    const folds = [...below.matchAll(/<details[^>]*class="upd-fold"[^>]*>/g)].map((m) => m[0]);
    expect(folds).toHaveLength(2);
    folds.forEach((x) => expect(x).not.toContain(' open'));
  });
  it('a browser that has not joined a team gets the connect form first, open, and the team\'s names (it has no accounts)', () => {
    const h = page(bare());
    expect(titles(h).slice(0, 3)).toEqual(['แชร์ข้อมูลทีม (ทุกเครื่องเห็นเหมือนกัน)', DAILY, EXCEL]);
    expect(titles(h)).toContain('ทีมขายและข้อมูลที่บันทึก');
    expect(titles(h.split('ระบบทำให้เอง')[1])).toEqual(['ตรวจสถานะหมดอายุอัตโนมัติ']);
  });
  it('each part that can take the keyboard is named by its title', () => {
    for (const e of [signedIn(), bare()]) {
      const h = page(e);
      const parts = [...h.matchAll(/<section id="([^"]+)"[^>]*tabindex="-1"[^>]*>/g)];
      expect(parts.length).toBeGreaterThan(2);
      for (const [tag, id] of parts) {
        const by = /aria-labelledby="([^"]+)"/.exec(tag)?.[1];
        expect(h, id).toMatch(new RegExp(`<h3 id="${by}" class="card-t">[^<]+<`));
      }
    }
  });
  it('the details of a part say whose they are', () => {
    const h = page(signedIn());
    const named = [...h.matchAll(/<summary class="lnk" aria-label="รายละเอียด ([^"]+)">รายละเอียด</g)].map((m) => m[1]);
    expect(named).toEqual([DAILY, EXCEL, 'เบอร์โทรและอีเมลของทะเบียน', 'รอตรวจก่อนเข้าระบบ', 'แชร์ข้อมูลทีม (ทุกเครื่องเห็นเหมือนกัน)']);
    expect(h).not.toContain('<summary class="lnk">รายละเอียด<');
  });
  it('the connect form says what to do at the step it is at: the link first; with a link or the site\'s own team, the code', () => {
    const LINK = 'วางลิงก์ที่หัวหน้าทีมส่งให้ แล้วกด ถัดไป', CODE = 'ใส่รหัสทีมที่ได้จากหัวหน้าทีม แล้วกด เชื่อมต่อ';
    const says = (over: (e: GccEngine) => void) => {
      const e = bare();
      over(e);
      const t = text(page(e));
      return [t.includes(LINK), t.includes(CODE)];
    };
    expect(says(() => {})).toEqual([true, false]);
    expect(says((e) => (e.teamJoinUrl = URL))).toEqual([false, true]);
    expect(says((e) => (e.homeTeam = URL))).toEqual([false, true]);
  });
  it('the backup file is brought in by a button, as the other files are (a label around a hidden field takes no keyboard)', () => {
    const h = page(bare());
    expect(h).toMatch(/<button[^>]*class="btn"[^>]*>นำเข้าไฟล์สำรอง</);
    expect(h).not.toContain('<label class="btn"');
  });
  it('what the system does by itself does not say nothing is ever to do: a row that needs the person opens', () => {
    const t = text(page(signedIn()));
    expect(t).toContain('ปกติไม่ต้องกดอะไร');
    expect(t).toContain('แถวนั้นจะเปิดไว้ให้');
  });
  it('a viewer reads the page: files can be looked at, nothing can be decided', () => {
    const e = signedIn('viewer');
    e.tgo['77771'] = { id: '77771', cert: 'SYN-1', act: '', org: 'บริษัท ทดสอบ จำกัด', branch: '', prov: '', apBE: '', exBE: '', ap: '2026-10-20', ex: '2027-10-19', fy: '', st: 'p', gid: null, by: 'ผู้ทดสอบ', at: '2026-10-26T03:00:00Z', note: '' };
    const h = page(e);
    expect(titles(h).slice(0, 2)).toEqual([DAILY, EXCEL]);
    expect(h).toContain('บัญชีของคุณดูรายการนี้ได้อย่างเดียว');
    expect(h).not.toMatch(/<button[^>]*>(รับ|ไม่รับ)/);
  });
  it('the help calls its parts what the page calls them', () => {
    const h = text(page(signedIn()));
    const help = HELP_TOPICS.filter((x) => x.tab === 'update').flatMap((x) => [...x.steps, ...x.tips]).join(' ');
    for (const name of [DAILY, 'เลือกไฟล์ประจำวัน', EXCEL, 'ส่งออกข้อมูลปัจจุบัน', 'นำเข้าไฟล์ที่แก้แล้ว', 'ดาวน์โหลดแม่แบบเปล่า', 'รอตรวจก่อนเข้าระบบ', 'ระบบทำให้เอง']) {
      expect(h, name).toContain(name);
      expect(help, name).toContain(`“${name}”`);
    }
  });
});
