/**
 * The team lead's daily TGO file (workbook sheet "องค์กร CFO"): its certificates read as the feed's rows are, and the phone,
 * e-mail, web, LINE and Facebook of the organisations it found. Every company, number and address here is made up.
 */
import { describe, expect, it } from 'vitest';
import { xlsxBlob, type XCell } from './xlsx';
import {
  addContacts, contactKeys, emailKey, lineHref, phoneKey, phoneText, planTgoFile, readTgoFile, relatedNames, socialHref, takenOut, type FileCtx, type FileRow, type HeldContact,
} from './tgoFile';
import { SHEET_FILE } from './registryXlsx';
import { toTgoFileRec } from './tgoSync';

const HEAD = [
  'ลำดับบนเว็บ อบก.', 'เลขที่ใบรับรอง', 'ปีงบประมาณ', 'ชื่อ/กิจกรรมที่ขอรับรอง', 'บริษัท/องค์กร', 'จังหวัด',
  'สัดส่วนประเภทที่ 1 - Scope 1 ทางตรง (%)', 'สัดส่วนประเภทที่ 2 - Scope 2 พลังงานทางอ้อม (%)', 'สัดส่วนประเภทที่ 3 - Scope 3 ทางอ้อมอื่นๆ (%)',
  'อุตสาหกรรม', 'ขนาดอุตสาหกรรม', 'ที่อยู่', 'วันที่อนุมัติ (พ.ศ.)', 'วันที่หมดอายุ (พ.ศ.)', 'รหัสอ้างอิงบนเว็บ', 'ดึงข้อมูลเมื่อ',
  'เว็บไซต์', 'เบอร์ 1', 'ที่มาเบอร์ 1', 'เบอร์ 2', 'ที่มาเบอร์ 2', 'อีเมล 1', 'ที่มาอีเมล 1', 'อีเมล 2', 'ที่มาอีเมล 2', 'LINE', 'Facebook/IG', 'สถานะข้อมูลติดต่อ',
];
const BASE: Record<string, XCell> = {
  'เลขที่ใบรับรอง': 'TGO CFO FY27-901', 'ปีงบประมาณ': 'FY27', 'ชื่อ/กิจกรรมที่ขอรับรอง': 'ผลิตของตัวอย่าง', 'บริษัท/องค์กร': 'บริษัท ตัวอย่างหนึ่ง จำกัด (00000)', 'จังหวัด': 'กรุงเทพฯ',
  'สัดส่วนประเภทที่ 1 - Scope 1 ทางตรง (%)': 0.06, 'สัดส่วนประเภทที่ 2 - Scope 2 พลังงานทางอ้อม (%)': 0.27, 'สัดส่วนประเภทที่ 3 - Scope 3 ทางอ้อมอื่นๆ (%)': 99.67,
  'อุตสาหกรรม': 'อาหาร', 'ขนาดอุตสาหกรรม': 'ใหญ่', 'ที่อยู่': '1 ถนนตัวอย่าง แขวงตัวอย่าง เขตตัวอย่าง กรุงเทพฯ 10110',
  'วันที่อนุมัติ (พ.ศ.)': '23/12/2569', 'วันที่หมดอายุ (พ.ศ.)': '22/12/2570', 'รหัสอ้างอิงบนเว็บ': '99901', 'ดึงข้อมูลเมื่อ': '25/12/2569 12:16', 'สถานะข้อมูลติดต่อ': 'ยังไม่ค้น',
};
const CONTACT: Record<string, XCell> = {
  'เว็บไซต์': 'https://www.example.com', 'เบอร์ 1': '+66 (0) 2000 1234', 'ที่มาเบอร์ 1': 'เว็บบริษัท: www.example.com', 'เบอร์ 2': '038-000-123', 'ที่มาเบอร์ 2': 'เว็บหางาน: jobs.example.com',
  'อีเมล 1': 'Sales@Example.com', 'ที่มาอีเมล 1': 'เว็บบริษัท: www.example.com', 'LINE': '@example', 'Facebook/IG': 'https://www.facebook.com/example', 'สถานะข้อมูลติดต่อ': 'พบ',
};
async function file(rows: Record<string, XCell>[], head = HEAD, name = SHEET_FILE) {
  const blob = await xlsxBlob([{ name, head, rows: rows.map((r) => head.map((h) => r[h] ?? null)) }, { name: 'สรุปรายวัน', head: ['วันที่'], rows: [] }]);
  return new Uint8Array(await blob.arrayBuffer());
}

describe('phone numbers', () => {
  it('reads one number however it is written: country code, brackets, a range or an extension after it', () => {
    for (const s of ['02-000-1234', '0-2000-1234', '+66 2000 1234', '+66 (0) 2000 1234', '+66(0)2-000-1234', '(02) 000 1234', '0-2000-1234-9', '02 000 1234 ต่อ 55', '66)2000-1234']) expect(phoneKey(s), s).toBe('020001234');
    for (const s of ['081-000-1234', '0810001234', '+66 81 000 1234', '08-1000-1234']) expect(phoneKey(s), s).toBe('0810001234');
    for (const s of ['038-000-123', '+66 38 000 123', '038000123']) expect(phoneKey(s), s).toBe('038000123');
  });
  it('takes nothing that is not a whole Thai number', () => {
    for (const s of ['', '1234', '02-000-12', 'ไม่มี', '+1 202 555 0100', '00000000000']) expect(phoneKey(s), s).toBe('');
  });
  it('writes them one way', () => {
    expect(phoneText('020001234')).toBe('02-000-1234');
    expect(phoneText('038000123')).toBe('038-000-123');
    expect(phoneText('0810001234')).toBe('081-000-1234');
  });
  it('finds every number a company already has, whatever separates them', () => {
    expect(contactKeys.phones('0-2000-1234, 0-2000-1235 | 081-0001234')).toEqual(['020001234', '020001235', '0810001234']);
    expect(contactKeys.phones('')).toEqual([]);
  });
  it('compares e-mails without their case, and takes only a whole address', () => {
    expect(emailKey(' Sales@Example.com ')).toBe('sales@example.com');
    expect(emailKey('sales@example')).toBe('');
    expect(emailKey('a@example.com b@example.com')).toBe('');
  });
});

describe('reading the file', () => {
  it('reads a certificate by its header names, in any order, as the feed gives it', async () => {
    const f = await readTgoFile(await file([BASE], [...HEAD].reverse()));
    expect(f.pulled).toBe('2026-12-25');
    expect(f.rows).toHaveLength(1);
    expect(f.rows[0]).toMatchObject({
      rowNo: 2, ct: null,
      it: {
        id: '99901', cert: 'TGO CFO FY27-901', act: 'ผลิตของตัวอย่าง', org: 'บริษัท ตัวอย่างหนึ่ง จำกัด (00000)', branch: '', prov: 'กรุงเทพมหานคร', changwat: 'กรุงเทพมหานคร', fy: 'FY27',
        apBE: '23/12/2569', exBE: '22/12/2570', ap: '2026-12-23', ex: '2027-12-22', ind: 'อาหาร', size: 'ใหญ่', zip: '10110', s1: 0.0006, s2: 0.0027, s3: 0.9967,
      },
    });
  });
  it('a share that is not there stays empty, and a branch number in the name is the branch', async () => {
    const f = await readTgoFile(await file([{ ...BASE, 'บริษัท/องค์กร': 'บริษัท ตัวอย่างหนึ่ง จำกัด (0065)', 'สัดส่วนประเภทที่ 1 - Scope 1 ทางตรง (%)': null }]));
    expect(f.rows[0].it).toMatchObject({ branch: '0065', s1: null, s2: 0.0027 });
  });
  it('reads the contacts of a row whose search found them, each with where it came from', async () => {
    const f = await readTgoFile(await file([{ ...BASE, ...CONTACT }]));
    expect(f.rows[0].ct).toEqual({
      phones: [{ v: '02-000-1234', src: 'เว็บบริษัท' }, { v: '038-000-123', src: 'เว็บหางาน' }],
      emails: [{ v: 'Sales@Example.com', src: 'เว็บบริษัท' }],
      web: 'https://www.example.com', line: '@example', fb: 'https://www.facebook.com/example',
    });
  });
  it('takes no contact from a row that a person still has to look at, or was not searched', async () => {
    const f = await readTgoFile(await file([{ ...BASE, ...CONTACT, 'สถานะข้อมูลติดต่อ': 'ต้องให้คนดู' }, { ...BASE, ...CONTACT, 'สถานะข้อมูลติดต่อ': 'ยังไม่ค้น' }]));
    expect(f.rows.map((r) => r.ct)).toEqual([null, null]);
  });
  it('leaves out a link that is not what its column is for, and a number twice in one row', async () => {
    const bad = { ...BASE, ...CONTACT, LINE: 'https://evil.example/line', 'Facebook/IG': 'javascript:alert(1)', 'เว็บไซต์': 'javascript:alert(1)', 'เบอร์ 2': '0-2000-1234', 'อีเมล 1': 'not an address' };
    const f = await readTgoFile(await file([bad]));
    expect(f.rows[0].ct).toEqual({ phones: [{ v: '02-000-1234', src: 'เว็บบริษัท' }], emails: [], web: '', line: '', fb: '' });
  });
  it('a file from before the contact columns is read for its certificates', async () => {
    const f = await readTgoFile(await file([BASE], HEAD.slice(0, 16)));
    expect(f.rows[0].ct).toBeNull();
  });
  it('skips a row without a number or a name, and says how many', async () => {
    const f = await readTgoFile(await file([BASE, { ...BASE, 'เลขที่ใบรับรอง': '' }, { ...BASE, 'บริษัท/องค์กร': null }]));
    expect(f.rows).toHaveLength(1);
    expect(f.skipped).toBe(2);
  });
  it('keeps a row whose date is missing or unreadable, with that date empty, as the feed does', async () => {
    const f = await readTgoFile(await file([{ ...BASE, 'วันที่หมดอายุ (พ.ศ.)': '18/07/761' }, { ...BASE, 'วันที่อนุมัติ (พ.ศ.)': null, 'วันที่หมดอายุ (พ.ศ.)': null }]));
    expect(f.rows.map((r) => [r.it.ap, r.it.ex])).toEqual([['2026-12-23', ''], ['', '']]);
    expect(f.skipped).toBe(0);
  });
  it('names the columns a file lacks', async () => {
    await expect(readTgoFile(await file([BASE], HEAD.filter((h) => h !== 'รหัสอ้างอิงบนเว็บ')))).rejects.toThrow('"รหัสอ้างอิงบนเว็บ"');
  });
});

/** A held contact: nothing unless given. */
const held = (o: Partial<HeldContact> = {}): HeldContact => ({ phone: '', email: '', web: '', line: '', fb: '', gone: [], ...o });
const src = (v: string, s = 'เว็บบริษัท') => ({ v, src: s });

describe('adding to what a company has', () => {
  const file1 = { phones: [src('02-000-1234'), src('038-000-123', 'เว็บหางาน')], emails: [src('sales@example.com')], web: 'https://www.example.com', line: '@example', fb: 'https://www.facebook.com/example' };
  it('fills what is empty', () => {
    expect(addContacts(held(), file1)).toEqual({
      phone: '02-000-1234 | 038-000-123', email: 'sales@example.com', web: 'https://www.example.com', line: '@example', fb: 'https://www.facebook.com/example',
      src: { '020001234': 'เว็บบริษัท', '038000123': 'เว็บหางาน', 'sales@example.com': 'เว็บบริษัท' }, f: ['phone', 'email', 'web', 'line', 'fb'],
    });
  });
  it('puts a new number after the ones the team has, and replaces none', () => {
    const r = addContacts(held({ phone: '0-2000-9999', web: 'www.team.example', line: '@team' }), file1)!;
    expect(r.phone).toBe('0-2000-9999 | 02-000-1234 | 038-000-123');
    expect(r).toMatchObject({ web: 'www.team.example', line: '@team', f: ['phone', 'email', 'fb'] });
  });
  it('knows a number the team wrote another way', () => {
    const r = addContacts(held({ phone: '+66 2 000 1234 ต่อ 9', email: 'SALES@example.com', web: 'x', line: 'x', fb: 'x' }), file1)!;
    expect(r).toMatchObject({ phone: '+66 2 000 1234 ต่อ 9 | 038-000-123', email: 'SALES@example.com', f: ['phone'] });
  });
  it('adds nothing a person took out', () => {
    expect(addContacts(held({ gone: ['020001234', '038000123', 'sales@example.com', 'web', 'line', 'fb'] }), file1)).toBeNull();
  });
  it('is null when there is nothing new', () => {
    expect(addContacts(held({ phone: '02-000-1234 | 038-000-123', email: 'sales@example.com', web: 'a', line: 'b', fb: 'c' }), file1)).toBeNull();
  });
});

describe('what a person takes out of a company\'s contacts', () => {
  const v = (o: Partial<HeldContact>) => ({ phone: '', email: '', web: '', line: '', fb: '', ...o });
  it('is each number and address that is no longer there, and each field left empty', () => {
    const from = v({ phone: '02-000-1234 | 038-000-123', email: 'a@example.com, b@example.com', web: 'https://www.example.com', line: '@example', fb: 'x' });
    expect(takenOut(from, v({ phone: '0-2000-1234', email: 'B@example.com', web: 'www.example.com', fb: 'x' }))).toEqual(['038000123', 'a@example.com', 'line']);
  });
  it('is nothing when the same values are written another way, or added to', () => {
    expect(takenOut(v({ phone: '0-2000-1234' }), v({ phone: '+66 2 000 1234 | 081-000-1234', email: 'a@example.com' }))).toEqual([]);
  });
});

describe('links to open', () => {
  it('a LINE id opens its page, a link opens as it is, and anything else opens nothing', () => {
    expect(lineHref('@example')).toBe('https://line.me/R/ti/p/%40example');
    expect(lineHref('https://lin.ee/AbCd12')).toBe('https://lin.ee/AbCd12');
    for (const s of ['', 'javascript:alert(1)', 'https://evil.example/@x', 'example']) expect(lineHref(s), s).toBe('');
  });
  it('a Facebook or Instagram page opens as a secure link, typed with or without https', () => {
    expect(socialHref('https://www.facebook.com/example')).toBe('https://www.facebook.com/example');
    expect(socialHref('facebook.com/example')).toBe('https://facebook.com/example');
    expect(socialHref('http://instagram.com/example')).toBe('https://instagram.com/example');
    for (const s of ['', 'javascript:alert(1)//facebook.com/', 'https://facebook.com.evil.example/x', 'เพจตัวอย่าง']) expect(socialHref(s), s).toBe('');
  });
});

describe('the record of the last file', () => {
  it('reads the team\'s record, and nothing that is not one', () => {
    const r = { d: '2026-12-25', at: '2026-12-26T08:00:00.000Z', by: 'หมิว', a: 1, p: 2, c: 3 };
    expect(toTgoFileRec({ ...r, extra: 1 })).toEqual(r);
    for (const x of [null, 1, {}, { ...r, d: '25/12/2569' }, { ...r, at: 5 }]) expect(toTgoFileRec(x)).toBeNull();
    expect(toTgoFileRec({ d: r.d, at: r.at })).toEqual({ d: r.d, at: r.at, by: '', a: 0, p: 0, c: 0 });
  });
});

describe('names that belong together', () => {
  it('a branch, a plant or a group shares how its name starts', () => {
    expect(relatedNames(['บริษัท ตัวอย่างไพพ์ จำกัด (มหาชน)', 'บริษัท ตัวอย่างไพพ์ จำกัด (มหาชน) มหาชัย 2'])).toBe(true);
    expect(relatedNames(['บริษัท แป้งตัวอย่าง จำกัด', 'บริษัท แป้งตัวอย่าง จำกัด และเอสเอ็มเอส จำกัด', 'แป้งตัวอย่าง'])).toBe(true);
  });
  it('a unit is its organisation, and a cold store is its company', () => {
    expect(relatedNames(['สายงานตัวอย่าง ธนาคารทดสอบไทย (00000)', 'อื่นๆ ธนาคารทดสอบไทย (สำนักงานใหญ่ และสำนักงานภาค)'])).toBe(true);
    expect(relatedNames(['บริษัท ตัวอย่างซี คอร์ปอเรชั่น จำกัด (มหาชน)', 'บริษัท ห้องเย็นตัวอย่างซีฟู้ด (สุราษฎร์ธานี) จำกัด'])).toBe(true);
  });
  it('companies of different names are not taken for one', () => {
    expect(relatedNames(['บริษัท ทดสอบ เคมีคอล จำกัด', 'บริษัท กระจกจำลอง จำกัด'])).toBe(false);
    expect(relatedNames(['บริษัท ตัวอย่างไพพ์ จำกัด', 'บริษัท ตัวอย่างไพพ์ จำกัด (1)', 'บริษัท กระจกจำลอง จำกัด'])).toBe(false);
    expect(relatedNames(['ธนาคารหนึ่งตัวอย่าง จำกัด (มหาชน)', 'ธนาคารสองจำลอง จำกัด (มหาชน)'])).toBe(false);
    expect(relatedNames(['บริษัท เอบี จำกัด', 'บริษัท กระจกเอบีซี จำกัด'])).toBe(false);
  });
});

describe('the plan', () => {
  let n = 0;
  const R = (org: string, id: string, ct: Partial<NonNullable<FileRow['ct']>> | null = null): FileRow => ({
    rowNo: ++n + 1, ct: ct && { phones: [], emails: [], web: '', line: '', fb: '', ...ct },
    it: { id, cert: 'C-' + id, org, act: '', branch: '', prov: '', apBE: '', exBE: '', ap: '2026-12-23', ex: '2027-12-22', fy: 'FY27' },
  });
  /** Companies 1 หนึ่ง, 2 สอง, and two rows (3, 4) of one name; certificates 11 (of company 1) and 12 (waiting) are known. */
  const NAMES: Record<number, string> = { 1: 'บริษัท ตัวอย่างหนึ่ง จำกัด', 2: 'บริษัท ทดสอบสอง จำกัด', 3: 'บริษัท ซ้ำกัน จำกัด', 4: 'บริษัท ซ้ำกัน จำกัด' };
  const ctx = (contacts: Record<number, HeldContact> = {}): FileCtx => ({
    known: (it) => ['11', '12', '14'].includes(it.id),
    heldCo: (it) => (it.id === '11' ? 1 : it.id === '14' ? 2 : null),
    byName: (org) => Object.keys(NAMES).map(Number).filter((id) => NAMES[id] === org),
    name: (co) => NAMES[co],
    contact: (co) => contacts[co] ?? held(),
  });
  it('a new certificate of the one company with its name goes straight in; the others wait for a person', () => {
    const p = planTgoFile([R(NAMES[1], '11'), R(NAMES[1], '12'), R(NAMES[2], '21'), R(NAMES[3], '22'), R('บริษัท ไม่มีในระบบ จำกัด', '23')], ctx());
    expect(p.known).toBe(2);
    expect(p.accept.map((a) => [a.row.it.id, a.co])).toEqual([['21', 2]]);
    expect(p.wait.map((r) => r.it.id)).toEqual(['22', '23']);
  });
  it('a certificate without a number or a date waits for a person, whichever company has its name', () => {
    const dash = R(NAMES[2], '24'), open = R(NAMES[2], '25');
    dash.it.cert = '-';
    open.it.ex = '';
    const p = planTgoFile([dash, open], ctx());
    expect(p.accept).toEqual([]);
    expect(p.wait.map((r) => r.it.id)).toEqual(['24', '25']);
  });
  it('one certificate written twice in the file is taken once', () => {
    const p = planTgoFile([R(NAMES[2], '21'), { ...R(NAMES[2], '21') }], ctx());
    expect(p.accept).toHaveLength(1);
    expect(p.known).toBe(0);
  });
  it('gives a company the contacts of all its rows once: by the certificate it holds, else by its name', () => {
    const p = planTgoFile([
      R('ชื่อบนใบ สะกดไม่เหมือน', '11', { phones: [src('02-000-1234')], emails: [src('a@example.com')] }),
      R(NAMES[1], '12', { phones: [src('+66 2000 1234'), src('038-000-123')], line: '@example' }),
    ], ctx());
    expect(p.contacts).toHaveLength(1);
    expect(p.contacts[0]).toMatchObject({ co: 1, name: NAMES[1], to: { phone: '02-000-1234 | 038-000-123', email: 'a@example.com', line: '@example' } });
  });
  it('gives no contact to a company it cannot tell apart, or does not have', () => {
    const p = planTgoFile([R(NAMES[3], '22', { phones: [src('02-000-1234')] }), R('บริษัท ไม่มีในระบบ จำกัด', '23', { phones: [src('02-000-1235')] })], ctx());
    expect(p.contacts).toEqual([]);
  });
  it('leaves out a number that sits on companies with unrelated names, and says which', () => {
    const p = planTgoFile([R(NAMES[1], '11', { phones: [src('02-000-7777'), src('02-000-1234')] }), R(NAMES[2], '21', { phones: [src('0-2000-7777')], emails: [src('b@example.com')] })], ctx());
    expect(p.contacts.map((c) => [c.co, c.to.phone, c.to.email])).toEqual([[1, '02-000-1234', ''], [2, '', 'b@example.com']]);
    expect(p.doubt).toEqual([{ kind: 'phone', v: '02-000-7777', names: [NAMES[1], NAMES[2]] }]);
  });
  it('a doubted number counts the organisations the app does not have too', () => {
    const p = planTgoFile([R(NAMES[1], '11', { emails: [src('info@example.com')] }), R('บริษัท กระจกจำลอง จำกัด', '23', { emails: [src('INFO@example.com')] })], ctx());
    expect(p.contacts).toEqual([]);
    expect(p.doubt).toEqual([{ kind: 'email', v: 'info@example.com', names: [NAMES[1], 'บริษัท กระจกจำลอง จำกัด'] }]);
  });
  it('plans nothing the second time', () => {
    const rows = [R(NAMES[1], '11', { phones: [src('02-000-1234')], web: 'https://www.example.com' })];
    const first = planTgoFile(rows, ctx()).contacts[0].to;
    expect(planTgoFile(rows, ctx({ 1: held(first) })).contacts).toEqual([]);
  });
});
