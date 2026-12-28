/**
 * Certificates for the tests of the review queue, and the two ways they get there: the daily TGO file (lib/tgoFile.ts), and
 * records as the app's own web pull left them (it was taken out on 28 Dec 2569, but a team's queue still holds what it
 * brought: no company chosen, no note, whether or not the registry has the company). Not a test file.
 */
import type { GccEngine } from './engine';
import { ridOf, type TgoItem, type TgoRec } from './tgoSync';

/** A certificate as TGO's list gives it. */
export const listItem = (o: Partial<TgoItem>): TgoItem => ({
  id: '', cert: '', act: 'การผลิต', org: '', branch: '', prov: 'ชลบุรี', addr: '', changwat: '', zip: '', ind: '', size: '',
  apBE: '01/02/2569', exBE: '31/01/2570', ap: '2026-02-01', ex: '2027-01-31', s1: null, s2: null, s3: null, fy: 'FY27', ...o,
});

/** Puts them in the queue as the web pull did (`at`: when), whoever's browser `e` is: each is written as a new record. */
export function queuePulled(e: GccEngine, items: TgoItem[], at = new Date().toISOString()) {
  const by = e.me();
  const write = e as unknown as { setTgo(rid: string, rec: TgoRec, opt: { nx: boolean }): void };
  e.batchOps(() => items.forEach((it) => write.setTgo(ridOf(it), { ...it, st: 'p', gid: null, by, at, note: '' }, { nx: true })));
  e.persist('tgoRecs', e.tgo);
  e.rebuild();
}

/** Saves a daily TGO file with these certificates and no contacts. */
export const saveDaily = (e: GccEngine, items: TgoItem[], pulled = '2026-10-26') => e.applyTgoFile({ pulled, rows: items.map((it, i) => ({ rowNo: i + 2, ct: null, it })) });
