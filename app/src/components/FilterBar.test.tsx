/**
 * A filter of several values (รอบ อบก. ที่ต้องยื่น, จังหวัด, กลุ่มอุตสาหกรรม) is a list: ticks in its popup, and the filter
 * state holds the ticks comma-joined. The popup's clicks go through flipVal, so the test ticks through it; the chip is
 * read as markup.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FilterBar, chipNames, flipVal, listOrder, type FField } from './FilterBar';
import { joinVals } from '../lib/search';

const ROUNDS: FField = {
  key: 'rnd', label: 'รอบ อบก. ที่ต้องยื่น', kind: 'multi', all: 'ทั้งหมด',
  options: [{ v: '6/2569', label: 'รอบ 6/2569' }, { v: '1/2570', label: 'รอบ 1/2570' }, { v: 'later', label: 'หลังรอบในตาราง' }],
};

describe('the rounds ticks', () => {
  it('ticking two rounds leaves both in the filter state, comma-joined', () => {
    let sel: string[] = [];
    sel = flipVal(false, sel, '6/2569');
    sel = flipVal(false, sel, '1/2570');
    expect(joinVals(sel)).toBe('6/2569,1/2570');
  });

  it('a second press unticks one round, and ทั้งหมด clears every tick (no filter)', () => {
    const two = ['6/2569', '1/2570'];
    expect(joinVals(flipVal(false, two, '6/2569'))).toBe('1/2570');
    expect(joinVals(flipVal(false, two, ''))).toBe('');
  });

  it('a single choice (the other fields) takes one value alone', () => {
    expect(flipVal(true, ['6/2569'], '1/2570')).toEqual(['1/2570']);
    expect(flipVal(true, ['6/2569'], '')).toEqual([]);
  });
});

describe('the rounds chip', () => {
  it('shows every chosen round, joined with a comma and a space, after the question', () => {
    const html = renderToStaticMarkup(
      <FilterBar fields={[ROUNDS]} value={{ rnd: { v: ['6/2569', '1/2570'] } }} onChange={() => {}} anySet={false} />,
    );
    expect(html).toContain('รอบ อบก. ที่ต้องยื่น');
    expect(html).toContain('>คือ<');
    expect(html).toContain('>รอบ 6/2569, รอบ 1/2570<');
  });

  it('with no round chosen there is no rounds chip: the field waits in เพิ่มตัวกรอง', () => {
    const html = renderToStaticMarkup(<FilterBar fields={[ROUNDS]} value={{}} onChange={() => {}} anySet={false} />);
    expect(html).not.toContain('รอบ อบก. ที่ต้องยื่น');
    expect(html).not.toContain('>คือ<');
    expect(html).toContain('เพิ่มตัวกรอง');
  });
});

const PROV: FField = {
  key: 'prov', label: 'จังหวัด', kind: 'multi', all: 'ทั้งหมด',
  options: ['กระบี่', 'ชลบุรี', 'ฉะเชิงเทรา', 'ระยอง', 'ตราด'].map((label, i) => ({ v: String(i), label, n: 5 - i })),
};
const IND: FField = {
  key: 'ind', label: 'กลุ่มอุตสาหกรรม', kind: 'multi', all: 'ทั้งหมด',
  options: ['อาหาร', 'เครื่องดื่ม', 'บริการ ค้าปลีก โรงแรม ขนส่ง', 'แก้ว เซรามิก ซีเมนต์ วัสดุก่อสร้าง'].map((label, i) => ({ v: String(i), label, n: 1 })),
};

describe('the names a chip of several values shows', () => {
  it('up to two names, and how many more there are', () => {
    expect(chipNames(PROV, ['1'])).toEqual({ names: 'ชลบุรี', more: 0 });
    expect(chipNames(PROV, ['1', '3'])).toEqual({ names: 'ชลบุรี, ระยอง', more: 0 });
    expect(chipNames(PROV, ['1', '3', '2', '4'])).toEqual({ names: 'ชลบุรี, ระยอง', more: 2 });
  });

  it('two names too long for a chip: the first is whole and the second is counted, not cut halfway', () => {
    expect(chipNames(IND, ['2', '3'])).toEqual({ names: 'บริการ ค้าปลีก โรงแรม ขนส่ง', more: 1 });
    expect(chipNames(IND, ['3', '0', '1'])).toEqual({ names: 'แก้ว เซรามิก ซีเมนต์ วัสดุก่อสร้าง', more: 2 });
  });

  it('a long name and a short one still stand side by side, and one long name is alone', () => {
    expect(chipNames(IND, ['2', '0'])).toEqual({ names: 'บริการ ค้าปลีก โรงแรม ขนส่ง, อาหาร', more: 0 });
    expect(chipNames(IND, ['3'])).toEqual({ names: 'แก้ว เซรามิก ซีเมนต์ วัสดุก่อสร้าง', more: 0 });
  });

  it('any two provinces are both named: the longest pair fits', () => {
    const long: FField = { ...PROV, options: ['พระนครศรีอยุธยา', 'กรุงเทพมหานคร', 'นครศรีธรรมราช'].map((label, i) => ({ v: String(i), label, n: 1 })) };
    expect(chipNames(long, ['0', '1'])).toEqual({ names: 'พระนครศรีอยุธยา, กรุงเทพมหานคร', more: 0 });
    expect(chipNames(long, ['0', '2', '1'])).toEqual({ names: 'พระนครศรีอยุธยา, นครศรีธรรมราช', more: 1 });
  });

  it('the count stands apart from the names, so a narrow chip never cuts it; the tooltip names them all', () => {
    const html = renderToStaticMarkup(<FilterBar fields={[PROV]} value={{ prov: { v: ['1', '3', '2', '4'] } }} onChange={() => {}} anySet />);
    expect(html).toContain('<span class="fchip-v">ชลบุรี, ระยอง</span><span class="fchip-n">และอีก 2</span>');
    expect(html).toContain('title="จังหวัด คือ ชลบุรี, ระยอง, ฉะเชิงเทรา, ตราด"');
  });
});

describe("a list's order", () => {
  const opts = [...PROV.options, { v: '9', label: 'ว่าง', n: 0 }, { v: '5', label: 'น่าน', n: 1 }];
  const names = (chosen: string[]) => listOrder(opts, chosen).map((o) => o.label);

  it("the field's own, the ones nobody has last", () => {
    expect(names([])).toEqual(['กระบี่', 'ชลบุรี', 'ฉะเชิงเทรา', 'ระยอง', 'ตราด', 'น่าน', 'ว่าง']);
  });

  it('the chosen ones first, so what is ticked is seen at once in a list of 77', () => {
    expect(names(['4', '1'])).toEqual(['ชลบุรี', 'ตราด', 'กระบี่', 'ฉะเชิงเทรา', 'ระยอง', 'น่าน', 'ว่าง']);
  });
});

// no layout in a test: the rules themselves
describe('on a phone', () => {
  const css = readFileSync(join(__dirname, '..', 'filters.css'), 'utf8');

  it('the box of a long list (77 provinces) is as tall as the list, so the footer with ใช้ตัวกรอง stays at the bottom edge', () => {
    // shrunk to the sheet, the box lets its sticky footer go halfway down the list
    expect(css).toMatch(/^\.pop-sheet>\.fval\{flex:none\}$/m);
  });

  it('a chip in use that is longer than the row takes a second line: no name is cut', () => {
    const phone = css.slice(css.indexOf('/* ---- phones:'), css.indexOf('/* ---- motion off'));
    expect(phone).toMatch(/\.fchip\.on\{height:auto;/);
    expect(phone).toMatch(/\.fchip\.on \.fchip-b\{[^}]*flex-wrap:wrap;[^}]*white-space:normal/);
  });
});
