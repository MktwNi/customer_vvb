/**
 * ลูกค้า › ค้นหา as markup (tabs/Search.tsx): two provinces and several industries at once read as one chip each, and
 * the count is of the companies in any of them. The companies are made up; the page is the real one.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_FILTERS, type Filters } from '../lib/search';
import { GccEngine } from '../lib/engine';
import type { Built, Company } from '../lib/types';

// the page's state, one filter at a time (the page reads it through useApp)
const app = vi.hoisted(() => ({ v: null as unknown }));
vi.mock('../state', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../state')>()),
  useApp: () => app.v,
  useEngineVersion: () => 0,
}));
import { Search } from './Search';

const PROV = ['กรุงเทพมหานคร', 'ชลบุรี', 'ระยอง', 'เชียงใหม่'], IND = ['อาหาร', 'เครื่องดื่ม', 'พลาสติก'];
// [id, province, industry]
const ROWS = [[1, 1, 0], [2, 2, 1], [3, 2, 2], [4, 0, 0], [5, 3, 1]].map(([id, prov, ind]) =>
  ({ id, name: `บริษัท ตัวอย่าง ${id}`, code: `T${id}`, hay: '', tgt: 8, src: 1, ind, prov, type: 0, cfoSt: 'none', days: null, giLive: null, giMax: null, hasPh: false, phone: '', web: '', invest: null, newYm: '', rnd: '', rndKey: '', fl: {}, ids: [id] }) as unknown as Company);

/** The page with these filters on. */
function page(f: Partial<Filters>) {
  const e = new GccEngine();
  e.B = { ...e.B, companies: ROWS, certs: [], D: { ...e.B?.D, prov: PROV, ind: IND, type: ['บริษัทจำกัด'] }, CD: { ind: [], size: [], prov: [], fy: [] } } as unknown as Built;
  e.canonical = (id: number) => id;
  app.v = { engine: e, ui: { f: { ...EMPTY_FILTERS, ...f }, page: 0 }, set: () => {}, setF: () => {}, open: () => {}, go: () => {}, openSched: () => {} };
  const html = renderToStaticMarkup(<Search />);
  return { html, total: /class="sx-total"><b>([\d,]+)<\/b>/.exec(html)?.[1], chip: [...html.matchAll(/class="fchip-b"[^>]*title="([^"]*)"/g)].map((m) => m[1]) };
}

describe('ค้นหา with several provinces and industries', () => {
  it('two provinces: one chip naming both, and the companies in either', () => {
    const p = page({ prov: '1,2' });
    expect(p.chip).toEqual(['จังหวัด คือ ชลบุรี, ระยอง']);
    expect(p.total).toBe('3');
  });

  it('several industries: one chip naming them, and the companies in any of them', () => {
    const p = page({ ind: '0,1' });
    expect(p.chip).toEqual(['กลุ่มอุตสาหกรรม คือ อาหาร, เครื่องดื่ม']);
    expect(p.total).toBe('4');
  });

  it('one province, as แผนที่ and ภาพรวม open the page: its own chip and companies', () => {
    const p = page({ prov: '2' });
    expect(p.chip).toEqual(['จังหวัด คือ ระยอง']);
    expect(p.total).toBe('2');
  });
});
