/**
 * The real site has the systems too (owner, Dec 8 2569: "อยากให้เวปจริงเหมือน UAT"): the test build is the real site's
 * (no VITE_UAT), so here it opens หน้าแรก and every system for the accounts allowed, lists every clip and every line of
 * มีอะไรใหม่, as UAT does (lib/uat.ts SYSTEMS_ON).
 */
import { describe, expect, it } from 'vitest';
import { SYSTEMS_ON, UAT } from './uat';
import { pageOk } from '../components/Sidebar';
import { siteTutorials, TUTORIALS } from './tutorials';
import { newsFor, WHATS_NEW } from './whatsNew';

const as = (caps: string[]) => ({ can: (c: string) => caps.includes(c), role: () => 'sales' }) as never;

describe('the systems on the real site', () => {
  it('is the real site, with the systems on', () => {
    expect(UAT).toBe(false);
    expect(SYSTEMS_ON).toBe(true);
  });

  it('opens หน้าแรก and the systems for the accounts allowed', () => {
    expect(pageOk(as([]), 'home')).toBe(true);
    expect(pageOk(as([]), 'consult')).toBe(true);
    expect(pageOk(as([]), 'event')).toBe(true);
    expect(pageOk(as([]), 'mp')).toBe(false);
    expect(pageOk(as(['mp.view']), 'mp')).toBe(true);
    expect(pageOk(as([]), 'money')).toBe(false);
    expect(pageOk(as(['view.money']), 'money')).toBe(true);
  });

  it('has every clip and every line of มีอะไรใหม่', () => {
    expect(siteTutorials()).toHaveLength(TUTORIALS.length);
    expect(newsFor(SYSTEMS_ON)).toEqual(WHATS_NEW);
    expect(newsFor(SYSTEMS_ON).find((r) => r.id === '2026-12-08')!.items[0].text).toContain('เว็บจริงมีทุกระบบเหมือน UAT แล้ว');
  });
});
