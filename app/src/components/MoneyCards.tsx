import type { CSSProperties } from 'react';
import { figEm, owedAround } from '../lib/cashCards';
import { dayTh } from '../lib/cashUi';
import { netOf } from '../lib/expenseMoney';
import { fmtN } from '../lib/format';
import { KINDS, owedOf, type lastWon, type MoneyYear } from '../lib/money';
import { baht, comingBars, dueSoon, risen, SOON_DAYS, type SoonBar } from '../lib/moneyCards';
import { Bits } from './Bits';
import { Small, Soft } from './CashCards';
import { Icon } from './icons';

const pct = (x: number) => `${+(x * 100).toFixed(3)}%`;

/** One line in its parts, each as long as its share: [what it looks like (money.css), how much]. */
const Line = ({ parts }: { parts: [string, number][] }) => (
  <div className="mo-line" aria-hidden="true">{parts.map(([cls, sum]) => sum > 0 && <i key={cls} className={cls} style={{ flex: sum }} />)}</div>
);

/** When the plan brings the money still to come, in the slim bars of Cashflow's cards; what of a bar is due soon in the deeper blue. */
function Coming({ bars }: { bars: SoonBar[] }) {
  const top = Math.max(...bars.map((b) => b.amt));
  const said = bars.filter((b) => b.amt > 0).map((b) => `${b.name} ${baht(b.amt)}${b.soon > 0 && b.soon < b.amt ? ` ใน ${SOON_DAYS} วัน ${baht(b.soon)}` : ''}`).join(' | ');
  return (
    <div className={'cfk-bars' + (bars.length > 7 ? ' many' : '')} role="img" aria-label={`แผนรับเงินที่จะถึงกำหนด: ${said}`}>
      {bars.map((b) => (
        <span key={b.name} className={b.year && 'y'}>
          <i style={{ height: b.amt ? `max(8px,${pct(b.amt / top)})` : 0 }}>{b.soon > 0 && <i style={{ height: pct(b.soon / b.amt) }} />}</i>
          <em>{b.label}</em>
        </span>
      ))}
    </div>
  );
}

/**
 * The year at the top of ภาพรวม (owner, 29 Dec 2569, of the page beside Cashflow: "ภาพรวมปรับหน่อยน่ะครับ กลายเป็นไม่ค่อยสวยไปเลย"), in the
 * look of Cashflow's cards: one big card with the value of the jobs won and the three kinds it is made of; beside it what has
 * come in, what is still owed, what is due soon, and for those who see the jobs' expenses (`exp`) what is left after them. The
 * sums are lib/money.ts's; only money really received is called received, the rest is the plan (Cashflow's words). `before`:
 * the last year jobs were won in, for a year that has none yet; `goYear`: to that year, or to one that still owes.
 */
export function MoneyCards({ Y, before, today, exp, goYear }: { Y: MoneyYear; before: ReturnType<typeof lastWon>; today: string; exp: boolean; goYear: (y: string) => void }) {
  const { be, total: T, kinds: K } = Y, value = baht(T.value);
  const run = T.got > 0 ? risen(T.months, be, today) : [];
  const owed = owedOf(T), old = owedAround(Y.owed, be), last = old.years.at(-1);
  const { soon, next } = dueSoon(Y.owed, today), bars = comingBars(Y.owed, today);
  const { net, pct: left } = netOf(T.got, T.exp);
  return (
    <section className={'cfk' + (exp ? '' : ' three')} aria-label={`เงินของปี ${be}`}>
      <div className="cfk-g">
        <div className="cfk-c big">
          <div className="cfk-w">
            <span className="cfk-l">มูลค่างานที่ได้ ปี {be}</span>
            <span className="cfk-i" aria-hidden="true"><Icon name="briefcase" /></span>
            <span className="cfk-r"><span className="cfk-v" style={{ '--em': +figEm(value).toFixed(2) } as CSSProperties}>{value} <small>บาท</small></span></span>
            <span className="cfk-s">{T.jobs ? `${fmtN(T.jobs)} งาน` : 'ยังไม่มีงานที่ได้ในปีนี้'}</span>
          </div>
          {T.jobs > 0 ? (
            <div className="mo-of">
              {T.value > 0 && <Line parts={KINDS.map(({ k }) => ['k-' + k, K[k].value])} />}
              <ul>
                {KINDS.map(({ k, name }) => <li key={k}><span><i className={'mo-dot k-' + k} aria-hidden="true" />{name}</span> <b>{baht(K[k].value)}</b> <small>{fmtN(K[k].jobs)} งาน</small></li>)}
              </ul>
            </div>
          ) : before && (
            <div className="mo-of mo-prev">
              <p>ปี {before.be} ได้งาน <b>{baht(before.value)} <small>บาท</small></b> {fmtN(before.jobs)} งาน</p>
              <button type="button" onClick={() => goYear(before.be)}>ดูปี {before.be}</button>
            </div>
          )}
        </div>
        <Small icon="download" label={`รับแล้ว ปี ${be}`} value={baht(T.got)} zero={!T.got} sub={Y.gotN ? `${fmtN(Y.gotN)} งวด` : 'ยังไม่มีเงินเข้าในปีนี้'}>
          {run.length > 0 && (
            <Soft cls="cfk-run" sums={run} of={12} light={['#4B79E6', 0.3]} stops={[['#A9C1F6', 1], ['#1F5BD8', 1]]}>
              {(p) => run.map((_, i) => <i key={i} className="cfk-dot" style={p(i)} />)}
            </Soft>
          )}
        </Small>
        <Small cls=" owed" icon="alert" label={`ค้างรับ ปี ${be}`} value={baht(owed)} zero={!owed}
          sub={
            <Bits>
              {T.late > 0 && <span className="t-bad">เลยกำหนด {baht(T.late)}</span>}
              {last && <span className="t-bad"><button type="button" className="lnk" onClick={() => goYear(last)}>ปี {old.years.length > 1 ? old.years[0] + '-' : ''}{last} ยังค้าง <b>{baht(old.before)}</b></button></span>}
              {!T.late && !last && (owed ? 'ยังไม่มีงวดที่เลยกำหนด' : 'ไม่มียอดค้างรับในปีนี้')}
            </Bits>
          }>
          {owed > 0 && (
            <div className="cfk-p">
              {T.wait > 0 && <span>รอรับตามแผน <b>{baht(T.wait)}</b></span>} {T.undated > 0 && <span>ยังไม่กำหนดวันรับ <b>{baht(T.undated)}</b></span>}
              <Line parts={[['late', T.late], ['wait', T.wait], ['undated', T.undated]]} />
            </div>
          )}
        </Small>
        <Small icon="plan" label={`ถึงกำหนดใน ${SOON_DAYS} วัน`} value={baht(soon.sum)} zero={!soon.n}
          sub={
            <Bits>
              {soon.n > 0 && `${fmtN(soon.n)} งวด`}
              {soon.n > 0 && `${soon.n > 1 ? 'งวดแรก' : 'ครบกำหนด'} ${dayTh(soon.day)}`}
              {!soon.n && next && `งวดถัดไป ${dayTh(next.day)}`}
              {!soon.n && next && `${baht(next.sum)} บาท`}
              {!soon.n && !next && 'ไม่มีงวดที่รอรับ'}
            </Bits>
          }>
          {bars.length > 0 && <Coming bars={bars} />}
        </Small>
        {exp && (
          <Small cls=" net" icon="wallet" label="คงเหลือหลังหักค่าใช้จ่าย" value={baht(net)} zero={!net} sub={`ค่าใช้จ่ายที่จ่ายแล้ว ${baht(T.exp)}`}>
            <div className="cfk-p">
              <span>{left == null ? 'ยังไม่มีเงินเข้าในปีนี้' : left < 0 ? 'จ่ายมากกว่าเงินที่รับ' : <>เหลือ <b>{left}%</b> ของเงินที่รับ</>}</span>
              {left != null && <i className="cfk-line" aria-hidden="true"><i style={{ width: `${Math.max(0, left)}%` }} /></i>}
            </div>
          </Small>
        )}
      </div>
    </section>
  );
}
