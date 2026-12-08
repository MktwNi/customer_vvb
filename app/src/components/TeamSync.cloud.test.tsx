/**
 * The team sync in the top bar is a small cloud (owner, Dec 2569: the pill "● ทีม ซิงก์แล้ว 13:52 น." was too big,
 * "ทำเป็นรูปก้อนเมฆ ... ให้เล็กๆ"): no words on the bar, the state in the cloud's glyph and colour, the words in its name.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import type { TeamStatus } from '../lib/teamSync';
import { TeamChip } from './TeamSync';

function render(status: TeamStatus | null, o: { n?: number; auth?: string } = {}) {
  const e = new GccEngine();
  e.store = memoryStore();
  if (status) {
    e.teamCfg = { url: 'https://script.google.com/macros/s/abc/exec', key: 'k', seq: 0 };
    e.team = { status, msg: '', last: '2026-12-08T06:52:00.000Z' };
    for (let i = 0; i < (o.n || 0); i++) (e as unknown as { pending: Map<string, unknown> }).pending.set('k' + i, { k: 'k' + i });
    if (o.auth) (e as unknown as { auth: string }).auth = o.auth;
  }
  return renderToStaticMarkup(
    <AppProvider engine={e}>
      <TeamChip onClick={() => {}} />
    </AppProvider>,
  );
}
const cls = (html: string) => /class="(tb-round tb-sync[^"]*)"/.exec(html)?.[1];
const label = (html: string) => /aria-label="([^"]*)"/.exec(html)?.[1] || '';
/** The words a person sees on the bar (everything outside tags; the card opens only on a press). */
const words = (html: string) => html.replace(/<[^>]+>/g, '').trim();

describe('the team sync cloud', () => {
  it('shows nothing until a team sheet is connected', () => {
    expect(render(null)).toBe('');
  });
  it('synced: a cloud with a tick, no words on the bar, the time in its name', () => {
    const h = render('ok');
    expect(cls(h)).toBe('tb-round tb-sync is-ok');
    expect(words(h)).toBe('');
    expect(label(h)).toMatch(/^ข้อมูลทีม: ซิงก์แล้ว \d\d:52 น\.$/);
    expect(h).toContain('aria-haspopup="dialog"');
    expect(h).toContain('aria-expanded="false"');
    expect(h).not.toContain('tb-sync-n');
  });
  it('syncing and connecting: the up arrow', () => {
    expect(cls(render('syncing'))).toBe('tb-round tb-sync is-sync');
    expect(cls(render('connecting'))).toBe('tb-round tb-sync is-sync');
    expect(render('syncing')).toContain('tb-sync-up');
  });
  it('an error: red cloud with !, a red mark, and the count of edits not yet with the team', () => {
    const h = render('error', { n: 3 });
    expect(cls(h)).toBe('tb-round tb-sync is-bad');
    expect(h).toMatch(/<span class="tb-sync-n" aria-hidden="true">3<\/span>/);
    expect(label(h)).toBe('ข้อมูลทีม: ซิงก์ไม่สำเร็จ · 3 รายการยังไม่ถึงทีม');
    expect(cls(render('error'))).toBe('tb-round tb-sync is-bad');
    expect(render('error')).toMatch(/<span class="tb-sync-n" aria-hidden="true"><\/span>/);
  });
  it('offline: a grey cloud with a slash; the count only when something waits', () => {
    expect(cls(render('offline'))).toBe('tb-round tb-sync is-off');
    expect(render('offline')).not.toContain('tb-sync-n');
    expect(label(render('offline', { n: 2 }))).toBe('ข้อมูลทีม: ออฟไลน์ · 2 รายการยังไม่ถึงทีม');
  });
  it('a session that ended: red cloud named ต้องเข้าสู่ระบบ', () => {
    const h = render('ok', { auth: 'expired' });
    expect(cls(h)).toBe('tb-round tb-sync is-bad');
    expect(label(h)).toBe('ข้อมูลทีม: ต้องเข้าสู่ระบบ');
  });
});
