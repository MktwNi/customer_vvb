/**
 * The change report of a certificate-sheet save as markup (components/RegistryXlsx.tsx ChangeReport), from synthetic rows:
 * an unknown header is named as a warning and read from a real workbook (R10), the list keeps every row and does not cap
 * at 50 (R14), the rows sent to review are counted with each reason (R19), and the company count reads "ไม่สร้างบริษัทใหม่".
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import type { TgoRec } from '../lib/tgoSync';
import type { Dataset } from '../lib/types';
import { ChangeReport, RegistryXlsx, revertQuestion } from './RegistryXlsx';
import { ACTION_TH, SHEET, TGO_EDIT_REFUSED, readCertSheetFull, type CertLogEntry } from '../lib/registryXlsx';
import { xlsxBytes, type XSheet } from '../lib/xlsx';

const logRow = (over: Partial<CertLogEntry>): CertLogEntry => ({
  row: 2, action: 'queued', co: 1e12 + 1, gcc: 'NEW-1', company: 'บริษัท ทดสอบ จำกัด', cert: 'SYN-1', changes: [],
  email: { action: 'none', from: '', to: '' }, msg: 'ส่งไปรายการรอตรวจก่อนเข้าระบบ (เข้าทะเบียนเมื่อผู้ตรวจรับแล้ว)', ...over,
});

describe('the change report of a certificate-sheet save', () => {
  it('names an unknown header as a warning, and says the import does not read it', () => {
    const h = renderToStaticMarkup(<ChangeReport log={[]} warnings={['คอลัมน์แปลก']} />);
    expect(h).toContain('คอลัมน์ที่ไม่รู้จัก');
    expect(h).toContain('“คอลัมน์แปลก”');
    expect(h).toContain('ระบบไม่อ่านคอลัมน์เหล่านี้');
  });

  it('reads an unknown header from a real workbook, and no known extra column (the e-mail, its status) is unknown', async () => {
    const head = ['เลขที่ใบรับรอง', 'ชื่อองค์กร', 'วันที่อนุมัติ (พ.ศ.)', 'วันที่หมดอายุ (พ.ศ.)', 'รหัสบริษัท (GCC)', 'อีเมล', 'สถานะการค้นหาอีเมล', 'หมายเหตุการตรวจสอบอีเมล (ค้นเมื่อ 1 ม.ค. 2569)', 'คอลัมน์แปลก'];
    const sheet: XSheet = {
      name: SHEET, head, rows: [['SYN-U-1', 'บริษัท ทดสอบ หัวคอลัมน์ จำกัด', '01/02/2569', '31/01/2570', 'GCC-000001', 'a@example.test', 'พบ', 'ตรวจแล้ว', 'ค่าอะไรก็ได้']],
    };
    const r = await readCertSheetFull(await xlsxBytes([sheet]), SHEET);
    expect(r.unknown).toEqual(['คอลัมน์แปลก']);
    expect(r.lines).toHaveLength(1);
    expect([r.lines[0].gcc, r.lines[0].email, r.lines[0].emailSt]).toEqual(['GCC-000001', 'a@example.test', 'พบ']);
  });

  it('lists every row, not only the first 50, in a scrollable list', () => {
    const log = Array.from({ length: 60 }, (_, i) => logRow({ row: i + 2, cert: `SYN-${i}`, company: `บริษัท ทดสอบ ${i} จำกัด` }));
    const h = renderToStaticMarkup(<ChangeReport log={log} warnings={[]} />);
    expect((h.match(/role="listitem"/g) || []).length).toBe(60);
    expect(h).toContain('แถว 61 | รอตรวจก่อนเข้าระบบ');
    expect(h).toContain('ทุกแถวของชีต 60 แถว');
    expect(h).toContain('max-height:360px;overflow:auto');
    expect(h).not.toContain('และอีก');
  });

  it('counts the rows sent to review with each reason, and says the import creates no company', () => {
    const log = [
      logRow({ row: 2, action: 'review', msg: 'ไม่พบบริษัทในระบบ | ส่งไปรายการรอตรวจสอบจากไฟล์ชีต', reason: 'ไม่พบบริษัทในระบบ' }),
      logRow({ row: 3, action: 'review', msg: 'รหัส GCC ไม่พบในระบบ | ส่งไปรายการรอตรวจสอบจากไฟล์ชีต', reason: 'รหัส GCC ไม่พบในระบบ' }),
      logRow({ row: 4, action: 'review', msg: 'ไม่พบบริษัทในระบบ | ส่งไปรายการรอตรวจสอบจากไฟล์ชีต', reason: 'ไม่พบบริษัทในระบบ' }),
    ];
    const h = renderToStaticMarkup(<ChangeReport log={log} warnings={[]} />);
    expect(h).toContain('รอตรวจสอบจากไฟล์ชีต 3 แถว | ไม่พบบริษัทในระบบ 2 แถว | รหัส GCC ไม่พบในระบบ 1 แถว');
    expect(h).toContain('รอตรวจสอบจากไฟล์ชีต</span> 3');
    expect(h).toContain('ไม่สร้างบริษัทใหม่');
    expect(h).not.toContain('>บริษัทใหม่<');
  });
  it('calls the two lists that wait by their names on the page, also for a row that is in one already', () => {
    const log = [logRow({ row: 2, action: 'already queued' }), logRow({ row: 3, action: 'already in review' }), logRow({ row: 4, action: 'review' })];
    const h = renderToStaticMarkup(<ChangeReport log={log} warnings={[]} />);
    for (const [row, words] of [[2, 'อยู่ในรายการรอตรวจก่อนเข้าระบบแล้ว'], [3, 'อยู่ในรายการรอตรวจสอบจากไฟล์ชีตแล้ว'], [4, 'รอตรวจสอบจากไฟล์ชีต']] as const) {
      expect(h).toContain(`แถว ${row} | ${words}`);
      expect(h).toContain(`${words}</span> 1`);
    }
    expect([...Object.values(ACTION_TH), TGO_EDIT_REFUSED].join()).not.toContain('รายการ TGO'); // (no list has that name)
  });

  it('shows each changed field as the old value and the new one, and the e-mail decision: an added address with the value before and after, a kept one as it is (R8 v3)', () => {
    // v3: a filled e-mail is the company's old one followed by the new address; a kept one stays as the company has it
    const log = [
      logRow({
        row: 5, action: 'updated', gcc: 'GCC-000361', company: 'บริษัท ทดสอบ ห้า จำกัด', cert: 'SYN-5',
        changes: [{ field: 'ประเภทที่ 1 (%)', from: '60%', to: '50%' }, { field: 'สาขา/รหัสสาขา', from: '', to: '(65)' }],
        email: { action: 'filled', from: 'old@example.test', to: 'old@example.test | new@example.test' },
      }),
      logRow({ row: 6, co: 1e12 + 2, cert: 'SYN-6', email: { action: 'kept', from: 'old@example.test', to: 'old@example.test' } }),
    ];
    const h = renderToStaticMarkup(<ChangeReport log={log} warnings={[]} />);
    expect(h).toContain('ประเภทที่ 1 (%): เดิม 60% เป็น 50%');
    expect(h).toContain('สาขา/รหัสสาขา: เดิม ว่าง เป็น (65)');
    expect(h).toContain('เพิ่มอีเมล: เดิม old@example.test เป็น old@example.test | new@example.test');
    expect(h).toContain('มีอยู่แล้ว ไม่เพิ่ม: old@example.test');
    expect(h).toContain('เพิ่ม 1 | มีอยู่แล้ว 1');
    expect(h).toContain('GCC-000361 | บริษัท ทดสอบ ห้า จำกัด | เลขที่ใบรับรอง SYN-5');
  });
});

describe('the Excel card on the Update page', () => {
  const card = (base: Partial<Dataset> = {}, over: (e: GccEngine) => void = () => {}) => {
    const e = new GccEngine();
    e.store = memoryStore();
    e.base = { asOf: '2026-10-06', rows: [], certs: [], source: 'file', ...base } as unknown as Dataset;
    e.B = { companies: [], certs: [] } as unknown as GccEngine['B'];
    e.loading = false;
    over(e);
    return renderToStaticMarkup(<AppProvider engine={e}><RegistryXlsx /></AppProvider>);
  };
  const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
  /** What is on the card before its details are opened. */
  const face = (h: string) => text(h.split('<details')[0]);

  it('says when it is for, and has the two steps as buttons: export, then the edited file in; the blank template is a link', () => {
    const h = card();
    expect(face(h)).toContain('ใช้เมื่อต้องแก้หรือเพิ่มหลายใบพร้อมกัน');
    expect([...h.matchAll(/<button[^>]*class="([^"]*)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]])).toEqual([
      ['btn', 'ส่งออกข้อมูลปัจจุบัน'], ['btn', 'นำเข้าไฟล์ที่แก้แล้ว'], ['lnk', 'ดาวน์โหลดแม่แบบเปล่า'],
    ]);
  });
  it('says on its face what the team sees of it: new certificates wait for everyone, edits stay in this browser', () => {
    const t = face(card());
    expect(t).toContain('ใบใหม่ไปรอตรวจ');
    expect(t).toContain('เก็บไว้ในเบราว์เซอร์เครื่องนี้');
  });
  it('names the set this browser uses only when it is not the site\'s own, with the way back', () => {
    expect(face(card())).not.toContain('ข้อมูลจากไฟล์');
    expect(text(card())).not.toContain('กลับไปใช้ไฟล์ข้อมูลต้นฉบับของเว็บ');
    const t = text(card({ source: 'upload', fileName: 'ใบรับรองที่แก้.xlsx' }));
    expect(t).toContain('เครื่องนี้ใช้ข้อมูลจากไฟล์ ใบรับรองที่แก้.xlsx');
    expect(t).toContain('กลับไปใช้ไฟล์ข้อมูลต้นฉบับของเว็บ');
  });
  /** A save of this browser that queued one certificate, now `st`. */
  const saved = (st: TgoRec['st']) => (e: GccEngine) => {
    e.tgo = { x1: { st } as TgoRec };
    e.certImports = [{ at: '2026-12-28T03:00:00.000Z', fileName: 'a.xlsx', rids: ['x1'], coIds: [] }];
  };
  it('has the way back while a certificate of a save still waits, and not once every one is decided', () => {
    expect(text(card({}, saved('p')))).toContain('กลับไปใช้ไฟล์ข้อมูลต้นฉบับของเว็บ');
    expect(text(card({}, saved('a')))).not.toContain('กลับไปใช้ไฟล์ข้อมูลต้นฉบับของเว็บ');
  });
  it('shows the way back only to who can go all the way: with certificates waiting that takes the right to the customers too', () => {
    const without = (cap: string, more?: (e: GccEngine) => void) => text(card({ source: 'upload', fileName: 'ก.xlsx' }, (e) => {
      more?.(e);
      vi.spyOn(e, 'can').mockImplementation((c) => c !== cap);
    }));
    expect(without('set.data')).toContain('เครื่องนี้ใช้ข้อมูลจากไฟล์ ก.xlsx');
    expect(without('set.data')).not.toContain('กลับไปใช้');
    expect(without('edit.cust', saved('p'))).not.toContain('กลับไปใช้');
    expect(without('edit.cust')).toContain('กลับไปใช้');
  });
  it('asks before it goes back: what goes, from whose list, and what stays', () => {
    const q = revertQuestion({ own: true, waiting: 1234, team: true });
    expect(q).toMatch(/^กลับไปใช้ไฟล์ข้อมูลต้นฉบับของเว็บ\?/);
    expect(q).toContain('ใบรับรองที่แก้ด้วยไฟล์ Excel');
    expect(q).toContain('1,234 ใบ');
    expect(q).toContain('ของทั้งทีม');
    expect(q).toContain('ใบที่รับหรือไม่รับไปแล้วยังอยู่');
    // only what is so is said
    expect(revertQuestion({ own: false, waiting: 2, team: true })).not.toContain('แก้ด้วยไฟล์ Excel');
    expect(revertQuestion({ own: false, waiting: 2, team: false })).not.toContain('ทีม');
    expect(revertQuestion({ own: true, waiting: 0, team: true })).not.toContain('รอตรวจ');
  });
});
