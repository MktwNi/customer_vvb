/**
 * Who sees job expenses on the screens, by role (owner, 28 Dec 2569: "อยากให้เห็นแค่แอดมิน กับคนที่อนุมัติใบเสนอราคาเท่านั้น"):
 * every page that shows them, as markup, for each kind of account. The browser here holds the expenses whoever looks, as
 * one signed out by another account might: the team script and the engine keep them away from the others in the first
 * place (lib/expense.server.test.ts, lib/expense.engine.test.ts), the pages say nothing of them either way.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { AppProvider } from '../state';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { ALL_CAPS, BUILTIN, settleCaps, type CapSet } from '../lib/caps';
import { todayISO } from '../lib/format';
import { beYear, emptySales, newDeal, type SalesState } from '../lib/sales';
import { makeProject, recToProject } from '../lib/consult';
import type { Session } from '../lib/teamSync';
import { SalesDash } from '../tabs/SalesDash';
import { CashView } from '../tabs/SalesCash';
import { Money } from '../tabs/Money';
import { CsBill } from './ConsultMoney';
import { ExpCard, ExpMini } from './ExpCard';
import { csLabel } from './Sidebar';

const TODAY = todayISO(), YEAR = beYear(TODAY), AT = `${TODAY}T03:00:00.000Z`;
const SALES = BUILTIN.sales.c;
const CONSULT: CapSet = { 'cs.view': 'all', 'cs.edit': 'all' };
/** Each kind of account by what the team script says it may do (`me.caps`). */
const SEES: Record<string, CapSet> = {
  'ผู้ดูแลระบบ': ALL_CAPS,
  'คนอนุมัติใบเสนอราคา': settleCaps({ ...SALES, ...CONSULT, 'qt.check': 'all' }),
};
const NOT: Record<string, CapSet> = {
  'พนักงานขาย': { ...SALES, ...CONSULT },
  'พนักงานขาย บนสคริปต์รุ่นก่อน (ยังให้สองข้อนี้มา)': { ...SALES, ...CONSULT, 'view.exp': 'all', 'edit.exp': 'own' },
  'ดูอย่างเดียว': { ...BUILTIN.viewer.c, 'cs.view': 'all' },
  'บัญชี (ตรวจรับเงิน ไม่ได้อนุมัติใบเสนอราคา)': { ...BUILTIN.viewer.c, 'cs.view': 'all', 'pay.check': 'all', 'view.comm': 'all' },
};

/** One job won and paid 100,000, with 35,000 paid out and 5,000 still owed; a consulting project is on it. */
function tracker(): SalesState {
  const s = emptySales();
  s.deals.d1 = newDeal({ id: 'd1', client: 'Company A', year: YEAR, section: 'Retention', order: 0, resp: 'เอก', jobStatus: 'closed', closedDate: TODAY, forecast: 100000, actual: 100000 }, 'เอก', AT);
  s.steps['d1/CLOSED DEAL'] = { d: TODAY, n: 'YES' };
  s.exp = {
    'd1/x1': { c: 'ผู้รับเหมาภายนอก', amt: 35000, d: TODAY, paid: TODAY, by: 'เอก', at: AT },
    'd1/x2': { c: 'ค่าแล็บ', amt: 5000, d: TODAY, by: 'เอก', at: AT },
  };
  return s;
}
function page(caps: CapSet, node: (e: GccEngine) => ReactElement) {
  const e = new GccEngine();
  e.store = memoryStore();
  e.loading = false;
  const url = 'https://script.google.com/macros/s/x/exec';
  e.teamCfg = { url, key: '', seq: 0, mode: 'accounts', u: 'aek' };
  e.session = { url, u: 'aek', name: 'เอก', role: caps === ALL_CAPS ? 'admin' : 'sales', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'r1', caps } as Session;
  e.sales = tracker();
  const html = renderToStaticMarkup(<AppProvider engine={e}>{node(e)}</AppProvider>);
  // what is read on the page and what a screen reader is told
  return [html.replace(/<[^>]+>/g, ' '), ...[...html.matchAll(/ (?:aria-label|title|placeholder)="([^"]*)"/g)].map((m) => m[1])].join(' ').replace(/\s+/g, ' ');
}
const rec = makeProject({ id: 'p1', name: 'CFO ของ Company A', client: 'Company A', gid: null, deal: 'd1', owner: 'เอก', tpl: 'cfo', start: TODAY, budget: 100000, at: AT, by: 'เอก' });
const PAGES: Record<string, (e: GccEngine) => ReactElement> = {
  'การ์ด ค่าใช้จ่ายของงาน ในหน้างาน': (e) => <ExpCard d={e.sales.deals.d1} />,
  'แถว ค่าใช้จ่าย บนมือถือ': (e) => <ExpMini d={e.sales.deals.d1} onOpen={() => {}} />,
  'Dashboard': (e) => <SalesDash S={e.sales} deals={Object.values(e.sales.deals)} today={TODAY} year={YEAR} />,
  'Cashflow': (e) => <CashView S={e.sales} today={TODAY} year={YEAR} />,
  'การเงินรวม': () => <Money />,
  'วางบิล ของงานที่ปรึกษา': () => <CsBill recs={[rec]} projects={[recToProject(rec)]} today={TODAY} openP={() => {}} />,
};
/** Any word or figure of them: the expenses, their categories, money out, what is left after them. */
const TRACE = /ค่าใช้จ่าย|เงินออก|ค้างจ่าย|จ่ายแล้ว|ผู้รับเหมา|ค่าแล็บ|35,000|65,000|60,000|40,000/;

describe.each(Object.keys(PAGES))('%s', (name) => {
  it.each(Object.keys(SEES))('%s sees them', (who) => {
    expect(page(SEES[who], PAGES[name])).toMatch(/35,000|65,000|60,000|40,000/);
  });
  it.each(Object.keys(NOT))('%s sees no word or figure of them, though the browser holds them', (who) => {
    expect(page(NOT[who], PAGES[name]).match(TRACE)).toBeNull();
  });
});

it('งานที่ปรึกษา\'s page is named for what the account finds there', () => {
  const name = (caps: CapSet) => csLabel('bill', { can: (k) => !!caps[k] });
  expect(Object.values(SEES).map(name)).toEqual(['วางบิลและค่าใช้จ่าย', 'วางบิลและค่าใช้จ่าย']);
  expect([NOT['พนักงานขาย'], NOT['ดูอย่างเดียว']].map(name)).toEqual(['วางบิล', 'วางบิล']);
  expect(csLabel('list', { can: () => false })).toBe('โครงการ');
});
