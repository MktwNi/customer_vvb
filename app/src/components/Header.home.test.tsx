/**
 * The company's logo leads to หน้าแรก (owner, Dec 2569: "ตรง logo ทำให้กดไปแล้วกลายเป็นหน้าแรกได้มั้ยครับ"): the top bar's
 * logo and name, the phone's small logo and the drawer's head are buttons; before the data is there they stay a picture.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import type { Dataset, RoundRaw } from '../lib/types';
import { TopBar } from './Header';
import { HOME_LABEL, Sidebar } from './Sidebar';

const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));

function render(ready: boolean) {
  const e = new GccEngine();
  e.store = memoryStore();
  if (ready) {
    const g = json('gcc.json'), c = json('gcc-certs.json');
    e.base = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' } as Dataset;
    e.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
    e.ref = '2026-12-05';
    e.rebuild();
    e.loading = false;
  }
  return renderToStaticMarkup(
    <AppProvider engine={e}>
      <TopBar navOpen={false} docked onMenu={() => {}} onToggle={() => {}} sys="portal" burger />
      <Sidebar open mobile docked={false} onClose={() => {}} sys="sales" />
    </AppProvider>,
  );
}
const homeButtons = (html: string) => html.match(new RegExp(`<button type="button" class="[^"]*" aria-label="${HOME_LABEL}"`, 'g')) || [];

describe('the logo leads to หน้าแรก', () => {
  it('the top bar logo, the phone logo and the drawer head are buttons named for หน้าแรก', () => {
    const html = render(true);
    const b = homeButtons(html);
    expect(b).toHaveLength(3);
    expect(b.join(' ')).toContain('tb-brand tb-home');
    expect(b.join(' ')).toContain('tb-mark-btn tb-home');
    expect(b.join(' ')).toContain('side-home');
  });
  it('before the data is there the logo is a picture, not a button', () => {
    const html = render(false);
    expect(homeButtons(html)).toHaveLength(0);
    expect(html).toContain('alt="Global Carbon Corporation"');
  });
});
