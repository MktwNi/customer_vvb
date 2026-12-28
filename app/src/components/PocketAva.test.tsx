/**
 * The profile picture that moves when it is clicked (owner, 28 Dec 2569: "รูปโปรไฟล์แบบขยับได้ตอนเอาเม้าคลิกๆก้เท่น่ะ"): what the
 * card shows for each kind of picture. Its spring is tested in lib/poke.test.ts, the moving itself in a real browser.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PocketAva, pokeLabel } from './PocketAva';
import { DUCK } from '../lib/poke';

const D = 'data:image/webp;base64,AAAA';
const html = (p: Partial<Parameters<typeof PocketAva>[0]> = {}) => renderToStaticMarkup(<PocketAva photo={null} name="คุณสมชาย ใจดี" {...p} />);

describe('the picture in the pocket', () => {
  afterEach(() => void vi.unstubAllGlobals());
  it('with a label it is a button, for the keyboard too; without one only a picture', () => {
    expect(html({ label: 'รูปโปรไฟล์' })).toMatch(/^<button type="button" class="pk[^>]*aria-label="รูปโปรไฟล์"/);
    expect(html()).toMatch(/^<span class="pk/);
    expect(html()).not.toContain('<button');
  });
  it('its name says that it moves, but not where it stays still: with less motion', () => {
    expect(pokeLabel()).toBe('รูปโปรไฟล์ของคุณ กดแล้วขยับได้');
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(pokeLabel()).toBe('รูปโปรไฟล์ของคุณ');
  });
  it('no picture chosen: the letter of the name, without its คุณ', () => {
    // twice: the figure, and the same figure seen through the front of the pocket
    expect(html().match(/<b>ส<\/b>/g)).toHaveLength(2);
    expect(html()).not.toContain('<img');
  });
  it('a photo is a print in the pocket; a person without their background stands in it', () => {
    expect(html({ photo: { d: D, cut: false } })).toMatch(/class="pk print/);
    expect(html({ photo: { d: D, cut: true } })).toMatch(/class="pk cut/);
    const img = html({ photo: { d: D, cut: true } }).match(/<img[^>]*>/g)!;
    expect(img).toHaveLength(2);
    for (const i of img) expect(i).toContain('alt=""');
  });
  it('waiting for its moment, the figure is down in the pocket from the first frame', () => {
    expect(html({ up: false })).toContain(`--y:${DUCK}`);
    expect(html()).toMatch(/--y:0[;"]/);
  });
  it('two cards on a page each have the shape of their own pocket', () => {
    const two = renderToStaticMarkup(<><PocketAva photo={null} name="ก" /><PocketAva photo={null} name="ข" /></>);
    const ids = [...two.matchAll(/<clipPath id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    const used = [...two.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
    expect(new Set(used)).toEqual(new Set(ids));
    for (const id of ids) expect(id).toMatch(/^[\w-]+$/); // an id url(#…) can name in every browser
  });
});
