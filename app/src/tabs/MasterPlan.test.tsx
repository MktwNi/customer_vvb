/**
 * Master Plan as the work of every system on one page (owner, Dec 2569, pick "ดูรวม 2 ระบบ"): it shows the consulting
 * work (what is late and due, every project on one time line) and the way to the VVB system for the verification
 * work, and types nothing itself: the CFO form that had moved in is gone.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { MasterPlan, MP_CS, MP_NOTE, MP_VV_NOTE } from './MasterPlan';
import { VVB_URL } from '../components/Systems';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { CAP_IDS, type CapSet } from '../lib/caps';
import { makeProject } from '../lib/consult';
import { addDays, todayISO } from '../lib/format';
import type { Session } from '../lib/teamSync';
import type { Dataset, RoundRaw } from '../lib/types';

const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
const all = (drop: string[] = []) => Object.fromEntries(CAP_IDS.filter((k) => !drop.includes(k)).map((k) => [k, 'all'])) as CapSet;

function engine(caps: CapSet) {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  const e = new GccEngine();
  e.base = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' } as Dataset;
  e.R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
  e.store = memoryStore();
  e.rebuild();
  e.loading = false;
  e.teamCfg = { url: 'https://script.google.com/macros/s/x/exec', key: '', seq: 0, mode: 'accounts', u: 'u1' };
  e.session = { url: 'https://script.google.com/macros/s/x/exec', u: 'u1', name: 'ทดสอบ', role: 'sales', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'sales', caps } as Session;
  return e;
}
const render = (e: GccEngine) => renderToStaticMarkup(<AppProvider engine={e}><MasterPlan /></AppProvider>);

describe('Master Plan, every system on one page', () => {
  it('a team project under way: its late work listed under its system, its row on the time line', () => {
    const e = engine(all());
    const start = addDays(todayISO(), -60);
    const p = makeProject({ id: 'p1', name: 'โครงการทดสอบ', client: 'บริษัททดสอบ', gid: null, deal: '', owner: 'cb', tpl: 'cfo', start, budget: 0, at: start, by: 'u1' });
    e.cproj = { p1: p };
    e.cprog = { 'p1/1.1': { pr: 1, at: start, by: 'u1' } };
    const html = render(e);
    expect(html).toContain(`${MP_CS} · โครงการทดสอบ · ช่วงที่`);
    expect(html).toContain('เลยกำหนด');
    expect(html).toContain('csx-g-grp');
    expect(html).not.toContain('ข้อมูลตัวอย่าง');
  });
  it('the verification work: the way to the VVB system, and the plans are typed where the work is', () => {
    const html = render(engine(all()));
    expect(html).toContain(`href="${VVB_URL}"`);
    expect(html).toContain(MP_VV_NOTE);
    expect(html).toContain(MP_NOTE);
    expect(html).not.toContain('<iframe');
  });
  it('the team with no project yet: the samples, and it says so', () => {
    expect(render(engine(all()))).toContain('ข้อมูลตัวอย่าง');
  });
  it('an account without ดูงานที่ปรึกษา: no consulting work, told why, the VVB way still there', () => {
    const html = render(engine(all(['cs.view', 'cs.edit'])));
    expect(html).toContain('บัญชีนี้ยังไม่มีสิทธิ์ ดูงานที่ปรึกษา');
    expect(html).not.toContain('ข้อมูลตัวอย่าง');
    expect(html).toContain(`href="${VVB_URL}"`);
  });
  it('the CFO form that had moved in is gone from this site', () => {
    expect(existsSync(join(__dirname, '..', '..', 'public', 'master-plan'))).toBe(false);
  });
});
