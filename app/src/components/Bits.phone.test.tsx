/**
 * The lines of several items that a phone breaks, or a narrow column on a desk (seen on the pages, 29 Dec 2569): each stands in Bits, so no "|"
 * is left hanging where a line ends or starts. The layout itself is looked at on the real pages; here, that the line is one.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { BizView } from '../tabs/BizView';
import { Consult } from '../tabs/Consult';
import { Home } from '../tabs/Home';
import { Sales } from '../tabs/Sales';
import { Search } from '../tabs/Search';
import { Track } from '../tabs/Track';
import { Requests } from '../tabs/users/Requests';
import { CompanyDrawer } from './CompanyDrawer';
import { CsBill } from './ConsultMoney';
import { ExpCard } from './ExpCard';
import { CAP_IDS, type CapSet } from '../lib/caps';
import { GccEngine } from '../lib/engine';
import { emptySales, newDeal } from '../lib/sales';
import { memoryStore } from '../lib/storage';
import type { Session } from '../lib/teamSync';
import type { Dataset, RoundRaw } from '../lib/types';

const at = vi.hoisted(() => ({ ui: {} as Partial<UIState> }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});

const DATA = join(__dirname, '..', '..', '..', 'project', 'data'), URL = 'https://script.google.com/macros/s/AKfycbyFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFakeFake/exec';
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
});
afterEach(() => {
  at.ui = {};
  vi.useRealTimers();
});

function engine() {
  const g = json('gcc.json'), c = json('gcc-certs.json'), e = new GccEngine(), s = emptySales();
  s.deals.d1 = newDeal({ id: 'd1', client: 'Company A', year: '2569', order: 0, resp: 'ทดสอบ', source: ['Facebook'], jobStatus: 'closed', closedDate: '2026-12-01', forecast: 160000, actual: 160000 }, 'ทดสอบ', '2026-11-01T05:00:00.000Z');
  s.steps['d1/CLOSED DEAL'] = { d: '2026-11-20', n: 'YES' };
  s.exp = { 'd1/x1': { c: 'ค่าแล็บ', amt: 40000, d: '2026-12-01', paid: '2026-12-01', by: 'ทดสอบ', at: '2026-12-01T05:00:00.000Z' } };
  e.base = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' } as Dataset;
  e.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  e.ref = '2026-12-29';
  e.store = memoryStore();
  e.rebuild();
  e.loading = false;
  e.sales = s;
  e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
  e.session = { url: URL, u: 'u1', name: 'ทดสอบ', role: 'admin', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'admin', caps: Object.fromEntries(CAP_IDS.map((k) => [k, 'all'])) as CapSet } as Session;
  return e;
}
/** Every line of items on what is drawn, as it reads: "ปิดแล้ว 1 งาน | ทำงานให้ 1 บริษัท". */
function lines(node: (e: GccEngine) => ReactNode, ui: Partial<UIState> = {}) {
  at.ui = ui;
  const e = engine(), html = renderToStaticMarkup(<AppProvider engine={e}>{node(e)}</AppProvider>).replace(/<!-- -->/g, '');
  // (from a line's opening span to its own end: the spans inside are counted)
  return [...html.matchAll(/<span class="bits[ "]/g)].map((m) => {
    let i = m.index!, open = 0;
    for (const t of html.slice(m.index!).matchAll(/<(\/?)span\b[^>]*>/g)) {
      open += t[1] ? -1 : 1;
      i = m.index! + t.index! + t[0].length;
      if (!open) break;
    }
    return html.slice(m.index!, i).replace(/<i aria-hidden="true">\|<\/i>/g, ' | ').replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, '').replace(/[\s\u00a0]+/g, ' ').trim();
  });
}

describe('a line of items on a phone', () => {
  it('สรุปผู้บริหาร: the latest jobs won, and what each source brought', () => {
    const l = lines(() => <BizView />, { slYear: '2569' });
    expect(l).toContain('20 พ.ย. | ไม่ระบุบริการ | 160,000');
    expect(l).toContain('ปิดได้ 1 จาก 1 งานที่รู้ผล | Forecast 160,000');
  });
  it('งานที่ปรึกษา: what a template of a plan holds', () => {
    const page = (e: GccEngine) => (e.addProject({ name: 'Project A', client: 'Company A', gid: null, deal: '', owner: '', tpl: 'cfo', start: '2026-12-01', budget: 0 }), <Consult />);
    expect(lines(page, { csPage: 'list' }).filter((x) => /^\d+ ช่วง \d+ งาน \| /.test(x)).length).toBeGreaterThan(0);
  });
  it('ค้นหา: the name of the column with two things in it', () => {
    expect(lines(() => <Search />)).toContain('จังหวัด | อุตสาหกรรม');
  });
  it('หน้าแรก: the words on the tile of the other system', () => {
    expect(lines(() => <Home />)).toContain('เปิดในแท็บใหม่ | เข้าด้วยบัญชีที่ได้รับเชิญ');
  });
  it('Sales Tracker, ปิดงาน: what the closed jobs come to', () => {
    expect(lines(() => <Sales />, { slYear: '2569', slView: 'closed' })).toContain('ปิดแล้ว 1 งาน | ทำงานให้ 1 บริษัท | Forecast 160,000 | Actual 160,000');
  });
  it('a job: money in, costs and what is left', () => {
    expect(lines((e) => <ExpCard d={e.sales.deals.d1} />)).toContain('เงินเข้า 160,000 | ค่าใช้จ่าย 40,000 | คงเหลือ 120,000 (75%)');
  });
  it('a company: its code, kind, group and registers', () => {
    const id = json('gcc.json').rows[0][0] as number, code = engine().company(id)!.code;
    expect(lines(() => <CompanyDrawer />, { sel: id, dTab: 'info' }).filter((x) => x.startsWith(`${code} | `))).toHaveLength(1);
  });
  it('ติดตามสถานะ: a certificate about to end, its number and province', () => {
    expect(lines(() => <Track />).filter((x) => /^TGO CFO \S+ \| \S+$/.test(x)).length).toBeGreaterThan(0);
  });
  it('ผู้ใช้และสิทธิ์: what the list of decided requests holds', () => {
    expect(lines(() => <Requests dir={{ users: [], roles: [], grants: {}, reqs: {}, audit: [], v4: true }} reload={() => {}} lost={() => {}} />)).toContain('คำขอที่ตัดสินแล้ว และการเปลี่ยนบทบาทโดยผู้ดูแลระบบ | เก็บไว้ 12 เดือน');
  });
  it('งานที่ปรึกษา, วางบิลและค่าใช้จ่าย: what the page counts', () => {
    expect(lines(() => <CsBill recs={[]} projects={[]} today="2026-12-29" openP={() => {}} />)).toContain('งวดเงินของแต่ละโครงการ จากแผนชำระของงานใน Sales Tracker | หน่วยเป็นบาท');
  });
});
