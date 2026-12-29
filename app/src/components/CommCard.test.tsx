/** The commission of a period, open (components/CommCard). Made-up units and amounts; react-dom/server, no DOM. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CommBody } from './CommCard';
import { unitCtx, type UnitRec } from '../lib/contrib';
import { cashLines, emptySales, newDeal } from '../lib/sales';

const AT = '2026-01-05T03:00:00.000Z';
function open() {
  const s = emptySales();
  s.deals.a = newDeal({ id: 'a', client: 'Company A', year: '2569' }, 'ทดสอบ', AT);
  s.steps['a/CLOSED DEAL'] = { d: '2026-07-20', n: 'YES' };
  s.pays = { 'a/PAY1': { amt: 100000, pct: null, due: '2026-08-01', rel: null, how: 'transfer', howT: '', note: '', rcv: '2026-08-12', got: 100000, full: true, fullAt: null, add: false, at: AT, by: 'ทดสอบ' } };
  s.units = { u1: { n: 'ฝ่ายขาย', c: 1, o: 0, rates: [{ from: '', r: 5 }], at: AT, by: 'ทดสอบ' } as UnitRec };
  s.shares = { a: { lines: [{ u: 'u1', p: 100 }], at: AT, by: 'ทดสอบ' } };
  return renderToStaticMarkup(<CommBody ctx={unitCtx(s)} lines={cashLines(s, Object.values(s.deals), '2026-10-12')} year="2569" cq={2} onCq={() => {}} />).replace(/<!-- -->/g, '');
}

describe('ค่าคอมมิชชั่นและสัดส่วนรายได้, open', () => {
  it('counts the money received by its day and claims nothing of VAT (owner, 29 Dec 2569: the sums are typed after tax withheld)', () => {
    const h = open();
    expect(h).toContain('เป็นค่าคอมมิชชั่น <b>5,000</b> บาท');
    expect(h).toContain('<span class="cm-how-s">นับตามวันที่รับเงิน</span>');
    expect(h).not.toMatch(/VAT/);
  });
});
