import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { RoundRaw } from './types';

/**
 * รอบ อบก. (project/data/rounds.json) as TGO publishes it: "ตารางการประชุมพิจารณาขึ้นทะเบียนฉลากคาร์บอน (ทุกฉลาก)",
 * https://thaicarbonlabel.tgo.or.th/index.php?lang=TH&mod=WVdOMGFYWnBkSGs9&action=YkdsemRBPT0 (read 2026-12-08).
 * From the October 2569 round TGO numbers rounds by fiscal year: the old 5/2569 is 1/2570, 6/2569 is 2/2570, and so on.
 * Columns: no, meeting 1 (m1), meeting 2 / result (ann), documents (doc), carbon-offset documents (docOff), fee, download (dl).
 */
const TGO: [string, string, string, string, string, string, string][] = [
  ['4/2569', '2026-08-11', '2026-08-22', '2026-07-22', '2026-07-24', '2026-08-03', '2026-09-09'],
  ['1/2570', '2026-10-14', '2026-10-21', '2026-09-28', '2026-10-01', '2026-10-06', '2026-11-11'],
  ['2/2570', '2026-12-08', '2026-12-23', '2026-11-20', '2026-11-23', '2026-11-27', '2027-01-15'],
  ['3/2570', '2027-02-10', '2027-02-24', '2027-01-25', '2027-01-28', '2027-01-26', '2027-03-17'],
  ['4/2570', '2027-04-07', '2027-04-28', '2027-03-22', '2027-03-24', '2027-03-26', '2027-05-20'],
  ['5/2570', '2027-06-09', '2027-06-23', '2027-05-24', '2027-05-26', '2027-05-26', '2027-07-14'],
  ['6/2570', '2027-08-11', '2027-08-25', '2027-07-26', '2027-07-28', '2027-07-26', '2027-09-15'],
  ['1/2571', '2027-10-12', '2027-10-27', '2027-09-27', '2027-09-29', '2027-09-24', '2027-11-17'],
  ['2/2571', '2027-12-08', '2027-12-22', '2027-11-22', '2027-11-24', '2027-11-26', '2028-01-14'],
];
const R = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'project', 'data', 'rounds.json'), 'utf8')) as RoundRaw[];

describe('รอบ อบก. match the TGO table', () => {
  it('has every round, in order, with the dates TGO lists', () => {
    expect(R.map((r) => [r.no, r.m1, r.ann, r.doc, r.docOff, r.fee, r.dl])).toEqual(TGO);
  });
  it('no longer uses the old calendar-year numbers after 4/2569', () => {
    expect(R.some((r) => r.no === '5/2569' || r.no === '6/2569')).toBe(false);
  });
});
