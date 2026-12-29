import { useMemo, useState, type ReactNode } from 'react';
import { useApp, useEngineVersion } from '../state';
import { bizOverview, jobsOf } from '../lib/bizOverview';
import { contactWeeks } from '../lib/execSummary';
import { dealKey } from '../lib/custColor';
import { beOf, beYear, cashYear, filterDeals, fmtMoney, jointCashLines, jointRole, mainOnly, normSalesFilter, payBasis, quarterOf, salesStats, type PayF, type SalesFilter } from '../lib/sales';
import { monthCounts, tableFilter, trackerFields, withoutDate, yearOptions } from '../lib/salesUi';
import { cashCardOf, payIn, payMonthCounts } from '../lib/cashUi';
import { rangeTh, resolveDate, thisQuarter } from '../lib/dateRange';
import { commPeriod0, unitsOf, type CommPeriod } from '../lib/contrib';
import { workCardRows, workCardSub } from '../lib/workUi';
import { evData } from '../lib/evStore';
import { TT } from '../lib/constants';
import { fmtN, todayISO } from '../lib/format';
import type { Task } from '../lib/types';
import { pageOk } from '../components/Sidebar';
import { FilterBar, type FVal } from '../components/FilterBar';
import { DateFilter, dateWords } from '../components/DateFilter';
import { Select } from '../components/Select';
import { QuarterStrip, payField } from '../components/DashCash';
import { CommFold } from '../components/CommCard';
import { ExpNetFold } from '../components/ExpDash';
import { seesExp } from '../components/ExpCash';
import { UnitsDialog } from '../components/UnitsDialog';
import { BizPage, NEXT_MAX, type BizNext } from './BizOverview';

/** How many weeks the box การติดต่อรายสัปดาห์ shows, this one the last. */
const WEEKS = 5;

/**
 * สรุปผู้บริหาร › ภาพรวมธุรกิจ with its data: the year, the Sales Tracker's filters (their values kept here, apart from the
 * table's), the figures (lib/bizOverview.ts) and the year's money. The Sales Tracker's Dashboard is this page now (owner, Dec
 * 2569: "อยากให้มีแค่หน้าเดียว"). A joint quotation's money is read by the parts of its companies everywhere here (`attr`),
 * so every figure follows the one rule. Viewing it writes nothing.
 */
export function BizView({ pageSwitch }: { pageSwitch?: ReactNode }) {
  const { engine: e, ui, set, go, open } = useApp();
  const ver = useEngineVersion();
  const S = e.sales, year = ui.slYear, today = todayISO();
  const money = e.can('view.money'), comm = money && e.seesComm(), canCs = e.can('cs.view'), canEv = e.can('ev.view');
  const [f, setF] = useState<Omit<SalesFilter, 'year'>>({});
  // another year: a date range goes back to the whole year, as the table's does (filters spec §7.6)
  const [fYear, setFYear] = useState(year);
  if (fYear !== year) {
    setFYear(year);
    setF(withoutDate(f));
  }
  const [unitsDlg, setUnitsDlg] = useState(false);
  // the revenue split's หน่วยงาน filter is for ดูค่าคอมมิชชั่น alone, การรับเงิน for ดูยอดเงิน: one left from before the
  // right went no longer applies (its field is gone too)
  // (a person's jobs are those they are the ผู้ดูแลหลัก of: the figures here count a job once, for that one)
  const F = mainOnly(normSalesFilter({ year, ...f, ...(comm ? {} : { unit: undefined }), ...(money ? {} : { pay: undefined }) }));
  const key = JSON.stringify(F);
  const date = F.date ? { f: F.date, r: resolveDate(F.date, year, today) } : null;
  const uctx = e.unitCtx(), uAll = unitsOf(uctx, true);

  const o = useMemo(
    () => bizOverview({
      sales: S,
      projects: canCs ? e.projects().map((r) => ({ p: e.projectOf(r), deal: r.deal })) : [],
      runs: canEv ? evData(e.ev, today).runs : [],
    }, today, F),
    [ver, key, today, canCs, canEv], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const list = filterDeals(S, F, today), yearDeals = filterDeals(S, { year }, today);

  // ---- the money by the day it moves: every deal passing the other filters whose money falls in the year, any deal year
  const cash = useMemo(() => {
    if (!money) return null;
    const lines = jointCashLines(S, filterDeals(S, { ...F, date: null, pay: undefined, money: 'cash' }, today), today, true);
    const st = salesStats(S, list, today, true);
    return { lines, Y: cashYear(lines, year), proved: { fc: st.fcConfirmed, ac: st.acConfirmed } };
  }, [ver, key, today, money]); // eslint-disable-line react-hooks/exhaustive-deps
  const moneyR = date ? date.r : { from: `${+year - 543}-01-01`, to: `${+year - 543}-12-31` };
  const now = beOf(today) === year ? quarterOf(today) : -1;
  const pick = F.date && /^q[1-4]$/.test(F.date.preset) ? +F.date.preset.slice(1) - 1 : F.date?.preset === 'quarter' ? thisQuarter(year, today) - 1 : -1;
  // the companies worked for: in a period picked, by the day each job closed; การรับเงิน does not apply to them, so with
  // it they are not said
  const worked = F.pay ? null : { n: e.workTally(workCardRows(S, F, today), { attr: true }).worked, sub: workCardSub(pick + 1, !!F.date) };
  // the commission's period: the latest ended quarter (the whole year for another year); a quarter picked in ช่วงเวลา
  // moves it there
  const cqKey = `${year}|${pick}`, cq0 = pick >= 0 ? pick : commPeriod0(year, today);
  const [cqAt, setCqAt] = useState(cqKey);
  const [cq, setCq] = useState<CommPeriod>(cq0);
  if (cqAt !== cqKey) {
    setCqAt(cqKey);
    setCq(cq0);
  }
  // a range in ช่วงเวลา, or การรับเงิน: the money card is the money of it by its own dates, as the quarter strip counts it,
  // in place of the jobs' whole Actual
  const paid = cash && cashCardOf(cash.lines, F.pay || '', moneyR, !!date, pick);

  // ---- the filter row: the tracker's own fields (no ผลการขาย: the page reports results), การรับเงิน among the added ones
  const up = (p: Partial<SalesFilter>) => {
    const { year: _y, ...rest } = normSalesFilter({ ...F, ...p });
    // การรับเงิน reads a range on the money's own dates: the date filter says so (รับเงิน / ครบกำหนด)
    if (rest.pay && rest.date) rest.date = { ...rest.date, basis: payBasis(rest.pay) };
    setF(rest);
  };
  /** how many jobs the page would count with `p` in place of what the filters have (as it counts them: jobsOf) */
  const count = (p: Partial<SalesFilter>) => jobsOf(S, filterDeals(S, mainOnly({ ...F, ...p }), today)).length;
  const payCount = (p: PayF) => count({ pay: p || undefined });
  const me = e.me();
  const fields = useMemo(
    () => trackerFields(S, F, { yearDeals, job: '', me, today, dash: true, main: true, units: comm && uAll.length ? uAll.map((u) => ({ id: u.id, n: u.n, off: u.off })) : undefined }),
    [ver, key, me, today, comm], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const undated = cash && { amt: cash.Y.undated.reduce((a, l) => a + l.amt, 0), deals: new Set(cash.Y.undated.map((l) => l.deal.id)).size, noDay: cash.Y.gotNoDay.reduce((a, l) => a + l.amt, 0) };
  const allFields = cash && undated ? [...fields, { ...payField(cash.lines, moneyR, date ? rangeTh(moneyR) : `ทั้งปี ${year}`, undated, payCount), sep: true }] : fields;
  // the year is the Sales Tracker's own, so both pages show the same one
  const all = Object.values(S.deals), perYear = new Map<string, number>();
  jobsOf(S, all).forEach((d) => perYear.set(d.year, (perYear.get(d.year) || 0) + 1));
  const filters = (
    <FilterBar
      fields={allFields}
      value={{ resp: F.resp, pay: F.pay ? { v: [F.pay] } : undefined, source: F.source, service: F.service, referral: F.referral, section: F.section, unit: F.unit } as Record<string, FVal | undefined>}
      onChange={(k, v) => up(k === 'pay' ? { pay: (v?.v[0] || '') as PayF } : { [k]: v || undefined })}
      lead={
        <>
          <Select
            variant="tool" prefix="ปี" value={year} shown={year} label="ปี (พ.ศ.)" ariaLabel={`ปี ${year} (พ.ศ.)`} width={240} search={false}
            options={yearOptions(all, year).map((y) => ({ v: y, label: `ปี ${y}`, sub: y === beYear() ? 'ปีนี้' : undefined, n: perYear.get(y) ? `${fmtN(perYear.get(y)!)} ราย` : 'ยังไม่มีงาน' }))}
            onChange={(y) => set({ slYear: y, slCollapsed: {} })}
          />
          <DateFilter
            value={F.date} onChange={(d) => up({ date: d })} year={year} today={today} unit="งาน"
            count={(draft) => count({ date: draft })}
            // with การรับเงิน the months count jobs by their money's own dates, as the filter and its footer do
            monthCounts={(basis, y) => (F.pay && cash ? payMonthCounts(cash.lines, F.pay, y) : monthCounts(S, F, basis, y, '', today))}
            lock={F.pay ? { basis: payBasis(F.pay), hint: F.pay === 'got' ? 'นับงวดที่รับเงินแล้วตามวันที่รับ' : 'นับงวดที่ยังไม่ได้รับตามวันครบกำหนด' } : undefined}
            // on the money's own dates the footer adds the money of the draft range
            money={cash ? (draft) => {
              const p = draft.basis === 'paid' ? 'got' : draft.basis === 'due' ? (F.pay === 'late' ? 'late' : 'owed') : null;
              return p && `${p === 'got' ? 'รับในช่วงนี้' : p === 'late' ? 'เลยกำหนดในช่วงนี้' : 'แผนรับเงินในช่วงนี้'} ${fmtMoney(payIn(cash.lines, p, resolveDate(draft, year, today)).amt) || '0'} บาท`;
            } : undefined}
          />
        </>
      }
      anySet={o.filtered} onClearAll={() => setF({})}
      count={o.filtered ? { shown: o.sales.jobs, total: jobsOf(S, yearDeals).length } : null}
      liveCount={(k, d) => (k === 'pay' ? payCount((d?.v[0] || '') as PayF) : count({ [k]: d || undefined }))}
      unit="งาน"
    />
  );

  // ---- the next appointments: with a filter those of its companies (and, for a person, the companies they own)
  const gids = new Set(list.filter((d) => d.gid != null && jointRole(S, d) !== 'header').map((d) => e.canonical(d.gid as number)));
  const onlyResp = !!F.resp && !F.resp.not && !F.date && !F.source && !F.service && !F.referral && !F.section && !F.unit && !F.pay;
  const inCo = (gid: number) => gids.has(e.canonical(gid)) || (onlyResp && F.resp!.v.includes(e.crm.owners[e.canonical(gid)]));
  const next: BizNext[] = e.crm.tasks
    .filter((t: Task) => !t.done && t.date >= today && (!o.filtered || inCo(t.gid)))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'))
    .slice(0, NEXT_MAX)
    .map((t) => ({ id: t.id, gid: t.gid, name: e.company(t.gid)?.name || t.title, kind: (TT.find((x) => x[0] === t.type) || TT[0])[1], day: t.date, time: t.time || '' }));

  // the contacts by week are of now: the page of another year, or of a period today is not in, goes without them
  const ids = new Set(list.map((d) => d.id));
  const contacts = today < moneyR.from || today > moneyR.to ? null
    : contactWeeks(e, today, WEEKS, o.filtered ? (deal, gid) => (deal ? ids.has(deal) : gid != null && inCo(gid)) : undefined);

  const w = date && dateWords(date.f, date.r);
  const when = w ? `${w.field} ${w.value}` : `ทั้งปี ${year}`;

  // Cashflow is a page of การเงินรวม where that opens (Sales.tsx cashMoved), else a tab of the Sales Tracker
  const cashOk = e.can('view.cash');
  const goCash = (p: Parameters<typeof set>[0]) => (pageOk(e, 'money') ? go('money', { mnTab: 'cash', slView: 'table', ...p }) : go('sales', { slView: 'cash', ...p }));

  return (
    <>
      <BizPage
        o={o} today={today} covers={o.filtered ? `งานใน Sales Tracker ตามตัวกรอง ${when}` : `ทุกบริการ ${when}`}
        canMoney={money} hidden={[!canCs && 'งานที่ปรึกษา', !canEv && 'คอร์สอบรม'].filter((x): x is string => !!x)}
        worked={worked} next={next} proved={cash && cash.proved} paid={paid} pageSwitch={pageSwitch} filters={filters} contacts={contacts}
        owed={cash && undated && { amt: cash.Y.totals.late + cash.Y.totals.wait + undated.amt, late: cash.Y.totals.late }}
        face={(id) => {
          const d = S.deals[id], c = d?.gid != null ? e.company(d.gid) : undefined;
          return { web: c?.web, set: c?.set, ckey: d && dealKey(e, d) };
        }}
        money={cash && (
          <QuarterStrip
            Y={cash.Y} year={year} now={now} pick={pick} canPlan={e.can('edit.pay')}
            onCashTab={cashOk ? () => goCash({ slCashShow: '', slCashPick: null }) : undefined}
            onPlan={(id) => (id ? set({ deal: id, dpPlan: 'edit' }) : goCash({ slCashShow: 'undated', slCashPick: null, slChkSide: 'in', slChkF: 'all' }))}
          >
            {comm && <CommFold ctx={uctx} lines={cash.lines} year={year} cq={cq} onCq={setCq} onSetup={e.can('set.units') ? () => setUnitsDlg(true) : undefined} />}
            {seesExp(e) && (
              <ExpNetFold
                S={S} lines={cash.lines} Y={cash.Y} F={{ ...F, date: null, pay: undefined }} year={year} today={today} now={now} pick={pick} ctx={uctx} units={comm}
                onCashTab={cashOk ? () => goCash({ slCashShow: '', slCashPick: null, slChkSide: 'out', slChkM: 'y', slXchkF: 'all' }) : undefined}
              />
            )}
          </QuarterStrip>
        )}
        onOpen={(a) => {
          if (a.kind === 'deal') set({ deal: a.id });
          else if (a.kind === 'project') go('consult', { csPage: 'list', csProj: a.id });
          else go('event', { evPage: 'batches', evBatch: a.id, evTab: 'ov' });
        }}
        onCompany={(gid) => open(gid)}
        onGoLine={(k) => (k === 'consult' ? go('consult', { csPage: 'dash' }) : k === 'train' ? go('event', { evPage: 'dash' }) : go('sales', { slView: 'table' }))}
        onPlan={() => go('plan')}
        onFollow={(overdue) => go('sales', { slView: 'table', slF: { ...tableFilter(F), ...(overdue && { quick: 'overdue' }) } })}
      />
      {unitsDlg && comm && e.can('set.units') && <UnitsDialog onClose={() => setUnitsDlg(false)} />}
    </>
  );
}
