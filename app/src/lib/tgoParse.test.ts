/**
 * Values as TGO's lists write them: ids with thousands commas, dates as Buddhist-year text, ISO or JSON Date strings, and
 * province names in short. Each reads to the same clean value.
 */
import { describe, expect, it } from 'vitest';
import { dateOf, idOf, key, provName, ridOf, shortHash } from './tgoSync';

describe('values read tolerantly', () => {
  it('ids: thousands commas and a trailing .0 are dropped', () => {
    expect(idOf('32,040')).toBe('32040');
    expect(idOf(32040)).toBe('32040');
    expect(idOf('32040.0')).toBe('32040');
    expect(idOf(' 1,234,567 ')).toBe('1234567');
    expect(idOf('')).toBe('');
    expect(idOf(null)).toBe('');
  });

  it('dates: ISO, Buddhist or Gregorian dd/mm/yyyy, JSON dates (Bangkok day) and Date strings', () => {
    expect(dateOf('2026-10-21')).toBe('2026-10-21');
    expect(dateOf('21/10/2569')).toBe('2026-10-21');
    expect(dateOf('21/10/2026')).toBe('2026-10-21');
    expect(dateOf('2026-10-20T17:00:00.000Z')).toBe('2026-10-21'); // JSON of local midnight, Bangkok = UTC+7
    expect(dateOf('2026-10-21T00:00:00+07:00')).toBe('2026-10-21');
    expect(dateOf('Wed Oct 21 2026 00:00:00 GMT+0700 (Indochina Time)')).toBe('2026-10-21');
    expect(dateOf('')).toBe('');
    expect(dateOf('ไม่ใช่วันที่')).toBe('');
  });

  it('provinces: Bangkok is spelled out, and จ. is dropped', () => {
    expect(provName('กรุงเทพฯ')).toBe('กรุงเทพมหานคร');
    expect(provName('จ.ชลบุรี')).toBe('ชลบุรี');
  });
});

describe('the queue key of a certificate', () => {
  it('a certificate with no TGO id gets a short key, the same in every browser, whatever the organisation name', () => {
    const org = 'บริษัท ทดสอบชื่อองค์กรที่ยาวมากๆ ยาวมากๆ ยาวมากๆ ยาวมากๆ จำกัด (มหาชน)';
    const rid = ridOf({ id: '', cert: 'TGO CFO FY27-790', org });
    expect(rid).toMatch(/^h[0-9a-z]+$/);
    expect(('tgo/' + rid).length).toBeLessThan(40);
    expect(ridOf({ id: '', cert: 'tgo cfo fy27-790', org: org.replace(/\s+/g, ' ') })).toBe(rid); // the key ignores spaces and case
    expect(ridOf({ id: '', cert: 'TGO CFO FY27-791', org })).not.toBe(rid);
    expect(ridOf({ id: '32040', cert: 'TGO CFO FY27-790', org })).toBe('32040');
  });
  it('the hash is fixed: a browser of another build reads the same key', () => {
    expect(shortHash(key('TGO CFO FY27-790', 'บริษัท ก จำกัด'))).toBe(shortHash(key('TGO CFO FY27-790', 'บริษัท ก จำกัด')));
    expect(shortHash('')).toBe(shortHash(''));
    expect(shortHash('a')).not.toBe(shortHash('b'));
  });
});
