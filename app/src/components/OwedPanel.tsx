import { Fragment, useEffect, useId, useLayoutEffect, useRef, type HTMLAttributes, type KeyboardEvent } from 'react';
import { useApp } from '../state';
import { dayTh, instSub, instText, jointWords, payerName } from '../lib/cashUi';
import { daysBetween, fmtN } from '../lib/format';
import { dueIn, dueOpts, inYear, kindOf, ofKind, otherYears, owedSum, type OwedKind, type OwedRow } from '../lib/owed';
import { ownersLine, ownersShort } from '../lib/owners';
import { ymTh } from '../lib/payCheck';
import { fmtMoney, type CashLine, type SalesState } from '../lib/sales';
import { shortName } from '../lib/salesUi';
import { quoteOf } from '../lib/wonDocs';
import { Bits, SubBits } from './Bits';
import { CoAvatar } from './CoAvatar';
import { openDocFile } from './DocAttach';
import { Icon } from './icons';
import { lessMotion } from './motion';
import { tipOf } from './MonthCheck';
import { Select } from './Select';
import { useMedia } from './Sidebar';
import { Th } from './Th';

const m0 = (n: number) => fmtMoney(Math.round(n * 100) / 100) || '0';
/** The tabs over the list: each kind in full, and where there is less room. */
const TABS: { k: OwedKind | ''; word: string; short?: string }[] = [{ k: '', word: 'ทั้งหมด' }, { k: 'late', word: 'เลยกำหนด' }, { k: 'wait', word: 'รอชำระ' }, { k: 'undated', word: 'ยังไม่กำหนดวัน', short: 'ยังไม่มีวัน' }];
const wordOf = (k: OwedKind | '', short?: boolean) => TABS.find((t) => t.k === k)![short ? 'short' : 'word'] || TABS.find((t) => t.k === k)!.word;

/** When the first of a job's money is due, under its name. */
const whenOf = (l: CashLine, today: string) => (!l.date ? 'ยังไม่กำหนดวันรับ' : l.status === 'late' ? `เลยกำหนด ${fmtN(l.lateDays)} วัน` : l.date === today ? 'ครบกำหนดวันนี้' : `ครบกำหนดอีก ${fmtN(daysBetween(today, l.date))} วัน`);
/** How one of its amounts stands. */
const standOf = (l: CashLine, today: string, short: boolean) =>
  l.kind === 'got' ? 'รับแล้ว' : !l.date ? 'ยังไม่มีวัน' : l.status === 'late' ? `${short ? 'เลย' : 'เลยกำหนด'} ${fmtN(l.lateDays)} วัน` : l.date === today ? 'วันนี้' : `อีก ${fmtN(daysBetween(today, l.date))} วัน`;

/** The jobs in a box of their own that scrolls (owner, 29 Dec 2569: "ใช้เป็นแบบ scoll bar แทนได้มั้ยเพื่อให้เลื่อนไม่ต้องกดแสดงทั้งหมด").
 *  What the css draws of it (owed.css): `data-long` with something to scroll to, `data-past` and `data-more` while some of it is
 *  above or below; and for a touch screen, whose own bar is there only while a finger moves it, how long that bar is and where. */
export function Scroller({ children, ...p }: HTMLAttributes<HTMLDivElement>) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!, out = el.parentElement!;
    const say = () => {
      const { scrollTop: at, scrollHeight: all, clientHeight: seen } = el;
      out.toggleAttribute('data-long', all - seen > 1);
      out.toggleAttribute('data-past', at > 1);
      out.toggleAttribute('data-more', all - seen - at > 1);
      out.style.setProperty('--len', `${(seen / all) * 100}%`);
      out.style.setProperty('--at', `${(at / all) * 100}%`);
    };
    const ro = new ResizeObserver(say);
    [el, el.firstElementChild!].forEach((x) => ro.observe(x));
    el.addEventListener('scroll', say, { passive: true });
    return () => (ro.disconnect(), el.removeEventListener('scroll', say));
  }, []);
  return <div className="owp-l"><div className="owp-x" ref={box}><div {...p}>{children}</div></div><i className="owp-bar" aria-hidden="true" /></div>;
}

/** The job open: whose, every installment of it, of any year, and what they add up to. */
function Job({ S, r, year, today, phone, id }: { S: SalesState; r: OwedRow; year: string; today: string; phone: boolean; id: string }) {
  const { engine: e, set } = useApp();
  const d = r.deal, name = payerName(r.lines[0], shortName), qt = quoteOf(S, d), file = e.can('docs.open') ? qt.doc : undefined;
  // what sets it apart: closed, of another year than the one on show (as the Sales Tracker marks them in its เงินเข้าตามปี),
  // a joint quotation; and why its figures do not add up by themselves
  const apart = [d.jobStatus === 'closed' ? 'ปิดงานแล้ว' : '', d.year === year ? '' : `งานปี ${d.year}`, r.joint ? jointWords(r.joint) : ''];
  const why = [r.forecast != null && `Forecast ${m0(r.forecast)}`, r.off > 0 && `ถือว่ารับครบ ขาด\u00a0${m0(r.off)}`, r.off < 0 && `เกินแผน ${m0(-r.off)}`];
  // (a name longer than its column in the row of facts, or with a word that is, has a line of its own)
  const long = name.length > 26, own = long || name.split(/\s/).some((w) => w.length > 14);
  const act = !r.all.some((l) => l.src === 'plan') ? 'ตั้งแผนชำระ' : r.all.some((l) => l.kind === 'owed' && !l.date) ? 'กำหนดวันครบกำหนด' : 'แก้แผนชำระ';
  return (
    <div className="owp-d" id={id} {...(phone ? {} : { role: 'tabpanel', 'aria-label': name })}>
      {phone ? (
        <p className="owp-f"><SubBits w={[qt.no, d.section && `หมวด ${d.section}`, d.resp && `ผู้รับผิดชอบ ${ownersShort(d)}`, ...apart]} /></p>
      ) : (
        <dl className={'owp-w' + (own ? ' own' : '') + (long ? ' long' : '')}>
          <div><dt>ลูกค้า</dt><dd title={d.client}><Th>{name}</Th></dd>{apart.some(Boolean) && <dd className="owp-f"><SubBits w={apart} /></dd>}</div>
          {qt.no && <div><dt>ใบเสนอราคา</dt><dd>{qt.no}</dd></div>}
          {d.section && <div><dt>หมวด</dt><dd><Th>{d.section}</Th></dd></div>}
          {d.resp && <div><dt>ผู้รับผิดชอบ</dt><dd title={ownersLine(d)}>{ownersShort(d)}</dd></div>}
        </dl>
      )}
      <ul className="owp-i">
        {r.all.map((l) => (
          <li key={l.id} className={l.kind === 'got' ? 'got' : kindOf(l)}>
            <span>{l.n > 0 ? instText(l) : instSub(l)}</span>
            <b className={m0(l.amt).length > 9 ? 'long' : undefined}>{m0(l.amt)}</b>
            <span>{l.date ? dayTh(l.date) : l.kind === 'got' ? 'ไม่มีวันที่รับ' : 'ยังไม่กำหนดวันรับ'}</span>
            <em>{standOf(l, today, phone)}</em>
          </li>
        ))}
        {e.canDeal('edit.pay', d) && <li className="act"><button type="button" onClick={() => set({ deal: d.id, dpPlan: 'edit' })}><Icon name="pen" size={20} /><span><Th>{act}</Th></span></button></li>}
      </ul>
      {why.some(Boolean) && <p className="owp-f"><SubBits w={why} /></p>}
      <p className="owp-p" aria-hidden="true"><i style={{ width: `${+(Math.min(1, r.total ? r.got / r.total : 0) * 100).toFixed(3)}%` }} /></p>
      <div className="owp-e">
        <dl>
          <div><dt>ยอดทั้งหมด</dt><dd>{m0(r.total)}</dd></div>
          <div><dt>รับแล้ว</dt><dd>{m0(r.got)}</dd></div>
          <div><dt>{r.owedAll > r.owed ? 'ค้างรับทั้งงาน' : 'ค้างรับ'}</dt><dd>{m0(r.owedAll)}</dd></div>
        </dl>
        {file && <button type="button" className="owp-file" aria-label="เปิดไฟล์ใบเสนอราคา" title="เปิดไฟล์ใบเสนอราคา" onClick={() => void openDocFile(e, file).catch(() => {})}><Icon name="notes" size={20} /></button>}
        {e.can('view.sales') && <button type="button" className="owp-go" onClick={() => set({ deal: d.id })}>เปิดงาน</button>}
      </div>
    </div>
  );
}

/**
 * "ค้างรับรายลูกค้า" under the Cashflow cards (owner, 29 Dec 2569: "ยอดที่ค้างรับเป็นของใครบ้าง", then the dark panel of the drawing of the
 * page): who still owes in the year picked over the page ("เลือกปี 2572 แต่ข้อมูลยังเป็น 2570"), the longest late first, in a list that
 * scrolls in its box, and beside it the job picked in it; on a phone that job opens under its line. Tabs for what is late, not due
 * yet, or without a due date; "เดือนที่ครบกำหนด" ("เพิ่ม filter เลือกเดือนให้หน่อย") for one month of the year; and what the other years are
 * still to bring, a press away. lib/owed.ts works it out from the lines the cards count, through the page's own filter.
 * `rows`: of every year (lib/owed ofEveryYear); `year`: the one on show, `onYear` picks another.
 */
export function OwedPanel({ S, rows: every, year, onYear, today }: { S: SalesState; rows: OwedRow[]; year: string; onYear: (y: string) => void; today: string }) {
  const { engine: e, ui, set } = useApp();
  // (under this a list and a job no longer stand side by side)
  const phone = useMedia('(max-width: 960px)');
  const id = useId(), card = useRef<HTMLElement>(null), pressed = useRef<{ el: HTMLElement; top: number } | null>(null);
  const mine = inYear(every, year), others = otherYears(every, year), rest = others.reduce((a, y) => a + y.owed, 0);
  // (nothing owed in any month: nothing to pick; what was picked before is kept, and counts again once something is)
  const month = mine.length ? ui.slOwedM : '', due = dueIn(mine, month), tab = due.length ? ui.slOwedTab : '';
  const rows = ofKind(due, tab), K = owedSum(rows);
  const cur = rows.find((r) => r.deal.id === ui.slOwedJob) || (phone ? undefined : rows[0]);
  /** Another list: from its start, its first job open. */
  const list = (p: { slOwedM?: string; slOwedTab?: OwedKind | '' }) => set({ ...p, slOwedJob: '' });
  const month1 = (m: string) => list({ slOwedM: m, slOwedTab: '' });
  // (a button that leads elsewhere goes with what it stood in: what it leads to takes the focus)
  const focus = (what: string) => card.current?.querySelector<HTMLElement>(what)?.focus({ preventScroll: true });
  // the line picked in sight in its box, clear of the soft ends of it (owed.css), also back on the page or with its place changed;
  // on a phone with its job, and after a press first kept under the finger (a job open above it has just closed)
  useLayoutEffect(() => {
    const p = pressed.current, line = card.current?.querySelector('.owp-r:is([aria-selected=true],[aria-expanded=true])'), box = line?.closest('.owp-x');
    pressed.current = null;
    if (!line || !box) return;
    if (p) box.scrollTop += p.el.getBoundingClientRect().top - p.top;
    const b = box.getBoundingClientRect(), top = line.getBoundingClientRect().top - b.top - 20;
    const low = (box.querySelector('.owp-d') || line).getBoundingClientRect().bottom - b.bottom + 36;
    const behavior = p && !lessMotion() ? 'smooth' : 'auto';
    box.scrollBy({ top: top < 0 ? top : Math.max(0, Math.min(top, low)), behavior });
    if (p) box.scrollIntoView({ block: 'nearest', behavior });
  }, [cur?.deal.id, cur && rows.indexOf(cur), phone]);
  const keys = (ev: KeyboardEvent) => {
    const i = rows.findIndex((r) => r === cur), to = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: rows.length - 1 }[ev.key];
    if (to == null) return;
    ev.preventDefault();
    if (!rows[to]) return;
    set({ slOwedJob: rows[to].deal.id });
    card.current?.querySelectorAll<HTMLElement>('.owp-r')[to].focus();
  };
  const row = (r: OwedRow) => {
    const l = r.lines[0], k = kindOf(l), on = r === cur, d = r.deal, c = d.gid != null ? e.company(d.gid) : undefined;
    const says = phone ? { 'aria-expanded': on, 'aria-controls': on ? id : undefined } : { role: 'tab', 'aria-selected': on, 'aria-controls': id, tabIndex: on ? 0 : -1 };
    return (
      <button key={d.id} type="button" className={'owp-r ' + k} title={tipOf(S, d, l)} {...says} onClick={(ev) => {
        if (phone) pressed.current = { el: ev.currentTarget, top: ev.currentTarget.getBoundingClientRect().top };
        set({ slOwedJob: phone && on ? '' : d.id });
      }}>
        <CoAvatar name={c?.name || d.client} web={c?.web} set={c?.set} size={42} />
        <span className="owp-n"><b><Th>{payerName(l, shortName)}</Th></b><small><Bits>{whenOf(l, today)}{r.lines.length > 1 && `${fmtN(r.lines.length)} งวด`}</Bits></small></span>
        {!phone && <span className="owp-k" aria-hidden="true">{wordOf(k, true)}</span>}
        <span className="owp-a"><span className="sr-only">ค้างรับ </span>{m0(r.owed)}</span>
      </button>
    );
  };
  const job = cur && <Job S={S} r={cur} year={year} today={today} phone={phone} id={id} />;
  return (
    <section className={'owp' + (due.length ? '' : ' none')} aria-labelledby="ow-t" ref={card}>
      <div className="owp-h">
        <div className="owp-tt">
          <h3 id="ow-t" tabIndex={-1}>ค้างรับรายลูกค้า <span>{month ? ymTh(month) : `ปี ${year}`}</span></h3>
          <Bits>
            {due.length > 0 && <span>{m0(K.owed)} บาท จาก {fmtN(K.jobs)} งาน</span>}
            {!mine.length && (others.length ? 'ไม่มียอดค้างรับในปีนี้' : 'ไม่มียอดค้างรับในปีนี้และปีอื่น')}
            {others.length > 0 && (
              <Select
                variant="tool" className="owp-oy" label="ปีอื่นที่ยังค้างรับ" value="" shown={`ปีอื่นอีก ${m0(rest)}`} ariaLabel={`ปีอื่นอีก ${m0(rest)} บาท เลือกดูปีอื่น`} width={300}
                options={others.map((y) => ({ v: y.year, label: `ปี ${y.year}`, sub: [`${fmtN(y.jobs)} งาน`, y.late > 0 && `เลยกำหนด ${m0(y.late)}`, y.undated > 0 && `ยังไม่กำหนดวันรับ ${m0(y.undated)}`].filter(Boolean).join(' | '), n: `${m0(y.owed)} บาท` }))}
                onChange={(y) => (onYear(y), focus('h3'))}
              />
            )}
          </Bits>
        </div>
        {due.length > 0 && (
          <div className="owp-tabs" role="group" aria-label="ค้างรับแบบไหน">
            {TABS.map(({ k }) => {
              const n = ofKind(due, k).length;
              return <button key={k} type="button" className="owp-tab" aria-pressed={tab === k} disabled={!n && tab !== k} onClick={() => list({ slOwedTab: k })}>{wordOf(k, phone)} <i>{fmtN(n)}<span className="sr-only"> งาน</span></i></button>;
            })}
          </div>
        )}
        {mine.length > 0 && <Select variant="tool" className="owp-mo" prefix="เดือนที่ครบกำหนด" label="เดือนที่ครบกำหนด" value={month} shown={month ? undefined : 'ทั้งปี'} options={dueOpts(mine, month, year)} onChange={month1} align="end" width={300} />}
      </div>
      {rows.length > 0 ? (
        <div className="owp-b">
          {phone ? (
            <Scroller key={year + month + tab}>{rows.map((r) => <Fragment key={r.deal.id}>{row(r)}{r === cur && job}</Fragment>)}</Scroller>
          ) : (
            <><Scroller key={year + month + tab} role="tablist" aria-orientation="vertical" aria-labelledby="ow-t" onKeyDown={keys}>{rows.map(row)}</Scroller>{job}</>
          )}
        </div>
      ) : mine.length > 0 && (
        <p className="owp-none">
          <Bits>
            {due.length ? `ไม่มียอดค้างรับที่${wordOf(tab)}` : 'ไม่มียอดค้างรับที่ครบกำหนดในเดือนนี้'}
            {due.length ? <button type="button" className="lnk" onClick={() => (list({ slOwedTab: '' }), focus('.owp-tab'))}>ดูทั้งหมด</button> : <button type="button" className="lnk" onClick={() => (month1(''), focus('.owp-mo'))}>ดูทั้งปี {year}</button>}
          </Bits>
        </p>
      )}
    </section>
  );
}
