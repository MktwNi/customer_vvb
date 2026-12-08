/**
 * The verification services of one standard (owner, Dec 2569: "ทวนสอบ ... จะมีทวนสอบ CFO CFP T-VER ด้วย", picked
 * VVB-CFO / VVB-CFP / VVB-T-VER): they sit under ทวนสอบ in the picker, are offered without a setting, count as
 * งานทวนสอบ in the money page, and take a unit's VVB commission rate until they have their own.
 */
import { describe, expect, it } from 'vitest';
import { rateOn, type UnitRate } from './contrib';
import { svcChoices } from './jobs';
import { jobKind } from './money';
import { emptySales, newDeal } from './sales';
import { VVB_SERVICES, isVvb, svcGroups, typeOfService } from './svcType';

describe('VVB-CFO, VVB-CFP and VVB-T-VER', () => {
  it('are of the type ทวนสอบ, not CFO, CFP or T-VER', () => {
    expect(VVB_SERVICES).toEqual(['VVB-CFO', 'VVB-CFP', 'VVB-T-VER']);
    for (const x of ['VVB', 'VVB-CFO', 'vvb-cfp', ' VVB-T-VER ']) expect(typeOfService(x)).toBe('vvb');
    expect(typeOfService('CFO')).toBe('cfo');
    expect(isVvb(['CFO', 'VVB-CFO'])).toBe(true);
    expect(isVvb(['CFO', 'T-VER'])).toBe(false);
  });
  it('are offered under ทวนสอบ even when the team list lacks them', () => {
    const s = emptySales();
    s.cfg = { ...s.cfg, services: ['CFO', 'CFP', 'T-VER'] };
    const g = svcGroups(svcChoices(s), s.cfg.services).find((x) => x.id === 'vvb');
    expect(g?.items).toEqual(['VVB-CFO', 'VVB-CFP', 'VVB-T-VER']);
  });
  it('leave plain VVB out of the list, even from the team list or another job', () => {
    const s = emptySales();
    s.cfg = { ...s.cfg, services: ['CFO', 'VVB'] };
    const d = newDeal({ id: 'd0', client: 'ข', service: ['VVB'] }, 'me');
    s.deals[d.id] = d;
    expect(svcChoices(s)).toEqual(['CFO', 'VVB-CFO', 'VVB-CFP', 'VVB-T-VER']);
    expect(jobKind(s, d, new Set())).toBe('vv');
  });
  it('count as งานทวนสอบ', () => {
    const s = emptySales();
    const d = newDeal({ id: 'd1', client: 'ก', service: ['VVB-T-VER'] }, 'me');
    s.deals[d.id] = d;
    expect(jobKind(s, d, new Set())).toBe('vv');
    expect(jobKind(s, { ...d, service: ['T-VER'] }, new Set())).toBe('cs');
  });
  it('take the VVB rate until one of their own is set', () => {
    const rates: UnitRate[] = [{ from: '', r: 3, svc: { VVB: 5, 'VVB-CFP': 7 } }];
    expect(rateOn({ rates }, '2026-12-08', ['VVB-CFO'])).toBe(5);
    expect(rateOn({ rates }, '2026-12-08', ['VVB-CFP'])).toBe(7);
    expect(rateOn({ rates }, '2026-12-08', ['CFO'])).toBe(3);
    expect(rateOn({ rates: [{ from: '', r: 3 }] }, '2026-12-08', ['VVB-CFO'])).toBe(3);
  });
});
