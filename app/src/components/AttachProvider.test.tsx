/**
 * What the attach and "รับเงินแล้ว" buttons do for an account that may not (components/AttachProvider useAttach): it is said
 * at once, not after a file was picked and read, or an amount typed. The hook itself, on the real engine; what it shows is
 * caught, as there is no DOM here.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { useAttach } from './AttachProvider';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import type { CapId } from '../lib/caps';
import type { Dataset } from '../lib/types';

const shown = vi.hoisted(() => ({ ui: {} as Partial<UIState> }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, set: (p) => void Object.assign(shown.ui, typeof p === 'function' ? p({ ...c.ui, ...shown.ui }) : p) };
  };
  return { ...m, useApp };
});

const TODAY = '2026-12-29';
const BASE: Dataset = { asOf: '1 ต.ค. 2569', dicts: { TP: [], PR: [], RB: [], IND: [], VR: [] }, rows: [[1, 'บริษัท ทดสอบ จำกัด', '', 0, '', 0, 0, '', '', '', 0, '', '', '', '', 0]], cdicts: { RD: [], VC: [] }, certs: [], source: 'file' } as unknown as Dataset;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(TODAY + 'T05:00:00Z'));
  shown.ui = {};
});
afterEach(() => vi.useRealTimers());

/** A won job whose PAY1 of 100,000 is due 10 Dec, and the actions of its buttons for an account without the rights named. */
function job(...off: CapId[]) {
  const e = new GccEngine();
  e.base = structuredClone(BASE);
  e.R = [];
  e.ref = TODAY;
  e.store = memoryStore();
  (e as unknown as { me: () => string }).me = () => 'หมิว';
  e.rebuild();
  e.loading = false;
  const d = e.addDeal({ client: 'บริษัท ทดสอบ จำกัด', year: '2569', forecast: 150000 })!;
  e.setStep(d.id, 'CLOSED DEAL', { d: '2026-10-03', n: 'YES' });
  e.setPlan(d.id, [{ stage: 'PAY1', amt: 100000, pct: null, due: '2026-12-10', rel: null, how: 'transfer', howT: '', note: '' }]);
  e.can = (c) => !off.includes(c);
  let at!: ReturnType<typeof useAttach>;
  const Get = () => ((at = useAttach()), null);
  renderToStaticMarkup(<AppProvider engine={e}><Get /></AppProvider>);
  return { e, d, at, said: () => shown.ui.slToast?.text ?? '', day: () => e.sales.pays[d.id + '/PAY1'].rcv };
}

describe('an account that may not', () => {
  it('attach: said when the button is pressed or a file is dropped (GPT P5-18)', () => {
    const j = job('docs.up');
    j.at.open(j.d, { at: 'pay', stage: 'PAY1' });
    expect(j.said()).toBe('บัญชีของคุณแนบเอกสารไม่ได้');
    shown.ui = {};
    j.at.drop(j.d, { at: 'quote' }, new File(['%PDF'], 'QT.pdf'));
    expect(j.said()).toBe('บัญชีของคุณแนบเอกสารไม่ได้');
  });
  it('record money: said at once, nothing written and no form opened', () => {
    const j = job('edit.pay');
    expect(j.at.recv(j.d, 'PAY1')).toBe('over');
    expect(j.said()).toBe('บัญชีของคุณบันทึกรับเงินของงานนี้ไม่ได้');
    expect([j.day(), shown.ui.dpPlan, shown.ui.deal]).toEqual(['', undefined, undefined]);
  });
  it('one that may records it as before', () => {
    const j = job();
    expect(j.at.recv(j.d, 'PAY1')).toBe('done');
    expect(j.day()).toBe(TODAY);
    expect(j.said()).toContain('PAY');
  });
});
