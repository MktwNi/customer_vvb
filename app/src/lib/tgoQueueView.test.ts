/** The review queue's page, the parts that need no screen (lib/tgoQueueView.ts): where the keyboard goes after a decision, and what it says was done. */
import { describe, expect, it } from 'vitest';
import { decidedText, nextInQueue } from './tgoQueueView';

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
  const one = { of: 1, stuck: 0, name: 'TGO CFO FY27-771' }, all = { of: 3, stuck: 0, name: 'บริษัท ทดสอบ หนึ่ง จำกัด' };
  it('names the certificate, or the company and how many, and what is left', () => {
    expect(decidedText({ ...one, kind: 'a', n: 1, left: 159 })).toBe('รับแล้ว TGO CFO FY27-771 · เหลือรอตรวจ 159 ใบ');
    expect(decidedText({ ...one, kind: 'r', n: 1, left: 158 })).toBe('ไม่รับแล้ว TGO CFO FY27-771 · เหลือรอตรวจ 158 ใบ');
    expect(decidedText({ ...all, kind: 'a', n: 3, left: 155 })).toBe('รับแล้ว 3 ใบของ บริษัท ทดสอบ หนึ่ง จำกัด · เหลือรอตรวจ 155 ใบ');
  });
  it('two in a row never read the same, also without a number: a screen reader says a line only when it changes', () => {
    const none = { ...one, name: 'ไม่มีเลขที่ใบรับรอง' };
    expect(decidedText({ ...none, kind: 'a', n: 1, left: 9 })).not.toBe(decidedText({ ...none, kind: 'a', n: 1, left: 8 }));
  });
  it('says why when nothing, or not all, was done', () => {
    expect(decidedText({ ...one, kind: 'a', n: 0, stuck: 1, left: 160 })).toBe('รับ TGO CFO FY27-771 ไม่ได้ เพราะไม่พบบริษัทของใบในทะเบียน · เหลือรอตรวจ 160 ใบ');
    expect(decidedText({ ...all, kind: 'a', n: 2, stuck: 1, left: 158 })).toBe('รับแล้ว 2 ใบของ บริษัท ทดสอบ หนึ่ง จำกัด · อีก 1 ใบรับไม่ได้ เพราะไม่พบบริษัทของใบในทะเบียน · เหลือรอตรวจ 158 ใบ');
    expect(decidedText({ ...all, kind: 'a', n: 0, stuck: 3, left: 160 })).toBe('รับ 3 ใบของ บริษัท ทดสอบ หนึ่ง จำกัด ไม่ได้ เพราะไม่พบบริษัทของใบในทะเบียน · เหลือรอตรวจ 160 ใบ');
    expect(decidedText({ ...one, kind: 'r', n: 0, left: 159 })).toBe('TGO CFO FY27-771 มีคนตัดสินไปแล้ว · เหลือรอตรวจ 159 ใบ');
  });
  it('the last one says the list is empty', () => {
    expect(decidedText({ ...one, kind: 'a', n: 1, left: 0 })).toBe('รับแล้ว TGO CFO FY27-771 · ไม่มีใบที่รอตรวจแล้ว');
  });
});
