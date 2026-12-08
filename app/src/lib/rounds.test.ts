import { describe, expect, it } from 'vitest';
import { mergeRounds, roundId, roundProblem, roundWrites, toRoundRec, type RoundRec } from './rounds';
import type { RoundRaw } from './types';

const R = (no: string, ann: string, doc: string, o: Partial<RoundRaw> = {}): RoundRaw => ({ no, m1: doc, ann, doc, fee: doc, dl: '', ...o });
const FILE = [R('1/2570', '2026-10-21', '2026-09-28'), R('2/2570', '2026-12-23', '2026-11-20', { annNote: 'เย็น' })];
const META = { by: 'แอดมิน', at: '2026-12-08T09:00:00Z' };

describe('the team’s รอบ อบก. over the file', () => {
  it('a record changes a round, adds one, or takes one away; the result is sorted by the day of the result', () => {
    const recs: Record<string, RoundRec> = {
      '2-2570': { ...R('2/2570', '2026-12-30', '2026-11-27'), ...META },
      '3-2570': R('3/2570', '2027-02-24', '2027-01-25'),
      '1-2570': { ...R('1/2570', '', ''), off: 1 },
    };
    const m = mergeRounds(FILE, recs);
    expect(m.map((x) => [x.no, x.ann])).toEqual([['2/2570', '2026-12-30'], ['3/2570', '2027-02-24']]);
    expect(m[0].annT).toBe(Date.parse('2026-12-30'));
    expect(m[0]).not.toHaveProperty('by');
    expect(mergeRounds(FILE, {}).map((x) => x.no)).toEqual(['1/2570', '2/2570']);
  });
  it('ids replace the slash', () => expect(roundId(' 12/2570 ')).toBe('12-2570'));
});

describe('a pulled record', () => {
  it('reads a round, or a round taken away, under its own id only', () => {
    expect(toRoundRec('3-2570', { ...R('3/2570', '2027-02-24', '2027-01-25'), docOff: '2027-01-28', by: 'ก' })).toMatchObject({ no: '3/2570', docOff: '2027-01-28', by: 'ก' });
    expect(toRoundRec('1-2570', { no: '1/2570', off: 1 })).toMatchObject({ no: '1/2570', off: 1 });
    expect(toRoundRec('3-2570', R('4/2570', '2027-04-28', '2027-03-22'))).toBeNull();
    expect(toRoundRec('3-2570', { no: '3/2570', ann: 'soon', doc: '2027-01-25' })).toBeNull();
    expect(toRoundRec('3-2570', 'x')).toBeNull();
  });
});

describe('before saving', () => {
  const ok = R('3/2570', '2027-02-24', '2027-01-25', { m1: '2027-02-10', fee: '2027-01-26' });
  it('needs a number like 3/2570, used once, and the dates in order', () => {
    expect(roundProblem(ok, ['2/2570'])).toBe('');
    expect(roundProblem({ ...ok, no: '' }, [])).toBe('ใส่เลขรอบ เช่น 3/2570');
    expect(roundProblem({ ...ok, no: '3-2570' }, [])).toMatch(/ลำดับ\/ปี/);
    expect(roundProblem({ ...ok, no: '13/2570' }, [])).toMatch(/ลำดับ\/ปี/);
    expect(roundProblem(ok, ['3/2570'])).toBe('มีรอบ 3/2570 อยู่แล้ว');
    expect(roundProblem({ ...ok, fee: '' }, [])).toBe('ใส่วันชำระค่าธรรมเนียม');
    expect(roundProblem({ ...ok, doc: '2027-03-01' }, [])).toMatch(/ส่งเอกสาร/);
    expect(roundProblem({ ...ok, m1: '2027-03-01' }, [])).toMatch(/ครั้งที่ 1/);
    expect(roundProblem({ ...ok, dl: '2027-02-01' }, [])).toMatch(/ดาวน์โหลด/);
    expect(roundProblem({ ...ok, dl: '2027-03-17', docOff: '' }, [])).toBe('');
  });
});

describe('the records a save writes', () => {
  const add = R('3/2570', '2027-02-24', '2027-01-25');
  it('a new round: its record', () => {
    expect(roundWrites(null, add, FILE, {}, META)).toEqual([['3-2570', { ...add, ...META }]]);
  });
  it('a file round changed: a record over it, its notes kept', () => {
    const r = { ...FILE[1], fee: '2026-11-27' };
    expect(roundWrites('2/2570', r, FILE, {}, META)).toEqual([['2-2570', { ...r, ...META }]]);
  });
  it('a file round taken away leaves off; a team-only round loses its record; nothing to remove writes nothing', () => {
    expect(roundWrites('1/2570', null, FILE, {}, META)).toEqual([['1-2570', { no: '1/2570', m1: '', ann: '', doc: '', fee: '', dl: '', off: 1, ...META }]]);
    expect(roundWrites('3/2570', null, FILE, { '3-2570': add }, META)).toEqual([['3-2570', null]]);
    expect(roundWrites('3/2570', null, FILE, {}, META)).toEqual([]);
  });
  it('a renumbered round: the old number goes, the new one is written', () => {
    const w = roundWrites('2/2570', { ...FILE[1], no: '9/2570' }, FILE, {}, META);
    expect(w.map(([id, v]) => [id, v && (v.off ? 'off' : v.no)])).toEqual([['2-2570', 'off'], ['9-2570', '9/2570']]);
  });
});
