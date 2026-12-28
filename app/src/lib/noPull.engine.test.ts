/**
 * New certificates come into the system from files only (owner, 28 Dec 2569). Until then a browser could also read TGO's
 * list from the web by itself: on opening the page, once a day or once a week, by a setting kept in that browser. A
 * browser that still holds the setting reads nothing: its waiting list grows only by a file someone saves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GccEngine } from './engine';
import { json } from './registryXlsx.engine.helpers';
import { memoryStore } from './storage';

vi.setConfig({ testTimeout: 60000 }); // a page load puts the whole registry together

/** Every address the page asked for that is not one of the site's own files. */
let outside: string[] = [];
beforeEach(() => {
  const ls = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => ls.get(k) ?? null,
    setItem: (k: string, v: string) => void ls.set(k, String(v)),
    removeItem: (k: string) => void ls.delete(k),
  });
  outside = [];
  vi.stubGlobal('fetch', async (u: string) => {
    const f = String(u).split('/').pop()!;
    if (/^https?:/.test(String(u))) {
      outside.push(String(u));
      return new Response(JSON.stringify({ ok: true, rows: [{ id: '99002', cert: 'TGO CFO FY27-902', org: 'บริษัท ทดสอบ จำกัด', apBE: '21/10/2569', exBE: '20/10/2570' }], webTotal: 1 }));
    }
    try {
      return new Response(JSON.stringify(json(f)));
    } catch {
      return new Response('', { status: 404 });
    }
  });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-12-28T03:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('nothing is read from the web by itself', () => {
  it.each(['open', 'daily', 'weekly'])('a browser that still holds the setting "%s" asks no other site, on opening or while it stays open', async (freq) => {
    localStorage.setItem('gcc-tgo-sync', JSON.stringify({ freq, last: '2026-12-01T00:00:00Z', feed: 'https://script.google.com/macros/s/TEST/exec' }));
    const e = new GccEngine();
    e.homeTeam = '';
    e.store = memoryStore();
    const p = e.load();
    await vi.advanceTimersByTimeAsync(100);
    await p;
    expect(e.loading).toBe(false); // the page is up
    await vi.advanceTimersByTimeAsync(26 * 36e5); // and stays open over a day
    e.dispose();
    expect(outside).toEqual([]);
    expect(e.tgoRows('p')).toEqual([]);
  });
});
