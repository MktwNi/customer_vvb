import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dayItems, tgoDaySet } from './homeDay';
import type { Round, RoundRaw, Task } from './types';

const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const R: Round[] = (JSON.parse(readFileSync(join(DATA, 'rounds.json'), 'utf8')) as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
const T = (id: string, date: string, time: string, done = false): Task => ({ id, gid: 1, title: 'บริษัท ' + id, type: 'call', date, time, note: '', done });
const who = (t: Task) => t.title;
const kind = () => 'โทร';
const r6 = R.find((r) => r.no === '2/2570')!;

describe('a day picked on หน้าแรก', () => {
  it("the TGO round's dates first, then the appointments by time, one with no time last", () => {
    const tasks = [T('ข', r6.fee, ''), T('ก', r6.fee, '13:00'), T('ค', r6.fee, '09:30', true), T('ง', '2026-12-31', '10:00')];
    expect(dayItems(r6.fee, tasks, R, who, kind).map((x) => [x.tm, x.t, x.sub])).toEqual([
      ['TGO', 'TGO รอบ 2/2570', 'ชำระค่าธรรมเนียม'],
      ['09:30', 'บริษัท ค', 'โทร | ทำแล้ว'],
      ['13:00', 'บริษัท ก', 'โทร'],
      ['ทั้งวัน', 'บริษัท ข', 'โทร'],
    ]);
  });
  it('a round names its document, fee and result days; a day with nothing has no line', () => {
    expect(dayItems(r6.doc, [], R, who, kind).map((x) => x.sub)).toEqual(['ส่งเอกสารภายใน']);
    expect(dayItems(r6.ann, [], R, who, kind).map((x) => x.sub)).toEqual(['ประกาศผล']);
    expect(dayItems('2026-11-25', [], R, who, kind)).toEqual([]);
  });
  it('the calendar marks exactly the days that list a TGO date', () => {
    const days = tgoDaySet(R);
    expect(days.has(r6.doc) && days.has(r6.fee) && days.has(r6.ann)).toBe(true);
    expect(days.has(r6.m1)).toBe(false);
    for (const d of days) expect(dayItems(d, [], R, who, kind).every((x) => x.tgo)).toBe(true);
  });
});

describe('a job kept for a follow-up on หน้าแรก', () => {
  it('its date to contact again lists it after the TGO dates and before the appointments, opening the job', () => {
    const kept = [{ id: 'j2', name: 'บริษัท ข จำกัด', year: '2569', date: r6.fee }, { id: 'j1', name: 'บริษัท ก จำกัด', year: '2568', date: r6.fee }, { id: 'j3', name: 'บริษัท ค จำกัด', year: '2569', date: '2026-12-31' }];
    const items = dayItems(r6.fee, [T('x', r6.fee, '10:00')], R, who, kind, kept);
    expect(items.map((x) => [x.tm, x.t, x.deal || ''])).toEqual([
      ['TGO', 'TGO รอบ 2/2570', ''],
      ['ติดต่อใหม่', 'บริษัท ก จำกัด', 'j1'],
      ['ติดต่อใหม่', 'บริษัท ข จำกัด', 'j2'],
      ['10:00', 'บริษัท x', ''],
    ]);
    expect(items[1].sub).toBe('งานปี 2568 | เตือนต่องาน');
  });
  it('a customer Waiting for that day is listed the same way, with what it waits for', () => {
    const kept = [{ id: 'j1', name: 'บริษัท ก จำกัด', year: '2569', date: '2027-01-05', wait: true, why: 'รองบปีหน้า' }, { id: 'j2', name: 'บริษัท ข จำกัด', year: '2569', date: '2027-01-05', wait: true, why: '' }];
    expect(dayItems('2027-01-05', [], [], who, kind, kept).map((x) => [x.tm, x.t, x.sub, x.deal])).toEqual([
      ['ติดต่อใหม่', 'บริษัท ก จำกัด', 'งานปี 2569 | Waiting | รองบปีหน้า', 'j1'],
      ['ติดต่อใหม่', 'บริษัท ข จำกัด', 'งานปี 2569 | Waiting', 'j2'],
    ]);
  });
  it('more than three of a day are one line, how many of each, which opens the tab Waiting instead of a job', () => {
    const some = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'j' + i, name: `บริษัท ${i} จำกัด`, year: '2569', date: '2027-01-05', ...(i > 1 ? { wait: true, why: '' } : {}) }));
    const app = T('x', '2027-01-05', '10:00');
    expect(dayItems('2027-01-05', [app], [], who, kind, some(3)).map((x) => x.tm)).toEqual(['ติดต่อใหม่', 'ติดต่อใหม่', 'ติดต่อใหม่', '10:00']);
    const items = dayItems('2027-01-05', [app], [], who, kind, some(1250));
    expect(items.map((x) => [x.tm, x.t, x.sub, x.deal, !!x.wait])).toEqual([
      ['ติดต่อใหม่', 'ลูกค้า 1,250 ราย', 'Waiting 1,248 | เตือนต่องาน 2', undefined, true],
      ['10:00', 'บริษัท x', 'โทร', undefined, false],
    ]);
    expect(dayItems('2027-01-05', [], [], who, kind, some(9).slice(2))[0].sub).toBe('Waiting');
    // (a joint quotation is one of the lines, and as many customers as its companies that wait, as in the tab)
    const joint = some(4).map((x, i) => (i === 3 ? { ...x, n: 17 } : x));
    expect(dayItems('2027-01-05', [], [], who, kind, joint)[0]).toMatchObject({ t: 'ลูกค้า 20 ราย', sub: 'Waiting 18 | เตือนต่องาน 2' });
    expect(dayItems('2027-01-05', [], [], who, kind, joint.slice(1)).map((x) => x.t)).toEqual(['บริษัท 1 จำกัด', 'บริษัท 2 จำกัด', 'บริษัท 3 จำกัด']);
  });
});
