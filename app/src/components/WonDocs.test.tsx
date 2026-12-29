/**
 * งานที่ได้ and what it lacks (components/WonDocs.tsx) as a person reads it: the card in the job's panel, "ขาด N" on its row,
 * the window after a YES; and where each button takes them. What each line says is lib/wonDocs.ts. Made-up companies.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type UIState } from '../state';
import { MissBadge, WonDialog, WonDocsCard, useFix } from './WonDocs';
import { QtForm } from './QtCard';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { DEAL_STAGE, QUOTE_STAGE, emptySales, newDeal, type Deal, type DealDoc, type SalesState } from '../lib/sales';
import type { CapId } from '../lib/caps';

/** What the page's state is set to beside its start, and what the buttons change: there is no DOM here to click in. */
const at = vi.hoisted(() => ({ ui: {} as Partial<UIState>, set: [] as unknown[] }));
vi.mock('../state', async (importOriginal) => {
  const m = await importOriginal<typeof import('../state')>();
  const useApp: typeof m.useApp = () => {
    const c = m.useApp();
    return { ...c, ui: { ...c.ui, ...at.ui }, set: (p) => void at.set.push(p) };
  };
  return { ...m, useApp };
});
beforeEach(() => {
  at.ui = {};
  at.set = [];
});

const WHEN = '2026-12-01T03:00:00.000Z', NO = 'QT2026000001';
const quote = (deal: string, p: Partial<DealDoc> = {}): DealDoc => ({ id: 'q1', deal, kind: 'quotation', name: 'qt.pdf', mime: 'application/pdf', size: 1, fileId: '', docNo: NO, docDate: '2026-11-20', amount: 90000, target: 'forecast', detected: 90000, basis: 'total', stage: QUOTE_STAGE, at: WHEN, by: 'x', cAt: WHEN, ...p });
/** A won job "a" with its quotation's number typed, and the payer "h" of a joint quotation it can be put in. */
function engine(more: (s: SalesState) => void = () => {}, can: (c: CapId) => boolean = () => true) {
  const s = emptySales();
  s.deals.a = newDeal({ id: 'a', client: 'บริษัท ก' }, 'x', WHEN);
  s.deals.h = newDeal({ id: 'h', client: 'ผู้จ่าย ข' }, 'x', WHEN);
  s.steps['a/' + DEAL_STAGE] = { d: '2026-12-01', n: 'YES' };
  s.steps['a/' + QUOTE_STAGE] = { d: '2026-11-20', n: NO };
  more(s);
  const e = new GccEngine();
  e.store = memoryStore();
  e.sales = s;
  e.can = can;
  return e;
}
const joint = (s: SalesState) => {
  s.jqt = { h: { title: 'ใบร่วม', at: WHEN, by: 'x' } };
  s.jqm = { 'h/a': { share: null, pct: null, at: WHEN, by: 'x' } };
};
const html = (e: GccEngine, x: (d: Deal) => React.ReactNode) => renderToStaticMarkup(<AppProvider engine={e}>{x(e.sales.deals.a)}</AppProvider>).replace(/<!-- -->/g, '');
/** The words of a piece of markup, Thai words back in one piece. */
const words = (h: string) => h.replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
/** Each line of the list: what it is, its state, its button. */
const lines = (h: string) => h.split('<li').slice(1).map((x) => words('<li' + x.split('</li>')[0]));
const card = (e: GccEngine) => html(e, (d) => <WonDocsCard d={d} attach={() => {}} />);
/** Presses the button of a line: what it attached or changed. */
function press(e: GccEngine, k: 'quote' | 'plan' | 'contact', attach?: (x: unknown) => void) {
  let go: (() => void) | null = null;
  const Probe = ({ d }: { d: Deal }) => ((go = useFix(d, attach)(e.wonDocsOf(d)!.find((x) => x.k === k)!)), null);
  html(e, (d) => <Probe d={d} />);
  return go as (() => void) | null;
}

describe('the card in the panel', () => {
  it('says the number is there and the file is not, with the button that attaches it', () => {
    const h = card(engine());
    expect(words(h)).toContain('เอกสารและข้อมูลของงานที่ได้ ขาด 3 อย่าง');
    expect(lines(h)).toEqual([
      `ใบเสนอราคาที่ยืนยันยอดแล้ว มีเลขที่ ${NO} แล้ว ยังไม่ได้แนบไฟล์ แนบใบเสนอราคา`,
      'แผนชำระเงิน ยังไม่มี ตั้งแผนชำระ',
      'ผู้ติดต่อ: เบอร์โทรหรืออีเมล ยังไม่มี เพิ่มผู้ติดต่อ',
    ]);
  });
  it('a state is marked up as what is there and what is left, each a piece of its own for a line to break between', () => {
    const whole = (h: string) => h.split('<span class="wd-s">').slice(1).map((x) => words(x.split('</small>')[0]));
    expect(whole(card(engine()))).toEqual([`มีเลขที่ ${NO} แล้ว`, 'ยังไม่ได้แนบไฟล์', 'ยังไม่มี', 'ยังไม่มี']);
    const e = engine((s) => ((s.docs['a/q1'] = quote('a')), Object.assign(s.deals.a, { forecast: 80000, fcAt: '2026-12-02T03:00:00.000Z' })));
    expect(whole(card(e)).slice(0, 2)).toEqual(['แนบไฟล์แล้ว', 'แต่ยอดไม่ตรงกับ Forecast']);
  });
  it('a file already there is not asked for again: the button goes to its own card, which says what is left', () => {
    const e = engine((s) => (s.docs['a/q1'] = quote('a', { amount: null, detected: null, target: 'none' })));
    expect(lines(card(e))[0]).toBe('ใบเสนอราคาที่ยืนยันยอดแล้ว แนบไฟล์แล้ว ยังไม่ระบุยอด ดูใบเสนอราคา');
    const got: unknown[] = [];
    const looked: string[] = [];
    vi.stubGlobal('CSS', { escape: (x: string) => x });
    vi.stubGlobal('document', { querySelector: (x: string) => (looked.push(x), null) });
    press(e, 'quote', (x) => got.push(x))!();
    vi.unstubAllGlobals();
    expect([got, looked]).toEqual([[], ['.dp [data-doc="q1"]']]);
  });
  it('what is there says มีแล้ว and has no button; nothing missing, no card', () => {
    const e = engine((s) => ((s.docs['a/q1'] = quote('a')), (s.deals.a.phone = '081')));
    expect(lines(card(e))).toEqual(['ใบเสนอราคาที่ยืนยันยอดแล้ว มีแล้ว', 'แผนชำระเงิน ยังไม่มี ตั้งแผนชำระ', 'ผู้ติดต่อ: เบอร์โทรหรืออีเมล มีแล้ว']);
    e.sales.pays['a/PAY1'] = { amt: 90000, pct: null, due: '', rel: null, how: '', howT: '', note: '', rcv: '', got: null, full: false, fullAt: null, add: false, at: WHEN, by: 'x' };
    expect(card(e)).toBe('');
  });
  it('an account that may change nothing reads the same words, without the buttons', () => {
    expect(lines(card(engine(undefined, (c) => c.startsWith('view.'))))).toEqual([
      `ใบเสนอราคาที่ยืนยันยอดแล้ว มีเลขที่ ${NO} แล้ว ยังไม่ได้แนบไฟล์`,
      'แผนชำระเงิน ยังไม่มี',
      'ผู้ติดต่อ: เบอร์โทรหรืออีเมล ยังไม่มี',
    ]);
  });
});

describe('where the buttons go', () => {
  it('a job of its own: the attach window, its plan, a contact of it', () => {
    const got: unknown[] = [];
    press(engine(), 'quote', (x) => got.push(x))!();
    expect([got, at.set]).toEqual([[{ at: 'quote' }], []]);
    press(engine(), 'plan')!();
    press(engine(), 'contact')!();
    expect(at.set).toEqual([{ deal: 'a', dpPlan: 'edit', wonDlg: null }, { deal: 'a', addPerson: { company: 'บริษัท ก', deal: 'a', main: true }, wonDlg: null }]);
  });
  it('a company of a joint quotation: its quotation and plan are at the payer\'s, so the buttons open that', () => {
    const e = engine(joint), got: unknown[] = [];
    expect(lines(card(e))[0]).toBe(`ใบเสนอราคาที่ยืนยันยอดแล้ว มีเลขที่ ${NO} แล้ว ยังไม่ได้แนบไฟล์ เปิดใบเสนอราคาร่วม`);
    press(e, 'quote', (x) => got.push(x))!();
    press(e, 'plan')!();
    expect([got, at.set]).toEqual([[], [{ deal: 'h', wonDlg: null }, { deal: 'h', dpPlan: 'edit', wonDlg: null }]]);
  });
});

describe('the quotation\'s own form, where the amount is given', () => {
  const form = (p: Partial<DealDoc>) => {
    const e = engine((s) => (s.docs['a/q1'] = quote('a', p)));
    return words(html(e, (d) => <QtForm d={d} doc={e.sales.docs['a/q1']} n={1} onDone={() => {}} />));
  };
  it('without an amount: it says first that the amount given becomes the Forecast', () => {
    const w = form({ amount: null, detected: null, target: 'none', basis: 'manual' });
    expect(w).toContain('ใส่ยอดแล้วบันทึก ยอดนี้จะเป็น Forecast ของงาน');
    expect(w).not.toContain('ยอดนี้เป็นยอดที่พิมพ์');
  });
  it('with one: which of the document\'s figures it is, as before', () => {
    const w = form({});
    expect(w).toContain('ยอดนี้เป็นรวม VAT | กด “อ่านค่าจากไฟล์อีกครั้ง”');
    expect(w).not.toContain('จะเป็น Forecast');
  });
  /** The form as it opens, its save, and what it says it saved. */
  const opened = (e: GccEngine) => {
    const said: (string | undefined)[] = [];
    let el: React.ReactElement<{ onSubmit: (ev: unknown) => void }> | null = null;
    const Probe = ({ d }: { d: Deal }) => ((el = QtForm({ d, doc: e.sales.docs['a/q1'], n: 1, onDone: (x) => void said.push(x) }) as typeof el), null);
    html(e, (d) => <Probe d={d} />);
    return { said, save: () => el!.props.onSubmit({ preventDefault: () => {} }) };
  };
  it('an amount a teammate gives while it is open stays, and is what the message says', () => {
    const e = engine((s) => (s.docs['a/q1'] = quote('a', { amount: null, detected: null, target: 'none', basis: 'manual' })));
    const f = opened(e);
    e.updateDoc('a', 'q1', { amount: 62400 });
    f.save();
    expect(e.sales.docs['a/q1']).toMatchObject({ amount: 62400, target: 'forecast' });
    expect(f.said).toEqual([`แก้ไขข้อมูลใบเสนอราคา ${NO} ฉบับที่ 1 แล้ว | Forecast 62,400 บาท`]);
  });
  it('deleted by a teammate while it is open: it does not say it was saved', () => {
    const e = engine((s) => (s.docs['a/q1'] = quote('a')));
    const f = opened(e);
    delete e.sales.docs['a/q1'];
    f.save();
    expect(f.said).toEqual([]);
  });
});

describe('"ขาด N" and the window after a YES', () => {
  it('the badge names what is missing, the quotation with its state', () => {
    const h = html(engine(), (d) => <MissBadge d={d} />);
    expect(words(h)).toBe('ขาด 3');
    expect(h).toContain(`title="ยังขาด: ใบเสนอราคาที่ยืนยันยอดแล้ว (มีเลขที่ ${NO} แล้ว ยังไม่ได้แนบไฟล์), แผนชำระเงิน, ผู้ติดต่อ: เบอร์โทรหรืออีเมล"`);
  });
  it('the window says the same (the file is attached in the panel, so no button for it here)', () => {
    at.ui = { wonDlg: 'a' };
    expect(lines(html(engine(), () => <WonDialog />))).toEqual([
      `ใบเสนอราคาที่ยืนยันยอดแล้ว มีเลขที่ ${NO} แล้ว ยังไม่ได้แนบไฟล์`,
      'แผนชำระเงิน ยังไม่มี ตั้งแผนชำระ',
      'ผู้ติดต่อ: เบอร์โทรหรืออีเมล ยังไม่มี เพิ่มผู้ติดต่อ',
    ]);
  });
});
