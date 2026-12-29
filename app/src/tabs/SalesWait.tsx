import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useApp, useEngineVersion, type UIState } from '../state';
import { fmtN, isoTh, telHref } from '../lib/format';
import { LIST_KEYS, dealMoney, fmtMoney, jobServices, jointAttr, normSalesFilter, statusSums, withActIndex, type Deal, type ListKey, type SalesState } from '../lib/sales';
import { shortName, trackerFields, waitDay } from '../lib/salesUi';
import { custN, dayGroups, holdSlot, jobsOf, kindOf, nextSlot, noteOf, ofKind, rowJobs, rowsN, slotOf, waitFilter, waitRows, waitSlots, whatFor, whenOf, type HeldSlot, type WaitKind, type WaitRow, type WaitSlot, type WaitSlots } from '../lib/waitList';
import { recontactErr } from '../lib/recontact';
import { svcText } from '../lib/jobs';
import { ownersShort } from '../lib/owners';
import { useMedia } from '../components/Sidebar';
import { Segmented } from '../components/ui';
import { Bits } from '../components/Bits';
import { Th } from '../components/Th';
import { Soft } from '../components/CashCards';
import { Scroller } from '../components/Scroller';
import { FilterBar, type FVal } from '../components/FilterBar';
import { Icon } from '../components/icons';
import { ownersTitle } from '../components/OwnerPick';
import { TickBox } from '../components/MonthCheck';
import { WhenChips } from '../components/StatusPick';
import { WaitPick, type WaitAsk } from '../components/WaitPick';
import { useSalesActs } from '../components/SalesToast';
import type { Engine } from './salesTk';

/**
 * The tab Waiting (owner, 29 Dec 2569): the customers to contact again on a day to come, thousands of them as the team finds
 * a hundred companies a day, found by when. Over the names stands the wave of the months, one press each ("ชอบแบบนี้"), with
 * those due and those without a day at its ends; under it the names of the place pressed, in a box that scrolls ("ใช้เป็น
 * Scroll bar เลื่อนแทน"; a phone scrolls the page itself). A day is said once, before its first row. The finished jobs kept to be
 * asked again stand among them. Whom it lists and in which order: lib/waitList.ts.
 */

type SlF = UIState['slF'];
/** Money without satang; '' for none. */
const m0 = (n: number | null | undefined) => (n ? fmtMoney(Math.round(n)) : '');

export function WaitView({ all, today }: { all: Deal[]; today: string }) {
  const { engine: e, ui, set } = useApp();
  const ver = useEngineVersion(), S = e.sales;
  const phone = useMedia('(max-width: 900px)');
  const kept = !!kindOf(all, 'again'), kind = kindOf(all, ui.slWaitKind);
  // whom the filters leave, a little behind the typing where there are thousands of them
  const f = useDeferredValue(JSON.stringify(ui.slF)), F = normSalesFilter({ year: '', ...ui.slF });
  const hit = useMemo(() => waitFilter(S, JSON.parse(f), today, e.contactHay, all), [ver, f, today, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const { rows, w, n } = useMemo(() => {
    const rows = waitRows(S, ofKind(hit, kind), today);
    return { rows, w: waitSlots(rows, today), n: { '': custN(S, hit, today), wait: custN(S, ofKind(hit, 'wait'), today), again: custN(S, ofKind(hit, 'again'), today) } };
  }, [hit, kind]); // eslint-disable-line react-hooks/exhaustive-deps
  // the place of the wave that is open (lib/waitList.ts holdSlot); compared by what it says: while nobody is in any place it is a new one each time
  const at = [f, kind, today].join(' ');
  const [held, setHeld] = useState<HeldSlot | null>(null), now = holdSlot(held, at, ui.slWait, w);
  if (!held || held.at !== now.at || held.want !== now.want || held.key !== now.key) setHeld(now);
  // (said to `held` too: the place pressed before, emptied by a filter and filled again since, is no other press to the state)
  const open = slotOf(w, now.key), go = (key: string) => {
    setHeld({ at, want: key, key });
    set({ slWait: key });
  };
  // opened for one customer (a message's "ดูแท็บ Waiting"): the list begins where they stand, until another one is asked for
  const asked = JSON.stringify([ui.slF, kind, ui.slWait]), [seek, setSeek] = useState({ id: ui.slWaitAt, asked });
  if (ui.slWaitAt && (ui.slWaitAt !== seek.id || asked !== seek.asked)) setSeek({ id: ui.slWaitAt, asked });
  useEffect(() => {
    if (ui.slWaitAt) set({ slWaitAt: '' });
  }, [ui.slWaitAt]); // eslint-disable-line react-hooks/exhaustive-deps
  // several customers given one day at once (a computer's: components of a phone's list have no room for it)
  const [many, setMany] = useState(false), way = useRef<HTMLButtonElement>(null);
  const endMany = () => {
    setMany(false);
    requestAnimationFrame(() => document.activeElement === document.body && way.current?.focus({ preventScroll: true }));
  };

  if (!all.length) return <NobodyYet />;
  const on = LIST_KEYS.some((k) => F[k]) || !!(F.q || '').trim();
  return (
    <div className={'wt' + (phone ? ' ph' : '')}>
      <Tools all={ofKind(all, kind)} kind={kept ? <Segmented<WaitKind> value={kind} onChange={(slWaitKind) => set({ slWaitKind })} label="แสดงใคร" options={[{ v: '', label: 'ทั้งหมด', n: n[''] }, { v: 'wait', label: 'Waiting', n: n.wait }, { v: 'again', label: 'เตือนต่องาน', n: n.again, title: 'งานที่ปิดแล้ว และตั้งวันไว้ติดต่อเรื่องงานรอบถัดไป' }]} /> : null} shown={n[kind]} on={on} today={today}>
        {!phone && !many && rows.length > 0 && e.can('edit.deal') && <button type="button" className="lnk" ref={way} onClick={() => setMany(true)}>เลือกหลายราย</button>}
      </Tools>
      {!rows.length ? (
        <section className="card sl-empty-card">
          <span className="sl-nomatch">
            <span role="status">{on ? 'ไม่พบลูกค้าตามตัวกรองนี้' : 'ไม่มีลูกค้าในกลุ่มนี้'}</span>
            <button type="button" className="quiet" onClick={() => (on ? clear(ui.slF, set) : set({ slWaitKind: '' }))}>{on ? 'ล้างทั้งหมด' : 'ดูทั้งหมด'}</button>
          </span>
        </section>
      ) : (
        <>
          <Strip w={w} open={open.key} go={go} phone={phone} />
          <People key={at + open.key + seek.id} at={open} w={w} go={go} today={today} phone={phone} many={many && !phone} endMany={endMany} seek={seek.asked === asked ? seek.id : ''} />
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ over the names: the filters and the wave

/** The table's filters that this list reads (lib/waitList.ts waitFilter), and no more. */
const clear = (slF: SlF, set: (p: Partial<UIState>) => void) => set({ slF: Object.fromEntries(Object.entries(slF).filter(([k]) => k !== 'q' && !LIST_KEYS.includes(k as ListKey))) as SlF });

function Tools({ all, kind, shown, on, today, children }: { all: Deal[]; kind: ReactNode; shown: number; on: boolean; today: string; children: ReactNode }) {
  const { engine: e, ui, set } = useApp();
  const ver = useEngineVersion(), S = e.sales, me = e.me();
  const F = normSalesFilter({ year: '', ...ui.slF }), key = useDeferredValue(JSON.stringify(ui.slF));
  const left = (f: Partial<SlF>) => waitFilter(S, f, today, e.contactHay, all);
  const fields = useMemo(
    () => trackerFields(S, normSalesFilter({ year: '', ...JSON.parse(key) }), { yearDeals: all, job: 'open', me, today, own: { rows: left, n: (l) => custN(S, l, today) } }),
    [ver, key, all, me, today], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const put = (k: string, v: unknown) => set({ slF: Object.fromEntries(Object.entries({ ...ui.slF, [k]: v }).filter(([, x]) => x)) as SlF });
  return (
    <div className="wt-tools">
      {kind}
      <FilterBar
        fields={fields}
        value={Object.fromEntries(LIST_KEYS.map((k) => [k, F[k] as FVal | undefined]))}
        onChange={put}
        anySet={on}
        onClearAll={() => clear(ui.slF, set)}
        count={on ? { shown, total: custN(S, all, today) } : null}
        unit="ราย"
        liveCount={(k, v) => custN(S, left({ ...ui.slF, [k]: v || undefined }), today)}
      />
      <span className="wt-find">
        {children}
        <label className="sl-search">
          <Icon name="search" size={17} />
          <input value={F.q || ''} onChange={(ev) => put('q', ev.target.value)} placeholder="ค้นหาบริษัท / ผู้ติดต่อ / โน้ต" aria-label="ค้นหา" />
        </label>
      </span>
    </div>
  );
}

/** The wave stands to its full height from this many customers in a month on: one customer alone is a ripple, not a mountain. */
const HIGH = 10;
/** The wave: those due, a place for each month, those without a day. Its line is for the eye; the places are what is pressed. */
function Strip({ w, open, go, phone }: { w: WaitSlots; open: string; go: (key: string) => void; phone: boolean }) {
  const { engine: e } = useApp(), n = w.months.map((x) => x.n);
  const place = (x: WaitSlot, cls = '') => (
    <button key={x.key} type="button" className={'wt-s' + cls} aria-pressed={x.key === open} disabled={!x.n && x.key !== open} aria-label={`${x.title} ${fmtN(x.n)} ราย`} onClick={() => go(x.key)}>
      <span className="ct">{fmtN(x.n)}</span>
      <span className="nm">{x.name}</span>
      {!cls && <small>{x.sub}</small>}
    </button>
  );
  const months = (
    <div className="wt-months">
      <Soft cls="wt-wave" sums={n} top={Math.max(HIGH, ...n)} light={['#5B84E4', 0.28]} stops={[['#1F5BD8', 1], ['#5F88E6', 1], ['#9DB8F2', 1]]} />
      {!n.some(Boolean) && <p className="wt-nil">{e.can('edit.deal') ? 'ใส่วันติดต่อให้ลูกค้า แล้วจะเห็นคลื่นของแต่ละเดือนตรงนี้' : 'ยังไม่มีใครมีวันติดต่อในเดือนข้างหน้า'}</p>}
      {w.months.map((x) => place(x))}
    </div>
  );
  if (!phone) return <section className="card wt-strip" aria-label="จำนวนลูกค้าตามเดือนที่จะติดต่อ">{place(w.due, ' edge due')}{months}{place(w.none, ' edge')}</section>;
  return (
    <section className="card wt-strip" aria-label="จำนวนลูกค้าตามเดือนที่จะติดต่อ">
      <div className="wt-two">{place(w.due, ' edge due')}{place(w.none, ' edge')}</div>
      <Swipe at={w.months.findIndex((x) => x.key === open)}>{months}</Swipe>
    </section>
  );
}

/** On a phone the months go by seven at a time, a swipe each; the dots say which half is seen. `at`: the month pressed. */
function Swipe({ at, children }: { at: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [half, setHalf] = useState(0);
  useEffect(() => {
    const el = box.current!, say = () => setHalf(el.scrollLeft > el.clientWidth / 2 ? 1 : 0);
    el.addEventListener('scroll', say, { passive: true });
    return () => el.removeEventListener('scroll', say);
  }, []);
  useEffect(() => {
    if (at >= 0) box.current!.scrollLeft = at < 7 ? 0 : box.current!.scrollWidth;
  }, [at]);
  return (
    <>
      <div className="wt-swipe" ref={box}>{children}</div>
      <div className="wt-dots" aria-hidden="true"><i className={half ? undefined : 'on'} /><i className={half ? 'on' : undefined} /></div>
    </>
  );
}

// ------------------------------------------------------------------ the names

/** What a row says, worked out for those that are drawn. */
interface Said { r: WaitRow; name: string; when: ReturnType<typeof whenOf>; svc: string; what: string; note: string; tip: string; by: { name: string; tel: string; call: string; tip: string }; own: string; ownTip: string; fc: string }

const contactOf = (e: Engine, d: Deal): Said['by'] => {
  const c = e.dealContact(d), tel = c.phone.split(/[|,/;]/)[0].trim();
  return { name: c.name, tel, call: telHref(c.phone), tip: [c.name, c.phone, c.email].filter(Boolean).join(' | ') };
};
function saidOf(e: Engine, S: SalesState, r: WaitRow, today: string, attr: boolean): Said {
  const { d } = r, what = whatFor(r), x = what ? null : noteOf(S, d, today), note = x ? x.n.replace(/\s+/g, ' ') : '';
  return {
    r, name: shortName(d.client), when: whenOf(r.day, today, r.idle), svc: svcText(jobServices(S, d)), what, note,
    tip: what || (x ? ['โน้ตล่าสุด', x.d && isoTh(x.d), note].filter(Boolean).join(' | ') : ''),
    by: contactOf(e, d), own: ownersShort(d), ownTip: ownersTitle(e, d),
    fc: m0(r.again ? dealMoney(S, d).forecast : statusSums(S, rowJobs(r), today, attr).wait.fc),
  };
}

/** The names of one place of the wave, and what is said over them. `many`: they are being chosen, to be given one day; `seek`:
 *  the customer it begins at. */
export function People({ at, w, go, today, phone, many, endMany, seek = '' }: { at: WaitSlot; w: WaitSlots; go: (key: string) => void; today: string; phone: boolean; many: boolean; endMany: () => void; seek?: string }) {
  const { engine: e, ui } = useApp();
  const acts = useSalesActs();
  const ver = useEngineVersion(), S = e.sales, money = e.can('view.money'), edits = e.can('edit.deal'), done = at.key === 'due', attr = jointAttr(normSalesFilter({ year: '', ...ui.slF }));
  const sum = useMemo(() => {
    const wait = at.rows.filter((r) => !r.again), kept = at.rows.filter((r) => r.again);
    return withActIndex(S, () => (wait.length ? { word: 'Forecast', n: statusSums(S, jobsOf(wait), today, attr).wait.fc } : { word: 'ยอดงานเดิม', n: kept.reduce((a, r) => a + (dealMoney(S, r.d).forecast || 0), 0) }));
  }, [ver, at, attr, today]); // eslint-disable-line react-hooks/exhaustive-deps
  // (one left too long since somebody contacted them is late, also on the day it becomes so)
  const isLate = (r: WaitRow) => r.day < today || r.idle > 0;
  const late = done ? at.rows.filter(isLate) : [], n = (l: WaitRow[]) => fmtN(rowsN(l));
  const next = nextSlot(w, at.key) || null;
  const beside = done ? (
    <Bits className="wt-by">
      {late.length < at.rows.length && <span>วันนี้ {n(at.rows.filter((r) => !isLate(r)))}</span>}
      {late.length > 0 && <span className="late">เลยวันมาแล้ว {n(late)}</span>}
    </Bits>
  ) : at.key === 'none' && edits && at.n > 0 ? <span className="wt-by">ใส่วันแล้ว ถึงวันระบบจะเตือนให้</span> : null;
  // ---- several at once: another place of the wave, or other filters, begin again with nobody chosen
  const [picks, setPicks] = useState<ReadonlySet<string>>(new Set());
  const may = useMemo(() => (many ? at.rows.filter((r) => e.canDeal('edit.deal', r.d)) : []), [many, at, ver]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = may.filter((r) => picks.has(r.d.id)), every = chosen.length === may.length;
  const flip = (id: string) => setPicks((was) => new Set(was.has(id) ? [...was].filter((x) => x !== id) : [...was, id]));
  const saveMany = (day: string) => {
    const u = e.setWaitDay(chosen.map((r) => r.d.id), day), did = new Set([...(u?.st || []), ...(u?.kept || [])].map((x) => x.id));
    if (u) acts.say(`ใส่วันติดต่อใหม่ ${waitDay(day, today)} ให้ ${fmtN(rowsN(chosen.filter((r) => did.has(r.d.id))))} รายแล้ว`, { ms: 9000, acts: [{ label: 'เลิกทำ', act: 'waitUndo', wait: u }] });
    else acts.say(`ทุกรายที่เลือกมีวันติดต่อใหม่เป็น ${waitDay(day, today)} อยู่แล้ว`);
    endMany();
  };
  // ---- one row's popover: it goes when its row is scrolled out of the box
  const [ask, setAsk] = useState<WaitAsk | null>(null);
  const onAsk: OnAsk = (k, d, el) => setAsk((was) => (was?.el === el ? null : { k, d, el }));
  useEffect(() => {
    const box = ask?.el.closest('.scr-x');
    if (!box) return;
    const say = () => {
      const a = ask!.el.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (a.bottom < b.top || a.top > b.bottom) setAsk(null);
    };
    box.addEventListener('scroll', say, { passive: true });
    return () => box.removeEventListener('scroll', say);
  }, [ask]);
  const here = seek ? at.rows.findIndex((r) => [r.d, ...r.deals].some((d) => d.id === seek)) : -1;
  const p = { rows: at.rows, today, money, done: done && edits && !many, attr, onAsk, here, ...(many && { tick: { ids: picks, may: new Set(may.map((r) => r.d.id)), flip } }) };
  return (
    <section className="card wt-card" aria-label={`${at.title} ${fmtN(at.n)} ราย`}>
      {many && at.n > 0 ? (
        <ManyBar n={rowsN(chosen)} every={every} onAll={may.length ? () => setPicks(new Set(every ? [] : may.map((r) => r.d.id))) : undefined} onSave={saveMany} onEnd={endMany} today={today} />
      ) : (
        <header>
          <h3 className="sl-sec-name">{at.title}</h3> <span className="sl-s-n">{fmtN(at.n)} ราย</span>
          {beside}
          {money && at.n > 0 && <span className="sl-s-tot">{sum.word} <b>{m0(sum.n) || '0'}</b></span>}
        </header>
      )}
      {!at.n ? <NobodyLeft at={at} next={next} onNext={() => next && go(next.key)} /> : phone ? <Cards {...p} /> : <Names {...p} />}
      {ask && <WaitPick key={ask.d.id + ask.k} ask={ask} onClose={() => setAsk(null)} />}
    </section>
  );
}

/** Over the list while customers are being chosen: how many are, all of this place or none, and the one day for them. A day
 *  pressed is only chosen: "บันทึก" gives it. `every`: all of the place are chosen, and `onAll` lets them go; there is no
 *  `onAll` where nobody can be. */
export function ManyBar({ n, every, onAll, onSave, onEnd, today }: { n: number; every: boolean; onAll?: () => void; onSave: (day: string) => void; onEnd: () => void; today: string }) {
  const [day, setDay] = useState(''), err = day ? recontactErr(day, today) : '', first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) first.current?.focus({ preventScroll: true });
  }, []);
  return (
    <form className="wt-many" aria-label="ใส่วันติดต่อใหม่ให้หลายราย" onSubmit={(ev) => (ev.preventDefault(), n && day && !err && onSave(day))}>
      <b role="status">{n ? `เลือกแล้ว ${fmtN(n)} ราย` : 'กดแถวเพื่อเลือกลูกค้า'}</b>
      {onAll && <button type="button" className="lnk" ref={first} onClick={onAll}>{every ? 'ไม่เลือกเลย' : 'เลือกทั้งหมด'}</button>}
      <span className="wt-when"><WhenChips label="ติดต่อใหม่" day={day} onDay={setDay} today={today} date="วันที่จะติดต่อใหม่" /></span>
      {err && <small role="alert" className="t-warn">{err}</small>}
      <span className="wt-do">
        <button type="button" className="quiet" onClick={onEnd}>ยกเลิก</button>
        <button type="submit" className="btn pri sm" disabled={!n || !day || !!err}>บันทึก</button>
      </span>
    </form>
  );
}

/** Everybody in the open place has been seen to: it says so, and where the next ones are. */
export function NobodyLeft({ at, next, onNext }: { at: WaitSlot; next: WaitSlot | null; onNext: () => void }) {
  return (
    <p className="wt-left">
      <span role="status">{at.key === 'due' ? 'ไม่มีใครถึงวันติดต่อแล้ว' : at.key === 'none' ? 'ทุกรายมีวันติดต่อแล้ว' : `ไม่มีใครเหลือใน ${at.title} แล้ว`}</span>
      {next && <button type="button" className="btn sm" onClick={onNext}>ดู {next.title} | {fmtN(next.n)} ราย</button>}
    </p>
  );
}

/** A row's button was pressed for its popover (components/WaitPick.tsx). */
type OnAsk = (k: WaitAsk['k'], d: Deal, el: HTMLElement) => void;
interface NamesProps {
  rows: WaitRow[]; today: string; money: boolean; attr: boolean; onAsk: OnAsk;
  /** the tick "ติดต่อแล้ว" */
  done: boolean;
  /** the row it begins at; -1 none */
  here: number;
  /** the rows are being chosen: which are, which can be */
  tick?: { ids: ReadonlySet<string>; may: ReadonlySet<string>; flip: (id: string) => void };
}
/** The words of the rows from one place of the list to another. */
function useSaid({ rows, today, attr }: NamesProps, from: number, to: number): Said[] {
  const { engine: e } = useApp();
  return useMemo(() => withActIndex(e.sales, () => rows.slice(from, to).map((r) => saidOf(e, e.sales, r, today, attr))), [rows, from, to, today, attr]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Beside a payer's name: the companies of its joint quotation, and of how many where the filters leave some of them, as
 *  what is set for the row is for them all. (All of them may have withdrawn, and the payer still waits.) */
const jointWord = ({ deals, all }: WaitRow) => (deals.length ? `ร่วม ${deals.length < all ? `${fmtN(deals.length)} จาก ` : ''}${fmtN(all)} บริษัท` : 'ใบเสนอราคาร่วม');

/** The height of a row: two lines, as long as names, contacts and notes come (waiting.css). */
const ROW = 60;
/** Rows are drawn a few at a time, those in sight and some on either side of them: a place can hold thousands. */
const STEP = 12, DRAWN = 4 * STEP;

function Names(p: NamesProps) {
  const { rows, money, done, tick, onAsk, here } = p, box = useRef<HTMLDivElement>(null), [step, setStep] = useState(() => Math.max(0, Math.floor(here / STEP) - 1));
  // (the row it begins at stands in the middle of the box)
  useLayoutEffect(() => {
    const sc = box.current!.closest('.scr-x')!;
    if (here > 0) sc.scrollTop = (here + 1) * ROW - sc.clientHeight / 2;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const sc = box.current!.closest('.scr-x')!, say = () => setStep(Math.max(0, Math.floor(sc.scrollTop / (ROW * STEP)) - 1));
    say();
    sc.addEventListener('scroll', say, { passive: true });
    return () => sc.removeEventListener('scroll', say);
  }, []);
  // (on paper there is no box to scroll: every row is drawn for it)
  const [paper, setPaper] = useState(false);
  useEffect(() => {
    const on = () => flushSync(() => setPaper(true)), off = () => setPaper(false);
    window.addEventListener('beforeprint', on);
    window.addEventListener('afterprint', off);
    return () => (window.removeEventListener('beforeprint', on), window.removeEventListener('afterprint', off));
  }, []);
  const from = paper ? 0 : step * STEP, to = paper ? rows.length : Math.min(rows.length, from + DRAWN), said = useSaid(p, from, to), groups = useMemo(() => dayGroups(rows), [rows]);
  return (
    <div className="wt-box" style={{ '--n': rows.length, '--row': `${ROW}px` } as CSSProperties}>
      <Scroller pageFirst cls={'wt-list' + (money ? '' : ' nofc') + (done ? ' done' : '') + (tick ? ' tick' : '')} role="table" aria-label="รายชื่อลูกค้า" aria-rowcount={rows.length + 1}>
        <div className="wt-r hd" role="row" aria-rowindex={1}>
          <span role="columnheader">วันติดต่อ</span>
          <span className="wt-who"><span role="columnheader">ลูกค้า</span><span role="columnheader" className="wt-sv">บริการ</span><span role="columnheader" className="wt-wy">รออะไรอยู่</span></span>
          <span role="columnheader">ผู้ติดต่อ</span>
          <span role="columnheader">ผู้รับผิดชอบ</span>
          {money && <span role="columnheader" className="r">Forecast</span>}
          {done && <span role="columnheader"><span className="sr-only">ติดต่อแล้ว</span></span>}
        </div>
        <div className="wt-body" role="presentation" ref={box} style={{ height: rows.length * ROW }}>
          {groups.filter((g) => g.at < to && g.at + g.rows.length > from).map((g) => (
            <div key={g.rows[0].d.id} className="wt-g" role="rowgroup" style={{ top: g.at * ROW, height: g.rows.length * ROW }}>
              {g.day && <When day={g.day} today={p.today} idle={g.rows[0].idle} />}
              {said.slice(Math.max(0, g.at - from), Math.max(0, g.at + g.rows.length - from)).map((x, i) => {
                const j = Math.max(g.at, from) + i;
                return <Row key={x.r.d.id} x={x} n={j} top={(j - g.at) * ROW} money={money} done={done} tick={tick} onAsk={onAsk} />;
              })}
            </div>
          ))}
        </div>
      </Scroller>
    </div>
  );
}
/** A day before its rows, for the eye: it stays in sight while they go by. (Each row says it to a screen reader.) */
function When({ day, today, idle }: { day: string; today: string; idle: number }) {
  const w = whenOf(day, today, idle);
  return <span className={'wt-d' + (w.tone && ' ' + w.tone)} aria-hidden="true">{w.text}</span>;
}

/** A press anywhere on a row opens its job, but for one on what has a press of its own, or that ends a selection of text. */
function useRowPress(d: Deal) {
  const { set } = useApp();
  return (ev: ReactMouseEvent) => !(ev.target as Element).closest('button,a,input,label') && !window.getSelection()?.toString() && set({ deal: d.id });
}

function Row({ x, n, top, money, done, tick, onAsk }: { x: Said; n: number; top: number } & Pick<NamesProps, 'money' | 'done' | 'tick' | 'onAsk'>) {
  const { engine: e, ui, set } = useApp();
  const { r, name, by } = x, { d } = r, press = useRowPress(d), cur = (ui.deal || ui.last.deal) === d.id;
  const may = !tick && e.canDeal('edit.deal', d), on = !!tick?.ids.has(d.id), can = !!tick?.may.has(d.id), flip = () => can && tick!.flip(d.id);
  const tel = by.tel && (by.call && !tick ? <a href={by.call}>{by.tel}</a> : <span>{by.tel}</span>), full = <b><Th>{name}</Th></b>;
  return (
    <div className={'wt-r' + (top ? '' : ' first') + (on ? ' on' : '')} role="row" aria-rowindex={n + 2} aria-current={(!tick && cur) || undefined} aria-selected={tick ? on : undefined} data-id={d.id} style={{ top }} onClick={tick ? flip : press}>
      {r.day ? <span role="cell"><span className="sr-only">{x.when.text}</span></span> : <span role="cell">{may ? <DayBtn x={x} onAsk={onAsk} /> : <span className="nil">ยังไม่ใส่วัน</span>}</span>}
      <span className="wt-who">
        <span role="cell" className="wt-nm">
          {tick && <TickBox checkbox on={on} label={`เลือก ${name}`} disabled={!can} onClick={flip} />}
          {tick ? <span className="wt-n" title={d.client}>{full}</span> : <button type="button" className="wt-n" title={d.client} onClick={() => set({ deal: d.id })}>{full}</button>}
          {r.g && <small title={r.deals.length ? `ใบเสนอราคา${jointWord(r)}: ${r.deals.map((m) => shortName(m.client)).join(', ')}` : undefined}>{jointWord(r)}</small>}
        </span>
        <span role="cell" className={'s wt-sv' + (x.svc ? '' : ' nil')} title={x.svc || undefined}>{x.svc || '—'}</span>
        <span role="cell" className="s wt-wy"><Why x={x} may={may} onAsk={onAsk} /></span>
      </span>
      <span role="cell" className="s wt-co" title={by.tip || undefined}>
        {by.name ? <b>{by.name}</b> : !by.tel && <span className="nil">ยังไม่ระบุ</span>} {tel}
      </span>
      <span role="cell" className="wt-ow" title={x.ownTip || undefined}>{x.own ? <b><Th>{x.own}</Th></b> : <span className="nil">ยังไม่ระบุ</span>}</span>
      {money && <span role="cell" className={'r' + (r.again || !x.fc ? ' nil' : '')} title={r.again && x.fc ? `ยอดของงานเดิมปี ${d.year}` : undefined}>{x.fc || '—'}</span>}
      {done && <span role="cell" className="r">{may && <DoneBtn x={x} onAsk={onAsk} />}</span>}
    </div>
  );
}

interface AskProps { x: Said; onAsk: OnAsk }
/** No more letters of a note than two lines of the widest column hold. */
const SEEN = 160;
/** What it waits for, pressed to change it or its day; the last thing noted, in grey, where nobody wrote any. */
function Why({ x, may, onAsk }: AskProps & { may: boolean }) {
  const { r, what, note, name } = x, cls = r.again ? (r.won ? 'won' : '') : what ? '' : 'nil', text = what || note || '—';
  // (a note may be a page long, and two lines of it are seen: the whole of it is in the tip and in its job)
  const seen = text.length > SEEN ? text.slice(0, SEEN) + '…' : text, said = <b><Th>{seen}</Th></b>;
  if (!may) return <span className={'wt-w' + (cls && ' ' + cls)} title={x.tip || undefined}>{said}</span>;
  const waits = what || (note ? 'โน้ตล่าสุด ' + seen : 'ยังไม่ได้ใส่ว่ารออะไรอยู่');
  const says = r.again ? `${text} ของ ${name} เปิดรอบใหม่หรือเปลี่ยนวันเตือน` : `${waits} ของ ${name} เปลี่ยนวันติดต่อหรือเรื่องที่รอ`;
  return <button type="button" className={'wt-w' + (cls && ' ' + cls)} data-wt="why" aria-haspopup="dialog" aria-label={says} title={x.tip || 'กดเพื่อใส่ว่ารออะไรอยู่'} onClick={(ev) => onAsk('day', r.d, ev.currentTarget)}>{said}</button>;
}
const DayBtn = ({ x, onAsk }: AskProps) => <button type="button" className="lnk wt-add" data-wt="day" aria-haspopup="dialog" aria-label={`${x.r.used ? 'ใส่วันใหม่' : 'ใส่วัน'}ติดต่อ ${x.name}`} onClick={(ev) => onAsk('day', x.r.d, ev.currentTarget)}>{x.r.used ? 'ใส่วันใหม่' : 'ใส่วัน'}</button>;
/** Somebody contacted them: in words at a row's end, a flat mark where a phone's line has no room for the words. */
const DoneBtn = ({ x, onAsk, mark }: AskProps & { mark?: boolean }) => (
  <button type="button" className={mark ? 'wt-mk' : 'lnk wt-add'} data-wt="done" aria-haspopup="dialog" aria-label={`ติดต่อแล้ว ${x.name}`} onClick={(ev) => onAsk('done', x.r.d, ev.currentTarget)}>{mark ? <Icon name="check" size={20} /> : 'ติดต่อแล้ว'}</button>
);

/** On a phone: forty names (or as many as reach the one it begins at), and forty more each time the end of them comes near. */
const MORE = 40;
function Cards(p: NamesProps) {
  const { rows, here } = p, [shown, setShown] = useState(Math.max(MORE, here + MORE / 2)), end = useRef<HTMLDivElement>(null), said = useSaid(p, 0, shown), list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (here >= 0) list.current!.children[here]?.scrollIntoView({ block: 'center' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!end.current) return;
    const io = new IntersectionObserver((xs) => xs.some((x) => x.isIntersecting) && setShown((n) => n + MORE), { rootMargin: '600px' });
    io.observe(end.current);
    return () => io.disconnect();
  }, [shown, rows]);
  return (
    <>
      <ul className="wt-ul" ref={list}>{said.map((x) => <Card key={x.r.d.id} x={x} done={p.done} onAsk={p.onAsk} />)}</ul>
      {rows.length > shown && <div className="wt-end" ref={end} />}
    </>
  );
}
function Card({ x, done, onAsk }: AskProps & { done: boolean }) {
  const { engine: e, ui, set } = useApp();
  const { r, name, by } = x, { d } = r, may = e.canDeal('edit.deal', d), text = (x.what || x.note).slice(0, SEEN);
  return (
    <li data-id={d.id} aria-current={(ui.deal || ui.last.deal) === d.id || undefined}>
      <span className="wt-tx">
        <button type="button" className="wt-n" title={d.client} onClick={() => set({ deal: d.id })}><b><Th>{name}</Th>{r.g && <small> {jointWord(r)}</small>}</b></button>
        <Bits>
          {r.day ? <span className={x.when.tone || undefined}>{x.when.text}</span> : may ? <DayBtn x={x} onAsk={onAsk} /> : 'ยังไม่ใส่วัน'}
          {text && <span className={'wt-1' + (r.won ? ' won' : '')}><Th>{text}</Th></span>}
        </Bits>
      </span>
      {done && may && <DoneBtn mark x={x} onAsk={onAsk} />}
      {by.call && <a className="wt-mk" href={by.call} aria-label={`โทรหา ${by.name ? by.name + ' ของ ' : ''}${name}`}><Icon name="phone" size={20} /></a>}
    </li>
  );
}

/** Nobody is Waiting: what the tab is for, and where a customer becomes one. */
function NobodyYet() {
  const { engine: e, set } = useApp();
  return (
    <section className="card sl-empty-card">
      <b>ยังไม่มีลูกค้า Waiting</b>
      <span>ลูกค้าที่คาดว่ามีโอกาสซื้อ แต่ยังไม่พร้อมตอนนี้ จะมาอยู่ที่นี่ เรียงตามวันที่จะติดต่อใหม่{e.can('edit.deal') && ' | เปลี่ยนสถานะเป็น Waiting ได้ในตารางติดตาม'}</span>
      <button type="button" className="btn sm" onClick={() => set({ slView: 'table' })}>ไปที่ตารางติดตาม</button>
    </section>
  );
}
