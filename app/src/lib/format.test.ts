import { describe, expect, it } from 'vitest';
import { shareTh } from './format';

describe('a share in words', () => {
  it('is a whole per cent; a few of many never read 0%, nor nearly all of them 100%', () => {
    expect([0, 14 / 360, 342 / 360, 1].map(shareTh)).toEqual(['0%', '4%', '95%', '100%']);
    expect([1 / 360, 1 / 200, 199 / 200, 359 / 360].map(shareTh)).toEqual(['ไม่ถึง 1%', '1%', 'เกิน 99%', 'เกิน 99%']);
    expect(shareTh(29 / 200)).toBe('15%'); // 14.5, which 0.145 * 100 misses by a hair
  });
  it('more than all of it never reads 100% either', () => {
    expect([1002 / 1000, 1006 / 1000, 12.5].map(shareTh)).toEqual(['เกิน 100%', '101%', '1,250%']);
  });
});
