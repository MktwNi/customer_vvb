/**
 * The account's own picture where the account is shown (owner, 28 Dec 2569: "รูปโปรไฟล์แบบขยับได้ตอนเอาเม้าคลิกๆก้เท่น่ะ"): beside
 * the greeting on หน้าแรก, where it moves; still, in the round badges of the top bar, the account menu and สิทธิ์ของฉัน.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import type { Session } from '../lib/teamSync';
import type { Dataset, RoundRaw } from '../lib/types';
import type { Photo } from '../lib/photo';
import { TopBar } from '../components/Header';
import { MyPerms } from '../components/MyPerms';
import { Sidebar } from '../components/Sidebar';
import { PhotoDialog } from '../components/PhotoDialog';
import { Home } from './Home';

const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
const URL = 'https://script.google.com/macros/s/x/exec';
const PRINT: Photo = { d: 'data:image/webp;base64,QUFB', cut: false };

async function engine(photo: Photo | null, account = true) {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const e = new GccEngine();
  e.base = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' } as Dataset;
  e.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  e.ref = '2026-12-05';
  e.store = memoryStore();
  e.rebuild();
  e.loading = false;
  if (account) {
    e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
    e.session = { url: URL, u: 'u1', name: 'คุณสมชาย ใจดี', role: 'sales', tok: 't', exp: Date.now() + 3600e3, rm: false } as Session;
    if (photo) await e.setPhoto(photo);
  }
  return e;
}
const draw = (e: GccEngine, of: ReactNode) => renderToStaticMarkup(<AppProvider engine={e}>{of}</AppProvider>);
const ADD = 'ใส่รูปโปรไฟล์';

describe('หน้าแรก', () => {
  it('the picture stands beside the greeting, a button that moves', async () => {
    const html = draw(await engine(PRINT), <Home />);
    const head = html.slice(html.indexOf('class="hm-hello"'), html.indexOf('</header>'));
    expect(head).toMatch(/<button type="button" class="pk print"[^>]*aria-label="[^"]*รูปโปรไฟล์/);
    expect(head).toContain(PRINT.d);
    expect(head).not.toContain(ADD);
  });
  it('no picture yet: the letter of the name, and the way to add one right there', async () => {
    const html = draw(await engine(null), <Home />);
    expect(html).toContain('class="pk print letter"');
    expect(html).toContain(`>${ADD}</button>`);
  });
  it('the greeting is one line of words, คุณ once', async () => {
    const h1 = draw(await engine(null), <Home />).match(/<h1 id="page-title">(.*?)<\/h1>/)![1];
    expect(h1).toMatch(/^สวัสดีตอน(เช้า|บ่าย|เย็น) <span class="hm-who">คุณสมชาย ใจดี<\/span>$/); // on a phone the name takes the next line
  });
  it('without an account there is nobody to picture', async () => {
    const html = draw(await engine(null, false), <Home />);
    expect(html).not.toContain('class="pk');
    expect(html).not.toContain(ADD);
  });
});

describe('the round badges', () => {
  const bar = <TopBar navOpen={false} docked onMenu={() => {}} onToggle={() => {}} sys="sales" burger />;
  it('show the picture once there is one, the letter until then', async () => {
    const some = await engine(PRINT), none = await engine(null);
    expect(draw(some, bar)).toMatch(/<span class="tb-ava ava-pic"[^>]*><img src="data:image\/webp;base64,QUFB" alt=""/);
    expect(draw(none, bar)).toMatch(/<span class="tb-ava"[^>]*>ส<\/span>/);
    expect(draw(some, <MyPerms onClose={() => {}} />)).toMatch(/<span class="acct-ava ava-pic"[^>]*><img/);
    expect(draw(some, <Sidebar open mobile docked={false} onClose={() => {}} sys="sales" />)).toMatch(/<span class="acct-ava ava-pic"[^>]*><img/);
  });
});

describe('the window that chooses it (components/PhotoDialog.tsx)', () => {
  it('opens on the picture there is, with the way to another one and to none', async () => {
    const html = draw(await engine(PRINT), <PhotoDialog onClose={() => {}} />);
    expect(html).toContain(PRINT.d);
    expect(html).toContain('เลือกรูปอื่น');
    expect(html).toContain('ลบรูป');
  });
  it('without one: the way to choose, nothing to remove, nothing to save yet', async () => {
    const html = draw(await engine(null), <PhotoDialog onClose={() => {}} />);
    expect(html).toMatch(/>เลือกรูป</);
    expect(html).not.toContain('ลบรูป');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>บันทึก<\/button>/);
    expect(html).toMatch(/<input type="file"[^>]*accept="image\/png,image\/jpeg,image\/webp"/);
  });
});
