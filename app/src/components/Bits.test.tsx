/** A line of items with a bar between them. */
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Bits } from './Bits';

it('puts a bar between the items that are there, none before the first or after the last', () => {
  const h = renderToStaticMarkup(<Bits>{'ติดต่อประสานงาน'}{null}{false}{'15 ธ.ค.'}{<b>x</b>}</Bits>);
  expect(h.replace(/<i aria-hidden="true">\|<\/i>/g, ' | ').replace(/<[^>]+>/g, '')).toBe('ติดต่อประสานงาน | 15 ธ.ค. | x');
  expect(renderToStaticMarkup(<Bits>{null}</Bits>)).toBe('');
});
it('takes an empty text for an item that is not there', () => {
  expect(renderToStaticMarkup(<Bits>{''}{'18 ธ.ค.'}</Bits>)).toBe('<span class="bits"><span>18 ธ.ค.</span></span>');
  expect(renderToStaticMarkup(<Bits>{''}</Bits>)).toBe('');
});
