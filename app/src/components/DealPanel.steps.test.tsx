/**
 * The editor of a PAY step on the job's page (DealPanel StepsCard) where money came in at that installment: it starts from
 * the day received, as the opened row's does. A step's day is the day its receipt counts on, so one that started from today
 * moved the money to today when all a person did was type a note. As markup, from the real engine.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { StepsCard } from './DealPanel';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import type { CapId } from '../lib/caps';
import type { Dataset } from '../lib/types';

const TODAY = '2026-12-29';
const BASE: Dataset = { asOf: '1 ต.ค. 2569', dicts: { TP: [], PR: [], RB: [], IND: [], VR: [] }, rows: [[1, 'บริษัท ทดสอบ จำกัด', '', 0, '', 0, 0, '', '', '', 0, '', '', '', '', 0]], cdicts: { RD: [], VC: [] }, certs: [], source: 'file' } as unknown as Dataset;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(TODAY + 'T05:00:00Z'));
});
afterAll(() => vi.useRealTimers());

/** A won job whose PAY1 of 100,000 is due 10 Dec: the next step, so its editor stands open. */
function job() {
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
  e.setPlan(d.id, [['PAY1', 100000, '2026-12-10'], ['PAY2', 50000, '2027-01-31']].map(([stage, amt, due]) => ({ stage: stage as string, amt: amt as number, pct: null, due: due as string, rel: null, how: 'transfer' as const, howT: '', note: '' })));
  const receipt = (amount: number, docDate: string) => e.attachDoc(d.id, Object.assign(new Blob(['%PDF'], { type: 'application/pdf' }), { name: 'RC-1.pdf' }), { kind: 'receipt', amount, target: 'actual', basis: 'total', detected: amount, docNo: 'RC-1', docDate, stage: 'PAY1' });
  const draw = () => renderToStaticMarkup(<AppProvider engine={e}><StepsCard d={e.sales.deals[d.id]} attach={() => {}} /></AppProvider>);
  /** what the day of PAY1's editor says */
  const day = () => {
    const html = draw();
    const chip = /<button[^>]*aria-label="วันที่ PAY1[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? '';
    return chip.replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
  };
  /** the ways to record money that the open step has, for an account without the rights named */
  const ways = (...off: CapId[]) => {
    e.can = (c) => !off.includes(c);
    const html = draw(), li = html.slice(html.indexOf('cur-step'), html.indexOf('<b>PAY2</b>'));
    return [...li.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim()).filter((b) => /รับเงิน|ไฟล์/.test(b));
  };
  return { e, d, receipt, day, ways };
}

describe('the ways to record money at the open PAY step', () => {
  const FILE = 'เลือกไฟล์ ถ่ายรูป / เลือกไฟล์';
  it('its receipt, or one tap without a file', () => {
    expect(job().ways()).toEqual(['รับเงินแล้ว (ไม่มีไฟล์)', FILE]);
  });
  it('without แนบเอกสาร: the one tap alone; without แผนและรับเงิน: the receipt alone; without both: neither (GPT P5-18, P6-09)', () => {
    expect(job().ways('docs.up')).toEqual(['รับเงินแล้ว']);
    expect(job().ways('edit.pay')).toEqual([FILE]);
    expect(job().ways('docs.up', 'edit.pay')).toEqual([]);
  });
});

describe('the day a PAY step’s editor starts from', () => {
  it('nothing received yet: today, the day of what is written', () => {
    expect(job().day()).toBe('วันนี้ 29 ธ.ค. 2569');
  });
  it('part of it received with its receipt: the day it came in', async () => {
    const j = job();
    await j.receipt(40000, '2026-12-05');
    expect(j.day()).toBe('5 ธ.ค. 2569');
  });
  it('part of it recorded by hand', () => {
    const j = job();
    j.e.markPaid(j.d.id, 'PAY1', { date: '2026-11-28', amount: 40000, how: 'transfer' });
    expect(j.day()).toBe('28 พ.ย. 2569');
  });
});
