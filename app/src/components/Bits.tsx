import { Children, type ReactNode } from 'react';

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
