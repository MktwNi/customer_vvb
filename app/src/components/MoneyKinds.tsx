import { Fragment, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { Q_TH } from '../lib/cashUi';
import { fmtN } from '../lib/format';
import { KINDS, KIND_HOLDS, type InSum, type JobKind, type KindSum, type MoneyYear } from '../lib/money';
import { baht, brief, partsOf, servicesWords } from '../lib/moneyCards';
import { Icon } from './icons';

const pct = (x: number) => `${+(x * 100).toFixed(3)}%`;
/** Where the money of a kind is worked on. */
type Way = (k: JobKind) => { word: string; go: () => void } | null;

/**
 * Which of a few things has its tip open (`at`; `on(i)`: for the i-th of them, all inside `box`): the one a mouse is over, else the
 * one the keyboard stands on or a tap opened (`held`), which a mouse passing by leaves open. Escape closes it, as do a second tap
 * and a press anywhere else.
 */
function useTips<E extends HTMLElement>() {
  type Of = number | null;
  const box = useRef<E>(null), [{ over, held }, set] = useState<{ over: Of; held: Of }>({ over: null, held: null });
  const hold = (i: Of) => set((s) => ({ ...s, held: i })), mouse = (i: Of) => (ev: PointerEvent) => ev.pointerType === 'mouse' && set((s) => ({ ...s, over: i }));
  useEffect(() => {
    if (held == null) return;
    const off = (ev: Event) => !box.current?.contains(ev.target as Node) && hold(null);
    document.addEventListener('pointerdown', off, true);
    return () => document.removeEventListener('pointerdown', off, true);
  }, [held == null]);
  const on = (i: number) => ({
    onPointerEnter: mouse(i), onPointerLeave: mouse(null),
    // (a click of the mouse is no more than pointing)
    onClick: () => set((s) => (s.over == null ? { ...s, held: s.held === i ? null : i } : s)),
    onFocus: (ev: FocusEvent) => ev.target.matches(':focus-visible') && hold(i), onBlur: () => hold(null),
    onKeyDown: (ev: KeyboardEvent) => ev.key === 'Escape' && set({ over: null, held: null }),
  });
  return { box, at: over ?? held, on };
}

/**
 * The quarters, and in each a column for every kind side by side, to compare them by (owner, 29 Dec 2569, of a line a kind: "กราฟมันดูยาก
 * ไม่เข้าใจอ่ะครับ ผมว่าใช้แบบเดิมก็ดีน่ะครับที่เปรียบเทียบบริการให้เห็น"): what came in, and on it, paler, what is only planned. Each column has its
 * sum over it, in few figures; pointing at a quarter, a tap or the keyboard shows all of it, and it is said in words.
 */
function KindBars({ Y }: { Y: MoneyYear }) {
  const { be, kinds: K, total: T } = Y;
  const { box, at, on } = useTips<HTMLDivElement>();
  const top = Math.max(...KINDS.flatMap(({ k }) => K[k].quarters.map((q) => q.got + q.owed)));
  return (
    <div className="mo-ch" ref={box}>
      {Q_TH.map((months, i) => {
        const of = KINDS.map(({ k, name }) => ({ k, name, q: K[k].quarters[i], parts: partsOf(K[k].quarters[i]) })), all = T.quarters[i];
        const said = of.filter((x) => x.parts.length).map((x) => `${x.name} ${x.parts.map(([w, sum]) => `${w} ${baht(sum)}`).join(' ')}`).join(' | ');
        return (
          <div
            key={months} className={'mo-q' + (at === i ? ' on' : '')} role="img" tabIndex={0} aria-label={`ไตรมาส ${i + 1} ${months} ${be}: ${said || 'ไม่มีเงินเข้า'}`}
            {...on(i)}
          >
            <div className="mo-cols" aria-hidden="true">
              {of.map(({ k, q }) => (
                <span key={k} className={'mo-col k-' + k}>
                  {(q.got > 0 || q.owed > 0) && <em>{q.owed > 0 && <small>{q.got > 0 && '+'}{brief(q.owed)}</small>} {q.got > 0 && brief(q.got)}</em>}
                  {q.owed > 0 && <i className="plan" style={{ height: pct(q.owed / top) }} />}
                  {q.got > 0 && <i className="got" style={{ height: pct(q.got / top) }} />}
                </span>
              ))}
            </div>
            <div className="mo-qn" aria-hidden="true">ไตรมาส {i + 1} <b>{!all.got && all.owed > 0 && 'แผน '}{baht(all.got || all.owed)}</b></div>
            {at === i && (
              <div className={'cf-tip ' + (i < 2 ? 'r' : 'l')} aria-hidden="true">
                <span className="cf-tip-t">{months} {be}</span>
                {of.map(({ k, name, q, parts }) => (
                  <Fragment key={k}>
                    <span className="cf-tip-r"><i className={'mo-dot k-' + k} />{name} <b>{baht(q.got)}</b></span>
                    {parts.filter(([w]) => w !== 'รับแล้ว').map(([w, sum]) => <span key={w} className={'cf-tip-r in' + (w === 'เลยกำหนด' ? ' t-bad' : '')}>{w} <b>{baht(sum)}</b></span>)}
                  </Fragment>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Received in a quarter or in the year (`all`: in the year, or of all kinds); under it what of the plan is not in yet, and what of that is late by its own name. */
const Sum = ({ s, all }: { s: InSum; all?: boolean }) => (
  <dd className={s.got > 0 ? undefined : 'z'}>
    {baht(s.got)}
    {s.owed > 0 && (all || s.late < s.owed) && <> <small>แผน {baht(s.owed)}</small></>}
    {!all && s.late > 0 && <> <small className="t-bad">เลยกำหนด {baht(s.late)}</small></>}
  </dd>
);

/** The figures of the chart, for who wants them: the kinds by quarter and in the year, and all of them together. A name opens the services inside it, with the way on to where the money of that kind is worked on. */
export function KindTable({ Y, way }: { Y: MoneyYear; way: Way }) {
  const { kinds: K, total: T } = Y;
  const [open, setOpen] = useState<Partial<Record<JobKind, boolean>>>({});
  const sums = (s: KindSum, all?: boolean) => (
    <dl>
      {s.quarters.map((q, i) => <div key={i}><dt className="sr-only">ไตรมาส {i + 1} {Q_TH[i]}</dt> <Sum s={q} all={all} /></div>)}
      <div><dt className="sr-only">รับแล้วทั้งปี</dt> <Sum s={{ got: s.got, owed: s.late + s.wait, late: s.late }} all /></div>
    </dl>
  );
  const inside = (k: JobKind) => {
    const to = way(k), { svc } = K[k];
    return (
      <div className="mo-sv" id={`mo-sv-${k}`}>
        {svc.length > 0 && (
          <table>
            <thead><tr><th scope="col">บริการ</th><th scope="col">งาน</th><th scope="col">มูลค่างานที่ได้</th><th scope="col">รับแล้วในปีนี้</th></tr></thead>
            <tbody>{svc.map((x) => <tr key={x.name}><th scope="row">{x.name}</th><td>{fmtN(x.jobs)}</td><td>{baht(x.value)}</td><td>{baht(x.got)}</td></tr>)}</tbody>
          </table>
        )}
        {!svc.length && <p>ยังไม่มีงานที่ได้และเงินเข้าในปีนี้</p>}
        {to && <button type="button" className="btn xs" onClick={to.go}>{to.word}</button>}
      </div>
    );
  };
  return (
    <div className="mo-t">
      <div className="mo-hd" aria-hidden="true">{Q_TH.map((months, i) => <span key={months}>ไตรมาส {i + 1} <small>{months}</small></span>)}<span>รับแล้วทั้งปี</span></div>
      <ul>
        {KINDS.map(({ k, name }) => (
          <li className="mo-kr" key={k}>
            <div className="mo-kn">
              <h3><button type="button" aria-expanded={!!open[k]} aria-controls={open[k] ? `mo-sv-${k}` : undefined} onClick={() => setOpen({ ...open, [k]: !open[k] })}><i className={'mo-dot k-' + k} aria-hidden="true" />{name} <Icon name="down" size={16} /></button></h3>
              <p>{servicesWords(K[k].svc) || 'ยังไม่มีงานที่ได้ในปีนี้'}</p>
            </div>
            {sums(K[k])}
            {open[k] && inside(k)}
          </li>
        ))}
        <li className="mo-kr tot"><div className="mo-kn"><h3>รวมทุกประเภท</h3></div>{sums(T, true)}</li>
      </ul>
    </div>
  );
}

/** The money of the year by quarter and by kind of job: the columns, or the figures of them in a table. A year with nothing in yet has only a plan, and is called so. */
export function MoneyKinds({ Y, way }: { Y: MoneyYear; way: Way }) {
  const [table, setTable] = useState(false), { box, at, on } = useTips<HTMLSpanElement>(), help = at != null;
  const { total: T } = Y, plan = T.late + T.wait > 0;
  return (
    <section className="mo-card" aria-labelledby="mo-k-t">
      <div className="mo-h">
        <div className="mn-k-h">
          <h2 id="mo-k-t">{T.got > 0 || !plan ? 'เงินเข้ารายไตรมาส' : 'แผนรับเงินรายไตรมาส'}</h2>
          <span className="mn-help" ref={box} {...on(0)}>
            <button type="button" className="mn-help-b" aria-label="แต่ละประเภทรวมอะไรบ้าง" aria-expanded={help} aria-controls={help ? 'mn-help-t' : undefined}>?</button>
            <span id="mn-help-t" role="tooltip" className={'mn-help-t' + (help ? ' on' : '')}>
              {KINDS.map(({ k, name }) => <span key={k}><b>{name}</b> {KIND_HOLDS[k]}</span>)}
            </span>
          </span>
        </div>
        <button type="button" className="lnk" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'ดูเป็นกราฟ' : 'ดูเป็นตาราง'}</button>
      </div>
      {table ? <KindTable Y={Y} way={way} /> : T.got > 0 || plan ? (
        <>
          <div className="mo-lg" aria-hidden="true">{KINDS.map(({ k, name }) => <span key={k}><i className={'mo-dot k-' + k} />{name}</span>)} {plan && T.got > 0 && <small>สีอ่อนคือแผนรับเงิน</small>}</div>
          <KindBars Y={Y} />
        </>
      ) : <p className="mo-none">ยังไม่มีเงินเข้าและแผนรับเงินในปีนี้</p>}
    </section>
  );
}
