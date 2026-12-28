/** Jobs run one at a time, in the order they came (lib/inTurn.ts). */
import { describe, expect, it } from 'vitest';
import { cardJobs, inTurn } from './inTurn';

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

describe('the jobs of a card', () => {
  /** A card that writes down what it is told. */
  const card = () => {
    const log: string[] = [];
    return { log, run: cardJobs({ busy: (l) => log.push(l ? 'busy ' + l : 'free'), start: () => log.push('cleared'), failed: (m) => log.push('failed ' + m) }) };
  };
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  it('says at once that it is busy, clears the last job\'s message when the turn comes, and ends free', async () => {
    const { log, run } = card();
    const done = run('reading', async () => void log.push('read'));
    expect(log).toEqual(['busy reading']);
    await done;
    expect(log.slice(1)).toEqual(['cleared', 'busy reading', 'read', 'free']);
  });
  it('two files picked one after the other are read one after the other: the last one is what the card shows', async () => {
    const { run } = card();
    let shown = '';
    const open = (name: string, ms: number) => run('reading', async () => {
      shown = '';
      await wait(ms);
      shown = name;
    });
    await Promise.all([open('first, slow', 20), open('second, fast', 0)]);
    expect(shown).toBe('second, fast');
  });
  it('a job that throws is told with its words, and leaves the card free for the next one', async () => {
    const { log, run } = card();
    await run('saving', () => Promise.reject(new Error('disk full')), 'not saved: ');
    expect(log.slice(-2)).toEqual(['failed not saved: disk full', 'free']);
    await run('reading', () => Promise.reject('odd'));
    expect(log.slice(-2)).toEqual(['failed odd', 'free']);
  });
});
