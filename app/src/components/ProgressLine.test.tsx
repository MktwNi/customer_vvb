/**
 * The one progress line of the web (owner, 28 Dec 2569: no dashes, one colour, "ยิ่งน้อยยิ่งอ่อน ยิ่งใกล้เสร็จยิ่งเข้ม"): one fill whose
 * --p is both its length and its depth (.pg i in index.css).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ProgressLine } from './ProgressLine';

const html = (p: number, more: { label?: string; title?: string } = {}) => renderToStaticMarkup(<ProgressLine p={p} {...more} />);
const fills = (h: string) => [...h.matchAll(/<i style="--p:([\d.]+)"><\/i>/g)].map((m) => +m[1]);

describe('ProgressLine', () => {
  it('is one fill, as long and as deep as what is done', () => {
    expect(html(0.5)).toBe('<span class="pg" aria-hidden="true"><i style="--p:0.5"></i></span>');
    expect([1 / 3, 2 / 3, 5 / 6, 1].map((p) => fills(html(p)))).toEqual([[0.333], [0.667], [0.833], [1]]);
  });
  it('nothing done is an empty track; more than all, or no number, is never drawn past its ends', () => {
    expect(html(0)).toBe('<span class="pg" aria-hidden="true"></span>');
    expect(fills(html(1.4))).toEqual([1]);
    expect([-0.2, NaN, Infinity, 0 / 0].map((p) => fills(html(p)))).toEqual([[], [], [], []]);
  });
  it('with words of its own it is an image a screen reader names; without, the words beside it say it', () => {
    expect(html(0.5, { label: 'ทำแล้ว 3 จาก 6 ขั้น', title: 'CONTACT ทำแล้ว' })).toContain('<span class="pg" title="CONTACT ทำแล้ว" role="img" aria-label="ทำแล้ว 3 จาก 6 ขั้น">');
    expect(html(0.5)).not.toMatch(/role=|aria-label/);
  });
});
