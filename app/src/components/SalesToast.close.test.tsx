/**
 * "ปิดงาน" of a job's own closing dialog (SalesToast.tsx closeNow), pressed after the team has done something with the job
 * meanwhile. What the dialog asks: CloseJob.test.tsx; what closing writes: lib/recontact.engine.test.ts. Made-up customers; no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { useSalesActs } from './SalesToast';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { emptySales, newDeal, type SalesState } from '../lib/sales';

/** What pressing changes in the page's state: there is no DOM here to see it in. */
const at = vi.hoisted(() => ({ set: [] as unknown[] }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  return { ...m, useApp: () => ({ ...m.useApp(), set: (p: unknown) => void at.set.push(p) }) };
});
beforeEach(() => void (at.set = []));

const WHEN = '2026-12-01T05:00:00.000Z';
/** Presses it for job "a" as `put` has left it: how the job stands then, and the page. */
function press(put: (s: SalesState) => void = () => {}, keep = '') {
  const s = emptySales();
  s.acts = {};
  s.deals.a = newDeal({ id: 'a', client: 'บริษัท ตัวอย่าง จำกัด', service: ['CFO'] }, 'ทดสอบ', WHEN);
  put(s);
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  let go: ReturnType<typeof useSalesActs>['closeNow'];
  const Probe = () => ((go = useSalesActs().closeNow), null);
  renderToStaticMarkup(<AppProvider engine={e}><Probe /></AppProvider>);
  go!('a', keep);
  const ui = (at.set as (Partial<UIState> | ((x: UIState) => Partial<UIState>))[]).reduce<Partial<UIState>>((u, p) => ({ ...u, ...(typeof p === 'function' ? p(u as UIState) : p) }), { slOpen: {}, slConfirm: 'a', slToast: null });
  return { job: e.sales.deals.a?.jobStatus, ui, says: ui.slToast?.text };
}

describe('closing a single job', () => {
  it('moves it to the closed ones, and says so', () => {
    expect(press()).toMatchObject({ job: 'closed', says: 'ย้าย ตัวอย่าง | CFO ไปแท็บปิดงานแล้ว', ui: { slConfirm: null } });
  });
  it('put into a joint quotation by a teammate while the question was open: it does not close alone, the dialog that closes all of it takes over', () => {
    const v = press((s) => {
      s.deals.h = newDeal({ id: 'h', client: 'สมาคมตัวอย่าง' }, 'ทดสอบ', WHEN);
      s.jqt = { h: { title: 'CFO สมาคมตัวอย่าง', at: WHEN, by: 'ทดสอบ' } };
      s.jqm = { 'h/a': { share: null, pct: null, at: WHEN, by: 'ทดสอบ' } };
    }, '2027-12-29');
    expect(v).toMatchObject({ job: 'open', ui: { slConfirm: null, slPrompt: null, jqDlg: { k: 'close', hid: 'h' } }, says: 'ยังไม่ได้ปิดงาน | ตัวอย่าง | CFO อยู่ในใบเสนอราคาร่วมแล้ว ซึ่งปิดพร้อมกันทั้งใบ' });
  });
  it('closed or deleted by a teammate meanwhile: said, nothing written', () => {
    expect(press((s) => void (s.deals.a.jobStatus = 'closed')).says).toBe('ตัวอย่าง | CFO ถูกปิดไปแล้ว');
    expect(press((s) => void delete s.deals.a)).toMatchObject({ says: 'งานนี้ถูกลบไปแล้ว', ui: { slConfirm: null } });
  });
});
