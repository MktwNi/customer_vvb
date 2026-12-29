/**
 * ผู้ดูแลหลัก and ผู้ดูแลรอง on the pages (owner, 29 Dec 2569): whose jobs "ของฉัน" shows, how a job names its people in the table,
 * on the phone's card, in the job's own panel and among the closed jobs, and who may change them; สรุปผู้บริหาร filters by the
 * ผู้ดูแลหลัก alone. Made-up companies and people; react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { Sales } from './Sales';
import { BizView } from './BizView';
import { ContactCard, DealPanel } from '../components/DealPanel';
import { AddCustomer, jobFields } from '../components/AddCustomer';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, type Deal } from '../lib/sales';
import { CAP_IDS, type CapId, type CapSet } from '../lib/caps';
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
/** (a phone has the cards instead of the table) */
vi.mock('../components/Sidebar', async (importOriginal) => ({ ...(await importOriginal<typeof import('../components/Sidebar')>()), useMedia: (q: string) => at.phone && q === '(max-width: 760px)' }));

const YEAR = '2569', ME = 'มาลี';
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

const URL = 'https://script.google.com/macros/s/AKfycbyFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFake/exec';
/** Signed in as มาลี, with every right (`own`: ดีลและขั้นตอน for her own work only), on a team script that knows ผู้ดูแลรอง. */
function engine(own = false) {
  const s = emptySales();
  const jobs: Record<string, Partial<Deal>> = {
    a: { resp: 'สมชาย', co: ['มาลี', 'วิชัย'] }, b: { resp: 'มาลี' }, c: { resp: 'วิชัย' }, d: { resp: '' }, e: { resp: 'สุดา', co: ['มาลี'], jobStatus: 'closed', closedDate: '2026-12-01' },
  };
  Object.entries(jobs).forEach(([id, p], i) => (s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'Partner', order: i, ...p }, 'ทดสอบ', '2026-09-01T05:00:00.000Z')));
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  e.crm.team = ['สมชาย', 'มาลี'];
  e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
  const caps = Object.fromEntries((CAP_IDS as CapId[]).map((k) => [k, k === 'edit.deal' && own ? 'own' : 'all'])) as CapSet;
  e.session = { url: URL, u: 'u1', name: ME, role: 'sales', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: own ? 'x1' : 'sales', caps } as Session;
  (e as unknown as { caps: object }).caps = { url: URL, co: true };
  return e;
}
const html = (h: string) => h.replace(/<!-- -->/g, '');
const words = (h: string) => h.replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/[\s\u00a0]+/g, ' ').trim();
function sales(ui: Partial<UIState> = {}, e = engine()) {
  at.ui = { slYear: YEAR, ...ui };
  return html(renderToStaticMarkup(<AppProvider engine={e}><Sales /></AppProvider>));
}
function panel(id: string, e = engine()) {
  at.ui = { slYear: YEAR, deal: id };
  return html(renderToStaticMarkup(<AppProvider engine={e}><DealPanel /></AppProvider>));
}
/** The panel's card with the fields, opened (it is folded at first). */
function fields(id: string, e = engine()) {
  at.ui = { slYear: YEAR, deal: id };
  const d = e.sales.deals[id];
  return html(renderToStaticMarkup(<AppProvider engine={e}><ContactCard d={d} ro={!e.canDeal('edit.deal', d)} startOpen /></AppProvider>));
}
/** The cell of ผู้รับผิดชอบ of a job in the table. */
const cell = (h: string, id: string) => /<td class="k-resp">([\s\S]*?)<\/td>/.exec(new RegExp(`<tr class="sl-row[^>]*data-id="${id}"[\\s\\S]*?</tr>`).exec(h)?.[0] || '')?.[1] || '';
const attr = (h: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(h)?.[1];
/** The "ของฉัน" button: pressed or not, and its count. */
const mine = (h: string) => /<button type="button" aria-pressed="(true|false)"[^>]*>ของฉัน<span class="n">(\d+)<\/span>/.exec(h)?.slice(1);
const rows = (h: string) => [...h.matchAll(/<tr class="sl-row[^>]*data-id="(\w+)"/g)].map((m) => m[1]);

describe('ของฉัน', () => {
  it('counts and shows the jobs one looks after, as the main one or with others', () => {
    expect(mine(sales())).toEqual(['false', '2']);
    const h = sales({ slF: { resp: { v: [ME] } } });
    expect(mine(h)).toEqual(['true', '2']);
    expect(rows(h).sort()).toEqual(['a', 'b']);
  });
  it('is not what is on when the filter reads the ผู้ดูแลหลัก alone, and that filter says so', () => {
    const h = sales({ slF: { resp: { v: [ME], main: true } } });
    // (its count is of the rows the filters leave, as the other views' are)
    expect(mine(h)).toEqual(['false', '1']);
    expect(rows(h)).toEqual(['b']);
    expect(words(h)).toContain('ผู้ดูแลหลัก คือ มาลี (ฉัน)');
  });
});

describe('the table', () => {
  it('names the main one, then a ผู้ดูแลรอง under it and how many more; the whole line in the tooltip', () => {
    const h = sales();
    expect(words(cell(h, 'a'))).toBe('สมชาย มาลี +1');
    expect(attr(cell(h, 'a'), 'title')).toBe('ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี, วิชัย กดเพื่อเปลี่ยน');
    expect(attr(cell(h, 'a'), 'aria-label')).toBe('ผู้รับผิดชอบ Company A: สมชาย, มาลี, วิชัย');
    expect(words(cell(h, 'b'))).toBe('มาลี');
    expect(attr(cell(h, 'b'), 'title')).toBe('ผู้รับผิดชอบ มาลี กดเพื่อเปลี่ยน');
    expect(words(cell(h, 'd'))).toBe('มอบหมาย');
  });
  it('whoever may not change them reads them: another\'s job, and the one she is a ผู้ดูแลรอง of', () => {
    const h = sales({}, engine(true));
    expect(cell(h, 'b')).toContain('<button');
    for (const id of ['a', 'c', 'd']) expect(cell(h, id)).not.toContain('<button');
    expect(words(cell(h, 'a'))).toBe('สมชาย มาลี +1');
    expect(attr(cell(h, 'a'), 'title')).toBe('ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี, วิชัย');
    expect(words(cell(h, 'd'))).toBe('—');
  });
  it('the phone\'s card: the main one and how many more', () => {
    at.phone = true;
    const h = sales();
    const card = (id: string) => words(/<span class="sl-ct">([\s\S]*?)<\/span>/.exec(new RegExp(`<article[^>]*data-id="${id}"[\\s\\S]*?</article>`).exec(h)![0])![1]);
    expect(card('a')).toBe('สมชาย +2 | ยังไม่ได้ติดต่อ');
    expect(card('d')).toBe('ยังไม่มอบหมาย | ยังไม่ได้ติดต่อ');
  });
  it('the closed jobs name them the same way', () => {
    const tr = sales({ slView: 'closed' }).split('<tr>').find((r) => r.includes('Company E'))!;
    expect(words(tr)).toContain('Partner สุดา มาลี');
  });
});

describe('the job\'s own panel', () => {
  const field = (h: string, label: string) => h.split('<label').find((x) => words('<label' + x).startsWith(label)) || '';
  /** the line under the name, up to the link that changes them */
  const head = (h: string) => /<span class="bits dp-meta">[\s\S]*?(?=<button|<\/div>)/.exec(h)?.[0] || '';
  it('says who is which in its head', () => {
    expect(words(head(panel('a')))).toBe('ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี, วิชัย');
    expect(words(head(panel('b')))).toBe('ผู้รับผิดชอบ มาลี');
    expect(words(head(panel('d')))).toBe('ยังไม่มอบหมายผู้รับผิดชอบ');
  });
  it('its line breaks between two of them, never inside a word, and leaves no bar at a line\'s end', () => {
    const h = head(panel('a'));
    expect(h.match(/<i aria-hidden="true">\|<\/i>/g)).toHaveLength(1); // (components/Bits: the bar goes with what follows it)
    for (const w of ['ผู้ดูแลหลัก', 'ผู้ดูแลรอง']) expect(h).toContain(`<span class="th-w">${w}</span>`);
  });
  it('changes them from its head, where the phone has no table cell to press; not by an account that may not', () => {
    const btn = (h: string) => /<button[^>]*id="dp-who"[\s\S]*?<\/button>/.exec(h)?.[0] || '';
    expect(words(btn(panel('a')))).toBe('เปลี่ยนผู้รับผิดชอบ');
    expect(attr(btn(panel('a')), 'aria-haspopup')).toBe('dialog');
    expect(words(btn(panel('d')))).toBe('มอบหมาย');
    expect(attr(btn(panel('d')), 'aria-label')).toBe('มอบหมายผู้รับผิดชอบ');
    expect(btn(panel('a', engine(true)))).toBe('');
    expect(words(btn(panel('b', engine(true))))).toBe('เปลี่ยนผู้รับผิดชอบ');
  });
  it('has a field for each', () => {
    const h = fields('a');
    expect(attr(field(h, 'ผู้ดูแลหลัก'), 'value')).toBe('สมชาย');
    const co = /<button[^>]*id="dp-co"[\s\S]*?<\/button>/.exec(h)![0];
    expect(words(co)).toBe('มาลี, วิชัย');
    expect(words(/<button[^>]*id="dp-co"[\s\S]*?<\/button>/.exec(fields('b'))![0])).toBe('ยังไม่มี');
    const none = /<button[^>]*id="dp-co"[\s\S]*?<\/button>/.exec(fields('d'))![0];
    expect(words(none)).toBe('ใส่ผู้ดูแลหลักก่อน');
    expect(none).toMatch(/<button[^>]*\bdisabled/);
  });
  it('a ผู้ดูแลรอง whose right is her own work sees them, and may not change them', () => {
    const off = (h: string) => [field(h, 'ผู้ดูแลหลัก').split('</label>')[0], /<button[^>]*id="dp-co"[^>]*>/.exec(h)![0]].map((x) => /\bdisabled=""/.test(x));
    expect(off(fields('a', engine(true)))).toEqual([true, true]);
    expect(words(fields('a', engine(true)))).toContain('ผู้ดูแลหลักเป็นคนเปลี่ยนรายชื่อ');
    expect(off(fields('b', engine(true)))).toEqual([false, false]);
    expect(off(fields('a'))).toEqual([false, false]);
    expect(words(fields('a'))).not.toContain('ผู้ดูแลหลักเป็นคนเปลี่ยนรายชื่อ');
  });
});

describe('the form of a new job', () => {
  it('has one field for both, with me as the main one at first', () => {
    at.ui = { slYear: YEAR, addCust: { deal: true, section: 'Partner' } };
    const e = engine();
    e.B = { companies: [], byId: new Map(), alias: new Map(), D: { prov: [], ind: [] } } as unknown as GccEngine['B'];
    const h = html(renderToStaticMarkup(<AppProvider engine={e}><AddCustomer /></AppProvider>));
    const b = /<button[^>]*id="ac-who"[\s\S]*?<\/button>/.exec(h)?.[0] || '';
    expect(words(b)).toBe('มาลี');
    expect(attr(b, 'aria-haspopup')).toBe('dialog');
    expect(attr(b, 'aria-labelledby')).toBe('ac-who-l ac-who');
    expect(h).toContain('<span id="ac-who-l">ผู้รับผิดชอบ</span>');
  });
  it('gives the job everyone picked; nobody picked leaves it to the company\'s own owner', () => {
    expect(jobFields('Partner', YEAR, ['CFO'], { resp: 'มาลี', co: ['สมชาย'] })).toEqual({ section: 'Partner', year: YEAR, service: ['CFO'], resp: 'มาลี', co: ['สมชาย'] });
    expect(Object.keys(jobFields('Partner', YEAR, [], { resp: '', co: [] }))).toEqual(['section', 'year']);
  });
});

it('สรุปผู้บริหาร filters by the ผู้ดูแลหลัก, whom it counts a job for', () => {
  at.ui = { slYear: YEAR };
  expect(words(html(renderToStaticMarkup(<AppProvider engine={engine()}><BizView /></AppProvider>)))).toContain('ผู้ดูแลหลัก ทุกคน');
});
