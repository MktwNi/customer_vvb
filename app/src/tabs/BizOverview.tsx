import type { ReactNode } from 'react';
import { BIZ_LINES, type BizActive, type BizCount, type BizLineKey, type BizOverview } from '../lib/bizOverview';
import { dmTh, fmtN, isoTh } from '../lib/format';
import { Kpi, PageHead, SectionHead } from '../components/ui';

/** Money as the table shows it: a plain figure, "—" for none. */
const baht = (n: number) => (n ? Math.round(n).toLocaleString('en-US') : '—');
const n0 = (n: number) => (n ? fmtN(n) : '—');
const all = (c: BizCount) => c.sell + c.doing + c.done;
const LINE_NAME: Record<BizLineKey, string> = Object.fromEntries(BIZ_LINES.map((l) => [l.key, l.name.replace(' (VVB)', '')])) as Record<BizLineKey, string>;

/** The three states of a line or a service in one bar: เสนอขาย, กำลังทำ, เสร็จแล้ว (light to dark). */
function Stack({ c, thin }: { c: BizCount; thin?: boolean }) {
  const t = all(c) || 1;
  return (
    <span className={'bz-stack' + (thin ? ' thin' : '')} aria-hidden="true">
      <i className="s1" style={{ width: `${(c.sell / t) * 100}%` }} />
      <i className="s2" style={{ width: `${(c.doing / t) * 100}%` }} />
      <i className="s3" style={{ width: `${(c.done / t) * 100}%` }} />
    </span>
  );
}
const Legend = () => (
  <span className="bz-leg"><span><i className="s1" />เสนอขาย</span><span><i className="s2" />กำลังทำ</span><span><i className="s3" />เสร็จแล้ว</span></span>
);

export interface BizPageProps {
  o: BizOverview;
  today: string;
  /** Money (Forecast, Actual) shows only to an account that may see it. */
  canMoney: boolean;
  /** What this account may not see, said under the page ("งานที่ปรึกษา", "คอร์สอบรม"). */
  hidden: string[];
  pageSwitch: ReactNode;
  onOpen: (a: BizActive['open']) => void;
}

/** ภาพรวมธุรกิจ as markup (lib/bizOverview.ts has every figure): no state, no engine. */
export function BizPage({ o, today, canMoney, hidden, pageSwitch, onOpen }: BizPageProps) {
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

      <section className="card ex-card" aria-labelledby="bz-svc-h">
        <SectionHead as="h3" id="bz-svc-h" title="แยกตามบริการ" sub={`จำนวนงานตามสถานะ${canMoney ? ' และยอดเงิน' : ''}ทั้งปี`} />
        {all(T) === 0 ? (
          <p className="empty">ยังไม่มีงานในปี {o.year}</p>
        ) : (
          <>
            <table className={'bz-tbl' + (canMoney ? '' : ' nomoney')}>
              <thead>
                <tr>
                  <th>บริการ</th><th className="n">เสนอขาย</th><th className="n">กำลังทำ</th><th className="n">เสร็จแล้ว</th><th className="n">รวม</th>
                  <th className="bar"><Legend /></th>
                  {canMoney && <><th className="n">Forecast</th><th className="n">Actual</th></>}
                </tr>
              </thead>
              {o.lines.map((l) => (
                <tbody key={l.key}>
                  <tr className="grp">
                    <td>{l.name}</td>
                    <td className="n">{n0(l.sell)}</td><td className="n">{n0(l.doing)}</td><td className="n">{n0(l.done)}</td>
                    <td className="n">{fmtN(all(l))} <span className="t-meta">{l.unit}</span></td>
                    <td className="bar">{all(l) > 0 && <Stack c={l} />}</td>
                    {canMoney && <><td className="n">{baht(l.fc)}</td><td className="n">{baht(l.ac)}</td></>}
                  </tr>
                  {l.rows.map((r) => (
                    <tr className="sub" key={r.name}>
                      <td>{r.name}</td>
                      <td className="n">{n0(r.sell)}</td><td className="n">{n0(r.doing)}</td><td className="n">{n0(r.done)}</td>
                      <td className="n">{fmtN(all(r))}</td>
                      <td className="bar"><Stack c={r} thin /></td>
                      {canMoney && <><td className="n">{baht(r.fc)}</td><td className="n">{baht(r.ac)}</td></>}
                    </tr>
                  ))}
                </tbody>
              ))}
              <tfoot>
                <tr>
                  <td>รวมทุกบริการ</td><td className="n">{fmtN(T.sell)}</td><td className="n">{fmtN(T.doing)}</td><td className="n">{fmtN(T.done)}</td><td className="n">{fmtN(all(T))}</td>
                  <td className="bar" />
                  {canMoney && <><td className="n">{baht(T.fc)}</td><td className="n">{baht(T.ac)}</td></>}
                </tr>
              </tfoot>
            </table>

            <div className="bz-m">
              {o.lines.map((l) => (
                <div className="bz-m-l" key={l.key}>
                  <div className="bz-m-h"><span className="bz-name">{l.name}</span><span className="num">{fmtN(all(l))} <span className="t-sec">{l.unit}</span></span></div>
                  {all(l) > 0 && <Stack c={l} />}
                  <span className="t-sec">เสนอขาย {fmtN(l.sell)} · กำลังทำ {fmtN(l.doing)} · เสร็จ {fmtN(l.done)}</span>
                  {canMoney && <span className="t-sec">Actual <b className="num">{baht(l.ac)}</b> จาก Forecast {baht(l.fc)}</span>}
                  {l.rows.length > 0 && (
                    <div className="bz-m-sub">
                      {l.rows.map((r) => <div key={r.name}><span>{r.name}</span><span className="num t-sec">{fmtN(all(r))} {l.unit}</span></div>)}
                    </div>
                  )}
                </div>
              ))}
              <div className="bz-m-h bz-m-tot">
                <span>รวมทุกบริการ {fmtN(all(T))} งาน</span>
                {canMoney && <span className="num">Actual {baht(T.ac)}</span>}
              </div>
            </div>
          </>
        )}
      </section>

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

      <section className="card ex-card" aria-labelledby="bz-ac-h">
        <SectionHead as="h3" id="bz-ac-h" title="งานที่กำลังทำ" sub="ทุกบริการ งานที่เลยกำหนดขึ้นก่อน" />
        {o.active.length === 0 ? (
          <p className="empty">ยังไม่มีงานที่กำลังทำ</p>
        ) : (
          <>
            <table className="bz-tbl bz-act">
              <thead>
                <tr><th>งาน</th><th>บริการ</th><th>ขั้นตอนตอนนี้</th><th className="pg">ความคืบหน้า</th><th>ครบกำหนด</th><th>ผู้รับผิดชอบ</th></tr>
              </thead>
              <tbody>
                {o.active.map((a) => (
                  <tr key={a.key}>
                    <td>
                      <button type="button" className="ex-name bz-name" onClick={() => onOpen(a.open)}>{a.name}</button>
                      <span className="t-sec">{a.sub}</span>
                    </td>
                    <td>{LINE_NAME[a.line]}</td>
                    <td>{a.step}</td>
                    <td className="pg">
                      <span className="bz-pg"><span className={'ex-bar' + (a.late ? ' late' : '')}><i style={{ width: `${Math.round(a.pct * 100)}%` }} /></span><span className="num t-sec">{Math.round(a.pct * 100)}%</span></span>
                    </td>
                    <td className={a.late ? 'bz-bad' : undefined}>{[a.due && dmTh(a.due), a.late && a.lateWord].filter(Boolean).join(' · ') || '—'}</td>
                    <td>{a.who || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="bz-m bz-m-act">
              {o.active.map((a) => (
                <div className="bz-ai" key={a.key}>
                  <div className="bz-m-h">
                    <button type="button" className="ex-name bz-name" onClick={() => onOpen(a.open)}>{a.name}</button>
                    <span className={'num t-sec' + (a.late ? ' bz-bad' : '')}>{a.late ? a.lateWord : a.due ? dmTh(a.due) : ''}</span>
                  </div>
                  <span className="t-sec">{[a.sub, a.step, a.who].filter(Boolean).join(' · ')}</span>
                  <span className={'ex-bar bz-thin' + (a.late ? ' late' : '')}><i style={{ width: `${Math.round(a.pct * 100)}%` }} /></span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <p className="ex-foot">
        นับจาก Sales Tracker งานที่ปรึกษา และคอร์สอบรม แต่ละงานนับครั้งเดียว · งานที่ไม่ได้ ({fmtN(o.lost)} งาน) ไม่นับรวม
        {hidden.length > 0 && ` · บัญชีนี้ยังไม่มีสิทธิ์ดู ${hidden.join(' และ ')} จึงไม่ได้นับ`}
      </p>
    </>
  );
}
