import { useId, type CSSProperties, type ReactNode } from 'react';
import { useApp, type UIState } from '../state';
import { dueBars, figEm, gotShare, owedAround, runningGot, undatedJobs, type DueBar } from '../lib/cashCards';
import { dayTh, nowSlot, payerName } from '../lib/cashUi';
import { netOf, type ExpKpis } from '../lib/expenseMoney';
import { fmtN } from '../lib/format';
import { cashTotal, fmtMoney, type CashKpis, type CashLine, type CashYear } from '../lib/sales';
import { shortName } from '../lib/salesUi';
import { softWave } from '../lib/softLine';
import { Bits } from './Bits';
import { Icon, type IconName } from './icons';

type Show = UIState['slCashShow'];
/** Whole baht: the satang are in the lists. */
const m0 = (n: number) => fmtMoney(Math.round(n)) || '0';
const at = (x: number, of: number) => `${+((x / of) * 100).toFixed(3)}%`;

// ------------------------------------------------------------------ what they draw (pictures of the figures beside them)

/** A soft line over its own light, stretched over its box; `stops`: the shades of the line from its start to its end. */
export function Soft({ cls, sums, of = sums.length, light, stops, children }: { cls: string; sums: number[]; /** the places there are: a line of fewer sums stops where they do */ of?: number; light: [string, number]; stops: [string, number][]; children: (at: (i: number) => CSSProperties) => ReactNode }) {
  const id = useId(), s = softWave(sums);
  return (
    <div className={cls} style={{ '--w': at(sums.length, of) } as CSSProperties} aria-hidden="true">
      <svg viewBox={`0 0 ${s.width} 100`} preserveAspectRatio="none">
        <defs>
          <linearGradient id={`${id}d`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100"><stop offset="0" stopColor={light[0]} stopOpacity={light[1]} /><stop offset="1" stopColor={light[0]} stopOpacity="0" /></linearGradient>
          <linearGradient id={`${id}l`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={s.width} y2="0">{stops.map(([c, o], i) => <stop key={i} offset={i / (stops.length - 1)} stopColor={c} stopOpacity={o} />)}</linearGradient>
        </defs>
        <path d={s.area} fill={`url(#${id}d)`} />
        <path className="cf-wl" d={s.line} stroke={`url(#${id}l)`} />
      </svg>
      {children((i) => ({ left: at(s.points[i].x, s.width), top: `${s.points[i].y}%` }))}
    </div>
  );
}

/** When what is owed comes in: a slim bar a month or a year, what of it is late in the late colour. */
function Bars({ bars }: { bars: DueBar[] }) {
  const top = Math.max(...bars.map((b) => b.amt));
  const said = bars.filter((b) => b.amt > 0).map((b) => `${b.name} ${m0(b.amt)}${b.late ? ` เลยกำหนด${b.late === b.amt ? '' : ' ' + m0(b.late)}` : ''}`).join(' | ');
  return (
    <div className={'cfk-bars' + (bars.length > 7 ? ' many' : '')} role="img" aria-label={`เงินที่ค้างจะเข้าเมื่อไร: ${said}`}>
      {bars.map((b) => (
        <span key={b.name} className={[b.year && 'y', b.late > 0 && b.late === b.amt && 'late'].filter(Boolean).join(' ') || undefined}>
          <i style={{ height: b.amt ? `max(8px,${at(b.amt, top)})` : 0 }}>{b.late > 0 && b.late < b.amt && <i style={{ height: at(b.late, b.amt) }} />}</i>
          <em>{b.label}</em>
        </span>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ the cards

/** One of the small ones. `press`: the whole card is the button (it lies under the words, so a link can stand among them). */
export function Small({ cls = '', icon, label, value, zero, aside, sub, press, children }: { cls?: string; icon: IconName; label: string; value: string; zero?: boolean; aside?: ReactNode; sub: ReactNode; press?: { on: boolean; word: string; go: () => void } | false; children?: ReactNode }) {
  return (
    <div className={'cfk-c' + cls + (press && press.on ? ' on' : '')}>
      {press && <button type="button" className="cfk-hit" aria-pressed={press.on} aria-label={`${label} ${value} บาท | ${press.word}`} title={press.word} onClick={press.go} />}
      <div className="cfk-w">
        <span className="cfk-l">{label}</span>
        <span className="cfk-i" aria-hidden="true"><Icon name={icon} /></span>
        <span className="cfk-r"><span className={'cfk-v' + (zero ? ' zero' : '')}>{value} <small>บาท</small></span>{aside}</span>
        <span className="cfk-s">{sub}</span>
      </div>
      {children}
    </div>
  );
}

/**
 * The year at the top of Cashflow (owner, 29 Dec 2569, on a drawing of the whole page: blue, and of the year's money "อยากให้
 * ตรงนี้เด่นๆกว่านี้ได้มั้ยครับ เพราะเป็นสิ่งที่ต้องการแสดงที่สุด"): one big card with the money of the year, how much of it is in, and the
 * wave of its months; beside it, received, owed, what has no date yet, and for those who see the jobs' expenses (`X`) what is
 * left after them. The sums are the page's own (sales cashKpis, expenseMoney expKpis); a small card narrows the list below to
 * its money, and what it draws is worked out in lib/cashCards.ts. `owed`: what is still to come in, of every year; `onUndated`:
 * to the jobs that need a date.
 */
export function CashCards({ K, Y, owed, X, year, today, own, checked, show, onShow, onUndated, onOut, goYear }: {
  K: CashKpis; Y: CashYear; owed: CashLine[]; X: ExpKpis | null; year: string; today: string;
  /** the year has jobs of its own */
  own: boolean;
  /** received lines accounting has confirmed */
  checked: number;
  show: Show; onShow: (s: Show) => void; onUndated: () => void; onOut: (f: 'all' | 'owed') => void; goYear: (y: string) => void;
}) {
  const { engine: e, set } = useApp();
  const from = Object.keys(K.from).sort(), now = nowSlot('m', year, today), total = m0(K.total);
  const run = runningGot(Y.months, year, today), bars = dueBars(owed, year), out = owedAround(owed, year);
  // whose money needs a date; what has come in without its day needs none, and is said apart (alone on the card: whose it is)
  const need = Y.undated.filter((l) => l.kind !== 'got'), came = Y.undated.filter((l) => l.kind === 'got').reduce((a, l) => a + l.amt, 0), jobs = undatedJobs(need.length ? need : Y.undated);
  /** A press picks the money of a card, the next one lets go of it. */
  const pick = (s: Exclude<Show, ''>, word: string) => ({ on: show === s, word, go: () => onShow(show === s ? '' : s) });
  const link = (text: string, sum: number, go: () => void, on?: boolean) => <button type="button" className="lnk" aria-pressed={on} onClick={go}>{text} <b>{m0(sum)}</b></button>;
  const paid = (text: string, sum: number, f: 'all' | 'owed') => (sum ? link(text, sum, () => onOut(f)) : `${text} 0`);
  const near = K.late > 0 || K.dueMonthN > 0;
  const mayPlan = (l: CashLine) => l.kind !== 'got' && e.canDeal('edit.pay', l.deal);
  const tile = (cls: string, sum: number, name: string, tip: string, go: (() => void) | null) => {
    const said = <><b>{m0(sum)}</b> <span>{name}</span></>;
    return go ? <button type="button" className={'cfk-tile' + cls} title={tip} onClick={go}>{said}</button> : <div className={'cfk-tile' + cls} title={tip}>{said}</div>;
  };
  /** A job's: it opens the job, at its plan where this account may set one. */
  const jobTile = (cls: string, { line, amt }: { line: CashLine; amt: number }) => {
    const plan = mayPlan(line), full = payerName(line), name = payerName(line, shortName);
    if (!e.can('view.sales')) return tile(cls, amt, name, full, null);
    return tile(cls, amt, name, `${full} | ${plan ? 'กำหนดวันรับ' : 'เปิดรายละเอียด'}`, () => set({ deal: line.deal.id, ...(plan ? { dpPlan: 'edit' as const } : {}) }));
  };
  const left = X && netOf(X.got, X.paid).pct;
  return (
    <section className={'cfk' + (X ? '' : ' three')} aria-label={`เงินของปี ${year}`}>
      <div className="cfk-g">
      <div className={'cfk-c big' + (K.total > 0 ? '' : ' none')}>
        <div className="cfk-w">
          <span className="cfk-l">เงินเข้าทั้งปี {year}</span>
          <span className="cfk-i" aria-hidden="true"><Icon name="baht" /></span>
          <span className="cfk-r"><span className="cfk-v" style={{ '--em': +figEm(total).toFixed(2) } as CSSProperties}>{total} <small>บาท</small></span></span>
          <span className="cfk-s">
            <Bits>
              {K.n > 0 && K.ownN === 0 ? `มาจากงานปี ${from.join(' และ ')} ทั้งหมด` : ''}
              {!K.n ? 'ยังไม่มีงวดเงินในปีนี้' : K.ownN === 0 ? `${fmtN(K.n)} งวด` : `ทั้งหมด ${fmtN(K.n)} งวด`}
            </Bits>
          </span>
        </div>
        {K.total > 0 && (
          <>
            <Soft cls="cfk-wave" sums={Y.months.map(cashTotal)} light={['#fff', 0.3]} stops={[['#fff', 0.25], ['#fff', 0.8], ['#fff', 1]]}>
              {(p) => now >= 0 && <i className="cfk-now" style={p(now)} />}
            </Soft>
            <div className="cfk-p">
              <span>รับแล้ว <b>{gotShare(K.got, K.total)}%</b></span> <span>ค้างรับ <b>{m0(K.owed)}</b></span>
              <i className="cfk-line" aria-hidden="true"><i style={{ width: at(K.got, K.total) }} /></i>
            </div>
          </>
        )}
      </div>
      <Small icon="download" label="รับแล้ว" value={m0(K.got)} zero={!K.got} press={K.got > 0 && pick('got', 'ดูเฉพาะรายการที่รับแล้ว')}
        sub={K.gotN ? <Bits>{`${fmtN(K.gotN)} รายการ`}{`บัญชีตรวจแล้ว ${fmtN(checked)}`}</Bits> : 'ยังไม่มีเงินเข้าในปีนี้'}>
        {K.got > 0 && (
          <Soft cls="cfk-run" sums={run} of={12} light={['#4B79E6', 0.3]} stops={[['#A9C1F6', 1], ['#1F5BD8', 1]]}>
            {(p) => run.map((_, i) => <i key={i} className="cfk-dot" style={p(i)} />)}
          </Soft>
        )}
      </Small>
      <Small cls=" owed" icon="alert" label="ค้างรับในปีนี้" value={m0(K.owed)} zero={!K.owed} press={K.owed > 0 && pick('owed', 'ดูเฉพาะงวดที่ยังไม่ได้รับ')}
        sub={
          <Bits>
            {K.late > 0 && <span className="t-bad">{link('เลยกำหนด', K.late, () => onShow(show === 'late' ? '' : 'late'), show === 'late')}</span>}
            {out.before > 0 && <span className="t-bad">{link(`ปี ${out.years.length > 1 ? out.years[0] + '-' : ''}${out.years.at(-1)} ยังค้าง`, out.before, () => goYear(out.years.at(-1)!))}</span>}
            {K.dueMonthN > 0 && `ถึงกำหนดเดือนนี้ ${m0(K.dueMonth)}`}
            {!K.owed && 'ไม่มียอดค้างในปีนี้'}
            {out.after > 0 && `ปีถัดไปอีก ${m0(out.after)}`}
            {K.owedN > 0 && !near && `${fmtN(K.owedN)} งวด`}
            {K.owedN > 0 && !near && `${K.owedN > 1 ? 'งวดแรก' : 'ครบกำหนด'} ${dayTh(K.firstDue)}`}
          </Bits>
        }>
        {bars.length > 0 && <Bars bars={bars} />}
      </Small>
      <Small cls={' und' + (show === 'undated' ? ' on' : '')} icon="plan" label="ยังไม่กำหนดวันรับ" value={m0(K.undated)} zero={!K.undated}
        aside={jobs.length > 0 && <button type="button" className="cfk-go" onClick={onUndated}>{need.some(mayPlan) ? 'กำหนดวันรับ' : 'ดูรายการ'}</button>}
        sub={jobs.length ? <Bits>{`${fmtN(K.undatedDeals)} งาน`}{'ไม่อยู่ในยอดปี'}{came > 0 && link('รับแล้วแต่ไม่มีวันที่', came, () => onShow(show === 'undated' ? '' : 'undated'), show === 'undated')}</Bits> : own ? `งานปี ${year} มีวันรับครบแล้ว` : `ยังไม่มีงานของปี ${year}`}>
        {jobs.length > 0 && (
          <div className="cfk-tiles">
            {jobTile(' on', jobs[0])}
            {jobs.length === 2 && jobTile('', jobs[1])}
            {jobs.length > 2 && tile('', jobs.slice(1).reduce((a, j) => a + j.amt, 0), `อีก ${fmtN(jobs.length - 1)} งาน`, 'ดูรายการที่ยังไม่กำหนดวันรับ', onUndated)}
          </div>
        )}
      </Small>
      {X && (
        <Small cls=" net" icon="wallet" label="คงเหลือสุทธิ" value={m0(X.net)} zero={!X.net} sub={<Bits>{<>เงินออก {paid('จ่ายแล้ว', X.paid, 'all')}</>}{paid('ค้างจ่าย', X.unpaid, 'owed')}</Bits>}>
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
