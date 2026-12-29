import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { useApp } from '../state';
import type { GccEngine } from '../lib/engine';
import { daysBetween, dmTh, fmtN, localDay } from '../lib/format';
import { dealMoney, fmtMoney, jobServices, type SalesState } from '../lib/sales';
import { svcText } from '../lib/jobs';
import { MONTHS_TH, dayTh } from '../lib/cashUi';
import { shortName } from '../lib/salesUi';
import {
  canReclose, canTick, chkMatch, isWaiting, mineToFix, sumRows, waitingElsewhere, yearCheck, ymOf, ymTh,
  type ChkRow, type MonthRow,
} from '../lib/payCheck';
import { NO_CAT, X_CHK_F, carriedOwed, expNoteOf, netOf, pctWord, rowWhat, type ExpLine, type XChkF, type XRow } from '../lib/expenseMoney';
import { CashGroups, TICK_ALL, cashNote, checkActs, checkState, type CashGroup, type CashRow } from './CashGroups';
import { DialogActions, Modal } from './Dialog';
import { SHOWABLE } from './DocAttach';
import { Select } from './Select';
import { useSalesActs } from './SalesToast';
import { ExcelDialog, TickBox, useOpenMonth } from './MonthCheck';
import { ProgressLine } from './ProgressLine';
import { jointLineParts } from '../lib/cashUi';
import { jointOf } from '../lib/sales';
import { jointNo } from '../lib/joint';
import { ownersLine } from '../lib/owners';
import { SubBits } from './Bits';

/**
 * Job expenses in the Cashflow tab, for those who see them (ดูค่าใช้จ่ายและกำไรของงาน; lib/expenseMoney.ts does
 * the work; the year's sums stand in the cards at the top, components/CashCards.tsx): the switch เงินเข้า /
 * เงินออก of the month check, and its out side: a month (or the year) of paid expenses with their check, the bills
 * not paid yet, closing the month's money out, and the year table of the out side. The check works as the
 * income's (the same rows, chips, rules and words): holders of ตรวจยืนยันรับเงิน tick, confirm, send back with a
 * note, undo, acknowledge an expense cancelled after its check, and close; the recorder of an expense can't
 * check it; everyone else who sees expenses reads it. Money out is never red (red is late money).
 */

const m0 = (n: number) => fmtMoney(Math.round(n * 100) / 100) || '0';
const MONTH_IDX = Array.from({ length: 12 }, (_, i) => i);

/** Whether this account sees job expenses (the team script sends them only then). */
export const seesExp = (e: Pick<GccEngine, 'can'>) => e.can('view.money') && e.can('view.exp');

// ------------------------------------------------------------------ the switch

/** The month check's two sides: เงินเข้า (the income check) and เงินออก (job expenses), each with how many wait. */
export function SideSeg({ side, onSide, waitIn, waitOut }: { side: 'in' | 'out'; onSide: (s: 'in' | 'out') => void; waitIn: number; waitOut: number }) {
  return (
    <div className="xo-side">
      <div className="seg" role="group" aria-label="แสดงเงินเข้าหรือเงินออก">
        <button type="button" aria-pressed={side === 'in'} onClick={() => onSide('in')} title="เงินที่รับจากลูกค้า">เงินเข้า{waitIn > 0 && <span className="n">รอตรวจ {fmtN(waitIn)}</span>}</button>
        <button type="button" aria-pressed={side === 'out'} onClick={() => onSide('out')} title="ค่าใช้จ่ายของงาน">เงินออก{waitOut > 0 && <span className="n">รอตรวจ {fmtN(waitOut)}</span>}</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the out side of the month check

/** "ปิดเดือน" of the money out: the engine works out the whole month itself (every deal's expenses). */
function useCloseOut() {
  const { engine: e } = useApp();
  const acts = useSalesActs();
  return (ym: string) => {
    const v = e.closeMonthOut(ym);
    acts.say(v ? `ปิดเดือนเงินออก ${ymTh(ym)} แล้ว | ตรวจแล้ว ${fmtN(v.n)} รายการ${v.amt != null ? ' ' + m0(v.amt) + ' บาท' : ''}` : `ปิดเงินออก ${ymTh(ym)} ไม่ได้ ยังมีค่าใช้จ่ายในเดือนนี้ที่ยังไม่ได้ตรวจ`, { ms: 5000 });
  };
}
const CLOSE_ALL = 'ปิดทั้งเดือน รวมรายการที่ไม่อยู่ในตัวกรอง';

/**
 * Open an expense's bill (engine.expBill: this browser's copy, else the team's Drive, kept as the bill's own
 * copy that signing out and a lost เปิดเอกสารแนบ clear, never a document's): the
 * tab is opened within the click, then filled (a pop-up opened after a slow download would be blocked).
 */
export async function openOutBill(e: Pick<GccEngine, 'expBill'>, x: Pick<ExpLine, 'expId' | 'file'>) {
  const f = x.file;
  if (!f) return;
  const w = SHOWABLE.test(f.mime) ? window.open('', '_blank') : null;
  try {
    const url = URL.createObjectURL(await e.expBill({ id: x.expId, file: f }));
    if (w) w.location.href = url;
    else {
      const a = document.createElement('a');
      a.href = url;
      a.download = f.name;
      a.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (err) {
    w?.close();
    window.alert('เปิดบิลไม่สำเร็จ: ' + ((err as Error)?.message || err));
  }
}

/**
 * The out side of the month card: the month (or the year) of money out with three figures (paid, still to
 * pay, and what is left of the money received), how much accounting has checked, the filter, and the
 * expenses: paid ones with their check, the bills not paid yet, and the checks whose expense no longer counts.
 * `rows`: the year's out rows through the page's filter; `wide` the filter over every year; `team` every
 * row (closing covers the whole month); `inRows` / `inTeam` the income side's, for the money left and the file.
 */
export function ExpCheck({ S, rows, wide, team, inRows, inTeam, filter: fw, year, scope, today, phone, ticks, side }: {
  S: SalesState; rows: XRow[]; wide: XRow[]; team: XRow[]; inRows: ChkRow[]; inTeam: ChkRow[]; filter: string; year: string; scope: number | 'y'; today: string; phone: boolean;
  /** the box that ticks every line (not on a phone) */ ticks: boolean; side: ReactNode;
}) {
  const { engine: e, ui, set } = useApp();
  const acts = useSalesActs();
  const open = useOpenMonth();
  const closeOut = useCloseOut();
  const me = e.me();
  const checker = e.can('pay.check');
  const block = e.expCheckBlock();
  const ce = +year - 543;
  const ym = scope === 'y' ? '' : ymOf(ce, scope);
  const inScope = ym ? rows.filter((r) => r.ym === ym) : rows;
  const sum = sumRows(inScope);
  const got = sumRows(ym ? inRows.filter((r) => r.ym === ym) : inRows).got;
  const f = ui.slXchkF;
  const counts = Object.fromEntries(X_CHK_F.map((x) => [x.id, inScope.filter((r) => chkMatch(r, x.id)).length])) as Record<XChkF, number>;
  const list = inScope.filter((r) => chkMatch(r, f));
  const closes = e.monthClosesOut();
  const close = ym ? closes[ym] || null : null;
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ret, setRet] = useState<XRow | null>(null);
  const [xl, setXl] = useState(false);
  useEffect(() => setSel(new Set()), [scope, f, year]);
  const may = checker && !block;
  const tickable = may ? list.filter((r) => canTick(r, me)) : [];
  const picked = tickable.filter((r) => sel.has(r.key));
  const toggle = (k: string) => setSel((s) => {
    const n = new Set(s);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  });
  const allOn = tickable.length > 0 && picked.length === tickable.length;
  const check = (rs: XRow[]) => {
    const keys = e.checkExps(rs);
    if (!keys.length) return;
    const amt = rs.filter((r) => keys.includes(r.key)).reduce((a, r) => a + r.amt, 0);
    setSel(new Set());
    acts.say(`ตรวจเงินออกแล้ว ${fmtN(keys.length)} รายการ | ${m0(amt)} บาท`, { acts: [{ label: 'เลิกทำ', act: 'expUndo' }], ms: 12000 });
  };
  const undo = (r: XRow) => {
    const n = e.undoExpChecks([r.key]);
    acts.say(n ? `เลิกทำแล้ว ${r.deal ? shortName(r.deal.client) : ''} กลับเป็น “รอตรวจ”` : 'เลิกทำได้ภายใน 10 นาทีหลังตรวจ และเฉพาะรายการที่คุณตรวจเอง', { ms: 4000 });
  };
  const yearMonths = yearCheck(rows, ce, closes, today, team).months;
  const monthRow = ym ? yearMonths.find((m) => m.ym === ym)! : null;
  const canCloseNow = !!monthRow && monthRow.state === 'can' && may;
  const whole = monthRow ? monthRow.team : sum;
  // the income side of the same scope (the file holds both)
  const inYear = yearCheck(inRows, ce, e.monthCloses(), today, inTeam).months;

  const title = ym ? `ตรวจเงินออก | ${ymTh(ym)}` : `ตรวจเงินออก | ทั้งปี ${year}`;
  const n = sum.gotN + sum.owedN;
  const sub = `${fmtN(n)} รายการ | จ่ายแล้ว ${m0(sum.got)} บาท | ${ym ? `เท่ากับเงินออกจ่ายแล้วของ ${ymTh(ym, true).split(' ')[0]} ในกราฟ` : 'เท่ากับการ์ดจ่ายแล้วทั้งปี'}`;
  const monthOpts = [
    { v: 'y', label: `ทั้งปี ${year}`, n: fmtN(rows.filter((r) => r.kind !== 'orphan').length) + ' รายการ' },
    ...MONTH_IDX.map((i) => {
      const c = sumRows(rows.filter((r) => r.ym === ymOf(ce, i)));
      const w = c.wait + c.changed;
      return { v: String(i), label: ymTh(ymOf(ce, i)), sub: c.got || c.owed ? `จ่ายแล้ว ${m0(c.got)}${w ? ` | รอตรวจ ${w}` : ''}` : 'ไม่มีเงินออก', n: c.gotN + c.owedN ? fmtN(c.gotN + c.owedN) : '' };
    }),
  ];
  const monthPick = (
    <Select variant="tool" prefix="เดือน" label="เดือนที่ตรวจ" value={scope === 'y' ? 'y' : String(scope)} shown={ym ? ymTh(ym) : `ทั้งปี ${year}`} search={false} width={300} className={phone ? 'mc-ph-sel' : undefined} options={monthOpts} onChange={(v) => open(v === 'y' ? 'y' : +v)} />
  );
  const xlBtn = <button type="button" className={'btn ' + (phone ? 'sm mc-ph-x' : 'sm')} onClick={() => setXl(true)}>{ym ? 'ดาวน์โหลด Excel เดือนนี้' : 'ดาวน์โหลด Excel ทั้งปี'}</button>;
  const closeBtn = canCloseNow && <button type="button" className="btn sm" title={fw ? CLOSE_ALL : undefined} onClick={() => closeOut(ym)}>ปิดเดือนเงินออก</button>;

  // the three figures
  const nm = ym ? 'เดือนนี้' : 'ทั้งปี';
  // bills of earlier months still unpaid (as the income side's late money): the words open this year's
  // unpaid bills, and each earlier year that holds some has its own link
  const carried = ym ? carriedOwed(wide, ym) : { n: 0, amt: 0, years: [] };
  const owedIn = (be: string) => {
    if (be === year) return (set({ slXchkF: 'owed' }), open('y'));
    set({ slYear: be, slChkM: 'y', slXchkF: 'owed', slCashShow: '' });
    requestAnimationFrame(() => document.getElementById('mc-card')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  const carriedWords = `ค้างจากเดือนก่อน ${fmtN(carried.n)} รายการ | ${m0(carried.amt)} บาท`;
  const carriedTxt = carried.n > 0 && (
    <>
      {' | '}
      {carried.years.some((x) => x.be === year) ? <button type="button" className="lnk" title={`ดูบิลค้างจ่ายทั้งปี ${year}`} onClick={() => owedIn(year)}>{carriedWords}</button> : carriedWords}
      {carried.years.filter((x) => x.be !== year).map((x) => <Fragment key={x.be}> | <button type="button" className="lnk" title={`ดูบิลค้างจ่ายปี ${x.be} | ${fmtN(x.n)} รายการ`} onClick={() => owedIn(x.be)}>ดูปี {x.be}</button></Fragment>)}
    </>
  );
  const net = netOf(got, sum.got);
  const figs = (
    <div className="mc-figs">
      <div className="mc-fig">
        <span className="mc-fig-l">จ่ายแล้ว{nm}</span>
        <span className={'mc-fig-v' + (sum.got ? '' : ' zero')}>{m0(sum.got)}<small>บาท</small></span>
        <span className="mc-fig-f">{sum.gotN ? `${fmtN(sum.gotN)} รายการ | ล่าสุด ${dmTh(sum.lastGot)} | นับตามวันที่จ่าย` : 'ยังไม่มีค่าใช้จ่ายที่จ่าย'}</span>
      </div>
      <div className="mc-fig">
        <span className="mc-fig-l">ค้างจ่าย</span>
        <span className={'mc-fig-v' + (sum.owed ? '' : ' zero')}>{m0(sum.owed)}<small>บาท</small></span>
        <span className="mc-fig-f">
          {sum.owedN ? `${fmtN(sum.owedN)} รายการ | บิลลงวันที่${ym ? 'ในเดือนนี้' : 'ในปีนี้'} ยังไม่ได้จ่าย` : 'ไม่มีบิลค้างจ่าย'}
          {carriedTxt}
        </span>
      </div>
      <div className="mc-fig">
        <span className="mc-fig-l">คงเหลือสุทธิ{nm}</span>
        <span className={'mc-fig-v' + (got || sum.got ? '' : ' zero')}>{m0(net.net)}<small>บาท</small></span>
        <span className="mc-fig-f">เงินเข้า {m0(got)} − จ่ายแล้ว {m0(sum.got)}{net.pct != null ? ` | เหลือ ${pctWord(net.pct)}` : ''}</span>
      </div>
    </div>
  );

  // the closed month's banner (the whole month against its close)
  const drift = close && monthRow ? monthRow.drift : null;
  const k = drift ? drift.redo + drift.orphans + drift.moved : 0;
  const reclose = may && canReclose(whole, ym, drift, today);
  const banner = close && (
    <div className="mc-closed">
      <span className="mc-closed-1">
        <b>ปิดเดือนเงินออกแล้ว</b>
        <span>{close.by || 'บัญชี'} | {dayTh(localDay(close.at))} | ตอนปิด ตรวจแล้วครบ {fmtN(close.n)} รายการ{close.amt != null ? ` ${m0(close.amt)} บาท` : ''}</span>
        {may && <><span className="sp" /><button type="button" className="lnk" onClick={() => (e.reopenMonthOut(ym), acts.say(`เปิดเดือนเงินออก ${ymTh(ym)} อีกครั้งแล้ว`))}>เปิดเดือนอีกครั้ง</button></>}
      </span>
      {drift?.flagged && (
        <span>
          {k ? <>มีรายการเปลี่ยนหลังปิดเดือน <b>{fmtN(k)} รายการ</b>{drift.redo ? ` | ต้องตรวจใหม่ ${fmtN(drift.redo)}` : ''}{drift.moved ? ` | ย้ายไปเดือนอื่น ${fmtN(drift.moved)}` : ''}{drift.orphans ? ` | ยกเลิกหลังตรวจ ${fmtN(drift.orphans)} รอรับทราบ` : ''}</> : <>ยอดที่ตรวจแล้วเปลี่ยนจากตอนปิด</>}
          {' '}| จ่ายแล้วเดือนนี้{fw ? 'ทั้งเดือน' : ''}ตอนนี้ {m0(whole.got)} บาท {close.amt == null ? '' : Math.abs(close.amt - whole.got) < 0.005 ? 'เท่ากับตอนปิด' : `ตอนปิด ${m0(close.amt)} บาท`}
          {reclose && <> | <button type="button" className="lnk" onClick={() => closeOut(ym)}>ปิดเดือนอีกครั้งด้วยยอดนี้</button></>}
        </span>
      )}
    </div>
  );

  // how far accounting has got
  const pct = sum.amt ? Math.min(100, Math.round((sum.okAmt / sum.amt) * 100)) : 0;
  const elsewhere = ym ? waitingElsewhere(wide, ym) : { n: 0, months: [], years: [], words: '' };
  const outside = fw && ym && !close ? whole.n - whole.ok + whole.orphans - (sum.n - sum.ok + sum.orphans) : 0;
  const roNote = !checker ? 'ฝ่ายบัญชีเป็นผู้ตรวจ | คุณดูสถานะได้อย่างเดียว' : block === 'name' ? 'ใส่ชื่อของคุณที่แท็บอัปเดตข้อมูลก่อน จึงจะตรวจได้' : '';
  const prog = (
    <div className="mc-prog">
      {sum.n ? (
        <span className="mc-prog-t">บัญชีตรวจเงินออกแล้ว <b>{fmtN(sum.ok)} จาก {fmtN(sum.n)} รายการ</b><i className="mc-bar"> | </i><span className="mc-nw">{m0(sum.okAmt)} จาก {m0(sum.amt)} บาท</span></span>
      ) : (
        <span className="mc-prog-t">{sum.gotN ? 'ค่าใช้จ่ายในช่วงนี้อยู่ก่อนเดือนที่เริ่มตรวจ ไม่ต้องตรวจ' : `ยังไม่มีค่าใช้จ่ายที่จ่ายให้ตรวจ${ym ? 'ในเดือนนี้' : 'ในปีนี้'}`}</span>
      )}
      {(elsewhere.n > 0 || outside > 0 || roNote) && (
        <span className="mc-prog-r">
          {elsewhere.n > 0 && <span>รอตรวจในเดือนอื่น {fmtN(elsewhere.n)} รายการ | {elsewhere.words}</span>}
          {outside > 0 && <span>นอกตัวกรองยังไม่ได้ตรวจ {fmtN(outside)} รายการ | ปิดเดือนได้เมื่อตรวจครบทั้งเดือน</span>}
          {roNote && <span className="mc-ro">{roNote}</span>}
        </span>
      )}
      {sum.n > 0 && <ProgressLine p={pct / 100} label={`บัญชีตรวจแล้ว ${pct}% ของค่าใช้จ่ายที่จ่ายแล้ว`} />}
    </div>
  );

  const filter = phone ? (
    <div className="mc-ph-row">
      <Select variant="tool" prefix="แสดง" label="แสดงรายการ" value={f} shown={`${X_CHK_F.find((x) => x.id === f)!.label} | ${fmtN(counts[f])} รายการ`} search={false} className="mc-ph-sel" options={X_CHK_F.map((x) => ({ v: x.id, label: x.label, n: fmtN(counts[x.id]) }))} onChange={(v) => set({ slXchkF: v as XChkF })} />
    </div>
  ) : (
    <div className="utabs mc-f" role="group" aria-label="แสดงรายการเงินออก">
      {X_CHK_F.map((x) => (
        <button key={x.id} type="button" aria-pressed={f === x.id} onClick={() => set({ slXchkF: x.id })}>
          {x.label} <span className="n">{fmtN(counts[x.id])}</span>
        </button>
      ))}
    </div>
  );

  const bulk = picked.length > 0 && (
    <div className="mc-bulk" role="region" aria-label="รายการที่เลือก">
      <span className="mc-bulk-t">เลือก <b>{fmtN(picked.length)} รายการ</b> | {m0(picked.reduce((a, r) => a + r.amt, 0))} บาท</span>
      <span className="sp" />
      <button type="button" className="quiet" onClick={() => setSel(new Set())}>ล้างที่เลือก</button>
      <button type="button" className="btn pri sm" onClick={() => check(picked)}>ตรวจทั้งหมดที่เลือก</button>
    </div>
  );

  const groups: { key: string; name: string; rows: XRow[]; right: string }[] = [];
  if (ym) {
    const paid = list.filter((r) => r.kind === 'got');
    const c = sumRows(paid);
    groups.push({ key: 'got', name: 'จ่ายแล้ว', rows: paid, right: [c.ok ? `ตรวจแล้ว ${c.ok}` : '', c.wait + c.changed ? `รอตรวจ ${c.wait + c.changed}` : '', c.back ? `ส่งกลับแก้ไข ${c.back}` : ''].filter(Boolean).join(' | ') });
    groups.push({ key: 'owed', name: 'ค้างจ่าย', rows: list.filter((r) => r.kind === 'owed'), right: 'ยังไม่ได้จ่าย ไม่นับในยอดจ่ายแล้ว' });
    groups.push({ key: 'orphan', name: 'ยกเลิกหลังตรวจ', rows: list.filter((r) => r.kind === 'orphan'), right: 'ไม่นับในยอด' });
  } else
    MONTH_IDX.forEach((i) => {
      const rs = list.filter((r) => r.ym === ymOf(ce, i));
      if (!rs.length) return;
      // the band's sum holds the bills not paid yet too: it says how much of it is which
      const c = sumRows(rs);
      groups.push({ key: 'm' + i, name: ymTh(ymOf(ce, i)), rows: rs, right: c.owed ? `จ่ายแล้ว ${m0(c.got)} | ค้างจ่าย ${m0(c.owed)}` : '' });
    });
  const shown = groups.filter((g) => g.rows.length);
  const sumOf = (g: { key: string; rows: XRow[] }) => g.rows.filter((r) => (g.key === 'orphan') === (r.kind === 'orphan')).reduce((a, r) => a + r.amt, 0);
  const since = ymTh(e.payChkCfg().since.slice(0, 7));
  // a line as the register shows it, as the money-in lines are (MonthCheck)
  const row = (r: XRow): CashRow => {
    const d = r.deal, x = r.x, owed = r.kind === 'owed', by = r.by.join(', ') || 'ไม่ระบุ', when = owed ? 'บิล ' : 'จ่าย ';
    const open = d ? () => set({ deal: d.id }) : undefined;
    // a joint quotation's expense says whose: the quotation's ("ใบเสนอราคาร่วม QT-… | 4 บริษัท"), or one company's of it
    const j = d ? x?.joint : null, g = d && j ? jointOf(S, d) : null;
    const days = r.date && r.date <= today ? daysBetween(r.date, today) : 0;
    return {
      key: r.key,
      tick: may && canTick(r, me) && <TickBox on={sel.has(r.key)} label={`เลือก ${d ? shortName(d.client) + ' ' : ''}${rowWhat(r)} ${m0(r.amt)} บาท`} onClick={() => toggle(r.key)} />,
      name: { w: d ? shortName(d.client) : 'งานที่ถูกลบ', tip: d ? [d.client, d.section && 'หมวด ' + d.section, ownersLine(d), 'เปิดรายละเอียด'].filter(Boolean).join(' | ') : '' }, open,
      svc: d ? svcText(jobServices(S, d)) : '', no: d && !j ? dealMoney(S, d).fcDoc?.docNo : '',
      under: j ? jointLineParts({ joint: j }, g ? jointNo(S, g) : '') : [],
      what: { w: x ? x.c || NO_CAT : 'รายการที่ลบแล้ว', sub: x?.n || (x?.joint?.part ? `ส่วนของ ${x.joint.part} บริษัท จากบิล ${m0(x.full)}` : '') },
      amt: r.amt, amtTip: r.kind === 'orphan' ? 'ยอดตอนที่ตรวจ' : 'ตามบิล รวม VAT',
      day: { w: when + dmTh(r.date), tip: when + dayTh(r.date) },
      who: r.kind === 'orphan' ? undefined : { w: by, is: 'บันทึกโดย', tip: 'บันทึกโดย ' + by },
      file: x && <Bill x={x} />,
      // (a bill not paid yet is never red: red is late money)
      state: owed ? { w: days ? `ค้างจ่าย ${fmtN(days)} วัน` : 'ค้างจ่าย', tip: days ? 'นับจากวันที่ในบิล' : r.date > today ? 'บิลยังไม่ถึงวันที่' : 'บิลลงวันที่วันนี้' } : checkState(r, since),
      acts: may && checkActs(r, me, { check: () => check([r]), back: () => setRet(r), undo: () => undo(r), ack: () => (e.ackExpOrphan(r), acts.say('รับทราบแล้ว นำรายการออกแล้ว', { ms: 3000 })) }),
      note: cashNote(r, expNoteOf(r), r.kind === 'got' && r.state === 'back' && !may && d && mineToFix(r, me) ? open : undefined),
    };
  };
  const shownList: CashGroup[] = shown.map((g) => ({ key: g.key, name: g.name, count: `${fmtN(g.rows.length)} รายการ`, sum: sumOf(g), right: g.right, rows: g.rows.map(row) }));
  // (a phone has the box that ticks every line only where the money in has it too)
  const tickAll = may && (!phone || (ticks && tickable.length > 0)) && <TickBox on={allOn} mixed={picked.length > 0 && !allOn} disabled={!tickable.length} label={TICK_ALL} onClick={() => setSel(allOn ? new Set() : new Set(tickable.map((r) => r.key)))} />;

  return (
    <section className={'cf-card mc-card' + (phone ? ' mc-ph' : '')} id="mc-card" aria-labelledby="xo-t">
      <div className="cf-h">
        <div>
          <h3 className="cf-t" id="xo-t" tabIndex={-1}>{title}</h3>
          <span className="cf-s">{sub}</span>
        </div>
        {!phone && <div className="mc-tools-r">{monthPick}{closeBtn}{xlBtn}</div>}
      </div>
      {side}
      {phone && <div className="mc-ph-row">{monthPick}</div>}
      {figs}
      {banner}
      {prog}
      {filter}
      {bulk}
      <CashGroups names={{ what: 'ค่าใช้จ่าย', who: 'ผู้บันทึก', file: 'ใบเสร็จ' }} groups={shownList} phone={phone} all={tickAll} by="xo-t" cls=" out" />
      {!shown.length && <div className="cf-empty">{inScope.length ? 'ไม่มีรายการตามที่เลือก' : ym ? `${ymTh(ym)} ไม่มีค่าใช้จ่ายที่จ่ายและไม่มีบิลค้างจ่าย` : `ยังไม่มีค่าใช้จ่ายของงานในปี ${year} | บันทึกค่าใช้จ่ายได้ที่การ์ด “ค่าใช้จ่ายของงาน” ในรายละเอียดงาน`}</div>}
      {phone && <div className="mc-ph-row">{closeBtn}{xlBtn}</div>}
      {ret && <ReturnDialog S={S} r={ret} onClose={() => setRet(null)} />}
      {xl && (
        <ExcelDialog
          S={S}
          rows={ym ? inRows.filter((r) => r.ym === ym) : inRows}
          months={ym ? inYear.filter((m) => m.ym === ym) : inYear}
          ym={ym || null}
          ce={ce}
          year={year}
          filter={fw}
          out={{ rows: inScope, months: ym ? [monthRow!] : yearMonths }}
          outFirst
          onClose={() => setXl(false)}
        />
      )}
    </section>
  );
}

/** The bill: its file (opens it, for those who may open attached documents), or that there is none. */
function Bill({ x }: { x: ExpLine }) {
  const { engine: e } = useApp();
  if (!x.file) return <span className="cg-w mute">ไม่มีไฟล์</span>;
  const name = x.file.name;
  return e.can('docs.open') ? <button type="button" className="lnk" title={name} onClick={() => void openOutBill(e, x)}>เปิดไฟล์</button> : <span title={name}>มีไฟล์</span>;
}

/** "ส่งกลับแก้ไข" of an expense: its facts and a note (required) to whoever recorded it. */
function ReturnDialog({ S, r, onClose }: { S: SalesState; r: XRow; onClose: () => void }) {
  const { engine: e } = useApp();
  const acts = useSalesActs();
  const [note, setNote] = useState('');
  const to = r.by[0] || r.deal?.resp || 'คนที่บันทึก';
  const d = r.deal!, x = r.x;
  const send = () => {
    if (!note.trim()) return;
    if (e.returnExp(r, note)) acts.say(`ส่งกลับให้ ${to} แก้ไขแล้ว`, { ms: 4000 });
    onClose();
  };
  return (
    <Modal title={`ส่งกลับแก้ไข | ${shortName(d.client)}`} onClose={onClose} width={600} focus="field">
      <dl className="mc-dl">
        <dt>งาน</dt>
        <dd><span>{d.client}</span><small><SubBits w={[dealMoney(S, d).fcDoc?.docNo, d.section, ownersLine(d)]} /></small></dd>
        <dt>ค่าใช้จ่าย</dt>
        <dd><span>{x ? x.c || NO_CAT : '—'}</span>{x?.n && <small>{x.n}</small>}</dd>
        <dt>ยอด</dt>
        <dd><span>{m0(r.fp?.amt ?? r.amt)} บาท</span><small>ตามบิล รวม VAT</small></dd>
        <dt>วันที่จ่าย</dt>
        <dd><span>{dayTh(r.date)}</span><small>บันทึกโดย {r.by.join(', ') || 'ไม่ระบุ'}{x?.bill ? ` | บิลลงวันที่ ${dayTh(x.bill)}` : ''}</small></dd>
        <dt>บิล</dt>
        <dd><span>{x?.file ? x.file.name : 'ไม่มีไฟล์'}</span></dd>
      </dl>
      <label className="mc-ret">
        บอก {to} ว่าต้องแก้อะไร
        <textarea rows={3} value={note} maxLength={300} onChange={(ev) => setNote(ev.target.value)} placeholder="เช่น ยอดไม่ตรงกับบิล ช่วยแนบใบเสร็จตัวจริง" data-autofocus="" />
        <small>{to} จะเห็นข้อความนี้ในหน้า Cashflow ส่วนเงินออก | ระหว่างรอแก้ ยอดนี้ยังนับเป็นเงินออกตามเดิม</small>
      </label>
      <DialogActions>
        <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
        <button type="button" className="btn pri" disabled={!note.trim()} onClick={send}>ส่งกลับให้ {to} แก้ไข</button>
      </DialogActions>
    </Modal>
  );
}

// ------------------------------------------------------------------ the year table of the out side

/**
 * "สรุปรายเดือน | เงินออก | ปี 2569": each month's paid and unpaid money, what is left of the money received,
 * the check of its money out and closing it; a row opens its month above. The totals equal the cards.
 */
export function ExpYearCheck({ S, rows, team, inRows, inTeam, filter, year, scope, today, phone, side }: {
  S: SalesState; rows: XRow[]; team: XRow[]; inRows: ChkRow[]; inTeam: ChkRow[]; filter: string; year: string; scope: number | 'y'; today: string; phone: boolean; side: ReactNode;
}) {
  const { engine: e } = useApp();
  const [xl, setXl] = useState(false);
  const open = useOpenMonth();
  const closeOut = useCloseOut();
  const ce = +year - 543;
  const Y = yearCheck(rows, ce, e.monthClosesOut(), today, team);
  const may = e.can('pay.check') && !e.expCheckBlock();
  const pick = scope === 'y' ? '' : ymOf(ce, scope);
  const gotOf = (ym: string) => inRows.filter((r) => r.kind === 'got' && r.ym === ym).reduce((a, r) => a + r.amt, 0);
  const chk = (m: MonthRow) => {
    const c = m.sum;
    if (!c.gotN) return c.owedN ? <span className="cf-mute">ยังไม่ได้จ่าย</span> : null;
    if (!c.n) return <span className="cf-mute">ก่อนเริ่มตรวจ</span>;
    if (c.ok === c.n && !c.orphans) return <span className="mc-chk"><span className="st done">ตรวจครบ</span><span className="mc-meta">{fmtN(c.n)} รายการ</span></span>;
    const extra = [c.wait + c.changed ? `รอตรวจ ${c.wait + c.changed}` : '', c.back ? `ส่งกลับแก้ไข ${c.back}` : '', c.orphans ? `ยกเลิกหลังตรวจ ${c.orphans}` : ''].filter(Boolean);
    return <span className="cf-cell"><span>ตรวจแล้ว {fmtN(c.ok)} จาก {fmtN(c.n)}</span><small>{extra.join(' | ')}</small></span>;
  };
  const closeCell = (m: MonthRow) => {
    if (m.state === 'closed')
      return (
        <span className="cf-cell">
          <span>ปิดแล้ว</span>
          <small>{[m.drift?.flagged ? 'มีรายการเปลี่ยนหลังปิด' : '', [m.close!.by, dmTh(localDay(m.close!.at))].filter(Boolean).join(' ')].filter(Boolean).join(' | ')}</small>
        </span>
      );
    if (m.state === 'current') return <span className="cf-mute">เดือนปัจจุบัน</span>;
    if (m.state === 'can') return may ? <button type="button" className="btn xs" title={filter ? CLOSE_ALL : undefined} onClick={(ev) => (ev.stopPropagation(), closeOut(m.ym))}>ปิดเดือน</button> : <span className="cf-mute">ยังไม่ปิด</span>;
    if (m.state === 'open') return filter ? <span className="cf-cell"><span className="cf-mute">ตรวจยังไม่ครบ</span><small>ทั้งเดือน ตรวจแล้ว {fmtN(m.team.ok)} จาก {fmtN(m.team.n)}</small></span> : <span className="cf-mute">ตรวจยังไม่ครบ</span>;
    return null;
  };
  const money = (v: number) => (v ? m0(v) : <span className="cf-mute">—</span>);
  const T = Y.total;
  const totGot = Y.months.reduce((a, m) => a + gotOf(m.ym), 0);
  const xlBtn = <button type="button" className="btn sm" onClick={() => setXl(true)}>ดาวน์โหลด Excel ทั้งปี</button>;
  return (
    <section className="cf-card" id="mc-year" aria-labelledby="xo-yt-t">
      <div className="cf-h">
        <div>
          <h3 className="cf-t" id="xo-yt-t">สรุปรายเดือน | เงินออก | ปี {year}</h3>
          <span className="cf-s">{phone ? 'แตะ' : 'กด'}เดือนเพื่อเปิดรายการในส่วนตรวจเงินออกด้านบน | จ่ายแล้วนับตามวันที่จ่าย | คงเหลือ = เงินเข้าแล้ว − จ่ายแล้ว{filter ? ' | ปิดเดือนนับทุกรายการของเดือน ไม่ขึ้นกับตัวกรอง' : ''}</span>
        </div>
        {!phone && xlBtn}
      </div>
      {side}
      {phone ? (
        <div className="mc-yl">
          {Y.months.map((m, i) => {
            const c = m.sum, any = c.gotN + c.owedN + c.orphans + (m.drift?.flagged ? 1 : 0);
            return (
              <div key={m.ym} className={'mc-yl-r' + (m.ym === pick ? ' cur' : '') + (any ? '' : ' empty')}>
                <button type="button" className="mc-yl-b" aria-pressed={m.ym === pick} disabled={!any} onClick={() => open(i)}>
                  <span className="mc-yl-1"><b>{ymTh(m.ym).split(' ')[0]}</b><span>{c.got ? 'จ่าย ' + m0(c.got) : '—'}</span></span>
                  {any > 0 && <span className="mc-yl-2">{[c.owed ? `ค้างจ่าย ${m0(c.owed)}` : '', `คงเหลือ ${m0(gotOf(m.ym) - c.got)}`].filter(Boolean).join(' | ')}</span>}
                </button>
                {(any > 0 || m.close) && <span className="mc-yl-3">{chk(m)}{closeCell(m)}</span>}
              </div>
            );
          })}
          <div className="mc-yl-r tot xo-tot">
            <span className="mc-yl-1"><b>รวมปี {year}</b><span>จ่าย {m0(T.got)}</span></span>
            <span className="mc-yl-2">ค้างจ่าย {m0(T.owed)} | คงเหลือ {m0(totGot - T.got)} | ตรวจแล้ว {fmtN(T.ok)} จาก {fmtN(T.n)} | ปิดแล้ว {fmtN(Y.closed)} เดือน</span>
          </div>
          <div className="mc-ph-row">{xlBtn}</div>
        </div>
      ) : (
        <table className="cf-list mc-yt xo-yt" aria-label={`สรุปรายเดือน เงินออก ปี ${year}`}>
          <colgroup><col className="y-m" /><col className="y-n" /><col className="y-n" /><col className="y-n" /><col className="y-c" /><col className="y-x" /></colgroup>
          <thead>
            <tr><th>เดือน</th><th className="r">จ่ายแล้ว (บาท)</th><th className="r">ค้างจ่าย</th><th className="r">คงเหลือสุทธิ</th><th>บัญชีตรวจเงินออก</th><th>ปิดเดือนเงินออก</th></tr>
          </thead>
          <tbody>
            {Y.months.map((m, i) => {
              const c = m.sum, any = c.gotN + c.owedN + c.orphans + (m.drift?.flagged ? 1 : 0);
              const cur = m.ym === pick;
              const g = gotOf(m.ym);
              return (
                <tr key={m.ym} className={'cf-row' + (any ? '' : ' mc-empty') + (cur ? ' mc-cur' : '')} onClick={any ? () => open(i) : undefined}>
                  <td>{any ? <button type="button" className="mc-mo hv-tx" aria-pressed={cur} onClick={(ev) => (ev.stopPropagation(), open(i))}>{MONTHS_TH[i]}{cur && <small>เลือกอยู่</small>}</button> : MONTHS_TH[i]}</td>
                  <td className="r">{money(c.got)}</td>
                  <td className="r">{money(c.owed)}</td>
                  <td className="r">{g || c.got ? m0(g - c.got) : <span className="cf-mute">—</span>}</td>
                  <td>{chk(m)}</td>
                  <td>{closeCell(m)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td>รวมปี {year}</td>
              <td className="r">{m0(T.got)}</td>
              <td className="r">{m0(T.owed)}</td>
              <td className="r">{m0(totGot - T.got)}</td>
              <td><span className="cf-cell"><span>ตรวจแล้ว {fmtN(T.ok)} จาก {fmtN(T.n)}</span><small className="mc-meta">{m0(T.okAmt)} จาก {m0(T.amt)} บาท</small></span></td>
              <td>ปิดแล้ว {fmtN(Y.closed)} เดือน</td>
            </tr>
          </tfoot>
        </table>
      )}
      {xl && <ExcelDialog S={S} rows={inRows} months={yearCheck(inRows, ce, e.monthCloses(), today, inTeam).months} ym={null} ce={ce} year={year} filter={filter} out={{ rows, months: Y.months }} outFirst onClose={() => setXl(false)} />}
    </section>
  );
}

/** Rows of the out side waiting for a check (the switch's count). */
export const waitingOut = (rows: XRow[]) => rows.filter(isWaiting).length;
