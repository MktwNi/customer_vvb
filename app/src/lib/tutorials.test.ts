/**
 * วิดีโอสอน (owner, Dec 2569: "เอาไปไว้ในระบบเลย เพื่อใช้ในการเรียนรู้"): the list in คู่มือการใช้งาน matches the clips in
 * public/tutorials, in the order they are meant to be watched, and the real site lists only what it has.
 */
import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TUTORIALS, TUT_GROUPS, siteTutorials, tutMinutes, tutPoster, tutTime, tutVideo } from './tutorials';

const dir = new URL('../../public/tutorials/', import.meta.url);
const file = (n: number, ext: string) => new URL(`${String(n).padStart(2, '0')}.${ext}`, dir);

/** Length of an MP4 in seconds, from its movie header (mvhd). */
function mp4Seconds(buf: Buffer): number {
  const at = buf.indexOf('mvhd');
  if (at < 0) throw new Error('no mvhd');
  const v = buf[at + 4];
  return v === 1 ? Number(buf.readBigUInt64BE(at + 28)) / buf.readUInt32BE(at + 24) : buf.readUInt32BE(at + 20) / buf.readUInt32BE(at + 16);
}

describe('the clips', () => {
  it('are numbered 1 to 16 in order, each under a group of the list, in the groups\' order', () => {
    expect(TUTORIALS.map((t) => t.n)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    const order = TUT_GROUPS.map((g) => g.id);
    const seen = TUTORIALS.map((t) => order.indexOf(t.sys));
    expect(seen.every((g) => g >= 0)).toBe(true);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
    for (const g of TUT_GROUPS) expect(TUTORIALS.some((t) => t.sys === g.id)).toBe(true);
    for (const t of TUTORIALS) {
      expect(t.title.trim()).not.toBe('');
      expect(t.covers.trim()).not.toBe('');
    }
  });

  it('each has its video and poster, small enough to load fast, and its length as listed', () => {
    let total = 0;
    for (const t of TUTORIALS) {
      const mp4 = readFileSync(file(t.n, 'mp4'));
      total += mp4.length;
      expect(mp4.length).toBeLessThan(8 * 1024 * 1024);
      // (moov first: the player starts before the whole file is in)
      expect(mp4.indexOf('moov')).toBeLessThan(mp4.indexOf('mdat'));
      expect(Math.abs(mp4Seconds(mp4) - t.sec)).toBeLessThanOrEqual(1);
      expect(statSync(file(t.n, 'jpg')).size).toBeLessThan(80 * 1024);
    }
    expect(total).toBeLessThan(70 * 1024 * 1024);
  });

  it('the real site lists the Sales Tracker\'s and the admin\'s; UAT all of them', () => {
    expect(siteTutorials(false).map((t) => t.n)).toEqual([2, 3, 4, 5, 6, 7, 8, 16]);
    expect(siteTutorials(true)).toEqual(TUTORIALS);
  });

  it('says lengths as m:ss and a total in minutes; files under tutorials/', () => {
    expect(tutTime(87)).toBe('1:27');
    expect(tutTime(100)).toBe('1:40');
    expect(tutTime(62)).toBe('1:02');
    expect(tutMinutes(TUTORIALS)).toBe(24);
    expect(tutTime(TUTORIALS[0].sec)).toBe('1:50');
    expect(tutMinutes([])).toBe(1);
    expect(tutVideo(3)).toMatch(/tutorials\/03\.mp4$/);
    expect(tutPoster(16)).toMatch(/tutorials\/16\.jpg$/);
  });
});
