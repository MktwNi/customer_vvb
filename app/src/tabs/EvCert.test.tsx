/**
 * ใบประกาศ to print (tabs/EvCert.tsx; owner, Dec 10 2569: "ทำต่อได้เลยครับ"): one formal A4 landscape page a person who
 * passed, signed by the people kept on the run, set and printed in three plain steps.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state';
import { CertPage, CertScreen } from './EvCert';
import { CertAttach, CertView } from './EvCertFile';
import { GccEngine } from '../lib/engine';
import { addDays, todayISO } from '../lib/format';
import { attendRows, certDocs, passes } from '../lib/evCert';
import { evData, type RunRec } from '../lib/evStore';
import type { CapId } from '../lib/caps';

// the screen is drawn over the page (a portal into the page's body); here, in place
vi.mock('react-dom', async (orig) => ({ ...(await orig<typeof import('react-dom')>()), createPortal: (n: unknown) => n }));
const g = globalThis as { document?: unknown };
beforeAll(() => void (g.document = { body: {} }));
afterAll(() => void delete g.document);

const TODAY = todayISO();
const SIGN = [{ name: 'นายธนกร ใจกว้าง', title: 'กรรมการผู้จัดการ' }, { name: 'ดร.ปิยะ รักษ์โลก', title: 'วิทยากร' }];
/** A two-day run of 12 hours that started `ago` days ago; two attendees, the first at every session. */
function run(ago = 3) {
  const e = new GccEngine();
  const r0 = e.addRun({ course: 'cfo-basic', start: addDays(TODAY, -ago), days: 2, time: '09:00–16:00', mode: 'onsite', venue: 'ห้องอบรม A', seats: 40, normal: 4000, early: 0, earlyDays: 0, hours: 12 })!;
  e.saveOrder(r0.id, {
    payer: 'บริษัท ทดสอบ จำกัด', juristic: true, gcc: '', amount: 8000, pay: 'paid', src: '', consent: { course: true, news: false, sales: false },
    people: [
      { name: 'สมชาย ใจดี', en: 'Somchai Jaidee', role: '', table: null, phone: '0811111111', pre: 'นาย' },
      { name: 'สมหญิง ใจงาม', en: '', role: '', table: null, email: 'somying@example.com', pre: 'นางสาว' },
    ],
  });
  const p = evData(e.ev, TODAY).orders[0].people;
  if (ago > 0) for (const [d, pt] of [[1, 0], [1, 1], [2, 0], [2, 1]] as const) e.staffCheckIn(r0.id, d, pt, p[0].id!, p[0].name, '09:00');
  return { e, id: r0.id };
}
function screen(e: GccEngine, id: string) {
  const d = evData(e.ev, TODAY);
  const r = d.runs.find((x) => x.id === id)!;
  const over = TODAY > r.end;
  const rows = attendRows(e.ev, r, d.orders.filter((o) => o.run === id), TODAY);
  return renderToStaticMarkup(
    <AppProvider engine={e}>
      <CertScreen r={r} rec={e.ev[id] as RunRec} rows={over ? rows.filter((x) => passes(r, x, TODAY)) : rows} over={over} onClose={() => {}} />
    </AppProvider>,
  );
}
const only = (e: GccEngine, caps: CapId[]) => ((e.can = (k: CapId) => caps.includes(k)), e);

describe('the certificate page', () => {
  it('GCC, the title, the name as confirmed, the course and run, days, place, hours, the day given, the signers and its number', () => {
    const { e, id } = run();
    const d = evData(e.ev, TODAY);
    const r = d.runs.find((x) => x.id === id)!;
    const ok = attendRows(e.ev, r, d.orders, TODAY).filter((x) => passes(r, x, TODAY));
    const html = renderToStaticMarkup(<CertPage d={certDocs(r, ok, SIGN)[0]} />);
    for (const s of [
      'บริษัท โกลบอล คาร์บอน คอร์ปอเรชั่น จำกัด', 'Global Carbon Corporation', 'ประกาศนียบัตร', 'Certificate of Completion', 'ขอมอบประกาศนียบัตรฉบับนี้เพื่อแสดงว่า',
      'นายสมชาย ใจดี', 'Somchai Jaidee', 'ได้ผ่านการอบรมหลักสูตร', 'CFO พื้นฐาน', 'รุ่นที่ 1', 'ณ ห้องอบรม A รวม 12 ชั่วโมง', 'ให้ไว้ ณ วันที่',
      '(นายธนกร ใจกว้าง)', 'กรรมการผู้จัดการ', '(ดร.ปิยะ รักษ์โลก)', 'วิทยากร', 'เลขที่ CFO-B01-001',
    ]) expect(html, s).toContain(s);
  });
});

describe('the screen to set the signers and print', () => {
  it('once the run is over: three steps, everyone who passed or one person, and print once a signer is in', () => {
    const { e, id } = run();
    let html = screen(e, id);
    for (const s of ['ใบประกาศ', '1 คนที่ได้ใบประกาศ', 'ผู้ลงนาม', 'ผู้ลงนามคนที่ 1', 'เพิ่มผู้ลงนามคนที่ 2', 'ใบของใคร', 'ทุกคนที่ได้ใบประกาศ (1 ใบ)', 'พิมพ์', 'เลือกกระดาษ A4 แนวนอน', 'ยังขาด: ชื่อผู้ลงนามอย่างน้อย 1 คน'])
      expect(html, s).toContain(s);
    expect(html).toMatch(/<option value="[^"]+">นายสมชาย ใจดี<\/option>/);
    expect(html).not.toContain('สมหญิง ใจงาม'); // did not pass
    expect(html).toMatch(/<button type="button" class="btn pri" disabled="">.*?พิมพ์ใบประกาศ 1 ใบ/);
    expect(e.updateRun(id, { sign: SIGN })).toBe(true);
    html = screen(e, id);
    expect(html).toMatch(/<button type="button" class="btn pri">.*?พิมพ์ใบประกาศ 1 ใบ/);
    for (const s of ['value="นายธนกร ใจกว้าง"', 'value="วิทยากร"', 'บันทึกไว้กับรุ่นนี้แล้ว', '(นายธนกร ใจกว้าง)']) expect(html, s).toContain(s);
    expect(html).not.toContain('เพิ่มผู้ลงนามคนที่ 3'); // two at most
    expect(html.match(/class="evc-page"/g)).toHaveLength(1);
  });
  it('a new run starts from the last run\'s signers, says so, and asks to save them', () => {
    const { e, id } = run(-20);
    const old = e.addRun({ course: 'cfo-basic', start: addDays(TODAY, -60), days: 1, time: '09:00–16:00', mode: 'onsite', venue: 'ห้อง B', seats: 40, normal: 4000, early: 0, earlyDays: 0, hours: 6 })!;
    expect(e.updateRun(old.id, { sign: SIGN })).toBe(true);
    const html = screen(e, id);
    for (const s of ['ใช้ผู้ลงนามจากรุ่นก่อน', 'value="นายธนกร ใจกว้าง"', 'บันทึกผู้ลงนาม']) expect(html, s).toContain(s);
  });
  it('before the run is over: one page as a sample with the run\'s hours, nothing prints yet', () => {
    const { e, id } = run(-20);
    e.updateRun(id, { sign: SIGN.slice(0, 1) });
    const html = screen(e, id);
    for (const s of ['ตัวอย่าง ยังไม่จบอบรม', 'แสดงใบแรกเป็นตัวอย่าง', 'พิมพ์ได้หลังจบอบรม', 'นายสมชาย ใจดี', 'รวม 12 ชั่วโมง']) expect(html, s).toContain(s);
    expect(html.match(/class="evc-page"/g)).toHaveLength(1);
    expect(html).toMatch(/<button type="button" class="btn pri" disabled="">/);
    expect(html).not.toContain('<select');
  });
  it('an account that only views: the signers to read, no fields; none yet says who adds them', () => {
    const { e, id } = run();
    let html = screen(only(e, ['ev.view']), id);
    expect(html).toContain('ยังไม่มีผู้ลงนาม ผู้ที่มีสิทธิ์ แก้ไขคอร์สอบรม ใส่ให้ได้ที่หน้านี้');
    expect(html).not.toContain('<input');
    const { e: e2, id: id2 } = run();
    e2.updateRun(id2, { sign: SIGN });
    html = screen(only(e2, ['ev.view']), id2);
    expect(html).toContain('<b>นายธนกร ใจกว้าง</b>');
    expect(html).not.toContain('<input');
    expect(html).toMatch(/<button type="button" class="btn pri">.*?พิมพ์ใบประกาศ 1 ใบ/);
  });
});

describe('the certificates made outside, attached as one PDF', () => {
  it('three steps; nothing to attach until a file is chosen and read', () => {
    const { e, id } = run();
    const d = evData(e.ev, TODAY);
    const r = d.runs.find((x) => x.id === id)!;
    const ok = attendRows(e.ev, r, d.orders, TODAY).filter((x) => passes(r, x, TODAY));
    const html = renderToStaticMarkup(<AppProvider engine={e}><CertAttach rec={e.ev[id] as RunRec} rows={ok} onList={() => {}} onClose={() => {}} /></AppProvider>);
    for (const s of ['แนบไฟล์ใบประกาศ', 'เลือกไฟล์ PDF', 'Canva (Bulk create) หรือ Word (Mail merge)', 'ไฟล์รายชื่อ', '1 คน 1 หน้า เรียงตามรายชื่อ', 'ตรวจว่าแต่ละหน้าเป็นของใคร', 'เลือกไฟล์ก่อน ระบบจะอ่านชื่อในแต่ละหน้าให้', 'ไฟล์เก็บใน Google Drive ของทีม'])
      expect(html, s).toContain(s);
    expect(html).toContain('accept="application/pdf,.pdf"');
    expect(html).toMatch(/<button type="button" class="btn pri" disabled="">แนบไฟล์ใบประกาศ<\/button>/);
    expect(html).not.toContain('ไฟล์ใหม่จะใช้แทนไฟล์เดิม');
  });
  it('one person\'s certificate opens from the file: its page, to download alone or the whole file', async () => {
    const { e, id } = run();
    await e.attachCertFile(id, Object.assign(new Blob(['%PDF-1.4']), { name: 'canva.pdf' }), { pages: 2, map: { x: 2 }, how: 'order' });
    const html = renderToStaticMarkup(<AppProvider engine={e}><CertView rec={e.ev[id] as RunRec} row={{ k: 'x', name: 'นาย สมชาย ใจดี' }} onClose={() => {}} /></AppProvider>);
    for (const s of ['นาย สมชาย ใจดี', 'ใบประกาศจากไฟล์ที่แนบ · หน้า 2 จาก 2', 'กำลังเปิดไฟล์…', 'ดาวน์โหลดใบนี้ (PDF)', 'ดาวน์โหลดทั้งไฟล์', 'จับคู่ตามลำดับรายชื่อ']) expect(html, s).toContain(s);
  });
});
