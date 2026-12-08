/**
 * คอร์สอบรม & Event, a system of its own (owner, Dec 2569: "ลองทำเข้า UAT ให้หน่อย"). The site shows no made-up runs (owner,
 * Dec 8 2569: "เอาออกทุกระบบ"): with none, one card that starts the first; the pages not kept yet are off the menu. The
 * designs on the sample runs (Event demo) stay tested, for the next step of those pages.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { Docs, Event, spanTh, whenWords } from './Event';
import { sampleRuns } from '../lib/event';
import { GccEngine } from '../lib/engine';
import { PREF } from '../lib/storage';
import { EV_DRAFT, EV_PAGES, evShown, type EvPage } from '../lib/systems';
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
const render = (demo = false) => renderToStaticMarkup(<AppProvider engine={new GccEngine()}><Event demo={demo} /></AppProvider>);

describe('คอร์สอบรม & Event', () => {
  it('has a page for every entry of its menu', () => {
    expect(EV_NAV.flatMap((g) => g.items.map((i) => i.ev)).sort()).toEqual([...EV_PAGES].sort());
  });
  const SEEN: Record<EvPage, string[]> = {
    dash: ['ภาพรวมคอร์สอบรม', 'รุ่นที่กำลังจะถึง', 'ต้องทำตอนนี้', 'จองห้องและอาหาร', 'เลยกำหนด'],
    batches: ['รุ่นอบรม', 'CFO พื้นฐาน รุ่น 5', 'CFO-B05', 'เปิดรับสมัคร'],
    cal: ['ปฏิทินอบรม', 'แผนงานทุกรุ่น', 'csx-g-grp'],
    checkin: ['เช็กอินวันงาน', 'QR เช็กอิน · วันที่ 1', 'เปิดจอ QR หน้าห้อง', 'ลองเป็นผู้เรียน', 'ยังไม่มา', 'คุณตัวอย่าง หนึ่ง', 'role="img"', 'ใช้แทนแบบฟอร์มลงทะเบียนวันอบรมเดิม', 'เอกสารหลังเช็กอิน', 'ดูรายการเอกสาร'],
    promo: ['แผนโปรโมต', 'ปิด Early bird', 'กำลังออกแบบ'],
    ads: ['แคมเปญและลิงก์สมัคร', 'utm_source=facebook'],
    people: ['ผู้เรียนทั้งหมด', 'คุณตัวอย่าง หนึ่ง'],
    leads: ['ส่งต่อฝ่ายขาย', 'ส่งใบเสนอราคา'],
    courses: ['หลักสูตรและแม่แบบ', 'แม่แบบแผนงานรุ่น', 'T-60'],
  };
  it('no run yet: every page is one card that starts the first, no sample anywhere; the pages not kept yet are off', () => {
    for (const p of EV_PAGES) {
      withPage(p);
      const html = render();
      expect(html, p).toContain('ยังไม่มีรุ่นอบรม');
      expect(html, p).toContain('สร้างรุ่นใหม่');
      for (const s of ['ข้อมูลตัวอย่าง', 'CFO พื้นฐาน รุ่น 5', 'คุณตัวอย่าง', 'utm_source']) expect(html, `${p} ${s}`).not.toContain(s);
    }
    expect(EV_DRAFT).toEqual(['ads', 'leads', 'courses']);
    for (const p of EV_DRAFT) expect(evShown(p)).toBe('dash');
    expect(evShown('promo')).toBe('promo');
  });
  for (const p of EV_PAGES)
    it(`${p}: the design on the sample runs (demo) shows, and says they are samples`, () => {
      withPage(p);
      const html = render(true);
      for (const s of SEEN[p]) expect(html, s).toContain(s);
      expect(html).toContain('ข้อมูลตัวอย่าง');
    });
  it('a run\'s เอกสาร: the documents an attendee gets after checking in, then when each document goes out', () => {
    const r5 = sampleRuns('2026-12-05').find((r) => r.id === 'r5')!;
    const html = renderToStaticMarkup(<Docs r={r5} today="2026-12-05" />);
    for (const s of ['เอกสารประกอบการบรรยาย', 'สไลด์บรรยาย ฉบับ PDF', 'เปิดได้ทันทีหลังเช็กอิน', 'ส่งทางอีเมลหลังจบอบรม', 'ดูหน้าที่ผู้เรียนเห็น', '#checkin=r5.1.', 'กำหนดส่งและวางเอกสาร', 'ลิงก์หลังเช็กอิน'])
      expect(html, s).toContain(s);
    expect(html.indexOf('เอกสารประกอบการบรรยาย')).toBeLessThan(html.indexOf('กำหนดส่งและวางเอกสาร'));
    expect(html).not.toContain('QR Workbook ติดโต๊ะ'); // the check-in page gives the workbook's link
  });
  it('says a run\'s days and how far they are', () => {
    expect(spanTh('2027-01-14', '2027-01-15')).toBe('14–15 ม.ค. 2570');
    expect(spanTh('2027-03-04', '2027-03-04')).toBe('4 มี.ค. 2570');
    expect(spanTh('2027-01-31', '2027-02-01').replace(/\u00a0/g, ' ')).toBe('31 ม.ค. – 1 ก.พ. 2570'); // day and month kept together (dmTh)
    expect(whenWords({ start: '2027-01-14', end: '2027-01-15' }, '2026-12-05')).toBe('อีก 40 วัน');
    expect(whenWords({ start: '2026-12-03', end: '2026-12-04' }, '2026-12-05')).toBe('จบไปแล้ว 1 วัน');
  });
});
