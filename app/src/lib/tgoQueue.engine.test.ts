/**
 * The review queue in the engine (tgo/ records): a waiting certificate ('p') is in nobody's registry. A person accepts it
 * (st 'a': the company and the certificate come into the registry) or turns it down (st 'r': kept, so no later file brings
 * it back as new). Certificates known without details get them from a later file.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 30000 }); // each file and approval rebuilds the whole registry
import { norm } from './core';
import { GccEngine } from './engine';
import { IMPORT_TAG } from './registryXlsx';
import { memoryStore } from './storage';
import { listItem, queuePulled, saveDaily } from './tgoQueue.helpers';
import type { TgoItem, TgoRec } from './tgoSync';
import type { Cert, Dataset, RoundRaw } from './types';

const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
const TODAY = '2026-10-26';

const item = (o: Partial<TgoItem>) => listItem({ branch: 'สำนักงานใหญ่', prov: 'กรุงเทพฯ', apBE: '21/10/2569', exBE: '20/10/2570', ap: '2026-10-21', ex: '2027-10-20', ...o });

// a new certificate for a company the registry has (it holds the certificate with TGO id 32040)
const SAME_CO = item({
  id: '99001', cert: 'TGO CFO FY27-901', act: 'ผลิตชิ้นส่วนยานยนต์', org: 'บริษัท ทีบีเคเค (ประเทศไทย) จำกัด (สำนักงานใหญ่)', prov: 'ชลบุรี',
  addr: '700/1017 มาบโป่ง พานทอง ชลบุรี 20160', changwat: 'ชลบุรี', zip: '20160', ind: 'ยานยนต์', size: 'ใหญ่', s1: 0.1, s2: 0.3, s3: 0.6,
});
// a new organisation
const NEW_CO = item({
  id: '99002', cert: 'TGO CFO FY27-902', act: 'ผลิตท่อ HDPE', org: 'บริษัท ทดสอบซิงก์ชีต จำกัด (สำนักงานใหญ่)',
  addr: '42 เพชรเกษม หนองค้างพลู หนองแขม กรุงเทพฯ 10160', changwat: 'กรุงเทพฯ', zip: '10160', ind: 'อาหาร', size: 'SME', s1: 0.0029, s2: 0.1448, s3: 0.8523,
});
// a second certificate of that same new organisation
const NEW_CO_2 = { ...NEW_CO, id: '99003', cert: 'TGO CFO FY27-903' };
// an expired certificate (approved 2025, expired 30 Jun 2026): the status comes from the date
const EXPIRED = item({
  id: '88001', cert: 'TGO CFO FY25-77', act: 'ค้าปลีก', org: 'บริษัท หมดอายุแล้ว จำกัด (สำนักงานใหญ่)', addr: '1 ถนนสุขุมวิท กรุงเทพฯ 10110', changwat: 'กรุงเทพฯ',
  ind: 'ค้าปลีก', size: 'SME', apBE: '01/07/2568', exBE: '30/06/2569', ap: '2025-07-01', ex: '2026-06-30', fy: 'FY25', s1: 0.5, s2: 0.2, s3: 0.3,
});
/** The new organisation's certificate as TGO's list page had it: no details at all. */
const { addr: _a, zip: _z, changwat: _c, ind: _i, size: _s, s1: _1, s2: _2, s3: _3, ...BARE } = NEW_CO;

function engine() {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const e = new GccEngine();
  e.base = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' } as Dataset;
  e.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) })).sort((a, b) => a.annT - b.annT);
  e.ref = TODAY;
  e.store = memoryStore();
  e.rebuild();
  e.loading = false;
  return e;
}

const rids = (rows: { rid: string }[]) => rows.map((r) => r.rid).sort();
const certsOf = (e: GccEngine, st: 'p' | 'a') => e.tgoRows(st).map((x) => x.rec.cert).sort();
const tick = () => new Promise<void>((r) => setImmediate(r));

beforeEach(() => {
  const ls = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (ls.has(k) ? ls.get(k)! : null),
    setItem: (k: string, v: string) => void ls.set(k, String(v)),
    removeItem: (k: string) => void ls.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the review queue', () => {
  it('a waiting certificate is not in the registry, and says when its company is', () => {
    const e = engine();
    const before = e.B.certs.length;
    queuePulled(e, [SAME_CO, NEW_CO, EXPIRED]);
    expect(rids(e.tgoRows('p'))).toEqual(['88001', '99001', '99002'].sort());
    expect(e.B.certs.length).toBe(before);
    expect(e.B.companies.some((c) => c.name === NEW_CO.org)).toBe(false);
    const sameRow = e.tgoRows('p').find((r) => r.rec.cert === SAME_CO.cert)!;
    expect(sameRow.gid).toBe(e.B.certs.find((c) => c.webId === '32040')!.gid);
    expect(e.tgoRows('p').find((r) => r.rec.cert === NEW_CO.cert)!.gid).toBeNull();
  });

  it('approving brings the certificates and their details into the registry', () => {
    const e = engine();
    const before = e.B.certs.length;
    queuePulled(e, [SAME_CO, NEW_CO], '2026-10-20T03:00:00.000Z');
    expect(e.approveTgo(['99001', '99002'])).toBe(2);
    expect(e.tgoRows('p')).toHaveLength(0);
    expect(e.B.certs.length).toBe(before + 2);
    const a = e.B.certs.find((c) => c.cert === 'TGO CFO FY27-901')!;
    expect(a.indName).toBe('ยานยนต์');
    expect(a.provName).toBe('ชลบุรี');
    expect(a.addr).toBe(SAME_CO.addr);
    expect([a.s1, a.s2, a.s3]).toEqual([0.1, 0.3, 0.6]);
    expect(a.hasScope).toBe(true);
    expect(a.gid).toBe(e.B.certs.find((c) => c.webId === '32040')!.gid);
    expect(e.company(a.gid)!.cfoEx).toBe('2027-10-20');
    const b = e.B.certs.find((c) => c.cert === 'TGO CFO FY27-902')!;
    const co = e.company(b.gid)!;
    expect(b.provName).toBe('กรุงเทพมหานคร');
    expect(e.B.D.prov[co.prov]).toBe('กรุงเทพมหานคร');
    expect(co.addr).toBe(NEW_CO.addr);
    expect(co.name).toBe(NEW_CO.org);
    // a record of the old web pull has no note of its own: it says where it came from and the day it did, not the day it was accepted
    expect(b.note).toBe('ดึงจากเว็บ อบก. 20 ต.ค. 2569');
  });

  it('two new certificates of one new organisation, approved together, make ONE company', () => {
    const e = engine();
    queuePulled(e, [NEW_CO, NEW_CO_2]);
    expect(e.tgoRows('p')).toHaveLength(2);
    expect(e.approveTgo(rids(e.tgoRows('p')))).toBe(2);
    const cos = e.B.companies.filter((c) => c.name === NEW_CO.org);
    expect(cos).toHaveLength(1);
    const certs = e.B.certs.filter((c) => c.cert === 'TGO CFO FY27-902' || c.cert === 'TGO CFO FY27-903');
    expect(certs.map((c) => c.gid)).toEqual([cos[0].id, cos[0].id]);
  });

  it('the same organisation approved in separate steps still makes one company', () => {
    const e = engine();
    queuePulled(e, [NEW_CO, NEW_CO_2]);
    e.approveTgo(['99002']);
    e.approveTgo(['99003']);
    expect(e.B.companies.filter((c) => c.name === NEW_CO.org)).toHaveLength(1);
  });

  it('one turned down stays out of the registry, and a later file does not bring it back as new', async () => {
    const e = engine();
    queuePulled(e, [NEW_CO]);
    expect(e.rejectTgo(['99002'])).toBe(1);
    expect(rids(e.tgoRows('r'))).toEqual(['99002']);
    expect(e.B.certs.some((c) => c.cert === NEW_CO.cert)).toBe(false);
    expect(e.B.companies.some((c) => c.name === NEW_CO.org)).toBe(false);
    await saveDaily(e, [NEW_CO]);
    expect(e.tgoRows('p')).toHaveLength(0);
    expect(rids(e.tgoRows('r'))).toEqual(['99002']);
  });

  it('an expired certificate is approved like any other, and its status comes from the expiry date', () => {
    const e = engine();
    queuePulled(e, [EXPIRED]);
    e.approveTgo(['88001']);
    const c = e.B.certs.find((x) => x.cert === EXPIRED.cert)!;
    expect(c.ex).toBe('2026-06-30');
    expect(c.st).toBe('expired');
  });

  it('an accepted certificate without details gets them from a later file, without a second copy', async () => {
    const e = engine();
    queuePulled(e, [BARE]);
    e.approveTgo(['99002']);
    const n = e.B.certs.length;
    await saveDaily(e, [NEW_CO]);
    expect(e.tgoRows('p')).toHaveLength(0);
    expect(e.B.certs.length).toBe(n);
    const c = e.B.certs.find((x) => x.cert === NEW_CO.cert)!;
    expect(c.indName).toBe('อาหาร');
    expect(c.addr).toBe(NEW_CO.addr);
  });

  it('a waiting certificate without details gets them from the row with its number, even when another row with its web id comes after it', async () => {
    const e = engine();
    queuePulled(e, [BARE]);
    // the same web id twice in one file: the full row of the certificate (under its organisation's other spelling, so the
    // organisation key does not find it), then another certificate with that web id, which comes last
    const full = { ...NEW_CO, org: 'บริษัท ทดสอบซิงก์ชีต (เปลี่ยนชื่อ) จำกัด' };
    const other = item({ id: '99002', cert: 'TGO CFO FY27-950', org: 'บริษัท อื่นที่ใช้รหัสเดียวกัน จำกัด', addr: '9 ถนนอื่น กรุงเทพฯ 10110', ind: 'การผลิต', size: 'SME' });
    await saveDaily(e, [full, other]);
    const c = e.tgoRows('p').find((x) => x.rec.cert === NEW_CO.cert)!;
    expect(c.rec).toMatchObject({ addr: full.addr, ind: full.ind, size: full.size });
    expect(certsOf(e, 'p')).toEqual([NEW_CO.cert, other.cert].sort());
  });

  it('two rows with one web id and organisation but different numbers are two certificates, in one file or in two', async () => {
    const A = item({ id: '99010', cert: 'TGO CFO FY27-910', org: 'บริษัท คู่รหัสเดียวกัน จำกัด (สำนักงานใหญ่)', addr: '1 ถนนทดสอบ กรุงเทพฯ 10110', changwat: 'กรุงเทพฯ', ind: 'การผลิต', size: 'SME' });
    const B = { ...A, cert: 'TGO CFO FY27-911' };
    const one = engine();
    await saveDaily(one, [A, B]);
    expect(certsOf(one, 'p')).toEqual(['TGO CFO FY27-910', 'TGO CFO FY27-911']);
    const two = engine();
    await saveDaily(two, [A]);
    await saveDaily(two, [B]);
    expect(certsOf(two, 'p')).toEqual(['TGO CFO FY27-910', 'TGO CFO FY27-911']);
  });

  it('a waiting row is kept in the store, so it is still there after a reload', async () => {
    const e = engine();
    await saveDaily(e, [NEW_CO, NEW_CO_2]);
    await tick();
    const saved = await e.store.get<Record<string, { st: string }>>('tgoRecs');
    expect(Object.values(saved!).map((r) => r.st)).toEqual(['p', 'p']);
  });

  it('certificates pulled before the queue existed become shared records, with their companies', () => {
    const e = engine();
    const legacy = [
      { gid: 900001, cert: 'TGO CFO FY25-5', org: 'บริษัท เก่าในเครื่อง จำกัด', branch: 'สำนักงานใหญ่', act: 'ค้าปลีก', webId: '55001', ap: '2025-07-01', ex: '2026-06-30', ind: -1, size: -1, addr: '', prov: -1, provTxt: 'ชลบุรี', zip: '', fy: -1, s1: null, s2: null, s3: null, phone: '', email: '', note: 'เก่า' },
    ] as unknown as Partial<Cert>[];
    e.added = [{ id: 900001, name: 'บริษัท เก่าในเครื่อง จำกัด', jur: '', type: 0, prov: 0, addr: '', ind: 0, biz: '', src: 1, tgt: 0, cfo: 0, cfoN: 0, cfoEx: '', giNow: null, giMax: null, giUntil: '', newYm: '', invest: null, fac: null, set: '', mkt: '', phone: '', email: '', web: '', ct: 0, match: 0 }] as never;
    e.adoptLegacyCerts(legacy);
    e.rebuild();
    expect(e.added).toHaveLength(0);
    const r = e.tgo['55001'];
    expect(r).toMatchObject({ st: 'a', cert: 'TGO CFO FY25-5' });
    expect(r.gid).toBeGreaterThanOrEqual(1e12);
    expect(e.company(r.gid!)!.name).toBe('บริษัท เก่าในเครื่อง จำกัด');
    expect(e.B.certs.find((c) => c.cert === 'TGO CFO FY25-5')!.gid).toBe(r.gid);
  });

  it('a legacy certificate whose name several companies have waits for a person to say which', () => {
    const e = engine(), by = new Map<string, number[]>();
    e.B.companies.forEach((c) => by.set(norm(c.name), [...(by.get(norm(c.name)) ?? []), c.id]));
    const ids = [...by.entries()].find(([k, v]) => k.length >= 3 && v.length === 2)![1], org = e.B.byId.get(ids[0])!.name;
    e.adoptLegacyCerts([{ cert: 'TGO CFO FY25-8', org, webId: '55003', ap: '2025-07-01', ex: '2026-06-30' }]);
    e.rebuild();
    expect(e.tgoRows('p').map((r) => [r.rid, r.gid, r.same])).toEqual([['55003', null, ids]]);
  });

  it('two legacy certificates with one web id are both adopted: the second under its number and organisation, not dropped', () => {
    const e = engine();
    const leg = (cert: string, org: string) => ({
      webId: '55002', cert, org, branch: 'สำนักงานใหญ่', act: 'ค้าปลีก', ap: '2025-07-01', ex: '2026-06-30', ind: -1, size: -1, addr: '', prov: -1,
      provTxt: 'ชลบุรี', zip: '', fy: -1, s1: null, s2: null, s3: null, phone: '', email: '', note: '',
    });
    e.adoptLegacyCerts([leg('TGO CFO FY25-6', 'บริษัท เก่า ก จำกัด'), leg('TGO CFO FY25-7', 'บริษัท เก่า ข จำกัด')] as unknown as Partial<Cert>[]);
    e.rebuild();
    expect(e.tgo['55002']).toMatchObject({ st: 'a', cert: 'TGO CFO FY25-6' });
    expect(Object.values(e.tgo).filter((r) => r.st === 'a').map((r) => r.cert).sort()).toEqual(['TGO CFO FY25-6', 'TGO CFO FY25-7']);
  });
});

describe('which company a waiting certificate goes to', () => {
  /** Two companies of the registry that have one name (it has many such), and that name. */
  const twins = (e: GccEngine) => {
    const by = new Map<string, number[]>();
    e.B.companies.forEach((c) => by.set(norm(c.name), [...(by.get(norm(c.name)) ?? []), c.id]));
    const ids = [...by.entries()].find(([k, v]) => k.length >= 3 && v.length === 2)![1];
    return { ids, org: e.B.byId.get(ids[0])!.name };
  };
  const only = (e: GccEngine) => e.tgoRows('p')[0];
  const co = (name: string) => ({ name, jur: '', prov: '', ind: '', biz: '', addr: '', phone: '', email: '', web: '', contact: '', note: '' });
  // one registry for them all, with an empty queue each time (making it takes a second)
  let made: GccEngine | undefined;
  const fresh = () => {
    made ??= engine();
    made.tgo = {};
    made.rebuild();
    return made;
  };

  it('a name several companies have goes to none of them by itself: the row says which they are, and an accept leaves it waiting', () => {
    const e = fresh();
    const { ids, org } = twins(e);
    queuePulled(e, [item({ id: '99101', cert: 'TGO CFO FY27-911', org })]);
    expect(only(e)).toMatchObject({ gid: null, same: ids, lost: false });
    const before = [e.B.companies.length, e.B.certs.length];
    expect(e.approveTgo(['99101'])).toBe(0);
    expect(rids(e.tgoRows('p'))).toEqual(['99101']);
    expect([e.B.companies.length, e.B.certs.length]).toEqual(before);
  });
  it('it goes to the one a person says, and only to one that has its name', () => {
    const e = fresh();
    const { ids, org } = twins(e);
    queuePulled(e, [item({ id: '99101', cert: 'TGO CFO FY27-911', org })]);
    const other = e.B.companies.find((c) => !ids.includes(c.id))!.id;
    expect(e.approveTgo(['99101'], new Map([['99101', other]]))).toBe(0);
    const before = e.B.companies.length;
    expect(e.approveTgo(['99101'], new Map([['99101', ids[1]]]))).toBe(1);
    expect(e.B.certs.find((c) => c.webId === '99101')!.gid).toBe(ids[1]);
    expect(e.B.companies.length).toBe(before);
  });
  it('a name of one company goes to it, also where one side has the vowel อำ as two letters', () => {
    const e = fresh();
    e.addCustomer(co('บริษัท น\u0E4D\u0E49\u0E32ใสทดสอบ จ\u0E4D\u0E32กัด'));
    const id = e.B.companies.find((c) => c.name.includes('ใสทดสอบ'))!.id;
    queuePulled(e, [item({ id: '99102', cert: 'TGO CFO FY27-912', org: 'บริษัท น้ำใสทดสอบ จำกัด (สำนักงานใหญ่)' })]);
    expect(only(e)).toMatchObject({ gid: id, same: [], lost: false });
    expect(e.approveTgo(['99102'])).toBe(1);
    expect(e.B.certs.find((c) => c.webId === '99102')!.gid).toBe(id);
  });
  it('a company of this device only is not the team\'s: the certificate makes one for everybody', () => {
    const e = fresh();
    e.added = [{ id: 900001, name: 'บริษัท เฉพาะเครื่องนี้ จำกัด', jur: '', prov: 0, ind: 0, src: 1, phone: '', email: '' }];
    e.rebuild();
    queuePulled(e, [item({ id: '99103', cert: 'TGO CFO FY27-913', org: 'บริษัท เฉพาะเครื่องนี้ จำกัด' })]);
    expect(only(e)).toMatchObject({ gid: null, same: [], lost: false });
    expect(e.approveTgo(['99103'])).toBe(1);
    expect(e.tgo['99103'].gid).toBeGreaterThanOrEqual(1e12);
  });
  it('a sheet\'s row makes no company: without its own it says it is lost, and waits', () => {
    const e = fresh();
    const wait = (rid: string, o: Partial<TgoRec>) => (e.tgo[rid] = { ...item({ id: rid, cert: 'TGO CFO FY27-' + rid, org: 'บริษัท ไม่มีในทะเบียนนี้ จำกัด' }), st: 'p', gid: null, by: '', at: '', note: '', ...o });
    wait('99104', { note: IMPORT_TAG + 'แก้.xlsx' });
    wait('99105', { gid: 899999999 });
    const { ids, org } = twins(e);
    wait('99106', { note: IMPORT_TAG + 'แก้.xlsx', org });
    const at = (rid: string) => e.tgoRows('p').find((r) => r.rid === rid)!;
    expect(at('99104')).toMatchObject({ gid: null, same: [], lost: true });
    expect(at('99105')).toMatchObject({ gid: null, same: [], lost: true });
    expect(at('99106')).toMatchObject({ gid: null, same: ids, lost: false });
    expect(e.approveTgo(['99104', '99105', '99106'], new Map([['99106', ids[0]]]))).toBe(1);
    expect(rids(e.tgoRows('p'))).toEqual(['99104', '99105']);
  });
  it('one a person sent to a company waits when its name is not that company\'s any more, also when one other is left', () => {
    const e = fresh(), name = 'บริษัท ชื่อซ้ำทดสอบ จำกัด';
    const [a, b] = [e.addCustomer(co(name)), e.addCustomer(co(name))];
    queuePulled(e, [item({ id: '99109', cert: 'TGO CFO FY27-919', org: name })]);
    expect([only(e).gid, new Set(only(e).same)]).toEqual([null, new Set([a, b])]);
    e.updateCustomer(b, { name: 'บริษัท เปลี่ยนชื่อแล้ว จำกัด' });
    expect(only(e)).toMatchObject({ gid: a, same: [] });
    const before = e.B.companies.length;
    expect(e.approveTgo(['99109'], new Map([['99109', b]]))).toBe(0);
    e.updateCustomer(a, { name: 'บริษัท เปลี่ยนชื่ออีกแห่ง จำกัด' });
    expect(e.approveTgo(['99109'], new Map([['99109', b]]))).toBe(0);
    expect([e.tgo['99109'].st, e.B.companies.length]).toEqual(['p', before]);
  });
  it('a short name is a name like any other: the company its first certificate made gets the next one', () => {
    const e = fresh();
    const of = (rid: string) => item({ id: rid, cert: 'TGO CFO FY27-' + rid, org: 'บริษัท ที จำกัด' });
    queuePulled(e, [of('99107')]);
    expect(only(e)).toMatchObject({ gid: null, same: [], lost: false });
    expect(e.approveTgo(['99107'])).toBe(1);
    queuePulled(e, [of('99108')]);
    expect(only(e)).toMatchObject({ gid: e.tgo['99107'].gid, same: [], lost: false });
  });
  it('a very long name is kept whole, so the company it made is found by the next one (TGO has one of 237 characters)', () => {
    const e = fresh(), org = `บริษัท กลุ่มทดสอบ จำกัด (${Array.from({ length: 7 }, (_, i) => `บริษัท ในกลุ่มทดสอบลำดับที่ ${i} จำกัด`).join(', ')})`;
    expect(org.length).toBeGreaterThan(237);
    const of = (rid: string) => item({ id: rid, cert: 'TGO CFO FY27-' + rid, org });
    queuePulled(e, [of('99110')]);
    e.approveTgo(['99110']);
    queuePulled(e, [of('99111')]);
    expect(only(e)).toMatchObject({ gid: e.tgo['99110'].gid, same: [], lost: false });
  });
  it('two names with nothing in them but the kind of company make two companies, and are not taken for one the registry has', () => {
    const e = fresh(), none = 'ห้างหุ้นส่วน จำกัด';
    expect(e.B.companies.some((c) => c.name === none)).toBe(true);
    queuePulled(e, [item({ id: '99114', cert: 'TGO CFO FY27-924', org: none })]);
    expect(only(e)).toMatchObject({ gid: null, same: [] });
    e.rejectTgo(['99114']);
    queuePulled(e, [item({ id: '99112', cert: 'TGO CFO FY27-922', org: 'บริษัท จำกัด' }), item({ id: '99113', cert: 'TGO CFO FY27-923', org: '(บจก.)' })]);
    expect(e.approveTgo(['99112', '99113'])).toBe(2);
    expect(['99112', '99113'].map((rid) => e.company(e.tgo[rid].gid!)!.name)).toEqual(['บริษัท จำกัด', '(บจก.)']);
  });
  it('how many wait, are accepted and were turned down is counted without making the lists', () => {
    const e = fresh();
    queuePulled(e, [SAME_CO, NEW_CO, NEW_CO_2, EXPIRED]);
    e.approveTgo(['99001', '99002']);
    e.rejectTgo(['88001']);
    expect(e.tgoCount()).toEqual({ p: 1, a: 2, r: 1 });
  });
});
