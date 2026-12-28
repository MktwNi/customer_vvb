import { describe, expect, it } from 'vitest';
import type { GccEngine } from './engine';
import { EMPTY_FILTERS, MULTI, VAL_SEP, filterAll, joinVals, mailedIds, splitVals, type Filters } from './search';
import type { Cert, Company } from './types';

// Synthetic companies: only the fields the filters read. rndKey is the round a company's CFO renewal falls in.
const co = (id: number, rndKey: string) =>
  ({ id, name: `บริษัท ${id}`, hay: `บริษัท ${id}`, tgt: 0, src: 0, ind: 0, prov: 0, type: 0, cfoSt: 'soon', rndKey, days: id, giLive: null, giMax: null, hasPh: false, invest: null, newYm: '', fl: {}, ids: [id] }) as unknown as Company;
const ROWS = [co(1, '6/2569'), co(2, '1/2570'), co(3, '2/2570'), co(4, 'later'), co(5, '')];
const engine = (companies: Company[]) => ({ crm: { stages: {}, owners: {} }, B: { companies, certs: [] } }) as unknown as GccEngine;
/** the ids of the companies a rnd filter string keeps, in order */
const kept = (rnd: string) => filterAll(engine(ROWS), { ...EMPTY_FILTERS, rnd }).out.map((c) => (c as Company).id);

describe('rounds filter: one value, several values', () => {
  it('one round keeps the companies whose round it is (the value Notes sets)', () => {
    expect(kept('6/2569')).toEqual([1]);
    expect(kept('2/2570')).toEqual([3]);
  });

  it('several rounds, comma-joined, keep the companies in any of them', () => {
    expect(kept('6/2569,1/2570')).toEqual([1, 2]);
    expect(kept('1/2570,2/2570,6/2569')).toEqual([1, 2, 3]);
  });

  it('spaces around a round are ignored', () => {
    expect(kept('6/2569, 1/2570')).toEqual([1, 2]);
  });

  it('an unknown round matches nothing, and does not spoil a known one chosen with it', () => {
    expect(kept('9/2599')).toEqual([]);
    expect(kept('9/2599,2/2570')).toEqual([3]);
  });

  it('later keeps the companies after the rounds in the table, alone or with others', () => {
    expect(kept('later')).toEqual([4]);
    expect(kept('later,6/2569')).toEqual([1, 4]);
  });

  it('empty = no filter: no rounds chosen keeps every company, company without a round included', () => {
    const all = [1, 2, 3, 4, 5];
    expect(kept('')).toEqual(all);
    expect(kept(',')).toEqual(all);
    expect(kept(' , ')).toEqual(all);
  });

  it('a company with no round is out as soon as any round is chosen', () => {
    expect(kept('6/2569,1/2570')).not.toContain(5);
  });
});

describe('จังหวัด and กลุ่มอุตสาหกรรม: one value, several values', () => {
  // [id, province, industry]: places in the registry's lists, which is what the page and the other pages' links set
  const rows = [[1, 5, 1], [2, 12, 1], [3, 12, 7], [4, 0, 7], [5, 1, 10], [6, 10, 0]].map(([id, prov, ind]) => ({ ...co(id, ''), prov, ind }) as Company);
  const ids = (f: Partial<Filters>) => filterAll(engine(rows), { ...EMPTY_FILTERS, ...f }).out.map((c) => (c as Company).id);

  it('one province, or one industry, alone keeps its companies (as ภาพรวม and แผนที่ set it)', () => {
    expect(ids({ prov: '12' })).toEqual([2, 3]);
    expect(ids({ ind: '7' })).toEqual([3, 4]);
  });

  it('two provinces keep the companies in either', () => {
    expect(ids({ prov: '5,12' })).toEqual([1, 2, 3]);
  });

  it('several industries keep the companies in any of them', () => {
    expect(ids({ ind: '1,10' })).toEqual([1, 2, 5]);
    expect(ids({ ind: '10,7,1' })).toEqual([1, 2, 3, 4, 5]);
  });

  it('provinces and industries together: in one of the provinces and in one of the industries', () => {
    expect(ids({ prov: '5,12', ind: '7,10' })).toEqual([3]);
  });

  it('the first of a list (place 0) is a choice like the others, not "no filter"', () => {
    expect(ids({ prov: '0' })).toEqual([4]);
    expect(ids({ prov: '0,5' })).toEqual([1, 4]);
    expect(ids({ ind: '0,10' })).toEqual([5, 6]);
  });

  it('a value is matched whole: 1 is not 10 or 12', () => {
    expect(ids({ prov: '1' })).toEqual([5]);
    expect(ids({ prov: '1,5' })).toEqual([1, 5]);
  });

  it('nothing chosen = no filter', () => {
    const all = [1, 2, 3, 4, 5, 6];
    expect(ids({ prov: '', ind: '' })).toEqual(all);
    expect(ids({ prov: ',', ind: ' , ' })).toEqual(all);
  });

  it('a place that is not in the lists matches nothing, and does not spoil one chosen with it', () => {
    expect(ids({ prov: '99' })).toEqual([]);
    expect(ids({ prov: '99,5' })).toEqual([1]);
  });

  /** the certificates a filter keeps, one for each of these companies, by the company's id */
  const certIds = (cos: Company[], f: Partial<Filters>) => {
    const certs = cos.map((c) => ({ cid: c.id * 100, co: c, gid: c.id, st: 'active', hay: '', org: c.name, ap: `2026-01-0${c.id}`, days: c.id }) as unknown as Cert);
    const e = { crm: { stages: {}, owners: {} }, B: { companies: cos, certs } } as unknown as GccEngine;
    return filterAll(e, { ...EMPTY_FILTERS, view: 'cert', sort: 'exp', ...f }).out.map((c) => (c as Cert).gid);
  };

  it('ใบรับรอง CFO: the certificates of the companies in any of the provinces', () => {
    expect(certIds(rows, { prov: '5,12' })).toEqual([1, 2, 3]);
    expect(certIds(rows, { prov: '5,12', ind: '7,10' })).toEqual([3]);
  });

  it('provinces, industries and rounds at once: companies, and certificates, that are in all three', () => {
    // [id, province, industry, round]: 3, 4 and 5 are each out for one of the three alone
    const cos = ([[1, 5, 1, '6/2569'], [2, 12, 7, '2/2570'], [3, 1, 1, '6/2569'], [4, 5, 0, '6/2569'], [5, 12, 7, '1/2570']] as const).map(([id, prov, ind, rnd]) => ({ ...co(id, rnd), prov, ind }) as Company);
    const f = { prov: '5,12', ind: '1,7', rnd: '6/2569,2/2570' };
    expect(filterAll(engine(cos), { ...EMPTY_FILTERS, ...f }).out.map((c) => (c as Company).id)).toEqual([1, 2]);
    expect(certIds(cos, f)).toEqual([1, 2]);
  });
});

describe('the filters that take several values (MULTI: the ones the page gives ticks)', () => {
  it('are the rounds, the provinces and the industries', () => {
    expect([...MULTI].sort()).toEqual(['ind', 'prov', 'rnd']);
  });

  // a filter given ticks on the page but read as one value here would find nothing as soon as two are ticked
  it.each([...MULTI])('%s: two values keep what each of them keeps alone, together', (k) => {
    const rows = [1, 2, 3].map((n) => ({ ...co(n, String(n)), prov: n, ind: n }) as Company);
    const ids = (v: string) => filterAll(engine(rows), { ...EMPTY_FILTERS, [k]: v }).out.map((c) => (c as Company).id);
    expect(ids('1')).toEqual([1]);
    expect(ids('3')).toEqual([3]);
    expect(ids(joinVals(['1', '3']))).toEqual([1, 3]);
  });
});

describe('the value string of a several-value filter', () => {
  it('joins the ticks with a comma and reads them back', () => {
    expect(VAL_SEP).toBe(',');
    expect(joinVals(['6/2569', '1/2570'])).toBe('6/2569,1/2570');
    expect([...splitVals('6/2569,1/2570')]).toEqual(['6/2569', '1/2570']);
  });

  it('one tick is that value alone, and no tick is the empty string (no filter)', () => {
    expect(joinVals(['6/2569'])).toBe('6/2569');
    expect([...splitVals('6/2569')]).toEqual(['6/2569']);
    expect(joinVals([])).toBe('');
    expect([...splitVals('')]).toEqual([]);
  });
});

describe('อีเมล filter: sent / not yet', () => {
  // company 2 was sent an offer (an e-mail), 3 only called, 4 e-mailed under a merged row (alias 40 → 4),
  // 5's person (p-5) e-mailed: a person's log is not the company's
  const log = {
    2: [{ at: '2026-12-01T03:00:00Z', by: 'a', type: 'email', result: 'รอติดต่อกลับ', text: 'เสนอบริการงานทวนสอบผ่านอีเมล' }],
    3: [{ at: '2026-12-01T03:00:00Z', by: 'a', type: 'call', result: 'คุยแล้ว' }],
    40: [{ at: '2026-12-02T03:00:00Z', by: 'a', type: 'email', result: 'ส่งข้อมูลแล้ว' }],
    'p-5': [{ at: '2026-12-02T03:00:00Z', by: 'a', type: 'email' }],
  };
  const alias = new Map([[40, 4]]);
  const eng = { crm: { stages: {}, owners: {}, log }, B: { companies: ROWS, certs: [] }, canonical: (id: number) => alias.get(id) ?? id } as unknown as GccEngine;
  const ids = (mail: string) => filterAll(eng, { ...EMPTY_FILTERS, mail }).out.map((c) => (c as Company).id);

  it('ส่งอีเมลแล้ว keeps the companies with an e-mail contact recorded, merged rows read as their company', () => {
    expect(ids('1')).toEqual([2, 4]);
    expect([...mailedIds(eng)].sort()).toEqual([2, 4]);
  });

  it('ยังไม่ได้ส่งอีเมล keeps the rest: a call alone, or a person\'s own e-mail, is not the company e-mailed', () => {
    expect(ids('0')).toEqual([1, 3, 5]);
  });

  it('no choice keeps every company, and a company with no log at all is not sent', () => {
    expect(ids('')).toEqual([1, 2, 3, 4, 5]);
    expect(ids('0')).toContain(1);
  });
});
