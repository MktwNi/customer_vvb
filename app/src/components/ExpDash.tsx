import { useState, type ReactNode } from 'react';
import { fmtN, shareTh } from '../lib/format';
import { fmtMoney, type CashLine, type CashYear, type SalesFilterIn, type SalesState } from '../lib/sales';
import { Q_TH } from '../lib/cashUi';
import { periodRange, unitsOf, type CommPeriod, type UnitCtx } from '../lib/contrib';
import { expByCat, expIn, expView, expYear, netQuarters, pctWord, topCats, unitNets, type NetRow } from '../lib/expenseMoney';
import { Fold } from './DashCash';

/**
 * "ค่าใช้จ่ายและคงเหลือ" (job expenses, for those who see them): a row of สรุปผู้บริหาร with what is left of the year's
 * money, opening to each calendar quarter's money received, expenses paid, and what is left (and its share of the money
 * received, a row of its own), the top categories of the period picked, and with ดูค่าคอมมิชชั่น and units set up the same
 * by unit (a job's expenses split like its income, lib/contrib). Received money on the day it came in, expenses on the
 * day they were paid; unpaid bills ("ค้างจ่าย") are said apart and never taken off. The money in is the quarter strip's
 * (the same lines, the page's filter).
 */

const m0 = (n: number) => fmtMoney(Math.round(n)) || '0';
const z = (n: number) => (n ? m0(n) : <span className="z">—</span>);
const OPTS: [CommPeriod, string, string][] = [[0, 'ไตรมาส 1', '1'], [1, 'ไตรมาส 2', '2'], [2, 'ไตรมาส 3', '3'], [3, 'ไตรมาส 4', '4'], ['year', 'ทั้งปี', 'ทั้งปี']];

export function ExpNetFold({ S, lines, Y, F, year, today, now, pick, ctx, units, onCashTab }: {
  S: SalesState;
  /** the page's money in (its filter): the quarter strip's lines */
  lines: CashLine[];
  Y: Pick<CashYear, 'quarters' | 'totals'>;
  /** the page's filter (the deals the money comes from; its dates are the period's) */
  F: SalesFilterIn;
  year: string; today: string;
  /** this quarter (0–3, -1 another year) and the one picked in ช่วงเวลา (-1 none) */
  now: number; pick: number;
  ctx: UnitCtx;
  /** by unit (ดูค่าคอมมิชชั่น / สัดส่วนรายได้, and units set up) */
  units: boolean;
  onCashTab?: () => void;
}) {
  const xs = expView(S, F, today);
  const X = expYear(xs, year);
  const N = netQuarters(Y, X);
  const key = `${year}|${pick}`;
  const [at, setAt] = useState(key);
  const [p, setP] = useState<CommPeriod>(pick >= 0 ? pick : 'year');
  if (at !== key) {
    setAt(key);
    setP(pick >= 0 ? pick : 'year');
  }
  const r = periodRange(year, p);
  const period = p === 'year' ? `ทั้งปี ${year}` : `ไตรมาส ${p + 1} ${Q_TH[p]} ${year}`;
  const cats = topCats(expByCat(xs, r), 5);
  const inP = expIn(xs, r);
  const max = Math.max(1, ...cats.map((c) => c.amt));
  const un = units && unitsOf(ctx, true).length ? unitNets(ctx, lines, xs, r) : null;
  const Yr = N.year;
  const net = (x: NetRow) => (x.got || x.paid ? m0(x.net) : <span className="z">—</span>);
  const left = (x: NetRow) => (x.pct == null ? <span className="z">—</span> : pctWord(x.pct));
  const row = (label: string, f: (x: NetRow) => ReactNode, cls = '') => (
    <tr className={cls}>
      <td>{label}</td>
      {N.q.map((x, i) => <td key={i}>{f(x)}</td>)}
      <td>{f(Yr)}</td>
    </tr>
  );
  return (
    <Fold title="ค่าใช้จ่ายและคงเหลือ" sub="เงินที่รับแล้ว หักค่าใช้จ่ายที่จ่ายแล้ว ยอดรวม VAT" value={m0(Yr.net)} label={`บาท คงเหลือทั้งปี ${year}`}>
      <div className="bz-2">
        <div>
          <p className="bz-cap">รายไตรมาส<span className="t-sec">เงินเข้านับตามวันที่รับ ค่าใช้จ่ายนับตามวันที่จ่าย</span></p>
          <table className="qt qt-wide xo-qt">
            <thead><tr><th /><th>ไตรมาส 1</th><th>ไตรมาส 2</th><th>ไตรมาส 3</th><th>ไตรมาส 4</th><th>ทั้งปี</th></tr></thead>
            <tbody>
              {row('รับแล้ว', (x) => z(x.got))}
              {row('ค่าใช้จ่าย', (x) => z(x.paid))}
              {row('คงเหลือ', net, 'sum')}
              {row('เหลือกี่ % ของที่รับ', left, 'xo-of')}
              {Yr.unpaid > 0 && row('ค้างจ่าย (ยังไม่หัก)', (x) => z(x.unpaid), 'xo-of')}
            </tbody>
          </table>
          <table className="qt qt-narrow xo-qt">
            <thead><tr><th>ไตรมาส</th><th>รับแล้ว</th><th>ค่าใช้จ่าย</th><th>คงเหลือ และ % ของที่รับ</th></tr></thead>
            <tbody>
              {[...N.q, Yr].map((x, i) => (
                <tr key={i} className={i === 4 ? 'sum' : i === now ? 'now' : undefined}>
                  <td>{i === 4 ? 'ทั้งปี' : <>ไตรมาส {i + 1}<small className="qn">{Q_TH[i]}</small></>}</td>
                  <td>{z(x.got)}</td>
                  <td>{z(x.paid)}{x.unpaid > 0 && <small className="xo-due">ค้างจ่าย {m0(x.unpaid)}</small>}</td>
                  <td>{net(x)}{x.pct != null && <small className="xo-due">{pctWord(x.pct)}</small>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {onCashTab && <button type="button" className="lnk" onClick={onCashTab}>ดูรายการเงินออกใน Cashflow</button>}
        </div>
        <div>
          <div className="seg cm-seg" role="group" aria-label="ช่วงของหมวดค่าใช้จ่าย">
            <span className="cm-seg-l" aria-hidden="true">ไตรมาส</span>
            {OPTS.map(([k, lg, sm]) => (
              <button key={String(k)} type="button" aria-pressed={p === k} onClick={() => setP(k)} aria-label={lg}>
                <span className="lg">{lg}</span>
                <span className="sm">{sm}</span>
              </button>
            ))}
          </div>
          <p className="bz-cap">ค่าใช้จ่ายตามหมวด {period}<span className="t-sec">{inP.paidN ? `${fmtN(inP.paidN)} รายการ จาก ${fmtN(inP.deals)} งาน` : 'ยังไม่มีค่าใช้จ่ายที่จ่ายในช่วงนี้'}</span></p>
          {cats.length > 0 && (
            // the amount and its share each in a column of its own, under its word
            <table className="qt xo-cats">
              <thead><tr><th>หมวด</th><th className="xo-b" aria-hidden="true" /><th>จ่ายแล้ว (บาท)</th><th>สัดส่วน</th></tr></thead>
              <tbody>
                {cats.map((c) => (
                  <tr key={c.key}>
                    <td title={c.c}>{c.c}</td>
                    <td className="xo-b" aria-hidden="true"><span className="ex-bar bz-thin"><i style={{ width: `${Math.max(2, (c.amt / max) * 100)}%` }} /></span></td>
                    <td>{m0(c.amt)}</td>
                    <td>{shareTh(c.pct / 100)}</td>
                  </tr>
                ))}
                <tr className="sum"><td>รวม</td><td className="xo-b" aria-hidden="true" /><td>{m0(inP.paid)}</td><td>100%</td></tr>
              </tbody>
            </table>
          )}
          {un && un.length > 0 && (
            <>
              <p className="bz-cap">ตามหน่วยงาน {period}<span className="t-sec">แบ่งค่าใช้จ่ายตามสัดส่วนรายได้ของงาน</span></p>
              <table className="qt xo-ut">
                <thead><tr><th>หน่วยงาน</th><th>รับแล้ว</th><th>ค่าใช้จ่าย</th><th className="xo-net">คงเหลือ</th><th className="xo-pc">% ของที่รับ</th></tr></thead>
                <tbody>
                  {un.map((u) => (
                    <tr key={u.u || '-'}>
                      <td title={u.n}>{u.n}</td>
                      <td>{z(u.got)}</td>
                      <td>{z(u.paid)}</td>
                      <td className="xo-net">{net(u)}</td>
                      <td className="xo-pc">{left(u)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      </div>
    </Fold>
  );
}
