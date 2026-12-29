/**
 * A filter of several values (รอบ อบก. ที่ต้องยื่น, จังหวัด, กลุ่มอุตสาหกรรม) is a list: ticks in its popup, and the filter
 * state holds the ticks comma-joined. The popup's clicks go through flipVal, so the test ticks through it; the chip is
 * read as markup.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FilterBar, chipNames, findEnter, flipVal, foundIn, listOrder, optsOf, sentence, type FField } from './FilterBar';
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

describe('the find field over a long list', () => {
  const FOOD: FField = { ...IND, options: ['อาหาร', 'อาหารสัตว์', 'เครื่องดื่ม'].map((label, i) => ({ v: String(i), label, n: 1 })) };
  const names = (f: FField, q: string) => foundIn(f.options, q).map((o) => o.label);

  it('keeps the names that have the word in them, in the list\'s order; an empty field keeps them all', () => {
    expect(names(FOOD, 'อาหาร')).toEqual(['อาหาร', 'อาหารสัตว์']);
    expect(names(FOOD, ' ดื่ม ')).toEqual(['เครื่องดื่ม']);
    expect(names(FOOD, 'ไม่มีชื่อนี้')).toEqual([]);
    expect(names(FOOD, '  ')).toEqual(['อาหาร', 'อาหารสัตว์', 'เครื่องดื่ม']);
  });

  it('any case of a Latin name', () => {
    const src: FField = { ...PROV, options: ['TGO', 'SET/mai'].map((label, i) => ({ v: String(i), label })) };
    expect(names(src, 'set')).toEqual(['SET/mai']);
    expect(names(src, 'tgo')).toEqual(['TGO']);
  });

  it('สระอำ typed as one letter or pasted as two (a name copied from a PDF) is the same name', () => {
    const one = 'กำแพงเพชร', two = 'ก\u0E4D\u0E32แพงเพชร';
    const has = (label: string): FField => ({ ...PROV, options: [{ v: '0', label }, { v: '1', label: 'ลำพูน' }] });
    expect(two).not.toBe(one);
    expect(names(has(one), two)).toEqual([one]);
    expect(names(has(two), one)).toEqual([two]);
  });

  describe('Enter there', () => {
    const [food, feed] = FOOD.options;

    it('ticks the only name that has the word', () => {
      expect(findEnter(FOOD.options, 'สัตว์', [])).toBe(feed);
      expect(findEnter(FOOD.options, 'สัตว์', ['0'])).toBe(feed);
    });

    it('ticks a name typed in full, although it is part of another one (อาหาร, อาหารสัตว์)', () => {
      expect(findEnter(FOOD.options, 'อาหาร', [])).toBe(food);
      expect(findEnter(FOOD.options, ' อาหาร ', ['1'])).toBe(food);
    });

    it('applies when that name is ticked already: Enter ticks, Enter again uses the filter', () => {
      expect(findEnter(FOOD.options, 'สัตว์', ['1'])).toBe('apply');
      expect(findEnter(FOOD.options, 'อาหาร', ['0', '1'])).toBe('apply');
    });

    it('does nothing on a word that several names have, or none, whatever is ticked: the popup stays open', () => {
      expect(findEnter(FOOD.options, 'าหา', ['2'])).toBeNull();
      expect(findEnter(FOOD.options, 'ไม่มีชื่อนี้', ['2'])).toBeNull();
    });

    it('in the empty field: applies what is ticked, and with nothing ticked does nothing (not an empty filter)', () => {
      expect(findEnter(FOOD.options, '', ['2'])).toBe('apply');
      expect(findEnter(FOOD.options, ' ', [])).toBeNull();
    });
  });
});

// no layout in a test: the rules themselves
describe('the look', () => {
  const read = (file: string) => readFileSync(join(__dirname, '..', file), 'utf8');
  const css = read('filters.css');

  it('on a phone the box of a long list (77 provinces) is as tall as the list, so the footer with ใช้ตัวกรอง stays at the bottom edge', () => {
    // shrunk to the sheet, the box lets its sticky footer go halfway down the list
    expect(css).toMatch(/^\.pop-sheet>\.fval\{flex:none\}$/m);
  });

  it('at every width a chip in use that is longer than the row takes a second line: no name is cut', () => {
    // before the first block for a width: rules of every width
    const every = css.slice(0, css.indexOf('@media (max-width'));
    expect(every).toMatch(/^\.fchip\.on\{[^}]*height:auto;min-height:var\(--ctl-tool\)/m);
    expect(every).toMatch(/^\.fchip\.on \.fchip-b\{[^}]*flex-wrap:wrap;[^}]*white-space:normal/m);
    expect(every).toMatch(/^\.fchip\.on \.fchip-v\{max-width:100%;overflow-wrap:anywhere\}$/m);
  });

  it('a chip that only removes (ค้นหา opened from ติดตาม) wraps its words too', () => {
    const rule = /^\.fchip\.ro \.fchip-t\{([^}]*)\}$/m.exec(css)?.[1];
    expect(rule).toContain('overflow-wrap:anywhere');
    expect(rule).not.toMatch(/nowrap|ellipsis/);
  });

  it('on paper the filters in use stay one plain line: without the height and the padding of a button', () => {
    const paper = read('index.css').split('/* the filter row: one plain line of the filters in use */')[1];
    expect(paper).toMatch(/^ {2}\.fb \.fchip\.on\{min-height:0\}$/m);
    expect(paper).toMatch(/^ {2}\.fb \.fchip\.on :is\(\.fchip-b,\.fchip-t\)\{padding:0\}$/m);
  });
});

describe('ผู้รับผิดชอบ: everyone on a job, or its ผู้ดูแลหลัก alone (FField.only)', () => {
  const RESP: FField = {
    key: 'resp', label: 'ผู้รับผิดชอบ', kind: 'multi', ops: true, people: true, pinned: true, rest: 'ทุกคน',
    options: [{ v: 'มาลี', label: 'มาลี', n: 2 }, { v: 'สมชาย', label: 'สมชาย', n: 1, sub: 'ฉัน' }, { v: 'วิชัย', label: 'วิชัย', n: 1 }],
    only: { label: 'ผู้ดูแลหลัก', tick: 'เฉพาะผู้ดูแลหลัก', options: [{ v: 'มาลี', label: 'มาลี', n: 1 }, { v: 'สมชาย', label: 'สมชาย', n: 1, sub: 'ฉัน' }] },
  };
  it('the filter in use says which of the two it is: on the chip, for a screen reader, on its × and on hover', () => {
    expect(sentence(RESP, { v: ['สมชาย'] })).toBe('ผู้รับผิดชอบ คือ สมชาย (ฉัน)');
    expect(sentence(RESP, { v: ['สมชาย', 'มาลี'], not: true, main: true })).toBe('ผู้ดูแลหลัก ไม่ใช่ สมชาย (ฉัน), มาลี');
    const html = renderToStaticMarkup(<FilterBar fields={[RESP]} value={{ resp: { v: ['มาลี'], main: true } }} onChange={() => {}} anySet={false} />);
    expect(html).toContain('title="ผู้ดูแลหลัก คือ มาลี"');
    expect(html).toContain('<span class="fchip-f">ผู้ดูแลหลัก</span>');
    expect(html).toContain('aria-label="ล้างตัวกรอง ผู้ดูแลหลัก"');
    expect(html).not.toContain('ผู้รับผิดชอบ');
    // unused, it is the field's own name
    expect(renderToStaticMarkup(<FilterBar fields={[RESP]} value={{}} onChange={() => {}} anySet={false} />)).toContain('ตัวกรอง ผู้รับผิดชอบ ทุกคน');
  });
  it('the ticks keep their places while the counts are of the main ones: whoever is nobody\'s main one has none', () => {
    expect(optsOf(RESP, false)).toBe(RESP.options);
    expect(optsOf(RESP, true).map((o) => [o.v, o.n, o.sub])).toEqual([['มาลี', 1, undefined], ['สมชาย', 1, 'ฉัน'], ['วิชัย', 0, undefined]]);
    expect(optsOf(PROV, true)).toBe(PROV.options); // a field without it has the one way of counting
  });
});
