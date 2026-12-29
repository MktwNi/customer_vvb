import { Fragment, useMemo, useRef, useState } from 'react';
import { useApp, useEngineVersion, type UIState } from '../state';
import { dmTh, fmtN } from '../lib/format';
import {
  beOf, cashKpis, cashLines, cashYear, filterDeals, fmtMoney, normSalesFilter, quarterOf, wholeBaht as m0,
  type CashKpis, type CashLine, type CashYear, type DateBasis, type Deal, type SalesFilter, type SalesState,
} from '../lib/sales';
import { rangeTh, type Range } from '../lib/dateRange';
import { shortName, trackerFields, liveCount } from '../lib/salesUi';
import { gotShare } from '../lib/cashCards';
import { cashCardWords, cashRows, crossYearTag, dayTh, instWords, monthYearTh, pickHint, splitExample, type CashCsvMode, type CashLens } from '../lib/cashUi';
import { useMedia } from '../components/Sidebar';
import { lessMotion } from '../components/motion';
import { Kpi } from '../components/ui';
import { Modal } from '../components/Dialog';
import { FilterBar, sentence, type FVal } from '../components/FilterBar';
import { AskedMoney } from '../components/AskedMoney';
import { Bits } from '../components/Bits';
import { CashCards } from '../components/CashCards';
import { CashChart, CashKey, chartTitle } from '../components/CashChart';
import { MonthCheck, YearCheck, useOpenMonth } from '../components/MonthCheck';
import { OwedPanel } from '../components/OwedPanel';
import { askedRows, ofEveryYear, otherYears, owedRows } from '../lib/owed';
import { cashCheckRows, chkRows, pageKeep, sumRows, ymOf } from '../lib/payCheck';
// joint quotations (package quotes, item 7): the same money as สรุปผู้บริหาร under a person filter; customers per company
import { customersOf, dealMoney, jobServices, jointAttr } from '../lib/sales';
import { viewCashLines } from '../lib/joint';
import { Check, Pop, Radio } from '../components/Pop';
import { Chevron } from '../components/StageTrack';
// job expenses in the money views (money out, for those who see them; lib/expenseMoney.ts)
import { ExpCheck, ExpYearCheck, SideSeg, seesExp, waitingOut } from '../components/ExpCash';
import { bothCsvRows, expCheckRows, expChkRows, expCsvRows, expKpis, expLines, expPageKeep, expView, expYear, type CashFlow, type ExpYear } from '../lib/expenseMoney';
import { isWaiting, yearCheck } from '../lib/payCheck';
import type { OutXl } from '../components/MonthCheck';
import { cashCsv } from '../lib/cashUi';
import { downloadBlob, todayISO } from '../lib/format';

// ------------------------------------------------------------------ the table's cards in the lens "เงินเข้าตามปี"

/**
 * The cards over the table of the Sales Tracker in the lens "เงินเข้าตามปี", with the sums and the words of Cashflow's own
 * (components/CashCards.tsx): the money that has come in (hero), and no other; beside it the plan (what is due in the year, late
 * in red), and what has no date yet. With a ช่วงเวลา (`range`) the first two count the range's money and say so (cashCardWords).
 * `onLate`: the late figure is a link.
 */
export function CashKpiRow({ K, year, range, onLate }: { K: CashKpis; year: string; range?: { basis: DateBasis; r: Range } | null; onLate: () => void }) {
  const W = cashCardWords(year, range), owes = K.plan + K.undated;
  // (what has no date is in no range: how much of a range's money has come in would leave it out without a word)
  const none = `ยังไม่มีเงินเข้า${W.scope}`, gotFoot = range ? (K.gotN ? <Bits>{`${fmtN(K.gotN)} รายการ`}{`ล่าสุด ${dmTh(K.lastGot)}`}</Bits> : none)
    : <Bits>{K.got ? <>รับแล้ว <b>{gotShare(K.got, K.got + owes)}%</b></> : none}{owes > 0 && <>ค้างรับ <b>{m0(owes)}</b></>}</Bits>;
  const planFoot =
    K.late > 0 || K.dueMonthN > 0 ? (
      <span className="sl-kpi-two">
        {K.late > 0 ? <button type="button" className="lnk sl-kpi-link" onClick={onLate} title="ดูเฉพาะงานที่มีงวดเลยกำหนด">เลยกำหนด <b>{m0(K.late)}</b></button> : <span>ไม่มีงวดเลยกำหนด</span>}
        {K.dueMonthN > 0 && <span>ถึงกำหนดเดือนนี้ {m0(K.dueMonth)}</span>}
      </span>
    ) : K.planN ? <Bits>{`${fmtN(K.planN)} งวด`}{`${K.planN > 1 ? 'เริ่ม' : 'ครบกำหนด'} ${dayTh(K.firstDue)}`}</Bits> : `ไม่มีงวดที่รอรับ${W.scope}`;
  const noDate = K.undatedDeals || K.gotNoDay ? <Bits>{K.undatedDeals > 0 && `${fmtN(K.undatedDeals)} งาน`}{K.undatedDeals > 0 && 'ยังไม่อยู่ในแผนรับเงิน'}{K.gotNoDay > 0 && `รับแล้วแต่ไม่มีวันที่ ${m0(K.gotNoDay)}`}</Bits> : 'ไม่มีงานที่รอกำหนดวัน';
  return (
    <div className="kpis sl-kpis in3">
      <Kpi hero label={W.heroR ? <>{W.hero} <span className="sl-kpi-r">{W.heroR}</span></> : W.hero} value={m0(K.got)} unit="บาท" title={W.heroTitle} foot={gotFoot} />
      <Kpi label={W.plan} value={m0(K.plan)} unit="บาท" zero={!K.plan} foot={planFoot} />
      <Kpi label="ยังไม่กำหนดวันรับ" value={m0(K.undated)} unit="บาท" zero={!K.undated} foot={noDate} />
    </div>
  );
}

// ------------------------------------------------------------------ the tab

/** The filters of the Cashflow tab back into view state (the year and the lens are the page's). */
const toCashF = (F: SalesFilter): UIState['slCashF'] => {
  const { year: _y, money: _m, ...rest } = F;
  return Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && v !== '' && v !== null)) as UIState['slCashF'];
};

/**
 * The Sales Tracker's Cashflow tab (cash impl-note §4): each installment in the year it is received or
 * due, whatever the deal's year. The cards at the top (they narrow the list below; components/
 * CashCards.tsx), the filter row (it narrows the deals the money comes from), who still owes (components/
 * OwedPanel.tsx) and under it what is planned on jobs without an answer yet (components/AskedMoney.tsx), the chart by month or quarter (a month opens below), the month check for accounting (the year's money a month at a
 * time, or the whole year with the undated bucket after it; components/MonthCheck.tsx), the year table
 * "สรุปรายเดือน", and the CSV.
 */
export function CashView({ S, today, year }: { S: SalesState; today: string; year: string }) {
  const { engine: e, ui, set } = useApp();
  const ver = useEngineVersion();
  const phone = useMedia('(max-width: 760px)');
  // (the tables of the two lists under the chart need more room than it does: on a tablet they are the lines of a phone)
  const listPhone = useMedia('(max-width: 1080px)'), yearPhone = useMedia('(max-width: 960px)');
  const me = e.me();
  const F = normSalesFilter({ year, ...ui.slCashF, money: 'cash' });
  const base = filterDeals(S, { year, money: 'cash' }, today);
  const deals = filterDeals(S, F, today);
  // a ผู้รับผิดชอบ / SOURCE / REFERRAL filter counts a joint quotation by the parts of its companies listed,
  // as สรุปผู้บริหาร and the KPIs do (lib/joint viewCashLines)
  const lines = viewCashLines(S, F, today, deals);
  const Y = cashYear(lines, year), K = cashKpis(Y, year, today);
  // who still owes, of every year, and beside it what is planned on jobs without an answer yet (lib/owed.ts)
  const ofAll = ofEveryYear(S, F, today), attr = jointAttr(F);
  const owes = owedRows(S, ofAll, today, attr), asked = askedRows(S, ofAll, today, attr);
  const own = ofAll.some((d) => d.year === year);
  const mode = ui.slCashMode, show = ui.slCashShow;
  const key = JSON.stringify(ui.slCashF);
  const fields = useMemo(() => trackerFields(S, F, { yearDeals: base, job: '', me, today, dash: true }), [ver, key, year, me, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const value: Record<string, FVal | undefined> = { resp: F.resp, source: F.source, service: F.service, referral: F.referral, section: F.section };
  const filtered = !!(F.resp || F.source || F.service || F.referral || F.section);
  const filterWords = fields.filter((f) => value[f.key]?.v.length).map((f) => sentence(f, value[f.key]!)).join(' | ') || 'ผู้รับผิดชอบ ทุกคน';
  const up = (p: Partial<SalesFilter>) => set({ slCashF: toCashF({ ...F, ...p }) });
  const goYear = (y: string) => set({ slYear: y, slCashShow: '' });
  const down = (el?: Element | null) => el?.scrollIntoView({ block: 'start', behavior: lessMotion() ? 'auto' : 'smooth' });
  /** To the list under the chart, the keyboard and the screen reader along. */
  const toList = () =>
    requestAnimationFrame(() => {
      const box = document.getElementById('mc-card');
      box?.querySelector('h3')?.focus({ preventScroll: true });
      down(box);
    });
  // (all the money of the card pressed: what of the list was looked for before would hide some of it)
  const showList = (s: UIState['slCashShow']) => (set({ slCashShow: s, slChkSide: 'in', ...(s ? { slChkF: 'all' as const } : {}) }), s && toList());
  /** To the jobs that need a date, in the panel of who still owes. */
  const toUndated = () => {
    set({ slOwedTab: 'undated', slOwedM: '', slOwedJob: '' });
    requestAnimationFrame(() => {
      const t = document.getElementById('ow-t');
      t?.focus({ preventScroll: true });
      down(t?.closest('section'));
    });
  };

  // the month check under the chart (lib/payCheck.ts): every deal's lines (a check whose line is gone is an
  // orphan only when no deal holds it); the card and the table show the year through this page's filters,
  // late money carried and lines waiting elsewhere reach into other years, closing a month counts the
  // whole month (`team`); the month open is the picked bar
  const allLines = cashLines(S, Object.values(S.deals), today);
  const ce = +year - 543;
  const { rows, wide, team } = cashCheckRows(chkRows(S, allLines, e.payChecks(), e.payChkCfg().since), ce, pageKeep(S, F, today));
  // money out (job expenses), for those who see them: paid on the paid date, unpaid on the bill date, through
  // the same filter (a joint quotation header's expense as the part of the companies listed); the month
  // check's out side has every deal's rows like the income's
  const xp = seesExp(e);
  const xAll = xp ? expLines(S) : [];
  const X = xp ? expYear(expView(S, F, today, xAll), year) : null;
  const XK = X ? expKpis(X, K.got) : null;
  const xo = xp ? expCheckRows(expChkRows(S, xAll, e.expChecks(), e.payChkCfg().since), ce, expPageKeep(S, F, today)) : null;
  const side = xo ? ui.slChkSide : 'in';
  const anyOut = !!X && X.totals.paid + X.totals.unpaid > 0;
  const chart = mode === 'm' ? { data: Y.months, out: X?.months } : { data: Y.quarters, out: X?.quarters };
  const sideSeg = xo ? <SideSeg side={side} onSide={(v) => set({ slChkSide: v, slCashShow: '' })} waitIn={rows.filter(isWaiting).length} waitOut={waitingOut(xo.rows)} /> : null;
  const outXl: OutXl | undefined = xo
    ? (ym) => {
        const months = yearCheck(xo.rows, ce, e.monthClosesOut(), today, xo.team).months;
        return { rows: ym ? xo.rows.filter((r) => r.ym === ym) : xo.rows, months: ym ? months.filter((m) => m.ym === ym) : months };
      }
    : undefined;
  // a deal whose money falls in more than one year says where the rest is ("ข้ามปี: งวด 3 อยู่ปี 2570")
  const byDeal = new Map<string, CashLine[]>();
  allLines.forEach((l) => byDeal.set(l.deal.id, [...(byDeal.get(l.deal.id) || []), l]));
  const tags = new Map([...byDeal].map(([id, ls]) => [id, crossYearTag(ls, year)]));
  const firstM = rows.find((r) => r.kind !== 'orphan');
  const scope: number | 'y' = ui.slChkM ?? (beOf(today) === year ? +today.slice(5, 7) - 1 : firstM ? +firstM.ym.slice(5, 7) - 1 : 'y');
  const picked = show || scope === 'y' ? null : mode === 'm' ? scope : quarterOf(ymOf(ce, scope) + '-01');
  const open = useOpenMonth();
  const onPick = (i: number | null) => {
    if (i == null) return open('y', undefined, phone);
    if (mode === 'm') return open(i, undefined, phone);
    // a quarter: its month with money (this month when it is in it), else its first
    const ms = [0, 1, 2].map((k) => i * 3 + k);
    const now = beOf(today) === year ? +today.slice(5, 7) - 1 : -1;
    open(ms.includes(now) ? now : ms.find((m) => rows.some((r) => r.ym === ymOf(ce, m) && r.kind !== 'orphan')) ?? ms[0], undefined, phone);
  };

  return (
    <>
      <CashCards
        K={K}
        Y={Y}
        others={otherYears(owes, year)}
        X={XK}
        year={year}
        today={today}
        own={own}
        filtered={filtered}
        checked={sumRows(rows).ok}
        show={show}
        onShow={showList}
        onUndated={toUndated}
        onOut={(f) => (set({ slChkSide: 'out', slXchkF: f, slChkM: 'y', slCashShow: '' }), toList())}
        goYear={goYear}
      />
      <div className="cf-tools">
        <FilterBar
          fields={fields}
          value={value}
          onChange={(k, v) => up({ [k]: v || undefined })}
          anySet={filtered}
          onClearAll={() => set({ slCashF: {} })}
          count={filtered ? { shown: customersOf(S, deals).length, total: customersOf(S, base).length } : null}
          liveCount={(k, d) => liveCount(S, F, k, d, '', today)}
        />
      </div>
      <OwedPanel S={S} rows={owes} year={year} onYear={goYear} today={today} />
      <AskedMoney rows={asked} year={year} />
      <section className="cf-card" aria-labelledby="cf-chart-t">
        <div className="cf-h">
          <div>
            <h3 className="cf-t" id="cf-chart-t">{chartTitle(chart.data, chart.out, mode)} | {`ปี\u00a0${year}`}</h3>
            <span className="cf-s">เงินเข้านับตามวันที่รับเงิน | แผนรับเงินนับตามวันครบกำหนด{anyOut ? ' | เงินออกอยู่ด้านล่าง นับตามวันที่จ่าย ค้างจ่ายนับตามวันที่บิล' : ''}</span>
            {!phone && <CashKey {...chart} />}
          </div>
          <div className="seg" role="group" aria-label="ช่วงของกราฟ">
            <button type="button" aria-pressed={mode === 'm'} onClick={() => set({ slCashMode: 'm', slCashPick: null })}>รายเดือน</button>
            <button type="button" aria-pressed={mode === 'q'} onClick={() => set({ slCashMode: 'q', slCashPick: null })}>รายไตรมาส</button>
          </div>
        </div>
        {phone && <CashKey {...chart} />}
        <CashChart {...chart} mode={mode} year={year} today={today} pick={picked} onPick={onPick} phone={phone} />
        <div className="cf-foot">
          {anyOut
            ? `เงินเข้านับเฉพาะงานที่ได้งานแล้ว${phone ? '' : ' (YES) รวมงานที่ปิดแล้ว'} | เงินออกนับค่าใช้จ่ายของทุกงาน${phone ? '' : ' ได้งานหรือไม่ก็ตาม'}`
            : `นับเฉพาะงานที่ได้งานแล้ว${phone ? '' : ' (YES) รวมงานที่ปิดแล้ว'}`}
          {' | ' + pickHint(mode, phone)}
        </div>
      </section>
      {side === 'out' && xo ? (
        <>
          <ExpCheck S={S} rows={xo.rows} wide={xo.wide} team={xo.team} inRows={rows} inTeam={team} filter={filtered ? filterWords : ''} year={year} scope={scope} today={today} phone={listPhone} ticks={!phone} side={sideSeg} />
          <ExpYearCheck S={S} rows={xo.rows} team={xo.team} inRows={rows} inTeam={team} filter={filtered ? filterWords : ''} year={year} scope={scope} today={today} phone={yearPhone} side={sideSeg} />
        </>
      ) : (
        <>
          <MonthCheck S={S} rows={rows} wide={wide} team={team} filter={filtered ? filterWords : ''} undated={Y.undated} noDay={Y.gotNoDay} year={year} scope={scope} show={show} today={today} phone={listPhone} ticks={!phone} tags={tags} side={sideSeg} outXl={outXl} />
          <YearCheck S={S} rows={rows} team={team} filter={filtered ? filterWords : ''} year={year} scope={show ? 'y' : scope} today={today} phone={yearPhone} side={sideSeg} outXl={outXl} />
        </>
      )}
      {ui.slCashCsv && <CashExport S={S} year={year} lines={lines} Y={Y} X={X} filterWords={filterWords} onClose={() => set({ slCashCsv: false })} />}
    </>
  );
}

// ------------------------------------------------------------------ the CSV

/** What the dialog of the file has picked: what a row of it is, which money, and whether what has no date goes along. */
export interface CsvPick { mode: CashCsvMode; flow: CashFlow; und: boolean }
type CsvFile = ReturnType<typeof cashRows>;

/** "ส่งออก Cashflow ปี 2569 เป็น CSV": one row per amount or the months / quarters summed, with or without what has no date,
 *  through the page's filters. */
function CashExport({ S, year, lines, Y, X, filterWords, onClose }: { S: SalesState; year: string; lines: CashLine[]; Y: CashYear; /** money out (those who see job expenses) */ X: ExpYear | null; filterWords: string; onClose: () => void }) {
  const { engine: e } = useApp();
  const [at, setAt] = useState<CsvPick>({ mode: 'lines', flow: 'in', und: true });
  const save = (file: CsvFile, flow: CashFlow) => {
    if (flow === 'in') e.exportCashCsv(year, lines, at.mode, at.und);
    else downloadBlob(new Blob(['\ufeff' + cashCsv(file)], { type: 'text/csv;charset=utf-8' }), `Cashflow_${flow === 'out' ? 'เงินออก_' : 'เงินเข้าออก_'}${year}_${todayISO()}.csv`);
    onClose();
  };
  return (
    <Modal title={`ส่งออก Cashflow ปี ${year} เป็น CSV`} onClose={onClose} width={X ? 720 : 660}>
      <CsvBody S={S} year={year} Y={Y} X={X} filterWords={filterWords} at={at} onPick={(p) => setAt({ ...at, ...p })} onSave={save} onClose={onClose} />
    </Modal>
  );
}
/** What the dialog holds: the choices, and the first rows of the file as they will be in it. */
export function CsvBody({ S, year, Y, X, filterWords, at, onPick, onSave, onClose }: {
  S: SalesState; year: string; Y: CashYear; X: ExpYear | null; filterWords: string; at: CsvPick;
  onPick: (p: Partial<CsvPick>) => void; onSave: (file: CsvFile, flow: CashFlow) => void; onClose: () => void;
}) {
  // เงินเข้า / เงินออก / ทั้งสองอย่าง (money out only for those who see job expenses)
  const { mode, und } = at, fl: CashFlow = X ? at.flow : 'in';
  const qtNo = (d: Deal) => dealMoney(S, d).fcDoc?.docNo || '';
  const fileOf = (m: CashCsvMode): CsvFile => {
    const inRows = cashRows(S, year, Y, m, und);
    if (fl === 'in' || !X) return inRows;
    // (บริการ: a joint quotation's company under its quotation's services, as the in rows and the screens say)
    const svcOf = (d: Deal) => jobServices(S, d);
    return fl === 'out' ? expCsvRows(year, X, m, und, qtNo, svcOf) : bothCsvRows(year, inRows, X, m, und, qtNo, svcOf);
  };
  const files = { lines: fileOf('lines'), month: fileOf('month'), quarter: fileOf('quarter') }, { head, rows } = files[mode];
  // the preview's columns: the money and its dates (the file has more: the year, the deal's year, หมวด, …)
  const money = new Set(head.map((h, i) => (/บาท/.test(h) ? i : -1)).filter((i) => i >= 0));
  const cols = mode === 'lines' ? (fl === 'in' ? [1, 2, 6, 7, 8, 9, 10] : fl === 'out' ? [1, 2, 6, 8, 9, 10, 11] : [1, 2, 3, 7, 9, 11, 12]) : head.map((_, i) => i).filter((i) => (fl === 'both' ? i === 1 || money.has(i) : i > 0));
  // what has no date, each kind of it by its own name: how much, of how many jobs or bills
  const jobs = (ls: CashLine[]) => `${fmtN(new Set(ls.map((l) => l.deal.id)).size)} งาน`, sum = (ls: { amt: number }[]) => `${m0(ls.reduce((a, l) => a + l.amt, 0))} บาท`;
  const none = [
    fl !== 'out' && Y.undated.length > 0 && { name: 'ยังไม่กำหนดวันรับ', ask: 'รวมรายการ “ยังไม่กำหนดวันรับ”', n: jobs(Y.undated), sum: sum(Y.undated) },
    fl !== 'out' && Y.gotNoDay.length > 0 && { name: 'รับแล้วแต่ไม่มีวันที่', ask: 'รวมเงินที่รับแล้วแต่ไม่มีวันที่', n: jobs(Y.gotNoDay), sum: sum(Y.gotNoDay) },
    fl !== 'in' && !!X?.undated.length && { name: 'บิลที่ยังไม่ระบุวันที่', ask: 'รวมบิลที่ยังไม่ระบุวันที่', n: `${fmtN(X.undated.length)} รายการ`, sum: sum(X.undated) },
  ].filter((x) => !!x);
  const where = mode === 'lines' ? 'อยู่ท้ายไฟล์ เดือนเว้นว่าง' : none.length > 1 ? `เป็น ${none.length} แถวสุดท้าย` : 'เป็นแถวสุดท้าย';
  const some = Y.lines.length + Y.undated.length + Y.gotNoDay.length + (X ? X.lines.length + X.undated.length : 0) > 0;
  const note = [
    fl !== 'out' && (mode === 'lines' ? 'มีทั้งเงินที่รับแล้วและแผนรับเงิน ดูที่คอลัมน์สถานะ' : 'แผนรับเงินคือคอลัมน์เลยกำหนดกับรอรับ ยังไม่ใช่เงินที่เข้าแล้ว'),
    mode === 'lines' && `ในไฟล์มีคอลัมน์ ปีของงาน หมวด ผู้รับผิดชอบ${fl === 'in' ? '' : ' รายละเอียดค่าใช้จ่าย'} และเลขใบเสนอราคาด้วย`,
    fl !== 'in' && 'ค่าใช้จ่ายเป็นยอดตามบิล รวม VAT', fl !== 'in' && 'จ่ายแล้วนับตามวันที่จ่าย ค้างจ่ายตามวันที่บิล',
    mode === 'lines' && 'วันที่แบบ 2026-04-20 ให้ Excel เรียงได้',
  ].filter(Boolean).join(' | ');
  return (
    <div className="cf-dlg" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {X && (
        <div>
          <div className="cf-fl" id="cf-csv-flow">เงินในไฟล์</div>
          <div className="seg" role="group" aria-labelledby="cf-csv-flow">
            <button type="button" aria-pressed={fl === 'in'} onClick={() => onPick({ flow: 'in' })}>เงินเข้า</button>
            <button type="button" aria-pressed={fl === 'out'} onClick={() => onPick({ flow: 'out' })}>เงินออก</button>
            <button type="button" aria-pressed={fl === 'both'} onClick={() => onPick({ flow: 'both' })}>เงินเข้าและเงินออก</button>
          </div>
        </div>
      )}
      <div>
        <div className="cf-fl" id="cf-csv-mode">ข้อมูลในไฟล์</div>
        <div className="seg" role="group" aria-labelledby="cf-csv-mode">
          <button type="button" aria-pressed={mode === 'lines'} onClick={() => onPick({ mode: 'lines' })}>{fl === 'in' ? 'รายงวด' : 'รายการ'} | {fmtN(files.lines.rows.length)} แถว</button>
          <button type="button" aria-pressed={mode === 'month'} onClick={() => onPick({ mode: 'month' })}>สรุปรายเดือน | {fmtN(files.month.rows.length)} แถว</button>
          <button type="button" aria-pressed={mode === 'quarter'} onClick={() => onPick({ mode: 'quarter' })}>สรุปรายไตรมาส | {fmtN(files.quarter.rows.length)} แถว</button>
        </div>
      </div>
      <div>
        <div className="cf-fl">ช่วงและตัวกรอง</div>
        <div>ทั้งปี {year} | {filterWords} <span className="cf-mute">(ตามที่กรองอยู่ในหน้านี้)</span></div>
      </div>
      {none.length > 0 && (
        <label className={'cf-ck' + (und ? ' on' : '')}>
          <input type="checkbox" className="sr-only" checked={und} onChange={(ev) => onPick({ und: ev.target.checked })} />
          <Check on={und} />
          <span>
            {none.length > 1 ? 'รวมรายการที่ไม่มีวันที่' : none[0].ask}
            <small>{none.length > 1 ? none.map((x) => `${x.name} ${x.n} ${x.sum}`).join(' | ') : `${none[0].n} | ${none[0].sum}`} | {where}</small>
          </span>
        </label>
      )}
      <div>
        <div className="cf-fl">ตัวอย่าง{rows.length > 0 && ` ${Math.min(3, rows.length)} แถวแรก`}</div>
        {rows.length ? (
          <div className="cf-prev">
            <table>
              <thead><tr>{cols.map((i) => <th key={i} className={money.has(i) ? 'r' : undefined}>{head[i]}</th>)}</tr></thead>
              <tbody>{rows.slice(0, 3).map((r, j) => <tr key={j}>{cols.map((i) => <td key={i} className={money.has(i) ? 'r' : undefined}>{String(r[i])}</td>)}</tr>)}</tbody>
            </table>
          </div>
        ) : (
          <span className="cf-mute">{some ? 'ไม่มีรายการตามที่เลือก' : 'ยังไม่มีรายการในปีนี้'}</span>
        )}
      </div>
      <p className="cf-dnote">{note}</p>
      <div className="dlg-act">
        <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
        <button type="button" className="btn pri" onClick={() => onSave(files[mode], fl)}>ส่งออก CSV</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the table's lens "นับยอด"

/** A deal's money in the lens: the Forecast column holds what the year brings once all of it is in ("รวมถ้ารับครบ", "งวด 3/3"),
 *  the Actual column what of it came in, and under it what is still owed; "รับครบ" alone is of the whole deal: with money
 *  owed in another year, or with no date, it is "รับครบในปีนี้". */
export function LensMoney({ L, d, col, won }: { L: CashLens; d: Deal; col: 'fc' | 'ac'; won: boolean }) {
  const ls = L.inYear.get(d.id) || [];
  const all = ls.reduce((a, l) => a + l.amt, 0), got = ls.filter((l) => l.kind === 'got').reduce((a, l) => a + l.amt, 0);
  const owed = all - got, late = ls.some((l) => l.kind === 'owed' && l.status === 'late'), more = (L.byDeal.get(d.id) || []).some((l) => l.kind === 'owed');
  if (col === 'fc') {
    if (!ls.length) return <span className="sl-mn"><b className="none">—</b><small>{!won ? 'ยังไม่ได้งาน' : L.range ? 'ไม่มีงวดในช่วงนี้' : 'ไม่มีงวดในปีนี้'}</small></span>;
    const of = ls[0].of, ns = ls.map((l) => l.n).filter((n) => n > 0);
    return <span className="sl-mn"><b>{fmtMoney(all)}</b><small className="sl-fig">{ns.length ? `${instWords(ns)}/${of}` : 'ไม่มีแผน'}</small></span>;
  }
  if (!ls.length) return <span className="sl-mn"><b className="none">—</b></span>;
  return (
    <span className="sl-mn">
      <b className={got ? '' : 'none'}>{got ? fmtMoney(got) : '—'}</b>
      {owed > 0 ? (
        <small className={late ? 'bad' : ''}>{got ? <Bits>{`ค้าง ${fmtMoney(owed)}`}{late && 'เลยกำหนด'}</Bits> : late ? 'เลยกำหนด' : 'รอรับ'}</small>
      ) : (
        <small className="ok">{!more ? 'รับครบ' : L.range ? 'รับครบในช่วงนี้' : 'รับครบในปีนี้'}</small>
      )}
    </span>
  );
}
/** The two of them on a phone's card, each under its name. */
export function LensCells({ L, d, won }: { L: CashLens; d: Deal; won: boolean }) {
  const cell = (col: 'fc' | 'ac', name: string) => <div className="sl-mc-m"><span>{name}</span><LensMoney L={L} d={d} col={col} won={won} /></div>;
  return (
    <>
      {cell('fc', L.range ? 'รวมถ้ารับครบในช่วงนี้' : `รวมถ้ารับครบปี ${L.year}`)}
      {cell('ac', L.range ? 'รับแล้วในช่วงนี้' : `รับแล้วในปี ${L.year}`)}
    </>
  );
}
/** The note above the table in the lens, with the way back. */
export function LensNote({ year, range, onBack }: { year: string; range?: Range | null; onBack: () => void }) {
  return (
    <p className="cf-lnote">
      <Bits>
        <b>นับยอดแบบเงินเข้าตามปี {year}</b>
        {`รวมงานปีอื่นที่มีงวดในปี ${year}`}
        {`ยอดนับเฉพาะงวด${range ? `ใน ${rangeTh(range, { dropYear: year })}` : 'ในปีนี้'}`}
        <button type="button" className="lnk" onClick={onBack}>กลับไปนับยอดขายตามปีของงาน</button>
      </Bits>
    </p>
  );
}

/** The worked example of that popover, as the way picked counts it (`by`): a deal of the data whose money falls in two years
 *  or more, or a made-up one, said to be so. */
export function LensExample({ ex, by }: { ex: ReturnType<typeof splitExample>; by: 'deal' | 'cash' }) {
  if (!ex)
    return (
      <>
        <Bits>ตัวอย่างสมมติ งาน 300,000 บาท{'3 งวด'}{'งวดสุดท้ายอยู่ปีหน้า'}</Bits>
        {by === 'deal' ? <Bits><>ตามปีของงาน: ปีของงานนับเต็ม <b>300,000</b></></Bits> : <Bits><>เงินเข้าตามปี: ปีนี้นับ <b>200,000</b></><>ปีหน้านับ <b>100,000</b></></Bits>}
      </>
    );
  return (
    <>
      <Bits><>ตัวอย่าง <b>{shortName(ex.deal.client)} {m0(ex.total)}</b></>{`${fmtN(ex.n)} งวด`}{`งวดสุดท้าย ${monthYearTh(ex.last)}`}</Bits>
      {by === 'deal' ? (
        <Bits><>ตามปีของงาน: ปี {ex.deal.year} นับเต็ม <b>{m0(ex.total)}</b></></Bits>
      ) : (
        <Bits>{ex.years.map((y, i) => <Fragment key={y.year}>{!i && 'เงินเข้าตามปี: '}ปี {y.year} นับ <b>{m0(y.amt)}</b></Fragment>)}</Bits>
      )}
    </>
  );
}
/**
 * "นับยอด" in the table's filter row: the deal's year (as always) or "เงินเข้าตามปี". Its popover says what
 * each counts, with a worked example from the data (a deal whose money falls in two years); nothing changes
 * before "ใช้".
 */
export function LensChip({ S, year, today, value, onChange, onCashTab }: { S: SalesState; year: string; today: string; value: 'deal' | 'cash'; onChange: (v: 'deal' | 'cash') => void; onCashTab: () => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const btn = useRef<HTMLButtonElement>(null);
  const on = value === 'cash';
  const word = on ? 'เงินเข้าตามปี' : 'ยอดขายตามปีของงาน';
  const ex = open ? splitExample(cashLines(S, Object.values(S.deals), today)) : null;
  const opt = (v: 'deal' | 'cash', title: string, desc: string) => (
    <label className={'fck' + (draft === v ? ' on' : '')} data-hl="">
      <input type="radio" name="cf-lens" className="sr-only" checked={draft === v} onChange={() => setDraft(v)} data-autofocus={draft === v ? '' : undefined} />
      <Radio />
      <span className="fck-l">{title}{v === value && <span className="cf-cur">ใช้อยู่</span>}<small className="fck-d">{desc}</small></span>
    </label>
  );
  return (
    <>
      <span className={'fchip cf-lensc' + (on ? ' on' : '') + (open ? ' open' : '')}>
        <button ref={btn} type="button" className="fchip-b" aria-haspopup="dialog" aria-expanded={open} aria-label={`นับยอดแบบ ${word} — เลือก`} title={on ? 'นับเงินแต่ละงวดในปีที่รับหรือครบกำหนด' : 'นับยอดเต็มของงานในปีของงาน'} onClick={() => { setDraft(value); setOpen(!open); }}>
          <span className="fchip-f">นับยอด</span>
          <span className="fchip-v">{word}</span>
          <Chevron size={14} />
        </button>
      </span>
      {open && (
        <Pop anchor={btn} onClose={() => setOpen(false)} label="นับยอดแบบ" title="นับยอดแบบ" kind="dialog" width={440} className="val">
          <div className="fval">
            <div className="fval-h cf-lens-h"><span className="fval-t">นับยอดแบบ</span></div>
            <div className="fval-line">ใช้กับตัวเลขบนการ์ดและยอดเงินในตาราง</div>
            <div className="hl-list fval-list fval-rich cf-opts" role="radiogroup" aria-label="นับยอดแบบ">
              {opt('deal', 'ยอดขายตามปีของงาน', `งานของปี ${year} นับยอดเต็ม ไม่ว่าเงินเข้าปีไหน`)}
              {opt('cash', 'เงินเข้าตามปี (Cashflow)', `นับเงินที่รับแล้ว และแผนรับเงินที่ครบกำหนดในปี ${year} รวมงานปีอื่น`)}
            </div>
            {/* the example follows the choice before "ใช้": what the picked way counts, not both */}
            <div className="cf-ex" aria-live="polite"><LensExample ex={ex} by={draft} /></div>
            <div className="fval-foot">
              <span className="pop-sum">ดูรายเดือนได้ที่แท็บ <button type="button" className="lnk" style={{ fontSize: 'var(--fs-sec)' }} onClick={() => { setOpen(false); onCashTab(); }}>Cashflow</button></span>
              <button type="button" className="quiet fval-cancel" onClick={() => setOpen(false)}>ยกเลิก</button>
              <button type="button" className="btn pri sm" onClick={() => { setOpen(false); if (draft !== value) onChange(draft); }}>ใช้</button>
            </div>
          </div>
        </Pop>
      )}
    </>
  );
}
