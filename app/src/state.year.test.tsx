/**
 * Another year picked in the Sales Tracker or its Cashflow: what was picked of the old year goes with it. Cashflow's table kept
 * มกราคม 2570 after ปี 2572 was picked over the page (owner, 29 Dec 2569: "เลือกปี 2572 แต่ข้อมูลยังเป็น 2570"). No DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, useApp, type UIState } from './state';
import { GccEngine } from './lib/engine';

/** The provider's state, held here: on the server a change made after the render would be lost. */
const held = vi.hoisted(() => ({ ui: undefined as unknown }));
vi.mock('react', async (importOriginal) => {
  const m = await importOriginal<typeof import('react')>();
  const useState = (init: unknown) => [(held.ui ??= typeof init === 'function' ? init() : init), (next: unknown) => void (held.ui = typeof next === 'function' ? next(held.ui) : next)];
  return { ...m, useState };
});
const ui = () => held.ui as UIState;
let set: ReturnType<typeof useApp>['set'];
beforeEach(() => {
  held.ui = undefined;
  const App = () => ((set = useApp().set), null);
  renderToStaticMarkup(<AppProvider engine={new GccEngine()}><App /></AppProvider>);
  set({ slYear: '2570' });
});

describe('another year', () => {
  it('lets go of the month ค้างรับรายลูกค้า was on, of its tab and of the job open in it', () => {
    set({ slOwedM: '2027-01', slOwedTab: 'late', slOwedJob: 'x' });
    expect([ui().slOwedM, ui().slOwedTab, ui().slOwedJob]).toEqual(['2027-01', 'late', 'x']);
    set({ slYear: '2572' });
    expect([ui().slYear, ui().slOwedM, ui().slOwedTab, ui().slOwedJob]).toEqual(['2572', '', '', '']);
    set({ slYear: '2570' });
    expect([ui().slOwedM, ui().slOwedTab, ui().slOwedJob]).toEqual(['', '', '']);
  });
  it('unless the change picks one itself', () => {
    set({ slYear: '2572', slOwedTab: 'undated', slOwedJob: 'y' });
    expect([ui().slOwedTab, ui().slOwedJob]).toEqual(['undated', 'y']);
    set({ slYear: '2572', deal: 'x' });
    expect([ui().slOwedTab, ui().slOwedJob]).toEqual(['undated', 'y']);
  });
  it('with the month of the chart and of ตรวจรับเงิน, unless the change picks one itself', () => {
    set({ slOwedM: '2027-01', slCashPick: 2, slChkM: 0 });
    set({ slYear: '2572' });
    expect([ui().slOwedM, ui().slCashPick, ui().slChkM]).toEqual(['', null, null]);
    set({ slYear: '2570', slOwedM: '2027-02', slChkM: 1 });
    expect([ui().slOwedM, ui().slCashPick, ui().slChkM]).toEqual(['2027-02', null, 1]);
  });
  it('the same year, or anything else changed, keeps the month', () => {
    set({ slOwedM: '2027-01' });
    set({ slYear: '2570', slCashShow: '' });
    set({ deal: 'x' });
    expect(ui().slOwedM).toBe('2027-01');
  });
});
