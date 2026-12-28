/**
 * The greeting after signing in, typed letter by letter (owner, 28 Dec 2569: "ตอนเข้าสู่ระบบเสร็จมีการแจ้งชื่ออะไรมาแบบนี้เหมือน
 * ค่อยๆพิม"): what stands on the screen at a moment of it, and when it does not play. Its clock is tested in lib/welcome.test.ts.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GreetingView, Typed, greets, hush } from './Welcome';
import { letters } from '../lib/welcome';

const words = (html: string) => html.replace(/<[^>]+>/g, '');
const typed = (html: string) => ({ on: words(html.match(/<span class="wlc-on[^"]*">.*?<\/span>(?=<span class="wlc-rest|$)/)?.[0] ?? ''), rest: words(html.match(/<span class="wlc-rest">.*?<\/span>/)?.[0] ?? '') });

describe('a line being typed', () => {
  it('shows the letters typed so far; the others already hold their place, unseen', () => {
    const line = 'คุณน้ำฝน', n = letters(line).length;
    for (let i = 0; i <= n; i++) {
      const t = typed(renderToStaticMarkup(<Typed text={line} n={i} />));
      expect(t.on).toBe(letters(line).slice(0, i).join(''));
      expect(t.on + t.rest).toBe(line);
    }
  });
});

describe('the greeting', () => {
  const view = (p: Partial<Parameters<typeof GreetingView>[0]> = {}) =>
    renderToStaticMarkup(<GreetingView hi="สวัสดีตอนเย็น" who="คุณสมชาย ใจดี" day="จันทร์ 28 ธันวาคม 2569" name="สมชาย ใจดี" photo={null} at={{ hi: 99, name: 99, ava: true, sub: true }} {...p} />);
  it('at its end: the greeting, the name with one คุณ, and the day', () => {
    expect(words(view())).toContain('สวัสดีตอนเย็น');
    expect(words(view())).toContain('คุณสมชาย ใจดี');
    expect(words(view())).toContain('จันทร์ 28 ธันวาคม 2569');
  });
  it('is only for the eyes: a screen reader is on the page underneath, whose heading says the same', () => {
    expect(view()).toMatch(/^<div class="wlc[^>]*aria-hidden="true"/);
    expect(view()).not.toContain('<button');
  });
  it('nothing moves over when a letter, the picture or the day comes: all of it is laid out from the start', () => {
    const first = view({ at: { hi: 0, name: 0, ava: false, sub: false } });
    expect(words(first)).toBe(words(view()));
    expect(first).toContain('class="pk');
  });
  it('an account without a name gets the greeting alone', () => {
    expect(view({ who: '' })).not.toContain('wlc-name');
  });
});

describe('when it plays', () => {
  it('right after signing in, on a page in sight', () => expect(greets({ less: false, hidden: false, busy: false })).toBe(true));
  it('not with less motion, not in a tab behind another, not when a link from an e-mail waits to be opened', () => {
    expect(greets({ less: true, hidden: false, busy: false })).toBe(false);
    expect(greets({ less: false, hidden: true, busy: false })).toBe(false);
    expect(greets({ less: false, hidden: false, busy: true })).toBe(false);
  });
});

describe('the key that skipped it, still held down', () => {
  /** what the page hears of the keys pressed after that (its own listener comes after the greeting's) */
  const page = () => {
    const win = new EventTarget(), heard: string[] = [];
    const hit = (type: string, code: string, repeat = false) => win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat }));
    const listen = () => win.addEventListener('keydown', (ev) => heard.push((ev as KeyboardEvent).code));
    return { win, heard, hit, listen };
  };
  it('goes on repeating: the page does not hear it, however long that takes', () => {
    const { win, heard, hit, listen } = page();
    hush('Space', win);
    listen();
    for (let i = 0; i < 40; i++) expect(hit('keydown', 'Space', true)).toBe(false); // no scrolling either
    expect(heard).toEqual([]);
  });
  it('let go, or another key pressed: the page hears every key again, the same one held down too', () => {
    for (const end of [['keyup', 'Space'], ['keydown', 'ArrowDown']]) {
      const { win, heard, hit, listen } = page();
      hush('Space', win);
      listen();
      hit('keydown', 'Space', true);
      hit('keyup', 'ShiftLeft'); // one let go meanwhile says nothing about it
      hit('keydown', 'Space', true);
      expect(heard).toEqual([]);
      hit(end[0], end[1]);
      expect(hit('keydown', 'Space')).toBe(true);
      expect(hit('keydown', 'Space', true)).toBe(true);
      expect(heard.slice(-2)).toEqual(['Space', 'Space']);
    }
  });
});

describe('its styles (welcome.css)', () => {
  const src = join(__dirname, '..');
  const rules = (f: string) => readFileSync(join(src, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{};]+(?=\{)/g)!.map((x) => x.trim()).filter((x) => !x.startsWith('@'));
  it('touch nothing else in the app: the classes it lays down are its own', () => {
    const own = new Set(rules('welcome.css').flatMap((r) => r.split(',').map((x) => /^\.([\w-]+)/.exec(x.trim())?.[1] ?? '')).filter((c) => c && !c.startsWith('hm-')));
    expect(own.size).toBeGreaterThan(20);
    const others = readdirSync(src).filter((f) => f.endsWith('.css') && f !== 'welcome.css').flatMap((f) => rules(f).flatMap((r) => [...r.matchAll(/\.([\w-]+)/g)].map((m) => `${m[1]} ${f}`)));
    expect([...new Set(others)].filter((x) => own.has(x.split(' ')[0]))).toEqual([]);
  });
});
