import { useId, type CSSProperties, type ReactNode } from 'react';
import { useApp, type UIState } from '../state';
import { figEm, gotLine, gotShare, planMonths, undatedJobs, type PlanMonth } from '../lib/cashCards';
import { dayTh, nowSlot, payerName } from '../lib/cashUi';
import { netOf, type ExpKpis } from '../lib/expenseMoney';
import { fmtN } from '../lib/format';
import { fmtMoney, wholeBaht as m0, type CashKpis, type CashLine, type CashYear } from '../lib/sales';
import { shortName } from '../lib/salesUi';
import { softWave } from '../lib/softLine';
import { Bits } from './Bits';
import { Wave } from './CashChart';
import { Icon, type IconName } from './icons';
import { Scroller } from './Scroller';

type Show = UIState['slCashShow'];
const at = (x: number, of: number) => `${+((x / of) * 100).toFixed(3)}%`;

// ------------------------------------------------------------------ what they draw (pictures of the figures beside them)

/** A soft line over its own light, stretched over its box; `stops`: the shades of the line from its start to its end. */
export function Soft({ cls, sums, of = sums.length, top, light, stops, children }: { cls: string; sums: number[]; /** the places there are: a line of fewer sums stops where they do */ of?: number; /** the sum that reaches the top; without it the largest */ top?: number; light: [string, number]; stops: [string, number][]; children?: (at: (i: number) => CSSProperties) => ReactNode }) {
  const id = useId(), s = softWave(sums, top);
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
      {children?.((i) => ({ left: at(s.points[i].x, s.width), top: `${s.points[i].y}%` }))}
    </div>
  );
}

/** When the plan is due: the line of the chart below (CashChart.tsx) for these months alone, a name under those with money. */
function Plan({ months }: { months: PlanMonth[] }) {
  const said = months.filter((m) => m.amt > 0).map((m) => `${m.name} ${m0(m.amt)}${m.late ? ` เลยกำหนด${m.late === m.amt ? '' : ' ' + m0(m.late)}` : ''}`).join(' | ');
  return (
    <div className="cfk-when" role="img" aria-label={`แผนรับเงิน: ${said}`}>
      <Wave of="plan" sums={months.map((m) => m.amt)} kinds={months.map((m) => (m.late ? 'late' : m.amt ? 'wait' : ''))} />
      <div className="cfk-mo" aria-hidden="true">
        {months.map((m) => <span key={m.name}>{m.label && <em className={[m.late && 'late', m.close && 'close'].filter(Boolean).join(' ') || undefined}>{m.label}</em>}</span>)}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the cards

type Press = { on: boolean; word: string; go: () => void } | false;
/** What makes a whole card a button: it lies under the words, so a link can stand among them. */
const Hit = ({ press, says }: { press?: Press; says: string }) => press ? <button type="button" className="cfk-hit" aria-pressed={press.on} aria-label={`${says} บาท | ${press.word}`} title={press.word} onClick={press.go} /> : null;

/** One of the small ones. `press`: the whole card is the button. */
export function Small({ cls = '', icon, label, value, zero, aside, sub, press, children }: { cls?: string; icon: IconName; label: string; value: string; zero?: boolean; aside?: ReactNode; sub: ReactNode; press?: Press; children?: ReactNode }) {
  return (
    <div className={'cfk-c' + cls + (press && press.on ? ' on' : '')}>
      <Hit press={press} says={`${label} ${value}`} />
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
 * ตรงนี้เด่นๆกว่านี้ได้มั้ยครับ เพราะเป็นสิ่งที่ต้องการแสดงที่สุด"): one big card with the money that has come in, and no other ("มันไม่ควรเป็นเงินเข้ามั้ย
 * อ่ะครับเพราะมันยังไม่ได้ … เป็นแค่แผนในการรับ"). What has not is owed, and it stands beside it: the plan (what has a day it is due,
 * late or still to come), and what has no date yet, in a list of whose it is. The two of them are the ค้างรับ of the big card,
 * which is the sum of the panel under the cards ("ทำไมยอดค้างรับไม่เท่ากันอ่ะครับ"). For those who see the jobs' expenses (`X`) also
 * what is left after them. The sums are the page's own (sales cashKpis, expenseMoney expKpis); a card narrows the list below to
 * its money, and what it draws is worked out in lib/cashCards.ts. `others`: what the other years are still to bring, as the panel
 * says it (lib/owed otherYears); `onUndated`: to the jobs that need a date.
 */
export function CashCards({ K, Y, others, X, year, today, own, filtered, checked, show, onShow, onUndated, onOut, goYear }: {
  K: CashKpis; Y: CashYear; others: { year: string; owed: number }[]; X: ExpKpis | null; year: string; today: string;
  /** the year has jobs of its own; through the page's filter, when it has one: among those it lets through */
  own: boolean; filtered: boolean;
  /** received lines accounting has confirmed */
  checked: number;
  show: Show; onShow: (s: Show) => void; onUndated: () => void; onOut: (f: 'all' | 'owed') => void; goYear: (y: string) => void;
}) {
  const { engine: e, set } = useApp();
  const now = nowSlot('m', year, today), got = m0(K.got);
  const wave = gotLine(Y.months, year, today), plan = planMonths(Y.months, year);
  const past = others.filter((o) => o.year < year), next = others.filter((o) => o.year > year), sumOf = (os: typeof others) => os.reduce((a, o) => a + o.owed, 0);
  const span = (os: typeof others) => `ปี ${os.length > 1 ? os[0].year + '-' : ''}${os.at(-1)!.year}`;
  // whose money needs a date (what has come in without its day needs none, is owed by nobody, and is said apart)
  const jobs = undatedJobs(Y.undated), owes = K.plan + K.undated, all = K.got + owes;
  /** A press picks the money of a card, the next one lets go of it. */
  const pick = (s: Exclude<Show, ''>, word: string) => ({ on: show === s, word, go: () => onShow(show === s ? '' : s) });
  const link = (text: string, sum: number, go: () => void, on?: boolean) => <button type="button" className="lnk" aria-pressed={on} onClick={go}>{text} <b>{m0(sum)}</b></button>;
  const paid = (text: string, sum: number, f: 'all' | 'owed') => (sum ? link(text, sum, () => onOut(f)) : `${text} 0`);
  const near = K.late > 0 || K.dueMonthN > 0, gotIn = K.got > 0 && pick('got', 'ดูเฉพาะรายการที่รับแล้ว');
  const mayPlan = (l: CashLine) => e.canDeal('edit.pay', l.deal);
  /** A job without a date: it opens the job, at its plan where this account may set one. */
  const row = ({ line, amt }: { line: CashLine; amt: number }) => {
    const may = mayPlan(line), full = payerName(line), said = <><span>{payerName(line, shortName)}</span> <b>{fmtMoney(amt)}</b></>;
    return (
      <div key={line.deal.id} role="listitem">
        {e.can('view.sales') ? <button type="button" className="cfk-u" title={`${full} | ${may ? 'กำหนดวันรับ' : 'เปิดรายละเอียด'}`} onClick={() => set({ deal: line.deal.id, ...(may ? { dpPlan: 'edit' as const } : {}) })}>{said}</button> : <div className="cfk-u" title={full}>{said}</div>}
      </div>
    );
  };
  const left = X && netOf(X.got, X.paid).pct;
  return (
    <section className={'cfk' + (X ? '' : ' three')} aria-label={`เงินของปี ${year}`}>
      <div className="cfk-g">
      <div className={'cfk-c big' + (all <= 0 ? ' none' : wave.length ? '' : ' flat') + (gotIn && gotIn.on ? ' on' : '')}>
        <Hit press={gotIn} says={`เงินเข้าปี ${year} ${got}`} />
        <div className="cfk-w">
          <span className="cfk-l">เงินเข้าปี {year}</span>
          <span className="cfk-i" aria-hidden="true"><Icon name="baht" /></span>
          <span className="cfk-r"><span className="cfk-v" style={{ '--em': +figEm(got).toFixed(2) } as CSSProperties}>{got} <small>บาท</small></span></span>
          <span className="cfk-s">{K.gotN ? <Bits>{`${fmtN(K.gotN)} รายการ`}{`บัญชีตรวจแล้ว ${fmtN(checked)}`}</Bits> : 'ยังไม่มีเงินเข้าในปีนี้'}</span>
        </div>
        {wave.length > 0 && (
          <Soft cls="cfk-wave" sums={wave} of={12} light={['#fff', 0.3]} stops={[['#fff', 0.45], ['#fff', 0.9], ['#fff', 1]]}>
            {(p) => now >= 0 && <i className="cfk-now" style={p(now)} />}
          </Soft>
        )}
        {all > 0 && (
          <div className="cfk-p">
            <span>รับแล้ว <b>{gotShare(K.got, all)}%</b></span> <span>ค้างรับ <b>{m0(owes)}</b></span>
            <i className="cfk-line" aria-hidden="true"><i style={{ width: at(K.got, all) }} /></i>
          </div>
        )}
      </div>
      <Small cls=" plan" icon="plan" label={`แผนรับเงินปี ${year}`} value={m0(K.plan)} zero={!K.plan} press={K.plan > 0 && pick('owed', 'ดูเฉพาะงวดที่ยังไม่ได้รับ')}
        sub={
          <>
            <Bits>
              {K.planN > 0 && `ยังไม่ได้รับ ${fmtN(K.planN)} งวด`}
              {K.late > 0 && <span className="t-bad">{link('เลยกำหนด', K.late, () => onShow(show === 'late' ? '' : 'late'), show === 'late')}</span>}
              {K.dueMonthN > 0 && `ถึงกำหนดเดือนนี้ ${m0(K.dueMonth)}`}
              {K.planN > 0 && !near && `${K.planN > 1 ? 'เริ่ม' : 'ครบกำหนด'} ${dayTh(K.firstDue)}`}
              {!K.plan && 'ไม่มีงวดที่รอรับในปีนี้'}
            </Bits>
            {others.length > 0 && (
              <Bits>
                {past.length > 0 && link(`${span(past)} ค้างรับ`, sumOf(past), () => goYear(past.at(-1)!.year))}
                {next.length > 0 && `${span(next)} อีก ${m0(sumOf(next))}`}
              </Bits>
            )}
          </>
        }>
        {plan.length > 0 && <Plan months={plan} />}
      </Small>
      <Small cls={' und' + (show === 'undated' || show === 'noday' ? ' on' : '')} icon="alert" label="ยังไม่กำหนดวันรับ" value={m0(K.undated)} zero={!K.undated}
        aside={jobs.length > 0 && <button type="button" className="cfk-go" onClick={onUndated}>{Y.undated.some(mayPlan) ? 'กำหนดวันรับ' : 'ดูรายการ'}</button>}
        sub={
          <Bits>
            {jobs.length > 0 && `${fmtN(jobs.length)} งาน`}
            {jobs.length > 0 && 'ยังไม่อยู่ในแผนรับเงิน'}
            {K.gotNoDay > 0 && link('รับแล้วแต่ไม่มีวันที่', K.gotNoDay, () => onShow(show === 'noday' ? '' : 'noday'), show === 'noday')}
            {!jobs.length && !K.gotNoDay && (own ? `งานปี ${year} ${filtered ? 'ตามตัวกรอง' : ''}มีวันรับครบแล้ว` : filtered ? `ไม่มีงานปี ${year} ตามตัวกรอง` : `ยังไม่มีงานของปี ${year}`)}
          </Bits>
        }>
        {jobs.length > 0 && <Scroller key={year} cls="cfk-us" still={!e.can('view.sales')} role="list" aria-label="งานที่ยังไม่กำหนดวันรับ">{jobs.map(row)}</Scroller>}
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
