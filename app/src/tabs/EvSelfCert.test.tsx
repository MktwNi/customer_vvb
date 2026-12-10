/**
 * The attendee's certificate page (tabs/EvSelfCert.tsx; owner, Dec 10 2569: ลิงก์โหลดเอง): two plain steps, the
 * certificate as it prints, and the one button that keeps it.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Ask, Got, SelfCert } from './EvSelfCert';
import type { CcFound, CertDesk } from '../lib/evCertGive';

vi.mock('react-dom', async (orig) => ({ ...(await orig<typeof import('react-dom')>()), createPortal: (n: unknown) => n }));
const g = globalThis as { document?: unknown };
beforeAll(() => void (g.document = { body: {} }));
afterAll(() => void delete g.document);

const doc = { course: 'CFO พื้นฐาน', batch: 'รุ่นที่ 7', when: 'ระหว่างวันที่ 15–16 มกราคม 2570', where: 'ณ ห้องอบรม ก', issued: 'ให้ไว้ ณ วันที่ 16 มกราคม 2570', signers: [{ name: 'นายธนกร ใจกว้าง', title: 'กรรมการผู้จัดการ' }] };
const cert = (k: string, name: string, no: string, file = false) => ({ k, name, en: '', hours: 'รวม 12 ชั่วโมง', no, file });
const desk: CertDesk = { open: async () => ({ ok: false, error: 'offline' }), find: async () => ({ ok: false, error: 'offline' }), file: async () => ({ ok: false, error: 'offline' }) };
const got = (f: CcFound, src: 'sys' | 'file' = 'sys') => renderToStaticMarkup(<Got desk={desk} c="0811111111" f={f} src={src} onBack={() => {}} />);

describe('the attendee\'s certificate page', () => {
  it('opens with a word while it asks the team', () => {
    expect(renderToStaticMarkup(<SelfCert desk={desk} />)).toContain('กำลังเปิดหน้าใบประกาศ…');
  });
  it('step 1: the phone or e-mail registered; one not found says what to try', () => {
    const html = renderToStaticMarkup(<Ask busy={false} onFind={() => {}} />);
    for (const s of ['ดาวน์โหลดใบประกาศ', 'เบอร์มือถือที่ใช้ลงทะเบียน', 'ค้นหาใบประกาศ', 'ใบประกาศให้เฉพาะผู้ที่เข้าอบรมครบตามเกณฑ์']) expect(html, s).toContain(s);
    const miss = renderToStaticMarkup(<Ask miss="0899999999" busy={false} onFind={() => {}} />);
    expect(miss).toContain('ไม่พบใบประกาศของ 0899999999 ในรุ่นนี้');
    expect(miss).toContain('aria-invalid="true"');
  });
  it('step 2, made by the system: the certificate itself, its number, and บันทึกเป็น PDF with how', () => {
    const html = got({ certs: [cert('p1', 'นางสมหญิง ใจดี', 'CFO7-001')], doc });
    for (const s of ['พบใบประกาศของคุณ', 'นางสมหญิง ใจดี', 'เลขที่ CFO7-001 · รวม 12 ชั่วโมง', 'ประกาศนียบัตร', 'CFO พื้นฐาน', 'นายธนกร ใจกว้าง', 'บันทึกเป็น PDF', 'บันทึกเป็น PDF” แล้วกดบันทึก', 'ค้นหาด้วยเบอร์หรืออีเมลอื่น']) expect(html, s).toContain(s);
    expect(html).not.toContain('ดาวน์โหลด PDF');
  });
  it('a coordinator who registered several people with one e-mail: each certificate', () => {
    const html = got({ certs: [cert('p2', 'นายสมชาย ตั้งใจ', 'CFO7-002'), cert('p3', 'นางสาวรอคิว', 'CFO7-003')], doc });
    expect(html).toContain('พบใบประกาศ 2 ใบ');
    expect(html).toContain('ดาวน์โหลดของแต่ละคนได้ด้านล่าง');
    expect(html.match(/บันทึกเป็น PDF<\/button>/g)).toHaveLength(2);
  });
  it('made outside: the team\'s own PDF, loading first, then ดาวน์โหลด PDF', () => {
    const html = got({ certs: [cert('p1', 'นางสมหญิง ใจดี', 'CFO7-001', true)], doc }, 'file');
    expect(html).toContain('กำลังโหลดใบประกาศ…');
    expect(html).toMatch(/<button type="button" class="btn pri evs-go" disabled="">.*?ดาวน์โหลด PDF<\/button>/);
    expect(html).not.toContain('evc-page');
  });
});
