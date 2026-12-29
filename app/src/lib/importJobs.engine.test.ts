/**
 * Importing jobs with their installments (engine.importTracker, lib/importJobs.ts), run against the real team script
 * (team-sync/Code.gs in the simulator): what the file's installments become, that ค้างรับ and Cashflow follow by
 * themselves, what is left alone, and that the page's figures before the import are the ones after it. The companies
 * here are made up.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { norm } from './core';
import { GccEngine } from './engine';
import { cashLines, cashYear, dealMoney, dealSteps, importJobId, planLines, planOf, receivables, stepOf, type Deal, type TrackerClient } from './sales';
import { memoryStore } from './storage';
import { openTrackerFile, readTracker } from './trackerFile';
import type { Dataset, RoundRaw } from './types';

vi.setConfig({ testTimeout: 30000 });
const KEY = 'test-key-123';
const URL = 'https://script.google.com/macros/s/p/exec';
const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const read = (f: string) => JSON.parse(readFileSync(DATA + '/' + f, 'utf8'));
const TODAY = '2026-10-06', Y = '2569';

let base: Dataset, R: RoundRaw[], sim: GasSim;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-10-06T05:00:00Z'));
  const g = read('gcc.json'), c = read('gcc-certs.json');
  const rows = g.rows.slice(0, 60);
  const ids = new Set(rows.map((r: unknown[]) => r[0]));
  base = { asOf: g.asOf, dicts: g.dicts, rows, cdicts: c.dicts, certs: c.rows.filter((r: unknown[]) => ids.has(r[0])), source: 'file' };
  R = read('rounds.json');
});
afterAll(() => vi.useRealTimers());

function mk(name: string) {
  const e = new GccEngine();
  e.base = structuredClone(base);
  e.R = R.map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  e.ref = TODAY;
  e.store = memoryStore();
  (e as unknown as { me: () => string }).me = () => name;
  e.rebuild();
  e.loading = false;
  e.transport = async (_u, body) => sim.post(body);
  e.fileTransport = async (_u, body) => sim.post(body);
  return e;
}
async function team() {
  sim = createGasSim({ teamKey: KEY });
  const A = mk('เอ'), B = mk('บี');
  for (const e of [A, B]) expect(await e.teamConnect(URL, KEY)).toBe(true);
  return [A, B] as const;
}
const tick = () => new Promise<void>((r) => setImmediate(r));
async function settle(...es: GccEngine[]) {
  for (let i = 0; i < 3; i++)
    for (const e of es) {
      await e.teamSyncNow();
      await tick();
    }
}
/** What this account may do, as the team's roles would say (null: everything, a team without accounts). */
const may = (e: GccEngine, caps: Record<string, 'all' | 'own'>) => ((e as unknown as { myCaps: () => unknown }).myCaps = () => caps);

const HEAD = ['ลูกค้า', 'บริการ', 'ผู้รับผิดชอบ', 'FORECAST', 'ACTUAL', 'ผล', 'วันที่ทราบผล', ...[1, 2, 3].flatMap((n) => ['ยอดตามแผน', 'ครบกำหนด', 'ยอดที่รับแล้ว', 'วันที่รับ'].map((h) => `งวด ${n} ${h}`))];
/** A row: client, Forecast, Actual, result, then each installment's four cells. */
const row = (client: string, fc: string, ac: string, res: string, ...pays: string[][]) => [client, 'CFO', 'เอ', fc, ac, res, res && '2026-08-20', ...[0, 1, 2].flatMap((i) => [0, 1, 2, 3].map((k) => pays[i]?.[k] || ''))];
const csv = (rows: string[][], head = HEAD) => Object.assign(new Blob(['\ufeff' + [head, ...rows].map((r) => r.map((c) => '"' + c.replace(/"/g, '""') + '"').join(',')).join('\r\n')]), { name: 'งานขาย.csv' }) as File;
/** The old tracker's backup with these client rows. */
const backup = (rows: object[]) => Object.assign(new Blob([JSON.stringify({ rows: rows.map((r) => ({ type: 'client', service: ['CFO'], progress: {}, ...r })) })]), { name: 'backup.json' }) as File;
const ONE = 'บริษัท ตัวอย่างหนึ่ง จำกัด', TWO = 'บริษัท ตัวอย่างสอง จำกัด', THREE = 'บริษัท ตัวอย่างสาม จำกัด';
const of = (e: GccEngine, client: string) => Object.values(e.sales.deals).filter((d) => d.client === client);
const lines = (e: GccEngine, d: Deal) => (planLines(e.sales, d) || []).map(({ stage, line: l }) => [stage, l.amt, l.due, l.rcv, l.got]);
const month = (e: GccEngine, m: number, y = Y) => {
  const { got, late, wait } = cashYear(cashLines(e.sales, Object.values(e.sales.deals), TODAY), y).months[m - 1];
  return { got, late, wait };
};
const logs = (e: GccEngine, d: Deal) => Object.values(e.sales.log).filter((l) => l.deal === d.id).map((l) => `${l.action} ${l.detail}`);
/** What the page shows of a file before it is imported. */
const view = async (e: GccEngine, f: File, opt: { fill?: boolean; undated?: 'wait' | 'got' } = {}) => e.importView(readTracker(await openTrackerFile(f), Y, e.sales.cfg, TODAY, opt.undated).data, opt.fill);

describe('installments of a file: ค้างรับ and Cashflow by themselves', () => {
  it('100,000 in 2 installments with dates: owed 100,000, October 50,000 and November 50,000, for the whole team', async () => {
    const [A, B] = await team();
    const r = await A.importTracker(csv([row(ONE, '100,000', '', 'YES', ['50,000', '31/10/2569'], ['50,000', '30/11/2569'])]), Y);
    expect(r).toMatchObject({ deals: 1, plans: 1, filled: 0, skipped: 0 });
    await settle(A, B);
    for (const e of [A, B]) {
      const [d] = of(e, ONE);
      expect(lines(e, d)).toEqual([['PAY1', 50000, '2026-10-31', '', null], ['PAY2', 50000, '2026-11-30', '', null]]);
      expect(receivables(e.sales, [d], TODAY)).toMatchObject({ receivable: 100000, late: 0 });
      expect([month(e, 10), month(e, 11)]).toEqual([{ got: 0, late: 0, wait: 50000 }, { got: 0, late: 0, wait: 50000 }]);
    }
  });
  it('received ones on their own days, their steps with words; one past its date is late', async () => {
    const [A, B] = await team();
    await A.importTracker(csv([row(ONE, '150,000', '0', 'YES', ['50,000', '2026-08-31', '48,500', '2026-08-28'], ['50,000', '2026-09-30'], ['50,000', '2026-12-31'])]), Y);
    await settle(A, B);
    const [d] = of(B, ONE);
    expect(lines(B, d)).toEqual([['PAY1', 50000, '2026-08-31', '2026-08-28', 48500], ['PAY2', 50000, '2026-09-30', '', null], ['PAY3', 50000, '2026-12-31', '', null]]);
    expect(dealMoney(B.sales, d).actual).toBe(48500);
    expect(stepOf(B.sales, d.id, 'PAY1')).toEqual({ d: '2026-08-28', n: 'รับชำระแล้ว 48,500 บาท' });
    expect(receivables(B.sales, [d], TODAY)).toMatchObject({ receivable: 101500, late: 51500 });
    expect([month(B, 8), month(B, 9), month(B, 12)]).toEqual([{ got: 48500, late: 1500, wait: 0 }, { got: 0, late: 50000, wait: 0 }, { got: 0, late: 0, wait: 50000 }]);
  });
  it('the backup\'s own words stay at the steps; money without a day waits, and its old figures are in the history', async () => {
    const [A] = await team();
    const r = await A.importTracker(
      backup([
        { client: ONE, forecast: '50000', actual: '25000', progress: { 'CLOSED DEAL': { d: '2026-08-20', n: 'YES' }, PAY1: { d: '2026-08-28', n: '25,000 บาท' } }, paymentSchedule: { PAY1: { plannedAmount: '25000', dueDate: '2026-08-31', actualAmount: '25,000 บาท', paidDate: '2026-08-28' }, PAY2: { plannedAmount: '25000', dueDate: '2026-10-31', actualAmount: '', paidDate: '' } } },
        { client: TWO, forecast: '20800', actual: '20800', progress: { 'CLOSED DEAL': { d: '2026-08-20', n: 'YES' }, PAY1: { d: '', n: '20800' } } },
      ]),
      Y,
    );
    expect(r).toMatchObject({ deals: 2, plans: 2 });
    const [a] = of(A, ONE), [b] = of(A, TWO);
    expect([stepOf(A.sales, a.id, 'PAY1').n, dealMoney(A.sales, a).actual]).toEqual(['25,000 บาท', 25000]);
    expect([lines(A, b), dealMoney(A.sales, b).actual, stepOf(A.sales, b.id, 'PAY1').n]).toEqual([[['PAY1', 20800, '', '', null]], null, '']);
    expect(planOf(A.sales, b, TODAY)!.lines[0].line.note).toBe('ในไฟล์ที่นำเข้ามียอดรับ 20,800 แต่ไม่มีวันที่รับ');
    expect(dealSteps(A.sales, b, TODAY).steps.find((s) => s.kind === 'pay')!.state).not.toBe('done');
    expect(logs(A, b).join()).toContain('Actual เดิม "20,800"');
  });
  it('words at a payment planned but not received do not make its step done', async () => {
    const [A] = await team();
    await A.importTracker(
      backup([{ client: ONE, forecast: '50000', actual: '', progress: { 'CLOSED DEAL': { d: '2026-08-20', n: 'YES' }, PAY1: { d: '2026-09-01', n: 'รอใบกำกับ' } }, paymentSchedule: { PAY1: { plannedAmount: '50000', dueDate: '2026-10-31', actualAmount: 'รอใบกำกับ', paidDate: '2026-09-01' } } }]), Y,
    );
    const [d] = of(A, ONE);
    expect([lines(A, d), dealSteps(A.sales, d, TODAY).steps.find((s) => s.kind === 'pay')!.state]).toEqual([[['PAY1', 50000, '2026-10-31', '', null]], 'planned']);
  });
  it('the installments of a job not won yet are a draft: nothing owed until its result is YES', async () => {
    const [A] = await team();
    await A.importTracker(csv([row(ONE, '100,000', '', '', ['50,000', '2026-10-31'], ['50,000', '2026-11-30'])]), Y);
    const [d] = of(A, ONE);
    expect([lines(A, d).length, receivables(A.sales, [d], TODAY).receivable, month(A, 10).wait]).toEqual([2, 0, 0]);
    A.setStep(d.id, 'CLOSED DEAL', { d: TODAY, n: 'YES' });
    expect([receivables(A.sales, [d], TODAY).receivable, month(A, 10).wait]).toEqual([100000, 50000]);
  });
});

describe('what is already here', () => {
  const planned = (o: object = {}) => ({ client: ONE, forecast: '100000', actual: '0', progress: { 'CLOSED DEAL': { d: '2026-08-20', n: 'YES' } }, paymentSchedule: { PAY1: { plannedAmount: '50000', dueDate: '2026-10-31' }, PAY2: { plannedAmount: '50000', dueDate: '2026-11-30' } }, ...o });
  const without = (o: object = {}) => ({ ...planned(o), paymentSchedule: undefined });
  it('the same file again adds nothing, and a plan changed in the app stays as it is', async () => {
    const [A] = await team();
    await A.importTracker(backup([planned()]), Y);
    const [d] = of(A, ONE);
    A.updatePayLine(d.id, 'PAY2', { due: '2026-12-15' });
    expect(await A.importTracker(backup([planned()]), Y, { fill: true })).toMatchObject({ deals: 0, skipped: 1, plans: 0, filled: 0 });
    expect(lines(A, d).map((l) => l[2])).toEqual(['2026-10-31', '2026-12-15']);
  });
  it('a job imported before without installments gets them when asked to, and only then', async () => {
    const [A, B] = await team();
    await A.importTracker(backup([without()]), Y);
    await settle(A, B);
    const [d] = of(B, ONE);
    expect(await B.importTracker(backup([planned()]), Y)).toMatchObject({ deals: 0, skipped: 1, filled: 0 });
    expect(lines(B, d)).toEqual([]);
    expect(await view(B, backup([planned()]), { fill: true })).toMatchObject({ add: 0, here: 1, fill: { jobs: 1, lines: 2 } });
    expect(await B.importTracker(backup([planned()]), Y, { fill: true })).toMatchObject({ deals: 0, skipped: 1, filled: 1 });
    await settle(B, A);
    for (const e of [A, B]) expect([lines(e, d).length, receivables(e.sales, [e.sales.deals[d.id]], TODAY).receivable]).toEqual([2, 100000]);
    expect(logs(B, d).join()).toContain('ตั้งแผนชำระ');
  });
  it('and what its file says came in, as long as the job says the same or nothing', async () => {
    const [A] = await team();
    const paid = { paymentSchedule: { PAY1: { plannedAmount: '50000', dueDate: '2026-08-31', actualAmount: '50000', paidDate: '2026-08-28' }, PAY2: { plannedAmount: '50000', dueDate: '2026-11-30' } } };
    await A.importTracker(backup([without(), without({ client: TWO, actual: '50000' })]), Y, { undated: 'got' });
    expect(await A.importTracker(backup([planned(paid), planned({ client: TWO, actual: '50000', ...paid })]), Y, { fill: true })).toMatchObject({ filled: 2 });
    for (const c of [ONE, TWO]) expect(dealMoney(A.sales, of(A, c)[0]).actual).toBe(50000);
    expect(stepOf(A.sales, of(A, ONE)[0].id, 'PAY1')).toEqual({ d: '2026-08-28', n: 'รับชำระแล้ว 50,000 บาท' });
  });
  it('left alone and named: another amount received, another Forecast, a receipt attached', async () => {
    const [A] = await team();
    await A.importTracker(backup([without({ actual: '40000' }), without({ client: TWO }), without({ client: THREE })]), Y, { undated: 'got' });
    const [two] = of(A, TWO), [three] = of(A, THREE);
    A.updateDeal(two.id, { forecast: 120000 });
    A.sales.docs['r1'] = { ...({} as Deal), id: 'r1', deal: three.id, stage: 'PAY1', kind: 'receipt', target: 'actual', amount: 30000, name: 'r.pdf', docDate: '2026-09-01', at: '2026-09-01T00:00:00Z' } as never;
    const f = () => backup([planned(), planned({ client: TWO }), planned({ client: THREE })]);
    const v = await view(A, f(), { fill: true });
    expect(v.fill).toEqual({ jobs: 0, lines: 0 });
    expect(v.look.map((x) => x.text.join())).toEqual([
      'มีงานนี้อยู่แล้ว ไม่ได้เติมงวด เพราะในระบบรับแล้ว 40,000 ไม่ตรงกับไฟล์ 0',
      'มีงานนี้อยู่แล้ว ไม่ได้เติมงวด เพราะ FORECAST ในระบบ 120,000 ไม่ตรงกับไฟล์ 100,000',
      'มีงานนี้อยู่แล้ว ไม่ได้เติมงวด เพราะมีเอกสารรับเงินแนบอยู่แล้ว',
    ]);
    expect(await A.importTracker(f(), Y, { fill: true })).toMatchObject({ filled: 0 });
    expect(Object.keys(A.sales.pays)).toEqual([]);
  });
  it('a job added by hand is never filled, and a job of a joint quotation neither', async () => {
    const [A] = await team();
    A.addDeal({ client: ONE, year: Y, service: ['CFO'], forecast: 100000 });
    expect(await A.importTracker(backup([planned()]), Y, { fill: true })).toMatchObject({ deals: 0, skipped: 1, filled: 0 });
    expect(Object.keys(A.sales.pays)).toEqual([]);
    await A.importTracker(backup([without({ client: TWO }), without({ client: THREE })]), Y);
    const [two] = of(A, TWO), [three] = of(A, THREE);
    A.sales.jqt = { [two.id]: { title: 'ใบร่วม', at: '2026-09-01T00:00:00Z', by: 'เอ' } };
    A.sales.jqm = { [`${two.id}/${three.id}`]: { at: '2026-09-01T00:00:00Z', by: 'เอ' } as never };
    expect(await A.importTracker(backup([planned({ client: TWO }), planned({ client: THREE })]), Y, { fill: true })).toMatchObject({ filled: 0 });
    expect(Object.keys(A.sales.pays)).toEqual([]);
  });
  it('a name typed with two letters for "ำ", imported as typed before this build, is found, not doubled', async () => {
    const [A] = await team();
    const raw = 'บริษัท ตัวอย่างสี่ จํากัด', old = { client: raw, contactName: '', service: ['CFO'] } as unknown as TrackerClient;
    const put = (A as unknown as { putDeal: (d: Deal) => void }).putDeal.bind(A);
    await A.importTracker(backup([without({ client: TWO })]), Y);
    put({ ...of(A, TWO)[0], id: importJobId(Y, old, 1), client: raw });
    expect(norm(raw)).not.toBe(norm('บริษัท ตัวอย่างสี่ จำกัด'));
    expect(await A.importTracker(backup([without({ client: raw }), without({ client: 'บริษัท ตัวอย่างสี่ จำกัด', forecast: '70000' })]), Y)).toMatchObject({ deals: 1, skipped: 1 });
    expect(Object.values(A.sales.deals).filter((d) => d.forecast === 70000).map((d) => d.client)).toEqual(['บริษัท ตัวอย่างสี่ จำกัด']);
  });
});

describe('undo, two people, rights', () => {
  const F = () => csv([row(ONE, '100,000', '', 'YES', ['50,000', '2026-10-31'], ['50,000', '2026-08-31', '', '2026-08-28'])]);
  it('undoing an import takes its installments along; the same file can come in again', async () => {
    const [A, B] = await team();
    const r = await A.importTracker(F(), Y);
    await settle(A, B);
    expect(A.undoImport(r.batch)).toBe(1);
    await settle(A, B);
    for (const e of [A, B]) expect([of(e, ONE).length, Object.keys(e.sales.pays).length]).toEqual([0, 0]);
    expect(await A.importTracker(F(), Y)).toMatchObject({ deals: 1, plans: 1 });
    await settle(A, B);
    expect(lines(B, of(B, ONE)[0]).length).toBe(2);
  });
  it('and takes back the installments it filled in, but not one changed since', async () => {
    const [A, B] = await team();
    const job = (client: string, plan: boolean) => ({ client, forecast: '100000', actual: '', ...(plan ? { paymentSchedule: { PAY1: { plannedAmount: '60000', dueDate: '2026-08-31', actualAmount: '60000', paidDate: '2026-08-28' }, PAY2: { plannedAmount: '40000', dueDate: '2026-10-31' } } } : {}) });
    await A.importTracker(backup([job(ONE, false), job(TWO, false)]), Y);
    const r = await A.importTracker(backup([job(ONE, true), job(TWO, true)]), Y, { fill: true });
    expect(r).toMatchObject({ deals: 0, filled: 2 });
    const [one] = of(A, ONE), [two] = of(A, TWO);
    A.updatePayLine(two.id, 'PAY2', { due: '2026-12-31' });
    expect(A.undoImport(r.batch)).toBe(0);
    await settle(A, B);
    for (const e of [A, B]) {
      expect([lines(e, one), stepOf(e.sales, one.id, 'PAY1').n]).toEqual([[], '']);
      expect(lines(e, two).map((l) => l[0])).toEqual(['PAY1', 'PAY2']);
      expect(of(e, ONE).length + of(e, TWO).length).toBe(2);
    }
  });
  it('two people import the same file at once: one job, one plan', async () => {
    const [A, B] = await team();
    await A.importTracker(F(), Y);
    await B.importTracker(F(), Y);
    await settle(A, B);
    for (const e of [A, B]) expect([of(e, ONE).length, lines(e, of(e, ONE)[0])]).toEqual([1, [['PAY1', 50000, '2026-10-31', '', null], ['PAY2', 50000, '2026-08-31', '2026-08-28', null]]]);
  });
  it('an account that may not set payment plans brings the jobs in without them, and the page says so first', async () => {
    const [A] = await team();
    may(A, { 'view.sales': 'all', 'view.money': 'all', 'set.data': 'all', 'edit.deal': 'all' });
    expect(await view(A, F())).toMatchObject({ add: 1, plans: 0, lines: 0, noPay: 1 });
    expect(await A.importTracker(F(), Y)).toMatchObject({ deals: 1, plans: 0 });
    expect(Object.keys(A.sales.pays)).toEqual([]);
    may(A, { 'view.sales': 'all', 'view.money': 'all', 'edit.deal': 'all', 'edit.pay': 'all' });
    await expect(A.importTracker(F(), Y)).rejects.toThrow('บัญชีของคุณนำเข้าข้อมูลไม่ได้');
  });
});

describe('what the page shows before the import', () => {
  it('is what the import then does: jobs, installments, received, owed, late, without a date, waiting for a YES', async () => {
    const [A] = await team();
    await A.importTracker(csv([row(THREE, '10,000', '', 'YES')]), Y);
    const rows = () => [
      row(ONE, '100,000', '', 'YES', ['50,000', '2026-10-31'], ['30,000', '2026-08-31', '', '2026-08-28'], ['20,000', '2026-09-30']),
      row(TWO, '80,000', '', '', ['40,000', '2026-10-31'], ['40,000', '2026-12-31']),
      row(THREE, '10,000', '', 'YES'),
      row('บริษัท ตัวอย่างห้า จำกัด', '60,000', '', 'YES'),
      row('บริษัท ตัวอย่างหก จำกัด', '40,000', '15,000', 'YES', ['40,000', '']),
    ];
    const v = await view(A, csv(rows()));
    expect(v).toMatchObject({ add: 4, here: 1, plans: 3, lines: 6, noPay: 0, got: 30000, owed: 50000 + 20000 + 60000 + 40000, late: 20000, undated: 100000, notWon: { jobs: 1, sum: 80000 }, fill: { jobs: 0, lines: 0 } });
    expect(v.look).toEqual([{ no: '', client: 'บริษัท ตัวอย่างหก จำกัด', year: Y, text: ['ACTUAL 15,000 ไม่มีวันที่รับ จึงยังไม่นับเป็นเงินที่รับแล้ว เก็บตัวเลขเดิมไว้ในประวัติของงาน'] }]);
    expect(Object.keys(A.sales.deals).length).toBe(1); // nothing saved by looking
    const r = await A.importTracker(csv(rows()), Y);
    expect(r).toMatchObject({ deals: v.add, skipped: v.here, plans: v.plans });
    const mine = A.importedBy(r.batch), cash = cashLines(A.sales, mine, TODAY), sum = (f: (l: (typeof cash)[number]) => boolean) => cash.filter(f).reduce((a, l) => a + l.amt, 0);
    expect([sum((l) => l.kind === 'got'), sum((l) => l.kind === 'owed'), sum((l) => l.status === 'late'), sum((l) => l.kind === 'owed' && !l.date)]).toEqual([v.got, v.owed, v.late, v.undated]);
  });
});
