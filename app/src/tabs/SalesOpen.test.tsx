/**
 * An opened job of the Sales Tracker (แบบ B, owner's pick, 28 Dec 2569): its steps on one line from left to right, the next
 * step's buttons under it, every installment in one column. Each state a job can have, on the table and on the phone's card,
 * for an account that edits and one that only reads. Made-up companies and amounts; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Sales } from './Sales';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, setMoneyHidden, type ActType, type Deal, type DealDoc, type PayLine, type SalesState } from '../lib/sales';
import { CAP_IDS, type CapId, type CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';

/** What the page's state is set to beside its start: there is no DOM here to click in. */
const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, phone: false }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});
/** (a phone has the cards instead of the table) */
vi.mock('../components/Sidebar', async (importOriginal) => ({ ...(await importOriginal<typeof import('../components/Sidebar')>()), useMedia: (q: string) => at.phone && q === '(max-width: 760px)' }));

const TODAY = '2026-12-28', YEAR = '2569', WHEN = '2026-10-01T03:00:00.000Z';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T05:00:00Z`));
});
afterEach(() => {
  at.ui = {};
  at.phone = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// ------------------------------------------------------------------ the made-up jobs

type Steps = Record<string, [string, string?]>;
interface Job { p?: Partial<Deal>; steps?: Steps; pays?: Record<string, Partial<PayLine>>; docs?: Partial<DealDoc>[]; acts?: [ActType, string, string, string?][] }
/** One tracker of 2569 with the jobs given, each named by its id. */
function tracker(jobs: Record<string, Job>, more?: (s: SalesState) => void): SalesState {
  const s = emptySales();
  s.pays = {};
  s.acts = {};
  Object.entries(jobs).forEach(([id, j], i) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'Partner', resp: 'ทดสอบ', order: i, ...j.p }, 'ทดสอบ', '2026-09-01T05:00:00.000Z');
    for (const [k, [d, n = '']] of Object.entries(j.steps || {})) s.steps[`${id}/${k}`] = { d, n };
    for (const [k, l] of Object.entries(j.pays || {})) s.pays![`${id}/${k}`] = { amt: 40000, pct: null, due: '', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: WHEN, by: 'ทดสอบ', ...l };
    (j.docs || []).forEach((x, k) => {
      const doc = { id: 'q' + k, deal: id, kind: 'quotation', name: 'ใบเสนอราคา.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: 'QT-2569-001', docDate: '', amount: 100000, detected: 100000, target: 'forecast', basis: 'total', stage: 'QUOTATION', at: `2026-10-1${k}T03:00:00.000Z`, by: 'ทดสอบ', ...x } as DealDoc;
      s.docs[`${id}/${doc.id}`] = doc;
    });
    (j.acts || []).forEach(([type, d, note, stage = 'CONTACT'], k) => (s.acts![`${id}/c${k}`] = { id: 'c' + k, deal: id, d, type, note, stage, pid: '', by: 'ทดสอบ', at: `${d}T0${k}:00:00.000Z` }));
  });
  more?.(s);
  return s;
}
const WON: Steps = { CONTACT: ['2026-10-05', 'คุยแล้ว'], QUOTATION: ['2026-10-12'], FOLLOW: ['2026-10-26', 'ตกลงราคาแล้ว'], 'CLOSED DEAL': ['2026-11-03', 'YES'] };

const URL = 'https://script.google.com/macros/s/AKfycbyFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFake/exec';
/** An engine holding `s`: on its own, or signed in with the rights given (without ดูยอดเงิน the team script sends no
 *  amount at all, and the engine marks the state). */
function engine(s: SalesState, caps?: CapId[]) {
  if (caps && !caps.includes('view.money')) {
    Object.values(s.deals).forEach((d) => Object.assign(d, { forecast: null, actual: null }));
    Object.values(s.docs).forEach((x) => Object.assign(x, { amount: null, detected: null }));
    Object.values(s.pays || {}).forEach((l) => Object.assign(l, { amt: null, pct: null, got: null }));
    setMoneyHidden(s, true);
  }
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  if (caps) {
    e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
    e.session = { url: URL, u: 'u1', name: 'ผู้ใช้', role: 'viewer', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'viewer', caps: Object.fromEntries(caps.map((k) => [k, 'all'])) as CapSet } as Session;
  }
  return e;
}
const READS: CapId[] = ['view.sales', 'view.plan', 'view.money', 'view.cash', 'docs.open'];
const EDITS = CAP_IDS.filter((k) => k !== 'set.users' && k !== 'set.data');

/** The tracker's page with every job open. */
function page(e: GccEngine, ui: Partial<UIState> = {}) {
  at.ui = { slYear: YEAR, slOpen: Object.fromEntries(Object.keys(e.sales.deals).map((id) => [id, 1 as const])), ...ui };
  return renderToStaticMarkup(<AppProvider engine={e}><Sales /></AppProvider>).replace(/<!-- -->/g, '');
}

// ------------------------------------------------------------------ what a person reads

/** The words of a piece of markup: a bar between the items of a line, Thai words back in one piece. */
const words = (h: string) =>
  h.replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/[\s\u00a0]+/g, ' ').trim();
/** The opened part of a job on the table. */
const row = (h: string, id = 'a') => new RegExp(`<tr[^>]*id="k-${id}"[\\s\\S]*?</tr>`).exec(h)?.[0] || '';
/** Its stops by their step, each cut to its own markup. */
const stops = (h: string) => Object.fromEntries(h.split('<li class="oj-s').slice(1).map((x) => [/data-stage="([^"]*)"/.exec(x)![1], x.split('</ol>')[0]]));
const foot = (h: string) => words(h.split('class="oj-foot"')[1] || '').replace(/^>/, '').trim();
/** The buttons of a piece of markup, "[…]" the filled ones. */
const buttons = (h: string) => [...h.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, a, t]) => (/class="[^"]*\bpri\b/.test(a) ? `[${words(t)}]` : words(t)));
const one = (j: Job, more?: (s: SalesState) => void, caps?: CapId[], ui?: Partial<UIState>) => row(page(engine(tracker({ a: j }, more), caps), ui));

describe('an opened job on the table', () => {
  it('stands on one line: what was done, the next step with its buttons under it, what is still to come', () => {
    const h = one({ steps: { CONTACT: ['2026-12-15', 'ติดต่อแล้ว จะส่งรายละเอียดไปยังอีเมลกลางของบริษัทฯ'] } }), s = stops(h);
    expect(Object.keys(s)).toEqual(['CONTACT', 'QUOTATION', 'FOLLOW', 'CLOSED DEAL', 'PAY']);
    expect(words(s.CONTACT)).toContain('CONTACT ทำแล้ว แก้ไข ติดต่อประสานงาน | 15 ธ.ค. ติดต่อแล้ว จะส่งรายละเอียดไปยังอีเมลกลางของบริษัทฯ');
    expect(words(s.QUOTATION)).toContain('QUOTATION ส่งใบเสนอราคา | ถัดไป');
    expect(buttons(s.QUOTATION)).toEqual(['[แนบใบเสนอราคา]', 'บันทึกวันที่และโน้ต']);
    expect(s.QUOTATION).toContain('aria-current="step"');
    expect(words(s.FOLLOW)).toContain('FOLLOW ยังไม่ถึง บันทึก ติดตามผล');
    expect(words(s['CLOSED DEAL'])).toContain('CLOSE ยังไม่ถึง บันทึก ผลการขาย');
    expect(words(s.PAY)).toContain('PAY ยังไม่ถึง บันทึก ชำระเงิน');
    expect(h.match(/aria-current="step"/g)).toHaveLength(1);
  });
  it('keeps the words of a note whole', () => {
    const s = stops(one({ steps: { CONTACT: ['2026-12-15', 'ขอรายละเอียดของบริษัทฯ'] } }));
    expect(s.CONTACT).toContain('<span class="th-w">รายละเอียด</span>');
    expect(s.CONTACT).toContain('<span class="th-w">บริษัทฯ</span>');
  });
  it('starts a new job at its first step, with one button', () => {
    const s = stops(one({}));
    expect(words(s.CONTACT)).toContain('CONTACT ติดต่อประสานงาน | ถัดไป');
    expect(buttons(s.CONTACT)).toEqual(['[บันทึกวันที่และโน้ต]']);
  });
  it('shows a call booked ahead on the step it belongs to, which is then the next one', () => {
    const s = stops(one({ steps: { CONTACT: ['2026-12-15', 'คุยแล้ว'], CALL2: ['2026-12-31', 'โทรถามผล'] } }));
    expect(words(s.CONTACT)).toContain('CONTACT ติดต่อประสานงาน | ถัดไป นัด 31 ธ.ค. | อีก 3 วัน');
    expect(words(s.CONTACT)).toContain('โทรถามผล');
    expect(buttons(s.CONTACT)).toEqual(['รวม 2 ครั้ง', '[บันทึกวันที่และโน้ต]']);
    // booked twice: the first one is next, the later one keeps its day in its line
    const f = stops(one({ steps: { CONTACT: ['2026-12-30', 'โทรแนะนำตัว'], FOLLOW: ['2027-01-20', 'นัดประชุม'] } }));
    expect(words(f.CONTACT)).toContain('CONTACT ติดต่อประสานงาน | ถัดไป นัด 30 ธ.ค. | อีก 2 วัน โทรแนะนำตัว');
    expect(words(f.QUOTATION)).toContain('ส่งใบเสนอราคา | ข้าม');
    expect(words(f.FOLLOW)).toContain('FOLLOW แก้ไข ติดตามผล | นัด 20 ม.ค. นัดประชุม');
  });
  it('says the type of a contact, and how many there are at the step', () => {
    const s = stops(one({ steps: { CONTACT: ['2026-12-01', 'ส่งแนะนำตัว'] }, acts: [['call', '2026-12-10', 'ขอใบเสนอราคา'], ['email', '2026-12-05', 'ส่งข้อมูล']] }));
    expect(words(s.CONTACT)).toContain('CONTACT ทำแล้ว บันทึกเพิ่ม ติดต่อประสานงาน | 10 ธ.ค. โทร ขอใบเสนอราคา');
    expect(buttons(s.CONTACT)).toEqual(['บันทึกเพิ่ม', 'รวม 3 ครั้ง']);
  });
  it('names an older stage by what it was, and says when nothing was written', () => {
    const s = stops(one({ steps: { CALL2: ['2026-12-10'] } }));
    expect(words(s.CONTACT)).toContain('10 ธ.ค. โทร บันทึกเดิม CALL2');
  });
  it('counts the contacts filed at a step that is not a contact', () => {
    const s = stops(one({ steps: { CONTACT: ['2026-11-01'], QUOTATION: ['2026-11-10', 'ส่งทางอีเมล'] }, acts: [['call', '2026-11-12', 'ถามว่าได้รับไหม', 'QUOTATION']] }));
    expect(words(s.QUOTATION)).toContain('ส่งทางอีเมล');
    expect(buttons(s.QUOTATION)).toEqual(['แก้ไข', 'แนบใบเสนอราคา', 'ติดต่อ 1 ครั้ง']);
  });
  it('shows the quotation by its amount and number, and offers a revision', () => {
    const s = stops(one({ steps: { CONTACT: ['2026-10-05'], QUOTATION: ['2026-10-12'] }, docs: [{}] }));
    expect(words(s.QUOTATION)).toContain('QUOTATION ทำแล้ว แก้ไข ส่งใบเสนอราคา | 12 ต.ค. 100,000 QT-2569-001');
    expect(buttons(s.QUOTATION)).toEqual(['แก้ไข', '100,000', 'แนบฉบับแก้ไข']);
    const two = stops(one({ steps: { CONTACT: ['2026-10-05'], QUOTATION: ['2026-10-12'] }, docs: [{}, { amount: 90000, cAt: '2026-10-20T00:00:00Z' }] }));
    expect(words(two.QUOTATION)).toContain('90,000 ฉบับที่ 2');
    const kept = stops(one({ steps: { CONTACT: ['2026-10-05'], QUOTATION: ['2026-10-12'] }, docs: [{ amount: 95000, detected: 100000, kept: true }] }));
    expect(words(kept.QUOTATION)).toContain('95,000 ไม่ตรงเอกสาร');
  });
  it('asks for the result at CLOSE, and says it once given', () => {
    const base: Steps = { CONTACT: ['2026-11-01'], QUOTATION: ['2026-11-10'], FOLLOW: ['2026-11-20', 'ตามแล้ว'] };
    const s = stops(one({ steps: base }));
    // (its link says what it takes: "บันทึก" beside the results would read as the button that saves them)
    expect(words(s['CLOSED DEAL'])).toContain('CLOSE ใส่โน้ต ผลการขาย | ถัดไป');
    expect(buttons(s['CLOSED DEAL'])).toEqual(['ใส่โน้ต', 'ได้งาน', 'ไม่ได้งาน', 'รอผล']);
    const wait = stops(one({ steps: { ...base, 'CLOSED DEAL': ['2026-12-01', 'รอบอร์ดอนุมัติ'] } }))['CLOSED DEAL'];
    expect(words(wait)).toContain('รอบอร์ดอนุมัติ');
    expect(wait).toMatch(/class="wait" aria-pressed="true"/);
    const no = stops(one({ steps: { CONTACT: ['2026-11-01'], 'CLOSED DEAL': ['2026-12-20', 'NO'] } }));
    expect(words(no['CLOSED DEAL'])).toContain('CLOSE แก้ไข ผลการขาย | 20 ธ.ค. ไม่ได้งาน');
    expect(words(no.QUOTATION)).toContain('ส่งใบเสนอราคา | ข้าม');
    expect(words(no.PAY)).toContain('PAY ชำระเงิน | ไม่ต้องทำ');
    expect(buttons(no.PAY)).toEqual([]);
  });
  describe('the payment', () => {
    const plan = { PAY1: { amt: 60000, rcv: '2026-12-01', due: '2026-12-03' }, PAY2: { amt: 36000, due: '2027-01-15', how: 'transfer' as const, note: 'เมื่อส่งรายงานฉบับร่าง' }, PAY3: { amt: 24000, due: '2027-02-15' } };
    it('lists every installment in its column, the next one with its terms and buttons', () => {
      const s = stops(one({ steps: WON, pays: plan }));
      expect(words(s.PAY)).toContain('PAY ชำระเงิน | ถัดไป');
      expect(words(s.PAY)).toMatch(/งวด 1 60,000 รับ 1 ธ\.ค\..*งวด 2 36,000 ครบ 15 ม\.ค\. \| อีก 18 วัน.*งวด 3 24,000 ครบ 15 ก\.พ\./);
      expect(words(s.PAY)).toContain('โอน | เมื่อส่งรายงานฉบับร่าง');
      expect(buttons(s.PAY).filter((b) => b !== 'แก้ไข')).toEqual(['[รับเงินแล้ว]', 'แนบใบเสร็จ']);
      expect(buttons(s.PAY).filter((b) => b === 'แก้ไข')).toHaveLength(3);
    });
    it('says what is late, part paid or over the plan', () => {
      const late = stops(one({ steps: WON, pays: { PAY1: { due: '2026-12-18' }, PAY2: { due: '2027-01-15' } } })).PAY;
      expect(words(late)).toContain('งวด 1 40,000 ครบ 18 ธ.ค. | เลยมา 10 วัน');
      const part = stops(one({ steps: WON, pays: { PAY1: { rcv: '2026-12-01', got: 10000, due: '2027-01-15' } } })).PAY;
      expect(words(part)).toContain('10,000 จาก 40,000 | ครบ 15 ม.ค. | อีก 18 วัน');
      expect(buttons(part).filter((b) => b !== 'แก้ไข')).toEqual(['[รับเงินเพิ่ม]', 'แนบใบเสร็จ', 'ถือว่ารับครบ']);
      const over = stops(one({ steps: WON, pays: { PAY1: { rcv: '2026-12-01', got: 45500 } } })).PAY;
      expect(words(over)).toContain('45,500 รับ 1 ธ.ค. | เกินแผน 5,500');
    });
    it('offers only what the account may do: a receipt with แนบเอกสาร, money by hand with แผนและรับเงิน (GPT P5-18, P6-09, P6-10)', () => {
      const acts = (pay: Partial<PayLine>, ...off: CapId[]) => buttons(stops(one({ steps: WON, pays: { PAY1: { due: '2027-01-15', ...pay }, PAY2: {} } }, undefined, EDITS.filter((k) => !off.includes(k)))).PAY).filter((b) => b !== 'แก้ไข');
      const part = { rcv: '2026-12-01', got: 10000 };
      expect(acts(part)).toEqual(['[รับเงินเพิ่ม]', 'แนบใบเสร็จ', 'ถือว่ารับครบ']);
      expect(acts(part, 'docs.up')).toEqual(['[รับเงินเพิ่ม]', 'ถือว่ารับครบ']);
      expect(acts(part, 'edit.pay')).toEqual(['[แนบใบเสร็จ]']);
      expect(acts(part, 'edit.pay', 'docs.up')).toEqual(['[บันทึกวันที่และโน้ต]']);
      expect(acts({}, 'docs.up')).toEqual(['[รับเงินแล้ว]']);
      expect(acts({}, 'edit.pay')).toEqual(['[แนบใบเสร็จ]']);
      // without a plan: the note is what is left
      const none = (...off: CapId[]) => buttons(stops(one({ p: { forecast: 100000 }, steps: { ...WON, PAY1: ['2026-12-01', 'โอนแล้ว'] } }, undefined, EDITS.filter((k) => !off.includes(k)))).PAY).filter((b) => /แนบ|บันทึกวันที่/.test(b));
      expect(none('edit.pay')).toEqual(['[แนบใบเสร็จ]', 'บันทึกวันที่และโน้ต']);
      expect(none('edit.pay', 'docs.up')).toEqual(['[บันทึกวันที่และโน้ต]']);
    });
    it('shows five installments of a long plan, the rest on asking', () => {
      const s = stops(one({ steps: WON, pays: Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['PAY' + (i + 1), i < 3 ? { rcv: '2026-12-01' } : {}])) })).PAY;
      expect([...words(s).matchAll(/งวด (\d+)/g)].map((m) => m[1])).toEqual(['3', '4', '5', '6', '7']);
      expect(buttons(s)).toContain('ดูครบ 9 งวด');
    });
    it('offers a plan after the win while there is none', () => {
      const s = stops(one({ p: { forecast: 100000 }, steps: WON })).PAY;
      expect(words(s)).toContain('ยังไม่มีแผนชำระ | จาก Forecast 100,000');
      expect(buttons(s)).toEqual(['ใส่โน้ต', '1 งวด', '2 งวด 50/50', '3 งวด', 'กำหนดเอง', 'แนบใบเสร็จ']);
    });
    it('is a plan in quiet words before the win', () => {
      const s = stops(one({ steps: { CONTACT: ['2026-12-15'] }, pays: { PAY1: { rel: 30 }, PAY2: {} } })).PAY;
      expect(words(s)).toContain('ชำระเงิน | แผน 2 งวด');
      expect(words(s)).toMatch(/งวด 1 40,000 30 วันหลังได้งาน.*งวด 2 40,000 ยังไม่กำหนดวัน/);
    });
    it('says what is still owed of a payment without a plan', () => {
      const s = stops(one({ p: { forecast: 100000, actual: 40000 }, steps: { ...WON, PAY1: ['2026-12-01', 'โอนแล้ว'] } })).PAY;
      expect(words(s)).toMatch(/PAY ชำระเงิน \| ถัดไป.*รับ 1 ธ\.ค\..*ส่วนที่เหลือ 60,000 ยังค้างรับ/);
      expect(buttons(s).filter((b) => b !== 'แก้ไข' && b !== 'บันทึก')).toEqual(['[แนบใบเสร็จ]', 'บันทึกวันที่และโน้ต']);
    });
    it('keeps an installment the plan no longer has in sight', () => {
      const s = stops(one({ steps: { ...WON, PAY3: ['2026-12-05', 'รับมัดจำเดิม'] }, pays: { PAY1: { rcv: '2026-12-01' }, PAY2: {} } })).PAY;
      expect(words(s)).toMatch(/งวด 3 นอกแผนชำระ.*รับมัดจำเดิม/);
    });
    it('is behind the job once everything is in', () => {
      const s = stops(one({ steps: WON, pays: { PAY1: { rcv: '2026-12-01' }, PAY2: { rcv: '2026-12-20' } } }));
      expect(words(s.PAY)).toContain('PAY ทำแล้ว ชำระเงิน | รับครบแล้ว');
      const single = stops(one({ p: { forecast: 100000 }, steps: { ...WON, PAY1: ['2026-12-01'] }, docs: [{ kind: 'receipt', stage: 'PAY1', target: 'actual', docNo: 'RC-1' }] }));
      expect(words(single.PAY)).toContain('PAY ทำแล้ว แก้ไข ชำระเงิน | 1 ธ.ค. 100,000 RC-1');
    });
  });
  it("sends a joint quotation's company to its quotation, whose payer pays", () => {
    const e = engine(tracker({ h: { p: { client: 'Company H' }, steps: { 'CLOSED DEAL': ['2026-11-03', 'YES'] }, pays: { PAY1: {}, PAY2: {} } }, a: { steps: { CONTACT: ['2026-10-05'], QUOTATION: ['2026-10-12', 'รวมในใบเดียวกัน'], 'CLOSED DEAL': ['2026-11-03', 'YES'] } } }, (s) => {
      s.jqt = { h: { title: 'CFP', at: WHEN, by: 'ทดสอบ' } };
      s.jqm = { 'h/a': { share: 40000, pct: null, at: WHEN, by: 'ทดสอบ' } };
    }));
    const h = row(page(e)), s = stops(h);
    expect(words(s.QUOTATION)).toContain('รวมในใบเดียวกัน');
    expect(buttons(s.QUOTATION)).toEqual(['แก้ไข', 'เปิดใบเสนอราคาร่วม']);
    expect(words(s.PAY)).toContain('PAY ชำระเงิน | ไม่ต้องทำ ชำระผ่านใบเสนอราคาร่วม');
    expect(buttons(s.PAY)).toEqual([]);
    expect(foot(h)).toContain('ผู้จ่ายชำระ 0 จาก 2 งวด | ปิดได้เมื่อผู้จ่ายชำระครบ');
  });
  it("gives a stage of the team's own its place on the line, by its name alone", () => {
    const s = stops(one({ steps: { CONTACT: ['2026-12-15'], สำรวจหน้างาน: ['2026-12-18', 'วัดพื้นที่แล้ว'] } }, (x) => (x.cfg = { ...x.cfg, stages: ['CONTACT', 'สำรวจหน้างาน', 'QUOTATION', 'FOLLOW', 'CLOSED DEAL', 'PAY1', 'PAY2'] })));
    expect(Object.keys(s)).toEqual(['CONTACT', 'สำรวจหน้างาน', 'QUOTATION', 'FOLLOW', 'CLOSED DEAL', 'PAY']);
    expect(words(s.สำรวจหน้างาน)).toContain('สำรวจหน้างาน ทำแล้ว แก้ไข 18 ธ.ค. วัดพื้นที่แล้ว');
  });
  it("a line of more than the five steps may be wider than its row: it scrolls in itself, the page does not", () => {
    const team = (stages: string[]) => (x: SalesState) => void (x.cfg = { ...x.cfg, stages });
    const box = (h: string) => /<div class="(oj[^"]*)"/.exec(h)?.[1];
    expect(box(one({}, team(['CONTACT', 'QUOTATION', 'FOLLOW', 'CLOSED DEAL', 'PAY1'])))).toBe('oj');
    expect(box(one({}, team(['CONTACT', 'สำรวจหน้างาน', 'QUOTATION', 'FOLLOW', 'CLOSED DEAL', 'PAY1'])))).toBe('oj many');
  });

  describe('its foot', () => {
    it('records a contact, counts them, opens the details and says when the job can be closed', () => {
      const h = one({ steps: { CONTACT: ['2026-12-15'] } });
      expect(foot(h)).toBe('บันทึกการติดต่อ | ติดต่อแล้ว 1 ครั้ง | รายละเอียดทั้งหมด ปิดงานได้เมื่อผลเป็น NO หรือรับเงินครบ');
      expect(foot(one({}))).toContain('บันทึกการติดต่อ | ยังไม่ได้ติดต่อ | รายละเอียดทั้งหมด');
    });
    it('has the button once the job can be closed', () => {
      const paid = one({ steps: WON, pays: { PAY1: { rcv: '2026-12-01' } } });
      expect(foot(paid)).toContain('รับเงินครบแล้ว ปิดงาน');
      expect(buttons(paid.split('class="oj-foot"')[1])).toEqual(['บันทึกการติดต่อ', 'รายละเอียดทั้งหมด', '[ปิดงาน]']);
      expect(foot(one({ steps: { 'CLOSED DEAL': ['2026-12-20', 'NO'] } }))).toContain('ผลเป็น NO ปิดงาน');
    });
    it('keeps the contacts of a step the job no longer has within reach', () => {
      const h = one({ steps: { CONTACT: ['2026-12-15'] }, acts: [['call', '2026-12-01', 'เรื่องเดิม', 'ขั้นที่ลบแล้ว']] });
      expect(foot(h)).toContain('ติดต่อแล้ว 2 ครั้ง | นอกขั้นตอน 1 ครั้ง');
    });
  });

  describe('for an account that only reads', () => {
    it('has the same facts and no button that changes them', () => {
      const h = one({ steps: { CONTACT: ['2026-12-15', 'คุยแล้ว'] }, acts: [['call', '2026-12-10', 'ขอใบเสนอราคา']] }, undefined, READS), s = stops(h);
      expect(words(s.CONTACT)).toContain('CONTACT ทำแล้ว ติดต่อประสานงาน | 15 ธ.ค. คุยแล้ว');
      expect(words(s.QUOTATION)).toContain('QUOTATION ส่งใบเสนอราคา | ถัดไป');
      expect(buttons(h)).toEqual(['รวม 2 ครั้ง', 'รายละเอียดทั้งหมด']);
      expect(foot(h)).toBe('ติดต่อแล้ว 2 ครั้ง | รายละเอียดทั้งหมด ยังไม่มีผลการขาย');
      const won = one({ steps: WON, pays: { PAY1: { rcv: '2026-12-01' }, PAY2: {} } }, undefined, READS);
      expect(buttons(won)).toEqual(['รายละเอียดทั้งหมด']);
      const ready = one({ steps: { 'CLOSED DEAL': ['2026-12-20', 'NO'] } }, undefined, READS);
      expect(foot(ready)).toContain('ผลเป็น NO | พร้อมปิดงาน');
      const wait = stops(one({ steps: { 'CLOSED DEAL': ['2026-12-01', 'รอบอร์ดอนุมัติ'] } }, undefined, READS))['CLOSED DEAL'];
      expect(words(wait)).toContain('CLOSE ผลการขาย | รอผลตั้งแต่ 1 ธ.ค. รอบอร์ดอนุมัติ');
    });
    it('has no amounts when it may not see them', () => {
      const h = one({ p: { forecast: 100000 }, steps: WON, pays: { PAY1: { rcv: '2026-12-01' }, PAY2: { due: '2027-01-15' } }, docs: [{}] }, undefined, ['view.sales']);
      expect(words(h)).not.toMatch(/\d{2},\d{3}/);
      expect(words(stops(h).PAY)).toMatch(/งวด 1 .*รับแล้ว.*งวด 2/);
    });
  });

  describe('one thing at a time opens under the line', () => {
    it('is the editor of the step, whose own buttons step aside', () => {
      const h = one({ steps: { CONTACT: ['2026-12-15'] } }, undefined, undefined, { slEdit: { id: 'a', stage: 'QUOTATION' } });
      expect(h.split('class="oj-pane')).toHaveLength(2);
      expect(buttons(stops(h).QUOTATION)).toEqual([]);
      const pane = h.split('class="oj-pane')[1].split('class="oj-foot"')[0];
      expect(words(pane)).toContain('QUOTATION ส่งใบเสนอราคา');
      expect(buttons(pane)).toEqual(expect.arrayContaining(['แนบใบเสนอราคา', '[บันทึก]', 'ยกเลิก']));
      expect(buttons(h).filter((b) => b.startsWith('['))).toEqual(['[บันทึก]']);
    });
    it('records the money of an installment, or more of it where some came in', () => {
      const pane = (rcv: Partial<PayLine>) => one({ steps: WON, pays: { PAY1: { due: '2027-01-15', ...rcv }, PAY2: {} } }, undefined, undefined, { slEdit: { id: 'a', stage: 'PAY1' } }).split('class="oj-pane')[1].split('class="oj-foot"')[0];
      expect(buttons(pane({}))).toEqual(expect.arrayContaining(['รับเงินแล้ว', 'แนบใบเสร็จ']));
      expect(buttons(pane({ rcv: '2026-12-01', got: 10000 }))).toEqual(expect.arrayContaining(['รับเงินเพิ่ม', 'แนบใบเสร็จ']));
      expect(buttons(pane({ rcv: '2026-12-01', got: 10000 }))).not.toContain('รับเงินแล้ว');
    });
    it('its money and its receipt only for an account that may record them (GPT P6-09, P6-10)', () => {
      const pane = (...off: CapId[]) => buttons(one({ steps: WON, pays: { PAY1: { due: '2027-01-15' }, PAY2: {} } }, undefined, EDITS.filter((k) => !off.includes(k)), { slEdit: { id: 'a', stage: 'PAY1' } }).split('class="oj-pane')[1].split('class="oj-foot"')[0]).filter((b) => /รับเงิน|แนบ/.test(b));
      expect(pane()).toEqual(['รับเงินแล้ว', 'แนบใบเสร็จ']);
      expect(pane('docs.up')).toEqual(['รับเงินแล้ว']);
      expect(pane('edit.pay')).toEqual(['แนบใบเสร็จ']);
      expect(pane('docs.up', 'edit.pay')).toEqual([]);
    });
    it('starts from the day the money came in, also where the step has none (recorded by an account that may not edit the job)', () => {
      const day = (h: string) => /aria-label="วันที่ PAY1 ([^"]*?) — /.exec(h)?.[1].replace(/\u00a0/g, ' ');
      const paid = (steps: Steps): Job => ({ steps: { ...WON, ...steps }, pays: { PAY1: { due: '2026-12-10' }, PAY2: {} }, docs: [{ kind: 'receipt', name: 'ใบเสร็จ.pdf', docNo: 'RC-1', docDate: '2026-12-05', amount: 10000, detected: 10000, target: 'actual', stage: 'PAY1' }] });
      const ui: Partial<UIState> = { slEdit: { id: 'a', stage: 'PAY1' } };
      expect(day(one(paid({}), undefined, undefined, ui))).toBe('5 ธ.ค. 2569');
      expect(day(one(paid({ PAY1: ['2026-12-03', 'เงินเข้าแล้ว'] }), undefined, undefined, ui))).toBe('3 ธ.ค. 2569');
      expect(day(one({ steps: WON, pays: { PAY1: { due: '2026-12-10' }, PAY2: {} } }, undefined, undefined, ui))).toBe('28 ธ.ค. 2569'); // nothing yet: today
    });
    it('names an older record by where it is stored', () => {
      const h = one({ steps: { CALL2: ['2026-12-10', 'เดิม'] } }, undefined, undefined, { slEdit: { id: 'a', stage: 'CALL2' } });
      expect(words(h.split('class="oj-pane')[1])).toContain('CONTACT บันทึกเดิม CALL2');
    });
    it('is the result over the bar at CLOSE', () => {
      const h = one({ steps: { CONTACT: ['2026-12-15'], 'CLOSED DEAL': ['2026-12-20', 'NO'] } }, undefined, undefined, { slEdit: { id: 'a', stage: 'CLOSED DEAL' } });
      const pane = h.split('class="oj-pane')[1].split('class="oj-foot"')[0];
      expect(buttons(pane).slice(0, 3)).toEqual(['ได้งาน', 'ไม่ได้งาน', 'รอผล']);
    });
    it('is a new contact, with its type, day and step', () => {
      const h = one({ steps: { CONTACT: ['2026-12-15'] } }, undefined, undefined, { slEdit: { id: 'a', stage: '', act: 1 } });
      const pane = h.split('class="oj-pane')[1].split('class="oj-foot"')[0];
      expect(words(pane)).toContain('บันทึกการติดต่อ');
      expect(buttons(pane)).toEqual(expect.arrayContaining(['โทร', 'อีเมล', 'นัดพบ', '[บันทึก]', 'ยกเลิก']));
      expect(foot(h)).toMatch(/^ติดต่อแล้ว 1 ครั้ง/);
    });
    it('is nothing for an account that only reads, whatever the page remembers', () => {
      const h = one({ steps: { CONTACT: ['2026-12-15'] } }, undefined, READS, { slEdit: { id: 'a', stage: 'QUOTATION' } });
      expect(words(h)).toContain('QUOTATION ส่งใบเสนอราคา | ถัดไป');
      expect(h).not.toContain('oj-pane');
    });
  });
  it('shows the check of a quotation beside it, for an account with accounts too', () => {
    const e = engine(tracker({ a: { steps: { CONTACT: ['2026-10-05'], QUOTATION: ['2026-10-12'] }, docs: [{}] } }), EDITS);
    vi.spyOn(e, 'qtCheckFor').mockReturnValue({ status: 'wait', rec: null } as unknown as ReturnType<GccEngine['qtCheckFor']>);
    expect(words(stops(row(page(e))).QUOTATION)).toContain('100,000 QT-2569-001 รอตรวจ แนบฉบับแก้ไข');
  });
  it('leaves the small progress line of the row above to the line itself', () => {
    const h = page(engine(tracker({ a: { steps: { CONTACT: ['2026-12-15'] } } })));
    expect(/<tr class="sl-row[^"]*og[^>]*>[\s\S]*?<\/tr>/.exec(h)![0]).not.toContain('class="pg"');
    expect(page(engine(tracker({ a: { steps: { CONTACT: ['2026-12-15'] } } })), { slOpen: {} })).toContain('class="pg"');
  });
});

// ------------------------------------------------------------------ on a phone

/** The opened part of a job's card cut into its pieces: the line's stops, the band under it, the step before, the
 *  expenses, what is typed or listed, the foot. */
function card(h: string, id = 'a'): Record<string, string> {
  const c = new RegExp(`<div[^>]*id="mk-${id}"[\\s\\S]*?</article>`).exec(h)?.[0] || '';
  return Object.fromEntries(c.split(/(?=<\w+ class="oj-(?:stops|at|was|xp|pane|foot)[" ])/).slice(1).map((x) => [/class="oj-(\w+)/.exec(x)![1], x]));
}
function phone(j: Job, more?: (s: SalesState) => void, caps?: CapId[], ui?: Partial<UIState>) {
  at.phone = true;
  return card(page(engine(tracker({ a: j }, more), caps), ui));
}
const labels = (h: string) => [...h.matchAll(/<button[^>]*aria-label="([^"]*)"/g)].map((m) => words(m[1]));
/** (whoever works on the jobs but does not see their expenses: the usual account) */
const SALES = EDITS.filter((k) => k !== 'view.exp' && k !== 'edit.exp');

describe('an opened job on a phone', () => {
  it('has the whole line, the next step with its buttons in a band, then the step before it', () => {
    const c = phone({ steps: { CONTACT: ['2026-12-15', 'ติดต่อแล้ว จะส่งรายละเอียดไปยังอีเมลกลางของบริษัทฯ'] } }, undefined, SALES);
    expect(Object.keys(c)).toEqual(['stops', 'at', 'was', 'foot']);
    expect(buttons(c.stops)).toEqual(['CONTACT', 'QUOTATION', 'FOLLOW', 'CLOSE', 'PAY']);
    expect(words(c.at)).toBe('ถัดไป QUOTATION ส่งใบเสนอราคา แนบใบเสนอราคา บันทึกวันที่และโน้ต');
    expect(buttons(c.at)).toEqual(['[แนบใบเสนอราคา]', 'บันทึกวันที่และโน้ต']);
    expect(words(c.was)).toBe('CONTACT ติดต่อประสานงาน | 15 ธ.ค. แก้ไข ติดต่อแล้ว จะส่งรายละเอียดไปยังอีเมลกลางของบริษัทฯ');
    expect(foot(c.foot)).toBe('บันทึกการติดต่อ | ติดต่อแล้ว 1 ครั้ง ปิดงานได้เมื่อผลเป็น NO หรือรับเงินครบ');
  });
  it('says of every stop what it is and where it stands, and which one the band shows', () => {
    const c = phone({ steps: { CONTACT: ['2026-12-15'] } });
    expect(labels(c.stops)).toEqual(['CONTACT ติดต่อประสานงาน ทำแล้ว 15 ธ.ค.', 'QUOTATION ส่งใบเสนอราคา ถัดไป', 'FOLLOW ติดตามผล ยังไม่ถึง', 'CLOSE ผลการขาย ยังไม่ถึง', 'PAY ชำระเงิน ยังไม่ถึง']);
    expect(c.stops.match(/aria-current="step"/g)).toHaveLength(1);
    expect(/<button[^>]*aria-pressed="true"[^>]*>/.exec(c.stops)![0]).toMatch(/data-stage="QUOTATION".*aria-current="step"|aria-current="step".*data-stage="QUOTATION"/);
    expect(labels(phone({ steps: WON, pays: { PAY1: { rcv: '2026-12-01' } } }).stops).slice(3)).toEqual(['CLOSE ผลการขาย ได้งาน 3 พ.ย.', 'PAY ชำระเงิน รับครบแล้ว']);
    expect(labels(phone({ steps: { CONTACT: ['2026-12-01'], 'CLOSED DEAL': ['2026-12-20', 'NO'] } }).stops)).toEqual(['CONTACT ติดต่อประสานงาน ทำแล้ว 1 ธ.ค.', 'QUOTATION ส่งใบเสนอราคา ข้าม', 'FOLLOW ติดตามผล ข้าม', 'CLOSE ผลการขาย ไม่ได้งาน 20 ธ.ค.', 'PAY ชำระเงิน ไม่ต้องทำ']);
  });
  it('starts a new job at its first step', () => {
    const c = phone({}, undefined, SALES);
    expect(Object.keys(c)).toEqual(['stops', 'at', 'foot']);
    expect(words(c.at)).toBe('ถัดไป CONTACT ติดต่อประสานงาน บันทึกวันที่และโน้ต');
    expect(buttons(c.at)).toEqual(['[บันทึกวันที่และโน้ต]']);
  });
  it('has what was agreed for the next step in the band', () => {
    const c = phone({ steps: { CONTACT: ['2026-12-15', 'คุยแล้ว'], CALL2: ['2026-12-31', 'โทรถามผล'] } });
    expect(words(c.at)).toBe('ถัดไป CONTACT ติดต่อประสานงาน นัด 31 ธ.ค. | อีก 3 วัน โทร โทรถามผล รวม 2 ครั้ง บันทึกวันที่และโน้ต');
  });
  it('has the contacts, the quotation and its check in the step before', () => {
    const a = phone({ steps: { CONTACT: ['2026-12-01', 'ส่งแนะนำตัว'] }, acts: [['call', '2026-12-10', 'ขอใบเสนอราคา'], ['email', '2026-12-05', 'ส่งข้อมูล']] });
    expect(words(a.was)).toBe('CONTACT ติดต่อประสานงาน | 10 ธ.ค. บันทึกเพิ่ม โทร ขอใบเสนอราคา รวม 3 ครั้ง');
    const q = phone({ steps: { CONTACT: ['2026-10-05'], QUOTATION: ['2026-10-12'] }, docs: [{}] });
    expect(words(q.was)).toBe('QUOTATION ส่งใบเสนอราคา | 12 ต.ค. แก้ไข 100,000 QT-2569-001 แนบฉบับแก้ไข');
    const none = phone({ steps: { CONTACT: ['2026-10-05'], QUOTATION: ['2026-10-12', 'ส่งทางอีเมล'] }, acts: [['call', '2026-11-12', 'ถามว่าได้รับไหม', 'QUOTATION']] });
    expect(buttons(none.was)).toEqual(['แก้ไข', 'แนบใบเสนอราคา', 'ติดต่อ 1 ครั้ง']);
  });
  it('asks for the result at CLOSE, waits for it, and says it once given', () => {
    const base: Steps = { CONTACT: ['2026-11-01'], QUOTATION: ['2026-11-10'], FOLLOW: ['2026-11-20', 'ตามแล้ว'] };
    const c = phone({ steps: base });
    expect(words(c.at)).toBe('ถัดไป CLOSE ผลการขาย ใส่โน้ต ได้งาน ไม่ได้งาน รอผล');
    expect(words(c.was)).toContain('FOLLOW ติดตามผล | 20 พ.ย. แก้ไข ตามแล้ว');
    const wait = phone({ steps: { ...base, 'CLOSED DEAL': ['2026-12-01', 'รอบอร์ดอนุมัติ'] } });
    expect(words(wait.at)).toBe('CLOSE ผลการขาย | รอผลตั้งแต่ 1 ธ.ค. แก้ไข รอบอร์ดอนุมัติ ได้งาน ไม่ได้งาน รอผล');
    const no = phone({ steps: { ...base, 'CLOSED DEAL': ['2026-12-20', 'NO'] } }, undefined, SALES);
    expect(Object.keys(no)).toEqual(['stops', 'at', 'was', 'foot']);
    expect(words(no.at)).toBe('CLOSE ผลการขาย | 20 ธ.ค. แก้ไข ไม่ได้งาน');
    expect(words(no.was)).toContain('FOLLOW ติดตามผล | 20 พ.ย.');
    // (the button "ปิดงาน" stands over the line already, by "ซ่อน")
    expect(foot(no.foot)).toBe('บันทึกการติดต่อ | ติดต่อแล้ว 2 ครั้ง ผลเป็น NO');
  });
  it('lists the installments in the band, the next one with its terms and buttons', () => {
    const pays = { PAY1: { amt: 60000, rcv: '2026-12-01', due: '2026-12-03' }, PAY2: { amt: 36000, due: '2027-01-15', how: 'transfer' as const, note: 'เมื่อส่งรายงานฉบับร่าง' }, PAY3: { amt: 24000, due: '2027-02-15' } };
    const c = phone({ steps: WON, pays }, undefined, SALES);
    expect(Object.keys(c)).toEqual(['stops', 'at', 'foot']);
    expect(words(c.at)).toBe('ถัดไป PAY ชำระเงิน งวด 1 60,000 รับ 1 ธ.ค. งวด 2 36,000 ครบ 15 ม.ค. | อีก 18 วัน โอน | เมื่อส่งรายงานฉบับร่าง งวด 3 24,000 ครบ 15 ก.พ. รับเงินแล้ว แนบใบเสร็จ');
    expect(buttons(c.at)).toEqual(['[รับเงินแล้ว]', 'แนบใบเสร็จ']);
    expect(foot(c.foot)).toContain('รับแล้ว 1 จาก 3 งวด');
    const paid = phone({ steps: WON, pays: { PAY1: { rcv: '2026-12-01' } } });
    expect(words(paid.at)).toBe('PAY ชำระเงิน | รับครบแล้ว งวดเดียว 40,000 รับ 1 ธ.ค.');
    expect(foot(paid.foot)).toContain('รับเงินครบแล้ว');
  });
  it('offers a plan after the win while there is none', () => {
    const c = phone({ p: { forecast: 100000 }, steps: WON });
    expect(words(c.at)).toContain('ยังไม่มีแผนชำระ | จาก Forecast 100,000');
    expect(buttons(c.at)).toEqual(['ใส่โน้ต', '1 งวด', '2 งวด 50/50', '3 งวด', 'กำหนดเอง', 'แนบใบเสร็จ']);
  });
  it('offers in the editor of a payment only what the account may do (GPT P6-09, P6-10)', () => {
    const pane = (...off: CapId[]) => {
      const p = phone({ steps: WON, pays: { PAY1: { due: '2027-01-15' }, PAY2: {} } }, undefined, SALES.filter((k) => !off.includes(k)), { slEdit: { id: 'a', stage: 'PAY1' } }).at.split('class="oj-ced"')[1];
      return [buttons(p).filter((b) => /รับเงิน|แนบ/.test(b)), words(p).includes('หรือบันทึกโน้ต')];
    };
    expect(pane()).toEqual([['แนบใบเสร็จ', 'รับเงินแล้ว (ไม่มีไฟล์)'], true]);
    expect(pane('docs.up')).toEqual([['รับเงินแล้ว'], true]);
    expect(pane('edit.pay')).toEqual([['แนบใบเสร็จ'], true]);
    expect(pane('docs.up', 'edit.pay')).toEqual([[], false]);
  });
  it('has the marks alone on a line of more stops than its names have room for', () => {
    const st = (x: SalesState) => void (x.cfg = { ...x.cfg, stages: ['CONTACT', 'สำรวจหน้างาน', 'QUOTATION', 'FOLLOW', 'CLOSED DEAL', 'PAY1', 'PAY2'] });
    expect(phone({}, st).stops).toMatch(/^<div class="oj-stops many"/);
    expect(labels(phone({}, st).stops)[1]).toBe('สำรวจหน้างาน ยังไม่ถึง');
    expect(phone({}).stops).toMatch(/^<div class="oj-stops"/);
  });

  describe('what is typed takes the place of what the step holds', () => {
    it("is the step's editor in the band", () => {
      const c = phone({ steps: { CONTACT: ['2026-12-15'] } }, undefined, undefined, { slEdit: { id: 'a', stage: 'QUOTATION' } });
      expect(words(c.at)).toMatch(/^QUOTATION ส่งใบเสนอราคา แนบใบเสนอราคา หรือบันทึกโน้ต/);
      expect(c.at).toContain('<textarea');
      expect(buttons(c.at)).toEqual(expect.arrayContaining(['แนบใบเสนอราคา', '[บันทึก]', 'ยกเลิก']));
      expect(buttons(c.at)).not.toContain('บันทึกวันที่และโน้ต');
    });
    it('is another step in the band while its record is corrected, an older one by where it is stored', () => {
      const c = phone({ steps: { CONTACT: ['2026-12-15', 'คุยแล้ว'] } }, undefined, SALES, { slEdit: { id: 'a', stage: 'CONTACT' } });
      expect(Object.keys(c)).toEqual(['stops', 'at', 'foot']);
      expect(words(c.at)).toMatch(/^CONTACT ติดต่อประสานงาน/);
      expect(/<button[^>]*aria-pressed="true"[^>]*>/.exec(c.stops)![0]).toContain('data-stage="CONTACT"');
      const old = phone({ steps: { CALL2: ['2026-12-10', 'เดิม'] } }, undefined, undefined, { slEdit: { id: 'a', stage: 'CALL2' } });
      expect(words(old.at)).toMatch(/^CONTACT บันทึกเดิม CALL2/);
    });
    it('says which installment, and how much', () => {
      const c = phone({ steps: WON, pays: { PAY1: { amt: 60000, rcv: '2026-12-01' }, PAY2: { amt: 36000, due: '2027-01-15' } } }, undefined, undefined, { slEdit: { id: 'a', stage: 'PAY2' } });
      expect(words(c.at)).toMatch(/^PAY2 ชำระงวดที่ 2 36,000 \| ครบ 15 ม\.ค\. \| อีก 18 วัน แนบใบเสร็จ รับเงินแล้ว \(ไม่มีไฟล์\) หรือบันทึกโน้ต/);
      const part = phone({ steps: WON, pays: { PAY1: { amt: 60000, rcv: '2026-12-01', got: 20000 } } }, undefined, undefined, { slEdit: { id: 'a', stage: 'PAY1' } });
      expect(buttons(part.at)).toEqual(expect.arrayContaining(['แนบใบเสร็จ', 'รับเงินเพิ่ม (ไม่มีไฟล์)']));
    });
    it('is a new contact over the foot', () => {
      const c = phone({ steps: { CONTACT: ['2026-12-15'] } }, undefined, SALES, { slEdit: { id: 'a', stage: '', act: 1 } });
      expect(Object.keys(c)).toEqual(['stops', 'at', 'was', 'pane', 'foot']);
      expect(words(c.pane)).toContain('บันทึกการติดต่อ');
      expect(buttons(c.pane)).toEqual(expect.arrayContaining(['โทร', 'อีเมล', 'นัดพบ', '[บันทึก]', 'ยกเลิก']));
      expect(foot(c.foot)).toMatch(/^ติดต่อแล้ว 1 ครั้ง/);
    });
  });
  it('keeps the contacts of a step the job no longer has within reach', () => {
    const c = phone({ steps: { CONTACT: ['2026-12-15'] }, acts: [['call', '2026-12-01', 'เรื่องเดิม', 'ขั้นที่ลบแล้ว']] });
    expect(buttons(c.foot)).toEqual(['บันทึกการติดต่อ', 'นอกขั้นตอน 1 ครั้ง']);
  });
  it("has the job's expenses in a piece of their own, for who may see them", () => {
    const j: Job = { steps: { CONTACT: ['2026-12-15'] } };
    expect(words(phone(j).xp)).toBe('ค่าใช้จ่าย | ยังไม่มี บันทึกค่าใช้จ่าย');
    expect(phone(j, undefined, SALES).xp).toBeUndefined();
    expect(phone(j, undefined, EDITS.filter((k) => k !== 'view.money')).xp).toBeUndefined();
  });
  it('has the same facts and no button that changes them for an account that only reads', () => {
    const c = phone({ steps: { CONTACT: ['2026-12-15', 'คุยแล้ว'] }, acts: [['call', '2026-12-10', 'ขอใบเสนอราคา']] }, undefined, READS, { slEdit: { id: 'a', stage: 'QUOTATION' } });
    expect(words(c.at)).toBe('ถัดไป QUOTATION ส่งใบเสนอราคา');
    expect(words(c.was)).toBe('CONTACT ติดต่อประสานงาน | 15 ธ.ค. คุยแล้ว รวม 2 ครั้ง');
    expect(foot(c.foot)).toBe('ติดต่อแล้ว 2 ครั้ง ยังไม่มีผลการขาย');
    const won = phone({ steps: WON, pays: { PAY1: { rcv: '2026-12-01' }, PAY2: {} } }, undefined, READS);
    expect(buttons(won.at)).toEqual([]);
  });
  it('has no amounts for an account that may not see them', () => {
    const c = phone({ p: { forecast: 100000 }, steps: WON, pays: { PAY1: { rcv: '2026-12-01' }, PAY2: { due: '2027-01-15' } }, docs: [{}] }, undefined, ['view.sales']);
    expect(words(c.at)).toMatch(/งวด 1 .*รับแล้ว.*งวด 2/);
    expect(words(Object.values(c).join(' '))).not.toMatch(/\d{2},\d{3}/);
  });
});
