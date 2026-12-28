/**
 * The TGO review queue as markup (components/TgoQueue.tsx), from the real engine: a plain row for each kind of company however
 * many thousand certificates wait, its companies open under it (from the start when few wait), one line each, with the
 * certificates under a line; every control names what it acts on, so no two are alike; a viewer reads it all and gets nothing
 * that changes it. What a press does is checked in the running app: markup has no clicks.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { CoLine, PickBar, TgoQueue } from './TgoQueue';
import { norm } from '../lib/core';
import { GccEngine } from '../lib/engine';
import { HELP_TOPICS } from '../lib/helpContent';
import { memoryStore } from '../lib/storage';
import { queueGroups, type Chosen } from '../lib/tgoQueueView';
import type { TgoRec } from '../lib/tgoSync';
import type { Dataset, RoundRaw } from '../lib/types';

const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));

let e: GccEngine;
beforeAll(() => {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  e = new GccEngine();
  e.base = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' } as Dataset;
  e.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) })).sort((a, b) => a.annT - b.annT);
  e.ref = '2026-10-26';
  e.store = memoryStore();
  e.rebuild();
  e.loading = false;
}, 30000);

const rec = (rid: string, org: string, o: Partial<TgoRec> = {}): TgoRec => ({
  st: 'p', gid: null, by: 'หมิว', at: '2026-10-26T03:00:00Z', note: '', cert: 'TGO CFO FY27-' + rid.slice(2), act: 'ผลิตอาหาร', org, branch: '', prov: 'กรุงเทพฯ', apBE: '', exBE: '',
  ap: '2026-10-20', ex: '2027-10-19', fy: 'FY27', id: rid, ...o,
});
const one = 'บริษัท ทดสอบ หนึ่ง จำกัด', two = 'บริษัท ทดสอบ สอง จำกัด';
const FEW = () => ({ '77771': rec('77771', one), '77772': rec('77772', one), '77773': rec('77773', two) });
/** `n` certificates, two to a company: the registry's own companies, new ones, and some without a number. */
const many = (n: number) => {
  const have = e.B.companies.filter((c) => norm(c.name).length > 5).slice(0, 200000);
  return Object.fromEntries(
    Array.from({ length: n }, (_, i) => {
      const co = i >> 1, rid = String(780000 + i);
      return [rid, co % 3 === 0 ? rec(rid, have[co * 7].name) : co % 3 === 1 ? rec(rid, `บริษัท ใหม่รายที่ ${co} จำกัด`) : rec(rid, `บริษัท ไม่มีเลขรายที่ ${co} จำกัด`, { cert: '-' })];
    }),
  );
};
const wrap = (el: React.ReactElement) => renderToStaticMarkup(<AppProvider engine={e}>{el}</AppProvider>);
const html = (tgo: Record<string, TgoRec>, canEdit = true) => {
  e.tgo = tgo;
  return wrap(<TgoQueue canEdit={canEdit} />);
};
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const plain = (s: string) => s.replace(/\u00a0/g, ' ');
/** Every button and field: what it says on screen, and its name. */
const controls = (h: string) =>
  [...h.matchAll(/<input([^>]*)>|<button([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({ says: text(m[3] ?? ''), name: /aria-label="([^"]*)"/.exec(m[1] ?? m[2])?.[1] ?? text(m[3] ?? '') }));
const names = (h: string) => controls(h).map((c) => c.name);
const heads = (h: string) => [...h.matchAll(/<h4[^>]*>([^<]*)</g)].map((m) => m[1]);
const coNames = (h: string) => [...h.matchAll(/class="co-name dense">([^<]*)</g)].map((m) => m[1]);

describe('the review queue with thousands waiting', () => {
  it('is three plain rows with their counts, and no list until one is opened', () => {
    const h = html(many(3000)), t = text(h);
    expect(heads(h)).toEqual(['มีบริษัทในทะเบียนแล้ว', 'บริษัทใหม่', 'ต้องดูก่อนรับ']);
    expect(coNames(h)).toEqual([]);
    expect(t).toContain('รอตรวจ 3,000 ใบ จาก 1,500 บริษัท');
    const of = (k: string) => queueGroups(e.tgoRows('p')).find((g) => g.kind === k)!;
    for (const [k, name] of [['have', 'มีบริษัทในทะเบียนแล้ว'], ['new', 'บริษัทใหม่'], ['look', 'ต้องดูก่อนรับ']])
      expect(t).toMatch(new RegExp(`${name} [^\\d]*${of(k).cos.length.toLocaleString('en-US')} บริษัท ${of(k).n.toLocaleString('en-US')} ใบ`));
  });
  it('the ones that need a look are not accepted all at once', () => {
    expect(names(html(many(3000)))).toEqual([
      'ค้นหาในรายการรอตรวจ',
      'ดูรายชื่อ มีบริษัทในทะเบียนแล้ว', 'รับทั้งหมด มีบริษัทในทะเบียนแล้ว',
      'ดูรายชื่อ บริษัทใหม่', 'รับทั้งหมด บริษัทใหม่',
      'ดูรายชื่อ ต้องดูก่อนรับ',
    ]);
  });
  it('a kind nobody waits in has no row', () => {
    const h = html(Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(781001 + i), rec(String(781001 + i), `บริษัท ใหม่รายที่ ${i} จำกัด`)])));
    expect(heads(h)).toEqual(['บริษัทใหม่']);
  });
});

describe('the review queue with a few waiting', () => {
  it('up to ten companies are listed from the start, each on one line, with nothing to search', () => {
    const h = html(FEW());
    expect(heads(h)).toEqual(['บริษัทใหม่']);
    expect(coNames(h).sort()).toEqual([two, one].sort());
    expect(names(h)).not.toContain('ค้นหาในรายการรอตรวจ');
    expect(names(h)).toContain('ซ่อนรายชื่อ บริษัทใหม่');
    expect(text(h)).toContain('เลือกทั้งหมด 2 บริษัท');
  });
  it('no two controls have one name, and a name holds the words on the control', () => {
    const all = controls(html({ ...FEW(), '77774': rec('77774', e.B.companies[0].name), '77775': rec('77775', 'บริษัท ทดสอบ สาม จำกัด', { cert: '' }) }));
    expect(new Set(all.map((c) => c.name)).size).toBe(all.length);
    all.forEach((c) => expect(c.name).toContain(c.says));
  });
  it('two lines of one name are told apart by where their certificates go', () => {
    const [x, y] = e.B.companies.slice(0, 2).map((c) => c.id), gcc = (id: number) => `GCC-${String(id).padStart(6, '0')}`;
    const h = html({ 1: rec('77771', one, { gid: x }), 2: rec('77772', one, { gid: y }), 3: rec('77773', one, { gid: 899999999 }), 4: rec('77774', one) });
    expect(names(h).filter((n) => n.startsWith('เลือก บริษัท'))).toEqual([`เลือก ${one} ${gcc(x)}`, `เลือก ${one} ${gcc(y)}`, `เลือก ${one}`, `เลือก ${one} ไม่พบบริษัทนี้ในทะเบียน`]);
    expect(new Set(names(h)).size).toBe(names(h).length);
  });
  it('the name of a group is a heading in a block, not inside a line of text', () => {
    expect(html(FEW())).not.toMatch(/<span[^>]*><h4/);
  });
  it('the keyboard can be given each row, which says its name', () => {
    const h = html(FEW());
    const rows = [...h.matchAll(/<div (?=[^>]*data-q="([^"]+)")(?=[^>]*role="group")(?=[^>]*tabindex="-1")[^>]*aria-label="([^"]+)"/g)].map((m) => [m[1][0], m[2]]);
    expect(rows.map((r) => r[0])).toEqual(['g', 'c', 'c']);
    expect(rows.map((r) => r[1]).sort()).toEqual(['บริษัทใหม่', two, one].sort());
  });
  it('an empty queue says so', () => {
    const h = html({});
    expect(text(h)).toContain('ไม่มีใบที่รอตรวจ');
    expect(controls(h)).toEqual([]);
  });
  it('a viewer reads the lists and gets nothing that changes them', () => {
    const h = html(FEW(), false);
    expect(coNames(h)).toHaveLength(2);
    expect(h).toContain('บัญชีของคุณดูรายการนี้ได้อย่างเดียว');
    expect(names(h).sort()).toEqual(['ซ่อนรายชื่อ บริษัทใหม่', `ใบของ ${one}`, `ใบของ ${two}`].sort());
    expect(h).not.toContain('เลือกทั้งหมด');
  });
});

describe('the help on the review queue', () => {
  it('says what can be typed to search, as the list does', () => {
    const { tips } = HELP_TOPICS.find((x) => x.id === 'tgo-queue')!, h = html(many(3000));
    for (const what of ['ชื่อบริษัท', 'เลขที่ใบ', 'จังหวัด', 'รหัส GCC']) {
      expect(/placeholder="([^"]*)"/.exec(h)![1]).toContain(what);
      expect(tips.find((t) => t.includes('ช่องค้นหา'))).toContain(what);
    }
  });
  it('calls its groups and buttons what the list calls them', () => {
    const { steps, tips } = HELP_TOPICS.find((x) => x.id === 'tgo-queue')!, help = [...steps, ...tips].join(' ');
    const h = html(many(3000)) + wrap(<PickBar name="" total={5} cos={1} rids={1} on="mixed" onAll={() => {}} onTake={() => {}} onTurn={() => {}} onClear={() => {}} />);
    for (const name of ['มีบริษัทในทะเบียนแล้ว', 'บริษัทใหม่', 'ต้องดูก่อนรับ', 'ดูรายชื่อ', 'รับทั้งหมด', 'รับที่เลือก', 'ไม่รับที่เลือก']) {
      expect(text(h), name).toContain(name);
      expect(help, name).toContain(`“${name}”`);
    }
    expect(help).not.toMatch(/ทั้งบริษัท|10 บริษัท กด/);
  });
});

describe('the first line of a list', () => {
  const bar = (n: number, on: boolean | 'mixed' = n > 0 && 'mixed') => wrap(<PickBar name="บริษัทใหม่" total={450} cos={n} rids={n * 3} on={on} onAll={() => {}} onTake={() => {}} onTurn={() => {}} onClear={() => {}} />);
  it('offers all of them, and what ticking is for', () => {
    expect(text(bar(0))).toContain('เลือกทั้งหมด 450 บริษัท');
    expect(names(bar(0))).toEqual(['เลือกทั้งหมด 450 บริษัท บริษัทใหม่']);
  });
  it('once some are ticked, says how many and what to do with them, one of the buttons filled', () => {
    expect(text(bar(3))).toContain('เลือก 3 บริษัท (9 ใบ)');
    expect(names(bar(3))).toEqual(['เลือกทั้งหมด 450 บริษัท บริษัทใหม่', 'รับที่เลือก บริษัทใหม่', 'ไม่รับที่เลือก บริษัทใหม่', 'ล้างที่เลือก บริษัทใหม่']);
    expect(bar(3).match(/class="btn pri/g)).toHaveLength(1);
    expect(bar(3)).toContain('aria-checked="mixed"');
  });
  it('with a search that shows none of the ticked, the tick for all is empty, and what is ticked is still counted', () => {
    expect(bar(3, false)).toContain('aria-checked="false"');
    expect(text(bar(3, false))).toContain('เลือก 3 บริษัท (9 ใบ)');
  });
});

describe('a company of a list, opened', () => {
  const line = (tgo: Record<string, TgoRec>, o: { canEdit?: boolean; to?: Chosen; open?: boolean } = {}) => {
    e.tgo = tgo;
    const co = queueGroups(e.tgoRows('p'))[0].cos[0];
    return wrap(<CoLine co={co} canEdit={o.canEdit ?? true} tick={false} open={o.open ?? true} to={o.to ?? new Map()} onTick={() => {}} onOpen={() => {}} onTo={() => {}} onDecide={() => {}} />);
  };
  const certs = (h: string) => [...h.matchAll(/data-q="r:[^"]*"[\s\S]*?<span class="tq-m">([^<]*)</g)].map((m) => plain(m[1]));
  const { '77771': a, '77772': b } = FEW();

  it('closed, it is one line: the company, where its certificates go, and how many', () => {
    const h = line({ 1: a, 2: b }, { open: false });
    expect(text(h)).toContain('2 ใบ');
    expect(names(h)).toEqual([`เลือก ${one}`, `ใบของ ${one}`]);
    expect(h).toContain('aria-expanded="false"');
  });
  it('each certificate has its number, what it is for and its dates, and its own two buttons', () => {
    const h = line({ 1: a, 2: b });
    expect(certs(h)).toEqual(['ผลิตอาหาร | อนุมัติ 20 ต.ค. 2569 | ถึง 19 ต.ค. 2570', 'ผลิตอาหาร | อนุมัติ 20 ต.ค. 2569 | ถึง 19 ต.ค. 2570']);
    expect(names(h).slice(2)).toEqual(['รับใบ TGO CFO FY27-771', 'ไม่รับใบ TGO CFO FY27-771', 'รับใบ TGO CFO FY27-772', 'ไม่รับใบ TGO CFO FY27-772']);
  });
  it('a date stays on one line with its label', () => {
    expect(line({ 1: a })).toContain('อนุมัติ 20 ต.ค. 2569'.replace(/ /g, '\u00a0'));
  });
  it('says what is missing, and that one has expired', () => {
    expect(certs(line({ 1: { ...a, act: '', ap: '' }, 2: { ...b, ap: '2024-10-20', ex: '2025-10-19' } }))).toEqual(['ไม่ระบุกิจกรรม | อนุมัติ ไม่ระบุ | ถึง 19 ต.ค. 2570', 'ผลิตอาหาร | อนุมัติ 20 ต.ค. 2567 | หมดอายุแล้ว 19 ต.ค. 2568']);
  });
  it('a certificate that writes the name its own way, or is of another province, says so', () => {
    expect(certs(line({ 1: a, 2: { ...b, org: one + ' (สำนักงานใหญ่)', prov: 'ระยอง' } }))).toEqual([
      'กรุงเทพมหานคร | ผลิตอาหาร | อนุมัติ 20 ต.ค. 2569 | ถึง 19 ต.ค. 2570',
      `${one} (สำนักงานใหญ่) | ระยอง | ผลิตอาหาร | อนุมัติ 20 ต.ค. 2569 | ถึง 19 ต.ค. 2570`,
    ]);
  });
  it('two without a number are told apart by their web ids', () => {
    expect(names(line({ 1: { ...a, cert: '-' }, 2: { ...b, cert: '' } })).filter((n) => n.startsWith('รับใบ'))).toEqual(['รับใบ ไม่มีเลขที่ใบรับรอง (รหัสเว็บ 77771)', 'รับใบ ไม่มีเลขที่ใบรับรอง (รหัสเว็บ 77772)']);
  });
  /** Two companies of the registry that have one name, and that name. */
  const twins = () => {
    const by = new Map<string, number[]>();
    e.B.companies.forEach((c) => by.set(norm(c.name), [...(by.get(norm(c.name)) ?? []), c.id]));
    const ids = [...by.entries()].find(([k, v]) => k.length >= 3 && v.length === 2)![1];
    return { ids, org: e.B.byId.get(ids[0])!.name };
  };
  it('a name several companies have: says so, gives the address on the certificate, and lets a person say which', () => {
    const { ids, org } = twins(), twin = { 1: { ...a, org, addr: '1 ถนนสีลม บางรัก' } };
    const h = line(twin);
    expect(text(h)).toContain('ชื่อตรงกับ 2 บริษัท');
    expect(text(h)).toContain('ที่อยู่ในใบ 1 ถนนสีลม บางรัก');
    expect(names(h)).toContain(`เลือกบริษัทให้ใบของ ${org}: เลือกบริษัท`);
    const chosen = line(twin, { to: new Map([['1', ids[1]]]) });
    expect(text(chosen)).toContain(`เข้า GCC-${String(ids[1]).padStart(6, '0')}`);
    expect(text(chosen)).not.toContain('ชื่อตรงกับ 2 บริษัท');
    expect(names(line(twin, { canEdit: false }))).toEqual([`ใบของ ${org} ชื่อตรงกับ 2 บริษัท`]);
    expect(text(line({ 1: { ...a, org } }))).toContain('ที่อยู่ในใบ ไม่ระบุ');
  });
  it('certificates of that name with different addresses are asked for apart: each address, then its certificates', () => {
    const { ids, org } = twins(), at = (r: TgoRec, addr: string) => ({ ...r, org, addr });
    const h = line({ 1: at(a, '1 ถนนสีลม'), 2: at(b, '9 นิคมมาบตาพุด') }, { to: new Map([['1', ids[1]]]) });
    const code = `GCC-${String(ids[1]).padStart(6, '0')}`;
    expect(names(h).filter((n) => n.startsWith('เลือกบริษัทให้'))).toEqual([expect.stringContaining(`เลือกบริษัทให้ใบของ ${org} ที่อยู่ 1 ถนนสีลม: ${code}`), `เลือกบริษัทให้ใบของ ${org} ที่อยู่ 9 นิคมมาบตาพุด: เลือกบริษัท`]);
    const order = ['ที่อยู่ในใบ 1 ถนนสีลม', 'TGO CFO FY27-771', 'ที่อยู่ในใบ 9 นิคมมาบตาพุด', 'TGO CFO FY27-772'].map((x) => text(h).indexOf(x));
    expect(order).toEqual([...order].sort((x, y) => x - y));
    expect(order[0]).toBeGreaterThan(0);
  });
  it('one that came in after the person said which is not taken for one of those: the choice is open again', () => {
    const { ids, org } = twins(), h = line({ 1: { ...a, org }, 2: { ...b, org } }, { to: new Map([['1', ids[1]]]) });
    expect(names(h)).toContain(`เลือกบริษัทให้ใบของ ${org}: เลือกบริษัท`);
    expect(text(h)).toContain('ชื่อตรงกับ 2 บริษัท');
  });
  it('a viewer sees the certificates without buttons', () => {
    const h = line({ 1: a }, { canEdit: false });
    expect(certs(h)).toHaveLength(1);
    expect(names(h)).toEqual([`ใบของ ${one}`]);
  });
});
