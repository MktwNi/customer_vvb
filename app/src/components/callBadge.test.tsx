/**
 * How many customers are to be contacted now, where it is said outside the tracker: the menu, the bar at the foot of a phone,
 * and หน้าแรก. One number everywhere: who was left too long in the year's table, and whose day has come in the tab Waiting,
 * which is of every year (lib/waitList.ts toCallN). Made-up companies; react-dom/server, no DOM.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { STATUS_KEY, markRec } from '../lib/custStatus';
import { emptySales, newDeal, type Deal } from '../lib/sales';
import { Home } from '../tabs/Home';
import { Bell } from './Bell';
import { Sidebar } from './Sidebar';
import { BottomBar } from './Sections';

const at = vi.hoisted(() => ({ ui: {} as Partial<UIState> }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});

const LONG = '2026-11-01T05:00:00.000Z';
beforeEach(() => {
  at.ui = {};
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
});
afterEach(() => void vi.useRealTimers());

type Add = (id: string, p?: Partial<Deal>, day?: string) => void;
function engine(more?: (add: Add) => void) {
  const e = new GccEngine(), s = emptySales();
  const add: Add = (id, p = {}, day) => {
    s.deals[id] = newDeal({ id, client: 'Company ' + id, year: '2569', section: 'งานแสดงสินค้า', ...p }, 'ทดสอบ', LONG);
    if (day != null) s.steps[`${id}/${STATUS_KEY}`] = markRec({ st: 'wait', day, why: '' });
  };
  add('late'); // left too long, in the table of this year
  add('before', { year: '2568' }); // the same in the table of the year before: not in this one
  add('due', { year: '2568' }, '2026-12-28'); // Waiting: their day has come, whatever the year
  add('ahead', {}, '2027-01-04');
  add('again', { jobStatus: 'closed', recontact: '2026-12-29' }); // a finished job to ask again, today
  add('later', { jobStatus: 'closed', recontact: '2027-03-01' });
  add('over', { jobStatus: 'closed' });
  more?.(add);
  e.store = memoryStore();
  e.sales = s;
  // (the register of companies is not what is counted)
  vi.spyOn(e, 'ready', 'get').mockReturnValue(true);
  return e;
}
const draw = (of: ReactNode, more?: (add: Add) => void) => renderToStaticMarkup(<AppProvider engine={engine(more)}>{of}</AppProvider>).replace(/<!-- -->/g, '');

describe('how many customers are to be contacted now', () => {
  it('on the menu', () => {
    expect(draw(<Sidebar open docked mobile={false} onClose={() => {}} />)).toContain('ค้างติดตาม 3 ราย');
  });
  it('on the bar of a phone', () => {
    expect(draw(<BottomBar sys="sales" menuOpen={false} onMenu={() => {}} />)).toContain('ค้างติดตาม 3 ราย');
  });
  it('on หน้าแรก', () => {
    expect(draw(<Home />).replace(/<[^>]+>/g, '')).toContain('3รายค้างติดตาม');
  });
  it('of the year the tracker is on: it opens there', () => {
    at.ui = { slYear: '2567' };
    expect(draw(<Sidebar open docked mobile={false} onClose={() => {}} />)).toContain('ค้างติดตาม 2 ราย');
    expect(draw(<Home />).replace(/<[^>]+>/g, '')).toContain('2รายค้างติดตาม');
  });
});

describe('the bell', () => {
  it('of many to contact again shows five, and says how many more lines there are, in its own unit: one of them can be several customers', () => {
    // (a joint quotation is one line here and several ราย in the tab; the bell counts รายการ on its button too)
    at.ui = { bell: true };
    const t = draw(<Bell />, (add) => ['20', '21', '22', '23', '24', '25', '26'].forEach((d) => add('w' + d, {}, '2026-12-' + d)));
    expect(t.match(/class="nf-i"/g)).toHaveLength(5);
    // (nine are due, as it says beside its heading; the tenth comes in the week)
    expect(t.replace(/<[^>]+>/g, '')).toMatch(/ติดต่อใหม่9.*อีก 4 รายการ\|ใน 7 วันข้างหน้า 1\|ดูในแท็บ Waiting/);
  });
  it('says on its button whether there is something to do, only something to see, or nothing: a screen reader has no more of it', () => {
    const label = (days: string[]) => {
      const e = engine(), s = (e.sales = emptySales());
      days.forEach((day, i) => {
        s.deals['w' + i] = newDeal({ id: 'w' + i, client: 'Company ' + i, year: '2569', section: 'งานแสดงสินค้า' }, 'ทดสอบ', LONG);
        s.steps[`w${i}/${STATUS_KEY}`] = markRec({ st: 'wait', day, why: '' });
      });
      return renderToStaticMarkup(<AppProvider engine={e}><Bell /></AppProvider>).match(/aria-label="([^"]*)"/)![1];
    };
    expect(label(['2026-12-28', '2027-01-02'])).toBe('การแจ้งเตือน 1 รายการ');
    expect(label(['2027-01-02'])).toBe('การแจ้งเตือน ไม่มีเรื่องที่ต้องทำตอนนี้ มีรายการให้ดู');
    expect(label([])).toBe('การแจ้งเตือน ไม่มีรายการ');
  });
});

describe('the day of หน้าแรก’s calendar', () => {
  const said = (add: (s: ReturnType<typeof emptySales>, put: (id: string, day: string, p?: Partial<Deal>) => void) => void) => {
    const e = engine(), s = (e.sales = emptySales());
    add(s, (id, day, p = {}) => {
      s.deals[id] = newDeal({ id, client: 'Company ' + id, year: '2569', section: 'งานแสดงสินค้า', ...p }, 'ทดสอบ', LONG);
      if (p.jobStatus !== 'closed') s.steps[`${id}/${STATUS_KEY}`] = markRec({ st: 'wait', day, why: '' });
    });
    return renderToStaticMarkup(<AppProvider engine={e}><Home /></AppProvider>).replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  };
  it('lists those whose day it is, one left too long among them, and a joint quotation once', () => {
    const t = said((s, put) => {
      put('due', '2026-12-29');
      put('idle', '2026-12-01');
      s.steps['idle/CONTACT'] = { d: '2026-12-14', n: '' }; // the fifteenth day since is today
      put('fresh', '2026-12-01');
      s.steps['fresh/CONTACT'] = { d: '2026-12-20', n: '' };
      put('ahead', '2027-01-04');
    });
    expect(['due', 'idle', 'fresh', 'ahead'].map((x) => t.includes('Company ' + x))).toEqual([true, true, false, false]);
  });
  it('counts the many of a day as the tab does, a joint quotation by its companies', () => {
    const t = said((s, put) => {
      for (const id of ['a', 'b', 'c', 'payer']) put(id, '2026-12-29');
      s.jqt = { payer: { title: 'Joint', at: LONG, by: 'ทดสอบ' } };
      s.jqm = {};
      ['m1', 'm2'].forEach((id, i) => {
        s.deals[id] = newDeal({ id, client: 'Company ' + id, year: '2569', section: 'งานแสดงสินค้า' }, 'ทดสอบ', LONG);
        s.jqm![`payer/${id}`] = { share: null, pct: null, at: String(i), by: 'ทดสอบ' };
      });
    });
    expect(t).toContain('ลูกค้า 5 ราย');
  });
});
