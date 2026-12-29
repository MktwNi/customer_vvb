import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from 'react';
import { useApp, useEngineVersion, type UIState } from '../state';
import { daysBetween, dmTh, dtTh, fmtN, isoTh, localDay, todayISO } from '../lib/format';
import { CONFIG } from '../lib/constants';
import {
  ACT_TH, attachStage, beYear, closeReady, dateMatch, dealMoney, dealResult, dealStatus, dealSteps, filterDeals, fmtMoney, lastContactInfo,
  normSalesFilter, owedIn, owedNoPlan, parseAmount, payState, planOf, quickMatch, receivedIn, salesStats, stepCode, withActIndex, workTally,
  type BasisDate, type Deal, type DealSteps, type QuickView, type ResultF, type SalesFilter, type SalesState,
} from '../lib/sales';
import { BASIS_TH, acFig, actualSource, callWhy, callWord, fcFig, liveCount, monthCounts, nextStepView, shortName, statusView, trackerFields, yearOptions, type FigView, type NextStepView, type StatusView } from '../lib/salesUi';
import { rangeTh, resolveDate, type DateBasis } from '../lib/dateRange';
import { pageOk, useMedia } from '../components/Sidebar';
import { Kpi, Notice, PageHead, Status } from '../components/ui';
import { Bits } from '../components/Bits';
import { Th } from '../components/Th';
import { CoAvatar } from '../components/CoAvatar';
import { Icon } from '../components/icons';
import { Modal } from '../components/Dialog';
import { useAttach } from '../components/AttachProvider';
import { qtView } from '../lib/quotes';
import { actCode } from '../components/DealActs';
import { DateChip } from '../components/DateChip';
import { Chevron, MiniTrack } from '../components/StageTrack';
import { StopLegend } from '../components/StopMark';
import { useSalesActs } from '../components/SalesToast';
import { CYCLE_LABEL, keptLine, recontactOf } from '../lib/recontact';
// ค่าใช้จ่ายของงาน: the row menu's บันทึกค่าใช้จ่าย
import { BillsStuckNote, expMenuSub, openExp } from '../components/ExpCard';
import { insidePop } from '../components/Pop';
import { Select } from '../components/Select';
import { OwnerNames, OwnerPick, ownersTitle, saveOwners } from '../components/OwnerPick';
import { sameName } from '../lib/caps';
import { isOwner, ownersShort } from '../lib/owners';
import { FilterBar, ReadChip, type FVal } from '../components/FilterBar';
import { DateFilter, dateWords } from '../components/DateFilter';
import { CashKpiRow, CashView, LensCells, LensChip, LensMoney, LensNote } from './SalesCash';
import { cashLines, cashYear, cashYears, jointCashLines } from '../lib/sales';
import { owedRows } from '../lib/owed';
import { LateClosed, OwesLine } from './SalesOwed';
import { askPay } from '../components/PayChk';
import { previewOf } from '../lib/payCheck';
import { cashLensOf, lensSum, yearMoneyLabel } from '../lib/cashUi';
// the customers' status (lib/custStatus.ts): Forecast รวม counts the first four, Waiting and ไม่ได้งาน stand apart; the
// boxes over the table, its groups, and the mark at a row's end that is pressed to change it
import { ST_WORD } from '../lib/custStatus';
import { callDue, countedFc, inTable, statusSums, type CallDue } from '../lib/sales';
import { cutRows, groupKeyOf, groupLate, pastCut, statusGroups, type StGroup } from '../lib/statusGroups';
import { GroupMeta, GroupMore, GroupName, StatusBoxes, WaitSign, groupWord, sumWord } from './SalesStatus';
import { StatusMark } from '../components/StatusPick';
import { StWord } from '../components/StIcon';
// the customers who are Waiting stand in a tab of their own, by when they are to be contacted (lib/waitList.ts)
import { dueN, jobsOf, kindOf, ofKind, rowsN, waitDeals, waitFilter, waitN, waitRows, waitSign } from '../lib/waitList';
import { WaitView } from './SalesWait';
// joint quotations (package quotes, item 7): bands and member rows, counted once
import { customersOf, jobServices, jointAttr, jointHeadOf, jointOf, jointRole, moneyHolds, moneySum, type QuoteF } from '../lib/sales';
import { canMergeFrom, closedOrder, jointNo, jointRows, rowDeals, type JRow } from '../lib/joint';
// the work count (jobs, companies worked for): the ปิดงาน tab's line and counter, its export
import { closedExportSub, closedLine, closedMeta, closedMoney, closedTabRows, tableExportSub, waitExportSub } from '../lib/workUi';
import { JointBand, JointCard, JointClosedRows, JointShare } from '../components/JointQt';
// units (package dash): the หน่วยงาน filter's set-up link
import { UnitsDialog } from '../components/UnitsDialog';
import { ImportJobs } from '../components/ImportJobs';
// เพิ่มลูกค้า → ส่งบริษัทที่ติดตามอยู่: บริษัทที่ติดตาม's list, at most TRACKER_MAX a send
import { followRows } from '../lib/follow';
import { followedBatch, followedMenuWords } from '../lib/bulk';
import { dupRows, dupTitle, named, rowsPerCo, svcText } from '../lib/jobs';
import { SvcWords, svcBit } from '../components/SvcChips';
import { jobName } from '../lib/salesUi';
import { shown } from '../lib/sep';
import { MissBadge } from '../components/WonDocs';
import { TkCtx, agoTh, useTk, type DateIn, type Engine, type Tk } from './salesTk';
import { OpenCard, OpenJob } from './SalesOpen';

// the shared dialog (components/Dialog.tsx); kept importable from here for older callers
export { Modal } from '../components/Dialog';

/** The table's filters as one shape (old string values read too: filterDeals normalises at every read). */
const useSalesF = (): SalesFilter => {
  const { ui } = useApp();
  return normSalesFilter({ year: ui.slYear, ...ui.slF });
};
/** Filters back into view state (without the year: the year picker owns it). */
const toSlF = (F: SalesFilter): UIState['slF'] => {
  const { year: _y, money: _m, ...rest } = F;
  return Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && v !== '' && v !== null)) as UIState['slF'];
};
/** Anything that narrows the rows besides the quick view (the count and "ล้างทั้งหมด" show then). */
const narrowed = (F: SalesFilter) => !!(F.st || F.date || F.resp || F.source || F.service || F.referral || F.section || F.result || F.quote || (F.q || '').trim() || F.quick === 'paylate');
/** The date filter in force (salesTk DateIn). */
const dateIn = (F: SalesFilter, today: string): DateIn | null => (F.date ? { f: F.date, basis: F.date.basis, r: resolveDate(F.date, F.year, today) } : null);

export function Sales() {
  const { engine: e, ui, set, go } = useApp();
  const ver = useEngineVersion();
  const S = e.sales;
  const year = ui.slYear;
  const today = todayISO();
  const f = useSalesF();
  const yearDeals = filterDeals(S, { year }, today);
  // the lens "เงินเข้าตามปี" (table only): deals of another year with an installment in this one count too
  // (money by the year it comes in is Cashflow's: without ดู Cashflow the table counts by the deal's year)
  const lens = ui.slLens === 'cash' && e.can('view.cash');
  const fT: SalesFilter = lens ? { ...f, money: 'cash' } : f;
  // (the search reads the deal's contacts too: the people linked to it)
  const shown = filterDeals(S, fT, today, e.contactHay);
  // the quick views and the status are ways to look at the same customers: their counts and the KPI cards come from the other
  // filters, and the closed tab ignores both
  const noQuick = f.quick || f.st || lens ? filterDeals(S, { ...fT, quick: '', st: undefined }, today, e.contactHay) : shown;
  // the ปิดงาน tab's rows: the table's filters (not the lens nor a quick view), closed jobs only
  const closedRows = closedTabRows(S, f, today, e.contactHay);
  // not memoised: the engine changes S.deals in place (an import or a team sync can add a year)
  const all = Object.values(S.deals);
  const v = ui.slView;
  // Cashflow moved to การเงินรวม (owner, Dec 2569: "ย้าย Cashflow ไปไว้การเงิน", UAT first, then the real site): where that page
  // opens, the tab here and every link to Cashflow (slView 'cash': สรุปผู้บริหาร, a plan, a notification) go there
  const cashMoved = e.can('view.cash') && pageOk(e, 'money');
  useEffect(() => {
    if (cashMoved && v === 'cash') go('money', { mnTab: 'cash', slView: 'table' });
  }, [cashMoved, v, go]);
  // the money views (Cashflow, the table's lens) count money in the picker ("15 งวด"), and offer
  // every year money falls in
  const moneyLines = v === 'cash' || (v === 'table' && lens) ? cashLines(S, all, today) : null;
  const years = yearOptions(all, year, beYear(), moneyLines ? cashYears(moneyLines) : []);
  const perYear = new Map<string, number>();
  customersOf(S, all).forEach((d) => perYear.set(d.year, (perYear.get(d.year) || 0) + 1));
  const yearSub = (y: string) => {
    if (y === beYear()) return 'ปีนี้';
    if (!moneyLines || perYear.get(y)) return undefined;
    const from = [...new Set(cashYear(moneyLines, y).lines.map((l) => l.dealYear))].sort();
    return from.length ? `มีงวดจากงานปี ${from.join(', ')}` : undefined;
  };
  // the table's count and its filters' choices follow the lens: in "เงินเข้าตามปี" they hold the other years'
  // jobs with money in this one. It holds the open jobs but for those of the customers who are Waiting
  const tableYear = lens ? filterDeals(S, { year, money: 'cash' }, today) : yearDeals;
  const rowsOf = (l: Deal[]) => withActIndex(S, () => l.filter((d) => inTable(S, d, today)));
  const openN = rowsOf(customersOf(S, tableYear)).length;
  // the ปิดงาน tab counts jobs: a joint quotation is one job however many companies it has (workTally)
  const closedN = e.workTally(closedTabRows(S, { year }, today)).jobs;
  const waits = useMemo(() => waitDeals(S, today), [ver, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const [said, setSaid] = useState('');
  const waitTotal = waitN(S, waits, today), waitDue = dueN(S, waits, today);
  const tabs: [typeof v, ReactNode, number | null, string?][] = [
    // they fit a phone's row: the first reads "ตาราง" there, and only the one that is open says how many (index.css .utabs)
    ['table', <>ตาราง<span className="sl-long">ติดตาม</span></>, openN],
    ['wait', 'Waiting', waitTotal, 'ลูกค้าที่คาดว่ามีโอกาสซื้อ เรียงตามวันที่จะติดต่อใหม่ | ของทุกปี'],
    ['cash', 'Cashflow', null, 'เงินเข้านับเฉพาะที่รับแล้ว ตามวันที่รับ | แผนรับเงินนับตามวันครบกำหนด'],
    ['closed', 'ปิดงาน', closedN, 'งานที่กด “ปิดงาน” แล้ว ทั้งได้งานและไม่ได้งาน | เปิดกลับได้ | ยอดของงานที่ได้ยังนับในสรุปปี'],
    ['log', <>ประวัติ<span className="sl-long">การแก้ไข</span></>, null],
  ];
  // Cashflow is for an account that may see it (ดู Cashflow): without it the tab goes, and a remembered
  // choice of it opens the table
  const cashOk = e.can('view.cash');
  if (!cashOk) tabs.splice(tabs.findIndex(([k]) => k === 'cash'), 1);
  const view = v === 'cash' && (!cashOk || cashMoved) ? 'table' : v;
  const waitHint = <><b>ไม่นับใน Forecast รวม</b><span className="sl-long"> แยกยอดไว้ต่างหาก | รวมลูกค้าของทุกปี</span></>;

  return (
    <>
      <PageHead
        title="Sales Tracker"
        sub="ตารางติดตามสถานะการขาย | ทั้งทีมเห็นข้อมูลเดียวกัน"
        right={
          <div className="sl-ph-r">
            {/* the year picks the table (and สรุปผู้บริหาร, ปิดงาน and history follow it); a date range goes
                back to the whole year, the other filters stay. The tab Waiting is of every year: none is picked over it */}
            {view !== 'wait' && <Select
              variant="head"
              value={year}
              shown={`ปี ${year}`}
              label="ปี (พ.ศ.)"
              ariaLabel={`ปี ${year} (พ.ศ.)`}
              width={240}
              search={false}
              // customers (rows: each company of a joint quotation one) in ราย; "งาน"
              // is a job on the ปิดงาน tab (a joint quotation one)
              options={years.map((y) => ({ v: y, label: `ปี ${y}`, sub: yearSub(y), n: moneyLines ? yearMoneyLabel(cashYear(moneyLines, y)) : perYear.get(y) ? `${fmtN(perYear.get(y)!)} ราย` : 'ยังไม่มีงาน' }))}
              onChange={(y) => {
                set({ slYear: y, slF: toSlF({ ...f, date: null }), slCollapsed: {} });
                setSaid(f.date ? `ช่วงเวลากลับเป็นทั้งปี ${y}` : '');
              }}
            />}
            {e.can('edit.deal') && <AddJob />}
            {/* on the tabs ปิดงาน and Waiting it exports the tab's list; elsewhere the year's jobs, whichever tab they stand in */}
            <MoreMenu year={year} deals={[...shown.filter((d) => d.jobStatus === 'open'), ...closedRows]} closed={view === 'closed' ? { deals: closedRows, attr: jointAttr(f) } : undefined} waits={view === 'wait' ? waits : undefined} />
          </div>
        }
      />
      <span className="sr-only" role="status">{said}</span>
      <DocsHeldNote />
      <DocsWaitNote />
      {/* only a file the script refused for good (too large, not a PDF or picture…): it will not go up as it is */}
      {e.docMsg && <Notice kind="error">{e.docMsg}</Notice>}
      <BillsStuckNote />
      {ui.slNote && (
        <Notice kind="ok" role="status">
          {ui.slNote}
          <button className="quiet" onClick={() => set({ slNote: '' })}>ซ่อน</button>
        </Notice>
      )}
      <div className="sl-tabbar">
        <div role="tablist" aria-label="Sales Tracker" className="utabs">
          {tabs.map(([k, label, n, title]) => (
            <button key={k} role="tab" aria-selected={view === k} aria-label={k === 'wait' && waitDue ? `${ST_WORD.wait} ${fmtN(waitTotal)} ราย ถึงวันติดต่อ ${fmtN(waitDue)} ราย` : undefined} onClick={() => (k === 'cash' && cashMoved ? go('money', { mnTab: 'cash' }) : set({ slView: k, slWait: '' }))} title={k === 'cash' && cashMoved ? 'Cashflow อยู่ในหน้า การเงินรวม แล้ว' : title}>
              <span>{label}</span>
              {n != null && <span className="n">{fmtN(n)}</span>}
              {/* (as ค้างติดตาม over the table is red: they are not in the table to be counted there) */}
              {k === 'wait' && waitDue > 0 && <span className="n due" title={`ถึงวันติดต่อ ${fmtN(waitDue)} ราย`}>{fmtN(waitDue)}</span>}
            </button>
          ))}
        </div>
        {view === 'cash' ? (
          <span className="sl-close-hint cf-hint">
            <b>Cashflow</b>
            <span className="sl-long"> นับแต่ละงวดในปีที่รับเงินหรือครบกำหนด ไม่ว่างานเป็นของปีไหน</span>
          </span>
        ) : view === 'wait' ? (
          <span className="sl-close-hint">{waitHint}</span>
        ) : (
          <span className="sl-close-hint">
            <b>ได้งาน (YES) ยังไม่ใช่ปิดงาน</b>
            <span className="sl-long"> กดปิดงานเมื่องานจบ แล้วงานจะย้ายไปแท็บ “ปิดงาน”</span>
          </span>
        )}
      </div>
      <p className="sl-m-hint">
        {view === 'cash' ? <><b>Cashflow</b> นับแต่ละงวดในปีที่รับเงินหรือครบกำหนด ไม่ว่างานเป็นของปีไหน</> : view === 'wait' ? waitHint : <><b>ได้งาน (YES) ยังไม่ใช่ปิดงาน</b> ปิดงานแล้วงานจะย้ายไปแท็บ “ปิดงาน”</>}
      </p>
      {view === 'table' && <TableView e={e} S={S} F={fT} deals={rowsOf(shown)} base={noQuick.filter((d) => d.jobStatus === 'open')} all={noQuick} facets={tableYear} waits={waits} today={today} openN={openN} />}
      {view === 'wait' && <WaitView all={waits} today={today} />}
      {view === 'cash' && <CashView S={S} today={today} year={ui.slYear} />}
      {view === 'closed' && <ClosedView S={S} F={f} deals={closedRows} facets={yearDeals} total={closedN} today={today} />}
      {view === 'log' && <LogView S={S} year={year} />}
    </>
  );
}

/**
 * Files attached in this browser that wait here because the team's link answers as a script that cannot
 * store files (engine.docsHeld). Said to the person who attached them, who cannot fix it: their files are
 * safe and go up by themselves, what not to do meanwhile, and the one thing the team lead does (a new
 * version of the deployment the site already calls, not a new deployment). It goes as soon as the files do.
 */
function DocsHeldNote() {
  const { engine: e } = useApp();
  useEngineVersion();
  const n = e.docsHeld;
  if (!n) return null;
  return (
    <div className="doc-held" role="status">
      <p className="doc-held-h">
        ไฟล์ที่แนบ {fmtN(n)} ไฟล์ยังเก็บอยู่ในเบราว์เซอร์นี้ ยังไม่ขึ้น Drive ของทีม | ไฟล์ไม่หาย และจะอัปโหลดให้เองภายใน 2 นาทีหลังสคริปต์ของทีมพร้อม ขณะเปิดเว็บนี้ในเบราว์เซอร์นี้ (รีเฟรชหน้าเว็บเพื่อส่งทันที)
      </p>
      <p>ระหว่างนี้อย่าล้างข้อมูลการท่องเว็บ อย่าลบหรือเปลี่ยนไฟล์ที่แนบ และถ้าออกจากระบบ อย่าเลือก “ลบรายการที่ยังไม่ได้ส่งด้วย”</p>
      <p>
        สิ่งที่หัวหน้าทีมต้องทำ: ลิงก์ที่เว็บใช้ยังเรียกสคริปต์รุ่นที่เก็บไฟล์ไม่ได้ ใน Apps Script ให้วาง Code.gs รุ่นล่าสุด (ถ้ายังไม่ได้วาง) แล้วกด “การทำให้ใช้งานได้” เลือก “จัดการการทำให้ใช้งานได้” กด “แก้ไข” (รูปดินสอ) ที่รายการเดิม เลือกเวอร์ชันเป็น “เวอร์ชันใหม่” แล้วกด “ทำให้ใช้งานได้” (Deploy, Manage deployments, Edit, New version) ไม่ต้องสร้างรายการใหม่{' '}
        <a href={CONFIG.teamGuideUrl} target="_blank" rel="noopener noreferrer" className="hv-tx">
          ดูคู่มือ
        </a>
      </p>
    </div>
  );
}

/**
 * Files attached in this browser that did not go up after an upload round's tries (engine.docsWaitNote): a
 * calm note, not an error (owner, 21 Oct 2569: "ทำไมถึงขึ้นแบบนี้บ่อยจังครับ" about a pink "เชื่อมต่อสคริปต์ของทีม
 * ไม่ได้"). It says the files are safe here, how many wait and when the next try is, with a button to send them
 * now, and goes as soon as they are up (also when another tab or device sent them). A failure that a quiet
 * second try fixed never shows it; a file the script refused for good is the red message (docMsg).
 */
function DocsWaitNote() {
  const { engine: e } = useApp();
  useEngineVersion();
  const w = e.docsWaitNote;
  if (!w) return null;
  const t = new Date(w.at);
  const hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
  const next = w.busy ? 'กำลังส่งอีกครั้ง' : w.at > Date.now() ? `ระบบจะลองส่งให้เองอีกครั้งเวลา ${hm} น.` : 'ระบบจะลองส่งให้เองอีกครั้งในไม่ช้า';
  return (
    <div className="doc-wait" role="status">
      <div className="doc-wait-t">
        <p className="doc-wait-h">ไฟล์ที่แนบ {fmtN(w.n)} ไฟล์ยังรอขึ้น Drive ของทีม</p>
        <p>ไฟล์ไม่หาย ยังเก็บอยู่ในเบราว์เซอร์นี้ | {next}</p>
        <p className="doc-wait-why">ครั้งล่าสุดส่งไม่ผ่าน: {w.why}</p>
      </div>
      <button type="button" className="btn xs" disabled={w.busy} onClick={() => void e.retryDocsNow()}>
        {w.busy ? 'กำลังส่ง…' : 'ลองอีกครั้งตอนนี้'}
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ menus

/** Keeps an open drop-down menu (`[role=menu]` in `box`, under its button) in view: moved sideways into
 *  the window (on a phone the page's buttons wrap to the left, and a menu anchored at their right edge
 *  would start off screen), and opened upward (`up`) when the page's scroll area has no room for it
 *  below the button but more above. */
function useFitMenu(open: boolean, box: RefObject<HTMLElement | null>) {
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    const m = box.current?.querySelector<HTMLElement>('[role=menu]');
    if (!open || !m) return setUp(false);
    const r = m.getBoundingClientRect(), b = box.current!.getBoundingClientRect(), pad = 12;
    const dx = r.left < pad ? pad - r.left : r.right > innerWidth - pad ? Math.max(pad - r.left, innerWidth - pad - r.right) : 0;
    if (dx) m.style.translate = `${Math.round(dx)}px 0`;
    const sc = document.getElementById('scroller')?.getBoundingClientRect();
    const below = Math.min(innerHeight, sc?.bottom ?? innerHeight) - r.bottom, above = b.top - Math.max(0, sc?.top ?? 0) - 6;
    setUp(below < pad && above > r.height + pad);
  }, [open, box]);
  return up;
}

/** A drop-down menu: closes when focus leaves it, or on Escape (focus goes back to its button); ↑ / ↓
 *  move between its items. Choosing an item also puts focus back on the button, so a dialog it opens
 *  returns there. */
function useMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = () => {
    btn.current?.focus();
    setOpen(false);
  };
  // the first item takes the keyboard when the menu opens
  useEffect(() => {
    if (open) ref.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
  }, [open]);
  const up = useFitMenu(open, ref);
  const wrap = {
    ref,
    onBlur: (ev: ReactFocusEvent) => {
      if (open && !ref.current?.contains(ev.relatedTarget as Node) && !insidePop(ev.relatedTarget)) setOpen(false);
    },
    onKeyDown: (ev: ReactKeyboardEvent) => {
      if (!open) return;
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        close();
      } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role=menuitem]') || [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
        ev.preventDefault();
      }
    },
  };
  return { open, setOpen, close, btn, wrap, cls: 'menu sl-menu' + (up ? ' up' : '') };
}

/** เพิ่มงาน: one button, one form (ฟอร์มแบบ A, owner, Dec 2569): the customer typed there is found in the registry or
 *  added as new. Sending the followed companies and a joint quotation are in ⋯. */
function AddJob() {
  const { set } = useApp();
  return <button type="button" onClick={() => set({ addCust: { deal: true } })} className="btn pri">เพิ่มงาน</button>;
}


/** ⋯ beside เพิ่มลูกค้า. `closed`: the ปิดงาน tab is open: its export is that tab's list (closedCsv: closed rows
 *  in list order, a joint quotation's payer's row with the money once, the two count columns). `waits`: the tab Waiting
 *  is: its list as it is filtered, in its order. */
function MoreMenu({ year, deals, closed, waits }: { year: string; deals: Deal[]; closed?: { deals: Deal[]; attr: boolean }; waits?: Deal[] }) {
  const { engine: e, ui, set } = useApp();
  const yearTotal = Object.values(e.sales.deals).filter((d) => d.year === year).length;
  const { open, setOpen, close, btn, wrap, cls } = useMenu();
  // (counted while the menu is open)
  const work = open && closed ? e.workTally(closed.deals, { attr: closed.attr }) : null, today = todayISO();
  const listed = open && waits ? waitRows(e.sales, waitFilter(e.sales, ui.slF, today, e.contactHay, ofKind(waits, kindOf(waits, ui.slWaitKind))), today) : null;
  const [lists, setLists] = useState(false);
  const [units, setUnits] = useState(false);
  const [imp, setImp] = useState(false);
  // what was in เพิ่มลูกค้า's menu besides the form: the followed companies not in this year's table yet (counted while
  // the menu is open; one send takes at most TRACKER_MAX of them, lib/bulk.ts), a joint quotation
  const addMore = e.can('edit.deal');
  const notIn = open && addMore ? followRows(e, ui.slYear || beYear(), today).filter((r) => !r.deal).map((r) => r.c.id) : [];
  const batch = followedBatch(notIn), fw = followedMenuWords(notIn.length);
  return (
    <div {...wrap} className="sl-menuw">
      <button ref={btn} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label="เพิ่มเติม" title="เพิ่มเติม" className="btn more">
        <Icon name="more" size={20} />
      </button>
      {open && (
        <div role="menu" aria-label="เพิ่มเติม" className={cls}>
          {addMore && (
            <>
              {notIn.length > 0 && (
                <button role="menuitem" className="menu-i" onClick={() => { close(); set({ sendIds: batch.ids, sendMore: batch.more }); }}>
                  {fw.label}<small>{fw.sub}</small>
                </button>
              )}
              {e.canJoint() && (
                <button role="menuitem" className="menu-i" onClick={() => { close(); set({ jqDlg: { k: 'new' } }); }}>
                  สร้างใบเสนอราคาร่วม<small>ใบเดียว หลายบริษัท เช่น CFP ของ มจพ</small>
                </button>
              )}
              <hr />
            </>
          )}
          {ui.slView === 'cash' && (
            <button role="menuitem" className="menu-i" onClick={() => { close(); set({ slCashCsv: true }); }}>
              ส่งออก CSV | Cashflow ปี {year}
              <small>รายงวด หรือสรุปรายเดือน / รายไตรมาส</small>
            </button>
          )}
          {closed && work ? (
            <button role="menuitem" className="menu-i" onClick={() => { close(); e.exportClosedCsv(year, closed.deals, closed.attr); }}>
              ส่งออก CSV | งานที่ปิดแล้ว
              <small>{closedExportSub(work)}</small>
            </button>
          ) : listed ? (
            <button role="menuitem" className="menu-i" onClick={() => { close(); e.exportSalesCsv('Waiting', jobsOf(listed)); }}>
              ส่งออก CSV | {ST_WORD.wait}
              <small>{waitExportSub(rowsN(listed))}</small>
            </button>
          ) : (
            <button role="menuitem" className="menu-i" onClick={() => { close(); e.exportSalesCsv(year, deals); }}>
              {/* the table's filters apply (also when another tab is open): say so */}
              ส่งออก CSV
              <small>{tableExportSub(deals.length, yearTotal)}</small>
            </button>
          )}
          {e.can('set.data') && <button role="menuitem" className="menu-i" onClick={() => { close(); setImp(true); }}>นำเข้างานจากไฟล์<small>Sales Tracker เดิม หรือแบบฟอร์ม Excel</small></button>}
          {e.can('set.lists') && <button role="menuitem" className="menu-i" onClick={() => { close(); setLists(true); }}>จัดการหมวด / SOURCE / บริการ</button>}
          {/* units and commission rates (package dash): for ตั้งค่าหน่วยงานและอัตราคอมมิชชั่น, where commission is private */}
          {e.can('set.units') && e.seesComm() && <button role="menuitem" className="menu-i" onClick={() => { close(); setUnits(true); }}>หน่วยงานและค่าคอมมิชชั่น<small>สัดส่วนรายได้และอัตรา %</small></button>}
        </div>
      )}
      {imp && <ImportJobs year={year} onClose={() => setImp(false)} />}
      {lists && <ListsModal onClose={() => setLists(false)} />}
      {units && <UnitsDialog onClose={() => setUnits(false)} />}
    </div>
  );
}

function ListsModal({ onClose }: { onClose: () => void }) {
  const { engine: e } = useApp();
  useEngineVersion();
  const C = e.sales.cfg;
  const box = (name: 'sections' | 'sources' | 'services', title: string, hint: string) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span className="card-t" style={{ fontSize: 14 }}>{title}</span>
      <span className="t-meta">{hint}</span>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {C[name].map((x) => (
          <span key={x} className="sl-litem">
            {/* a หมวด's name is its rename button (no "เปลี่ยนชื่อ" link on every item) */}
            {name === 'sections' ? (
              <button className="sl-litem-n hv-tx" title="เปลี่ยนชื่อ" aria-label={'เปลี่ยนชื่อ ' + x} onClick={() => { const n = window.prompt('ชื่อหมวดใหม่', x); if (n) e.renameSection(x, n); }}>{x}</button>
            ) : (
              x
            )}
            <button title="ลบ" aria-label={'ลบ ' + x} onClick={() => window.confirm(`ลบ "${x}" ออกจากรายการ? (รายการที่ใช้อยู่ยังคงเดิม)`) && e.setSalesList(name, C[name].filter((y) => y !== x))} className="sl-litem-x"><Icon name="close" size={12} /></button>
          </span>
        ))}
      </div>
      <form onSubmit={(ev) => { ev.preventDefault(); const inp = ev.currentTarget.elements.namedItem('v') as HTMLInputElement; if (inp.value.trim()) e.setSalesList(name, [...C[name], inp.value]); inp.value = ''; }} style={{ display: 'flex', gap: 8 }}>
        <input name="v" placeholder="เพิ่มใหม่…" aria-label={'เพิ่มใน ' + title} className="fld" style={{ height: 36, flex: 1, minWidth: 0 }} />
        <button type="submit" className="btn sm">เพิ่ม</button>
      </form>
    </div>
  );
  return (
    // its fields only add to the lists: focus the dialog (a phone would pop its keyboard up for a field)
    <Modal title="จัดการรายการ" onClose={onClose} width={640} focus="dialog">
      {box('sections', 'หมวด (ช่องทางที่ได้ลูกค้า)', 'กลุ่มแถวในตาราง แต่ละงานอยู่ในหมวดเดียว ตามช่องทางที่ได้ลูกค้ามา | กดที่ชื่อหมวดเพื่อเปลี่ยนชื่อ')}
      {box('sources', 'SOURCE (ช่องทาง)', 'ติ๊กได้หลายช่องต่อหนึ่งลูกค้า ใช้ในกราฟและอัตราได้งานตามช่องทาง')}
      {box('services', 'บริการ (Services)', 'บริการของงาน เช่น CFO CFP T-VER ใช้ในหน้าต่างส่งเข้า Sales Tracker ป้ายใต้ชื่อลูกค้า และตัวกรอง “บริการ”')}
    </Modal>
  );
}

// ------------------------------------------------------------------ filters and quick views

/**
 * Above the rows (filters spec §6.1). Table tab: the quick views and the search, then the filter row: the
 * date chip, ผู้รับผิดชอบ (the same filter as "ของฉัน"), "เฉพาะงวดเลยกำหนด" when reached from ค้างรับ, the
 * chips in use, "เพิ่มตัวกรอง", "ล้างทั้งหมด" and "แสดง 5 จาก 32 ราย". ปิดงาน: no quick views, the search leads
 * the filter row. Filters are view state only: an account that can only read uses them too.
 * What is counted: the table counts its rows, one per company, in ราย (a joint quotation's 10 companies are 10,
 * as the year picker says); พร้อมปิดงาน and the ปิดงาน tab count jobs, งาน (a joint
 * quotation is one: lib/salesUi viewCount).
 */
function Toolbar({ S, F, yearDeals, base, today, job, shown, total }: { S: SalesState; F: SalesFilter; yearDeals: Deal[]; base?: Deal[]; today: string; job: 'open' | 'closed'; shown: number; total: number }) {
  const { engine: e, ui, set } = useApp();
  const ver = useEngineVersion();
  const me = e.me();
  const up = (p: Partial<SalesFilter>, more?: Partial<UIState>) => set({ slF: toSlF({ ...F, ...p }), ...more });
  const mine = !!me && !!F.resp && !F.resp.not && !F.resp.main && F.resp.v.length === 1 && sameName(F.resp.v[0], me);
  const quick = F.quick || '';
  const seg = quick === 'paylate' ? 'payment' : quick;
  const views: [QuickView, string][] = [['', 'ทั้งหมด'], ['overdue', 'ค้างติดตาม'], ['payment', 'รอชำระเงิน'], ['ready', 'พร้อมปิดงาน']];
  // (a quick view or a status box: one choice of what to look at, so what a count says is what a press shows)
  const pick = (q: QuickView) => up({ quick: q, st: undefined }, { slCollapsed: {} });
  // the quick views' counts: one pass each over the rows, the contact records indexed once (ค้างติดตาม reads them);
  // พร้อมปิดงาน counts jobs (a joint quotation closes as one: once, lib/sales workTally)
  const cust = base ? customersOf(S, base) : [];
  const viewN = base ? withActIndex(S, () => views.map(([k]) => (k === 'ready' ? workTally(S, base.filter((d) => quickMatch(S, d, k, today))).jobs : k ? cust.filter((d) => quickMatch(S, d, k, today)).length : cust.length))) : [];
  const anyLate = !!base && withActIndex(S, () => base.some((d) => quickMatch(S, d, 'paylate', today)));
  // the counts in the field menu follow the search too, a little behind the typing (six passes over the year)
  const key = useDeferredValue(JSON.stringify(ui.slF));
  // (the lens "เงินเข้าตามปี" counts the other years' jobs with money in this one too)
  const fields = useMemo(() => trackerFields(S, normSalesFilter({ year: F.year, ...JSON.parse(key), money: F.money }), { yearDeals, job, me, today, hay: e.contactHay }), [ver, key, F.year, F.money, job, me, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const value: Record<string, FVal | undefined> = { resp: F.resp, source: F.source, service: F.service, referral: F.referral, section: F.section, result: F.result ? { v: [F.result] } : undefined, quote: F.quote ? { v: [F.quote] } : undefined };
  const toF = (k: string, v: FVal | null): Partial<SalesFilter> => (k === 'result' ? { result: (v?.v[0] || '') as ResultF } : k === 'quote' ? { quote: (v?.v[0] || '') as QuoteF } : { [k]: v || undefined });
  const search = (
    <label className="sl-search">
      <Icon name="search" size={17} />
      <input
        value={F.q || ''}
        onChange={(ev) => {
          const q = ev.target.value;
          up({ q }, q.trim() && !(F.q || '').trim() ? { slCollapsed: {} } : undefined);
        }}
        placeholder="ค้นหาบริษัท / ผู้ติดต่อ / โน้ต"
        aria-label="ค้นหา"
      />
    </label>
  );
  // the closed tab has no quick views and no statuses: neither is shown nor counted there
  const on = narrowed(job === 'open' ? F : { ...F, quick: '', st: undefined });
  // the table counts companies (ราย), the ปิดงาน tab jobs (งาน): its counts are workTally's (lib/salesUi viewCount)
  const unit = job === 'open' ? 'ราย' : 'งาน';
  return (
    <div className="sl-filt">
      {base && (
        <div className="sl-tools">
          <div className="seg sl-seg" role="group" aria-label="มุมมอง">
            {/* the jobs of whoever is using this browser, as the ผู้ดูแลหลัก or a ผู้ดูแลรอง: ผู้รับผิดชอบ คือ (me), on top of any view */}
            {me && (
              <button type="button" aria-pressed={mine} onClick={() => up({ resp: mine ? undefined : { v: [me] } }, { slCollapsed: {} })} title={mine ? 'แสดงงานของทุกคน' : `เฉพาะงานที่ ${me} รับผิดชอบ`}>
                ของฉัน<span className="n">{fmtN(cust.filter((d) => isOwner(d, me)).length)}</span>
              </button>
            )}
            {views.map(([k, label], i) => {
              const n = viewN[i];
              const od = (k === 'overdue' && n > 0) || (k === 'payment' && anyLate);
              return (
                <button key={k || 'all'} type="button" aria-pressed={!F.st && seg === k} onClick={() => pick(k)} title={k === 'ready' ? 'นับเป็นงาน ใบเสนอราคาร่วม 1 ใบนับเป็น 1 งาน' : undefined}>
                  {label}<span className={'n' + (od ? ' od' : '')}>{fmtN(n)}</span>
                </button>
              );
            })}
          </div>
          {search}
        </div>
      )}
      <FilterBar
        fields={fields}
        value={value}
        onChange={(k, v) => up(toF(k, v))}
        search={base ? undefined : search}
        lead={
          <>
          {job === 'open' && e.can('view.cash') && <LensChip S={S} year={F.year} today={today} value={ui.slLens} onChange={(slLens) => set({ slLens, slCollapsed: {} })} onCashTab={() => set({ slView: 'cash' })} />}
          <DateFilter
            value={F.date}
            onChange={(date) => up({ date })}
            year={F.year}
            today={today}
            unit={unit}
            count={(draft) => liveCount(S, F, 'date', draft, job, today, e.contactHay)}
            monthCounts={(basis, y) => monthCounts(S, F, basis, y, job, today, e.contactHay)}
            // open jobs have no closing date: say where the jobs closed in the range are (the KPIs count them)
            elsewhere={job === 'open' ? (draft) => (draft.basis === 'closed' ? `อยู่ในแท็บ “ปิดงาน” ${fmtN(liveCount(S, F, 'date', draft, 'closed', today, e.contactHay))} งาน` : null) : undefined}
          />
          </>
        }
        extra={job !== 'open' ? undefined : F.st ? <ReadChip text={'สถานะ ' + ST_WORD[F.st]} onClear={() => pick('')} /> : quick === 'paylate' ? <ReadChip text="เฉพาะงวดเลยกำหนด" onClear={() => pick('payment')} /> : undefined}
        anySet={on}
        // chips and the search go; the quick view stays (เฉพาะงวดเลยกำหนด goes back to รอชำระเงิน)
        onClearAll={() => set({ slF: job === 'open' ? { quick: quick === 'paylate' ? 'payment' : quick } : { quick: F.quick }, slCollapsed: {} })}
        count={on ? { shown, total } : null}
        unit={unit}
        liveCount={(k, d) => liveCount(S, F, k, k === 'result' ? ((d?.v[0] || '') as ResultF) : k === 'quote' ? ((d?.v[0] || '') as QuoteF) : d, job, today, e.contactHay)}
      />
    </div>
  );
}

/** In place of the rows when the filters leave none: "ล้างทั้งหมด" resets every filter, the quick view too. */
function NoMatch({ text }: { text: string }) {
  const { set } = useApp();
  return (
    <span className="sl-nomatch">
      <span role="status">{text}</span>
      <button type="button" onClick={() => set({ slF: {} })} className="quiet">ล้างทั้งหมด</button>
    </span>
  );
}

/** The KPI cards (design §7.1): the year's money (open and closed jobs: closing a job must take neither its revenue nor
 *  what it still owes out of the totals), what is still to be received, and the share of jobs won. They follow
 *  the filters (the date range too), not the quick view nor the status picked; money is each matching job's whole figure, and
 *  the caption says the range. Only the footers of รับเงิน and ครบกำหนดชำระ count money inside the range. */
function Kpis({ S, open, all, today, year, date, attr }: { S: SalesState; open: Deal[]; all: Deal[]; today: string; year: string; date: DateIn | null; attr: boolean }) {
  const { ui, set } = useApp();
  // a joint quotation once (under a ผู้รับผิดชอบ / SOURCE / REFERRAL filter: the parts of its companies shown)
  const st = salesStats(S, all, today, attr);
  // Forecast รวม counts the first four statuses; what is Waiting is said beside it, apart
  const fcOpen = countedFc(statusSums(S, open, today, attr)), apart = st.byStatus.wait;
  const m = (n: number) => fmtMoney(Math.round(n)) || '0';
  const pct = st.forecast > 0 ? Math.round((st.actual / st.forecast) * 100) : null;
  const words = date ? BASIS_TH[date.basis] : null;
  const label = date && words ? <>Forecast รวม | {words.short} <span className="sl-kpi-r">{rangeTh(date.r, { dropYear: year })}</span></> : `Forecast รวม | ปี ${year}`;
  const title = date && words ? `นับเฉพาะงานตามตัวกรอง | ${words.sent} ${rangeTh(date.r)} | ตัวเลขเป็นยอดเต็มของแต่ละงาน` : undefined;
  const got = date?.basis === 'paid' ? receivedIn(S, all, date.r, today, attr) : null;
  const owed = date?.basis === 'due' ? owedIn(S, all, date.r, today, attr) : null;
  return (
    <div className="kpis sl-kpis">
      <Kpi hero label={label} title={title} value={m(st.forecast)} unit="บาท" foot={<>
        <Bits><span className="bz-ph">งานเปิด <b>{m(fcOpen)}</b></span><span className="bz-ph">ปิดแล้ว <b>{m(st.forecast - fcOpen)}</b></span></Bits>
        {apart.fc > 0 && <span className="sl-kpi-apart"><span className="bz-ph">{ST_WORD.wait} อีก <b>{m(apart.fc)}</b></span> <span className="bz-ph">แยกไว้ ไม่รวม</span></span>}
      </>} />
      <Kpi
        label="Actual รวม"
        value={m(st.actual)}
        unit="บาท"
        zero={!st.actual}
        foot={
          got != null ? (
            <>รับในช่วงนี้ <b>{m(got)}</b>{st.forecast > 0 && got > 0 ? <> | {Math.round((got / st.forecast) * 100)}% ของ Forecast</> : null}</>
          ) : pct != null ? (
            <><b className="ok">{pct}%</b> ของ Forecast</>
          ) : (
            'ยังไม่มี Forecast'
          )
        }
      />
      <Kpi
        // (the jobs' own, whichever year it is due: Cashflow's ค้างรับ is what is to come in in the year)
        label={`ค้างรับของงานปี ${year}`}
        title={`เงินที่งานปี ${year} ยังไม่ได้รับ ไม่ว่าครบกำหนดปีไหน รวมงานที่ปิดแล้ว`}
        value={m(st.receivable)}
        unit="บาท"
        zero={!st.receivable}
        foot={
          <span className="sl-kpi-two">
            {st.late ? (
              <button type="button" className="lnk sl-kpi-link" onClick={() => set({ slF: { ...ui.slF, quick: 'paylate', st: undefined }, slCollapsed: {} })} title="ดูเฉพาะงานที่มีงวดเลยกำหนดรับเงิน">
                เลยกำหนด <b>{m(st.late)}</b>
              </button>
            ) : (
              <span>ไม่มีงวดเลยกำหนด</span>
            )}
            {owed != null ? <span>ค้างในช่วงนี้ <b>{m(owed)}</b></span> : <span>ถึงกำหนดเดือนนี้ {m(st.dueMonth)}</span>}
          </span>
        }
      />
      <Kpi label="อัตราได้งาน" value={st.decided ? st.winRate : '—'} unit={st.decided ? '%' : undefined} zero={!st.decided} foot={`ได้ ${fmtN(st.yes)} | ไม่ได้ ${fmtN(st.no)}`} />
    </div>
  );
}

// ------------------------------------------------------------------ the table

/** The page scroller: the app window's content on desktop, the page itself on phones. */
const scroller = () => (window.innerWidth > 900 ? document.getElementById('scroller') : null);
const stickyTop = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sticky-top')) || 0;

/** `deals`: its rows; `base`: the open jobs the filters leave whatever quick view or status is picked, those of the customers who
 *  are Waiting too (the boxes and the cards count them); `waits`: whom the tab Waiting is about. */
function TableView({ e, S, F, deals, base, all, facets, waits, today, openN }: { e: Engine; S: SalesState; F: SalesFilter; deals: Deal[]; base: Deal[]; all: Deal[]; facets: Deal[]; waits: Deal[]; today: string; openN: number }) {
  const { ui, set } = useApp();
  const date = dateIn(F, today);
  const mobile = useMedia('(max-width: 760px)');
  const acts = useSalesActs();
  // the lens "เงินเข้าตามปี": each deal's money in the year (a date range narrows it), and the cards over the
  // same money (the year's, or the range's: they say which)
  // a ผู้รับผิดชอบ / SOURCE / REFERRAL filter counts a joint quotation by the parts of its companies shown
  const attr = jointAttr(F);
  const cash = ui.slLens === 'cash' && e.can('view.cash') ? cashLensOf(S, all, ui.slYear, date?.r ?? null, today, attr) : null;
  // an account that may not edit deals: no adding, no stage notes, no edits in the rows (one that may
  // edit only its own deals gets each row's own answer, ForDeal)
  const ro = !e.can('edit.deal');
  const money = e.can('view.money');
  const cardRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState('');
  const [pop, setPop] = useState('');
  const att = useAttach();
  const trigger = useRef<HTMLElement | null>(null);
  const editSeq = useRef(0);
  // each section's rows: a joint quotation as a band at the top of its header's section with its members
  // under it (lib/joint jointRows), then the other rows; those lost in a group of their own after the sections
  // (lib/statusGroups.ts)
  const groups = statusGroups(S, jointRows(S, deals), today, F.st);
  // the customers who are Waiting are not among them: the way to their tab, where they were looked for
  const sign = waitSign(S, F, today, e.contactHay, waits), toWaits = () => set({ slView: 'wait', slWait: sign?.due ? 'due' : '', slWaitKind: '' });
  // nor are the closed jobs, some of which owe an installment past its day: said over the list of those, the same money as the cards
  const lateOf = money && F.quick === 'paylate' ? (cash ? [...cash.inYear.values()].flat() : jointCashLines(S, all, today, attr)) : [];
  const lateClosed = <LateClosed lines={lateOf} more={deals.length > 0} />;
  // those lost are a long list nobody works through: its first rows, then "แสดงทั้งหมด", while the whole table is looked at
  const whole = !F.st && !F.quick && !(F.q || '').trim();
  const [allOf, setAllOf] = useState<Record<string, 1>>({});
  const showAll = (key: string) => setAllOf((x) => (x[key] ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== key)) : { ...x, [key]: 1 }));
  const rowsOf = (g: StGroup) => cutRows(g, !whole || !!allOf[g.key]);
  const [jqFold, setJqFold] = useState<Record<string, 1>>({});
  const foldJq = (id: string) => setJqFold((x) => (x[id] ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== id)) : { ...x, [id]: 1 }));
  // two rows of one company in the year that may be one job entered twice (the same service, or neither names
  // one; lib/jobs.ts dupRows): a soft "อาจซ้ำ". A company's jobs of different services are normal. (The lens's jobs
  // of other years are not the year's rows; a joint quotation's header and members are rows of their own.)
  const dupOf = dupRows(S, facets.filter((d) => d.year === ui.slYear), (g) => e.canonical(g));
  const perCo = rowsPerCo(S, facets.filter((d) => d.year === ui.slYear), (g) => e.canonical(g));
  const cur = ui.deal || ui.last.deal;

  const toggle = (id: string, focusChev = false) => {
    set((s) => {
      const open = { ...s.slOpen }, all = { ...s.slShowAll };
      if (open[id]) {
        delete open[id];
        delete all[id];
      } else open[id] = 1;
      return { slOpen: open, slShowAll: all, slEdit: !open[id] && s.slEdit?.id === id ? null : s.slEdit };
    });
    if (focusChev) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-chev="${id}"]`)?.focus({ preventScroll: true }));
  };
  const openEditor = (id: string, stage: string, t?: HTMLElement | null, act?: boolean) => {
    trigger.current = t || null;
    editSeq.current++;
    setMenu('');
    setPop('');
    // the stage edited from the table marks its row too (the row you are working on)
    set((s) => ({ slEdit: act ? { id, stage, act: 1 } : { id, stage }, slOpen: { ...s.slOpen, [id]: 1 }, last: { ...s.last, deal: id } }));
  };
  const closeEditor = () => {
    const was = ui.slEdit, t = trigger.current, seq = ++editSeq.current;
    trigger.current = null;
    set({ slEdit: null });
    // back to what opened it (drawn anew when its step had no buttons meanwhile: found again by its name), or the
    // deal's chevron (phones: its card toggle) when that is gone; not when a press elsewhere has taken the keys
    requestAnimationFrame(() => {
      if (seq !== editSeq.current) return; // another editor opened meanwhile: it has the keyboard
      const a = document.activeElement;
      if (a && a !== document.body) return;
      const find = (q: string) => document.querySelector<HTMLElement>(q), qa = t?.dataset.qa;
      const back = (t?.isConnected ? t : null) || (qa && find(`[data-qa="${CSS.escape(qa)}"]`)) || (was && (was.act && find(`[data-qa="${was.id}:act"]`) || find(`[data-chev="${was.id}"],[data-tog="${was.id}"]`)));
      if (back) back.focus({ preventScroll: true });
    });
  };
  const tk: Tk = {
    e, S, today, ro, team: e.crm.team, date, year: ui.slYear, cash, cur, edit: ui.slEdit, menu, setMenu, pop, setPop, toggle, openEditor, closeEditor, acts,
    attach: (deal, entry) => {
      setMenu('');
      if (ui.slEdit) set({ slEdit: null });
      // (a document for the Actual at a stage accounting checked, or of a closed month: asked first)
      att.open(deal, entry);
    },
    recv: (deal, stage) => {
      setMenu('');
      att.recv(deal, stage);
    },
    openPanel: (id, plan = '') => {
      setMenu('');
      set({ deal: id, dpPlan: plan, slToast: null });
    },
    dup: (d) => dupOf.get(d.id) || null,
    multi: (d) => (perCo.get(d.id) || 1) > 1,
  };

  // a group's head sticks right under the columns' names: their height (fonts, zoom) sets the offset
  const headObs = useRef<ResizeObserver | null>(null);
  const theadRef = useCallback((el: HTMLTableSectionElement | null) => {
    headObs.current?.disconnect();
    headObs.current = null;
    const card = el?.closest<HTMLElement>('.sl-card');
    if (!el || !card) return;
    const put = () => card.style.setProperty('--sl-head-h', Math.floor(el.getBoundingClientRect().height) + 'px');
    put();
    if (typeof ResizeObserver !== 'undefined') {
      headObs.current = new ResizeObserver(put);
      headObs.current.observe(el);
    }
  }, []);
  // back on the table (or after closing a deal): the marked row is brought into view
  const seeCur = () => document.querySelector('.sl-row[aria-current="true"], .sl-mc[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  useEffect(() => {
    if (cur && !ui.deal) seeCur();
  }, [cur, ui.deal]);
  // the open deal moved (its หมวด or status changed in the panel) into a folded group: that group unfolds
  const openD = ui.deal ? S.deals[ui.deal] : undefined, openKey = openD && groupKeyOf(S, openD, today);
  useEffect(() => {
    if (openKey == null || !ui.slCollapsed[openKey]) return;
    const c = { ...ui.slCollapsed };
    delete c[openKey];
    set({ slCollapsed: c });
  }, [openKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // the job marked is past the first rows of a group shown short, just marked or moved there by its status: that group
  // is shown whole (again short on the person's own word)
  const past = whole && cur ? groups.find((g) => !allOf[g.key] && pastCut(g, cur))?.key : undefined;
  const curKey = cur && S.deals[cur] ? groupKeyOf(S, S.deals[cur], today) : '', curWas = useRef('');
  useEffect(() => {
    const moved = curWas.current === cur;
    curWas.current = cur || '';
    if (!past) return;
    setAllOf((x) => ({ ...x, [past]: 1 }));
    // (one that only moved leaves the page where it is: the keyboard is on the row that took its place)
    if (!ui.deal && !moved) requestAnimationFrame(seeCur);
  }, [cur, curKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const px = (name: string, or: number) => parseFloat(getComputedStyle(cardRef.current || document.documentElement).getPropertyValue(name)) || or;
  const headH = () => px('--sl-head-h', 44);
  /** What stays at the top of the table while its rows go by: the columns' names, and under them the head of a group. */
  const coverH = () => headH() + px('--sl-sec-h', 58);
  // a row's date popover or ⋯ menu closes once its row scrolls under the stuck names and head: it
  // would paint over them (the headings never show a row's content). The keyboard stays on its button.
  useEffect(() => {
    if (!menu && !pop) return;
    const onScroll = () => {
      const btn = document.querySelector<HTMLElement>(menu ? `.sl-more[aria-expanded="true"]` : `[data-cpop="${CSS.escape(pop)}"]`);
      if (!btn) return;
      const box = scroller();
      const line = (box ? box.getBoundingClientRect().top : 0) + stickyTop() + (mobile ? 0 : coverH());
      if (btn.getBoundingClientRect().bottom > line) return;
      const inside = !!document.activeElement?.closest('.sl-menu, .sl-pop');
      setMenu('');
      setPop('');
      if (inside) btn.focus({ preventScroll: true });
    };
    // capture: the app window's scroller does not bubble its scroll
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, [menu, pop, mobile]); // eslint-disable-line react-hooks/exhaustive-deps
  const allCol = groups.length > 0 && groups.every((g) => ui.slCollapsed[g.key]);
  const toggleAll = () => set({ slCollapsed: allCol ? {} : { ...ui.slCollapsed, ...Object.fromEntries(groups.map((g) => [g.key, 1 as const])) } });
  /** Fold or unfold a section (a group's key). Folding from a stuck bar first brings the section's start up to where the
   *  bar is stuck, so the bar stays put and the next section follows right under it. */
  const fold = (sec: string, el: HTMLElement) => {
    const col = !!ui.slCollapsed[sec];
    const grp = el.closest<HTMLElement>('.sl-group, .sl-mgroup');
    if (!col && grp) {
      const box = scroller();
      const line = (box ? box.getBoundingClientRect().top : 0) + stickyTop() + (mobile ? 0 : headH()) - 1;
      const dy = grp.getBoundingClientRect().top - line;
      if (dy < -1) (box ? (box.scrollTop += dy) : window.scrollBy(0, dy));
    }
    const c = { ...ui.slCollapsed };
    if (col) delete c[sec];
    else c[sec] = 1;
    set({ slCollapsed: c });
  };
  // a control reached with Tab must not sit under the stuck headings and band (the browser leaves it
  // there). Only right after a Tab: a click is left alone, so rows do not move under the pointer.
  const tabAt = useRef(0);
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === 'Tab' && (tabAt.current = Date.now());
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
  const keepFocusInView = (ev: ReactFocusEvent<HTMLDivElement>) => {
    if (Date.now() - tabAt.current > 300) return;
    const t = ev.target as HTMLElement;
    if (t.closest('.sl-head, .sl-sec') || insidePop(t)) return;
    const box = scroller();
    const cover = (box ? box.getBoundingClientRect().top : 0) + stickyTop() + coverH() + 8;
    const top = t.getBoundingClientRect().top;
    if (top < cover) (box ? (box.scrollTop -= cover - top) : window.scrollBy(0, top - cover));
  };
  // the whole row opens and closes its steps; its controls keep their own action, and a drag that
  // selects text is not a click
  const rowClick = (ev: ReactMouseEvent) => {
    const t = ev.target as HTMLElement;
    const row = t.closest<HTMLElement>('tr.sl-row, .sl-mc-h');
    if (!row || t.closest('button,select,input,label,a,textarea,[role=menu],[role=dialog]')) return;
    if (window.getSelection()?.toString()) return;
    const id = row.dataset.id || row.closest<HTMLElement>('[data-id]')?.dataset.id;
    if (id) toggle(id, !mobile);
  };

  /** A group's counts (its customers: plain rows and joint quotations' members) and money (plain rows and
   *  the joint quotations' headers, once; members carry none, but under a ผู้รับผิดชอบ / SOURCE / REFERRAL
   *  filter a joint quotation counts the parts of its companies shown): of all its rows, shown or not. Whole baht, as the
   *  boxes over the table: the rows have each figure as it is. */
  const secSum = (rows: JRow[]) => {
    const list = rowDeals(rows), held = [...rows.flatMap((r) => (r.k === 'band' && r.inList ? [r.g.head] : [])), ...list];
    // ready to close, in jobs: a joint quotation once (it closes as one)
    const rd = workTally(S, list.filter((d) => d.jobStatus === 'open' && closeReady(S, d, today))).jobs;
    let { fc, ac } = moneySum(S, held, attr);
    // the lens: the section's money in the year, and what of it came in
    if (cash) ({ fc, ac } = lensSum(cash, moneyHolds(S, held, attr).map((h) => h.d)));
    return { n: list.length, late: groupLate(S, rows, today), rd, fc: Math.round(fc), ac: Math.round(ac) };
  };

  /** A new customer goes into a หมวด, and starts at ยังไม่เริ่ม: not where only another status is looked at. */
  const addable = (g: StGroup) => !ro && !g.st && (!F.st || F.st === 'new');

  // the table's ten columns: as wide in every group's card as in the line of names over the cards. `w`: the name a reader is
  // told; `see`: how it stands in that line (nothing over the fold's mark and the ⋯ menu)
  const inYear = cash ? (cash.range ? ' เฉพาะในช่วงที่เลือก' : '') : '';
  const cols: { k: string; w: ReactNode; see?: ReactNode; cls?: string; title?: string }[] = [
    { k: 'chev', w: 'ขยาย' },
    {
      k: 'name',
      w: 'ลูกค้า',
      see: (
        <span className="sl-th-name">
          ลูกค้า
          {groups.length > 1 && <button type="button" className="lnk sl-allbtn" onClick={toggleAll}>{allCol ? 'ขยายทุกกลุ่ม' : 'ย่อทุกกลุ่ม'}</button>}
        </span>
      ),
    },
    { k: 'resp', w: 'ผู้รับผิดชอบ', see: <><span className="sl-th2">ผู้รับ</span><span className="sl-th2">ผิดชอบ</span></> },
    { k: 'src', w: 'บริการ', see: 'บริการ' },
    { k: 'stage', w: 'ขั้นตอน | ถัดไป', see: 'ขั้นตอน | ถัดไป' },
    date && date.basis !== 'contact'
      ? // the date the filter is about takes the column (its words in link blue)
        { k: 'last', w: BASIS_TH[date.basis].head, see: BASIS_TH[date.basis].head, cls: ' sl-th-basis', title: 'วันที่ตามตัวกรอง: ' + BASIS_TH[date.basis].hint }
      : { k: 'last', w: 'ติดต่อล่าสุด', see: 'ติดต่อล่าสุด', title: 'ติดต่อล่าสุด คือวันที่ติดต่อที่พิมพ์ไว้ วันที่ของขั้นตอนล่าสุด หรือการติดต่อที่บันทึกไว้ แล้วแต่วันไหนใหม่กว่า | เกิน 14 วันขึ้นว่า ค้าง ลูกค้า Waiting ขึ้นว่า ถึงวันติดต่อ เมื่อถึงวันที่ตั้งไว้' },
    // one short line under it: "และ Actual" in its place once the Actual column folds into this one
    ...(cash
      ? [
          { k: 'fc', w: <>รวมถ้ารับครบ<small className="sl-th-ac2"> และรับแล้ว</small></>, see: <>รวมถ้ารับครบ<small className="sl-th-fc">{cash.range ? 'งวดในช่วงนี้' : `งวดในปี ${ui.slYear}`}</small><small className="sl-th-ac2">และรับแล้ว</small></>, title: `เงินที่รับแล้ว รวมกับแผนรับเงินที่ครบกำหนดในปี ${ui.slYear}${inYear}` },
          { k: 'ac', w: 'รับแล้ว', see: <>รับแล้ว<small>{cash.range ? 'ในช่วงนี้' : `ในปี ${ui.slYear}`}</small></>, title: `ยอดที่รับแล้วในปี ${ui.slYear}${inYear}` },
        ]
      : [
          { k: 'fc', w: <>Forecast<small className="sl-th-ac2"> และ Actual</small></>, see: <>Forecast<small className="sl-th-fc">จาก QUOTATION</small><small className="sl-th-ac2">และ Actual</small></>, title: 'Forecast คือยอดในใบเสนอราคาที่แนบที่ขั้น QUOTATION (หรือยอดที่พิมพ์เอง)' },
          { k: 'ac', w: 'Actual', see: <>Actual<small>{actualSource()}</small></>, title: 'Actual คือยอดใบแจ้งหนี้ / ใบเสร็จที่แนบที่ขั้น PAY ของแต่ละงวดรวมกัน' },
        ]),
    // (the mark, and beside it what a won job still lacks: two columns in one, status.css .cst-two)
    {
      k: 'st',
      w: 'สถานะ | เอกสาร',
      see: (
        <span className="cst-two">
          <span title="ความหมายของแต่ละไอคอนอยู่ในกล่องด้านบน">สถานะ</span> <span title="เอกสารที่งานที่ได้แล้วยังขาด">เอกสาร</span>
        </span>
      ),
    },
    { k: 'act', w: 'เพิ่มเติม' },
  ];
  const colgroup = <colgroup>{cols.map((c) => <col key={c.k} className={'w-' + c.k} />)}</colgroup>;

  // a year with no jobs of its own: in the lens "เงินเข้าตามปี" the other years' jobs with money in it are its
  // table; otherwise the empty card says so, and offers the lens when such money exists
  if (!Object.values(S.deals).some((d) => d.year === ui.slYear) && !(cash && all.length)) {
    const from = cash || !e.can('view.cash') ? [] : [...new Set(cashYear(cashLines(S, Object.values(S.deals), today), ui.slYear).lines.map((l) => l.dealYear))].sort();
    return (
      <div className="card sl-empty-card">
        <span className="card-t">ยังไม่มีลูกค้าในตารางปี {ui.slYear}</span>
        <span className="t-sec" style={{ lineHeight: 1.7 }}>
          {ro ? 'เมื่อทีมเพิ่มลูกค้า รายการจะแสดงที่นี่' : <>กด <b>เพิ่มลูกค้า</b> เพื่อค้นหาบริษัทในทะเบียนหรือเพิ่มลูกค้าใหม่ | ถ้ามีข้อมูลใน Sales Tracker เดิม ใช้เมนู ⋯ แล้วเลือก นำเข้างานจากไฟล์</>}
        </span>
        {from.length > 0 && (
          <span className="t-sec cf-elsewhere">
            ปี {ui.slYear} มีงวดเงินจากงานปี {from.join(', ')} | <button type="button" className="lnk" onClick={() => set({ slLens: 'cash', slCollapsed: {} })}>ดูแบบเงินเข้าตามปี</button>
          </span>
        )}
      </div>
    );
  }
  return (
    <TkCtx.Provider value={tk}>
      {!money ? null : cash ? (
        <CashKpiRow K={cash.K} year={ui.slYear} range={date} onLate={() => set({ slF: { ...ui.slF, quick: 'paylate', st: undefined }, slCollapsed: {} })} />
      ) : (
        <Kpis S={S} open={base} all={all} today={today} year={ui.slYear} date={date} attr={attr} />
      )}
      <Toolbar S={S} F={F} yearDeals={facets} base={withActIndex(S, () => base.filter((d) => inTable(S, d, today)))} today={today} job="open" shown={customersOf(S, deals).length} total={openN} />
      {base.length > 0 && <StatusBoxes S={S} base={base} today={today} attr={attr} money={money && !cash} pick={F.st} onPick={(st) => set({ slF: { ...ui.slF, st, quick: '' }, slCollapsed: {} })} onWait={toWaits} />}
      {cash && <LensNote year={ui.slYear} range={cash.range} onBack={() => set({ slLens: 'deal' })} />}
      {sign && deals.length > 0 && <WaitSign sign={sign} year={ui.slYear} onGo={toWaits} />}
      {deals.length > 0 && lateClosed}
      {!deals.length ? (
        <div className="card sl-empty-card">
          {date?.basis === 'closed' ? (
            // open jobs have no closing date: the closed ones are on their own tab (the filters go along)
            <span className="sl-nomatch">
              <span role="status">งานที่ปิดแล้วอยู่ในแท็บ “ปิดงาน”</span>
              <button type="button" className="lnk" onClick={() => set({ slView: 'closed' })}>ดูในแท็บปิดงาน</button>
            </span>
          ) : narrowed(F) || F.quick ? (
            <>
              <NoMatch text="ไม่พบงานที่ยังเปิดตามตัวกรองนี้" />
              {sign && <WaitSign sign={sign} year={ui.slYear} onGo={toWaits} />}
              {lateClosed}
            </>
          ) : base.length > 0 ? (
            <WaitSign sign={null} year={ui.slYear} onGo={toWaits} />
          ) : (
            <span className="t-sec">ไม่มีงานที่ยังเปิดในปี {ui.slYear} งานที่ปิดแล้วอยู่ในแท็บ “ปิดงาน”</span>
          )}
        </div>
      ) : mobile ? (
        <div className="sl-mlist" onClick={rowClick}>
          {groups.length > 1 && (
            <div className="sl-mtools">
              <span>{fmtN(groups.length)} กลุ่ม</span>
              <button type="button" className="lnk" onClick={toggleAll}>{allCol ? 'ขยายทุกกลุ่ม' : 'ย่อทุกกลุ่ม'}</button>
            </div>
          )}
          {groups.map((g) => {
            const { key: sec, name } = g, list = rowsOf(g);
            const col = !!ui.slCollapsed[sec];
            const sum = secSum(g.rows);
            return (
              <section key={sec || '-'} className={'sl-mgroup' + (col ? ' closed' : '')} aria-label={groupWord(g)}>
                <div className="sl-msec">
                  <div className="sl-msec-bar">
                    <button type="button" className="sl-caret hv2" aria-expanded={!col} aria-label={(col ? 'แสดง' : 'ย่อ') + groupWord(g)} onClick={(ev) => fold(sec, ev.currentTarget)}><Chevron /></button>
                    <div className="sl-s-tx">
                      <h3 className="sl-sec-name"><GroupName g={g} /></h3>
                      <GroupMeta g={g} sum={sum} money={money && !cash} />
                    </div>
                    {money && <span className="sl-s-tot">{cash ? (cash.range ? 'ในช่วงนี้' : `ปี ${ui.slYear}`) : sumWord(g)} <b>{sum.fc ? fmtMoney(sum.fc) : '—'}</b></span>}
                  </div>
                </div>
                {!col && list.map((r) => (r.k === 'deal' ? <ForDeal key={r.d.id} d={r.d}><DealCard d={r.d} /></ForDeal> : <JointCard key={'jq' + r.g.head.id} b={r} cash={cash} attr={attr} onOpen={(id) => tk.openPanel(id)} />))}
                {!col && whole && <GroupMore g={g} n={sum.n} all={!!allOf[sec]} onAll={() => showAll(sec)} phone />}
                {!col && addable(g) && <button type="button" className="lnk sl-m-add" onClick={() => addIn(e, set, sec, ui.slYear)}>เพิ่มลูกค้าในหมวด {name}</button>}
              </section>
            );
          })}
        </div>
      ) : (
        // (the list: one sheet with every group on it)
        <div className="sl-card" role="group" aria-label={`Sales Tracker ปี ${ui.slYear} งานที่ยังเปิด`} ref={cardRef} onFocus={keepFocusInView} onClick={rowClick}>
          <div className={'sl-cols' + (money ? '' : ' sl-nomoney') + (date && date.basis !== 'contact' ? ' dated' : '')}>
            {/* the columns' names once, over all the groups: for the eye (each group's table names its columns for a reader) */}
            <div className="sl-head">
              <table className="sl-table" role="presentation">
                {colgroup}
                <thead ref={theadRef}>
                  <tr>{cols.map((c) => <td key={c.k} className={'k-' + c.k + (c.cls || '')} title={c.title}>{c.see}</td>)}</tr>
                </thead>
              </table>
            </div>
            {groups.map((g, gi) => {
              const { key: sec, name } = g, list = rowsOf(g), kind = g.st ? 'กลุ่มนี้' : 'หมวดนี้', id = 'sl-sec-' + gi;
              const col = !!ui.slCollapsed[sec];
              const sum = secSum(g.rows);
              return (
                <section key={sec || '-'} className={'sl-group' + (col ? ' closed' : '')} aria-labelledby={id}>
                  <div className="sl-sec">
                    <div className="sl-s-in">
                      <button type="button" className="sl-caret hv2" aria-expanded={!col} aria-label={(col ? 'แสดง' : 'ย่อ') + groupWord(g)} onClick={(ev) => fold(sec, ev.currentTarget)}><Chevron /></button>
                      <h3 className="sl-sec-name" id={id}><GroupName g={g} /></h3>
                      <GroupMeta g={g} sum={sum} money={money && !cash} />
                    </div>
                    {/* its sums, under the names Forecast and Actual */}
                    {money && (
                      <span className="sl-m2">
                        <span className={'k2-fc sl-s-sum' + (sum.fc ? '' : ' none')} title={cash ? `รวมถ้ารับครบ${cash.range ? 'ในช่วงนี้' : 'ปี ' + ui.slYear} ของ${kind}` : `รวม Forecast ของ${kind} (งานที่เปิด)`}><span className="sr-only">{cash ? 'รวมถ้ารับครบ' : 'Forecast'} </span>{sum.fc ? fmtMoney(sum.fc) : '—'}</span>
                        <span className={'k2-ac sl-s-sum' + (sum.ac ? '' : ' none')} title={cash ? `รวมที่รับแล้ว${cash.range ? 'ในช่วงนี้' : 'ในปี ' + ui.slYear} ของ${kind}` : `รวม Actual ของ${kind} (งานที่เปิด)`}><span className="sr-only">{cash ? 'รับแล้ว' : 'Actual'} </span>{sum.ac ? fmtMoney(sum.ac) : '—'}</span>
                      </span>
                    )}
                    <span className="sl-s-add">
                      {addable(g) && <button type="button" className="lnk sl-addbtn" onClick={() => addIn(e, set, sec, ui.slYear)} aria-label={'เพิ่มลูกค้าในหมวด ' + name}>เพิ่มในหมวดนี้</button>}
                    </span>
                  </div>
                  {!col && (
                    <table className="sl-table" aria-labelledby={id}>
                      {colgroup}
                      <thead className="sl-names">
                        <tr>{cols.map((c) => <th key={c.k} scope="col" className={'k-' + c.k}><span className="sr-only">{c.w}</span></th>)}</tr>
                      </thead>
                      <tbody>
                        {list.map((r) =>
                          r.k === 'deal' ? (
                            <DealRows key={r.d.id} d={r.d} open={!!ui.slOpen[r.d.id]} />
                          ) : (
                            <JointBand key={'jq' + r.g.head.id} b={r} folded={!!jqFold[r.g.head.id]} onFold={() => foldJq(r.g.head.id)} ro={ro || !e.canDeal('edit.deal', r.g.head)} cash={cash} attr={attr} onOpen={(id, plan) => tk.openPanel(id, plan)} onRevise={(id) => tk.attach(r.g.head, { at: 'quote', revise: id })}>
                              {!jqFold[r.g.head.id] && r.shown.map((d, i) => <DealRows key={d.id} d={d} open={!!ui.slOpen[d.id]} jm={i < r.shown.length - 1 ? 'tie' : 'tie end'} />)}
                            </JointBand>
                          ),
                        )}
                        {whole && <GroupMore g={g} n={sum.n} all={!!allOf[sec]} onAll={() => showAll(sec)} />}
                      </tbody>
                    </table>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}
      {!mobile && (
        <>
          <div className="sl-legend" aria-label="ความหมายของเครื่องหมายและป้าย">
            <StopLegend />
            <span><span className="st urgent em">ค้าง 15 วัน</span>ไม่ได้ติดต่อเกิน 14 วัน</span>
            <span><span className="st urgent em">เลยกำหนด</span>งวดที่เลยวันครบกำหนดรับเงิน</span>
          </div>
          <p className="sl-foot">
            กดที่แถวลูกค้าเพื่อดูทุกขั้นตอน | {!ro && 'กดที่ไอคอนสถานะเพื่อเปลี่ยนสถานะ | '}กดปุ่มถัดไปเพื่อบันทึกในตารางได้เลย | ใบเสนอราคาที่ QUOTATION คือ Forecast | ใบเสร็จ / ใบแจ้งหนี้ที่ PAY แต่ละงวด คือ Actual | แผนการชำระพิมพ์ไว้ก่อนได้ที่หน้ารายละเอียดของลูกค้า
          </p>
        </>
      )}
    </TkCtx.Provider>
  );
}

/** A new row in a section, opened in the panel to fill in. */
function addIn(e: Engine, set: ReturnType<typeof useApp>['set'], sec: string, year: string) {
  const d = e.addDeal({ client: 'ลูกค้าใหม่', section: sec, year });
  set({ deal: d.id });
}

/** A deal's row, and when it is open: its steps (one child row each) and the closing row, framed together. */
/** A deal's rows and card read the table's context with this deal's own answer to "may edit": an
 *  account that may edit only its own deals (scope "own") sees another person's deal read-only. */
function ForDeal({ d, children }: { d: Deal; children: ReactNode }) {
  const tk = useTk();
  const ro = tk.ro || !tk.e.canDeal('edit.deal', d);
  return <TkCtx.Provider value={ro === tk.ro ? tk : { ...tk, ro }}>{children}</TkCtx.Provider>;
}

/** `jm`: a company of a joint quotation, on the line from its payer's name (index.css .tie); "tie end": the last of them. */
type OnTie = 'tie' | 'tie end';
function DealRows(p: { d: Deal; open: boolean; jm?: OnTie }) {
  return (
    <ForDeal d={p.d}>
      <DealRowsIn {...p} />
    </ForDeal>
  );
}
function DealRowsIn({ d, open, jm }: { d: Deal; open: boolean; jm?: OnTie }) {
  const { S, today } = useTk();
  // (the deal's steps, worked out once for the row and everything in it: dealSteps)
  const t = dealSteps(S, d, today);
  // (opened, it stands in a frame of its own: the line runs down to it, and on from it to the next company)
  const gap = (tie: boolean) => open && <tr className="sl-gap" aria-hidden="true"><td colSpan={10} className={tie ? 'tie on' : undefined} /></tr>;
  return (
    <>
      {gap(!!jm)}
      <DealRow d={d} open={open} t={t} jm={jm} />
      {open && <OpenJob d={d} t={t} />}
      {gap(jm === 'tie')}
    </>
  );
}

function DealRow({ d, open, t, jm }: { d: Deal; open: boolean; t: DealSteps; jm?: OnTie }) {
  const tk = useTk();
  const { e, S, today } = tk;
  const c = d.gid != null ? e.company(d.gid) : undefined;
  const cur = tk.cur === d.id;
  const name = shortName(d.client);
  const isNew = !dealStatus(S, d, today).started && !!d.at && daysBetween(localDay(d.at), today) <= 7;
  const lc = lastContactInfo(S, d, today).date;
  // to be contacted now: said in the ติดต่อล่าสุด column, or beside the name where that column is folded or has the dates
  // of another filter
  const due = callDue(S, d, today, t), sv = statusView(S, d, today, t);
  // the deal's contact: the person linked to it, else what was typed; none yet, nothing (the table is kept
  // short, owner's pick 2A, Dec 2569: the panel and the card say there is none)
  const ctName = e.dealContact(d).name;
  const nx = nextStepView(S, d, today, t);
  const dup = tk.dup(d);
  return (
    <tr className={'sl-row' + (cur ? ' cur' : '') + (open ? ' og ogf' : '') + (jm ? ' jq-m' : '')} aria-current={cur ? 'true' : undefined} data-id={d.id}>
      <td className="k-chev">
        <button type="button" className="sl-chev" data-chev={d.id} aria-expanded={open} aria-controls={open ? `k-${d.id}` : undefined} aria-label={`${open ? 'ซ่อน' : 'แสดง'}ขั้นตอนของ ${name}`} onClick={() => tk.toggle(d.id, true)}>
          <Chevron />
        </button>
      </td>
      <th scope="row" className={'k-name' + (jm && !open ? ' ' + jm : '')}>
        <span className="sl-nmw">
          <CoAvatar name={c?.name || d.client} web={c?.web} set={c?.set} size={26} />
          {/* one line (ตารางแบบ A, owner, Dec 2569): the name, then its tags; the services have a column of their
              own, and here only where that column is folded; the last contact only where its column is */}
          <span className="sl-nm one">
            <button type="button" className="sl-nm-b hv-tx co-name dense" onClick={() => tk.openPanel(d.id)} title={`${d.client}${ctName ? ' | ผู้ติดต่อ ' + ctName : ''} เปิดรายละเอียด`} aria-label={`${d.client} เปิดรายละเอียด`}>{name}</button>
            {dup && <span className="sl-tg warn" title={dupTitle(d, dup)}>อาจซ้ำ</span>}
            {isNew && <span className="sl-tg">ใหม่</span>}
            {tk.cash && d.year !== tk.year && <span className="sl-tg" title={`งานของปี ${d.year} ที่มีงวดเงินในปี ${tk.year}`}>งานปี {d.year}</span>}
            <Bits className="sl-nm-in">
              {svcBit(jobServices(tk.S, d)) || (tk.multi(d) && 'ไม่ระบุบริการ')}
              {due ? (
                <span className={'sl-sub-last late' + (tk.date ? ' on' : '')} title={callWhy(due)}>{callWord(due)}</span>
              ) : (
                lc && <span className="sl-sub-last"><span className="sr-only">ติดต่อล่าสุด </span>{dmTh(lc)}</span>
              )}
            </Bits>
          </span>
        </span>
      </th>
      <td className="k-resp"><Owner d={d} /></td>
      <td className="k-src"><SvcText d={d} /></td>
      <td className="k-stage">
        <span className="sl-stw">
          {/* (a joint quotation closes from its band, all of it together) */}
          {sv.ready && !tk.ro && jointRole(S, d) !== 'member' ? <CloseBtn d={d} /> : <NextPill d={d} v={nx} />}
          {/* (an opened job has its whole line right under it) */}
          {!open && <MiniTrack steps={t.steps} next={t.next?.id || ''} done={t.done} />}
        </span>
      </td>
      <td className="k-last">{tk.date && tk.date.basis !== 'contact' ? <BasisCell d={d} /> : <ContactCell d={d} due={due} />}</td>
      <td className="k-fc"><MoneyFc d={d} /></td>
      <td className="k-ac"><MoneyAc d={d} t={t} /></td>
      <td className="k-st"><StatusCell d={d} t={t} sv={sv} /></td>
      <td className="k-act">{(!tk.ro || tk.e.canExp(d)) && <RowMenu d={d} />}</td>
    </tr>
  );
}

/** A row's services as plain text (บริการ is information, not a status: one status set, owner, Dec 2569);
 *  "ไม่ระบุบริการ" only where the company has another row this year to tell it from. */
function SvcText({ d }: { d: Deal }) {
  const tk = useTk();
  const svc = jobServices(tk.S, d);
  if (named(svc)) return <span className="sl-svc" title={'บริการ ' + svcText(svc)}>{svcText(svc)}</span>;
  return tk.multi(d) ? <span className="sl-svc none">ไม่ระบุบริการ</span> : null;
}
/** ผู้รับผิดชอบ: the names as text (the ผู้ดูแลหลัก, a ผู้ดูแลรอง under it), the picker under the pointer (one avatar per row:
 *  the company's; the people's initials are in the list). Its list renders only while open, so a long table costs nothing. */
function Owner({ d }: { d: Deal }) {
  const { e, ro, acts } = useTk();
  const line = ownersTitle(e, d) || 'ยังไม่มีผู้รับผิดชอบ';
  if (ro || !e.canOwners(d)) return <span className="sl-owner ro" title={line}><OwnerNames d={d} none="—" /></span>;
  return (
    <OwnerPick
      variant="cell"
      id={'sl-owner-' + d.id}
      className={'sl-owner-sel' + (d.resp ? '' : ' none')}
      value={d}
      shown={<OwnerNames d={d} none="มอบหมาย" />}
      title={line + ' กดเพื่อเปลี่ยน'}
      label={`ผู้รับผิดชอบ ${jobName(d)}`}
      onPick={(o) => saveOwners(e, acts.say, d, o)}
    />
  );
}

/** "ถัดไป FOLLOW ติดตามผล": opens the step's editor in its row; plain text for viewers. A won deal with a plan
 *  names its next installment (red when late, amber when due within 7 days or part paid). */
function NextPill({ d, card, v: v0 }: { d: Deal; card?: boolean; v?: NextStepView }) {
  const tk = useTk();
  const v = v0 || nextStepView(tk.S, d, tk.today);
  if (v.kind === 'no') return <span className="sl-nx txt">ไม่ต้องติดตามต่อ</span>;
  if (v.kind === 'done') return <span className="sl-nx txt ok">{v.hint}</span>;
  if (v.kind === 'joint') return <span className="sl-nx txt">{v.hint}</span>;
  const inner = (
    <>
      <b>{v.code}</b>
      {/* what is owed or late on it ("PAY2 ค้าง 125,000"); a step's own name is in its label, not on the line */}
      {v.hint !== v.th && <em>{v.hint}</em>}
    </>
  );
  const tone = v.tone ? ' ' + v.tone : '';
  const title = v.label.replace(/ — .*/, '');
  if (tk.ro) return <span className={'sl-nx ro' + tone} title={title}>{inner}</span>;
  // every step has its row (an installment of the plan too): its editor opens there
  return (
    <button
      type="button"
      className={'sl-nx hv' + tone}
      data-qa={d.id + ':' + v.stage + (card ? ':card' : '')}
      title={v.label}
      aria-label={v.label}
      onClick={(ev) => (v.stage ? tk.openEditor(d.id, v.stage, ev.currentTarget) : tk.openPanel(d.id))}
    >
      {inner}
    </button>
  );
}

/** ติดต่อล่าสุด: the date (a button that edits the typed contact date); in its place, in red, "ค้าง 36 วัน" when the deal has
 *  gone more than 14 days without one (`due`; the date is in the title). While a date filter looks at contacts, the dates
 *  stay. */
function ContactCell({ d, due }: { d: Deal; due: CallDue | null }) {
  const tk = useTk();
  const { e, S, today, ro } = tk;
  const { date, from, act } = lastContactInfo(S, d, today);
  const src = from === 'act' && act ? `จากบันทึกการติดต่อ (${ACT_TH[act.type]}${act.stage ? ' ที่ ' + actCode(S, act, today) : ''})` : from && from !== 'typed' ? `จากขั้น ${from}` : from === 'typed' ? 'วันที่ติดต่อที่พิมพ์ไว้' : '';
  const main = date ? dmTh(date) : '—';
  // a contact range on: the latest contact inside it, when that is not the last one ("ในช่วงนี้ 20 ก.ย. | CONTACT")
  const inR = tk.date?.basis === 'contact' ? dateMatch(S, d, tk.date.r, 'contact', today) : null;
  const other = inR && inR.d !== date ? inR : null;
  // (the row is one line: the second one shows in the title, and here where there is room for it)
  const sub = other ? (
      // two short lines (the column is narrow): the day in the range, then what it was, both whole
      <span className="sl-inrange">
        <span>ในช่วงนี้ {dmTh(other.d)}</span>
        <span>{other.what}</span>
      </span>
    )
    : <span className="sl-ago">{date ? agoTh(date, today) : 'ยังไม่ได้ติดต่อ'}</span>;
  const urgent = due && tk.date?.basis !== 'contact', dueNote = due ? ` | ${callWord(due)}: ${callWhy(due)}` : '';
  const shownDay = urgent ? <Status kind="urgent">{callWord(due)}</Status> : main;
  const rangeNote = other && tk.date ? ` | ติดต่อในช่วง ${rangeTh(tk.date.r)}: ${isoTh(other.d)} (${other.what})` : '';
  const open = tk.pop === d.id;
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLElement>('.sl-datechip')?.focus();
  }, [open]);
  if (ro) return <span className="sl-cdw"><span className="sl-cdate ro" title={`ติดต่อล่าสุด ${date ? isoTh(date) : 'ยังไม่มี'} ${src}${rangeNote}${dueNote}`}>{shownDay}</span>{sub}</span>;
  const close = () => {
    tk.setPop('');
    btn.current?.focus();
  };
  return (
    <span
      className={'sl-cdw' + (open ? ' open' : '')}
      onBlur={(ev) => open && !ev.currentTarget.contains(ev.relatedTarget as Node) && !insidePop(ev.relatedTarget) && tk.setPop('')}
      onKeyDown={(ev) => {
        if (open && ev.key === 'Escape') {
          ev.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={btn}
        type="button"
        className="sl-cdate hv"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-cpop={d.id}
        title={`ติดต่อล่าสุด ${date ? isoTh(date) + ' | ' + src : 'ยังไม่มี'}${rangeNote}${dueNote} | กดเพื่อแก้วันที่ติดต่อ`}
        aria-label={`${urgent ? callWord(due) + ' ' : ''}ติดต่อล่าสุด ${date ? isoTh(date) : 'ยังไม่มี'}${src ? ' (' + src + ')' : ''} แก้วันที่ติดต่อ`}
        onClick={() => tk.setPop(open ? '' : d.id)}
      >
        {shownDay}
      </button>
      {sub}
      {open && (
        <div ref={box} className="sl-pop" role="dialog" aria-label="วันที่ติดต่อ" tabIndex={-1}>
          <b>วันที่ติดต่อ</b>
          <span className="sl-pop-row">
            <DateChip value={d.contactDate} onChange={(v) => e.updateDeal(d.id, { contactDate: v })} label="วันที่ติดต่อ" />
            {d.contactDate && <button type="button" className="quiet" onClick={() => e.updateDeal(d.id, { contactDate: '' })}>ล้าง</button>}
          </span>
          <p>ติดต่อล่าสุดในตาราง คือวันที่นี้ วันที่ของขั้นตอนล่าสุด หรือการติดต่อที่บันทึกไว้ แล้วแต่วันไหนใหม่กว่า{d.contactDate > today ? ' | วันที่ในอนาคตจะนับเมื่อถึงวันนั้น' : ''}{from && from !== 'typed' ? ` | ตอนนี้${src} ${isoTh(date)}` : ''}</p>
        </div>
      )}
    </span>
  );
}

/** How long ago, or until, a basis date: "อีก 8 วัน" / "วันนี้" / "เลยมา 4 วัน" (red when owed) / "รับแล้ว"
 *  for due dates; "รับแล้ว" for money received; "5 วันก่อน" for the rest. */
function basisRel(x: BasisDate, basis: DateBasis, today: string): { text: string; tone: '' | 'ok' | 'bad' } {
  if (basis === 'paid' || (basis === 'due' && x.tone === 'ok')) return { text: 'รับแล้ว', tone: 'ok' };
  if (basis !== 'due') return { text: agoTh(x.d, today), tone: '' };
  const n = daysBetween(today, x.d);
  return n > 0 ? { text: `อีก ${fmtN(n)} วัน`, tone: '' } : n === 0 ? { text: 'วันนี้', tone: '' } : { text: `เลยมา ${fmtN(-n)} วัน`, tone: x.tone === 'bad' ? 'bad' : '' };
}
/** What a basis date was, short enough for the column and the card: "PAY1" or "PAY" without its amount (the
 *  title says it). */
const whatShort = (x: BasisDate, basis: DateBasis) => (basis === 'paid' || basis === 'due' ? x.what.split(' | ')[0] : x.what);
/** The row's date when the date filter is about another date than contacts: read-only, the date over
 *  what it was and how long ago or until ("PAY1 | 175,000 | อีก 3 วัน"); the year only when not the table's. */
function BasisCell({ d }: { d: Deal }) {
  const { S, today, date, year } = useTk();
  const x = date ? dateMatch(S, d, date.r, date.basis, today) : null;
  if (!date || !x) return <span className="sl-bdate"><span className="sl-bdate-d none">—</span></span>;
  const rel = basisRel(x, date.basis, today);
  const when = x.d.slice(0, 4) === String(+year - 543) ? dmTh(x.d) : isoTh(x.d);
  // (what the heading of the column says already is not said in every row again)
  const head = BASIS_TH[date.basis].head, what = x.what === head ? '' : date.basis === 'result' ? <span className={'st ' + (x.tone === 'ok' ? 'ok' : 'bad')}>{x.what}</span> : whatShort(x, date.basis);
  return (
    <span className="sl-bdate" title={[`${head} ${isoTh(x.d)}`, what && x.what, rel.text].filter(Boolean).join(' | ')}>
      <span className="sl-bdate-d">{when}</span>
      <span className="sl-bdate-w">
        {what}
        {what && ' | '}
        <span className={rel.tone ? 't-' + rel.tone : undefined}>{rel.text}</span>
      </span>
    </span>
  );
}

/** A typed amount: the figure (a button) turns into a box on click; "1.5 ล้าน", "120,000.-" are read too. */
function TypedMoney({ value, label, onSave }: { value: number | null; label: string; onSave: (v: number | null) => void }) {
  const [ed, setEd] = useState(false);
  if (ed)
    return (
      <input
        autoFocus
        className="fld sl-mfld"
        defaultValue={value == null ? '' : fmtMoney(value)}
        inputMode="decimal"
        aria-label={label}
        placeholder="เช่น 120,000"
        onKeyDown={(ev) => {
          if (ev.key === 'Enter') ev.currentTarget.blur();
          if (ev.key === 'Escape') {
            ev.stopPropagation();
            ev.currentTarget.value = value == null ? '' : fmtMoney(value);
            ev.currentTarget.blur();
          }
        }}
        onBlur={(ev) => {
          const n = parseAmount(ev.target.value);
          setEd(false);
          // not one clear amount ("50,000-80,000", words): keep the saved figure, say why
          if (n === undefined) return void window.alert(`อ่าน "${ev.target.value}" เป็นจำนวนเงินไม่ได้ พิมพ์ตัวเลขเดียว เช่น 120,000 หรือ 1.5 ล้าน`);
          if (n !== value) onSave(n);
        }}
      />
    );
  return (
    <button type="button" className="sl-mbtn hv" title={`${label} พิมพ์เอง กดเพื่อแก้`} aria-label={`${label} ${value == null ? 'ยังไม่มี' : fmtMoney(value)} แก้`} onClick={() => setEd(true)}>
      <b className={value == null ? 'none' : ''}>{value == null ? '—' : fmtMoney(value)}</b>
    </button>
  );
}

/** The word under a figure in a row (salesUi FigView): "จากเอกสาร" (ok, the document in its title),
 *  "ไม่ตรงเอกสาร" (warn, both numbers in its title), or "พิมพ์เอง" / "บันทึกเอง", which gives way to
 *  "แนบเอกสาร" while the row is pointed at or has the keyboard (the cell holds one short line). */
function FigSub({ v, onAttach }: { v: FigView; onAttach?: () => void }) {
  if (v.kind === 'ok') return <small className="ok" title={v.title}>จากเอกสาร</small>;
  if (v.kind === 'warn') return <small className="warn" title={v.title}>{v.word}</small>;
  if (!v.kind) return null;
  return (
    <small className={'sl-fig' + (onAttach ? ' has-a' : '')} title={v.title}>
      <span className="sl-fig-w">{v.word}</span>
      {onAttach && <button type="button" className="lnk sl-fig-a" onClick={onAttach} aria-label={'แนบเอกสาร | ' + v.title}>แนบเอกสาร</button>}
    </small>
  );
}

/** Forecast: the quotation's figure ("จากเอกสาร"), or the typed one ("พิมพ์เอง", editable; a quotation
 *  attached from here is read and checked against it). */
function MoneyFc({ d }: { d: Deal }) {
  const tk = useTk();
  const { e, S, ro } = tk;
  if (tk.cash) return <LensMoney L={tk.cash} d={d} col="fc" won={dealResult(S, d) === 'YES'} />;
  if (jointRole(S, d) === 'member') return <JointShare S={S} d={d} col="fc" />;
  const m = dealMoney(S, d);
  const att = ro ? undefined : () => tk.attach(d, { at: 'quote' });
  const sub = <FigSub v={fcFig(S, d)} onAttach={att} />;
  const ac2 = m.actual != null && <span className="sl-ac2">Actual <b>{fmtMoney(m.actual)}</b></span>;
  if (m.fcDoc || ro)
    return (
      <span className="sl-mn">
        <b className={m.forecast == null ? 'none' : ''}>{m.forecast == null ? '—' : fmtMoney(m.forecast)}</b>
        {sub}
        {ac2}
      </span>
    );
  return (
    <span className="sl-mn">
      <TypedMoney value={m.forecast} label="Forecast (บาท)" onSave={(v) => e.updateDeal(d.id, { forecast: v })} />
      {sub}
      {ac2}
    </span>
  );
}

/** Actual: with a plan what came in + what is still owed (red when an installment is late), "แผน 3 งวด"
 *  before the deal is won; without one the documents' sum (or the typed figure, editable). */
function MoneyAc({ d, t }: { d: Deal; t?: DealSteps }) {
  const tk = useTk();
  const { e, S, today, ro } = tk;
  if (tk.cash) return <LensMoney L={tk.cash} d={d} col="ac" won={dealResult(S, d) === 'YES'} />;
  if (jointRole(S, d) === 'member') return <JointShare S={S} d={d} col="ac" />;
  const m = dealMoney(S, d), r = dealResult(S, d), ps = payState(S, d, today, t), P = ps.plan, v = acFig(S, d);
  // an invoice or receipt for the installment due next (or the first PAY stage not paid)
  const att = ro ? undefined : () => tk.attach(d, { at: 'pay' });
  if (P && r === 'YES')
    return (
      <span className="sl-mn">
        <b className={P.got ? '' : 'none'}>{P.got ? fmtMoney(P.got) : '—'}</b>
        {v.kind === 'warn' && !P.late.length ? (
          <FigSub v={v} />
        ) : P.left ? (
          <small className={P.late.length ? 'bad' : ''} title={`ค้างรับตามแผน ${fmtMoney(P.left)} บาท${P.late.length ? ' | เลยกำหนด ' + P.late.map((l) => l.code).join(', ') : ''}`}>ค้าง {fmtMoney(P.left)}</small>
        ) : (
          <small className="ok">รับครบ</small>
        )}
      </span>
    );
  if (P && r !== 'NO')
    return (
      <span className="sl-mn">
        <b className="none">—</b>
        <small title={`แผนการชำระที่พิมพ์ไว้ก่อน รวม ${fmtMoney(P.total)} บาท`}>แผน {P.n} งวด</small>
      </span>
    );
  // what needs a look first: a document that disagrees, then what is still owed, then where it comes from —
  // owed as ค้างรับ and the panel say it (owedNoPlan: nothing once every PAY step is in; a shortfall that is
  // withholding tax is said as such)
  const o = owedNoPlan(S, d, today, t), owed = m.actual != null && o ? o.owed : 0, owe = owed > 0.005;
  // still owed on a typed Actual: "ค้าง x", and on hover the attach, as for any typed figure
  const sub =
    v.kind === 'warn' ? <FigSub v={v} />
    : owe && v.kind === 'typed' && att ? <FigSub v={{ ...v, word: 'ค้าง ' + fmtMoney(owed), title: `Actual พิมพ์เอง | ค้าง ${fmtMoney(owed)} บาท แนบใบเสร็จเพื่อตรวจยอด` }} onAttach={att} />
    : owe ? <small>ค้าง {fmtMoney(owed)}</small>
    : o?.wht ? <small className="ok" title={`รับครบ | ส่วนที่ขาด ${fmtMoney(o.wht.short)} บาท คือหัก ณ ที่จ่าย ${o.wht.rate}%${v.title ? ' | ' + v.title : ''}`}>หัก ณ ที่จ่าย {o.wht.rate}%</small>
    : v.kind === 'ok' ? <FigSub v={v} />
    : r === 'YES' && m.actual != null && !ps.left.length ? <small className="ok">รับครบ</small>
    : <FigSub v={v} onAttach={att} />;
  // with documents (or a hand receipt) the figure is their sum: changed on them, not here
  if (ro || m.acDocs || m.hand)
    return (
      <span className="sl-mn">
        <b className={m.actual == null ? 'none' : ''}>{m.actual == null ? '—' : fmtMoney(m.actual)}</b>
        {sub}
      </span>
    );
  return (
    <span className="sl-mn">
      <TypedMoney value={m.actual} label="Actual (บาท)" onSave={(v) => askPay(e, { d, after: previewOf.deal(S, d.id, { actual: v }), kind: 'edit', title: 'แก้ Actual ที่พิมพ์ไว้', verb: 'แก้ยอด', run: () => e.updateDeal(d.id, { actual: v }) })} />
      {sub}
    </span>
  );
}

/** สถานะ | เอกสาร: the mark of the customer's status, pressed to change it (components/StatusPick.tsx), and how much a won job
 *  lacks. What the mark means, and its second line ("ล่าสุด QUOTATION"), is its title. */
const StatusCell = ({ d, t, sv }: { d: Deal; t: DealSteps; sv: StatusView }) => <span className="cst-two"><StatusMark d={d} ro={useTk().ro} t={t} sv={sv} /><MissBadge d={d} /></span>;

/** ปิดงาน, where the next step of a job that is ready to close would stand: nothing else is left to do on it. */
function CloseBtn({ d }: { d: Deal }) {
  const { acts } = useTk();
  return <button type="button" className="lnk sl-closeb" aria-label={'ปิดงาน ' + jobName(d)} title="ย้ายไปแท็บปิดงาน (เปิดกลับได้)" onClick={() => acts.close(d.id)}>ปิดงาน</button>;
}

/** ⋯: words only (not for viewers: "เปิดรายละเอียด" alone would repeat what the name does). Opens
 *  upward when there is no room below it in the window. */
function RowMenu({ d }: { d: Deal }) {
  const tk = useTk();
  const { set: setUi } = useApp();
  const open = tk.menu === d.id;
  const ref = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const up = useFitMenu(open, ref);
  useEffect(() => {
    if (open) ref.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
  }, [open]);
  const close = () => {
    tk.setMenu('');
    btn.current?.focus();
  };
  const pick = (fn: () => void) => () => {
    close();
    fn();
  };
  const ready = closeReady(tk.S, d, tk.today);
  // a quotation there already: its revision is one click from the row
  const qv = open && !tk.ro ? qtView(tk.S, d) : null, qh = qv?.head;
  const hid = open && jointRole(tk.S, d) === 'member' ? jointHeadOf(tk.S, d.id) : '';
  // won: the receipt of the next installment not received (named, so nothing is chosen behind the menu)
  const won = open && dealResult(tk.S, d) === 'YES';
  const payNext = won ? attachStage(tk.S, d, { kind: 'receipt', target: 'actual' }, tk.today) : '';
  return (
    <span
      ref={ref}
      className="sl-actw"
      onBlur={(ev) => open && !ev.currentTarget.contains(ev.relatedTarget as Node) && !insidePop(ev.relatedTarget) && tk.setMenu('')}
      onKeyDown={(ev) => {
        if (!open) return;
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          close();
        } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role=menuitem]') || [])];
          const i = items.indexOf(document.activeElement as HTMLElement);
          items[(i + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
          ev.preventDefault();
        }
      }}
    >
      <button ref={btn} type="button" className="sl-more hv" aria-label={'เพิ่มเติม ' + jobName(d)} aria-haspopup="menu" aria-expanded={open} onClick={() => tk.setMenu(open ? '' : d.id)}>
        <Icon name="more" size={18} />
      </button>
      {open && (
        <span role="menu" className={'menu sl-menu sl-rowmenu' + (up ? ' up' : '')}>
          <button role="menuitem" className="menu-i" onClick={pick(() => tk.openPanel(d.id))}>เปิดรายละเอียด</button>
          {hid && <button role="menuitem" className="menu-i" onClick={pick(() => tk.openPanel(hid))}>เปิดใบเสนอราคาร่วม<small>{jointNo(tk.S, jointOf(tk.S, { id: hid })!) || 'ใบเดียว หลายบริษัท'}</small></button>}
          {!tk.ro && (
            <>
              {/* a joint quotation's member holds no money: what it files is evidence (its quotation and
                  payments are the joint quotation's, "เปิดใบเสนอราคาร่วม" above) */}
              {hid ? (
                <button role="menuitem" className="menu-i" onClick={pick(() => tk.attach(d, { at: 'other' }))}>แนบเอกสารอื่น<small>ไม่นับยอด | ใบเสนอราคาและการชำระอยู่ที่ใบเสนอราคาร่วม</small></button>
              ) : (
                <>
                  {/* each says what the document is: nothing is chosen for you */}
                  {qh ? (
                    <button role="menuitem" className="menu-i" onClick={pick(() => tk.attach(d, { at: 'quote', revise: qh.doc.id }))}>
                      แนบใบเสนอราคาฉบับแก้ไข<small>{qh.doc.docNo || 'ใบเสนอราคา'} | {qv!.cur ? `ตอนนี้ใช้ฉบับที่ ${qv!.cur.n}` : `ล่าสุดฉบับที่ ${qh.n}`}</small>
                    </button>
                  ) : (
                    <button role="menuitem" className="menu-i" onClick={pick(() => tk.attach(d, { at: 'quote' }))}>แนบใบเสนอราคา<small>ยอดในใบนี้เป็น Forecast</small></button>
                  )}
                  {won && payNext && (
                    <button role="menuitem" className="menu-i" onClick={pick(() => tk.attach(d, { at: 'pay', stage: payNext }))}>แนบใบเสร็จ {stepCode(tk.S, d, payNext, tk.today)}<small>นับเงินที่เข้าบัญชีจริง</small></button>
                  )}
                  <button role="menuitem" className="menu-i" onClick={pick(() => tk.attach(d, { at: 'other' }))}>แนบเอกสารอื่น<small>สัญญา / PO | ไม่นับยอด</small></button>
                </>
              )}
              {qh && tk.e.canJoint() && canMergeFrom(tk.S, d) && (
                <button role="menuitem" className="menu-i" onClick={pick(() => setUi({ jqDlg: { k: 'new', from: d.id } }))}>
                  รวมเป็นใบเสนอราคาร่วม<small>ใบนี้ทำให้หลายบริษัท</small>
                </button>
              )}
              {!hid && <button role="menuitem" className="menu-i" onClick={pick(() => tk.openPanel(d.id, 'edit'))}>แผนการชำระเงิน<small>{planOf(tk.S, d, tk.today) ? 'แก้ไขแผน' : 'ตั้งแผน งวดละเท่าไร เมื่อไร'}</small></button>}
              {tk.e.canOwners(d) && (
                <button
                  role="menuitem"
                  className="menu-i"
                  onClick={pick(() => {
                    // the row's ผู้รับผิดชอบ picker opens (its list takes the keyboard)
                    const b = document.getElementById('sl-owner-' + d.id);
                    b?.focus();
                    b?.click();
                  })}
                >
                  เปลี่ยนผู้รับผิดชอบ<small>ผู้ดูแลหลัก และผู้ดูแลรอง</small>
                </button>
              )}
              <button role="menuitem" className="menu-i" onClick={() => { tk.setMenu(''); tk.setPop(d.id); }}>แก้วันที่ติดต่อ</button>
              <hr />
              <button role="menuitem" className="menu-i" onClick={pick(() => tk.acts.close(d.id))}>ปิดงาน<small>{hid ? 'ปิดทั้งใบเสนอราคาร่วม (ถามยืนยัน)' : ready ? 'ย้ายไปแท็บปิดงาน' : 'ยังไม่ครบ ปิดเองได้ (ถามยืนยัน)'}</small></button>
            </>
          )}
          {/* ค่าใช้จ่ายของงาน: whoever records expenses on this deal (an account without ดีลและขั้นตอน too) */}
          {open && tk.e.canExp(d) && <button role="menuitem" className="menu-i" onClick={pick(() => openExp(d.id))}>บันทึกค่าใช้จ่าย<small>{expMenuSub(jointRole(tk.S, d))}</small></button>}
        </span>
      )}
    </span>
  );
}

// ------------------------------------------------------------------ phones: one card per deal

function DealCard({ d }: { d: Deal }) {
  const { ui } = useApp();
  const tk = useTk();
  const { e, S, today, ro } = tk;
  const open = !!ui.slOpen[d.id];
  const cur = tk.cur === d.id;
  const t = dealSteps(S, d, today);
  const m = dealMoney(S, d);
  const lc = lastContactInfo(S, d, today).date;
  const due = callDue(S, d, today, t);
  const sv = statusView(S, d, today, t);
  const nx = nextStepView(S, d, today, t);
  const P = planOf(S, d, today), won = t.result === 'YES';
  const name = shortName(d.client);
  const money = e.can('view.money'); // without ดูยอดเงิน the card has no figures at all
  // the figures' words: from a document, against one ("ไม่ตรงเอกสาร"), or typed with "แนบเอกสาร"
  const fv = fcFig(S, d), av = acFig(S, d);
  const word = (v: FigView, none: string) => (v.kind === 'ok' ? 'จากเอกสาร ' + v.docNo : v.kind === 'warn' ? v.word : v.word || none);
  const tone = (v: FigView) => (v.kind === 'ok' ? 'ok' : v.kind === 'warn' ? 'warn' : '');
  const attFc = !ro && (fv.kind === 'typed' || !fv.kind) ? () => tk.attach(d, { at: 'quote' }) : null;
  const attAc = !ro && (av.kind === 'typed' || av.kind === 'hand' || (!av.kind && won)) ? () => tk.attach(d, { at: 'pay' }) : null;
  // without a plan, what is owed as ค้างรับ and the panel say it (owedNoPlan)
  const owe = won && !P ? owedNoPlan(S, d, today, t) : null;
  const acTile = P && won ? (
    <>
      <b className={P.got ? '' : 'none'}>{P.got ? fmtMoney(P.got) : '—'}</b>
      {av.kind === 'warn' && !P.late.length ? (
        <small className="warn" title={av.title}>{av.word}</small>
      ) : (
        <small className={P.left ? (P.late.length ? 'bad' : '') : 'ok'}>{P.left ? `ค้าง ${fmtMoney(P.left)}${P.next?.due ? ' | ' + (P.next.lateDays ? 'เลยกำหนด' : dmTh(P.next.due)) : ''}` : 'รับครบ'}</small>
      )}
    </>
  ) : P && t.result !== 'NO' ? (
    <><b className="none">—</b><small>แผน {P.n} งวด | {fmtMoney(P.total)}</small></>
  ) : (
    <>
      <b className={m.actual != null ? '' : 'none'}>{m.actual != null ? fmtMoney(m.actual) : '—'}</b>
      {av.kind !== 'warn' && m.actual != null && (owe?.owed ?? 0) > 0.005 ? (
        <small>ค้าง {fmtMoney(owe!.owed)}</small>
      ) : av.kind !== 'warn' && owe?.wht ? (
        <small className="ok" title={`รับครบ | ส่วนที่ขาด ${fmtMoney(owe.wht.short)} บาท คือหัก ณ ที่จ่าย ${owe.wht.rate}%`}>หัก ณ ที่จ่าย {owe.wht.rate}%</small>
      ) : (
        <small className={tone(av)} title={av.title || undefined}>{word(av, actualSource())}</small>
      )}
    </>
  );
  return (
    <article className={'sl-mc' + (cur ? ' cur' : '')} aria-current={cur ? 'true' : undefined} data-id={d.id} aria-label={d.client}>
      <div className="sl-mc-h">
        <div className="sl-mc-t">
          <button type="button" className="sl-nm-b hv-tx co-name dense" onClick={() => tk.openPanel(d.id)} aria-label={`${d.client} เปิดรายละเอียด`}>{name}</button>
          <span className="sl-nm-s">
            {/* ("ไม่ระบุบริการ" only where the company has another row this year to tell it from, as SvcText) */}
            <Bits>
              {tk.dup(d) && <span className="t-warn" title={dupTitle(d, tk.dup(d)!)}>อาจซ้ำ</span>}
              {cur && <span className="t-link">เปิดล่าสุด</span>}
              {svcBit(jobServices(S, d)) || (tk.multi(d) && 'ไม่ระบุบริการ')}
              {tk.cash && d.year !== tk.year && <span className="t-link">งานปี {d.year}</span>}
              {cardWhen(tk, d, lc)}
            </Bits>
            {due && <span className="st urgent em" title={callWhy(due)}>{callWord(due)}</span>}
          </span>
        </div>
        <div className="sl-mc-st"><StatusMark d={d} ro={ro} look="card" t={t} sv={sv} /></div>
      </div>
      <MiniTrack steps={t.steps} next={t.next?.id || ''} done={t.done} />
      {!money ? null : tk.cash ? (
        <div className="sl-mc-money"><LensCells L={tk.cash} d={d} won={won} /></div>
      ) : (
      <div className="sl-mc-money">
        <div className="sl-mc-m">
          <span>Forecast</span>
          <b className={m.forecast != null ? '' : 'none'}>{m.forecast != null ? fmtMoney(m.forecast) : '—'}</b>
          <small className={tone(fv)} title={fv.title || undefined}>{word(fv, 'จาก QUOTATION')}</small>
          {attFc && <button type="button" className="lnk sl-mc-att" onClick={attFc}>แนบเอกสาร</button>}
        </div>
        <div className="sl-mc-m">
          <span>Actual</span>
          {acTile}
          {attAc && <button type="button" className="lnk sl-mc-att" onClick={attAc}>แนบเอกสาร</button>}
        </div>
      </div>
      )}
      <div className="sl-mc-f">
        {sv.ready && !ro ? <button type="button" className="btn pri xs" onClick={() => tk.acts.close(d.id)}>ปิดงาน</button> : sv.ready ? <span className="sl-nx txt ok">พร้อมปิดงาน</span> : <NextPill d={d} card v={nx} />}
        <button type="button" className="sl-mc-tog hv" aria-expanded={open} aria-controls={`mk-${d.id}`} data-tog={d.id} onClick={() => tk.toggle(d.id)}>
          {open ? 'ซ่อน' : 'ขั้นตอน'}
          <Chevron />
        </button>
      </div>
      {open && <OpenCard d={d} t={t} />}
    </article>
  );
}

/** Of the line under the name on a phone: "หมิว +1 | ติดต่อ 5 ต.ค.", with a contact range "| ในช่วงนี้ 20 ก.ย." when that is not
 *  the last contact; another date basis: "หมิว | ครบกำหนด 15 ต.ค. | PAY1 | อีก 3 วัน". */
function cardWhen({ S, today, date }: ReturnType<typeof useTk>, d: Deal, lc: string): ReactNode[] {
  const who = d.resp ? ownersShort(d) : 'ยังไม่มอบหมาย';
  const x = date ? dateMatch(S, d, date.r, date.basis, today) : null;
  if (date && x && date.basis !== 'contact') {
    const rel = basisRel(x, date.basis, today);
    return [<Th key="w">{who}</Th>, `${BASIS_TH[date.basis].short} ${dmTh(x.d)}`, whatShort(x, date.basis), rel.text && <span key="r" className={rel.tone ? 't-' + rel.tone : undefined}>{rel.text}</span>];
  }
  return [<Th key="w">{who}</Th>, lc ? 'ติดต่อ ' + dmTh(lc) : 'ยังไม่ได้ติดต่อ', x && x.d !== lc && <span key="x" className="t-link">ในช่วงนี้ {dmTh(x.d)}</span>];
}

// ------------------------------------------------------------------ closed + log

/** An amount among the closed jobs: how it came about is its tip. The row says so only when its document has another one, or when it is counted twice. */
const ClosedFig = ({ n, v }: { n: number | null; v: FigView }) => (
  <span className="sl-mn" title={v.title || undefined}><b className={n == null ? 'none' : ''}>{n == null ? '—' : fmtMoney(n)}</b>{v.kind === 'warn' && <FigSub v={v} />}</span>
);

/** Closed jobs of the year, with the same filters as the table (shown here too, so what is counted is what is listed). */
function ClosedView({ S, F, deals, facets, total, today }: { S: SalesState; F: SalesFilter; deals: Deal[]; facets: Deal[]; total: number; today: string }) {
  const { engine: e, ui, set } = useApp();
  const on = narrowed({ ...F, quick: '', st: undefined }); // the quick views and the statuses are about open work: not applied here
  const date = dateIn(F, today);
  // another date than contacts or closing: the date the filter found, under ปิดเมื่อ
  const extra = date && date.basis !== 'contact' && date.basis !== 'closed' ? date : null;
  // a joint quotation's money counts once, on the header (under a ผู้รับผิดชอบ / SOURCE / REFERRAL filter, the
  // parts of its companies shown)
  const attr = jointAttr(F);
  const money = e.can('view.money') ? closedMoney(S, deals, today, attr) : null;
  const owes = new Map(money ? owedRows(S, deals, today, attr).map((r) => [r.deal.id, r]) : []);
  // a joint quotation is one group (its band, then its closed companies): the groups first, then the
  // other rows in their order (mockup 14; the export follows it, closedCsv)
  const flat = closedOrder(S, deals);
  // the work it holds (owner: "how many companies we worked for"): jobs, a joint quotation one, and the
  // companies won and closed, each once (workTally; the tab's counter, สรุปผู้บริหาร and the export count it so)
  const t = e.workTally(deals, { attr });
  const which = !on ? '' : date ? `ตามตัวกรอง | ${dateWords(date.f, date.r).field} ${dateWords(date.f, date.r).op} ${rangeTh(date.r)}` : 'ตามตัวกรอง';
  // a joint case's companies are listed until its row folds them away; a new search lists them again, or what it found
  // among them would not be in sight
  const caseKey = (hid: string) => `${F.q || ''}|${hid}`;
  const foldCase = (hid: string) => set((s) => {
    const { [caseKey(hid)]: was, ...rest } = s.slCaseFold;
    return { slCaseFold: was ? rest : { ...rest, [caseKey(hid)]: 1 } };
  });
  // reopening a joint quotation is the whole group's: refused (said why) when the account may not edit one of its rows
  const reopen = (hid: string) => {
    const why = e.jointCloseBlock(hid, 'reopen');
    if (!why) e.reopenJoint(hid);
    else set((s) => ({ slToast: { text: why, ms: 6000, n: (s.slToast?.n || 0) + 1 } }));
  };
  return (
    <>
      <p className="sl-closed-sum">
        <Bits>{closedLine(t, money).map(([w, n, u], i) => <span key={i}>{w}<b>{n}</b>{u}</span>)}</Bits>
        <span className="t-meta">{closedMeta(t, which, money?.lostFc)}</span>
      </p>
      <Toolbar S={S} F={F} yearDeals={facets} today={today} job="closed" shown={t.jobs} total={total} />
      <div className="card sl-list">
        {!deals.length ? (
          <div className="sl-list-empty">
            {on && total > 0 ? (
              <NoMatch text="ไม่พบงานที่ปิดแล้วตามตัวกรองนี้" />
            ) : (
              <span>ยังไม่มีงานที่ปิด ผลการขาย YES / NO ไม่ได้ย้ายงานมาที่นี่ กด “ปิดงาน” ที่แถวในตารางติดตาม (ปุ่มจะขึ้นเมื่องานพร้อมปิด)</span>
            )}
          </div>
        ) : (
          <table className="sl-ltable" aria-label={`งานที่ปิดแล้ว ปี ${ui.slYear}`}>
            <colgroup><col /><col className="c-opt w-sec" /><col className="c-opt w-resp" /><col className="w-res" /><col className="w-m" /><col className="w-m c-opt" /><col className="w-dt c-opt" /><col className="w-act" /></colgroup>
            <thead>
              <tr><th>ลูกค้า</th><th className="c-opt">หมวด</th><th className="c-opt">ผู้รับผิดชอบ</th><th>ผล</th><th className="r">Forecast</th><th className="r c-opt">Actual</th><th className="c-opt">ปิดเมื่อ</th><th><span className="sr-only">เปิดงานอีกครั้ง</span></th></tr>
            </thead>
            <tbody>
              {flat.map((row) => {
                if (row.k === 'band') return <JointClosedRows key={'jq' + row.g.head.id} b={row} attr={attr} folded={!!ui.slCaseFold[caseKey(row.g.head.id)]} onFold={() => foldCase(row.g.head.id)} onReopen={e.canDeal('edit.deal', row.g.head) ? () => reopen(row.g.head.id) : undefined} />;
                const d = row.d;
                const m = dealMoney(S, d), r = dealResult(S, d);
                return (
                  <tr key={d.id}>
                    <td><span className="sl-cl-nm"><button type="button" className="sl-nm-b hv-tx co-name" onClick={() => set({ deal: d.id })} title={d.client}>{shortName(d.client)}</button><SvcWords svc={jobServices(S, d)} /></span>{owes.has(d.id) && <OwesLine r={owes.get(d.id)!} />}{recontactOf(S, d) && <span className="t-meta sl-kept">{keptLine(recontactOf(S, d))}</span>}</td>
                    <td className="c-opt t-sec">{d.section || 'ไม่ระบุหมวด'}</td>
                    <td className="c-opt" title={ownersTitle(e, d) || undefined}><OwnerNames d={d} none="—" /></td>
                    <td>{r === 'YES' || r === 'NO' ? <StWord st={r === 'YES' ? 'won' : 'lost'}>{r === 'YES' ? ST_WORD.won : ST_WORD.lost}</StWord> : <span className="t-sec">ไม่ระบุผล</span>}</td>
                    <td className="r"><ClosedFig n={m.forecast} v={fcFig(S, d)} /></td>
                    <td className="r c-opt"><ClosedFig n={m.actual} v={acFig(S, d)} /></td>
                    <td className="c-opt t-sec">
                      {d.closedDate ? isoTh(d.closedDate) : '—'}
                      {extra && (() => {
                        const x = dateMatch(S, d, extra.r, extra.basis, today);
                        return x && <span className="sl-bdate-w">{BASIS_TH[extra.basis].short} {dmTh(x.d)} | {x.what}</span>;
                      })()}
                    </td>
                    <td className="r">
                      {/* the link that is always there first, on the row's first line; an account that may not edit the job
                          sees neither (its reason is in the panel) */}
                      {jointRole(S, d) === 'plain' && e.canDeal('edit.deal', d) && (
                        <button type="button" className="lnk sl-cycle" title="เปิดงานใหม่ของบริษัทนี้สำหรับปีที่เลือก" onClick={() => set({ cycleDlg: d.id })}>{CYCLE_LABEL}</button>
                      )}
                      {e.canDeal('edit.deal', d) && <button type="button" className="lnk sl-reopen" onClick={() => e.updateDeal(d.id, { jobStatus: 'open' })}>เปิดงานอีกครั้ง</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

/** The day a log entry belongs to, in words: วันนี้ / เมื่อวาน / 6 ต.ค. 2569. */
const dayWord = (iso: string, today: string) => {
  const day = localDay(iso);
  const n = daysBetween(day, today);
  return n === 0 ? 'วันนี้' : n === 1 ? 'เมื่อวาน' : isoTh(day);
};

function LogView({ S, year }: { S: SalesState; year: string }) {
  const { engine: e, set } = useApp();
  const [q, setQ] = useState('');
  const today = todayISO();
  const ids = new Set(Object.values(S.deals).filter((d) => d.year === year).map((d) => d.id));
  const all = Object.values(S.log)
    .filter((l) => !l.deal || ids.has(l.deal) || !S.deals[l.deal])
    .filter((l) => !q || [l.client, l.action, shown(l.detail), l.by].join(' ').toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 500);
  const days: [string, typeof all][] = [];
  all.forEach((l) => {
    const w = dayWord(l.at, today);
    const last = days[days.length - 1];
    if (last && last[0] === w) last[1].push(l);
    else days.push([w, [l]]);
  });
  // older entries wrote a move with an arrow between the two names: read it as words
  const words = (s: string) => shown(s).replace(/\s*\u2192\s*/g, ' เป็น ');
  return (
    <>
      <label className="sl-search sl-log-q">
        <Icon name="search" size={17} />
        <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="ค้นหาในประวัติ" aria-label="ค้นหาในประวัติ" />
      </label>
      <div className="card sl-list">
        {!all.length && <div className="sl-list-empty">ยังไม่มีประวัติ</div>}
        {days.map(([day, list]) => (
          <section key={day} className="sl-log-day" aria-label={day}>
            <h3>{day}</h3>
            <ul>
              {list.map((l) => (
                <li key={l.id}>
                  <span className="sl-log-t">{dtTh(l.at).split(' ').slice(3).join(' ')}</span>
                  <span className="sl-log-s">
                    <span>
                      {l.by || 'ไม่ระบุชื่อ'} {l.action}
                      {l.client && (
                        <>
                          {' | '}
                          {l.deal && S.deals[l.deal] ? <button type="button" className="lnk" onClick={() => set({ deal: l.deal })}>{jobName(S.deals[l.deal], S)}</button> : shortName(l.client)}
                        </>
                      )}
                    </span>
                    {l.detail && <span className="t-sec">{words(l.detail)}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {!e.me() && <span className="t-meta">ประวัติแชร์ทั้งทีม ใส่ชื่อตัวเองที่ “ฉันคือ” (แท็บอัปเดตข้อมูล) เพื่อให้รู้ว่าใครแก้</span>}
    </>
  );
}
