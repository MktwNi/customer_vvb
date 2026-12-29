import type { ReactNode } from 'react';
import { ACTIVE_MAX, allJobs, type BizActive, type BizCount, type BizGroup, type BizLineKey, type BizOverview } from '../lib/bizOverview';
import { percent } from '../lib/consult';
import { NONE } from '../lib/sales';
import { callWord, shortName } from '../lib/salesUi';
import { ST_WORD } from '../lib/custStatus';
import type { CashCard } from '../lib/cashUi';
import type { ExecWeek } from '../lib/execSummary';
import { dmTh, fmtN, isoTh } from '../lib/format';
import { VVB_URL } from '../components/Systems';
import { Bits } from '../components/Bits';
import { Icon, type IconName } from '../components/icons';
import { Kpi, PageHead, SectionHead } from '../components/ui';
import { BizBoxes, baht, type BizFace } from './BizBoxes';
import { ProgressLine } from '../components/ProgressLine';

/** A bar's width, in per cent of the largest figure of its list. */
const share = (n: number, max: number) => (max > 0 ? `${(n / max) * 100}%` : '0%');
/** Where a line's card opens (งานทวนสอบ opens the VVB system, its own site). */
const LINE_LINK: Record<BizLineKey, string> = { verify: 'เปิดระบบงาน VVB', consult: 'เปิดงานที่ปรึกษา', train: 'เปิดคอร์สอบรม', other: 'เปิด Sales Tracker' };
/** How many rows a list shows, the rest counted under it: two lists share the card of ลูกค้ามาจากไหน, the other two cards are
 *  one list each. */
const ROWS = 3, LIST = 5;
/** How many of the next appointments the page lists. */
export const NEXT_MAX = LIST;

/** The states of a line in one bar, in the order of the figures above it: เสนอขาย, กำลังทำ, เสร็จแล้ว from light to dark,
 *  and the two that stand apart, Waiting and ไม่ได้งาน, as the bare track. */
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
function Row({ name, title, onOpen, end, bad, sub, bar }: { name: string; title?: string; onOpen?: () => void; end?: ReactNode; bad?: boolean; sub?: ReactNode; bar?: string }) {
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
/** A key figure's word, with its small line drawing as the Dashboard had them. */
const Word = ({ icon, children }: { icon: IconName; children: ReactNode }) => <span className="bz-word"><Icon name={icon} size={16} />{children}</span>;
/** Phrases read joined with " | ": in a phone's narrow card a short one goes to the next line whole, a long one may break,
 *  and no bar is left at a line's end (components/Bits.tsx). */
const Phrases = ({ t }: { t: string }) => <Bits>{t.replace(/ (?=\d)/g, '\u00a0').split(' | ').map((x) => <span key={x} className={x.length < 19 ? 'bz-ph' : undefined}>{x}</span>)}</Bits>;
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
  /** The team's next appointments (the soonest first). */
  next: BizNext[];
  /** The Forecast and Actual a document backs (null without the money). */
  proved: { fc: number; ac: number } | null;
  /** With a range in ช่วงเวลา or the filter การรับเงิน: that money, in place of all the jobs received. */
  paid?: CashCard | null;
  /** What the year still has to come in, with a due date or without one, as Cashflow counts it, and the part of it that is late
   *  (null without the money). */
  owed?: { amt: number; late: number } | null;
  /** The contacts of the last weeks; null when today is outside the period picked. */
  contacts?: ExecWeek[] | null;
  /** What the round logo of a job's customer is drawn from. */
  face?: (dealId: string) => BizFace;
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

/** ภาพรวมธุรกิจ as markup, the one page of the executive summary and the Sales Tracker's old Dashboard: the key figures, the
 *  Dashboard's boxes (BizBoxes), a card per line of business, the sales steps, where customers come from, what to follow up
 *  and the next appointments, then the money.
 *  Every figure is lib/bizOverview.ts's: no state, no engine. */
export function BizPage({ o, today, covers, canMoney, hidden, worked, next, proved, paid, owed, contacts = null, face, pageSwitch, filters, money, onOpen, onCompany, onGoLine, onPlan, onFollow }: BizPageProps) {
  const T = o.total, X = o.sales, noResult = T.lost - X.no;
  const deal = (id: string) => () => onOpen({ kind: 'deal', id });
  const max = (g: BizGroup[], f: (x: BizGroup) => number) => Math.max(0, ...g.map(f));
  // (listed by their money; without ดูยอดเงิน by their jobs: the other order would tell it)
  const refs = X.referrals.filter((r) => r.name !== NONE);
  if (!canMoney) refs.sort((a, b) => b.n - a.n || b.won - a.won || a.name.localeCompare(b.name, 'th'));
  const from = ['Sales Tracker', ...['งานที่ปรึกษา', 'คอร์สอบรม'].filter((x) => !hidden.includes(x))], last = from.length > 1 ? ' และ' + from.pop() : '';
  return (
    <div className="bz">
      <PageHead title="สรุปผู้บริหาร" sub={`${covers} | ข้อมูล ณ ${isoTh(today)}`} right={pageSwitch} />
      {filters}

      <section className="kpis bz-kpis" aria-label="ตัวเลขหลัก">
        <Kpi label={<Word icon="briefcase">{o.filtered ? 'งานตามตัวกรอง' : `งานทั้งหมดปี ${o.year}`}</Word>} value={fmtN(allJobs(T))} unit="งาน" zero={!allJobs(T)}
          foot={<><Phrases t={`เสนอขาย ${fmtN(T.sell)} | กำลังทำ ${fmtN(T.doing)} | เสร็จแล้ว ${fmtN(T.done)}`} /><Phrases t={`${ST_WORD.wait} ${fmtN(T.wait)} | ไม่ได้งาน ${fmtN(T.lost)}`} /></>} />
        <Kpi label={<Word icon="sales">ปิดการขายได้</Word>} value={X.won ? <span className="bz-win">{fmtN(X.won)}</span> : 0} unit="งาน" zero={!X.won}
          foot={canMoney && worked ? <><Phrases t={`ทำงานให้แล้ว ${fmtN(worked.n)}\u00a0บริษัท`} /><Phrases t={worked.sub} /></> : <Phrases t={`จากงานขายทั้งหมด ${fmtN(X.jobs)}\u00a0งาน`} />} />
        <Kpi label={<Word icon="plan">ค้างติดตาม</Word>} value={o.need ? <span className="bz-bad">{fmtN(o.need)}</span> : 0} unit="งาน" zero={!o.need}
          foot={X.due > 0 || o.lateProjects > 0
            ? <>
              <Phrases t={`ไม่ได้ติดต่อเกิน 14\u00a0วัน ${fmtN(X.overdue - X.due)}\u00a0งาน`} />
              {X.due > 0 && <Phrases t={`ถึงวันติดต่อ ${fmtN(X.due)}\u00a0งาน`} />}
              {o.lateProjects > 0 && <Phrases t={`โครงการเลยกำหนด ${fmtN(o.lateProjects)}\u00a0งาน`} />}
            </>
            : <Phrases t={'ไม่ได้ติดต่อเกิน 14\u00a0วัน'} />} />
        {!canMoney ? worked && (
          <Kpi label={<Word icon="company">ทำงานให้แล้ว</Word>} value={fmtN(worked.n)} unit="บริษัท" zero={!worked.n} foot={worked.sub.split(' | ').map((x) => <span key={x}>{x}</span>)} />
        ) : paid ? (
          <Kpi label={<Word icon="cash">{`${paid.label} (บาท)`}</Word>} value={paid.bad && paid.amt ? <span className="bz-bad">{baht(paid.amt)}</span> : baht(paid.amt)} zero={!paid.amt}
            foot={<><span>{paid.n ? `${fmtN(paid.n)} งวด จาก ${fmtN(paid.deals)} งาน` : 'ไม่มีงวดในช่วงนี้'}</span><span>{paid.when}</span></>} />
        ) : (
          <Kpi label={<Word icon="cash">รับเงินแล้ว (บาท)</Word>} value={baht(T.ac)} zero={!T.ac}
            foot={owed && <><span>ค้างรับ {fmtN(Math.round(owed.amt))}</span>{owed.late > 0 && <span className="bad">เลยกำหนด {fmtN(Math.round(owed.late))}</span>}</>} />
        )}
      </section>

      <BizBoxes o={o} canMoney={canMoney} whole={!!paid} contacts={contacts} face={face} onOpen={(id) => onOpen({ kind: 'deal', id })} />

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
                  <Fig label={ST_WORD.wait} n={l.wait} />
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
                      <span className="t-sec"><Bits>{[a.sub, a.jobs > 1 ? `${fmtN(a.jobs)} บริษัท` : '', a.step, a.who].flatMap((x) => (x || '').split(' | '))}</Bits></span>
                      <ProgressLine p={a.pct} label={a.open.kind === 'run' ? undefined : `ความคืบหน้า ${percent(a.pct)}%`} />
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
        <div className="bz-st" style={{ gridTemplateColumns: `repeat(${o.stages.length + 2}, minmax(0, 1fr))` }}>
          {o.stages.map((g, i) => (
            <div key={i}>
              <span className="t-meta">ขั้นที่ {i + 1}</span>
              <span className="bz-st-l">{g.label}</span>
              <b className={'num' + (g.n ? '' : ' z')}>{fmtN(g.n)}</b>
              {canMoney && g.n > 0 && <span className="num t-sec">{g.pay ? (g.ac ? `รับแล้ว ${baht(g.ac)}` : 'ยังไม่มียอด') : g.fc ? `Forecast ${baht(g.fc)}` : 'ยังไม่มียอด'}</span>}
            </div>
          ))}
          <div className="out">
            <span className="t-meta">แยกไว้</span>
            <span className="bz-st-l">{ST_WORD.wait}</span>
            <b className={'num' + (T.wait ? '' : ' z')}>{fmtN(T.wait)}</b>
            {canMoney && T.wait > 0 && <span className="num t-sec">{T.waitFc ? `Forecast ${baht(T.waitFc)}` : 'ยังไม่มียอด'}</span>}
          </div>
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
        <section className="card bz-line" aria-labelledby="bz-s-h">
          <div className="bz-lh"><h3 id="bz-s-h">ลูกค้ามาจากไหน</h3><span className="t-sec">จำนวนงาน</span></div>
          <div className="bz-act-l first">
            {X.sources.slice(0, ROWS).map((s) => (
              <Row key={s.name} name={s.name} end={fmtN(s.n)} bar={share(s.n, max(X.sources, (x) => x.n))}
                sub={<Bits>{[s.won + s.no ? `ปิดได้ ${fmtN(s.won)} จาก ${fmtN(s.won + s.no)} งานที่รู้ผล` : 'ยังไม่มีงานที่รู้ผล', canMoney && s.fc ? `Forecast\u00a0${baht(s.fc)}` : '']}</Bits>} />
            ))}
            {!X.sources.length && <span className="t-sec">ยังไม่ได้ระบุช่องทาง</span>}
            <Rest n={X.sources.length - ROWS} unit="ช่องทาง" />
          </div>
          <div className="bz-act-l">
            <span className="t-meta">ผู้แนะนำ (REFERRAL)</span>
            {refs.slice(0, ROWS).map((r) => (
              <Row key={r.name} name={r.name} end={`${fmtN(r.n)} งาน`} sub={canMoney ? `Forecast\u00a0${baht(r.fc)} | Actual\u00a0${baht(r.ac)}` : `ปิดได้ ${fmtN(r.won)} งาน`} />
            ))}
            {!refs.length && <span className="t-sec">ยังไม่ได้ระบุผู้แนะนำ</span>}
            <Rest n={refs.length - ROWS} unit="ราย" />
          </div>
        </section>

        <section className="card bz-line" aria-labelledby="bz-f-h">
          <div className="bz-lh"><h3 id="bz-f-h">ต้องติดตาม</h3><span className="t-sec num">{X.overdue ? `ค้าง ${fmtN(X.overdue)} จาก ${fmtN(X.follow.length)} งาน` : `${fmtN(X.follow.length)} งาน`}</span></div>
          <div className="bz-act-l first one">
            {X.follow.slice(0, LIST).map((f) => (
              <Row key={f.id} name={shortName(f.name)} title={f.name} onOpen={deal(f.id)} end={f.call ? callWord(f.call) : ''} bad={!!f.call}
                sub={[f.svc, f.who, f.last ? `ติดต่อ ${dmTh(f.last)}` : 'ยังไม่ได้ติดต่อ'].filter(Boolean).join(' | ')} />
            ))}
            {!X.follow.length && <span className="t-sec">ไม่มีงานที่ต้องติดตาม</span>}
            {X.follow.length > LIST && <button type="button" className="lnk bz-lnk" onClick={() => onFollow(X.overdue > LIST)}>{X.overdue > LIST ? 'ดูงานที่ค้างทั้งหมดใน Sales Tracker' : 'ดูงานทั้งหมดใน Sales Tracker'}</button>}
          </div>
        </section>

        <section className="card bz-line" aria-labelledby="bz-n-h">
          <div className="bz-lh"><h3 id="bz-n-h">นัดถัดไป</h3><button type="button" className="lnk bz-lnk" onClick={onPlan}>เปิดแผนติดต่อ</button></div>
          <div className="bz-act-l first one">
            {next.map((t) => (
              <Row key={t.id} name={shortName(t.name)} title={t.name} onOpen={() => onCompany(t.gid)} end={t.day === today ? 'วันนี้' : dmTh(t.day)} sub={[t.kind, t.time].filter(Boolean).join(' | ')} />
            ))}
            {!next.length && <span className="t-sec">ยังไม่มีนัด</span>}
          </div>
        </section>
      </div>

      {canMoney && money}

      <p className="ex-foot">
        {o.filtered
          ? 'ใช้ตัวกรองอยู่ จึงนับเฉพาะงานใน Sales Tracker ที่ตรงตัวกรอง'
          : `นับจาก ${from.join(' ')}${last} แต่ละงานนับครั้งเดียว${canMoney ? ' ใบเสนอราคาร่วมนับเงินครั้งเดียวแล้วแบ่งให้แต่ละบริษัท' : ''}`}
        {canMoney && ` | Forecast ไม่รวม ${ST_WORD.wait} และงานที่ไม่ได้`}
        {canMoney && paid && ' | ยอดเงินในการ์ดบริการ ขั้นตอน ที่มาของลูกค้า และงานที่ปิดได้ล่าสุด เป็นยอดรวมทุกงวดของแต่ละงาน ไม่ใช่เฉพาะงวดที่ตรงตัวกรอง'}
        {canMoney && proved && (proved.fc > 0 || proved.ac > 0) && ` | ยอดที่มีเอกสารยืนยันแล้ว Forecast ${baht(proved.fc)} Actual ${baht(proved.ac)}`}
        {hidden.length > 0 && ` | บัญชีนี้ยังไม่มีสิทธิ์ดู${hidden.join('และ')} จึงไม่ได้นับ`}
      </p>
    </div>
  );
}
