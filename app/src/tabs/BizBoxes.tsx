import { useId, type ReactNode } from 'react';
import { Bits } from '../components/Bits';
import type { BizGroup, BizOverview, BizSales, BizWin } from '../lib/bizOverview';
import type { ExecWeek } from '../lib/execSummary';
import { NONE } from '../lib/sales';
import { shortName } from '../lib/salesUi';
import { ST_WORD } from '../lib/custStatus';
import { dmTh, fmtN, shareTh } from '../lib/format';
import { CoAvatar } from '../components/CoAvatar';
import { Rhythm } from '../components/Rhythm';

/**
 * The boxes under the key figures of ภาพรวมธุรกิจ, as the Sales Tracker's Dashboard had them (owner, Dec 2569, of the page
 * without them: "อยากให้มีช่องอะไรต่าง ๆ คล้าย ๆ ใน Dashboard ด้วย ให้ดูมีอะไรหน่อย"): who sells the most, the contacts by week,
 * what came in of the Forecast, and how the sales ended. The figures are the page's own (lib/bizOverview.ts) and the other
 * page's (lib/execSummary.ts); a box says none that another place of the page says too.
 */

/** Money as the page shows it: a plain figure, "—" for none. */
export const baht = (n: number) => (n ? Math.round(n).toLocaleString('en-US') : '—');

/** What the round logo of a job's customer is drawn from (components/CoAvatar). */
export interface BizFace { web?: string; set?: string; ckey?: string }

/** A box's headline: the figure, and in words beside it what it is. */
const Lead = ({ n, zero, children }: { n: ReactNode; zero?: boolean; children: ReactNode }) => (
  <p className="bz-lead"><b className={'num' + (zero ? ' z' : '')}>{n}</b><span>{children}</span></p>
);

/** The one with the most received (without ดูยอดเงิน the most jobs won, and no order that would tell the money), and those
 *  who follow, all by the same measure: while the first received nothing, their Forecast. A job nobody is named on is no
 *  one's, and is listed last. `whole`: the page's money card is of a period, and this money is the whole of each job. */
function Seller({ o, canMoney, whole }: { o: BizOverview; canMoney: boolean; whole: boolean }) {
  const all = canMoney ? o.sales.people : [...o.sales.people].sort((a, b) => b.won - a.won || b.n - a.n || a.name.localeCompare(b.name, 'th'));
  const [top, ...next] = all.filter((p) => p.name !== NONE), nobody = all.filter((p) => p.name === NONE), rest = [...next, ...nobody];
  const fc = canMoney && !!top && !top.ac && top.fc > 0;
  const sum = (p: BizGroup) => (canMoney ? baht(fc ? p.fc : p.ac) : fmtN(p.won));
  const jobs = (p: BizGroup) => (canMoney ? `ปิดได้ ${fmtN(p.won)} จาก ${fmtN(p.n)}\u00a0งาน` : `จากทั้งหมด ${fmtN(p.n)}\u00a0งาน`);
  const shown = rest.length > 3 ? 2 : 3;
  return (
    <section className="bz-box bz-top hero" aria-labelledby="bz-b-top">
      <h3 id="bz-b-top">{!next.length ? 'ผู้รับผิดชอบ' : canMoney ? 'ผู้ทำยอดสูงสุด' : 'ผู้ปิดการขายได้มากที่สุด'}</h3>
      {top ? (
        <>
          <div className="bz-top-who">
            <CoAvatar colored name={top.name} size={72} ring="rgba(255,255,255,.9)" />
            <div><b>{top.name}</b><span>{jobs(top)}</span></div>
          </div>
          <div className="bz-top-n">
            <span>{!canMoney ? 'ปิดการขายได้' : fc ? 'ยังไม่มีเงินเข้า Forecast' : whole ? 'รับเงินแล้วรวมทุกงวด' : 'รับเงินแล้ว'}</span>
            <b className="num">{sum(top)}{(!canMoney || fc || top.ac > 0) && <small>{canMoney ? 'บาท' : 'งาน'}</small>}</b>
          </div>
        </>
      ) : <p>{nobody.length ? 'ใส่ชื่อผู้รับผิดชอบในตารางของ Sales Tracker แล้วชื่อจะขึ้นที่นี่' : o.filtered ? 'ไม่มีงานตามตัวกรอง' : `ยังไม่มีงานขายในปี ${o.year}`}</p>}
      {rest.length > 0 && (
        <div className="bz-top-r">
          {rest.slice(0, shown).map((p) => (
            <div key={p.name}><b>{p.name === NONE ? 'ยังไม่ระบุ' : p.name}</b><b className="num">{sum(p)}{canMoney ? '' : ' งาน'}</b><span>{jobs(p)}</span></div>
          ))}
          {rest.length > shown && <span>และอีก {fmtN(next.length - shown)} คน{nobody.map((p) => ` | ยังไม่ระบุชื่อ ${fmtN(p.n)}\u00a0งาน`)}</span>}
        </div>
      )}
    </section>
  );
}

/** The contacts of the last weeks, this one (not over yet) in words, as the page การติดต่อและการขาย counts them. Weeks with
 *  none at all are said, not drawn: a level line at the foot reads as a chart that did not load. */
function Contacts({ weeks }: { weeks: ExecWeek[] }) {
  const [before, now] = weeks.slice(-2).map((w) => w.count), any = weeks.some((w) => w.count > 0);
  return (
    <section className="card bz-box" aria-labelledby="bz-b-ct">
      <h3 id="bz-b-ct">การติดต่อรายสัปดาห์</h3>
      <div><Lead n={fmtN(now)} zero={!now}>ครั้งในสัปดาห์นี้</Lead><span className="t-sec">{any ? `สัปดาห์ก่อน ${fmtN(before)} ครั้ง นับจันทร์ถึงอาทิตย์` : `ไม่มีการติดต่อใน ${fmtN(weeks.length)} สัปดาห์ล่าสุด`}</span></div>
      {any && <Rhythm weeks={weeks} two />}
    </section>
  );
}

const R = 60, C = 2 * Math.PI * R;
/** What came in of the Forecast as a ring, its per cent said in words; a small gap is left until all of it came in. Read in
 *  whole baht, as the two amounts are written. */
function Received({ whole, ...sum }: { ac: number; fc: number; whole: boolean }) {
  const id = useId(), ac = Math.round(sum.ac), fc = Math.round(sum.fc);
  const on = fc > 0 ? (ac >= fc ? C : Math.min((ac / fc) * C, C - 20)) : 0, per = fc > 0 ? shareTh(ac / fc) : '—';
  return (
    <section className="card bz-box bz-fc" aria-labelledby="bz-b-fc">
      <h3 id="bz-b-fc">รับเงินแล้วเทียบ Forecast</h3>
      <div className="bz-ring">
        <svg viewBox="0 0 140 140" aria-hidden="true">
          <defs><linearGradient id={id} x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1F5BD8" /><stop offset="1" stopColor="#7FA0EC" /></linearGradient></defs>
          <circle className="all" cx="70" cy="70" r={R} />
          {on > 0 && ac > 0 && <circle className="got" cx="70" cy="70" r={R} stroke={`url(#${id})`} strokeDasharray={`${on} ${C}`} transform="rotate(-90 70 70)" />}
        </svg>
        <p><b className={'num' + (fc > 0 && ac > 0 ? '' : ' z') + (per.length > 4 ? ' long' : '')}>{per}</b><span>{fc > 0 ? 'ของ Forecast' : 'ยังไม่มี Forecast'}</span></p>
      </div>
      <dl className="bz-key">
        <div><dt><i className="on" />{whole ? 'Actual รวมทุกงวด' : 'Actual รับแล้ว'}</dt><dd className="num">{baht(ac)}</dd></div>
        <div><dt><i />Forecast</dt><dd className="num">{baht(fc)}</dd></div>
      </dl>
    </section>
  );
}

/** How the sales ended: the win rate in words, every job in one thin bar (the ones that ended, then those without a result
 *  yet: being sold, or Waiting), and the latest jobs won. */
function Results({ X, lost, wait, canMoney, face, onOpen }: { X: BizSales; lost: number; wait: number; canMoney: boolean; face?: (id: string) => BizFace; onOpen: (id: string) => void }) {
  const decided = X.won + X.no, noResult = lost - X.no;
  const parts = [['won', 'ปิดได้', X.won], ['no', 'ไม่ได้งาน', lost], ['sell', 'เสนอขาย', X.jobs - X.won - lost - wait], ['wait', ST_WORD.wait, wait]] as const;
  // (the list's own head says that an amount is the money received; a Forecast says so itself)
  const sub = (w: BizWin) => <Bits>{[w.at && dmTh(w.at), w.svc, canMoney && w.amt ? `${w.fc ? 'Forecast\u00a0' : ''}${baht(w.amt)}` : w.who]}</Bits>;
  return (
    <section className="card bz-box bz-res" aria-labelledby="bz-b-res">
      <h3 id="bz-b-res">ผลการขาย</h3>
      <div>
        <Lead n={decided ? shareTh(X.won / decided) : '—'} zero={!X.won}>Win rate</Lead>
        <span className="t-sec">{decided ? `ปิดได้ ${fmtN(X.won)} จาก ${fmtN(decided)} งานที่รู้ผล` : 'ยังไม่มีงานที่รู้ผล'}{noResult > 0 && ` ไม่รวม ${fmtN(noResult)} งานที่ปิดโดยไม่ระบุผล`}</span>
      </div>
      <div className="bz-split">
        <span aria-hidden="true">{parts.map(([k, , n]) => n > 0 && <i key={k} className={k} style={{ flexGrow: n }} />)}</span>
        <ul>{parts.map(([k, label, n]) => <li key={k}><i className={k} aria-hidden="true" />{label} <b className="num">{fmtN(n)}</b></li>)}</ul>
      </div>
      <div className="bz-wins">
        <span className="t-meta">ปิดการขายได้ล่าสุด{canMoney && X.wins.some((w) => w.amt && !w.fc) && ' และเงินที่รับแล้ว'}</span>
        {X.wins.map((w) => (
          <div key={w.id}>
            <CoAvatar colored name={w.name} size={32} {...face?.(w.id)} />
            <span>
              <button type="button" className="ex-name bz-name" title={w.name} onClick={() => onOpen(w.id)}>{shortName(w.name)}</button>
              <span className="num t-sec">{sub(w)}</span>
            </span>
          </div>
        ))}
        {!X.wins.length && <span className="t-sec">ยังไม่มีงานที่ปิดได้</span>}
      </div>
    </section>
  );
}

export function BizBoxes({ o, canMoney, whole = false, contacts, face, onOpen }: {
  o: BizOverview; canMoney: boolean;
  /** The money card above is of a period (or of การรับเงิน): the boxes say that theirs is the jobs' whole money. */
  whole?: boolean;
  /** The contacts of the last weeks (lib/execSummary contactWeeks); null when today is outside the period picked. */
  contacts: ExecWeek[] | null;
  face?: (dealId: string) => BizFace;
  onOpen: (dealId: string) => void;
}) {
  return (
    <div className="bz-boxes">
      <Seller o={o} canMoney={canMoney} whole={whole} />
      {contacts && <Contacts weeks={contacts} />}
      {canMoney && <Received ac={o.total.ac} fc={o.total.fc} whole={whole} />}
      <Results X={o.sales} lost={o.total.lost} wait={o.total.wait} canMoney={canMoney} face={face} onOpen={onOpen} />
    </div>
  );
}
