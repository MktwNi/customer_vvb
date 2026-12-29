/**
 * How many customers are to be contacted now, where it is said outside the tracker: the menu, the bar at the foot of a phone,
 * and หน้าแรก. One number everywhere: who was left too long in the year's table, and whose day has come in the tab Waiting,
 * which is of every year (lib/waitList.ts toCallN). Made-up companies; react-dom/server, no DOM.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { STATUS_KEY, markRec } from '../lib/custStatus';
import { emptySales, newDeal, type Deal } from '../lib/sales';
import { Home } from '../tabs/Home';
import { Sidebar } from './Sidebar';
import { BottomBar } from './Sections';

const LONG = '2026-11-01T05:00:00.000Z';
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
});
afterEach(() => void vi.useRealTimers());

function engine() {
  const e = new GccEngine(), s = emptySales();
  const add = (id: string, p: Partial<Deal> = {}, day?: string) => {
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
  e.store = memoryStore();
  e.sales = s;
  // (the register of companies is not what is counted)
  vi.spyOn(e, 'ready', 'get').mockReturnValue(true);
  return e;
}
const draw = (of: ReactNode) => renderToStaticMarkup(<AppProvider engine={engine()}>{of}</AppProvider>).replace(/<!-- -->/g, '');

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
});
