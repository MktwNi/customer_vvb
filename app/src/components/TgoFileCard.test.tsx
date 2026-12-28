/**
 * The daily TGO file on the Update page (components/TgoFileCard.tsx) as markup: what the card says of the last file saved, and
 * the preview a person reads before saving one: how many certificates go in and how many wait, whose contacts it adds to and
 * what, and the numbers it leaves out. Every company, number and address is made up.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { TgoFileCard, TgoFilePreview } from './TgoFileCard';
import { GccEngine } from '../lib/engine';
import type { FilePlan, FileRow } from '../lib/tgoFile';

const row = (org: string, cert: string, ap = '2026-12-23'): FileRow => ({
  rowNo: 2, ct: null,
  it: { id: cert, cert, org, act: '', branch: '', prov: '', apBE: '', exBE: '', ap, ex: '2027-12-22', fy: 'FY27' },
});
const none = { phone: '', email: '', web: '', line: '', fb: '' };
const plan = (over: Partial<FilePlan> = {}): FilePlan => ({ read: 4784, known: 4780, accept: [], wait: [], contacts: [], doubt: [], ...over });
const full = plan({
  accept: [{ row: row('บริษัท ตัวอย่างหนึ่ง จำกัด', 'TGO CFO FY27-1'), co: 1 }, { row: row('บริษัท ตัวอย่างหนึ่ง จำกัด (สาขา 2)', 'TGO CFO FY27-2'), co: 1 }],
  wait: [row('บริษัท ยังไม่มีในระบบ จำกัด', 'TGO CFO FY27-3'), row('บริษัท ไม่มีวันที่ จำกัด', 'TGO CFO FY27-4', '')],
  contacts: [
    { co: 1, name: 'บริษัท ตัวอย่างหนึ่ง จำกัด', from: { ...none, phone: '02-000-1111', gone: [] }, to: { ...none, phone: '02-000-1111 | 02-000-1234', line: '@example' }, src: {}, f: ['phone', 'line'] },
    { co: 2, name: 'บริษัท ทดสอบสอง จำกัด', from: { ...none, gone: [] }, to: { ...none, phone: '02-000-2222', email: 'info@example.com', web: 'https://www.example.com', fb: 'https://www.facebook.com/example' }, src: {}, f: ['phone', 'email', 'web', 'fb'] },
  ],
  doubt: [{ kind: 'phone', v: '02-000-9999', names: ['บริษัท กขค จำกัด', 'บริษัท งจฉ จำกัด'] }],
});
/** The text a person reads, tags off. */
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ');
const preview = (p: FilePlan) => renderToStaticMarkup(<TgoFilePreview plan={p} />);

function card(over: (e: GccEngine) => void = () => {}) {
  const e = new GccEngine();
  over(e);
  return renderToStaticMarkup(<AppProvider engine={e}><TgoFileCard /></AppProvider>);
}

describe('the preview of a daily TGO file', () => {
  it('says how many certificates go in, how many wait for a person, and how many the system has', () => {
    const t = text(preview(full));
    expect(t).toContain('เข้าทะเบียนเลย 2 ใบ');
    expect(t).toContain('รอตรวจ 2 ใบ');
    expect(t).toContain('มีในระบบแล้ว 4,780 ใบ');
  });
  it('says how many companies get contacts, and how many of each kind', () => {
    const t = text(preview(full));
    expect(t).toContain('2 บริษัท');
    expect(t).toContain('เบอร์โทร 2');
    expect(t).toContain('อีเมล 1');
    expect(t).toContain('เว็บไซต์ 1');
    expect(t).toContain('LINE 1');
    expect(t).toContain('Facebook 1');
  });
  it('lists every certificate and every company under it, folded, with what each has now and will have', () => {
    const h = preview(full), t = text(h);
    expect((h.match(/<details/g) || []).length).toBe(4);
    expect(h).not.toMatch(/<details[^>]* open/);
    expect(t).toContain('TGO CFO FY27-1 · อนุมัติ 23 ธ.ค. 2569');
    expect(t).toContain('TGO CFO FY27-4 · ไม่มีวันที่อนุมัติ');
    expect(t).toContain('เบอร์โทร: เดิม 02-000-1111 เป็น 02-000-1111 | 02-000-1234');
    expect(t).toContain('LINE: @example');
    expect(t).toContain('อีเมล: info@example.com');
  });
  it('names the numbers it leaves out and the companies the file has them on', () => {
    const t = text(preview(full));
    expect(t).toContain('ดูเบอร์และอีเมลที่ไม่ใส่ 1 รายการ');
    expect(t).toContain('02-000-9999');
    expect(t).toContain('บริษัท กขค จำกัด · บริษัท งจฉ จำกัด');
  });
  it('leaves out the parts with nothing in them', () => {
    const h = preview(plan({ wait: full.wait }));
    expect((h.match(/<details/g) || []).length).toBe(1);
    expect(text(h)).not.toContain('ข้อมูลติดต่อ');
    const t = text(preview(plan({ contacts: [full.contacts[0]] })));
    expect(t).toContain('เบอร์โทร 1 LINE 1');
    expect(t).not.toContain('อีเมล');
  });
  it('says so when the file has nothing new', () => {
    const h = preview(plan({ known: 4784 }));
    expect(text(h)).toContain('ไม่มีอะไรใหม่ในไฟล์นี้ ข้อมูลในระบบครบแล้ว');
    expect(h).not.toContain('<details');
  });
  it('with nothing new it still lists the numbers it leaves out, and does not say the system has everything', () => {
    const t = text(preview(plan({ known: 4784, doubt: full.doubt })));
    expect(t).toContain('ไม่มีอะไรใหม่ในไฟล์นี้');
    expect(t).not.toContain('ครบแล้ว');
    expect(t).toContain('ดูเบอร์และอีเมลที่ไม่ใส่ 1 รายการ');
    expect(t).toContain('02-000-9999');
  });
  it('says so of a certificate without a number', () => {
    expect(text(preview(plan({ wait: [row('บริษัท ไม่มีเลขที่ จำกัด', '')] })))).toContain('บริษัท ไม่มีเลขที่ จำกัด ไม่มีเลขที่ใบรับรอง · อนุมัติ 23 ธ.ค. 2569');
  });
});

describe('the daily TGO file card', () => {
  it('says when it is for, that no file has been saved yet, and has one button, the page\'s main one', () => {
    const h = card();
    expect(text(h)).toContain('ใช้ทุกครั้งที่มีไฟล์รายชื่อใหม่จากเว็บ อบก.');
    expect(text(h)).toContain('ยังไม่เคยบันทึกไฟล์');
    expect([...h.matchAll(/<button[^>]*class="([^"]*)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]])).toEqual([['btn pri', 'เลือกไฟล์ประจำวัน']]);
  });
  it('says the last file\'s day, when and by whom it was saved, and what it did', () => {
    const t = text(card((e) => (e.tgoFile = { d: '2026-12-25', at: '2026-12-26T07:40:00Z', by: 'หมิว', a: 310, p: 113, c: 449 })));
    expect(t).toContain('ข้อมูลวันที่ 25 ธ.ค. 2569');
    expect(t).toMatch(/บันทึกเมื่อ 26 ธ.ค. 2569 \d\d:40 น. โดย หมิว/);
    expect(t).toContain('เข้าทะเบียน 310 ใบ · รอตรวจ 113 ใบ · ข้อมูลติดต่อ 449 บริษัท');
  });
  it('says where each contact goes: a number or an e-mail after the ones there, a web site, LINE or Facebook only into an empty field', () => {
    const t = text(card());
    expect(t).toContain('เบอร์โทรและอีเมลใส่ในช่องที่ว่างหรือต่อท้ายของเดิม');
    expect(t).toContain('เว็บไซต์ LINE และ Facebook ใส่เฉพาะช่องที่ว่าง');
  });
  it('says nothing was new when the last file added nothing', () => {
    const t = text(card((e) => (e.tgoFile = { d: '2026-12-25', at: '2026-12-26T07:40:00Z', by: '', a: 0, p: 0, c: 0 })));
    expect(t).toContain('ไม่มีอะไรใหม่');
    expect(t).not.toContain('โดย');
  });
});
