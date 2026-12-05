/**
 * เบอร์โทรและอีเมลของทะเบียน off the public files (lib/privateData.ts, option ก): packed from the files as they are into
 * the team's records, and laid back so that a registry without them reads as it did, for whoever has the team's.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { build } from './core';
import { GccEngine } from './engine';
import { memoryStore } from './storage';
import { CE_EMAIL, CE_PHONE, CO_EMAIL, CO_PHONE, FA_PHONE, FA_X6, PART_MAX, factoryRow, mergePriv, packPriv, publicContacts, toPrivRec, type PrivRec } from './privateData';
import { SHEET_VALUE_MAX } from './teamSync';
import type { Dataset, RoundRaw } from './types';
import { withFakeCerts, withFakeFactories, withFakeRows } from './contacts.fixture';

const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
let pub: Dataset, base: Dataset, pubDetails: Record<string, Record<string, unknown[][]>>, details: Record<string, Record<string, unknown[][]>>;
beforeAll(() => {
  const g = json('gcc.json'), c = json('gcc-certs.json');
  pub = { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' };
  pubDetails = {};
  readdirSync(join(DATA, 'gcc-detail')).forEach((f) => Object.assign(pubDetails, json(join('gcc-detail', f))));
  // the files as they were before the move: the same rows with made-up phone numbers and addresses (contacts.fixture.ts)
  base = { ...pub, rows: withFakeRows(pub.rows as unknown[][]) as Dataset['rows'], certs: withFakeCerts(pub.certs as unknown[][]) };
  details = withFakeFactories(pubDetails);
});

describe('the public files', () => {
  it('have no phone numbers or email addresses left: they are the team\'s now', () => {
    expect(publicContacts(pub)).toBe(0);
    const fac = Object.values(pubDetails).reduce((n, d) => n + (d.f || []).filter((x) => x[FA_PHONE] || x[FA_X6]).length, 0);
    expect(fac).toBe(0);
  });
});
/** The public files as they will be: no phone numbers or email addresses. */
function stripped(b: Dataset): Dataset {
  return {
    ...b,
    rows: b.rows.map((r) => { const x = r.slice(); x[CO_PHONE] = ''; x[CO_EMAIL] = ''; return x; }),
    certs: (b.certs as unknown[][]).map((r) => { const x = r.slice(); x[CE_PHONE] = ''; x[CE_EMAIL] = ''; return x; }),
  };
}
const asRecs = (parts: Omit<PrivRec, 'at' | 'by'>[]) => Object.fromEntries(parts.map((p) => [String(p.n), toPrivRec(JSON.parse(JSON.stringify({ ...p, at: 'x', by: 'y' })))!]));

describe('packed for the team', () => {
  it('every phone number and address of the files, in parts the team sheet holds, and read back whole', () => {
    expect(publicContacts(base)).toBeGreaterThan(2000);
    const parts = packPriv(base, details, '2026-12-04T05:00:00.000Z');
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(JSON.stringify({ ...p, at: '2026-12-04T05:00:00.000Z', by: 'ผู้ดูแลระบบ' }).length).toBeLessThan(Math.min(PART_MAX + 300, SHEET_VALUE_MAX));
    const P = mergePriv(asRecs(parts))!;
    expect(P.parts).toBe(parts.length);
    expect(P.co.size).toBe(base.rows.filter((r) => r[CO_PHONE] || r[CO_EMAIL]).length);
    expect(P.ce.size).toBe((base.certs as unknown[][]).filter((r) => r[CE_PHONE] || r[CE_EMAIL]).length);
    const fac = Object.values(details).reduce((n, d) => n + (d.f || []).filter((x) => x[FA_PHONE] || x[FA_X6]).length, 0);
    expect([...P.fa.values()].reduce((n, m) => n + m.size, 0)).toBe(fac);
  });
  it('the latest import wins; a part that does not read is none', () => {
    const a = packPriv(base, details, '2026-12-01T00:00:00.000Z'), b = packPriv(base, {}, '2026-12-04T00:00:00.000Z');
    const recs = { ...asRecs(a), ...Object.fromEntries(Object.entries(asRecs(b)).map(([k, v]) => ['9' + k, v])) };
    expect(mergePriv(recs)!.set).toBe('2026-12-04T00:00:00.000Z');
    expect(mergePriv(recs)!.fa.size).toBe(0);
    expect(toPrivRec({ v: 1, n: 3, of: 2, set: 'x' })).toBeNull();
    expect(toPrivRec({ v: 2, n: 0, of: 1, set: 'x' })).toBeNull();
    expect(mergePriv({})).toBeNull();
  });
});

describe('laid back on files without them', () => {
  it('the companies and certificates read as from the full files: the same phones, addresses and duplicate groups', () => {
    const P = mergePriv(asRecs(packPriv(base, details, 's1')));
    const full = build(base, {}), back = build(stripped(base), {}, { priv: P }), none = build(stripped(base), {});
    const sig = (B: typeof full) => B.companies.filter((c) => c.phone || c.email).map((c) => `${c.id}|${c.phone}|${c.email}`).join('\n');
    expect(sig(back)).toBe(sig(full));
    expect(sig(none)).toBe('');
    expect(back.groups.filter((g) => g.why === 'phone').length).toBe(full.groups.filter((g) => g.why === 'phone').length);
    const csig = (B: typeof full) => B.certs.filter((c) => c.phone || c.email).map((c) => `${c.cid}|${c.phone}|${c.email}`).join('\n');
    expect(csig(back)).toBe(csig(full));
  });
  it('a certificate or a factory that is no longer the one it was taken from gets nothing', () => {
    const P = mergePriv(asRecs(packPriv(base, details, 's1')))!;
    const [i, e] = [...P.ce.entries()][0];
    const moved = stripped(base);
    (moved.certs as unknown[][])[i][1] = 'TGO CFO FY99-999';
    expect(build(moved, {}, { priv: P }).certs[i].phone).toBe('');
    expect(build(stripped(base), {}, { priv: P }).certs[i].phone).toBe(e[1]);
    const [id, m] = [...P.fa.entries()][0];
    const [j, [reg, ph]] = [...m.entries()][0];
    const row = (details[String(id)].f[j] as unknown[]).slice();
    row[FA_PHONE] = '';
    expect(factoryRow(P, id, j, row)[FA_PHONE]).toBe(ph || '');
    row[1] = reg + '0';
    expect(factoryRow(P, id, j, row)[FA_PHONE]).toBe('');
  });
});

describe('from one browser to another', () => {
  let sim: GasSim;
  let A: GccEngine, B: GccEngine;
  beforeAll(async () => {
    const R = (json('rounds.json') as RoundRaw[]).map((x) => ({ ...x, annT: Date.parse(x.ann), docT: Date.parse(x.doc) }));
    sim = createGasSim({ teamKey: 'test-key-123' });
    const mk = (b: Dataset) => {
      const e = new GccEngine();
      e.base = structuredClone(b);
      e.R = R;
      e.ref = '2026-12-04';
      e.rebuild();
      e.loading = false;
      e.transport = async (_u, body) => sim.post(body);
      e.fileTransport = async (_u, body) => sim.post(body);
      e.store = memoryStore();
      e.loadDetails = async () => details;
      return e;
    };
    A = mk(base); // still on the full files
    B = mk(stripped(base)); // on the files without them
    expect(await A.teamConnect('https://script.google.com/macros/s/s/exec', 'test-key-123')).toBe(true);
    expect(await B.teamConnect('https://script.google.com/macros/s/s/exec', 'test-key-123')).toBe(true);
  });
  afterAll(() => {
    A.dispose();
    B.dispose();
  });
  it('moved by an admin on one, the other has the phone numbers back; moved again, the parts left over go', async () => {
    const phoneOf = (E: GccEngine) => E.B.companies.filter((c) => c.phone).length;
    expect(phoneOf(B)).toBe(0);
    expect(B.privState()).toMatchObject({ pub: 0, team: null });
    const r = await A.importPriv();
    expect(r.ok!.parts).toBeGreaterThan(1);
    await A.teamSync();
    await B.teamSync();
    expect(phoneOf(B)).toBe(phoneOf(A));
    expect(B.privState().team).toMatchObject({ parts: r.ok!.parts, of: r.ok!.parts });
    expect(await B.importPriv()).toMatchObject({ err: expect.stringContaining('ไม่มีเบอร์โทร') });
    // a smaller import later (fewer parts): the extra parts are deleted on both
    const keep = A.base;
    A.base = { ...keep, rows: keep.rows.slice(0, 2000), certs: [] };
    A.loadDetails = async () => ({});
    expect((await A.importPriv()).ok!.parts).toBe(1);
    await A.teamSync();
    await B.teamSync();
    expect(Object.keys(B.pdata)).toEqual(['0']);
    A.base = keep;
  });
});
