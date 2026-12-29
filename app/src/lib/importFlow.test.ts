/**
 * The steps of the window "นำเข้างานจากไฟล์" (lib/importFlow.ts), above all when something goes wrong: a file that cannot
 * be read, a second pick while the first is read, a change while it saves, an undo that could not take all of it back.
 */
import { describe, expect, it } from 'vitest';
import type { ImportResult } from './engine';
import { flow, runner, start, undoneWords, type ImpAct, type ImpFlow } from './importFlow';
import { openTrackerFile, type TrackerFile } from './trackerFile';

const file = (name: string, yearHint = '') => ({ name, kind: 'table', needsYear: true, yearHint, head: [], rows: [] }) as TrackerFile;
const R: ImportResult = { deals: 3, skipped: 0, gone: 0, linked: 0, ambiguous: 0, inexact: 0, plans: 2, filled: 1, years: ['2569'], batch: 'b1' };
const after = (...acts: ImpAct[]) => acts.reduce(flow, start('2569'));
/** What it is at, and the file that could be imported there. */
const at = (s: ImpFlow) => [s.step.at, s.step.at === 'see' ? s.step.file.name : ''];
/** The window's state as a runner leaves it. */
function window0(...acts: ImpAct[]) {
  const w = { s: after(...acts), act: (a: ImpAct) => void (w.s = flow(w.s, a)) };
  return w;
}
const later = <T,>() => {
  let done!: (x: T) => void;
  return { p: new Promise<T>((r) => (done = r)), done };
};

describe('the steps', () => {
  it('a file that was read is seen with the year its name says, else the window\'s; what was decided for another is forgotten', () => {
    const s = after({ do: 'opened', file: file('A.csv', '2568') }, { do: 'set', undated: 'got', fill: false }, { do: 'opened', file: file('B.csv') });
    expect([at(s), s.year, s.undated, s.fill]).toEqual([['see', 'B.csv'], '2569', undefined, true]);
    expect(after({ do: 'opened', file: file('A.csv', '2568') }).year).toBe('2568');
  });
  it('one that cannot be read goes back to picking, by its name: the file before it can no longer be imported', () => {
    const s = after({ do: 'opened', file: file('A.csv') }, { do: 'busy', say: 'กำลังอ่านไฟล์…' }, { do: 'unread', name: 'B.csv', err: 'ไม่พบคอลัมน์ชื่อลูกค้าในไฟล์นี้' });
    expect([at(s), s.err, s.busy]).toEqual([['pick', ''], 'B.csv | ไม่พบคอลัมน์ชื่อลูกค้าในไฟล์นี้', '']);
  });
  it('also after an undo, where the result would otherwise stay as if nothing was wrong', () => {
    const s = after({ do: 'did', r: R, look: [] }, { do: 'undid', r: { deals: 3, filled: 1, kept: 0 } }, { do: 'unread', name: 'B.csv', err: 'เปิดไม่ได้' });
    expect([at(s), s.err]).toEqual([['pick', ''], 'B.csv | เปิดไม่ได้']);
  });
  it('anything else that fails leaves the step as it is, with why; the next try takes that off', () => {
    const s = after({ do: 'opened', file: file('A.csv') }, { do: 'busy', say: 'กำลังนำเข้า…' }, { do: 'failed', err: 'นำเข้าไม่สำเร็จ' });
    expect([at(s), s.err, s.busy]).toEqual([['see', 'A.csv'], 'นำเข้าไม่สำเร็จ', '']);
    expect(flow(s, { do: 'busy', say: 'กำลังนำเข้า…' }).err).toBe('');
    expect(at(flow(after({ do: 'did', r: R, look: [] }), { do: 'failed', err: 'ยกเลิกไม่สำเร็จ' }))).toEqual(['done', '']);
  });
  it('while it works nothing it was given changes', () => {
    const s = after({ do: 'opened', file: file('A.csv') }, { do: 'busy', say: 'กำลังนำเข้า…' });
    expect(flow(s, { do: 'set', year: '2570', undated: 'got', fill: false })).toEqual(s);
    expect(flow(after({ do: 'opened', file: file('A.csv') }), { do: 'set', year: '2570' }).year).toBe('2570');
  });
});

describe('one thing at a time (runner)', () => {
  it('a file picked while another is read is not opened, so the slow one cannot take its place', async () => {
    const w = window0(), run = runner(w.act), slow = later<TrackerFile>();
    let second = 0;
    const a = run('กำลังอ่านไฟล์…', async () => ({ do: 'opened', file: await slow.p }), (err) => ({ do: 'failed', err }));
    expect(w.s.busy).toBe('กำลังอ่านไฟล์…');
    await run('กำลังอ่านไฟล์…', async () => (second++, { do: 'opened', file: file('fast.csv') }), (err) => ({ do: 'failed', err }));
    slow.done(file('slow.csv'));
    await a;
    expect([second, at(w.s), w.s.busy]).toEqual([0, ['see', 'slow.csv'], '']);
    // and then the next one is
    await run('กำลังอ่านไฟล์…', async () => ({ do: 'opened', file: file('fast.csv') }), (err) => ({ do: 'failed', err }));
    expect(at(w.s)).toEqual(['see', 'fast.csv']);
  });
  it('a real file it cannot read, over one it could: named, nothing left to import, and another can be picked', async () => {
    const w = window0({ do: 'opened', file: file('A.csv') }), run = runner(w.act);
    const open = (f: File) => run('กำลังอ่านไฟล์…', async () => ({ do: 'opened', file: await openTrackerFile(f) }), (err) => ({ do: 'unread', name: f.name, err }));
    await open(new File(['a,b\r\n1,2'], 'B.csv'));
    expect(at(w.s)).toEqual(['pick', '']);
    expect(w.s.err).toMatch(/^B\.csv \| ไม่พบคอลัมน์ชื่อลูกค้า/);
    await open(new File(['ลูกค้า,ผล\r\nบริษัท ตัวอย่างหนึ่ง จำกัด,YES'], 'C.csv'));
    expect([at(w.s), w.s.err]).toEqual([['see', 'C.csv'], '']);
  });
  it('what fails in words of the machine is said in Thai; what the app says itself, as it says it', async () => {
    const w = window0({ do: 'opened', file: file('A.csv') }), run = runner(w.act);
    const fail = (x: unknown) => run('กำลังนำเข้า…', () => Promise.reject(x), (err) => ({ do: 'failed', err }), 'นำเข้าไม่สำเร็จ ลองอีกครั้ง');
    await fail(new TypeError("Cannot read properties of undefined (reading 'x')"));
    expect([at(w.s), w.s.err]).toEqual([['see', 'A.csv'], 'นำเข้าไม่สำเร็จ ลองอีกครั้ง']);
    await fail(new Error('บัญชีของคุณนำเข้าข้อมูลไม่ได้'));
    expect(w.s.err).toBe('บัญชีของคุณนำเข้าข้อมูลไม่ได้');
  });
});

describe('what an undo says it did', () => {
  it.each([
    [{ deals: 3, filled: 0, kept: 0 }, true, 'ยกเลิกการนำเข้าแล้ว | ลบ 3 งาน'],
    [{ deals: 3, filled: 1200, kept: 0 }, true, 'ยกเลิกการนำเข้าแล้ว | ลบ 3 งาน | เอางวดที่เติมออก 1,200 งาน'],
    [{ deals: 0, filled: 2, kept: 1 }, false, 'ยกเลิกการนำเข้าแล้ว | เอางวดที่เติมออก 2 งาน | อีก 1 งานยังมีงวดที่เติมไว้ เพราะมีการเปลี่ยนแปลงหลังนำเข้า'],
    [{ deals: 0, filled: 0, kept: 2 }, false, 'ไม่ได้เอางวดออก | 2 งานยังมีงวดที่เติมไว้ เพราะมีการเปลี่ยนแปลงหลังนำเข้า'],
    [{ deals: 0, filled: 0, kept: 0 }, true, 'ไม่มีอะไรให้ยกเลิก งานจากการนำเข้านี้ถูกลบไปก่อนแล้ว'],
  ])('%o', (r, ok, text) => expect(undoneWords(r)).toEqual({ ok, text }));
});
