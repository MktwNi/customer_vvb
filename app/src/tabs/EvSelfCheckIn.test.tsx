/**
 * The page an attendee's phone opens from the day's QR at the door (owner, Dec 2569: "ให้ลูกค้าแสกนเช็คอิน ... ไม่งั้น
 * ต้องมีการซื้อเครื่องแสกน"; then "QR code ต้องมีเรื่องของเอกสารประกอบการบรรยายด้วย" with the team's day-of Google
 * Form, and "เป็นขั้นตอน ไม่รวบรัด เข้าใจง่าย"): three steps, the form's questions, the documents once in.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Confirm, Done, SelfCheckIn, Walk } from './EvSelfCheckIn';
import { sampleRuns } from '../lib/event';
import { parsePass, passHash, type CiDone, type Desk } from '../lib/evCheckin';

// the page counts the sample runs from the day of `now`, as it would from today
const r5 = sampleRuns('2026-12-05').find((r) => r.id === 'r5')!;
const render = (hash: string) => renderToStaticMarkup(<SelfCheckIn pass={parsePass(hash)!} now={new Date(2026, 11, 5, 9, 0)} />);
const noop = () => undefined;

describe('self check-in, on the attendee\'s phone', () => {
  it('step 1 of 3: the run, the day, the session, and one field (the phone number or e-mail they registered with)', () => {
    const html = render(passHash(r5, 1));
    for (const s of ['GCC · คอร์สอบรม', r5.name, 'วันที่ 1', r5.venue, 'รอบเช้า', 'ขั้นที่ 1 จาก 3', 'ค้นหาชื่อ', 'ตรวจข้อมูล', 'รับเอกสาร', 'aria-current="step"',
      'เช็กอินเข้าอบรม', 'เบอร์มือถือที่ใช้ลงทะเบียน', 'type="tel"', 'อีเมล', 'ถัดไป', 'ยังไม่ได้ลงทะเบียน', 'ลงทะเบียนหน้างาน'])
      expect(html, s).toContain(s);
    expect(html).toContain('080-000-0001'); // the sample number to try
  });
  it('a stored run: the session comes from the team script\'s Bangkok clock, not from the phone\'s', () => {
    const run = { name: 'CFO พื้นฐาน รุ่น 1', venue: 'ห้อง ก', date: '2027-02-04', day: 1, two: true, time: '09:00–16:00', st: 'ok' as const };
    const desk = (part: 0 | 1): Desk => ({ first: { ok: true, v: { ...run, part } }, open: async () => ({ ok: true, v: { ...run, part } }), find: async () => ({ ok: false, error: 'offline' }), check: async () => ({ ok: false, error: 'offline' }), walk: async () => ({ ok: false, error: 'offline' }) });
    const at9 = new Date(2027, 1, 4, 9, 0); // the phone says morning
    const pass = { run: 'abc', day: 1, key: 'k'.repeat(12), real: true };
    expect(renderToStaticMarkup(<SelfCheckIn pass={pass} now={at9} desk={desk(1)} />)).toContain('รอบบ่าย');
    expect(renderToStaticMarkup(<SelfCheckIn pass={pass} now={at9} desk={desk(0)} />)).toContain('รอบเช้า');
  });
  it('before the run\'s day: says when the QR opens, and the sample can still be tried', () => {
    const html = render(passHash(r5, 2));
    expect(html).toContain('QR นี้เปิดให้เช็กอินวันที่');
    expect(html).toContain('ลองเช็กอินได้ทุกเวลา');
    expect(html).toContain('เช็กอินเข้าอบรม');
  });
  it('a QR that is not the run\'s: says so, and nothing to fill in', () => {
    const html = render('#checkin=r5.1.zzzzzzz');
    expect(html).toContain('QR นี้ใช้เช็กอินไม่ได้');
    expect(html).not.toContain('<input');
    expect(render('#checkin=nope.1.zzzzzzz')).toContain('QR นี้ใช้เช็กอินไม่ได้');
  });
  it('step 2, registered: the form\'s questions, filled from the registration; sent only once รับทราบ is ticked', () => {
    const html = renderToStaticMarkup(<Confirm who={{ pre: '', name: 'ตัวอย่าง หนึ่ง', co: 'บริษัท ตัวอย่าง จำกัด', em: 's•••@example.com' }} session="รอบเช้า" busy={false} onSend={noop} onBack={noop} />);
    for (const s of ['ตรวจข้อมูลก่อนเช็กอิน', 'ใบประกาศ', 'คำนำหน้าชื่อ', 'นาย', 'นางสาว', 'อื่นๆ', 'ชื่อ - นามสกุล', 'value="ตัวอย่าง หนึ่ง"', 'อีเมลผู้เข้าร่วมอบรม', 's•••@example.com',
      'ใช้อีเมลอื่น', 'บริษัท / องค์กร', 'บริษัท ตัวอย่าง จำกัด', 'รอบเวลาเข้าร่วมอบรม', 'รอบเช้า', 'รับทราบ', 'มีการบันทึกและเผยแพร่รูปภาพและวีดีโอของผู้เข้าร่วมอบรม ขณะเข้ารับการอบรม',
      'ยืนยันและเช็กอิน', 'ยังขาด: เลือกคำนำหน้าชื่อ', 'ไม่ใช่ฉัน กลับไปค้นหาใหม่'])
      expect(html, s).toContain(s);
    expect(html).toMatch(/<button type="submit"[^>]*disabled/);
    expect(html.match(/type="radio"/g)).toHaveLength(4);
    expect(html).toContain('type="checkbox"');
  });
  it('step 2, a walk-in: every question of the form, in its order', () => {
    const html = renderToStaticMarkup(<Walk session="รอบบ่าย" busy={false} onSend={noop} onBack={noop} />);
    const order = ['คำนำหน้าชื่อ', 'ชื่อ - นามสกุล', 'เบอร์โทรศัพท์', 'อีเมลผู้เข้าร่วมอบรม', 'ชื่อสถานที่ทำงาน / บริษัท / องค์กร', 'รอบเวลาเข้าร่วมอบรม', 'รับทราบ'];
    const at = order.map((s) => html.indexOf(s));
    expect(at.every((i) => i >= 0), String(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html).toContain('ส่งข้อมูลและเช็กอิน');
    expect(html).toContain('ชำระค่าอบรมที่โต๊ะลงทะเบียน');
  });
  it('step 3: checked in, the seat, where the certificate goes, then the documents: links to open, titles to come by e-mail', () => {
    const d: CiDone = {
      at: '08:42', part: 0, pre: 'นางสาว', name: 'ตัวอย่าง หนึ่ง', table: 3, due: false, em: 's•••@example.com',
      mats: [{ t: 'สไลด์บรรยาย ฉบับ PDF', kind: 'slide', url: 'https://example.com/slides.pdf' }], later: [{ t: 'แบบประเมินหลังอบรม', kind: 'form' }],
    };
    const html = renderToStaticMarkup(<Done d={d} two time="09:00–16:00" />);
    for (const s of ['เช็กอินแล้ว', 'นางสาว ตัวอย่าง หนึ่ง', 'รอบเช้า · เวลา 08:42 น.', 'โต๊ะ 3', 'ใบประกาศส่งไปที่', 's•••@example.com', 'เอกสารประกอบการบรรยาย',
      'href="https://example.com/slides.pdf"', 'target="_blank"', 'rel="noopener noreferrer"', 'สไลด์', 'เปิด', 'ส่งทางอีเมลหลังจบอบรม', 'แบบประเมินหลังอบรม', 'สแกน QR เดิมอีกครั้งเพื่อเช็กอินรอบบ่าย'])
      expect(html, s).toContain(s);
    expect(html.match(/<a /g)).toHaveLength(1); // the later ones have no link
    const again = renderToStaticMarkup(<Done d={{ ...d, again: true, due: true, walk: true, mats: [], later: [] }} two={false} time="13:00–16:00" />);
    expect(again).toContain('เช็กอินไว้แล้ว');
    expect(again).toContain('กรุณาชำระค่าอบรมที่โต๊ะลงทะเบียน');
    expect(again).not.toContain('เอกสารประกอบการบรรยาย');
  });
});
