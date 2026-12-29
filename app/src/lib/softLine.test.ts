import { describe, expect, it } from 'vitest';
import { softLine, softWave } from './softLine';

/** The points of a path, read as a browser draws it: M, H, V and C with absolute numbers, each curve at 20 steps. */
function trace(d: string) {
  const out: [number, number][] = [];
  let [x, y] = [0, 0];
  for (const [, op, args] of d.matchAll(/([MHVCZ])([^MHVCZ]*)/g)) {
    const n = (args.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (op === 'M') [x, y] = n;
    if (op === 'H') x = n[0];
    if (op === 'V') y = n[0];
    if (op === 'C') {
      const [x0, y0] = [x, y];
      const at = (a: number, b: number, c: number, e: number, t: number) => a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t ** 2 * (1 - t) + e * t ** 3;
      for (let i = 1; i < 20; i++) out.push([at(x0, n[0], n[2], n[4], i / 20), at(y0, n[1], n[3], n[5], i / 20)]);
      [x, y] = n.slice(4);
    }
    if (op !== 'Z') out.push([x, y]);
  }
  return out;
}

describe('one soft line through the counts of a chart', () => {
  it('a point stands in the middle of its column, as high as its share of the largest', () => {
    expect(softLine([50, 200, 0, 100]).points).toEqual([{ x: 50, y: 75 }, { x: 150, y: 0 }, { x: 250, y: 100 }, { x: 350, y: 50 }]);
  });

  it('the line runs through every stretch that is over, and the tail from there to the one that is not', () => {
    const s = softLine([50, 200, 0, 100]);
    const line = trace(s.line), tail = trace(s.tail);
    expect(line[0]).toEqual([50, 75]);
    expect(line).toContainEqual([150, 0]);
    expect(line.at(-1)).toEqual([250, 100]);
    expect(tail[0]).toEqual([250, 100]);
    expect(tail.at(-1)).toEqual([350, 50]);
  });

  it('never rises above nor falls under the two figures it joins, and never turns back', () => {
    const counts = [12, 240, 3, 3, 180, 0, 95];
    const s = softLine(counts);
    const all = [...trace(s.line), ...trace(s.tail)];
    for (const [x, y] of all) {
      const i = Math.min(Math.max(Math.floor((x - 50) / 100), 0), counts.length - 2);
      const [a, b] = [s.points[i].y, s.points[i + 1].y];
      expect(y).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-6);
      expect(y).toBeLessThanOrEqual(Math.max(a, b) + 1e-6);
    }
    expect(all.every(([x], i) => i === 0 || x >= all[i - 1][0])).toBe(true);
  });

  it('what lies under it is closed on the floor, from the first count to the last', () => {
    const area = trace(softLine([50, 200, 0, 100]).area);
    expect(area[0]).toEqual([50, 100]);
    expect(area.at(-1)).toEqual([350, 100]);
  });

  it('the columns still to come keep their width and have no point', () => {
    const s = softLine([3, 5], 7);
    expect(s.width).toBe(700);
    expect(s.points).toHaveLength(2);
  });

  it('one stretch that is over has no line of its own yet, only the tail', () => {
    const s = softLine([20, 5]);
    expect(s.line).toBe('');
    expect(trace(s.tail).at(0)).toEqual([50, 0]);
    expect(trace(s.tail).at(-1)).toEqual([150, 75]);
  });

  it('a first stretch that is not over is a point alone; a period with nothing lies on the floor', () => {
    expect(softLine([7], 7)).toEqual({ width: 700, points: [{ x: 50, y: 0 }], line: '', tail: '', area: '' });
    const none = softLine([0, 0, 0]);
    expect(none.points.map((p) => p.y)).toEqual([100, 100, 100]);
    expect(none.line + none.tail + none.area).not.toMatch(/NaN|Infinity/);
  });
});

describe('one soft wave through the money of a year', () => {
  it('runs through the sum of every month, level from both edges to the first and the last', () => {
    const w = softWave([50, 200, 0, 100]);
    expect(w.width).toBe(400);
    expect(w.points).toEqual([{ x: 50, y: 75 }, { x: 150, y: 0 }, { x: 250, y: 100 }, { x: 350, y: 50 }]);
    const line = trace(w.line);
    expect([line[0], line[1]]).toEqual([[0, 75], [50, 75]]);
    for (const p of w.points) expect(line).toContainEqual([p.x, p.y]);
    expect(line.at(-1)).toEqual([400, 50]);
  });

  it('is the line of the contacts between two sums, and closed on the floor under it', () => {
    const sums = [12, 240, 3, 3, 180, 0, 95], w = softWave(sums), s = softLine(sums);
    // the same curves, the stretch that is not over among them
    expect(trace(w.line).slice(2, -1)).toEqual([...trace(s.line), ...trace(s.tail).slice(1)].slice(1));
    const area = trace(w.area);
    expect([area[0], area.at(-2), area.at(-1)]).toEqual([[0, 95], [700, 100], [0, 100]]);
  });

  it('two waves over each other stand on one scale: the largest sum of both is given', () => {
    expect(softWave([50, 100], 200).points.map((p) => p.y)).toEqual([75, 50]);
    expect(softWave([0, 0], 200).points.map((p) => p.y)).toEqual([100, 100]);
  });

  it('nothing to draw through is no line, not a page that falls over', () => {
    expect(softWave([])).toEqual({ width: 0, points: [], line: '', area: '' });
  });
  it('a year with nothing lies on the floor', () => {
    expect(softWave([0, 0]).points.map((p) => p.y)).toEqual([100, 100]);
    expect(softWave([0, 0]).line + softWave([0, 0]).area).not.toMatch(/NaN|Infinity/);
  });
});
