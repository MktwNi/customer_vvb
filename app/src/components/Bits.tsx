import { Children, type ReactNode } from 'react';
import { Th } from './Th';

/** The items of one line with a bar between them ("ติดต่อประสานงาน | 15 ธ.ค."). Where the line has to break, no bar is left
 *  at its end or its start: each item carries the bar before it, and the first item of every line has it cut off
 *  (openrow.css .bits). */
export function Bits({ children, className }: { children: ReactNode; className?: string }) {
  const items = Children.toArray(children).filter((x) => x !== '');
  if (!items.length) return null;
  return (
    <span className={'bits' + (className ? ' ' + className : '')}>
      {items.map((x, i) => (
        <span key={i}>
          {i > 0 && <i aria-hidden="true">|</i>}
          {x}
        </span>
      ))}
    </span>
  );
}

/** Plain texts as such a line, each in whole Thai words (components/Th); a text that holds several items already
 *  ("ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี") is taken apart, what is empty left out. */
export const SubBits = ({ w }: { w: readonly (string | false | null | undefined)[] }) => (
  <Bits>{w.flatMap((x) => (x ? x.split(' | ') : [])).filter(Boolean).map((x, i) => <Th key={i}>{x}</Th>)}</Bits>
);
