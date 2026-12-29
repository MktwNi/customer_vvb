/**
 * The page of one consulting project (owner, 29 Dec 2569, of its timeline, the row of buttons over it and its boxes: "เส้น timeline
 * ไม่สวยเลย ดูเด็กมากเลย ปรับหน่อยนะครับ", "ไม่สวยเลยครับ ปรับใหม่"): one page in one look, what it says and to whom. Made-up companies and
 * amounts; react-dom/server, no DOM.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { ProjPlan } from '../components/ProjPlan';
import { Consult } from './Consult';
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
/** The project's page, drawn for an account with these rights. */
function page({ caps = ALL, r = {}, prog = {}, sales = tracker() }: P = {}) {
  at.ui = { csPage: 'list', csProj: 'p1' };
  const e = new GccEngine(), x = rec(r);
  e.store = memoryStore();
  e.sales = sales;
  e.cproj = { p1: x };
  e.cprog = Object.fromEntries(Object.entries(prog).map(([k, v]) => [`p1/${k}`, { pr: 0, set: true, at: AT, by: 'ทดสอบ', ...v }]));
  e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
  e.session = { url: URL, u: 'u1', name: 'ทดสอบ', role: 'viewer', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'viewer', caps: Object.fromEntries(caps.map((k) => [k, 'all'])) as CapSet } as Session;
  return renderToStaticMarkup(<AppProvider engine={e}><Consult /></AppProvider>).replace(/<!-- -->/g, '');
}
/** In the middle of its work: phase 1 done, a long task behind its plan, a late one, the others to come. */
const MID: P = { prog: { 2.1: { pr: 1 }, 2.2: { pr: 0.3 }, 2.3: { pr: 0.4, start: '2026-12-14', end: '2026-12-18' } } };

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
    // done: nothing left to hold
    expect(buttons(head(page({ r: { start: '2025-10-06' } })))).toEqual(['แก้ไขโครงการ', 'เลือกงาน']);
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
    expect(words(big(page()))).toMatch(/^ผลงานรวม จริง 22 % แผนถึงวันนี้ 22 % ยังไม่มีใครใส่ผลจริง นับตามแผน \| เสร็จ 5 จาก 25 งาน /);
  });
  it('both by the month: the plan to its end, the work up to today, each stretch with its figures on pointing', () => {
    const w = part(big(page(MID)), /<div class="pj-w[ "][\s\S]*?<\/div><\/div>/);
    expect(w).toMatch(/^<div class="pj-w" aria-hidden="true">/); // (the figures beside it say the same of today)
    expect([/<path class="p" d="M0 100C/.test(w), /<path class="r" d="M0 100C/.test(w), /<path class="a" d="M0 100C[^"]*V100H0Z"/.test(w)]).toEqual([true, true, true]);
    const tips = [...w.matchAll(/title="([^"]*)"/g)].map((m) => m[1].replace(/\u00a0/g, ' '));
    expect(tips.slice(0, 5)).toEqual(['สิ้นวันที่ 31 ต.ค. | จริง 16% | แผน 16%', 'สิ้นวันที่ 30 พ.ย. | จริง 21% | แผน 21%', 'วันนี้ | จริง 23% | แผน 26%', 'สิ้นวันที่ 31 ธ.ค. | แผน 26%', 'สิ้นวันที่ 31 ม.ค. 70 | แผน 27%']);
    expect(tips.at(-1)).toBe('สิ้นวันที่ 30 มิ.ย. 70 | แผน 100%');
    expect(w).toContain('>วันนี้</b>');
    expect(words(part(w, /<div class="pj-w-x">[\s\S]*/))).toBe('ต.ค. พ.ย. ธ.ค. ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย.');
  });
  it('not begun: the plan alone; done: no today on it any more', () => {
    const none = big(page({ r: { start: '2027-02-02' } })), done = big(page({ r: { start: '2025-10-06' } }));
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
    const many = (n: number) => ({ r: { phases: Array.from({ length: n }, (_, i) => ({ ...rec().phases[0], no: i + 1, short: `ช่วง ${i + 1}` })) } });
    const ends = (n: number) => stops(page(many(n))).flatMap((x, i) => (/ end:/.test(x) ? [i + 1] : []));
    expect(ends(7)).toEqual([7]);
    expect(page(many(7))).toContain('--n:7');
    expect(ends(9)).toEqual([5, 9]);
    expect(page(many(9))).toContain('--n:5');
    expect(ends(12)).toEqual([6, 12]);
  });
  it('one day is said once', () => {
    const one = page({ r: { start: TODAY, phases: rec().phases.slice(0, 1).map((ph) => ({ ...ph, tasks: [{ ...ph.tasks[0], start: TODAY, end: TODAY }] })) } });
    expect(words(part(one, /<div class="pj-when">[\s\S]*?<\/div>/))).toBe('เสร็จครบทุกงาน 29 ธ.ค. 2569');
  });
});

describe('the white cards', () => {
  it('what is late comes first, with its days; then what is next', () => {
    const [next] = cards(page(MID));
    expect(words(next)).toMatch(/^เลยกำหนด 1 งาน ตรวจสอบการบันทึกข้อมูลครั้งสุดท้าย เลยกำหนด 11 วัน บันทึกข้อมูลกิจกรรมก่อเกิดก๊าซเรือนกระจก/);
    expect((next.match(/class="late"/g) || []).length).toBe(1); // (one row; the figure has its own)
    expect(words(cards(page())[0])).toMatch(/^งานถัดไป อีก 72 วัน /);
    expect(words(cards(page({ ...MID, r: { status: 'hold' } }))[0])).toMatch(/^งานที่เหลือ 20 งาน /);
    expect(words(cards(page({ r: { start: '2025-10-06' } }))[0])).toBe('งานถัดไป ครบแล้ว ทุกงานในแผนเสร็จแล้ว');
  });
  it('the documents to hand over: how many are sent, those still to send first', () => {
    const docs = cards(page({ prog: { 2.4: { pr: 1 } } }))[1];
    expect(words(docs)).toMatch(/^เอกสารส่งมอบ 1 จาก 5 ฉบับ จัดทำรายงานการปล่อยก๊าซเรือนกระจก \(GHG Report\) 28 มี\.ค\. 70 .* ส่งแล้ว$/);
    expect(docs).toContain('width:20%');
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
      'todo ed: 2.4 จัดทำบัญชีก๊าซเรือนกระจก (Verification Sheet) สมชาย 25 ถึง 26 มี.ค.', // (nothing to compare before its days)
    ]);
    // a figure someone put stands in the darkest ink, the plan's own is quieter
    expect(all.filter((r) => r.html.includes('class="pjt-p put"')).map((r) => r.says.slice(0, 3))).toEqual(['2.1', '2.2', '2.3']);
    // no legend to learn first: no line of words over it that explains its colours
    expect(h).not.toMatch(/แถบสีคือ|cs-legend/);
  });
  /** The bars drawn in a piece of the plan: which (`to` do, as done `is`, its plan `un`der that), and from where to where, in % of the time. */
  const bars = (html: string) => [...html.matchAll(/<i class="pjt-b (\w+)" style="left:min\(([\d.]+)%[^"]*?;width:(?:max\(calc\()?max\(([\d.]+)%,var\(--min\)\)(?:\*([\d.]+)\),var\(--bit\)\))?"/g)].map((m) => ({ cls: m[1], from: +m[2], to: +m[2] + +m[3] * +(m[4] ?? 1) }));
  it('a bar for each phase: its days pale, deep as far as its plan has what is done, so short of today when it is behind', () => {
    const heads = [...page(MID).matchAll(/<h3[\s\S]*?(?=<div class="pjt-r )/g)].map((m) => bars(m[0])), s = planScale(recToProject(rec(), {}, TODAY).phases, TODAY);
    expect(heads.map((x) => x.map((i) => i.cls))).toEqual([['is'], ['to', 'is'], ['to'], ['to'], ['to']]);
    const [plan, did] = heads[1];
    expect(did.from).toBe(plan.from);
    expect(did.to).toBeLessThan(s.at(TODAY));
    expect(plan.to).toBeGreaterThan(s.at(TODAY));
    // … and of a project nobody says anything of, up to today
    const [, [, as]] = [...page().matchAll(/<h3[\s\S]*?(?=<div class="pjt-r )/g)].map((m) => bars(m[0]));
    expect(as.to).toBeCloseTo(s.at(TODAY) + 100 / s.days);
  });
  it('a bar for each task, and its days in words', () => {
    const all = rows(page(MID)).map((r) => ({ no: r.says.split(' ')[0], cls: r.cls.split(' ')[0], bars: bars(r.html) }));
    expect(all.map((r) => r.bars.map((x) => x.cls).join())).toEqual(all.map((r) => ({ done: 'is', late: 'is', going: 'to,is', todo: 'to' })[r.cls]));
    const s = planScale(recToProject(rec(), {}, TODAY).phases, TODAY), [late] = all.find((r) => r.no === '2.3')!.bars;
    expect(late.to).toBeCloseTo(s.at(TODAY) + 100 / s.days); // (still running on)
    // done on other days than planned: a thin bar of its plan under it
    expect(bars(rows(page({ prog: { 1.1: { pr: 1, aStart: '2026-10-05', aEnd: '2026-12-11' } } }))[0].html).map((x) => x.cls)).toEqual(['is', 'un']);
  });
  it('a bar too short to be seen is drawn longer, not past today when its days are over; its words stand clear of all of it', () => {
    const all = rows(page(MID)), at = (no: string) => all.find((r) => r.says.startsWith(no))!.html;
    const left = (no: string) => /class="pjt-b \w+" style="left:([^;"]*)/.exec(at(no))![1];
    expect(left('2.1')).toMatch(/calc\(min\(100%,var\(--now\)\) - max\([\d.]+%,var\(--min\)\)\)/);
    expect(left('2.4')).toMatch(/calc\(100% - max\([\d.]+%,var\(--min\)\)\)/);
    for (const no of ['2.1', '2.3', '2.4']) expect(at(no)).toMatch(new RegExp(`class="pjt-w \\w+" role="cell" style="--from:min\\(${left(no).replace(/[()+]/g, '\\$&')}\\);--to:max\\(calc\\(${left(no).replace(/[()+]/g, '\\$&')} \\+ max`));
  });
  it('the two shades are told at the words themselves, no legend beside them', () => {
    const css = readFileSync(join(__dirname, '..', 'proj.css'), 'utf8');
    expect(css).toMatch(/\.pjt-h small::before\{[^}]*background:var\(--pj-did\)/);
    expect(css).toMatch(/\.pjt-h \.pjt-q small::before\{background:var\(--pj-plan\)/);
    expect(css).toMatch(/\.pjt-b\.is\{background:var\(--pj-did\)\}/);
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
    for (const h of [may, not]) expect(h).toContain('title="2.3 ตรวจสอบการบันทึกข้อมูลครั้งสุดท้าย | แผน 14 ถึง 18\u00a0ธ.ค. | คืบหน้า 40% ใส่เอง"');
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
    expect([...h.matchAll(/<span class="pjt-t"([^>]*)>/g)].every((m) => m[1].includes('aria-hidden="true"'))).toBe(true);
  });
  it('the form of the task that is open stands right under its row', () => {
    const p = recToProject(rec(), {}, TODAY), v = projectView(p, TODAY);
    const h = renderToStaticMarkup(<ProjPlan p={p} v={v} today={TODAY} open="2.3" onOpen={() => {}} editor={(t) => <b>form of {t.wbs}</b>} />).replace(/<!-- -->/g, '');
    expect((h.match(/aria-expanded="true"/g) || []).length).toBe(1);
    expect(h).toMatch(/class="pjt-r todo ed open"[\s\S]*?data-wbs="2\.3"[\s\S]*?<div class="pjt-ed" role="row"><div role="cell" aria-colspan="5"><b>form of 2\.3<\/b><\/div><\/div><div class="pjt-r todo ed"[\s\S]*?data-wbs="2\.4"/);
    expect((h.match(/form of/g) || []).length).toBe(1);
  });
});

it('every built-in plan is drawn, begun or not, on hold and done, with no word out of the system\'s ways', () => {
  for (const { id } of BUILTIN_TPL) for (const start of ['2026-10-05', '2027-02-02', '2025-01-06']) for (const status of ['open', 'hold'] as const) {
    const h = page({ r: { ...makeProject({ id: 'p1', name: 'Company A', client: 'Company A', gid: null, deal: '', owner: 'สมชาย', tpl: id, start, budget: 0, at: AT, by: 'ทดสอบ' }), status } });
    expect(rows(h).length, `${id} ${start} ${status}`).toBe(BUILTIN_TPL.find((t) => t.id === id)!.phases.flatMap((x) => x.tasks).length);
    expect(h).not.toMatch(/NaN|undefined|Infinity|\u00b7/);
  }
});
