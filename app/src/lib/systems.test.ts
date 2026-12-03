import { describe, expect, it } from 'vitest';
import { noMenu, sysOf } from './systems';

describe('the systems (UAT)', () => {
  it('each page is in its system; มีอะไรใหม่ and คู่มือ stay in the one open', () => {
    expect(sysOf('home', 'sales')).toBe('portal');
    expect(sysOf('consult', 'portal')).toBe('consult');
    expect(sysOf('mp', 'consult')).toBe('mp');
    expect(sysOf('sales', 'consult')).toBe('sales');
    expect(sysOf('users', 'consult')).toBe('sales');
    expect(sysOf('news', 'consult')).toBe('consult');
    expect(sysOf('help', 'sales')).toBe('sales');
    expect(sysOf('news', 'portal')).toBe('portal');
    expect(sysOf('help', 'mp')).toBe('portal'); // Master Plan has no menu to show them in
  });
  it('หน้าแรก and Master Plan have no menu beside their pages', () => {
    expect(['portal', 'sales', 'consult', 'mp'].filter((s) => noMenu(s as never))).toEqual(['portal', 'mp']);
  });
});
