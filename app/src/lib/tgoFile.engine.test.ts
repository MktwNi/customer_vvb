/**
 * The team lead's daily TGO file saved into the registry (engine.applyTgoFile): a new certificate of the one company with its
 * name goes straight in, any other waits in the review queue; contacts are added to what the company has. Every company here
 * is made up (a small registry of its own), and so is every number and address.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GccEngine } from './engine';
import { json, stubBrowserGlobals } from './registryXlsx.engine.helpers';
import { memoryStore } from './storage';
import type { FileContact, FileRow } from './tgoFile';
import type { Dataset } from './types';

const NOW = new Date('2026-12-26T08:00:00Z');
beforeEach(() => {
  stubBrowserGlobals();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ONE = 'บริษัท ตัวอย่างหนึ่ง จำกัด', TWO = 'บริษัท ทดสอบสอง จำกัด', REG = 'บริษัท มีเบอร์เดิม จำกัด', TWIN = 'บริษัท ชื่อซ้ำ จำกัด', NEW = 'บริษัท ยังไม่มีในระบบ จำกัด';
/** A registry of five rows: 1 ONE (holds certificate 9001, expired), 2 TWO, 3 REG (the registry has its phone), 4 and 5 TWIN. */
function engine() {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const COL = { id: 0, name: 1, jur: 2, cfoN: 11, cfoEx: 12, phone: 21, email: 22, web: 23 };
  const co = (id: number, name: string, over: Partial<Record<keyof typeof COL, unknown>> = {}) => {
    const r = g.rows[0].map((x: unknown) => (typeof x === 'number' ? 0 : ''));
    Object.entries({ id, name, ...over }).forEach(([k, v]) => (r[COL[k as keyof typeof COL]] = v));
    return r;
  };
  const held = c.rows[0].slice();
  Object.assign(held, { 0: 1, 1: 'TGO CFO FY25-901', 2: ONE + ' (00000)', 10: '2024-12-23', 11: '2025-12-22', 18: '9001', 19: '' });
  const e = new GccEngine();
  e.base = {
    asOf: g.asOf, dicts: g.dicts, cdicts: c.dicts, certs: [held], source: 'file',
    rows: [co(1, ONE, { cfoN: 1, cfoEx: '2025-12-22' }), co(2, TWO), co(3, REG, { phone: '0-2000-3333 | 0-2000-4444', email: 'old@example.com' }), co(4, TWIN, { jur: '1' }), co(5, TWIN, { jur: '2' })],
  } as Dataset;
  e.R = [];
  e.ref = '2026-12-26';
  e.store = memoryStore();
  e.rebuild();
  e.loading = false;
  return e;
}
let n = 0;
const ct = (o: Partial<FileContact>): FileContact => ({ phones: [], emails: [], web: '', line: '', fb: '', ...o });
const src = (v: string, s = 'เว็บบริษัท') => ({ v, src: s });
const row = (org: string, id: string, c: Partial<FileContact> | null = null): FileRow => ({
  rowNo: ++n + 1, ct: c && ct(c),
  it: { id, cert: 'TGO CFO FY27-' + id, org, act: 'ผลิตของตัวอย่าง', branch: '', prov: 'กรุงเทพมหานคร', changwat: 'กรุงเทพมหานคร', apBE: '23/12/2569', exBE: '22/12/2570', ap: '2026-12-23', ex: '2027-12-22', fy: 'FY27', addr: '1 ถนนตัวอย่าง 10110', zip: '10110', ind: '', size: '', s1: 0.1, s2: 0.2, s3: 0.7 },
});
const file = (...rows: FileRow[]) => ({ rows, pulled: '2026-12-25' });
const co = (e: GccEngine, id: number) => e.B.byId.get(id)!;

describe('the certificates of a file', () => {
  it('one of the one company with its name joins the registry at once; the others wait for a person', async () => {
    const e = engine();
    expect(co(e, 1).cfoSt).toBe('expired');
    const r = await e.applyTgoFile(file(row(ONE + ' (00000)', '9100'), row(TWIN, '9101'), row(NEW, '9102')));
    expect(r.ok).toBe(true);
    expect((e.certsBy.get(1) || []).map((x) => x.cert).sort()).toEqual(['TGO CFO FY25-901', 'TGO CFO FY27-9100']);
    expect(co(e, 1).cfoSt).toBe('active');
    expect(e.tgoRows('a').map((x) => [x.rid, x.gid])).toEqual([['9100', 1]]);
    expect(e.tgoRows('p').map((x) => x.rid).sort()).toEqual(['9101', '9102']);
    expect(e.tgo['9100']).toMatchObject({ st: 'a', gid: 1, note: 'ดึงจากไฟล์ อบก. 25 ธ.ค. 2569', addr: '1 ถนนตัวอย่าง 10110', s1: 0.1 });
    expect(e.tgo['9102']).toMatchObject({ st: 'p', gid: null, note: 'ดึงจากไฟล์ อบก. 25 ธ.ค. 2569' });
  });
  it('takes the same file again without a change, and a certificate a person turned down stays out', async () => {
    const e = engine();
    const f = file(row(ONE, '9100'), row(NEW, '9102'));
    await e.applyTgoFile(f);
    e.rejectTgo(['9102']);
    const certs = e.B.certs.length, before = JSON.stringify(e.tgo);
    expect(e.tgoFilePlan(f.rows)).toMatchObject({ read: 2, known: 2, accept: [], wait: [], contacts: [] });
    await e.applyTgoFile(f);
    expect(e.B.certs).toHaveLength(certs);
    expect(JSON.stringify(e.tgo)).toBe(before);
  });
  it('a waiting one a person accepts makes its company, which the next file gives its contacts', async () => {
    const e = engine();
    const f = file(row(NEW, '9102', { phones: [src('02-000-1234')] }));
    await e.applyTgoFile(f);
    expect(Object.keys(e.contacts)).toEqual([]);
    e.approveTgo(['9102']);
    await e.applyTgoFile(f);
    const made = e.B.companies.find((c) => c.name === NEW)!;
    expect(made.phone).toBe('02-000-1234');
  });
  const dash = (id: string) => {
    const r = row(ONE, id);
    r.it.cert = '-';
    return r;
  };
  it('one without a number whose record has no web id is not brought in a second time: nothing tells the two apart', () => {
    const e = engine();
    e.tgo.h1 = { ...dash('').it, st: 'p', gid: null, by: '', at: '', note: '' };
    e.rebuild();
    expect(e.tgoFilePlan([dash('9301')])).toMatchObject({ known: 1, wait: [] });
  });
  it('two certificates of one organisation without a number are told apart by their web ids', async () => {
    const e = engine();
    await e.applyTgoFile(file(dash('9301')));
    const p = e.tgoFilePlan([dash('9301'), dash('9302')]);
    expect(p.known).toBe(1);
    expect(p.wait.map((r) => r.it.id)).toEqual(['9302']);
  });
  it('finds a company whose name the registry writes with ำ as two letters', () => {
    const e = engine();
    e.base.rows[1][1] = 'บริษัท โรงนํ้าแข็งตัวอย่าง จำกัด';
    e.rebuild();
    expect(e.tgoFilePlan([row('บริษัท โรงน้ำแข็งตัวอย่าง จำกัด', '9303')]).accept.map((x) => x.co)).toEqual([2]);
  });
  it('gives a waiting certificate the details it lacks, and keeps the ones it has', async () => {
    const e = engine();
    const { addr: _a, zip: _z, s3: _s, ...bare } = row(NEW, '9102').it;
    e.tgo['9102'] = { ...bare, st: 'p', gid: null, by: '', at: '', note: '', fy: 'FY26', s1: 0, s2: 0.4 };
    e.rebuild();
    await e.applyTgoFile(file(row(NEW, '9102')));
    expect(e.tgo['9102']).toMatchObject({ addr: '1 ถนนตัวอย่าง 10110', zip: '10110', fy: 'FY26', s1: 0, s2: 0.4, s3: 0.7 });
  });
  it('a day still to come is not the last file\'s: no later file would count as newer', async () => {
    const e = engine();
    await e.applyTgoFile({ rows: [row(ONE, '9100')], pulled: '2027-01-30' });
    expect(e.tgoFile!.d).toBe('2026-12-26');
    expect(e.tgo['9100'].note).toBe('ดึงจากไฟล์ อบก. 26 ธ.ค. 2569');
  });
  it('remembers the last file, with what it did', async () => {
    const e = engine();
    expect(e.tgoFile).toBeNull();
    await e.applyTgoFile(file(row(ONE, '9100', { phones: [src('02-000-1234')] }), row(NEW, '9102')));
    expect(e.tgoFile).toEqual({ d: '2026-12-25', at: NOW.toISOString(), by: e.me(), a: 1, p: 1, c: 1 });
  });
});

describe('the contacts of a file', () => {
  const full = { phones: [src('02-000-1234'), src('038-000-123', 'เว็บหางาน')], emails: [src('sales@example.com')], web: 'https://www.example.com', line: '@example', fb: 'https://www.facebook.com/example' };
  it('fill what a company lacks, with where each was found', async () => {
    const e = engine();
    await e.applyTgoFile(file(row(ONE, '9001', full)));
    expect(co(e, 1)).toMatchObject({ phone: '02-000-1234 | 038-000-123', email: 'sales@example.com', web: 'https://www.example.com', hasPh: true });
    expect(e.contacts[1]).toEqual({
      phone: '02-000-1234 | 038-000-123', email: 'sales@example.com', web: 'https://www.example.com', note: '', line: '@example', fb: 'https://www.facebook.com/example', at: NOW.toISOString(),
      file: { d: '2026-12-25', at: NOW.toISOString(), src: { '020001234': 'เว็บบริษัท', '038000123': 'เว็บหางาน', 'sales@example.com': 'เว็บบริษัท' } },
    });
  });
  it('go after the registry\'s own numbers', async () => {
    const e = engine();
    await e.applyTgoFile(file(row(REG, '9103', { phones: [src('0-2000-3333'), src('02-000-1234')] })));
    expect(co(e, 3)).toMatchObject({ phone: '0-2000-3333 | 0-2000-4444 | 02-000-1234', email: 'old@example.com' });
  });
  it('go after what a person typed, and the record still says a person changed it', async () => {
    const e = engine();
    e.saveContact(co(e, 1), { phone: '081-000-9999', email: '', web: '', note: 'คุณเอ' });
    const typed = e.contacts[1].at;
    vi.setSystemTime(new Date('2026-12-27T08:00:00Z'));
    await e.applyTgoFile(file(row(ONE, '9001', full)));
    expect(e.contacts[1]).toMatchObject({ phone: '081-000-9999 | 02-000-1234 | 038-000-123', note: 'คุณเอ', at: typed, file: { at: '2026-12-27T08:00:00.000Z' } });
  });
  it('a later file adds to an earlier one, keeping where the first values came from', async () => {
    const e = engine();
    await e.applyTgoFile(file(row(ONE, '9001', { phones: [src('02-000-1234')] })));
    vi.setSystemTime(new Date('2026-12-27T08:00:00Z'));
    await e.applyTgoFile({ rows: [row(ONE, '9001', full)], pulled: '2026-12-27' });
    const x = e.contacts[1];
    expect(x.phone).toBe('02-000-1234 | 038-000-123');
    expect(x.file).toEqual({ d: '2026-12-27', at: x.at, src: { '020001234': 'เว็บบริษัท', '038000123': 'เว็บหางาน', 'sales@example.com': 'เว็บบริษัท' } });
  });
});

describe('what a person took out stays out', () => {
  const f = file(row(ONE, '9001', { phones: [src('02-000-1234'), src('038-000-123')], emails: [src('sales@example.com')], line: '@example' }));
  const form = (e: GccEngine, over: object) => ({ phone: co(e, 1).phone, email: co(e, 1).email, web: co(e, 1).web, note: '', line: e.contacts[1]?.line || '', fb: e.contacts[1]?.fb || '', ...over });
  it('a number and a LINE id deleted after a file are not put back by the next', async () => {
    const e = engine();
    await e.applyTgoFile(f);
    e.saveContact(co(e, 1), form(e, { phone: '038-000-123', line: '' }));
    expect(e.contacts[1].gone).toEqual(['020001234', 'line']);
    await e.applyTgoFile(f);
    expect(co(e, 1).phone).toBe('038-000-123');
    expect(e.contacts[1].line).toBeUndefined();
  });
  it('a number typed again is no longer taken out', async () => {
    const e = engine();
    await e.applyTgoFile(f);
    e.saveContact(co(e, 1), form(e, { phone: '038-000-123' }));
    e.saveContact(co(e, 1), form(e, { phone: '038-000-123 | 0-2000-1234' }));
    expect(e.contacts[1].gone).toBeUndefined();
  });
  it('a registry number replaced before files came in is not put back', async () => {
    const e = engine();
    // as a record from before this build: no list of what was taken out
    e.contacts[3] = { phone: '0-2000-5555', email: '', web: '', note: '', at: '2026-11-01T00:00:00.000Z' };
    e.rebuild();
    await e.applyTgoFile(file(row(REG, '9103', { phones: [src('0-2000-3333'), src('02-000-1234')], emails: [src('OLD@example.com')] })));
    expect(co(e, 3)).toMatchObject({ phone: '0-2000-5555 | 02-000-1234', email: '' });
  });
  it('an edit of one field keeps the others: LINE, Facebook and where the numbers came from', async () => {
    const e = engine();
    await e.applyTgoFile(f);
    vi.setSystemTime(new Date('2026-12-28T08:00:00Z'));
    e.saveContact(co(e, 1), { phone: co(e, 1).phone, email: co(e, 1).email, web: 'www.example.com', note: 'โทรช่วงเช้า' });
    expect(e.contacts[1]).toMatchObject({ web: 'www.example.com', note: 'โทรช่วงเช้า', line: '@example', at: '2026-12-28T08:00:00.000Z', file: { d: '2026-12-25', at: NOW.toISOString() } });
    expect(e.contacts[1].gone).toBeUndefined();
  });
  it('a list of what was taken out that is not one is read as none', async () => {
    const e = engine();
    e.contacts[1] = { phone: '081-000-9999', email: '', web: '', note: '', at: '', gone: 'x' as unknown as string[] };
    e.rebuild();
    await e.applyTgoFile(f);
    expect(co(e, 1).phone).toBe('081-000-9999 | 02-000-1234 | 038-000-123');
  });
});

describe('a contact form that was open while a file came in', () => {
  const form = (e: GccEngine) => ({ phone: co(e, 1).phone, email: co(e, 1).email, web: co(e, 1).web, note: '', line: e.contacts[1]?.line || '', fb: e.contacts[1]?.fb || '' });
  const one = file(row(ONE, '9001', { phones: [src('02-000-1234')] }));
  const more = file(row(ONE, '9001', { phones: [src('02-000-1234'), src('038-000-123')], emails: [src('sales@example.com')], line: '@example' }));
  it('keeps what the file added beside what the person typed, and none of it counts as taken out', async () => {
    const e = engine();
    await e.applyTgoFile(one);
    const open = form(e);
    await e.applyTgoFile(more);
    e.saveContact(co(e, 1), { ...open, phone: '02-000-1234 | 081-000-9999' }, open);
    expect(e.contacts[1]).toMatchObject({ phone: '02-000-1234 | 038-000-123 | 081-000-9999', email: 'sales@example.com', line: '@example' });
    expect(e.contacts[1].gone).toBeUndefined();
  });
  it('takes out the number the person took out, and only that one', async () => {
    const e = engine();
    await e.applyTgoFile(one);
    const open = form(e);
    await e.applyTgoFile(more);
    e.saveContact(co(e, 1), { ...open, phone: '' }, open);
    expect(e.contacts[1]).toMatchObject({ phone: '038-000-123', gone: ['020001234'] });
  });
  it('writes nothing when the person changed nothing', async () => {
    const e = engine();
    const open = form(e);
    await e.applyTgoFile(more);
    const before = JSON.stringify(e.contacts);
    e.saveContact(co(e, 1), { ...open }, open);
    expect(JSON.stringify(e.contacts)).toBe(before);
  });
});
