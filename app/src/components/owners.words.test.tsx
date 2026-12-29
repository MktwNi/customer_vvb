/**
 * A job with a ผู้ดูแลหลัก and ผู้ดูแลรอง (owner, 29 Dec 2569) reads so wherever its people are named outside the table: a
 * joint quotation's panel, card and closed rows, the job's expenses, Cashflow's month, the company's page and a person's.
 * One name reads as it always did. Made-up companies and people; react-dom/server, no DOM.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { DealPanel } from './DealPanel';
import { CompanyDrawer } from './CompanyDrawer';
import { ExpCard } from './ExpCard';
import { ShareCard } from './ShareCard';
import { Sales } from '../tabs/Sales';
import { Consult } from '../tabs/Consult';
import { CsDash } from '../tabs/ConsultPages';
import { DealMini } from '../tabs/People';
import { NotifyAdmin } from '../tabs/users/NotifyAdmin';
import { Editor } from '../tabs/users/Roles';
import { NotifySettings } from './NotifySettings';
import { CashView } from '../tabs/SalesCash';
import { GccEngine, type TeamDir } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, toPay, type Deal, type SalesState } from '../lib/sales';
import { BUILTIN, CAP_IDS, settleCaps, type CapId, type CapSet } from '../lib/caps';
import { staffKey } from '../lib/contrib';
import type { Company, Dataset, Person } from '../lib/types';
import type { Session } from '../lib/teamSync';

const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, phone: false }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});
vi.mock('./Sidebar', async (importOriginal) => ({ ...(await importOriginal<typeof import('./Sidebar')>()), useMedia: (q: string) => at.phone && q === '(max-width: 760px)' }));

const YEAR = '2569', WHEN = '2026-09-01T05:00:00.000Z';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T05:00:00Z'));
});
afterEach(() => {
  at.ui = {};
  at.phone = false;
  vi.useRealTimers();
});

/** A joint quotation H of companies A (สมชาย with มาลี and วิชัย) and B (สุดา alone), and a job J of its own (สมชาย with มาลี), won, one
 *  installment owed this month. `closed`: the joint quotation is closed. */
function tracker(closed = false): SalesState {
  const s = emptySales(), st: Partial<Deal> = closed ? { jobStatus: 'closed', closedDate: '2026-12-20' } : {};
  const add = (id: string, p: Partial<Deal>, order: number) => (s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'Partner', order, ...p }, 'ทดสอบ', WHEN));
  add('h', { resp: 'สมชาย', co: ['มาลี'], ...st }, 0);
  add('a', { resp: 'สมชาย', co: ['มาลี', 'วิชัย'], ...st }, 1);
  add('b', { resp: 'สุดา', ...st }, 2);
  add('j', { resp: 'สมชาย', co: ['มาลี'], forecast: 1000, gid: 7 }, 3);
  s.jqt = { h: { title: 'CFP', at: WHEN, by: 'ทดสอบ' } };
  s.jqm = { 'h/a': { share: null, pct: null, at: WHEN, by: 'ทดสอบ' }, 'h/b': { share: null, pct: null, at: WHEN, by: 'ทดสอบ' } };
  s.steps['j/CLOSED DEAL'] = { d: '2026-12-01', n: 'YES' };
  s.pays['j/PAY1'] = toPay({ amt: 1000, due: '2026-12-30' })!;
  return s;
}
const json = (f: string) => JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'project', 'data', f), 'utf8'));
const URL = 'https://script.google.com/macros/s/x/exec';
function show(node: (e: GccEngine) => ReactElement, ui: Partial<UIState> = {}, o: { sales?: SalesState; caps?: CapSet; me?: string; old?: boolean; set?: (e: GccEngine) => void } = {}) {
  const e = new GccEngine();
  e.store = memoryStore();
  e.loading = false;
  const co = { id: 7, code: 'C7', name: 'Company J', jur: '', prov: 0, ind: 0, src: 0, web: '', phone: '' } as unknown as Company;
  e.B = { companies: [co], byId: new Map([[7, co]]), alias: new Map(), certs: [], groups: [], D: { prov: [], ind: [], type: [] } } as unknown as GccEngine['B'];
  e.sales = o.sales || tracker();
  e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
  e.session = { url: URL, u: 'u1', name: o.me ?? 'มาลี', role: 'admin', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'admin', caps: o.caps || (Object.fromEntries((CAP_IDS as CapId[]).map((k) => [k, 'all'])) as CapSet) } as Session;
  e.caps = { v: 3, mode: 'accounts', url: URL, xq: true, ...(o.old ? {} : { co: true }) } as GccEngine['caps'];
  at.ui = { slYear: YEAR, ...ui };
  o.set?.(e);
  return renderToStaticMarkup(<AppProvider engine={e}>{node(e)}</AppProvider>).replace(/<!-- -->/g, '');
}
const words = (h: string) => h.replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/[\s\u00a0]+/g, ' ').trim();

describe('a joint quotation', () => {
  it('its panel: the quotation\'s people in the head, with the way to change them, and each company\'s', () => {
    const h = show(() => <DealPanel />, { deal: 'h' });
    expect(words(h)).toContain('2 บริษัท | ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี');
    expect(h).toContain('<span class="th-w">ผู้ดูแลหลัก</span>'); // (whole at the end of a phone's line)
    expect(words(/<button[^>]*id="dp-who"[\s\S]*?<\/button>/.exec(h)![0])).toBe('เปลี่ยนผู้รับผิดชอบ');
    expect(words(h)).toContain('ผู้รับผิดชอบ สมชาย +2');
    expect(words(h)).toMatch(/ผู้รับผิดชอบ สุดา (?!\+)/);
  });
  it('the phone\'s card, by its companies', () => {
    at.phone = true;
    const h = words(show(() => <Sales />, { slView: 'table' }));
    expect(h).toContain('Company A สมชาย +2 | ถัดไป CONTACT');
    expect(h).toContain('Company B สุดา | ถัดไป CONTACT');
  });
  it('its own line, longer by the people: broken between its items, no bar left at a line\'s end or start', () => {
    const line = (h: string, c: string) => { const x = h.slice(h.indexOf(`class="${c}"`)); return x.slice(0, x.indexOf('</div>') < 0 ? 900 : Math.min(900, x.indexOf('</div>'))); };
    const table = line(show(() => <Sales />, { slView: 'table' }), 'jq-sub'), closed = line(show(() => <Sales />, { slView: 'closed' }, { sales: tracker(true) }), 'jq-sub');
    at.phone = true;
    const card = line(show(() => <Sales />, { slView: 'table' }), 'jm-s');
    for (const x of [table, card]) {
      expect(x).toMatch(/^class="j[mq]-s(ub)?"[^>]*><span class="bits">/);
      expect(words('<i ' + x)).toMatch(/^ใบเสนอราคาร่วม \| CFP \| 2 บริษัท \| สมชาย \+1( \||$| )/);
    }
    // (among the closed jobs the companies are counted first, and the people have a column of their own: below)
    expect(closed).toMatch(/^class="jq-sub"[^>]*><span class="bits">/);
    expect(words('<i ' + closed.split('</td>')[0])).toBe('ใบเสนอราคาร่วม 2 บริษัท | CFP');
  });
  it('among the closed jobs', () => {
    const h = show(() => <Sales />, { slView: 'closed' }, { sales: tracker(true) });
    const row = (n: string) => words(h.split('<tr').find((x) => x.includes('jq-cm') && x.includes(n))!.replace(/^[^>]*>/, ''));
    expect(row('Company A')).toMatch(/^Company A Partner สมชาย มาลี \+1/);
    expect(row('Company B')).toMatch(/^Company B Partner สุดา (?!\+)/);
  });
});

describe('a job\'s expenses and money', () => {
  it('whoever may record only for her own jobs reads whose this one is', () => {
    const caps = settleCaps({ ...BUILTIN.sales.c, 'qt.check': 'all', 'view.exp': 'all', 'edit.exp': 'own' });
    expect(caps['edit.exp']).toBe('own');
    const card = (id: string, me: string) => words(show((e) => <ExpCard d={e.sales.deals[id]} />, {}, { caps, me }));
    expect(card('a', 'ก้อง')).toContain('บันทึกค่าใช้จ่ายได้เฉพาะงานที่คุณเป็นผู้รับผิดชอบ (งานนี้: สมชาย, มาลี, วิชัย)');
    expect(card('a', 'วิชัย')).not.toContain('บันทึกค่าใช้จ่ายได้เฉพาะงาน');
  });
  it('the split of the revenue says it follows the ผู้ดูแลหลัก, on every job alike', () => {
    const units = (e: GccEngine) => {
      e.sales.units = { u1: { n: 'ฝ่ายขาย', c: 1, o: 0, rates: [], at: WHEN, by: 'ทดสอบ' } };
      e.sales.unitm = Object.fromEntries(['สมชาย', 'สุดา'].map((n) => [staffKey(n), { unit: 'u1', n, at: WHEN, by: 'ทดสอบ' }]));
    };
    expect(words(show((e) => <ShareCard d={e.sales.deals.j} />, {}, { set: units }))).toContain('100% ตามผู้ดูแลหลัก (สมชาย)');
    expect(words(show((e) => <ShareCard d={{ ...e.sales.deals.b, id: 'z' }} />, {}, { set: units }))).toContain('100% ตามผู้ดูแลหลัก (สุดา)');
  });
  it('Cashflow\'s month: an installment still owed names the main one and how many more', () => {
    const h = words(show((e) => <CashView S={e.sales} today="2026-12-28" year={YEAR} />));
    expect(h).toMatch(/30 ธ\.ค\. สมชาย \+1 /);
  });
  it('an expense paid out in it says who looks after its job when its name is pointed at', () => {
    const set = (e: GccEngine) => {
      e.sales.exp = { 'j/x1': { c: 'ค่าแล็บ', amt: 500, d: '2026-12-05', paid: '2026-12-05', by: 'ทดสอบ', at: WHEN } };
    };
    const h = show((e) => <CashView S={e.sales} today="2026-12-28" year={YEAR} />, { slChkSide: 'out' }, { set }).replaceAll('\u00a0', ' ');
    expect(/<button type="button" class="cg-b[^>]*title="([^"]*)"/.exec(h)![1]).toMatch(/หมวด Partner \| ผู้ดูแลหลัก สมชาย \| ผู้ดูแลรอง \S+ \| เปิดรายละเอียด$/);
  });
});

describe('the pages of a company and a person', () => {
  it('the company\'s page lists its job with who is which', () => {
    // (a registry company of the app's own data file: the page reads its certificates, rounds and register)
    const set = (e: GccEngine) => {
      const g = json('gcc.json'), c = json('gcc-certs.json');
      e.base = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' } as Dataset;
      e.ref = '2026-12-28';
      e.rebuild();
      at.ui = { slYear: YEAR, sel: e.B.companies[0].id, dTab: 'info' };
      e.sales.deals.j.gid = e.B.companies[0].id;
    };
    expect(words(show(() => <CompanyDrawer />, {}, { set }))).toContain('ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี');
  });
  it('a person\'s page lists a job the same way', () => {
    expect(words(show((e) => <DealMini d={e.sales.deals.j} p={{ id: 'p1' } as Person} />))).toContain('ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี');
  });
});

describe('งานที่ปรึกษา', () => {
  it('a job won that waits to become a project', () => {
    expect(words(show(() => <Consult />))).toMatch(/รอเริ่มโครงการ .*Company J 1,000 บาท \| สมชาย \+1/);
    expect(words(show(() => <CsDash projects={[]} today="2026-12-28" openP={() => {}} />))).toMatch(/รอเริ่มโครงการ .*Company J 1,000 บาท \| สมชาย \+1/);
  });
});

/** What the team script counts is said as it is: one from before ผู้ดูแลรอง (`old`) knows the ผู้ดูแลหลัก alone. */
describe('rights and e-mails', () => {
  const none = () => {};
  it('"งานของตัวเอง" of a role', () => {
    const foot = (old?: boolean) => words(show(() => <Editor r={{ id: 'sales', n: 'พนักงานขาย', d: '', c: BUILTIN.sales.c }} cur={BUILTIN.sales.c} locked={false} onChange={none} />, {}, { old }));
    // (only a right set to one's own work is meant, and it goes no further than the role does)
    expect(foot()).toContain('งานของตัวเอง คืองานที่บัญชีนั้นเป็นผู้ดูแลหลักหรือผู้ดูแลรอง | สิทธิ์ที่ตั้งเป็น “เฉพาะงานของตัวเอง” ผู้ดูแลรองใช้ได้เหมือนผู้ดูแลหลัก ยกเว้นการเปลี่ยนรายชื่อผู้ดูแล');
    expect(foot(true)).toContain('งานของตัวเอง คืองานที่บัญชีนั้นเป็นผู้ดูแลหลัก | นับผู้ดูแลรองด้วยหลังอัปเดตสคริปต์ของทีม');
  });
  it('whom the e-mails of the team go to', () => {
    const page = (old?: boolean) => words(show(() => <NotifyAdmin dir={null} onEditUser={none} onRoles={none} />, {}, { old }));
    expect(page()).toContain('ส่งถึงผู้ดูแลหลักและผู้ดูแลรองของงาน และคนที่เลือก “ทั้งทีม”');
    expect(page()).toContain('นัดในขั้นตอน Sales Tracker ส่งถึงผู้ดูแลหลักและผู้ดูแลรองของงาน |');
    expect(page(true)).toContain('ส่งถึงผู้ดูแลหลักของงาน และคนที่เลือก “ทั้งทีม”');
    expect(page(true)).toContain('นัดในขั้นตอน Sales Tracker ส่งถึงผู้ดูแลหลักของงาน |');
  });
  it('the names no account has: an account made for them, or someone else; the names are never left with a bar at a line\'s end', () => {
    const dir = { users: [{ u: 'u2', name: 'สมชาย', role: 'sales', on: 1 }], roles: [], grants: {}, reqs: {}, audit: [], v4: true } as unknown as TeamDir;
    const h = show(() => <NotifyAdmin dir={dir} onEditUser={none} onRoles={none} />), i = h.indexOf('class="na-un"');
    expect(words(h.slice(i, h.indexOf('ดูงานเหล่านี้')))).toContain('ชื่อผู้รับผิดชอบที่ไม่ตรงกับบัญชีใด มาลี 3 งาน | วิชัย 1 งาน | สุดา 1 งาน');
    // (มาลี of a job of สมชาย's gets none; สมชาย, who has an account, still does)
    expect(words(h)).toContain('ชื่อเหล่านี้ไม่ได้อีเมล ส่วนผู้ดูแลคนอื่นที่มีบัญชี และคนที่เลือก “ทั้งทีม” ยังได้ตามปกติ | สร้างบัญชีด้วยชื่อเดียวกัน หรือเปลี่ยนผู้รับผิดชอบเป็นคนที่มีบัญชี');
    expect(h.slice(i, i + 300)).toContain('class="bits"');
  });
  it('"งานที่ฉันรับผิดชอบ" of one\'s own', () => {
    const mine = (old?: boolean) => words(show(() => <NotifySettings onClose={none} />, {}, { old, set: (e) => void Object.defineProperty(e, 'notifyLive', { value: { on: true, since: '' } }) }));
    const W = 'งานที่ฉันรับผิดชอบ คืองานที่ฉันเป็นผู้ดูแลหลักหรือผู้ดูแลรอง และบริษัทที่ฉันเป็นผู้รับผิดชอบ', OLD = 'อีเมลสรุปนับเฉพาะงานที่เป็นผู้ดูแลหลัก จนกว่าผู้ดูแลระบบจะอัปเดตสคริปต์ของทีม';
    expect(mine()).toContain(W);
    expect(mine()).not.toContain(OLD);
    expect(mine(true)).toContain(W + ' | ' + OLD);
  });
});
