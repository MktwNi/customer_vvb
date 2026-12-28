/**
 * The TGO review queue as markup (tabs/Update.tsx TgoQueue), from the real engine: every row's buttons name their
 * certificate (no two alike), a company with several has a pair for all of them too, ten companies are on a page, the queue
 * announces what an action did (role=status), a row's dates do not break between the day and the month, and rejecting a whole
 * company asks first (the confirmation is not shown until asked). A viewer reads the queue and gets no buttons.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { TgoQueue } from './Update';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import type { TgoRec } from '../lib/tgoSync';
import type { Dataset, RoundRaw } from '../lib/types';

const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));

function engine() {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const e = new GccEngine();
  e.base = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' } as Dataset;
  e.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) })).sort((a, b) => a.annT - b.annT);
  e.ref = '2026-10-26';
  e.store = memoryStore();
  e.rebuild();
  e.loading = false;
  const rec = (rid: string, cert: string, org: string): TgoRec => ({
    st: 'p', gid: null, by: 'หมิว', at: '2026-10-26T03:00:00Z', note: '', cert, act: 'ผลิตอาหาร', org, branch: '', prov: 'กรุงเทพฯ', apBE: '', exBE: '',
    ap: '2026-10-20', ex: '2027-10-19', fy: 'FY27', id: rid,
  });
  e.tgo = {
    '77001': rec('77001', 'TGO CFO FY27-771', 'บริษัท ทดสอบ หนึ่ง จำกัด'),
    '77002': rec('77002', 'TGO CFO FY27-772', 'บริษัท ทดสอบ หนึ่ง จำกัด'),
    '77003': rec('77003', 'TGO CFO FY27-773', 'บริษัท ทดสอบ สอง จำกัด'),
  };
  return e;
}
const html = (canEdit: boolean, over: (e: GccEngine) => void = () => {}) => {
  const e = engine();
  over(e);
  return renderToStaticMarkup(<AppProvider engine={e}><TgoQueue canEdit={canEdit} /></AppProvider>);
};

describe('the TGO review queue on the Update page', () => {
  it('each row names its certificate on both buttons, so no two buttons of the queue are alike', () => {
    const h = html(true);
    const labels = [...h.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
    const rowLabels = labels.filter((l) => /^(รับใบ|ไม่รับใบ) /.test(l));
    const want = ['รับใบ TGO CFO FY27-771', 'ไม่รับใบ TGO CFO FY27-771', 'รับใบ TGO CFO FY27-772', 'ไม่รับใบ TGO CFO FY27-772', 'รับใบ TGO CFO FY27-773', 'ไม่รับใบ TGO CFO FY27-773'];
    expect([...rowLabels].sort()).toEqual([...want].sort()); // the order of the companies is not the point here
    expect(new Set(rowLabels).size).toBe(rowLabels.length);
  });
  it('a company with several certificates has a pair of buttons for all of them; one with a single certificate only that one\'s', () => {
    const h = html(true);
    const labels = [...h.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
    expect(labels.filter((l) => /^(รับ|ไม่รับ)ทั้งบริษัท /.test(l))).toEqual(['รับทั้งบริษัท บริษัท ทดสอบ หนึ่ง จำกัด', 'ไม่รับทั้งบริษัท บริษัท ทดสอบ หนึ่ง จำกัด']);
    expect((h.match(/<button/g) || []).length).toBe(3 * 2 + 2);
    // and one of them stands out: the company's, or its only certificate's
    expect([...h.matchAll(/<button[^>]*?class="btn[^"]*"[^>]*>([^<]*)</g)].map((m) => m[1]).sort()).toEqual(['รับ', 'รับทั้งบริษัท']);
  });
  it('ten companies are on a page, and the page says which of how many', () => {
    const h = html(true, (e) => {
      const one = e.tgo['77003'];
      e.tgo = Object.fromEntries(Array.from({ length: 23 }, (_, i) => [String(78001 + i), { ...one, id: String(78001 + i), cert: `TGO CFO FY27-${801 + i}`, org: `บริษัท รายที่ ${String(i + 1).padStart(2, '0')} จำกัด` }]));
    });
    const t = h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect((h.match(/class="co-name dense"/g) || []).length).toBe(10);
    expect(t).toContain('รอตรวจ 23 ใบ จาก 23 บริษัท');
    expect(t).toContain('บริษัทที่ 1–10 จาก 23');
    expect(t).toContain('บริษัท รายที่ 10 จำกัด');
    expect(t).not.toContain('บริษัท รายที่ 11 จำกัด');
  });
  it('an empty queue says so, and does not send anyone to a pull that is gone', () => {
    const h = html(true, (e) => (e.tgo = {}));
    expect(h).toContain('ไม่มีใบที่รอตรวจ');
    expect(h).not.toContain('ดึง');
  });
  it('two of one company without a number say so, and are told apart by their web ids', () => {
    const h = html(true, (e) => {
      e.tgo['77001'].cert = '-';
      e.tgo['77002'].cert = '';
    });
    expect(h).toContain('>ไม่มีเลขที่ใบรับรอง (รหัสเว็บ 77001)<');
    expect(h).toContain('aria-label="รับใบ ไม่มีเลขที่ใบรับรอง (รหัสเว็บ 77001)"');
    expect(h).toContain('aria-label="ไม่รับใบ ไม่มีเลขที่ใบรับรอง (รหัสเว็บ 77002)"');
  });
  it('the queue announces what an action did, and every button keeps a 24 px target', () => {
    const h = html(true);
    expect(h).toMatch(/<div role="status" aria-live="polite"/);
    const cls = [...h.matchAll(/<button[^>]*?class="([^"]*)"/g)].map((m) => m[1]);
    expect(cls).toHaveLength(8);
    cls.forEach((c) => expect(c).toMatch(/\b(btn|tgo-act)\b/));
  });
  it('a row date stays on one line with its label: no break before the day, the month or the year', () => {
    const h = html(true);
    expect(h).toContain('อนุมัติ 20 ต.ค. 2569'.replace(/ /g, '\u00a0'));
    expect(h).toContain('ถึง 19 ต.ค. 2570'.replace(/ /g, '\u00a0'));
  });
  it('rejecting a whole company is not done until the second, confirming step: nothing is asked for before the click', () => {
    const h = html(true);
    expect(h).not.toContain('ยืนยันไม่รับ');
    expect(h).not.toContain('ใบที่ไม่รับแล้วจะไม่กลับมาในรายการรอตรวจ');
    expect(h).toContain('ไม่รับทั้งบริษัท');
  });
  it('the keyboard goes to the next certificate or company itself, not to its button: each can take it, and says its name', () => {
    const h = html(true);
    const named = (cls: string) => [...h.matchAll(new RegExp(`<div (?=[^>]*class="${cls}")(?=[^>]*role="group")(?=[^>]*tabindex="-1")[^>]*aria-label="([^"]+)"`, 'g'))].map((m) => m[1]);
    expect(named('tq-co')).toEqual(['บริษัท ทดสอบ สอง จำกัด', 'บริษัท ทดสอบ หนึ่ง จำกัด']);
    expect(named('tq-ct').sort()).toEqual(['TGO CFO FY27-771', 'TGO CFO FY27-772', 'TGO CFO FY27-773']);
  });
  it('a company says whether its certificates go to one the registry has, or make a new one; where only some do, how many', () => {
    const says = (over: (e: GccEngine) => void) => [...html(true, over).matchAll(/<span class="t-meta">([^<]*บริษัท(?:เดิม|ใหม่)[^<]*)</g)].map((m) => m[1]);
    const co = (e: GccEngine) => e.B.companies[0].id;
    expect(says(() => {})).toEqual(['บริษัทใหม่', 'บริษัทใหม่ · 2 ใบ']);
    expect(says((e) => ['77001', '77002'].forEach((k) => (e.tgo[k].gid = co(e))))).toEqual(['บริษัทใหม่', 'ผูกกับบริษัทเดิม · 2 ใบ']);
    expect(says((e) => (e.tgo['77002'].gid = co(e)))).toEqual(['บริษัทใหม่', 'ผูกกับบริษัทเดิม 1 จาก 2 ใบ']);
  });
  it('a viewer reads the queue and gets no buttons', () => {
    const h = html(false);
    expect(h).toContain('บริษัท ทดสอบ หนึ่ง จำกัด');
    expect(h).not.toMatch(/<button/);
  });
});
