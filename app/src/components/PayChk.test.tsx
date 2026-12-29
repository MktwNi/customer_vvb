/**
 * The question before money accounting checked is changed (PayChk hitWords): what it says happens to the check, of an
 * installment, or of one payment of an installment paid more than once.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { hitWords, type PayAsk } from './PayChk';
import type { ChkRow, GuardHit } from '../lib/payCheck';

const text = (n: ReactNode) => renderToStaticMarkup(<>{n}</>).replace(/<[^>]+>/g, '').replace(/[\s\u00a0]+/g, ' ').trim();
const row = { key: 'w/PAY1', kind: 'got', dealId: 'w', lineId: 'PAY1', amt: 40000, date: '2026-09-30', ym: '2026-09', state: 'ok', rec: { s: 'ok', by: 'ฝน', at: '2026-10-06T03:00:00.000Z' } } as unknown as ChkRow;
const say = (kind: PayAsk['kind'], h: Partial<GuardHit> = {}, verb = 'บันทึก') => text(hitWords({ kind, verb } as PayAsk, { r: row, ym: '2026-09', close: null, gone: false, part: false, added: false, out: '', into: null, to: null, ...h }));

describe('the question before checked money is changed', () => {
  it('an installment received at once', () => {
    expect(say('edit')).toBe('ถ้าแก้ ยอด วันที่รับ หรือหลักฐานของงวดนี้จะเปลี่ยน งวดนี้จะกลับเป็น “รอตรวจ” และ ฝน จะเห็นว่าเปลี่ยนอะไร');
    expect(say('delete', { gone: true }, 'ลบ')).toBe('ถ้าลบ เงินงวดนี้จะไม่นับเป็นเงินเข้าแล้ว และ ฝน จะเห็นรายการนี้ว่า “ยกเลิกหลังตรวจ” ในหน้า Cashflow เดือนกันยายน 2569 จนกว่าจะกดรับทราบ');
  });
  it('one payment of several: only that one waits again', () => {
    const part = true;
    expect(say('edit', { part })).toBe('ถ้าแก้ ยอด วันที่รับ หรือหลักฐานของเงินก้อนนี้จะเปลี่ยน เงินก้อนนี้จะกลับเป็น “รอตรวจ” และ ฝน จะเห็นว่าเปลี่ยนอะไร');
    expect(say('attach', { part })).toContain('หลักฐานของเงินก้อนนี้จะเปลี่ยน เงินก้อนนี้จะกลับเป็น “รอตรวจ”');
    expect(say('delete', { part, gone: true }, 'ลบ')).toContain('ถ้าลบ เงินก้อนนี้จะไม่นับเป็นเงินเข้าแล้ว และ ฝน จะเห็น');
    expect(say('delete', { part }, 'ลบ')).toContain('ถ้าลบ ยอดหรือหลักฐานของเงินก้อนนี้จะเปลี่ยน เงินก้อนนี้จะกลับเป็น “รอตรวจ”');
    const close = { by: 'ฝน', at: '2026-10-01T03:00:00.000Z' } as GuardHit['close'];
    expect(say('edit', { part, out: '2026-10', close })).toMatch(/และเงินก้อนนี้จะไปรอตรวจในเดือนตุลาคม 2569$/);
    // out of one closed month into another (GPT P4-10)
    expect(say('edit', { part, out: '2026-10', close, into: close })).toMatch(/และเงินก้อนนี้จะไปรอตรวจในเดือนตุลาคม 2569 ซึ่งปิดแล้วเหมือนกัน$/);
    // under another line of a closed month (GPT P4-08): the check stays behind in its own month
    const to = { ...row, key: 'w/doc.r1', lineId: 'doc.r1', date: '2026-10-02', ym: '2026-10', state: 'wait', line: { src: 'doc', doc: { kind: 'receipt', docNo: 'RC-1' } } } as unknown as ChkRow;
    expect(say('attach', { gone: true, to, ym: '2026-10', close }, 'แนบเอกสาร')).toBe('ถ้าแนบเอกสาร เงินนี้จะย้ายไปนับที่ ใบเสร็จ RC-1 รับ 2 ต.ค. 2569 และรอตรวจใหม่ | ฝน จะเห็นรายการเดิมว่า “ยกเลิกหลังตรวจ” ในหน้า Cashflow เดือนกันยายน 2569 จนกว่าจะกดรับทราบ | เดือนตุลาคม 2569 ปิดแล้ว (ฝน 1 ต.ค.) แก้ได้ แต่เดือนนั้นจะมีรายการที่ต้องตรวจใหม่');
  });
});
