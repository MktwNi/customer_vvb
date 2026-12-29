import { useEffect, useId, useState, type CSSProperties } from 'react';
import { netOf } from '../lib/expenseMoney';
import { TH_M } from '../lib/format';
import { cashTotal, fmtMoney, wholeBaht as baht, type CashSum } from '../lib/sales';
import { MONTHS_TH, Q_TH, compactBaht, nowSlot } from '../lib/cashUi';
import { softWave } from '../lib/softLine';

/** Money out of a slot (job expenses, lib/expenseMoney.ts): paid in it, and bills dated in it not paid yet. */
export interface OutSum { paid: number; unpaid: number }
interface Part { cls: string; label: string; v: number }
/** What a slot's money is made of: received (brand), and of the plan what is late (the reserved late colour) and what is still
 *  to come (hollow). */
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
const NO_IN: CashSum = { got: 0, late: 0, wait: 0, n: 0 }, NO_OUT: OutSum = { paid: 0, unpaid: 0 };
const outTotal = (o: OutSum) => o.paid + o.unpaid;
/** Money with a day it is due that has not come in: a plan, never money in. */
const planOf = (c: CashSum) => c.late + c.wait;
const withMoney = (ps: Part[]) => ps.filter((p) => p.v);
/** The one kind the dot of a slot's parts shows, what still needs an eye first: late, then to come, then received ('' no money). */
const kindOf = (ps: Part[]) => (['late', 'wait', 'xdue'].find((k) => ps.some((p) => p.cls === k)) ?? ps[0]?.cls ?? '');

/** What the chart is called, by the money the year has: one with only a plan is not called money in. */
export function chartTitle(data: CashSum[], out: OutSum[] | null | undefined, mode: 'm' | 'q'): string {
  const has = [data.some((c) => c.got) && 'เงินเข้า', data.some(planOf) && 'แผนรับเงิน', out?.some(outTotal) && 'เงินออก'].filter(Boolean) as string[];
  const said = has.length > 2 ? `${has.slice(0, -1).join(' ')} และ${has.at(-1)}` : has.join('และ') || 'เงินเข้า';
  return said + (mode === 'm' ? 'รายเดือน' : 'รายไตรมาส');
}

/** What a slot's money comes to once the plan is in too. */
const IF_ALL = 'รวมถ้ารับครบ';
/** The legend: the lines and the dots the year has, and no other. The pale line is the plan's own while nothing is in, and over
 *  money that is what both come to. The colour is never the only cue: what is late or still to come is said under the month
 *  too, and every month's button says it all. */
export function CashKey({ data, out }: { data: CashSum[]; out?: OutSum[] | null }) {
  const has = new Set(withMoney([...data.flatMap(inParts), ...(out || []).flatMap(outParts)]).map((p) => p.cls));
  const all = [
    { cls: 'cf-sl', label: 'รับแล้ว', on: has.has('got') },
    { cls: 'cf-sl plan', label: has.has('got') ? IF_ALL : 'แผนรับเงิน', on: has.has('late') || has.has('wait') },
    ...[...inParts(NO_IN).slice(1), ...outParts(NO_OUT)].map((p) => ({ cls: 'cf-sw ' + p.cls, label: p.label, on: has.has(p.cls) })),
  ].filter((k) => k.on);
  if (!all.length) return null;
  return <div className="cf-key" aria-hidden="true">{all.map((k) => <span key={k.cls}><i className={k.cls} />{k.label}</span>)}</div>;
}

/** Said after the name of the slot today is in. */
const NOT_OVER = 'ยังไม่จบ';
/** What a slot is called: "ตุลาคม 2569" / "ไตรมาส 4 | ต.ค.–ธ.ค. 2569". */
export const slotName = (mode: 'm' | 'q', i: number, year: string) => (mode === 'm' ? `${MONTHS_TH[i]} ${year}` : `ไตรมาส ${i + 1} | ${Q_TH[i]} ${year}`);
/** px: how high the largest sum stands on a computer and on a phone, how much the drawing may grow by for the money out, the
 *  room over and under it for a dot, that between the floors of the money in and out (a dot of each: 10 across with a white
 *  line round it), what two dots of one slot need between them, and how high a wave is at the least: lower, its line would be a
 *  row of flat dashes, and the dots stand alone. */
const HIGH = 118, HIGH_P = 56, GROW = 110, GROW_P = 44, EDGE = 14, GAP = 15, APART = 12, LOW = 6;

const pct = (v: number) => `${+v.toFixed(3)}%`;
/** A figure in whole baht (the satang are in the box of a month and in the lists), with its short form for a chart too narrow
 *  for the longest one (cashflow.css .f7 to .f11; figRoom). */
const Fig = ({ v }: { v: number }) => <><span>{baht(v)}</span><small className="sh">{compactBaht(v)}</small></>;
/** The class for it, by the longest sum: up to 999,999, up to 9,999,999, up to 99,999,999, longer. Four quarters always have the
 *  room. */
const figRoom = (mode: 'm' | 'q', sums: number[]) => {
  const n = mode === 'm' ? Math.max(...sums.map((v) => baht(v).length)) : 0;
  return n > 10 ? ' f11' : n > 9 ? ' f10' : n > 7 ? ' f9' : n ? ' f7' : '';
};

/** The line's shade along the year, light to deep: money in is the brand, what is only planned paler, money out its own calm
 *  colour. The lightest of what is in and of what is out still stands 3 to 1 on white, well over the pale one of the plan. */
const SHADES = { in: [[110, 147, 232], [70, 119, 224], [31, 91, 216]], plan: [[176, 199, 247], [91, 132, 228]], out: [[43, 165, 163], [0, 148, 148]] };
const shade = (ramp: number[][], t: number) => {
  const at = Math.min(t, 0.999) * (ramp.length - 1), i = Math.floor(at), a = ramp[i], b = ramp[i + 1];
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * (at - i))).join(' ')})`;
};

/** The plan's: one pale blue, whatever the month. */
const PALE = 'rgb(150 178 240)';

/**
 * The money of the slots as one soft wave (owner, 29 Dec 2569, of slim bars under a line: "เหมือนแท่งๆอะไรไม่รู้"; the pick of
 * three: แบบ A คลื่นนุ่ม): one line through every sum, light to deep, which fades out where a slot has nothing and at both
 * ends, the light under it, and a dot on every slot with money in the colour of its kind. A picture of the figures under it:
 * it takes no pointer. `out`: the money out, whose drawing hangs from the floor (cashflow.css turns it). `plan`: behind the
 * money that is in, on its scale, a paler and thinner line of what every slot comes to once the rest of it is in too ("เป็นแค่แผน
 * ในการรับ"), with a dot of that kind; where the two dots of a slot would lie on each other, the one of what is in with a ring
 * round it in the colour of the other. `of`: whose line it is, when it is not the money in ('plan': the card แผนรับเงิน has it
 * alone, CashCards.tsx, and gives it its height).
 */
export function Wave({ sums, kinds, plan, lit, high = 0, of = 'in' }: { sums: number[]; kinds: string[]; plan?: { all: number[]; kinds: string[] }; lit?: (i: number) => boolean; /** px */ high?: number; of?: keyof typeof SHADES }) {
  const out = of === 'out', id = useId(), top = Math.max(...sums, ...(plan?.all || [])), s = softWave(sums, top), n = sums.length, ramp = SHADES[of], tint = out ? '#3DB0AE' : '#5B84E4';
  const box = { width: s.width, height: 100 }, across = { gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: s.width, y2: 0 };
  const more = plan?.kinds.some(Boolean) ? softWave(plan.all, top) : null, any = sums.some((v) => v > 0);
  /** The shades of a line: gone at both ends and where a slot has nothing. */
  const stops = (of: number[], col: (t: number) => string) => (
    <>
      <stop offset="0" stopColor={col(0)} stopOpacity="0" />
      {s.points.map((p, i) => <stop key={i} offset={+(p.x / s.width).toFixed(4)} stopColor={col(i / (n - 1))} stopOpacity={of[i] > 0 ? 1 : 0} />)}
      <stop offset="1" stopColor={col(1)} stopOpacity="0" />
    </>
  );
  const light = (key: string, o: number) => <linearGradient id={id + key} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100"><stop offset="0" stopColor={tint} stopOpacity={o} /><stop offset="1" stopColor={tint} stopOpacity=".02" /></linearGradient>;
  const dot = (i: number, kind: string, y: number) => <i key={i + kind} className={`cf-dot ${kind}${lit?.(i) ? ' on' : ''}`} style={{ left: pct((s.points[i].x / s.width) * 100), top: pct(y) }} />;
  return (
    <div className={'cf-wv' + (out ? ' out' : '')} aria-hidden="true" style={high ? { height: high } : undefined}>
      {!(high && high < LOW) && (
        <svg viewBox={`0 0 ${s.width} 100`} preserveAspectRatio="none">
          <defs>
            {any && <linearGradient id={`${id}l`} {...across}>{stops(sums, (t) => shade(ramp, t))}</linearGradient>}
            {any && light('d', 0.3)}
            {more && <linearGradient id={`${id}p`} {...across}>{stops(plan!.all, () => PALE)}</linearGradient>}
            {more && light('q', any ? 0.13 : 0.2)}
            <linearGradient id={`${id}s`} {...across}><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset={+(0.6 / n).toFixed(4)} stopColor="#fff" /><stop offset={+(1 - 0.6 / n).toFixed(4)} stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
            <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" {...box}><rect {...box} fill={`url(#${id}s)`} /></mask>
          </defs>
          {more && <path d={more.area} fill={`url(#${id}q)`} mask={`url(#${id}m)`} />}
          {more && <path className="cf-wl plan" d={more.line} stroke={`url(#${id}p)`} />}
          {any && <path d={s.area} fill={`url(#${id}d)`} mask={`url(#${id}m)`} />}
          {any && <path className="cf-wl" d={s.line} stroke={`url(#${id}l)`} />}
        </svg>
      )}
      {s.points.map((p, i) => {
        const kind = kinds[i], rest = more && plan!.kinds[i], y = more ? more.points[i].y : 0;
        if (kind && rest && ((p.y - y) / 100) * high < APART) return dot(i, `${kind} ring-${rest}`, p.y);
        return [kind && dot(i, kind, p.y), rest && dot(i, rest, y)];
      })}
    </div>
  );
}

/** Which slot's box is open: of the one pointed at, else of the one the keyboard is on; Esc shuts it until either goes to another. */
export interface BoxAt { over: number | null; kept: number | null; shut: boolean }
export const boxAt = (b: BoxAt) => (b.shut ? null : b.over ?? b.kept);
export const boxTo = (b: BoxAt, p: Partial<BoxAt>): BoxAt => ({ ...b, ...p, shut: p.shut ?? (p.over == null && p.kept == null && b.shut) });

interface ChartProps {
  data: CashSum[]; mode: 'm' | 'q'; year: string; today: string; pick: number | null; onPick: (i: number | null) => void; phone: boolean;
  /** money out per slot (job expenses, for those who see them) */
  out?: OutSum[] | null;
}

/**
 * Money by month (12 slots) or quarter (4) of one year: the wave, and under it each slot's name and sum. Every slot is a
 * button that opens it below. Computers: the button is the slot's whole column, the wave over it, and pointing at it or
 * coming to it by the keyboard shows its parts to the satang in a box beside it. Phones: a small wave, and a row for every
 * slot with money, the one today is in and the one picked. Bold is only what is in.
 * With money out its own wave hangs under it, on the same scale, however little one is next to the other: the money in keeps
 * its height unless the money out needs more room than GROW.
 */
export function CashChart({ data, out: given, mode, year, today, pick, onPick, phone }: ChartProps) {
  const [box, setBox] = useState<BoxAt>({ over: null, kept: null, shut: false }), tip = boxAt(box), go = (p: Partial<BoxAt>) => setBox((b) => boxTo(b, p));
  useEffect(() => {
    if (tip == null) return;
    const esc = (ev: KeyboardEvent) => ev.key === 'Escape' && setBox((b) => boxTo(b, { shut: true }));
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [tip]);
  const out = given?.some((o) => outTotal(o) > 0) ? given : null;
  const n = data.length, now = nowSlot(mode, year, today);
  const slots = data.map((c, i) => {
    const o = out?.[i] || NO_OUT, ins = withMoney(inParts(c)), outs = withMoney(outParts(o)), t = cashTotal(c), ot = outTotal(o), plan = ins.filter((p) => p.cls !== 'got');
    const net = out && (c.got > 0 || o.paid > 0) ? fmtMoney(netOf(c.got, o.paid).net) : '';
    const words = (ps: Part[]) => ps.map((p) => ` | ${p.label} ${fmtMoney(p.v)}`).join('');
    // what is in, then what is only a plan, and what both come to; what goes out, and what is left (all that the box says)
    const said = (c.got ? `รับแล้ว ${fmtMoney(c.got)} บาท` : t ? 'ยังไม่มีเงินเข้า' : 'ไม่มีเงินเข้า') + words(plan) + (ins.length > 1 ? ` | ${IF_ALL} ${fmtMoney(t)}` : '')
      + (out ? ` | ${ot ? `เงินออก ${fmtMoney(ot)} บาท${words(outs)}` : 'ไม่มีเงินออก'}` : '') + (net && ` | คงเหลือสุทธิ ${net}`);
    const cls = (i === now ? ' now' : '') + (pick === i ? ' pick' : '') + (t || ot ? '' : ' zero');
    return { c, o, ins, outs, t, ot, net, plan, cls, kind: kindOf(ins), oKind: kindOf(outs), label: `${slotName(mode, i, year)}${i === now ? ` (${NOT_OVER})` : ''}: ${said}` };
  });
  const maxIn = Math.max(...slots.map((s) => s.t)), maxOut = Math.max(...slots.map((s) => s.ot));
  const full = phone ? HIGH_P : HIGH, k = Math.min(full / (maxIn || maxOut || 1), (full + (phone ? GROW_P : GROW)) / (maxIn + maxOut || 1));
  const high = (max: number) => (max > 0 ? Math.max(1, Math.round(max * k)) : 0), inH = high(maxIn), outH = high(maxOut), gap = inH && outH ? GAP : 0;
  const group = { role: 'group', 'aria-label': `${chartTitle(data, out, mode)} ปี ${year}` };
  const lit = (i: number) => i === pick || i === tip;
  const drawing = inH || outH ? (
    <div className="cf-draw" style={gap ? ({ '--gap': `${gap}px` } as CSSProperties) : undefined}>
      {inH > 0 && <Wave sums={data.map((c) => c.got)} kinds={data.map((c) => (c.got ? 'got' : ''))} plan={{ all: slots.map((s) => s.t), kinds: slots.map((s) => kindOf(s.plan)) }} lit={lit} high={inH} />}
      {outH > 0 && <Wave sums={slots.map((s) => s.ot)} kinds={slots.map((s) => s.oKind)} lit={lit} high={outH} of="out" />}
    </div>
  ) : (
    <p className="cf-none">ยังไม่มีเงินเข้าและแผนรับเงินในปีนี้</p>
  );
  const button = (i: number) => ({ type: 'button' as const, 'aria-pressed': pick === i, 'aria-current': i === now ? ('date' as const) : undefined, 'aria-label': slots[i].label, onClick: () => onPick(pick === i ? null : i) });
  /** What is in, in bold; with nothing in, what is planned, which its word under it tells from it (`none`: neither). */
  const sumOf = ({ c, t, plan }: (typeof slots)[number], none?: string) => {
    const v = c.got || t, fig = v ? <Fig v={v} /> : none;
    return c.got || !v ? fig && <b>{fig}</b> : <span className={'cf-pl' + (plan.every((p) => p.cls === 'late') ? ' late' : '')}>{fig}</span>;
  };
  /** What of a slot is a plan, in words: late or still to come (all of it one of them: the word alone); and what goes out. */
  const notes = ({ plan, t, ot }: (typeof slots)[number]) => (
    <>
      {plan.map((p) => <em key={p.cls} className={p.cls}><span>{p.label}</span>{p.v !== t && <> <span><Fig v={p.v} /></span></>}</em>)}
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
              <span className="cf-n">{nameOf(i)}</span>{i === now && <> <small>{NOT_OVER}</small></>}
              <span className="cf-v"> {sumOf(s, '—')} {notes(s)}</span>
            </button>
          ) : null)}
        </div>
      </div>
    );
  return (
    <div className={'cf-plot' + figRoom(mode, slots.flatMap((s) => [s.t, s.ot]))} style={{ '--n': n, '--h': `${(inH + gap + outH || 40) + 2 * EDGE}px` } as CSSProperties} onMouseLeave={() => go({ over: null })}>
      <div className="cf-cols" {...group}>
        {slots.map((s, i) => (
          <div key={i} className="cf-colw">
            <button className={'cf-col' + s.cls} {...button(i)} onMouseEnter={() => go({ over: i })} onFocus={(ev) => ev.currentTarget.matches(':focus-visible') && go({ kept: i })} onBlur={() => go({ kept: null })} onPointerDown={() => go({ kept: null })}>
              <span className="cf-n">{nameOf(i)}</span>
              {mode === 'q' && <> <small>{Q_TH[i]}</small></>}
              {s.t > 0 && <> {sumOf(s)}</>}
              {' '}{notes(s)}
              {i === now && <> <small>{NOT_OVER}</small></>}
            </button>
            {tip === i && (s.t > 0 || s.ot > 0) && (
              <div className={'cf-tip ' + (i < n / 2 ? 'r' : 'l')} aria-hidden="true">
                <span className="cf-tip-t">{slotName(mode, i, year)}</span>
                {s.ins.map((p) => <span key={p.cls} className="cf-tip-r"><i className={'cf-sw ' + p.cls} />{p.label}<b>{fmtMoney(p.v)}</b></span>)}
                {s.ins.length > 1 && <span className="cf-tip-r sum">{IF_ALL}<b>{fmtMoney(s.t)}</b></span>}
                {s.outs.map((p) => <span key={p.cls} className="cf-tip-r"><i className={'cf-sw ' + p.cls} />{p.label}<b>{fmtMoney(p.v)}</b></span>)}
                {s.net && <span className="cf-tip-r sum">คงเหลือสุทธิ<b>{s.net}</b></span>}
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
