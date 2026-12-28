/**
 * One soft line through the counts of a chart's columns: the contacts by day, week or month of สรุปผู้บริหาร, and the money
 * of each month over Cashflow's bars. Pure: counts in, SVG paths out. The drawing is 100 units wide a column and 100 high,
 * and the page stretches it over the chart: a point's x is the middle of its column, its y the count's share of the
 * largest (or of `top`, an axis' end), from the floor (100) up.
 *
 * Every piece leaves its point level and reaches the next one level, so the line stays between the two figures it joins
 * (a spline through the points would dip under zero beside a high week).
 *
 * A stretch that is not over yet is no figure to compare: the pieces that lead to it are apart, for the page to draw dotted.
 */
export interface SoftLine {
  /** The drawing's length along its columns, the ones without a count too. */
  width: number;
  /** A point a count. */
  points: { x: number; y: number }[];
  /** Through the stretches that are over; '' when there are not two of them to join. */
  line: string;
  /** From the last of them on, through the ones that are not; '' when there is none to go to. */
  tail: string;
  /** What lies under both, closed on the floor. */
  area: string;
}
export interface SoftLineOpts {
  /** What the full height stands for (the largest count when not given). */
  top?: number;
  /** How many of the counts, from the first, are of stretches that are over (all but the last when not given). */
  over?: number;
  /** The columns are rows, down a phone: the drawing turned, its floor on the left. */
  rows?: boolean;
}

const COL = 100;
const FLOOR = 100;

export function softLine(counts: number[], columns = counts.length, { top, over = counts.length - 1, rows = false }: SoftLineOpts = {}): SoftLine {
  const full = top ?? Math.max(0, ...counts);
  // along the columns, and up from the floor
  const at = (along: number, up: number) => (rows ? { x: +up.toFixed(2), y: along } : { x: along, y: +(FLOOR - up).toFixed(2) });
  const points = counts.map((n, i) => at((i + 0.5) * COL, full > 0 ? (FLOOR * n) / full : 0));
  const width = columns * COL;
  if (points.length < 2) return { width, points, line: '', tail: '', area: '' };
  const curves = points.slice(1).map((b, i) => {
    const a = points[i], mid = (rows ? a.y + b.y : a.x + b.x) / 2;
    return rows ? ` C${a.x},${mid} ${b.x},${mid} ${b.x},${b.y}` : ` C${mid},${a.y} ${mid},${b.y} ${b.x},${b.y}`;
  });
  /** Through the points `from` to `to`; '' when they are one. */
  const path = (from: number, to: number) => (to > from ? `M${points[from].x},${points[from].y}${curves.slice(from, to).join('')}` : '');
  const last = Math.max(0, over - 1), p = points[0];
  return {
    width,
    points,
    line: path(0, last),
    tail: path(last, points.length - 1),
    area: rows ? `M0,${p.y} H${p.x}${curves.join('')} H0 Z` : `M${p.x},${FLOOR} V${p.y}${curves.join('')} V${FLOOR} Z`,
  };
}
