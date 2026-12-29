/**
 * The lists of Cashflow told in groups (components/CashGroups.tsx): one plain register on the card of the figures, as a
 * printed ledger, its groups told apart by a dark line, the size of their names and empty space. No band of colour (owner,
 * 29 Dec 2569: "ไม่ชอบที่คั่นด้วยสีแบบนี้เลยอ่ะครับ") and nothing of the kit every generated page has: a card a group, letter
 * circles, tags and pills in every row, grey boxes ("ไม่เอาเหมือน ai มาๆเลยครับ"). Made-up companies and amounts;
 * react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { CashView } from '../tabs/SalesCash';
import { ALL_CAPS, BUILTIN, type CapSet } from '../lib/caps';
import { GccEngine } from '../lib/engine';
import { emptySales, newDeal, type DealDoc, type PayLine, type SalesState } from '../lib/sales';
import { memoryStore } from '../lib/storage';
import type { Session } from '../lib/teamSync';

const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, wide: 1440 }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui } };
  };
  return { ...m, useApp };
});
vi.mock('./Sidebar', async (importOriginal) => ({ ...(await importOriginal<typeof import('./Sidebar')>()), useMedia: (q: string) => at.wide <= Number(/max-width: (\d+)px/.exec(q)?.[1]) }));

const TODAY = '2026-12-29', YEAR = '2569', AT = '2026-12-20T03:00:00.000Z';
beforeAll(() => void vi.stubEnv('TZ', 'Asia/Bangkok'));
afterAll(() => void vi.unstubAllEnvs());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T05:00:00Z`));
});
afterEach(() => {
  Object.assign(at, { ui: {}, wide: 1440 });
  vi.useRealTimers();
});

/** December 2569: two amounts received (one of them checked), one late, one to come, one cancelled after its check, and in
 *  November one more received; a job whose money has no day yet; three expenses, two of them paid. */
function tracker(): SalesState {
  const s = emptySales();
  s.pays = {};
  const job = (id: string, pays: Record<string, Partial<PayLine>>) => {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'Partner', resp: 'ทดสอบ', order: Object.keys(s.deals).length, forecast: 200000 }, 'ทดสอบ', AT);
    s.steps[`${id}/CLOSED DEAL`] = { d: '2026-11-03', n: 'YES' };
    for (const [k, l] of Object.entries(pays)) s.pays![`${id}/${k}`] = { amt: 0, pct: null, due: '', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: AT, by: 'ผู้บันทึก', ...l };
  };
  job('a', { PAY1: { amt: 43680, due: '2026-12-08', rcv: '2026-12-08' }, PAY2: { amt: 10000, due: '2026-11-08', rcv: '2026-11-08' } });
  job('b', { PAY1: { amt: 120000, due: '2026-12-15', rcv: '2026-12-15' } });
  job('c', { PAY1: { amt: 60000, due: '2026-12-10' } });
  job('d', { PAY1: { amt: 49000, due: '2026-12-30' } });
  job('e', { PAY1: { amt: 25000 } });
  s.pchk = {
    'b/PAY1': { s: 'ok', by: 'บัญชี', at: AT, amt: 120000, d: '2026-12-15', f: '' },
    'd/PAY9': { s: 'ok', by: 'บัญชี', at: AT, amt: 7000, d: '2026-12-05', f: '' },
  };
  s.exp = {
    'a/x1': { c: 'ค่าเดินทาง', amt: 3000, d: '2026-12-02', paid: '2026-12-02', by: 'ผู้บันทึก', at: AT },
    'a/x2': { c: 'ค่าแล็บ', amt: 1500, d: '2026-12-03', paid: '2026-12-04', by: 'ผู้บันทึก', at: AT },
    'b/x3': { c: 'ค่าที่พัก', amt: 900, d: '2026-12-05', by: 'ผู้บันทึก', at: AT },
  };
  return s;
}
const doc = (deal: string, id: string, p: Partial<DealDoc>): DealDoc => ({ id, deal, kind: 'quotation', name: `${id}.pdf`, mime: 'application/pdf', size: 1, fileId: 'F-' + id, docNo: '', docDate: '2026-11-01', amount: 200000, target: 'forecast', detected: 200000, basis: 'total', stage: 'QUOTATION', at: AT, by: 'ผู้บันทึก', ...p });
/** What some rows have besides: a's services and its quotation's number, b's receipt; c pays for three companies on one
 *  quotation; a's payment sent back with a note, November's changed after its check; an installment of 2570 on d. */
function more(s: SalesState) {
  s.deals.a.service = ['CFO', 'CFP'];
  s.docs['a/qa'] = doc('a', 'qa', { docNo: 'QT-2569-007' });
  s.docs['b/rb'] = doc('b', 'rb', { kind: 'receipt', docNo: 'RC-2569-015', docDate: '2026-12-15', amount: 120000, target: 'actual', stage: 'PAY1' });
  s.docs['c/qc'] = doc('c', 'qc', { docNo: 'QT-2569-052' });
  s.jqt = { c: { title: 'CFP Company C', at: AT, by: 'ผู้บันทึก' } };
  s.jqm = {};
  for (const id of ['c1', 'c2', 'c3']) {
    s.deals[id] = newDeal({ id, client: `Company ${id.toUpperCase()}`, year: YEAR, section: 'Partner', resp: 'ทดสอบ', order: 50 }, 'ทดสอบ', AT);
    s.jqm[`c/${id}`] = { share: null, pct: null, at: AT, by: 'ผู้บันทึก' };
  }
  s.pays['d/PAY2'] = { ...s.pays['d/PAY1'], amt: 1000, due: '2027-01-20' };
  s.pchk!['a/PAY1'] = { s: 'back', by: 'หัวหน้าบัญชี', at: AT, amt: 43680, d: '2026-12-08', f: '', note: 'ยอดในสลิปไม่ตรง | ช่วยดูอีกครั้ง' };
  s.pchk!['a/PAY2'] = { s: 'ok', by: 'หัวหน้าบัญชี', at: AT, amt: 9000, d: '2026-11-08', f: '' };
}
/** Cashflow of the year: December open unless said otherwise, read by an account that checks money. */
function page(ui: Partial<UIState> = {}, caps: CapSet = ALL_CAPS, set?: (s: SalesState) => void) {
  at.ui = { slYear: YEAR, slChkM: 11, ...ui };
  const e = new GccEngine(), url = 'https://script.google.com/macros/s/x/exec';
  e.store = memoryStore();
  e.loading = false;
  e.teamCfg = { url, key: '', seq: 0, mode: 'accounts', u: 'acc' };
  e.session = { url, u: 'acc', name: 'บัญชี', role: 'admin', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'r1', caps } as Session;
  e.sales = tracker();
  set?.(e.sales);
  return renderToStaticMarkup(<AppProvider engine={e}><CashView S={e.sales} today={TODAY} year={YEAR} /></AppProvider>).replace(/<!-- -->/g, '');
}

/** The elements whose opening tag holds `mark`, each with all that is in it. */
function parts(h: string, mark: string): string[] {
  return [...h.matchAll(new RegExp(`<(\\w+)[^>]*${mark}`, 'g'))].map((m) => {
    let depth = 0;
    for (const t of h.slice(m.index).matchAll(new RegExp(`<(/?)${m[1]}[ >]`, 'g'))) if (!(depth += t[1] ? -1 : 1)) return h.slice(m.index, m.index + t.index + t[0].length);
    return '';
  });
}
const words = (h: string) => h.replace(/<wbr\/>/g, '').replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim();
/** What only a reader is told, taken out: what the eye reads. */
const seen = (h: string) => words(h.replace(/<span class="sr-only">[^<]*<\/span>/g, ' '));
/** The card of the check, its list, and the list's groups: the table's bodies, or a section each where the columns have no room. */
const card = (h: string) => parts(h, 'id="mc-card"')[0] || '';
const table = (h: string) => parts(card(h), 'class="cg[ "]')[0] || '';
const groups = (h: string) => (table(h).startsWith('<table') ? parts(table(h), 'aria-labelledby="cg-').filter((x) => x.startsWith('<tbody')) : parts(card(h), 'class="cg-g"'));
const heads = (h: string) => groups(h).map((g) => seen(parts(g, 'class="cg-h"')[0]));
const rows = (h: string) => groups(h).map((g) => [...parts(g, 'class="cg-r"'), ...parts(g, 'class="cg-m"')].map(seen));
const rowsIn = (h: string) => rows(h).map((g) => g.length);
/** The tips of a row: what the words in it say more of when pointed at. */
const tips = (h: string) => [...h.matchAll(/ title="([^"]*)"/g)].map((m) => m[1].replace(/\u00a0/g, ' '));

/** The names of the boxes to tick, in their order. */
const boxesIn = (h: string) => [...h.matchAll(/<button[^>]*class="ckb mc-cb[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]);
const boxes = (h: string) => boxesIn(card(h));
/** The row of the columns' names. */
const names = (h: string) => /<thead[\s\S]*?<\/thead>/.exec(card(h))![0];

const DEC = ['เงินเข้าแล้ว 2 รายการ 163,680 ตรวจแล้ว 1 | รอตรวจ 1', 'เลยกำหนด 1 รายการ 60,000 ยังไม่ได้รับ', 'รอรับ 1 รายการ 49,000 ลูกค้ายังไม่จ่าย', 'ยกเลิกหลังตรวจ 1 รายการ 7,000 ไม่นับในยอด'];
const YEARS = ['พฤศจิกายน 2569 1 รายการ 10,000', 'ธันวาคม 2569 5 รายการ 272,680 รับแล้ว 163,680 | ยังไม่ได้รับ 109,000', 'ยังไม่กำหนดวันรับ 1 งาน 25,000 ไม่อยู่ในยอดปี'];

describe('ตรวจรับเงิน, its register', () => {
  it('a month: one table on the card of the figures, a body a group, its name, how many and its sum over its lines', () => {
    const h = page();
    expect(heads(h)).toEqual(DEC);
    expect(rowsIn(h)).toEqual([2, 1, 1, 1]);
    expect(card(h).match(/<table/g)).toHaveLength(1);
    // under the title, the figures and the tools, on the one card there is
    expect(card(h)).toMatch(/^<section class="cf-card mc-card"/);
    expect(card(h).match(/cf-card/g)).toHaveLength(1);
    for (const x of ['id="mc-t"', 'class="mc-figs"', 'aria-label="แสดงรายการ"']) expect(card(h).indexOf(x), x).toBeGreaterThan(0);
    for (const x of ['id="mc-t"', 'class="mc-figs"', 'aria-label="แสดงรายการ"']) expect(card(h).indexOf(x), x).toBeLessThan(card(h).indexOf('<table'));
  });
  it('the whole year: a group a month, then the money without a day', () => {
    expect(heads(page({ slChkM: 'y' }))).toEqual(YEARS);
  });
  it('a group goes by the name of its heading, and the table by the card\'s', () => {
    for (const h of [page(), page({ slChkM: 'y' })]) {
      expect(groups(h).length).toBeGreaterThan(2);
      const ids = groups(h).map((g) => {
        const id = /<h4 class="sl-sec-name" id="([^"]+)"/.exec(g)![1];
        expect(g.split('>')[0]).toContain(`aria-labelledby="${id}"`);
        // the head is the first of the group's rows, and the only one
        expect(g).toMatch(/^<tbody[^>]*><tr class="cg-h">/);
        expect(g.match(/class="cg-h"/g)).toHaveLength(1);
        return id;
      });
      expect(new Set(ids).size).toBe(ids.length);
      expect(table(h).split('>')[0]).toContain('aria-labelledby="mc-t"');
    }
  });
  it('the columns are named once, at the top, with the box that ticks every line', () => {
    const NAMES = ['ลูกค้า', 'งวด', 'ยอด (บาท)', 'วันที่', 'ผู้บันทึก / ผู้ดูแล', 'หลักฐาน', 'สถานะ'];
    const h = page(), thead = names(h);
    expect(card(h).match(/<thead/g)).toHaveLength(1);
    expect([...thead.matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => seen(m[1]))).toEqual(NAMES);
    expect(boxesIn(thead)).toEqual(['เลือกทุกรายการที่รอตรวจ']);
    // every row of the table fills those columns, no more and no less
    const cells = (tr: string) => [...tr.matchAll(/<t[dh]\b([^>]*)>/g)].reduce((n, m) => n + +(/colspan="(\d+)"/i.exec(m[1])?.[1] || 1), 0);
    expect(table(h).match(/<col[ /]/g)).toHaveLength(NAMES.length + 1);
    for (const g of [thead, ...groups(h), ...groups(page({ slChkM: 'y' }))]) for (const tr of g.split('<tr').slice(1)) expect(cells(tr), seen('<tr' + tr)).toBe(NAMES.length + 1);
  });
  it('for an account that only reads: no boxes to tick and nothing to press but the names', () => {
    const h = page({}, BUILTIN.viewer.c);
    expect(heads(h)).toEqual(DEC);
    expect(boxes(h)).toEqual([]);
    expect(boxes(page())).toHaveLength(2);
    expect(rows(h)[0]).toEqual(['Company A 1/2 43,680 รับ 8 ธ.ค. ผู้บันทึก ไม่มีไฟล์ รอตรวจ', 'Company B 1/1 120,000 รับ 15 ธ.ค. ผู้บันทึก ไม่มีไฟล์ ตรวจแล้ว']);
  });
  it('a sum says what it is to a reader: its column is far above it', () => {
    expect(words(parts(groups(page())[0], 'class="cg-h"')[0])).toBe('เงินเข้าแล้ว 2 รายการ รวม 163,680 บาท ตรวจแล้ว 1 | รอตรวจ 1');
  });
  it('with nothing to list, the card says so and has no table', () => {
    const h = page({ slChkM: 0 });
    expect(card(h)).toContain('class="cf-empty"');
    expect(card(h)).not.toMatch(/<table|class="cg/);
  });
  it('where the columns have no room, the same groups and lines one under another, with the month\'s buttons', () => {
    at.wide = 390;
    const h = page();
    expect(heads(h)).toEqual(['เงินเข้าแล้ว 163,680 2 รายการ | ตรวจแล้ว 1 | รอตรวจ 1', 'เลยกำหนด 60,000 1 รายการ | ยังไม่ได้รับ', 'รอรับ 49,000 1 รายการ | ลูกค้ายังไม่จ่าย', 'ยกเลิกหลังตรวจ 7,000 1 รายการ | ไม่นับในยอด']);
    expect(rowsIn(h)).toEqual([2, 1, 1, 1]);
    expect(card(h)).not.toContain('<table');
    expect(card(h)).toContain('ดาวน์โหลด Excel เดือนนี้');
    expect(heads(page({ slChkM: 'y' }))).toEqual(['พฤศจิกายน 2569 10,000 1 รายการ', 'ธันวาคม 2569 272,680 5 รายการ | รับแล้ว 163,680 | ยังไม่ได้รับ 109,000', 'ยังไม่กำหนดวันรับ 25,000 1 งาน | ไม่อยู่ในยอดปี']);
    for (const g of groups(h)) expect(g.split('>')[0]).toContain(`aria-labelledby="${/<h4 class="sl-sec-name" id="([^"]+)"/.exec(g)![1]}"`);
  });
});

describe('a line of it is plain words in one row', () => {
  it('on a computer: whose, which installment, how much, when, who, the evidence and how it stands, then what can be done', () => {
    expect(rows(page())).toEqual([
      ['Company A 1/2 43,680 รับ 8 ธ.ค. ผู้บันทึก ไม่มีไฟล์ รอตรวจ ตรวจแล้ว ส่งกลับแก้ไข', 'Company B 1/1 120,000 รับ 15 ธ.ค. ผู้บันทึก ไม่มีไฟล์ ตรวจแล้ว'],
      ['Company C 1/1 60,000 ครบกำหนด 10 ธ.ค. ทดสอบ เลยกำหนด 19 วัน'],
      ['Company D 1/1 49,000 ครบกำหนด 30 ธ.ค. ทดสอบ ถึงกำหนด 1 วัน'],
      ['Company D PAY9 7,000 รับ 5 ธ.ค. ยกเลิกหลังตรวจ รับทราบ'],
    ]);
  });
  it('on a phone: the name and the amount, the rest under them, how it stands with its buttons', () => {
    at.wide = 390;
    expect(rows(page())).toEqual([
      ['Company A 43,680 งวด 1/2 | รับ 8 ธ.ค. | ผู้บันทึก | ไม่มีไฟล์ รอตรวจ ตรวจแล้ว ส่งกลับแก้ไข', 'Company B 120,000 งวด 1/1 | รับ 15 ธ.ค. | ผู้บันทึก | ไม่มีไฟล์ ตรวจแล้ว'],
      ['Company C 60,000 งวด 1/1 | ครบกำหนด 10 ธ.ค. | ทดสอบ เลยกำหนด 19 วัน'],
      ['Company D 49,000 งวด 1/1 | ครบกำหนด 30 ธ.ค. | ทดสอบ ถึงกำหนด 1 วัน'],
      ['Company D 7,000 PAY9 | รับ 5 ธ.ค. บัญชี ตรวจไว้เมื่อ 20 ธ.ค. ที่ยอด 7,000 บาท รับ 5 ธ.ค. 2569 | ตอนนี้ไม่ได้นับเป็นเงินเข้าแล้ว ยกเลิกหลังตรวจ รับทราบ'],
    ]);
  });
  it('has nothing of the kit: no letter circles, no tags, no pills, no round signs, no boxes', () => {
    for (const wide of [1440, 1024, 390]) for (const ui of [{}, { slChkM: 'y' }, { slChkSide: 'out' }, { slChkSide: 'out', slChkM: 'y' }] as Partial<UIState>[]) {
      at.wide = wide;
      const list = groups(page(ui, ALL_CAPS, more)).join('');
      expect(list.length).toBeGreaterThan(500);
      expect(list).not.toMatch(/class="(?:[^"]* )?(?:co-ava|svts?|chip|cg-sign|mc-nbox|cf-card|st)(?: [^"]*)?"/);
    }
  });
  it('the services and the quotation\'s number stand after the name; what is out of the ordinary goes under it', () => {
    const h = page({}, ALL_CAPS, more), name = (g: number, i = 0) => seen(parts(groups(h)[g], 'class="cg-nm"')[i]);
    expect(name(0)).toBe('Company A CFO, CFP | QT-2569-007');
    expect(name(1)).toBe('Company C ใบเสนอราคาร่วม QT-2569-052 | 3 บริษัท');
    expect(name(2)).toBe('Company D ข้ามปี: งวด 2 อยู่ปี 2570');
    expect(parts(groups(h)[0], 'class="cg-u"')).toHaveLength(0);
    expect([1, 2].map((g) => parts(groups(h)[g], 'class="cg-u"').length)).toEqual([1, 1]);
  });
  it('what an accountant asks to be fixed is a line of text under it, as they wrote it', () => {
    for (const wide of [1440, 390]) {
      at.wide = wide;
      const h = page({}, ALL_CAPS, more), note = parts(groups(h)[0], 'class="cg-note"');
      expect(words(note[0])).toBe('สิ่งที่ต้องแก้ ยอดในสลิปไม่ตรง | ช่วยดูอีกครั้ง');
      // who asked, when, and of whom: when pointed at (the job's own page has it in words)
      expect(tips(note[0])).toEqual(['สิ่งที่ต้องแก้ จาก หัวหน้าบัญชี | 20 ธ.ค. | ส่งถึง ผู้บันทึก']);
    }
    at.wide = 1440;
    // a line without a note has no empty row under it (it would stand further from the next than the others)
    expect(parts(table(page()), 'class="cg-x"').map(words)).toEqual([expect.stringMatching(/^บัญชี ตรวจไว้เมื่อ 20 ธ.ค. ที่ยอด 7,000 บาท/)]);
    expect(parts(table(page({ slChkSide: 'out' })), 'class="cg-x"')).toHaveLength(0);
  });
  it('a line changed after its check says what changed; one cancelled says who had checked it, without its status again', () => {
    const y = groups(page({ slChkM: 'y' }, ALL_CAPS, more)), dec = groups(page({}, ALL_CAPS, more));
    expect(parts(y[0], 'class="cg-note"').map(words)).toEqual(['เปลี่ยนหลังตรวจ ยอดจาก 9,000 เป็น 10,000 บาท | หัวหน้าบัญชี ตรวจไว้เมื่อ 20 ธ.ค. ที่ยอด 9,000 บาท']);
    expect(parts(dec[3], 'class="cg-note"').map(words)).toEqual(['บัญชี ตรวจไว้เมื่อ 20 ธ.ค. ที่ยอด 7,000 บาท รับ 5 ธ.ค. 2569 | ตอนนี้ไม่ได้นับเป็นเงินเข้าแล้ว']);
  });
  it('the evidence: its file to open, by its number', () => {
    for (const wide of [1440, 390]) {
      at.wide = wide;
      const h = page({}, ALL_CAPS, more);
      expect(rows(h)[0][1]).toMatch(/ใบเสร็จ RC-2569-015/);
      expect(groups(h)[0]).toMatch(/<button type="button" class="lnk"[^>]*>(?:<[^>]+>)*ใบเสร็จ/);
    }
  });
  it('what left the row is told when it is pointed at: the whole name and หมวด, the step, what the amount is, the year, who checked it', () => {
    const h = page({}, ALL_CAPS, more), [a, b] = parts(groups(h)[0], 'class="cg-r"');
    expect(tips(a)).toEqual(['Company A | หมวด Partner | เปิดรายละเอียด', 'PAY1', 'บันทึกเอง', 'รับ 8 ธ.ค. 2569', 'บันทึกโดย ผู้บันทึก', 'ส่งกลับโดย หัวหน้าบัญชี 20 ธ.ค.']);
    expect(tips(b)).toContain('ใบเสร็จ | ลงวันที่ 15 ธ.ค.');
    expect(tips(parts(groups(page())[0], 'class="cg-r"')[1])).toContain('ตรวจโดย บัญชี 20 ธ.ค.');
  });
  it('leaves no bar at the end of a line where it turns over (components/Bits.tsx), on a computer or a phone', () => {
    const BAR = '<i aria-hidden="true">|</i>';
    for (const wide of [1440, 390]) for (const ui of [{}, { slChkM: 'y' }, { slChkSide: 'out' }, { slChkSide: 'out', slChkM: 'y' }] as Partial<UIState>[]) {
      at.wide = wide;
      // (what a person wrote in a note stays as they wrote it)
      const list = groups(page(ui, ALL_CAPS, more)).join('').replace(/<q>[\s\S]*?<\/q>/g, '');
      expect(list).toContain(BAR);
      expect(words(list.replaceAll(BAR, ''))).not.toContain('|');
    }
  });
});

describe('money without a day', () => {
  it('says what is to be done; how its amount comes about only where some of it is in', () => {
    const some = (s: SalesState) => void (s.deals.f = { ...newDeal({ id: 'f', client: 'Company F', year: YEAR, section: 'Partner', resp: 'ทดสอบ', order: 9, forecast: 250000 }, 'ทดสอบ', AT), actual: 100000 }, s.steps['f/CLOSED DEAL'] = { d: '2026-11-03', n: 'YES' });
    // the two groups at the end of a year: what is owed and has no day, then what came in on a day nobody wrote down
    const last = (wide: number) => ((at.wide = wide), rows(page({ slChkM: 'y' }, ALL_CAPS, some)).slice(-2));
    const [und, came] = last(1440);
    expect(und).toEqual(['Company E 1/1 25,000 ยังไม่กำหนด ทดสอบ กำหนดวันครบกำหนด', 'Company F Forecast 250,000 | รับแล้ว 100,000 ไม่มีแผน 150,000 ยังไม่กำหนด ทดสอบ ตั้งแผนชำระ']);
    expect(came).toEqual(['Company F Actual พิมพ์เอง ไม่มีขั้น PAY ที่ลงวันที่ ไม่มีแผน 100,000 ไม่ทราบวันที่รับ ทดสอบ รับแล้ว']);
    expect(last(390)[0][0]).toBe('Company E 25,000 งวด 1/1 | ยังไม่กำหนด | ทดสอบ กำหนดวันครบกำหนด');
  });
});

describe('what stands over the list', () => {
  it('the filter is flat tabs with their counts, as the tabs of the Sales Tracker', () => {
    const f = parts(card(page()), 'aria-label="แสดงรายการ"')[0];
    expect(f).toMatch(/^<div class="utabs /);
    expect(words(f)).toBe('ทั้งหมด 5 รอตรวจ 1 ตรวจแล้ว 1 ส่งกลับแก้ไข 0 รอรับ 1 เลยกำหนด 1');
    expect(f.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(parts(card(page({ slChkSide: 'out' })), 'aria-label="แสดงรายการเงินออก"')[0]).toMatch(/^<div class="utabs /);
  });
  it('how far the check has got, on one line over the bar: what the tabs count is not said twice, and nothing is explained', () => {
    const prog = (ui: Partial<UIState> = {}, caps: CapSet = ALL_CAPS) => words(parts(card(page(ui, caps)), 'class="mc-prog"')[0]);
    expect(prog()).toBe('บัญชีตรวจแล้ว 1 จาก 2 รายการ | 120,000 จาก 163,680 บาท รอตรวจในเดือนอื่น 1 รายการ | พ.ย.');
    expect(prog({ slChkM: 'y' })).toBe('บัญชีตรวจแล้ว 1 จาก 3 รายการ | 120,000 จาก 173,680 บาท');
    expect(prog({ slChkSide: 'out' })).toBe('บัญชีตรวจเงินออกแล้ว 0 จาก 2 รายการ | 0 จาก 4,500 บาท');
    // (who may not check is still told whose work it is)
    expect(prog({ slChkM: 'y' }, BUILTIN.viewer.c)).toBe('บัญชีตรวจแล้ว 1 จาก 3 รายการ | 120,000 จาก 173,680 บาท ฝ่ายบัญชีเป็นผู้ตรวจ | คุณดูสถานะได้อย่างเดียว');
  });
});

describe('the lines of a phone in a wider window (a tablet, where the columns have no room)', () => {
  it('still have the box that ticks every line, with its words, and one at each line that waits for its check', () => {
    const at1 = (wide: number, ui: Partial<UIState> = {}) => ((at.wide = wide), page(ui));
    const IN = ['เลือกทุกรายการที่รอตรวจ', 'เลือก Company A 43,680 บาท'];
    expect(boxes(at1(1440))).toEqual(IN);
    expect(card(at1(1080))).not.toContain('<table');
    expect(boxes(at1(1080))).toEqual(IN);
    expect(seen(parts(card(at1(1080)), 'class="cg-all"')[0])).toBe('เลือกทุกรายการที่รอตรวจ');
    expect(card(at1(1080, { slChkM: 0 }))).not.toContain('cg-all');
    // a phone as before: the money in is checked line by line, the money out may be ticked line by line
    expect(boxes(at1(760))).toEqual([]);
    expect([1440, 1080, 760].map((w) => boxes(at1(w, { slChkSide: 'out' })).length)).toEqual([3, 3, 2]);
  });
});

describe('ตรวจเงินออก, its register', () => {
  const NOTED = (s: SalesState) => void ((s.exp!['a/x1'].n = 'ค่าน้ำมันไประยอง'), (s.exp!['a/x2'].file = { name: 'bill-lab.pdf', mime: 'application/pdf', size: 1, fileId: 'F-x2' } as never));
  it('the same as the money in: one table, a body a group, a line in one row', () => {
    const h = page({ slChkSide: 'out' });
    expect(heads(h)).toEqual(['จ่ายแล้ว 2 รายการ 4,500 รอตรวจ 2', 'ค้างจ่าย 1 รายการ 900 ยังไม่ได้จ่าย ไม่นับในยอดจ่ายแล้ว']);
    expect(card(h)).toMatch(/^<section class="cf-card mc-card" id="mc-card" aria-labelledby="xo-t"/);
    expect(seen(names(h))).toBe('ลูกค้า ค่าใช้จ่าย ยอด (บาท) วันที่ ผู้บันทึก ใบเสร็จ สถานะ');
    expect(rows(h)).toEqual([
      ['Company A ค่าเดินทาง 3,000 จ่าย 2 ธ.ค. ผู้บันทึก ไม่มีไฟล์ รอตรวจ ตรวจแล้ว ส่งกลับแก้ไข', 'Company A ค่าแล็บ 1,500 จ่าย 4 ธ.ค. ผู้บันทึก ไม่มีไฟล์ รอตรวจ ตรวจแล้ว ส่งกลับแก้ไข'],
      ['Company B ค่าที่พัก 900 บิล 5 ธ.ค. ผู้บันทึก ไม่มีไฟล์ ค้างจ่าย 24 วัน'],
    ]);
    expect(heads(page({ slChkSide: 'out', slChkM: 'y' }))).toEqual(['ธันวาคม 2569 3 รายการ 5,400 จ่ายแล้ว 4,500 | ค้างจ่าย 900']);
  });
  it('the note on a bill goes under what it was for, and its file is there to open', () => {
    const [a, b] = rows(page({ slChkSide: 'out' }, ALL_CAPS, NOTED))[0];
    expect(a).toMatch(/^Company A ค่าเดินทาง ค่าน้ำมันไประยอง 3,000 /);
    expect(b).toMatch(/ ผู้บันทึก เปิดไฟล์ รอตรวจ /);
    expect(page({ slChkSide: 'out' }, ALL_CAPS, NOTED)).toContain('title="bill-lab.pdf"');
  });
  it('on a phone too', () => {
    at.wide = 390;
    const h = page({ slChkSide: 'out' }, ALL_CAPS, NOTED);
    expect(heads(h)).toEqual(['จ่ายแล้ว 4,500 2 รายการ | รอตรวจ 2', 'ค้างจ่าย 900 1 รายการ | ยังไม่ได้จ่าย ไม่นับในยอดจ่ายแล้ว']);
    expect(rows(h)[0]).toEqual([
      'Company A 3,000 ค่าเดินทาง | ค่าน้ำมันไประยอง | จ่าย 2 ธ.ค. | ผู้บันทึก | ไม่มีไฟล์ รอตรวจ ตรวจแล้ว ส่งกลับแก้ไข',
      'Company A 1,500 ค่าแล็บ | จ่าย 4 ธ.ค. | ผู้บันทึก | เปิดไฟล์ รอตรวจ ตรวจแล้ว ส่งกลับแก้ไข',
    ]);
  });
});
