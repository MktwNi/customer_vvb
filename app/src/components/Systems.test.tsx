/**
 * A system locked for an admin (ขอสิทธิ์เข้าที่ปรึกษาไม่ได้, Dec 2569): an admin holds every capability the team
 * script knows, so a locked system means a script older than that system's capability. The script refuses an
 * admin's request (Code.gs reqSend_), so the tile leads to the script update instead; other accounts still ask.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { Home } from '../tabs/Home';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { CAP_IDS, type CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';
import type { Dataset, RoundRaw } from '../lib/types';
import { OLD_SCRIPT, scriptGuide } from './Systems';

const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));

function homeFor(role: 'admin' | 'sales', caps: CapSet) {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const e = new GccEngine();
  e.base = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' } as Dataset;
  e.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  e.ref = '2026-12-05';
  e.store = memoryStore();
  e.rebuild();
  e.loading = false;
  e.teamCfg = { url: 'https://script.google.com/macros/s/x/exec', key: '', seq: 0, mode: 'accounts', u: 'u1' };
  e.session = { url: 'https://script.google.com/macros/s/x/exec', u: 'u1', name: 'ทดสอบ', role, tok: 't', exp: Date.now() + 3600e3, rm: false, rid: role, caps } as Session;
  return renderToStaticMarkup(
    <AppProvider engine={e}>
      <Home />
    </AppProvider>,
  );
}
// a script from before งานที่ปรึกษา and Master Plan: it knows every capability but those
const old = (ids: string[]) => Object.fromEntries(ids.filter((k) => !['cs.view', 'cs.edit', 'mp.view', 'mp.edit'].includes(k)).map((k) => [k, 'all'])) as CapSet;

describe('a system locked for this account', () => {
  it('an admin on an older team script: the way to update the script, never a request', () => {
    const html = homeFor('admin', old(CAP_IDS));
    expect(html).toContain(OLD_SCRIPT);
    expect(html).toContain(`href="${scriptGuide('consult')}"`);
    expect(html).not.toContain('กดเพื่อขอสิทธิ์');
  });
  it('anyone else asks the admins for it', () => {
    const html = homeFor('sales', old(CAP_IDS.filter((k) => k !== 'set.users')));
    expect(html).toContain('ยังไม่มีสิทธิ์ · กดเพื่อขอสิทธิ์');
    expect(html).not.toContain(OLD_SCRIPT);
  });
});
