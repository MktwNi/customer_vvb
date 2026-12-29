/**
 * A joint quotation is seen as one case (owner, 29 Dec 2569, of the closed jobs: "แอบดูยากอ่ะครับ ทำให้เป็นเหมือนเส้นข้างหน้าให้รู้หน่อย
 * ได้มั้ยครับว่านี้คือเคสรวมกัน"): its companies hang on a line from the payer's name (index.css .tie), and what is the same for
 * all of them is written once, on the payer's row. Among the closed jobs, in the table and on a phone. Made-up companies and
 * amounts; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Sales } from './Sales';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, toPay, type Deal, type DealDoc, type SalesState } from '../lib/sales';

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

const YEAR = '2569', WHEN = '2026-09-01T05:00:00.000Z';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
});
afterEach(() => {
  at.ui = {};
  at.phone = false;
  vi.useRealTimers();
});

interface Job { p?: Partial<Deal>; res?: '' | 'YES' | 'NO' }
/** A joint quotation the payer "Company PAY" closed with its companies (A, B and C, all alike unless `cos` says otherwise), and jobs
 *  of their own (`own`). */
function tracker(cos: Record<string, Job> = { a: {}, b: {}, c: {} }, own: Record<string, Job> = {}, more?: (s: SalesState) => void): SalesState {
  const s = emptySales();
  s.pays = {};
  s.acts = {};
  s.cfg = { ...s.cfg, sections: ['สสว.', 'Partner'] };
  let n = 0;
  const add = (id: string, { p, res = 'YES' }: Job) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'สสว.', resp: 'มาลี', order: n++, jobStatus: 'closed', closedDate: '2026-10-13', ...p }, 'ทดสอบ', WHEN);
    if (res) s.steps[`${id}/CLOSED DEAL`] = { d: '2026-10-01', n: res };
  };
  add('pay', { p: { forecast: 300000 } });
  s.steps['pay/QUOTATION'] = { d: '2026-09-10', n: 'ใบเสนอราคาร่วม QT-2569-091' };
  for (const [id, j] of Object.entries(cos)) add(id, j);
  for (const [id, j] of Object.entries(own)) add(id, j);
  s.jqt = { pay: { title: 'CFP กาแฟ', at: WHEN, by: 'ทดสอบ' } };
  s.jqm = Object.fromEntries(Object.keys(cos).map((id, i) => [`pay/${id}`, { share: null, pct: null, at: '2026-09-01T05:00:0' + i, by: 'ทดสอบ' }]));
  more?.(s);
  return s;
}
function page(s: SalesState, ui: Partial<UIState> = {}, can?: GccEngine['can']) {
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  if (can) e.can = can; // (the account's rights)
  e.loading = false;
  at.ui = { slYear: YEAR, slView: 'closed', ...ui };
  return renderToStaticMarkup(<AppProvider engine={e}><Sales /></AppProvider>).replace(/<!-- -->/g, '');
}
const words = (h: string) => h.replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/[\s\u00a0]+/g, ' ').trim();
/** What the eye reads: without what is there only for who listens. */
const seen = (h: string) => words(h.replace(/<span class="sr-only">[^<]*<\/span>/g, ''));
/** An attribute of a piece's own tag; the first tip in a cell. */
const attr = (h: string, name: string) => new RegExp(`^<[^>]*\\s${name}="([^"]*)"`).exec(h)?.[1].replace(/&quot;/g, '"') ?? null;
const tip = (cell: string) => /\stitle="([^"]*)"/.exec(cell)?.[1].replace(/&quot;/g, '"') ?? null;
/** The rows of the closed list, and the cells of the one whose first cell names `co` ("a" of "Company A"). */
const rows = (h: string) => /<tbody>([\s\S]*?)<\/tbody>/.exec(h)![1].split(/(?=<tr)/).filter(Boolean);
const cells = (r: string) => [...r.matchAll(/<td[^>]*>[\s\S]*?<\/td>/g)].map((m) => m[0]);
const row = (h: string, co: string) => cells(rows(h).find((r) => words(cells(r)[0]).startsWith(`Company ${co.toUpperCase()}`))!);
const [NAME, SEC, OWN, RES, FC, AC, DAY] = [0, 1, 2, 3, 4, 5, 6];

describe('a joint case among the closed jobs', () => {
  it('has a row of its own cells, as any job: the payer and its quotation, หมวด, who looks after it, how it ended, the sums, the day', () => {
    const s = tracker(undefined, {}, (x) => void (x.deals.pay.co = ['สมชาย']));
    s.pays['pay/PAY1'] = toPay({ amt: 300000, due: '2026-10-05', rcv: '2026-10-05', got: 300000 })!;
    expect(row(page(s), 'pay').map(seen)).toEqual(['Company PAY ใบเสนอราคาร่วม 3 บริษัท | QT-2569-091 | CFP กาแฟ', 'สสว.', 'มาลี สมชาย', 'ได้งาน', '300,000', '300,000', '13 ต.ค. 2569', 'เปิดรอบใหม่ เปิดงานอีกครั้ง']);
  });
  it('kept to be reminded of its next round: says the day once, on its own row, and stands as it did', () => {
    const h = page(tracker({ a: {}, b: { p: { recontact: '2027-01-01' } }, c: {} }, {}, (s) => void (s.deals.pay.recontact = '2027-10-13')));
    expect(seen(row(h, 'pay')[NAME])).toBe('Company PAY ใบเสนอราคาร่วม 3 บริษัท | QT-2569-091 | CFP กาแฟ เตือนต่องาน 13 ต.ค. 2570');
    for (const co of ['a', 'b', 'c']) expect(words(row(h, co).join(' ')), co).not.toMatch(/เตือนต่องาน|เปิดรอบใหม่/);
  });
  it('has no next round to start while the payer\'s row is open, and an account that may not change it has no way to either', () => {
    const some = page(tracker({ a: {}, b: { p: { jobStatus: 'open', closedDate: '' } } }, {}, (s) => Object.assign(s.deals.pay, { jobStatus: 'open', closedDate: '' })));
    expect(seen(row(some, 'pay')[7])).toBe('เปิดงานอีกครั้ง');
    expect(seen(row(page(tracker(), {}, (c) => c.startsWith('view.')), 'pay')[7])).toBe('');
  });
  it('says how many companies it holds on the button that folds them away and brings them back', () => {
    const fold = (h: string) => /<button[^>]*class="jq-fold[^"]*"[^>]*>/.exec(row(h, 'pay')[NAME])![0], names = (h: string) => rows(h).map((r) => words(cells(r)[0]).slice(0, 11).trim());
    const open = page(tracker()), away = page(tracker(), { slCaseFold: { '|pay': 1 } });
    expect([attr(fold(open), 'aria-expanded'), attr(fold(away), 'aria-expanded')]).toEqual(['true', 'false']);
    expect(names(open)).toEqual(['Company PAY', 'Company A', 'Company B', 'Company C']);
    expect(names(away)).toEqual(['Company PAY']);
  });
  it('a search shows the companies it found in a case that was folded before it', () => {
    expect(rows(page(tracker(), { slCaseFold: { '|pay': 1 }, slF: { q: 'Company B' } })).map((r) => seen(cells(r)[0]).slice(0, 11).trim())).toEqual(['Company PAY', 'Company B']);
  });
  it('has nothing to fold where a search found the payer alone', () => {
    const h = page(tracker(), { slF: { q: 'Company PAY' } });
    expect(rows(h)).toHaveLength(1);
    expect(seen(row(h, 'pay')[NAME])).toBe('Company PAY ใบเสนอราคาร่วม 3 บริษัท | QT-2569-091 | CFP กาแฟ');
    expect(row(h, 'pay')[NAME]).not.toContain('aria-expanded');
  });
  it('every company hangs on the line from the payer\'s name, and the last one ends it', () => {
    expect(rows(page(tracker())).map((r) => attr(cells(r)[NAME], 'class'))).toEqual([null, 'tie', 'tie', 'tie end']);
  });
  it('writes what is the same for all of them once, on its own row; who listens hears it at each company', () => {
    const h = page(tracker());
    for (const co of ['a', 'b', 'c']) {
      const c = row(h, co);
      expect([SEC, OWN, RES, DAY].map((i) => seen(c[i])), co).toEqual(['', '', '', '']);
      expect([SEC, OWN, RES, DAY].map((i) => words(c[i])), co).toEqual(['สสว.', 'มาลี', 'ได้งาน', '13 ต.ค. 2569']);
    }
  });
  it('writes it at every company once one of them differs, column by column', () => {
    const h = page(tracker({ a: { p: { section: 'Partner' } }, b: { p: { resp: 'สุดา' } }, c: { p: { closedDate: '2026-09-29' }, res: 'NO' } }));
    const col = (i: number) => ['a', 'b', 'c'].map((co) => seen(row(h, co)[i]));
    expect(col(SEC)).toEqual(['Partner', 'สสว.', 'สสว.']);
    expect(col(OWN)).toEqual(['มาลี', 'สุดา', 'มาลี']);
    expect(col(RES)).toEqual(['ได้งาน', 'ได้งาน', 'ไม่ได้งาน']);
    expect(col(DAY)).toEqual(['13 ต.ค. 2569', '13 ต.ค. 2569', '29 ก.ย. 2569']);
  });
  it('names the case beside a company for who listens: the line is there for the eye alone', () => {
    const name = /<button[\s\S]*?>/.exec(row(page(tracker()), 'b')[NAME])![0];
    expect(attr(name, 'aria-label')).toBe('Company B ในใบเสนอราคาร่วมของ Company PAY');
  });
  it('folded, it still says that not all of its companies were won', () => {
    const mixed = { a: {}, b: {}, c: { res: 'NO' as const } }, folded = { slCaseFold: { '|pay': 1 as const } };
    expect(seen(row(page(tracker(mixed), folded), 'pay')[RES])).toBe('ได้งาน 2 จาก 3 บริษัท');
    expect(seen(row(page(tracker(mixed)), 'pay')[RES])).toBe('ได้งาน');
    expect(seen(row(page(tracker(), folded), 'pay')[RES])).toBe('ได้งาน');
  });
  it('gives a company its part as an amount alone; what the amount is stands in its tip', () => {
    const c = row(page(tracker()), 'a');
    expect(seen(c[FC])).toBe('100,000');
    expect(tip(c[FC])).toBe('ส่วนแบ่ง 33% ใน QT-2569-091 | นับยอดครั้งเดียวที่ใบเสนอราคาร่วม ไม่นับซ้ำในยอดรวม');
  });
  it('says what is still owed under its Actual, and keeps the rest of the words about its sums in their tips', () => {
    const s = tracker();
    s.pays['pay/PAY1'] = toPay({ amt: 180000, due: '2026-10-05', rcv: '2026-10-05', got: 180000 })!;
    s.pays['pay/PAY2'] = toPay({ amt: 120000, due: '2026-12-05' })!;
    const c = row(page(s), 'pay');
    expect([seen(c[FC]), tip(c[FC])]).toEqual(['300,000', 'ยอดของใบเสนอราคาร่วมนับครั้งเดียวที่นี่ ส่วนแบ่งของแต่ละบริษัทไม่นับซ้ำ']);
    expect(seen(c[AC])).toBe('180,000 ค้าง 120,000');
  });
  it('says so when only some of it is closed', () => {
    const h = page(tracker({ a: {}, b: { p: { jobStatus: 'open', closedDate: '' } } }, {}, (s) => Object.assign(s.deals.pay, { jobStatus: 'open', closedDate: '' })));
    expect(seen(row(h, 'pay')[NAME])).toBe('Company PAY ใบเสนอราคาร่วม 2 บริษัท | QT-2569-091 | CFP กาแฟ | ปิดแล้ว 1 จาก 2');
    expect(seen(row(h, 'pay')[DAY])).toBe('ยังเปิดอยู่');
    expect(seen(row(h, 'a')[DAY])).toBe('13 ต.ค. 2569');
    // (closed, but nobody knows when)
    expect(seen(row(page(tracker({ a: {} }, {}, (s) => void (s.deals.pay.closedDate = ''))), 'pay')[DAY])).toBe('—');
  });
});

describe('a job of its own among them', () => {
  const own = (p: Partial<Deal> = {}, more?: (s: SalesState) => void) => page(tracker(undefined, { x: { p: { forecast: 50000, actual: 50000, ...p } } }, more));
  it('stands at the level of a case: the same large name, the companies of a case in small plain letters', () => {
    const name = (co: string) => attr(/<button[\s\S]*?>/.exec(row(own(), co)[NAME])![0], 'class');
    expect(name('x')).toBe(name('pay'));
    expect(name('x')).toMatch(/(?:^| )co-name$/);
    expect(name('a')).not.toContain('co-name');
  });
  it('is not on a line', () => {
    expect(attr(row(own(), 'x')[NAME], 'class')).toBeNull();
  });
  it('leaves how an amount came about to its tip', () => {
    const c = row(own(), 'x');
    expect([seen(c[FC]), tip(c[FC])]).toEqual(['50,000', 'Forecast พิมพ์เอง แนบใบเสนอราคาเพื่อตรวจยอด']);
    expect([seen(c[AC]), tip(c[AC])]).toEqual(['50,000', 'Actual พิมพ์เอง แนบใบเสร็จเพื่อตรวจยอด']);
  });
  it('but says in the row that it is not what its document has', () => {
    const doc = { id: 'q1', deal: 'x', kind: 'qt', name: 'qt.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: 'QT-2569-001', docDate: '2026-09-01', amount: 48000, detected: 48000, target: 'forecast', at: '2026-09-02T05:00:00.000Z', by: 'ทดสอบ', cAt: '2026-09-02T05:00:00.000Z' } as unknown as DealDoc;
    const h = own({ fcAt: '2026-09-20T05:00:00.000Z' }, (s) => void (s.docs = { ...s.docs, q1: doc }));
    expect(seen(row(h, 'x')[FC])).toBe('50,000 ไม่ตรงเอกสาร');
  });
  it('has the way to its next round on the first line, before the one that opens it again', () => {
    expect(seen(row(own(), 'x')[7])).toBe('เปิดรอบใหม่ เปิดงานอีกครั้ง');
  });
});

describe('a joint case still under way', () => {
  const st = { p: { jobStatus: 'open' as const, closedDate: '' }, res: '' as const };
  const s = () => tracker({ a: st, b: st, c: st }, { x: st }, (x) => Object.assign(x.deals.pay, st.p));
  /** The rows of the table from the case on: what each is, and the class of the cell the line is drawn in. */
  const table = (ui: Partial<UIState> = {}) => {
    const h = page(s(), { slView: 'table', ...ui });
    return h.slice(h.indexOf('<tr class="jq-band')).split(/(?=<tr)/).map((r) => [attr(r, 'data-id') || (/^<tr class="(sl-gap|jq-band)/.exec(r)?.[1] ?? 'steps'), /<t[hd][^>]*class="([^"]*\btie\b[^"]*)"/.exec(r)?.[1] ?? ''].join(' ').trim());
  };
  it('has its companies on the line in the table too', () => {
    expect(table()).toEqual(['jq-band', 'a k-name tie', 'b k-name tie', 'c k-name tie end', 'x']);
  });
  it('the line goes on past a company that is opened, which stands in a frame of its own, to the next one', () => {
    expect(table({ slOpen: { b: 1 } })).toEqual(['jq-band', 'a k-name tie', 'sl-gap tie on', 'b', 'steps', 'sl-gap tie on', 'c k-name tie end', 'x']);
    // (the last of them opened: the line ends at its frame)
    expect(table({ slOpen: { c: 1 } })).toEqual(['jq-band', 'a k-name tie', 'b k-name tie', 'sl-gap tie on', 'c', 'steps', 'sl-gap', 'x']);
    // (a job of its own has none)
    expect(table({ slOpen: { x: 1 } }).slice(4)).toEqual(['sl-gap', 'x', 'steps', 'sl-gap']);
  });
  it('and on a phone', () => {
    at.phone = true;
    const h = page(s(), { slView: 'table' });
    expect([...h.matchAll(/<button[^>]*class="(jm-r[^"]*)"[^>]*aria-label="(Company \w)/g)].map((m) => [m[2], m[1]])).toEqual([['Company A', 'jm-r hv tie'], ['Company B', 'jm-r hv tie'], ['Company C', 'jm-r hv tie end']]);
  });
});
