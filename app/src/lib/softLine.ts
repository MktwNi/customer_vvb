/**
 * One soft line through the counts of a chart's columns (the chart by day, week or month of สรุปผู้บริหาร). Pure:
 * counts in, SVG paths out. The drawing is 100 units wide a column and 100 high, and the page stretches it over the
 * chart: a point's x is the middle of its column, its y the count's share of the largest, from the floor (100) up.
 *
 * Every piece leaves its point level and reaches the next one level, so the line stays between the two figures it joins
 * (a spline through the points would dip under zero beside a high week).
 *
 * The last count is of a stretch that is not over yet: the piece that leads to it is apart, for the page to draw dotted.
 */
export interface SoftLine {
  /** The drawing's width, the columns still to come too. */
  width: number;
  /** A point a count. */
  points: { x: number; y: number }[];
  /** Through the stretches that are over; '' when there are not two of them to join. */
  line: string;
  /** From the last of them to the one that is not; '' when it is the only one. */
  tail: string;
  /** What lies under both, closed on the floor. */
  area: string;
}

const COL = 100;
const FLOOR = 100;

export function softLine(counts: number[], columns = counts.length): SoftLine {
  const max = Math.max(0, ...counts);
  const points = counts.map((n, i) => ({ x: (i + 0.5) * COL, y: max > 0 ? +(FLOOR * (1 - n / max)).toFixed(2) : FLOOR }));
  const width = columns * COL;
  if (points.length < 2) return { width, points, line: '', tail: '', area: '' };
  const at = (p: { x: number; y: number }) => `${p.x},${p.y}`;
  const curves = points.slice(1).map((b, i) => {
    const a = points[i], mid = (a.x + b.x) / 2;
    return ` C${mid},${a.y} ${mid},${b.y} ${at(b)}`;
  });
  const over = curves.slice(0, -1);
  return {
    width,
    points,
    line: over.length ? `M${at(points[0])}${over.join('')}` : '',
    tail: `M${at(points[points.length - 2])}${curves[curves.length - 1]}`,
    area: `M${points[0].x},${FLOOR} V${points[0].y}${curves.join('')} V${FLOOR} Z`,
  };
}
