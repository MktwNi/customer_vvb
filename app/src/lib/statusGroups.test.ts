import { describe, expect, it } from 'vitest';
import { STATUS_KEY, markRec } from './custStatus';
import { APART_SHOW, byCompany, cutRows, groupKeyOf, groupLate, groupSums, pastCut, statusGroups, type StGroup } from './statusGroups';
import { jointRows } from './joint';
import { emptySales, filterDeals, newDeal, statusSums, type Deal, type SalesState } from './sales';

const T = '2026-12-29';
const deal = (id: string, section: string, p: Partial<Deal> = {}): Deal => newDeal({ id, client: 'บริษัท ' + id, year: '2569', section, ...p }, 'me', '2026-12-20T03:00:00.000Z');
const wait = (day = '', why = '') => markRec({ st: 'wait', day, why });
const YES = { d: '2026-12-10', n: 'YES' }, NO = { d: '2026-12-10', n: 'NO' };
const state = (deals: Deal[], steps: SalesState['steps'] = {}): SalesState => {
  const S = { ...emptySales(), deals: Object.fromEntries(deals.map((d, i) => [d.id, { ...d, order: i }])), steps };
  S.cfg = { ...S.cfg, sections: ['งานแสดงสินค้า', 'แนะนำต่อ'] };
  return S;
};
const see = (g: StGroup[]) => g.map((x) => [x.key, x.rows.map((r) => (r.k === 'deal' ? r.d.id : `${r.g.head.id}(${r.shown.map((d) => d.id).join('')})`)).join(' ')]);
/** (as the table has them: those Waiting are not in it) */
const groups = (S: SalesState, st?: Parameters<typeof statusGroups>[3]) => statusGroups(S, jointRows(S, filterDeals(S, { year: '2569', st, job: 'open', noWait: true }, T)), T, st);

describe('the groups of the table', () => {
  const S = state(
    [deal('a', 'งานแสดงสินค้า'), deal('b', 'งานแสดงสินค้า'), deal('c', 'แนะนำต่อ'), deal('d', 'แนะนำต่อ'), deal('e', 'แนะนำต่อ'), deal('f', ''), deal('g', 'งานแสดงสินค้า')],
    { 'b/CLOSED DEAL': YES, ['c/' + STATUS_KEY]: wait(), ['d/' + STATUS_KEY]: wait('2027-01-04'), ['e/' + STATUS_KEY]: wait('2026-12-28'), 'g/CLOSED DEAL': NO },
  );
  it('the หมวด with those who count, then ไม่ได้งาน; those Waiting stand in a tab of their own', () => {
    expect(see(groups(S))).toEqual([['งานแสดงสินค้า', 'a b'], ['', 'f'], ['@lost', 'g']]);
    expect(groups(S).map((g) => g.name)).toEqual(['งานแสดงสินค้า', 'ไม่ระบุหมวด', 'ไม่ได้งาน']);
  });
  it('a status picked leaves its rows alone, the four that count in their หมวด', () => {
    expect(see(groups(S, 'won'))).toEqual([['งานแสดงสินค้า', 'b']]);
    expect(see(groups(S, 'new'))).toEqual([['งานแสดงสินค้า', 'a'], ['', 'f']]);
    expect(see(groups(S, 'lost'))).toEqual([['@lost', 'g']]);
    expect(groups(S, 'quoted')).toEqual([]);
  });
  it('says where an open job stands', () => {
    expect(['a', 'e', 'g', 'f'].map((id) => groupKeyOf(S, S.deals[id], T))).toEqual(['งานแสดงสินค้า', null, '@lost', '']);
  });
  it('and how many in each are to be contacted', () => {
    // (won 19 days ago and no installments planned: to be contacted, as before)
    expect(groups(S).map((g) => groupLate(S, g.rows, T))).toEqual([1, 0, 0]);
    // (what stands at each group's name, worked out for all of them at once: g is lost, so nothing is left but closing it)
    expect([...groupSums(S, groups(S), T, false)].map(([k, x]) => [k, x.n, x.late, x.rd])).toEqual([['งานแสดงสินค้า', 2, 1, 0], ['', 1, 0, 0], ['@lost', 1, 0, 1]]);
    const old = state([deal('a', '', { at: '2026-11-01T03:00:00.000Z' })]);
    expect(groupLate(old, groups(old)[0].rows, T)).toBe(1);
  });
});

describe('a joint quotation stands whole', () => {
  const S = state([deal('h', 'แนะนำต่อ'), deal('m', 'แนะนำต่อ'), deal('n', 'งานแสดงสินค้า')], { 'h/QUOTATION': { d: '2026-12-20', n: '' }, 'n/CLOSED DEAL': NO });
  S.jqt = { h: { title: 'ร่วม', at: '2026-12-20T03:00:00.000Z', by: 'me' } };
  S.jqm = { 'h/m': { share: null, pct: null, at: '1', by: 'me' }, 'h/n': { share: null, pct: null, at: '2', by: 'me' } };
  it("in its หมวด while the payer's status counts, the company that withdrew with it", () => {
    expect(see(groups(S))).toEqual([['แนะนำต่อ', 'h(mn)']]);
    // (picked by itself, that company is ไม่ได้งาน: under its quotation, in that group)
    expect(see(groups(S, 'lost'))).toEqual([['@lost', 'h(n)']]);
    expect(see(groups(S, 'quoted'))).toEqual([['แนะนำต่อ', 'h(m)']]);
  });
  it('and leaves for the tab Waiting with it, but for the company that withdrew, which is ไม่ได้งาน', () => {
    S.steps['h/' + STATUS_KEY] = wait('2026-12-29');
    expect(see(groups(S))).toEqual([['@lost', 'h(n)']]);
    expect(['h', 'm', 'n'].map((id) => groupKeyOf(S, S.deals[id], T))).toEqual([null, null, '@lost']);
  });
});

it('ไม่ได้งาน shows its first rows, a หมวด all of them', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ k: 'deal' as const, d: deal('r' + i, '') }));
  const g = (st: StGroup['st'], n: number): StGroup => ({ key: '', st, name: '', rows: rows(n) });
  expect(cutRows(g('lost', 40), false)).toHaveLength(APART_SHOW);
  expect(cutRows(g('lost', 40), true)).toHaveLength(40);
  expect(cutRows(g('lost', APART_SHOW + 1), false)).toHaveLength(APART_SHOW + 1);
  expect(cutRows(g(null, 40), false)).toHaveLength(40);
  // (a marked job past them brings the rest)
  expect(['r3', 'r7', 'r8', 'r39', 'none'].map((id) => pastCut(g('lost', 40), id))).toEqual([false, false, true, true, false]);
  expect(pastCut(g(null, 40), 'r39')).toBe(false);
});

describe('the money at a group\'s name', () => {
  it('a joint quotation once, at its หมวด; with a status picked the parts of its companies that are of it, as the box over the table says', () => {
    // (two companies of a quotation still talked about: one has said yes by itself)
    const S = state([deal('h', 'แนะนำต่อ', { forecast: 1000.4, actual: 100 }), deal('m', 'แนะนำต่อ'), deal('n', 'แนะนำต่อ')], { 'h/QUOTATION': { d: '2026-12-20', n: '' }, 'n/CLOSED DEAL': YES });
    S.jqt = { h: { title: 'ร่วม', at: '2026-12-20T03:00:00.000Z', by: 'me' } };
    S.jqm = { 'h/m': { share: 600.4, pct: null, at: '1', by: 'me' }, 'h/n': { share: 400, pct: null, at: '2', by: 'me' } };
    const sums = (st?: 'quoted' | 'won') => [...groupSums(S, groups(S, st), T, byCompany({ st }))].map(([k, x]) => [k, x.n, x.fc]);
    const box = statusSums(S, filterDeals(S, { year: '2569', job: 'open' }, T), T);
    expect([box.quoted, box.won].map((x) => [x.n, Math.round(x.fc)])).toEqual([[1, 600], [1, 400]]);
    expect(sums('quoted')).toEqual([['แนะนำต่อ', 1, 600]]);
    expect(sums('won')).toEqual([['แนะนำต่อ', 1, 400]]);
    // (in whole baht)
    expect(sums()).toEqual([['แนะนำต่อ', 2, 1000]]);
  });
});
