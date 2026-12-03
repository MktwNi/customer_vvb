/**
 * Master Plan (CFO) moved in (app/public/master-plan/, shown by tabs/MasterPlan.tsx): the page takes the app's sign-in
 * and team link by postMessage from this site only, keeps the UAT copy's storage apart, and the UAT copy never talks to
 * the real team on its own.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HOME_TEAM_URL } from './constants';

const page = readFileSync(join(__dirname, '..', '..', 'public', 'master-plan', 'index.html'), 'utf8');

describe('Master Plan inside the app', () => {
  it('listens to this site only, and answers this site only', () => {
    expect(page).toMatch(/ev\.origin !== location\.origin/);
    expect(page).toMatch(/postMessage\(\{ type:'gcc-mp-ready' \}, location\.origin\)/);
    expect(page).not.toMatch(/postMessage\([^)]*'\*'\)/);
  });
  it('keeps the UAT copy apart: its own storage names, and on its own it goes to the UAT app', () => {
    expect(page).toMatch(/var PFX = \/\\\/uat\\\/\/\.test\(location\.pathname\) \? 'uat:' : '';/);
    for (const k of ['STORAGE_KEY = PFX', 'CASES_KEY = PFX', "SESSION_KEY = PFX + 'gcc-mp-session'", "SYNC_KEY = PFX + 'gcc-mp-sync'"]) expect(page).toContain(k);
    expect(page).toContain("if (PFX && !EMBED) { location.replace('../'); return; }");
    // the guard comes before anything reads storage or talks to a team
    expect(page.indexOf("if (PFX && !EMBED)")).toBeLessThan(page.indexOf('localStorage'));
  });
  it('the only team link written in the page is the real team (used only outside UAT, on its own)', () => {
    const links = page.match(/https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/g) || [];
    expect(new Set(links)).toEqual(new Set([HOME_TEAM_URL]));
  });
  it('inside the app the sign-in is the app’s: not kept by the page, no sign-in form', () => {
    expect(page).toContain('if (EMBED) return; /* the app keeps the sign-in */');
    expect(page).toContain('if (EMBED && !noAccess) {');
    expect(page).toContain('body.embed .brand,body.embed #syncLogout,body.embed #localLogin{display:none!important}');
  });
});
