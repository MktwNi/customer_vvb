import { useId, type ReactNode } from 'react';
import type { ExecWeek } from '../lib/execSummary';
import { TH_M, dmTh, dow, fmtN } from '../lib/format';
import { softLine } from '../lib/softLine';

const WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
/** A stretch of the chart in words: จ 17 (a day), 17–23 พ.ย. (a week; the month on both ends when it crosses one), พ.ย. (a
 *  month). `two`: a week on two lines, the days and then the month, for a column too narrow for one. */
const bucketTh = (w: ExecWeek, two?: boolean): ReactNode => {
  if (w.unit === 'day') return `${WD[dow(w.from)]} ${+w.from.slice(8)}`;
  if (w.unit === 'month') return TH_M[+w.from.slice(5, 7) - 1];
  if (w.from === w.to) return dmTh(w.from);
  if (w.from.slice(0, 7) !== w.to.slice(0, 7)) return two ? <>{dmTh(w.from)}–<span>{dmTh(w.to)}</span></> : `${dmTh(w.from)}–${dmTh(w.to)}`;
  // in a phone's narrow column it breaks before the month, not after the dash
  const days = `${+w.from.slice(8)}–\u2060${+w.to.slice(8)} `, month = TH_M[+w.to.slice(5, 7) - 1];
  return two ? <>{days}<span>{month}</span></> : days + month;
};
/** The one today is in, which is not over: its name in place of its dates. */
const NOW_TH: Record<ExecWeek['unit'], ReactNode> = {
  day: 'วันนี้',
  week: <>สัปดาห์นี้ <span>ยังไม่จบ</span></>,
  month: <>เดือนนี้ <span>ยังไม่จบ</span></>,
};
/**
 * The contacts by day, week or month as one soft line, light to deep (owner, Dec 2569, of four solid bars: "ผมไม่ค่อยชอบกราฟ
 * เลยมันดูแข็งๆ"). It is dotted from the last stretch that is over to the one that is not: a Monday's 0 is not a fall.
 * The figures and the dates are text; the drawing is a picture of them.
 */
export function Rhythm({ weeks, two }: { weeks: ExecWeek[]; two?: boolean }) {
  const id = useId();
  const now = weeks.filter((w) => !w.future).length - 1; // the period ends today, so the last one begun is not over
  const { width, points, line, tail, area } = softLine(weeks.slice(0, now + 1).map((w) => w.count), weeks.length);
  // the shades are measured on the drawing: a level line has no height of its own, and a shade measured on it is not painted
  const across = { gradientUnits: 'userSpaceOnUse', x1: points[0].x, y1: 0, x2: points[now].x, y2: 0 };
  return (
    <div className="ex-wk" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
      {tail && (
        <svg viewBox={`0 0 ${width} 100`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={`${id}l`} {...across}>
              <stop offset="0" stopColor="#A9C0F3" /><stop offset=".5" stopColor="#6E93E8" /><stop offset="1" stopColor="#1F5BD8" />
            </linearGradient>
            <linearGradient id={`${id}d`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
              <stop offset="0" stopColor="#6E93E8" stopOpacity=".24" /><stop offset=".95" stopColor="#6E93E8" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${id}s`} {...across}>
              <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset={0.5 / now} stopColor="#fff" /><stop offset={1 - 0.8 / now} stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height="100"><rect width={width} height="100" fill={`url(#${id}s)`} /></mask>
          </defs>
          <path d={area} fill={`url(#${id}d)`} mask={`url(#${id}m)`} />
          {line && <path className="ex-ln" d={line} stroke={`url(#${id}l)`} />}
          <path className="ex-ln dots" d={tail} stroke={`url(#${id}l)`} />
        </svg>
      )}
      {weeks.map((w, i) => (
        <div className={'ex-wk-c' + (w.future ? ' future' : i === now ? ' now' : '')} style={{ gridColumn: i + 1 }} key={w.from}>
          <span className="num">{w.future ? '' : fmtN(w.count)}</span>
          <span className="ex-wk-b" aria-hidden="true"><i style={w.future ? undefined : { top: `${points[i].y}%` }} /></span>
          <span className="t-meta">{i === now ? NOW_TH[w.unit] : bucketTh(w, two)}</span>
        </div>
      ))}
    </div>
  );
}
