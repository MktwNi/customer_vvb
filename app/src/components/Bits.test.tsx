/** A line of items with a bar between them. */
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Bits, SubBits } from './Bits';

it('puts a bar between the items that are there, none before the first or after the last', () => {
  const h = renderToStaticMarkup(<Bits>{'ติดต่อประสานงาน'}{null}{false}{'15 ธ.ค.'}{<b>x</b>}</Bits>);
  expect(h.replace(/<i aria-hidden="true">\|<\/i>/g, ' | ').replace(/<[^>]+>/g, '')).toBe('ติดต่อประสานงาน | 15 ธ.ค. | x');
  expect(renderToStaticMarkup(<Bits>{null}</Bits>)).toBe('');
});
it('takes an empty text for an item that is not there', () => {
  expect(renderToStaticMarkup(<Bits>{''}{'18 ธ.ค.'}</Bits>)).toBe('<span class="bits"><span>18 ธ.ค.</span></span>');
  expect(renderToStaticMarkup(<Bits>{''}</Bits>)).toBe('');
});
it('SubBits: plain texts, a text of several items taken apart, whole Thai words, what is empty left out', () => {
  const h = renderToStaticMarkup(<SubBits w={['Partner', undefined, '', 'ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี', false]} />);
  expect(h.match(/<i aria-hidden="true">\|<\/i>/g)).toHaveLength(2);
  expect(h).toContain('<span class="th-w">ผู้ดูแลหลัก</span>');
  expect(h.replace(/<i aria-hidden="true">\|<\/i>/g, ' | ').replace(/<[^>]+>/g, '')).toBe('Partner | ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี');
  expect(renderToStaticMarkup(<SubBits w={['', null]} />)).toBe('');
});
it('SubBits: an item already drawn stands among the texts as it is', () => {
  const h = renderToStaticMarkup(<SubBits w={[<b>CFO</b>, 'ใบเสนอราคาร่วม | 4 บริษัท', false]} />);
  expect(h.match(/<i aria-hidden="true">\|<\/i>/g)).toHaveLength(2);
  expect(h).toContain('<span><b>CFO</b></span>');
});
