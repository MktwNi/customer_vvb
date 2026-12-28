/** Thai text on the page whose words are not cut at the end of a line. */
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Th } from './Th';

const html = (t: string) => renderToStaticMarkup(<Th>{t}</Th>).replace(/<!-- -->/g, '');

it('keeps each word on one line and lets the line end between two', () => {
  expect(html('ขอรายละเอียด CFO')).toBe('<span class="th-w">ขอ</span><wbr/><span class="th-w">รายละเอียด</span> CFO');
});
it('lets a word longer than a narrow column break rather than run out of it', () => {
  const long = 'ฮ'.repeat(40);
  expect(html(long)).toBe(long);
});
it('is the text itself when there is nothing Thai in it', () => {
  expect(html('QT-2569-0012')).toBe('QT-2569-0012');
});
