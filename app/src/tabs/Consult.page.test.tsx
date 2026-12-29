/**
 * The page of one consulting project (owner, 29 Dec 2569, of its timeline, the row of buttons over it and its boxes: "เส้น timeline
 * ไม่สวยเลย ดูเด็กมากเลย ปรับหน่อยนะครับ", "ไม่สวยเลยครับ ปรับใหม่"): one page in one look, what it says and to whom. Made-up companies and
 * amounts; react-dom/server, no DOM.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { ProjPlan } from '../components/ProjPlan';
import { Consult, TaskEditor } from './Consult';
import { Home } from './Home';
import { CAP_IDS, type CapId, type CapSet } from '../lib/caps';
import { BUILTIN_TPL, makeProject, projectView, recToProject, setTeamTemplates, type ProjRec, type TaskProg } from '../lib/consult';
import { GccEngine } from '../lib/engine';
import { planScale } from '../lib/projPage';
import { emptySales, newDeal, type Deal, type PayLine, type SalesState } from '../lib/sales';
import { memoryStore } from '../lib/storage';
import type { Session } from '../lib/teamSync';

const at = vi.hoisted(() => ({ ui: {} as Partial<UIState> }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});
const TODAY = '2026-12-29', AT = '2026-10-01T03:00:00.000Z', URL = 'https://script.google.com/macros/s/x/exec';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
afterAll(() => void vi.unstubAllEnvs());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T05:00:00Z`));
});
afterEach(() => {
  at.ui = {};
  setTeamTemplates({});
  vi.useRealTimers();
});

type Pays = Record<string, Partial<PayLine>>;
/** A job won in 2569, with the installments given. */
function tracker(p: Partial<Deal> = {}, pays: Pays = {}): SalesState {
  const s = emptySales();
  s.pays = {};
  s.deals.d1 = newDeal({ id: 'd1', client: 'Company A', year: '2569', section: 'Partner', resp: 'ทดสอบ', order: 0, forecast: 180000, service: ['CFO', 'CFP'], ...p }, 'ทดสอบ', AT);
  s.steps['d1/CLOSED DEAL'] = { d: '2026-09-08', n: 'YES' };
  for (const [k, l] of Object.entries(pays)) s.pays[`d1/${k}`] = { amt: 0, pct: null, due: '', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: AT, by: 'ทดสอบ', ...l };
  return s;
}
const PAYS: Pays = { PAY1: { amt: 90000, due: '2026-10-05', rcv: '2026-10-02', note: 'เมื่อเริ่มงาน' }, PAY2: { amt: 54000, due: '2026-12-19' }, PAY3: { amt: 36000, due: '2027-06-30' } };
const ALL = CAP_IDS.filter((k) => k !== 'set.users' && k !== 'set.data');
const rec = (x: Partial<ProjRec> = {}): ProjRec => ({ ...makeProject({ id: 'p1', name: 'Company A | CFO', client: 'Company A', gid: null, deal: '', owner: 'สมชาย', tpl: 'cfo', start: '2026-10-05', budget: 95000, at: AT, by: 'ทดสอบ', ...x }), ...x });
interface P { caps?: CapId[]; r?: Partial<ProjRec>; prog?: Record<string, Partial<TaskProg>>; sales?: SalesState }
/** The team's data for an account with these rights. */
function team({ caps = ALL, r = {}, prog = {}, sales = tracker() }: P = {}) {
  const e = new GccEngine(), x = rec(r);
  e.store = memoryStore();
  e.sales = sales;
  e.cproj = { p1: x };
  e.cprog = Object.fromEntries(Object.entries(prog).map(([k, v]) => [`p1/${k}`, { pr: 0, set: true, at: AT, by: 'ทดสอบ', ...v }]));
  e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
  e.session = { url: URL, u: 'u1', name: 'ทดสอบ', role: 'viewer', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'viewer', caps: Object.fromEntries(caps.map((k) => [k, 'all'])) as CapSet } as Session;
  return e;
}
const draw = (e: GccEngine, el: ReactNode) => renderToStaticMarkup(<AppProvider engine={e}>{el}</AppProvider>).replace(/<!-- -->/g, '');
/** The project's page, drawn for an account with these rights; `csPage`: one of those of all projects. */
function page(x: P = {}, csPage?: UIState['csPage']) {
  at.ui = csPage ? { csPage } : { csPage: 'list', csProj: 'p1' };
  return draw(team(x), <Consult />);
}
/** Its first five tasks done, all that its plan has over by now; */
const DUE: P['prog'] = Object.fromEntries(['1.1', '1.2', '1.3', '1.4', '2.1'].map((w) => [w, { pr: 1 }]));
/** … and every one of them. */
const FULL: P['prog'] = Object.fromEntries(rec().phases.flatMap((ph) => ph.tasks).map((t) => [t.wbs, { pr: 1 }]));
/** In the middle of its work: phase 1 done, a long task behind its plan, a late one, the others to come. */
const MID: P = { prog: { ...DUE, 2.2: { pr: 0.3 }, 2.3: { pr: 0.4, start: '2026-12-14', end: '2026-12-18' } } };

/** What a piece of markup says. */
const words = (h: string) => h.replace(/<(svg|span class="sr-only")[\s\S]*?<\/(svg|span)>/g, ' ').replace(/<wbr\/>/g, '').replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
const buttons = (h: string) => [...h.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => /aria-label="([^"]*)"/.exec(m[1])?.[1] || words(m[2]));
/** The parts of the page, by what they are called or are. */
const part = (h: string, re: RegExp) => re.exec(h)?.[0] || '';
const head = (h: string) => part(h, /<header class="pj-h">[\s\S]*?<\/header>/), big = (h: string) => part(h, /<section class="pj-big"[\s\S]*?<\/section>/);
const cards = (h: string) => [...h.matchAll(/<section class="pj-c(?: flat)?"[\s\S]*?<\/section>/g)].map((m) => m[0]);
const rows = (h: string) => [...h.matchAll(/<div class="pjt-r ((?!pjt)[^"]*)"[\s\S]*?(?=<div class="pjt-r |<div class="pjt-ed|<\/section>|<div class="pjt-ph)/g)].map((m) => ({ cls: m[1], html: m[0], says: words(m[0]) }));
const stops = (h: string) => [...big(h).matchAll(/<li class="([^"]*)"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => `${m[1]}: ${words(m[2])}`);

describe('the head', () => {
  it('says whose project it is and how it stands, its people and its job', () => {
    const h = head(page({ r: { priority: 'สูง', level: 'ระดับ 2', deal: 'd1', team: { exec: ['Person B'], ca: ['Person C', 'Person D'] } } }));
    expect(words(part(h, /<h1[\s\S]*?<\/h1>/))).toBe('Company A | CFO');
    expect(words(part(h, /<div class="pj-st">[\s\S]*?<\/div>/))).toBe('กำลังทำ แม่แบบ CFO | ความสำคัญ สูง | ความซับซ้อน ระดับ 2');
    const facts = [...h.matchAll(/<dt>([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd>/g)].map((m) => `${m[1]}: ${words(m[2])}`);
    expect(facts).toEqual(['ลูกค้า: Company A', 'ผู้รับผิดชอบโครงการ: สมชาย', 'ทีมโครงการ: ผู้บริหาร Person B ที่ปรึกษา A Person C, Person D อีก 2 ตำแหน่งยังไม่ระบุ', 'งานใน Sales Tracker: Company A ปี 2569 | CFO, CFP เปลี่ยน']);
  });
  it('what is not there yet, in a word', () => {
    const h = words(head(page()));
    expect(h).toContain('ทีมโครงการ ยังไม่ระบุ');
    expect(h).toContain('งานใน Sales Tracker ยังไม่ผูก เลือกงาน');
    expect(words(head(page({ sales: emptySales() })))).toContain('งานใน Sales Tracker ยังไม่มีงานที่ได้ (YES) ให้ผูก');
  });
  it('a plan without a role of the team has no line for the team', () => {
    setTeamTemplates({ own: { id: 'own', code: 'OWN', title: 'แผนงานเดียว', at: AT, by: 'ทดสอบ', phases: [{ name: 'งานเดียว', short: 'งานเดียว', tasks: [{ wbs: '1.1', name: 'ประชุมชี้แจง', owner: 'cb', day: 1, days: 1, deliver: false }] }] } });
    const h = page({ r: { phases: rec().phases.slice(0, 1).map((ph) => ({ ...ph, tasks: ph.tasks.slice(0, 1).map((t) => ({ ...t, owner: 'cb' })) })) } });
    expect(head(h)).not.toContain('ทีมโครงการ');
  });
  it('its buttons: to hold it or go on, to change it; for who may change projects', () => {
    expect(buttons(head(page()))).toEqual(['พักโครงการ', 'แก้ไขโครงการ', 'เลือกงาน']);
    expect(buttons(head(page({ r: { status: 'hold' } })))).toEqual(['ทำงานต่อ', 'แก้ไขโครงการ', 'เลือกงาน']);
    // done: nothing left to hold; the days of its plan being over does not make it done
    expect(buttons(head(page({ r: { start: '2025-10-06' }, prog: FULL })))).toEqual(['แก้ไขโครงการ', 'เลือกงาน']);
    expect(buttons(head(page({ r: { start: '2025-10-06' } })))).toEqual(['พักโครงการ', 'แก้ไขโครงการ', 'เลือกงาน']);
    const view = page({ caps: ['cs.view', 'view.sales', 'view.money'], r: { deal: 'd1' } });
    expect(buttons(head(view))).toEqual(['Company A']); // (the job, to open it)
    // the job is the Sales Tracker's: nothing of it for who does not see that
    expect(head(page({ caps: ['cs.view'], r: { deal: 'd1' } }))).not.toContain('Sales Tracker');
    // ลบโครงการ stands at the end of แก้ไขโครงการ, not beside what is pressed every day
    expect(page()).not.toContain('ลบโครงการ');
  });
});

describe('the big card', () => {
  it('the whole work, real and planned (owner, 29 Dec 2569: "ผู้บริหารต้องการเห็นเป็นผลงานรวม actual plan"), and its days', () => {
    expect(words(big(page(MID)))).toMatch(/^ผลงานรวม จริง 23 % แผนถึงวันนี้ 26 % ช้ากว่าแผน 3% \| เสร็จ 5 จาก 25 งาน เหลืออีก 172 วัน 5 ต\.ค\. 2569 ถึง 19 มิ\.ย\. 2570 /);
    expect(words(big(page({ prog: { ...DUE, 2.2: { pr: 0.45 } } })))).toMatch(/^ผลงานรวม จริง 22 % แผนถึงวันนี้ 22 % ตามแผน \| เสร็จ 5 จาก 25 งาน /);
  });
  it('nobody has said yet how far it is: 0%, and that is said, not what its plan has by now (owner, 29 Dec 2569)', () => {
    const h = big(page());
    expect(words(h)).toMatch(/^ผลงานรวม จริง 0 % แผนถึงวันนี้ 22 % ช้ากว่าแผน 22% \| ยังไม่มีใครใส่ผลจริง เหลืออีก 172 วัน /);
    expect([...h.matchAll(/title="([^"]*)"/g)].slice(0, 3).map((m) => m[1].replace(/\u00a0/g, ' '))).toEqual(['สิ้นวันที่ 31 ต.ค. | จริง 0% | แผน 16%', 'สิ้นวันที่ 30 พ.ย. | จริง 0% | แผน 21%', 'วันนี้ | จริง 0% | แผน 22%']);
    // still in its first phase, as far as anyone knows
    expect(stops(page()).slice(0, 3)).toEqual(['now: เตรียมการและสำรวจข้อมูล จริง 0% | แผน 100% | ถึง 25 ต.ค.', 'todo: บันทึกผล คำนวณ ทำรายงาน จริง 0% | แผน 18% | ถึง 4 เม.ย. 70', 'todo: รับการทวนสอบ เริ่ม 5 เม.ย. 70']);
    // the first word of anyone, and it counts
    expect(words(big(page({ prog: { 1.1: { pr: 0 } } })))).toMatch(/^ผลงานรวม จริง 0 % แผนถึงวันนี้ 22 % ช้ากว่าแผน 22% \| เสร็จ 0 จาก 25 งาน /);
  });
  it('both by the month: the plan to its end, the work up to today, each stretch with its figures on pointing', () => {
    const w = part(big(page(MID)), /<div class="pj-w[ "][\s\S]*?<\/div><\/div>/);
    expect(w).toMatch(/^<div class="pj-w" aria-hidden="true">/); // (the figures beside it say the same of today)
    expect([/<path class="p" d="M0 100C/.test(w), /<path class="r" d="M0 100C/.test(w), /<path class="a" d="M0 100C[^"]*V100H0Z"/.test(w)]).toEqual([true, true, true]);
    const tips = [...w.matchAll(/title="([^"]*)"/g)].map((m) => m[1].replace(/\u00a0/g, ' '));
    expect(tips.slice(0, 5)).toEqual(['สิ้นวันที่ 31 ต.ค. | จริงราว 16% | แผน 16%', 'สิ้นวันที่ 30 พ.ย. | จริงราว 21% | แผน 21%', 'วันนี้ | จริง 23% | แผน 26%', 'สิ้นวันที่ 31 ธ.ค. | แผน 26%', 'สิ้นวันที่ 31 ม.ค. 70 | แผน 27%']);
    expect(tips.at(-1)).toBe('สิ้นวันที่ 30 มิ.ย. 70 | แผน 100%');
    expect(w).toContain('>วันนี้</b>');
    expect(words(part(w, /<div class="pj-w-x">[\s\S]*/))).toBe('ต.ค. พ.ย. ธ.ค. ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย.');
  });
  it('has more room over it where the word today stands at the very top of it: all of its plan is over', () => {
    const cls = (x: P) => /<div class="(pj-w(?: \w+)?)"/.exec(big(page(x)))![1];
    expect([cls({}), cls(MID), cls({ r: { start: '2027-02-02' } }), cls({ r: { start: '2025-10-06' }, prog: FULL })]).toEqual(Array(4).fill('pj-w'));
    expect([cls({ r: { start: '2026-04-16' } }), cls({ r: { start: '2026-04-10' }, prog: DUE })]).toEqual(['pj-w hi', 'pj-w hi']); // (its last day is today, or was last week)
    const css = readFileSync(join(__dirname, '..', 'proj.css'), 'utf8'), over = (sel: string) => +new RegExp(`\\n${sel}\\{margin-top:(\\d+)px\\}`).exec(css)![1];
    expect(over('\\.pj-w\\.hi') - over('\\.pj-w')).toBeGreaterThanOrEqual(14);
  });
  it('not begun: the plan alone; done: no today on it any more', () => {
    const none = big(page({ r: { start: '2027-02-02' } })), done = big(page({ r: { start: '2025-10-06' }, prog: FULL }));
    expect(none).toMatch(/<path class="p"/);
    expect(none).not.toMatch(/<path class="[ar]"|วันนี้<\/b>/);
    expect(done).toMatch(/<path class="r"/);
    expect(done).not.toContain('วันนี้</b>');
    expect(words(done)).toMatch(/^ผลงานรวม จริง 100 % แผนถึงวันนี้ 100 % เสร็จ 25 จาก 25 งาน เสร็จครบทุกงาน /);
  });
  it('its phases are the stops of one line: done, under way with how far, to come', () => {
    expect(stops(page(MID))).toEqual([
      'done: เตรียมการและสำรวจข้อมูล เสร็จแล้ว', 'now: บันทึกผล คำนวณ ทำรายงาน จริง 21% | แผน 31% | ถึง 4 เม.ย. 70', 'todo: รับการทวนสอบ เริ่ม 5 เม.ย. 70', 'todo: เอกสารและลงทะเบียน เริ่ม 29 เม.ย. 70', 'todo end: อบก. พิจารณารับรอง เริ่ม 15 พ.ค. 70',
    ]);
  });
  it('more than seven of them stand on two lines, each line ending where its last phase does', () => {
    const many = (n: number) => ({ r: { phases: Array.from({ length: n }, (_, i) => ({ ...rec().phases[0], no: i + 1, short: `ช่วง ${i + 1}`, tasks: rec().phases[0].tasks.map((t, k) => ({ ...t, wbs: `${i + 1}.${k + 1}` })) })) } });
    const ends = (n: number) => stops(page(many(n))).flatMap((x, i) => (/ end:/.test(x) ? [i + 1] : []));
    expect(ends(7)).toEqual([7]);
    expect(page(many(7))).toContain('--n:7');
    expect(ends(9)).toEqual([5, 9]);
    expect(page(many(9))).toContain('--n:5');
    expect(ends(12)).toEqual([6, 12]);
  });
  it('100% is said only when every task is done: with the least still to do it is 99%', () => {
    const all = Object.fromEntries(rec().phases.flatMap((ph) => ph.tasks).map((t) => [t.wbs, { pr: 1 }])), h = page({ r: { start: '2025-10-06' }, prog: { ...all, 5.4: { pr: 0.99 } } });
    expect(words(big(h))).toMatch(/^ผลงานรวม จริง 99 % แผนถึงวันนี้ 100 % ช้ากว่าแผน 1% \| เสร็จ 24 จาก 25 งาน /);
    expect(stops(h).at(-1)).toMatch(/จริง 99% \| แผน 100%/);
    expect(words(h.slice(h.indexOf('5. ')))).toContain('จริง 99% แผน 100%');
  });
  it('one day is said once', () => {
    const r = { start: TODAY, phases: rec().phases.slice(0, 1).map((ph) => ({ ...ph, tasks: [{ ...ph.tasks[0], start: TODAY, end: TODAY }] })) };
    const when = (prog: P['prog']) => words(part(page({ r, prog }), /<div class="pj-when">[\s\S]*?<\/div>/));
    expect([when({}), when(FULL)]).toEqual(['ครบกำหนดวันนี้ 29 ธ.ค. 2569', 'เสร็จครบทุกงาน 29 ธ.ค. 2569']);
  });
});

describe('the white cards', () => {
  it('what is late comes first, with its days; then what is next', () => {
    const [next] = cards(page(MID));
    expect(words(next)).toMatch(/^เลยกำหนด 1 งาน ตรวจสอบการบันทึกข้อมูลครั้งสุดท้าย เลยกำหนด 11 วัน บันทึกข้อมูลกิจกรรมก่อเกิดก๊าซเรือนกระจก/);
    expect((next.match(/class="late"/g) || []).length).toBe(1); // (one row; the figure has its own)
    expect(words(cards(page({ prog: DUE }))[0])).toMatch(/^งานถัดไป อีก 72 วัน /);
    // nobody has said anything: what is past its day is late, the longest first
    expect(words(cards(page())[0])).toMatch(/^เลยกำหนด 5 งาน สำรวจแหล่งก่อเกิด \(GHG Source\) เลยกำหนด 85 วัน /);
    expect(words(cards(page({ ...MID, r: { status: 'hold' } }))[0])).toMatch(/^งานที่เหลือ 20 งาน /);
    expect(words(cards(page({ r: { start: '2025-10-06' }, prog: FULL }))[0])).toBe('งานถัดไป ครบแล้ว ทุกงานในแผนเสร็จแล้ว');
  });
  it('the documents to hand over: how many are sent, those still to send first', () => {
    const docs = cards(page({ prog: { 2.4: { pr: 1 } } }))[1];
    expect(words(docs)).toMatch(/^เอกสารส่งมอบ 1 จาก 5 ฉบับ จัดทำรายงานการปล่อยก๊าซเรือนกระจก \(GHG Report\) 28 มี\.ค\. 70 .* ส่งแล้ว$/);
    expect(docs).toContain('width:20%');
    // one past its day says so, not in colour alone
    expect(words(cards(page({ prog: { 2.5: { set: false, start: '2026-11-02', end: '2026-12-19' } } }))[1])).toMatch(/^เอกสารส่งมอบ 0 จาก 5 ฉบับ จัดทำรายงานการปล่อยก๊าซเรือนกระจก \(GHG Report\) เลยกำหนด 10 วัน /);
    // five rows scroll in the card, for the keyboard too: no row of it is a button
    expect(docs).toMatch(/class="scr pj-rows"[^>]*><div class="scr-x"[^>]*tabindex="0"[^>]*aria-label="เอกสารส่งมอบ"/);
  });
  it('the money come in, its installments and where each stands, received from here', () => {
    const money = cards(page({ r: { deal: 'd1' }, sales: tracker({}, PAYS) }))[2];
    expect(words(money)).toBe('รับเงินแล้ว 90,000 จาก 180,000 บาท เมื่อเริ่มงาน PAY1 | รับแล้ว 2 ต.ค. 90,000 งวดที่ 2 PAY2 | เลยกำหนด 10 วัน 54,000 บันทึกรับเงิน งวดที่ 3 PAY3 | ครบกำหนด 30 มิ.ย. 70 36,000 บันทึกรับเงิน');
    expect(buttons(money)).toEqual(['บันทึกรับเงิน PAY2', 'บันทึกรับเงิน PAY3']);
    expect(money).toContain('width:50%');
    // part of an installment, the rest of it past its day
    expect(words(cards(page({ r: { deal: 'd1' }, sales: tracker({}, { PAY1: { amt: 90000, due: '2026-12-19', rcv: '2026-12-20', got: 30000 } }) }))[2])).toContain('งวดเดียว PAY | รับแล้ว 30,000 | เลยกำหนด 10 วัน 90,000 บันทึกรับเงิน');
    // paid on two days: both are said
    const parts = [{ id: 'h', d: '2026-09-28', amt: 30000, how: 'transfer' as const, at: AT, by: 'ทดสอบ' }, { id: 'h2', d: '2026-10-02', amt: 60000, how: 'transfer' as const, at: AT, by: 'ทดสอบ' }];
    expect(words(cards(page({ r: { deal: 'd1' }, sales: tracker({}, { PAY1: { amt: 90000, due: '2026-10-05', rcv: '2026-10-02', got: 90000, parts } }) }))[2])).toContain('งวดเดียว PAY | รับแล้ว 28 ก.ย. และ 2 ต.ค. 90,000');
  });
  it('more than three installments scroll, for the keyboard too where none of them is a button', () => {
    const five = Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`PAY${i}`, { amt: 36000, due: `2027-0${i}-15` }])), open = (caps: CapId[]) => /<div class="scr-x"[^>]*>/.exec(cards(page({ caps, r: { deal: 'd1' }, sales: tracker({}, five) }))[2])![0];
    expect(open(['cs.view', 'view.sales', 'view.money'])).toContain('tabindex="0"');
    expect(open(['cs.view', 'cs.edit', 'view.sales', 'view.money'])).toContain('tabindex="0"');
  });
  it('a job with no installments yet, a project with no job, and one with no value', () => {
    const bare = cards(page({ r: { deal: 'd1' } }))[2];
    expect(words(bare)).toBe('รับเงินแล้ว 0 จาก 180,000 บาท งานนี้ยังไม่ได้แบ่งงวดชำระ ตั้งงวดชำระ');
    expect(words(cards(page())[2])).toBe('มูลค่างาน 95,000 บาท ผูกกับงานใน Sales Tracker แล้วจะเห็นงวดชำระและเงินที่รับ เลือกงาน');
    expect(words(cards(page({ r: { budget: 0 } }))[2])).toMatch(/^มูลค่างาน ยังไม่ระบุ ผูกกับงาน/);
  });
  it('no amount for who may not see amounts, no button for who may not open the Sales Tracker', () => {
    const none = page({ caps: ['cs.view', 'cs.edit', 'view.sales'], r: { deal: 'd1' }, sales: tracker({}, PAYS) });
    expect(cards(none)).toHaveLength(2);
    expect(none).not.toMatch(/180,000|90,000|95,000|บาท/);
    const seen = cards(page({ caps: ['cs.view', 'view.money'], r: { deal: 'd1' }, sales: tracker({}, PAYS) }))[2];
    expect(words(seen)).toContain('90,000 จาก 180,000 บาท');
    expect(buttons(seen)).toEqual([]);
  });
  it('บันทึกรับเงิน and ตั้งงวดชำระ only for who may record money', () => {
    const caps: CapId[] = ['cs.view', 'cs.edit', 'view.sales', 'view.money'];
    for (const pays of [PAYS, {}]) {
      const money = cards(page({ caps, r: { deal: 'd1' }, sales: tracker({}, pays) }))[2];
      expect(words(money)).toContain('จาก 180,000 บาท');
      expect(buttons(money)).toEqual([]);
      expect(buttons(cards(page({ caps: [...caps, 'edit.pay'], r: { deal: 'd1' }, sales: tracker({}, pays) }))[2])).not.toEqual([]);
    }
  });
});

describe('แผนโครงการ', () => {
  it('a list to read: each phase real and planned, each task with who does it, the same two figures and its days', () => {
    const h = page(MID), all = rows(h);
    expect(all).toHaveLength(25);
    expect([...h.matchAll(/<h3[^>]*>[\s\S]*?<\/h3>(?:<span class="pjt-[pq]"[\s\S]*?<\/span>){2}/g)].map((m) => words(m[0]))).toEqual(['1. เตรียมการและสำรวจข้อมูล จริง 100% แผน 100%', '2. บันทึกผล คำนวณ ทำรายงาน จริง 21% แผน 31%', '3. รับการทวนสอบ จริง 0% แผน 0%', '4. เอกสารและลงทะเบียน จริง 0% แผน 0%', '5. อบก. พิจารณารับรอง จริง 0% แผน 0%']);
    expect(all.slice(4, 8).map((r) => `${r.cls}: ${r.says}`)).toEqual([
      'done ed: 2.1 อบรมการบันทึกข้อมูล ผ่านโปรแกรม Global Carbon Tech ผู้บริหาร 100% 100% 1 พ.ย.',
      'going ed: 2.2 บันทึกข้อมูลกิจกรรมก่อเกิดก๊าซเรือนกระจก (ม.ค. ถึง ธ.ค. 69) ลูกค้า 30% 45% 2 พ.ย. ถึง 11 มี.ค. ช้ากว่าแผน 15%',
      'late ed: 2.3 ตรวจสอบการบันทึกข้อมูลครั้งสุดท้าย สมชาย 40% 100% 14 ถึง 18 ธ.ค. เลยกำหนด 11 วัน',
      'todo yet ed: 2.4 จัดทำบัญชีก๊าซเรือนกระจก (Verification Sheet) สมชาย 25 ถึง 26 มี.ค.', // (nothing to compare before its days)
    ]);
    // a figure someone put stands in the darkest ink, a 0 too; the 0 of a task nobody has said anything of is quieter
    const dark = (x: P) => rows(page(x)).filter((r) => r.html.includes('class="pjt-p put"')).map((r) => r.says.slice(0, 3));
    expect(dark(MID)).toEqual(['1.1', '1.2', '1.3', '1.4', '2.1', '2.2', '2.3']);
    expect([dark({}), dark({ prog: { 1.1: { pr: 0 }, 1.2: { set: false, aStart: '2026-10-05', aEnd: '2026-10-06' }, 1.3: { set: false, aStart: '2026-10-22' } } })]).toEqual([[], ['1.1', '1.2']]);
    // no legend to learn first: no line of words over it that explains its colours
    expect(h).not.toMatch(/แถบสีคือ|cs-legend/);
  });
  it('nobody has said yet how far a task is: 0%, late once its day is past, behind its plan until then', () => {
    expect(rows(page()).slice(3, 7).map((r) => `${r.cls}: ${r.says}`)).toEqual([
      'late ed: 1.4 กำหนดขอบข่ายองค์กร ขอบเขตรายงานผ่านแพลทฟอร์ม GCT ทีม IT 0% 100% 23 ถึง 25 ต.ค. เลยกำหนด 65 วัน',
      'late ed: 2.1 อบรมการบันทึกข้อมูล ผ่านโปรแกรม Global Carbon Tech ผู้บริหาร 0% 100% 1 พ.ย. เลยกำหนด 58 วัน',
      'todo ed: 2.2 บันทึกข้อมูลกิจกรรมก่อเกิดก๊าซเรือนกระจก (ม.ค. ถึง ธ.ค. 69) ลูกค้า 0% 45% 2 พ.ย. ถึง 11 มี.ค. ช้ากว่าแผน 45%',
      'todo yet ed: 2.3 ตรวจสอบการบันทึกข้อมูลครั้งสุดท้าย สมชาย 13 ถึง 15 มี.ค.',
    ]);
  });
  /** The bars drawn in a piece of the plan: which (`to` do, as done `is`, its plan `un`der that), and from where to where, in % of the time. */
  const bars = (html: string) => [...html.matchAll(/<i class="pjt-b (\w+)" style="left:min\(([\d.]+)%[^"]*?;width:max\(([\d.]+)%,var\(--min\)\)">(?:<i class="is" style="width:([\d.]+)%"><\/i>)?<\/i>/g)].flatMap((m) => {
    const from = +m[2], to = from + +m[3];
    return [{ cls: m[1], from, to }, ...(m[4] ? [{ cls: 'is', from, to: from + (+m[3] * +m[4]) / 100 }] : [])];
  });
  it('a bar for each phase: its days pale, deep as far as its plan has what is done, so short of today when it is behind', () => {
    const heads = [...page(MID).matchAll(/<h3[\s\S]*?(?=<div class="pjt-r )/g)].map((m) => bars(m[0])), s = planScale(recToProject(rec(), {}, TODAY).phases, TODAY);
    expect(heads.map((x) => x.map((i) => i.cls))).toEqual([['is'], ['to', 'is'], ['to'], ['to'], ['to']]);
    const [plan, did] = heads[1];
    expect(did.from).toBe(plan.from);
    expect(did.to).toBeLessThan(s.at(TODAY));
    expect(plan.to).toBeGreaterThan(s.at(TODAY));
    const drawn = (x: P) => [...page(x).matchAll(/<h3[\s\S]*?(?=<div class="pjt-r )/g)].map((m) => bars(m[0]));
    // as planned, up to today; and nothing deep in a project nobody has said anything of
    expect(drawn({ prog: { ...DUE, 2.2: { pr: 0.45 } } })[1][1].to).toBeCloseTo(s.at(TODAY) + 100 / s.days);
    expect(drawn({}).map((x) => x.map((i) => i.cls).join())).toEqual(['to', 'to', 'to', 'to', 'to']);
  });
  it('a bar for each task, and its days in words', () => {
    const all = rows(page(MID)).map((r) => ({ no: r.says.split(' ')[0], cls: r.cls.split(' ')[0], bars: bars(r.html) }));
    expect(all.map((r) => r.bars.map((x) => x.cls).join())).toEqual(all.map((r) => ({ done: 'is', late: 'is', going: 'to,is', todo: 'to' })[r.cls]));
    const s = planScale(recToProject(rec(), {}, TODAY).phases, TODAY), [late] = all.find((r) => r.no === '2.3')!.bars;
    expect(late.to).toBeCloseTo(s.at(TODAY) + 100 / s.days); // (still running on)
    // late and not begun as far as anyone has said: the days of its plan alone
    expect(rows(page()).map((r) => bars(r.html).map((x) => x.cls).join())).toEqual(Array(25).fill('to'));
    // done on other days than planned: a thin bar of its plan under it
    expect(bars(rows(page({ prog: { 1.1: { pr: 1, aStart: '2026-10-05', aEnd: '2026-12-11' } } }))[0].html).map((x) => x.cls)).toEqual(['is', 'un']);
  });
  it('what is done takes its own share of its bar, however short that is: 1% is a sliver of it, not half', () => {
    const at = (pr: number) => bars(rows(page({ prog: { ...DUE, 2.3: { pr } } })).find((r) => r.says.startsWith('2.3'))!.html);
    for (const pr of [0.01, 0.5, 0.99]) { const [to, is] = at(pr); expect((is.to - is.from) / (to.to - to.from)).toBeCloseTo(pr); }
    const css = readFileSync(join(__dirname, '..', 'proj.css'), 'utf8'), px = [...css.matchAll(/--min:(\d+)px;--bit:(\d+)px/g)].map((m) => +m[2] / +m[1]);
    expect(px).toHaveLength(2);
    expect(Math.max(...px)).toBeLessThanOrEqual(0.25);
    expect(css).toMatch(/\.pjt-b>\.is\{[^}]*min-width:var\(--bit\)/);
  });
  it('both figures of a task on every screen: the plan is not left out on a phone', () => {
    const css = readFileSync(join(__dirname, '..', 'proj.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect([...css.matchAll(/([^{}]+)\{[^{}]*display:none/g)].filter((m) => /\.pjt-[pqwo]\b/.test(m[1])).map((m) => m[1].trim())).toEqual(['.pjt-w>span>*::before,.pjt-w>span>*::after']);
  });
  it('a bar too short to be seen is drawn longer, not past today when its days are over; its words stand clear of all of it', () => {
    const all = rows(page(MID)), at = (no: string) => all.find((r) => r.says.startsWith(no))!.html;
    const left = (no: string) => /class="pjt-b \w+" style="left:([^;"]*)/.exec(at(no))![1];
    expect(left('2.1')).toMatch(/calc\(min\(100%,var\(--now\)\) - max\([\d.]+%,var\(--min\)\)\)/);
    expect(left('2.4')).toMatch(/calc\(100% - max\([\d.]+%,var\(--min\)\)\)/);
    for (const no of ['2.1', '2.3', '2.4']) expect(at(no)).toMatch(new RegExp(`class="pjt-w \\w+" role="cell" style="--from:min\\(100%,${left(no).replace(/[()+]/g, '\\$&')}\\);--to:max\\(0%,calc\\(${left(no).replace(/[()+]/g, '\\$&')} \\+ max`));
  });
  it('the two shades are told at the words themselves, no legend beside them', () => {
    const css = readFileSync(join(__dirname, '..', 'proj.css'), 'utf8');
    expect(css).toMatch(/\.pjt-h small::before\{[^}]*background:var\(--pj-did\)/);
    expect(css).toMatch(/\.pjt-h \.pjt-q small::before\{background:var\(--pj-plan\)/);
    expect(css).toMatch(/\.pjt-b\.is,\.pjt-b>\.is\{background:var\(--pj-did\)\}/);
  });
  it('only what is late is in another colour', () => {
    const css = readFileSync(join(__dirname, '..', 'proj.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const warm = [...css.matchAll(/([^{}]+)\{([^{}]*(?:--bad|--mark-no|--warn|#[ACEF][\dA-F]{2}[0-7][\dA-F][0-5][\dA-F])[^{}]*)\}/gi)].map((m) => m[1].trim());
    expect(warm.length).toBeGreaterThan(3);
    expect(warm.filter((s) => !/\.late/.test(s))).toEqual([]);
  });
  it('each task is a button on its whole row for who may change it, plain words for who may not', () => {
    const list = (h: string) => part(h, /<section class="pj-card pjt"[\s\S]*<\/section>/);
    const may = list(page(MID)), not = list(page({ ...MID, caps: ['cs.view', 'view.sales', 'view.money'] }));
    expect((may.match(/aria-expanded="false"/g) || []).length).toBe(25);
    expect(buttons(not)).toEqual(['ทั้งหมด', 'ทีม GCC', 'ลูกค้า', 'ผู้ทวนสอบและ อบก.']);
    expect(rows(not)).toHaveLength(25);
    // all of a task on pointing at it, either way
    for (const h of [may, not]) expect(h).toContain('title="2.3 ตรวจสอบการบันทึกข้อมูลครั้งสุดท้าย | แผน 14 ถึง 18\u00a0ธ.ค. | คืบหน้า 40%"');
  });
  it('today stands in every row while the plan runs', () => {
    const h = page(MID);
    expect(rows(h).every((r) => r.html.includes('<i class="pjt-now">'))).toBe(true);
    expect(h).toContain('>วันนี้</b>');
    const later = page({ r: { start: '2027-02-02' } });
    expect(later).not.toContain('pjt-now');
    expect(later).not.toContain('วันนี้</b>');
  });
  it('a table to who hears it: rows and cells, the drawing left out', () => {
    const h = page(MID);
    expect(h).toMatch(/role="table" aria-labelledby="cs-plan-t"/);
    expect((h.match(/role="columnheader"/g) || []).length).toBe(5);
    // as many cells in the row of a phase as it has heads: its name over two of them, its days said though only drawn
    expect(h).toMatch(/<h3 role="rowheader" aria-colspan="2"[^>]*>2\. [\s\S]*?<span class="pjt-p" role="cell">[\s\S]*?<span class="pjt-q" role="cell">[\s\S]*?<span class="sr-only" role="cell">1\u00a0?พ\.ย\. ถึง 4\u00a0?เม\.ย\.\u00a070<\/span>/);
    expect([...h.matchAll(/<span class="pjt-t"([^>]*)>/g)].every((m) => m[1].includes('aria-hidden="true"'))).toBe(true);
  });
  it('the form of the task that is open stands right under its row', () => {
    const p = recToProject(rec(), {}, TODAY), v = projectView(p, TODAY);
    const h = renderToStaticMarkup(<ProjPlan p={p} v={v} today={TODAY} open="2.3" onOpen={() => {}} editor={(t) => <b>form of {t.wbs}</b>} />).replace(/<!-- -->/g, '');
    expect((h.match(/aria-expanded="true"/g) || []).length).toBe(1);
    expect(h).toMatch(/class="pjt-r todo yet ed open"[\s\S]*?data-wbs="2\.3"[\s\S]*?<div class="pjt-ed" role="row"><div role="cell" aria-colspan="5"><b>form of 2\.3<\/b><\/div><\/div><div class="pjt-r todo yet ed"[\s\S]*?data-wbs="2\.4"/);
    expect((h.match(/form of/g) || []).length).toBe(1);
  });
  it('the form of a task asks for one figure: 0 until someone says, what its plan has by now beside it', () => {
    /** What the form of a task says of how far it is. */
    const form = (wbs: string, x: P = {}) => {
      const e = team(x), p = e.projectOf(e.projects()[0]), t = p.phases.flatMap((ph) => ph.tasks).find((i) => i.wbs === wbs)!;
      const h = draw(e, <TaskEditor pid="p1" p={p} t={t} onClose={() => {}} />);
      const n = [/type="range"[^>]*value="(\d+)"/, /type="number"[^>]*value="(\d*)"/].map((re) => re.exec(h)?.[1]);
      // (nobody has said: the field to type in is empty, its 0 pale)
      expect(n[1], wbs).toBe(t.prSet || t.aEnd ? n[0] : '');
      return `${n[0]}: ${words(part(h, /<small class="cs-tq-n"><span[\s\S]*?<\/small>/) || part(h, /<small class="cs-tq-n">แผนถึง[\s\S]*?<\/small>/))}`;
    };
    expect(form('2.2')).toBe('0: แผนถึงวันนี้ 45%');
    expect(form('2.2', { prog: { 2.2: { pr: 0.3 } } })).toBe('30: แผนถึงวันนี้ 45% | ช้ากว่าแผน 15%');
    expect(form('2.2', { prog: { 2.2: { pr: 0.6 } } })).toBe('60: แผนถึงวันนี้ 45% | เร็วกว่าแผน 15%');
    expect(form('2.2', { prog: { 2.2: { pr: 0.45 } } })).toBe('45: แผนถึงวันนี้ 45%');
    expect(form('2.3')).toBe('0: แผนถึงวันนี้ 0%');
    // the day it was finished says that it is done
    expect(form('1.1', { prog: { 1.1: { set: false, aStart: '2026-10-17', aEnd: '2026-10-17' } } })).toBe('100: แผนถึงวันนี้ 100%');
    // no choice to make first between the plan's figure and one's own
    const e = team(), p = e.projectOf(e.projects()[0]);
    expect(buttons(draw(e, <TaskEditor pid="p1" p={p} t={p.phases[1].tasks[1]} onClose={() => {}} />))).toEqual(['ยกเลิก', 'บันทึก']);
  });
});

describe('the pages of all projects, while nobody has said how far a project is (owner, 29 Dec 2569: 0%, not as planned)', () => {
  it('แผนงานรวม: it is in its first phase from the first day of that, red once a task of it is late', () => {
    const first = (x: P) => [...page(x, 'gantt').matchAll(/class="csx-g-bar (\w+)"/g)].slice(0, 2).map((m) => m[1]).join();
    expect(first({ r: { start: TODAY } })).toBe('now,todo');
    expect(first({ r: { start: '2026-12-30' } })).toBe('todo,todo');
    expect(first({})).toBe('late,late');
    expect(first({ prog: DUE })).toBe('done,now');
  });
  it('แผนงานรวม: a project with none of its days in these months says where it stands: its row is not empty', () => {
    const out = (x: P) => /<small class="(csx-g-out[^"]*)">([^<]*)</.exec(page(x, 'gantt'))?.slice(1).join(': ') ?? '';
    expect([{ r: { start: '2025-10-06' } }, { r: { start: '2027-06-01' } }, {}, { r: { start: '2025-10-06', status: 'hold' as const } }].map(out)).toEqual([
      'csx-g-out late: เลยวันเสร็จตามแผน 192 วัน', 'csx-g-out r: เริ่มในอีก 154 วัน', '', 'csx-g-out: พักไว้',
    ]);
    // from the day after the last of these months on, and up to the day before the first of them (they are ต.ค. to มี.ค.)
    expect(['2027-03-31', '2027-04-01', '2026-01-17', '2026-01-16'].map((start) => out({ r: { start } }))).toEqual([
      '', 'csx-g-out r: เริ่มในอีก 93 วัน', '', 'csx-g-out late: เลยวันเสร็จตามแผน 90 วัน',
    ]);
  });
  it('แผนงานรวม: with these months between two of its phases, a row says when the next one starts', () => {
    // its first phase is over in July, the others start after the last of these months
    const rest = Object.fromEntries(rec().phases.slice(1).flatMap((ph) => ph.tasks).map((t) => [t.wbs, { set: false, start: '2027-04-05', end: '2027-04-09' }]));
    const out = (status: 'open' | 'hold') => /<small class="(csx-g-out[^"]*)">([^<]*)</.exec(page({ r: { start: '2026-07-06', status }, prog: rest }, 'gantt'))?.slice(1).join(': ');
    expect([out('open'), out('hold')]).toEqual(['csx-g-out r: ช่วงถัดไปเริ่มในอีก 97 วัน', 'csx-g-out r: พักไว้']);
  });
  it('แผนงานรวม: a document due on the first or the last day of these months is on the line', () => {
    const mark = (end: string) => /<i class="csx-g-dl"[^>]*title="2\.4 [^"]*"/.exec(page({ prog: { 2.4: { set: false, start: '2026-09-01', end } } }, 'gantt'))?.[0].match(/left:([\d.]+)%/)?.[1].slice(0, 5);
    expect(['2026-09-30', '2026-10-01', '2027-03-31', '2027-04-01'].map(mark)).toEqual([undefined, '0', '99.45', undefined]);
  });
  it('ภาพรวม and โครงการ: under way, at 0%, what is past its day late', () => {
    for (const csPage of ['dash', 'list'] as const) {
      at.ui = { csPage, csProj: null };
      const h = words(draw(team(), <Consult />));
      expect(h, csPage).toMatch(/กำลังทำ 1 โครงการ .*งานเลยกำหนด 5 งาน ใน 1 โครงการ/);
      expect(h, csPage).toContain(' 0%');
      expect(h, csPage).not.toContain(' 22%');
    }
  });
  it('งานของฉัน: its tasks are there to be ticked off, the late ones first', () => {
    const h = page({ r: { team: { exec: ['ทดสอบ'] } } }, 'mine');
    expect(words(h)).toMatch(/ทั้งหมด 3 เลยกำหนด 3 .*เลยกำหนด 3 งาน 1\.2 สำรวจแหล่งก่อเกิด/);
    expect((h.match(/aria-pressed="true"[^>]*>0%/g) || []).length).toBe(3);
  });
});

describe('หน้าแรก, what waits for one today', () => {
  /** The lines of today, and the number beside the greeting. */
  const home = (x: P) => {
    const h = draw(team(x), <Home />), day = h.slice(h.indexOf('<h3>วันนี้'), h.indexOf('<h3>พรุ่งนี้'));
    return { lines: [...day.matchAll(/<button type="button" class="hm-it"[\s\S]*?<\/button>/g)].map((m) => words(m[0])), n: /<dt>เรื่องรอคุณวันนี้<\/dt><dd>(?:<[^>]*>)*(\d+)/.exec(h)?.[1], all: /(\d+) รายการ จากทุกระบบ/.exec(h)?.[1] };
  };
  const mine = (...k: string[]): P => ({ r: { team: Object.fromEntries(k.map((x) => [x, ['ทดสอบ']])) } });
  it('three late tasks of one\'s own are three lines, more of them one: งานของฉัน has them all', () => {
    expect(home(mine('exec'))).toEqual({ n: '3', all: '3', lines: [
      'เลยกำหนด 1.2 สำรวจแหล่งก่อเกิด (GHG Source) Company A | CFO | เลยกำหนด 85 วัน | ที่ปรึกษา',
      'เลยกำหนด 1.1 อบรมความรู้เกี่ยวกับการจัดการก๊าซเรือนกระจก Company A | CFO | เลยกำหนด 73 วัน | ที่ปรึกษา',
      'เลยกำหนด 2.1 อบรมการบันทึกข้อมูล ผ่านโปรแกรม Global Carbon Tech Company A | CFO | เลยกำหนด 58 วัน | ที่ปรึกษา',
    ] });
    expect(home(mine('exec', 'ca'))).toEqual({ n: '1', all: '1', lines: ['เลยกำหนด งานของคุณ 4 งาน ใน 1 โครงการ | ที่ปรึกษา'] });
    // what falls due today stands beside them, on a line of its own
    const due = mine('exec', 'ca');
    expect(home({ ...due, prog: { 1.3: { set: false, start: '2026-09-28', end: TODAY } } }).lines).toHaveLength(4);
    expect(home({ ...due, prog: { 2.2: { set: false, owner: 'ทดสอบ', start: '2026-10-19', end: TODAY } } }).lines).toEqual([
      'เลยกำหนด งานของคุณ 4 งาน ใน 1 โครงการ | ที่ปรึกษา', expect.stringMatching(/^วันนี้ 2\.2 .*ครบกำหนดวันนี้ \| ที่ปรึกษา$/),
    ]);
  });
  it('nothing of a project on hold: it has no day to keep', () => {
    const held = (end: string): P => ({ r: { team: { exec: ['ทดสอบ'] }, status: 'hold' }, prog: { 1.1: { set: false, start: '2026-10-05', end } } });
    for (const end of ['2026-12-20', TODAY, '2026-12-30']) expect(home(held(end)), end).toEqual({ n: '0', all: undefined, lines: [] });
    expect(words(draw(team(held('2026-12-20')), <Home />))).not.toMatch(/พรุ่งนี้ 1\.1|เลยกำหนด \d+ วัน/);
  });
});

describe('โครงการ, the list of them all', () => {
  const css = readFileSync(join(__dirname, '..', 'consult.css'), 'utf8');
  it('says which phase each is in; under a name of its own column in as few words as that leaves', () => {
    const phase = (x: P) => words(part((at.ui = { csPage: 'list', csProj: null }, draw(team(x), <Consult />)), /<span role="cell" class="cs-ph"[\s\S]*?<\/small>/));
    expect([phase({}), phase(MID), phase({ prog: FULL })]).toEqual(['ช่วงที่ 1 จาก 5', 'ช่วงที่ 2 จาก 5', 'ครบทุกช่วง']);
    // (a row of one line leaves its small words out, but not what a column is there for)
    expect(css.indexOf('.cs-tr.one .cs-ph small{display:inline}')).toBeGreaterThan(css.indexOf('.cs-tr.one small{display:none}'));
    expect(css.indexOf('.cs-tr.one .cs-ph-w{display:none}')).toBeGreaterThan(0);
  });
  it('of one that is done, when it was closed: the last day someone finished a task on, else what its plan says', () => {
    const list = (x: P) => part((at.ui = { csPage: 'list', csProj: null }, draw(team(x), <Consult />)), /<span role="cell" class="cs-nx"[\s\S]*?<\/small>/);
    const real = Object.fromEntries(Object.keys(FULL!).map((k) => [k, { pr: 1, aEnd: '2026-12-10' }]));
    expect(words(list({ prog: real }))).toBe('เสร็จทุกงาน ปิดเมื่อ 10 ธ.ค. 2569');
    expect(list({ prog: real })).toContain('title="เสร็จทุกงาน | ปิดเมื่อ 10 ธ.ค. 2569"');
    expect(words(list({ prog: FULL }))).toBe('เสร็จทุกงาน แผนสิ้นสุด 19 มิ.ย. 2570');
  });
  it('how many phases it has is its own plan\'s, whatever has become of the template it was made from', () => {
    const h = (at.ui = { csPage: 'list', csProj: null }, draw(team({ r: { tpl: 'gone' } }), <Consult />));
    expect(words(part(h, /<span role="cell" class="cs-name"[\s\S]*?<\/small>/))).toMatch(/\| 5 ช่วง$/);
    expect(h).not.toContain('0 ช่วง');
  });
  it('a row is as high as its lines where it has several: on a narrow screen', () => {
    const one = css.indexOf('.cs-tr.one{padding:0 4px;height:48px}'), narrow = css.search(/@media \(max-width:900px\)\{\s*\.cs-tr\.one\{height:auto/);
    expect(one).toBeGreaterThan(0);
    expect(narrow).toBeGreaterThan(one);
    expect(css.slice(narrow, css.indexOf('\n}', narrow))).toContain('.cs-tr.one .cs-ph-w{display:inline}');
    // … from the width on at which it becomes a block
    expect(css).toMatch(/@media \(max-width:900px\)\{\s*\.cs-tr,\.cs-tbl\.money \.cs-tr\{grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
  });
});

it('every built-in plan is drawn, begun or not, on hold and done, with no word out of the system\'s ways', () => {
  for (const { id } of BUILTIN_TPL) for (const start of ['2026-10-05', '2027-02-02', '2025-01-06']) for (const status of ['open', 'hold'] as const) {
    const h = page({ r: { ...makeProject({ id: 'p1', name: 'Company A', client: 'Company A', gid: null, deal: '', owner: 'สมชาย', tpl: id, start, budget: 0, at: AT, by: 'ทดสอบ' }), status } });
    expect(rows(h).length, `${id} ${start} ${status}`).toBe(BUILTIN_TPL.find((t) => t.id === id)!.phases.flatMap((x) => x.tasks).length);
    expect(h).not.toMatch(/NaN|undefined|Infinity|\u00b7/);
  }
});
