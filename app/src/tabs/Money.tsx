import { useMemo, useState } from 'react';
import { useApp, useEngineVersion } from '../state';
import { Icon } from '../components/icons';
import { Segmented, Status, type StatusKind } from '../components/ui';
import { Select } from '../components/Select';
import { addDays, dmTh, fmtN, isoTh, todayISO } from '../lib/format';
import { beYear } from '../lib/sales';
import { CashView } from './SalesCash';
import { cashYearOpts, KINDS, KIND_HOLDS, moneyYear, moneyYears, owedOf, type JobKind, type KindSum } from '../lib/money';

/**
 * การเงินรวม (owner, Dec 2569: "ยอดเงินหรืออะไรอ่ะครับเอามารวมกัน แต่ตอนทำงานให้ทำแยกกัน", layout 1 of two, "แบบ 1 ครับ"): every
 * job's money in one page above the systems, counted once (lib/money.ts): the totals first, each split by the kind of
 * job; money in by quarter; then what to chase. For the accounts that see amounts (ดูยอดเงิน); the jobs' expenses for
 * those who see them too (ดูค่าใช้จ่าย). Where the systems are on (lib/uat.ts SYSTEMS_ON).
 */

const m = (n: number) => fmtN(Math.round(n));
const compact = (n: number) => (n >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(Math.round(n)));
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '0%');
const Q_TH = ['ม.ค.–มี.ค.', 'เม.ย.–มิ.ย.', 'ก.ค.–ก.ย.', 'ต.ค.–ธ.ค.'];
const STATUS: Record<'late' | 'due' | 'wait' | 'paid', [StatusKind, string]> = { late: ['bad', 'เลยกำหนด'], due: ['warn', 'ใกล้ครบกำหนด'], wait: ['neutral', 'รอรับ'], paid: ['ok', 'รับแล้ว'] };

/** How one total is shared among the kinds of job: a thin bar, each kind's part in its colour (its numbers in the legend
 *  and the table beside). */
function Split({ v, of }: { v: (k: JobKind) => number; of: number }) {
  if (!of) return <span className="mn-split empty" aria-hidden="true" />;
  return (
    <span className="mn-split" aria-hidden="true">
      {KINDS.map((k) => {
        const x = v(k.k);
        return x > 0 ? <i key={k.k} style={{ width: `${(x / of) * 100}%`, background: k.color }} /> : null;
      })}
    </span>
  );
}

export function Money() {
  const { engine: e, ui, set, go } = useApp();
  const ver = useEngineVersion();
  const today = todayISO();
  const now = beYear();
  const years = moneyYears(e.sales, now).slice(0, 4);
  const [be, setBe] = useState(now);
  const seeExp = e.can('view.exp');
  const Y = useMemo(() => moneyYear(e.sales, e.can('cs.view') ? e.projects() : [], be, today, seeExp), [ver, be, today, seeExp]); // eslint-disable-line react-hooks/exhaustive-deps
  const T = Y.total, K = Y.kinds;
  const owed = owedOf(T);
  const in30 = Y.follow.filter((x) => x.status !== 'late' && x.due && x.due >= today && x.due <= addDays(today, 30));
  const [table, setTable] = useState(false);
  const [allF, setAllF] = useState(false);
  // แยกตามประเภทงาน: the kinds opened to their services, and the ? beside the title
  const [openK, setOpenK] = useState<Partial<Record<JobKind, boolean>>>({});
  const [help, setHelp] = useState(false);
  const qMax = Math.max(1, ...KINDS.flatMap((k) => K[k.k].quarters.map((q) => q.got + q.owed)));
  const tick = niceStep(qMax);
  const ticks = Array.from({ length: Math.floor(qMax / tick) + 1 }, (_, i) => i * tick);
  const top = ticks[ticks.length - 1] < qMax ? ticks[ticks.length - 1] + tick : ticks[ticks.length - 1] || 1;
  if (ticks[ticks.length - 1] < top) ticks.push(top);
  // Cashflow is a tab of this page (owner, Dec 2569: "ย้าย Cashflow ไปไว้การเงิน จะได้อยู่ที่เดียวกัน"), for an account
  // that may see it (ดู Cashflow)
  const cashOk = e.can('view.cash');
  const tab = cashOk ? ui.mnTab : 'sum';
  // Cashflow's year is the Sales Tracker's (ui.slYear: the links to Cashflow set it), the summary's this page's own
  const year = tab === 'cash' ? ui.slYear : be;
  const setYear = (y: string) => (tab === 'cash' ? set({ slYear: y }) : setBe(y));
  // …and it offers the years money is due in too (an installment of 2570 before 2570 has a job), in a list behind one button
  const cashYears = useMemo(() => (tab === 'cash' ? cashYearOpts(e.sales, now, today, { shown: ui.slYear, exp: seeExp, filter: ui.slCashF }) : []), [ver, tab, now, today, ui.slYear, seeExp, ui.slCashF]); // eslint-disable-line react-hooks/exhaustive-deps
  const openSys = (k: JobKind) => (k === 'cs' ? go('consult', { csPage: 'bill', csProj: null }) : cashOk ? set({ mnTab: 'cash' }) : go('sales'));
  const openDeal = e.can('view.sales');
  const follow = allF ? Y.follow : Y.follow.slice(0, 8);

  return (
    <div className={'mn' + (tab === 'cash' ? ' cfp' : '')}>
      <div className="cs-h">
        <div>
          <h1 id="page-title">{tab === 'cash' ? `Cashflow ปี ${year}` : `การเงินรวม ปี ${be}`}</h1>
          <p>
            {tab === 'cash'
              ? 'เงินเข้าตามปี: รับแล้วนับตามวันที่รับ ที่ยังไม่รับนับตามวันครบกำหนด นับแต่ละงวดในปีที่รับเงินหรือครบกำหนด ไม่ว่างานเป็นของปีไหน'
              : 'เงินของทุกงานในที่เดียว นับงานละครั้ง: งานที่ปรึกษาที่มาจาก Sales Tracker ใช้งวดเงินชุดเดียวกัน | เงินเข้าและค้างรับนับตามวันที่ในปี | หน่วยเป็นบาท'}
          </p>
        </div>
        <div className="mn-h-r">
          {tab === 'cash'
            ? cashYears.length > 1 && <Select variant="head" value={year} shown={`ปี ${year}`} label="ปี (พ.ศ.)" ariaLabel={`ปี ${year} (พ.ศ.)`} width={240} search={false} options={cashYears} onChange={setYear} />
            : years.length > 1 && <Segmented label="ปี" value={year} onChange={setYear} options={years.map((y) => ({ v: y, label: `ปี ${y}` }))} />}
          {tab === 'cash' && (
            <button type="button" className="btn" onClick={() => set({ slCashCsv: true })}>
              ส่งออก CSV
            </button>
          )}
        </div>
      </div>
      {cashOk && (
        <div role="tablist" aria-label="การเงิน" className="utabs mn-tabs">
          <button role="tab" aria-selected={tab === 'sum'} onClick={() => set({ mnTab: 'sum' })}>
            <span>ภาพรวม</span>
          </button>
          <button role="tab" aria-selected={tab === 'cash'} onClick={() => set({ mnTab: 'cash' })} title="เงินเข้าตามปี: รับแล้วนับตามวันที่รับ ที่ยังไม่รับนับตามวันครบกำหนด">
            <span>Cashflow</span>
          </button>
        </div>
      )}
      {tab === 'cash' ? (
        <CashView S={e.sales} today={today} year={year} />
      ) : (
        <>

      <section className="cs-kpis five mn-kpis" aria-label="ยอดรวม">
        <div className="cs-kpi hero mn-dark">
          <span>มูลค่างานที่ได้</span><b>{m(T.value)}</b><small>{fmtN(T.jobs)} งานที่ได้ในปี {be}</small>
          <Split v={(k) => K[k].value} of={T.value} />
        </div>
        <div className="cs-kpi">
          <span>รับเงินแล้ว</span><b>{m(T.got)}</b><small>{pct(T.got, T.got + owed)} ของเงินในปีนี้</small>
          <Split v={(k) => K[k].got} of={T.got} />
        </div>
        <div className={'cs-kpi' + (T.late ? ' late' : '')}>
          <span>ค้างรับ</span><b>{m(owed)}</b><small>{T.late ? `เลยกำหนด ${m(T.late)}` : 'ยังไม่มีที่เลยกำหนด'}</small>
          <Split v={(k) => owedOf(K[k])} of={owed} />
        </div>
        <div className="cs-kpi">
          <span>ถึงกำหนดใน 30 วัน</span><b>{m(in30.reduce((a, x) => a + x.amt, 0))}</b><small>{fmtN(in30.length)} งวด</small>
        </div>
        {seeExp ? (
          <div className="cs-kpi">
            <span>คงเหลือหลังหักค่าใช้จ่าย</span><b>{m(T.got - T.exp)}</b><small>ค่าใช้จ่ายที่จ่ายแล้ว {m(T.exp)}</small>
          </div>
        ) : (
          <div className="cs-kpi">
            <span>ยังไม่กำหนดวันรับ</span><b>{m(T.undated)}</b><small>ค้างรับที่ยังไม่มีวันครบกำหนด</small>
          </div>
        )}
      </section>

      <div className="mn-key">
        {KINDS.map((k) => <span key={k.k}><i style={{ background: k.color }} />{k.name}</span>)}
      </div>

      <div className="cs-grid mn-grid">
        <section className="card cs-card" aria-labelledby="mn-q-t">
          <div className="cs-sec">
            <div>
              <h2 id="mn-q-t">เงินเข้ารายไตรมาส</h2>
              <p className="cs-note">สีเข้มคือรับแล้ว สีอ่อนคือค้างรับตามวันครบกำหนดของงวด | ชี้ที่แท่งเพื่อดูตัวเลข</p>
            </div>
            <button type="button" className="lnk" onClick={() => setTable(!table)} aria-pressed={table}>{table ? 'ดูเป็นกราฟ' : 'ดูเป็นตาราง'}</button>
          </div>
          {table ? (
            <div className="mn-tbl" role="table" aria-label="เงินเข้ารายไตรมาส">
              <div className="mn-tr mn-th" role="row"><span role="columnheader">ประเภทงาน</span>{Q_TH.map((q, i) => <span role="columnheader" key={q}>ไตรมาส {i + 1}</span>)}<span role="columnheader">ทั้งปี</span></div>
              {[...KINDS.map((k) => ({ k: k.k as JobKind | 'all', name: k.name, s: K[k.k] })), { k: 'all' as const, name: 'รวมทุกงาน', s: T }].map((r) => (
                <div className={'mn-tr' + (r.k === 'all' ? ' tot' : '')} role="row" key={r.k}>
                  <span role="rowheader">{r.name}</span>
                  {r.s.quarters.map((q, i) => <span role="cell" key={i}><b>{m(q.got)}</b>{q.owed > 0 && <small>ค้าง {m(q.owed)}</small>}</span>)}
                  <span role="cell"><b>{m(r.s.got)}</b>{r.s.late + r.s.wait > 0 && <small>ค้าง {m(r.s.late + r.s.wait)}</small>}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mn-chart">
              <div className="mn-axis" aria-hidden="true">
                {ticks.map((t) => <span key={t} style={{ bottom: `${(t / top) * 100}%` }}>{compact(t)}</span>)}
              </div>
              <div className="mn-plot">
                {ticks.map((t) => <i key={t} className="mn-grid-l" style={{ bottom: `${(t / top) * 100}%` }} aria-hidden="true" />)}
                {[0, 1, 2, 3].map((qi) => {
                  const tot = KINDS.reduce((a, k) => a + K[k.k].quarters[qi].got + K[k.k].quarters[qi].owed, 0);
                  const mx = Math.max(...KINDS.map((k) => K[k.k].quarters[qi].got + K[k.k].quarters[qi].owed));
                  return (
                    <div className="mn-q" key={qi}>
                      <div className="mn-cols">
                        {tot > 0 && <span className="mn-tot" style={{ bottom: `calc(${(mx / top) * 100}% + 6px)` }}>{compact(tot)}</span>}
                        {KINDS.map((k) => {
                          const q = K[k.k].quarters[qi];
                          const words = `${k.name} ไตรมาส ${qi + 1}: รับแล้ว ${m(q.got)} บาท${q.owed ? ` | ค้างรับ ${m(q.owed)} บาท` : ''}`;
                          return (
                            <span className="mn-col" key={k.k} tabIndex={0} role="img" aria-label={words}>
                              {q.owed > 0 && <i className="owed" style={{ height: `${(q.owed / top) * 100}%`, background: k.color }} />}
                              {q.got > 0 && <i className="got" style={{ height: `${(q.got / top) * 100}%`, background: k.color }} />}
                              <span className="mn-tip" role="presentation"><b>{k.name} | ไตรมาส {qi + 1}</b>รับแล้ว {m(q.got)}{q.owed > 0 && <><br />ค้างรับ {m(q.owed)}</>}</span>
                            </span>
                          );
                        })}
                      </div>
                      <small>ไตรมาส {qi + 1}<br />{Q_TH[qi]}</small>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <aside className="cs-side">
          <section className="card cs-card" aria-labelledby="mn-k-t">
            <div className="mn-k-h">
              <h2 id="mn-k-t">แยกตามประเภทงาน</h2>
              <span className="mn-help" onMouseLeave={() => setHelp(false)}>
                <button type="button" className="mn-help-b" aria-label="แต่ละประเภทรวมอะไรบ้าง" aria-expanded={help} aria-controls="mn-help-t" onClick={() => setHelp(!help)}>?</button>
                <span id="mn-help-t" role="tooltip" className={'mn-help-t' + (help ? ' on' : '')}>
                  {KINDS.map((k) => <span key={k.k}><b>{k.name}</b>{KIND_HOLDS[k.k]}</span>)}
                </span>
              </span>
            </div>
            {KINDS.map((k) => {
              const s: KindSum = K[k.k];
              const on = !!openK[k.k];
              return (
                <div className="mn-kw" key={k.k}>
                  <div className="mn-kind">
                    <button type="button" className="mn-k-tg" aria-expanded={on} aria-controls={`mn-ks-${k.k}`} onClick={() => setOpenK({ ...openK, [k.k]: !on })}>
                      <span className="mn-chev" aria-hidden="true"><Icon name="down" /></span>
                      <i style={{ background: k.color }} aria-hidden="true" />
                      <span className="csx-tt">
                        <b>{k.name}</b>
                        <small>{fmtN(s.jobs)} งาน | รับแล้ว {m(s.got)}{owedOf(s) ? ` | ค้างรับ ${m(owedOf(s))}` : ''}</small>
                      </span>
                    </button>
                    <b className="csx-num">{m(s.value)}</b>
                    <button type="button" className="lnk" onClick={() => openSys(k.k)} aria-label={`เปิด ${k.name}`}>เปิด</button>
                  </div>
                  {on && (
                    <div className="mn-ks" id={`mn-ks-${k.k}`} role="list" aria-label={`บริการใน${k.name}`}>
                      {s.svc.length ? s.svc.map((r) => (
                        <div className="mn-ks-r" role="listitem" key={r.name}>
                          <span className="csx-tt"><span className="mn-ks-n">{r.name}</span><small>{fmtN(r.jobs)} งาน{r.got ? ` | รับแล้ว ${m(r.got)}` : ''}</small></span>
                          <span className="csx-num">{m(r.value)}</span>
                        </div>
                      )) : <p className="cs-note">ยังไม่มีงานในปี {be}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        </aside>
      </div>

      <section className="card cs-card" aria-labelledby="mn-f-t">
        <div className="cs-sec">
          <h2 id="mn-f-t">เงินที่ต้องตาม</h2>
          <span className="cs-note">ค้างรับจากทุกงาน เลยกำหนดนานที่สุดก่อน{openDeal ? ' | กดเพื่อเปิดงานและบันทึกรับเงิน' : ''}</span>
        </div>
        {follow.length ? follow.map((x) => {
          const [kind, word] = STATUS[x.status];
          const k = KINDS.find((y) => y.k === x.kind)!;
          const body = (
            <>
              <span className="mn-due">{x.due ? dmTh(x.due) : 'ไม่มีวัน'}<small>{x.due ? String(+x.due.slice(0, 4) + 543) : ''}</small></span>
              <i className="mn-bar" style={{ background: k.color }} aria-hidden="true" />
              <span className="csx-tt"><b>{x.deal.client}</b><small>{k.name} | {x.code || 'ค้างรับ'} | งานปี {x.deal.year}</small></span>
              <b className="csx-num">{m(x.amt)}</b>
              <span className="mn-st"><Status kind={kind} chip>{x.status === 'late' ? `เลยกำหนด ${fmtN(x.lateDays)} วัน` : word}</Status></span>
            </>
          );
          return openDeal ? (
            <button type="button" className="mn-f" key={x.id} onClick={() => set({ deal: x.deal.id, dpPlan: '' })}>{body}</button>
          ) : (
            <div className="mn-f" key={x.id}>{body}</div>
          );
        }) : <p className="cs-empty">ไม่มีเงินค้างรับ</p>}
        {Y.follow.length > 8 && <button type="button" className="lnk csx-more" onClick={() => setAllF(!allF)}>{allF ? 'แสดงน้อยลง' : `แสดงทั้งหมด ${fmtN(Y.follow.length)} รายการ`}</button>}
      </section>
        </>
      )}
      <p className="mn-foot"><Icon name="info" /> ตัวเลขทั้งหมดมาจาก Sales Tracker ณ {isoTh(today)}: แก้ยอดหรือบันทึกรับเงินที่งานนั้น แล้วหน้านี้ตามทันที</p>
    </div>
  );
}

/** A clean step for the axis (1, 2 or 5 × a power of ten), about four steps to the top. */
function niceStep(max: number) {
  const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 5, 10].map((x) => x * p).find((x) => x >= raw) || p * 10;
}
