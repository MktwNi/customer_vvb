import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGasSim, type GasSim } from '../../../team-sync/sim.mjs';
import { GccEngine } from './engine';
import { mergeRounds } from './rounds';
import { memoryStore } from './storage';
import type { Dataset, RoundRaw } from './types';

vi.setConfig({ testTimeout: 30000 });
const DATA = join(__dirname, '..', '..', '..', 'project', 'data');
const json = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));

describe('รอบ อบก. kept by the team, between two browsers', () => {
  let sim: GasSim;
  let A: GccEngine, B: GccEngine;
  const FILE = json('rounds.json') as RoundRaw[];
  beforeAll(async () => {
    const base = json('gcc.json') as Dataset;
    sim = createGasSim({ teamKey: 'test-key-123' });
    const mk = () => {
      const e = new GccEngine();
      e.base = structuredClone(base);
      e.roundsFile = FILE;
      e.R = mergeRounds(FILE, {});
      e.ref = '2026-12-08';
      e.rebuild();
      e.loading = false;
      e.transport = async (_u, body) => sim.post(body);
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
  const due = (E: GccEngine, no: string) => E.B.companies.filter((c) => c.rnd === no).length;

  it('a round changed on one browser reaches the other, and the companies move with it', async () => {
    const r3 = FILE.find((x) => x.no === '3/2570')!;
    const before = due(B, '3/2570');
    expect(before).toBeGreaterThan(0);
    // its documents now due before today: the companies of 3/2570 move to the next round still open
    expect(A.saveRound('3/2570', { ...r3, doc: '2026-12-01', m1: '2026-12-02' })).toBe('');
    expect(due(A, '3/2570')).toBe(0);
    await A.teamSync();
    await B.teamSync();
    expect(B.R.find((x) => x.no === '3/2570')!.doc).toBe('2026-12-01');
    expect(B.roundFromFile('3/2570')).toBe(false);
    expect(due(B, '3/2570')).toBe(0);
    // taken away on B, then the record deleted again: the file's round comes back on A only after it is added again
    expect(B.saveRound('3/2570', null)).toBe('');
    await B.teamSync();
    await A.teamSync();
    expect(A.R.some((x) => x.no === '3/2570')).toBe(false);
    expect(A.saveRound(null, r3)).toBe('');
    await A.teamSync();
    await B.teamSync();
    expect(due(B, '3/2570')).toBe(before);
  });

  it('a new round is added at its place in the table', async () => {
    const r = { no: '3/2571', m1: '2028-02-09', ann: '2028-02-23', doc: '2028-01-24', fee: '2028-01-26', dl: '2028-03-16' };
    expect(A.saveRound(null, r)).toBe('');
    await A.teamSync();
    await B.teamSync();
    expect(B.R.map((x) => x.no).slice(-2)).toEqual(['2/2571', '3/2571']);
  });
});
