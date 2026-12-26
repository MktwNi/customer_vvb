/** Jobs run one at a time, in the order they came (lib/inTurn.ts). */
import { describe, expect, it } from 'vitest';
import { inTurn } from './inTurn';

describe('jobs in turn', () => {
  it('a job waits for the one before it, so the last one asked for ends last', async () => {
    const turn = inTurn(), log: string[] = [];
    const job = (name: string, ms: number) => async () => {
      log.push(name + ' starts');
      await new Promise((r) => setTimeout(r, ms));
      log.push(name + ' ends');
      return name;
    };
    expect(await Promise.all([turn(job('slow', 20)), turn(job('fast', 0))])).toEqual(['slow', 'fast']);
    expect(log).toEqual(['slow starts', 'slow ends', 'fast starts', 'fast ends']);
  });
  it('one that fails tells whoever asked for it, and the next still runs', async () => {
    const turn = inTurn();
    const bad = turn(() => Promise.reject(new Error('no'))), next = turn(async () => 'next');
    await expect(bad).rejects.toThrow('no');
    expect(await next).toBe('next');
  });
});
