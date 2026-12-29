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
// the words a person reads: a card keeps each phrase in its own span (Home.tsx phrases), the bar between two items is Bits'
const words = (html: string) => html.replace(/<i aria-hidden="true">\|<\/i>/g, ' | ').replace(/<[^>]+>/g, '');
// a script from before งานที่ปรึกษา and Master Plan: it knows every capability but those
const old = (ids: string[]) => Object.fromEntries(ids.filter((k) => !['cs.view', 'cs.edit', 'mp.view', 'mp.edit'].includes(k)).map((k) => [k, 'all'])) as CapSet;

describe('a system locked for this account', () => {
  it('an admin on an older team script: the way to update the script, never a request', () => {
    const html = homeFor('admin', old(CAP_IDS));
    expect(words(html)).toContain(OLD_SCRIPT);
    expect(html).toContain(`href="${scriptGuide('consult')}"`);
    expect(words(html)).not.toContain('กดเพื่อขอสิทธิ์');
  });
  it('anyone else asks the admins for it', () => {
    const html = homeFor('sales', old(CAP_IDS.filter((k) => k !== 'set.users')));
    expect(words(html)).toContain('ยังไม่มีสิทธิ์ | กดเพื่อขอสิทธิ์');
    expect(words(html)).not.toContain(OLD_SCRIPT);
  });
});

describe('the system cards (owner, 7 Dec 2569: text and alignment the same)', () => {
  it('a phrase between spaces moves to the next line whole, so Thai never breaks inside a word like เช็กอิน', () => {
    const html = homeFor('admin', Object.fromEntries(CAP_IDS.map((k) => [k, 'all'])) as CapSet);
    expect(html).toContain('<span class="hm-ph">เช็กอิน</span>');
    expect(html).toContain('<span class="hm-sub"><span class="hm-ph">รุ่นอบรม</span> <span class="hm-ph">ผู้สมัคร</span>');
    // every card has the same four parts in the same order, which the grid lines up across a row (home.css subgrid)
    const sys = html.slice(html.indexOf('class="hm-sys"'), html.indexOf('</section>'));
    const tiles = sys.split('class="hm-tile').slice(1).map((t) => (t.match(/class="hm-(sub|live|go)"|<b>/g) || []).join(' '));
    expect(tiles).toHaveLength(6);
    for (const t of tiles) expect(t).toBe('<b> class="hm-sub" class="hm-live" class="hm-go"');
  });
});

describe('the greeting and today\'s numbers on หน้าแรก (8 Dec 2569)', () => {
  const all = () => homeFor('admin', Object.fromEntries(CAP_IDS.map((k) => [k, 'all'])) as CapSet);
  it('the long date, a greeting with the name, and the numbers this account may see', () => {
    const w = words(all());
    expect(w).toMatch(/(อาทิตย์|จันทร์|อังคาร|พุธ|พฤหัสบดี|ศุกร์|เสาร์) \d+ (มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม) 25\d\d/);
    expect(w).toMatch(/สวัสดีตอน(เช้า|บ่าย|เย็น) คุณทดสอบ/);
    expect(w).toContain('นัดวันนี้');
    expect(w).toContain('ค้างติดตาม');
    expect(w).toContain('เรื่องรอคุณวันนี้');
  });
  it('no number for an account that may not see it', () => {
    const w = words(homeFor('sales', {} as CapSet));
    expect(w).not.toContain('ค้างติดตาม');
    expect(w).not.toContain('บาทค้างรับ');
  });
  it('a card says where its system stands with a number, never a made-up one', () => {
    const html = all();
    expect(html).toMatch(/<em class="hm-n">\d[\d,]*<\/em><span class="hm-ph">รายค้างติดตาม<\/span>/);
    expect(words(html)).not.toContain('ตัวอย่าง');
  });
  it('each open system has its faded photo, from the site\'s own files', () => {
    const html = all();
    for (const k of ['sales', 'consult', 'money', 'mp', 'event']) expect(html).toContain(`home/${k}.jpg`);
  });
});
