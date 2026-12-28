import { useId, useState, type CSSProperties } from 'react';
import { netOf } from '../lib/expenseMoney';
import { TH_M } from '../lib/format';
import { cashTotal, fmtMoney, type CashSum } from '../lib/sales';
import { MONTHS_TH, Q_TH, compactBaht, moneyTicks, slotsAt } from '../lib/cashUi';
import { softLine } from '../lib/softLine';
import { LineShade, VeilShade } from './SoftShades';

/** The three parts of a bar, bottom up: received (brand), late (the reserved late colour), still to come
 *  (the light fill with a brand outline). */
const PARTS: { k: 'got' | 'late' | 'wait'; label: string }[] = [
  { k: 'got', label: 'รับแล้ว' },
  { k: 'late', label: 'เลยกำหนด' },
  { k: 'wait', label: 'รอรับ' },
];
/** The legend: the line first, then the parts of a bar. The colour is never the only cue (each part has its word, every
 *  bar its total, the list below). `out`: the money out under the base line too (job expenses, for those who see them). */
export function CashKey({ out }: { out?: boolean }) {
  return (
    <div className="cf-key" aria-hidden="true">
      <span><i className="cf-sw ln" />{out ? 'เงินเข้ารวม' : 'ยอดรวม'}</span>
      {PARTS.map((p) => <span key={p.k}><i className={'cf-sw ' + p.k} />{p.label}</span>)}
      {out && OUT_PARTS.map((p) => <span key={p.k}><i className={'cf-sw ' + p.cls} />{p.label}</span>)}
    </div>
  );
}
/** Money out of a slot (job expenses, lib/expenseMoney.ts): paid in it, and bills dated in it not paid yet. */
export interface OutSum { paid: number; unpaid: number }
/** The two parts of the money out, from the base line down: paid (the calm out colour), not paid yet (its
 *  light fill with an outline, as รอรับ). Never red: red is late money. */
const OUT_PARTS: { k: keyof OutSum; cls: string; label: string }[] = [
  { k: 'paid', cls: 'xpaid', label: 'เงินออก จ่ายแล้ว' },
  { k: 'unpaid', cls: 'xdue', label: 'ค้างจ่าย' },
];
const outTotal = (o: OutSum | undefined) => (o ? o.paid + o.unpaid : 0);

/** Said after the name of the slot today is in, for who can't see the dotted line. */
const NOT_OVER = ' (ยังไม่จบ)';
/** What a slot is called: "ตุลาคม 2569" / "ไตรมาส 4 | ต.ค.–ธ.ค. 2569". */
export const slotName = (mode: 'm' | 'q', i: number, year: string) => (mode === 'm' ? `${MONTHS_TH[i]} ${year}` : `ไตรมาส ${i + 1} | ${Q_TH[i]} ${year}`);
const TOP = 34, H = 172, FOOT = 54; // px of the row of figures over the axis' end, of the axis, and of the names under the plot
const GAP = 2, LEAST = 3; // px a bar ends before its point of the line, and the least of a bar to see

const pct = (v: number) => `${+v.toFixed(3)}%`;
/** How long a bar of `v` is, at `k` px a baht. */
const barPx = (v: number, k: number) => Math.max(LEAST, Math.round(v * k) - GAP);
/** The same on a phone, whose row is as long as `max`. */
const barPc = (v: number, max: number) => (v > 0 ? { width: `max(${LEAST}px, ${pct((v / max) * 100)} - ${GAP}px)` } : undefined);
/** A part of a bar. They share its length by their money (cashflow.css): the bar ends at its sum, however thin a part is. */
const part = (cls: string, v: number) => (v ? <i key={cls} className={cls} style={{ flexGrow: v }} /> : null);

/** A slot's figure over (or under) its bar. Twelve of them side by side need their room: in a chart too narrow for the
 *  longest, every one is in its short form, as on the axis (cashflow.css .f7 to .f12; figRoom). */
const Fig = ({ v, out }: { v: number; out?: boolean }) => (
  <span className={out ? 'cf-oval' : 'cf-val'} aria-hidden="true"><span>{fmtMoney(v)}</span><small>{compactBaht(v)}</small></span>
);
/** The class for it, by the longest figure: up to 400,000, up to 1,234,567, longer. Four quarters always have the room. */
const figRoom = (mode: 'm' | 'q', sums: number[]) => {
  const n = mode === 'm' ? Math.max(0, ...sums.map((v) => (v > 0 ? fmtMoney(v).length : 0))) : 0;
  return n > 9 ? ' f12' : n > 7 ? ' f9' : n > 6 ? ' f7' : '';
};

/**
 * The soft line of the contacts' chart, laid over the bars (owner, 29 Dec 2569: "เอามาใช้ควบคู่กัน ... วางทับๆกัน"; the pick of
 * two: it follows each slot's own sum). Two layers over one drawing: `veil`, what lies under the line, goes under the
 * bars; over them the line, whole through the slots that are over and dotted from there on, with a dot on every slot with
 * money and a full one on the slot today is in. It takes no pointer: the bars under it are the buttons. `top`: the sum at
 * the full height. `rows`: down a phone's rows, whose bars run to the right.
 */
function Soft({ sums, top, at, rows, veil, style }: { sums: number[]; top: number; at: { now: number; over: number }; rows?: boolean; veil?: boolean; style?: CSSProperties }) {
  const id = useId();
  if (!sums.some((v) => v > 0)) return null;
  const s = softLine(sums, sums.length, { top, over: at.over, rows });
  const view = { viewBox: rows ? `0 0 100 ${s.width}` : `0 0 ${s.width} 100`, preserveAspectRatio: 'none' };
  if (veil)
    return (
      <div className="cf-veil" aria-hidden="true" style={style}>
        <svg {...view}>
          <defs><VeilShade id={id} s={s} rows={rows} /></defs>
          <path d={s.area} fill={`url(#${id}d)`} mask={`url(#${id}m)`} />
        </svg>
      </div>
    );
  return (
    <div className="cf-line" aria-hidden="true" style={style}>
      <svg {...view}>
        <defs><LineShade id={id} s={s} to={at.now < 0 ? sums.length - 1 : at.now} rows={rows} /></defs>
        {s.line && <path className="ex-ln" d={s.line} stroke={`url(#${id}l)`} />}
        {s.tail && <path className="ex-ln dots" d={s.tail} stroke={`url(#${id}l)`} />}
      </svg>
      {s.points.map((p, i) =>
        sums[i] > 0 || i === at.now ? (
          <i key={i} className={'cf-dot' + (i === at.now ? ' now' : i >= at.over ? ' next' : '')} style={{ left: pct(rows ? p.x : (p.x / s.width) * 100), top: pct(rows ? (p.y / s.width) * 100 : p.y) }} />
        ) : null,
      )}
    </div>
  );
}
/** The names under the slots; the month today is in says that it is not over (its bar still grows). */
const Names = ({ n, mode, now, style }: { n: number; mode: 'm' | 'q'; now: number; style?: CSSProperties }) => (
  <div className="cf-xl" aria-hidden="true" style={style}>
    {Array.from({ length: n }, (_, i) => {
      const name = mode === 'm' ? TH_M[i] : `ไตรมาส ${i + 1}`, under = mode === 'q' ? Q_TH[i] : i === now ? 'ยังไม่จบ' : '';
      return <span key={i}>{i === now ? <b>{name}</b> : name}{under && <small>{under}</small>}</span>;
    })}
  </div>
);
/** The name of a phone's row, which says the same under it. */
const RowName = ({ mode, i, now }: { mode: 'm' | 'q'; i: number; now: number }) => <span>{mode === 'm' ? TH_M[i] : `ไตรมาส ${i + 1}`}{mode === 'm' && i === now && <small>ยังไม่จบ</small>}</span>;
interface ChartProps { data: CashSum[]; mode: 'm' | 'q'; year: string; today: string; pick: number | null; onPick: (i: number | null) => void; phone: boolean }

/**
 * Money by month (12 slots) or quarter (4) of one year, one y axis. Desktop: slim stacked columns under one
 * soft line through their sums, the figures in a row over the plot (none on an empty slot; the line crosses
 * none of them), hairlines with compact ticks, this month or quarter on a tint; a column is a button (it
 * picks that slot for the list below, and has a thin line around it then) whose hover or focus shows its parts.
 * Phones: one row per slot, a horizontal bar and the total, the same line running down through the ends of the bars.
 */
export function CashChart({ out, ...p }: ChartProps & { /** money out per slot (those who see job expenses) */ out?: OutSum[] | null }) {
  const { data, mode, year, today, pick, onPick, phone } = p;
  const [tip, setTip] = useState<number | null>(null);
  if (out && out.some((o) => outTotal(o) > 0)) return <InOutChart {...p} out={out} />;
  const at = slotsAt(mode, year, today), now = at.now, sums = data.map(cashTotal);
  const max = Math.max(0, ...sums);
  const words = (c: CashSum) => PARTS.filter((p) => c[p.k]).map((p) => `${p.label} ${fmtMoney(c[p.k])}`).join(' | ');
  const label = (c: CashSum, i: number) => `${slotName(mode, i, year)}${i === now ? NOT_OVER : ''}: ${cashTotal(c) ? `รวม ${fmtMoney(cashTotal(c))} บาท | ${words(c)}` : 'ไม่มีเงินเข้า'}`;
  const toggle = (i: number) => onPick(pick === i ? null : i);
  if (phone)
    return (
      <div className={'cf-hb ' + mode} role="group" aria-label={(mode === 'm' ? 'เงินเข้ารายเดือน ปี ' : 'เงินเข้ารายไตรมาส ปี ') + year}>
        <Soft sums={sums} top={max} at={at} rows veil />
        {data.map((c, i) => {
          const t = sums[i];
          return (
            <button key={i} type="button" className={'cf-hr' + (i === now ? ' now' : '') + (t ? '' : ' zero') + (pick === i ? ' pick' : '')} aria-pressed={pick === i} aria-current={i === now ? 'date' : undefined} aria-label={label(c, i)} onClick={() => toggle(i)}>
              <RowName mode={mode} i={i} now={now} />
              <span className="trk" aria-hidden="true" style={barPc(t, max)}>{PARTS.map((p) => part(p.k, c[p.k]))}</span>
              <span>{t ? fmtMoney(t) : '—'}</span>
            </button>
          );
        })}
        <Soft sums={sums} top={max} at={at} rows />
      </div>
    );
  const { ticks, top } = moneyTicks(max);
  const y = (v: number) => TOP + H - Math.round((v / top) * H);
  const n = data.length, soft = { sums, top, at, style: { top: TOP, height: H } };
  return (
    <div className={'cf-plot' + figRoom(mode, sums)} style={{ '--n': n, height: TOP + H + FOOT } as CSSProperties} onMouseLeave={() => setTip(null)}>
      {ticks.map((t) => (
        <span key={t}>
          <span className={'cf-grid' + (t ? '' : ' base')} style={{ top: y(t) }} />
          <span className="cf-yl" style={{ top: y(t) }} aria-hidden="true">{compactBaht(t)}</span>
        </span>
      ))}
      <Soft {...soft} veil />
      <div className="cf-cols" role="group" aria-label={(mode === 'm' ? 'เงินเข้ารายเดือน ปี ' : 'เงินเข้ารายไตรมาส ปี ') + year} style={{ height: TOP + H }}>
        {data.map((c, i) => {
          const t = sums[i];
          return (
            <div key={i} className="cf-colw">
              <button
                type="button"
                className={'cf-col' + (i === now ? ' now' : '') + (pick === i ? ' pick' : '')}
                aria-pressed={pick === i}
                aria-current={i === now ? 'date' : undefined}
                aria-label={label(c, i)}
                onClick={() => toggle(i)}
                onMouseEnter={() => setTip(i)}
                onFocus={() => setTip(i)}
                onBlur={() => setTip(null)}
              >
                {t > 0 && (
                  <>
                    <Fig v={t} />
                    <span className="cf-stack" aria-hidden="true" style={{ height: barPx(t, H / top) }}>{PARTS.map((p) => part(p.k, c[p.k]))}</span>
                  </>
                )}
              </button>
              {tip === i && t > 0 && (
                <div className={'cf-tip ' + (i < n / 2 ? 'r' : 'l')} role="tooltip">
                  <span className="cf-tip-t">{slotName(mode, i, year)}</span>
                  {PARTS.map((p) => c[p.k] ? <span key={p.k} className="cf-tip-r"><i className={'cf-sw ' + p.k} />{p.label}<b>{fmtMoney(c[p.k])}</b></span> : null)}
                  <span className="cf-tip-r sum">รวม<b>{fmtMoney(t)}</b></span>
                  <small>{c.n} รายการ | กดเพื่อดูเฉพาะช่วงนี้</small>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <Soft {...soft} />
      <Names n={n} mode={mode} now={now} style={{ top: TOP + H + 12 }} />
    </div>
  );
}

const OUT_MAX = 110, OUT_LAB = 24; // px the plot grows by at most for the money out (past that both sides share H + OUT_MAX), and its label's room

/**
 * The chart with money out (job expenses, for those who see them): one money axis through zero, the money
 * in as before above the base line (received, late, still to come) under its soft line, the money out under
 * it (paid, not paid yet), each column with its totals (the money in over the plot, the money out under its
 * bar). The scale is shared: the money in keeps its height unless the money out needs more room than
 * OUT_MAX; it is never too low for its line. Phones: one row per slot, the money in bar and under it a thinner money out bar, each with its
 * figure; the line runs down through the money in.
 */
function InOutChart({ data, out, mode, year, today, pick, onPick, phone }: ChartProps & { out: OutSum[] }) {
  const [tip, setTip] = useState<number | null>(null);
  const at = slotsAt(mode, year, today), now = at.now, sums = data.map(cashTotal);
  const maxIn = Math.max(0, ...sums), maxOut = Math.max(0, ...out.map(outTotal));
  const inWords = (c: CashSum) => PARTS.filter((p) => c[p.k]).map((p) => `${p.label} ${fmtMoney(c[p.k])}`).join(' | ');
  const outWords = (o: OutSum) => OUT_PARTS.filter((p) => o[p.k]).map((p) => `${p.label} ${fmtMoney(o[p.k])}`).join(' | ');
  const label = (c: CashSum, o: OutSum, i: number) =>
    `${slotName(mode, i, year)}${i === now ? NOT_OVER : ''}: ${cashTotal(c) ? `เงินเข้า ${fmtMoney(cashTotal(c))} บาท | ${inWords(c)}` : 'ไม่มีเงินเข้า'} | ${outTotal(o) ? `เงินออก ${fmtMoney(outTotal(o))} บาท | ${outWords(o)}` : 'ไม่มีเงินออก'}`;
  const toggle = (i: number) => onPick(pick === i ? null : i);
  const name = mode === 'm' ? 'เงินเข้าและเงินออกรายเดือน ปี ' : 'เงินเข้าและเงินออกรายไตรมาส ปี ';
  if (phone) {
    const max = Math.max(maxIn, maxOut, 1);
    return (
      <div className={'cf-hb xo ' + mode} role="group" aria-label={name + year}>
        <Soft sums={sums} top={max} at={at} rows veil />
        {data.map((c, i) => {
          const t = sums[i], o = out[i] || { paid: 0, unpaid: 0 }, ot = outTotal(o);
          return (
            <button key={i} type="button" className={'cf-hr xo' + (i === now ? ' now' : '') + (t || ot ? '' : ' zero') + (pick === i ? ' pick' : '')} aria-pressed={pick === i} aria-current={i === now ? 'date' : undefined} aria-label={label(c, o, i)} onClick={() => toggle(i)}>
              <RowName mode={mode} i={i} now={now} />
              <span className="trk" aria-hidden="true" style={barPc(t, max)}>{PARTS.map((p) => part(p.k, c[p.k]))}</span>
              <span>{t ? fmtMoney(t) : '—'}</span>
              <span className="trk xo-trk" aria-hidden="true" style={barPc(ot, max)}>{OUT_PARTS.map((p) => part(p.cls, o[p.k]))}</span>
              <span className="xo-v">{ot ? 'ออก ' + fmtMoney(ot) : ''}</span>
            </button>
          );
        })}
        <Soft sums={sums} top={max} at={at} rows />
      </div>
    );
  }
  // one axis: the step of the larger side, ticks on both sides of zero
  const { ticks } = moneyTicks(Math.max(maxIn, maxOut));
  const step = ticks[1] || 1;
  const topIn = maxIn > 0 ? Math.max(maxIn, Math.floor(maxIn / step) * step) : 0;
  const k = Math.min(topIn > 0 ? H / topIn : Infinity, (H + OUT_MAX) / (topIn + maxOut));
  const inH = topIn > 0 ? Math.max(LEAST + GAP, Math.round(topIn * k)) : 0, outH = Math.round(maxOut * k); // never too low for the line
  const base = TOP + inH, colH = base + outH + OUT_LAB; // the figures stay right over the plot, however low it is
  const yIn = (v: number) => base - Math.round(v * k), yOut = (v: number) => base + Math.round(v * k);
  const upTicks = ticks.filter((t) => t <= topIn), dnTicks = ticks.filter((t) => t > 0 && t <= maxOut);
  const n = data.length, soft = { sums, top: topIn, at, style: { top: TOP, height: inH } };
  return (
    <div className={'cf-plot xo' + figRoom(mode, [...sums, ...out.map(outTotal)])} style={{ '--n': n, height: colH + FOOT } as CSSProperties} onMouseLeave={() => setTip(null)}>
      {upTicks.map((t) => (
        <span key={'u' + t}>
          <span className={'cf-grid' + (t ? '' : ' base')} style={{ top: yIn(t) }} />
          <span className="cf-yl" style={{ top: yIn(t) }} aria-hidden="true">{compactBaht(t)}</span>
        </span>
      ))}
      {!upTicks.includes(0) && <span className="cf-grid base" style={{ top: base }} />}
      {dnTicks.map((t) => (
        <span key={'d' + t}>
          <span className="cf-grid" style={{ top: yOut(t) }} />
          <span className="cf-yl" style={{ top: yOut(t) }} aria-hidden="true">{'\u2212' + compactBaht(t)}</span>
        </span>
      ))}
      <Soft {...soft} veil />
      <div className="cf-cols" role="group" aria-label={name + year} style={{ height: colH }}>
        {data.map((c, i) => {
          const t = sums[i], o = out[i] || { paid: 0, unpaid: 0 }, ot = outTotal(o);
          const net = netOf(c.got, o.paid);
          return (
            <div key={i} className="cf-colw">
              <button
                type="button"
                className={'cf-col xo' + (i === now ? ' now' : '') + (pick === i ? ' pick' : '')}
                aria-pressed={pick === i}
                aria-current={i === now ? 'date' : undefined}
                aria-label={label(c, o, i)}
                onClick={() => toggle(i)}
                onMouseEnter={() => setTip(i)}
                onFocus={() => setTip(i)}
                onBlur={() => setTip(null)}
              >
                <span className="cf-up" style={{ height: base }}>
                  {t > 0 && (
                    <>
                      <Fig v={t} />
                      <span className="cf-stack" aria-hidden="true" style={{ height: barPx(t, k) }}>{PARTS.map((p) => part(p.k, c[p.k]))}</span>
                    </>
                  )}
                </span>
                <span className="cf-dn" aria-hidden="true">
                  {ot > 0 && (
                    <>
                      <span className="cf-ostack" style={{ height: barPx(ot, k) }}>{OUT_PARTS.map((p) => part(p.cls, o[p.k]))}</span>
                      <Fig v={ot} out />
                    </>
                  )}
                </span>
              </button>
              {tip === i && (t > 0 || ot > 0) && (
                <div className={'cf-tip ' + (i < n / 2 ? 'r' : 'l')} role="tooltip">
                  <span className="cf-tip-t">{slotName(mode, i, year)}</span>
                  {PARTS.map((p) => c[p.k] ? <span key={p.k} className="cf-tip-r"><i className={'cf-sw ' + p.k} />{p.label}<b>{fmtMoney(c[p.k])}</b></span> : null)}
                  <span className="cf-tip-r sum">เงินเข้ารวม<b>{fmtMoney(t)}</b></span>
                  {OUT_PARTS.map((p) => o[p.k] ? <span key={p.k} className="cf-tip-r"><i className={'cf-sw ' + p.cls} />{p.label}<b>{fmtMoney(o[p.k])}</b></span> : null)}
                  {c.got > 0 || o.paid > 0 ? <span className="cf-tip-r sum">คงเหลือสุทธิ<b>{fmtMoney(net.net) || '0'}</b></span> : null}
                  <small>คงเหลือ = รับแล้ว − จ่ายแล้ว | ค้างจ่ายยังไม่หัก | กดเพื่อดูเฉพาะช่วงนี้</small>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <Soft {...soft} />
      <Names n={n} mode={mode} now={now} style={{ top: colH + 12 }} />
    </div>
  );
}
