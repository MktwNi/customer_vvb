/**
 * Reading a file of the old Sales Tracker, or the form of this one, with its installments (lib/trackerFile.ts): what
 * each kind of file holds, and what an installment becomes: received only with a day, never guessed. The companies and
 * people here are made up.
 */
import { describe, expect, it } from 'vitest';
import { norm } from './core';
import { emptyCfg, isoDate, monthFirstOf, parseAmount, type TrackerClient, type TrackerPay } from './sales';
import { FORM_NAME, formSheets, openTrackerFile, payColumn, readTracker, sheetsWithPays, type TrackerRead } from './trackerFile';
import { xlsxBlob } from './xlsx';

const TODAY = '2026-10-06';
const file = (name: string, body: BlobPart) => Object.assign(new Blob([body]), { name }) as File;
const csv = (rows: string[][], name = 'งานขาย.csv') => file(name, '\ufeff' + rows.map((r) => r.map((c) => '"' + c.replace(/"/g, '""') + '"').join(',')).join('\r\n'));
const json = (rows: unknown[], name = 'สำรองข้อมูล.json', more = {}) => file(name, JSON.stringify({ rows, ...more }));
const read = async (f: File, year = '2569') => readTracker(await openTrackerFile(f), year, emptyCfg(), TODAY);
/** The first year's rows of a file. */
const rowsOf = async (f: File) => (await read(f)).data[0].clients;
/** Money said to be received that nothing dates: how many jobs, how much, and whether it waits. */
const noDay = (r: TrackerRead) => {
  const l = r.data.flatMap((d) => d.clients.map((c) => c.noDay || 0)).filter(Boolean);
  return { jobs: l.length, sum: l.reduce((a, b) => a + b, 0), wait: r.wait };
};
/** An installment as read: planned, due, the day received, the amount received, its note. */
const P = (n: number, amt: number | null, due = '', rcv = '', got: number | null = null, note = ''): TrackerPay => ({ n, amt, due, rcv, got, note });
const FORM = ['ลูกค้า', 'บริการ', 'FORECAST', 'ACTUAL', 'ผล', 'งวด 1 ยอดตามแผน', 'งวด 1 ครบกำหนด', 'งวด 1 ยอดที่รับแล้ว', 'งวด 1 วันที่รับ', 'งวด 2 ยอดตามแผน', 'งวด 2 ครบกำหนด', 'งวด 2 ยอดที่รับแล้ว', 'งวด 2 วันที่รับ'];
/** One row of such a table: its amounts, then what is typed for each installment (planned, due, received, received on). */
const job = async (fc: string, ac: string, ...pays: string[][]): Promise<TrackerClient> =>
  (await rowsOf(csv([FORM, ['บริษัท ตัวอย่างหนึ่ง จำกัด', 'CFO', fc, ac, 'YES', ...[0, 1].flatMap((i) => [0, 1, 2, 3].map((k) => pays[i]?.[k] || ''))]])))[0];

describe('dates as people and Excel write them', () => {
  it('ISO with a Buddhist-era year, two-digit years, Thai and English month names', () => {
    expect(['2569-02-28', '28/2/69', '28/2/26', '28 ก.พ. 2569', '28 กุมภาพันธ์ 69', '28 ก.พ. พ.ศ. 2569', '28 Feb 2026', '28-Feb-26', 'Feb 28, 2026', '๒๘/๒/๒๕๖๙'].map(isoDate)).toEqual(Array(10).fill('2026-02-28'));
  });
  it('a date with a part missing, or one no calendar has, is no date', () => {
    expect(['28 ก.พ.', 'ก.พ. 2569', 'สิ้นเดือน ก.พ. 2569', '30 ก.พ. 2569', '2026-13-45', '31/2/26'].map(isoDate)).toEqual(Array(6).fill(''));
    // nor is one with something stuck to its end; a time, or words after a space, may follow
    expect(['2026-02-100', '2026-02-10ยกเลิก'].map(isoDate)).toEqual(['', '']);
    expect(['2026-02-10T17:00:00.000Z', '2026-02-10 09:30', '2026-02-10, เงินสด'].map(isoDate)).toEqual(Array(3).fill('2026-02-10'));
  });
  it('a พ.ศ. year typed into a date cell of Excel (it holds a day of the year 2570)', () => {
    const cell = (y: number, m: number, d: number) => String((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5);
    expect([cell(2570, 1, 31), cell(2569, 12, 1), cell(2026, 10, 31)].map(isoDate)).toEqual(['2027-01-31', '2026-12-01', '2026-10-31']);
    // Excel knows a 29 February 2568, the calendar of 2025 does not
    expect(isoDate(cell(2568, 2, 29))).toBe('');
  });
  it('which of n/n/yyyy is the month: Thai digits tell it too, a day no calendar has does not', () => {
    expect(monthFirstOf(['๑๐/๑๓/๒๕๖๙', '๑๐/๗/๒๕๖๙'])).toBe(true);
    expect(monthFirstOf(['02/31/26', '10/7/2026'])).toBe(false);
  });
  it('a number too long to be an amount is none', () => expect(parseAmount('9'.repeat(330) + 'k')).toBeUndefined());
});

describe('payColumn: what a column of installments holds, by its header', () => {
  it.each([
    ['PAY1', 1, 'cell'], ['PAY 2', 2, 'cell'], ['pay3', 3, 'cell'],
    ['งวด 1', 1, 'amt'], ['งวดที่ ๒', 2, 'amt'], ['งวด 1 ยอดตามแผน', 1, 'amt'], ['PAY1 ยอดตามแผน', 1, 'amt'], ['งวดที่ 2 ยอดที่ต้องจ่าย', 2, 'amt'], ['ยอดตามแผน งวด 3', 3, 'amt'],
    ['งวด 1 (บาท)', 1, 'amt'], ['งวด 1 จำนวนเงิน', 1, 'amt'], ['งวด 1 จำนวน', 1, 'amt'], ['Installment 2 amount', 2, 'amt'], ['PAY1 amount due', 1, 'amt'],
    ['งวด 1 ครบกำหนด', 1, 'due'], ['PAY1 กำหนดจ่าย', 1, 'due'], ['วันครบกำหนดงวดที่ 1', 1, 'due'], ['กำหนดชำระเงิน งวด 2', 2, 'due'], ['งวด 1 วันที่ต้องจ่าย', 1, 'due'], ['งวด 12 วันที่', 12, 'due'], ['PAY2 due date', 2, 'due'], ['งวด 1 วันที่คาดว่าจะได้รับ', 1, 'due'],
    ['งวด 1 ยอดที่รับแล้ว', 1, 'got'], ['PAY1 ยอดจ่ายจริง', 1, 'got'], ['งวด 1 รับจริง', 1, 'got'], ['PAY1 paid amount', 1, 'got'], ['งวด 1 เงินเข้า', 1, 'got'],
    ['งวด 1 วันที่รับ', 1, 'rcv'], ['PAY1 วันที่จ่าย', 1, 'rcv'], ['งวด 1 วันที่รับเงิน', 1, 'rcv'], ['วันที่โอน งวด 2', 2, 'rcv'], ['PAY2 paid date', 2, 'rcv'], ['งวด 1 วันที่เงินเข้า', 1, 'rcv'], ['งวด 1 วันที่เงินเข้าบัญชี', 1, 'rcv'],
  ] as const)('%s', (h, n, k) => expect(payColumn(h)).toEqual({ n, k }));
  it.each([
    'งวด 1 ยอดที่ยังไม่ได้รับ', 'งวด 1 ยังไม่จ่าย', 'งวด 1 ยอดรอรับ', 'งวด 1 ผู้รับผิดชอบ', 'งวด 1 จำนวนวันเครดิต', 'งวด 1 สัดส่วน (%)', 'งวด 1 ภาษีมูลค่าเพิ่ม', 'งวด 1 ยอดหัก ณ ที่จ่าย', 'งวด 1 บัญชีที่รับเงิน',
    'Payment 1 unpaid amount', 'Installment 1 outstanding amount', 'PAY1 not received', 'PAY1 credit days', 'PAY1 VAT 7%',
    'งวด 1 เลยกำหนด (วัน)', 'งวด 1 วันที่วางบิล', 'งวด 1 วันที่ส่งมอบงาน', 'PAY1 invoice date', 'งวด 1 จำนวนครั้ง',
  ])('%s is none: words like those of money received or due, that say something else', (h) => expect(payColumn(h)).toBeNull());
  it.each(['งวด 1 ยอดรวม VAT 7%', 'งวด 1 ยอดก่อนภาษี', 'งวด 1 (รวม VAT 7%)', 'งวด 1 ยอดไม่รวมภาษีมูลค่าเพิ่ม', 'งวด 1 ยอดหลังหัก ณ ที่จ่าย', 'Installment 1 amount (incl. VAT)'])('%s is an amount, whatever of its tax it says', (h) =>
    expect(payColumn(h)).toEqual({ n: 1, k: 'amt' }));
  it.each(['งวด', 'จำนวนงวด', 'งวด 1 คงเหลือ', 'งวด 1 หมายเหตุ', 'งวด 1 สถานะ', 'งวด 13 ยอดตามแผน', 'งวด 0', 'ยอดตามแผน', 'FORECAST', 'CALL1'])('%s is none', (h) => expect(payColumn(h)).toBeNull());
});

describe('installments of a row', () => {
  it('100,000 in 2 installments with their dates: a plan of two, nothing received, nothing to look at', async () => {
    const c = await job('100,000', '', ['50,000', '31/10/2569'], ['50,000', '30/11/2569']);
    expect(c.pays).toEqual([P(1, 50000, '2026-10-31'), P(2, 50000, '2026-11-30')]);
    expect([c.forecast, c.actual, c.progress['CLOSED DEAL'], c.look]).toEqual([100000, null, { d: '', n: 'YES' }, undefined]);
  });
  it('received: the day and the amount; with no amount, as planned; with no planned amount, what came in was the plan', async () => {
    const c = await job('150,000', '100,000', ['50,000', '2026-08-31', '50,000', '2026-08-28'], ['50,000', '2026-09-30', '', '2026-10-01']);
    expect(c.pays).toEqual([P(1, 50000, '2026-08-31', '2026-08-28', 50000), P(2, 50000, '2026-09-30', '2026-10-01')]);
    expect((await job('100,000', '', ['', '', '40,000', '2026-08-28'], ['60,000', '2026-12-31'])).pays).toEqual([P(1, 40000, '', '2026-08-28', 40000), P(2, 60000, '2026-12-31')]);
  });
  it('an amount said to be received without its day waits (never "received"), and says so on the installment', async () => {
    const c = await job('100,000', '50,000', ['50,000', '2026-08-31', '50,000'], ['50,000', '2026-11-30']);
    expect(c.pays).toEqual([P(1, 50000, '2026-08-31', '', null, 'ในไฟล์ที่นำเข้ามียอดรับ 50,000 แต่ไม่มีวันที่รับ'), P(2, 50000, '2026-11-30')]);
    // nothing dates the money, so the typed Actual is not received either: kept as text, for the job's history
    expect([c.actual, c.actualText]).toEqual([null, '50,000']);
    expect(c.look).toEqual(['งวด 1 มียอดรับ 50,000 แต่ไม่มีวันที่รับ ใส่ไว้เป็นรอรับ', 'ACTUAL 50,000 ไม่มีวันที่รับ จึงยังไม่นับเป็นเงินที่รับแล้ว เก็บตัวเลขเดิมไว้ในประวัติของงาน']);
  });
  it('a day that cannot be read, or has not come yet, is not guessed: the installment waits', async () => {
    const a = await job('100,000', '', ['50,000', 'สิ้นเดือน', '50,000', 'ต้นเดือนก่อน'], ['50,000', '2026-11-30', '50,000', '2026-10-07']);
    expect(a.pays).toEqual([P(1, 50000, '', '', null, 'ในไฟล์ที่นำเข้ามียอดรับ 50,000 วันที่รับเขียนว่า "ต้นเดือนก่อน"'), P(2, 50000, '2026-11-30', '', null, 'ในไฟล์ที่นำเข้ามียอดรับ 50,000 วันที่รับเขียนว่า "2026-10-07"')]);
    expect(a.look).toEqual([
      'งวด 1 อ่านวันครบกำหนดไม่ได้ ("สิ้นเดือน") ใส่งวดไว้โดยยังไม่มีวัน', 'งวด 1 อ่านวันที่รับไม่ได้ ("ต้นเดือนก่อน") ใส่ไว้เป็นรอรับ', 'งวด 2 วันที่รับ 7 ต.ค. 2569 ยังมาไม่ถึง ใส่ไว้เป็นรอรับ',
    ]);
    // a year out of this century is a slip of the keyboard
    expect((await job('50,000', '', ['50,000', '31/10/2659'])).look).toEqual(['งวด 1 อ่านวันครบกำหนดไม่ได้ ("31/10/2659") ใส่งวดไว้โดยยังไม่มีวัน']);
  });
  it('an amount that is not one clear number stays empty and is named; one like that at "received" waits', async () => {
    const c = await job('100,000', '', ['ครึ่งหนึ่ง', '2026-10-31'], ['50,000', '2026-09-30', 'รอใบกำกับ', '2026-09-29']);
    expect(c.pays).toEqual([P(1, null, '2026-10-31'), P(2, 50000, '2026-09-30', '', null, 'ในไฟล์ที่นำเข้ายอดรับเขียนว่า "รอใบกำกับ" วันที่ 2026-09-29')]);
    expect(c.look).toEqual(['งวด 1 อ่านยอดตามแผนไม่ได้ ("ครึ่งหนึ่ง") ใส่งวดไว้โดยยังไม่มียอด', 'งวด 2 อ่านยอดที่รับไม่ได้ ("รอใบกำกับ") ใส่ไว้เป็นรอรับ', 'รวมทุกงวด 50,000 ไม่เท่ากับ FORECAST 100,000 ค้างรับคิดจากงวด']);
    // "50%" is a share, not an amount (Excel saves it as 0.5)
    expect((await job('100,000', '', ['50%', ''], ['0.5', ''])).look).toEqual(['งวด 1 อ่านยอดตามแผนไม่ได้ ("50%")', 'งวด 2 อ่านยอดตามแผนไม่ได้ ("0.5")', 'ไม่มียอดตามแผนที่อ่านได้ จึงยังไม่ตั้งแผนชำระ']);
  });
  it('a due date without an amount beside installments that have one: a line to fill in; due dates alone make no plan', async () => {
    const c = await job('100,000', '', ['50,000', '2026-10-31'], ['', '2026-11-30']);
    expect(c.pays).toEqual([P(1, 50000, '2026-10-31'), P(2, null, '2026-11-30')]);
    expect(c.look).toEqual(['งวด 2 มีวันครบกำหนดแต่ไม่มียอด', 'รวมทุกงวด 50,000 ไม่เท่ากับ FORECAST 100,000 ค้างรับคิดจากงวด']);
    const d = await job('100,000', '', ['', '2026-10-31'], ['', '2026-11-30']);
    expect([d.pays, d.look]).toEqual([undefined, ['งวด 1 มีวันครบกำหนด 31 ต.ค. 2569 แต่ไม่มียอดตามแผน', 'งวด 2 มีวันครบกำหนด 30 พ.ย. 2569 แต่ไม่มียอดตามแผน', 'ไม่มียอดตามแผนที่อ่านได้ จึงยังไม่ตั้งแผนชำระ']]);
  });
  it('part of an installment received, an Actual typed otherwise, installments off the Forecast: said, not changed', async () => {
    const c = await job('100,000', '60,000', ['50,000', '2026-08-31', '48,500', '2026-08-28'], ['45,000', '2026-11-30']);
    expect(c.pays).toEqual([P(1, 50000, '2026-08-31', '2026-08-28', 48500), P(2, 45000, '2026-11-30')]);
    expect(c.look).toEqual(['งวด 1 รับ 48,500 จากแผน 50,000 ยังนับค้างรับ 1,500', 'รวมทุกงวด 95,000 ไม่เท่ากับ FORECAST 100,000 ค้างรับคิดจากงวด', 'ACTUAL 60,000 ไม่เท่ากับยอดรับตามงวด 48,500 ใช้ยอดตามงวด']);
    expect(c.actual).toBe(60000);
    // an Actual of 0, or a baht of rounding, is nothing to look at
    expect((await job('100,000.50', '0', ['50,000', '2026-08-31', '', '2026-08-28'], ['50,000', '2026-11-30'])).look).toBeUndefined();
  });
  it('more received than planned is said', async () => {
    expect((await job('100,000', '', ['50,000', '2026-08-31', '52,000', '2026-08-28'], ['50,000', '2026-11-30'])).look).toEqual(['งวด 1 รับ 52,000 มากกว่าแผน 50,000']);
  });
  it('a due date, or a planned amount nobody can read, beside part of the money: no plan that says the rest is not owed', async () => {
    const NO_PLAN = 'ไม่มียอดตามแผนที่อ่านได้ จึงยังไม่ตั้งแผนชำระ';
    const a = await job('100,000', '', ['', 'สิ้นเดือน', '20,000', '2026-08-28']);
    expect([a.pays, a.actual, a.progress.PAY1]).toEqual([undefined, 20000, { d: '2026-08-28', n: '20,000' }]);
    expect(a.look).toEqual(['งวด 1 อ่านวันครบกำหนดไม่ได้ ("สิ้นเดือน")', NO_PLAN, 'ACTUAL ในไฟล์เป็น 0 หรือว่าง ใช้ยอดรับตามงวดรวม 20,000']);
    const b = await job('100,000', '20,000', ['ครึ่งหนึ่ง', '2026-08-31', '20,000', '2026-08-28']);
    expect([b.pays, b.actual, b.look]).toEqual([undefined, 20000, ['งวด 1 อ่านยอดตามแผนไม่ได้ ("ครึ่งหนึ่ง")', 'งวด 1 มีวันครบกำหนด 31 ส.ค. 2569 แต่ไม่มียอดตามแผน', NO_PLAN]]);
    // all of the Forecast came in: that is the plan
    const c = await job('50,000', '', ['ครึ่งหนึ่ง', '2026-08-31', '50,000', '2026-08-28']);
    expect([c.pays, c.look]).toEqual([[P(1, 50000, '2026-08-31', '2026-08-28', 50000)], ['งวด 1 อ่านยอดตามแผนไม่ได้ ("ครึ่งหนึ่ง") ใช้ยอดที่รับ 50,000']]);
  });
  it('0 and "-" are nothing typed', async () => {
    const c = await job('50,000', '0', ['50,000', '2026-10-31', '0', '-'], ['0', '-', '-', '']);
    expect([c.pays, c.look]).toEqual([[P(1, 50000, '2026-10-31')], undefined]);
  });
  it('a day received with "0" beside it is not "received as planned": it waits', async () => {
    const c = await job('50,000', '', ['50,000', '2026-08-31', '0', '2026-08-28']);
    expect(c.pays).toEqual([P(1, 50000, '2026-08-31', '', null, 'ในไฟล์ที่นำเข้ายอดรับเขียนว่า "0" วันที่ 2026-08-28')]);
    expect(c.look).toEqual(['งวด 1 ยอดที่รับเป็น 0 แต่มีวันที่รับ 28 ส.ค. 2569 ใส่ไว้เป็นรอรับ']);
  });
  it('a plan of three amounts typed as words of money, up to PAY12', async () => {
    const head = ['ลูกค้า', 'FORECAST', 'งวด 1', 'งวด 1 วันที่', 'งวด 2', 'งวด 12'];
    expect((await rowsOf(csv([head, ['บริษัท ตัวอย่างสอง จำกัด', '1.5 ล้าน', '5 แสน', '31 ต.ค. 69', '500k', '500,000 บาท']])))[0].pays).toEqual([P(1, 500000, '2026-10-31'), P(2, 500000), P(12, 500000)]);
  });
});

describe('a file that says only what came in', () => {
  const HEAD = ['POTENTIAL CLIENT', 'FORECAST REVENUE', 'ACTUAL REVENUE', 'PAY1', 'PAY2'];
  const one = async (undated: 'wait' | 'got' | undefined, ...rows: string[][]) =>
    readTracker(await openTrackerFile(csv([HEAD, ...rows.map((r, i) => [`บริษัท ตัวอย่างที่ ${i + 1} จำกัด`, ...r])])), '2569', emptyCfg(), TODAY, undated);
  const got = async (...r: string[]) => (await one('wait', r)).data[0].clients[0];
  const asTyped = async (...r: string[]) => (await one('got', r)).data[0].clients[0];
  const NOT_YET = 'จึงยังไม่นับเป็นเงินที่รับแล้ว เก็บตัวเลขเดิมไว้ในประวัติของงาน';
  it('covers the Forecast: its installments, each on its own day', async () => {
    const c = await got('100,000', '100,000', '[2026-07-10] 40,000', '[2026-09-05] 60,000 บาท');
    expect([c.pays, c.look]).toEqual([[P(1, 40000, '', '2026-07-10', 40000), P(2, 60000, '', '2026-09-05', 60000)], undefined]);
    expect(c.progress).toMatchObject({ PAY1: { d: '2026-07-10', n: '40,000' }, PAY2: { d: '2026-09-05', n: '60,000 บาท' } });
  });
  it('less than the Forecast: no plan (what is still owed would vanish), the Actual as typed, or the receipts when it is 0', async () => {
    const c = await got('100,000', '40,000', '[2026-07-10] 40,000', '');
    expect([c.pays, c.actual, c.look]).toEqual([undefined, 40000, undefined]);
    const z = await got('100,000', '0', '[2026-07-10] 40,000', '');
    expect([z.pays, z.actual, z.look]).toEqual([undefined, 40000, ['ACTUAL ในไฟล์เป็น 0 หรือว่าง ใช้ยอดรับตามงวดรวม 40,000']]);
    // to the satang: one short is still owed
    const s = await got('100,000', '99,999.99', '[2026-07-10] 99,999.99', '');
    expect([s.pays, s.actual]).toEqual([undefined, 99999.99]);
  });
  it('an Actual of more than what its days account for: the rest has no day, so it waits, or counts when the one who imports says so', async () => {
    const c = await got('100,000', '60,000', '[2026-07-10] 40,000', '');
    expect([c.actual, c.actualText, c.look]).toEqual([40000, '60,000', ['ACTUAL 60,000 ไม่เท่ากับยอดรับตามงวด 40,000 ใช้ยอดตามงวด เก็บตัวเลขเดิมไว้ในประวัติของงาน']]);
    const d = await asTyped('100,000', '60,000', '[2026-07-10] 40,000', '');
    expect([d.actual, d.actualText, d.look]).toEqual([60000, '', ['ACTUAL 60,000 ไม่เท่ากับยอดรับตามงวด 40,000 ใช้ ACTUAL ตามไฟล์']]);
    expect(noDay(await one('wait', ['100,000', '60,000', '[2026-07-10] 40,000', '']))).toEqual({ jobs: 1, sum: 20000, wait: true });
    // less than its days say: the smaller of the two, as typed
    expect((await got('100,000', '30,000', '[2026-07-10] 40,000', '')).actual).toBe(30000);
  });
  it('several receipts of a larger Forecast: each in its own month, and what is left an installment more', async () => {
    const c = await got('300,000', '200,000', '[2026-07-10] 100,000', '[2026-08-10] 100,000');
    expect(c.pays).toEqual([P(1, 100000, '', '2026-07-10', 100000), P(2, 100000, '', '2026-08-10', 100000), P(3, 100000, '', '', null, 'ส่วนที่เหลือจาก FORECAST ไฟล์ที่นำเข้าไม่มียอดตามแผนของงวดนี้')]);
    expect(c.look).toEqual(['รับแล้ว 200,000 จาก FORECAST 300,000 ใส่ส่วนที่เหลือ 100,000 เป็นงวด 3 ที่ยังไม่มีวันครบกำหนด']);
    // a tax held back by the payer (3 %) is not owed: no plan, and the app has one day for the whole Actual, the last
    const w = await got('107,000', '104,000', '[2026-07-10] 52,000', '[2026-08-10] 52,000');
    expect([w.pays, w.actual, w.look]).toEqual([undefined, 104000, ['รับเงินคนละวัน 2 ครั้ง แต่ไม่มียอดตามแผน Cashflow จึงนับรวมที่วันล่าสุด 10 ส.ค. 2569']]);
  });
  it('one PAY step holds what came in while some is owed: two done steps would say it is all paid', async () => {
    const c = await got('100,000', '40,000', '[2026-07-10] 40,000', 'รอวางบิล');
    expect([c.pays, c.actual, c.progress.PAY1, c.progress.PAY2]).toEqual([undefined, 40000, { d: '2026-07-10', n: '40,000' }, undefined]);
    expect([c.old, c.look]).toEqual([['PAY2 เดิม "รอวางบิล"'], ['PAY2 ("รอวางบิล") ย้ายไปไว้ในประวัติของงาน เพราะยังค้างรับ 60,000']]);
    const d = await asTyped('100,000', '50,000', '40,000', '10,000');
    expect([d.actual, d.progress.PAY1, d.progress.PAY2, d.old]).toEqual([50000, { d: '', n: '40,000' }, undefined, ['PAY2 เดิม "10,000"']]);
    // nothing owed: every step stays as it was
    expect((await asTyped('50,000', '50,000', '40,000', '10,000')).progress).toMatchObject({ PAY1: { d: '', n: '40,000' }, PAY2: { d: '', n: '10,000' } });
  });
  it('a day that cannot be read, or has not come yet, is no day to count money on, whoever says what', async () => {
    const a = await asTyped('100,000', '', '[2026-02-31] 50,000', '');
    expect([a.pays, a.actual, a.progress.PAY1, a.old, a.look]).toEqual([undefined, null, undefined, ['PAY1 เดิม "[2026-02-31] 50,000"'], ['งวด 1 อ่านวันที่รับไม่ได้ ("2026-02-31") ' + NOT_YET]]);
    const b = await asTyped('100,000', '50,000', '[2026-12-30] 50,000', '');
    expect([b.actual, b.actualText, b.look]).toEqual([null, '50,000', ['งวด 1 วันที่รับ 30 ธ.ค. 2569 ยังมาไม่ถึง ' + NOT_YET]]);
    const c = await asTyped('100,000', '80,000', '[2026-07-10] 50,000', '[2026-12-30] 30,000');
    expect([c.actual, c.actualText, c.look]).toEqual([50000, '80,000', ['งวด 2 วันที่รับ 30 ธ.ค. 2569 ยังมาไม่ถึง ' + NOT_YET]]);
    // money beside it that only lacks its day still counts when told to
    expect((await asTyped('100,000', '80,000', '50,000', '[2026-12-30] 30,000')).actual).toBe(50000);
  });
  it('without a day it is not received yet (the owner\'s rule): one installment that waits, as the Forecast has it', async () => {
    const c = await got('20,800', '20,800', '20800', '');
    expect([c.pays, c.actual, c.actualText]).toEqual([[P(1, 20800, '', '', null, 'ในไฟล์ที่นำเข้ามียอดรับ 20,800 แต่ไม่มีวันที่รับ')], null, '20,800']);
  });
  it('without a day and less than the Forecast, or only an Actual: no plan and nothing received, so all of it is owed; what the file said goes to the job\'s history', async () => {
    const c = await got('11,770', '11,770', '11000', '');
    expect([c.pays, c.actual, c.actualText, c.progress.PAY1, c.old, c.look]).toEqual([undefined, null, '11,770', undefined, ['PAY1 เดิม "11000"'], ['ACTUAL 11,770 ไม่มีวันที่รับ ' + NOT_YET]]);
    const d = await got('100,000', '40,000', '', '');
    expect([d.pays, d.actual, d.actualText, d.old, d.look]).toEqual([undefined, null, '40,000', undefined, ['ACTUAL 40,000 ไม่มีวันที่รับ ' + NOT_YET]]);
    const z = await got('100,000', '', '40,000', '[2027-01-05] 10,000');
    expect([z.pays, z.actual, z.old, z.look]).toEqual([undefined, null, ['PAY1 เดิม "40,000"', 'PAY2 เดิม "[2027-01-05] 10,000"'], ['งวด 1 มียอดรับ 40,000 แต่ไม่มีวันที่รับ ' + NOT_YET, 'งวด 2 วันที่รับ 5 ม.ค. 2570 ยังมาไม่ถึง ' + NOT_YET]]);
  });
  it('or received as the file has it, when the one who imports says so: named, for no month of Cashflow has it', async () => {
    const say = (n: string) => [`ACTUAL ${n} ไม่มีวันที่รับ นับเป็นรับแล้ว แต่ไม่อยู่ในเดือนไหนของ Cashflow`];
    const c = await asTyped('11,770', '11,770', '11000', '');
    expect([c.pays, c.actual, c.progress.PAY1, c.old, c.look]).toEqual([undefined, 11770, { d: '', n: '11000' }, undefined, say('11,770')]);
    const d = await asTyped('20,800', '20,800', '20800', '');
    expect([d.pays, d.actual, d.look]).toEqual([undefined, 20800, say('20,800')]);
    const z = await asTyped('100,000', '', '40,000', '');
    expect([z.pays, z.actual, z.look]).toEqual([undefined, 40000, ['ACTUAL ในไฟล์เป็น 0 หรือว่าง ใช้ยอดรับตามงวดรวม 40,000', ...say('40,000')]]);
  });
  it('nobody says: it waits in a file with a place for the days, used or not, and counts in one without (an Actual is all it has)', async () => {
    const plain = await read(csv([['ลูกค้า', 'FORECAST', 'ACTUAL'], ['บริษัท ตัวอย่างหนึ่ง จำกัด', '100,000', '40,000'], ['บริษัท ตัวอย่างสอง จำกัด', '50,000', '']]));
    expect([noDay(plain), plain.data[0].clients[0].actual]).toEqual([{ jobs: 1, sum: 40000, wait: false }, 40000]);
    const none = await one(undefined, ['100,000', '40,000', '', '']);
    expect([noDay(none), none.data[0].clients[0].actual]).toEqual([{ jobs: 1, sum: 40000, wait: true }, null]);
    const some = await one(undefined, ['100,000', '40,000', '', ''], ['50,000', '50,000', '[2026-07-10] 50,000', ''], ['20,000', '20,000', '20000', '']);
    expect([noDay(some), some.data[0].clients.map((c) => c.actual)]).toEqual([{ jobs: 2, sum: 60000, wait: true }, [null, 50000, null]]);
    // the same rows, turned the other way: the same jobs are asked about
    expect(noDay(await one('got', ['100,000', '40,000', '', ''], ['50,000', '50,000', '[2026-07-10] 50,000', ''], ['20,000', '20,000', '20000', '']))).toEqual({ jobs: 2, sum: 60000, wait: false });
    expect(noDay(await one(undefined, ['50,000', '50,000', '[2026-07-10] 50,000', '']))).toEqual({ jobs: 0, sum: 0, wait: true });
  });
  it('an amount that is a range or words: the number used, and what was typed', async () => {
    const c = await got('50,000-80,000', 'รอสรุป', '', '');
    expect([c.forecast, c.actual, c.look]).toEqual([50000, null, ['FORECAST เขียนว่า "50,000-80,000" ใช้ 50,000 เก็บข้อความเดิมไว้ในประวัติของงาน', 'ACTUAL เขียนว่า "รอสรุป" อ่านเป็นตัวเลขไม่ได้ เว้นว่างไว้ เก็บข้อความเดิมไว้ในประวัติของงาน']]);
  });
  it('words at PAY1, and a 0 there: the words stay its note, the 0 is nothing', async () => {
    const c = await got('100,000', '', '[2026-07-10] รอใบกำกับ', '0');
    expect([c.pays, c.progress.PAY1, c.progress.PAY2, c.look]).toEqual([undefined, { d: '2026-07-10', n: 'รอใบกำกับ' }, undefined, undefined]);
    // the app reads a typed Actual as come in on the day of the last PAY step: said, when the step has only words
    const d = await got('100,000', '100,000', '[2026-07-10] โอนแล้ว', '');
    expect([d.actual, d.look]).toEqual([100000, ['ACTUAL 100,000 นับเป็นรับแล้วในวันที่ของ PAY1 10 ก.ค. 2569 ("โอนแล้ว")']]);
  });
  it('amounts and days in columns of their own, nothing planned: the PAY steps get them, so the money has its day', async () => {
    const c = await job('100,000', '', ['', '', '40,000', '2026-07-10']);
    expect([c.pays, c.actual, c.progress.PAY1]).toEqual([undefined, 40000, { d: '2026-07-10', n: '40,000' }]);
  });
  it('a day received with no amount: the typed Actual came in on it; without an Actual it is named', async () => {
    const c = await job('100,000', '40,000', ['', '', '', '2026-07-10']);
    expect([c.pays, c.actual, c.progress.PAY1, c.look]).toEqual([undefined, 40000, { d: '2026-07-10', n: '' }, ['ACTUAL 40,000 นับเป็นรับแล้วในวันที่ของ PAY1 10 ก.ค. 2569']]);
    const d = await job('100,000', '', ['', '', '', '2026-07-10']);
    expect([d.pays, d.actual, d.progress.PAY1, d.old, d.look]).toEqual([undefined, null, undefined, ['PAY1 เดิม "[2026-07-10]"'], ['งวด 1 มีวันที่รับ 10 ก.ค. 2569 แต่ไม่มียอด']]);
  });
  it('money without a day beside money with one, when told to count it: Cashflow has the last day for both, and it is said', async () => {
    const c = await asTyped('100,000', '80,000', '[2026-07-10] 50,000', '30,000');
    expect([c.pays, c.actual, c.progress.PAY1, c.progress.PAY2]).toEqual([undefined, 80000, { d: '2026-07-10', n: '50,000' }, undefined]);
    expect(c.look).toEqual(['งวด 2 มียอดรับ 30,000 แต่ไม่มีวันที่รับ นับเป็นรับแล้ว Cashflow จึงนับรวมที่วันล่าสุด 10 ก.ค. 2569', 'PAY2 ("30,000") ย้ายไปไว้ในประวัติของงาน เพราะยังค้างรับ 20,000']);
  });
  it('a PAY step with a later day and only words does not take the money to its month', async () => {
    // 3 % held back: nothing is owed, so the steps stay, but the app dates the whole Actual by the last one
    const c = await got('107,000', '104,000', '[2026-07-10] 104,000', '[2026-08-10] ได้ใบหัก ณ ที่จ่ายแล้ว');
    expect([c.actual, c.progress.PAY1, c.progress.PAY2]).toEqual([104000, { d: '2026-07-10', n: '104,000' }, undefined]);
    expect([c.old, c.look]).toEqual([['PAY2 เดิม "[2026-08-10] ได้ใบหัก ณ ที่จ่ายแล้ว"'], ['PAY2 ("ได้ใบหัก ณ ที่จ่ายแล้ว") ย้ายไปไว้ในประวัติของงาน เพราะเงินเข้าวันที่ 10 ก.ค. 2569']]);
  });
  it('an Actual of words beside receipts: the receipts count, and the words are kept', async () => {
    const c = await got('100,000', 'รอสรุป', '[2026-07-10] 40,000', '');
    expect([c.actual, c.actualText, c.look]).toEqual([40000, 'รอสรุป', ['ACTUAL เขียนว่า "รอสรุป" ใช้ยอดรับตามงวดรวม 40,000 เก็บข้อความเดิมไว้ในประวัติของงาน']]);
  });
  it('one of those that waits keeps what was typed too, and one that cannot be read is named', async () => {
    const c = await job('100,000', '', ['', '', '40,000', '']);
    expect([c.pays, c.actual, c.old, c.look]).toEqual([undefined, null, ['PAY1 เดิม "40,000"'], ['งวด 1 มียอดรับ 40,000 แต่ไม่มีวันที่รับ ' + NOT_YET]]);
    const d = await job('100,000', '', ['', '', '40,000', '2026-07-10'], ['', '', 'รอใบกำกับ', '2026-08-10']);
    expect([d.actual, d.old, d.look?.[0]]).toEqual([40000, ['PAY2 เดิม "[2026-08-10] รอใบกำกับ"'], 'งวด 2 อ่านยอดที่รับไม่ได้ ("รอใบกำกับ")']);
  });
});

describe('the old tracker\'s backup (JSON)', () => {
  const blank = { plannedAmount: '', dueDate: '', actualAmount: '', paidDate: '' };
  const client = (o: object) => ({ type: 'client', client: 'บริษัท ตัวอย่างหนึ่ง จำกัด', service: ['CFO'], forecast: '50000', actual: '25000', progress: {}, ...o });
  it('holds each installment: planned, due, received', async () => {
    const f = json([
      { type: 'section', name: 'Retention' },
      client({
        progress: { 'CLOSED DEAL': { d: '2026-01-15', n: 'YES' }, PAY1: { d: '2026-02-10', n: '25,000 บาท' } },
        paymentSchedule: { PAY1: { plannedAmount: '25000', dueDate: '2026-02-28', actualAmount: '25,000 บาท', paidDate: '2026-02-10' }, PAY2: { ...blank, plannedAmount: '25000', dueDate: '2026-10-31' }, PAY3: blank },
      }),
      client({ client: 'บริษัท ตัวอย่างสอง จำกัด', paymentSchedule: { PAY1: blank, PAY2: blank, PAY3: blank } }),
    ], 'sales-tracker-2568.json');
    const t = await openTrackerFile(f);
    expect([t.kind, t.needsYear, t.yearHint]).toEqual(['json', true, '2568']);
    const r = readTracker(t, '2568', emptyCfg(), TODAY), [a, b] = r.data[0].clients;
    expect([r.data[0].year, r.plans, a.section]).toEqual(['2568', true, 'Retention']);
    expect([a.pays, a.look]).toEqual([[P(1, 25000, '2026-02-28', '2026-02-10', 25000), P(2, 25000, '2026-10-31')], undefined]);
    // none typed, and nothing dates its Actual while the row above has its days: not received yet
    expect([b.pays, b.actual, b.actualText, b.look]).toEqual([undefined, null, '25,000', ['ACTUAL 25,000 ไม่มีวันที่รับ จึงยังไม่นับเป็นเงินที่รับแล้ว เก็บตัวเลขเดิมไว้ในประวัติของงาน']]);
  });
  it('one from before installments: what came in, from the notes of PAY1 …', async () => {
    const r = await read(json([client({ forecast: '40000', actual: '40000', progress: { PAY1: { d: '2026-07-10', n: '40,000' }, CALL1: 'โทรแล้ว' } })]));
    expect([r.plans, r.data[0].clients[0].pays]).toEqual([false, [P(1, 40000, '', '2026-07-10', 40000)]]);
  });
  it('a receipt only its schedule knows: the PAY step gets its day, for the money to have one', async () => {
    const paid = { forecast: '100000', actual: '', paymentSchedule: { PAY1: { ...blank, actualAmount: '25000', paidDate: '2026-01-10' } } };
    const [a, b] = await rowsOf(json([client(paid), client({ ...paid, client: 'บริษัท ตัวอย่างสอง จำกัด', progress: { PAY1: { d: '', n: 'โอนเข้าบัญชี' } } })]));
    expect([a.pays, a.actual, a.progress.PAY1]).toEqual([undefined, 25000, { d: '2026-01-10', n: '25,000' }]);
    expect([b.actual, b.progress.PAY1]).toEqual([25000, { d: '2026-01-10', n: 'โอนเข้าบัญชี' }]);
  });
  it('its two places for a receipt fill each other in; where they disagree the schedule counts, and it is said', async () => {
    const say = async (schedule: object, PAY1: object) => {
      const [c] = await rowsOf(json([client({ forecast: '25000', actual: '', progress: { PAY1 }, paymentSchedule: { PAY1: { ...blank, plannedAmount: '25000', ...schedule } } })]));
      return [c.pays, c.look];
    };
    const D = '2026-01-10', on = P(1, 25000, '', D, 25000);
    expect(await say({ actualAmount: '25000' }, { d: D, n: '25,000 บาท' })).toEqual([[on], undefined]);
    expect(await say({ paidDate: D }, { d: '', n: '25,000' })).toEqual([[on], undefined]);
    // words are no amount: received as planned
    expect(await say({ paidDate: D }, { d: D, n: 'โอนแล้ว' })).toEqual([[P(1, 25000, '', D)], undefined]);
    expect(await say({ actualAmount: '25000', paidDate: D }, { d: D, n: '30,000' })).toEqual([[on], ['งวด 1 ในไฟล์มียอดรับสองค่า 25,000 กับ 30,000 ใช้ 25,000']]);
    expect(await say({ actualAmount: '25000', paidDate: D }, { d: '2026-01-12', n: '25,000' })).toEqual([[on], ['งวด 1 ในไฟล์มีวันที่รับสองวัน 10 ม.ค. 2569 กับ 12 ม.ค. 2569 ใช้ 10 ม.ค. 2569']]);
    // another amount's day is not this one's
    expect((await say({ actualAmount: '25000' }, { d: D, n: '30,000' }))[0]).toEqual([P(1, 25000, '', '', null, 'ในไฟล์ที่นำเข้ามียอดรับ 25,000 แต่ไม่มีวันที่รับ')]);
  });
  it('a schedule that is broken is said, not passed over', async () => {
    const BROKEN = 'อ่านงวดเงินของแถวนี้ไม่ได้ ข้อมูลงวดในไฟล์เสีย (paymentSchedule)';
    const rows = await rowsOf(json([client({ paymentSchedule: '{"PAY1":' }), client({ client: 'บริษัท ตัวอย่างสอง จำกัด', paymentSchedule: [1, 2] }), client({ client: 'บริษัท ตัวอย่างสาม จำกัด', actual: '', paymentSchedule: '' })]));
    expect(rows.map((c) => c.look?.includes(BROKEN) || false)).toEqual([true, true, false]);
  });
  it('money without a day counts where no row has a PAY step or a schedule', async () => {
    const plain = await read(json([client({}), client({ client: 'บริษัท ตัวอย่างสอง จำกัด', progress: { CALL1: { d: '2026-01-05', n: 'โทรแล้ว' } } })]));
    expect([plain.wait, plain.data[0].clients[0].actual]).toEqual([false, 25000]);
    expect((await read(json([client({ paymentSchedule: { PAY1: blank } })]))).wait).toBe(true);
  });
  it('the year its name says, not the digits of a date or a number in it', async () => {
    const hint = async (name: string) => (await openTrackerFile(json([client({})], name))).yearHint;
    for (const name of ['tracker_2569.json', 'Sales2569.json', '2569-12-29.json', 'ปี 2569 (แก้).json']) expect(await hint(name)).toBe('2569');
    for (const name of ['backup_20251201.json', 'backup-1725691234567.json', 'backup_2026-12-29.json', 'tracker.json']) expect(await hint(name)).toBe('');
  });
  it('is not some other JSON', async () => {
    await expect(openTrackerFile(file('x.json', '{"foo":1}'))).rejects.toThrow('ไม่ใช่ไฟล์สำรองของ Sales Tracker');
    await expect(openTrackerFile(file('x.json', '{"rows":'))).rejects.toThrow('ไฟล์ JSON นี้อ่านไม่ได้');
    // what nobody thought of is said in the reader's language too
    await expect(openTrackerFile(json([client({ phone: { toString: 42 } })]))).rejects.toThrow('เปิดไฟล์นี้ไม่ได้');
  });
});

describe('the old tracker\'s table, saved as CSV ("Export")', () => {
  const HEAD = [
    'NO.', 'POTENTIAL CLIENT', 'CONTACT', 'RESPONSIBLE', 'REFERRAL', 'วันที่ติดต่อ', 'สถานะงาน', 'Retention', 'EnWaste Expo', 'SET/mai', 'กนอ.', 'Event Organizer', 'Partner', 'Event Exhibition', 'Course Training', 'สสว.', 'Depa', 'TGO', 'VB SAVE+', 'Social',
    'CF', 'CFO', 'CFP', 'LESS', 'T-VER', 'CC', 'Course Training', 'CF-EVENT', 'VVB', 'Program Development', 'GCT', 'FORECAST REVENUE', 'ACTUAL REVENUE', 'CALL1', 'CALL2', 'QUOTATION', 'FOLLOW1', 'FOLLOW2', 'การติดตาม / Follow Status', 'PAY1', 'PAY2', 'PAY3',
  ];
  /** A row by header (the second "Course Training" as "Course Training 2"). */
  const row = (o: Record<string, string>) => HEAD.map((h, i) => o[h === 'Course Training' && i > 20 ? 'Course Training 2' : h] || '');
  const SECT = (s: string) => [`=== ${s} ===`];
  it('every column by its name: the section rows, the ticks of the two groups, the dated stages', async () => {
    const f = csv([
      HEAD, SECT('Retention'),
      row({
        'NO.': '1', 'POTENTIAL CLIENT': ' บริษัท  ตัวอย่างหนึ่ง จํากัด ', CONTACT: 'คุณสมชาย ใจดี / 02-000-0000 / somchai@example.com', RESPONSIBLE: 'เอ', REFERRAL: 'คุณบี', วันที่ติดต่อ: '2026-01-05', สถานะงาน: 'ปิดงาน 2026-03-01',
        Retention: '✓', 'Course Training': '✓', CFO: '✓', 'Course Training 2': '✓', 'FORECAST REVENUE': '100,000', 'ACTUAL REVENUE': '100000', CALL1: '[2026-01-05] โทรแล้ว', QUOTATION: 'ส่งแล้ว', 'การติดตาม / Follow Status': '[2026-01-20] YES', PAY1: '[2026-02-10] 100,000', PAY2: '0',
      }),
      SECT('TGO'), row({ 'NO.': '2', 'POTENTIAL CLIENT': 'บริษัท ตัวอย่างสอง จำกัด', สถานะงาน: 'เปิด', TGO: '✓' }),
    ], 'ตารางติดตามสถานะการขาย_2569.csv');
    const t = await openTrackerFile(f);
    expect([t.kind, t.needsYear, t.yearHint]).toEqual(['table', true, '2569']);
    const r = readTracker(t, '2569', emptyCfg(), TODAY), [a, b] = r.data[0].clients;
    expect([r.plans, r.unread, r.notes]).toEqual([false, [], []]);
    expect(a).toMatchObject({
      no: '1', section: 'Retention', client: 'บริษัท ตัวอย่างหนึ่ง จำกัด', contactName: 'คุณสมชาย ใจดี', phone: '02-000-0000', email: 'somchai@example.com', resp: 'เอ', referral: 'คุณบี', contactDate: '2026-01-05', jobStatus: 'closed', closedDate: '2026-03-01',
      forecast: 100000, actual: 100000, source: ['Retention', 'Course Training'], service: ['CFO', 'Course Training'], pays: [P(1, 100000, '', '2026-02-10', 100000)],
      progress: { CALL1: { d: '2026-01-05', n: 'โทรแล้ว' }, QUOTATION: { d: '', n: 'ส่งแล้ว' }, 'CLOSED DEAL': { d: '2026-01-20', n: 'YES' }, PAY1: { d: '2026-02-10', n: '100,000' } },
    });
    expect(Object.keys(a.progress)).not.toContain('PAY2');
    // the key of the name as it was typed, when it is another one: a row imported under it before is still found
    expect([a.was, b.was]).toEqual([norm(' บริษัท  ตัวอย่างหนึ่ง จํากัด '), undefined]);
    expect(b).toMatchObject({ no: '2', section: 'TGO', client: 'บริษัท ตัวอย่างสอง จำกัด', jobStatus: 'open', source: ['TGO'], service: [], forecast: null });
  });
  it('the one cell of name, phone and e-mail, as people filled it', async () => {
    const say = async (s: string) => {
      const [c] = await rowsOf(csv([HEAD, row({ 'POTENTIAL CLIENT': 'บริษัท ตัวอย่างหนึ่ง จำกัด', CONTACT: s })]));
      return [c.contactName, c.phone, c.email];
    };
    expect(await say('คุณเอ')).toEqual(['คุณเอ', '', '']);
    expect(await say('คุณเอ / 081-000-0000, 02-000-0000 ต่อ 12')).toEqual(['คุณเอ', '081-000-0000, 02-000-0000 ต่อ 12', '']);
    expect(await say('คุณเอ / 081-000-0000a@example.com')).toEqual(['คุณเอ', '081-000-0000', 'a@example.com']);
    expect(await say('คุณเอ / a@example.com / a@example.com')).toEqual(['คุณเอ', '', 'a@example.com']);
    expect(await say('คุณเอ / คุณบี 0810000000')).toEqual(['คุณเอ, คุณบี', '0810000000', '']);
    expect(await say('คุณเอ a@example.com 0810000000')).toEqual(['คุณเอ', '0810000000', 'a@example.com']);
    expect(await say('คุณเอa@example.com(ผู้จัดการ)')).toEqual(['คุณเอ(ผู้จัดการ)', '', 'a@example.com']);
    expect(await say('')).toEqual(['', '', '']);
  });
  it('invisible characters go, but not the ones that hold an emoji together', async () => {
    const [c] = await rowsOf(csv([HEAD, row({ 'POTENTIAL CLIENT': 'บริษัท\u200b ตัวอย่างหนึ่ง\u00a0จำกัด\ufeff', CALL1: 'ครอบครัว \u{1F468}\u200d\u{1F467}' })]));
    expect([c.client, c.progress.CALL1.n]).toEqual(['บริษัท ตัวอย่างหนึ่ง จำกัด', 'ครอบครัว \u{1F468}\u200d\u{1F467}']);
  });
  it('columns of planned amounts and due dates added to it are read, wherever they are', async () => {
    const f = csv([[...HEAD, 'PAY1 ยอดตามแผน', 'PAY1 ครบกำหนด', 'PAY2 ยอดตามแผน', 'PAY2 ครบกำหนด'], [...row({ 'POTENTIAL CLIENT': 'บริษัท ตัวอย่างหนึ่ง จำกัด', 'FORECAST REVENUE': '100,000', PAY1: '[2026-02-10] 50,000' }), '50,000', '28/2/2569', '50,000', '31/10/2569']]);
    const r = await read(f);
    expect([r.plans, r.data[0].clients[0].pays]).toEqual([true, [P(1, 50000, '2026-02-28', '2026-02-10', 50000), P(2, 50000, '2026-10-31')]]);
  });
  it('saved again by Excel: short rows filled up, a section row that became an error, US dates', async () => {
    const f = csv([
      [...HEAD, 'PAY2 ครบกำหนด', 'PAY2 ยอดตามแผน'], [...SECT('Retention'), ...Array(43).fill('')],
      [...row({ 'POTENTIAL CLIENT': 'บริษัท ตัวอย่างหนึ่ง จำกัด', วันที่ติดต่อ: '3/5/2026', 'FORECAST REVENUE': '50,000' }), '10/31/2026', '50,000'],
      ['#NAME?', ...Array(43).fill('')], [...row({ 'POTENTIAL CLIENT': 'บริษัท ตัวอย่างสอง จำกัด' }), '', ''],
    ]);
    const r = await read(f), [a, b] = r.data[0].clients;
    // one date that can only be month first decides for them all
    expect([a.contactDate, a.pays, a.section]).toEqual(['2026-03-05', [P(2, 50000, '2026-10-31')], 'Retention']);
    // the section's name is gone from the file: its rows get none, not the one above
    expect(b.section).toBe('');
    expect(r.notes).toEqual(['หัวข้อหมวด 1 แถวเสียตอนบันทึกจาก Excel (#NAME?) งานใต้หัวข้อนั้นจึงยังไม่มีหมวด']);
  });
});

describe('a table made by hand, and the form', () => {
  it('the columns by the app\'s own words, a title over them, and what was not read', async () => {
    const f = csv([
      ['งานขายปี 2570'], [],
      ['ปี', 'หมวด', 'ชื่อลูกค้า', 'ผู้ติดต่อ', 'เบอร์โทร', 'อีเมล', 'ผู้รับผิดชอบ', 'ผู้แนะนำ', 'วันที่ติดต่อ', 'SOURCE', 'บริการ', 'FORECAST (บาท)', 'ผล', 'วันที่ได้งาน', 'สีประจำทีม'],
      ['2570', 'Partner', 'บริษัท ตัวอย่างหนึ่ง จำกัด', 'คุณเอ', '812345678', 'a@example.com', 'บี', 'ซี', '5 ม.ค. 70', 'Partner, TGO', 'cfo, CFP', '100,000', 'ได้งาน', '20/1/2570', 'เขียว'],
      ['2027', '', 'บริษัท ตัวอย่างสอง จำกัด', '', '', '', '', '', '', '', '', '', 'ไม่ได้งาน', '', ''],
    ]);
    const t = await openTrackerFile(f);
    expect(t.needsYear).toBe(false);
    const r = readTracker(t, '', emptyCfg(), TODAY);
    expect(r.unread).toEqual(['สีประจำทีม']);
    expect(r.data.map((x) => [x.year, x.clients.length])).toEqual([['2570', 2]]);
    expect(r.data[0].clients[0]).toMatchObject({
      section: 'Partner', client: 'บริษัท ตัวอย่างหนึ่ง จำกัด', contactName: 'คุณเอ', phone: '0812345678', email: 'a@example.com', resp: 'บี', referral: 'ซี', contactDate: '2027-01-05', source: ['Partner', 'TGO'], service: ['CFO', 'CFP'],
      forecast: 100000, progress: { 'CLOSED DEAL': { d: '2027-01-20', n: 'YES' } },
    });
    expect(r.data[0].clients[1].progress).toEqual({ 'CLOSED DEAL': { d: '', n: 'NO' } });
  });
  it('the form opens as itself, empty; a row typed in it is read whole, with Excel\'s own dates and numbers', async () => {
    const [form, help] = formSheets();
    expect([FORM_NAME, help.name]).toEqual(['แบบฟอร์มนำเข้างานขาย.xlsx', 'คำอธิบาย']);
    expect(form.rows).toEqual([]);
    const col = (h: string) => form.head.indexOf(h);
    expect(form.head.filter((h) => col(h) < 0 || !h)).toEqual([]);
    const r: (string | number | { date: string } | null)[] = form.head.map(() => null);
    const put = { ลูกค้า: 'บริษัท ตัวอย่างหนึ่ง จำกัด', บริการ: 'CFO', FORECAST: 100000, ผล: 'YES', 'งวด 1 ยอดตามแผน': 50000, 'งวด 1 ครบกำหนด': { date: '2026-10-31' }, 'งวด 2 ยอดตามแผน': 50000, 'งวด 2 ครบกำหนด': { date: '2026-11-30' } };
    Object.entries(put).forEach(([h, v]) => (r[col(h)] = v));
    const made = async (rows: (typeof r)[]) => Object.assign(await xlsxBlob([{ ...form, rows }, help]), { name: FORM_NAME }) as File;
    await expect(openTrackerFile(await made([]))).rejects.toThrow('ยังไม่มีรายการลูกค้าในไฟล์');
    const x = await read(await made([r]));
    expect([x.unread, x.plans, x.data[0].clients.length]).toEqual([[], true, 1]);
    expect(x.data[0].clients[0]).toMatchObject({ client: 'บริษัท ตัวอย่างหนึ่ง จำกัด', service: ['CFO'], forecast: 100000, pays: [P(1, 50000, '2026-10-31'), P(2, 50000, '2026-11-30')] });
    // every column of the form is one the import reads
    expect((await read(await made([form.head.map((h) => (h === 'ลูกค้า' ? 'บริษัท ตัวอย่างสอง จำกัด' : null))]))).unread).toEqual([]);
  });
  it('a file without the installment columns, given back with them: the same rows, ready to fill in', async () => {
    const HEAD = ['NO.', 'POTENTIAL CLIENT', 'FORECAST REVENUE', 'PAY1', 'PAY2'];
    const t = await openTrackerFile(csv([HEAD, ['=== Retention ==='], ['1', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '100,000', '[2026-02-10] 50,000', '']]));
    const [s] = sheetsWithPays(t);
    expect(s.head).toEqual(['NO.', 'POTENTIAL CLIENT', 'FORECAST REVENUE', 'PAY1 ยอดตามแผน', 'PAY1 ครบกำหนด', 'PAY1', 'PAY2 ยอดตามแผน', 'PAY2 ครบกำหนด', 'PAY2', 'PAY3 ยอดตามแผน', 'PAY3 ครบกำหนด']);
    const at = (h: string) => s.head.indexOf(h), r = s.rows[1];
    r[at('PAY1 ยอดตามแผน')] = 50000;
    r[at('PAY2 ยอดตามแผน')] = 50000;
    r[at('PAY2 ครบกำหนด')] = { date: '2026-10-31' };
    const x = await read(Object.assign(await xlsxBlob(sheetsWithPays(t).map((y, i) => (i ? y : { ...y, rows: s.rows }))), { name: 'งานขาย พร้อมช่องงวดเงิน.xlsx' }) as File);
    expect(x.data[0].clients).toHaveLength(1);
    expect(x.data[0].clients[0]).toMatchObject({ no: '1', section: 'Retention', pays: [P(1, 50000, '', '2026-02-10', 50000), P(2, 50000, '2026-10-31')] });
  });
  it('what its help says of further installments is in the words of its own columns, from the first one it lacks', async () => {
    const help = async (...pays: string[]) => sheetsWithPays(await openTrackerFile(csv([['ลูกค้า', 'FORECAST', ...pays], ['บริษัท ตัวอย่างหนึ่ง จำกัด', '1', ...pays.map(() => '')]])))[1].rows.map((r) => String(r[0]) + ': ' + String(r[1]));
    const old = await help('PAY1', 'PAY2'), more = await help('PAY1', 'PAY2', 'PAY3', 'PAY4', 'PAY5'), own = await help('งวด 1 ยอดตามแผน');
    expect(old.slice(0, 2).map((x) => x.split(':')[0])).toEqual(['PAY1 ยอดตามแผน', 'PAY1 ครบกำหนด']);
    expect(old[2]).toBe('PAY4 เป็นต้นไป: เพิ่มคอลัมน์เองได้ถึงงวด 12 ตั้งหัวแบบเดียวกัน เช่น "PAY4 ยอดตามแผน" "PAY4 ครบกำหนด"');
    expect(more[2]).toContain('"PAY6 ยอดตามแผน" "PAY6 ครบกำหนด"');
    expect(own[2]).toBe('งวด 4 เป็นต้นไป: เพิ่มคอลัมน์เองได้ถึงงวด 12 ตั้งหัวแบบเดียวกัน เช่น "งวด 4 ยอดตามแผน" "งวด 4 ครบกำหนด"');
    expect(await help(...Array.from({ length: 12 }, (_, i) => `PAY${i + 1}`))).toHaveLength(2);
    // the names it gives are read
    expect(['PAY4 ยอดตามแผน', 'PAY6 ครบกำหนด'].map((h) => payColumn(h))).toEqual([{ n: 4, k: 'amt' }, { n: 6, k: 'due' }]);
  });
  it('a client column called "client" does not make it the tracker\'s Google Sheet', async () => {
    const t = await openTrackerFile(csv([['client', 'ปี', 'มูลค่างาน', 'ผล', 'Actual'], ['บริษัท ตัวอย่างหนึ่ง จำกัด', '2570', '100,000', 'YES', '50,000']]));
    const r = readTracker(t, '2569', emptyCfg(), TODAY);
    expect([t.kind, t.needsYear, r.data[0].year]).toEqual(['table', false, '2570']);
    expect(r.data[0].clients[0]).toMatchObject({ forecast: 100000, actual: 50000, progress: { 'CLOSED DEAL': { d: '', n: 'YES' } } });
  });
  it('a year is a number of its own, and one: else the row goes to the year picked, and says so', async () => {
    const t = await openTrackerFile(csv([['ลูกค้า', 'ปี'], ...['2569 (2026)', '20251201', '2569/2570'].map((y, i) => [`บริษัท ตัวอย่างที่ ${i + 1} จำกัด`, y])]));
    const r = readTracker(t, '2571', emptyCfg(), TODAY);
    expect(t.needsYear).toBe(true);
    expect(r.data.map((d) => [d.year, d.clients.map((c) => c.look)])).toEqual([['2569', [undefined]], ['2571', [['ปีเขียนว่า "20251201" ใส่ไว้ที่ปี 2571'], ['ปีเขียนว่า "2569/2570" ใส่ไว้ที่ปี 2571']]]]);
  });
  it('a closing date nobody can read does not close the job', async () => {
    const HEAD = ['ลูกค้า', 'สถานะงาน', 'วันที่ปิดงาน'];
    const [a, b, c] = await rowsOf(csv([HEAD, ['บริษัท ตัวอย่างหนึ่ง จำกัด', 'เปิด', 'ปลายปี'], ['บริษัท ตัวอย่างสอง จำกัด', '', '31/3/2569'], ['บริษัท ตัวอย่างสาม จำกัด', 'ปิดงาน', 'ปลายปี']]));
    expect([a.jobStatus, a.look]).toEqual(['open', ['อ่านวันที่ปิดงานไม่ได้ ("ปลายปี")']]);
    expect([b.jobStatus, b.closedDate, c.jobStatus, c.closedDate]).toEqual(['closed', '2026-03-31', 'closed', '']);
    // nor does one beside a status that says it is open
    const [d] = await rowsOf(csv([HEAD, ['บริษัท ตัวอย่างหนึ่ง จำกัด', 'เปิด', '31/3/2569']]));
    expect([d.jobStatus, d.closedDate, d.look]).toEqual(['open', '', ['สถานะงานเขียนว่า "เปิด" จึงไม่ได้ใช้วันที่ปิดงาน 31 มี.ค. 2569']]);
  });
  it('a header that comes twice is read once, the first; the other is named, in a sheet too', async () => {
    const twice = (more: string[], cells: string[]) => csv([['client', ...more, 'งวด 1', 'งวด 1'], ['บริษัท ตัวอย่างหนึ่ง จำกัด', ...cells, '50,000', '']]);
    for (const f of [twice(['FORECAST'], ['50,000']), twice(['forecast', 'progress'], ['50,000', '{}'])]) {
      const r = await read(f);
      expect(r.data[0].clients[0].pays).toEqual([P(1, 50000)]);
    }
    expect((await read(csv([['ลูกค้า', 'งวด 1', 'งวด 1'], ['บริษัท ตัวอย่างหนึ่ง จำกัด', '50,000', '60,000']]))).unread).toEqual(['งวด 1']);
  });
  it('an amount alone in its row is no heading, and one without a client goes in under "(ไม่มีชื่อ)", named', async () => {
    const rows = await rowsOf(csv([
      ['NO.', 'ลูกค้า', 'FORECAST', 'งวด 1'],
      ['1', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '100,000', '50,000'], ['', '', '', '75,000'], ['', '', '30,000', ''], ['2', 'บริษัท ตัวอย่างสอง จำกัด', '60,000', ''],
    ]));
    expect(rows.map((c) => [c.client, c.section, c.forecast, c.pays?.[0].amt])).toEqual([['บริษัท ตัวอย่างหนึ่ง จำกัด', '', 100000, 50000], ['(ไม่มีชื่อ)', '', null, 75000], ['(ไม่มีชื่อ)', '', 30000, undefined], ['บริษัท ตัวอย่างสอง จำกัด', '', 60000, undefined]]);
    expect(rows.map((c) => c.look?.includes('แถวนี้ไม่มีชื่อลูกค้า') || false)).toEqual([false, true, true, false]);
  });
  it('the sum at a table\'s foot is no job, by its word or by being the sum', async () => {
    const T = [['NO.', 'ลูกค้า', 'FORECAST', 'ACTUAL'], ['1', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '100,000', ''], ['2', 'บริษัท รวมตัวอย่าง จำกัด', '60,000', '10,000']];
    const foot = async (...r: string[]) => {
      const x = await read(csv([...T, r]));
      return [x.data[0].clients.length, x.notes];
    };
    expect(await foot('รวม', '', '160,000', '10,000')).toEqual([2, ['ไม่ได้นำแถวผลรวมเข้ามา 1 แถว (รวม)']]);
    expect(await foot('', 'รวมทั้งหมด', '160,000', '10,000')).toEqual([2, ['ไม่ได้นำแถวผลรวมเข้ามา 1 แถว (รวมทั้งหมด)']]);
    expect(await foot('', 'Total:', '', '10,000')).toEqual([2, ['ไม่ได้นำแถวผลรวมเข้ามา 1 แถว (Total:)']]);
    expect(await foot('', '', '160,000', '10,000')).toEqual([2, ['ไม่ได้นำแถวผลรวมเข้ามา 1 แถว (160,000)']]);
    expect(await foot('3', '', '150,000', '')).toEqual([3, []]);
  });
  it('nor is the sum of a section, and none of them asks which year it is of', async () => {
    const t = await openTrackerFile(csv([
      ['ปี', 'ลูกค้า', 'FORECAST'], ['=== TGO ==='], ['2569', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '100,000'], ['2569', 'บริษัท ตัวอย่างสอง จำกัด', '60,000'], ['', 'รวม TGO', '160,000'],
      ['=== Partner ==='], ['2569', 'บริษัท ตัวอย่างสาม จำกัด', '30,000'], ['2569', 'รวมมิตร', '50,000'], ['', '', '80,000'], ['', 'รวม', '240,000'],
    ]));
    const r = readTracker(t, '', emptyCfg(), TODAY);
    expect([t.needsYear, r.notes]).toEqual([false, ['ไม่ได้นำแถวผลรวมเข้ามา 3 แถว (รวม TGO | 80,000 | รวม)']]);
    expect(r.data.map((d) => [d.year, d.clients.map((c) => [c.client, c.section])])).toEqual([
      ['2569', [['บริษัท ตัวอย่างหนึ่ง จำกัด', 'TGO'], ['บริษัท ตัวอย่างสอง จำกัด', 'TGO'], ['บริษัท ตัวอย่างสาม จำกัด', 'Partner'], ['รวมมิตร', 'Partner']]],
    ]);
  });
  it('more cells than headers (an amount with a comma and no quotes): named, for its figures may sit one off', async () => {
    const [a, b] = await rowsOf(file('a.csv', 'ลูกค้า,FORECAST\nบริษัท ตัวอย่างหนึ่ง จำกัด,25,000\nบริษัท ตัวอย่างสอง จำกัด,"30,000",\n'));
    expect([a.forecast, a.look]).toEqual([25, ['แถวนี้มีช่องเกินหัวตาราง ("000") ตัวเลขอาจเลื่อนช่อง']]);
    expect([b.forecast, b.look]).toEqual([30000, undefined]);
  });
  it('a title over a table whose cells are parted by ";"', async () => {
    const [c] = await rowsOf(file('a.csv', 'รายงานงานขาย, ปี 2569\nลูกค้า;FORECAST\nบริษัท ตัวอย่างหนึ่ง จำกัด;100,000\n'));
    expect([c.client, c.forecast]).toEqual(['บริษัท ตัวอย่างหนึ่ง จำกัด', 100000]);
  });
  it('a cell of very many letters is read all the same', async () => {
    const [c] = await rowsOf(csv([['ลูกค้า', 'ผู้ติดต่อ'], ['บริษัท ตัวอย่างหนึ่ง จำกัด', 'a'.repeat(120000)]]));
    expect(c.contactName).toHaveLength(120000);
  });
  it('the tracker\'s Google Sheet takes the same columns', async () => {
    const f = csv([['year', 'section', 'client', 'forecast', 'progress', 'งวด 1', 'งวด 1 ครบกำหนด'], ['2568', 'TGO', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '1,000', '{}', '1,000', '31/10/2569']]);
    const t = await openTrackerFile(f), r = readTracker(t, '', emptyCfg(), TODAY);
    expect([t.kind, t.needsYear, r.data[0].year, r.data[0].clients[0].pays]).toEqual(['sheet', false, '2568', [P(1, 1000, '2026-10-31')]]);
  });
  it('a row of it whose steps are broken is named; of a column that comes twice the first is read', async () => {
    const r = await read(csv([['client', 'forecast', 'progress', 'forecast'], ['บริษัท ตัวอย่างหนึ่ง จำกัด', '50,000', '{"PAY1":', ''], ['บริษัท ตัวอย่างสอง จำกัด', '60,000', '', '70,000']]));
    expect(r.data[0].clients.map((c) => [c.forecast, c.look])).toEqual([[50000, ['อ่านขั้นตอนของแถวนี้ไม่ได้ ข้อมูลในไฟล์เสีย (progress)']], [60000, undefined]]);
    expect(r.unread).toEqual(['forecast']);
  });
  it('and only its newest snapshot says whether it has days for its money', async () => {
    const r = await read(csv([
      ['year', 'client', 'forecast', 'actual', 'progress', 'syncId'],
      ['2569', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '50,000', '40,000', '{"PAY1":{"d":"2026-01-10","n":"40,000"}}', 'S1'], ['2569', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '50,000', '40,000', '{}', 'S2'],
    ]));
    expect([noDay(r), r.data[0].clients.map((c) => c.actual)]).toEqual([{ jobs: 1, sum: 40000, wait: false }, [40000]]);
  });
});

describe('who looks after a job: its ผู้ดูแลหลัก and ผู้ดูแลรอง', () => {
  /** What a table says of one job's people, by these two columns. */
  const who = async (main: string, co: string, head = ['ผู้ดูแลหลัก', 'ผู้ดูแลรอง']) => {
    const r = await read(csv([['ลูกค้า', ...head], ['บริษัท ตัวอย่างหนึ่ง จำกัด', main, co]]));
    return [r.data[0].clients[0].resp, r.data[0].clients[0].co, r.unread];
  };
  it.each(['ผู้ดูแลหลัก', 'ผู้ดูแล', 'ผู้รับผิดชอบ', 'ผู้รับผิดชอบหลัก', 'ผู้รับผิดชอบ (หลัก)', 'RESPONSIBLE'])('the main one under "%s"', async (h) => {
    expect(await who('สมชาย', 'มาลี', [h, 'ผู้ดูแลรอง'])).toEqual(['สมชาย', ['มาลี'], []]);
  });
  it.each(['ผู้ดูแลรอง', 'ผู้รับผิดชอบรอง', 'ผู้ดูแลร่วม', 'ผู้รับผิดชอบร่วม', 'ผู้ดูแล รอง', 'ผู้รับผิดชอบ (รอง)', 'Co-owner', 'CO OWNERS'])('the others under "%s"', async (h) => {
    expect(await who('สมชาย', 'มาลี, วิชัย', ['ผู้รับผิดชอบ', h])).toEqual(['สมชาย', ['มาลี', 'วิชัย'], []]);
  });
  it('several in one cell are parted by ",", ";", "|" or a new line in it; one twice is one', async () => {
    expect((await who('สมชาย', 'มาลี; วิชัย | สุดา\nมานะ, มาลี'))[1]).toEqual(['มาลี', 'วิชัย', 'สุดา', 'มานะ']);
  });
  it('an empty cell is nobody, and so are "-" and "ไม่มี"', async () => {
    for (const x of ['', '-', ' – ', 'ไม่มี']) expect(await who(x, x)).toEqual(['', undefined, []]);
    // in a list too, whatever space stands beside it, where a name of its own is not touched
    expect((await who('-\u3000, สมชาย', '-, มาลี | ไม่มี\u2003; Anne-Marie\n—')).slice(0, 2)).toEqual(['สมชาย', ['มาลี', 'Anne-Marie']]);
  });
  it('nor is "ไม่มี" alone in a row the heading of the rows under it', async () => {
    const T = ['ลูกค้า', 'ผู้ดูแลหลัก', 'ผู้ดูแลรอง'];
    const rows = await rowsOf(csv([T, ['', 'ไม่มี', ''], ['บริษัท ตัวอย่างหนึ่ง จำกัด', 'สมชาย', '']]));
    expect(rows.map((c) => [c.client, c.section, c.resp])).toEqual([['บริษัท ตัวอย่างหนึ่ง จำกัด', '', 'สมชาย']]);
  });
  it('a backup says who in words: what is no text is nobody', async () => {
    const rows = await rowsOf(json([
      { type: 'client', client: 'บริษัท ตัวอย่างหนึ่ง จำกัด', resp: 'สมชาย', co: ['มาลี', 45, {}, false] }, { type: 'client', client: 'บริษัท ตัวอย่างสอง จำกัด', resp: { name: 'สมชาย' }, co: true },
    ]));
    expect(rows.map((c) => [c.resp, c.co])).toEqual([['สมชาย', ['มาลี']], ['', undefined]]);
  });
  it('a column of money is nobody\'s, whatever else its header says: it is named, unread', async () => {
    expect(await who('สมชาย', '5,000', ['ผู้ดูแลหลัก', 'ผู้ดูแลรอง (บาท)'])).toEqual(['สมชาย', undefined, ['ผู้ดูแลรอง (บาท)']]);
  });
  it('a name alone under a job, in the column of the ผู้ดูแลรอง, is one more of that job\'s, not the heading of a section', async () => {
    const T = ['ลูกค้า', 'ผู้ดูแลหลัก', 'ผู้ดูแลรอง'], more = (x: string) => ['', '', x];
    const rows = await rowsOf(csv([T, more('มานะ'), ['บริษัท ตัวอย่างหนึ่ง จำกัด', 'สมชาย', 'มาลี'], more('วิชัย'), more('-'), ['บริษัท ตัวอย่างสอง จำกัด', 'สมชาย', ''], more('สุดา')]));
    expect(rows.map((c) => [c.client, c.section, c.co])).toEqual([['บริษัท ตัวอย่างหนึ่ง จำกัด', '', ['มาลี', 'วิชัย']], ['บริษัท ตัวอย่างสอง จำกัด', '', ['สุดา']]]);
  });
  it('under a heading or a total it is not one more of the job over that: it is named, and left out', async () => {
    const T = ['ลูกค้า', 'ผู้ดูแลหลัก', 'ผู้ดูแลรอง', 'FORECAST'], more = (x: string) => ['', '', x, ''];
    const r = await read(csv([
      T, more('มานะ'), ['บริษัท ตัวอย่างหนึ่ง จำกัด', 'สมชาย', 'มาลี', '1,000'], ['=== CFO ===', '', '', ''], more('วิชัย'), more('-'),
      ['บริษัท ตัวอย่างสอง จำกัด', 'สมชาย', '', '2,000'], ['รวม', '', '', '3,000'], more('สุดา'),
    ]));
    expect(r.data[0].clients.map((c) => [c.client, c.section, c.co])).toEqual([['บริษัท ตัวอย่างหนึ่ง จำกัด', '', ['มาลี']], ['บริษัท ตัวอย่างสอง จำกัด', 'CFO', undefined]]);
    expect(r.notes).toEqual(['ไม่ได้นำแถวผลรวมเข้ามา 1 แถว (รวม)', 'ชื่อในคอลัมน์ผู้ดูแลรอง 3 แถวไม่ได้อยู่ใต้งานใด จึงไม่ได้นำเข้า (มานะ | วิชัย | สุดา)']);
  });
  it('the tracker\'s Google Sheet takes the column too, and a file without it has none', async () => {
    const sheet = (more: string[], cells: string[]) => csv([['year', 'client', 'resp', 'progress', ...more], ['2569', 'บริษัท ตัวอย่างหนึ่ง จำกัด', 'สมชาย', '{}', ...cells]]);
    const a = await read(sheet(['ผู้ดูแลรอง'], ['มาลี'])), b = await read(sheet([], []));
    expect([a.unread, a.data[0].clients[0]]).toEqual([[], expect.objectContaining({ resp: 'สมชาย', co: ['มาลี'] })]);
    expect(b.data[0].clients[0]).not.toHaveProperty('co');
  });
  it('and there too: a name alone is one more of the job over it, in that job\'s snapshot; the main one under any of its names', async () => {
    const r = await read(csv([
      ['year', 'section', 'client', 'RESPONSIBLE', 'progress', 'syncId', 'config', 'ผู้ดูแลรอง'],
      ['2569', '', 'บริษัท ตัวอย่างหนึ่ง จำกัด', 'สมชาย', '{}', 'S1', '', 'มาลี'], ['', '', '', '', '', '', '', 'วิชัย'],
      ['2569', '__CONFIG__', '', '', '', 'S1', '{"sources":["TGO"]}', ''], ['', '', '', '', '', '', '', 'สุดา'],
    ]));
    expect(r.data.map((d) => [d.year, d.cfg.sources, d.clients.map((c) => [c.client, c.resp, c.co])])).toEqual([['2569', ['TGO'], [['บริษัท ตัวอย่างหนึ่ง จำกัด', 'สมชาย', ['มาลี', 'วิชัย']]]]]);
    expect([r.unread, r.notes]).toEqual([[], ['ชื่อในคอลัมน์ผู้ดูแลรอง 1 แถวไม่ได้อยู่ใต้งานใด จึงไม่ได้นำเข้า (สุดา)']]);
  });
  it('the form has a column for each, side by side, and says how to write several names', async () => {
    const [form, help] = formSheets(), at = form.head.indexOf('ผู้ดูแลหลัก');
    expect(form.head.slice(at, at + 2)).toEqual(['ผู้ดูแลหลัก', 'ผู้ดูแลรอง']);
    const of = String(help.rows.find((r) => r[0] === 'ผู้ดูแลรอง')?.[1]);
    expect(['คั่นด้วยเครื่องหมาย ,', 'ถ้าเว้นช่องผู้ดูแลหลักไว้ คนแรกในช่องนี้จะเป็นผู้ดูแลหลัก'].filter((x) => !of.includes(x))).toEqual([]);
    const cells: Record<string, string> = { ลูกค้า: 'บริษัท ตัวอย่างหนึ่ง จำกัด', ผู้ดูแลหลัก: 'สมชาย', ผู้ดูแลรอง: 'มาลี, วิชัย' };
    const r = await read(Object.assign(await xlsxBlob([{ ...form, rows: [form.head.map((h) => cells[h] ?? null)] }, help]), { name: FORM_NAME }) as File);
    expect([r.unread, r.data[0].clients[0]]).toEqual([[], expect.objectContaining({ resp: 'สมชาย', co: ['มาลี', 'วิชัย'] })]);
  });
});

describe('files it does not read say why', () => {
  it.each([
    ['another kind of file', file('a.pdf', 'x'), 'รองรับไฟล์'],
    ['a list of people', csv([['name', 'phone', 'email'], ['ก', '0812345678', 'a@b.co']]), 'ไม่พบคอลัมน์ชื่อลูกค้า'],
    ['nothing under the header', csv([['ลูกค้า', 'FORECAST']]), 'ยังไม่มีรายการลูกค้าในไฟล์'],
    ['a quote opened and never closed, which swallows the rows after it', file('a.csv', 'ลูกค้า,FORECAST\nบริษัท ตัวอย่างหนึ่ง จำกัด,"100\nบริษัท ตัวอย่างสอง จำกัด,200\n'), 'เครื่องหมายคำพูด (") เปิดไว้แต่ไม่ปิด เริ่มที่บรรทัด 2'],
    ['an .xlsx that is none', file('a.xlsx', 'PK\u0003\u0004 broken'), 'ไม่ใช่ไฟล์ .xlsx ที่เปิดได้'],
    ['an empty file', file('a.csv', ''), 'ไม่พบคอลัมน์ชื่อลูกค้า'],
    ['one row an installment', csv([['ลูกค้า', 'งวด', 'ยอดตามแผน', 'กำหนดจ่าย'], ['บริษัท ตัวอย่างหนึ่ง จำกัด', 'PAY1', '50,000', '2026-10-31']]), 'งานละ 1 แถว'],
    ['the export of this app', csv([['NO.', 'หมวด', 'POTENTIAL CLIENT', 'รหัสบริษัท', 'แผนชำระ'], ['1', 'TGO', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '1', 'PAY 1,000']]), 'ไฟล์ที่ส่งออกจากระบบนี้'],
  ])('%s', async (_what, f, msg) => {
    await expect(openTrackerFile(f)).rejects.toThrow(msg);
  });
});
