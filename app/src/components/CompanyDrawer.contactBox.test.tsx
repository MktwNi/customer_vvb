/**
 * The company page's ข้อมูลติดต่อ box with contacts a daily TGO file added (lib/tgoFile.ts): LINE and Facebook as links, where a
 * number or an address was found beside it, and whose the contacts are. The company and its contacts are made up.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { useApp } from '../state';
import { CompanyDrawer } from './CompanyDrawer';
import { GccEngine } from '../lib/engine';
import { json } from '../lib/registryXlsx.engine.helpers';
import { memoryStore } from '../lib/storage';
import type { ContactEdit, Dataset } from '../lib/types';

type App = ReturnType<typeof useApp>;
const app = vi.hoisted(() => ({ v: null as unknown as App }));
vi.mock('../state', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../state')>()),
  useApp: () => app.v,
  useEngineVersion: () => 0,
}));

/** The box's text and markup for a company whose registry phone is 0-2000-3333 (found on SET), with a contact record. */
function box(rec: Partial<ContactEdit> | null) {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const COL: Record<number, unknown> = { 0: 1, 1: 'บริษัท ตัวอย่างหนึ่ง จำกัด', 21: '0-2000-3333', 24: g.dicts.ct.indexOf('SET') };
  const e = new GccEngine();
  e.base = { asOf: g.asOf, dicts: g.dicts, cdicts: c.dicts, certs: [], source: 'file', rows: [g.rows[0].map((x: unknown, i: number) => COL[i] ?? (typeof x === 'number' ? 0 : ''))] } as Dataset;
  e.R = [];
  e.ref = '2026-12-26';
  e.store = memoryStore();
  if (rec) e.contacts = { 1: { phone: '0-2000-3333', email: '', web: '', note: '', at: '2026-12-26T08:00:00Z', ...rec } };
  e.rebuild();
  e.loading = false;
  e.can = (k) => k.startsWith('view.');
  app.v = { engine: e, ui: { sel: 1, dTab: 'info', slYear: '' }, set: () => {}, go: () => {}, open: () => {}, openSched: () => {}, setF: () => {}, setRef: () => {} } as unknown as App;
  const h = renderToStaticMarkup(<CompanyDrawer />);
  const html = h.slice(h.indexOf('>ข้อมูลติดต่อ<'), h.indexOf('>ผู้ติดต่อ<'));
  return { html, text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') };
}
const FILE = { d: '2026-12-25', at: '2026-12-26T08:00:00Z', src: { '020001234': 'เว็บบริษัท', 'info@example.com': 'เว็บหางาน' } };

describe('the contacts of a company page', () => {
  it('shows LINE and Facebook as links that open their own pages', () => {
    const { html } = box({ line: '@example', fb: 'https://www.facebook.com/example', file: FILE });
    expect(html).toMatch(/<a href="https:\/\/line\.me\/R\/ti\/p\/%40example" target="_blank" rel="noopener noreferrer"[^>]*>LINE @example<\/a>/);
    expect(html).toMatch(/<a href="https:\/\/www\.facebook\.com\/example" target="_blank" rel="noopener noreferrer"[^>]*>facebook\.com\/example<\/a>/);
  });
  it('shows what is typed there and is no LINE or Facebook address as text, never as a link', () => {
    const { html, text } = box({ line: 'คุณเอ 081-000-1234', fb: 'javascript:alert(1)' });
    expect(text).toContain('LINE คุณเอ 081-000-1234');
    expect(text).toContain('Facebook javascript:alert(1)');
    expect(html).not.toContain('href="javascript');
    expect(html).not.toMatch(/<a [^>]*>LINE/);
  });
  it('an address, or a LINE name that is no link, wraps inside the box instead of running past its edge on a phone', () => {
    const { html } = box({ email: 'a.very.long.address@example.com', line: 'a_very_long_name_that_is_no_id' });
    expect(html).toMatch(/style="[^"]*overflow-wrap:anywhere[^"]*">a\.very\.long\.address@example\.com</);
    expect(html).toMatch(/style="[^"]*overflow-wrap:anywhere[^"]*">LINE a_very_long_name_that_is_no_id</);
  });
  it('says where a number or an address of a file was found, beside it; the registry\'s own has none', () => {
    const { text } = box({ phone: '0-2000-3333 | 02-000-1234', email: 'info@example.com', file: FILE });
    expect(text).toContain('0-2000-3333 02-000-1234 เว็บบริษัท');
    expect(text).toContain('info@example.com เว็บหางาน');
  });
  it('contacts only a file added to are not "edited by hand"; the registry\'s source stays', () => {
    const { text } = box({ phone: '0-2000-3333 | 02-000-1234', file: FILE });
    expect(text).toContain('แหล่งข้อมูลติดต่อ: SET · เพิ่มจากไฟล์ อบก. 25 ธ.ค. 2569');
    expect(text).not.toContain('แก้ไขด้วยตนเอง');
  });
  it('contacts a person edited say so, with the note, and the file after it', () => {
    const { text } = box({ phone: '02-000-1234', note: 'คุณบี', at: '2026-12-27T08:00:00Z', file: FILE });
    expect(text).toContain('แก้ไขด้วยตนเอง 27 ธ.ค. 2569 · คุณบี · เพิ่มจากไฟล์ อบก. 25 ธ.ค. 2569');
  });
  it('the day of an edit is the day here, not in London', () => {
    const at = new Date(2026, 11, 27, 0, 30).toISOString(); // half past midnight on the 27th, local time
    expect(box({ phone: '02-000-1234', at }).text).toContain('แก้ไขด้วยตนเอง 27 ธ.ค. 2569');
  });
  it('a record that does not say where its numbers were found still shows them', () => {
    expect(box({ phone: '02-000-1234', file: { d: '2026-12-25', at: '' } as ContactEdit['file'] }).text).toContain('02-000-1234');
  });
  it('a company with only a LINE id does not say it has no contacts', () => {
    expect(box({ phone: '', line: '@example', file: FILE }).text).not.toContain('ยังไม่มีเบอร์โทร');
    expect(box({ phone: '' }).text).toContain('ยังไม่มีเบอร์โทร อีเมล หรือเว็บไซต์ในทุกแหล่ง');
  });
  it('without a contact record the box is as before', () => {
    const { text } = box(null);
    expect(text).toContain('0-2000-3333');
    expect(text).toContain('แหล่งข้อมูลติดต่อ: SET');
    expect(text).not.toContain('ไฟล์ อบก.');
  });
});
