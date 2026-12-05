/**
 * The page an attendee's phone opens from the day's QR at the door (owner, Dec 2569: "ให้ลูกค้าแสกนเช็คอิน ... ไม่งั้น
 * ต้องมีการซื้อเครื่องแสกน"): the run and the day, one field, and for a QR that is not one of the run's, why not.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SelfCheckIn } from './EvSelfCheckIn';
import { sampleRuns } from '../lib/event';
import { parsePass, passHash } from '../lib/evCheckin';
import { todayISO } from '../lib/format';

const r5 = sampleRuns(todayISO()).find((r) => r.id === 'r5')!;
const render = (hash: string) => renderToStaticMarkup(<SelfCheckIn pass={parsePass(hash)!} now={new Date(2026, 11, 5, 9, 0)} />);

describe('self check-in, on the attendee\'s phone', () => {
  it('the run, the day and one field: the phone number they registered with', () => {
    const html = render(passHash(r5, 1));
    for (const s of ['GCC · คอร์สอบรม', r5.name, 'วันที่ 1', r5.venue, 'เช็กอินเข้าอบรม', 'เบอร์มือถือที่ใช้สมัคร', 'type="tel"', 'ใช้อีเมลแทน', 'ถัดไป', 'สมัครหน้างาน'])
      expect(html, s).toContain(s);
    expect(html).toContain('080-000-0001'); // the sample number to try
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
});
