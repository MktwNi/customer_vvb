import { useId, useState, type CSSProperties } from 'react';
import { netOf } from '../lib/expenseMoney';
import { TH_M } from '../lib/format';
import { cashTotal, fmtMoney, type CashSum } from '../lib/sales';
import { MONTHS_TH, Q_TH, compactBaht, nowSlot } from '../lib/cashUi';
import { softWave } from '../lib/softLine';

/** Money out of a slot (job expenses, lib/expenseMoney.ts): paid in it, and bills dated in it not paid yet. */
export interface OutSum { paid: number; unpaid: number }
interface Part { cls: string; label: string; v: number }
/** What a slot's money in is made of: received (brand), late (the reserved late colour), still to come (hollow). */
const inParts = (c: CashSum): Part[] => [
  { cls: 'got', label: 'รับแล้ว', v: c.got },
  { cls: 'late', label: 'เลยกำหนด', v: c.late },
  { cls: 'wait', label: 'รอรับ', v: c.wait },
];
/** And its money out: paid (the calm out colour), not paid yet (hollow, as รอรับ). Never red: red is late money. */
const outParts = (o: OutSum): Part[] => [
  { cls: 'xpaid', label: 'เงินออก จ่ายแล้ว', v: o.paid },
  { cls: 'xdue', label: 'ค้างจ่าย', v: o.unpaid },
];
const NO_OUT: OutSum = { paid: 0, unpaid: 0 };
const outTotal = (o: OutSum) => o.paid + o.unpaid;
const some = (ps: Part[]) => ps.filter((p) => p.v);
/** The one kind a slot's dot shows, what still needs an eye first: late, then to come, then received ('' no money). */
const kindOf = (ps: Part[]) => (['late', 'wait', 'xdue'].find((k) => some(ps).some((p) => p.cls === k)) ?? some(ps)[0]?.cls ?? '');

/** The legend: the dots the year has, and no other. The colour is never the only cue: what is late or still to come is said
 *  under the month too, and every month's button says it all. */
export function CashKey({ data, out }: { data: CashSum[]; out?: OutSum[] | null }) {
  const all = [...data.flatMap(inParts), ...(out || []).flatMap(outParts)];
  const has = [...inParts(data[0]), ...outParts(NO_OUT)].filter((k) => all.some((p) => p.cls === k.cls && p.v));
  if (!has.length) return null;
  return <div className="cf-key" aria-hidden="true">{has.map((p) => <span key={p.cls}><i className={'cf-sw ' + p.cls} />{p.label}</span>)}</div>;
}

/** Said after the name of the slot today is in. */
const NOT_OVER = 'ยังไม่จบ';
/** What a slot is called: "ตุลาคม 2569" / "ไตรมาส 4 | ต.ค.–ธ.ค. 2569". */
export const slotName = (mode: 'm' | 'q', i: number, year: string) => (mode === 'm' ? `${MONTHS_TH[i]} ${year}` : `ไตรมาส ${i + 1} | ${Q_TH[i]} ${year}`);
/** px: how high the largest sum stands on a computer and on a phone, how much the drawing may grow by for the money out, the
 *  least it leaves either side, and the room over and under it for a dot. */
const HIGH = 118, HIGH_P = 56, GROW = 110, GROW_P = 44, LEAST_IN = 24, LEAST_OUT = 14, EDGE = 14;

const pct = (v: number) => `${+v.toFixed(3)}%`;
/** Whole baht: the satang are in the box of a month and in the lists. */
const baht = (v: number) => fmtMoney(Math.round(v)) || '0';
/** A figure, with its short form for a chart too narrow for the longest one (cashflow.css .f7 to .f10; figRoom). */
const Fig = ({ v }: { v: number }) => <><span>{baht(v)}</span><small className="sh">{compactBaht(v)}</small></>;
/** The class for it, by the longest sum: up to 999,999, up to 9,999,999, longer. Four quarters always have the room. */
const figRoom = (mode: 'm' | 'q', sums: number[]) => {
  const n = mode === 'm' ? Math.max(...sums.map((v) => baht(v).length)) : 0;
  return n > 9 ? ' f10' : n > 7 ? ' f9' : n ? ' f7' : '';
};

/** The line's shade along the year, light to deep: money in is the brand, money out its own calm colour. */
const SHADES = { in: [[157, 184, 242], [95, 136, 230], [31, 91, 216]], out: [[138, 207, 205], [61, 176, 174], [0, 148, 148]] };
const shade = (ramp: number[][], t: number) => {
  const at = Math.min(t, 0.999) * (ramp.length - 1), i = Math.floor(at), a = ramp[i], b = ramp[i + 1];
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * (at - i))).join(' ')})`;
};

/**
 * The money of the slots as one soft wave (owner, 29 Dec 2569, of slim bars under a line: "เหมือนแท่งๆอะไรไม่รู้"; the pick of
 * three: แบบ A คลื่นนุ่ม): one line through every sum, light to deep, which fades out where a slot has nothing and at both
 * ends, the light under it, and a dot on every slot with money in the colour of its kind. A picture of the figures under it:
 * it takes no pointer. `out`: the money out, whose drawing hangs from the floor (cashflow.css turns it).
 */
function Wave({ sums, kinds, lit, high, out }: { sums: number[]; kinds: string[]; lit: (i: number) => boolean; high: number; out?: boolean }) {
  const id = useId(), s = softWave(sums), n = sums.length, ramp = SHADES[out ? 'out' : 'in'], tint = out ? '#3DB0AE' : '#5B84E4';
  const box = { width: s.width, height: 100 }, across = { gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: s.width, y2: 0 };
  return (
    <div className={'cf-wv' + (out ? ' out' : '')} aria-hidden="true" style={{ height: high }}>
      <svg viewBox={`0 0 ${s.width} 100`} preserveAspectRatio="none">
        <defs>
          <linearGradient id={`${id}l`} {...across}>
            <stop offset="0" stopColor={shade(ramp, 0)} stopOpacity="0" />
            {s.points.map((p, i) => <stop key={i} offset={+(p.x / s.width).toFixed(4)} stopColor={shade(ramp, i / (n - 1))} stopOpacity={sums[i] > 0 ? 1 : 0} />)}
            <stop offset="1" stopColor={shade(ramp, 1)} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${id}d`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100"><stop offset="0" stopColor={tint} stopOpacity=".3" /><stop offset="1" stopColor={tint} stopOpacity=".02" /></linearGradient>
          <linearGradient id={`${id}s`} {...across}><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset={+(0.6 / n).toFixed(4)} stopColor="#fff" /><stop offset={+(1 - 0.6 / n).toFixed(4)} stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
          <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" {...box}><rect {...box} fill={`url(#${id}s)`} /></mask>
        </defs>
        <path d={s.area} fill={`url(#${id}d)`} mask={`url(#${id}m)`} />
        <path className="cf-wl" d={s.line} stroke={`url(#${id}l)`} />
      </svg>
      {s.points.map((p, i) => kinds[i] && <i key={i} className={`cf-dot ${kinds[i]}${lit(i) ? ' on' : ''}`} style={{ left: pct((p.x / s.width) * 100), top: pct(p.y) }} />)}
    </div>
  );
}

interface ChartProps {
  data: CashSum[]; mode: 'm' | 'q'; year: string; today: string; pick: number | null; onPick: (i: number | null) => void; phone: boolean;
  /** money out per slot (job expenses, for those who see them) */
  out?: OutSum[] | null;
}

/**
 * Money by month (12 slots) or quarter (4) of one year: the wave, and under it each slot's name and sum. Every slot is a
 * button that opens it below. Computers: the button is the slot's whole column, the wave over it, and pointing at it or
 * coming to it by the keyboard shows its parts to the satang in a box beside it. Phones: a small wave, and a row for every
 * slot with money, the one today is in and the one picked.
 * With money out its own wave hangs from the same floor, on the same scale: the money in keeps its height unless the money
 * out needs more room than GROW, and neither side is ever too low for its line.
 */
export function CashChart({ data, out: given, mode, year, today, pick, onPick, phone }: ChartProps) {
  const [tip, setTip] = useState<number | null>(null);
  const out = given?.some((o) => outTotal(o) > 0) ? given : null;
  const n = data.length, now = nowSlot(mode, year, today);
  const slots = data.map((c, i) => {
    const o = out?.[i] || NO_OUT, ins = some(inParts(c)), outs = some(outParts(o)), t = cashTotal(c), ot = outTotal(o);
    const words = (ps: Part[]) => ps.map((p) => ` | ${p.label} ${fmtMoney(p.v)}`).join('');
    const said = out
      ? `${t ? `เงินเข้า ${fmtMoney(t)} บาท${words(ins)}` : 'ไม่มีเงินเข้า'} | ${ot ? `เงินออก ${fmtMoney(ot)} บาท${words(outs)}` : 'ไม่มีเงินออก'}`
      : t ? `รวม ${fmtMoney(t)} บาท${words(ins)}` : 'ไม่มีเงินเข้า';
    const cls = (i === now ? ' now' : '') + (pick === i ? ' pick' : '') + (t || ot ? '' : ' zero');
    return { c, o, ins, outs, t, ot, cls, kind: kindOf(ins), oKind: kindOf(outs), label: `${slotName(mode, i, year)}${i === now ? ` (${NOT_OVER})` : ''}: ${said}` };
  });
  const maxIn = Math.max(...slots.map((s) => s.t)), maxOut = Math.max(...slots.map((s) => s.ot));
  const full = phone ? HIGH_P : HIGH, k = Math.min(full / (maxIn || maxOut || 1), (full + (phone ? GROW_P : GROW)) / (maxIn + maxOut || 1));
  const inH = maxIn > 0 ? Math.max(LEAST_IN, Math.round(maxIn * k)) : 0, outH = maxOut > 0 ? Math.max(LEAST_OUT, Math.round(maxOut * k)) : 0;
  const group = { role: 'group', 'aria-label': `${out ? 'เงินเข้าและเงินออก' : 'เงินเข้า'}${mode === 'm' ? 'รายเดือน' : 'รายไตรมาส'} ปี ${year}` };
  const lit = (i: number) => i === pick || i === tip;
  const drawing = inH || outH ? (
    <div className="cf-draw">
      {inH > 0 && <Wave sums={slots.map((s) => s.t)} kinds={slots.map((s) => s.kind)} lit={lit} high={inH} />}
      {outH > 0 && <Wave sums={slots.map((s) => s.ot)} kinds={slots.map((s) => s.oKind)} lit={lit} high={outH} out />}
    </div>
  ) : (
    <p className="cf-none">ยังไม่มีเงินเข้าในปีนี้</p>
  );
  const button = (i: number) => ({ type: 'button' as const, 'aria-pressed': pick === i, 'aria-current': i === now ? ('date' as const) : undefined, 'aria-label': slots[i].label, onClick: () => onPick(pick === i ? null : i) });
  /** What of a slot is late or still to come, in words (a slot that only waits says it by its dot); all of it late: the word alone. */
  const notes = ({ ins, t, ot }: (typeof slots)[number]) => (
    <>
      {ins.map((p) => p.cls === 'late' || (p.cls === 'wait' && ins.length > 1) ? <em key={p.cls} className={p.cls}><span>{p.label}</span>{p.v !== t && <> <span><Fig v={p.v} /></span></>}</em> : null)}
      {ot > 0 && <em className="xout"><span>ออก</span> <span><Fig v={ot} /></span></em>}
    </>
  );
  const nameOf = (i: number) => (mode === 'm' ? TH_M[i] : `ไตรมาส ${i + 1}`);

  if (phone)
    return (
      <div className={'cf-hb ' + mode}>
        {drawing}
        {(inH > 0 || outH > 0) && <div className="cf-hx" aria-hidden="true">{slots.map((_, i) => <span key={i}>{mode === 'q' ? Q_TH[i] : i % 3 === 0 || i === 11 ? TH_M[i] : ''}</span>)}</div>}
        <div className="cf-rows" {...group}>
          {slots.map((s, i) => mode === 'q' || s.t || s.ot || i === now || i === pick ? (
            <button key={i} className={'cf-hr' + s.cls} {...button(i)}>
              <i className={'cf-dot ' + (s.kind || s.oKind || 'none')} />
              <span className="cf-n">{nameOf(i)}{i === now && <> <small>{NOT_OVER}</small></>}</span>
              <span className="cf-v"> <b>{s.t ? baht(s.t) : '—'}</b> {notes(s)}</span>
            </button>
          ) : null)}
        </div>
      </div>
    );
  return (
    <div className={'cf-plot' + figRoom(mode, slots.flatMap((s) => [s.t, s.ot]))} style={{ '--n': n, '--h': `${(inH || outH ? inH + outH : 40) + 2 * EDGE}px` } as CSSProperties} onMouseLeave={() => setTip(null)}>
      <div className="cf-cols" {...group}>
        {slots.map((s, i) => (
          <div key={i} className="cf-colw">
            <button className={'cf-col' + s.cls} {...button(i)} onMouseEnter={() => setTip(i)} onFocus={() => setTip(i)} onBlur={() => setTip(null)}>
              <span className="cf-n">{nameOf(i)}</span>
              {mode === 'q' && <> <small>{Q_TH[i]}</small></>}
              {s.t > 0 && <> <b><Fig v={s.t} /></b></>}
              {' '}{notes(s)}
              {i === now && <> <small>{NOT_OVER}</small></>}
            </button>
            {tip === i && (s.t > 0 || s.ot > 0) && (
              <div className={'cf-tip ' + (i < n / 2 ? 'r' : 'l')} role="tooltip">
                <span className="cf-tip-t">{slotName(mode, i, year)}</span>
                {s.ins.map((p) => <span key={p.cls} className="cf-tip-r"><i className={'cf-sw ' + p.cls} />{p.label}<b>{fmtMoney(p.v)}</b></span>)}
                {s.ins.length > 1 && <span className="cf-tip-r sum">{out ? 'เงินเข้ารวม' : 'รวม'}<b>{fmtMoney(s.t)}</b></span>}
                {s.outs.map((p) => <span key={p.cls} className="cf-tip-r"><i className={'cf-sw ' + p.cls} />{p.label}<b>{fmtMoney(p.v)}</b></span>)}
                {out && (s.c.got > 0 || s.o.paid > 0) && <span className="cf-tip-r sum">คงเหลือสุทธิ<b>{fmtMoney(netOf(s.c.got, s.o.paid).net) || '0'}</b></span>}
                <small>{out ? 'คงเหลือ = รับแล้ว − จ่ายแล้ว | ค้างจ่ายยังไม่หัก' : `${s.c.n} รายการ`} | กดเพื่อดูเฉพาะช่วงนี้</small>
              </div>
            )}
          </div>
        ))}
      </div>
      {drawing}
    </div>
  );
}
