/**
 * ใบประกาศ of a team's run (owner, 2026-12-07: "ทำต่อได้เลย", the next step after the registrations: who gets the
 * certificate, counted from the check-ins of each session, with the name the attendee confirmed at the door).
 */
import { describe, expect, it } from 'vitest';
import { GccEngine } from './engine';
import { addDays, todayISO } from './format';
import { attendRows, certCsv, CERT_CSV_HEAD, certDocs, certName, courseName, lastSigners, longSpanTh, longTh, passes, sessionsOf } from './evCert';
import { ciKey, evData, toEvVal, type RunRec } from './evStore';

const TODAY = todayISO();
/** A two-day run of 12 hours (a morning and an afternoon a day) that started `ago` days ago, two attendees. */
function run(ago = 3) {
  const e = new GccEngine();
  const r0 = e.addRun({ course: 'cfo-basic', start: addDays(TODAY, -ago), days: 2, time: '09:00–16:00', mode: 'onsite', venue: 'ห้อง A', seats: 40, normal: 4000, early: 0, earlyDays: 21, hours: 12 })!;
  e.saveOrder(r0.id, {
    payer: 'บริษัท ทดสอบ จำกัด', juristic: true, gcc: '', amount: 8000, pay: 'paid', src: '', consent: { course: true, news: false, sales: false },
    people: [
      { name: 'สมชาย ใจดี', en: 'Somchai Jaidee', role: '', table: null, phone: '0811111111', pre: 'นาย', email: 'somchai@example.com' },
      { name: 'สมหญิง ใจงาม', en: '', role: '', table: null, email: 'somying@example.com' },
    ],
  });
  const d = evData(e.ev, TODAY);
  const r = d.runs.find((x) => x.id === r0.id)!;
  return { e, r, os: d.orders, p: d.orders[0].people };
}

describe('the sessions of a run', () => {
  it('a morning and an afternoon a day when longer than half a day, else one a day', () => {
    const { r } = run();
    expect(sessionsOf(r).map((s) => s.label)).toEqual(['วัน 1 เช้า', 'วัน 1 บ่าย', 'วัน 2 เช้า', 'วัน 2 บ่าย']);
    expect(sessionsOf({ ...r, hours: 3 }).map((s) => s.label)).toEqual(['วัน 1', 'วัน 2']);
  });
});

describe('who attended what, and what goes on the certificate', () => {
  it('each session\'s time, ขาด for one gone by; the share and the hours of the sessions attended', () => {
    const { e, r, os, p } = run();
    e.staffCheckIn(r.id, 1, 0, p[0].id!, p[0].name, '08:40');
    e.staffCheckIn(r.id, 1, 1, p[0].id!, p[0].name, '12:55');
    e.staffCheckIn(r.id, 2, 0, p[0].id!, p[0].name, '08:50');
    const [a, b] = attendRows(e.ev, r, os, TODAY);
    expect(a).toMatchObject({ name: 'นาย สมชาย ใจดี', co: 'บริษัท ทดสอบ จำกัด', walk: false, cells: ['08:40', '12:55', '08:50', 'ขาด'], n: 3, of: 4, pct: 75, hours: 9 });
    expect(a.cert).toEqual({ pre: 'นาย', name: 'สมชาย ใจดี', en: 'Somchai Jaidee', email: 'somchai@example.com' });
    expect(b).toMatchObject({ cells: ['ขาด', 'ขาด', 'ขาด', 'ขาด'], n: 0, pct: 0, hours: 0, fixed: false });
  });
  it('a session still to come is —, not ขาด', () => {
    const { e, r, os } = run(-5);
    expect(attendRows(e.ev, r, os, TODAY)[0].cells).toEqual(['—', '—', '—', '—']);
  });
  it('the name and e-mail as the attendee confirmed them at the door: the latest session\'s stand', () => {
    const { e, r, os, p } = run();
    e.ev[ciKey(r.id, 1, 0, p[1].id!)] = { at: '08:45', by: 'self', name: p[1].name, pid: p[1].id!, pre: 'นางสาว', fix: { name: 'สมหญิง ใจงามมาก' }, ok: true };
    e.ev[ciKey(r.id, 2, 0, p[1].id!)] = { at: '08:46', by: 'self', name: p[1].name, pid: p[1].id!, pre: 'นาง', fix: { name: 'สมหญิง ใจงามที่สุด', email: 'new@example.com' }, ok: true };
    const b = attendRows(e.ev, r, os, TODAY)[1];
    expect(b.cert).toEqual({ pre: 'นาง', name: 'สมหญิง ใจงามที่สุด', en: '', email: 'new@example.com' });
    expect(b.fixed).toBe(true);
    expect(b.name).toBe('สมหญิง ใจงาม'); // as registered
  });
  it('a walk-in: one row a phone, after the registered, with what they gave at the door', () => {
    const { e, r, os } = run();
    const w = { by: 'staff' as const, name: 'ทดลอง หน้างาน', pid: 'w0855555555', pre: 'ดร.', walk: { co: 'บริษัท หน้างาน', phone: '0855555555', email: 'w@example.com' }, ok: true };
    e.ev[ciKey(r.id, 1, 0, 'w0855555555')] = { ...w, at: '09:10' };
    e.ev[ciKey(r.id, 1, 1, 'w0855555555')] = { ...w, at: '13:00' };
    const rows = attendRows(e.ev, r, os, TODAY);
    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({ k: 'w0855555555', name: 'ดร. ทดลอง หน้างาน', co: 'บริษัท หน้างาน', walk: true, cells: ['09:10', '13:00', 'ขาด', 'ขาด'], hours: 6 });
    expect(rows[2].cert).toEqual({ pre: 'ดร.', name: 'ทดลอง หน้างาน', en: '', email: 'w@example.com' });
  });
  it('the waitlist and the cancelled are not in it', () => {
    const { e, r } = run();
    const os = evData(e.ev, TODAY).orders.map((o) => ({ ...o, pay: 'wait' as const }));
    expect(attendRows(e.ev, r, os, TODAY)).toEqual([]);
  });
});

describe('who gets the certificate', () => {
  it('once the run is over, those who attended its line of sessions (80% by default)', () => {
    const { e, r, os, p } = run();
    for (const [d, pt] of [[1, 0], [1, 1], [2, 0], [2, 1]] as const) e.staffCheckIn(r.id, d, pt, p[0].id!, p[0].name, '09:00');
    e.staffCheckIn(r.id, 1, 0, p[1].id!, p[1].name, '09:00');
    const [a, b] = attendRows(e.ev, r, os, TODAY);
    expect(r.certPct).toBe(80);
    expect(passes(r, a, TODAY)).toBe(true);
    expect(passes(r, b, TODAY)).toBe(false);
    expect(passes(r, a, r.end)).toBe(false); // not before the run is over
    expect(passes({ ...r, certPct: 25 }, b, TODAY)).toBe(true);
  });
  it('the list to make them from: one a person, numbered, with the course, the run, its days and the hours', () => {
    const { e, r, os, p } = run();
    for (const [d, pt] of [[1, 0], [1, 1], [2, 0]] as const) e.staffCheckIn(r.id, d, pt, p[0].id!, p[0].name, '09:00');
    const rows = attendRows(e.ev, r, os, TODAY);
    const csv = certCsv(r, rows.slice(0, 1), '5–6 ม.ค. 2570').split('\r\n');
    expect(csv[0]).toBe(CERT_CSV_HEAD.map((h) => `"${h}"`).join(','));
    expect(csv).toHaveLength(2);
    expect(csv[1]).toBe('"1","นาย","สมชาย ใจดี","Somchai Jaidee","บริษัท ทดสอบ จำกัด","somchai@example.com","CFO พื้นฐาน","1","5–6 ม.ค. 2570","9","75"');
    expect(courseName({ ...r, course: 'nope' })).toBe(r.name);
  });
});

describe('the printed certificate (step 2, owner Dec 10 2569: "ทำต่อได้เลยครับ")', () => {
  it('writes the days in full, in the Buddhist year', () => {
    expect(longTh('2027-01-05')).toBe('5 มกราคม 2570');
    expect(longSpanTh('2027-01-05', '2027-01-05')).toBe('เมื่อวันที่ 5 มกราคม 2570');
    expect(longSpanTh('2027-01-05', '2027-01-06')).toBe('ระหว่างวันที่ 5–6 มกราคม 2570');
    expect(longSpanTh('2027-01-30', '2027-02-02')).toBe('ระหว่างวันที่ 30 มกราคม – 2 กุมภาพันธ์ 2570');
    expect(longSpanTh('2026-12-31', '2027-01-01')).toBe('ระหว่างวันที่ 31 ธันวาคม 2569 – 1 มกราคม 2570');
  });
  it('joins a Thai prefix to the name as an official paper does, another with a space', () => {
    expect(certName('นาย', 'สมชาย ใจดี')).toBe('นายสมชาย ใจดี');
    expect(certName('ดร.', 'มาลี ศรีสุข')).toBe('ดร.มาลี ศรีสุข');
    expect(certName('', 'สมหญิง ใจงาม')).toBe('สมหญิง ใจงาม');
    expect(certName('Mr', 'John Smith')).toBe('Mr John Smith');
  });
  it('one a person who passed: their name and hours, the course and run, the place, the day given, a number in the list\'s order', () => {
    const { e, r, os, p } = run();
    for (const x of p) for (const [d, pt] of [[1, 0], [1, 1], [2, 0], [2, 1]] as const) e.staffCheckIn(r.id, d, pt, x.id!, x.name, '09:00');
    const ok = attendRows(e.ev, r, os, TODAY).filter((x) => passes(r, x, TODAY));
    const sign = [{ name: 'นายธนกร ใจกว้าง', title: 'กรรมการผู้จัดการ' }];
    const ds = certDocs(r, ok, sign);
    expect(ds.map((d) => [d.name, d.en, d.no])).toEqual([['นายสมชาย ใจดี', 'Somchai Jaidee', 'CFO-B01-001'], ['สมหญิง ใจงาม', '', 'CFO-B01-002']]);
    expect(ds[0]).toMatchObject({
      course: 'CFO พื้นฐาน', batch: 'รุ่นที่ 1', where: 'ณ ห้อง A', hours: 'รวม 12 ชั่วโมง', signers: sign,
      when: longSpanTh(r.start, r.end), issued: `ให้ไว้ ณ วันที่ ${longTh(r.end)}`,
    });
    expect(certDocs({ ...r, mode: 'online' }, ok, sign)[0].where).toBe('ในรูปแบบออนไลน์');
    expect(certDocs(r, [{ ...ok[0], hours: 10.5 }], sign)[0].hours).toBe('รวม 10.5 ชั่วโมง');
    // a run of no known course: its own name, no รุ่นที่ added
    expect(certDocs({ ...r, course: 'other', name: 'อบรมพิเศษ รุ่น 2' }, ok, sign)[0]).toMatchObject({ course: 'อบรมพิเศษ รุ่น 2', batch: '' });
  });
  it('a new run starts from the latest other run\'s signers', () => {
    const { e, r } = run();
    expect(lastSigners(e.evRuns(), r.id)).toEqual([]);
    const sign = [{ name: 'นายธนกร ใจกว้าง', title: 'กรรมการผู้จัดการ' }];
    expect(e.updateRun(r.id, { sign })).toBe(true);
    const r2 = e.addRun({ course: 'cfo-basic', start: addDays(TODAY, 30), days: 1, time: '09:00–16:00', mode: 'onsite', venue: 'ห้อง B', seats: 40, normal: 4000, early: 0, earlyDays: 0, hours: 6 })!;
    expect(lastSigners(e.evRuns(), r2.id)).toEqual(sign);
    expect(lastSigners(e.evRuns(), r.id)).toEqual([]); // not its own
  });
  it('the signers are kept on the run: a name is needed, two at most, spaces tidied; none clears them', () => {
    const { e, r } = run();
    expect(e.updateRun(r.id, { sign: [{ name: '  นายธนกร   ใจกว้าง ', title: 'กรรมการผู้จัดการ' }] })).toBe(true);
    expect((e.ev[r.id] as RunRec).sign).toEqual([{ name: 'นายธนกร ใจกว้าง', title: 'กรรมการผู้จัดการ' }]);
    expect(e.updateRun(r.id, { sign: [{ name: '', title: 'วิทยากร' }] })).toBe(false); // nothing changed
    expect((e.ev[r.id] as RunRec).sign).toHaveLength(1);
    expect(e.updateRun(r.id, { sign: [] })).toBe(true);
    expect((e.ev[r.id] as RunRec).sign).toBeUndefined();
    const three = [1, 2, 3].map((i) => ({ name: `คน ${i}`, title: 'ตำแหน่ง' }));
    expect((toEvVal(r.id, { ...(e.ev[r.id] as RunRec), sign: three }) as RunRec).sign).toHaveLength(2);
  });
});
