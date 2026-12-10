/**
 * ใบประกาศ made outside the system and attached (owner, Dec 10 2569: "ใบประกาศขอให้มีการทำด้านนอกแล้วแนบเข้าไปได้", then
 * "แนบไฟล์ PDF"): whose page is which, from the names on the pages where they can be read, else the list's order; and
 * the file as the run keeps it.
 */
import { describe, expect, it } from 'vitest';
import { GccEngine } from './engine';
import { addDays, todayISO } from './format';
import { matchCertPages, pageMap, squash } from './evCertFile';
import { toCertFile, toEvVal, type RunRec } from './evStore';

const row = (k: string, name: string, pre = '', en = '') => ({ k, cert: { pre, name, en, email: '' } });
const ROWS = [row('a', 'สมชาย ใจดี', 'นาย', 'Somchai Jaidee'), row('b', 'สมหญิง ใจงาม', 'นางสาว'), row('c', 'มาลี ศรีสุข', 'ดร.')];
const page = (name: string) => `CERTIFICATE\nมอบให้ไว้เพื่อแสดงว่า\n${name}\nได้ผ่านการอบรมหลักสูตร CFO พื้นฐาน`;

describe('whose page is which', () => {
  it('reads names the way PDFs break them: spaces inside words, sara am drawn as two marks', () => {
    expect(squash('นางสาว สม หญิง  ใจงาม')).toBe(squash('นางสาวสมหญิงใจงาม'));
    expect(squash('สําเร็จ')).toBe(squash('สำเร็จ'));
  });
  it('by the names on the pages, in any order: the name with or without its prefix, or the English name', () => {
    const m = matchCertPages(ROWS, [page('ดร.มาลี ศรีสุข'), page('Somchai Jaidee'), page('นางสาว สมหญิง ใจงาม')]);
    expect(m).toMatchObject({ how: 'name', ok: true, check: false, say: '', spare: [] });
    expect(m.rows.map((x) => [x.no, x.name, x.page, x.seen])).toEqual([[1, 'นายสมชาย ใจดี', 2, 'yes'], [2, 'นางสาวสมหญิง ใจงาม', 3, 'yes'], [3, 'ดร.มาลี ศรีสุข', 1, 'yes']]);
    expect(pageMap(m)).toEqual({ a: 2, b: 3, c: 1 });
  });
  it('a page that is nobody\'s (someone who did not pass, a cover) is left out and named', () => {
    const m = matchCertPages(ROWS, [page('สมชาย ใจดี'), page('สมหญิง ใจงาม'), page('ผู้อื่น ไม่ผ่าน'), page('มาลี ศรีสุข')]);
    expect(m).toMatchObject({ how: 'name', ok: true, check: false, spare: [3], say: 'หน้า 3 ไม่ตรงกับใครในรายชื่อ จะไม่ถูกใช้' });
  });
  it('a file whose words name nobody (a picture): the list\'s order, every page to check by eye', () => {
    const m = matchCertPages(ROWS, ['', '', '']);
    expect(m).toMatchObject({ how: 'order', ok: true, check: true, say: 'อ่านชื่อจากตัวอักษรในไฟล์นี้ไม่ได้ ตรวจจากภาพของแต่ละหน้าว่าตรงกับชื่อ' });
    expect(m.rows.map((x) => [x.page, x.seen])).toEqual([[1, 'look'], [2, 'look'], [3, 'look']]);
  });
  it('the list\'s order when a name is not on its page: that page is named, to check before attaching', () => {
    const m = matchCertPages(ROWS, [page('สมชาย ใจดี'), page('สมหญิง ใจงาม'), page('มาลี ศรีสุขสันต์ (พิมพ์ผิด)').replace('มาลี', 'มาลา')]);
    expect(m).toMatchObject({ how: 'order', ok: true, check: true, say: 'หน้า 3 ไม่พบชื่อของคนในลำดับนั้น ตรวจจากภาพก่อนแนบ' });
    expect(m.rows.map((x) => x.seen)).toEqual(['yes', 'yes', 'no']);
  });
  it('fewer certificates than people: those found are kept, the rest said', () => {
    const m = matchCertPages(ROWS, [page('มาลี ศรีสุข'), page('สมชาย ใจดี')]);
    expect(m).toMatchObject({ how: 'name', ok: true, check: true, say: 'ไม่พบใบของ 1 คนในไฟล์ แนบได้ แต่คนที่ไม่พบจะยังไม่มีใบประกาศ' });
    expect(pageMap(m)).toEqual({ a: 2, c: 1 });
  });
  it('as many pages as people can\'t be told apart, and the counts differ: not attached, says what to do', () => {
    const m = matchCertPages(ROWS, ['', '']);
    expect(m).toMatchObject({ ok: false, say: 'ไฟล์มี 2 หน้า แต่มีคนได้ใบประกาศ 3 คน ทำใหม่ให้ 1 คน 1 หน้า เรียงตามไฟล์รายชื่อ แล้วเลือกไฟล์อีกครั้ง' });
    // two names on one page is no match by name either
    expect(matchCertPages(ROWS.slice(0, 2), [page('สมชาย ใจดี สมหญิง ใจงาม')]).ok).toBe(false);
  });
});

describe('the attached file as the run keeps it', () => {
  it('needs its pages, and every page it names in the file', () => {
    const ok = { id: 'f1', name: 'ใบประกาศ.pdf', size: 1000, pages: 2, map: { a: 2, wb0811111111: 1 }, how: 'name', at: 'x', by: 'y' };
    expect(toCertFile(ok)).toEqual(ok);
    expect(toCertFile({ ...ok, map: { a: 3 } })).toBeNull(); // no page 3
    expect(toCertFile({ ...ok, pages: 0 })).toBeNull();
    expect(toCertFile({ ...ok, id: '../x' })).toBeNull();
    expect(toCertFile({ ...ok, how: 'other' })?.how).toBe('order');
  });
  it('attached in a browser on no team: kept there, opens from there, taken off again', async () => {
    const e = new GccEngine();
    const r = e.addRun({ course: 'cfo-basic', start: addDays(todayISO(), -3), days: 1, time: '09:00–16:00', mode: 'onsite', venue: 'ห้อง ก', seats: 40, normal: 4000, early: 0, earlyDays: 0, hours: 6 })!;
    const cf = await e.attachCertFile(r.id, Object.assign(new Blob(['%PDF-1.4 x']), { name: 'a.pdf' }), { pages: 1, map: { a: 1 }, how: 'order' });
    expect(cf).toMatchObject({ id: '', name: 'a.pdf', pages: 1, map: { a: 1 } });
    expect((toEvVal(r.id, e.ev[r.id]) as RunRec).cf).toEqual(cf);
    expect(await (await e.certFileBlob(r.id)).text()).toBe('%PDF-1.4 x');
    await expect(e.attachCertFile(r.id, Object.assign(new Blob(['x']), { name: 'b.pdf' }), { pages: 1, map: { a: 2 }, how: 'order' })).rejects.toThrow('จับคู่หน้ากับรายชื่อไม่ครบ');
    expect(e.removeCertFile(r.id)).toBe(true);
    expect((e.ev[r.id] as RunRec).cf).toBeUndefined();
  });
  it('who may attach and open: แก้ไขคอร์สอบรม, and on a team แนบเอกสาร / เปิดเอกสารแนบ as every file the script keeps', () => {
    const e = new GccEngine();
    expect(e.certFileWhy()).toEqual({ up: null, open: null });
    e.can = (k) => k === 'ev.view';
    expect(e.certFileWhy().up).toBe('แนบได้เมื่อมีสิทธิ์ แก้ไขคอร์สอบรม');
  });
});
