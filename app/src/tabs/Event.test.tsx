/**
 * คอร์สอบรม & Event, a system of its own on the UAT copy (owner, Dec 2569: "ลองทำเข้า UAT ให้หน่อย"): every page of its
 * menu shows, on the sample runs, and says they are samples.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { Event, spanTh, whenWords } from './Event';
import { GccEngine } from '../lib/engine';
import { PREF } from '../lib/storage';
import { EV_PAGES, type EvPage } from '../lib/systems';
import { EV_NAV } from '../components/Sidebar';

/** The page opened last, as this browser keeps it (state.tsx reads it when the app starts). */
function withPage(p: EvPage) {
  const kept: Record<string, string> = { [PREF.ui]: JSON.stringify({ tab: 'event', sys: 'event', evPage: p }) };
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => kept[k] ?? null,
    setItem: (k: string, v: string) => void (kept[k] = v),
    removeItem: (k: string) => void delete kept[k],
  };
}
afterEach(() => void delete (globalThis as { localStorage?: unknown }).localStorage);
const render = () => renderToStaticMarkup(<AppProvider engine={new GccEngine()}><Event /></AppProvider>);

describe('คอร์สอบรม & Event', () => {
  it('has a page for every entry of its menu', () => {
    expect(EV_NAV.flatMap((g) => g.items.map((i) => i.ev)).sort()).toEqual([...EV_PAGES].sort());
  });
  const SEEN: Record<EvPage, string[]> = {
    dash: ['ภาพรวมคอร์สอบรม', 'รุ่นที่กำลังจะถึง', 'ต้องทำตอนนี้', 'จองห้องและอาหาร', 'เลยกำหนด'],
    batches: ['รุ่นอบรม', 'CFO พื้นฐาน รุ่น 5', 'CFO-B05', 'เปิดรับสมัคร'],
    cal: ['ปฏิทินอบรม', 'แผนงานทุกรุ่น', 'csx-g-grp'],
    checkin: ['เช็กอินวันงาน', 'QR เช็กอิน · วันที่ 1', 'เปิดจอ QR หน้าห้อง', 'ลองเป็นผู้เรียน', 'ยังไม่มา', 'คุณตัวอย่าง หนึ่ง', 'role="img"'],
    promo: ['แผนโปรโมต', 'ปิด Early bird', 'กำลังออกแบบ'],
    ads: ['แคมเปญและลิงก์สมัคร', 'utm_source=facebook'],
    people: ['ผู้เรียนทั้งหมด', 'คุณตัวอย่าง หนึ่ง'],
    leads: ['ส่งต่อฝ่ายขาย', 'ส่งใบเสนอราคา'],
    courses: ['หลักสูตรและแม่แบบ', 'แม่แบบแผนงานรุ่น', 'T-60'],
  };
  for (const p of EV_PAGES)
    it(`${p}: shows its page on the sample runs, and says they are samples`, () => {
      withPage(p);
      const html = render();
      for (const s of SEEN[p]) expect(html, s).toContain(s);
      expect(html).toContain('ข้อมูลตัวอย่าง');
    });
  it('says a run\'s days and how far they are', () => {
    expect(spanTh('2027-01-14', '2027-01-15')).toBe('14–15 ม.ค. 2570');
    expect(spanTh('2027-03-04', '2027-03-04')).toBe('4 มี.ค. 2570');
    expect(spanTh('2027-01-31', '2027-02-01').replace(/\u00a0/g, ' ')).toBe('31 ม.ค. – 1 ก.พ. 2570'); // day and month kept together (dmTh)
    expect(whenWords({ start: '2027-01-14', end: '2027-01-15' }, '2026-12-05')).toBe('อีก 40 วัน');
    expect(whenWords({ start: '2026-12-03', end: '2026-12-04' }, '2026-12-05')).toBe('จบไปแล้ว 1 วัน');
  });
});
