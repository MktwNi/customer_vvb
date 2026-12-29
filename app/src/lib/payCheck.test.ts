/**
 * The month check for accounting (lib/payCheck.ts, cash impl-note "Follow-up: month check" §F): the demo
 * world of the Cashflow tests (Mon 12 Oct 2569) with checks layered on it, the figures against the
 * Cashflow bars, staleness from the fingerprint, orphans, the go-live month, closing a month, the
 * self-check, the records as the team sync applies them, and the .xlsx file.
 */
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { cashKpis, cashLines, cashYear, emptySales, newDeal, normSalesFilter, withDoc, type CashLine, type Deal, type DealDoc, type DealLog, type HandPart, type PayLine, type PlanInput, type SalesState } from './sales';
import {
  PAYCHK_CFG0, afterClose, barOf, basisWord, canClose, canConfirm, canReturn, canTick, canUndo, carriedLate, changeWords, chipOf, chkCounts, chkFileName, chkMatch, chkRows, chkSheets, closeRecord,
  closeStateOf, dealChecks, docLineId, docWord, evidenceWord, fpDiff, instOf, isChkF, lineIdOf, lineLabel, noteOf, parsePayChkCfg, planCheckWords, recordersOf, logsByDeal, sameFp, splitKey, sumRows, sumTotal, toMonthClose, toPayCheck,
  waitingElsewhere, yearCheck, ymOf, ymTh, type ChkRow, type PayCheck,
  attachLines, cashCheckRows, guardHits, saidOf, unsaid, invoiceOnly, pageKeep, payBackBell, previewOf, returnedTo, teamMonth,
  PREVIEW_HEAD, canReclose, closeDrift, driftWords, movedOut, movedTo, sheetLines, sheetPreview, whereOf, type MonthClose,
} from './payCheck';
import { MORE } from './receipts';
import { NOTIFY_CFG0, bellItems } from './notify';
import { viewCashLines } from './joint';
import { colName, excelSerial, sheetName, sheetXml, xlsxBytes, xlsxFiles } from './xlsx';
import { applyRow, localRecords, noEffects, type SharedState } from './teamSync';

const T = '2026-10-12';
const L = (p: Partial<PayLine> = {}): PayLine => ({ amt: null, pct: null, due: '', rel: null, how: 'transfer', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: '2026-05-02T03:00:00.000Z', by: 'หมิว', ...p });
const doc = (p: Partial<DealDoc>): DealDoc => ({
  id: 'r', deal: 'x', kind: 'receipt', name: 'r.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: '', docDate: '', amount: 100, target: 'actual', detected: 100, basis: 'total', stage: 'PAY1', at: '2026-10-01T00:00:00.000Z', by: 'ปลา', ...p,
});
function world(spec: Record<string, { d?: Partial<Deal>; steps?: Record<string, [string, string]>; pays?: Record<string, Partial<PayLine>> }>): SalesState {
  const s = emptySales();
  for (const [id, x] of Object.entries(spec)) {
    s.deals[id] = newDeal({ id, client: 'บริษัท ' + id, year: '2569', ...x.d }, 'หมิว', '2026-01-05T03:00:00.000Z');
    Object.entries(x.steps || {}).forEach(([p, [d, n]]) => (s.steps[`${id}/${p}`] = { d, n }));
    Object.entries(x.pays || {}).forEach(([p, v]) => (s.pays[`${id}/${p}`] = L(v)));
  }
  return s;
}
const YES = (d: string): Record<string, [string, string]> => ({ 'CLOSED DEAL': [d, 'YES'] });
/** The Cashflow tests' demo world (the mockups' figures less the joint quotation, which package quotes adds). */
function demo(): SalesState {
  return world({
    c1: { d: { client: 'อมตะ คอร์ปอเรชัน', jobStatus: 'closed', closedDate: '2026-08-20', forecast: 240000, resp: 'ปลา', section: 'TGO' }, steps: YES('2026-06-10'), pays: { PAY1: { amt: 120000, due: '2026-06-30', rcv: '2026-06-30' }, PAY2: { amt: 120000, due: '2026-08-15', rcv: '2026-08-15' } } },
    c2: { d: { client: 'พฤกษา โฮลดิ้ง', jobStatus: 'closed', closedDate: '2026-10-06', forecast: 180000, actual: 180000, resp: 'คุณเอ' }, steps: { ...YES('2026-08-28'), PAY1: ['2026-09-25', 'รับงวด 1'], PAY2: ['2026-10-05', 'รับงวด 2'] } },
    c4: { d: { client: 'ดับบลิวเอชเอ', jobStatus: 'closed', closedDate: '2026-04-30', forecast: 95000, actual: 95000 }, steps: { ...YES('2026-03-12'), PAY1: ['2026-04-20', 'รับครบ'] } },
    w1: { d: { client: 'แสนสิริ กรีน พร็อพเพอร์ตี้', forecast: 214000, resp: 'หมิว' }, steps: YES('2026-09-04'), pays: { PAY1: { amt: 107000, due: '2026-09-20', rcv: '2026-09-19' }, PAY2: { amt: 107000, due: '2026-10-20' } } },
    w2: { d: { client: 'ไทยออยล์ เอนเนอร์ยี่', forecast: 160500, resp: 'คุณเอ' }, steps: YES('2026-10-03'), pays: { PAY1: { amt: 80250, due: '2026-10-08' }, PAY2: { amt: 80250, due: '2026-11-15' } } },
    w3: { d: { client: 'เบทาโกร ฟู้ด', forecast: 98000 }, steps: YES('2026-10-09'), pays: { PAY1: { amt: 49000, due: '2026-10-15' }, PAY2: { amt: 49000, due: '2026-11-30' } } },
    demo3: { d: { client: 'คงธนา เซอร์วิส', forecast: 250000, actual: 125000, resp: 'มกร' }, steps: { ...YES('2026-09-27'), PAY1: ['2026-10-06', 'รับงวดที่ 1 แล้ว'] } },
    dep2: { d: { client: 'ปทุมธานี ฟาร์มา', forecast: 530000, section: 'Depa', resp: 'คุณบี' }, steps: YES('2026-10-08'), pays: { PAY1: { amt: 212000, due: '2026-11-15' }, PAY2: { amt: 159000, due: '2026-12-15' }, PAY3: { amt: 159000, due: '2027-02-15' } } },
    demo7: { d: { forecast: 140000 }, steps: { 'CLOSED DEAL': ['2026-09-07', 'NO'] }, pays: { PAY1: { amt: 140000, due: '2026-10-01' } } },
  });
}
const lines = (s: SalesState) => cashLines(s, Object.values(s.deals), T);
const rec = (p: Partial<PayCheck> & Pick<PayCheck, 'amt' | 'd'>): PayCheck => ({ s: 'ok', by: 'ฝน', at: '2026-10-12T03:00:00.000Z', f: '', ...p });
const rowsOf = (s: SalesState, checks: Record<string, PayCheck> = s.pchk || {}, since = PAYCHK_CFG0.since) => chkRows(s, lines(s), checks, since);
const byKey = (rows: ChkRow[], k: string) => rows.find((r) => r.key === k)!;
const month = (rows: ChkRow[], ym: string) => rows.filter((r) => r.ym === ym);
/** Day and month are joined by a no-break space on screen (format.ts dmTh): compared as plain spaces. */
const sp = <T,>(x: T): T => JSON.parse(JSON.stringify(x).replace(/\u00a0/g, ' '));
const log = (s: SalesState, deal: string, action: string, by: string, at: string, detail = '') => {
  const id = 'L' + Object.keys(s.log).length;
  s.log[id] = { id, at, by, action, client: s.deals[deal]?.client || '', detail, deal } as DealLog;
};

describe('the month card against the Cashflow bars', () => {
  const s = demo(), Y = cashYear(lines(s), '2569'), rows = rowsOf(s);
  it('October: 305,000 in | 156,000 to come | 80,250 late; the sum is the ต.ค. bar (541,250)', () => {
    const c = sumRows(month(rows, '2026-10'));
    expect([c.got, c.owed, c.late]).toEqual([305000, 156000, 80250]);
    expect(sumTotal(c)).toBe(541250);
    expect(barOf(c)).toEqual(Y.months[9]);
    expect([c.gotN, c.owedN, c.lateN, c.lastGot, c.dues, c.firstLate]).toEqual([2, 2, 1, '2026-10-06', ['2026-10-15', '2026-10-20'], '2026-10-08']);
  });
  it('every month of 2569 equals its bar; the year equals the Cashflow cards', () => {
    for (let i = 0; i < 12; i++) expect(barOf(sumRows(month(rows, ymOf(2026, i)))), 'month ' + i).toEqual(Y.months[i]);
    const yc = yearCheck(rows, 2026, {}, T);
    const K = cashKpis(Y, '2569', T);
    expect(yc.total.got).toBe(K.got);
    expect(yc.total.owed + yc.total.late).toBe(K.plan);
    expect(yc.total.late).toBe(K.late);
    expect(sumTotal(yc.total)).toBe(K.got + K.plan);
    expect(yc.months.map((m) => sumTotal(m.sum))).toEqual(Y.months.map((m) => m.got + m.late + m.wait));
  });
  it('a check never changes a money figure', () => {
    const t = demo();
    t.pchk = { 'c1/PAY1': rec({ amt: 120000, d: '2026-06-30' }), 'w1/PAY1': rec({ s: 'back', amt: 1, d: '2026-09-19', note: 'x' }), 'w2/PAY1': rec({ amt: 80250, d: '2026-10-08' }) };
    expect(cashYear(lines(t), '2569')).toEqual(Y);
    const after = rowsOf(t);
    for (let i = 0; i < 12; i++) expect(barOf(sumRows(month(after, ymOf(2026, i))))).toEqual(Y.months[i]);
  });
  it('the received lines and their ids: a plan stage, typed, a document', () => {
    const got = rows.filter((r) => r.kind === 'got').map((r) => r.key);
    expect(got).toEqual(['c4/typed', 'c1/PAY1', 'c1/PAY2', 'w1/PAY1', 'c2/typed', 'demo3/typed']);
    expect(rows.filter((r) => r.kind === 'got').every((r) => r.state === 'wait')).toBe(true);
    const t = demo();
    t.docs['c4/rc1'] = doc({ id: 'rc1', deal: 'c4', amount: 95000, stage: 'PAY1', docDate: '2026-04-20' });
    const l = lines(t).find((x) => x.deal.id === 'c4' && x.kind === 'got')!;
    expect(lineIdOf(l)).toBe('doc.rc1');
    expect(lineIdOf(lines(t).find((x) => x.kind === 'owed')!)).toBeNull();
    expect(splitKey('c4/doc.rc1')).toEqual({ dealId: 'c4', lineId: 'doc.rc1' });
  });
});

describe('the state of a received line', () => {
  it('no record waits; a record matching the line holds; a different amount, date or evidence is "changed"', () => {
    const s = demo();
    s.pchk = { 'c1/PAY1': rec({ amt: 120000, d: '2026-06-30' }), 'c1/PAY2': rec({ amt: 120000, d: '2026-08-14' }), 'c2/typed': rec({ s: 'back', amt: 180000, d: '2026-10-05', note: 'ขอใบเสร็จ' }) };
    let rows = rowsOf(s);
    expect(byKey(rows, 'w1/PAY1').state).toBe('wait');
    expect(byKey(rows, 'c1/PAY1').state).toBe('ok');
    expect(byKey(rows, 'c2/typed').state).toBe('back');
    const ch = byKey(rows, 'c1/PAY2');
    expect(ch.state).toBe('changed');
    expect(ch.diff).toEqual({ amt: null, d: ['2026-08-14', '2026-08-15'], add: [], rm: [] });
    expect(changeWords(s, ch)).toBe('วันที่รับจาก 14 ส.ค. 2569 เป็น 15 ส.ค. 2569');
    // a receipt attached at the checked stage replaces the hand receipt: evidence (and here the amount) changed
    s.docs['c1/rc9'] = doc({ id: 'rc9', deal: 'c1', amount: 118000, stage: 'PAY1', docNo: 'RC-2569-031', docDate: '2026-06-30', basis: 'netPay' });
    rows = rowsOf(s);
    const r = byKey(rows, 'c1/PAY1');
    expect(r.state).toBe('changed');
    expect(r.diff).toMatchObject({ amt: [120000, 118000], add: ['rc9'], rm: [] });
    expect(changeWords(s, r)).toBe('ยอดจาก 120,000 เป็น 118,000 บาท | แนบใบเสร็จ RC-2569-031');
    expect(evidenceWord(r)).toBe('ใบเสร็จ RC-2569-031');
    expect(basisWord(r)).toBe('หลังหัก ณ ที่จ่าย');
    expect(chipOf(r)).toEqual({ word: 'รอตรวจ', cls: 'chip', meta: 'เปลี่ยนหลังตรวจ' });
    expect(sp(chipOf(byKey(rows, 'c2/typed')))).toEqual({ word: 'ส่งกลับแก้ไข', cls: 'chip', meta: 'ฝน 12 ต.ค.' });
  });
  it('a part-paid line: a second receipt changes the amount, so it waits again', () => {
    const s = world({ p1: { d: { forecast: 100000 }, steps: YES('2026-09-01'), pays: { PAY1: { amt: 100000, due: '2026-09-30', rcv: '2026-09-28', got: 60000 } } } });
    let rows = rowsOf(s);
    const got = byKey(rows, 'p1/PAY1');
    expect([got.kind, got.amt, got.fp]).toEqual(['got', 60000, { amt: 60000, d: '2026-09-28', f: '' }]);
    expect(rows.find((r) => r.kind === 'late')!.amt).toBe(40000);
    s.pchk = { 'p1/PAY1': rec({ amt: 60000, d: '2026-09-28' }) };
    expect(byKey(rowsOf(s), 'p1/PAY1').state).toBe('ok');
    s.pays['p1/PAY1'].add = true; // the rest by receipt, counted on top of the hand receipt
    s.docs['p1/rc2'] = doc({ id: 'rc2', deal: 'p1', amount: 40000, stage: 'PAY1', docDate: '2026-09-28' });
    rows = rowsOf(s);
    expect(byKey(rows, 'p1/PAY1')).toMatchObject({ state: 'changed', amt: 100000, diff: { amt: [60000, 100000], add: ['rc2'] } });
  });
  it('fingerprints: an amount the script hid matches; f as a list is read sorted', () => {
    expect(sameFp({ amt: null, d: '2026-10-05', f: '' }, { amt: 180000, d: '2026-10-05', f: '' })).toBe(true);
    expect(sameFp({ amt: 180000.001, d: '2026-10-05', f: 'a,b' }, { amt: 180000, d: '2026-10-05', f: 'a,b' })).toBe(true);
    expect(sameFp({ amt: 180000, d: '2026-10-05', f: 'a' }, { amt: 180000, d: '2026-10-05', f: 'a,b' })).toBe(false);
    expect(fpDiff({ amt: 1, d: 'x', f: 'a,b' }, { amt: 1, d: 'x', f: 'b,c' })).toEqual({ amt: null, d: null, add: ['c'], rm: ['a'] });
    expect(toPayCheck({ s: 'back', amt: 187250, d: '2026-10-05', f: ['z', 'a'], note: 'ยอดไม่ตรง', by: 'ฝน', at: 'x' })).toEqual({ s: 'back', by: 'ฝน', at: 'x', amt: 187250, d: '2026-10-05', f: 'a,z', note: 'ยอดไม่ตรง' });
    expect(toPayCheck({ s: 'ok', amt: null, d: 'bad', f: '' })).toMatchObject({ amt: null, d: '' });
    expect(toPayCheck({ s: 'maybe' })).toBeNull();
    expect(toPayCheck('x')).toBeNull();
    expect(toMonthClose({ by: 'ฝน', at: 'a', n: '2', amt: 601500 })).toEqual({ by: 'ฝน', at: 'a', n: 2, amt: 601500 });
    expect(toMonthClose([1])).toBeNull();
  });
});

describe('orphans: a check whose line is gone', () => {
  it('a typed Actual replaced by a document: the old check is "ยกเลิกหลังตรวจ" in its month, the document waits', () => {
    const s = demo();
    s.pchk = { 'demo3/typed': rec({ amt: 125000, d: '2026-10-06' }) };
    expect(byKey(rowsOf(s), 'demo3/typed').state).toBe('ok');
    s.docs['demo3/rc3'] = doc({ id: 'rc3', deal: 'demo3', amount: 125000, stage: 'PAY1', docDate: '2026-10-06' });
    const rows = rowsOf(s);
    const o = byKey(rows, 'demo3/typed');
    expect([o.kind, o.ym, o.amt, o.state, o.line]).toEqual(['orphan', '2026-10', 125000, 'ok', null]);
    expect(byKey(rows, 'demo3/doc.rc3').state).toBe('wait');
    expect(sp(chipOf(o))).toEqual({ word: 'ยกเลิกหลังตรวจ', cls: 'chip', meta: 'ฝน 12 ต.ค.' });
    expect(instOf(o, s)).toEqual({ text: 'ไม่มีแผน', sub: 'Actual พิมพ์เอง' });
    const c = sumRows(month(rows, '2026-10'));
    expect([c.orphans, c.n, c.got]).toEqual([1, 2, 305000]);
  });
  it('a check on money not received (a cancelled receipt) is an orphan, never in the progress', () => {
    const s = demo();
    s.pchk = { 'w2/PAY1': rec({ amt: 80250, d: '2026-10-08' }) };
    const rows = rowsOf(s);
    expect(byKey(rows, 'w2/PAY1').kind).toBe('orphan');
    const c = sumRows(month(rows, '2026-10'));
    expect([c.n, c.ok, c.orphans, c.late]).toEqual([2, 0, 1, 80250]);
    // the receipt cancelled: who and when, from the history
    log(s, 'w2', 'ยกเลิกการรับ PAY1', 'คุณเอ', '2026-10-12T05:00:00.000Z');
    const n = sp(noteOf(s, byKey(rowsOf(s), 'w2/PAY1'))!);
    expect(n.head).toBe('ยกเลิกหลังตรวจ | คุณเอ ยกเลิกการรับ PAY1 เมื่อ 12 ต.ค.');
    expect(n.body).toBe('ฝน ตรวจไว้เมื่อ 12 ต.ค. ที่ยอด 80,250 บาท รับ 8 ต.ค. 2569 | ตอนนี้ไม่ได้นับเป็นเงินเข้าแล้ว');
  });
  it('a deleted deal leaves its checks as orphans; a renamed stage too', () => {
    const s = demo();
    s.pchk = { 'gone/PAY1': rec({ amt: 5000, d: '2026-09-01' }), 'w1/PAY9': rec({ amt: 107000, d: '2026-09-19' }) };
    const rows = rowsOf(s);
    expect(byKey(rows, 'gone/PAY1')).toMatchObject({ kind: 'orphan', deal: null, ym: '2026-09' });
    expect(noteOf(s, byKey(rows, 'gone/PAY1'))!.head).toBe('ยกเลิกหลังตรวจ | งานนี้ถูกลบแล้ว');
    expect(byKey(rows, 'w1/PAY9')).toMatchObject({ kind: 'orphan', lineId: 'PAY9' });
    expect(instOf(byKey(rows, 'w1/PAY9'))).toEqual({ text: 'PAY9', sub: 'งวดที่ยกเลิก' });
  });
});

describe('late money carried, other months waiting', () => {
  it('a line due in September still unpaid is September\'s late figure; October says it is carried', () => {
    const s = demo();
    s.deals.s9 = newDeal({ id: 's9', client: 'บริษัท ค้างจ่าย', year: '2569' }, 'หมิว', '2026-01-05T03:00:00.000Z');
    s.steps['s9/CLOSED DEAL'] = { d: '2026-08-01', n: 'YES' };
    s.pays['s9/PAY1'] = L({ amt: 30000, due: '2026-09-25' });
    const rows = rowsOf(s);
    expect(sumRows(month(rows, '2026-09')).late).toBe(30000);
    expect(sumRows(month(rows, '2026-10')).late).toBe(80250);
    expect(carriedLate(rows, '2026-10')).toEqual({ n: 1, amt: 30000, years: [{ be: '2569', n: 1 }] });
    expect(carriedLate(rows, '2026-09')).toEqual({ n: 0, amt: 0, years: [] });
  });
  it('lines waiting in other months of the year, by month', () => {
    const rows = rowsOf(demo());
    const w = waitingElsewhere(rows, '2026-10');
    expect(w.months).toEqual([{ ym: '2026-04', n: 1 }, { ym: '2026-06', n: 1 }, { ym: '2026-08', n: 1 }, { ym: '2026-09', n: 1 }]);
    expect(w.years).toEqual([{ be: '2569', n: 4 }]);
    expect(w.words).toBe('เม.ย. 1 | มิ.ย. 1 | ส.ค. 1 | ก.ย. 1');
    expect(waitingElsewhere(rows.filter((r) => r.ym !== '2026-04' && r.ym !== '2026-06' && r.ym !== '2026-09'), '2026-10').words).toBe('ส.ค.');
  });
});

describe('the first month checked (go-live)', () => {
  it('defaults to ม.ค. 2569; lines before `since` have no status and are not counted', () => {
    expect(parsePayChkCfg(undefined)).toEqual({ since: '2026-01-01' });
    expect(parsePayChkCfg({ since: '2026-07-01' })).toEqual({ since: '2026-07-01' });
    expect(parsePayChkCfg({ since: 'July' })).toEqual({ since: '2026-01-01' });
    const s = demo();
    s.pchk = { 'c4/typed': rec({ amt: 95000, d: '2026-04-20' }) };
    const rows = rowsOf(s, s.pchk, '2026-07-01');
    expect(byKey(rows, 'c4/typed')).toMatchObject({ state: 'none', rec: null });
    expect(byKey(rows, 'c1/PAY1').state).toBe('none');
    expect(chipOf(byKey(rows, 'c1/PAY1'))).toBeNull();
    const y = sumRows(rows);
    expect([y.gotN, y.n, y.got, y.amt]).toEqual([6, 4, 747000, 532000]);
    // a record before the first month is not an orphan either
    s.pchk = { 'gone/PAY1': rec({ amt: 1, d: '2026-03-01' }) };
    expect(rowsOf(s, s.pchk, '2026-07-01').some((r) => r.kind === 'orphan')).toBe(false);
    expect(yearCheck(rows, 2026, {}, T).months[3].state).toBe('none');
  });
});

describe('closing a month', () => {
  it('not the current month, not with a line waiting or sent back, not with an orphan; after a close an edit reopens a line', () => {
    const s = demo();
    let rows = rowsOf(s);
    const sep = () => sumRows(month(rows, '2026-09'));
    expect(closeStateOf(sep(), '2026-09', null, T)).toBe('open');
    expect(canClose(sumRows(month(rows, '2026-10')), '2026-10', T)).toBe(false);
    expect(closeStateOf(sumRows(month(rows, '2026-10')), '2026-10', null, T)).toBe('current');
    expect(closeStateOf(sumRows(month(rows, '2026-11')), '2026-11', null, T)).toBe('future');
    expect(closeStateOf(sumRows(month(rows, '2026-07')), '2026-07', null, T)).toBe('none');
    s.pchk = { 'w1/PAY1': rec({ s: 'back', amt: 107000, d: '2026-09-19', note: 'x' }) };
    rows = rowsOf(s);
    expect(canClose(sep(), '2026-09', T)).toBe(false);
    s.pchk = { 'w1/PAY1': rec({ amt: 107000, d: '2026-09-19' }) };
    rows = rowsOf(s);
    expect(canClose(sep(), '2026-09', T)).toBe(true);
    const close = closeRecord(sep(), 'ฝน', '2026-10-12T04:00:00.000Z');
    expect(close).toEqual({ by: 'ฝน', at: '2026-10-12T04:00:00.000Z', n: 1, amt: 107000 });
    expect(closeStateOf(sep(), '2026-09', close, T)).toBe('closed');
    expect(afterClose(sep())).toBe(0);
    // the receipt's date corrected after the close: the line waits again
    s.pays['w1/PAY1'].rcv = '2026-09-20';
    rows = rowsOf(s);
    expect(afterClose(sep())).toBe(1);
    expect(yearCheck(rows, 2026, { '2026-09': close }, T)).toMatchObject({ closed: 1 });
    // an orphan in the month also stops a close
    s.pays['w1/PAY1'].rcv = '2026-09-19';
    s.pchk['gone/PAY1'] = rec({ amt: 5, d: '2026-09-02' });
    rows = rowsOf(s);
    expect(canClose(sep(), '2026-09', T)).toBe(false);
  });
});

describe('who may check (the self-check)', () => {
  it('the recorder of a hand receipt is the author of its "รับชำระ" history row, not the plan line\'s last writer', () => {
    const s = demo();
    log(s, 'c1', 'รับชำระ PAY1', 'ปลา', '2026-06-30T08:00:00.000Z', '120,000 บาท | โอน');
    s.pays['c1/PAY1'].by = 'หมิว'; // a later plan edit by someone else
    const rows = rowsOf(s);
    const r = byKey(rows, 'c1/PAY1');
    expect(r.by).toEqual(['ปลา']);
    expect(canTick(r, 'ปลา')).toBe(false);
    expect(canConfirm(r, ' ปลา ')).toBe(false);
    expect(canReturn(r, 'ปลา')).toBe(false);
    expect(canTick(r, 'ฝน')).toBe(true);
    expect(canTick(r, 'หมิว')).toBe(true);
    expect(canTick(r, '')).toBe(false);
    // old data without the row: the plan line's writer
    expect(byKey(rows, 'c1/PAY2').by).toEqual(['หมิว']);
  });
  it('a plan of one: the history row names it as the screens do ("รับชำระ PAY"), and the older "รับชำระ PAY1" still counts', () => {
    const s = demo();
    // c1 cut to a plan of one, received by ปลา; the line itself last written by หมิว
    delete s.pays['c1/PAY2'];
    s.pays['c1/PAY1'] = { ...s.pays['c1/PAY1'], amt: 240000, got: 240000, by: 'หมิว' };
    log(s, 'c1', 'รับชำระ PAY', 'ปลา', '2026-06-30T08:00:00.000Z', '240,000 บาท | โอน');
    expect(byKey(rowsOf(s), 'c1/PAY1').by).toEqual(['ปลา']);
    const t = demo();
    delete t.pays['c1/PAY2'];
    t.pays['c1/PAY1'] = { ...t.pays['c1/PAY1'], by: 'หมิว' };
    log(t, 'c1', 'รับชำระ PAY1', 'ปลา', '2026-06-30T08:00:00.000Z');
    expect(byKey(rowsOf(t), 'c1/PAY1').by).toEqual(['ปลา']);
  });
  it('a plan of one that got more installments since: whoever recorded PAY1 while it was the only one is still its recorder (GPT P4-13)', () => {
    const s = world({ g1: { d: { forecast: 100000 }, steps: YES('2026-09-01'), pays: { PAY1: { amt: 60000, rcv: '2026-10-01', by: 'เอก' }, PAY2: { amt: 40000, rcv: '2026-10-02', by: 'เอก' } } } });
    log(s, 'g1', 'รับชำระ PAY', 'ฝน', '2026-10-01T03:00:00.000Z');
    expect(rowsOf(s).filter((r) => r.kind === 'got').map((r) => [r.lineId, r.by])).toEqual([['PAY1', ['ฝน']], ['PAY2', ['เอก']]]);
  });
  it('a document\'s attacher; a typed Actual\'s editor; both a hand receipt and a receipt of the same day', () => {
    const s = demo();
    s.docs['demo3/rc3'] = doc({ id: 'rc3', deal: 'demo3', amount: 125000, stage: 'PAY1', by: 'มกร' });
    log(s, 'c2', 'แก้ไข', 'คุณเอ', '2026-10-05T03:00:00.000Z', 'Actual');
    log(s, 'c2', 'แก้ไข', 'หมิว', '2026-10-06T03:00:00.000Z', 'ผู้รับผิดชอบ');
    s.pays['w1/PAY1'].add = true;
    s.docs['w1/rc5'] = doc({ id: 'rc5', deal: 'w1', amount: 1000, stage: 'PAY1', by: 'ปลา', docDate: '2026-09-19', at: '2026-09-20T00:00:00.000Z' });
    log(s, 'w1', 'รับชำระ PAY1', 'หมิว', '2026-09-19T05:00:00.000Z');
    const ls = lines(s), logs = logsByDeal(s);
    const of = (id: string) => recordersOf(s, ls.find((l) => l.deal.id === id && l.kind === 'got')!, logs);
    expect(of('demo3')).toEqual(['มกร']);
    expect(of('c2')).toEqual(['คุณเอ']);
    expect(of('w1')).toEqual(['ปลา', 'หมิว']); // the newest first
    expect(of('c4')).toEqual(['หมิว']); // typed, no history row: the deal's last writer
  });
  it('"select all" picks only lines waiting (a returned line has no tick box); undo is one\'s own, 10 minutes', () => {
    const s = demo();
    s.pchk = { 'c1/PAY1': rec({ amt: 120000, d: '2026-06-30' }), 'c2/typed': rec({ s: 'back', amt: 180000, d: '2026-10-05', note: 'x' }), 'c1/PAY2': rec({ amt: 1, d: '2026-08-15' }) };
    const rows = rowsOf(s);
    expect(rows.filter((r) => canTick(r, 'ฝน')).map((r) => r.key)).toEqual(['c4/typed', 'c1/PAY2', 'w1/PAY1', 'demo3/typed']);
    expect(canTick(byKey(rows, 'c2/typed'), 'ฝน')).toBe(false);
    expect(canConfirm(byKey(rows, 'c2/typed'), 'ฝน')).toBe(true);
    expect(canReturn(byKey(rows, 'c2/typed'), 'ฝน')).toBe(false);
    expect(canConfirm(byKey(rows, 'c1/PAY1'), 'ฝน')).toBe(false);
    const at = Date.parse('2026-10-12T03:00:00.000Z');
    expect(canUndo(s.pchk['c1/PAY1'], 'ฝน', at + 9 * 60000)).toBe(true);
    expect(canUndo(s.pchk['c1/PAY1'], 'ฝน', at + 11 * 60000)).toBe(false);
    expect(canUndo(s.pchk['c1/PAY1'], 'มกร', at)).toBe(false);
  });
});

describe('the filter and the words', () => {
  it('chips count the lines of each kind; รอตรวจ holds never-checked and changed lines', () => {
    const s = demo();
    s.pchk = { 'c2/typed': rec({ s: 'back', amt: 180000, d: '2026-10-05', note: 'ยอดไม่ตรง' }), 'demo3/typed': rec({ amt: 125000, d: '2026-10-06' }) };
    const oct = month(rowsOf(s), '2026-10');
    expect(chkCounts(oct)).toEqual({ all: 5, wait: 0, ok: 1, back: 1, owed: 2, late: 1 });
    expect(oct.filter((r) => chkMatch(r, 'owed')).map((r) => r.dealId)).toEqual(['w3', 'w1']);
    expect(isChkF('late')).toBe(true);
    expect(isChkF('x')).toBe(false);
    const back = byKey(oct, 'c2/typed');
    log(s, 'c2', 'แก้ไข', 'คุณเอ', '2026-10-05T03:00:00.000Z', 'Actual');
    const n = sp(noteOf(s, byKey(month(rowsOf(s), '2026-10'), 'c2/typed'))!);
    expect(n).toEqual({ head: 'สิ่งที่ต้องแก้ จาก ฝน | 12 ต.ค. | ส่งถึง คุณเอ', body: 'ยอดไม่ตรง', to: 'คุณเอ' });
    // (no plan: PAY1 and PAY2 are the payment and the rest of it)
    expect(instOf(back)).toEqual({ text: 'ไม่มีแผน', sub: 'รับที่ PAY ส่วนที่เหลือ' });
    expect(basisWord(back)).toBe('พิมพ์เอง');
    expect(evidenceWord(back)).toBe('ไม่มีไฟล์');
    expect(lineLabel(back)).toBe('รับที่ PAY ส่วนที่เหลือ | พิมพ์เอง');
    expect(basisWord(byKey(oct, oct.find((r) => r.kind === 'late')!.key))).toBe('ตามแผน');
    expect(docWord({ kind: 'invoice', docNo: 'INV-1' })).toBe('ใบแจ้งหนี้ INV-1');
    expect(ymTh('2026-10')).toBe('ตุลาคม 2569');
    expect(ymTh('2026-10', true)).toBe('ต.ค. 2569');
    expect(chkFileName('2026-10', 2026)).toBe('ตรวจรับเงิน_2569-10.xlsx');
    expect(chkFileName(null, 2026)).toBe('ตรวจรับเงิน_2569.xlsx');
  });
  it('a line changed after its check names the change, who made it and when', () => {
    const s = demo();
    s.pchk = { 'c1/PAY2': rec({ amt: 120000, d: '2026-08-14', at: '2026-09-02T03:00:00.000Z' }) };
    s.docs['c1/rc47'] = doc({ id: 'rc47', deal: 'c1', amount: 120000, stage: 'PAY2', docNo: 'RC-2569-047', docDate: '2026-08-15', by: 'ปลา' });
    s.steps['c1/PAY2'] = { d: '2026-08-15', n: 'รับ' };
    log(s, 'c1', 'แนบใบเสร็จ / ใบกำกับภาษี', 'ปลา', '2026-10-10T03:00:00.000Z', 'rc.pdf | 120,000 บาท');
    log(s, 'c1', 'ตรวจรับเงิน PAY1', 'ฝน', '2026-10-11T03:00:00.000Z');
    const r = byKey(rowsOf(s), 'c1/PAY2');
    expect(r.state).toBe('changed');
    const n = sp(noteOf(s, r)!);
    expect(n.head).toBe('เปลี่ยนหลังตรวจ | ปลา แก้เมื่อ 10 ต.ค. (แนบใบเสร็จ / ใบกำกับภาษี)');
    expect(n.body).toBe('วันที่รับจาก 14 ส.ค. 2569 เป็น 15 ส.ค. 2569 | แนบใบเสร็จ RC-2569-047 | ฝน ตรวจไว้เมื่อ 2 ก.ย. ที่ยอด 120,000 บาท ยอดไม่เปลี่ยน');
  });
  it('…of that installment, not whoever changed another one of the job later (GPT P4-16)', () => {
    const s = demo();
    s.pchk = { 'c1/PAY1': rec({ amt: 120000, d: '2026-06-29', at: '2026-07-02T03:00:00.000Z' }), 'c1/PAY2': rec({ amt: 120000, d: '2026-08-14', at: '2026-08-14T03:00:00.000Z' }) };
    log(s, 'c1', 'แก้วันรับ PAY1', 'ก', '2026-07-05T03:00:00.000Z');
    log(s, 'c1', 'รับชำระ PAY2', 'ข', '2026-08-15T03:00:00.000Z');
    log(s, 'c1', 'อัปเดต PAY3', 'ค', '2026-08-16T03:00:00.000Z');
    const head = (k: string) => sp(noteOf(s, byKey(rowsOf(s), k))!.head);
    expect([head('c1/PAY1'), head('c1/PAY2')]).toEqual(['เปลี่ยนหลังตรวจ | ก แก้เมื่อ 5 ก.ค. (แก้วันรับ PAY1)', 'เปลี่ยนหลังตรวจ | ข แก้เมื่อ 15 ส.ค. (รับชำระ PAY2)']);
    // nothing in the history says so of this one: nobody is named
    s.log = Object.fromEntries(Object.entries(s.log).filter(([, x]) => x.by !== 'ก'));
    expect(head('c1/PAY1')).toBe('เปลี่ยนหลังตรวจ');
    // (a plan of one is "PAY" in the history, also once it has more installments)
    log(s, 'c1', 'แก้วันรับ PAY', 'ง', '2026-07-06T03:00:00.000Z');
    expect(head('c1/PAY1')).toBe('เปลี่ยนหลังตรวจ | ง แก้เมื่อ 6 ก.ค. (แก้วันรับ PAY)');
  });
});

describe('the records through the team sync', () => {
  const shared = (): SharedState => ({ crm: { stages: {}, owners: {}, watch: [], team: [], tasks: [], log: {} } as unknown as SharedState['crm'], contacts: {}, dec: {}, sales: demo(), custom: {} });
  it('dchk/ and mclose/ apply as whole records, deletions remove them, malformed ones are skipped; scfg/paychk.cfg', () => {
    const s = shared(), fx = noEffects();
    applyRow(s, { seq: 1, k: 'dchk/w1/PAY1', v: { s: 'ok', by: 'ฝน', at: 'a', amt: 107000, d: '2026-09-19', f: '' }, del: false, by: 'ฝน', at: 'a' }, fx);
    applyRow(s, { seq: 2, k: 'dchk/c4/doc.rc1', v: { s: 'back', by: 'ฝน', at: 'a', amt: null, d: '2026-04-20', f: ['rc1'], note: 'ขอใบเสร็จ' }, del: false, by: 'ฝน', at: 'a' }, fx);
    applyRow(s, { seq: 3, k: 'dchk/w1', v: { s: 'ok' }, del: false, by: '', at: '' }, fx); // no line id
    applyRow(s, { seq: 4, k: 'dchk/w2/PAY1', v: { s: 'nope' }, del: false, by: '', at: '' }, fx);
    applyRow(s, { seq: 5, k: 'mclose/2026-09', v: { by: 'ฝน', at: 'a', n: 1, amt: 107000 }, del: false, by: 'ฝน', at: 'a' }, fx);
    applyRow(s, { seq: 6, k: 'mclose/sep', v: { by: 'ฝน', n: 1 }, del: false, by: 'ฝน', at: 'a' }, fx);
    applyRow(s, { seq: 7, k: 'scfg/paychk.cfg', v: { since: '2026-07-01' }, del: false, by: 'หมิว', at: 'a' }, fx);
    expect(fx.sales).toBe(true);
    expect(Object.keys(s.sales.pchk!)).toEqual(['w1/PAY1', 'c4/doc.rc1']);
    expect(s.sales.pchk!['c4/doc.rc1']).toMatchObject({ s: 'back', amt: null, f: 'rc1', note: 'ขอใบเสร็จ' });
    expect(s.sales.mclose).toEqual({ '2026-09': { by: 'ฝน', at: 'a', n: 1, amt: 107000 } });
    expect(s.sales.pcfg).toEqual({ since: '2026-07-01' });
    // the records are the team's: a browser connecting seeds them like any other
    const m = localRecords(s);
    expect(m.get('dchk/w1/PAY1')).toMatchObject({ s: 'ok', amt: 107000 });
    expect(m.get('mclose/2026-09')).toMatchObject({ n: 1 });
    expect(m.get('scfg/paychk.cfg')).toEqual({ since: '2026-07-01' });
    applyRow(s, { seq: 8, k: 'dchk/w1/PAY1', v: null, del: true, by: 'ฝน', at: 'b' }, fx);
    applyRow(s, { seq: 9, k: 'mclose/2026-09', v: null, del: true, by: 'ฝน', at: 'b' }, fx);
    expect(Object.keys(s.sales.pchk!)).toEqual(['c4/doc.rc1']);
    expect(s.sales.mclose).toEqual({});
  });
});

describe('the Excel file', () => {
  it('October with the money to come: 5 lines and the head; amounts are numbers, dates real dates; a summary sheet', async () => {
    const s = demo();
    s.pchk = { 'c2/typed': rec({ s: 'back', amt: 180000, d: '2026-10-05', note: 'ยอดไม่ตรง' }), 'demo3/typed': rec({ amt: 125000, d: '2026-10-06' }) };
    const rows = month(rowsOf(s), '2026-10');
    const months = yearCheck(rowsOf(s), 2026, {}, T).months.filter((m) => m.ym === '2026-10');
    const [items, sum] = chkSheets(s, rows, months, true);
    expect(items.rows).toHaveLength(5);
    expect(chkSheets(s, rows, months, false)[0].rows).toHaveLength(2);
    expect(items.rows[0].slice(0, 7)).toEqual(['ต.ค. 2569', 'พฤกษา โฮลดิ้ง', '', 'ไม่มีแผน', 180000, 'พิมพ์เอง', { date: '2026-10-05' }]);
    expect(items.rows[0].slice(12)).toEqual(['ส่งกลับแก้ไข', 'ฝน', { date: '2026-10-12' }, 'ยอดไม่ตรง', '']);
    expect(items.head.at(-1)).toBe('บริการ');
    expect(sum.head.slice(0, 5)).toEqual(['เดือน', 'เข้าแล้ว (บาท)', 'รอรับ (บาท)', 'เลยกำหนด (บาท)', 'รวมถ้ารับครบ (บาท)']);
    expect(sum.rows).toEqual([['ตุลาคม 2569', 305000, 156000, 80250, 541250, 2, 1, 125000, 0, 1, 0, 'ยังไม่ปิด', '', null]]);
    const bytes = await xlsxBytes([items, sum]);
    const z = await JSZip.loadAsync(bytes);
    expect(Object.keys(z.files).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml'].sort());
    const wb = await z.file('xl/workbook.xml')!.async('string');
    expect([...wb.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1])).toEqual(['รายการ', 'สรุป']);
    const sh1 = await z.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sh1.match(/<row /g)).toHaveLength(6);
    expect(sh1).toContain('<c r="E2" s="2"><v>180000</v></c>');
    expect(sh1).toContain(`<c r="G2" s="3"><v>${excelSerial('2026-10-05')}</v></c>`);
    expect(sh1).toContain('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">เดือน</t></is></c>');
    const ct = await z.file('[Content_Types].xml')!.async('string');
    expect(ct).toContain('/xl/worksheets/sheet2.xml');
  });
  it('the writer: serials, columns, names and escapes', () => {
    expect(excelSerial('2026-10-05')).toBe(46300);
    expect(excelSerial('1900-03-01')).toBe(61);
    expect(excelSerial('2026-13-01')).not.toBe(46300);
    expect(excelSerial('x')).toBeNull();
    expect([colName(0), colName(25), colName(26), colName(27), colName(701)]).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ']);
    expect(sheetName('a/b[c]:*?', 0)).toBe('a b c');
    expect(sheetName('', 1)).toBe('Sheet2');
    const x = sheetXml({ name: 's', head: ['h'], rows: [['a & <b> "c"\u0001'], [null], [{ date: 'bad' }], [Infinity]] });
    expect(x).toContain('a &amp; &lt;b&gt; &quot;c&quot;</t>');
    expect(x).toContain('<row r="3"></row><row r="4"></row><row r="5"></row>');
    expect(Object.keys(xlsxFiles([{ name: 'a', head: [], rows: [] }]))).toContain('xl/worksheets/sheet1.xml');
  });
});

describe('the year table', () => {
  it('12 months, their close state, and the totals', () => {
    const s = demo();
    s.pchk = { 'c4/typed': rec({ amt: 95000, d: '2026-04-20' }), 'c1/PAY1': rec({ amt: 120000, d: '2026-06-30' }) };
    const Y = yearCheck(rowsOf(s), 2026, { '2026-04': { by: 'ฝน', at: '2026-05-05T03:00:00.000Z', n: 1, amt: 95000 } }, T);
    expect(Y.months.map((m) => m.state)).toEqual(['none', 'none', 'none', 'closed', 'none', 'can', 'none', 'open', 'open', 'current', 'future', 'future']);
    expect(Y.closed).toBe(1);
    expect([Y.total.ok, Y.total.n, Y.total.okAmt, Y.total.amt]).toEqual([2, 6, 215000, 747000]);
  });
});

describe('the deal panel', () => {
  it('one deal\'s received lines and its orphans, never another deal\'s; the plan\'s words; a document\'s line', () => {
    const s = demo();
    const checks = {
      'c1/PAY1': rec({ amt: 120000, d: '2026-06-30' }),
      'c1/PAY3': rec({ amt: 5000, d: '2026-07-01' }),
      'w1/PAY1': rec({ amt: 107000, d: '2026-09-19' }),
    };
    const rows = dealChecks(s, s.deals.c1, checks, PAYCHK_CFG0.since, T);
    // in date order, as the month card has them: the orphan sits on its checked date
    expect(rows.map((r) => [r.key, r.kind, r.state])).toEqual([
      ['c1/PAY1', 'got', 'ok'],
      ['c1/PAY3', 'orphan', expect.anything()],
      ['c1/PAY2', 'got', 'wait'],
    ]);
    expect(planCheckWords(rows)).toBe(' | บัญชีตรวจแล้ว 1 จาก 2 งวดที่รับ');
    // before the first month checked: nothing to say
    expect(planCheckWords(dealChecks(s, s.deals.c1, {}, '2027-01-01', T))).toBe('');
    expect(planCheckWords(dealChecks(s, s.deals.w3, {}, PAYCHK_CFG0.since, T))).toBe('');
    // a plan stage on a deal with a plan, the document's own line on one without
    expect(docLineId(s, { id: 'r1', deal: 'c1', stage: 'PAY2' })).toBe('PAY2');
    expect(docLineId(s, { id: 'rc1', deal: 'c4', stage: 'PAY1' })).toBe('doc.rc1');
  });
});

describe('received on an invoice only (accounting asks for the receipt)', () => {
  it('true while every counted document at the stage is an invoice; a receipt replacing it, or none, ends it', () => {
    const s = demo();
    expect(invoiceOnly(s, 'w3', 'PAY1')).toBe(false);
    s.docs['w3/inv'] = doc({ id: 'inv', deal: 'w3', kind: 'invoice', amount: 49000, stage: 'PAY1' });
    expect(invoiceOnly(s, 'w3', 'PAY1')).toBe(true);
    expect(invoiceOnly(s, 'w3', 'PAY2')).toBe(false);
    // the receipt "ใช้ยอดนี้แทน": the invoice stays as evidence, counting nothing
    s.docs['w3/inv'] = { ...s.docs['w3/inv'], target: 'none' };
    s.docs['w3/rc'] = doc({ id: 'rc', deal: 'w3', kind: 'receipt', amount: 49000, stage: 'PAY1' });
    expect(invoiceOnly(s, 'w3', 'PAY1')).toBe(false);
    // an invoice and a receipt both counted (paid in parts): a receipt is there already
    s.docs['w3/inv'] = { ...s.docs['w3/inv'], target: 'actual' };
    expect(invoiceOnly(s, 'w3', 'PAY1')).toBe(false);
    // an invoice without an amount counts nothing
    expect(invoiceOnly({ ...s, docs: { x: doc({ id: 'x', deal: 'w2', kind: 'invoice', amount: null, stage: 'PAY1' }) } }, 'w2', 'PAY1')).toBe(false);
  });
});

describe('across the turn of the year (review: January said nothing was carried over)', () => {
  const JAN = '2027-01-12';
  /** December's installment still unpaid in January, and money received in December not checked yet. */
  function decWorld() {
    const s = world({
      dec: { d: { client: 'บริษัท ธันวา', resp: 'หมิว' }, steps: YES('2026-11-01'), pays: { PAY1: { amt: 50000, due: '2026-12-10' }, PAY2: { amt: 70000, due: '2026-12-20', rcv: '2026-12-20' } } },
      jan: { d: { client: 'บริษัท มกรา', year: '2570', resp: 'หมิว' }, steps: YES('2027-01-02'), pays: { PAY1: { amt: 30000, due: '2027-01-05', rcv: '2027-01-05' } } },
    });
    return s;
  }
  const rowsAt = (s: SalesState, today: string) => chkRows(s, cashLines(s, Object.values(s.deals), today), s.pchk || {}, PAYCHK_CFG0.since);
  it('carriedLate and waitingElsewhere reach into the year before; the year\'s rows alone do not', () => {
    const all = rowsAt(decWorld(), JAN);
    const { rows, wide } = cashCheckRows(all, 2027, null);
    expect(carriedLate(rows, '2027-01')).toEqual({ n: 0, amt: 0, years: [] }); // the old bug: this year's rows only
    expect(carriedLate(wide, '2027-01')).toEqual({ n: 1, amt: 50000, years: [{ be: '2569', n: 1 }] });
    const w = waitingElsewhere(wide, '2027-01');
    expect(w).toMatchObject({ n: 1, months: [{ ym: '2026-12', n: 1 }], years: [{ be: '2569', n: 1 }], words: 'ธ.ค. 2569' });
    expect(waitingElsewhere(rows, '2027-01').n).toBe(0);
    // a month of the same year keeps its short word; months of both years are listed with counts
    expect(waitingElsewhere(wide, '2027-02').words).toBe('ธ.ค. 2569 1 | ม.ค. 1');
  });
  it('the page\'s filter holds across years (a deal of 2569 with December money, seen from 2570)', () => {
    const s = decWorld();
    const all = rowsAt(s, JAN);
    const keep = pageKeep(s, normSalesFilter({ year: '2570', resp: 'หมิว' }), JAN)!;
    expect(carriedLate(cashCheckRows(all, 2027, keep).wide, '2027-01').n).toBe(1);
    const other = pageKeep(s, normSalesFilter({ year: '2570', resp: 'คุณเอ' }), JAN)!;
    expect(cashCheckRows(all, 2027, other).wide).toEqual([]);
    expect(pageKeep(s, normSalesFilter({ year: '2570' }), JAN)).toBeNull();
  });
});

describe('closing a month with the page filtered (review: the close used the filtered rows)', () => {
  /** The reviewer's repro: แสนสิริ (หมิว) PAY1 checked in September; ไทยออยล์ (คุณเอ) PAY1 received by hand on
   *  28 Sep, not checked. September holds 107,000 + 80,250 = 187,250. */
  function sepWorld() {
    const s = demo();
    s.pays['w2/PAY1'] = { ...s.pays['w2/PAY1'], rcv: '2026-09-28' };
    log(s, 'w2', 'รับชำระ PAY1', 'คุณเอ', '2026-09-28T05:00:00.000Z');
    s.pchk = { 'w1/PAY1': rec({ amt: 107000, d: '2026-09-19' }) };
    return s;
  }
  it('filtered to หมิว, September is open (not "can"): another person\'s received line is unchecked', () => {
    const s = sepWorld();
    const all = rowsOf(s);
    const keep = pageKeep(s, normSalesFilter({ year: '2569', resp: 'หมิว', money: 'cash' }), T);
    const { rows, team } = cashCheckRows(all, 2026, keep);
    expect(month(rows, '2026-09').map((r) => r.key)).toEqual(['w1/PAY1']);
    // what the screen used to do: the filtered month looked complete
    expect(yearCheck(rows, 2026, {}, T).months[8].state).toBe('can');
    // now: the figures are the filter's, the close state the whole month's
    const sep = yearCheck(rows, 2026, {}, T, team).months[8];
    expect([sep.sum.n, sep.sum.ok, sep.sum.got]).toEqual([1, 1, 107000]);
    expect(sep.state).toBe('open');
    expect([sep.team.n, sep.team.ok, sep.team.got]).toEqual([2, 1, 187250]);
    // what the engine checks before it writes a close
    const tm = teamMonth(s, s.pchk!, PAYCHK_CFG0.since, T, '2026-09');
    expect(canClose(tm, '2026-09', T)).toBe(false);
    // once the other line is checked too, the close is the whole month's
    s.pchk!['w2/PAY1'] = rec({ amt: 80250, d: '2026-09-28' });
    const t2 = cashCheckRows(rowsOf(s), 2026, keep);
    expect(yearCheck(t2.rows, 2026, {}, T, t2.team).months[8].state).toBe('can');
    expect(closeRecord(teamMonth(s, s.pchk!, PAYCHK_CFG0.since, T, '2026-09'), 'ฝน', 'x')).toEqual({ by: 'ฝน', at: 'x', n: 2, amt: 187250 });
  });
  it('a closed month seen through the filter: the banner compares the whole month with the close', () => {
    const s = sepWorld();
    s.pchk!['w2/PAY1'] = rec({ amt: 80250, d: '2026-09-28' });
    const close = closeRecord(teamMonth(s, s.pchk!, PAYCHK_CFG0.since, T, '2026-09'), 'ฝน', 'x');
    const { rows, team } = cashCheckRows(rowsOf(s), 2026, pageKeep(s, normSalesFilter({ year: '2569', resp: 'หมิว' }), T));
    const sep = yearCheck(rows, 2026, { '2026-09': close }, T, team).months[8];
    expect(sep.state).toBe('closed');
    expect(afterClose(sep.team)).toBe(0);
    expect(sep.team.got).toBe(close.amt);
  });
  it('the Excel summary says a filter was applied', () => {
    const s = sepWorld();
    const { rows, team } = cashCheckRows(rowsOf(s), 2026, pageKeep(s, normSalesFilter({ year: '2569', resp: 'หมิว' }), T));
    const months = yearCheck(rows, 2026, {}, T, team).months.filter((m) => m.ym === '2026-09');
    const sum = chkSheets(s, month(rows, '2026-09'), months, true, 'ผู้รับผิดชอบ หมิว')[1];
    expect(sum.rows.at(-1)).toEqual(['ตัวกรอง', 'เฉพาะ ผู้รับผิดชอบ หมิว | คอลัมน์ปิดเดือนเป็นของทั้งเดือน']);
    expect(chkSheets(s, month(rows, '2026-09'), months, true)[1].rows).toHaveLength(1);
  });
});

describe('the question before a checked line changes (review: several paths changed it without asking)', () => {
  const since = PAYCHK_CFG0.since;
  const hitsOf = (s: SalesState, id: string, by: { lines: string[] } | { after: SalesState }, closes = {}) =>
    guardHits(
      dealChecks(s, s.deals[id], s.pchk || {}, since, T),
      closes,
      'after' in by ? { after: by.after.deals[id] ? dealChecks(by.after, by.after.deals[id], s.pchk || {}, since, T) : [] } : by,
    );
  it('the tracker table\'s typed Actual (and the panel\'s) on a checked line asks; the same figure does not', () => {
    const s = demo();
    s.pchk = { 'demo3/typed': rec({ amt: 125000, d: '2026-10-06' }) };
    const h = hitsOf(s, 'demo3', { after: previewOf.deal(s, 'demo3', { actual: 126000 }) });
    expect(h.map((x) => [x.r.key, x.gone, x.added])).toEqual([['demo3/typed', false, false]]);
    expect(hitsOf(s, 'demo3', { after: previewOf.deal(s, 'demo3', { actual: 125000 }) })).toEqual([]);
    // an unchecked line in an open month: nothing to ask
    delete s.pchk['demo3/typed'];
    expect(hitsOf(s, 'demo3', { after: previewOf.deal(s, 'demo3', { actual: 126000 }) })).toEqual([]);
    // the preview never touches the state it came from
    expect(s.deals.demo3.actual).toBe(125000);
  });
  it('attaching at a checked stage asks before the dialog opens; a quotation, another stage or no Actual does not', () => {
    const s = demo();
    s.pchk = { 'c1/PAY2': rec({ amt: 120000, d: '2026-08-15' }) };
    expect(attachLines(s, 'c1', 'PAY2', 'receipt', 'actual')).toEqual(['PAY2']);
    expect(attachLines(s, 'c1', 'PAY2')).toEqual(['PAY2']); // a PAY stage defaults to an invoice, counted
    expect(attachLines(s, 'c1', 'QUOTATION', 'quotation', 'forecast')).toEqual([]);
    expect(attachLines(s, 'c1', '', 'other')).toEqual([]);
    expect(attachLines(s, 'demo3', 'PAY1', 'receipt', 'actual')).toEqual(['typed']); // no plan: a document replaces it
    expect(hitsOf(s, 'c1', { lines: attachLines(s, 'c1', 'PAY2', 'receipt', 'actual') }).map((x) => x.r.key)).toEqual(['c1/PAY2']);
    expect(hitsOf(s, 'c1', { lines: attachLines(s, 'c1', 'PAY1', 'receipt', 'actual') })).toEqual([]);
  });
  it('a document that starts to count (ไม่นับยอด → Actual), deleting one, moving its stage date: asked', () => {
    const s = demo();
    s.pchk = { 'c1/PAY2': rec({ amt: 120000, d: '2026-08-15' }) };
    s.docs['c1/inv'] = doc({ id: 'inv', deal: 'c1', kind: 'invoice', amount: 120000, stage: 'PAY2', target: 'none' });
    expect(hitsOf(s, 'c1', { after: previewOf.doc(s, 'c1', 'inv', { target: 'actual' }, T) }).map((x) => x.r.key)).toEqual(['c1/PAY2']);
    expect(hitsOf(s, 'c1', { after: previewOf.doc(s, 'c1', 'inv', { docNo: 'INV-9' }, T) })).toEqual([]);
    // a no-plan deal's document line: its stage's date is its received date
    const t = demo();
    t.docs['c4/rc1'] = doc({ id: 'rc1', deal: 'c4', amount: 95000, stage: 'PAY1', docDate: '2026-04-20' });
    t.pchk = { 'c4/doc.rc1': rec({ amt: 95000, d: '2026-04-20', f: 'rc1' }) };
    expect(byKey(rowsOf(t), 'c4/doc.rc1').state).toBe('ok');
    expect(hitsOf(t, 'c4', { after: previewOf.step(t, 'c4', 'PAY1', { d: '2026-04-22', n: 'รับครบ' }) }).map((x) => x.r.key)).toEqual(['c4/doc.rc1']);
    expect(hitsOf(t, 'c4', { after: previewOf.step(t, 'c4', 'CALL1', { d: '2026-04-22', n: 'โทร' }) })).toEqual([]);
    const del = hitsOf(t, 'c4', { after: previewOf.doc(t, 'c4', 'rc1', null, T) });
    expect(del.map((x) => [x.r.key, x.gone])).toEqual([['c4/doc.rc1', true]]);
  });
  it('a second receipt on a part-paid checked line (RecvForm), a result changed to NO, a deal deleted', () => {
    const s = world({ p1: { d: { forecast: 100000 }, steps: YES('2026-09-01'), pays: { PAY1: { amt: 100000, due: '2026-09-30', rcv: '2026-09-28', got: 60000 } } } });
    s.pchk = { 'p1/PAY1': rec({ amt: 60000, d: '2026-09-28' }) };
    expect(hitsOf(s, 'p1', { after: previewOf.pay(s, 'p1', 'PAY1', { date: '2026-10-02', amount: 100000 }, T) }).map((x) => x.r.key)).toEqual(['p1/PAY1']);
    const no = hitsOf(s, 'p1', { after: previewOf.step(s, 'p1', 'CLOSED DEAL', { d: '2026-09-01', n: 'NO' }) });
    expect(no.map((x) => [x.r.key, x.gone])).toEqual([['p1/PAY1', true]]);
    expect(hitsOf(s, 'p1', { after: previewOf.noDeal(s, 'p1') }).map((x) => x.gone)).toEqual([true]);
  });
  it('a closed month: an unchecked line in it asks, and so does money landing in it', () => {
    const s = demo();
    const sep = { '2026-09': { by: 'ฝน', at: '2026-10-01T03:00:00.000Z', n: 1, amt: 107000 } };
    // w1/PAY1 (19 Sep) is not checked, but September is closed
    const h = hitsOf(s, 'w1', { after: previewOf.pay(s, 'w1', 'PAY1', { date: '2026-09-21', amount: null }, T) }, sep);
    expect(h.map((x) => [x.r.key, x.ym, !!x.close])).toEqual([['w1/PAY1', '2026-09', true]]);
    // ไทยออยล์ PAY1 recorded as received on 28 Sep: new money in a closed month
    const add = hitsOf(s, 'w2', { after: previewOf.pay(s, 'w2', 'PAY1', { date: '2026-09-28', amount: null }, T) }, sep);
    expect(add.map((x) => [x.r.key, x.added, x.ym])).toEqual([['w2/PAY1', true, '2026-09']]);
    // the same in October (open): nothing to ask
    expect(hitsOf(s, 'w2', { after: previewOf.pay(s, 'w2', 'PAY1', { date: '2026-10-08', amount: null }, T) }, sep)).toEqual([]);
    // a checked line moved into a closed month says that month
    s.pchk = { 'c1/PAY2': rec({ amt: 120000, d: '2026-08-15' }) };
    const mv = hitsOf(s, 'c1', { after: previewOf.pay(s, 'c1', 'PAY2', { date: '2026-09-02', amount: null }, T) }, sep);
    expect(mv.map((x) => [x.r.key, x.ym])).toEqual([['c1/PAY2', '2026-09']]);
  });
  it('a file attached: what it changes is asked about on saving, unless it was before the file was picked (GPT P4-08)', () => {
    const s = demo(), sep = { '2026-09': { by: 'ฝน', at: '2026-10-01T03:00:00.000Z', n: 1, amt: 107000 } };
    const after = (id: string, docDate: string, amount: number, replace?: string) => ({ after: withDoc(s, s.deals[id], { kind: 'receipt', amount, target: 'actual', docDate, stage: 'PAY1', replace }, T) });
    // ไทยออยล์ PAY1, nothing there yet: nothing to ask before, and its receipt is of the closed September
    const none = saidOf(hitsOf(s, 'w2', { lines: attachLines(s, 'w2', 'PAY1') }, sep));
    expect(none).toEqual([]);
    const w2 = (day: string) => unsaid(hitsOf(s, 'w2', after('w2', day, 80250), sep), none);
    expect([w2('2026-09-15'), w2('2026-10-08')]).toEqual([true, false]);
    // a receipt of August accounting checked, asked about before: a corrected one in its place, or one more beside it
    s.deals.k = newDeal({ id: 'k', client: 'บริษัท เค', year: '2569', forecast: 90000 }, 'หมิว', '2026-01-05T03:00:00.000Z');
    s.steps['k/CLOSED DEAL'] = { d: '2026-07-01', n: 'YES' };
    s.steps['k/PAY1'] = { d: '2026-08-10', n: 'ใบเสร็จ RC-1' };
    s.pays['k/PAY1'] = L({ amt: 90000 });
    s.docs['k/r1'] = doc({ id: 'r1', deal: 'k', amount: 90000, docNo: 'RC-1', docDate: '2026-08-10', at: '2026-08-10T03:00:00.000Z', auto: { stage: 'PAY1', n: 'ใบเสร็จ RC-1', d: '2026-08-10' } });
    s.pchk = { 'k/PAY1': rec({ amt: 90000, d: '2026-08-10', f: 'r1' }) };
    const said = saidOf(hitsOf(s, 'k', { lines: attachLines(s, 'k', 'PAY1') }, sep));
    expect(said).toHaveLength(1);
    const k = (...x: [string, number, string?]) => unsaid(hitsOf(s, 'k', after('k', ...x), sep), said);
    expect([k('2026-08-11', 91000, 'r1'), k('2026-09-02', 5000)]).toEqual([false, true]);
    // a typed Actual of an open month whose money, on its receipt, is of the closed one
    s.pchk = { 'c4/typed': rec({ amt: 95000, d: '2026-04-20' }) };
    s.steps['c4/PAY1'] = { d: '2026-04-20', n: '-' };
    const c4 = { after: withDoc(s, s.deals.c4, { kind: 'receipt', amount: 95000, target: 'actual', docDate: '2026-09-02', stage: 'PAY2' }, T) };
    expect(hitsOf(s, 'c4', c4, sep).map((h) => [h.r.key, h.gone, h.to?.date, h.ym, !!h.close])).toEqual([['c4/typed', true, '2026-09-02', '2026-09', true]]);
  });
});

describe('the bell: money sent back to whoever recorded it', () => {
  it('the recorder (or the deal\'s ผู้รับผิดชอบ) gets it, counted; a change since takes it off; others never', () => {
    const s = demo();
    log(s, 'c2', 'แก้ไข', 'มกร', '2026-10-05T03:00:00.000Z', 'Actual');
    s.pchk = { 'c2/typed': rec({ s: 'back', amt: 180000, d: '2026-10-05', note: 'ยอดไม่ตรงกับบัญชีธนาคาร' }), 'c1/PAY1': rec({ amt: 120000, d: '2026-06-30' }) };
    const since = PAYCHK_CFG0.since;
    expect(returnedTo(s, s.pchk, since, 'มกร', T).map((r) => r.key)).toEqual(['c2/typed']); // recorded it
    expect(returnedTo(s, s.pchk, since, 'คุณเอ', T).map((r) => r.key)).toEqual(['c2/typed']); // ผู้รับผิดชอบ
    expect(returnedTo(s, s.pchk, since, 'ปลา', T)).toEqual([]);
    expect(returnedTo(s, s.pchk, since, '', T)).toEqual([]);
    s.deals.c2 = { ...s.deals.c2, co: ['ปลา'] }; // a ผู้ดูแลรอง
    expect(returnedTo(s, s.pchk, since, 'ปลา', T).map((r) => r.key)).toEqual(['c2/typed']);
    const rows = payBackBell(returnedTo(s, s.pchk, since, 'มกร', T));
    expect(rows).toEqual([{ key: 'b:c2/typed', kind: 'pchk', title: 'พฤกษา โฮลดิ้ง', sub: 'รับที่ PAY ส่วนที่เหลือ | พิมพ์เอง | 180,000 บาท | ฝน ส่งกลับให้แก้: ยอดไม่ตรงกับบัญชีธนาคาร', right: { text: 'ส่งกลับแก้ไข', chip: '' }, count: true, go: { deal: 'c2' } }]);
    const base = { S: s, tasks: [], owners: {}, coName: () => '', me: 'มกร', live: null, checks: {}, cfg: NOTIFY_CFG0, scope: 'mine' as const, today: T, back: rows };
    const b = bellItems({ ...base, caps: { 'view.sales': 'all', 'view.money': 'all' } });
    expect(b.groups.map((g) => [g.kind, g.title, g.n])).toEqual([['pchk', 'รับเงินที่บัญชีส่งกลับ', 1]]);
    expect(b.count).toBe(1);
    // no ดูยอดเงิน: not listed
    expect(bellItems({ ...base, caps: { 'view.sales': 'all' } }).groups).toEqual([]);
    // the recorder fixed the amount: it waits for accounting again, off the bell
    s.deals.c2 = { ...s.deals.c2, actual: 179000 };
    expect(returnedTo(s, s.pchk, since, 'มกร', T)).toEqual([]);
  });
});

describe('a closed month that loses a line (review 2: a line moved out of it left "ปิดแล้ว" with no word)', () => {
  /** The reviewer's repro: a receipt at PAY1 (stage date 30 Sep) checked by ฝน, September closed. */
  function sepClosed() {
    const s = world({ a: { d: { client: 'บริษัท เอ', forecast: 214000 }, steps: { ...YES('2026-09-01'), PAY1: ['2026-09-30', 'รับงวด 1'] }, pays: { PAY1: { amt: 107000, due: '2026-09-30' }, PAY2: { amt: 107000, due: '2026-11-30' } } } });
    s.docs['a/rc1'] = doc({ id: 'rc1', deal: 'a', docNo: 'RC-1', amount: 107000, stage: 'PAY1', at: '2026-09-30T00:00:00.000Z' });
    const r0 = byKey(rowsOf(s), 'a/PAY1');
    expect([r0.date, r0.state]).toEqual(['2026-09-30', 'wait']);
    s.pchk = { 'a/PAY1': rec({ amt: r0.fp!.amt, d: r0.fp!.d, f: r0.fp!.f, at: '2026-10-01T03:00:00.000Z' }) };
    const close = closeRecord(sumRows(month(rowsOf(s), '2026-09')), 'ฝน', '2026-10-02T03:00:00.000Z');
    expect(close).toMatchObject({ n: 1, amt: 107000 });
    return { s, closes: { '2026-09': close } as Record<string, MonthClose> };
  }
  const sepOf = (s: SalesState, closes: Record<string, MonthClose>) => yearCheck(rowsOf(s), 2026, closes, T, rowsOf(s)).months[8];
  it('the question says the closed month\'s sum changes and the line waits in its new month', () => {
    const { s, closes } = sepClosed();
    const after = previewOf.step(s, 'a', 'PAY1', { d: '2026-10-02', n: 'รับงวด 1' });
    const h = guardHits(dealChecks(s, s.deals.a, s.pchk!, PAYCHK_CFG0.since, T), closes, { after: dealChecks(after, after.deals.a, s.pchk!, PAYCHK_CFG0.since, T) });
    expect(h.map((x) => [x.r.key, x.ym, !!x.close, x.out, x.gone])).toEqual([['a/PAY1', '2026-09', true, '2026-10', false]]);
    // a line edited inside the closed month: no move
    const inside = previewOf.step(s, 'a', 'PAY1', { d: '2026-09-29', n: 'รับงวด 1' });
    expect(guardHits(dealChecks(s, s.deals.a, s.pchk!, PAYCHK_CFG0.since, T), closes, { after: dealChecks(inside, inside.deals.a, s.pchk!, PAYCHK_CFG0.since, T) }).map((x) => x.out)).toEqual(['']);
    // the month it goes to closed too: both closes are said (GPT P4-10)
    const oct = { by: 'ฝน', at: '2026-11-02T03:00:00.000Z', n: 0, amt: 0 }, to = (c: Record<string, MonthClose>) => guardHits(dealChecks(s, s.deals.a, s.pchk!, PAYCHK_CFG0.since, T), c, { after: dealChecks(after, after.deals.a, s.pchk!, PAYCHK_CFG0.since, T) }).map((x) => x.into);
    expect([to(closes), to({ ...closes, '2026-10': oct })]).toEqual([[null], [oct]]);
  });
  it('after the move September is flagged (the old count said nothing), with the line counted as moved out', () => {
    const { s, closes } = sepClosed();
    expect(sepOf(s, closes).drift).toEqual({ redo: 0, orphans: 0, moved: 0, same: true, flagged: false });
    s.steps['a/PAY1'] = { d: '2026-10-02', n: 'รับงวด 1' };
    const sep = sepOf(s, closes);
    expect([sep.state, sep.team.got, sep.team.n, afterClose(sep.team)]).toEqual(['closed', 0, 0, 0]); // what the screen used to go by
    expect(movedOut(rowsOf(s), '2026-09')).toBe(1);
    expect(sep.drift).toEqual({ redo: 0, orphans: 0, moved: 1, same: false, flagged: true });
    expect(driftWords(sep.drift)).toBe('ย้ายออกหลังปิด 1');
    expect(byKey(rowsOf(s), 'a/PAY1')).toMatchObject({ ym: '2026-10', state: 'changed' });
    // nothing to check in September now: it can't be closed again (only opened again)
    expect(canReclose(sep.team, '2026-09', sep.drift, T)).toBe(false);
    // closed again after the move (as the month is now, the line waiting in October): nothing to say
    const reclosed = { '2026-09': closeRecord(sep.team, 'ฝน', '2026-10-12T05:00:00.000Z') };
    expect(sepOf(s, reclosed).drift).toEqual({ redo: 0, orphans: 0, moved: 0, same: true, flagged: false });
    // the file's close column says so
    expect(chkSheets(s, month(rowsOf(s), '2026-09'), [sep], true)[1].rows[0].slice(10, 12)).toEqual([0, 'ปิดแล้ว | ย้ายออกหลังปิด 1']);
    // checked again in October: September's checked sum still isn't the close's
    const r = byKey(rowsOf(s), 'a/PAY1');
    s.pchk!['a/PAY1'] = rec({ amt: r.fp!.amt, d: r.fp!.d, f: r.fp!.f });
    const again = sepOf(s, closes);
    expect(again.drift).toMatchObject({ moved: 0, same: false, flagged: true });
    expect(driftWords(again.drift)).toBe('ยอดเปลี่ยนจากตอนปิด');
  });
  it('a hand receipt moved out (the reviewer\'s edge1), and one moved into the next year is still flagged', () => {
    const s = demo();
    s.pchk = { 'w1/PAY1': rec({ amt: 107000, d: '2026-09-19' }) };
    const closes = { '2026-09': closeRecord(teamMonth(s, s.pchk, PAYCHK_CFG0.since, T, '2026-09'), 'ฝน', 'x') };
    s.pays['w1/PAY1'] = { ...s.pays['w1/PAY1'], rcv: '2026-10-02' };
    expect(sepOf(s, closes).drift).toMatchObject({ moved: 1, flagged: true });
    // December closed, the receipt's date moved to January: found across the year
    const t = world({ dec: { d: { client: 'บริษัท ธันวา' }, steps: YES('2026-11-01'), pays: { PAY1: { amt: 70000, due: '2026-12-20', rcv: '2026-12-20' } } } });
    const JAN = '2027-01-12';
    const at = (st: SalesState) => chkRows(st, cashLines(st, Object.values(st.deals), JAN), st.pchk || {}, PAYCHK_CFG0.since);
    t.pchk = { 'dec/PAY1': rec({ amt: 70000, d: '2026-12-20' }) };
    const dc = { '2026-12': closeRecord(sumRows(month(at(t), '2026-12')), 'ฝน', 'x') };
    t.pays['dec/PAY1'] = { ...t.pays['dec/PAY1'], rcv: '2027-01-03' };
    const { rows, team } = cashCheckRows(at(t), 2026, null);
    expect(yearCheck(rows, 2026, dc, JAN, team).months[11].drift).toMatchObject({ moved: 1, flagged: true });
    // even without the other year's lines the sum no longer matches the close
    expect(yearCheck(rows, 2026, dc, JAN).months[11].drift).toMatchObject({ moved: 0, same: false, flagged: true });
  });
  it('a line changed inside the month and checked again: not flagged; new money checked after the close: closed again', () => {
    const s = demo();
    s.pchk = { 'w1/PAY1': rec({ amt: 107000, d: '2026-09-19' }) };
    const closes = { '2026-09': closeRecord(teamMonth(s, s.pchk, PAYCHK_CFG0.since, T, '2026-09'), 'ฝน', 'x') };
    s.pays['w1/PAY1'] = { ...s.pays['w1/PAY1'], rcv: '2026-09-20' };
    expect(sepOf(s, closes).drift).toMatchObject({ redo: 1, flagged: true });
    expect(driftWords(sepOf(s, closes).drift)).toBe('แก้หลังปิด 1');
    s.pchk['w1/PAY1'] = rec({ amt: 107000, d: '2026-09-20' });
    expect(sepOf(s, closes).drift!.flagged).toBe(false);
    // ไทยออยล์ PAY1 received on 28 Sep after the close, then checked: the month holds more than its close
    s.pays['w2/PAY1'] = { ...s.pays['w2/PAY1'], rcv: '2026-09-28' };
    s.pchk['w2/PAY1'] = rec({ amt: 80250, d: '2026-09-28' });
    const sep = sepOf(s, closes);
    expect(sep.drift).toMatchObject({ redo: 0, same: false, flagged: true });
    expect(canReclose(sep.team, '2026-09', sep.drift, T)).toBe(true);
    const again = { '2026-09': closeRecord(sep.team, 'ฝน', 'y') };
    expect(again['2026-09']).toMatchObject({ n: 2, amt: 187250 });
    expect(sepOf(s, again).drift!.flagged).toBe(false);
    expect(closeDrift(sep.team, { by: '', at: '', n: 2, amt: null })).toMatchObject({ same: true }); // a hidden sum is not compared
  });
});

describe('every edit of received money asks (review 2: "ใช้ยอดจากเอกสาร" and a first plan did not)', () => {
  const since = PAYCHK_CFG0.since;
  const hitsOf = (s: SalesState, id: string, after: SalesState, closes = {}) =>
    guardHits(dealChecks(s, s.deals[id], s.pchk || {}, since, T), closes, { after: after.deals[id] ? dealChecks(after, after.deals[id], s.pchk || {}, since, T) : [] });
  it('"ใช้ยอดจากเอกสาร" on a receipt kept at the plan\'s amount', () => {
    const s = demo();
    s.docs['c1/rc2'] = doc({ id: 'rc2', deal: 'c1', docNo: 'RC-2', stage: 'PAY2', amount: 120000, detected: 120500, kept: true });
    const r = byKey(rowsOf(s), 'c1/PAY2');
    s.pchk = { 'c1/PAY2': rec({ amt: r.fp!.amt, d: r.fp!.d, f: r.fp!.f }) };
    expect(byKey(rowsOf(s), 'c1/PAY2').state).toBe('ok');
    const h = hitsOf(s, 'c1', previewOf.doc(s, 'c1', 'rc2', { amount: 120500, basis: 'manual' }, T));
    expect(h.map((x) => [x.r.key, x.gone])).toEqual([['c1/PAY2', false]]);
    expect(hitsOf(s, 'c1', previewOf.doc(s, 'c1', 'rc2', { amount: 120000, basis: 'manual' }, T))).toEqual([]);
  });
  /** The reviewer's edge2: a deal without a plan, a receipt at PAY1 (20 Sep) checked as its own line. */
  function noPlan() {
    const s = world({ a: { d: { client: 'บริษัท เอ', forecast: 214000 }, steps: { ...YES('2026-09-01'), PAY1: ['2026-09-20', ''] } } });
    s.docs['a/rc1'] = doc({ id: 'rc1', deal: 'a', docNo: 'RC-1', amount: 107000, stage: 'PAY1', docDate: '2026-09-20', at: '2026-09-20T00:00:00.000Z' });
    const r = byKey(rowsOf(s), 'a/doc.rc1');
    s.pchk = { 'a/doc.rc1': rec({ amt: r.fp!.amt, d: r.fp!.d, f: r.fp!.f, at: '2026-10-01T03:00:00.000Z' }) };
    return s;
  }
  const plan: PlanInput[] = [
    { stage: 'PAY1', amt: 107000, pct: null, due: '2026-09-30', rel: null, how: 'transfer', howT: '', note: '' },
    { stage: 'PAY2', amt: 107000, pct: null, due: '2026-11-30', rel: null, how: 'transfer', howT: '', note: '' },
  ];
  it('a first plan (the editor, and the table\'s one-click plan): the money moves to PAY1, asked first', () => {
    const s = noPlan();
    const h = hitsOf(s, 'a', previewOf.plan(s, 'a', plan, T));
    expect(h.map((x) => [x.r.key, x.gone, x.to?.key])).toEqual([['a/doc.rc1', true, 'a/PAY1']]);
    expect(whereOf(h[0].to!)).toBe('PAY1');
    expect(hitsOf(s, 'a', previewOf.firstPlan(s, 'a', T)).map((x) => [x.r.key, x.to?.key])).toEqual([['a/doc.rc1', 'a/PAY1']]);
    // the preview leaves the state alone; a deal that has a plan: the one-click preview changes nothing
    expect(Object.keys(s.pays)).toEqual([]);
    const withPlan = previewOf.plan(s, 'a', plan, T);
    expect(previewOf.firstPlan(withPlan, 'a', T)).toBe(withPlan);
    // a stage no longer listed goes unless received; a received one stays
    const two = { ...withPlan, pays: { ...withPlan.pays, 'a/PAY1': { ...withPlan.pays['a/PAY1'], rcv: '2026-09-20' } } };
    expect(Object.keys(previewOf.plan(two, 'a', [plan[1]], T).pays).sort()).toEqual(['a/PAY1', 'a/PAY2']);
    expect(Object.keys(previewOf.plan(withPlan, 'a', [plan[1]], T).pays)).toEqual(['a/PAY1', 'a/PAY2']); // PAY1 counts its receipt
  });
  it('a first plan over a typed Actual of a closed month: one question for the line, not a second one for "new" money', () => {
    const s = demo();
    s.pchk = { 'c4/typed': rec({ amt: 95000, d: '2026-04-20' }) };
    const apr = { '2026-04': { by: 'ฝน', at: '2026-05-05T03:00:00.000Z', n: 1, amt: 95000 } };
    const h = hitsOf(s, 'c4', previewOf.firstPlan(s, 'c4', T), apr);
    expect(h.map((x) => [x.r.key, x.ym, x.gone, x.added, x.to?.key, x.to?.date])).toEqual([['c4/typed', '2026-04', true, false, 'c4/PAY1', '2026-04-20']]);
  });
});

describe('an orphan whose money only changed line id (review 2: it said the money no longer counted)', () => {
  it('a plan set on the deal: "ตอนนี้นับเป็นเงินเข้าที่ PAY1 แทน | รอตรวจใหม่", September unchanged', () => {
    const s = world({ a: { d: { client: 'บริษัท เอ', forecast: 214000 }, steps: { ...YES('2026-09-01'), PAY1: ['2026-09-20', ''] } } });
    s.docs['a/rc1'] = doc({ id: 'rc1', deal: 'a', docNo: 'RC-1', amount: 107000, stage: 'PAY1', docDate: '2026-09-20', at: '2026-09-20T00:00:00.000Z' });
    const r = byKey(rowsOf(s), 'a/doc.rc1');
    s.pchk = { 'a/doc.rc1': rec({ amt: r.fp!.amt, d: r.fp!.d, f: r.fp!.f, at: '2026-10-01T03:00:00.000Z' }) };
    const got0 = sumRows(month(rowsOf(s), '2026-09')).got;
    s.pays['a/PAY1'] = L({ amt: 107000, due: '2026-09-30' });
    s.pays['a/PAY2'] = L({ amt: 107000, due: '2026-11-30' });
    const rows = rowsOf(s), o = byKey(rows, 'a/doc.rc1');
    expect(o.kind).toBe('orphan');
    expect(o.to?.key).toBe('a/PAY1');
    expect(sp(noteOf(s, o))!.body).toBe('ฝน ตรวจไว้เมื่อ 1 ต.ค. ที่ยอด 107,000 บาท รับ 20 ก.ย. 2569 | ตอนนี้นับเป็นเงินเข้าที่ PAY1 แทน | รอตรวจใหม่');
    expect(sumRows(month(rows, '2026-09')).got).toBe(got0);
  });
  it('a typed Actual replaced by a document; the last document deleted so the typed Actual counts again', () => {
    const s = demo();
    s.pchk = { 'demo3/typed': rec({ amt: 125000, d: '2026-10-06' }) };
    s.docs['demo3/rc3'] = doc({ id: 'rc3', deal: 'demo3', docNo: 'RC-3', amount: 126000, stage: 'PAY1', docDate: '2026-10-06' });
    const o = byKey(rowsOf(s), 'demo3/typed');
    expect(o.to?.key).toBe('demo3/doc.rc3');
    expect(sp(noteOf(s, o))!.body).toBe('ฝน ตรวจไว้เมื่อ 12 ต.ค. ที่ยอด 125,000 บาท รับ 6 ต.ค. 2569 | ตอนนี้นับเป็นเงินเข้าที่ ใบเสร็จ RC-3 ยอด 126,000 บาท แทน | รอตรวจใหม่');
    // c2 (no plan, typed 180,000): its receipt was checked, then deleted
    const t = demo();
    t.docs['c2/rc9'] = doc({ id: 'rc9', deal: 'c2', docNo: 'RC-9', amount: 180000, stage: 'PAY2', docDate: '2026-10-05' });
    const r = byKey(rowsOf(t), 'c2/doc.rc9');
    t.pchk = { 'c2/doc.rc9': rec({ amt: r.fp!.amt, d: r.fp!.d, f: r.fp!.f }) };
    delete t.docs['c2/rc9'];
    const g = byKey(rowsOf(t), 'c2/doc.rc9');
    expect([g.kind, g.to?.key]).toEqual(['orphan', 'c2/typed']);
    expect(sp(noteOf(t, g))!.body).toContain('ตอนนี้นับเป็นเงินเข้าที่ Actual ที่พิมพ์ไว้ แทน');
  });
  it('money really cancelled says so, even with another line of the same date and amount', () => {
    const s = world({ p: { d: { forecast: 100000 }, steps: YES('2026-09-01'), pays: { PAY1: { amt: 50000, due: '2026-09-10', rcv: '2026-09-10' }, PAY2: { amt: 50000, due: '2026-09-10', rcv: '2026-09-10' } } } });
    s.pchk = { 'p/PAY1': rec({ amt: 50000, d: '2026-09-10' }) };
    s.pays['p/PAY1'] = { ...s.pays['p/PAY1'], rcv: '' };
    const o = byKey(rowsOf(s), 'p/PAY1');
    expect([o.kind, o.to]).toEqual(['orphan', null]);
    expect(noteOf(s, o)!.body).toContain('ตอนนี้ไม่ได้นับเป็นเงินเข้าแล้ว');
    // the result changed to NO, the deal deleted: nothing counts
    const t = demo();
    t.pchk = { 'w1/PAY1': rec({ amt: 107000, d: '2026-09-19' }) };
    t.steps['w1/CLOSED DEAL'] = { d: '2026-09-04', n: 'NO' };
    expect(byKey(rowsOf(t), 'w1/PAY1').to).toBeNull();
    expect(movedTo(t, 'gone/PAY1', { amt: 1, d: '2026-09-01' }, rowsOf(t))).toBeNull();
    // a document still on a deal without a plan that stopped counting: cancelled there
    const u = demo();
    u.docs['c4/rc1'] = doc({ id: 'rc1', deal: 'c4', amount: 95000, stage: 'PAY1', docDate: '2026-04-20' });
    const r = byKey(rowsOf(u), 'c4/doc.rc1');
    u.pchk = { 'c4/doc.rc1': rec({ amt: r.fp!.amt, d: r.fp!.d, f: r.fp!.f }) };
    u.docs['c4/rc1'] = { ...u.docs['c4/rc1'], target: 'none' };
    expect(byKey(rowsOf(u), 'c4/doc.rc1')).toMatchObject({ kind: 'orphan', to: null });
  });
});

describe('the Excel file keeps lines cancelled after their check (review 2: it left them out)', () => {
  function oct() {
    const s = demo();
    // ไทยออยล์ PAY1 was checked as received, then the receipt was cancelled: an orphan of October
    s.pchk = { 'c2/typed': rec({ s: 'back', amt: 180000, d: '2026-10-05', note: 'ยอดไม่ตรง' }), 'demo3/typed': rec({ amt: 125000, d: '2026-10-06' }), 'w2/PAY1': rec({ amt: 80250, d: '2026-10-08' }) };
    const rows = month(rowsOf(s), '2026-10');
    return { s, rows, months: yearCheck(rowsOf(s), 2026, {}, T).months.filter((m) => m.ym === '2026-10') };
  }
  it('at the end of sheet รายการ, as checked and not counted; counted in the summary', () => {
    const { s, rows, months } = oct();
    const [items, sum] = chkSheets(s, rows, months, true);
    expect(items.rows).toHaveLength(6);
    expect(items.rows.at(-1)).toEqual(['ต.ค. 2569', 'ไทยออยล์ เอนเนอร์ยี่', '', 'PAY1 (งวดที่ยกเลิก)', 80250, 'ยอดตอนตรวจ', { date: '2026-10-08' }, null, 'ยกเลิกหลังตรวจ', '', '', '', 'ตรวจแล้ว | ยกเลิกหลังตรวจ ไม่นับในยอด', 'ฝน', { date: '2026-10-12' }, '', '']);
    expect(chkSheets(s, rows, months, false)[0].rows.map((r) => r[8])).toEqual(['รับแล้ว', 'รับแล้ว', 'ยกเลิกหลังตรวจ']);
    expect(sum.head[10]).toBe('ยกเลิกหลังตรวจ (รายการ)');
    expect(sum.rows[0].slice(1, 11)).toEqual([305000, 156000, 80250, 541250, 2, 1, 125000, 0, 1, 1]); // the money as on screen: the orphan is not in it
    expect(sheetLines(rows, true).map((r) => r.kind)).toEqual(['got', 'got', 'late', 'owed', 'owed', 'orphan']);
  });
  it('an orphan whose money moved says where it counts now', () => {
    const s = demo();
    s.pchk = { 'demo3/typed': rec({ amt: 125000, d: '2026-10-06' }) };
    s.docs['demo3/rc3'] = doc({ id: 'rc3', deal: 'demo3', docNo: 'RC-3', amount: 125000, stage: 'PAY1', docDate: '2026-10-06' });
    const rows = month(rowsOf(s), '2026-10');
    const months = yearCheck(rowsOf(s), 2026, {}, T).months.filter((m) => m.ym === '2026-10');
    expect(chkSheets(s, rows, months, false)[0].rows.at(-1)![12]).toBe('ตรวจแล้ว | ยกเลิกหลังตรวจ ไม่นับในยอด | ตอนนี้นับเป็นเงินเข้าที่ ใบเสร็จ RC-3 แทน | รอตรวจใหม่');
  });
  it('the dialog\'s preview: 8 short columns (screen 17), the first lines of the sheet', () => {
    const { s, rows } = oct();
    expect(PREVIEW_HEAD).toEqual(['ลูกค้า', 'เลขใบเสนอราคา', 'งวด', 'ยอด (บาท)', 'วันที่รับ', 'สถานะเงิน', 'บัญชีตรวจ', 'ผู้ตรวจ']);
    const p = sheetPreview(s, rows, true, 4, (x) => x.split(' ')[0]);
    expect(p).toEqual([
      ['พฤกษา', '', 'ไม่มีแผน', '180,000', '2026-10-05', 'รับแล้ว', 'ส่งกลับแก้ไข', 'ฝน 2026-10-12'],
      ['คงธนา', '', 'ไม่มีแผน', '125,000', '2026-10-06', 'รับแล้ว', 'ตรวจแล้ว', 'ฝน 2026-10-12'],
      ['ไทยออยล์', '', 'งวด 1/2', '80,250', '', 'เลยกำหนด', '', ''],
      ['เบทาโกร', '', 'งวด 1/2', '49,000', '', 'รอรับ', '', ''],
    ]);
    // only the money received (and the orphan last)
    expect(sheetPreview(s, rows, false, 4).map((r) => r[6])).toEqual(['ส่งกลับแก้ไข', 'ตรวจแล้ว', 'ยกเลิกหลังตรวจ']);
  });
});

describe('a joint quotation (spec §F test 7)', () => {
  it('the header\'s lines are checkable; the payer is their name (no "ผู้จ่าย" under it); the file names the joint quotation', () => {
    const s = demo();
    // the header's lines as cashLines gives them once package quotes is in (lib/sales.ts CashLine.joint)
    const ls = lines(s).map((l): CashLine => (l.deal.id === 'w1' ? { ...l, joint: { members: 3, title: 'QT ร่วม' } } : l));
    const rows = chkRows(s, ls, {}, PAYCHK_CFG0.since);
    const h = byKey(rows, 'w1/PAY1');
    expect([h.kind, h.state]).toEqual(['got', 'wait']);
    expect(instOf(h, s)).toEqual({ text: 'งวด 1/2', sub: 'PAY1' });
    const months = yearCheck(rows, 2026, {}, T).months.filter((m) => m.ym === '2026-09');
    expect(chkSheets(s, month(rows, '2026-09'), months, false)[0].rows[0][1]).toBe('แสนสิริ กรีน พร็อพเพอร์ตี้ (ใบเสนอราคาร่วม 3 บริษัท)');
  });
  /** w1 as a joint quotation's header (jqt/w1) paying for three companies; their own typed money counts nowhere. */
  const joint = () => {
    const s = demo();
    s.deals.m1 = newDeal({ id: 'm1', client: 'สมาชิก หนึ่ง', year: '2569', resp: 'ต้น', forecast: 999000, actual: 50000 }, 'หมิว', '2026-01-05T03:00:00.000Z');
    s.deals.m2 = newDeal({ id: 'm2', client: 'สมาชิก สอง', year: '2569', resp: 'มกร' }, 'หมิว', '2026-01-05T03:00:00.000Z');
    s.deals.m3 = newDeal({ id: 'm3', client: 'สมาชิก สาม', year: '2569', resp: 'มกร' }, 'หมิว', '2026-01-05T03:00:00.000Z');
    ['m1', 'm2', 'm3'].forEach((id) => Object.assign(s.steps, { [`${id}/CLOSED DEAL`]: { d: '2026-09-04', n: 'YES' }, [`${id}/PAY1`]: { d: '2026-09-19', n: 'รับเอง' } }));
    s.jqt = { w1: { title: 'CFP มจพ', at: '2026-09-01T00:00:00.000Z', by: 'หมิว' } };
    s.jqm = {
      'w1/m1': { share: null, pct: 50, at: '2026-09-01T00:00:01.000Z', by: 'หมิว' },
      'w1/m2': { share: null, pct: null, at: '2026-09-01T00:00:02.000Z', by: 'หมิว' },
      'w1/m3': { share: null, pct: null, at: '2026-09-01T00:00:03.000Z', by: 'หมิว' },
    };
    return s;
  };
  it('the members contribute no lines: the header\'s installments appear once, with the member count, checkable once', () => {
    const s = joint(), rows = rowsOf(s);
    expect(rows.filter((r) => ['m1', 'm2', 'm3'].includes(r.dealId))).toEqual([]);
    const h = rows.filter((r) => r.dealId === 'w1');
    expect(h.map((r) => [r.key, r.kind, r.amt])).toEqual([['w1/PAY1', 'got', 107000], ['w1/PAY2/owed', 'owed', 107000]]);
    expect(h.every((r) => r.line?.joint?.members === 3)).toBe(true);
    // the months still equal the Cashflow bars (the members' typed 50,000 is in neither)
    const Y = cashYear(lines(s), '2569');
    for (let i = 0; i < 12; i++) expect(barOf(sumRows(month(rows, ymOf(2026, i)))), 'month ' + i).toEqual(Y.months[i]);
    const months = yearCheck(rows, 2026, {}, T).months.filter((m) => m.ym === '2026-09');
    expect(chkSheets(s, month(rows, '2026-09'), months, false)[0].rows[0][1]).toBe('แสนสิริ กรีน พร็อพเพอร์ตี้ (ใบเสนอราคาร่วม 3 บริษัท)');
  });
  it('under a person filter the header\'s lines are the parts of the companies listed, as the Cashflow chart counts them', () => {
    const s = joint();
    // มกร follows m2 and m3: a quarter each of the 107,000 (m1 has 50%)
    const F = normSalesFilter({ year: '2569', resp: 'มกร', money: 'cash' });
    const { rows } = cashCheckRows(rowsOf(s), 2026, pageKeep(s, F, T));
    const sep = byKey(rows, 'w1/PAY1');
    expect(sep.amt).toBe(53500);
    expect(sep.line?.joint).toMatchObject({ members: 3, part: 2, keep: ['m2', 'm3'] });
    expect(sep.fp?.amt).toBe(107000); // the check is the whole line's
    // the month card and the year table equal the Cashflow tab's figures through the same filter
    const Y = cashYear(viewCashLines(s, F, T), '2569');
    for (let i = 0; i < 12; i++) expect(barOf(sumRows(month(rows, ymOf(2026, i)))), 'month ' + i).toEqual(Y.months[i]);
    const months = yearCheck(rows, 2026, {}, T).months.filter((m) => m.ym === '2026-09');
    expect(chkSheets(s, month(rows, '2026-09'), months, false)[0].rows[0][1]).toBe('แสนสิริ กรีน พร็อพเพอร์ตี้ (ใบเสนอราคาร่วม 3 บริษัท | ส่วนของ 2 บริษัท)');
    // the payer's own person (หมิว follows w1, no company of it): none of it, as on the chart
    const H = normSalesFilter({ year: '2569', resp: 'หมิว', money: 'cash' });
    expect(cashCheckRows(rowsOf(s), 2026, pageKeep(s, H, T)).rows.filter((r) => r.dealId === 'w1')).toEqual([]);
    expect(viewCashLines(s, H, T).filter((l) => l.deal.id === 'w1')).toEqual([]);
    // a filter that is not a person's (หมวด) reads it as one job: the whole line
    s.deals.w1 = { ...s.deals.w1, section: 'TGO' };
    const sec = normSalesFilter({ year: '2569', section: 'TGO' });
    expect(cashCheckRows(rowsOf(s), 2026, pageKeep(s, sec, T)).rows.find((r) => r.key === 'w1/PAY1')?.amt).toBe(107000);
    expect(viewCashLines(s, { ...sec, money: 'cash' }, T).find((l) => l.id === 'w1/PAY1/got')?.amt).toBe(107000);
  });
});

describe('an installment paid on several days: a line for each day, checked by itself (owner, 29 Dec 2569 "แยกตามวันรับ")', () => {
  /** 100,000 at PAY1 of a plan of two: 40,000 by hand on 30 Sep (หมิว), 60,000 on a receipt of 5 Oct (ปลา). */
  const two = (o: { hand?: Partial<PayLine>; doc?: Partial<DealDoc> | null; step?: [string, string] } = {}) => {
    const s = world({ w: { d: { forecast: 150000 }, steps: { ...YES('2026-09-01'), PAY1: o.step || ['2026-09-30', 'รับชำระแล้ว 40,000 บาท'] }, pays: { PAY1: { amt: 100000, rcv: '2026-09-30', got: 40000, add: true, at: '2026-09-30T03:00:00.000Z', ...o.hand }, PAY2: { amt: 50000, due: '2026-12-01' } } } });
    if (o.doc !== null) s.docs['w/r1'] = doc({ id: 'r1', deal: 'w', amount: 60000, docNo: 'RC-1', docDate: '2026-10-05', at: '2026-10-05T03:00:00.000Z', ...o.doc });
    log(s, 'w', 'รับชำระ PAY1', 'หมิว', '2026-09-30T03:00:00.000Z');
    return s;
  };
  /** The money by hand cancelled (engine.unmarkPaid: the note it wrote at the step goes too). */
  const noHand = () => two({ hand: { rcv: '', got: null, add: false, at: '2026-10-08T03:00:00.000Z' }, step: ['', ''] });
  const got = (s: SalesState, checks: Record<string, PayCheck> = {}) => rowsOf(s, checks).filter((r) => r.kind === 'got');
  const say = (rows: ChkRow[]) => rows.map((r) => `${r.kind} ${r.date} ${r.amt} ${r.state}`);
  /** Accounting presses "ตรวจแล้ว" on these lines at `at`. */
  const checked = (rows: ChkRow[], at = '2026-10-06T03:00:00.000Z') => Object.fromEntries(rows.map((r) => [r.key, rec({ amt: r.fp!.amt, d: r.fp!.d, f: r.fp!.f, at })]));

  it('each in its month with its own evidence and recorder; one checked, the other still waits', () => {
    const s = two(), [a, b] = got(s);
    expect([a, b].map((r) => [r.date, r.amt, r.docs.map((x) => x.id), r.by])).toEqual([['2026-09-30', 40000, [], ['หมิว']], ['2026-10-05', 60000, ['r1'], ['ปลา']]]);
    expect(a.key).not.toBe(b.key);
    expect([sumRows(month(rowsOf(s), '2026-09')).got, sumRows(month(rowsOf(s), '2026-10')).got]).toEqual([40000, 60000]);
    expect(say(got(s, checked([a])))).toEqual(['got 2026-09-30 40000 ok', 'got 2026-10-05 60000 wait']);
    expect(say(got(s, checked([b])))).toEqual(['got 2026-09-30 40000 wait', 'got 2026-10-05 60000 ok']);
    expect(say(rowsOf(s, checked([a, b])).filter((r) => r.kind !== 'owed'))).toEqual(['got 2026-09-30 40000 ok', 'got 2026-10-05 60000 ok']);
    // whoever recorded one of them may check the other
    expect([canTick(a, 'ปลา'), canTick(b, 'ปลา')]).toEqual([true, false]);
  });
  it('a payment checked stays checked when another comes in, on a later day or an earlier one', () => {
    const first = got(two({ doc: null, hand: { add: false } }));
    expect(first.map((r) => r.key)).toEqual(['w/PAY1']); // (the key it always had)
    const C = checked(first);
    expect(say(got(two(), C))).toEqual(['got 2026-09-30 40000 ok', 'got 2026-10-05 60000 wait']);
    expect(say(got(two({ doc: { docDate: '2026-09-25' } }), C))).toEqual(['got 2026-09-25 60000 wait', 'got 2026-09-30 40000 ok']);
    // on the same day the day's money is another sum: to check again
    expect(say(got(two({ doc: { docDate: '2026-09-30' } }), C))).toEqual(['got 2026-09-30 100000 changed']);
  });
  it('one cancelled leaves its own check behind, and the other keeps its own', () => {
    const s = two(), C = checked(got(s));
    const gone = noHand();
    const rows = rowsOf(gone, C).filter((r) => r.kind !== 'owed');
    expect(say(rows)).toEqual(['orphan 2026-09-30 40000 ok', 'got 2026-10-05 60000 ok']);
    expect([lineLabel(rows[0]), instOf(rows[0]).text, rows[0].to]).toEqual(['PAY1', 'PAY1', null]);
    expect(sp(noteOf(gone, rows[0])!.body)).toBe('ฝน ตรวจไว้เมื่อ 6 ต.ค. ที่ยอด 40,000 บาท รับ 30 ก.ย. 2569 | ตอนนี้ไม่ได้นับเป็นเงินเข้าแล้ว');
    const undoc = rowsOf(two({ doc: null }), C).filter((r) => r.kind !== 'owed');
    expect(say(undoc)).toEqual(['got 2026-09-30 40000 ok', 'orphan 2026-10-05 60000 ok']);
    expect([lineLabel(undoc[1]), instOf(undoc[1]).text]).toEqual(['PAY1', 'PAY1']);
    // the other had not been checked yet: it waits as itself, not as a change of the one cancelled
    expect(say(rowsOf(gone, checked([got(s)[0]])).filter((r) => r.kind !== 'owed'))).toEqual(['orphan 2026-09-30 40000 ok', 'got 2026-10-05 60000 wait']);
  });
  it('a payment changed after its check waits again, and only that one', () => {
    const C = checked(got(two()));
    const late = got(two({ doc: { docDate: '2026-10-07' } }), C);
    expect(say(late)).toEqual(['got 2026-09-30 40000 ok', 'got 2026-10-07 60000 changed']);
    expect(late[1].diff).toMatchObject({ d: ['2026-10-05', '2026-10-07'], amt: null, add: [], rm: [] });
    expect(say(got(two({ hand: { got: 39000 } }), C))).toEqual(['got 2026-09-30 39000 changed', 'got 2026-10-05 60000 ok']);
  });
  it('its receipt attached in place of the money by hand, or taken off again: the same payment, changed', () => {
    const alone = two({ doc: null, hand: { add: false } }), C = checked(got(alone));
    const by = two({ hand: { add: false }, doc: { amount: 40000, docDate: '2026-09-30', at: '2026-10-07T03:00:00.000Z' } });
    expect(say(rowsOf(by, C).filter((r) => r.kind !== 'owed'))).toEqual(['got 2026-09-30 40000 changed']);
    expect(changeWords(by, got(by, C)[0])).toBe('แนบใบเสร็จ RC-1');
    // checked with the receipt, which is then deleted: the money by hand counts again
    expect(say(rowsOf(alone, checked(got(by), '2026-10-08T03:00:00.000Z')).filter((r) => r.kind !== 'owed'))).toEqual(['got 2026-09-30 40000 changed']);
  });
  it('the same payment checked twice under two ids (two browsers at once) is one line, with the newer word', () => {
    const s = two(), [, b] = got(s), C = checked([b]);
    const back = { ...Object.values(C)[0], s: 'back' as const, note: 'ยอดไม่ตรง', at: '2026-10-07T03:00:00.000Z' };
    expect(say(rowsOf(s, { ...C, 'w/PAY1': back }).filter((r) => r.kind !== 'owed'))).toEqual(['got 2026-09-30 40000 wait', 'got 2026-10-05 60000 back']);
  });
  it('the plan says how many installments are checked: one is when every payment of it is', () => {
    const s = two(), rows = got(s);
    expect(planCheckWords(got(s, checked([rows[0]])))).toBe(' | บัญชีตรวจแล้ว 0 จาก 1 งวดที่รับ');
    expect(planCheckWords(got(s, checked(rows)))).toBe(' | บัญชีตรวจแล้ว 1 จาก 1 งวดที่รับ');
  });
  it('the question before a change is about the payment it changes', () => {
    const s = two(), C = checked(got(s)), before = got(s, C);
    const hits = (after: SalesState, closes: Record<string, MonthClose> = {}, checks = C) => guardHits(got(s, checks), closes, { after: rowsOf(after, checks).filter((r) => r.kind !== 'owed') }).map((h) => `${h.r.date} ${h.gone ? 'gone' : h.added ? 'added' : 'changed'}`);
    expect(hits(noHand())).toEqual(['2026-09-30 gone']);
    expect(hits(two({ doc: null }))).toEqual(['2026-10-05 gone']);
    expect(hits(two({ doc: { docDate: '2026-10-07' } }))).toEqual(['2026-10-05 changed']);
    expect(hits(two())).toEqual([]);
    // a document to be chosen at the installment may touch any of them
    expect(guardHits(before, {}, { lines: attachLines(s, 'w', 'PAY1') }).map((h) => h.r.date)).toEqual(['2026-09-30', '2026-10-05']);
    // September closed, nothing in it checked: another payment of October touches nothing of it, one of September lands in it
    const close = { '2026-09': { by: 'ฝน', at: '2026-10-01T03:00:00.000Z', n: 0, amt: 0 } };
    const one = two({ doc: null, hand: { add: false } });
    const from = (after: SalesState) => guardHits(got(one), close, { after: got(after) }).map((h) => `${h.r.date} ${h.r.amt} ${h.gone ? 'gone' : h.added ? 'added' : 'changed'}`);
    expect(from(two())).toEqual([]);
    expect(from(two({ doc: { docDate: '2026-09-25' } }))).toEqual(['2026-09-25 60000 added']);
  });
  it('…and calls it one of the installment’s payments, or the installment where it is all of it', () => {
    const one = two({ doc: null, hand: { add: false } });
    const part = (s: SalesState, after: SalesState) => guardHits(got(s, checked(got(s))), {}, { after: got(after) }).map((h) => h.part);
    expect(part(two(), noHand())).toEqual([true]);
    expect(part(one, two({ doc: null, hand: { add: false, got: 39000 } }))).toEqual([false]);
    // all of it now, one of two once saved
    expect(part(one, two({ hand: { got: 39000 } }))).toEqual([true]);
    const lines = (s: SalesState) => guardHits(got(s, checked(got(s))), {}, { lines: ['PAY1'] }).map((h) => h.part);
    expect([lines(two()), lines(one)]).toEqual([[true, true], [false]]);
  });
  it('…nor is a payment asked about that only stands beside it: its day does not move with the step’s date', () => {
    // two receipts, the first dated the step (engine holdDays keeps the other on its own day)
    const s = two({ hand: { rcv: '', got: null, add: false }, step: ['2026-09-30', 'ใบเสร็จ RC-0'], doc: { at: '2026-10-05T03:00:00.000Z' } });
    s.docs['w/r0'] = doc({ id: 'r0', deal: 'w', amount: 40000, docNo: 'RC-0', docDate: '2026-09-30', at: '2026-09-30T03:00:00.000Z', auto: { stage: 'PAY1', n: 'ใบเสร็จ RC-0', d: '2026-09-30' } });
    const C = checked(got(s));
    expect(got(s).map((r) => [r.date, r.amt])).toEqual([['2026-09-30', 40000], ['2026-10-05', 60000]]);
    const hits = (after: SalesState) => guardHits(got(s, C), {}, { after: rowsOf(after, C).filter((r) => r.kind !== 'owed') }).map((h) => `${h.r.date} ${h.gone ? 'gone' : 'changed'}`);
    expect(hits(previewOf.doc(s, 'w', 'r0', null, T))).toEqual(['2026-09-30 gone']);
    expect(hits(previewOf.doc(s, 'w', 'r0', { target: 'none' }, T))).toEqual(['2026-09-30 gone']);
    expect(hits(previewOf.doc(s, 'w', 'r0', { amount: 41000 }, T))).toEqual(['2026-09-30 changed']);
    // a corrected receipt in the place of the first (the attach dialog's own preview)
    const d = s.deals.w, info = { kind: 'receipt' as const, amount: 41000, target: 'actual' as const, docDate: '2026-10-01', stage: 'PAY1', replace: 'r0' };
    s.steps['w/PAY1'] = { d: '2026-09-30', n: 'ลูกค้าโอนแล้ว' };
    expect(got(withDoc(s, d, info, T)).map((r) => [r.date, r.amt])).toEqual([['2026-10-01', 41000], ['2026-10-05', 60000]]);
    // money by hand cancelled beside a receipt, at a step with a note of one's own
    const h = two({ step: ['2026-09-30', 'ลูกค้าโอนแล้ว'] }), H = checked(got(h));
    expect(guardHits(got(h, H), {}, { after: rowsOf(previewOf.unpay(h, 'w', 'PAY1', 'h', T), H).filter((r) => r.kind !== 'owed') }).map((x) => `${x.r.date} ${x.gone}`)).toEqual(['2026-09-30 true']);
  });
  describe('several amounts by hand, one by one (PayLine.parts)', () => {
    const at = (d: string) => d + 'T03:00:00.000Z';
    /** 40,000 by หมิว on 30 Sep, 60,000 by ปลา on 5 Oct, both by hand; the line last written on 9 Oct by ฝน. */
    const PARTS: HandPart[] = [
      { id: 'h', d: '2026-09-30', amt: 40000, how: 'transfer', at: at('2026-09-30'), by: 'หมิว' },
      { id: 'p2', d: '2026-10-05', amt: 60000, how: 'transfer', at: at('2026-10-05'), by: 'ปลา' },
    ];
    const hands = (ps = PARTS, d: Partial<DealDoc> | null = null) => {
      const last = ps[ps.length - 1], s = two({ doc: null, hand: { rcv: last?.d ?? '', got: last ? ps.reduce((a, x) => a + (x.doc ? 0 : x.amt), 0) : null, add: !!d, parts: ps, at: at('2026-10-09'), by: 'ฝน' } });
      if (d) s.docs['w/r1'] = doc({ id: 'r1', deal: 'w', amount: 100000, docNo: 'RC-1', docDate: '2026-10-07', at: at('2026-10-07'), ...d });
      log(s, 'w', 'รับชำระ PAY1', 'ปลา', at('2026-10-05'));
      return s;
    };
    it('each names who recorded it', () => {
      expect(got(hands()).map((r) => [r.date, r.amt, r.by])).toEqual([['2026-09-30', 40000, ['หมิว']], ['2026-10-05', 60000, ['ปลา']]]);
    });
    it('the file says how each came in', () => {
      const s = hands([PARTS[0], { ...PARTS[1], how: 'cheque' }]), rows = got(s), sheet = chkSheets(s, rows, [], false)[0];
      expect(sheet.rows.map((r) => r[sheet.head.indexOf('วิธีชำระ')])).toEqual(['โอน', 'เช็ค']);
    });
    it('one cancelled after its check: its check is left behind, the other was never checked', () => {
      const C = checked([got(hands())[1]]);
      expect(say(rowsOf(hands([PARTS[0]]), C).filter((r) => r.kind !== 'owed'))).toEqual(['got 2026-09-30 40000 wait', 'orphan 2026-10-05 60000 ok']);
    });
    it('a check stays with the payment it names, when another takes over its day and amount (GPT P4-01)', () => {
      const same = { ...PARTS[1], amt: 40000 }, C = checked([got(hands([PARTS[0], same]))[0]]);
      const rows = got(hands([{ ...PARTS[0], d: '2026-09-29' }, { ...same, d: '2026-09-30' }]), C);
      expect(say(rows)).toEqual(['got 2026-09-29 40000 changed', 'got 2026-09-30 40000 wait']);
      expect(new Set(rows.map((r) => r.key)).size).toBe(2);
    });
    it('…and one never checked does not take over the check of one cancelled: not for the same amount, nor for coming in later (GPT P4-14)', () => {
      const same = { ...PARTS[1], amt: 40000 }, left = (C: Record<string, PayCheck>) => rowsOf(hands([same]), C).filter((r) => r.kind !== 'owed');
      const both = left(checked([got(hands([PARTS[0], same]))[0]]));
      expect(say(both)).toEqual(['orphan 2026-09-30 40000 ok', 'got 2026-10-05 40000 wait']);
      // checked while it was the only one there
      const first = left(checked(got(two({ doc: null, hand: { add: false } })), at('2026-10-01')));
      expect(say(first)).toEqual(['orphan 2026-09-30 40000 ok', 'got 2026-10-05 40000 wait']);
      expect([both, first].map((rows) => new Set(rows.map((r) => r.key)).size)).toEqual([2, 2]);
    });
    it('…and no two payments share one key, whichever came and went before (GPT P4-01)', () => {
      // 30 Sep: 40,000 by hand and a receipt of 60,000, checked as one; 5 Oct: another receipt
      const day = (hand: Partial<PayLine>) => {
        const s = two({ doc: { docDate: '2026-09-30' }, hand, step: ['2026-09-30', 'ใบเสร็จ RC-1'] });
        s.docs['w/r1'].auto = { stage: 'PAY1', n: 'ใบเสร็จ RC-1', d: '2026-09-30' };
        s.docs['w/r2'] = doc({ id: 'r2', deal: 'w', amount: 5000, docNo: 'RC-2', docDate: '2026-10-05', at: at('2026-10-05') });
        return s;
      };
      const C = checked([got(day({}))[0]]);
      expect(Object.keys(C)).toEqual(['w/PAY1~h']);
      // the money by hand cancelled, and what is left of the day checked again under its key
      const none = { rcv: '', got: null, add: false }, again = checked([got(day(none), C)[0]], at('2026-10-08'));
      expect([Object.keys(again), say(got(day(none), again))]).toEqual([['w/PAY1~h'], ['got 2026-09-30 60000 ok', 'got 2026-10-05 5000 wait']]);
      // other money recorded by hand since
      const rows = got(day({ rcv: '2026-10-10', got: 7000, add: true, at: at('2026-10-10') }), again);
      expect(say(rows)).toEqual(['got 2026-09-30 60000 ok', 'got 2026-10-05 5000 wait', 'got 2026-10-10 7000 wait']);
      expect(new Set(rows.map((r) => r.key)).size).toBe(3);
      // that one checked too: each its own, also once both are put right
      const all = { ...again, ...checked([rows[2]], at('2026-10-11')) }, moved = day({ rcv: '2026-10-11', got: 7000, add: true, at: at('2026-10-12') });
      moved.docs['w/r1'].amount = 61000;
      expect(say(got(moved, all))).toEqual(['got 2026-09-30 61000 changed', 'got 2026-10-05 5000 wait', 'got 2026-10-11 7000 changed']);
    });
    it('a corrected receipt attached in the place of the only one: the same installment, changed', () => {
      const paid = (id: string, no: string, amount: number, day: string) => two({ hand: { rcv: '', got: null, add: false }, step: [day, 'ใบเสร็จ ' + no], doc: { id, amount, docNo: no, docDate: day, at: at(day) } });
      const C = checked(got(paid('r1', 'RC-1', 100000, '2026-10-05')));
      expect(say(rowsOf(paid('r2', 'RC-2', 99000, '2026-10-07'), C).filter((r) => r.kind !== 'owed'))).toEqual(['got 2026-10-07 99000 changed']);
    });
    it('both on one receipt: whoever recorded each is still its recorder beside who attached it (GPT P4-04)', () => {
      const rows = got(hands(PARTS.map((x) => ({ ...x, doc: 'r1' })), { by: 'เอก' }));
      expect(rows.map((r) => r.by)).toEqual([['เอก', 'หมิว'], ['เอก', 'ปลา']]);
      expect([canTick(rows[0], 'หมิว'), canTick(rows[0], 'ปลา'), canTick(rows[1], 'ปลา')]).toEqual([false, true, false]);
    });
    it('both on one receipt, corrected after they were checked: each keeps its own check', () => {
      const tied = (a: number, b: number) => hands([{ ...PARTS[0], amt: a, doc: 'r1' }, { ...PARTS[1], amt: b, doc: 'r1' }], {});
      const [a, b] = got(tied(40000, 60000)), C = { ...checked([a]), ...checked([b], at('2026-10-08')) };
      expect(got(tied(45000, 55000), C).map((r) => [r.state, r.diff!.amt])).toEqual([['changed', [40000, 45000]], ['changed', [60000, 55000]]]);
    });
    it('the question before one of them is corrected, cancelled or added to is about that one', () => {
      const s = hands(), C = checked(got(s));
      const asked = (after: SalesState) => guardHits(got(s, C), {}, { after: rowsOf(after, C).filter((r) => r.kind !== 'owed') }).map((h) => `${h.r.date} ${h.gone ? 'gone' : h.added ? 'added' : 'changed'}`);
      expect(asked(previewOf.pay(s, 'w', 'PAY1', { date: '2026-10-05', amount: 59000, of: 'p2' }, T))).toEqual(['2026-10-05 changed']);
      expect(asked(previewOf.pay(s, 'w', 'PAY1', { date: '2026-10-02', amount: 40000, of: 'h' }, T))).toEqual(['2026-09-30 changed']);
      expect(asked(previewOf.pay(s, 'w', 'PAY1', { date: '2026-10-08', amount: 1000, of: MORE }, T))).toEqual([]);
      expect(asked(previewOf.unpay(s, 'w', 'PAY1', 'h', T))).toEqual(['2026-09-30 gone']);
      expect(asked(previewOf.unpay(s, 'w', 'PAY1', undefined, T))).toEqual(['2026-09-30 gone', '2026-10-05 gone']);
      // only its day put right
      expect(asked(previewOf.day(s, 'w', 'PAY1', 'p2', '2026-10-04', T))).toEqual(['2026-10-05 changed']);
      expect(asked(previewOf.day(s, 'w', 'PAY1', 'gone', '2026-10-04', T))).toEqual([]);
      const x = two({ doc: { docDate: '2026-10-05', docNo: 'RC-1' } }), X = checked(got(x));
      expect(guardHits(got(x, X), {}, { after: got(previewOf.day(x, 'w', 'PAY1', 'r1', '2026-10-03', T), X) }).map((h) => `${h.r.date} ${h.gone}`)).toEqual(['2026-10-05 false']);
      // one more beside a receipt that counts alone: nothing of it moves
      const r = two({ hand: { rcv: '', got: null, add: false }, step: ['2026-10-05', '-'] }), R = checked(got(r));
      expect(guardHits(got(r, R), {}, { after: got(previewOf.pay(r, 'w', 'PAY1', { date: '2026-10-08', amount: 1000, of: MORE }, T), R) })).toEqual([]);
    });
  });
  it('the file has a row for each payment, on its day', () => {
    const s = two(), rows = got(s);
    const sheet = chkSheets(s, rows, yearCheck(rows, 2026, {}, T).months, false)[0];
    const col = (h: string) => sheet.head.indexOf(h);
    expect(sheet.rows.map((r) => [r[col('งวด')], r[col('ยอด (บาท)')], r[col('วันที่รับ')], r[col('หลักฐาน')], r[col('บันทึกโดย')]])).toEqual([
      ['งวด 1/2 (PAY1)', 40000, { date: '2026-09-30' }, 'ไม่มีไฟล์', 'หมิว'],
      ['งวด 1/2 (PAY1)', 60000, { date: '2026-10-05' }, 'ใบเสร็จ RC-1', 'ปลา'],
    ]);
  });
  it('a receipt of 0 baht at an installment paid once stays part of its evidence, as before', () => {
    const s = two({ doc: { docDate: '2026-09-30' } });
    s.docs['w/r0'] = doc({ id: 'r0', deal: 'w', amount: 0, docDate: '2026-10-02', at: '2026-10-02T03:00:00.000Z' });
    expect(got(s).map((r) => [r.date, r.amt, r.docs.map((x) => x.id)])).toEqual([['2026-09-30', 100000, ['r1', 'r0']]]);
  });
});
