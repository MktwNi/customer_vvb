import type { ReactNode } from 'react';
import { ACTIVE_MAX, type BizActive, type BizCount, type BizLineKey, type BizOverview } from '../lib/bizOverview';
import { VVB_URL } from '../components/Systems';
import { dmTh, fmtN, isoTh } from '../lib/format';
import { Kpi, PageHead, SectionHead } from '../components/ui';

/** Money as the table shows it: a plain figure, "—" for none. */
const baht = (n: number) => (n ? Math.round(n).toLocaleString('en-US') : '—');
const all = (c: BizCount) => c.sell + c.doing + c.done;
/** Where a line's card opens (งานทวนสอบ opens the VVB system, its own site). */
const LINE_LINK: Record<BizLineKey, string> = { verify: 'เปิดระบบงาน VVB', consult: 'เปิดงานที่ปรึกษา', train: 'เปิดคอร์สอบรม', other: 'เปิด Sales Tracker' };

/** The three states of a line in one bar: เสนอขาย, กำลังทำ, เสร็จแล้ว (light to dark), in the order of the figures above it. */
function Stack({ c }: { c: BizCount }) {
  const t = all(c) || 1;
  return (
    <span className="bz-stack" aria-hidden="true">
      <i className="s1" style={{ width: `${(c.sell / t) * 100}%` }} />
      <i className="s2" style={{ width: `${(c.doing / t) * 100}%` }} />
      <i className="s3" style={{ width: `${(c.done / t) * 100}%` }} />
    </span>
  );
}

export interface BizPageProps {
  o: BizOverview;
  today: string;
  /** Money (Forecast, Actual) shows only to an account that may see it. */
  canMoney: boolean;
  /** What this account may not see, said under the page ("งานที่ปรึกษา", "คอร์สอบรม"). */
  hidden: string[];
  pageSwitch: ReactNode;
  onOpen: (a: BizActive['open']) => void;
  /** Open a line's own system (งานที่ปรึกษา, คอร์สอบรม, the Sales Tracker for บริการอื่น). */
  onGoLine: (k: BizLineKey) => void;
}

/** ภาพรวมธุรกิจ as markup: the KPI row, one card per line of business side by side (its counts, money, services and
 *  jobs under way at the same height in every card), then the sales steps. Every figure is lib/bizOverview.ts's: no state, no engine. */
export function BizPage({ o, today, canMoney, hidden, pageSwitch, onOpen, onGoLine }: BizPageProps) {
  const T = o.total;
  const late = o.late;
  return (
    <>
      <PageHead title="สรุปผู้บริหาร" sub={`ภาพรวมทุกบริการ ทั้งปี ${o.year} · ข้อมูล ณ ${isoTh(today)}`} right={pageSwitch} />

      <section className="kpis" aria-label="ตัวเลขหลัก">
        <Kpi label={`งานทั้งหมดปี ${o.year}`} value={fmtN(all(T))} unit="งาน" zero={!all(T)}
          foot={<>เสนอขาย {fmtN(T.sell)} · กำลังทำ {fmtN(T.doing)} · เสร็จ {fmtN(T.done)}</>} />
        <Kpi label="กำลังเสนอขาย" value={fmtN(T.sell)} unit="งาน" zero={!T.sell}
          foot={canMoney ? <>Forecast <b>{baht(T.sellFc)}</b></> : <>ไม่ได้งาน {fmtN(o.lost)} งาน</>} />
        <Kpi label="กำลังทำงาน" value={fmtN(T.doing)} unit="งาน" zero={!T.doing}
          foot={<><span className={late ? 'bad' : undefined}>ล่าช้า {fmtN(late)} งาน</span> · ตามแผน {fmtN(Math.max(0, T.doing - late))}</>} />
        {canMoney ? (
          <Kpi label="รายได้ที่รับแล้ว (Actual, บาท)" value={baht(T.ac)} zero={!T.ac}
            foot={<>จาก Forecast งานที่ได้ <b>{baht(T.wonFc)}</b>{T.wonFc > 0 && ` · ${Math.round((T.ac / T.wonFc) * 100)}%`}</>} />
        ) : (
          <Kpi label="เสร็จแล้ว" value={fmtN(T.done)} unit="งาน" zero={!T.done} foot={<>ไม่ได้งาน {fmtN(o.lost)} งาน</>} />
        )}
      </section>

      <div className={'bz-lines' + (o.lines.length === 4 ? ' n4' : '')}>
        {o.lines.map((l) => {
          const act = o.active.filter((a) => a.line === l.key);
          return (
            <section className="card bz-line" key={l.key} aria-labelledby={`bz-l-${l.key}`}>
              <div className="bz-lh"><h3 id={`bz-l-${l.key}`}>{l.name}</h3><span className="t-sec num">{fmtN(all(l))} {l.unit}</span></div>
              <div className="bz-three">
                <div><span className="t-sec">เสนอขาย</span><b className="num">{fmtN(l.sell)}</b></div>
                <div><span className="t-sec">กำลังทำ</span><b className="num">{fmtN(l.doing)}</b></div>
                <div><span className="t-sec">เสร็จแล้ว</span><b className="num">{fmtN(l.done)}</b></div>
              </div>
              <Stack c={l} />
              {canMoney ? (
                <div className="bz-mon">
                  <div><span className="t-sec">Forecast</span><b className="num">{baht(l.fc)}</b></div>
                  <div><span className="t-sec">Actual</span><b className="num">{baht(l.ac)}</b></div>
                </div>
              ) : <div />}
              <div className="bz-types">
                {l.rows.length ? l.rows.map((r) => (
                  <div key={r.name}><span>{r.name}</span><span className="num t-sec">{fmtN(all(r))} {l.unit}</span></div>
                )) : <span className="t-sec">ยังไม่มีงานในปี {o.year}</span>}
              </div>
              <div className="bz-act-l">
                <span className="t-meta">งานที่กำลังทำ</span>
                {act.length ? act.slice(0, ACTIVE_MAX).map((a) => (
                  <div className="bz-ai" key={a.key}>
                    <div className="bz-ai-h">
                      <button type="button" className="ex-name bz-name" onClick={() => onOpen(a.open)}>{a.name}</button>
                      <span className={'num t-sec' + (a.late ? ' bz-bad' : '')}>{a.late ? a.lateWord : a.due ? dmTh(a.due) : ''}</span>
                    </div>
                    <span className="t-sec">{[a.sub, a.step, a.who].filter(Boolean).join(' · ')}</span>
                    <span className={'ex-bar bz-thin' + (a.late ? ' late' : '')}><i style={{ width: `${Math.round(a.pct * 100)}%` }} /></span>
                  </div>
                )) : <span className="t-sec">ไม่มีงานที่กำลังทำ</span>}
                {act.length > ACTIVE_MAX && <span className="t-sec">และอีก {fmtN(act.length - ACTIVE_MAX)} งาน</span>}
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
        <SectionHead as="h3" id="bz-st-h" title="การขายแยกตามขั้นตอน" sub="ทุกบริการ จาก Sales Tracker นับตามขั้นที่ไปถึงล่าสุด" />
        <div className="bz-st" style={{ gridTemplateColumns: `repeat(${o.stages.length}, minmax(0, 1fr))` }}>
          {o.stages.map((g, i) => (
            <div key={i}>
              <span className="t-meta">ขั้นที่ {i + 1}</span>
              <span className="bz-st-l">{g.label}</span>
              <b className="num">{fmtN(g.n)}</b>
              {canMoney && <span className="num t-sec">{g.pay ? (g.ac ? `รับแล้ว ${baht(g.ac)}` : 'ยังไม่มียอด') : g.fc ? `Forecast ${baht(g.fc)}` : 'ยังไม่มียอด'}</span>}
            </div>
          ))}
        </div>
      </section>

      <p className="ex-foot">
        นับจาก Sales Tracker งานที่ปรึกษา และคอร์สอบรม แต่ละงานนับครั้งเดียว · งานที่ไม่ได้ ({fmtN(o.lost)} งาน) ไม่นับรวม
        {hidden.length > 0 && ` · บัญชีนี้ยังไม่มีสิทธิ์ดู ${hidden.join(' และ ')} จึงไม่ได้นับ`}
      </p>
    </>
  );
}
