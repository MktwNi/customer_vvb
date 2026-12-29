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
import { keptOf } from './importJobs';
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
  it('received several times, less than the Forecast, no installment planned: each in its own month, the rest is owed', async () => {
    const [A] = await team();
    const steps = (p: object) => ({ 'CLOSED DEAL': { d: '2026-07-01', n: 'YES' }, ...p });
    await A.importTracker(backup([{ client: ONE, forecast: '100000', actual: '50000', progress: steps({ PAY1: { d: '2026-07-10', n: '30,000' }, PAY2: { d: '2026-08-12', n: '20,000' } }) }]), Y);
    const [d] = of(A, ONE);
    expect([month(A, 7).got, month(A, 8).got, receivables(A.sales, [d], TODAY).receivable]).toEqual([30000, 20000, 50000]);
    expect(lines(A, d)[2]).toEqual(['PAY3', 50000, '', '', null]);
  });
  it('and without any day, when it is told to count: what is left of the Forecast is still owed', async () => {
    const [A] = await team();
    await A.importTracker(csv([['', ONE, '100,000', '50,000', 'YES', '30,000', '20,000']], ['NO.', 'ลูกค้า', 'FORECAST', 'ACTUAL', 'ผล', 'PAY1', 'PAY2']), Y, { undated: 'got' });
    const [d] = of(A, ONE);
    expect([dealMoney(A.sales, d).actual, receivables(A.sales, [d], TODAY).receivable]).toEqual([50000, 50000]);
  });
  it('a later payment that says only what it waits for: the money stays in the month it came in', async () => {
    const [A] = await team();
    const progress = { 'CLOSED DEAL': { d: '2026-07-01', n: 'YES' }, PAY1: { d: '2026-07-10', n: '40,000' }, PAY2: { d: '2026-08-10', n: 'รอใบกำกับ' } };
    await A.importTracker(backup([{ client: ONE, forecast: '100000', actual: '40000', progress }]), Y);
    const [d] = of(A, ONE);
    expect([month(A, 7).got, month(A, 8).got, receivables(A.sales, [d], TODAY).receivable]).toEqual([40000, 0, 60000]);
    expect(logs(A, d).join()).toContain('PAY2 เดิม "[2026-08-10] รอใบกำกับ"');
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
  const paid = { paymentSchedule: { PAY1: { plannedAmount: '50000', dueDate: '2026-08-31', actualAmount: '50000', paidDate: '2026-08-28' }, PAY2: { plannedAmount: '50000', dueDate: '2026-11-30' } } };
  it('and what its file says came in, where the job says the same', async () => {
    const [A] = await team();
    await A.importTracker(backup([without({ actual: '50000' })]), Y, { undated: 'got' });
    expect(await A.importTracker(backup([planned({ actual: '50000', ...paid })]), Y, { fill: true })).toMatchObject({ filled: 1 });
    const [d] = of(A, ONE);
    expect([dealMoney(A.sales, d).actual, stepOf(A.sales, d.id, 'PAY1')]).toEqual([50000, { d: '2026-08-28', n: 'รับชำระแล้ว 50,000 บาท' }]);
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
  it('its money is compared to the satang, and nothing received is an amount too', async () => {
    const [A] = await team();
    await A.importTracker(backup([without(), without({ client: TWO }), without({ client: THREE, actual: '50000' })]), Y, { undated: 'got' });
    const short = { paymentSchedule: { PAY1: { ...paid.paymentSchedule.PAY1, actualAmount: '49999.99' }, PAY2: paid.paymentSchedule.PAY2 } };
    const v = await view(A, backup([planned(paid), planned({ client: TWO, forecast: '100000.01' }), planned({ client: THREE, ...short })]), { fill: true });
    expect([v.fill, v.look.map((x) => x.text.join())]).toEqual([{ jobs: 0, lines: 0 }, [
      'มีงานนี้อยู่แล้ว ไม่ได้เติมงวด เพราะในระบบรับแล้ว 0 ไม่ตรงกับไฟล์ 50,000',
      'มีงานนี้อยู่แล้ว ไม่ได้เติมงวด เพราะ FORECAST ในระบบ 100,000 ไม่ตรงกับไฟล์ 100,000.01',
      'มีงานนี้อยู่แล้ว ไม่ได้เติมงวด เพราะในระบบรับแล้ว 50,000 ไม่ตรงกับไฟล์ 49,999.99',
    ]]);
  });
  it('what to look at in a row that fills one is said before, and its own words go to that job\'s history, once', async () => {
    const [A] = await team();
    const text = 'ACTUAL 40,000 ไม่มีวันที่รับ จึงยังไม่นับเป็นเงินที่รับแล้ว เก็บตัวเลขเดิมไว้ในประวัติของงาน', kept = (c: string) => logs(A, of(A, c)[0]).filter((l) => l.includes('Actual เดิม "40,000"')).length;
    await A.importTracker(backup([without(), without({ client: TWO, actual: '40,000' })]), Y, { undated: 'wait' });
    expect([kept(ONE), kept(TWO)]).toEqual([0, 1]);
    const f = () => backup([planned({ actual: '40,000' }), planned({ client: TWO, actual: '40,000' })]);
    expect((await view(A, f(), { fill: true })).look.map((x) => [x.client, x.text])).toEqual([[ONE, [text]], [TWO, [text]]]);
    expect((await view(A, f())).look).toEqual([]);
    expect(await A.importTracker(f(), Y, { fill: true })).toMatchObject({ filled: 2 });
    expect([kept(ONE), kept(TWO)]).toEqual([1, 1]);
  });
  it('a job the team deleted since is not one that is here: told apart before, after, and in the history', async () => {
    const [A] = await team();
    await A.importTracker(backup([without(), without({ client: TWO }), without({ client: THREE })]), Y);
    A.deleteDeal(of(A, TWO)[0].id);
    const f = () => backup([planned(), planned({ client: TWO }), planned({ client: THREE, forecast: '90000' })]);
    expect(await view(A, f(), { fill: true })).toMatchObject({ add: 0, here: 2, gone: 1, fill: { jobs: 1, lines: 2 } });
    expect(await A.importTracker(f(), Y, { fill: true })).toMatchObject({ deals: 0, skipped: 3, gone: 1, filled: 1 });
    const L = Object.values(A.sales.log).filter((l) => l.action === 'นำเข้างานจากไฟล์').map((l) => l.detail).pop()!;
    expect(L.replace(/ · /g, ' | ')).toBe('ปี 2569 | เพิ่ม 0 ราย | ข้าม 1 รายที่มีอยู่แล้ว | ข้าม 1 รายที่ทีมเคยลบ | เติมงวดให้รายที่มีอยู่แล้ว 1 ราย');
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
  it('a หมวด taken off the list since stays off: the same file again, or a newer one, adds only those of its new rows', async () => {
    const [A, B] = await team();
    const was = [...A.sales.cfg.sections], under = (client: string, sec: string) => [...row(client, '100,000', '', ''), sec];
    const file = (...more: string[][]) => csv([under(ONE, 'รายชื่อเก่า'), under(TWO, 'รายชื่อเก่า'), ...more], [...HEAD, 'หมวด']);
    await A.importTracker(file(), Y);
    expect(A.sales.cfg.sections).toEqual([...was, 'รายชื่อเก่า']);
    [ONE, TWO].forEach((c) => A.moveDeal(of(A, c)[0].id, 'อื่นๆ', null));
    A.setSalesList('sections', was);
    expect(await A.importTracker(file(), Y)).toMatchObject({ deals: 0, skipped: 2 });
    await settle(A, B);
    for (const e of [A, B]) expect(e.sales.cfg.sections).toEqual(was);
    expect(await A.importTracker(file(under(THREE, 'งานสัมมนา')), Y)).toMatchObject({ deals: 1, skipped: 2 });
    await settle(A, B);
    for (const e of [A, B]) expect(e.sales.cfg.sections).toEqual([...was, 'งานสัมมนา']);
    // (nor does it come back once its jobs are deleted)
    [ONE, TWO].forEach((c) => A.deleteDeal(of(A, c)[0].id));
    expect(await A.importTracker(file(), Y)).toMatchObject({ deals: 0, skipped: 2 });
    expect(A.sales.cfg.sections).toEqual([...was, 'งานสัมมนา']);
  });
  it('the old tracker\'s own lists come in whole with its first rows; after that only what a new row uses', async () => {
    const [A] = await team();
    const keys = ['sections', 'sources', 'services', 'stages'] as const, was = keys.map((k) => [...A.sales.cfg[k]]);
    const added = () => keys.map((k, i) => A.sales.cfg[k].filter((x) => !was[i].includes(x)));
    const one = { type: 'client', client: ONE, service: ['CFO'] };
    const file = (...rows: object[]) =>
      Object.assign(new Blob([JSON.stringify({ sources: ['สื่อหนึ่ง', 'สื่อสอง'], services: ['บริการหนึ่ง', 'บริการสอง'], progress: ['DEMO', 'VISIT'], rows: [{ type: 'section', name: 'รายชื่อเก่า' }, one, { type: 'section', name: 'งานสัมมนา' }, ...rows] })]), { name: 'backup.json' }) as File;
    await A.importTracker(file(), Y);
    expect(added()).toEqual([['รายชื่อเก่า', 'งานสัมมนา'], ['สื่อหนึ่ง', 'สื่อสอง'], ['บริการหนึ่ง', 'บริการสอง'], ['DEMO', 'VISIT']]);
    A.moveDeal(of(A, ONE)[0].id, 'อื่นๆ', null);
    keys.forEach((k, i) => A.setSalesList(k, was[i]));
    expect(await A.importTracker(file(), Y)).toMatchObject({ deals: 0, skipped: 1 });
    expect(added()).toEqual([[], [], [], []]);
    const r = await A.importTracker(file({ type: 'client', client: TWO, source: ['สื่อสอง'], service: ['บริการสอง'], progress: { VISIT: { d: '2026-09-01', n: 'ไปพบแล้ว' } } }), Y);
    expect([r.deals, r.skipped, added()]).toEqual([1, 1, [['งานสัมมนา'], ['สื่อสอง'], ['บริการสอง'], ['VISIT']]]);
    // and taking that import back takes them off again
    A.undoImport(r.batch);
    expect(added()).toEqual([[], [], [], []]);
  });
  it('a หมวด, SOURCE or stage typed with blanks round it, or too long, is one name: the lists and the job hold it, and an undo takes it out', async () => {
    const [A] = await team();
    const was = structuredClone(A.sales.cfg), long = 'ส'.repeat(210);
    const file = Object.assign(new Blob([JSON.stringify({ sources: [long], rows: [{ type: 'section', name: ' งานสัมมนา ' }, { type: 'client', client: ONE, service: ['CFO'], progress: { ' PAY3 ': { d: '2026-09-01', n: '' }, ' VISIT ': { d: '2026-09-02', n: '' } } }] })]), { name: 'backup.json' }) as File;
    const r = await A.importTracker(file, Y), d = of(A, ONE)[0];
    expect(A.sales.cfg).toEqual({ ...was, sections: [...was.sections, 'งานสัมมนา'], sources: [...was.sources, long.slice(0, 200)], stages: [...was.stages, 'VISIT'] });
    expect([d.section, A.sales.steps[`${d.id}/PAY3`]?.d, A.sales.steps[`${d.id}/VISIT`]?.d]).toEqual(['งานสัมมนา', '2026-09-01', '2026-09-02']);
    A.undoImport(r.batch);
    expect(A.sales.cfg).toEqual(was);
  });
});

describe('undo, two people, rights', () => {
  const F = () => csv([row(ONE, '100,000', '', 'YES', ['50,000', '2026-10-31'], ['50,000', '2026-08-31', '', '2026-08-28'])]);
  it('undoing an import takes its installments along; the same file can come in again', async () => {
    const [A, B] = await team();
    const r = await A.importTracker(F(), Y);
    await settle(A, B);
    expect(A.undoImport(r.batch)).toEqual({ deals: 1, filled: 0, kept: 0 });
    await settle(A, B);
    for (const e of [A, B]) expect([of(e, ONE).length, Object.keys(e.sales.pays).length]).toEqual([0, 0]);
    expect(await A.importTracker(F(), Y)).toMatchObject({ deals: 1, plans: 1 });
    await settle(A, B);
    expect(lines(B, of(B, ONE)[0]).length).toBe(2);
  });
  /** A job of 100,000 with 60,000 received, its installments in the file or not; `n`: what its PAY1 says. */
  const job = (client: string, plan: boolean, n = '') => ({
    client, forecast: '100000', actual: '60000', progress: { PAY1: { d: n ? '' : '2026-08-28', n } },
    ...(plan ? { paymentSchedule: { PAY1: { plannedAmount: '60000', dueDate: '2026-08-31', actualAmount: '60000', paidDate: '2026-08-28' }, PAY2: { plannedAmount: '40000', dueDate: '2026-10-31' } } } : {}),
  });
  it('and takes back the installments it filled in, but not one changed since: it says how many of each', async () => {
    const [A, B] = await team();
    await A.importTracker(backup([job(ONE, false), job(TWO, false)]), Y);
    const r = await A.importTracker(backup([job(ONE, true), job(TWO, true)]), Y, { fill: true });
    expect(r).toMatchObject({ deals: 0, filled: 2 });
    const [one] = of(A, ONE), [two] = of(A, TWO);
    expect(stepOf(A.sales, one.id, 'PAY1').n).toBe('รับชำระแล้ว 60,000 บาท');
    A.updatePayLine(two.id, 'PAY2', { due: '2026-12-31' });
    expect(A.undoImport(r.batch)).toEqual({ deals: 0, filled: 1, kept: 1 });
    await settle(A, B);
    for (const e of [A, B]) {
      expect([lines(e, one), stepOf(e.sales, one.id, 'PAY1'), dealMoney(e.sales, one).actual]).toEqual([[], { d: '2026-08-28', n: '' }, 60000]);
      expect(lines(e, two).map((l) => l[0])).toEqual(['PAY1', 'PAY2']);
      expect(of(e, ONE).length + of(e, TWO).length).toBe(2);
    }
  });
  it('a step it dated is as it was: words that had no day get none', async () => {
    const [A, B] = await team();
    await A.importTracker(backup([job(ONE, false, 'โอนแล้ว')]), Y, { undated: 'got' });
    const [d] = of(A, ONE);
    expect(stepOf(A.sales, d.id, 'PAY1')).toEqual({ d: '', n: 'โอนแล้ว' });
    const r = await A.importTracker(backup([job(ONE, true, 'โอนแล้ว')]), Y, { fill: true });
    expect([r.filled, stepOf(A.sales, d.id, 'PAY1')]).toEqual([1, { d: '2026-08-28', n: 'โอนแล้ว' }]);
    A.undoImport(r.batch);
    await settle(A, B);
    for (const e of [A, B]) expect(stepOf(e.sales, d.id, 'PAY1')).toEqual({ d: '', n: 'โอนแล้ว' });
  });
  it('whether a plan was changed since is told by its values: not by their order, and by any that differs', async () => {
    const [A] = await team();
    await A.importTracker(backup([job(ONE, false), job(TWO, false)]), Y);
    const r = await A.importTracker(backup([job(ONE, true), job(TWO, true)]), Y, { fill: true });
    const [one] = of(A, ONE), [two] = of(A, TWO), P = A.sales.pays, at = `${one.id}/PAY1`;
    P[at] = Object.fromEntries(Object.entries(P[at]).reverse()) as never;
    P[`${two.id}/PAY1`].amt = 50000;
    expect(A.undoImport(r.batch)).toEqual({ deals: 0, filled: 1, kept: 1 });
    expect([lines(A, one).length, lines(A, two).length]).toEqual([0, 2]);
  });
  it('filling in and taking back write the installments and their steps: an account needs the right to both', async () => {
    const [A] = await team();
    await A.importTracker(backup([job(ONE, false)]), Y);
    const pay = { 'view.sales': 'all', 'view.money': 'all', 'set.data': 'all', 'edit.pay': 'all' } as const, both = { ...pay, 'edit.deal': 'all' } as const;
    may(A, pay);
    expect((await view(A, backup([job(ONE, true)]), { fill: true })).fill).toEqual({ jobs: 0, lines: 0 });
    expect(await A.importTracker(backup([job(ONE, true)]), Y, { fill: true })).toMatchObject({ filled: 0 });
    may(A, both);
    const r = await A.importTracker(backup([job(ONE, true)]), Y, { fill: true });
    expect(r.filled).toBe(1);
    may(A, pay);
    expect(A.undoImport(r.batch)).toEqual({ deals: 0, filled: 0, kept: 1 });
    expect([lines(A, of(A, ONE)[0]).length, stepOf(A.sales, of(A, ONE)[0].id, 'PAY1').n]).toEqual([2, 'รับชำระแล้ว 60,000 บาท']);
    may(A, { 'view.sales': 'all', 'edit.deal': 'all', 'edit.pay': 'all' });
    expect(A.undoImport(r.batch)).toBeNull();
  });
  it('the last import can be taken back later, after a look at what it brought: not one undone, gone by hand, or that brought nothing', async () => {
    const [A] = await team();
    expect(A.lastImport()).toBeNull();
    const a = await A.importTracker(backup([job(ONE, false)]), Y), b = await A.importTracker(csv([row(TWO, '30,000', '', 'YES', ['30,000', '2026-12-31'])]), Y);
    expect(A.lastImport()).toEqual(b);
    expect(await A.importTracker(backup([job(ONE, false)]), Y)).toMatchObject({ deals: 0, filled: 0 });
    expect(A.lastImport()).toEqual(b);
    A.undoImport(b.batch);
    expect(A.lastImport()).toEqual(a);
    // one that only gave installments has something to take back as well
    const c = await A.importTracker(backup([job(ONE, true)]), Y, { fill: true });
    expect([c.deals, A.lastImport()]).toEqual([0, c]);
    A.deleteDeal(of(A, ONE)[0].id);
    expect(A.lastImport()).toBeNull();
  });
  it('two people fill the same job from two files: one plan stands, the same for both, and is not half of each', async () => {
    const [A, B] = await team();
    await A.importTracker(backup([job(ONE, false)]), Y);
    await settle(A, B);
    const other = { ...job(ONE, true), paymentSchedule: { PAY1: { plannedAmount: '60000', dueDate: '2026-08-31', actualAmount: '60000', paidDate: '2026-08-28' }, PAY2: { plannedAmount: '40000', dueDate: '2026-12-15' } } };
    const a = await A.importTracker(backup([job(ONE, true)]), Y, { fill: true }), b = await B.importTracker(backup([other]), Y, { fill: true });
    expect([a.filled, b.filled]).toEqual([1, 1]);
    await settle(A, B);
    const [d] = of(A, ONE);
    expect(lines(A, d)).toEqual([['PAY1', 60000, '2026-08-31', '2026-08-28', 60000], ['PAY2', 40000, '2026-10-31', '', null]]);
    expect(lines(B, d)).toEqual(lines(A, d));
    // B's own are not in the plan: taking back B's import leaves A's
    expect(B.undoImport(b.batch)).toEqual({ deals: 0, filled: 0, kept: 1 });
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

describe('who looks after a job a file brings', () => {
  const PEOPLE = ['ลูกค้า', 'FORECAST', 'ผู้ดูแลหลัก', 'ผู้ดูแลรอง'], FOUR = 'บริษัท ตัวอย่างสี่ จำกัด';
  const who = (e: GccEngine, client: string) => of(e, client).map((d) => [d.resp, d.co]);
  it('one ผู้ดูแลหลัก and the ผู้ดูแลรอง of its row, each once, the same for the whole team', async () => {
    const [A, B] = await team();
    await A.importTracker(csv([[ONE, '', 'สมชาย', 'มาลี, สมชาย, วิชัย'], [TWO, '', 'สมชาย, มาลี', 'มาลี, วิชัย'], [THREE, '', '', 'มาลี, วิชัย'], [FOUR, '', 'สมชาย', '']], PEOPLE), Y);
    await settle(A, B);
    // (nobody in the ผู้ดูแลหลัก's cell: the first of the others is the main one, as everywhere in the app)
    for (const e of [A, B]) expect([ONE, TWO, THREE, FOUR].map((c) => who(e, c))).toEqual([[['สมชาย', ['มาลี', 'วิชัย']]], [['สมชาย', ['มาลี', 'วิชัย']]], [['มาลี', ['วิชัย']]], [['สมชาย', undefined]]]);
  });
  it('a job that is here keeps its own people, whatever the file says', async () => {
    const [A] = await team();
    await A.importTracker(csv([[ONE, '1,000', 'สมชาย', 'มาลี'], [TWO, '1,000', 'สมชาย', '']], PEOPLE), Y);
    A.updateDeal(of(A, ONE)[0].id, { resp: 'วิชัย', co: [] });
    const f = () => csv([[ONE, '1,000', 'สมชาย', 'มาลี'], [TWO, '1,000', 'มานะ', 'มาลี']], PEOPLE);
    expect(await view(A, f(), { fill: true })).toMatchObject({ add: 0, here: 2, shared: 0 });
    await A.importTracker(f(), Y, { fill: true });
    expect([who(A, ONE), who(A, TWO)]).toEqual([[['วิชัย', undefined]], [['สมชาย', undefined]]]);
  });
  it('how many jobs come with ผู้ดูแลรอง is said before the import: a cell of several names counts too', async () => {
    const [A] = await team();
    const f = csv([[ONE, '', 'สมชาย', 'มาลี, วิชัย'], [TWO, '', 'สมชาย, มาลี', ''], [THREE, '', '', 'มาลี'], [FOUR, '', 'สมชาย', 'สมชาย']], PEOPLE);
    expect(await view(A, f)).toMatchObject({ add: 4, shared: 2 });
  });
  it('the file the app exports has that column too, and is still no file to import', async () => {
    const [A] = await team();
    await A.importTracker(csv([[ONE, '1,000', 'สมชาย', 'มาลี']], PEOPLE), Y);
    const out = A.salesCsv(Object.values(A.sales.deals));
    expect(out).toContain('ผู้ดูแลรอง');
    await expect(openTrackerFile(Object.assign(new Blob([out]), { name: 'Sales_Tracker_2569.csv' }) as File)).rejects.toThrow('ไฟล์ที่ส่งออกจากระบบนี้');
  });
  it('an account that sets the payment plans of its own jobs sets those of a job it is a ผู้ดูแลรอง of', async () => {
    const [A] = await team(), H = [...PEOPLE, 'งวด 1 ยอดตามแผน'];
    expect(A.coReady).toBe(true);
    may(A, { 'view.sales': 'all', 'view.money': 'all', 'set.data': 'all', 'edit.deal': 'all', 'edit.pay': 'own' });
    const f = () => csv([[ONE, '1,000', 'สมชาย', 'เอ', '1,000'], [TWO, '1,000', 'สมชาย', 'มาลี', '1,000']], H);
    expect(await view(A, f())).toMatchObject({ add: 2, plans: 1, noPay: 1 });
    await A.importTracker(f(), Y);
    expect([ONE, TWO].map((c) => lines(A, of(A, c)[0]).length)).toEqual([1, 0]);
  });
  it('and fills in those of a job that is here by who is on that job, not by whom the file names', async () => {
    const [A] = await team(), H = [...PEOPLE, 'งวด 1 ยอดตามแผน'];
    await A.importTracker(csv([[ONE, '1,000', 'สมชาย', 'เอ'], [TWO, '1,000', 'สมชาย', 'มาลี']], PEOPLE), Y);
    may(A, { 'view.sales': 'all', 'view.money': 'all', 'set.data': 'all', 'edit.deal': 'own', 'edit.pay': 'own' });
    const f = () => csv([[ONE, '1,000', 'สมชาย', '', '1,000'], [TWO, '1,000', 'เอ', '', '1,000']], H);
    expect((await view(A, f(), { fill: true })).fill).toEqual({ jobs: 1, lines: 1 });
    await A.importTracker(f(), Y, { fill: true });
    expect([ONE, TWO].map((c) => [lines(A, of(A, c)[0]).length, who(A, c)])).toEqual([[1, [['สมชาย', ['เอ']]]], [0, [['สมชาย', ['มาลี']]]]]);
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

describe('the words of a row kept in the history (keptOf)', () => {
  const c = (o: object) => keptOf({ forecastText: '', actualText: '', ...o } as TrackerClient);
  it('nothing typed another way: no line; several things: one line', () => {
    expect(c({})).toEqual([]);
    expect(c({ forecastText: '50,000-80,000', old: ['PAY1 เดิม "11,000"'] }).map((l) => l.replace(/ · /g, ' | '))).toEqual(['Forecast เดิม "50,000-80,000" | PAY1 เดิม "11,000" — ตรวจตัวเลขอีกครั้ง']);
  });
  it('a line of the history holds 300 characters: more goes on in further ones, none is lost', () => {
    const long = 'ก'.repeat(700), L = c({ actualText: '9,000 บาท', old: [`PAY2 เดิม "${long}"`, 'PAY3 เดิม "รอ"'] });
    expect(Math.max(...L.map((l) => l.length))).toBeLessThanOrEqual(300);
    const all = L.map((l) => l.replace(' — ตรวจตัวเลขอีกครั้ง', '')).join('');
    expect([all.split('ก').length - 1, all.includes('Actual เดิม "9,000 บาท"'), all.includes('PAY3 เดิม "รอ"')]).toEqual([700, true, true]);
  });
});
