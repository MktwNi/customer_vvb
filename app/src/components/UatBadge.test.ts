import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
/** The z-index of the rule with this very selector. */
const z = (src: string, sel: string) => {
  const at = src.split('\n').find((l) => l.startsWith(sel + '{'));
  return at ? +(/z-index:(\d+)/.exec(at)?.[1] ?? NaN) : NaN;
};

describe('the note of the UAT copy (home.css)', () => {
  it('lies over the page, and under an open list or sheet: its last choice is read whole', () => {
    const home = css('home.css'), pop = css('filters.css');
    const open = Math.min(z(pop, '.pop'), z(pop, '.pop-back'));
    expect(z(home, '.uat-badge')).toBeGreaterThan(open);
    expect(z(home, 'body:has([data-pop]) .uat-badge')).toBeLessThan(open);
  });
});
