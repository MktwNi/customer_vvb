/**
 * ผู้ดูแลหลัก and ผู้ดูแลรอง on the jobs themselves (lib/owners.ts): a job read from a text with several names, and the
 * filters, the search and the counts, where a job is everyone's who is on it, while its money is the main one's.
 */
import { describe, expect, it } from 'vitest';
import { emptySales, filterDeals, listValues, mainOnly, newDeal, NONE, normSalesFilter, salesStats, toDeal, type Deal, type SalesState } from './sales';
import { liveCount, tableFilter, trackerFields } from './salesUi';
import { dealSig } from './bulk';

const T = '2026-10-12', Y = '2569';
const deal = (id: string, p: Partial<Deal> = {}): Deal => newDeal({ id, client: 'บริษัท ' + id, year: Y, section: 'TGO', ...p }, 'me', '2026-09-01T03:00:00.000Z');
const state = (deals: Deal[]): SalesState => ({ ...emptySales(), deals: Object.fromEntries(deals.map((d) => [d.id, d])) });
const ids = (ds: Deal[]) => ds.map((d) => d.id).sort();

describe('a job whose people were typed as one text', () => {
  it('is read as its main one and the others', () => {
    const d = toDeal({ client: 'ก', resp: 'สมชาย, มาลี', at: '2026-01-01' }, 'a')!;
    expect([d.resp, d.co]).toEqual(['สมชาย', ['มาลี']]);
    const e = toDeal({ client: 'ก', resp: 'สมชาย.สมหญิง,วิชัย' }, 'a')!;
    expect([e.resp, e.co]).toEqual(['สมชาย', ['สมหญิง', 'วิชัย']]);
  });
  it('is made the same way (an import, a form)', () => {
    const d = newDeal({ id: 'a', client: 'ก', resp: 'สมชาย,มาลี', co: ['วิชัย'] }, 'me');
    expect([d.resp, d.co]).toEqual(['สมชาย', ['มาลี', 'วิชัย']]);
  });
  it('reads back what it was saved as, and a job of one person has no list at all', () => {
    const d = toDeal({ client: 'ก', resp: 'สมชาย', co: ['มาลี'] }, 'a')!;
    expect(toDeal(JSON.parse(JSON.stringify(d)), 'a')).toEqual(d);
    for (const one of [{ resp: 'สมชาย' }, { resp: 'สมชาย', co: [] }, { resp: 'สมชาย', co: ['สมชาย'] }, { resp: 'สมชาย', co: 'มาลี' }]) expect('co' in toDeal({ client: 'ก', ...one }, 'a')!).toBe(false);
  });
  it('drops what is not a name from the list', () => {
    expect(toDeal({ client: 'ก', resp: 'สมชาย', co: ['มาลี', 5, null, { a: 1 }, ' '] }, 'a')!.co).toEqual(['มาลี']);
  });
});

describe('the person filter: everyone on the job', () => {
  const S = state([deal('a', { resp: 'สมชาย', co: ['มาลี'] }), deal('b', { resp: 'มาลี' }), deal('c', { resp: 'วิชัย' }), deal('d')]);
  const F = (resp: { v: string[]; not?: true; main?: true }) => ids(filterDeals(S, { year: Y, resp }, T));
  it('finds a job by its main one and by the others', () => {
    expect(F({ v: ['มาลี'] })).toEqual(['a', 'b']);
    expect(F({ v: ['สมชาย'] })).toEqual(['a']);
    expect(F({ v: ['มาลี'], not: true })).toEqual(['c', 'd']);
  });
  it('a job nobody looks after is "ไม่ระบุ", and no other', () => {
    expect(F({ v: [NONE] })).toEqual(['d']);
    expect(listValues(S.deals.a, 'resp')).toEqual(['สมชาย', 'มาลี']);
  });
  it('the main one only, when asked', () => {
    expect(F({ v: ['มาลี'], main: true })).toEqual(['b']);
    expect(F({ v: ['มาลี'], main: true, not: true })).toEqual(['a', 'c', 'd']);
    expect(F({ v: [NONE], main: true })).toEqual(['d']);
  });
  it('the flag is kept on ผู้รับผิดชอบ alone, and only with a name', () => {
    expect(normSalesFilter({ year: Y, resp: { v: ['มาลี'], main: true } }).resp).toEqual({ v: ['มาลี'], main: true });
    expect(normSalesFilter({ year: Y, resp: { v: [], main: true } }).resp).toBeUndefined();
    expect(normSalesFilter({ year: Y, source: { v: ['TGO'], main: true } }).source).toEqual({ v: ['TGO'] });
  });
  it('the search finds a job by any of its people', () => {
    expect(ids(filterDeals(S, { year: Y, q: 'มาลี' }, T))).toEqual(['a', 'b']);
  });
  it('the choices name everyone and count what the filter would show', () => {
    const yearDeals = filterDeals(S, { year: Y }, T);
    const f = trackerFields(S, { year: Y }, { yearDeals, job: 'open', me: 'มาลี', today: T }).find((x) => x.key === 'resp')!;
    expect(f.options.map((o) => [o.v, o.n])).toEqual([['มาลี', 2], ['วิชัย', 1], ['สมชาย', 1], [NONE, 1]]);
    for (const o of f.options) expect(liveCount(S, { year: Y }, 'resp', { v: [o.v] }, 'open', T)).toBe(o.n);
  });
});

describe('สรุปผู้บริหาร filters by the main one, as it counts', () => {
  const S = state([deal('a', { resp: 'สมชาย', co: ['มาลี'], forecast: 100 }), deal('b', { resp: 'มาลี', forecast: 30 })]);
  const yearDeals = filterDeals(S, { year: Y }, T);
  it('a person\'s filtered figures equal that person\'s row of the whole', () => {
    const all = salesStats(S, yearDeals, T, true);
    for (const who of ['สมชาย', 'มาลี']) {
      const one = salesStats(S, filterDeals(S, mainOnly({ year: Y, resp: { v: [who] } }), T), T, true);
      const row = all.byResp[who];
      expect([one.forecast, Object.keys(one.byResp)]).toEqual([row.forecast, [who]]);
    }
  });
  it('its field says ผู้ดูแลหลัก and counts those', () => {
    const f = trackerFields(S, { year: Y }, { yearDeals, job: '', me: '', today: T, dash: true, main: true }).find((x) => x.key === 'resp')!;
    expect(f.label).toBe('ผู้ดูแลหลัก');
    expect(f.options.map((o) => [o.v, o.n])).toEqual([['มาลี', 1], ['สมชาย', 1]]);
    expect(f.only).toBeUndefined();
  });
  it('its link into the table takes that along', () => {
    expect(tableFilter(mainOnly({ year: Y, resp: { v: ['มาลี'] } })).resp).toEqual({ v: ['มาลี'], main: true });
    expect(mainOnly({ year: Y })).toEqual({ year: Y });
  });
});

describe('the table offers "เฉพาะผู้ดูแลหลัก" once a job has ผู้ดูแลรอง', () => {
  const field = (S: SalesState, F = {}) => trackerFields(S, { year: Y, ...F }, { yearDeals: filterDeals(S, { year: Y }, T), job: 'open', me: '', today: T }).find((x) => x.key === 'resp')!;
  it('and not before', () => {
    expect(field(state([deal('a', { resp: 'สมชาย' })])).only).toBeUndefined();
    expect(field(state([deal('a', { resp: 'สมชาย', co: ['มาลี'] })])).only).toMatchObject({ label: 'ผู้ดูแลหลัก', tick: 'เฉพาะผู้ดูแลหลัก' });
    // one already set (a link from สรุปผู้บริหาร) can always be taken off
    expect(field(state([deal('a', { resp: 'สมชาย' })]), { resp: { v: ['สมชาย'], main: true } }).only).toBeTruthy();
  });
  it('with it on, the counts are of the main ones', () => {
    const S = state([deal('a', { resp: 'สมชาย', co: ['มาลี'] }), deal('b', { resp: 'มาลี' })]);
    for (const F of [{}, { resp: { v: ['มาลี'], main: true } }]) {
      expect(field(S, F).options.map((o) => [o.v, o.n])).toEqual([['มาลี', 2], ['สมชาย', 1]]);
      expect(field(S, F).only!.options.map((o) => [o.v, o.n])).toEqual([['มาลี', 1], ['สมชาย', 1]]);
    }
  });
});

it('a job whose ผู้ดูแลรอง changed is not the same row any more (เลิกทำ after a send leaves it)', () => {
  expect(dealSig(deal('a', { resp: 'สมชาย' }))).not.toBe(dealSig(deal('a', { resp: 'สมชาย', co: ['มาลี'] })));
});
