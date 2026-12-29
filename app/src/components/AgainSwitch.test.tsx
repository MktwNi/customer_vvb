/**
 * The switch "เตือนต่องานปีหน้า" of the closing dialogs (AgainSwitch.tsx) while the dialog is open: what the team does meanwhile, and
 * what the person has chosen. What each dialog asks it of: CloseJob.test.tsx, JointClose.test.tsx. No DOM.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgainSwitch, useAgain } from './AgainSwitch';
import { Redraw, find } from '../test/redraw';

beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T05:00:00Z'));
});
afterEach(() => void vi.useRealTimers());

const THERE = 'บริษัทนี้มีงานปี 2570 แล้ว';
/** Drawn with `has` of next year, then after each of `then`: a text is what next year has from then on, `press` the switch pressed. */
const press = Symbol('press');
function after(has: string, ...then: (string | typeof press)[]) {
  let now = has;
  const h = renderToStaticMarkup(
    <Redraw C={() => AgainSwitch({ a: useAgain(true, now, '2026-12-29') })} p={null} steps={then.map((x) => (drawn: ReactNode) => (x === press ? find(drawn, (y) => y.type === 'input').props.onChange() : void (now = x)))} />,
  );
  return { on: /<input type="checkbox"[^>]*checked/.test(h), day: /type="date"[^>]*value="([^"]*)"/.exec(h)?.[1], says: h.replace(/<[^>]+>/g, '').includes(THERE) };
}

describe('the reminder a closing dialog asks for, while the dialog is open', () => {
  it('goes off by itself when a teammate has put next year\'s job in, and on again when that job is gone', () => {
    expect(after('')).toEqual({ on: true, day: '2027-12-29', says: false });
    expect(after('', THERE)).toEqual({ on: false, day: undefined, says: true });
    expect(after(THERE, '')).toEqual({ on: true, day: '2027-12-29', says: false });
  });
  it('switched by the person, it stays as they left it, whatever the team does', () => {
    expect(after(THERE, press, '', THERE)).toEqual({ on: true, day: '2027-12-29', says: true });
    expect(after('', press, THERE, '')).toEqual({ on: false, day: undefined, says: false });
    expect(after('', THERE, press)).toEqual({ on: true, day: '2027-12-29', says: true });
  });
});
