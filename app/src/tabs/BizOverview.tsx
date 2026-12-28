import type { ReactNode } from 'react';
import { ACTIVE_MAX, allJobs, type BizActive, type BizCount, type BizGroup, type BizLineKey, type BizOverview } from '../lib/bizOverview';
import { NONE } from '../lib/sales';
import { shortName } from '../lib/salesUi';
import type { CashCard } from '../lib/cashUi';
import { dmTh, fmtN, isoTh } from '../lib/format';
import { VVB_URL } from '../components/Systems';
import { Kpi, PageHead, SectionHead } from '../components/ui';

/** Money as the page shows it: a plain figure, "—" for none. */
const baht = (n: number) => (n ? Math.round(n).toLocaleString('en-US') : '—');
const pct = (a: number, b: number) => Math.round((a / b) * 100);
/** A bar's width, in per cent of the largest figure of its list. */
const share = (n: number, max: number) => (max > 0 ? `${(n / max) * 100}%` : '0%');
/** Where a line's card opens (งานทวนสอบ opens the VVB system, its own site). */
const LINE_LINK: Record<BizLineKey, string> = { verify: 'เปิดระบบงาน VVB', consult: 'เปิดงานที่ปรึกษา', train: 'เปิดคอร์สอบรม', other: 'เปิด Sales Tracker' };
/** How many rows each list of the sales cards shows (as many as the jobs under way of a line); the rest are counted under it. */
const ROWS = 3;

/** The four states of a line in one bar, in the order of the figures above it: เสนอขาย, กำลังทำ, เสร็จแล้ว from light to
 *  dark, and ไม่ได้งาน as the bare track. */
function Stack({ c }: { c: BizCount }) {
  const t = allJobs(c) || 1;
  return (
    <span className="bz-stack" aria-hidden="true">
      <i className="s1" style={{ width: `${(c.sell / t) * 100}%` }} />
      <i className="s2" style={{ width: `${(c.doing / t) * 100}%` }} />
      <i className="s3" style={{ width: `${(c.done / t) * 100}%` }} />
    </span>
  );
}

/** A figure under its word; none is grey, so the eye goes to the ones that say something. */
const Fig = ({ label, n }: { label: string; n: number }) => (
  <div><span className="t-sec">{label}</span><b className={'num' + (n ? '' : ' z')}>{fmtN(n)}</b></div>
);

/** One row of a list: a name that opens something (or plain), what stands at its end, a grey line, and a bar of its share. */
function Row({ name, title, onOpen, end, bad, sub, bar }: { name: string; title?: string; onOpen?: () => void; end?: ReactNode; bad?: boolean; sub?: string; bar?: string }) {
  return (
    <div className="bz-ai">
      <div className="bz-ai-h">
        {onOpen ? <button type="button" className="ex-name bz-name" title={title} onClick={onOpen}>{name}</button> : <span className="bz-name" title={title}>{name}</span>}
        {end != null && <span className={'num t-sec' + (bad ? ' bz-bad' : '')}>{end}</span>}
      </div>
      {sub && <span className="t-sec">{sub}</span>}
      {bar && <span className="ex-bar bz-thin" aria-hidden="true"><i style={{ width: bar }} /></span>}
    </div>
  );
}
const Rest = ({ n, unit }: { n: number; unit: string }) => (n > 0 ? <span className="t-sec">และอีก {fmtN(n)} {unit}</span> : null);

/** An appointment still to come, as the page lists it. */
export interface BizNext { id: string; gid: number; name: string; kind: string; day: string; time: string }

export interface BizPageProps {
  o: BizOverview;
  today: string;
  /** What the page covers, in words: "ทุกบริการ ทั้งปี 2569". */
  covers: string;
  /** Money (Forecast, Actual) shows only to an account that may see it. */
  canMoney: boolean;
  /** What this account may not see, said under the page ("งานที่ปรึกษา", "คอร์สอบรม"). */
  hidden: string[];
  /** The companies worked for: won and closed, each once (engine workTally); `sub` says what is counted (lib/workUi
   *  workCardSub). null with การรับเงิน in use, which it does not follow (workCardRows). */
  worked: { n: number; sub: string } | null;
  /** A range is picked in ช่วงเวลา: the companies worked for are those whose job closed in it. */
  ranged: boolean;
  /** The team's next appointments (the soonest first). */
  next: BizNext[];
  /** The Forecast and Actual a document backs (null without the money). */
  proved: { fc: number; ac: number } | null;
  /** With a range in ช่วงเวลา or the filter การรับเงิน: that money, in place of all the jobs received. */
  paid?: CashCard | null;
  /** The switch between the two pages of สรุปผู้บริหาร. */
  pageSwitch?: ReactNode;
  /** The filter row: the year and the Sales Tracker's filters. */
  filters?: ReactNode;
  /** The money of the year by quarter, commission and expenses (components of their own). */
  money?: ReactNode;
  onOpen: (a: BizActive['open']) => void;
  onCompany: (gid: number) => void;
  /** Open a line's own system (งานที่ปรึกษา, คอร์สอบรม, the Sales Tracker for บริการอื่น). */
  onGoLine: (k: BizLineKey) => void;
  onPlan: () => void;
  /** Open the Sales Tracker's table: every open job, or the ones not followed up in time. */
  onFollow: (overdue: boolean) => void;
}

/** ภาพรวมธุรกิจ as markup, the one page of the executive summary and the Sales Tracker's old Dashboard: the KPI row, a card
 *  per line of business, the sales steps, who sells, where customers come from and what to follow up, then the money.
 *  Every figure is lib/bizOverview.ts's: no state, no engine. */
export function BizPage({ o, today, covers, canMoney, hidden, worked, ranged, next, proved, paid, pageSwitch, filters, money, onOpen, onCompany, onGoLine, onPlan, onFollow }: BizPageProps) {
  const T = o.total, X = o.sales, decided = X.won + X.no, noResult = T.lost - X.no;
  const deal = (id: string) => () => onOpen({ kind: 'deal', id });
  const lead = (g: BizGroup) => (canMoney ? g.ac : g.won);
  const max = (g: BizGroup[], f: (x: BizGroup) => number) => Math.max(0, ...g.map(f));
  const from = ['Sales Tracker', ...['งานที่ปรึกษา', 'คอร์สอบรม'].filter((x) => !hidden.includes(x))], last = from.length > 1 ? ' และ' + from.pop() : '';
  return (
    <div className="bz">
      <PageHead title="สรุปผู้บริหาร" sub={`${covers} · ข้อมูล ณ ${isoTh(today)}`} right={pageSwitch} />
      {filters}

      <section className="kpis bz-kpis" aria-label="ตัวเลขหลัก">
        <Kpi label={o.filtered ? 'งานทั้งหมดตามตัวกรอง' : `งานทั้งหมดปี ${o.year}`} value={fmtN(allJobs(T))} unit="งาน" zero={!allJobs(T)}
          foot={<><span>เสนอขาย {fmtN(T.sell)} · กำลังทำ {fmtN(T.doing)}</span><span>เสร็จแล้ว {fmtN(T.done)} · ไม่ได้งาน {fmtN(T.lost)}</span></>} />
        <Kpi label="ปิดการขายได้" value={fmtN(X.won)} unit="งาน" zero={!X.won}
          foot={<><span>{decided ? <>Win rate {pct(X.won, decided)}% <span className="bz-nw">จาก {fmtN(decided)} งานที่รู้ผล</span></> : 'ยังไม่มีงานที่รู้ผล'}</span>{canMoney && worked && <span>ทำงานให้แล้ว {fmtN(worked.n)} บริษัท{ranged ? ' (ปิดในช่วงนี้)' : ''}</span>}</>} />
        <Kpi label="ค้างติดตาม" value={fmtN(o.need)} unit="งาน" zero={!o.need}
          foot={o.lateProjects > 0
            ? <><span className={X.overdue ? 'bad' : undefined}>ไม่ได้ติดต่อเกิน 14 วัน {fmtN(X.overdue)} งาน</span><span className="bad">โครงการเลยกำหนด {fmtN(o.lateProjects)} งาน</span></>
            : <span className={o.need ? 'bad' : undefined}>ไม่ได้ติดต่อเกิน 14 วัน</span>} />
        {!canMoney && worked ? (
          <Kpi label="ทำงานให้แล้ว" value={fmtN(worked.n)} unit="บริษัท" zero={!worked.n} foot={worked.sub.split(' · ').map((x) => <span key={x}>{x}</span>)} />
        ) : paid ? (
          <Kpi label={`${paid.label} (บาท)`} value={paid.bad && paid.amt ? <span className="bz-bad">{baht(paid.amt)}</span> : baht(paid.amt)} zero={!paid.amt}
            foot={<><span>{paid.n ? `${fmtN(paid.n)} งวด จาก ${fmtN(paid.deals)} งาน` : 'ไม่มีงวดในช่วงนี้'}</span><span>{paid.when}</span></>} />
        ) : (
          <Kpi label="รับเงินแล้ว (Actual, บาท)" value={baht(T.ac)} zero={!T.ac}
            foot={T.wonFc ? <><span>คิดเป็น {pct(T.ac, T.wonFc)}% ของงานที่ได้</span><span>Forecast งานที่ได้ {baht(T.wonFc)}</span></> : <span>ยังไม่มีงานที่ได้</span>} />
        )}
      </section>

      <div className={'bz-lines' + (o.lines.length === 4 ? ' n4' : '') + (canMoney ? '' : ' nm')}>
        {o.lines.map((l) => {
          const act = o.active.filter((a) => a.line === l.key), n = allJobs(l);
          return (
            <section className="card bz-line" key={l.key} aria-labelledby={`bz-l-${l.key}`}>
              <div className="bz-lh"><h3 id={`bz-l-${l.key}`}>{l.name}</h3><span className="t-sec num">{fmtN(n)} {l.unit}</span></div>
              <div className="bz-half">
                <div className="bz-figs">
                  <Fig label="เสนอขาย" n={l.sell} />
                  <Fig label="กำลังทำ" n={l.doing} />
                  <Fig label="เสร็จแล้ว" n={l.done} />
                  <Fig label="ไม่ได้งาน" n={l.lost} />
                </div>
                <Stack c={l} />
                {canMoney && (
                  <div className="bz-mon">
                    <div><span className="t-sec">Forecast</span><b className={'num' + (l.fc ? '' : ' z')}>{baht(l.fc)}</b></div>
                    <div><span className="t-sec">Actual</span><b className={'num' + (l.ac ? '' : ' z')}>{baht(l.ac)}</b></div>
                  </div>
                )}
              </div>
              <div className="bz-half">
                <div className="bz-types">
                  {l.rows.length ? l.rows.map((r) => (
                    <div key={r.name}><span>{r.name}</span><span className="num t-sec">{fmtN(allJobs(r))} {l.unit}</span></div>
                  )) : <span className="t-sec">{o.filtered ? 'ไม่มีงานตามตัวกรอง' : `ยังไม่มีงานในปี ${o.year}`}</span>}
                </div>
                <div className="bz-act-l">
                  <span className="t-meta">งานที่กำลังทำ</span>
                  {act.length ? act.slice(0, ACTIVE_MAX).map((a) => (
                    <div className="bz-ai" key={a.key}>
                      <div className="bz-ai-h">
                        <button type="button" className="ex-name bz-name" title={a.name} onClick={() => onOpen(a.open)}>{shortName(a.name)}</button>
                        <span className={'num t-sec' + (a.late ? ' bz-bad' : '')}>{a.late ? a.lateWord : a.due ? dmTh(a.due) : ''}</span>
                      </div>
                      <span className="t-sec">{[a.sub, a.jobs > 1 ? `${fmtN(a.jobs)} บริษัท` : '', a.step, a.who].filter(Boolean).join(' · ')}</span>
                      <span className={'ex-bar bz-thin' + (a.late ? ' late' : '')}><i style={{ width: `${Math.round(a.pct * 100)}%` }} /></span>
                    </div>
                  )) : <span className="t-sec">ไม่มีงานที่กำลังทำ</span>}
                  <Rest n={act.slice(ACTIVE_MAX).reduce((a, x) => a + x.jobs, 0)} unit="งาน" />
                </div>
              </div>
              <div className="bz-ft">
                {l.key === 'verify'
                  ? <a className="lnk" href={VVB_URL} target="_blank" rel="noopener noreferrer">เปิดระบบงาน VVB</a>
                  : <button type="button" className="lnk" onClick={() => onGoLine(l.key)}>{LINE_LINK[l.key]}</button>}
              </div>
            </section>
          );
        })}
      </div>

      <section className="card ex-card" aria-labelledby="bz-st-h">
        <SectionHead as="h3" id="bz-st-h" title="การขายแยกตามขั้นตอน" sub="งานจาก Sales Tracker นับที่ขั้นที่ไปถึงล่าสุด" />
        <div className="bz-st" style={{ gridTemplateColumns: `repeat(${o.stages.length + 1}, minmax(0, 1fr))` }}>
          {o.stages.map((g, i) => (
            <div key={i}>
              <span className="t-meta">ขั้นที่ {i + 1}</span>
              <span className="bz-st-l">{g.label}</span>
              <b className={'num' + (g.n ? '' : ' z')}>{fmtN(g.n)}</b>
              {canMoney && g.n > 0 && <span className="num t-sec">{g.pay ? (g.ac ? `รับแล้ว ${baht(g.ac)}` : 'ยังไม่มียอด') : g.fc ? `Forecast ${baht(g.fc)}` : 'ยังไม่มียอด'}</span>}
            </div>
          ))}
          <div className="out">
            <span className="t-meta">ไม่ไปต่อ</span>
            <span className="bz-st-l">ไม่ได้งาน</span>
            <b className={'num' + (T.lost ? '' : ' z')}>{fmtN(T.lost)}</b>
            {noResult > 0 ? <span className="t-sec">ปิดโดยไม่ระบุผล {fmtN(noResult)}</span>
              : canMoney && T.lost > 0 && <span className="num t-sec">{T.lostFc ? `Forecast ${baht(T.lostFc)}` : 'ยังไม่มียอด'}</span>}
          </div>
        </div>
      </section>

      <div className="bz-lines bz-sales">
        <section className="card bz-line" aria-labelledby="bz-p-h">
          <div className="bz-lh"><h3 id="bz-p-h">ผู้รับผิดชอบ</h3><span className="t-sec">{canMoney ? 'รับเงินแล้ว (บาท)' : 'ปิดการขายได้'}</span></div>
          <div className="bz-act-l first">
            {X.people.slice(0, ROWS).map((p) => (
              <Row key={p.name} name={p.name === NONE ? 'ยังไม่ระบุ' : p.name} end={canMoney ? baht(p.ac) : `${fmtN(p.won)} งาน`}
                sub={canMoney ? `ปิดได้ ${fmtN(p.won)} จาก ${fmtN(p.n)} งาน` : `จากทั้งหมด ${fmtN(p.n)} งาน`} bar={share(lead(p), max(X.people, lead))} />
            ))}
            {!X.people.length && <span className="t-sec">ยังไม่มีงาน</span>}
            <Rest n={X.people.length - ROWS} unit="คน" />
          </div>
          <div className="bz-act-l">
            <span className="t-meta">ปิดการขายได้ล่าสุด</span>
            {X.wins.map((w) => (
              <Row key={w.id} name={shortName(w.name)} title={w.name} onOpen={deal(w.id)} end={w.at ? dmTh(w.at) : ''}
                sub={[w.svc, w.who, canMoney && w.amt ? `${w.fc ? 'Forecast' : 'รับแล้ว'}\u00a0${baht(w.amt)}\u00a0บาท` : ''].filter(Boolean).join(' · ')} />
            ))}
            {!X.wins.length && <span className="t-sec">ยังไม่มีงานที่ปิดได้</span>}
          </div>
        </section>

        <section className="card bz-line" aria-labelledby="bz-s-h">
          <div className="bz-lh"><h3 id="bz-s-h">ลูกค้ามาจากไหน</h3><span className="t-sec">จำนวนงาน</span></div>
          <div className="bz-act-l first">
            {X.sources.slice(0, ROWS).map((s) => (
              <Row key={s.name} name={s.name} end={fmtN(s.n)} bar={share(s.n, max(X.sources, (x) => x.n))}
                sub={[s.won + s.no ? `ปิดได้ ${fmtN(s.won)} จาก ${fmtN(s.won + s.no)} งานที่รู้ผล` : 'ยังไม่มีงานที่รู้ผล', canMoney && s.fc ? `Forecast\u00a0${baht(s.fc)}` : ''].filter(Boolean).join(' · ')} />
            ))}
            {!X.sources.length && <span className="t-sec">ยังไม่ได้ระบุช่องทาง</span>}
            <Rest n={X.sources.length - ROWS} unit="ช่องทาง" />
          </div>
          <div className="bz-act-l">
            <span className="t-meta">ผู้แนะนำ (REFERRAL)</span>
            {X.referrals.filter((r) => r.name !== NONE).slice(0, 3).map((r) => (
              <Row key={r.name} name={r.name} end={`${fmtN(r.n)} งาน`} sub={canMoney ? `Forecast\u00a0${baht(r.fc)} · Actual\u00a0${baht(r.ac)}` : `ปิดได้ ${fmtN(r.won)} งาน`} />
            ))}
            {!X.referrals.some((r) => r.name !== NONE) && <span className="t-sec">ยังไม่ได้ระบุผู้แนะนำ</span>}
          </div>
        </section>

        <section className="card bz-line" aria-labelledby="bz-f-h">
          <div className="bz-lh"><h3 id="bz-f-h">ต้องติดตาม</h3><span className="t-sec num">{X.overdue ? `ค้าง ${fmtN(X.overdue)} จาก ${fmtN(X.follow.length)} งาน` : `${fmtN(X.follow.length)} งาน`}</span></div>
          <div className="bz-act-l first">
            {X.follow.slice(0, ROWS).map((f) => (
              <Row key={f.id} name={shortName(f.name)} title={f.name} onOpen={deal(f.id)} end={f.over != null ? `ค้าง ${fmtN(f.over)} วัน` : ''} bad={f.over != null}
                sub={[f.svc, f.who, f.last ? `ติดต่อ ${dmTh(f.last)}` : 'ยังไม่ได้ติดต่อ'].filter(Boolean).join(' · ')} />
            ))}
            {!X.follow.length && <span className="t-sec">ไม่มีงานที่ต้องติดตาม</span>}
            {X.follow.length > ROWS && <button type="button" className="lnk bz-lnk" onClick={() => onFollow(X.overdue > ROWS)}>ดูอีก {fmtN(X.follow.length - ROWS)} งานใน Sales Tracker</button>}
          </div>
          <div className="bz-act-l">
            <span className="bz-ai-h"><span className="t-meta">นัดถัดไป</span><button type="button" className="lnk bz-lnk" onClick={onPlan}>เปิดแผนติดต่อ</button></span>
            {next.map((t) => (
              <Row key={t.id} name={shortName(t.name)} title={t.name} onOpen={() => onCompany(t.gid)} end={t.day === today ? 'วันนี้' : dmTh(t.day)} sub={[t.kind, t.time].filter(Boolean).join(' · ')} />
            ))}
            {!next.length && <span className="t-sec">ยังไม่มีนัด</span>}
          </div>
        </section>
      </div>

      {money}

      <p className="ex-foot">
        {o.filtered
          ? 'ใช้ตัวกรองอยู่ จึงนับเฉพาะงานใน Sales Tracker ที่ตรงตัวกรอง'
          : `นับจาก ${from.join(' ')}${last} แต่ละงานนับครั้งเดียว${canMoney ? ' ใบเสนอราคาร่วมนับเงินครั้งเดียวแล้วแบ่งให้แต่ละบริษัท' : ''}`}
        {canMoney && ' · Forecast ไม่รวมงานที่ไม่ได้'}
        {canMoney && ranged && ' · ยอดในการ์ดบริการและขั้นตอนเป็นยอดทั้งหมดของแต่ละงาน ไม่ใช่เฉพาะช่วงที่เลือก'}
        {proved && (proved.fc > 0 || proved.ac > 0) && ` · ยอดที่มีเอกสารยืนยันแล้ว Forecast ${baht(proved.fc)} Actual ${baht(proved.ac)}`}
        {hidden.length > 0 && ` · บัญชีนี้ยังไม่มีสิทธิ์ดู${hidden.join('และ')} จึงไม่ได้นับ`}
      </p>
    </div>
  );
}
