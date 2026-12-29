import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import JSZip from 'jszip';
import { norm, readXlsxRows } from './core';
import { GccEngine } from './engine';
import { memoryStore } from './storage';
import {
  beYear, dealMoney, dealResult, dealStatus, decodeTrackerText, emptySales, filterDeals, fixPhone, htmlToText, importId, importJobId, importKey, isoDate, lastContact, looseMoney, matchSource, money, newDeal, overdueDays,
  parseContact, parseCsv, parseTrackerJson, parseTrackerSheet, salesStats, trackerStatus, DEFAULT_SECTIONS, DEFAULT_SOURCES, type Deal, type SalesState, type TrackerClient,
} from './sales';
import { CUSTOM_ID_MIN, isLocalOnly } from './teamSync';
import type { Dataset, RoundRaw } from './types';
import { withFakeCerts, withFakeRows } from './contacts.fixture';

vi.setConfig({ testTimeout: 30000 });
const WAIT = { timeout: 15000 };
const KEY = 'test-key-123';
const URL = 'https://script.google.com/macros/s/s/exec';
const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));

const deal = (p: Partial<Deal> = {}): Deal => newDeal({ id: p.id || 'd' + Math.random().toString(36).slice(2), client: 'บริษัท ก', year: '2569', ...p }, 'me', '2026-10-01T00:00:00.000Z');
const state = (deals: Deal[], steps: SalesState['steps'] = {}): SalesState => ({ ...emptySales(), deals: Object.fromEntries(deals.map((d) => [d.id, d])), steps });

describe('sales tracker rules (same as the original tracker)', () => {
  it('result, status, overdue and money', () => {
    const a = deal({ id: 'a', contactDate: '2026-09-01' });
    const b = deal({ id: 'b', contactDate: '2026-10-05', jobStatus: 'closed' });
    const c = deal({ id: 'c' });
    const S = state([a, b, c], { 'a/CLOSED DEAL': { d: '2026-09-20', n: ' yes ' }, 'c/CALL1': { d: '2026-10-02', n: '' }, 'b/CLOSED DEAL': { d: '', n: 'รอผู้บริหาร' } });
    expect(dealResult(S, a)).toBe('YES');
    expect(dealResult(S, b)).toBe('WAIT');
    expect([a, b, c, deal()].map((d) => dealStatus(S, d).started)).toEqual([true, true, true, false]);
    // the words of a line (lib/custStatus.ts); the result never says "ปิด": that is ปิดงาน
    expect([a, b, c, deal()].map((d) => trackerStatus(S, d, '2026-10-06'))).toEqual(['ได้งาน', 'ปิดงาน | ขั้นล่าสุด CLOSE', 'กำลังคุย | ขั้นล่าสุด CONTACT', 'ยังไม่เริ่ม']);
    expect(overdueDays(S, a, '2026-10-06')).toBe(16); // since its CLOSED DEAL stage date, 2026-09-20
    expect(overdueDays(S, a, '2026-09-25')).toBeNull(); // ≤ 14 days
    expect(overdueDays(S, b, '2026-12-01')).toBeNull(); // closed jobs are never overdue
    expect(overdueDays(S, c, '2026-10-30')).toBe(28); // no contact date typed: its stage date counts
    expect(lastContact(S, a, '2026-09-15')).toBe('2026-09-01'); // a stage date after "today" (planned) doesn't count
    expect(money('1,234.50 บาท')).toBe(1234.5);
    expect(money('฿ 12 000')).toBe(12000);
    expect(money('abc')).toBeNull();
    expect(money('')).toBeNull();
  });

  it('a confirmed quotation backs the forecast; confirmed invoices add up to the actual', () => {
    const d = deal({ id: 'x', forecast: 50000, actual: 1000 });
    const S = state([d]);
    S.docs['x/q1'] = { id: 'q1', deal: 'x', kind: 'quotation', name: 'q.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: 'QT-1', docDate: '', amount: 53500, target: 'forecast', detected: 53500, basis: 'total', stage: 'QUOTATION', at: '1', by: '' };
    S.docs['x/i1'] = { ...S.docs['x/q1'], id: 'i1', kind: 'invoice', amount: 20000, target: 'actual', at: '2' };
    S.docs['x/i2'] = { ...S.docs['x/q1'], id: 'i2', kind: 'invoice', amount: 33500, target: 'actual', at: '3' };
    expect(dealMoney(S, d)).toMatchObject({ forecast: 53500, fcConfirmed: true, actual: 53500, acConfirmed: true, acDocs: 2 });
    // a forecast typed after the quotation was confirmed wins; the quotation is then not in use
    expect(dealMoney(S, { ...d, forecast: 60000, fcAt: '9' })).toMatchObject({ forecast: 60000, fcConfirmed: false, fcOverride: true });
    // a newer confirmed quotation wins over an older one, and over a forecast typed before it
    S.docs['x/q2'] = { ...S.docs['x/q1'], id: 'q2', amount: 70000, at: '5', cAt: '5' };
    expect(dealMoney(S, { ...d, fcAt: '4' })).toMatchObject({ forecast: 70000, fcConfirmed: true });
    expect(dealMoney(S, d).fcDoc?.id).toBe('q2');
    delete S.docs['x/q2'];
    delete S.docs['x/q1'];
    expect(dealMoney(S, d).forecast).toBe(50000); // its document was removed → the typed value counts again
    expect(dealMoney(S, d).fcConfirmed).toBe(false);
  });

  it('dashboard numbers: win rate = YES / decided, stage counts, per source / owner', () => {
    const ds = [deal({ id: '1', source: ['TGO'], resp: 'เอ', forecast: 100 }), deal({ id: '2', source: ['TGO'], resp: 'บี', forecast: 300 }), deal({ id: '3', source: ['Partner'], forecast: 50 }), deal({ id: '4' })];
    const S = state(ds, { '1/CLOSED DEAL': { d: '', n: 'YES' }, '2/CLOSED DEAL': { d: '', n: 'NO' }, '3/CLOSED DEAL': { d: '', n: 'YES' }, '1/CALL1': { d: '2026-10-01', n: '' } });
    const st = salesStats(S, ds, '2026-10-06');
    expect(st).toMatchObject({ total: 4, yes: 2, no: 1, none: 1, decided: 3, winRate: 67, forecast: 150 });
    // (what a lost job asked for is no Forecast any more)
    expect(st.byStatus.lost).toEqual({ n: 1, fc: 300 });
    expect(st.bySource.TGO).toEqual({ n: 2, forecast: 100, yes: 1, decided: 2 });
    // the five steps (CALL1 counts at CONTACT; CLOSE is stored as CLOSED DEAL; PAY: an installment received)
    expect(st.stages.map((x) => [x.name, x.code, x.n])).toEqual([['CONTACT', 'CONTACT', 1], ['QUOTATION', 'QUOTATION', 0], ['FOLLOW', 'FOLLOW', 0], ['CLOSED DEAL', 'CLOSE', 3], ['PAY', 'PAY', 0]]);
    expect(st.byResp['(ไม่ระบุ)'].n).toBe(2);
  });

  it('filters: year, text in notes, result, a contact date range; section order', () => {
    const ds = [deal({ id: '1', section: 'TGO', contactDate: '2026-10-05' }), deal({ id: '2', section: 'Retention', client: 'อีกบริษัท' }), deal({ id: '3', year: '2568' })];
    const S = state(ds, { '2/CALL1': { d: '', n: 'ลูกค้าสนใจ CFO มาก' } });
    expect(filterDeals(S, { year: '2569' }).map((d) => d.id)).toEqual(['2', '1']); // Retention comes before TGO in the sections list
    expect(filterDeals(S, { year: '2569', q: 'สนใจ' }).map((d) => d.id)).toEqual(['2']);
    expect(filterDeals(S, { year: '2569', date: { basis: 'contact', preset: 'custom', from: '2026-10-05', to: '2026-10-05' } }, '2026-10-12').map((d) => d.id)).toEqual(['1']);
    expect(filterDeals(S, { year: '2569', result: 'EMPTY' })).toHaveLength(2);
    expect(filterDeals(S, { year: '2568' })).toHaveLength(1);
  });

  it('old tracker notes are rich HTML: only their text is kept (scripts can never run)', () => {
    expect(htmlToText('<b>โทรแล้ว</b><br>นัด <i>15</i> ต.ค.')).toBe('โทรแล้ว\nนัด 15 ต.ค.');
    expect(htmlToText('<img src=x onerror="alert(1)">ข้อความ')).toBe('ข้อความ');
    expect(htmlToText('&lt;script&gt;alert(1)&lt;/script&gt;')).toBe('<script>alert(1)</script>'); // shown as text, never as HTML
    expect(htmlToText('A &amp; B&nbsp;C')).toBe('A & B C');
  });

  it('reads the old tracker JSON backup and its Google Sheet (newest snapshot per year)', () => {
    const backup = {
      sources: ['TGO', 'Partner'], services: ['CFO'], progress: ['CALL1', 'QUOTATION', 'CLOSED DEAL'],
      rows: [
        { type: 'section', name: 'TGO' },
        { type: 'client', client: 'บริษัท ทดสอบ จำกัด', contactName: 'คุณเอ', phone: '02-000-0000', resp: 'บี', contactDate: '2026-09-30', jobStatus: 'open', forecast: '120,000', source: ['TGO'], service: ['CFO'], progress: { CALL1: { d: '2026-09-01', n: '<b>โทรแล้ว</b>' }, 'CLOSED DEAL': 'YES' } },
        { type: 'section', name: 'Partner' },
        { type: 'client', client: 'อีกราย', jobStatus: 'closed', closedDate: '2026-08-01' },
      ],
    };
    const t = parseTrackerJson(backup, '2569');
    expect(t.cfg).toMatchObject({ sections: ['TGO', 'Partner'], stages: ['CALL1', 'QUOTATION', 'CLOSED DEAL'] });
    expect(t.clients[0]).toMatchObject({ section: 'TGO', client: 'บริษัท ทดสอบ จำกัด', forecast: 120000, progress: { CALL1: { d: '2026-09-01', n: 'โทรแล้ว' }, 'CLOSED DEAL': { d: '', n: 'YES' } } });
    expect(t.clients[1]).toMatchObject({ section: 'Partner', jobStatus: 'closed' });
    expect(() => parseTrackerJson({ foo: 1 }, '2569')).toThrow();

    const csv = [
      'year,section,client,contactName,phone,email,resp,referral,contactDate,jobStatus,closedDate,statusJob,statusDeal,statusOverall,forecast,actual,source,service,progress,syncId,config',
      '2569,TGO,เก่า,,,,,,,open,,,,,,,,,{},S100,',
      '2569,TGO,"บริษัท ใหม่, จำกัด",คุณบี,,,ซี,,2026-10-01,open,,,,,"5,000",,"TGO, Partner",CFO,"{""CALL1"":{""d"":""2026-10-01"",""n"":""ok""}}",S200,',
      '2569,__CONFIG__,,,,,,,,,,,,,,,,,,S200,"{""sources"":[""TGO"",""Partner""],""services"":[""CFO""],""progressStages"":[""CALL1""],""sectionsOrder"":[""TGO""]}"',
      '2568,Partner,ปีก่อน,,,,,,,open,,,,,,,,,{},S50,',
    ].join('\n');
    const rows = parseCsv(csv);
    expect(rows[1].client).toBe('บริษัท ใหม่, จำกัด');
    const ys = parseTrackerSheet(rows);
    const y69 = ys.find((x) => x.year === '2569')!;
    expect(y69.clients.map((c) => c.client)).toEqual(['บริษัท ใหม่, จำกัด']); // only the newest snapshot S200
    expect(y69.clients[0]).toMatchObject({ forecast: 5000, source: ['TGO', 'Partner'], progress: { CALL1: { d: '2026-10-01', n: 'ok' } } });
    expect(y69.cfg.sections).toEqual(['TGO']);
    expect(ys.find((x) => x.year === '2568')!.clients).toHaveLength(1);
    // stable across edits in the old tracker: amount, section, contact person
    expect(importId('2569', t.clients[0], 1)).toBe(importId('2569', { ...t.clients[0], forecast: 1, section: 'Partner', contactName: 'คุณซี' }, 1));
    expect(importId('2569', t.clients[0], 1)).not.toBe(importId('2569', t.clients[0], 2));
    // the id of a row now: by client and services (their order, case and spaces do not count), then the nth such row
    const c0 = { ...t.clients[0], service: ['CFO', 'T-VER'] };
    expect(importJobId('2569', c0, 1)).toBe(importJobId('2569', { ...c0, service: [' t-ver', 'cfo'], forecast: 1, section: 'Partner' }, 1));
    expect(importJobId('2569', c0, 1)).not.toBe(importJobId('2569', { ...c0, service: ['CFO'] }, 1));
    expect(importJobId('2569', c0, 1)).not.toBe(importJobId('2569', c0, 2));
    expect(importJobId('2569', { ...c0, service: [] }, 1)).not.toBe(importId('2569', { ...c0, service: [] }, 1));
  });

  it('what a sheet download does to dates, phones and amounts is undone; free-text amounts are kept', () => {
    expect(['2026-10-01', '1/10/2026', '01/10/2569', '15/1/2026', '1/15/2026', '2026/10/01', '46296', '31/2/2026', 'พรุ่งนี้', ''].map(isoDate))
      .toEqual(['2026-10-01', '2026-10-01', '2026-10-01', '2026-01-15', '2026-01-15', '2026-10-01', '2026-10-01', '', '', '']);
    expect(['812345678', '21234567', '0812345678', '02-123-4567', '', '+66812345678'].map(fixPhone)).toEqual(['0812345678', '021234567', '0812345678', '02-123-4567', '', '+66812345678']);
    expect(['120,000', '1.5 ล้าน', '3 แสน', '50,000-80,000', 'ประมาณ 200k', 'รอคุยราคา', '', 7000].map(looseMoney)).toEqual([
      { value: 120000, exact: true }, { value: 1500000, exact: true }, { value: 300000, exact: true }, { value: 50000, exact: false },
      { value: 200000, exact: true }, { value: null, exact: false }, { value: null, exact: true }, { value: 7000, exact: true },
    ]);
    const t = parseTrackerJson({ rows: [{ type: 'section', name: 'TGO' }, { type: 'client', client: 'ก', contact: 'คุณสมชาย 081-234-5678, som@example.co.th', forecast: '50,000-80,000', actual: '1.2 ล้าน' }] }, '2569');
    expect(t.clients[0]).toMatchObject({ contactName: 'คุณสมชาย', phone: '081-234-5678', email: 'som@example.co.th', forecast: 50000, forecastText: '50,000-80,000', actual: 1200000, actualText: '' });
    expect(parseContact('')).toEqual({ name: '', phone: '', email: '' });
  });

  it('starts with the old tracker\'s lists; a section ticks the SOURCE of the same channel', () => {
    expect(DEFAULT_SECTIONS).toEqual(expect.arrayContaining(['IEAT (กนอ).', 'อื่นๆ']));
    expect(['IEAT (กนอ).', 'TGO', 'set/MAI', 'อื่นๆ', ''].map((x) => matchSource(DEFAULT_SOURCES, x))).toEqual(['กนอ.', 'TGO', 'SET/mai', null, null]);
  });

  it('customers added by hand are shared; TGO-sync companies stay on their device', () => {
    expect(isLocalOnly('stage/900005')).toBe(true);
    expect(isLocalOnly(`stage/${CUSTOM_ID_MIN + 42}`)).toBe(false);
    expect(isLocalOnly('task/t', { gid: CUSTOM_ID_MIN + 7 })).toBe(false);
  });
});

describe('the year turns at midnight where the browser is', () => {
  afterAll(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  it('on New Year\'s morning it is the new year, also for a job added then (the clock in UTC is still in the old one)', () => {
    vi.stubEnv('TZ', 'Asia/Bangkok');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T16:59:00Z')); // 23:59 there
    expect([beYear(), newDeal({ id: 'a', client: 'ก' }, 'me').year]).toEqual(['2569', '2569']);
    vi.setSystemTime(new Date('2026-12-31T17:01:00Z')); // 00:01 there
    expect([beYear(), newDeal({ id: 'a', client: 'ก' }, 'me').year]).toEqual(['2570', '2570']);
    expect([beYear('2026-12-31'), newDeal({ id: 'a', client: 'ก' }, 'me', '2026-12-31T18:00:00.000Z').year]).toEqual(['2569', '2570']);
  });
});

describe('Sales Tracker between two browsers (real Code.gs, real dataset)', () => {
  let base: Dataset;
  let R: RoundRaw[];
  let sim: GasSim;
  let A: GccEngine, B: GccEngine;
  const mk = () => {
    const e = new GccEngine();
    e.base = structuredClone(base);
    e.R = R.map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
    e.ref = '2026-10-06';
    e.rebuild();
    e.loading = false;
    e.transport = async (_u, body) => sim.post(body);
    e.fileTransport = async (_u, body) => sim.post(body); // never the network (a hanging fetch would block uploads)
    e.store = memoryStore();
    return e;
  };
  beforeAll(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-06T05:00:00Z')); // "today" for stage dates and closing dates
    const g = json('gcc.json'), c = json('gcc-certs.json');
    // the public files have no phone numbers since they moved into the team's records: made-up ones (contacts.fixture.ts)
    base = { asOf: g.asOf, dicts: g.dicts, rows: withFakeRows(g.rows), cdicts: c.dicts, certs: withFakeCerts(c.rows), source: 'file' };
    R = json('rounds.json');
    sim = createGasSim({ teamKey: KEY });
    A = mk();
    B = mk();
    expect(await A.teamConnect(URL, KEY)).toBe(true);
    expect(await B.teamConnect(URL, KEY)).toBe(true);
  });
  afterAll(() => {
    A.dispose();
    B.dispose();
    vi.useRealTimers();
  });
  const cos = () => A.B.companies.filter((c) => c.ids.length === 1 && c.phone).slice(100, 110);

  it('a customer added by hand becomes a company everyone can find and track', async () => {
    const id = A.addCustomer({ name: 'บริษัท ทดลองเพิ่มเอง จำกัด', jur: '0105599999999', prov: 'เชียงใหม่', ind: 'อาหาร', biz: 'ผลิตอาหาร', addr: '', phone: '053-000-111', email: 'a@b.co', web: '', contact: 'คุณดี', note: '' });
    expect(id).toBeGreaterThanOrEqual(CUSTOM_ID_MIN);
    const c = A.company(id)!;
    expect(c.code).toMatch(/^NEW-/);
    expect(c.src & 16).toBe(16);
    expect(A.B.D.prov[c.prov]).toBe('เชียงใหม่');
    A.setStage(id, 'interested'); // CRM records on it are shared too
    await A.teamSync();
    await B.teamSync();
    expect(B.company(id)?.name).toBe('บริษัท ทดลองเพิ่มเอง จำกัด');
    expect(B.stage(id)).toBe('interested');
    expect(A.similarCompanies('บริษัท ทดลองเพิ่มเอง จำกัด', '').map((x) => x.id)).toContain(id);
  });

  it('starred companies go to the tracker in one step, with their contact details; no duplicates per year', async () => {
    const [c1, c2] = cos();
    A.toggleWatch(c1.id);
    A.toggleWatch(c2.id);
    const r1 = A.addDealsFromCompanies(A.crm.watch, { section: 'TGO', year: '2569' });
    expect(r1).toMatchObject({ added: 2, skipped: 0 });
    expect(A.addDealsFromCompanies([c1.id], { year: '2569' })).toMatchObject({ added: 0, skipped: 1 });
    const d1 = A.dealsOf(c1.id)[0];
    expect(d1).toMatchObject({ client: c1.name, phone: c1.phone, section: 'TGO', source: ['TGO'], year: '2569', jobStatus: 'open' });
    await A.teamSync();
    await B.teamSync();
    expect(B.dealsOf(c1.id).map((d) => d.id)).toEqual([d1.id]);
  });

  it('two people updating different stages of one deal both keep their change', async () => {
    const d = Object.values(A.sales.deals)[0];
    A.setStep(d.id, 'CALL1', { d: '2026-10-01', n: 'โทรแล้ว สนใจ' });
    B.setStep(d.id, 'QUOTATION', { d: '', n: 'ส่งใบเสนอราคา QT-001' }); // no date → today
    await A.teamSync();
    await B.teamSync();
    await A.teamSync();
    for (const e of [A, B]) {
      expect(e.sales.steps[`${d.id}/CALL1`].n).toBe('โทรแล้ว สนใจ');
      expect(e.sales.steps[`${d.id}/QUOTATION`]).toMatchObject({ n: 'ส่งใบเสนอราคา QT-001', d: '2026-10-06' });
    }
    expect(lastContact(A.sales, A.sales.deals[d.id], '2026-10-06')).toBe('2026-10-06'); // the latest stage date counts as the last contact
    A.setStep(d.id, 'FOLLOW1', { d: '2026-12-01', n: 'นัดติดตาม' }); // a planned (future) date is not a contact
    expect(lastContact(A.sales, A.sales.deals[d.id], '2026-10-06')).toBe('2026-10-06');
  });

  it('closing, deleting and list changes reach the other browser', async () => {
    const [d1, d2] = Object.values(A.sales.deals).filter((d) => d.year === '2569');
    A.updateDeal(d1.id, { jobStatus: 'closed' });
    A.setSalesList('services', [...A.sales.cfg.services, 'บริการใหม่']);
    B.deleteDeal(d2.id);
    await A.teamSync();
    await B.teamSync();
    await A.teamSync();
    expect(B.sales.deals[d1.id]).toMatchObject({ jobStatus: 'closed', closedDate: '2026-10-06' });
    expect(B.sales.cfg.services).toContain('บริการใหม่');
    expect(A.sales.deals[d2.id]).toBeUndefined();
    expect(Object.keys(A.sales.steps).some((k) => k.startsWith(d2.id + '/'))).toBe(false);
    expect(Object.values(B.sales.log).some((l) => l.action === 'ปิดงาน')).toBe(true);
  });

  it('a confirmed quotation becomes the forecast and fills the QUOTATION stage', async () => {
    const d = A.addDeal({ client: 'ลูกค้าไม่มีในทะเบียน', section: 'Partner', year: '2569' });
    expect(d.gid).toBeNull();
    const file = Object.assign(new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), { name: 'QT-2569-001.pdf' });
    const doc = await A.attachDoc(d.id, file, { kind: 'quotation', amount: 107000, target: 'forecast', basis: 'total', detected: 107000, docNo: 'QT-2569-001', docDate: '2026-10-03' });
    expect(dealMoney(A.sales, A.sales.deals[d.id])).toMatchObject({ forecast: 107000, fcConfirmed: true });
    expect(A.sales.steps[`${d.id}/QUOTATION`]).toEqual({ d: '2026-10-03', n: 'ใบเสนอราคา QT-2569-001 · 107,000 บาท' });
    expect(await (await A.docBlob(doc)).text()).toBe('%PDF-1.4 test');
    A.updateDeal(d.id, { forecast: 90000 }); // typing a forecast replaces the document's (now unconfirmed)
    expect(dealMoney(A.sales, A.sales.deals[d.id])).toMatchObject({ forecast: 90000, fcConfirmed: false });
    await A.teamSync();
    await B.teamSync();
    expect(Object.values(B.sales.docs).find((x) => x.id === doc.id)).toMatchObject({ amount: 107000, docNo: 'QT-2569-001' });
  });

  it('attached files go to the team\'s Drive after a sync and open in another browser', async () => {
    A.fileTransport = B.fileTransport = async (_u, body) => sim.post(body);
    const d = A.addDeal({ client: 'ลูกค้าแนบไฟล์', section: 'Partner', year: '2569' });
    const bytes = new Uint8Array(3000).map((_, i) => (i * 7) % 256);
    const file = Object.assign(new Blob([bytes], { type: '' }), { name: 'INV-0099.pdf' }); // no type from the browser
    const doc = await A.attachDoc(d.id, file, { kind: 'invoice', amount: 53500, target: 'actual', basis: 'total', detected: 53500, docNo: 'INV-0099', docDate: '' });
    expect(doc.mime).toBe('application/pdf');
    expect(A.sales.steps[`${d.id}/PAY1`].n).toContain('53,500');
    await A.teamSync();
    await vi.waitFor(() => expect(A.sales.docs[`${d.id}/${doc.id}`].fileId).not.toBe(''), WAIT);
    await A.teamSync(); // sends the record that now carries the Drive file id
    await B.teamSync();
    const meta = B.sales.docs[`${d.id}/${doc.id}`];
    expect(meta.fileId).toBe(A.sales.docs[`${d.id}/${doc.id}`].fileId);
    expect(new Uint8Array(await (await B.docBlob(meta)).arrayBuffer())).toEqual(bytes);
    expect(dealMoney(B.sales, B.sales.deals[d.id])).toMatchObject({ actual: 53500, acConfirmed: true });
    B.deleteDoc(d.id, doc.id); // removes the Drive file too
    await vi.waitFor(() => expect(sim.post({ action: 'file', key: KEY, fileId: meta.fileId }).error).toBe('not_found'), WAIT);
  });

  it('imports the old tracker backup, links known companies, and re-importing never overwrites the team\'s edits', async () => {
    const [c] = cos().slice(5);
    // a name two different registry companies share is not linked to either
    const seen = new Set<string>();
    const twin = A.B.companies.filter((x) => x.ids.length === 1 && norm(x.name).length >= 3).find((x) => seen.has(norm(x.name)) || !seen.add(norm(x.name)));
    expect(twin).toBeTruthy(); // the real registry has such names
    const rows = [
      { type: 'section', name: 'งานเก่า' },
      { type: 'client', client: c.name, resp: 'เอ', forecast: '50,000-80,000', progress: { CALL1: { d: '2026-09-01', n: '<b>นัดแล้ว</b>' } } },
      { type: 'client', client: 'ไม่มีในทะเบียนแน่นอน' },
      ...(twin ? [{ type: 'client', client: twin.name }] : []),
    ];
    const f = (r: unknown[]) => Object.assign(new Blob([JSON.stringify({ sources: ['TGO'], services: ['CFO'], progress: ['CALL1', 'CLOSED DEAL'], rows: r })]), { name: 'ตารางติดตามสถานะการขาย_2568.json' }) as File;
    const r = await A.importTracker(f(rows), '2568');
    expect(r).toMatchObject({ deals: rows.length - 1, skipped: 0, linked: 1, ambiguous: twin ? 1 : 0, inexact: 1, years: ['2568'] });
    expect(A.sales.cfg.sections).toContain('งานเก่า');
    const mine = Object.values(A.sales.deals).find((d) => d.year === '2568' && d.gid === c.id)!;
    expect(mine.forecast).toBe(50000);
    expect(Object.values(A.sales.log).some((l) => l.deal === mine.id && l.detail.includes('50,000-80,000'))).toBe(true);
    expect(A.sales.steps[`${mine.id}/CALL1`].n).toBe('นัดแล้ว');
    // the team works on the deal, then someone imports the same (older) file again
    A.updateDeal(mine.id, { forecast: 75000 });
    A.setStep(mine.id, 'CALL1', { d: '2026-09-01', n: 'นัดแล้ว ส่งใบเสนอราคาแล้ว' });
    const again = await A.importTracker(f(rows), '2568');
    expect(again).toMatchObject({ deals: 0, skipped: rows.length - 1 });
    expect(A.sales.deals[mine.id].forecast).toBe(75000);
    expect(A.sales.steps[`${mine.id}/CALL1`].n).toBe('นัดแล้ว ส่งใบเสนอราคาแล้ว');
    // a newer download where the section was renamed still finds the same rows
    expect((await A.importTracker(f([{ type: 'section', name: 'ชื่อใหม่' }, ...rows.slice(1)]), '2568')).deals).toBe(0);
    const ds = Object.values(A.sales.deals).filter((d) => d.year === '2568');
    expect(ds).toHaveLength(rows.length - 1);
    await A.teamSync();
    await B.teamSync();
    expect(Object.values(B.sales.deals).filter((d) => d.year === '2568')).toHaveLength(rows.length - 1);
  });

  it('editing one field after another is one history entry, not one per save', () => {
    const d = A.addDeal({ client: 'ประวัติสั้น', year: '2566' });
    const n = () => Object.values(A.sales.log).filter((l) => l.deal === d.id).length;
    const base = n();
    A.updateDeal(d.id, { phone: '021234567' });
    A.updateDeal(d.id, { email: 'a@b.co' });
    A.updateDeal(d.id, { phone: '029999999' });
    A.setStep(d.id, 'CONTACT', { d: '', n: 'โทร' });
    A.setStep(d.id, 'CONTACT', { d: '', n: 'โทรแล้ว นัดพรุ่งนี้' });
    expect(n()).toBe(base + 2);
    const logs = Object.values(A.sales.log).filter((l) => l.deal === d.id);
    expect(logs.find((l) => l.action === 'แก้ไข')!.detail).toBe('เบอร์, อีเมล');
    expect(logs.find((l) => l.action === 'อัปเดต CONTACT')!.detail).toBe('โทรแล้ว นัดพรุ่งนี้');
    vi.setSystemTime(Date.now() + 11 * 60000); // the clock only: no sync timers fire
    A.updateDeal(d.id, { phone: '021111111' });
    expect(n()).toBe(base + 3);
  });

  it('a client already sent from the registry is not imported a second time that year', async () => {
    const [c] = cos().slice(6);
    A.addDealsFromCompanies([c.id], { year: '2567' });
    const f = Object.assign(new Blob([JSON.stringify({ rows: [{ type: 'section', name: 'TGO' }, { type: 'client', client: c.name }, { type: 'client', client: c.name }] })]), { name: 'x.json' }) as File;
    // the file has the client twice: one matches the deal already here, the second is new
    expect(await A.importTracker(f, '2567')).toMatchObject({ deals: 1, skipped: 1 });
    expect(Object.values(A.sales.deals).filter((d) => d.year === '2567' && d.client === c.name)).toHaveLength(2);
  });

  it('deals of companies that exist only on this device are not linked by id', () => {
    A.crm.stages[900001] = 'none';
    const d = A.addDeal({ gid: 900001, client: 'จาก TGO เครื่องนี้' });
    expect(d.gid).toBeNull();
  });

  it('a third browser connecting later receives the whole tracker', async () => {
    await A.teamSync();
    const C = mk();
    expect(await C.teamConnect(URL, KEY)).toBe(true);
    await vi.waitFor(() => expect(Object.keys(C.sales.deals).length).toBe(Object.keys(A.sales.deals).length), WAIT);
    expect(Object.keys(C.custom)).toEqual(Object.keys(A.custom));
    C.dispose();
  });
});

describe('old tracker files as Excel and other tools save them', () => {
  const HEAD = 'year,section,client,contactName,phone,email,resp,referral,contactDate,jobStatus,closedDate,forecast,actual,source,service,progress,syncId';
  /** Thai text the way Excel on Thai Windows saves "CSV (Comma delimited)": windows-874, no BOM. */
  const cp874 = (s: string) => Uint8Array.from([...s], (ch) => (ch >= 'ก' && ch <= '๛' ? ch.charCodeAt(0) - 0xe01 + 0xa1 : ch.charCodeAt(0)));

  it('a CSV saved as ANSI (windows-874), UTF-8 with or without BOM, or UTF-16 reads as Thai', () => {
    const csv = HEAD + '\n2569,TGO,บริษัท ทดสอบ จำกัด,คุณเอ,,,บี,,2026-10-01,open,,"1,000",,TGO,,{},S1\n';
    const ansi = decodeTrackerText(cp874(csv).buffer);
    expect(ansi).toEqual({ text: csv, encoding: 'windows-874' });
    expect(parseTrackerSheet(parseCsv(ansi.text))[0].clients[0]).toMatchObject({ client: 'บริษัท ทดสอบ จำกัด', contactName: 'คุณเอ', resp: 'บี', forecast: 1000 });
    const utf8 = new TextEncoder().encode(csv);
    expect(decodeTrackerText(utf8)).toEqual({ text: csv, encoding: 'utf-8' });
    expect(decodeTrackerText(Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8]))).toEqual({ text: csv, encoding: 'utf-8' });
    const u16 = Uint8Array.from([0xff, 0xfe, ...[...csv].flatMap((ch) => [ch.charCodeAt(0) & 255, ch.charCodeAt(0) >> 8])]);
    expect(decodeTrackerText(u16.buffer)).toEqual({ text: csv, encoding: 'utf-16le' });
  });

  it('a CSV separated by ";" or tabs (other regional settings) is read like a comma one', () => {
    const semi = parseCsv('year;section;client;forecast;source\n2569;TGO;"บริษัท ก; จำกัด";"1,500";"TGO, Partner"\n');
    expect(semi).toEqual([{ year: '2569', section: 'TGO', client: 'บริษัท ก; จำกัด', forecast: '1,500', source: 'TGO, Partner' }]);
    expect(parseTrackerSheet(semi)[0].clients[0]).toMatchObject({ client: 'บริษัท ก; จำกัด', forecast: 1500, source: ['TGO', 'Partner'] });
    expect(parseCsv('year\tclient\tforecast\r\n2569\tบริษัท ข, จำกัด\t2,000\r\n')).toEqual([{ year: '2569', client: 'บริษัท ข, จำกัด', forecast: '2,000' }]);
    expect(parseCsv('"a;b",c\n1,2')).toEqual([{ 'a;b': '1', c: '2' }]); // a ";" inside a quoted header is not a separator
  });

  it('dates saved by Excel with US settings (m/d/yyyy) are read in one order for the whole file', () => {
    const rows = (dates: [string, string][]) => parseTrackerSheet(parseCsv([HEAD, ...dates.map(([c, d], i) => `2569,TGO,ราย ${i},,,,,,${c},closed,${d},,,,,{},S1`)].join('\n')))[0].clients;
    const dates = (cs: TrackerClient[]) => cs.map((c) => [c.contactDate, c.closedDate]);
    // one date that can only be m/d ("10/13/2026") → every date of the file is m/d
    expect(dates(rows([['10/7/2026', '10/13/2026'], ['3/5/2026', '3/25/2026']]))).toEqual([['2026-10-07', '2026-10-13'], ['2026-03-05', '2026-03-25']]);
    // a Thai file: d/m, also when no date decides it
    expect(dates(rows([['7/10/2026', '13/10/2026'], ['5/3/2569', '']]))).toEqual([['2026-10-07', '2026-10-13'], ['2026-03-05', '']]);
    expect(dates(rows([['1/10/2026', '2/10/2026']]))).toEqual([['2026-10-01', '2026-10-02']]);
    // dates that disagree: each is read on its own, as before
    expect(dates(rows([['13/1/2026', '1/13/2026'], ['2/3/2026', '']]))).toEqual([['2026-01-13', '2026-01-13'], ['2026-03-02', '']]);
    // ISO dates and Excel serial numbers are never ambiguous
    expect(dates(rows([['2026-10-07', '46296'], ['10/13/2026', '']]))).toEqual([['2026-10-07', '2026-10-01'], ['2026-10-13', '']]);
    // one value on its own keeps the per-value reading
    expect(['10/7/2026', '10/13/2026'].map((x) => isoDate(x))).toEqual(['2026-07-10', '2026-10-13']);
    // the JSON backup is read the same way
    const j = parseTrackerJson({ rows: [{ type: 'client', client: 'ก', contactDate: '10/7/2026' }, { type: 'client', client: 'ข', contactDate: '10/13/2026' }] }, '2569');
    expect(j.clients.map((c) => c.contactDate)).toEqual(['2026-10-07', '2026-10-13']);
  });

  it('a row with no client or contact name but with data is kept as "(ไม่มีชื่อ)"; an untouched new row is not', () => {
    const t = parseTrackerJson({
      rows: [
        { type: 'section', name: 'TGO' },
        { type: 'client', client: '', contactName: '', phone: '0812345678', forecast: '200000', progress: { CALL1: { d: '2026-09-01', n: 'โทรแล้ว' } } },
        { type: 'client', client: '', contactName: '', forecast: 'รอคุยราคา' },
        { type: 'client', client: '', contactName: '', jobStatus: 'closed' },
        { type: 'client', client: '  ', contactName: '', progress: { QUOTATION: { d: '2026-09-05', n: '' } } },
        // what the old tracker's "add client" puts in a new row: today's date and the section's SOURCE
        { type: 'client', client: '', contact: '', contactName: '', phone: '', contactDate: '2026-10-07', jobStatus: 'open', source: ['TGO'], service: [], progress: {} },
        { type: 'client', client: 'มีชื่อ' },
      ],
    }, '2569');
    expect(t.clients.map((c) => c.client)).toEqual(['(ไม่มีชื่อ)', '(ไม่มีชื่อ)', '(ไม่มีชื่อ)', '(ไม่มีชื่อ)', 'มีชื่อ']);
    expect(t.clients[0]).toMatchObject({ section: 'TGO', phone: '0812345678', forecast: 200000, progress: { CALL1: { d: '2026-09-01', n: 'โทรแล้ว' } } });
    expect(t.clients[1]).toMatchObject({ forecast: null, forecastText: 'รอคุยราคา' });
    // unnamed rows get ids of their own (the nth row of that name, as importTracker counts them)
    const nth = new Map<string, number>();
    const ids = t.clients.map((c) => importId('2569', c, nth.set(importKey(c), (nth.get(importKey(c)) || 0) + 1).get(importKey(c))!));
    expect(new Set(ids).size).toBe(5);
    const sheet = parseTrackerSheet(parseCsv([HEAD, '2569,TGO,,,,,,,,open,,"50,000",,,,{},S1', '2569,TGO,,,,,,,2026-10-07,open,,,,TGO,,{},S1'].join('\n')));
    expect(sheet[0].clients).toHaveLength(1);
    expect(sheet[0].clients[0]).toMatchObject({ client: '(ไม่มีชื่อ)', section: 'TGO', forecast: 50000 });
    // some other list (no client column) is still not a tracker: nothing to import
    expect(parseTrackerSheet(parseCsv('name,phone,email\nก,0812345678,a@b.co')).flatMap((t) => t.clients)).toEqual([]);
  });

  it('readXlsxRows: character references, inline and rich-text strings, formulas, sparse and unnumbered cells', async () => {
    const zip = new JSZip();
    // shared strings: rich-text runs with a Japanese reading guide, an empty <t/>, an escaped "&#" that must stay as typed
    zip.file('xl/sharedStrings.xml', '<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<si><t>client</t></si><si><r><rPr><b/></rPr><t xml:space="preserve">บริษัท </t></r><r><t>ริช</t></r><rPh sb="0" eb="1"><t>ふり</t></rPh></si>' +
      '<si><t/></si><si><t>A &amp;#3610; &amp; B</t></si><si><t>forecast</t></si></sst>');
    const c = (r: string, attrs: string, body = '') => `<c r="${r}"${attrs}${body ? `>${body}</c>` : '/>'}`;
    const inl = (s: string) => `<is><t>${s}</t></is>`;
    zip.file('xl/worksheets/sheet1.xml', '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
      '<row r="1" spans="1:6" ht="20" customHeight="1"/>' + // an empty formatted row before the header
      `<row r="2">${c('A2', ' t="inlineStr"', inl('year'))}${c('B2', ' t="s"', '<v>0</v>')}${c('C2', ' t="inlineStr"', inl('contactName'))}${c('D2', ' t="inlineStr"', inl('phone'))}${c('E2', ' t="s"', '<v>4</v>')}${c('F2', ' t="inlineStr"', inl('note'))}</row>` +
      // openpyxl: every Thai letter as a decimal reference; a rich-text inline string; a phone stored as a number
      `<row r="3">${c('A3', ' t="n"', '<v>2569</v>')}${c('B3', ' t="inlineStr"', '<is><r><rPr><b val="1"/></rPr><t xml:space="preserve">&#3610;&#3619;&#3636;&#3625;&#3633;&#3607; </t></r><r><t>&#x0E01; &#3592;&#3635;&#3585;&#3633;&#3604;</t></r></is>')}` +
      `${c('C3', ' t="inlineStr"', inl('&#3588;&#3640;&#3603;&#3648;&#3629;'))}${c('D3', ' t="n"', '<v>812345678</v>')}${c('E3', ' t="inlineStr"', inl('1.5 &#3621;&#3657;&#3634;&#3609;'))}${c('F3', ' t="s"', '<v>3</v>')}</row>` +
      // shared rich text; a formula with its last result; a string formula; a formula never calculated; a skipped column
      `<row r="4">${c('A4', '', '<f>2568+1</f><v>2569</v>')}${c('B4', ' s="2" t="s"', '<v>1</v>')}${c('C4', ' t="str"', '<f>"คุณ"&amp;"บี"</f><v>คุณบี</v>')}${c('E4', '', '<f>SUM(X1:X2)</f><v></v>')}</row>` +
      '<row r="5"><c r="A5" s="3"/><c r="B5" s="3"/></row>' + // formatted but empty
      // cells without r="…" (optional): each is the one after the previous; attributes in another order; an empty shared string
      `<row r="6"><c t="n"><v>2569</v></c><c s="1" r="B6" t="inlineStr"><is><t>r ไม่ได้อยู่หน้า</t></is></c><c t="s"><v>2</v></c>${c('E6', ' t="n"', '<v>5000</v>')}<c t="inlineStr"><is><t>ถัดจาก E</t></is></c></row>` +
      '</sheetData></worksheet>');
    const rows = await readXlsxRows(new Blob([await zip.generateAsync({ type: 'arraybuffer' })]));
    expect(rows).toEqual([
      { year: '2569', client: 'บริษัท ก จำกัด', contactName: 'คุณเอ', phone: '812345678', forecast: '1.5 ล้าน', note: 'A &#3610; & B' },
      { year: '2569', client: 'บริษัท ริช', contactName: 'คุณบี', phone: '', forecast: '', note: '' },
      { year: '2569', client: 'r ไม่ได้อยู่หน้า', contactName: '', phone: '', forecast: '5000', note: 'ถัดจาก E' },
    ]);
    expect(parseTrackerSheet(rows)[0].clients[0]).toMatchObject({ client: 'บริษัท ก จำกัด', phone: '0812345678', forecast: 1500000, forecastText: '' });
  });
});
