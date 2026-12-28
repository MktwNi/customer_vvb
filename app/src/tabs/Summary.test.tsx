/**
 * The one-page summary (tabs/Summary.tsx) as markup, on a synthetic team: Company A to D and a person with no company,
 * no real names or data. The figures come from lib/execSummary.ts on a real GccEngine with a small registry set on it;
 * the expected numbers are worked out by hand from the fixture below. The page is rendered with react-dom/server, its
 * buttons are reached through the element tree (no DOM here), and nothing is written or sent.
 */
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { Summary, SummaryPage, DEFAULT_PERIOD, DEFAULT_VIEW, changeWords, shareTh, type SummaryPageProps } from './Summary';
import { GccEngine } from '../lib/engine';
import { execSummary, type ExecPeriodKind, type ExecSummary } from '../lib/execSummary';
import { memoryStore } from '../lib/storage';
import { HELP_TOPICS } from '../lib/helpContent';
import { Segmented } from '../components/ui';
import { emptySales, newDeal, type ActType, type Deal, type DealAct, type SalesState } from '../lib/sales';
import type { Built, Company, LogEntry, Task } from '../lib/types';
/** A rendered element; its props are read by the tests (any shape). */
type El<P = any> = ReactElement<P>;

const TODAY = '2026-10-14'; // a Wednesday: the week is Mon 12 Oct to today
const YEAR = '2569';
/** A timestamp at noon on a day, local: its local day is that day in any time zone. */
const at = (day: string) => new Date(`${day}T12:00:00`).toISOString();
const co = (id: number, name: string) => ({ id, name, cfoSt: 'none', days: null, giDays: null, fl: {}, code: '', hay: name }) as unknown as Company;
const REG = [co(101, 'Company A'), co(102, 'Company B'), co(103, 'Company C')];

/** Jobs: A is open (contacted twice), D is a free-text row, B won (250,000), C lost (90,000), both closed on 13 Oct. */
function tracker(): SalesState {
  const s = emptySales();
  const deal = (id: string, p: Partial<Deal> & { client: string }, steps: Record<string, [string, string?]> = {}) => {
    s.deals[id] = newDeal({ id, year: YEAR, section: 'Retention', order: Object.keys(s.deals).length, ...p }, 'ทดสอบ', at('2026-09-01'));
    for (const [k, [d, n = '']] of Object.entries(steps)) s.steps[`${id}/${k}`] = { d, n };
  };
  deal('dA', { client: 'Company A', gid: 101 }, { CONTACT: ['2026-10-01'] });
  deal('dD', { client: 'Company D' });
  deal('dB', { client: 'Company B', gid: 102, jobStatus: 'closed', closedDate: '2026-10-13', forecast: 250000, actual: 240000 }, { 'CLOSED DEAL': ['2026-10-13', 'YES'] });
  deal('dC', { client: 'Company C', gid: 103, jobStatus: 'closed', closedDate: '2026-10-13', forecast: 90000 }, { 'CLOSED DEAL': ['2026-10-13', 'NO'] });
  const acts: Record<string, DealAct> = {};
  const act = (id: string, dealId: string, d: string, type: ActType) => (acts[`${dealId}/${id}`] = { id, deal: dealId, d, type, note: '', stage: '', pid: '', by: 'ทดสอบ', at: at(d) });
  act('a1', 'dA', '2026-10-13', 'line'); // LINE on Company A's job
  act('a2', 'dD', '2026-10-14', 'call'); // a call to Company D, today
  s.acts = acts;
  return s;
}

/** The company log: a note is not a contact, a registry-less id is left out, `p-` is a person with no company. */
function logs(): Record<string, LogEntry[]> {
  const L = (day: string, type: string, result = '') => ({ at: at(day), by: 'ทดสอบ', type, result }) as LogEntry;
  return {
    '101': [L('2026-09-10', 'call'), L('2026-10-06', 'call'), L('2026-10-12', 'call', 'ติดต่อได้'), L('2026-10-13', 'email', 'ขอข้อมูลเพิ่ม'),
      L('2026-10-13', 'note'), L('2026-10-15', 'call')],
    '102': [L('2026-10-13', 'meet', 'นัดคุยต่อ')],
    '999': [L('2026-10-13', 'call')],
    'p-p1': [L('2026-10-13', 'call')],
  };
}

interface Fx { sales?: SalesState; log?: Record<string, LogEntry[]>; tasks?: Task[]; watch?: number[]; people?: Record<string, { name: string }> }
/** A GccEngine with the synthetic registry, tracker, log and follow list set on it; nothing is read from disk. */
function engine(f: Fx = {}) {
  const e = new GccEngine();
  e.B = { byId: new Map(REG.map((c) => [c.id, c])), alias: new Map() } as unknown as Built;
  e.sales = f.sales ?? emptySales();
  e.crm = { stages: {}, notes: {}, tasks: f.tasks ?? [], watch: f.watch ?? [], owners: {}, team: [], log: f.log ?? {} };
  e.people = (f.people ?? {}) as unknown as GccEngine['people'];
  e.store = memoryStore();
  return e;
}
const PEOPLE = { p1: { name: 'Synthetic Person' } };
const tasks: Task[] = [
  { id: 't1', gid: 101, title: '', type: 'call', date: '2026-10-10', time: '', note: '', done: false }, // Company A: 4 days late
  { id: 't2', gid: 102, title: '', type: 'meet', date: '2026-10-14', time: '', note: '', done: false }, // Company B: today
];
const populated = () => engine({ sales: tracker(), log: logs(), people: PEOPLE, tasks, watch: [101, 102] });

/** The page's props for a summary, with the handlers as spies. */
function props(s: ExecSummary, o: Partial<SummaryPageProps> = {}): SummaryPageProps & { spies: Record<string, ReturnType<typeof vi.fn>> } {
  const spies = { onKind: vi.fn(), onOpen: vi.fn(), onOpenDeal: vi.fn(), onGo: vi.fn() };
  return { s, kind: s.period.kind, year: YEAR, today: TODAY, canMoney: true, ...spies, ...o, spies };
}
/** The page as text markup: React's separators between adjacent text pieces removed. */
const html = (el: El) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
/** The table of the channels: its markup, and its rows as text, cell by cell (a bar is a picture: its cell says nothing). */
const chanTable = (page: string) => page.match(/<table class="ex-chan">.*?<\/table>/s)?.[0] ?? '';
const chanRows = (page: string) => [...chanTable(page).matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)]
  .map(([, row]) => [...row.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/gs)].map(([, cell]) => cell.replace(/<[^>]+>/g, '')).filter(Boolean));
/** The chart by day, week or month: its markup, and its columns as text: the figure, then the words under it. */
const rhythm = (page: string) => page.match(/<div class="ex-weeks">.*?<\/section>/s)?.[0] ?? '';
const rhythmCols = (page: string) => [...rhythm(page).matchAll(/<div class="ex-wk-c[^>]*>(.*?)<\/div>/gs)]
  .map(([, col]) => [...col.matchAll(/<span class="(?:num|t-meta)">(.*?)<\/span>(?=<span|$)/gs)].map(([, x]) => x.replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' ').replace(/\u2060/g, '')));

/** Every element of a rendered tree (the props too: the header's segmented control sits in one). */
function walk(node: unknown, visit: (el: El) => void) {
  if (Array.isArray(node)) return node.forEach((n) => walk(n, visit));
  if (!isValidElement(node)) return;
  visit(node);
  for (const v of Object.values(node.props as Record<string, unknown>)) walk(v, visit);
}
function all(root: unknown, pred: (el: El) => boolean): El[] {
  const out: El[] = [];
  walk(root, (el) => pred(el) && out.push(el));
  return out;
}
/** The text a rendered element holds directly (a name is one string child). */
const textOf = (el: El) => (el.props as { children?: ReactNode }).children;
/** The table row (or list item) that holds a given text, and its one name button. */
const rowWith = (root: unknown, tag: 'tr' | 'li', text: string) => all(root, (el) => el.type === tag && all(el, (x) => textOf(x) === text).length > 0)[0];
/** The table of the recent contacts (the channels are a table too). */
const recentOf = (root: unknown) => all(root, (el) => el.type === 'table' && el.props.className === 'ex-tbl')[0];
const nameButton = (row: El) => all(row, (el) => el.type === 'button' && String(el.props.className).includes('ex-name'))[0];

describe('the page with no data: zeros, empty lists and the as-of line', () => {
  const s = execSummary(engine(), 'month', TODAY);
  const page = html(<SummaryPage {...props(s)} />);

  it('the title, the three periods and the month pressed', () => {
    expect(page).toContain('สรุปผู้บริหาร');
    expect(page).toContain('aria-pressed="true">เดือนนี้</button>');
    expect(page).toContain('aria-pressed="false">สัปดาห์นี้</button>');
    expect(page).toContain('aria-pressed="false">ไตรมาส</button>');
    expect(page).toContain('เทียบกับช่วงเดียวกันของเดือนก่อน');
  });

  it('the four figures are zero, and each empty list says so in one line', () => {
    expect(page).toContain('>0<small>ครั้ง</small>');
    expect(page).toContain('>0<small>บริษัท</small>');
    expect(page).toContain('>0<small>งาน</small>');
    expect(page).toContain('>0<small>รายการ</small>');
    expect(page.split('ยังไม่มีการติดต่อในช่วงนี้').length - 1).toBe(2); // the channels and the recent contacts
    expect(page).toContain('ไม่มีรายการที่ต้องติดตามต่อ');
  });

  it('the footer gives the as-of day in Thai, and no sample-data tag', () => {
    expect(page).toContain('ข้อมูล ณ สิ้นสุดวันนี้ (14 ต.ค. 2569)');
    expect(page).not.toContain('ตัวอย่าง');
  });
});

describe('the page with synthetic data for the week', () => {
  const s = execSummary(populated(), 'week', TODAY);
  const page = html(<SummaryPage {...props(s, { kind: 'week' })} />);

  it('the four figures, each with its line against the week before', () => {
    expect(page).toContain('>6<small>ครั้ง</small>');
    expect(page).toContain('สูงกว่าช่วงก่อน 500% (จาก 1 ครั้ง)');
    expect(page).toContain('>3<small>บริษัท</small>');
    expect(page).toContain('>2<small>รายการ</small>');
    expect(page).toContain('เกินกำหนด 1</span> · วันนี้ 1');
  });

  it('the channels in the app\'s order, each one\'s count and share in a column of its own that says what it is', () => {
    // owner, Dec 2569: "ดูยาก งงเลยทำไมมี % เล็กๆแบบนี้": "14 4%" on one line, and nothing said what the % was
    expect(chanRows(page)).toEqual([
      ['ช่องทาง', 'ครั้ง', 'สัดส่วน'],
      ['โทร', '3', '50%'], // two calls to companies and a call to Company D
      ['อีเมล', '1', '17%'],
      ['นัดพบ', '1', '17%'],
      ['ติดตามผล', '0', '0%'],
      ['LINE/อื่นๆ', '1', '17%'],
    ]);
    expect(page).toContain('>ทั้งหมด 6 ครั้ง</span>'); // what the shares are of
  });

  it('a channel\'s bar is as long as its share: the whole track is every contact', () => {
    const bars = [...chanTable(page).matchAll(/<i style="width:([\d.]+)%"/g)].map((m) => +m[1]);
    expect(bars).toHaveLength(5);
    [3, 1, 1, 0, 1].forEach((n, i) => expect(bars[i]).toBeCloseTo((n / 6) * 100, 6));
  });

  it('a screen reader gets three columns with their heads, and nothing of the bars', () => {
    const t = chanTable(page);
    expect(t.match(/<th scope="col"/g)).toHaveLength(3);
    expect(t.match(/<th scope="row"/g)).toHaveLength(5);
    expect(t.match(/<td aria-hidden="true"/g)).toHaveLength(6); // the bars' column, its head too
  });

  it('the help names every figure of the page', () => {
    const steps = HELP_TOPICS.find((x) => x.id === 'exec-summary')!.steps.join(' ');
    const names = [...page.matchAll(/class="kpi-l">([^<]+)</g)].map((m) => m[1]);
    expect(names).toHaveLength(5);
    expect(names.filter((n) => !steps.includes(`“${n}”`))).toEqual([]);
  });

  it('the won total: one job, its forecast in money, and the funnel by its own labels', () => {
    expect(page).toContain('มูลค่า Forecast 250,000 บาท');
    expect(page).toContain('ได้งานในช่วงที่เลือก 1 งาน · ทำงานให้ 1 บริษัท');
    expect(page).toContain('ปิดงานในช่วงที่เลือกทั้งหมด 2 งาน · ไม่ได้งาน 1 บริษัท'); // the lost figure counts companies, as the ปิดงาน line does
    for (const label of ['ติดต่อประสานงาน', 'ส่งใบเสนอราคา', 'ติดตามผล', 'ได้งาน']) expect(page).toContain(label);
    expect(page).toContain('ทั้งปี 2569 · ไม่ตามช่วงเวลา');
  });

  it('the recent contacts name the company, its channel and its result (— when none)', () => {
    expect(page).toContain('ติดต่อได้</td>');
    expect(page).toContain('>—</td>');
    expect(page).toContain('LINE/อื่นๆ');
  });
});

describe('the chart by day, week or month: one soft line (owner, Dec 2569: "ผมไม่ค่อยชอบกราฟเลยมันดูแข็งๆ", of four solid bars)', () => {
  const e = populated();
  const of = (k: ExecPeriodKind) => rhythm(html(<SummaryPage {...props(execSummary(e, k, TODAY), { kind: k })} />));
  const cols = (k: ExecPeriodKind) => rhythmCols(html(<SummaryPage {...props(execSummary(e, k, TODAY), { kind: k })} />));

  it('every stretch has its figure and its dates; the one that is not over says so in words; one to come has no figure', () => {
    expect(cols('week')).toEqual([['1', 'จ 12'], ['4', 'อ 13'], ['1', 'วันนี้'], ['', 'พฤ 15'], ['', 'ศ 16'], ['', 'ส 17'], ['', 'อา 18']]);
    expect(cols('month')).toEqual([['0', '1–4 ต.ค.'], ['1', '5–11 ต.ค.'], ['6', 'สัปดาห์นี้ ยังไม่จบ'], ['', '19–25 ต.ค.'], ['', '26–31 ต.ค.']]);
    expect(cols('quarter')).toEqual([['7', 'เดือนนี้ ยังไม่จบ'], ['', 'พ.ย.'], ['', 'ธ.ค.']]);
  });

  it('dates too long for a phone\'s column break before the month, not inside the days ("14–" on a line alone)', () => {
    expect(of('month')).toContain('>5–\u206011 ต.ค.<');
  });

  it('the line is whole up to the last stretch that is over and dotted to the one that is not', () => {
    const d = (page: string, c: string) => page.match(new RegExp(`<path class="${c}" d="([^"]+)"`))?.[1] ?? '';
    const month = of('month');
    expect(d(month, 'ex-ln')).toMatch(/^M50,100 .* 150,83\.33$/); // 0, then 1 of 6
    expect(d(month, 'ex-ln dots')).toMatch(/^M150,83\.33.* 250,0$/); // on to this week's 6
    expect(of('quarter')).not.toContain('<path'); // the quarter's first month: a point, nothing to join it to
  });

  it('a point stands at its figure, the current one marked; a stretch to come has a mark on the floor', () => {
    const marks = [...of('month').matchAll(/<div class="ex-wk-c([^"]*)".*?<i(?: style="top:([^"]*)")?>/gs)].map((m) => [m[1].trim(), m[2] ?? '']);
    expect(marks).toEqual([['', '100%'], ['', '83.33%'], ['now', '0%'], ['future', ''], ['future', '']]); // from the top, as the line's
  });

  it('a level line is painted too: its shade is measured on the drawing, not on the line (which has no height)', () => {
    const shades = of('month').match(/<linearGradient[^>]*>/g) ?? [];
    expect(shades.length).toBeGreaterThan(0);
    expect(shades.every((g) => g.includes('gradientUnits="userSpaceOnUse"'))).toBe(true);
  });

  it('a screen reader gets the figures and their dates, and nothing of the drawing', () => {
    const page = of('month');
    expect(page).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(page.match(/<span class="ex-wk-b" aria-hidden="true">/g)).toHaveLength(5);
  });

  it('the help says what the dotted part is', () => {
    expect(HELP_TOPICS.find((x) => x.id === 'exec-summary')!.steps.join(' ')).toContain('เส้นประคือช่วงที่ยังไม่จบ');
  });
});

describe('the period buttons choose the period', () => {
  const e = populated();

  it('pressing a period passes it up, in the order of the buttons', () => {
    const p = props(execSummary(e, 'month', TODAY));
    const seg = all(SummaryPage(p), (el) => el.type === Segmented)[0] as El<{ options: { label: string }[]; onChange: (k: ExecPeriodKind) => void }>;
    expect(seg.props.options.map((o) => o.label)).toEqual(['สัปดาห์นี้', 'เดือนนี้', 'ไตรมาส']);
    seg.props.onChange('week');
    seg.props.onChange('quarter');
    expect(p.spies.onKind.mock.calls).toEqual([['week'], ['quarter']]);
  });

  it('the page opens on the month', () => {
    expect(DEFAULT_PERIOD).toBe('month');
  });

  it('each period shows its own figures, and the page names the chosen one', () => {
    const byKind = (k: ExecPeriodKind) => html(<SummaryPage {...props(execSummary(e, k, TODAY), { kind: k })} />);
    const week = byKind('week'), month = byKind('month'), quarter = byKind('quarter');
    expect(week).toContain('aria-pressed="true">สัปดาห์นี้</button>');
    expect(month).toContain('aria-pressed="true">เดือนนี้</button>');
    expect(quarter).toContain('aria-pressed="true">ไตรมาส</button>');
    expect(week).toContain('>6<small>ครั้ง</small>');
    expect(month).toContain('>7<small>ครั้ง</small>');
    expect(month).toContain('สูงกว่าช่วงก่อน 600% (จาก 1 ครั้ง)');
    expect(quarter).toContain('ช่วงก่อนไม่มีรายการ');
    expect(quarter).toContain('เทียบกับช่วงเดียวกันของไตรมาสก่อน');
  });
});

describe('the figures in words', () => {
  it('a rise, a fall, no change, and a period with nothing to compare', () => {
    expect(changeWords({ value: 6, prev: 1, delta: 5, pct: 5 }, 'ครั้ง')).toBe('สูงกว่าช่วงก่อน 500% (จาก 1 ครั้ง)');
    expect(changeWords({ value: 1, prev: 2, delta: -1, pct: -0.5 }, 'ครั้ง')).toBe('ต่ำกว่าช่วงก่อน 50% (จาก 2 ครั้ง)');
    expect(changeWords({ value: 2, prev: 2, delta: 0, pct: 0 }, 'บริษัท')).toBe('เท่ากับช่วงก่อน (2 บริษัท)');
    expect(changeWords({ value: 3, prev: 0, delta: 3, pct: null }, 'บริษัท')).toBe('ช่วงก่อนไม่มีรายการ');
  });
});

describe('a share in words', () => {
  it('is a whole per cent; a few of many never read 0%, nor nearly all of them 100%', () => {
    expect([0, 14 / 360, 342 / 360, 1].map(shareTh)).toEqual(['0%', '4%', '95%', '100%']);
    expect([1 / 360, 1 / 200, 199 / 200, 359 / 360].map(shareTh)).toEqual(['ไม่ถึง 1%', '1%', 'เกิน 99%', 'เกิน 99%']);
    expect(shareTh(29 / 200)).toBe('15%'); // 14.5, which 0.145 * 100 misses by a hair
  });
});

describe('the rows open what they name', () => {
  const s = execSummary(populated(), 'month', TODAY);
  const tree = () => SummaryPage(props(s));

  it('a job row opens the job, a company row opens the company, a person with no company is plain text', () => {
    const p = props(s);
    const t = SummaryPage(p);
    nameButton(rowWith(recentOf(t), 'tr', 'Company D')).props.onClick();
    expect(p.spies.onOpenDeal).toHaveBeenLastCalledWith('dD');

    const q = props(s);
    const u = SummaryPage(q);
    nameButton(rowWith(recentOf(u), 'tr', 'LINE/อื่นๆ')).props.onClick();
    expect(q.spies.onOpenDeal).toHaveBeenLastCalledWith('dA');

    const r = props(s);
    const v = SummaryPage(r);
    nameButton(rowWith(recentOf(v), 'tr', 'อีเมล')).props.onClick();
    expect(r.spies.onOpen).toHaveBeenLastCalledWith(101);

    expect(rowWith(recentOf(tree()), 'tr', 'Synthetic Person')).toBeDefined();
    expect(nameButton(rowWith(recentOf(tree()), 'tr', 'Synthetic Person'))).toBeUndefined();
  });

  it('a follow-up opens its company, and the list links to the follow-up page', () => {
    const p = props(s);
    const t = SummaryPage(p);
    nameButton(rowWith(t, 'li', 'Company B')).props.onClick();
    expect(p.spies.onOpen).toHaveBeenLastCalledWith(102);
    const link = all(t, (el) => el.type === 'button' && textOf(el) === 'ดูทั้งหมดในหน้าติดตาม')[0];
    link.props.onClick();
    expect(p.spies.onGo).toHaveBeenCalledWith('track');
  });

  it('the money stays out when the account may not see it', () => {
    const page = html(<SummaryPage {...props(s, { canMoney: false })} />);
    expect(page).not.toContain('Forecast');
    expect(page).not.toContain('Actual');
    expect(page).toContain('ทำงานให้ 1 บริษัท');
  });
});

describe('the routed page', () => {
  it('opens on ภาพรวมธุรกิจ, with the switch to the contacts and sales page in its head', () => {
    const e = populated();
    e.can = () => true;
    const page = html(<AppProvider engine={e}><Summary /></AppProvider>);
    expect(DEFAULT_VIEW).toBe('biz');
    expect(page).toContain('aria-pressed="true">ภาพรวมธุรกิจ</button>');
    expect(page).toContain('aria-pressed="false">การติดต่อและการขาย</button>');
    expect(page).toContain('สรุปผู้บริหาร');
    expect(page).toContain('งานทวนสอบ (VVB)');
    expect(page).toContain('งานที่ปรึกษา');
    expect(page).toContain('คอร์สอบรม');
    expect(page).not.toContain('ตัวอย่าง');
  });

  it('on the contacts and sales page the switch is in the head and the period buttons, on the month, under it', () => {
    const page = html(<SummaryPage {...props(execSummary(populated(), DEFAULT_PERIOD, TODAY, { year: YEAR }))} pageSwitch={<span className="sw">switch</span>} />);
    expect(page).toMatch(/<div class="pg-row">.*<span class="sw">switch<\/span><\/div><div class="ex-period">/);
    expect(page).toContain('aria-pressed="true">เดือนนี้</button>');
  });

  it('makes no network call and writes nothing: the stores and the engine are the same before and after', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const e = populated();
    e.can = () => true;
    const writes = vi.fn();
    const store = e.store as unknown as Record<'set' | 'del' | 'update', (...a: unknown[]) => unknown>;
    for (const k of ['set', 'del', 'update'] as const) {
      const orig = store[k];
      store[k] = (...a: unknown[]) => {
        writes(k);
        return orig(...a);
      };
    }
    const before = structuredClone({ crm: e.crm, sales: e.sales });
    html(<AppProvider engine={e}><Summary /></AppProvider>);
    html(<SummaryPage {...props(execSummary(e, 'quarter', TODAY))} />);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
    expect(structuredClone({ crm: e.crm, sales: e.sales })).toEqual(before);
  });
});

afterEach(() => vi.unstubAllGlobals());
