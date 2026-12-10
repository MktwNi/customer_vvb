/**
 * ใบประกาศ the attendees download themselves (lib/evCertGive.ts): who can be found by what, what the team script is
 * given, and when an open link no longer hands out what the attendance says.
 */
import { describe, expect, it } from 'vitest';
import { contactsOf, giveDiff, givePlan, giveStale } from './evCertGive';
import { toEvVal, type CertFile, type CertGive } from './evStore';
import type { AttendRow, CertDoc } from './evCert';
import type { Seat } from './evCheckin';

const run = { id: 'run1', ck: 'test-secret-0123456789abcdef' };
const row = (k: string, email = '', walk = false) => ({ k, walk, cert: { pre: '', name: k, en: '', email } }) as AttendRow;
const seat = (id: string, phone = '', email = '') => ({ id, name: id, en: '', role: '', table: null, phone, email, o: {} }) as unknown as Seat;
const doc = (k: string, no: string, name = 'นาย' + k) => ({ k, name, en: '', course: 'CFO', batch: 'รุ่นที่ 1', when: 'w', where: 'ณ ห้อง', hours: 'รวม 6 ชั่วโมง', issued: 'i', no, signers: [] }) as CertDoc;
const SIGN = [{ name: 'นายธนกร', title: 'กรรมการ' }];

describe('what a certificate is found by', () => {
  it('the registration\'s phone and e-mail, the e-mail confirmed at the door, a walk-in\'s phone; those that read only, once each', () => {
    const ppl = [seat('p1', '0811111111', 'a@example.com'), seat('p2', '', '')];
    expect(contactsOf(row('p1', 'new@example.com'), ppl)).toEqual(['0811111111', 'a@example.com', 'new@example.com']);
    expect(contactsOf(row('p1', 'a@example.com'), ppl)).toEqual(['0811111111', 'a@example.com']);
    expect(contactsOf(row('p2'), ppl)).toEqual([]);
    expect(contactsOf(row('p2', 'not-an-email'), ppl)).toEqual([]);
    expect(contactsOf(row('w0822222222', 'w@example.com', true), ppl)).toEqual(['0822222222', 'w@example.com']);
  });
});

describe('the plan: the records the script is given, and who can\'t get theirs this way', () => {
  const ppl = [seat('p1', '0811111111'), seat('p2', '', 'b@example.com'), seat('p3')];
  const rows = [row('p1'), row('p2', 'b@example.com'), row('p3')];
  const docs = [doc('p1', 'R-001'), doc('p2', 'R-002'), doc('p3', 'R-003')];
  it('what each certificate says, hashes of its contacts (never the contacts), the run\'s shared words', async () => {
    const p = await givePlan(run, rows, docs, ppl, SIGN, 'sys');
    expect(p.list.map((x) => [x.k, x.rec.name, x.rec.no, x.rec.h.length])).toEqual([['p1', 'นายp1', 'R-001', 1], ['p2', 'นายp2', 'R-002', 1]]);
    expect(JSON.stringify(p.list)).not.toMatch(/0811111111|811111111|b@example/);
    expect(p.list[0].rec.h[0]).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(p.noContact).toEqual(['นายp3']);
    expect(p.doc).toEqual({ course: 'CFO', batch: 'รุ่นที่ 1', when: 'w', where: 'ณ ห้อง', issued: 'i', signers: SIGN });
    // each record reads back as the team script will keep it
    expect(toEvVal('run1/g.p1', p.list[0].rec)).toEqual(p.list[0].rec);
  });
  it('made outside: each one\'s page of the attached file; one without a page is said', async () => {
    const cf = { id: 'f1', map: { p1: 2, p2: 1 } } as unknown as CertFile;
    const p = await givePlan(run, rows, docs, ppl, [], 'file', cf);
    expect(p.list.map((x) => [x.k, x.rec.pg])).toEqual([['p1', 2], ['p2', 1]]);
    expect(p.noPage).toEqual(['นายp3']);
  });
  it('opening again changes only what changed; an open link says when it is behind', async () => {
    const p = await givePlan(run, rows, docs, ppl, SIGN, 'sys');
    const had = Object.fromEntries(p.list.map((x) => [x.k, x.rec]));
    const cg: CertGive = { on: true, src: 'sys', doc: p.doc, at: 'x', by: 'x' };
    expect(giveDiff(p, had, cg)).toEqual({ put: [], upload: [], drop: [], doc: false });
    expect(giveStale(p, had, cg)).toBe(false);
    expect(giveStale(p, had, { ...cg, on: false })).toBe(false); // closed: nothing to bring up to date
    // a name corrected, one no longer passing, the signers changed
    const p2 = await givePlan(run, rows.slice(0, 1), [doc('p1', 'R-001', 'นางสาวp1')], ppl, [], 'sys');
    expect(giveDiff(p2, had, cg)).toMatchObject({ put: [{ k: 'p1' }], drop: ['p2'], doc: true });
    expect(giveStale(p2, had, cg)).toBe(true);
  });
  it('made outside: a page never sent, another attached file, or another page is sent again; the system\'s drops the files', async () => {
    const cf = { id: 'f1', map: { p1: 2, p2: 1 } } as unknown as CertFile;
    const p = await givePlan(run, rows, docs, ppl, [], 'file', cf);
    const sent = Object.fromEntries(p.list.map((x) => [x.k, { ...x.rec, f: 'page-' + x.k, sz: 9 }]));
    const cg: CertGive = { on: true, src: 'file', fid: 'f1', doc: p.doc, at: 'x', by: 'x' };
    expect(giveDiff(p, sent, cg, cf)).toMatchObject({ put: [], upload: [], doc: false });
    expect(giveDiff(p, Object.fromEntries(p.list.map((x) => [x.k, x.rec])), cg, cf).upload).toEqual(['p1', 'p2']); // never sent
    expect(giveDiff(p, sent, { ...cg, fid: 'f0' }, cf).upload).toEqual(['p1', 'p2']); // another file
    const cf2 = { id: 'f1', map: { p1: 1, p2: 2 } } as unknown as CertFile;
    const moved = await givePlan(run, rows, docs, ppl, [], 'file', cf2);
    expect(giveDiff(moved, sent, cg, cf2).upload).toEqual(['p1', 'p2']);
    const sys = await givePlan(run, rows, docs, ppl, [], 'sys');
    expect(giveDiff(sys, sent, cg).put.map((x) => x.k)).toEqual(['p1', 'p2']);
  });
});

describe('the records as read back', () => {
  it('a certificate needs a hash and a name; the first look needs its time; the run\'s link its on and kind', () => {
    expect(toEvVal('run1/g.p1', { h: [], name: 'x' })).toBeNull();
    expect(toEvVal('run1/g.p1', { h: ['abcdefghijklmnop'], name: '' })).toBeNull();
    expect(toEvVal('run1/g.p1', { h: ['abcdefghijklmnop', 'bad'], name: 'นาย ก', pg: 3, f: 'file-1', sz: 12 })).toEqual({ h: ['abcdefghijklmnop'], name: 'นาย ก', en: '', hours: '', no: '', pg: 3, f: 'file-1', sz: 12 });
    expect(toEvVal('run1/g.w0811111111', { h: ['abcdefghijklmnop'], name: 'x' })).toMatchObject({ name: 'x' }); // a walk-in's key
    expect(toEvVal('run1/d.p1', { at: '2027-01-17 10:15' })).toEqual({ at: '2027-01-17 10:15' });
    expect(toEvVal('run1/d.p1', { at: 'yesterday' })).toBeNull();
  });
});
