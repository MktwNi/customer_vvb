/** The names in the team's data that have no account yet (หน้า ผู้ใช้และสิทธิ์): what each has, and what a new account must be called. */
import { describe, expect, it } from 'vitest';
import { nameHint, nameWork } from './Users';

describe('a name without an account', () => {
  it('says its jobs and its companies, and nothing of what it has none of', () => {
    expect(nameWork({ name: 'กานดา', jobs: 42, cos: 3 })).toBe('กานดา | 42 งาน | 3 บริษัท');
    expect(nameWork({ name: 'กานดา', jobs: 1200, cos: 0 })).toBe('กานดา | 1,200 งาน');
    expect(nameWork({ name: 'กานดา', jobs: 0, cos: 3 })).toBe('กานดา | 3 บริษัท');
    expect(nameWork({ name: 'กานดา', jobs: 0, cos: 0 })).toBe('กานดา');
  });
  it('an account made for it under another name is told that the work stays behind', () => {
    const usual = 'ชื่อที่ใช้ในข้อมูล (ผู้รับผิดชอบ ผู้บันทึก)';
    expect(nameHint('กานดา', 'กานดา')).toBe(usual);
    expect(nameHint('กานดา', ' กานดา ')).toBe(usual);
    expect(nameHint('', 'ใครก็ได้')).toBe(usual);
    expect(nameHint('กานดา', 'กานดา ใจดี')).toBe('งานเดิมใช้ชื่อ “กานดา” ถ้าใช้ชื่ออื่น งานเดิมจะไม่ตามมา');
  });
});
