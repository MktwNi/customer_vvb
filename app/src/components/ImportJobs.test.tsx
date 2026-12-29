/**
 * นำเข้างานจากไฟล์ (components/ImportJobs.tsx) as markup: picking a file, what a person reads before anything is saved
 * (jobs, installments, the money as Cashflow will show it, the rows to look at), the two things they may decide, and the
 * result. The figures come from the reader and the import's own rules, not from this test. Every company is made up.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { GccEngine, type ImportResult } from '../lib/engine';
import { flow, start, type ImpAct } from '../lib/importFlow';
import { importLabel, importView, matchRows, previewOf, recordsOf, type ImpPlan } from '../lib/importJobs';
import { emptySales, type SalesState } from '../lib/sales';
import { openTrackerFile, readTracker, type Undated } from '../lib/trackerFile';
import { ImportJobs, ImportSteps } from './ImportJobs';

const TODAY = '2026-10-06', Y = '2569';
const csv = (rows: string[][], name = 'งานขาย_2569.csv') => new File(['\ufeff' + rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\r\n')], name);
const HEAD = ['NO.', 'ลูกค้า', 'FORECAST', 'ACTUAL', 'ผล', 'งวด 1 ยอดตามแผน', 'งวด 1 ครบกำหนด', 'งวด 1 วันที่รับ', 'งวด 2 ยอดตามแผน', 'งวด 2 ครบกำหนด'];
/** The owner's example: 100,000 in two installments. */
const TWO = ['1', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '100000', '', 'YES', '50000', '31/10/2569', '', '50000', '30/11/2569'];

const DONE: ImportResult = { deals: 221, skipped: 5, gone: 0, linked: 150, ambiguous: 0, inexact: 0, plans: 98, filled: 0, years: ['2569'], batch: 'b1' };

/** The text a person reads, tags off. */
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/[\s\u00a0]+/g, ' ').trim();
const nothing = () => {};
const on = { pick: nothing, form: nothing, columns: nothing, set: nothing, go: nothing, undo: nothing, table: nothing, cash: nothing, close: nothing };
/** The window after these acts (`last`: an import before them that can be undone). */
const steps = (acts: ImpAct[], plan: ImpPlan | null = null, cash = true, last: ImportResult | null = null) =>
  renderToStaticMarkup(<ImportSteps s={acts.reduce(flow, start(Y))} plan={plan} years={['2568', '2569', '2570']} cash={cash} last={last} on={on} />);
/** The preview of a file, as the window makes it. */
async function preview(f: File, o: { S?: SalesState; undated?: Undated; fill?: boolean; may?: boolean; busy?: string } = {}) {
  const file = await openTrackerFile(f), year = file.yearHint || Y, fill = o.fill ?? true, S = o.S || emptySales();
  const read = readTracker(file, year, S.cfg, TODAY, o.undated);
  const plan: ImpPlan = previewOf(read, (data, x) => importView(S, data, { fill: x, today: TODAY, may: () => o.may ?? true, mayFill: () => o.may ?? true }), fill);
  const h = steps([{ do: 'opened', file }, { do: 'set', undated: o.undated, fill }, ...(o.busy ? [{ do: 'busy', say: o.busy } as const] : [])], plan);
  return { h, t: text(h), plan, file };
}
/** The controls of a piece of the page that can be pressed or changed. */
const live = (h: string) => (h.match(/<(?:button|input)[^>]*>/g) || []).filter((x) => !/ disabled/.test(x) && !/type="file"/.test(x));
/** A team that has the jobs of a file already, as an import left them. */
async function having(rows: string[][], over: (S: SalesState) => void = () => {}) {
  const S = emptySales();
  readTracker(await openTrackerFile(csv(rows)), Y, S.cfg, TODAY).data.forEach((t) =>
    matchRows(S, t).forEach((r, i) => {
      const x = recordsOf(r, { by: 'เอ', at: '2026-10-01T00:00:00Z', gid: null, order: i, batch: 'b1', may: () => true });
      S.deals[x.deal.id] = x.deal;
      Object.entries(x.steps).forEach(([p, st]) => (S.steps[`${x.deal.id}/${p}`] = st));
      Object.entries(x.pays).forEach(([p, l]) => (S.pays[`${x.deal.id}/${p}`] = l));
    }),
  );
  over(S);
  return S;
}

describe('picking a file', () => {
  const h = renderToStaticMarkup(<AppProvider engine={new GccEngine()}><ImportJobs year={Y} onClose={nothing} /></AppProvider>), t = text(h);
  it('one button to choose a file of the three kinds, and the form to fill in', () => {
    expect(h).toContain('aria-label="นำเข้างานจากไฟล์"');
    expect(t).toContain('เลือกไฟล์');
    expect(h).toMatch(/<input[^>]*type="file"[^>]*accept="\.json,\.csv,\.xlsx"/);
    expect(t).toContain('ดาวน์โหลดแบบฟอร์ม Excel');
    expect(t).toContain('ยังไม่บันทึกอะไรจนกว่าจะกดนำเข้า');
  });
  it('says what each kind of file has of the installments: the backup has them already', () => {
    expect(t).toMatch(/สำรองข้อมูล \(JSON\) .*ครบกำหนด.*ไม่ต้องเติม/);
    expect(t).toMatch(/CSV หรือ Excel \(\.xlsx\) .*เฉพาะเงินที่รับแล้ว.*ตารางที่ทำเอง/);
    expect(t).toMatch(/แบบฟอร์ม Excel .*งวด/);
  });
  it('the import before can still be undone from here, by what it brought: a look at Cashflow does not take the way back', () => {
    const said = 'นำเข้าล่าสุด เพิ่ม 221 งาน | ตั้งแผนชำระ 98 งาน ยกเลิกการนำเข้านี้';
    const h = steps([], null, true, DONE);
    expect([text(h).includes(said), t.includes('ยกเลิกการนำเข้านี้')]).toEqual([true, false]);
    expect(live(steps([{ do: 'busy', say: 'กำลังยกเลิก…' }], null, true, DONE))).toEqual([]);
    // after an import the window says so
    expect(text(steps([{ do: 'did', r: DONE, look: [] }]))).toContain('เปิดหน้านี้อีกครั้ง');
    expect(text(steps([{ do: 'did', r: { ...DONE, deals: 0, plans: 0 }, look: [] }]))).not.toContain('เปิดหน้านี้อีกครั้ง');
  });
  it('shows, folded, what 100,000 in two installments looks like in a file and what comes of it', () => {
    expect((h.match(/<details/g) || []).length).toBe(1);
    expect(h).not.toMatch(/<details[^>]* open/);
    expect(t).toContain('งวด 1 ยอดตามแผน งวด 1 ครบกำหนด งวด 2 ยอดตามแผน งวด 2 ครบกำหนด 50,000 31/1/2570 50,000 28/2/2570');
    expect(t).toContain('ค้างรับขึ้น 100,000 และ Cashflow ขึ้น ม.ค. 50,000 กับ ก.พ. 50,000');
  });
});

describe('when something goes wrong, or is under way', () => {
  it('a file that cannot be read: said at the top of the first step, by its name, with nothing to import', () => {
    const t = text(steps([{ do: 'unread', name: 'รายชื่อ.csv', err: 'ไม่พบคอลัมน์ชื่อลูกค้าในไฟล์นี้' }]));
    expect(t).toMatch(/^รายชื่อ\.csv \| ไม่พบคอลัมน์ชื่อลูกค้าในไฟล์นี้ เลือกไฟล์/);
    expect(t).not.toMatch(/นำเข้า \d/);
  });
  it('what else fails is said over the step it is at: before importing, after it, after an undo', async () => {
    const { file, plan } = await preview(csv([HEAD, TWO])), r: ImportResult = { ...DONE, years: ['2569'] };
    const err = { do: 'failed', err: 'ยกเลิกไม่สำเร็จ ลองอีกครั้ง' } as const;
    for (const acts of [[{ do: 'opened', file }], [{ do: 'did', r, look: [] }], [{ do: 'undid', r: { deals: 1, filled: 0, kept: 0 } }]] as ImpAct[][])
      expect(text(steps([...acts, err], plan))).toMatch(/^ยกเลิกไม่สำเร็จ ลองอีกครั้ง /);
  });
  it('while it reads or saves, nothing can be pressed or changed: no other file, year or tick', async () => {
    const S = await having([['NO.', 'ลูกค้า', 'FORECAST', 'ผล'], ['1', TWO[1], '100000', 'YES']]);
    const f = () => csv([HEAD, TWO, ['2', 'บริษัท ตัวอย่างสอง จำกัด', '8600', '8600', 'YES', '', '', '', '', ''], ['3', 'บริษัท ตัวอย่างสาม จำกัด', '5000', '', 'YES', '5000', '', '1/9/2569', '', '']], 'งานขาย.csv');
    const idle = await preview(f(), { S }), busy = await preview(f(), { S, busy: 'กำลังนำเข้า…' });
    expect((idle.h.match(/type="checkbox"/g) || []).length).toBe(2);
    expect(live(idle.h).length).toBeGreaterThanOrEqual(5);
    expect([live(busy.h), busy.t.includes('กำลังนำเข้า…')]).toEqual([[], true]);
    const { h } = await preview(csv([['NO.', 'ลูกค้า', 'FORECAST'], ['1', TWO[1], '100,000']]), { busy: 'กำลังสร้างไฟล์…' });
    expect([h.includes('ดาวน์โหลดไฟล์นี้พร้อมช่องงวดเงิน'), live(h)]).toEqual([true, []]);
    for (const acts of [[], [{ do: 'undid', r: { deals: 1, filled: 0, kept: 0 } }], [{ do: 'did', r: DONE, look: [] }]] as ImpAct[][]) {
      const x = steps([...acts, { do: 'busy', say: 'กำลังอ่านไฟล์…' }]);
      expect([live(x), text(x).includes('กำลังอ่านไฟล์…')]).toEqual([[], true]);
    }
  });
  it('an undo says what it took back; what it left is a warning, not a success', () => {
    const all = steps([{ do: 'undid', r: { deals: 3, filled: 0, kept: 0 } }]), some = steps([{ do: 'undid', r: { deals: 0, filled: 2, kept: 1 } }]);
    expect([text(all), text(some)]).toEqual([
      expect.stringContaining('ยกเลิกการนำเข้าแล้ว | ลบ 3 งาน'),
      expect.stringContaining('เอางวดที่เติมออก 2 งาน | อีก 1 งานยังมีงวดที่เติมไว้'),
    ]);
    expect([all.includes('t-warn'), some.includes('t-warn')]).toEqual([false, true]);
  });
});

describe('before anything is saved', () => {
  it('two installments with dates: the job, its plan and what will be owed', async () => {
    const { t, h, plan } = await preview(csv([HEAD, TWO]));
    expect(t).toContain('งานขาย_2569.csv');
    expect(t).toContain('เพิ่มใหม่ 1 งาน');
    expect(t).toContain('ปี 2569');
    expect(t).toContain('ตั้งให้ 1 งาน');
    expect(t).toContain('รวม 2 งวด');
    expect(t).toContain('ค้างรับ 100,000 บาท');
    expect(t).toContain('รับแล้ว 0 บาท');
    expect(importLabel(plan, true)).toBe('นำเข้า 1 งาน');
    expect(t).toContain('นำเข้า 1 งาน');
    // nothing to decide, nothing to look at, nothing missing: none of it is on the page
    expect(h).not.toContain('type="checkbox"');
    expect(h).not.toContain('<details');
    expect(t).not.toContain('มีอยู่แล้ว');
    expect(t).not.toContain('เลยกำหนด');
    expect(t).not.toContain('ไม่ได้อ่าน');
  });
  it('how many jobs come with ผู้ดูแลรอง, where any does', async () => {
    const people = (co: string) => csv([[...HEAD, 'ผู้ดูแลหลัก', 'ผู้ดูแลรอง'], [...TWO, 'สมชาย', co]]);
    expect((await preview(people('มาลี, วิชัย'))).t).toContain('ผู้ดูแลรอง ใส่ให้ 1 งาน');
    expect((await preview(people(''))).t).not.toContain('ผู้ดูแลรอง');
  });
  it('says how much of it is late and how much has no due date', async () => {
    const { t } = await preview(csv([HEAD, TWO, ['2', 'บริษัท ตัวอย่างสอง จำกัด', '30000', '', 'YES', '10000', '1/9/2569', '', '20000', '']]));
    expect(t).toContain('ค้างรับ 130,000 บาท');
    expect(t).toContain('เลยกำหนด 10,000');
    expect(t).toContain('ยังไม่มีวันครบกำหนด 20,000');
  });
  it('installments of a job without a result are a sum of their own, owed once it is YES', async () => {
    const { t } = await preview(csv([HEAD, TWO, ['2', 'บริษัท ตัวอย่างสอง จำกัด', '30000', '', '', '30000', '31/12/2569', '', '', '']]));
    expect(t).toContain('ค้างรับ 100,000 บาท');
    expect(t).toMatch(/รอผลการขาย 30,000 บาท จาก 1 งาน/);
    expect(t).toContain('เมื่อผลเป็น YES');
  });
  it('a file that says its year has no year to choose; one that does not, has', async () => {
    const yearly = [['ปี', ...HEAD], ['2568', ...TWO]];
    expect((await preview(csv(yearly))).h).not.toContain('aria-haspopup="listbox"');
    expect((await preview(csv(yearly))).t).toContain('ปี 2568');
    const { h, t } = await preview(csv([HEAD, TWO]));
    expect(h).toContain('aria-haspopup="listbox"');
    expect(t).toContain('ไฟล์นี้ไม่ได้บอกปี');
  });
  it('money without a day: one tick, on when the file dates other money, with how much it is about', async () => {
    const rows = [HEAD, ['1', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '50000', '50000', 'YES', '50000', '', '1/9/2569', '', ''], ['2', 'บริษัท ตัวอย่างสอง จำกัด', '8600', '8600', 'YES', '', '', '', '', '']];
    const a = await preview(csv(rows));
    expect((a.h.match(/type="checkbox"/g) || []).length).toBe(1);
    expect(a.h).toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
    expect(a.t).toContain('เงินที่ไม่มีวันที่รับ ใส่ไว้ก่อน ยังไม่นับว่ารับแล้ว');
    expect(a.t).toContain('1 งาน รวม 8,600 บาท');
    expect(a.t).toContain('รับแล้ว 50,000 บาท');
    expect(a.t).toContain('ค้างรับ 8,600 บาท');
    const b = await preview(csv(rows), { undated: 'got' });
    expect(b.h).not.toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
    expect(b.t).toContain('รับแล้ว 58,600 บาท');
  });
  it('that tick is about the jobs it adds: one that is here keeps what it has, whatever is ticked', async () => {
    const no = (n: string, client: string, sum: string) => [n, client, sum, sum, 'YES', '', '', '', '', ''], a = no('2', 'บริษัท ตัวอย่างสอง จำกัด', '8600'), b = no('3', 'บริษัท ตัวอย่างสาม จำกัด', '5000');
    const S = await having([HEAD, a]);
    expect((await preview(csv([HEAD, a, b]), { S })).t).toContain('1 งาน รวม 5,000 บาท');
    expect((await preview(csv([HEAD, a, b]))).t).toContain('2 งาน รวม 13,600 บาท');
    const { t, plan } = await preview(csv([HEAD, a, TWO]), { S });
    expect([plan.view.add, t.includes('เงินที่ไม่มีวันที่รับ')]).toEqual([1, false]);
  });
  it('a file that has no place for planned amounts and due dates: says so, and gives it back with them', async () => {
    const { t } = await preview(csv([['NO.', 'POTENTIAL CLIENT', 'FORECAST', 'ACTUAL', 'CLOSED DEAL', 'PAY1'], ['1', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '100,000', '40,000', '[2026-09-01] YES', '[2026-09-02] 40,000']]));
    expect(t).toContain('ไม่มียอดตามแผนกับวันครบกำหนด');
    expect(t).toContain('ดาวน์โหลดไฟล์นี้พร้อมช่องงวดเงิน');
    expect(t).toContain('ค้างรับ 60,000 บาท');
    expect(t).not.toContain('แผนชำระ');
    // a job paid as it was priced gets its plan from that, and the page says so
    const paid = await preview(csv([['NO.', 'POTENTIAL CLIENT', 'FORECAST', 'ACTUAL', 'CLOSED DEAL', 'PAY1'], ['1', 'บริษัท ตัวอย่างหนึ่ง จำกัด', '40,000', '40,000', '[2026-09-01] YES', '[2026-09-02] 40,000']]));
    expect(paid.t).toContain('ตั้งให้ 1 งาน รวม 1 งวด จากเงินที่รับแล้วในไฟล์');
  });
  it('a backup from before installments: says so, and where to set them, as it has no table to give back', async () => {
    const f = new File([JSON.stringify({ rows: [{ type: 'client', client: 'บริษัท ตัวอย่างหนึ่ง จำกัด', forecast: '50000', service: ['CFO'], progress: { 'CLOSED DEAL': { d: '2026-08-20', n: 'YES' } } }] })], 'สำรอง_2569.json');
    const { t } = await preview(f);
    expect(t).toContain('ไฟล์นี้ไม่มียอดตามแผนกับวันครบกำหนด');
    expect(t).toContain('ตั้งแผนชำระในแต่ละงานได้หลังนำเข้า');
    expect(t).not.toContain('ดาวน์โหลด');
  });
  it('jobs already here are left as they are; those that can get installments are one tick', async () => {
    const plain = [['NO.', 'ลูกค้า', 'FORECAST', 'ผล'], ['1', TWO[1], '100000', 'YES'], ['2', 'บริษัท ตัวอย่างสอง จำกัด', '30000', 'YES']];
    const S = await having(plain);
    const a = await preview(csv([HEAD, TWO, ['2', 'บริษัท ตัวอย่างสอง จำกัด', '30000', '', 'YES', '', '', '', '', ''], ['3', 'บริษัท ตัวอย่างสาม จำกัด', '5000', '', 'YES', '', '', '', '', '']]), { S });
    expect(a.t).toContain('เพิ่มใหม่ 1 งาน');
    expect(a.t).toContain('มีอยู่แล้ว 2 งาน');
    expect(a.t).toContain('เติมงวดให้งานที่มีอยู่แล้ว 1 งาน');
    expect(a.t).toContain('รวม 2 งวด');
    expect((a.h.match(/type="checkbox"/g) || []).length).toBe(1);
    // the button says both things it does, and only what it does
    expect(importLabel(a.plan, true)).toBe('นำเข้า 1 งาน และเติมงวด 1 งาน');
    expect(importLabel(a.plan, false)).toBe('นำเข้า 1 งาน');
    // unticked it stays there to tick again
    const b = await preview(csv([HEAD, TWO]), { S, fill: false });
    expect(b.t).toContain('เติมงวดให้งานที่มีอยู่แล้ว 1 งาน');
    expect(b.h).not.toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
  });
  it('jobs the team deleted are not called jobs that are here, also when there is nothing else in the file', async () => {
    const two = [HEAD, TWO, ['2', 'บริษัท ตัวอย่างสอง จำกัด', '30000', '', 'YES', '30000', '31/12/2569', '', '', '']];
    const S = await having(two, (s) => {
      const id = Object.values(s.deals).find((d) => d.client === TWO[1])!.id;
      delete s.deals[id];
      s.gone[id] = '2026-10-02T00:00:00Z';
    });
    const { t } = await preview(csv(two), { S });
    expect(t).toMatch(/มีอยู่แล้ว 1 งาน ทีมเคยลบ 1 งาน/);
    expect(t).toContain('ไม่มีงานใหม่ในไฟล์นี้ งานที่ทีมเคยลบ ระบบไม่นำกลับเข้ามา ถ้ายังต้องใช้ให้เพิ่มเอง');
    expect(t).not.toContain('ครบแล้ว');
  });
  it('a file of several years: split with |, and each row to look at says its year', async () => {
    const row = (y: string, no: string) => [y, no, 'บริษัท ตัวอย่างสอง จำกัด', '30000', '', 'YES', '15000', 'สิ้นเดือน', '', '15000', ''];
    const { t } = await preview(csv([['ปี', ...HEAD], row('2568', '15'), row('2569', '15')]));
    expect(t).toContain('ปี 2568 | 2569');
    expect(t).toMatch(/ปี 2568 \| NO\. 15 บริษัท ตัวอย่างสอง จำกัด .*ปี 2569 \| NO\. 15 บริษัท ตัวอย่างสอง จำกัด/);
    expect((await preview(csv([['ปี', ...HEAD], row('2568', '15')]))).t).not.toContain('ปี 2568 | NO.');
  });
  it('the file it shows is part of what a screen reader is told when it changes', async () => {
    const { h } = await preview(csv([HEAD, TWO]));
    expect(h).toMatch(/role="status"><span class="sr-only">ไฟล์ งานขาย_2569\.csv<\/span>/);
  });
  it('the button says what it does: only installments to fill in; nothing at all', async () => {
    const S = await having([['NO.', 'ลูกค้า', 'FORECAST', 'ผล'], ['1', TWO[1], '100000', 'YES']]);
    const a = await preview(csv([HEAD, TWO]), { S });
    expect(importLabel(a.plan, true)).toBe('เติมงวดให้ 1 งาน');
    expect(a.t).toContain('ยกเลิก เติมงวดให้ 1 งาน');
    expect(importLabel(a.plan, false)).toBe('');
    const all = await having([HEAD, TWO]);
    const b = await preview(csv([HEAD, TWO]), { S: all });
    expect(importLabel(b.plan, true)).toBe('');
    expect(b.t).toContain('งานในไฟล์นี้มีอยู่ในระบบครบแล้ว');
    expect(b.t).not.toMatch(/นำเข้า \d|เติมงวดให้/);
    expect(b.t).toContain('เลือกไฟล์อื่น');
  });
  it('rows somebody should look at: folded, each with its number, its client and why', async () => {
    const { h, t } = await preview(csv([HEAD, TWO, ['27', 'บริษัท ตัวอย่างสอง จำกัด', '30000', '', 'YES', '15000', 'สิ้นเดือน', '', '10000', '31/12/2569']]));
    expect((h.match(/<details/g) || []).length).toBe(1);
    expect(t).toContain('ดูงานที่ควรตรวจ 1 งาน');
    expect(t).toContain('NO. 27 บริษัท ตัวอย่างสอง จำกัด');
    expect(t).toContain('งวด 1 อ่านวันครบกำหนดไม่ได้ ("สิ้นเดือน")');
    expect(t).toContain('รวมทุกงวด 25,000 ไม่เท่ากับ FORECAST 30,000');
  });
  it('columns it does not read are named, the first few of many', async () => {
    const one = await preview(csv([[...HEAD, 'งวด 1 หมายเหตุ'], [...TWO, 'โอน']]));
    expect(one.t).toContain('คอลัมน์ที่ไม่ได้อ่าน: งวด 1 หมายเหตุ');
    const many = Array.from({ length: 9 }, (_, i) => 'ช่องของทีม ' + (i + 1));
    const nine = await preview(csv([[...HEAD, ...many], [...TWO, ...many]]));
    expect(nine.t).toContain('ช่องของทีม 6 และอีก 3 คอลัมน์');
    expect(nine.t).not.toContain('ช่องของทีม 7');
  });
  it('an account that may not set installments is told so', async () => {
    const { t } = await preview(csv([HEAD, TWO]), { may: false });
    expect(t).toContain('บัญชีนี้ตั้งแผนชำระไม่ได้');
    expect(t).not.toContain('ตั้งให้ 1 งาน');
  });
  it('no middle dot and no arrow in anything it says', async () => {
    const { t } = await preview(csv([[...HEAD, 'งวด 1 หมายเหตุ'], [...TWO, 'โอน'], ['27', 'บริษัท ตัวอย่างสอง จำกัด', '30000', '9', 'YES', '15000', 'x', 'y', '10000', '', '']]));
    for (const c of [0xb7, 0x2190, 0x2192, 0x2713, 0x2715]) expect(t).not.toContain(String.fromCodePoint(c));
  });
});

describe('after it', () => {
  const done = (over: Partial<ImportResult> = {}, o: { look?: ImpPlan['view']['look']; cash?: boolean } = {}) => steps([{ do: 'did', r: { ...DONE, ...over }, look: o.look || [] }], null, o.cash ?? true);
  it('says what came in, and leads to the table and to Cashflow', () => {
    const t = text(done());
    expect(t).toContain('เพิ่ม 221 งาน');
    expect(t).toContain('ตั้งแผนชำระ 98 งาน');
    expect(t).toContain('ข้าม 5 งานที่มีอยู่แล้ว');
    expect(t).toContain('เชื่อมกับบริษัทในทะเบียน 150 งาน');
    expect(t).toContain('ดูตารางปี 2569');
    expect(t).toContain('ดู Cashflow');
    expect(t).toContain('ยกเลิกการนำเข้านี้');
    expect(text(done({}, { cash: false }))).not.toContain('Cashflow');
  });
  it('rows left out: those that are here, and those the team deleted; not those it gave installments', () => {
    expect(text(done({ skipped: 9, gone: 2, filled: 3 }))).toContain('ข้าม 4 งานที่มีอยู่แล้ว | ข้าม 2 งานที่ทีมเคยลบ | เชื่อมกับบริษัทในทะเบียน 150 งาน');
    expect(text(done({ deals: 0, skipped: 2, gone: 2, plans: 0, linked: 0 }))).toMatch(/^ไม่มีงานใหม่ในไฟล์นี้ ข้าม 2 งานที่ทีมเคยลบ ดู/);
  });
  it('a table button for each year of the file', () => {
    const t = text(done({ years: ['2568', '2569'] }));
    expect(t).toContain('ดูตารางปี 2568');
    expect(t).toContain('ดูตารางปี 2569');
  });
  it('installments given to jobs that were here can be undone too', () => {
    const t = text(done({ deals: 0, skipped: 98, plans: 0, linked: 0, filled: 98 }));
    expect(t).toContain('เติมงวดให้งานเดิม 98 งาน');
    expect(t).not.toContain('เพิ่ม 0');
    expect(t).not.toContain('เชื่อมกับบริษัทในทะเบียน');
    expect(t).toContain('ยกเลิกการนำเข้านี้');
  });
  it('keeps the rows to look at, and says which clients need their company chosen', () => {
    const h = done({ ambiguous: 3 }, { look: [{ no: '27', client: 'บริษัท ตัวอย่างสอง จำกัด', year: '2569', text: ['งวด 1 มีวันครบกำหนดแต่ไม่มียอด'] }] }), t = text(h);
    expect(t).toContain('ดูงานที่ควรตรวจ 1 งาน');
    expect(t).toContain('งวด 1 มีวันครบกำหนดแต่ไม่มียอด');
    expect(t).toContain('3 งานมีบริษัทชื่อเดียวกันหลายแห่งในทะเบียน');
  });
});
