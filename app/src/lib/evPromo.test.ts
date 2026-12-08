/**
 * แผนโปรโมต of a team's run (owner, Dec 2569: "แก้ไขยังไงหรอครับ" about the board of pieces, which was a sample only):
 * each piece its own record under the run (evrun/<run>/a.<id>), its day kept as days from the run so it moves with the
 * run's date; the board moves it from Brief to โพสต์แล้ว, the time line draws the same pieces.
 */
import { describe, expect, it } from 'vitest';
import { GccEngine } from './engine';
import { addDays, daysBetween, todayISO } from './format';
import { assetKey, assetsOf, evKind, toEvVal, type AssetRec } from './evStore';
import { ASSET_STAGES, assetPromo, assetState, nextStage, starterAssets, tDay } from './event';
import type { CapId } from './caps';

const TODAY = todayISO();
function team(start = addDays(TODAY, 40), early = 3600) {
  const e = new GccEngine();
  const r = e.addRun({ course: 'cfo-basic', start, days: 2, time: '09:00–16:00', mode: 'onsite', venue: 'ห้องอบรม A', seats: 40, normal: 4000, early, earlyDays: 21, hours: 12 })!;
  return { e, r };
}
const piece = { title: 'Infographic เปิดรับสมัคร', kind: 'Infographic', ch: 'Facebook / IG', d: -45, stage: 'brief' as const };

describe('a piece as it is kept', () => {
  it('its key is a kind of its own under the run', () => {
    expect(assetKey('run1', 'x1')).toBe('run1/a.x1');
    expect(evKind('run1/a.x1')).toEqual({ kind: 'asset', run: 'run1', sub: 'x1' });
    expect(evKind('run1/a.')).toBeNull();
    expect(evKind('run1/a.x/y')).toBeNull();
  });
  it('reads back with its title, day, channel and stage; a file only when https, a note only when there is one', () => {
    const v = toEvVal('run1/a.x1', { ...piece, id: 'x1', url: 'https://www.canva.com/design/a', note: '  4:5  ', at: 't', by: 'ก' }) as AssetRec;
    expect(v).toEqual({ ...piece, id: 'x1', url: 'https://www.canva.com/design/a', note: '4:5', at: 't', by: 'ก' });
    const plain = toEvVal('run1/a.x1', { ...piece, id: 'x1', url: 'http://example.com/a', note: ' ' }) as AssetRec;
    expect(plain.url).toBeUndefined();
    expect(plain.note).toBeUndefined();
  });
  it('does not read without a title, a day or its own id; a day over a year away is held at a year; an unknown stage is a brief', () => {
    expect(toEvVal('run1/a.x1', { ...piece, id: 'x1', title: '  ' })).toBeNull();
    expect(toEvVal('run1/a.x1', { ...piece, id: 'x1', d: '-45' })).toBeNull();
    expect(toEvVal('run1/a.x1', { ...piece, id: 'x2' })).toBeNull();
    expect((toEvVal('run1/a.x1', { ...piece, id: 'x1', d: -900 }) as AssetRec).d).toBe(-365);
    expect((toEvVal('run1/a.x1', { ...piece, id: 'x1', stage: 'live' }) as AssetRec).stage).toBe('brief');
  });
});

describe('the stages and the time line', () => {
  it('Brief to โพสต์แล้ว, one after another; nothing after โพสต์แล้ว', () => {
    expect(ASSET_STAGES.map(([, l]) => l)).toEqual(['Brief', 'กำลังออกแบบ', 'รออนุมัติ', 'ตั้งเวลาแล้ว', 'โพสต์แล้ว']);
    expect(ASSET_STAGES.map(([k]) => nextStage(k))).toEqual(['design', 'review', 'sched', 'posted', null]);
  });
  it('on the time line: posted is done, a brief not started, the rest under way', () => {
    expect(ASSET_STAGES.map(([k]) => assetState(k))).toEqual(['todo', 'doing', 'doing', 'doing', 'done']);
  });
  it('a lane a channel in the usual order, others after; points by day', () => {
    const items = assetPromo([
      { title: 'อื่น', ch: 'TikTok', d: -3, stage: 'brief' },
      { title: 'อีเมล', ch: 'อีเมล', d: -10, stage: 'posted' },
      { title: 'FB 2', ch: 'Facebook / IG', d: -7, stage: 'design' },
      { title: 'FB 1', ch: 'Facebook / IG', d: -45, stage: 'posted' },
    ]);
    expect(items.map((p) => [p.lane, p.from, p.to, p.label, p.state])).toEqual([
      ['Facebook / IG', -45, -45, 'FB 1', 'done'],
      ['Facebook / IG', -7, -7, 'FB 2', 'doing'],
      ['อีเมล', -10, -10, 'อีเมล', 'done'],
      ['TikTok', -3, -3, 'อื่น', 'todo'],
    ]);
  });
  it('days as the team says them', () => {
    expect([-21, 0, 2].map(tDay)).toEqual(['T-21', 'วันอบรม', 'T+2']);
  });
});

describe('ชุดมาตรฐาน', () => {
  it('the usual pieces, all briefs; the early-bird one on the last day of the early price', () => {
    const r = { start: '2027-03-01', price: { early: 3600, earlyEnd: '2027-02-08' } };
    const xs = starterAssets(r);
    expect(xs.every((x) => x.stage === 'brief' && x.title && x.ch)).toBe(true);
    expect(xs.find((x) => x.title.includes('Early bird'))?.d).toBe(daysBetween(r.start, r.price.earlyEnd));
    expect(xs.map((x) => x.d)).toEqual([...xs.map((x) => x.d)].sort((a, b) => a - b));
  });
  it('no early-bird piece for a run without an early price', () => {
    const xs = starterAssets({ start: '2027-03-01', price: { early: 0, earlyEnd: '' } });
    expect(xs.some((x) => x.title.includes('Early bird'))).toBe(false);
    expect(xs).toHaveLength(7);
  });
});

describe('the engine keeps them', () => {
  it('adds, changes, moves on and deletes a piece of a run', () => {
    const { e, r } = team();
    const a = e.saveAsset(r.id, piece)!;
    expect(a).toMatchObject({ ...piece, id: expect.any(String) });
    expect(assetsOf(e.ev, r.id)).toEqual([a]);
    const moved = e.saveAsset(r.id, { ...a, stage: 'design', url: 'https://drive.google.com/x' })!;
    expect(moved.id).toBe(a.id);
    expect(assetsOf(e.ev, r.id).map((x) => [x.stage, x.url])).toEqual([['design', 'https://drive.google.com/x']]);
    e.deleteAsset(r.id, a.id);
    expect(assetsOf(e.ev, r.id)).toEqual([]);
  });
  it('the usual set at once, by day; none for a piece without a title or a run that is not there', () => {
    const { e, r } = team();
    const made = e.saveAssets(r.id, starterAssets(r));
    expect(made.length).toBe(8);
    const ds = assetsOf(e.ev, r.id).map((x) => x.d);
    expect(ds).toEqual([...ds].sort((a, b) => a - b));
    expect(e.saveAsset(r.id, { ...piece, title: '' })).toBeNull();
    expect(e.saveAsset('nope', piece)).toBeNull();
  });
  it('only with แก้ไขคอร์สอบรม', () => {
    const { e, r } = team();
    const a = e.saveAsset(r.id, piece)!;
    e.can = (k: CapId) => k === 'ev.view';
    expect(e.saveAsset(r.id, { ...piece, title: 'อีกชิ้น' })).toBeNull();
    expect(e.saveAssets(r.id, [piece])).toEqual([]);
    e.deleteAsset(r.id, a.id);
    expect(assetsOf(e.ev, r.id)).toHaveLength(1);
  });
  it('go with their run when it is deleted; another run keeps its own', () => {
    const { e, r } = team();
    const r2 = e.addRun({ course: 'cfo-basic', start: addDays(TODAY, 90), days: 1, time: '09:00–16:00', mode: 'online', venue: 'Zoom', seats: 100, normal: 3000, early: 0, earlyDays: 0, hours: 6 })!;
    e.saveAsset(r.id, piece);
    e.saveAsset(r2.id, piece);
    e.deleteRun(r.id);
    expect(Object.keys(e.ev).filter((k) => k.includes('/a.'))).toEqual([assetKey(r2.id, assetsOf(e.ev, r2.id)[0].id)]);
  });
});
