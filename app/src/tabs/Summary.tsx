import { useMemo, useState } from 'react';
import { useApp, useEngineVersion, type Tab } from '../state';
import { execSummary, type ExecChange, type ExecFollowUp, type ExecPeriodKind, type ExecStage, type ExecSummary, type ExecWeek } from '../lib/execSummary';
import { TH_M, dmTh, dow, fmtN, isoTh, money, todayISO } from '../lib/format';
import { rangeTh } from '../lib/dateRange';
import { Kpi, PageHead, SectionHead, Segmented, Status, type StatusKind } from '../components/ui';
import { bizOverview } from '../lib/bizOverview';
import { evData } from '../lib/evStore';
import { BizPage } from './BizOverview';
import type { ReactNode } from 'react';

/** The two pages of สรุปผู้บริหาร: ภาพรวมธุรกิจ (every service, lib/bizOverview.ts) first, then the contacts and sales. */
export type SummaryView = 'biz' | 'sales';
const VIEWS: { v: SummaryView; label: string }[] = [
  { v: 'biz', label: 'ภาพรวมธุรกิจ' },
  { v: 'sales', label: 'การติดต่อและการขาย' },
];
export const DEFAULT_VIEW: SummaryView = 'biz';

/** The period buttons, in order, and the word each one compares with. */
const PERIODS: { v: ExecPeriodKind; label: string; before: string }[] = [
  { v: 'week', label: 'สัปดาห์นี้', before: 'สัปดาห์ก่อน' },
  { v: 'month', label: 'เดือนนี้', before: 'เดือนก่อน' },
  { v: 'quarter', label: 'ไตรมาส', before: 'ไตรมาสก่อน' },
];
/** The period the page opens on (kept on the page only: a new visit starts here again). */
export const DEFAULT_PERIOD: ExecPeriodKind = 'month';

/** A count against the period before it, in words (no arrows): "สูงกว่าช่วงก่อน 21% (จาก 121 ครั้ง)". */
export function changeWords(c: ExecChange, unit: string): string {
  if (c.delta === 0) return `เท่ากับช่วงก่อน (${fmtN(c.prev)} ${unit})`;
  if (c.pct == null) return 'ช่วงก่อนไม่มีรายการ';
  return `${c.delta > 0 ? 'สูงกว่า' : 'ต่ำกว่า'}ช่วงก่อน ${Math.round(Math.abs(c.pct) * 100)}% (จาก ${fmtN(c.prev)} ${unit})`;
}

/** A share in words, a whole per cent: a few of many never read "0%", nor nearly all of them "100%". */
export function shareTh(x: number): string {
  const pc = Number((x * 100).toFixed(6)); // 29 of 200 is 14.5, not the 14.499999999999998 the product gives
  if (x > 0 && pc < 0.5) return 'ไม่ถึง 1%';
  return x < 1 && pc >= 99.5 ? 'เกิน 99%' : `${Math.round(pc)}%`;
}

/** A bar's width in per cent of the largest figure (0 when nothing is counted). */
const share = (n: number, max: number) => (max > 0 ? `${(n / max) * 100}%` : '0%');
/** One bucket of the period as a short range: "1–3 ต.ค." (a bucket that is not in the period has no range). */
const WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
/** A bar's label: จ 17 (a day), 17–23 พ.ย. (a week; the month on both ends when it crosses one), พ.ย. (a month). */
const bucketTh = (w: ExecWeek) => {
  if (w.unit === 'day') return `${WD[dow(w.from)]} ${+w.from.slice(8)}`;
  if (w.unit === 'month') return TH_M[+w.from.slice(5, 7) - 1];
  if (w.from === w.to) return dmTh(w.from);
  return w.from.slice(0, 7) === w.to.slice(0, 7) ? `${+w.from.slice(8)}–${dmTh(w.to)}` : `${dmTh(w.from)}–${dmTh(w.to)}`;
};
/** The chart's caption, by what one bar is. */
const BUCKET_CAP: Record<ExecPeriodKind, string> = {
  week: 'จำนวนการติดต่อรายวัน จันทร์ถึงอาทิตย์',
  month: 'จำนวนการติดต่อรายสัปดาห์ นับจันทร์ถึงอาทิตย์',
  quarter: 'จำนวนการติดต่อรายเดือน',
};
const STATUS: Record<string, StatusKind> = { bad: 'bad', warn: 'warn', '': 'neutral' };
/** The period's name as the bucket caption reads it: "รายช่วงของเดือน". */

/**
 * The page's data and its period buttons: the period is kept on the page (useState) and every figure is read from
 * lib/execSummary.ts for it. It writes nothing and calls nothing over the network.
 */
export function Summary() {
  const { engine: e, ui, go, open, set } = useApp();
  const v = useEngineVersion();
  const [view, setView] = useState<SummaryView>(DEFAULT_VIEW);
  const [kind, setKind] = useState<ExecPeriodKind>(DEFAULT_PERIOD);
  const today = todayISO();
  const canCs = e.can('cs.view'), canEv = e.can('ev.view');
  const s = useMemo(() => (view === 'sales' ? execSummary(e, kind, today, { year: ui.slYear }) : null), [e, view, kind, today, ui.slYear, v]);
  const o = useMemo(
    () => (view === 'biz'
      ? bizOverview({
        sales: e.sales,
        projects: canCs ? e.projects().map((r) => ({ p: e.projectOf(r), deal: r.deal })) : [],
        runs: canEv ? evData(e.ev, today).runs : [],
      }, today, ui.slYear)
      : null),
    [e, view, today, ui.slYear, canCs, canEv, v],
  );
  const pageSwitch = <Segmented value={view} label="หน้าสรุป" options={VIEWS} onChange={setView} />;
  if (o) {
    return (
      <BizPage
        o={o} today={today} canMoney={e.can('view.money')} pageSwitch={pageSwitch}
        hidden={[!canCs && 'งานที่ปรึกษา', !canEv && 'คอร์สอบรม'].filter((x): x is string => !!x)}
        onOpen={(a) => {
          if (a.kind === 'deal') set({ deal: a.id });
          else if (a.kind === 'project') go('consult', { csPage: 'list', csProj: a.id });
          else go('event', { evPage: 'batches', evBatch: a.id, evTab: 'ov' });
        }}
        onGoLine={(k) => (k === 'consult' ? go('consult', { csPage: 'dash' }) : k === 'train' ? go('event', { evPage: 'dash' }) : go('track'))}
      />
    );
  }
  return (
    <SummaryPage
      s={s!} kind={kind} year={ui.slYear} today={today} canMoney={e.can('view.money')} pageSwitch={pageSwitch}
      onKind={setKind}
      onOpen={(id) => open(id)}
      onOpenDeal={(id) => set({ deal: id })}
      onGo={(t: Tab) => go(t)}
    />
  );
}

export interface SummaryPageProps {
  s: ExecSummary;
  kind: ExecPeriodKind;
  /** The Sales Tracker year (B.E.) the jobs and the funnel are read in. */
  year: string;
  today: string;
  /** Money (Forecast, Actual) shows only to an account that may see it. */
  canMoney: boolean;
  onKind: (k: ExecPeriodKind) => void;
  onOpen: (companyId: number) => void;
  onOpenDeal: (dealId: string) => void;
  onGo: (t: Tab) => void;
  /** The switch between the two pages: in the head, the period buttons then under it. */
  pageSwitch?: ReactNode;
}

/** The one-page summary as markup: no state, no engine. */
export function SummaryPage({ s, kind, year, today, canMoney, onKind, onOpen, onOpenDeal, onGo, pageSwitch }: SummaryPageProps) {
  const P = s.period;
  const before = PERIODS.find((p) => p.v === kind)?.before ?? '';
  const { won } = s.kpis;
  const wkMax = Math.max(0, ...s.weeks.map((w) => w.count));
  const stMax = Math.max(0, ...s.funnel.map((f: ExecStage) => f.count));
  const late = s.kpis.followOverdue, due = s.kpis.followDue;
  const periods = <Segmented value={kind} label="ช่วงเวลา" options={PERIODS.map((p) => ({ v: p.v, label: p.label }))} onChange={onKind} />;

  return (
    <>
      <PageHead
        title="สรุปผู้บริหาร"
        sub={`${rangeTh({ from: P.from, to: P.to })} · เทียบกับช่วงเดียวกันของ${before}`}
        right={pageSwitch ?? periods}
      />
      {pageSwitch && <div className="ex-period">{periods}</div>}

      <section className="kpis k5" aria-label="ตัวเลขหลัก">
        <Kpi label="ติดต่อทั้งหมด" value={fmtN(s.kpis.contacts.value)} unit="ครั้ง" foot={changeWords(s.kpis.contacts, 'ครั้ง')} />
        <Kpi label="บริษัทที่ติดต่อ" value={fmtN(s.kpis.companies.value)} unit="บริษัท" foot={changeWords(s.kpis.companies, 'บริษัท')} />
        <Kpi label="ส่งเสนอบริการ" value={fmtN(s.kpis.offers.sent)} unit="บริษัท" foot={`รอติดต่อกลับอยู่ ${fmtN(s.kpis.offers.waiting)} บริษัท`} />
        <Kpi
          label="งานที่ปิดได้"
          value={fmtN(won.jobs)}
          unit="งาน"
          foot={canMoney ? `มูลค่า Forecast ${money(won.fc)}` : `ทำงานให้ ${fmtN(won.worked)} บริษัท`}
        />
        <Kpi
          label="ต้องติดตามต่อ"
          value={fmtN(late + due)}
          unit="รายการ"
          foot={<><span className={late ? 'bad' : undefined}>เกินกำหนด {fmtN(late)}</span> · วันนี้ {fmtN(due)}</>}
        />
      </section>

      <div className="ex-cols">
        <section className="card ex-card" aria-labelledby="ex-ch-h">
          <SectionHead as="h3" id="ex-ch-h" title="ติดต่อด้วยช่องทางไหน" sub={`ทั้งหมด ${fmtN(s.total)} ครั้ง`} />
          {s.total === 0 ? (
            <p className="empty">ยังไม่มีการติดต่อในช่วงนี้</p>
          ) : (
            <table className="ex-chan">
              <thead>
                <tr><th scope="col">ช่องทาง</th><td aria-hidden="true" /><th scope="col" className="ex-n">ครั้ง</th><th scope="col" className="ex-pc">สัดส่วน</th></tr>
              </thead>
              <tbody>
                {s.channels.map((c) => (
                  <tr className={c.count ? undefined : 'zero'} key={c.key}>
                    <th scope="row">{c.label}</th>
                    <td aria-hidden="true"><span className="ex-bar"><i style={{ width: `${c.share * 100}%` }} /></span></td>
                    <td className="ex-n">{fmtN(c.count)}</td>
                    <td className="ex-pc">{shareTh(c.share)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="ex-weeks">
            <p className="t-meta ex-cap">{BUCKET_CAP[kind]}</p>
            <div className="ex-wk" style={{ gridTemplateColumns: `repeat(${s.weeks.length}, minmax(0, 1fr))` }}>
              {s.weeks.map((w, i) => (
                <div className={'ex-wk-c' + (w.future ? ' future' : '')} key={i}>
                  <span className="num">{w.future ? '' : fmtN(w.count)}</span>
                  <span className="ex-wk-b" aria-hidden="true"><i style={{ height: share(w.count, wkMax) }} /></span>
                  <span className="t-meta">{bucketTh(w)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="card ex-card" aria-labelledby="ex-fn-h">
          <SectionHead as="h3" id="ex-fn-h" title="งานเดินหน้าไปถึงไหน" sub={`ทั้งปี ${year} · ไม่ตามช่วงเวลา`} />
          <div className="ex-stages">
            {s.funnel.map((f) => (
              <div className="ex-stage" key={f.key}>
                <span>{f.label}</span>
                <b className="num">{fmtN(f.count)}</b>
                <span className="ex-bar" aria-hidden="true"><i style={{ width: share(f.count, stMax) }} /></span>
              </div>
            ))}
          </div>
          <div className="ex-won">
            <span className="t-sec">ได้งานในช่วงที่เลือก {fmtN(won.jobs)} งาน · ทำงานให้ {fmtN(won.worked)} บริษัท</span>
            {canMoney && (
              <span className="ex-money num">
                <span className="t-meta">Forecast</span> <b>{money(won.fc)}</b>
                <span className="t-meta"> · Actual</span> <b>{money(won.ac)}</b>
              </span>
            )}
          </div>
          <p className="t-meta">ปิดงานในช่วงที่เลือกทั้งหมด {fmtN(won.closedJobs)} งาน · ไม่ได้งาน {fmtN(won.lost)} บริษัท</p>
        </section>
      </div>

      <div className="ex-cols">
        <section className="card ex-card" aria-labelledby="ex-rc-h">
          <SectionHead as="h3" id="ex-rc-h" title="สิ่งที่ติดต่อไปแล้ว (ล่าสุด)" />
          {s.recent.length === 0 ? (
            <p className="empty">ยังไม่มีการติดต่อในช่วงนี้</p>
          ) : (
            <table className="ex-tbl">
              <thead>
                <tr><th className="ex-d">วันที่</th><th>บริษัท</th><th className="ex-ch">ช่องทาง</th><th className="ex-rs">ผล</th></tr>
              </thead>
              <tbody>
                {s.recent.map((r, i) => {
                  const openable = r.deal !== '' || r.companyId != null;
                  return (
                    <tr key={i}>
                      <td className="ex-d num">{dmTh(r.day)}</td>
                      <td>
                        {openable ? (
                          <button type="button" className="ex-name co-name dense" onClick={() => (r.deal ? onOpenDeal(r.deal) : onOpen(r.companyId!))}>{r.name}</button>
                        ) : (
                          r.name
                        )}
                      </td>
                      <td className="ex-ch">{r.channel}</td>
                      <td className={'ex-rs' + (r.result ? '' : ' t-muted')}>{r.result || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        <section className="card ex-card" aria-labelledby="ex-fu-h">
          <SectionHead as="h3" id="ex-fu-h" title="ต้องติดตามต่อ" sub="เลยกำหนดก่อน แล้วนัดวันนี้" />
          {s.followUps.length === 0 ? (
            <p className="empty">ไม่มีรายการที่ต้องติดตามต่อ</p>
          ) : (
            <ul className="ex-fu">
              {s.followUps.map((f: ExecFollowUp) => (
                <li key={f.id}>
                  <div className="ex-fu-h">
                    <button type="button" className="ex-name co-name" onClick={() => onOpen(f.id)}>{f.name}</button>
                    <Status kind={STATUS[f.when.kind]} chip>{f.when.text}</Status>
                  </div>
                  {f.line && <span className="t-sec">{f.line}</span>}
                  <span className="t-meta">{f.contact}</span>
                  {f.owner && <span className="t-meta">ผู้รับผิดชอบ {f.owner}</span>}
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="lnk ex-more" onClick={() => onGo('track')}>ดูทั้งหมดในหน้าติดตาม</button>
        </section>
      </div>

      <p className="ex-foot">คำนวณจากบันทึกการติดต่อและงานในระบบ · ข้อมูล ณ สิ้นสุดวันนี้ ({isoTh(today)})</p>
    </>
  );
}
