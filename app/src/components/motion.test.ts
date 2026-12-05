/**
 * Moving between systems cross-fades where the browser can (View Transitions), and happens at once where it cannot
 * or the OS asks for less motion: the change itself is never lost.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crossFade } from './motion';

const g = globalThis as unknown as { document?: unknown; matchMedia?: unknown };
afterEach(() => {
  delete g.document;
  delete g.matchMedia;
});
const motion = (less: boolean) => (g.matchMedia = (q: string) => ({ matches: less && q.includes('reduce') }));

describe('crossFade', () => {
  it('with View Transitions: the change runs inside one', () => {
    motion(false);
    const start = vi.fn((cb: () => void) => cb());
    g.document = { startViewTransition: start };
    const change = vi.fn();
    crossFade(change);
    expect(start).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(1);
  });
  it('less motion asked for: at once, no transition', () => {
    motion(true);
    const start = vi.fn();
    g.document = { startViewTransition: start };
    const change = vi.fn();
    crossFade(change);
    expect(start).not.toHaveBeenCalled();
    expect(change).toHaveBeenCalledTimes(1);
  });
  it('a browser without them (or no document): at once', () => {
    motion(false);
    g.document = {};
    const change = vi.fn();
    crossFade(change);
    delete g.document;
    crossFade(change);
    expect(change).toHaveBeenCalledTimes(2);
  });
});
