/**
 * The check-in poster at the door (tabs/EvPoster.tsx): one A4 page that is also the door screen. The run, its day and
 * place, the QR in GCC green with the GCC mark on the tree, the three steps, and when the QR works.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DoorPoster } from './EvPoster';
import { QR_GREEN } from '../components/QrCode';

const html = (twoParts: boolean) =>
  renderToStaticMarkup(<DoorPoster name="CFO พื้นฐาน รุ่น 5" venue="โรงแรมตัวอย่าง ห้อง A" day={2} date="2027-01-16" link="https://x.test/#checkin=r5.2.abcdefg" twoParts={twoParts} />);
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the door poster', () => {
  it('says what, when and where, and what to do in 3 steps', () => {
    const t = text(html(false));
    for (const s of ['Global Carbon Corporation', 'คอร์สอบรม', 'เช็กอินเข้าอบรม · วันที่ 2', 'CFO พื้นฐาน รุ่น 5', '16 ม.ค. 2570 · โรงแรมตัวอย่าง ห้อง A',
      'สแกนเพื่อเช็กอิน', 'สแกน QR', 'กรอกเบอร์หรืออีเมล', 'รับเอกสาร', 'QR นี้ใช้ได้เฉพาะ 16 ม.ค. 2570 เวลา 07:00–17:30 น.'])
      expect(t).toContain(s);
    expect(t).not.toContain('รอบบ่าย');
  });
  it('a day in two parts: scan again after lunch', () => {
    expect(text(html(true))).toContain('รอบบ่ายสแกนอีกครั้งหลังพักเที่ยง');
  });
  it('the QR in GCC green with the GCC mark, labelled for screen readers, on the tree', () => {
    const h = html(false);
    expect(h).toContain('aria-label="QR เช็กอิน CFO พื้นฐาน รุ่น 5 วันที่ 2"');
    expect(h).toContain(`fill="${QR_GREEN}"`);
    expect(h).toMatch(/<image href="[^"]*gcc-mark[^"]*"/);
    expect(h).toContain('class="evp-art"');
  });
});
