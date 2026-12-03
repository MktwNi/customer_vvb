/**
 * งานที่ปรึกษา's projects in the team (cproj/<id>, lib/consult.ts): written and deleted with cs.edit, pulled only by
 * accounts with cs.view (a deletion with no author for the others, team-sync/Code.gs redact_), and carried from one
 * browser to another by the engine like every shared record.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { memoryStore } from './storage';
import { makeProject, toProjRec } from './consult';
import type { Dataset, RoundRaw } from './types';

const call = (s: GasSim, tok: string, action: string, extra: Record<string, unknown> = {}) => s.post({ action, cv: 5, tok, ...extra });
const login = (s: GasSim, u: string, pw: string) => s.post({ action: 'login', cv: 5, u, pk: s.pk(u, pw), rm: true });
function member(s: GasSim, admin: string, u: string, role: string) {
  expect(call(s, admin, 'user_save', { create: true, u, name: u, role, pk: s.pk(u, 'temp-' + u) })).toMatchObject({ ok: true });
  const t = login(s, u, 'temp-' + u);
  const r = call(s, String(t.tok), 'passwd', { old: s.pk(u, 'temp-' + u), pk: s.pk(u, 'own-' + u) });
  expect(r).toMatchObject({ ok: true });
  return String(r.tok);
}
const proj = (id: string) =>
  makeProject({ id, name: 'บริษัท ก · CFO', client: 'บริษัท ก จำกัด', gid: null, deal: '', owner: 'หมิว', tpl: 'cfo', start: '2026-12-07', budget: 95000, at: '2026-12-03T05:00:00.000Z', by: 'หัวหน้า' });

describe('a project record', () => {
  it('a new one has the template plan from its start day, the consultant on ที่ปรึกษา B tasks, and reads back as it was', () => {
    const p = proj('p1');
    expect(p.phases.flatMap((ph) => ph.tasks)).toHaveLength(25);
    expect(p.phases.flatMap((ph) => ph.tasks).map((t) => t.start).sort()[0]).toBe('2026-12-07');
    expect(p.phases.flatMap((ph) => ph.tasks).some((t) => t.owner === 'หมิว')).toBe(true);
    expect(p.phases.flatMap((ph) => ph.tasks).some((t) => t.owner === 'cb')).toBe(false);
    expect(p.status).toBe('open');
    expect(toProjRec(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(JSON.stringify(p).length).toBeLessThan(44000);
  });
  it('one that does not read is no project', () => {
    expect(toProjRec(null)).toBeNull();
    expect(toProjRec({ ...proj('p1'), tpl: 'x' })).toBeNull();
    expect(toProjRec({ ...proj('p1'), start: '7/12/2026' })).toBeNull();
    expect(toProjRec({ ...proj('p1'), phases: [{ tasks: [{ start: 'x', end: 'y' }] }] })).toBeNull();
    expect(toProjRec({ ...proj('p1'), status: 'nope', budget: -5 })).toMatchObject({ status: 'open', budget: 0 });
  });
});

describe('who may see and change projects in the team script', () => {
  it('an admin writes; sales and viewer accounts get it as a deletion and may not write or delete', () => {
    const s = createGasSim({ kdfIter: 1000 });
    const admin = s.bootstrapAdmin({ u: 'lead', name: 'หัวหน้า', pw: 'lead-password-1' });
    const sales = member(s, admin, 'somchai', 'sales');
    const viewer = member(s, admin, 'pla', 'viewer');
    expect(call(s, admin, 'push', { ops: [{ k: 'cproj/p1', v: proj('p1') }] })).toMatchObject({ ok: true, denied: [] });
    const mine = (call(s, admin, 'pull', { since: 0 }).rows as { k: string; v: unknown; del?: boolean }[]).find((r) => r.k === 'cproj/p1');
    expect(mine?.del).toBeFalsy();
    expect((mine?.v as { name: string }).name).toBe('บริษัท ก · CFO');
    for (const tok of [sales, viewer]) {
      const got = (call(s, tok, 'pull', { since: 0 }).rows as { k: string; v: unknown; del?: boolean; by?: string }[]).find((r) => r.k === 'cproj/p1');
      expect(got?.del).toBe(true);
      expect(JSON.stringify(got)).not.toContain('บริษัท ก');
      // sales: refused by name; viewer: no write capability at all
      const w = call(s, tok, 'push', { ops: [{ k: 'cproj/p2', v: proj('p2') }, { k: 'cproj/p1', del: true }] });
      if (tok === sales) expect(w.denied).toEqual(['cproj/p2', 'cproj/p1']);
      else expect(w).toMatchObject({ ok: false });
    }
    // nothing changed for the admin
    const all = (call(s, admin, 'pull', { since: 0 }).rows as { k: string; del?: boolean }[]).filter((r) => r.k.startsWith('cproj/'));
    expect(all.map((r) => [r.k, !!r.del])).toEqual([['cproj/p1', false]]);
  });
  it('a grant of cs.view lets an account read them; cs.edit lets it write', () => {
    const s = createGasSim({ kdfIter: 1000 });
    const admin = s.bootstrapAdmin({ u: 'lead', name: 'หัวหน้า', pw: 'lead-password-1' });
    const tok = member(s, admin, 'nong', 'viewer');
    call(s, admin, 'push', { ops: [{ k: 'cproj/p1', v: proj('p1') }] });
    expect(call(s, admin, 'grant_save', { u: 'nong', c: [{ k: 'cs.view' }] })).toMatchObject({ ok: true });
    const got = (call(s, tok, 'pull', { since: 0 }).rows as { k: string; del?: boolean }[]).find((r) => r.k === 'cproj/p1');
    expect(got?.del).toBeFalsy();
    expect(call(s, tok, 'push', { ops: [{ k: 'cproj/p2', v: proj('p2') }] })).toMatchObject({ ok: false });
    expect(call(s, admin, 'grant_save', { u: 'nong', c: [{ k: 'cs.view' }, { k: 'cs.edit' }] })).toMatchObject({ ok: true });
    expect(call(s, tok, 'push', { ops: [{ k: 'cproj/p2', v: proj('p2') }] })).toMatchObject({ ok: true, denied: [] });
  });
});

describe('from one browser to another', () => {
  const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
  const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
  let sim: GasSim;
  let A: GccEngine, B: GccEngine;
  beforeAll(async () => {
    const g = json('gcc.json'), c = json('gcc-certs.json');
    const base: Dataset = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' };
    const R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
    sim = createGasSim({ teamKey: 'test-key-123' });
    const mk = () => {
      const e = new GccEngine();
      e.base = structuredClone(base);
      e.R = R;
      e.ref = '2026-12-03';
      e.rebuild();
      e.loading = false;
      e.transport = async (_u, body) => sim.post(body);
      e.fileTransport = async (_u, body) => sim.post(body);
      e.store = memoryStore();
      return e;
    };
    A = mk();
    B = mk();
    expect(await A.teamConnect('https://script.google.com/macros/s/s/exec', 'test-key-123')).toBe(true);
    expect(await B.teamConnect('https://script.google.com/macros/s/s/exec', 'test-key-123')).toBe(true);
  });
  afterAll(() => {
    A.dispose();
    B.dispose();
  });
  it('a project added on one browser comes to the other with its plan; deleting it removes it there too', async () => {
    const p = A.addProject({ name: 'บริษัท ข · CFO', client: 'บริษัท ข จำกัด', gid: null, deal: '', owner: 'ฝน', tpl: 'cfo', start: '2026-12-14', budget: 120000 });
    expect(p).not.toBeNull();
    await A.teamSync();
    await B.teamSync();
    expect(B.projects().map((x) => [x.name, x.budget, x.phases.flatMap((ph) => ph.tasks).length])).toEqual([['บริษัท ข · CFO', 120000, 25]]);
    A.deleteProject(p!.id);
    await A.teamSync();
    await B.teamSync();
    expect(B.projects()).toEqual([]);
  });
  it('a client is needed', () => {
    expect(A.addProject({ name: '', client: '  ', gid: null, deal: '', owner: '', tpl: 'cfo', start: '2026-12-14', budget: 0 })).toBeNull();
  });
});
