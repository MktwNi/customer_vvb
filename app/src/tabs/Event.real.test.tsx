/**
 * คอร์สอบรม with the team's runs (owner, Dec 2569: "ทำต่อทั้งหมดได้เลย", then "งานทั้งหมดผมต้องการที่เป็นขั้นตอน ไม่รวบรัด
 * ขอให้เข้าใจง่าย เข้าถึงง่ายไม่รก"): once the team has a run, its pages show the team's runs and not the samples; a run
 * is made in four steps, prepared step by step to its day, and its check-ins come back to its pages.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { AppProvider } from '../state';
import { AssetPanel, Event, RunPage, type Ctx } from './Event';
import { AssetForm, NewRun, OrderForm, attendeeMiss } from './EventEdit';
import { ImportPanel } from './EvImport';
import { GccEngine } from '../lib/engine';
import { PREF } from '../lib/storage';
import { addDays, todayISO } from '../lib/format';
import { checkRecOf, checksOf, evData, giveKey, ordersCsv, seenKey, toEvVal, type EvVal, type RunRec } from '../lib/evStore';
import { PAY_TH, RUN_PLAN, type Order } from '../lib/event';
import { checkCsv, runPeople } from '../lib/evCheckin';
import type { CapId } from '../lib/caps';
import type { EvPage, EvTab } from '../lib/systems';

const TODAY = todayISO();
function withPage(p: EvPage) {
  const kept: Record<string, string> = { [PREF.ui]: JSON.stringify({ tab: 'event', sys: 'event', evPage: p }) };
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => kept[k] ?? null,
    setItem: (k: string, v: string) => void (kept[k] = v),
    removeItem: (k: string) => void delete kept[k],
  };
}
afterEach(() => void delete (globalThis as { localStorage?: unknown }).localStorage);

/** A browser with no team: it may do everything, as one person keeping their own runs. */
function team(start = addDays(TODAY, 30)) {
  const e = new GccEngine();
  const r = e.addRun({ course: 'cfo-basic', start, days: 2, time: '09:00–16:00', mode: 'onsite', venue: 'ห้องอบรม A', seats: 40, normal: 4000, early: 3600, earlyDays: 21, hours: 12 })!;
  return { e, r };
}
const order = (e: GccEngine, run: string, payer = 'บริษัท ทดสอบ จำกัด', phone = '0811111111') =>
  e.saveOrder(run, {
    payer, juristic: true, gcc: '', amount: 8000, pay: 'paid', src: '', consent: { course: true, news: false, sales: false },
    people: [{ name: 'สมชาย ใจดี', en: '', role: 'วิศวกร', table: 2, phone, pre: 'นาย' }, { name: 'สมหญิง ใจงาม', en: 'Somying', role: '', table: null, email: 'somying@example.com' }],
  })!;
/** Only these capabilities (an account of a team with roles). */
const only = (e: GccEngine, caps: CapId[]) => {
  e.can = (k: CapId) => caps.includes(k);
  return e;
};
const page = (e: GccEngine, p: EvPage, demo = false) => {
  withPage(p);
  return renderToStaticMarkup(<AppProvider engine={e}><Event demo={demo} /></AppProvider>);
};
function runPage(e: GccEngine, id: string, tab: EvTab, canEdit = true) {
  const d = evData(e.ev, TODAY);
  const ctx: Ctx = { today: TODAY, ...d, real: true, canEdit, openRun: () => {}, goPage: () => {}, pick: null };
  return renderToStaticMarkup(<AppProvider engine={e}><RunPage {...ctx} r={d.runs.find((x) => x.id === id)!} tab={tab} setTab={() => {}} /></AppProvider>);
}

describe('who opens คอร์สอบรม', () => {
  it('an account without ดูคอร์สอบรม gets a lock (its phones and e-mails are not for everyone); an admin of an old script, the way to update it', () => {
    expect(page(only(new GccEngine(), []), 'dash')).toContain('หน้านี้เปิดได้เฉพาะบัญชีที่มีสิทธิ์ ดูคอร์สอบรม');
    expect(page(only(new GccEngine(), ['set.users']), 'dash')).toContain('อัปเดตสคริปต์: คอร์สอบรม');
  });
  it('no run yet: no made-up runs, one card; สร้างรุ่นใหม่ for an account that may make one only', () => {
    const can = page(new GccEngine(), 'dash');
    expect(can).toContain('ยังไม่มีรุ่นอบรม');
    expect(can).toContain('สร้างรุ่นใหม่');
    expect(can).not.toContain('ข้อมูลตัวอย่าง');
    const view = page(only(new GccEngine(), ['ev.view']), 'dash');
    expect(view).toContain('ยังไม่มีรุ่นอบรม');
    expect(view).toContain('การสร้างรุ่นต้องมีสิทธิ์ แก้ไขคอร์สอบรม');
    expect(view).not.toContain('สร้างรุ่นใหม่');
    // the designs on the sample runs, as before
    expect(page(new GccEngine(), 'dash', true)).toContain('กด สร้างรุ่นใหม่ เพื่อเริ่มรุ่นจริง');
  });
});

describe('the team\'s runs in place of the samples', () => {
  it('ภาพรวม: the team\'s run, no sample number (leads, the funnel, where they came from)', () => {
    const { e } = team();
    const html = page(e, 'dash');
    for (const s of ['ภาพรวมคอร์สอบรม', 'CFO พื้นฐาน รุ่น 1', 'ห้องอบรม A', 'สร้างรุ่นใหม่']) expect(html, s).toContain(s);
    for (const s of ['ข้อมูลตัวอย่าง', 'Lead จากคอร์ส', 'จากคนเห็นโฆษณา', 'CFO พื้นฐาน รุ่น 5']) expect(html, s).not.toContain(s);
  });
  it('รุ่นอบรม: the run with its code and status; no button that does nothing', () => {
    const { e } = team();
    const html = page(e, 'batches');
    for (const s of ['CFO พื้นฐาน รุ่น 1', 'CFO-B01', 'ร่าง']) expect(html, s).toContain(s);
    expect(html).not.toContain('Clone');
  });
  it('the pages not kept yet are off: ภาพรวม opens in their place, no sample; the designs keep saying what they are', () => {
    const { e } = team();
    for (const p of ['ads', 'leads', 'courses'] as EvPage[]) {
      const html = page(e, p);
      expect(html, p).toContain('ภาพรวมคอร์สอบรม');
      expect(html, p).not.toContain('หน้านี้ยังเป็นตัวอย่าง');
      expect(page(e, p, true), p).toContain('หน้านี้ยังเป็นตัวอย่าง');
    }
    expect(page(e, 'promo')).not.toContain('หน้านี้ยังเป็นตัวอย่าง');
  });
  it('ผู้เรียนทั้งหมด: the team\'s attendees', () => {
    const { e, r } = team();
    order(e, r.id);
    const html = page(e, 'people');
    expect(html).toContain('สมชาย ใจดี');
    expect(html).not.toContain('คุณตัวอย่าง');
  });
});

describe('สร้างรุ่นใหม่', () => {
  it('four numbered steps, then what will be made; nothing saved until the place is in', () => {
    const e = new GccEngine();
    const html = renderToStaticMarkup(<AppProvider engine={e}><NewRun onClose={() => {}} onMade={() => {}} /></AppProvider>);
    for (const s of ['หลักสูตร', 'วันและเวลาอบรม', 'รูปแบบและสถานที่', 'ราคาต่อคน', 'CFO พื้นฐาน รุ่น 1', 'Checklist 21 งาน', 'ยังขาด: สถานที่', 'สร้างรุ่น (ร่าง)'])
      expect(html, s).toContain(s);
    expect(html).toMatch(/<button type="button" class="btn pri" disabled="">สร้างรุ่น \(ร่าง\)/);
    expect(e.evRuns()).toEqual([]);
  });
  it('the next number of the course', () => {
    const { e } = team();
    const html = renderToStaticMarkup(<AppProvider engine={e}><NewRun onClose={() => {}} onMade={() => {}} /></AppProvider>);
    expect(html).toContain('CFO พื้นฐาน รุ่น 2');
  });
});

describe('a run, step by step to its day', () => {
  it('ภาพรวม: the steps, the next one marked; หลังอบรม is the team\'s own (not the sample\'s), and no budget for a team\'s run', () => {
    const { e, r } = team();
    let html = runPage(e, r.id, 'ov');
    expect(html).toContain('เตรียมรุ่นนี้ทีละขั้น');
    expect(html).toMatch(/<li class="now" aria-current="step">.*?เปิดรับสมัคร/);
    expect(html).toContain('ทำแล้ว 1 จาก 6 ขั้น');
    expect(html).toMatch(/role="tab"[^>]*>หลังอบรม</);
    expect(html).toMatch(/role="tab"[^>]*>Checklist</);
    expect(html).not.toContain('ต้นทุนถึงวันนี้');
    e.updateRun(r.id, { status: 'open', mats: [{ id: 'm1', t: 'สไลด์', url: 'https://example.com/s.pdf', kind: 'slide', when: 'ci' }] });
    order(e, r.id);
    html = runPage(e, r.id, 'ov');
    expect(html).toContain('ทำแล้ว 4 จาก 6 ขั้น');
    expect(html).toMatch(/<li class="now" aria-current="step">.*?ซ้อมเช็กอินด้วยมือถือ/);
  });
  it('Checklist: the day of the plan, its date and what is left of it on one line, no bar left hanging where it has to break', () => {
    const { e, r } = team();
    const html = runPage(e, r.id, 'task');
    expect(html).toMatch(/<td><span class="bits ev-due"><span>T-1<\/span><span><i aria-hidden="true">\|<\/i>\d{1,2}\s[^<]+<\/span><span><i aria-hidden="true">\|<\/i><small>อีก \d+ วัน<\/small><\/span><\/span><\/td>/);
    // (the separator once had the class of the charts' rows: each stood on a line of its own, and a phone hid the charts)
    expect(html).not.toContain('ev-bar');
    // the run's status after its place and day: its own mark, no bar before it
    expect(html).toMatch(/อีก \d+ วัน <span class="st /);
  });
  it('ผู้สมัคร: empty, the way to add the first; then one row a payer, downloadable', () => {
    const { e, r } = team();
    let html = runPage(e, r.id, 'reg');
    expect(html).toContain('ยังไม่มีผู้สมัคร');
    expect(html).toContain('เพิ่มผู้สมัคร');
    order(e, r.id);
    html = runPage(e, r.id, 'reg');
    for (const s of ['บริษัท ทดสอบ จำกัด', '2 คน', 'ชำระแล้ว', 'ดาวน์โหลดรายชื่อ', 'เพิ่มผู้สมัคร']) expect(html, s).toContain(s);
    expect(runPage(e, r.id, 'reg', false)).not.toContain('เพิ่มผู้สมัคร');
  });
  it('ผู้สมัคร: นำเข้าจาก Excel beside เพิ่มผู้สมัคร, empty or not, for an account that may add', () => {
    const { e, r } = team();
    expect(runPage(e, r.id, 'reg')).toContain('นำเข้าจาก Excel');
    order(e, r.id);
    expect(runPage(e, r.id, 'reg')).toContain('นำเข้าจาก Excel');
    expect(runPage(e, r.id, 'reg', false)).not.toContain('นำเข้าจาก Excel');
  });
  it('เอกสาร: none yet says how to add one; then each with its link and when the attendee gets it', () => {
    const { e, r } = team();
    expect(runPage(e, r.id, 'doc')).toContain('ยังไม่มีเอกสาร');
    e.updateRun(r.id, { mats: [{ id: 'm1', t: 'สไลด์บรรยาย', url: 'https://drive.example.com/s', kind: 'slide', when: 'ci' }, { id: 'm2', t: 'แบบประเมิน', url: 'https://forms.example.com/x', kind: 'form', when: 'end' }] });
    const html = runPage(e, r.id, 'doc');
    for (const s of ['สไลด์บรรยาย', 'drive.example.com', 'เปิดได้ทันทีหลังเช็กอิน', 'แบบประเมิน', 'ส่งทางอีเมลหลังจบอบรม', 'แก้ไข', 'เอาออก']) expect(html, s).toContain(s);
    expect(html).not.toContain('กำหนดส่งและวางเอกสาร'); // the samples' made-up schedule
  });
  it('ตั้งค่ารุ่น: its status first, details, price, rehearsal, delete; read-only without แก้ไขคอร์สอบรม', () => {
    const { e, r } = team();
    const html = runPage(e, r.id, 'set');
    for (const s of ['สถานะรุ่น', 'ยังไม่เปิดรับสมัคร', 'ข้อมูลรุ่น', 'ราคาต่อคน', 'โหมดซ้อม', 'ลบรุ่น']) expect(html, s).toContain(s);
    expect(html.indexOf('สถานะรุ่น')).toBeLessThan(html.indexOf('ข้อมูลรุ่น'));
    const ro = runPage(only(e, ['ev.view']), r.id, 'set');
    expect(ro).toContain('บัญชีนี้ดูได้อย่างเดียว');
    expect(ro).toContain('<fieldset class="ev-fs" disabled="">');
    expect(ro).not.toContain('ลบรุ่น');
  });
  it('Checklist: each task ticked when done, by an account that may; no budget', () => {
    const { e, r } = team();
    let html = runPage(e, r.id, 'task');
    expect(html).toContain('ติ๊กช่องเมื่องานเสร็จ');
    expect(html).toContain('type="checkbox"');
    expect(html).not.toContain('งบประมาณ');
    e.setRunStep(r.id, '1.1', 1);
    html = runPage(e, r.id, 'task');
    expect(html).toMatch(/type="checkbox" aria-label="1.1 [^"]*" checked=""/);
    expect(html).not.toMatch(/type="checkbox" aria-label="1.2 [^"]*" checked=""/);
    expect(runPage(e, r.id, 'task', false)).not.toContain('type="checkbox"');
  });
  it('Checklist: one sheet, every phase a part of it, no card of its own, named by its heading, which counts what is done; its columns named for a reader', () => {
    const { e, r } = team();
    e.setRunStep(r.id, '1.1', 1);
    const html = runPage(e, r.id, 'task'), words = (h: string) => h.replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
    expect(html.match(/<div class="card ev-sheet">/g)).toHaveLength(1);
    const sheet = html.slice(html.indexOf('<div class="card ev-sheet">'));
    const parts = sheet.split('<section class="ev-part"').slice(1).map((x) => x.split('</section>')[0]);
    expect(parts).toHaveLength(RUN_PLAN.length);
    for (const x of parts) expect(x).not.toMatch(/class="(?:[^"]* )?card[ "]/);
    parts.forEach((x, i) => {
      const id = /<h3 class="ev-grp" id="([^"]+)">/.exec(x)![1], n = RUN_PLAN[i].steps.length;
      expect(words(/<h3[\s\S]*?<\/h3>/.exec(x)![0])).toBe(`${i + 1}. ${RUN_PLAN[i].name} เสร็จ ${i ? 0 : 1} จาก ${n}`);
      expect(x.split('>')[0]).toContain(`aria-labelledby="${id}"`);
      expect(/<table[^>]*>/.exec(x)![0]).toContain(`aria-labelledby="${id}"`);
      expect([...x.matchAll(/<th scope="col"><span class="sr-only">([^<]*)<\/span><\/th>/g)].map((m) => m[1])).toEqual(['งาน', 'ครบกำหนด', 'ผู้รับผิดชอบ', 'สถานะ']);
      expect(x.match(/<tr>/g)).toHaveLength(n + 1);
    });
    // the eye reads the columns' names once, at the top of the sheet
    expect(html.match(/<div class="ev-names" aria-hidden="true">/g)).toHaveLength(1);
    expect(sheet.indexOf('class="ev-names"')).toBeLessThan(sheet.indexOf('<section class="ev-part"'));
  });
  it('Checklist: few words a task: how late it is is said once, by its state; one still to come says the days left beside its day', () => {
    const { e, r } = team(addDays(TODAY, 30)); // T-60 was thirty days ago, T-1 is in twenty nine
    e.setRunStep(r.id, '1.1', 1);
    const html = runPage(e, r.id, 'task');
    const row = (w: string) => html.split('<tr>').find((x) => x.includes(`<span class="ev-wbs">${w}</span>`))!.replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<i aria-hidden="true">\|<\/i>/g, ' | ').replace(/<wbr\/>/g, '').replace(/<\/td><td>/g, ' ; ').replace(/<[^>]+>/g, '').replace(/[\s\u00a0]+/g, ' ').trim();
    expect(row('1.1')).toMatch(/ ; T-60 \| \d+ \S+ ; ฝ่ายจัดงาน ; เสร็จ$/);
    expect(row('1.4')).toMatch(/ ; T-46 \| \d+ \S+ ; ฝ่ายจัดงาน ; เลย 16 วัน$/);
    expect(row('3.2')).toMatch(/ ; T-1 \| \d+ \S+ \| อีก 29 วัน ; บัญชี ; ยังไม่เริ่ม$/);
  });
  it('การเข้าเรียน: from the check-ins, ขาด for a session gone by; the certificate line once the run is over', () => {
    const { e, r } = team(addDays(TODAY, -3)); // days 1 and 2 were three and two days ago
    order(e, r.id);
    const o = evData(e.ev, TODAY).orders[0];
    e.staffCheckIn(r.id, 1, 0, o.people[0].id!, o.people[0].name, '08:41');
    const html = runPage(e, r.id, 'att');
    for (const s of ['08:41', 'ขาด', 'วัน 1 เช้า', 'วัน 2 บ่าย', 'ผ่านเกณฑ์ 80%', 'ไม่ถึง 80%']) expect(html, s).toContain(s);
  });
});

describe('หลังอบรม of a team\'s run: who gets the certificate', () => {
  it('a tab of its own, after เอกสาร', () => {
    const { e, r } = team();
    const html = runPage(e, r.id, 'post');
    expect(html.indexOf('>เอกสาร<')).toBeLessThan(html.indexOf('>หลังอบรม<'));
    expect(html.indexOf('>หลังอบรม<')).toBeLessThan(html.indexOf('>Checklist<'));
  });
  it('before the run is over: the names to check ahead, nobody counted yet, nothing to download', () => {
    const { e, r } = team();
    order(e, r.id);
    const html = runPage(e, r.id, 'post');
    for (const s of ['หน้านี้บอกว่าใครได้ใบประกาศ', 'นับเมื่อจบอบรม', 'นาย สมชาย ใจดี', 'สมหญิง ใจงาม', 'Somying', 'รอจบอบรม', '0/4 ช่วง | 0 ชม.', 'ช่วงละ 3 ชม.']) expect(html, s).toContain(s);
    expect(html).not.toContain('ตัวอย่างจากรุ่น'); // not the sample
    // the two ways to make them: the signers can be set ahead; the list and the file wait for the run's end
    for (const s of ['ทำใบประกาศ', 'ก. พิมพ์จากระบบ', 'ตั้งผู้ลงนามและดูตัวอย่าง', 'ข. ทำเองแล้วแนบไฟล์', 'ดาวน์โหลดรายชื่อและแนบไฟล์ได้หลังจบอบรม']) expect(html, s).toContain(s);
    expect(html).toMatch(/<button type="button" class="btn sm" disabled="">.*?ดาวน์โหลดรายชื่อ<\/button>/);
    expect(html).toMatch(/<button type="button" class="btn sm" disabled="">.*?แนบไฟล์ PDF<\/button>/);
    expect(html).not.toMatch(/>พิมพ์ใบประกาศ</);
  });
  it('once over: who reached the line, the rest apart, and the list to download', () => {
    const { e, r } = team(addDays(TODAY, -3));
    order(e, r.id);
    const p = evData(e.ev, TODAY).orders[0].people;
    for (const [d, pt] of [[1, 0], [1, 1], [2, 0], [2, 1]] as const) e.staffCheckIn(r.id, d, pt, p[0].id!, p[0].name, '09:00');
    const html = runPage(e, r.id, 'post');
    for (const s of ['ได้ใบประกาศ', 'ไม่ถึงเกณฑ์', 'นาย สมชาย ใจดี', '4/4 ช่วง | 12 ชม.']) expect(html, s).toContain(s);
    expect(html).toMatch(/ได้ใบประกาศ.*?1.*?\/ 2 คน/);
    // ก. print from the system; ข. the list to make them outside, and the PDF to attach
    expect(html).toMatch(/<button type="button" class="btn sm">.*?พิมพ์ใบประกาศ<\/button>/);
    expect(html).toMatch(/<button type="button" class="btn sm">.*?ดาวน์โหลดรายชื่อ<\/button>/);
    expect(html).toMatch(/<button type="button" class="btn sm">.*?แนบไฟล์ PDF<\/button>/);
    expect(html).not.toContain('ตั้งผู้ลงนามและดูตัวอย่าง');
    expect(html).not.toContain('เปิดใบประกาศ'); // nothing attached yet
  });
  it('once a file is attached: when and what, a new one or none, and each person\'s certificate to open', async () => {
    const { e, r } = team(addDays(TODAY, -3));
    order(e, r.id);
    const p = evData(e.ev, TODAY).orders[0].people;
    for (const [d, pt] of [[1, 0], [1, 1], [2, 0], [2, 1]] as const) e.staffCheckIn(r.id, d, pt, p[0].id!, p[0].name, '09:00');
    await e.attachCertFile(r.id, Object.assign(new Blob(['%PDF-1.4']), { name: 'ใบประกาศจาก Canva.pdf' }), { pages: 1, map: { [p[0].id!]: 1 }, how: 'name' });
    const html = runPage(e, r.id, 'post');
    for (const s of ['แนบแล้ว', 'ใบประกาศจาก Canva.pdf | 1 ใบ จาก 1 หน้า', 'แนบไฟล์ใหม่', 'เอาไฟล์ออก', 'เปิดใบประกาศ']) expect(html, s).toContain(s);
    // an account that may only look: no attaching, the reason said
    const v = only(e, ['ev.view']);
    const ro = runPage(v, r.id, 'post', false);
    expect(ro).toContain('แนบได้เมื่อมีสิทธิ์ แก้ไขคอร์สอบรม');
    expect(ro).not.toContain('เอาไฟล์ออก');
    expect(html).not.toContain('สมหญิง ใจงาม'); // shown under ไม่ถึงเกณฑ์, not the first view
  });
  it('no registration yet: says where to add them', () => {
    const { e, r } = team();
    expect(runPage(e, r.id, 'post')).toContain('รุ่นนี้ยังไม่มีผู้สมัคร');
  });
});

describe('หลังอบรม: the attendees download their own certificate', () => {
  function over() {
    const { e, r } = team(addDays(TODAY, -3));
    order(e, r.id);
    const p = evData(e.ev, TODAY).orders[0].people;
    for (const [d, pt] of [[1, 0], [1, 1], [2, 0], [2, 1]] as const) e.staffCheckIn(r.id, d, pt, p[0].id!, p[0].name, '09:00');
    return { e, r, p };
  }
  it('before the run is over: what it does, in three steps, and when it opens', () => {
    const { e, r } = team();
    order(e, r.id);
    const html = runPage(e, r.id, 'post');
    for (const s of ['ให้ผู้เรียนโหลดใบประกาศเอง', 'ส่งลิงก์เดียวให้ทุกคน', 'เลือกใบที่ผู้เรียนจะได้', 'ดูได้ที่นี่ว่าใครเปิดดูใบของตัวเองแล้ว', 'เปิดได้หลังจบอบรม เมื่อรู้ว่าใครได้ใบประกาศ']) expect(html, s).toContain(s);
    expect(html).toMatch(/<button type="button" class="btn sm" disabled="">.*?เปิดลิงก์ให้ผู้เรียนโหลด<\/button>/);
  });
  it('once over, on no team: the link needs the team\'s script, and says so', () => {
    const { e, r } = over();
    const html = runPage(e, r.id, 'post');
    expect(html).toContain('เชื่อมต่อทีมก่อน (แท็บอัปเดตข้อมูล)');
    expect(html).toMatch(/disabled="">.*?เปิดลิงก์ให้ผู้เรียนโหลด<\/button>/);
  });
  it('open: which certificate and since when, the link with its QR and a message to send, who has looked; closed by an account that may', () => {
    const { e, r, p } = over();
    const put = (k: string, v: unknown) => (e.ev[k] = toEvVal(k, v) as EvVal);
    const rec = e.ev[r.id] as RunRec;
    put(r.id, { ...rec, cg: { on: true, src: 'sys', doc: { course: 'CFO พื้นฐาน', batch: 'รุ่นที่ 1', when: '', where: '', issued: '', signers: [] }, at: new Date().toISOString(), by: 'หัวหน้า' } });
    put(giveKey(r.id, p[0].id!), { h: ['abcdefghijklmnop'], name: 'นายสมชาย ใจดี', en: '', hours: 'รวม 12 ชั่วโมง', no: 'X-001' });
    let html = runPage(e, r.id, 'post');
    for (const s of ['เปิดอยู่', 'ใบที่ระบบทำ | 1 ใบ | เปิดเมื่อ', '0</b> จาก 1 คน เปิดดูใบประกาศแล้ว', 'คัดลอกข้อความส่งผู้เรียน', 'คัดลอกลิงก์', 'ปิดลิงก์', 'กำลังสร้าง QR']) expect(html, s).toContain(s);
    expect(html).not.toContain('ผู้เรียนเปิดดูแล้ว');
    put(seenKey(r.id, p[0].id!), { at: `${TODAY} 10:15` });
    html = runPage(e, r.id, 'post');
    expect(html).toContain('1</b> จาก 1 คน เปิดดูใบประกาศแล้ว');
    expect(html).toContain('ผู้เรียนเปิดดูแล้ว');
    const ro = runPage(only(e, ['ev.view']), r.id, 'post', false);
    expect(ro).toContain('เปิดอยู่');
    expect(ro).not.toContain('ปิดลิงก์');
  });
  it('closed after being open: says when, and opens again with the same link', () => {
    const { e, r } = over();
    const rec = e.ev[r.id] as RunRec;
    e.ev[r.id] = toEvVal(r.id, { ...rec, cg: { on: false, src: 'sys', doc: { course: '', batch: '', when: '', where: '', issued: '', signers: [] }, at: new Date().toISOString(), by: 'x' } }) as EvVal;
    const html = runPage(e, r.id, 'post');
    expect(html).toContain('ปิดลิงก์แล้ว');
    expect(html).toContain('เปิดลิงก์อีกครั้ง');
  });
});

describe('เช็กอินวันงาน of a team\'s run', () => {
  it('its QR (made from the run\'s secret), who has not come, and a word when this browser is on no team script', () => {
    const { e, r } = team(TODAY);
    order(e, r.id);
    const html = page(e, 'checkin');
    for (const s of ['เช็กอินวันงาน', r.name, 'กำลังสร้าง QR', 'ยังไม่มา', 'สมชาย ใจดี', 'เช็กอินให้', 'เครื่องนี้ยังไม่ได้เชื่อมสคริปต์ทีม']) expect(html, s).toContain(s);
    expect(html).not.toContain('ข้อมูลตัวอย่าง');
  });
  it('a check-in by the team shows as in, with who; it can be taken back', () => {
    const { e, r } = team(TODAY);
    order(e, r.id);
    const o = evData(e.ev, TODAY).orders[0];
    expect(e.staffCheckIn(r.id, 1, 0, o.people[0].id!, o.people[0].name, '08:30')).toBe(true);
    expect(e.staffCheckIn(r.id, 1, 0, o.people[0].id!, o.people[0].name, '08:31')).toBe(false); // once a session
    const html = page(e, 'checkin');
    expect(html).toContain('ทีมเช็กอินให้');
    expect(html).toContain('ยกเลิก');
    expect(html).toMatch(/มาแล้ว.*?1.*?\/ 2/);
  });
  it('the day\'s list as the old form\'s sheet: the attendee found by id, not by name', () => {
    const { e, r } = team(TODAY);
    order(e, r.id);
    const d = evData(e.ev, TODAY);
    const p = d.orders[0].people[0];
    e.staffCheckIn(r.id, 1, 0, p.id!, 'ชื่อที่เปลี่ยนไปแล้ว', '08:30');
    const csv = checkCsv(TODAY, true, '09:00–16:00', checksOf(e.ev, r.id, 1).map(checkRecOf), runPeople(evData(e.ev, TODAY).orders, r.id));
    expect(csv).toContain('"=""0811111111"""');
    expect(csv).toContain('บริษัท ทดสอบ จำกัด');
    expect(csv).toContain('ทีมเช็กอินให้');
  });
});

describe('ผู้สมัคร: each attendee findable at the door', () => {
  const other: Order[] = [{ id: 'o1', run: 'x', payer: 'บริษัท ก', juristic: true, gcc: '', amount: 0, pay: 'paid', src: '', consent: { course: true, news: false, sales: false }, people: [{ name: 'คนเดิม', en: '', role: '', table: null, phone: '0811111111', email: 'a@x.co' }] }];
  it('needs a name and a phone or an e-mail that reads', () => {
    expect(attendeeMiss({ name: '', phone: '', email: '' }, [], [])).toEqual(['ชื่อ - นามสกุล', 'เบอร์มือถือหรืออีเมล (ใช้ค้นหาตอนเช็กอิน)']);
    expect(attendeeMiss({ name: 'ก', phone: '0812', email: 'a@' }, [], [])).toEqual(['เบอร์มือถือ 9 หลักขึ้นไป', 'อีเมลให้ถูกต้อง']);
    expect(attendeeMiss({ name: 'ก', phone: '081-222-3333', email: '' }, [], [])).toEqual([]);
  });
  it('not a phone or e-mail someone else of the run has (the last 9 digits, as the script finds them), nor an earlier row\'s', () => {
    expect(attendeeMiss({ name: 'ใหม่', phone: '+66 81 111 1111', email: '' }, [], other)).toEqual(['เบอร์นี้ซ้ำกับ คนเดิม (บริษัท ก)']);
    expect(attendeeMiss({ name: 'ใหม่', phone: '', email: 'A@X.co' }, [], other)).toEqual(['อีเมลนี้ซ้ำกับ คนเดิม (บริษัท ก)']);
    expect(attendeeMiss({ name: 'ใหม่', phone: '0822222222', email: '' }, [{ name: 'แถวแรก', phone: '0822222222', email: '' }], [])).toEqual(['เบอร์นี้ซ้ำกับ แถวแรก']);
  });
  it('the form: who pays, the attendees, the payment, the consent; the amount follows the people until typed', () => {
    const { e, r } = team();
    const html = renderToStaticMarkup(<AppProvider engine={e}><OrderForm run={r.id} price={4000} hybrid={false} o={null} others={[]} onClose={() => {}} /></AppProvider>);
    for (const s of ['เพิ่มผู้สมัคร', 'ผู้จ่ายเงิน', 'ผู้เรียน 1 คน', 'เบอร์มือถือ', 'อีเมล', 'การชำระเงิน', 'ความยินยอม (PDPA)', '4,000 บาท × 1 คน', 'เพิ่มผู้สมัคร 1 คน']) expect(html, s).toContain(s);
    expect(html).not.toContain('เรียนออนไลน์'); // only for a hybrid run
  });
  it('the payment is the amount and whether it is paid: no invoice number, tax invoice, VAT or withholding tax', () => {
    const { e, r } = team();
    const html = renderToStaticMarkup(<AppProvider engine={e}><OrderForm run={r.id} price={4000} hybrid={false} o={null} others={[]} onClose={() => {}} /></AppProvider>);
    expect(html).toContain('ยอดเงิน (บาท)');
    expect(html).toContain('ชื่อบริษัท');
    for (const s of ['ใบแจ้งหนี้', 'ใบกำกับ', 'หัก ณ ที่จ่าย', 'VAT']) expect(html, s).not.toContain(s);
    expect([...html.matchAll(/<option value="(\w+)"/g)].map((m) => m[1])).toEqual(['reg', 'paid', 'wait', 'cancel']);
  });
  it('downloaded: one attendee a line, the amount on its first', () => {
    const { e, r } = team();
    order(e, r.id);
    const csv = ordersCsv(evData(e.ev, TODAY).orders, PAY_TH).split('\r\n');
    expect(csv).toHaveLength(3);
    expect(csv[1]).toContain('"นาย"');
    expect(csv[1]).toContain('8000');
    expect(csv[2]).not.toContain('8000');
    expect(csv[2]).toContain('somying@example.com');
    expect(csv[0]).toContain('ยอดเงิน (บาท)');
    expect(csv[0]).not.toContain('เลขเอกสาร');
  });
});

it('a run as kept carries its secret, never shown on its pages', () => {
  const { e, r } = team(TODAY);
  const ck = (e.ev[r.id] as RunRec).ck;
  for (const t of ['ov', 'reg', 'att', 'seat', 'doc', 'task', 'set'] as EvTab[]) expect(runPage(e, r.id, t), t).not.toContain(ck);
  expect(page(e, 'checkin')).not.toContain(ck);
});

describe('นำเข้าผู้สมัครจาก Excel', () => {
  it('opens on step 1: the file (Excel or CSV, the Google Form\'s answers as they are) and the template; nothing to add yet', () => {
    const { e, r } = team();
    const html = renderToStaticMarkup(<AppProvider engine={e}><ImportPanel run={r.id} price={4000} others={[]} onClose={() => {}} onDone={() => {}} /></AppProvider>);
    for (const s of ['นำเข้าผู้สมัครจาก Excel', 'เลือกไฟล์', 'Google Form', 'ดาวน์โหลดแบบฟอร์ม Excel', 'accept=".xlsx,.csv']) expect(html, s).toContain(s);
    expect(html).not.toContain('จับคู่คอลัมน์');
    expect(html).toMatch(/<button type="button" class="btn pri" disabled="">นำเข้า<\/button>/);
  });
  it('the ready rows are saved together: each order as one made by hand, with its attendees findable at the door', () => {
    const { e, r } = team();
    const made = e.saveOrders(r.id, [
      { payer: 'บริษัท เอ จำกัด', juristic: true, gcc: '', amount: 8000, pay: 'reg', src: '', consent: { course: true, news: false, sales: false },
        people: [{ name: 'ก หนึ่ง', role: '', en: '', table: null, phone: '0811111111' }, { name: 'ข สอง', role: '', en: '', table: null, email: 'b@x.co', pre: 'นาง' }] },
      { payer: 'ค สาม', juristic: false, gcc: '', amount: 4000, pay: 'reg', src: '', consent: { course: true, news: false, sales: false },
        people: [{ name: 'ค สาม', role: '', en: '', table: null, phone: '0833333333' }] },
    ]);
    expect(made.map((o) => [o.payer, o.people.length, o.pay])).toEqual([['บริษัท เอ จำกัด', 2, 'reg'], ['ค สาม', 1, 'reg']]);
    expect(made.every((o) => o.people.every((p) => !!p.id))).toBe(true);
    const { orders } = evData(e.ev, TODAY);
    expect(runPeople(orders, r.id).map((p) => p.name).sort()).toEqual(['ก หนึ่ง', 'ข สอง', 'ค สาม']);
    expect(only(e, ['ev.view']).saveOrders(r.id, [made[0]])).toEqual([]);
  });
});

describe('แผนโปรโมต of a team\'s run: its pieces from Brief to โพสต์แล้ว', () => {
  const piece = { title: 'Infographic เปิดรับสมัคร', kind: 'Infographic', ch: 'Facebook / IG', d: -45, stage: 'brief' as const };
  it('no piece yet: the usual set in a table with its days, to start from or add one at a time; no empty time line', () => {
    const { e } = team();
    const html = page(e, 'promo');
    expect(html).toContain('รุ่นนี้ยังไม่มีชิ้นงาน');
    expect(html).toContain('เริ่มจากชุดมาตรฐาน 8 ชิ้น');
    expect(html).toContain('เพิ่มทีละชิ้น');
    expect(html).toContain('T-45');
    expect(html).not.toContain('ไทม์ไลน์');
  });
  it('with pieces: the time line, then one row a piece by its day with its stage as every status of the site; a late one says so', () => {
    const { e, r } = team();
    e.saveAsset(r.id, piece);
    e.saveAsset(r.id, { ...piece, title: 'Story นับถอยหลัง', kind: 'Story', d: -7, stage: 'review', url: 'https://www.canva.com/design/a' });
    e.saveAsset(r.id, { ...piece, title: 'โพสต์แรก', d: -50, stage: 'posted' });
    const html = page(e, 'promo');
    expect(html).toContain('ไทม์ไลน์');
    for (const th of ['วันโพสต์', 'ชิ้นงาน', 'ช่องทาง', 'ขั้น', 'ไฟล์']) expect(html).toContain(`<th>${th}</th>`);
    const rows = html.split('<tr class="ev-click"').slice(1).map((x) => x.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
    expect(rows.map((x) => x.match(/(โพสต์แรก|Infographic เปิดรับสมัคร|Story นับถอยหลัง)/)?.[1])).toEqual(['โพสต์แรก', 'Infographic เปิดรับสมัคร', 'Story นับถอยหลัง']);
    expect(html).toContain('<span class="st todo">Brief</span>');
    expect(html).toContain('<span class="st wait">รออนุมัติ</span>');
    expect(html).toContain('<span class="st done">โพสต์แล้ว</span>');
    expect(html).toContain('เปิดไฟล์');
    expect(html).toContain('เลยมา 15 วัน');
    expect(html).toContain('เลยวันโพสต์');
    expect(html).toContain('กดแถวเพื่อเปิดดูรายละเอียดของชิ้นงาน ย้ายไปขั้นถัดไป แก้ไข หรือลบ');
    expect(html).toContain('เพิ่มชิ้นงาน');
    expect(html).not.toContain('Speaker card วิทยากร 2');
  });
  it('an account that only views: the pieces to open, no button to add or change them', () => {
    const { e, r } = team();
    e.saveAsset(r.id, piece);
    const html = page(only(e, ['ev.view']), 'promo');
    expect(html).toContain('Infographic เปิดรับสมัคร');
    expect(html).toContain('กดแถวเพื่อเปิดดูรายละเอียดของชิ้นงาน</p>');
    expect(html).not.toContain('เพิ่มชิ้นงาน');
  });
  it('no run yet: no sample pieces; the design on the sample run (demo) is read only', () => {
    expect(page(new GccEngine(), 'promo')).not.toContain('Speaker card วิทยากร 2');
    const html = page(new GccEngine(), 'promo', true);
    expect(html).toContain('Speaker card วิทยากร 2');
    expect(html).not.toContain('เพิ่มชิ้นงาน');
  });
  it('a piece opened: its stage among the five with the way on, when and where, its file and brief, who changed it; แก้ไข for an editor', () => {
    const { e, r } = team();
    const a = e.saveAsset(r.id, { ...piece, url: 'https://www.canva.com/design/a', note: 'ข้อความหลัก: เปิดรับสมัครรุ่น 1' })!;
    const run = evData(e.ev, TODAY).runs[0];
    const html = (x: typeof a, edit: boolean) => renderToStaticMarkup(<AppProvider engine={e}><AssetPanel a={x} r={run} late={15} real onClose={() => {}} onMove={edit ? () => {} : undefined} onEdit={edit ? () => {} : undefined} /></AppProvider>);
    const ed = html(a, true);
    expect(ed).toContain('aria-current="step"');
    expect(ed).toContain('ย้ายไป กำลังออกแบบ');
    expect(ed).toContain('T-45');
    expect(ed).toContain('เลยวันโพสต์มา 15 วัน');
    expect(ed).toContain('เปิดไฟล์ (www.canva.com)');
    expect(ed).toContain('ข้อความหลัก: เปิดรับสมัครรุ่น 1');
    expect(ed).toContain('แก้ไขล่าสุด');
    expect(ed).toContain('แก้ไขชิ้นงาน');
    const view = html(a, false);
    expect(view).not.toContain('ย้ายไป');
    expect(view).not.toContain('แก้ไขชิ้นงาน');
    expect(view).toContain('แก้ชิ้นงานได้เมื่อมีสิทธิ์ แก้ไขคอร์สอบรม');
    expect(html({ ...a, stage: 'posted', note: undefined }, true)).toContain('โพสต์แล้ว ครบทุกขั้น');
    expect(html({ ...a, note: undefined }, true)).toContain('ยังไม่มี Brief');
  });
  it('the form: four numbered steps; the day shown as days from the run; delete only for a piece that is there', () => {
    const { e, r } = team();
    const a = e.saveAsset(r.id, piece)!;
    const html = (x: typeof a | null) => renderToStaticMarkup(<AppProvider engine={e}><AssetForm run={r.id} start={r.start} a={x} onClose={() => {}} /></AppProvider>);
    const add = html(null);
    for (const t of ['ชิ้นงาน', 'ลงที่ไหน วันไหน', 'ถึงขั้นไหนแล้ว', 'ไฟล์และ Brief (ไม่บังคับ)']) expect(add).toContain(t);
    expect(add).toContain('T-14 | ก่อนวันอบรม 14 วัน');
    expect(add).toContain('ยังขาด: ชื่อชิ้นงาน');
    expect(add).not.toContain('ลบชิ้นงานนี้');
    const edit = html(a);
    expect(edit).toContain('แก้ไขชิ้นงาน');
    expect(edit).toContain('T-45 | ก่อนวันอบรม 45 วัน');
    expect(edit).toContain('ลบชิ้นงานนี้');
  });
});
