/**
 * The review queue's page, the parts that need no screen (lib/tgoQueueView.ts): the groups thousands of waiting certificates
 * fall into, finding and picking companies in them, when a decision asks first, where the keyboard goes after one, and what it
 * says was done.
 */
import { describe, expect, it } from 'vitest';
import { listItem } from './tgoQueue.helpers';
import type { TgoRec } from './tgoSync';
import { asksFirst, askWords, decidedText, findIn, midText, nextInQueue, pickedIn, queueGroups, ready, tickOf, type QRow } from './tgoQueueView';

let id = 0;
/** A waiting certificate as the engine gives it (tgoRows): `gid` the company it goes to, `same` the companies that have its name. */
const row = (org: string, o: { gid?: number; same?: number[]; lost?: boolean } & Partial<Omit<TgoRec, 'gid'>> = {}): QRow => {
  const { gid = null, same = [], lost = false, ...rec } = o, rid = String(++id);
  return { rid, gid, same, lost, rec: { ...listItem({ id: rid, cert: 'TGO CFO FY27-' + rid, org }), st: 'p', gid: null, by: '', at: '', note: '', ...rec } };
};
const names = (rows: QRow[]) => Object.fromEntries(queueGroups(rows).map((g) => [g.kind, g.cos.map((c) => c.org)]));

describe('the groups the waiting certificates fall into', () => {
  it('by what accepting does: one the registry has, a new one, and what a person has to look at first', () => {
    expect(names([row('บริษัท เดิม จำกัด', { gid: 7 }), row('บริษัท ใหม่ จำกัด'), row('บริษัท ไม่มีเลข จำกัด', { cert: '-' })])).toEqual({
      have: ['บริษัท เดิม จำกัด'], new: ['บริษัท ใหม่ จำกัด'], look: ['บริษัท ไม่มีเลข จำกัด'],
    });
    expect(queueGroups([row('ก'), row('ข', { cert: '' }), row('ค', { gid: 7 })]).map((g) => g.kind)).toEqual(['have', 'new', 'look']);
  });
  it('a kind with none is left out, and the counts are of companies and of certificates', () => {
    const g = queueGroups([row('บริษัท ใหม่ จำกัด'), row('บริษัท ใหม่ จำกัด'), row('บริษัท สอง จำกัด')]);
    expect(g.map((x) => [x.kind, x.cos.length, x.n])).toEqual([['new', 2, 3]]);
  });
  it('a company is one line however its name is written, as accepting makes one company of it', () => {
    const [g] = queueGroups([row('บริษัท เอบีซี จำกัด'), row('บจก. เอบีซี'), row('บริษัท เอบีซี จำกัด (สำนักงานใหญ่)')]);
    expect(g.cos.map((c) => [c.org, c.rows.length])).toEqual([['บริษัท เอบีซี จำกัด', 3]]);
  });
  it('two companies the certificates go to are two lines, though the name on them is one', () => {
    const [g] = queueGroups([row('บริษัท เอบีซี จำกัด', { gid: 7 }), row('บริษัท เอบีซี จำกัด', { gid: 9 })]);
    expect(g.cos.map((c) => c.gid)).toEqual([7, 9]);
  });
  it('certificates that do not go the same way are lines of their own, though the name on them is one', () => {
    // one whose company was not found does not hold up one that a new company is made for
    const g = queueGroups([row('บริษัท เอบีซี จำกัด', { lost: true }), row('บริษัท เอบีซี จำกัด')]);
    expect(g.map((x) => [x.kind, x.cos.map((c) => [c.lost, c.rows.length])])).toEqual([['new', [[false, 1]]], ['look', [[true, 1]]]]);
    // a sheet's row and a daily file's are matched by names of their own, so the companies to choose from can differ
    const [s] = queueGroups([row('บริษัท เอบีซี จำกัด', { same: [7, 9] }), row('บริษัท เอบีซี จำกัด', { same: [7, 9, 11] }), row('บจก. เอบีซี', { same: [7, 9] })]);
    expect(s.cos.map((c) => [c.same, c.rows.length])).toEqual([[[7, 9], 2], [[7, 9, 11], 1]]);
  });
  it('a company is in one group only: with one certificate to look at, all of its certificates are there', () => {
    const g = queueGroups([row('บริษัท เดิม จำกัด', { gid: 7 }), row('บริษัท เดิม จำกัด', { gid: 7, ap: '' })]);
    expect(g.map((x) => [x.kind, x.n])).toEqual([['look', 2]]);
  });
  it('a company\'s line says what there is to look at, each thing once', () => {
    const line = (o: Parameters<typeof row>[1]) => midText(queueGroups([row('บริษัท ก จำกัด', o), row('บริษัท ก จำกัด', o)])[0].cos[0]);
    expect(line({ cert: '' })).toBe('ไม่มีเลขที่ใบรับรอง');
    expect(line({ ap: '' })).toBe('ไม่มีวันที่อนุมัติ');
    expect(line({ ex: '', cert: '-' })).toBe('ไม่มีเลขที่ใบรับรอง | ไม่มีวันที่หมดอายุ');
    expect(line({ ap: '2027-01-31', ex: '2026-02-01' })).toBe('วันที่หมดอายุมาก่อนวันที่อนุมัติ');
    expect(line({ ap: '2027-01-31', ex: '2027-01-31' })).toBe('วันที่หมดอายุเป็นวันเดียวกับวันที่อนุมัติ');
    expect(line({ same: [7, 9] })).toBe('ชื่อตรงกับ 2 บริษัท');
    expect(line({ lost: true })).toBe('ไม่พบบริษัทนี้ในทะเบียน');
  });
  it('with nothing to look at, it says where its certificates go, and the provinces', () => {
    const line = (...rows: QRow[]) => midText(queueGroups(rows)[0].cos[0]);
    expect(line(row('ก', { gid: 7 }))).toBe('GCC-000007 | ชลบุรี');
    expect(line(row('ข'))).toBe('ชลบุรี');
    expect(line(row('ข', { prov: '' }))).toBe('ไม่ระบุจังหวัด');
    expect(line(row('ข'), row('ข', { prov: 'ระยอง' }), row('ข', { prov: 'ตาก' }))).toBe('ชลบุรี และอีก 2 จังหวัด');
  });
  it('once a person has said which of the companies with its name, the line says that one', () => {
    const [{ cos: [co] }] = queueGroups([row('ง', { same: [7, 9], ap: '' })]);
    expect(midText(co)).toBe('ไม่มีวันที่อนุมัติ | ชื่อตรงกับ 2 บริษัท');
    expect(midText(co, 9)).toBe('ไม่มีวันที่อนุมัติ | เข้า GCC-000009');
  });
});

describe('finding companies among thousands', () => {
  const all = queueGroups([row('บริษัท น้ําดื่มสยาม จำกัด', { gid: 41, cert: 'TGO CFO FY27-1028' }), row('บริษัท สยามเหล็ก จำกัด', { prov: 'ระยอง' }), row('บริษัท ทองแท้ จำกัด')]);
  const found = (q: string) => findIn(all, q).flatMap((g) => g.cos.map((c) => c.org));
  it('by name, certificate number, province or GCC code; every word counts', () => {
    expect(found('สยาม')).toHaveLength(2);
    expect(found('สยาม ระยอง')).toEqual(['บริษัท สยามเหล็ก จำกัด']);
    expect(found('fy27-1028')).toEqual(['บริษัท น้ําดื่มสยาม จำกัด']);
    expect(found('gcc-000041')).toEqual(['บริษัท น้ําดื่มสยาม จำกัด']);
  });
  it('a province is found by the name on the certificate and by its full name', () => {
    const g = queueGroups([row('บริษัท เมืองหลวง จำกัด', { prov: 'กรุงเทพฯ' })]);
    expect([findIn(g, 'กรุงเทพฯ').length, findIn(g, 'กรุงเทพมหานคร').length]).toEqual([1, 1]);
  });
  it('the vowel อำ is found however either side typed it', () => {
    expect(found('น้ำดื่ม')).toEqual(['บริษัท น้ําดื่มสยาม จำกัด']);
    expect(found('น้ําดื่ม')).toEqual(['บริษัท น้ําดื่มสยาม จำกัด']);
  });
  it('a group without a match is left out, the counts are of what was found, and no words is everything', () => {
    expect(findIn(all, 'สยาม').map((g) => [g.kind, g.cos.length, g.n])).toEqual([['have', 1, 1], ['new', 1, 1]]);
    expect(findIn(all, 'ไม่มีชื่อนี้')).toEqual([]);
    expect(findIn(all, '  ')).toBe(all);
  });
});

describe('picking companies', () => {
  const [g] = queueGroups([row('ก', { gid: 1 }), row('ก', { gid: 1 }), row('ข', { gid: 2 }), row('ค', { gid: 3 })]);
  const [a, b] = g.cos, ids = (c: typeof a) => c.rows.map((r) => r.rid);
  it('a company is ticked when all of its certificates are; one that came in since makes it half ticked', () => {
    expect([tickOf(a, new Set()), tickOf(a, new Set(ids(a))), tickOf(a, new Set(ids(a).slice(1)))]).toEqual([false, true, 'mixed']);
  });
  it('what is picked in a group: its companies and their certificates, never one decided or of another group', () => {
    const p = pickedIn(g, new Set([...ids(a).slice(1), ...ids(b), 'gone']));
    expect([p.cos.map((c) => c.org), p.rids]).toEqual([['ก', 'ข'], [ids(a)[1], ids(b)[0]]]);
  });
  it('one whose name several companies have is ready once the person says which; one whose company is not found never is', () => {
    const [look] = queueGroups([row('ง', { same: [7, 9] }), row('จ', { ap: '' }), row('ฉ', { lost: true })]);
    const [ng, jo, cho] = look.cos;
    expect(ready(look.cos, new Map())).toEqual({ go: [jo], unset: [ng], lost: [cho] });
    expect(ready(look.cos, new Map([[ng.key, 9]]))).toEqual({ go: [ng, jo], unset: [], lost: [cho] });
  });
});

describe('when a decision asks first', () => {
  const [g] = queueGroups([row('ก'), row('ก'), row('ข'), row('ค')]);
  const [a, b, c] = g.cos, seen = new Set([a.key, b.key]);
  it('accepting asks when a company of it is not on the page in front of the person', () => {
    expect(asksFirst('a', [a, b], 3, seen)).toBe(false);
    expect(asksFirst('a', [a, c], 3, seen)).toBe(true);
    expect(asksFirst('a', [a], 2, new Set())).toBe(true);
  });
  it('turning down more than one certificate always asks: they do not come back', () => {
    expect(asksFirst('r', [a], 2, seen)).toBe(true);
    expect(asksFirst('r', [b], 1, seen)).toBe(false);
  });
  it('the question says how many, and what accepting them makes', () => {
    const a = { n: 0, have: 0, fresh: 0, unset: 0, lost: 0, bad: 0 };
    expect(askWords('a', { ...a, n: 1650, have: 660 })).toEqual({
      title: 'รับใบรับรอง 1,650 ใบ', ok: 'รับ 1,650 ใบ',
      body: ['ใบรับรองเข้าทะเบียน ไปอยู่กับบริษัทเดิม 660 บริษัท', 'รับแล้วย้อนกลับไม่ได้ ถ้ายังไม่แน่ใจ กดยกเลิกแล้วเปิดดูรายชื่อก่อน'],
    });
    expect(askWords('a', { ...a, n: 1100, fresh: 450 }).body[0]).toBe('ใบรับรองเข้าทะเบียน และระบบสร้างบริษัทใหม่ 450 บริษัทให้ทั้งทีม');
    expect(askWords('a', { n: 9, have: 3, fresh: 4, unset: 2, lost: 1, bad: 5 }).body.slice(0, 4)).toEqual([
      'ใบรับรองเข้าทะเบียน ไปอยู่กับบริษัทเดิม 3 บริษัท และระบบสร้างบริษัทใหม่ 4 บริษัทให้ทั้งทีม',
      'ในจำนวนนี้มี 5 ใบที่ข้อมูลไม่ครบ',
      'อีก 2 บริษัทจะยังรอตรวจอยู่ เพราะยังไม่ได้เลือกว่าเข้าบริษัทไหน',
      'อีก 1 บริษัทจะยังรอตรวจอยู่ เพราะไม่พบบริษัทในทะเบียน',
    ]);
    expect(askWords('r', { n: 31, cos: 12 })).toEqual({
      title: 'ไม่รับ 31 ใบ จาก 12 บริษัท', ok: 'ไม่รับ 31 ใบ', body: ['ใบที่ไม่รับจะไม่เข้าทะเบียน และไม่กลับมาในรายการรอตรวจอีก แม้อยู่ในไฟล์ใหม่'],
    });
  });
});

describe('where the keyboard goes after a decision', () => {
  it('to the next certificate down the list: the company\'s own next one before another company\'s', () => {
    expect(nextInQueue(['a1', 'a2', 'b1'], ['a1'], ['a2', 'b1'])).toBe('a2');
    expect(nextInQueue(['a1', 'a2', 'b1'], ['a2'], ['a1', 'b1'])).toBe('b1');
  });
  it('to the next company after all of one', () => {
    expect(nextInQueue(['a1', 'a2', 'b1', 'c1'], ['a1', 'a2'], ['b1', 'c1'])).toBe('b1');
  });
  it('after the last on the page: to what comes up from the next page, else to the one before', () => {
    expect(nextInQueue(['a1', 'b1'], ['b1'], ['a1', 'c1'])).toBe('c1');
    expect(nextInQueue(['a1', 'b1'], ['b1'], ['a1'])).toBe('a1');
  });
  it('a page left empty shows the one before it: to its last', () => {
    expect(nextInQueue(['z1'], ['z1'], ['a1', 'b1'])).toBe('b1');
  });
  it('a certificate that came in meanwhile is in its place in the list', () => {
    expect(nextInQueue(['a1', 'a3', 'b1'], ['a1'], ['a2', 'a3', 'b1'])).toBe('a2');
  });
  it('nowhere when none is left', () => {
    expect(nextInQueue(['a1'], ['a1'], [])).toBeNull();
  });
});

describe('what a decision says it did', () => {
  const did = (o: Partial<Parameters<typeof decidedText>[0]>) => decidedText({ kind: 'a', n: 1, of: 1, cos: 1, made: 0, stuck: 0, unset: 0, name: 'TGO CFO FY27-771', left: 159, ...o });
  const many = { of: 1100, cos: 450, name: '' };
  it('names the certificate, or how many of how many companies, what was made, and what is left', () => {
    expect(did({})).toBe('รับแล้ว TGO CFO FY27-771 | เหลือรอตรวจ 159 ใบ');
    expect(did({ made: 1 })).toBe('รับแล้ว TGO CFO FY27-771 | สร้างบริษัทใหม่ 1 บริษัท | เหลือรอตรวจ 159 ใบ');
    expect(did({ kind: 'r', left: 158 })).toBe('ไม่รับแล้ว TGO CFO FY27-771 | เหลือรอตรวจ 158 ใบ');
    expect(did({ ...many, n: 1100, made: 450, left: 1900 })).toBe('รับแล้ว 1,100 ใบ จาก 450 บริษัท | สร้างบริษัทใหม่ 450 บริษัท | เหลือรอตรวจ 1,900 ใบ');
    expect(did({ kind: 'r', of: 3, n: 3, cos: 1, name: 'บริษัท ทดสอบ หนึ่ง จำกัด' })).toBe('ไม่รับแล้ว 3 ใบของ บริษัท ทดสอบ หนึ่ง จำกัด | เหลือรอตรวจ 159 ใบ');
  });
  it('two in a row never read the same, also without a number: a screen reader says a line only when it changes', () => {
    const none = { name: 'ไม่มีเลขที่ใบรับรอง' };
    expect(did({ ...none, left: 9 })).not.toBe(did({ ...none, left: 8 }));
  });
  it('says why when nothing, or not all, was done', () => {
    expect(did({ n: 0, stuck: 1, left: 160 })).toBe('รับ TGO CFO FY27-771 ไม่ได้ เพราะไม่พบบริษัทของใบในทะเบียน | เหลือรอตรวจ 160 ใบ');
    expect(did({ ...many, of: 3, n: 2, cos: 2, stuck: 1 })).toBe('รับแล้ว 2 ใบ จาก 2 บริษัท | อีก 1 ใบรับไม่ได้ เพราะไม่พบบริษัทของใบในทะเบียน | เหลือรอตรวจ 159 ใบ');
    expect(did({ ...many, of: 3, n: 2, cos: 1, unset: 1 })).toBe('รับแล้ว 2 ใบ จาก 1 บริษัท | อีก 1 ใบต้องเลือกก่อนว่าเข้าบริษัทไหน | เหลือรอตรวจ 159 ใบ');
    expect(did({ n: 0, unset: 1 })).toBe('เลือกก่อนว่า TGO CFO FY27-771 เข้าบริษัทไหน แล้วกดรับอีกครั้ง | เหลือรอตรวจ 159 ใบ');
    expect(did({ ...many, of: 5, n: 0, cos: 0, unset: 5 })).toBe('เลือกก่อนว่า 5 ใบ เข้าบริษัทไหน แล้วกดรับอีกครั้ง | เหลือรอตรวจ 159 ใบ');
    expect(did({ kind: 'r', n: 0 })).toBe('TGO CFO FY27-771 มีคนตัดสินไปแล้ว | เหลือรอตรวจ 159 ใบ');
    expect(did({ ...many, kind: 'r', of: 4, n: 0, cos: 0 })).toBe('4 ใบ มีคนตัดสินไปแล้ว | เหลือรอตรวจ 159 ใบ');
  });
  it('the last one says the list is empty', () => {
    expect(did({ left: 0 })).toBe('รับแล้ว TGO CFO FY27-771 | ไม่มีใบที่รอตรวจแล้ว');
  });
});
