/**
 * Soft lines through the counts of a chart's columns: the contacts by day, week or month of สรุปผู้บริหาร (softLine), and the
 * money of a year's months or quarters of Cashflow (softWave). Pure: counts in, SVG paths out. The drawing is 100 units
 * wide a column and 100 high, and the page stretches it over the chart: a point's x is the middle of its column, its y the
 * count's share of the largest, from the floor (100) up.
 *
 * Every piece leaves its point level and reaches the next one level, so the line stays between the two figures it joins
 * (a spline through the points would dip under zero beside a high week).
 */
interface Pt { x: number; y: number }

const COL = 100;
const FLOOR = 100;

const pointsOf = (counts: number[], top = Math.max(0, ...counts)): Pt[] =>
  counts.map((n, i) => ({ x: (i + 0.5) * COL, y: top > 0 ? +(FLOOR - (FLOOR * n) / top).toFixed(2) : FLOOR }));
/** The pieces from each point to the next. */
const curvesOf = (points: Pt[]) =>
  points.slice(1).map((b, i) => {
    const a = points[i], mid = (a.x + b.x) / 2;
    return ` C${mid},${a.y} ${mid},${b.y} ${b.x},${b.y}`;
  });

export interface SoftLine {
  /** The drawing's length, the columns still to come too. */
  width: number;
  /** A point a count. */
  points: Pt[];
  /** Through the stretches that are over; '' when there are not two of them to join. */
  line: string;
  /** From the last of them to the one that is not over, for the page to draw dotted: it is no figure to compare yet. */
  tail: string;
  /** What lies under both, closed on the floor. */
  area: string;
}
/** The last count is of the stretch today is in; `columns`: the ones after it have their room and no point. */
export function softLine(counts: number[], columns = counts.length): SoftLine {
  const points = pointsOf(counts), width = columns * COL;
  if (points.length < 2) return { width, points, line: '', tail: '', area: '' };
  const curves = curvesOf(points), last = points.length - 1, p = points[0];
  /** Through the points `from` to `to`; '' when they are one. */
  const path = (from: number, to: number) => (to > from ? `M${points[from].x},${points[from].y}${curves.slice(from, to).join('')}` : '');
  return { width, points, line: path(0, last - 1), tail: path(last - 1, last), area: `M${p.x},${FLOOR} V${p.y}${curves.join('')} V${FLOOR} Z` };
}

/** One line through every sum, level from the first and the last to the edges of the drawing, and what lies under it. `top`:
 *  the sum that reaches the top, where two of them share one scale. No sums, no line. */
export function softWave(sums: number[], top?: number): Pick<SoftLine, 'width' | 'points' | 'line' | 'area'> {
  const points = pointsOf(sums, top), width = sums.length * COL, p = points[0];
  if (!p) return { width, points, line: '', area: '' };
  const line = `M0,${p.y} H${p.x}${curvesOf(points).join('')} H${width}`;
  return { width, points, line, area: `${line} V${FLOOR} H0 Z` };
}
