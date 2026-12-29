import { describe, expect, it } from 'vitest';
import { emptySales, filterDeals, newDeal, normSalesFilter, planOf, salesStats, setMoneyHidden, type Deal, type PayLine, type SalesState } from './sales';
import {
  actualSource, closeSays, closePrompt, closingView, diffText, lineMeta, lineStatusView, nextStepView, relText, shortName, stageFig, statusView, tableFilter, trackerFields, yearOptions, quoteJobOf
} from './salesUi';

const deal = (p: Partial<Deal> = {}): Deal => newDeal({ id: p.id || 'd' + Math.random().toString(36).slice(2), client: 'บริษัท ก', year: '2569', ...p }, 'me', '2026-10-01T00:00:00.000Z');
// (the steps are copied: a test that writes a step must not change a shared fixture such as YES)
const state = (deals: Deal[], steps: SalesState['steps'] = {}): SalesState => ({ ...emptySales(), deals: Object.fromEntries(deals.map((d) => [d.id, d])), steps: { ...steps } });

describe('year picker', () => {
  it('lists this year ±1, the year shown and every year with deals — also one added after the first call', () => {
    const S = state([deal({ id: 'a', year: '2569' })]);
    expect(yearOptions(Object.values(S.deals), '2569', '2569')).toEqual(['2568', '2569', '2570']);
    S.deals.b = deal({ id: 'b', year: '2566' }); // the engine adds deals to the same object (import, team sync)
    expect(yearOptions(Object.values(S.deals), '2569', '2569')).toEqual(['2566', '2568', '2569', '2570']);
    expect(yearOptions([], '2560', '2569')).toEqual(['2560', '2568', '2569', '2570']);
  });
});

describe('table filters', () => {
  it('offers every owner of the year, and keeps the chosen one when other filters leave none of its rows', () => {
    const a = deal({ id: 'a', resp: 'สมชาย' });
    const b = deal({ id: 'b', resp: 'สมหญิง' });
    const c = deal({ id: 'c', resp: '' });
    const S = state([a, b, c], { 'a/CLOSED DEAL': { d: '2026-09-01', n: 'YES' }, 'b/CLOSED DEAL': { d: '2026-09-01', n: 'NO' } });
    const shown = filterDeals(S, { year: '2569', resp: 'สมหญิง', result: 'YES' });
    expect(shown).toEqual([]);
    // built from the rows shown, the list would lose สมหญิง: the choices come from the whole year
    const F = { year: '2569', resp: { v: ['สมหญิง'] }, result: 'YES' as const };
    const resp = trackerFields(S, F, { yearDeals: filterDeals(S, { year: '2569' }), job: 'open', me: '', today: '2026-10-12' }).find((f) => f.key === 'resp')!;
    expect(resp.options.map((o) => o.v)).toEqual(['สมชาย', 'สมหญิง', '(ไม่ระบุ)']); // busiest first (one row each with ได้งาน: สมชาย), empty last
    expect(resp.options.find((o) => o.v === 'สมหญิง')!.n).toBe(0);
  });

  it('a link into the table takes the filters the table has a field for, not หน่วยงาน or การรับเงิน', () => {
    const F = normSalesFilter({ year: '2569', resp: { v: ['สมชาย'] }, source: { v: ['TGO'] }, unit: { v: ['u1'] }, pay: 'late', date: { preset: 'q4', basis: 'contact', from: '2026-10-01', to: '2026-12-31' } });
    expect(F.date).toBeTruthy();
    const f = tableFilter(F);
    expect(f).toMatchObject({ resp: { v: ['สมชาย'] }, source: { v: ['TGO'] }, date: F.date });
    expect(Object.keys(f)).not.toEqual(expect.arrayContaining(['year']));
    expect([f.unit, f.pay]).toEqual([undefined, undefined]);
    expect(tableFilter(normSalesFilter({ year: '2569' }))).toEqual({});
  });
});

describe('the figures per channel', () => {
  it('win rate per channel keeps a channel that lost every decided deal (0%)', () => {
    const a = deal({ id: 'a', source: ['TGO'] });
    const b = deal({ id: 'b', source: ['TGO'] });
    const c = deal({ id: 'c', source: ['SET/mai'] });
    const d = deal({ id: 'd', source: ['Partner'] }); // no result yet: no win rate
    const S = state([a, b, c, d], { 'a/CLOSED DEAL': { d: '', n: 'YES' }, 'b/CLOSED DEAL': { d: '', n: 'NO' }, 'c/CLOSED DEAL': { d: '', n: 'NO' } });
    const st = salesStats(S, [a, b, c, d], '2026-10-07');
    expect(st.winRate).toBe(33);
    expect(['SET/mai', 'TGO', 'Partner'].map((x) => [st.bySource[x].yes, st.bySource[x].decided])).toEqual([[0, 1], [1, 2], [0, 0]]);
  });
});

// ------------------------------------------------------------------ the tracker's words

const TODAY = '2026-10-08';
const pay = (p: Partial<PayLine>): PayLine => ({ amt: null, pct: null, due: '', rel: null, how: 'transfer', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: '', by: '', ...p });
const YES = { 'x/CALL1': { d: '2026-08-01', n: 'โทร' }, 'x/CLOSED DEAL': { d: '2026-08-20', n: 'YES' } };
/** Deal "x" with these steps and plan lines (and documents: stage → amount). */
function one(steps: SalesState['steps'], pays: Record<string, Partial<PayLine>> = {}, docs: Record<string, number> = {}, stages?: string[]) {
  const d = deal({ id: 'x', at: '2026-10-06T03:00:00.000Z' });
  const S = state([d], steps);
  if (stages) S.cfg.stages = stages;
  Object.entries(pays).forEach(([k, v]) => (S.pays['x/' + k] = pay(v)));
  Object.entries(docs).forEach(([stage, amount], i) => {
    S.docs['x/r' + i] = { id: 'r' + i, deal: 'x', kind: 'receipt', name: `r${i}.pdf`, mime: 'application/pdf', size: 1, fileId: '', docNo: 'RC-' + i, docDate: '', amount, target: 'actual', detected: null, basis: 'total', stage, at: '2026-10-01T00:00:00.000Z', by: '' };
  });
  return { S, d };
}

describe('names and sources', () => {
  it('the name people say; the legal name never turns empty', () => {
    expect(shortName('บริษัท ไทยรุ่งเรืองอุตสาหกรรม จำกัด (มหาชน)')).toBe('ไทยรุ่งเรืองอุตสาหกรรม');
    expect(shortName('บริษัท กรีนวัลเลย์ ฟู้ดส์ จำกัด')).toBe('กรีนวัลเลย์ ฟู้ดส์');
    expect(shortName('ห้างหุ้นส่วนจำกัด ก')).toBe('ก');
    expect(shortName('บมจ. X')).toBe('X');
    expect(shortName('Siam Steel Co., Ltd.')).toBe('Siam Steel Co., Ltd.');
    expect(shortName('บริษัท จำกัด')).toBe('บริษัท จำกัด');
    // a space typed inside a bracket: a line of the name would end in "("
    expect(shortName('บริษัท ตัวอย่าง 999 จำกัด ( CFO69 )')).toBe('ตัวอย่าง 999 จำกัด (CFO69)');
  });
  it('the Actual header says where the figure comes from: the PAY steps, whatever the team\'s list says', () => {
    const cfg = emptySales().cfg;
    expect(actualSource(cfg)).toBe('จาก PAY');
    expect(actualSource({ ...cfg, stages: [...cfg.stages, 'PAY3'] })).toBe('จาก PAY');
    expect(actualSource({ ...cfg, stages: ['CALL1', 'CLOSED DEAL'] })).toBe('จาก PAY');
  });
});

describe('deal status words (mark + word + one grey line)', () => {
  it('every row of the status table', () => {
    const w = (steps: SalesState['steps'], pays: Record<string, Partial<PayLine>> = {}, docs: Record<string, number> = {}, stages?: string[]) => {
      const { S, d } = one(steps, pays, docs, stages);
      const v = statusView(S, d, TODAY);
      return [v.mark, v.word, v.sub, v.ready];
    };
    expect(w({})).toEqual(['new', 'ยังไม่เริ่ม', 'เพิ่มเมื่อ 6 ต.ค.', false]);
    expect(w({ 'x/CALL1': { d: '2026-10-01', n: '' }, 'x/CALL2': { d: '2026-10-05', n: 'คุยแล้ว' } })).toEqual(['talk', 'กำลังคุย', 'ล่าสุด CONTACT', false]);
    expect(w({ 'x/CALL1': { d: '2026-10-01', n: '' }, 'x/FOLLOW': { d: '2026-10-05', n: 'โทรตาม' } })).toEqual(['talk', 'กำลังคุย', 'ล่าสุด FOLLOW', false]);
    expect(w({ 'x/QUOTATION': { d: '2026-10-05', n: '' } })).toEqual(['quoted', 'เสนอราคา', 'ล่าสุด QUOTATION', false]);
    // a note at CLOSE is not a result: the status is what the steps say, the note its line
    expect(w({ 'x/CLOSED DEAL': { d: '2026-10-01', n: 'รอผู้บริหารอนุมัติ' } })).toEqual(['talk', 'กำลังคุย', 'รอผู้บริหารอนุมัติ', false]);
    // Waiting: the day to contact again, come or not, or none
    const wait = (day: string) => ({ 'x/QUOTATION': { d: '2026-09-05', n: '' }, 'x/@STATUS': { d: day, n: 'WAITING: รองบ' } });
    expect(w(wait('2027-01-04'))).toEqual(['wait', 'Waiting', 'ติดต่อใหม่ 4 ม.ค.', false]);
    expect(w(wait('2028-03-01'))).toEqual(['wait', 'Waiting', 'ติดต่อใหม่ มี.ค. 2571', false]);
    expect(w(wait('2026-10-08'))).toEqual(['wait', 'Waiting', 'ถึงวันติดต่อ', false]);
    expect(w(wait(''))).toEqual(['wait', 'Waiting', 'ยังไม่ใส่วันติดต่อ', false]);
    // contacted since the day that was set: another is wanted
    expect(w({ ...wait('2026-10-02'), 'x/CONTACT': { d: '2026-10-05', n: '' } })).toEqual(['wait', 'Waiting', 'ยังไม่ใส่วันใหม่', false]);
    expect(w(YES, { PAY1: { amt: 1 }, PAY2: { amt: 1 } }, { PAY1: 1 })).toEqual(['won', 'ได้งาน', 'รับแล้ว 1/2 งวด', false]);
    // no plan: a single PAY; recorded, it is paid when no amount says less came in
    expect(w({ ...YES, 'x/PAY1': { d: '2026-09-01', n: 'โอน' } })).toEqual(['won', 'ได้งาน | รับครบ', 'พร้อมปิดงาน', true]);
    {
      const { S, d } = one({ ...YES, 'x/PAY1': { d: '2026-09-01', n: 'โอน' } });
      d.forecast = 250000;
      d.actual = 125000; // paid in part: the rest of it is still to come (no plan: never "งวด 2")
      expect(statusView(S, d, TODAY)).toMatchObject({ word: 'ได้งาน', sub: 'รอชำระเงิน', ready: false });
    }
    expect(w(YES)).toEqual(['won', 'ได้งาน', 'รอชำระเงิน', false]);
    expect(w(YES, {}, { PAY1: 1, PAY2: 1 })).toEqual(['won', 'ได้งาน | รับครบ', 'พร้อมปิดงาน', true]);
    expect(w(YES, {}, {}, ['CALL1', 'CLOSED DEAL'])).toEqual(['won', 'ได้งาน', 'รอชำระเงิน', false]); // every deal has a PAY step
    expect(w({ 'x/CLOSED DEAL': { d: '2026-10-01', n: 'NO' } })).toEqual(['lost', 'ไม่ได้งาน', 'พร้อมปิดงาน', true]);
    const { S, d } = one({ 'x/CLOSED DEAL': { d: '2026-10-01', n: 'NO' } });
    d.jobStatus = 'closed';
    d.closedDate = '2026-10-02';
    expect(statusView(S, d, TODAY)).toMatchObject({ st: 'lost', mark: 'lost', word: 'ไม่ได้งาน', sub: 'ปิดงานแล้ว 2 ต.ค.', ready: false });
    // closed without an answer: nobody wrote that it was lost, and no mark says so
    S.steps['x/CLOSED DEAL'] = { d: '2026-10-01', n: 'รอ' };
    expect(statusView(S, d, TODAY)).toMatchObject({ st: 'lost', mark: undefined, word: 'ปิดงาน' });
    // a company closed with its payer's NO has that answer
    S.deals.h = { ...d, id: 'h' };
    S.jqt = { h: { title: 'ร่วม', at: '1', by: '' } };
    S.jqm = { 'h/x': { share: null, pct: null, at: '1', by: '' } };
    S.steps['h/CLOSED DEAL'] = { d: '2026-10-01', n: 'NO' };
    expect(statusView(S, d, TODAY)).toMatchObject({ st: 'lost', word: 'ไม่ได้งาน' });
  });
});

describe('the next-step pill', () => {
  it('no / done / planned / overdue / next', () => {
    const n = (steps: SalesState['steps'], pays: Record<string, Partial<PayLine>> = {}, docs: Record<string, number> = {}) => {
      const { S, d } = one(steps, pays, docs);
      const v = nextStepView(S, d, TODAY);
      return [v.kind, v.stage, v.hint];
    };
    expect(n({ 'x/CLOSED DEAL': { d: '2026-10-01', n: 'NO' } })).toEqual(['no', '', 'ไม่ต้องติดตามต่อ']);
    const every = { ...YES, 'x/CONTACT': { d: '2026-09-01', n: '' }, 'x/QUOTATION': { d: '2026-09-05', n: '' }, 'x/FOLLOW': { d: '2026-09-20', n: '' } };
    expect(n(every, {}, { PAY1: 1, PAY2: 1 })).toEqual(['done', '', 'ครบทุกขั้น']);
    // paid in full with steps left empty on the way (the line beside it stops short): what is next, not "every step"
    expect(n(YES, {}, { PAY1: 1, PAY2: 1 })).toEqual(['done', '', 'พร้อมปิดงาน']);
    expect(n({})).toEqual(['next', 'CONTACT', 'ติดต่อประสานงาน']);
    // a call booked ahead (an older build's CALL2) on a CONTACT done: planned, its editor opens CALL2 in place
    expect(n({ 'x/CALL1': { d: '2026-10-07', n: 'x' }, 'x/CALL2': { d: '2026-10-12', n: '' } })).toEqual(['planned', 'CALL2', 'นัด 12 ต.ค.']);
    expect(n({ 'x/CALL2': { d: '2026-10-12', n: '' } })).toEqual(['planned', 'CONTACT', 'นัด 12 ต.ค.']);
    expect(n({ 'x/CALL1': { d: '2026-09-01', n: 'x' } })).toEqual(['overdue', 'QUOTATION', 'ส่งใบเสนอราคา']);
    expect(n({ 'x/CALL1': { d: '2026-10-07', n: 'x' } })).toEqual(['next', 'QUOTATION', 'ส่งใบเสนอราคา']);
    // a Waiting customer has nothing late before its day
    expect(n({ 'x/CALL1': { d: '2026-09-01', n: 'x' }, 'x/@STATUS': { d: '2026-10-09', n: 'WAITING' } })).toEqual(['next', 'QUOTATION', 'ส่งใบเสนอราคา']);
    expect(n({ 'x/CALL1': { d: '2026-09-01', n: 'x' }, 'x/@STATUS': { d: '2026-10-08', n: 'WAITING' } })).toEqual(['overdue', 'QUOTATION', 'ส่งใบเสนอราคา']);
    expect(n({ 'x/CONTACT': { d: '2026-10-07', n: 'x' }, 'x/QUOTATION': { d: '2026-10-07', n: 'QT' } })).toEqual(['next', 'FOLLOW', 'ติดตามผล']);
    const { S, d } = one({ 'x/CALL1': { d: '2026-10-07', n: 'x' } });
    expect(nextStepView(S, d, TODAY)).toMatchObject({ code: 'QUOTATION', th: 'ส่งใบเสนอราคา', date: '', label: 'ถัดไป QUOTATION ส่งใบเสนอราคา — บันทึกวันที่และโน้ต' });
    // CLOSE is stored as CLOSED DEAL: the pill names it CLOSE, its editor writes CLOSED DEAL
    const c = one({ 'x/CONTACT': { d: '2026-10-07', n: 'x' }, 'x/CLOSED DEAL': { d: '2026-10-20', n: '' } });
    expect(nextStepView(c.S, c.d, TODAY)).toMatchObject({ kind: 'planned', stage: 'CLOSED DEAL', code: 'CLOSE', date: '2026-10-20', hint: 'นัด 20 ต.ค.', label: 'ถัดไป CLOSE นัด 20 ต.ค. — บันทึกวันที่และโน้ต' });
    // paid in part without a plan: the rest of it is next ("PAY ส่วนที่เหลือ", written to PAY2), what is owed says so
    const part = one({ ...YES, 'x/PAY1': { d: '2026-09-01', n: 'โอน' } });
    part.d.forecast = 250000;
    part.d.actual = 125000;
    expect(nextStepView(part.S, part.d, TODAY)).toMatchObject({ stage: 'PAY2', code: 'PAY', th: 'ส่วนที่เหลือ', hint: 'ค้าง 125,000' });
  });
  it('a won deal with a plan: the next installment, coloured when due soon, part paid or late', () => {
    const p = (pays: Record<string, Partial<PayLine>>, docs: Record<string, number> = {}) => {
      const { S, d } = one(YES, pays, docs);
      const v = nextStepView(S, d, TODAY);
      return [v.kind, v.stage, v.hint, v.tone];
    };
    expect(p({ PAY1: { amt: 1000, due: '2026-10-20' } })).toEqual(['pay', 'PAY1', 'ครบกำหนด 20 ต.ค.', '']);
    expect(p({ PAY1: { amt: 1000, due: '2026-10-11' } })).toEqual(['pay', 'PAY1', 'ครบกำหนด 11 ต.ค.', 'due']);
    expect(p({ PAY1: { amt: 1000, due: TODAY } })).toEqual(['pay', 'PAY1', 'ครบกำหนดวันนี้', 'due']);
    expect(p({ PAY1: { amt: 1000, due: '2026-10-04' } })).toEqual(['pay', 'PAY1', 'เลยกำหนด 4 วัน', 'late']);
    expect(p({ PAY1: { amt: 1000 } }, { PAY1: 750 })).toEqual(['pay', 'PAY1', 'ค้าง 250', 'due']);
    expect(p({ PAY1: { amt: 1000 } })).toEqual(['pay', 'PAY1', 'รอรับชำระ', '']);
    // the third installment, after the two came in: a step like the others
    expect(p({ PAY1: { amt: 1 }, PAY2: { amt: 1 }, PAY3: { amt: 1, due: '2026-12-01' } }, { PAY1: 1, PAY2: 1 })).toEqual(['pay', 'PAY3', 'ครบกำหนด 1 ธ.ค.', '']);
    // a plan of one installment: "PAY" (its record stays PAY1)
    const { S, d } = one(YES, { PAY1: { amt: 53500, due: '2026-10-20' } });
    expect(nextStepView(S, d, TODAY)).toMatchObject({ stage: 'PAY1', code: 'PAY', th: 'ชำระเงิน', label: 'ถัดไป PAY 53,500 บาท ครบกำหนด 20 ต.ค. — บันทึกรับเงิน' });
    const two = one(YES, { PAY1: { amt: 53500, due: '2026-10-20' }, PAY2: { amt: 53500 } });
    expect(nextStepView(two.S, two.d, TODAY)).toMatchObject({ stage: 'PAY1', code: 'PAY1', th: 'ชำระงวดที่ 1' });
  });
});

describe('installment words', () => {
  it('status word, chip and the line under it', () => {
    const { S, d } = one(
      YES,
      {
        PAY1: { amt: 53500 }, PAY2: { amt: 80250 }, PAY3: { amt: 1, due: '2026-10-04' }, PAY4: { amt: 1, due: '2026-10-11' }, PAY5: { amt: 1, due: '2026-10-20' }, PAY6: { amt: 1 },
        PAY7: { amt: 20000, rcv: '2026-10-05', got: 19400, full: true },
        PAY8: { amt: 125000 },
        PAY9: { amt: 100000, rcv: '2026-10-02', got: 60000, add: true },
      },
      { PAY1: 53500, PAY2: 78000, PAY8: 160500, PAY9: 40000 },
    );
    S.steps['x/PAY1'] = { d: '2026-09-19', n: 'ใบเสร็จ RC-0' };
    const v = (stage: string) => {
      const l = planOf(S, d, TODAY)!.lines.find((x) => x.stage === stage)!;
      const r = lineStatusView(l, TODAY);
      return [r.kind, r.word, r.chip, r.sub];
    };
    expect(v('PAY1')).toEqual(['ok', 'รับแล้ว', false, 'รับ 19 ก.ย. | จากเอกสาร RC-0']);
    expect(v('PAY2')).toEqual(['warn', 'รับบางส่วน', false, '78,000 จาก 80,250']);
    expect(v('PAY3')).toEqual(['bad', 'เลยกำหนด 4 วัน', true, 'ครบกำหนด 4 ต.ค.']);
    expect(v('PAY4')).toEqual(['warn', 'ถึงกำหนด 3 วัน', true, 'ครบกำหนด 11 ต.ค.']);
    expect(v('PAY5')).toEqual(['neutral', 'รอชำระ', false, 'อีก 12 วัน']);
    expect(v('PAY6')).toEqual(['neutral', 'รอชำระ', false, 'ยังไม่กำหนดวัน']);
    expect(v('PAY7')).toEqual(['ok', 'รับแล้ว', false, 'รับ 5 ต.ค. | บันทึกเอง | 19,400 (ถือว่าครบ)']);
    // the document's figure used over the plan: what came in beyond it shows
    expect(v('PAY8')).toEqual(['ok', 'รับแล้ว', false, 'รับ 1\u00a0ต.ค. | จากเอกสาร RC-2 | รับเกินแผน 35,500']);
    // part by hand, the rest by receipt, on two days
    expect(v('PAY9')).toEqual(['ok', 'รับแล้ว', false, 'รับ 1\u00a0ต.ค. และ 2\u00a0ต.ค. | จากเอกสาร RC-3 และบันทึกเอง']);
    // on more days: how many times, and the last of them
    S.docs['x/RC-4'] = { ...S.docs['x/' + Object.values(S.docs).find((z) => z.stage === 'PAY9')!.id], id: 'RC-4', docNo: 'RC-4', amount: 1, docDate: '2026-10-05', at: '2026-10-05T03:00:00.000Z' };
    expect(v('PAY9')).toEqual(['ok', 'รับแล้ว', false, 'รับ 3 ครั้ง ล่าสุด 5\u00a0ต.ค. | จากเอกสาร RC-4 และบันทึกเอง | รับเกินแผน 1']);
    const draft = one({}, { PAY1: { amt: 1, rel: 45 } });
    expect(lineStatusView(planOf(draft.S, draft.d, TODAY)!.lines[0], TODAY)).toMatchObject({ kind: 'neutral', word: 'แผน', sub: '45 วันหลังได้งาน' });
    const no = one({ 'x/CLOSED DEAL': { d: '2026-10-01', n: 'NO' } }, { PAY1: { amt: 1 } });
    expect(lineStatusView(planOf(no.S, no.d, TODAY)!.lines[0], TODAY)).toMatchObject({ kind: 'muted', word: 'ยกเลิก' });
  });
  it('terms, relative due dates and the plan against the Forecast', () => {
    expect([relText({ rel: null }), relText({ rel: 0 }), relText({ rel: 30 }), relText({ rel: -7 })]).toEqual(['', 'เมื่อได้งาน', '30 วันหลังได้งาน', '7 วันก่อนได้งาน']);
    expect(lineMeta(pay({ pct: 50, note: 'เมื่อส่งรายงาน CFO ฉบับสมบูรณ์' }))).toBe('50% | โอน | เมื่อส่งรายงาน CFO ฉบับสมบูรณ์');
    expect(lineMeta(pay({ how: 'other', howT: 'หักกลบหนี้' }))).toBe('อื่นๆ หักกลบหนี้');
    expect(lineMeta(pay({ how: '' }))).toBe('');
    expect([diffText({ base: null, diff: null }), diffText({ base: 1, diff: 0 }), diffText({ base: 1, diff: -7000 }), diffText({ base: 1, diff: 7000 })]).toEqual([
      'ยังไม่มี Forecast', 'เท่ากับ Forecast', 'น้อยกว่า Forecast 7,000', 'มากกว่า Forecast 7,000',
    ]);
  });
});

describe('the figure by a money stage', () => {
  it('QUOTATION: the quotation the Forecast comes from; PAY: the documents counted there, never a replaced one', () => {
    const d = deal({ id: 'x' });
    const S = state([d]);
    const D = (id: string, p: Partial<SalesState['docs'][string]>) =>
      (S.docs['x/' + id] = { id, deal: 'x', kind: 'quotation', name: id, mime: 'application/pdf', size: 1, fileId: '', docNo: id, docDate: '', amount: 1, target: 'forecast', detected: null, basis: 'total', stage: 'QUOTATION', at: '2026-10-01T00:00:00.000Z', by: '', ...p });
    expect(stageFig(S, d, 'QUOTATION')).toBeNull();
    // a revised quotation: the newer one is the Forecast, and the figure by the stage
    D('QT-1', { amount: 100000, cAt: '2026-10-01T00:00:00.000Z' });
    D('QT-2', { amount: 120000, at: '2026-10-02T00:00:00.000Z', cAt: '2026-10-02T00:00:00.000Z' });
    expect(stageFig(S, d, 'QUOTATION')).toMatchObject({ sum: 120000, n: 1, doc: { id: 'QT-2' } });
    // an invoice replaced by a receipt ("ใช้ยอดนี้แทน"): the receipt's figure, not the invoice's
    D('INV-1', { kind: 'invoice', amount: 53500, target: 'none', stage: 'PAY1' });
    D('RC-1', { kind: 'receipt', amount: 52000, target: 'actual', stage: 'PAY1', at: '2026-10-03T00:00:00.000Z' });
    expect(stageFig(S, d, 'PAY1')).toMatchObject({ sum: 52000, n: 1, doc: { id: 'RC-1' } });
    // two receipts counted ("นับเพิ่ม"): their sum, named by the latest
    D('RC-2', { kind: 'receipt', amount: 1500, target: 'actual', stage: 'PAY1', at: '2026-10-04T00:00:00.000Z' });
    expect(stageFig(S, d, 'PAY1')).toMatchObject({ sum: 53500, n: 2, doc: { id: 'RC-2' } });
    expect(stageFig(S, d, 'PAY2')).toBeNull();
  });
});

describe('closing', () => {
  it('the closing card, the table hint and the progress bar', () => {
    const c = (steps: SalesState['steps'], pays: Record<string, Partial<PayLine>> = {}, docs: Record<string, number> = {}, stages?: string[]) => {
      const { S, d } = one(steps, pays, docs, stages);
      return closingView(S, d, TODAY);
    };
    expect(c({})).toMatchObject({ ready: false, state: 'none', hint: 'รอผลการขาย', progress: null });
    expect(c({ 'x/CLOSED DEAL': { d: '2026-10-01', n: 'NO' } })).toMatchObject({ ready: true, state: 'no', hint: '' });
    const plan = c(YES, { PAY1: { amt: 53500 }, PAY2: { amt: 53500 } }, { PAY1: 53500 });
    expect(plan).toMatchObject({ ready: false, state: 'plan', hint: 'ปิดได้เมื่อรับ PAY2', waitFor: ['PAY2'], progress: { pct: 50, got: 53500, base: 107000, left: 53500 } });
    expect(plan.text).toBe('ได้งานแล้ว | รับ 1 จาก 2 งวดตามแผน เมื่อรับครบทุกงวด ระบบจะชวนให้ปิดงาน');
    {
      const { S, d } = one({ ...YES, 'x/PAY1': { d: '2026-09-01', n: 'โอน' } });
      d.forecast = 250000;
      d.actual = 125000; // paid in part, no plan: the rest of it (stored at PAY2), never "งวด 2 of 2"
      expect(closingView(S, d, TODAY)).toMatchObject({
        ready: false, state: 'pays', hint: 'ปิดได้เมื่อรับส่วนที่เหลือ', waitFor: ['PAY2'], lead: 'ได้งานแล้ว | ค้างรับ 125,000 บาท',
        text: 'ได้งานแล้ว | ค้างรับ 125,000 บาท เมื่อแนบใบเสร็จของส่วนที่เหลือ ระบบจะชวนให้ปิดงาน',
      });
      expect(closingView(S, d, TODAY, true).text).toBe('ได้งานแล้ว | ค้างรับ 125,000 บาท');
      d.actual = null; // the Forecast and no Actual: all of it, said why
      expect(closingView(S, d, TODAY).text).toBe('ได้งานแล้ว | ยังไม่มียอดที่รับ (Actual) ค้างรับ 250,000 บาท เมื่อแนบใบเสร็จหรือใส่ยอด Actual ระบบจะชวนให้ปิดงาน');
      setMoneyHidden(S, true); // no money in this session: nothing to say an amount with
      expect(closingView(S, d, TODAY, true)).toMatchObject({ ready: false, lead: 'ได้งานแล้ว | รอบันทึกรับส่วนที่เหลือ', text: 'ได้งานแล้ว | รอบันทึกรับส่วนที่เหลือ' });
    }
    // a single PAY, not received yet (also with a list that has no PAY stage: every deal has one)
    for (const list of [undefined, ['CALL1', 'CLOSED DEAL']])
      expect(c(YES, {}, {}, list)).toMatchObject({ ready: false, state: 'pays', hint: 'ปิดได้เมื่อรับ PAY', waitFor: ['PAY1'], text: 'ได้งานแล้ว | ยังไม่ได้รับชำระ เมื่อแนบใบเสร็จที่ PAY ระบบจะชวนให้ปิดงาน' });
    expect(c({ ...YES, 'x/PAY1': { d: '2026-09-01', n: 'โอน' } })).toMatchObject({ ready: true, state: 'done' });
    const done = c(YES, { PAY1: { amt: 1000 } }, { PAY1: 1000 });
    expect(done).toMatchObject({ ready: true, state: 'done', hint: '' });
    expect(done.text).toBe('ได้งานและรับชำระครบทุกงวดตามแผนแล้ว ปิดงานเพื่อย้ายไปแท็บ “ปิดงาน” ยอด Forecast / Actual ยังนับในสรุปปีเหมือนเดิม');
    // a lost job's Forecast is in no total: nothing says that it still counts
    expect(c({ 'x/CLOSED DEAL': { d: '2026-10-01', n: 'NO' } }).text).toBe('ผลการขายเป็น NO แล้ว ไม่ต้องติดตามต่อ กดปิดงานเพื่อย้ายไปแท็บ “ปิดงาน” เปิดกลับได้');
    // an account that can only read: where it stands, not the buttons it doesn't have
    const ro = (steps: SalesState['steps'], pays: Record<string, Partial<PayLine>> = {}, docs: Record<string, number> = {}) => {
      const { S, d } = one(steps, pays, docs);
      return closingView(S, d, TODAY, true).text;
    };
    expect(ro({})).toBe('ยังไม่มีผลการขาย');
    expect(ro(YES, { PAY1: { amt: 53500 }, PAY2: { amt: 53500 } }, { PAY1: 53500 })).toBe('ได้งานแล้ว | รับ 1 จาก 2 งวดตามแผน');
    expect(ro(YES, { PAY1: { amt: 1000 } }, { PAY1: 1000 })).toBe('ได้งานและรับชำระครบทุกงวดตามแผนแล้ว พร้อมปิดงาน');
  });
  it('the prompt after this user\'s action, and what closing a job says of it', () => {
    const won = one(YES, { PAY1: { amt: 1 } }, { PAY1: 1 });
    expect(closePrompt(won.S, won.d, 'กรีนวัลเลย์', 'payment')).toBe('รับชำระครบทุกงวดแล้ว ปิดงาน กรีนวัลเลย์ เลยไหม?');
    expect(closePrompt(won.S, won.d, 'กรีนวัลเลย์', 'result')).toBe('ได้งานและรับชำระครบแล้ว ปิดงาน กรีนวัลเลย์ เลยไหม?');
    const lost = one({ 'x/CLOSED DEAL': { d: '2026-10-01', n: 'NO' } });
    expect(closePrompt(lost.S, lost.d, 'ก', 'result')).toBe('ผลการขายเป็น NO ปิดงาน ก เลยไหม?');
    expect(closeSays(won.S, won.d, TODAY, 'ก')).toBe('งาน “ก” ได้งานและรับชำระครบแล้ว ปิดแล้วงานจะย้ายไปแท็บปิดงาน เปิดกลับได้');
    expect(closeSays(lost.S, lost.d, TODAY, 'ก')).toBe('งาน “ก” ไม่ได้งาน ปิดแล้วงานจะย้ายไปแท็บปิดงาน เปิดกลับได้');
    const left = one(YES, { PAY1: { amt: 1 }, PAY2: { amt: 1 } }, { PAY1: 1 });
    expect(closeSays(left.S, left.d, TODAY, 'ก')).toBe('งาน “ก” ยังรับชำระไม่ครบ (PAY2) ปิดแล้วงานจะย้ายไปแท็บปิดงาน เปิดกลับได้');
    expect(closeSays(one({}).S, one({}).d, TODAY, 'ก')).toBe('งาน “ก” ยังไม่มีผลการขาย ปิดแล้วงานจะย้ายไปแท็บปิดงาน ยอดไม่นับใน Forecast รวม เปิดกลับได้');
  });
});

describe('the job a "ส่งใบเสนอราคาแล้ว" contact records QUOTATION on', () => {
  const all = () => true;
  it('the newest open job without a QUOTATION date, the deals given newest first', () => {
    const a = deal({ id: 'a' }), b = deal({ id: 'b' });
    expect(quoteJobOf(state([a, b]), [b, a], all)?.id).toBe('b');
  });
  it('skips a closed job and one whose QUOTATION is already recorded (a note alone is not a date)', () => {
    const closed = deal({ id: 'c', jobStatus: 'closed' }), sent = deal({ id: 's' }), noted = deal({ id: 'n' });
    const S = state([closed, sent, noted], { 's/QUOTATION': { d: '2026-10-05', n: '' }, 'n/QUOTATION': { d: '', n: 'รอเซ็น' } });
    expect(quoteJobOf(S, [closed, sent, noted], all)?.id).toBe('n');
  });
  it('skips a job this account may not edit, and gives none when no job is left', () => {
    const a = deal({ id: 'a' }), b = deal({ id: 'b' });
    expect(quoteJobOf(state([a, b]), [a, b], (d) => d.id !== 'a')?.id).toBe('b');
    expect(quoteJobOf(state([a]), [a], () => false)).toBeUndefined();
    expect(quoteJobOf(state([]), [], all)).toBeUndefined();
  });
});

