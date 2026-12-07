/**
 * Self check-in (owner, Dec 2569: "Gen แต่ละงานนั้น ๆ ... ให้ลูกค้าแสกนเช็คอิน ... ไม่งั้นต้องมีการซื้อเครื่องแสกน qr
 * code"): a QR per run per day that attendees scan with their own phones; they are found by the phone or e-mail they
 * registered with.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { SAMPLE_MATS, sampleOrders, sampleRuns } from './event';
import {
  CHECK_CSV_HEAD, addCheck, bareName, bkkHhmm, checkCsv, clearChecks, docLinks, findByContact, formMiss, inFor, inToday, loadChecks, maskEmail, normContact, okPhone,
  parsePass, partAt, partTh, passHash, passKey, passLink, passState, phoneTh, runDays, runPeople, sampleDesk, twoParts, type CiForm,
} from './evCheckin';

const TODAY = '2026-12-05';
const runs = sampleRuns(TODAY);
const r5 = runs.find((r) => r.id === 'r5')!; // two days, 40 days ahead
const ppl = runPeople(sampleOrders(), 'r5');

function memStorage() {
  const kept: Record<string, string> = {};
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => kept[k] ?? null,
    setItem: (k: string, v: string) => void (kept[k] = v),
    removeItem: (k: string) => void delete kept[k],
  };
}
afterEach(() => void delete (globalThis as { localStorage?: unknown }).localStorage);

describe('a QR per run per day', () => {
  it('a link to this site\'s check-in page, read back the same', () => {
    const link = passLink('https://example.org/uat/#go=notify', r5, 2);
    expect(link).toMatch(/^https:\/\/example\.org\/uat\/#checkin=r5\.2\.[a-z0-9]{7}$/);
    expect(parsePass(passHash(r5, 2))).toEqual({ run: 'r5', day: 2, key: passKey('r5', runDays(r5)[1]) });
    expect(parsePass('#go=notify')).toBeNull();
    expect(parsePass('#checkin=r5.1')).toBeNull();
  });
  it('another QR each day, so yesterday\'s photo does nothing', () => {
    const [d1, d2] = runDays(r5);
    expect(passKey('r5', d1)).not.toBe(passKey('r5', d2));
    const day1 = parsePass(passHash(r5, 1))!;
    expect(passState(r5, day1, d1, '08:20')).toBe('ok');
    expect(passState(r5, { ...day1, day: 2 }, d2, '08:20')).toBe('bad'); // day 1's key on day 2
    expect(passState(r5, { ...day1, key: 'aaaaaaa' }, d1, '08:20')).toBe('bad');
    expect(passState(undefined, day1, d1, '08:20')).toBe('bad');
  });
  it('good on its day, 07:00 to 17:30', () => {
    const [d1] = runDays(r5);
    const p = parsePass(passHash(r5, 1))!;
    expect(passState(r5, p, TODAY, '09:00')).toBe('early');
    expect(passState(r5, p, d1, '06:45')).toBe('early');
    expect(passState(r5, p, d1, '17:31')).toBe('over');
    expect(passState(r5, p, runDays(r5)[1], '09:00')).toBe('over');
  });
  it('a morning scan counts the morning, after the lunch break the afternoon; a half-day run has one session', () => {
    expect([partAt('08:40'), partAt('11:59'), partAt('12:00'), partAt('13:05')]).toEqual([0, 0, 1, 1]);
    expect(twoParts(r5)).toBe(true);
    expect(twoParts(runs.find((r) => r.id === 'x1')!)).toBe(false);
  });
  it('a check-in by hand takes the time on the team\'s Bangkok clock, as the script does for a scan', () => {
    expect(bkkHhmm(new Date('2027-02-04T05:12:00Z'))).toBe('12:12');
    expect(bkkHhmm(new Date('2027-02-03T17:05:00Z'))).toBe('00:05');
    expect(partAt(bkkHhmm(new Date('2027-02-04T04:59:00Z')))).toBe(0);
  });
});

describe('found by the phone or e-mail they registered with', () => {
  it('a number as typed, with dashes, spaces or +66; an e-mail in any case', () => {
    const first = ppl[0];
    expect(first.phone).toBe('0800000001');
    for (const typed of ['0800000001', '080-000-0001', '080 000 0001', '+66 80 000 0001'])
      expect(findByContact(ppl, typed)?.name, typed).toBe(first.name);
    expect(findByContact(ppl, ' Sample.One@Example.com ')?.name).toBe(first.name);
    expect(normContact('+66800000001')).toBe('0800000001');
  });
  it('nobody for a short number, someone else\'s or an unknown e-mail', () => {
    expect(findByContact(ppl, '0001')).toBeNull();
    expect(findByContact(ppl, '0899999999')).toBeNull();
    expect(findByContact(ppl, 'no.one@example.com')).toBeNull();
    expect(findByContact(ppl, '')).toBeNull();
  });
  it('only people who will be there: not an order waiting to be confirmed', () => {
    expect(ppl.some((p) => p.o.pay === 'wait')).toBe(false);
    expect(ppl.length).toBeGreaterThan(10);
  });
  it('shows a number the way forms do', () => {
    expect(phoneTh('0800000001')).toBe('080-000-0001');
  });
});

describe('the check-ins of a day', () => {
  it('kept newest first, once per person per session; the team\'s page counts them', () => {
    memStorage();
    expect(loadChecks('r5', 1)).toEqual([]);
    addCheck('r5', 1, { name: 'ก', at: '08:31', part: 0, by: 'self' });
    addCheck('r5', 1, { name: 'ข', at: '08:40', part: 0, by: 'staff' });
    addCheck('r5', 1, { name: 'ก', at: '08:45', part: 0, by: 'self' }); // a second scan in the morning: not counted again
    const recs = addCheck('r5', 1, { name: 'ก', at: '13:02', part: 1, by: 'self' });
    expect(recs.map((x) => `${x.name}${x.part}`)).toEqual(['ก1', 'ข0', 'ก0']);
    expect(inToday(recs).size).toBe(2);
    expect(inFor(recs, 1).size).toBe(1);
    expect(loadChecks('r5', 2)).toEqual([]); // another day: its own list
    clearChecks('r5', 1);
    expect(loadChecks('r5', 1)).toEqual([]);
  });
  it('no storage (private mode, tests): nothing kept, nothing thrown', () => {
    expect(loadChecks('r5', 1)).toEqual([]);
    expect(addCheck('r5', 1, { name: 'ก', at: '08:31', part: 0, by: 'self' })).toHaveLength(1);
  });
});

describe('the day\'s form, asked at the door (the team\'s old Google Form, owner Dec 2569)', () => {
  const clock = () => new Date(2026, 11, 5, 9, 0); // 2026-12-05 09:00, a morning
  const r = sampleRuns('2026-12-05').find((x) => x.id === 'r5')!;
  const pass = parsePass(passHash(r, 1))!;
  const form = (x: Partial<CiForm> = {}): CiForm => ({ pre: 'นางสาว', name: 'ตัวอย่าง หนึ่ง', email: '', ok: true, ...x });

  it('the run, known at once; a QR that is not the run\'s is refused at every step', async () => {
    memStorage();
    const d = sampleDesk(pass, clock);
    expect(d.first).toEqual({ ok: true, v: { name: r.name, venue: r.venue, date: r.start, day: 1, two: true, time: r.time, st: 'early', sample: true } });
    const bad = sampleDesk({ ...pass, key: 'zzzzzzz' }, clock);
    expect(bad.first).toEqual({ ok: false, error: 'bad_pass' });
    expect(await bad.find('0800000001')).toEqual({ ok: false, error: 'bad_pass' });
    expect(await bad.walk({ ...form(), phone: '0812345678', co: '' , email: 'a@b.co' })).toEqual({ ok: false, error: 'bad_pass' });
  });
  it('step 1: found by phone or e-mail, shown as registered (the e-mail masked); nobody for another number', async () => {
    memStorage();
    const d = sampleDesk(pass, clock);
    expect(await d.find('089-999-9999')).toEqual({ ok: false, error: 'not_found' });
    expect(await d.find('080-000-0001')).toEqual({ ok: true, v: { who: { pre: '', name: 'ตัวอย่าง หนึ่ง', co: 'บริษัท ตัวอย่างพลาสติก จำกัด', em: 's•••@example.com' } } });
  });
  it('step 2: not without รับทราบ, nor with a bad e-mail; then checked in with คำนำหน้า and the documents', async () => {
    memStorage();
    const d = sampleDesk(pass, clock);
    expect(await d.check('0800000001', form({ ok: false }))).toEqual({ ok: false, error: 'need_ok' });
    expect(await d.check('0800000001', form({ email: 'not-an-email' }))).toEqual({ ok: false, error: 'bad_email' });
    expect(loadChecks('r5', 1)).toEqual([]);
    const res = await d.check('0800000001', form());
    expect(res.ok && res.v).toMatchObject({ at: '09:00', part: 0, pre: 'นางสาว', name: 'ตัวอย่าง หนึ่ง', table: 3, due: false, em: 's•••@example.com' });
    expect(res.ok && res.v.mats.map((m) => m.t)).toEqual(['สไลด์บรรยาย ฉบับ PDF', 'Workbook Excel คำนวณ CFO', 'สรุปขั้นตอนขอขึ้นทะเบียน CFO']);
    expect(res.ok && res.v.mats.every((m) => m.url?.startsWith('https://'))).toBe(true);
    expect(res.ok && res.v.later).toEqual([{ t: 'แบบประเมินหลังอบรม', kind: 'form' }, { t: 'ตาราง Emission Factor', kind: 'sheet' }]); // titles only: no link yet
    expect(loadChecks('r5', 1)).toEqual([{ name: 'คุณตัวอย่าง หนึ่ง', at: '09:00', part: 0, by: 'self', ok: true, pre: 'นางสาว' }]);
  });
  it('a name or e-mail corrected at the door is kept beside the registered one, for the team', async () => {
    memStorage();
    const d = sampleDesk(pass, clock);
    const res = await d.check('0800000002', form({ pre: 'นาย', name: '  ตัวอย่าง   สองดี ', email: 'Two@Example.com' }));
    expect(res.ok && res.v).toMatchObject({ name: 'ตัวอย่าง สองดี', em: 't•••@example.com' });
    expect(loadChecks('r5', 1)[0]).toMatchObject({ name: 'คุณตัวอย่าง สอง', fix: { name: 'ตัวอย่าง สองดี', email: 'two@example.com' } });
  });
  it('scanning again the same session: straight to the documents, nothing asked or counted twice', async () => {
    memStorage();
    const d = sampleDesk(pass, clock);
    await d.check('0800000001', form());
    const again = await d.find('sample.one@example.com');
    expect(again.ok && 'done' in again.v && again.v.done).toMatchObject({ again: true, pre: 'นางสาว', at: '09:00' });
    expect(loadChecks('r5', 1)).toHaveLength(1);
  });
  it('a walk-in: every field of the form, รับทราบ, then in (to pay at the desk); the same phone again is the same check-in', async () => {
    memStorage();
    const d = sampleDesk(pass, clock);
    const w = { pre: 'ดร.', name: 'ทดลอง หน้างาน', phone: '081-234-5678', email: 'walk@example.com', co: 'บริษัท ทดลอง จำกัด', ok: true };
    expect(await d.walk({ ...w, email: '' })).toEqual({ ok: false, error: 'bad_walk' });
    expect(await d.walk({ ...w, phone: '1234' })).toEqual({ ok: false, error: 'bad_walk' });
    expect(await d.walk({ ...w, ok: false })).toEqual({ ok: false, error: 'need_ok' });
    const res = await d.walk(w);
    expect(res.ok && res.v).toMatchObject({ pre: 'ดร.', name: 'ทดลอง หน้างาน', walk: true, due: true, table: null, em: 'w•••@example.com' });
    expect(loadChecks('r5', 1)[0]).toMatchObject({ walkIn: { co: 'บริษัท ทดลอง จำกัด', phone: '0812345678', email: 'walk@example.com' }, ok: true, pre: 'ดร.' });
    const again = await d.walk({ ...w, name: 'อีกชื่อ' });
    expect(again.ok && again.v).toMatchObject({ again: true, name: 'ทดลอง หน้างาน' });
    expect(loadChecks('r5', 1)).toHaveLength(1);
  });
  it('what is still missing, one thing at a time, in the form\'s order', () => {
    const empty: CiForm = { pre: '', name: '', email: '', ok: false };
    expect(formMiss(empty)).toBe('เลือกคำนำหน้าชื่อ');
    expect(formMiss({ ...empty, pre: 'นาย' })).toBe('กรอกชื่อ - นามสกุล');
    expect(formMiss({ ...empty, pre: 'นาย', name: 'ก ข' }, { phone: '08' })).toBe('กรอกเบอร์โทรศัพท์ 9 หลักขึ้นไป');
    expect(formMiss({ ...empty, pre: 'นาย', name: 'ก ข' }, { needEmail: true })).toBe('กรอกอีเมล');
    expect(formMiss({ ...empty, pre: 'นาย', name: 'ก ข', email: 'x@' })).toBe('กรอกอีเมลให้ถูกต้อง');
    expect(formMiss({ ...empty, pre: 'นาย', name: 'ก ข' })).toBe('กดรับทราบเรื่องการบันทึกภาพและวีดีโอ');
    expect(formMiss({ ...empty, pre: 'นาย', name: 'ก ข', ok: true })).toBe('');
  });
  it('the session as the form names it; a name as on the certificate; an e-mail masked', () => {
    expect([partTh(true, 0), partTh(true, 1), partTh(false, 0, '09:00–12:00'), partTh(false, 0, '13:00–16:00')]).toEqual(['รอบเช้า', 'รอบบ่าย', 'รอบเช้า', 'รอบบ่าย']);
    expect(bareName(' คุณตัวอย่าง  หนึ่ง ')).toBe('ตัวอย่าง หนึ่ง');
    expect([maskEmail('sample.one@example.com'), maskEmail(''), maskEmail('@x.co')]).toEqual(['s•••@example.com', '', '']);
    expect([okPhone('+66 81 234 5678'), okPhone('081234'), okPhone('a@b.co')]).toEqual([true, false, false]);
    expect(docLinks(SAMPLE_MATS).mats).toHaveLength(3);
  });
  it('the day\'s list as the old form\'s sheet: its headings, the earliest first, a phone kept as written', async () => {
    memStorage();
    const d = sampleDesk(pass, clock);
    await d.check('0800000002', form({ pre: 'นาย', name: 'ตัวอย่าง สองดี' }));
    addCheck('r5', 1, { name: 'คุณตัวอย่าง สี่', at: '08:10', part: 0, by: 'staff' });
    const csv = checkCsv(r.start, true, r.time, loadChecks('r5', 1), runPeople(sampleOrders(), 'r5')).split('\r\n');
    expect(csv[0]).toBe(CHECK_CSV_HEAD.map((h) => `"${h}"`).join(','));
    expect(csv[0]).toContain('"คำนำหน้าชื่อ","ชื่อ - นามสกุล","เบอร์โทรศัพท์","อีเมล ผู้เข้าร่วมอบรม","ชื่อสถานที่ทำงาน/บริษัท/องค์กร","รอบเวลาเข้าร่วมอบรม"');
    expect(csv[1]).toBe(`"${r.start}","08:10","","ตัวอย่าง สี่","=""0800000004""","sample.four@example.com","บริษัท ตัวอย่างอาหาร จำกัด (มหาชน)","รอบเช้า","","ทีมเช็กอินให้","","ลงทะเบียนล่วงหน้า"`);
    expect(csv[2]).toBe(`"${r.start}","09:00","นาย","ตัวอย่าง สองดี","=""0800000002""","sample.two@example.com","บริษัท ตัวอย่างพลาสติก จำกัด","รอบเช้า","รับทราบ","สแกนเอง","ตัวอย่าง สอง","ลงทะเบียนล่วงหน้า"`);
  });
});
