/**
 * บริษัทที่ติดตาม as markup (tabs/TrackFollow.tsx), from the real engine: an account that may change follows gets a
 * box on every row, the header box "เลือกทั้งหมด (N บริษัท)" and the bar; an account that may not gets none of them
 * (it has no ติดตาม button on a row either), and the rows themselves are the same for both.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { FollowList } from './TrackFollow';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import type { CapId } from '../lib/caps';
import type { Dataset, RoundRaw } from '../lib/types';
import { newDeal } from '../lib/sales';

const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
const TODAY = '2026-10-12';

function engine() {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const e = new GccEngine();
  e.base = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' } as Dataset;
  e.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) })).sort((a, b) => a.annT - b.annT);
  e.ref = TODAY;
  e.store = memoryStore();
  e.rebuild();
  e.loading = false;
  return e;
}

/** The list as the page draws it, for an account whose rights are `can`. */
function listFor(can: (c: CapId) => boolean, n: number) {
  const e = engine();
  const ids = e.B.companies.slice(0, n).map((c) => c.id);
  e.crm.watch.push(...ids);
  e.rebuild();
  e.can = can; // the account's rights (GccEngine.can reads the signed-in role)
  return renderToStaticMarkup(
    <AppProvider engine={e}>
      <FollowList />
    </AppProvider>,
  );
}
/** What is read of it: the bar between two items is drawn by Bits (components/Bits.tsx). */
const said = (h: string) => h.replace(/<i aria-hidden="true">\|<\/i>/g, ' | ').replace(/<[^>]+>/g, '');
const count = (html: string, re: RegExp) => (html.match(re) || []).length;

describe('บริษัทที่ติดตาม for an account that may change follows (ลูกค้าและผู้ติดต่อ)', () => {
  const html = listFor((c) => c.startsWith('view.') || c === 'edit.cust' || c === 'edit.task', 6);

  it('a box on each row, named after its company, and the header box with the count', () => {
    expect(count(html, /class="fw-pk"/g)).toBe(6);
    expect(count(html, /aria-label="เลือก /g)).toBe(6);
    expect(html).toContain('เลือกทั้งหมด (6 บริษัท)');
  });

  it('every box is a checkbox (the rows and the header), none is a toggle button', () => {
    expect(count(html, /role="checkbox"/g)).toBe(7);
    expect(count(html, /aria-checked="false"/g)).toBe(7);
    expect(html).not.toContain('aria-pressed');
  });

  it('the bar is there in its quiet state, before anything is picked', () => {
    expect(html).toContain('bk-bar idle');
    expect(html).toContain('ติ๊กเลือกหลายบริษัท');
  });
});

describe('บริษัทที่ติดตาม for an account that may not change follows (view only)', () => {
  const html = listFor((c) => c.startsWith('view.'), 6);

  it('no boxes, no header box, no bar: the rows and their names stay', () => {
    expect(html).not.toContain('role="checkbox"');
    expect(html).not.toContain('fw-pk');
    expect(html).not.toContain('aria-label="เลือก ');
    expect(html).not.toContain('เลือกทั้งหมด');
    expect(html).not.toContain('bk-bar');
    expect(html).not.toContain('เลิกติดตาม');
    expect(count(html, /class="fw-r/g)).toBe(6);
  });
});

/** The text as React writes it into markup (its entities), to find a name in the page. */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

describe('บริษัทที่ติดตาม: the contact line under each name', () => {
  it('a contacted company says so with its latest contact, a company with none says ยังไม่ได้ติดต่อ', () => {
    const e = engine();
    const [a, b] = e.B.companies.slice(0, 2);
    e.crm.watch.push(a.id, b.id);
    // a: a call and a note; the note is no company-level contact, so the call's day is the last one (20 ต.ค.)
    e.crm.log[a.id] = [
      { at: '2026-10-20T10:00:00', by: 'คุณ ก', type: 'call', result: '', text: '' },
      { at: '2026-10-24T09:00:00', by: 'คุณ ก', type: 'note', text: 'รอใบเสนอราคา' },
    ];
    e.rebuild();
    e.can = (c) => c.startsWith('view.');
    const html = renderToStaticMarkup(
      <AppProvider engine={e}>
        <FollowList />
      </AppProvider>,
    );
    // the row of each company: from its row's start to the next row's
    const rowOf = (name: string) => {
      const parts = html.split('class="fw-r');
      return parts.find((p) => p.includes(`class="co-name">${esc(name)}<`))!;
    };
    const rowA = rowOf(a.name), rowB = rowOf(b.name);
    // (the date and the count keep no-break spaces inside them: lib/follow.ts followContactWords)
    expect(said(rowA)).toContain('ติดต่อแล้ว | ล่าสุด 20 ต.ค. 2569 | 2 ครั้ง');
    expect(rowA).toContain('class="st ok"');
    expect(rowA).not.toContain('ยังไม่ได้ติดต่อ');
    expect(rowB).toContain('ยังไม่ได้ติดต่อ');
    expect(rowB).toContain('class="st neutral"');
    expect(rowB).not.toContain('ติดต่อแล้ว');
  });
});

describe('บริษัทที่ติดตาม: the next appointment', () => {
  it('its kind, then its day and time kept together: no bar between them, which a narrow column would leave at a line end', () => {
    const e = engine();
    const a = e.B.companies[0];
    e.crm.watch.push(a.id);
    e.crm.tasks.push({ id: 't1', gid: a.id, title: '', type: 'email', date: '2026-10-30', time: '09:00', note: '', done: false });
    e.rebuild();
    e.can = (c) => c.startsWith('view.');
    const html = renderToStaticMarkup(
      <AppProvider engine={e}>
        <FollowList />
      </AppProvider>,
    );
    expect(html.replace(/\u00a0/g, ' ')).toContain('<span>อีเมล <span class="fw-nw">30 ต.ค. 2569 09:00</span></span>');
  });
});

describe('บริษัทที่ติดตาม: how far the job has gone, under its status (option B)', () => {
  it('a company with a job this year shows the step line and "done/steps"; one without shows no line', () => {
    const e = engine();
    const [a, b] = e.B.companies.slice(0, 2);
    e.crm.watch.push(a.id, b.id);
    e.sales.deals.j1 = newDeal({ id: 'j1', client: a.name, gid: a.id, year: '2569', service: ['CFO'] }, 'คุณ ก', '2026-10-01T03:00:00.000Z');
    e.sales.steps['j1/CONTACT'] = { d: '2026-10-02', n: '' };
    e.sales.steps['j1/QUOTATION'] = { d: '2026-10-06', n: '' };
    e.rebuild();
    e.can = (c) => c.startsWith('view.');
    const html = renderToStaticMarkup(
      <AppProvider engine={e}>
        <FollowList />
      </AppProvider>,
    );
    const rowOf = (name: string) => html.split('class="fw-r').find((p) => p.includes(`class="co-name">${esc(name)}<`))!;
    const rowA = rowOf(a.name), rowB = rowOf(b.name);
    expect(rowA).toContain('class="fw-st"');
    expect(rowA).toMatch(/class="pg"[^>]* role="img" aria-label="ทำแล้ว 2 จาก \d+ ขั้น: CONTACT ทำแล้ว \| QUOTATION ทำแล้ว \| FOLLOW ถัดไป/);
    expect(rowA).toMatch(/class="sl-trk-n" aria-hidden="true">2\/\d+</);
    expect(rowB).not.toContain('class="pg"');
  });
});

