import { Fragment, useMemo } from 'react';
import { thaiWords } from '../lib/thaiWords';

/** (a piece longer than this is no word the dictionary knows: it may break anywhere rather than run out of its column) */
const LONGEST = 24;
const THAI = /[\u0E01-\u0E3A\u0E40-\u0E4E]/;

/** Thai text whose words are not cut at the end of a line (lib/thaiWords). */
export function Th({ children }: { children: string }) {
  const words = useMemo(() => thaiWords(children), [children]);
  if (!words) return <>{children}</>;
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          {i > 0 && w.trim() && words[i - 1].trim() ? <wbr /> : null}
          {THAI.test(w) && w.length <= LONGEST ? <span className="th-w">{w}</span> : w}
        </Fragment>
      ))}
    </>
  );
}

/** Thai said in phrases with a space between them ("ปิดแล้วงานจะย้ายไปแท็บปิดงาน เปิดกลับได้"): a line ends at such a space, not
 *  inside a phrase that a line can hold; a "|" stays with what is on both its sides. */
export const Phrases = ({ children }: { children: string }) => (
  <>
    {children.replace(/ \| /g, '\u00a0|\u00a0').split(' ').map((x, i) => (
      <Fragment key={i}>
        {i > 0 && ' '}
        <span className="th-ph">{x}</span>
      </Fragment>
    ))}
  </>
);
