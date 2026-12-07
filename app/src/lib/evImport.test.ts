/**
 * นำเข้าผู้สมัครจาก Excel (owner, Dec 2569: "รายชื่อเข้าระบบ อยากให้แนบ excel ได้ด้วย แนบเข้าไปแล้วขึ้นในระบบเลย"):
 * a list from the registration Google Form or the team's own sheet, read column by column, every row judged, then
 * registered one order per company.
 */
import { describe, expect, it } from 'vitest';
import { checkRows, emailOf, fieldOf, guessMap, headerRow, mapMiss, phoneOf, planOrders, readRows, rowCounts, IMP_TEMPLATE_HEAD } from './evImport';
import { sheetGrid, sheetNames } from './registryXlsx';
import { csvGrid, parseCsv } from './sales';
import { xlsxBytes } from './xlsx';
import type { Order } from './event';

const g = (rows: string[][]) => rows.map((cells, i) => ({ rowNo: i + 1, cells }));

describe('which column is which', () => {
  it('the registration Google Form\'s headers: the prefix, the name (Thai and English), the phone, the e-mail address, the company and the position', () => {
    const head = ['ประทับเวลา', 'คำนำหน้าชื่อ', 'ชื่อ-นามสกุล', 'ชื่อ-นามสกุล (ภาษาอังกฤษ)', 'เบอร์โทรศัพท์มือถือ', 'ที่อยู่อีเมล', 'ชื่อบริษัท', 'ที่อยู่บริษัท', 'ตำแหน่ง'];
    expect(guessMap(head)).toEqual({ pre: 1, name: 2, en: 3, phone: 4, email: 5, company: 6, role: 8 });
  });
  it('English headers, and a column only about the company\'s address or tax id is none of them', () => {
    expect(guessMap(['Full name', 'Email Address', 'Mobile', 'Company', 'Position'])).toEqual({ name: 0, email: 1, phone: 2, company: 3, role: 4 });
    expect([fieldOf('ที่อยู่บริษัท'), fieldOf('เลขประจำตัวผู้เสียภาษี'), fieldOf('รหัสบริษัท (GCC)'), fieldOf('Timestamp'), fieldOf('')]).toEqual([null, null, null, null, null]);
    expect([fieldOf('อีเมลบริษัท'), fieldOf('เบอร์โทรบริษัท'), fieldOf('ชื่อ - นามสกุล')]).toEqual(['email', 'phone', 'name']);
  });
  it('ชื่อ and นามสกุล in two columns when there is no whole-name column', () => {
    expect(guessMap(['ชื่อ', 'นามสกุล', 'เบอร์'])).toEqual({ first: 0, last: 1, phone: 2 });
    expect(guessMap(['ชื่อ-นามสกุล', 'ชื่อ', 'อีเมล'])).toEqual({ name: 0, email: 2 });
  });
  it('the header row under a title line', () => {
    expect(headerRow([['รายชื่อผู้สมัคร รุ่น 1'], [], ['ลำดับ', 'ชื่อ-นามสกุล', 'เบอร์มือถือ', 'อีเมล']])).toBe(2);
    expect(headerRow([['ชื่อ-นามสกุล', 'อีเมล'], ['สมชาย', 'a@b.co']])).toBe(0);
  });
  it('a name and a phone or an e-mail column are needed before any row is read', () => {
    expect(mapMiss({})).toEqual(['คอลัมน์ชื่อ - นามสกุล', 'คอลัมน์เบอร์มือถือหรืออีเมล']);
    expect(mapMiss({ first: 0, email: 2 })).toEqual([]);
  });
});

describe('each row as it will be registered', () => {
  it('a phone as Excel keeps it: the dropped 0 back, +66, two numbers in one cell, a number in E notation', () => {
    expect(['812345678', '+66 81 234 5678', '081-234-5678, 02-111-2222', '8.12345678E8', '', 'a@b.co'].map(phoneOf)).toEqual(['0812345678', '0812345678', '0812345678', '0812345678', '', '']);
    expect([emailOf(' Somchai@Example.COM '), emailOf('a@b.co; c@d.co')]).toEqual(['somchai@example.com', 'a@b.co']);
  });
  it('a prefix written into the name goes to คำนำหน้า; คุณ is dropped; "-" for a company is no company; blank rows are left out', () => {
    const grid = g([
      ['ชื่อ-นามสกุล', 'เบอร์', 'บริษัท'],
      ['นายสมชาย  ใจดี', '0811111111', 'บริษัท เอ จำกัด'],
      ['น.ส. สมหญิง ดีมาก', '0822222222', '-'],
      ['คุณวิชัย เก่ง', '0833333333', ''],
      ['', '', ''],
      ['นางนวล สวย', '0844444444', ''],
    ]);
    const rows = readRows(grid, 0, guessMap(grid[0].cells));
    expect(rows.map((r) => [r.line, r.pre, r.name, r.company])).toEqual([
      [2, 'นาย', 'สมชาย ใจดี', 'บริษัท เอ จำกัด'],
      [3, 'นางสาว', 'สมหญิง ดีมาก', ''],
      [4, '', 'วิชัย เก่ง', ''],
      [6, '', 'นางนวล สวย', ''], // นาง joined to the name is a name, not a prefix
    ]);
  });
  it('ชื่อ and นามสกุล from two columns, with the prefix from its own column', () => {
    const grid = g([['คำนำหน้า', 'ชื่อ', 'นามสกุล', 'อีเมล'], ['นาง', 'มาลี', 'ศรีสุข', 'malee@x.co']]);
    expect(readRows(grid, 0, guessMap(grid[0].cells))).toMatchObject([{ pre: 'นาง', name: 'มาลี ศรีสุข', email: 'malee@x.co' }]);
  });
});

describe('every row judged before anything is added', () => {
  const run: Order[] = [{
    id: 'o1', payer: 'บริษัท เดิม จำกัด', juristic: true, gcc: '', amount: 0, doc: '', pay: 'reg', wht: 'later', src: '', consent: { course: true, news: false, sales: false },
    people: [{ name: 'คนเดิม มีแล้ว', en: '', role: '', table: null, phone: '0899999999', email: 'old@x.co' }],
  } as Order];
  const rows = (cells: string[][]) => checkRows(readRows(g([['ชื่อ-นามสกุล', 'เบอร์', 'อีเมล', 'บริษัท'], ...cells]), 0, { name: 0, phone: 1, email: 2, company: 3 }), run);

  it('ready; in the run already (by the phone\'s last 9 digits or the e-mail); twice in the file; missing what check-in needs', () => {
    const r = rows([
      ['ก หนึ่ง', '081-111-1111', '', 'บริษัท เอ'],
      ['ข สอง', '+66 89 999 9999', '', ''],
      ['ค สาม', '', 'OLD@x.co', ''],
      ['ง สี่', '0811111111', '', ''],
      ['', '0822222222', '', ''],
      ['ฉ หก', '', '', 'บริษัท เอ'],
      ['ช เจ็ด', '1234', 'not-an-email', ''],
    ]);
    expect(r.map((x) => [x.line, x.st, x.why])).toEqual([
      [2, 'ok', ''],
      [3, 'dup', 'มีในรุ่นแล้ว: คนเดิม มีแล้ว (บริษัท เดิม จำกัด)'],
      [4, 'dup', 'มีในรุ่นแล้ว: คนเดิม มีแล้ว (บริษัท เดิม จำกัด)'],
      [5, 'twice', 'ซ้ำกับแถว 2'],
      [6, 'bad', 'ยังขาด ชื่อ'],
      [7, 'bad', 'ยังขาด เบอร์หรืออีเมล'],
      [8, 'bad', 'ยังขาด เบอร์หรืออีเมลที่อ่านได้'],
    ]);
    expect(rowCounts(r)).toEqual({ ok: 1, dup: 2, twice: 1, bad: 3 });
  });
  it('a phone or an e-mail that does not read is left out when the other one does, and the row says so', () => {
    const [a, b] = rows([['ก หนึ่ง', '0811111111', 'bad@', ''], ['ข สอง', '12', 'b@x.co', '']]);
    expect([a.st, a.email, a.why, b.st, b.phone, b.why]).toEqual(['ok', '', 'ไม่ใส่อีเมล (รูปแบบไม่ถูก)', 'ok', '', 'ไม่ใส่เบอร์ (อ่านไม่ได้)']);
  });
});

describe('the ready rows as registrations', () => {
  const ok = (name: string, company: string, n: number) => ({ line: n, pre: '', name, phone: '08' + String(n).padStart(8, '0'), email: '', company, role: '', en: '', st: 'ok' as const, why: '' });
  it('one order per company (its spelling\'s case and spaces aside), each person without a company paying alone; the amount at the price per person', () => {
    const p = planOrders([ok('ก', 'บริษัท เอ จำกัด', 2), ok('ข', '', 3), ok('ค', 'บริษัท  เอ จำกัด', 4), { ...ok('ง', 'บริษัท บี', 5), st: 'dup' }], 4000);
    expect(p.map((o) => [o.payer, o.juristic, o.people.map((x) => x.name), o.amount])).toEqual([
      ['บริษัท เอ จำกัด', true, ['ก', 'ค'], 8000],
      ['ข', false, ['ข'], 4000],
    ]);
    expect(p[0].people[0]).toEqual({ name: 'ก', role: '', en: '', table: null, phone: '0800000002' });
  });
  it('a company of more than 60 in more than one order (one order holds 60 at most)', () => {
    const p = planOrders(Array.from({ length: 61 }, (_, i) => ok('คน ' + i, 'บริษัท ใหญ่', i + 2)), 100);
    expect(p.map((o) => o.people.length)).toEqual([60, 1]);
  });
});

describe('the files it reads', () => {
  it('an .xlsx: its sheets, and a sheet\'s rows with their row numbers (a phone typed as a number keeps its digits)', async () => {
    const bytes = await xlsxBytes([
      { name: 'สรุป', head: ['หัวข้อ'], rows: [['ยอด']] },
      { name: 'รายชื่อ', head: IMP_TEMPLATE_HEAD, rows: [['นาย', 'สมชาย ใจดี', 812345678, 'a@b.co', 'บริษัท เอ', '', ''], [], ['', 'สมหญิง ดี', '0822222222', '', '', '', '']] },
    ]);
    expect(await sheetNames(bytes)).toEqual(['สรุป', 'รายชื่อ']);
    const grid = await sheetGrid(bytes, 'รายชื่อ');
    expect(grid.map((r) => r.rowNo)).toEqual([1, 2, 4]);
    const rows = readRows(grid, headerRow(grid.map((r) => r.cells)), guessMap(grid[0].cells));
    expect(rows.map((r) => [r.line, r.pre, r.name, r.phone, r.company])).toEqual([[2, 'นาย', 'สมชาย ใจดี', '0812345678', 'บริษัท เอ'], [4, '', 'สมหญิง ดี', '0822222222', '']]);
  });
  it('a .csv: its lines as rows, blank lines kept so a row\'s number is its line (parseCsv still skips them)', () => {
    const text = 'ชื่อ-นามสกุล,เบอร์\n\nสมชาย,"081-111-1111"\n';
    expect(csvGrid(text)).toEqual([['ชื่อ-นามสกุล', 'เบอร์'], [''], ['สมชาย', '081-111-1111']]);
    expect(parseCsv(text)).toEqual([{ 'ชื่อ-นามสกุล': 'สมชาย', 'เบอร์': '081-111-1111' }]);
  });
});
