/**
 * The GCC mark between two systems (owner, 7 Dec 2569: "ตอนเปลี่ยน Module ขอให้มีการแสดง โลโก้ GCC ขึ้นมา ... เหมือนเป็นฟิล
 * loading"): it plays on a move from one module to another and only then, names the module opening in its colour, and
 * stays short so the page underneath is never held back.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SplashView, isMove, modLook, modOf } from './SysSplash';
import { SYSTEMS } from './Systems';
import { SPLASH } from './motion';

describe('the module a page is in', () => {
  it('a system, or การเงินรวม on หน้าแรก\'s frame', () => {
    expect(modOf('home', 'portal')).toBe('portal');
    expect(modOf('money', 'portal')).toBe('money');
    expect(modOf('overview', 'sales')).toBe('sales');
    expect(modOf('consult', 'consult')).toBe('consult');
    expect(modOf('mp', 'mp')).toBe('mp');
    expect(modOf('event', 'event')).toBe('event');
  });
  it('มีอะไรใหม่ and คู่มือ belong to every module: none', () => {
    expect(modOf('news', 'sales')).toBeNull();
    expect(modOf('help', 'portal')).toBeNull();
  });
});

describe('when it plays', () => {
  it('a move from one module to another', () => {
    expect(isMove('portal', 'consult')).toBe(true);
    expect(isMove('sales', 'portal')).toBe(true);
    expect(isMove('portal', 'money')).toBe(true);
  });
  it('never on the first page, on staying put, or on a page every module has', () => {
    expect(isMove(null, 'sales')).toBe(false);
    expect(isMove('sales', 'sales')).toBe(false);
    expect(isMove('mp', null)).toBe(false);
  });
  it('short: gone in well under a second', () => {
    expect(SPLASH.hold + SPLASH.out).toBeLessThanOrEqual(800);
  });
});

describe('what it shows', () => {
  it('each system by its name and colour, as on its card; หน้าแรก in the company blue', () => {
    for (const s of SYSTEMS) expect(modLook(s.key)).toEqual({ name: s.name, color: s.color });
    expect(modLook('portal')).toEqual({ name: 'หน้าแรก', color: '#1F5BD8' });
  });
  it('the GCC mark in a ring, the name under it, hidden from screen readers (the page title says where they are)', () => {
    const html = renderToStaticMarkup(<SplashView to="event" />);
    expect(html).toContain('class="sys-splash"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('--to:#B4235A');
    expect(html).toMatch(/<img[^>]+alt=""/);
    expect(html).toContain('<b>คอร์สอบรม &amp; Event</b>');
    expect(renderToStaticMarkup(<SplashView to="portal" out />)).toContain('class="sys-splash out"');
  });
});
