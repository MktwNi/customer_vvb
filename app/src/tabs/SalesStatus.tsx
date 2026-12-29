import { fmtN } from '../lib/format';
import { countedFc, fmtMoney, statusSums, type Deal, type SalesState } from '../lib/sales';
import { CUST_STS, ST_APART, ST_DESC, ST_WORD, type CustSt } from '../lib/custStatus';
import { APART_SHOW, type StGroup } from '../lib/statusGroups';
import { Bits } from '../components/Bits';
import { StIcon, StWord } from '../components/StIcon';
import { Chevron } from '../components/StageTrack';

/**
 * The customers' statuses in the tracker's table (owner's pick "A กล่องสถานะ", 29 Dec 2569): the boxes between the filters
 * and the rows, what the group that stands apart (ไม่ได้งาน: lib/statusGroups.ts) says at its head and its end, and the way to
 * the customers who are Waiting, whom the table does not hold (tabs/SalesWait.tsx).
 */

/** Said wherever money stands apart from the total. */
const NOT_IN = 'ไม่นับใน Forecast รวม';
/** The word before a group's sum on a phone, where that line has no room. */
export const sumWord = (g: StGroup) => (g.st ? 'ไม่นับ' : 'Forecast');

/** How many customers each status has and their Forecast: the four that make Forecast รวม in one card, the two that stand
 *  apart in another. Here the marks of the rows are read by their words. A press leaves that status alone in the table,
 *  another press brings all back; on Waiting it opens their tab. `base`: the open jobs the filters leave, whatever is picked
 *  here, so the figures stand still. `money` false: no sums (an account that may not see them, and the lens "เงินเข้าตามปี",
 *  whose sums are the year's). */
export function StatusBoxes({ S, base, today, attr, money, pick, onPick, onWait }: { S: SalesState; base: Deal[]; today: string; attr: boolean; money: boolean; pick?: CustSt; onPick: (st: CustSt | undefined) => void; onWait: () => void }) {
  const by = statusSums(S, base, today, attr), m = (n: number) => fmtMoney(Math.round(n));
  const cell = (k: CustSt) => {
    const go = k === 'wait', does = go ? { title: SEE_WAIT, onClick: onWait } : { 'aria-pressed': pick === k, title: pick === k ? 'กดอีกครั้งเพื่อดูทุกสถานะ' : ST_DESC[k], onClick: () => onPick(pick === k ? undefined : k) };
    return (
      <button key={k} type="button" className={'cst-c' + (by[k].n ? '' : ' nil') + (go ? ' go' : '')} {...does}>
        <span className="cst-w"><StWord st={k}>{ST_WORD[k]}</StWord>{go && <Chevron size={13} />}</span>
        <span className="cst-v">
          <span className="cst-n">{fmtN(by[k].n)}<small>ราย</small></span>
          {money && <span className="cst-m">{by[k].fc ? m(by[k].fc) : '—'}</span>}
        </span>
      </button>
    );
  };
  return (
    <div className="cst" role="group" aria-label="สถานะลูกค้า">
      <div className="cst-boxes">
        <div className="card cst-box">
          <div className="cst-h"><span>{money ? 'งานเปิดที่นับใน Forecast รวม' : 'งานที่กำลังทำ'}</span>{money && <b>{m(countedFc(by))}</b>}</div>
          <div className="cst-cells c4">{CUST_STS.filter((k) => !ST_APART.includes(k)).map(cell)}</div>
        </div>
        <div className="card cst-box">
          <div className="cst-h"><span>{money ? 'แยกยอดไว้ ' + NOT_IN : 'แยกไว้ต่างหาก'}</span></div>
          <div className="cst-cells c2">{ST_APART.map(cell)}</div>
        </div>
      </div>
    </div>
  );
}

const SEE_WAIT = `ดูในแท็บ ${ST_WORD.wait}`;
/** The customers who are Waiting are not in the table: said where a search, a list or "ค้างติดตาม" would have found them
 *  (`sign`: lib/waitList.ts waitSign), and, without one, where nobody else is left in the year. A press opens their tab. */
export function WaitSign({ sign, year, onGo }: { sign: { n: number; due: boolean } | null; year: string; onGo: () => void }) {
  return (
    <p className="sl-wsign">
      <Bits>
        {sign ? <span>มีลูกค้า {ST_WORD.wait} {sign.due ? 'ที่ถึงวันติดต่อแล้ว' : 'ตรงกับตัวกรองนี้'} <b>{fmtN(sign.n)}</b> ราย</span> : <span>ลูกค้าที่ยังเปิดอยู่ของปี {year} เป็น {ST_WORD.wait} ทั้งหมด</span>}
        <button type="button" className="lnk" onClick={onGo}>{SEE_WAIT}</button>
      </Bits>
    </p>
  );
}

/** A group's name, a status's with its mark. */
export const GroupName = ({ g }: { g: StGroup }) => <>{g.st && <StIcon st={g.st} />}{g.name}</>;
/** What a reader is told a group is. */
export const groupWord = (g: StGroup) => (g.st ? 'สถานะ ' : 'หมวด ') + g.name;

/** A group's counts: "4 ราย", then in words what is to be done: "ค้าง 1" (red), "พร้อมปิด 1" (green); the status that stands
 *  apart says so (`money`: its sum is there to be read). */
export function GroupMeta({ g, sum, money }: { g: StGroup; sum: { n: number; late: number; rd: number }; money: boolean }) {
  return (
    <>
      <span className="sl-s-n">{fmtN(sum.n)} ราย</span>
      {sum.late > 0 && <span className="sl-s-od" title="ไม่ได้ติดต่อเกิน 14 วัน">ค้าง {fmtN(sum.late)}</span>}
      {sum.rd > 0 && <span className="sl-s-rd" title="งานที่พร้อมปิด">พร้อมปิด {fmtN(sum.rd)}</span>}
      {g.st && money && <span className="cst-note">{NOT_IN}</span>}
    </>
  );
}

/** The end of a long group that shows its first rows only (lib/statusGroups.ts cutRows): the way to all of it, and back.
 *  `n`: its customers, as its head counts them. */
export function GroupMore({ g, n, all, onAll, phone }: { g: StGroup; n: number; all: boolean; onAll: () => void; phone?: boolean }) {
  if (!g.st || g.rows.length <= APART_SHOW + 1) return null;
  const said = all ? 'แสดงน้อยลง' : `แสดงทั้งหมด ${fmtN(n)} ราย`;
  const b = <button type="button" className="lnk cst-more" aria-expanded={all} aria-label={`${said} ของ${groupWord(g)}`} onClick={onAll}>{said}</button>;
  return phone ? b : <tr className="cst-more-r"><td /><td colSpan={9}>{b}</td></tr>;
}
