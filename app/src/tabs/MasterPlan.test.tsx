/**
 * Master Plan, the plans of every service on one page (owner, Dec 2569: "มีหลายบริการมากเลย ทั้งที่ปรึกษา ทวนสอบ
 * งานอบรม หรืออื่นๆ เพราะงั้น Master plan อ่ะครับจะดึงแผนทั้งหมดมาใส่ คุณลองออกแบบให้เข้าใจง่ายดูง่ายหน่อย"): a tile
 * and a time line lane for each service, what to do now from all of them, made-up work marked and not mixed with the
 * team's own, and nothing typed here.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { MasterPlan, MP_MORE, MP_NOTE } from './MasterPlan';
import { VVB_URL } from '../components/Systems';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { CAP_IDS, type CapSet } from '../lib/caps';
import { makeProject } from '../lib/consult';
import { addDays, todayISO } from '../lib/format';
import { PLAN_SOURCES, type PlanSource } from '../lib/masterPlan';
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
const render = (e: GccEngine, sources?: PlanSource[]) => renderToStaticMarkup(<AppProvider engine={e}><MasterPlan sources={sources} /></AppProvider>);
const withProject = () => {
  const e = engine(all());
  const start = addDays(todayISO(), -60);
  e.cproj = { p1: makeProject({ id: 'p1', name: 'โครงการทดสอบ', client: 'บริษัททดสอบ', gid: null, deal: '', owner: 'cb', tpl: 'cfo', start, budget: 0, at: start, by: 'u1' }) };
  // how far a task is, is what someone puts (0% until then, owner, 29 Dec 2569): 1.1 is done, 1.2 late
  e.cprog = { 'p1/1.1': { pr: 1, at: start, by: 'u1' }, 'p1/1.2': { pr: 0, set: true, at: start, by: 'u1' } };
  return e;
};

describe('Master Plan, every service on one page', () => {
  it('a tile and a lane for each service, in its colour; what to do now in three columns; plans typed at their service', () => {
    const html = render(engine(all()));
    for (const n of ['งานที่ปรึกษา', 'งานทวนสอบ', 'งานอบรม']) expect(html.match(new RegExp(`mpv-(svc-n|grp-n)[^]*?${n}`, 'g'))?.length).toBeGreaterThan(0);
    expect(html.match(/class="mpv-svc[ "]/g)).toHaveLength(4); // ทุกบริการ and the three
    expect(html.match(/class="mpv-lane"/g)).toHaveLength(3);
    expect(html).toContain('--svc:#0F766E');
    expect(html).toContain('--svc:#B45309');
    expect(html).toContain('--svc:#B4235A');
    for (const h of ['เลยกำหนด', 'สัปดาห์นี้', 'สัปดาห์หน้า']) expect(html).toContain(`<h3><span>${h}</span>`);
    expect(html).toContain(MP_NOTE);
    expect(html).toContain(MP_MORE);
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('<input type="text"');
  });
  it('no service with plans of its own yet: no made-up work (owner, Dec 8 2569), each service says why it is empty', () => {
    const html = render(engine(all()));
    for (const s of ['ยังไม่มีโครงการที่ปรึกษา', 'ยังไม่มีรุ่นอบรม', 'ระบบงาน VVB GCC ยังไม่ส่งแผนเข้ามา']) expect(html, s).toContain(s);
    for (const s of ['ข้อมูลตัวอย่าง', 'แสดงงานตัวอย่าง', 'เคสตัวอย่าง P', 'CFO พื้นฐาน รุ่น 5', 'บริษัท ตัวอย่าง']) expect(html, s).not.toContain(s);
  });
  it('the team\'s own project: its late work under เลยกำหนด, its row in the lane', () => {
    const html = render(withProject());
    expect(html).toContain('งานที่ปรึกษา | โครงการทดสอบ | ช่วงที่');
    expect(html).toContain('เลยกำหนด');
    expect(html).toContain('>โครงการทดสอบ</button>');
    expect(html).not.toContain('ข้อมูลตัวอย่าง');
    expect(html).not.toContain('เคสตัวอย่าง P');
    expect(html).not.toContain('บริษัท ตัวอย่าง G');
    expect(html).toContain('ระบบงาน VVB GCC ยังไม่ส่งแผนเข้ามา');
  });
  it('a job with none of its days in these months says where it stands, beside its name still how many are late', () => {
    const at = (days: number) => {
      const e = withProject(), start = addDays(todayISO(), days);
      e.cproj = { p1: makeProject({ id: 'p1', name: 'โครงการทดสอบ', client: 'บริษัททดสอบ', gid: null, deal: '', owner: 'cb', tpl: 'cfo', start, budget: 0, at: start, by: 'u1' }) };
      e.cprog = {};
      return /<small class="(csx-g-out[^"]*)">([^<]*)</.exec(render(e))?.slice(1).join(': ');
    };
    expect(at(-700)).toMatch(/^csx-g-out late: เลยวันเสร็จตามแผน \d+ วัน$/);
    expect(at(400)).toBe('csx-g-out r: เริ่มในอีก 400 วัน');
    expect(at(-60)).toBeUndefined();
  });
  it('the verification work opens in the VVB system, in a new tab', () => {
    const html = render(engine(all()));
    expect(html).toContain(`href="${VVB_URL}" target="_blank" rel="noopener noreferrer"`);
    expect(html).toContain('เปิดระบบงาน VVB GCC');
  });
  it('an account without ดูงานที่ปรึกษา: no consulting work, told why, the other services still there', () => {
    const html = render(engine(all(['cs.view', 'cs.edit'])));
    expect(html).toContain('บัญชีนี้ยังไม่มีสิทธิ์ ดูงานที่ปรึกษา');
    expect(html).not.toContain('บริษัท ตัวอย่าง G');
    expect(html).toContain(`href="${VVB_URL}"`);
    expect(html).toContain('ยังไม่มีรุ่นอบรม');
  });
  it('a new service: one more source, and it is on the page with its tile and lane', () => {
    const extra: PlanSource = (_e, today) => ({
      key: 'esg', name: 'งานรายงาน ESG', color: '#2563EB', source: 'real', unit: 'รายงาน',
      jobs: [{ id: 'x', name: 'รายงานทดสอบ', status: 'going', stages: [{ name: 'เก็บข้อมูล', items: [{ id: '1', name: 'ขอข้อมูลลูกค้า', start: addDays(today, -9), end: addDays(today, -1), pr: 0, owner: 'ทีม ESG' }] }] }],
    });
    const html = render(engine(all()), [...PLAN_SOURCES, extra]);
    expect(html.match(/class="mpv-lane"/g)).toHaveLength(4);
    expect(html).toContain('--svc:#2563EB');
    expect(html).toContain('รายงานที่กำลังทำ');
    expect(html).toContain('งานรายงาน ESG | รายงานทดสอบ | ช่วงที่ 1');
    expect(html).toContain('<option value="ทีม ESG">');
  });
  it('the CFO form that had moved in is gone from this site', () => {
    expect(existsSync(join(__dirname, '..', '..', 'public', 'master-plan'))).toBe(false);
  });
});
