import { fmtN } from '../lib/format';
import { countedFc, fmtMoney, statusSums, type Deal, type SalesState } from '../lib/sales';
import { CUST_STS, ST_APART, ST_DESC, ST_KIND, ST_WORD, type CustSt } from '../lib/custStatus';
import { APART_SHOW, type StGroup } from '../lib/statusGroups';
import { Status } from '../components/ui';

/**
 * The customers' statuses in the tracker's table (owner's pick "A กล่องสถานะ", 29 Dec 2569): the boxes between the filters
 * and the rows, and what a group that stands apart (Waiting, ไม่ได้งาน: lib/statusGroups.ts) says at its head and its end.
 */

/** Said wherever money stands apart from the total. */
const APART_WORD: Record<'wait' | 'lost', string> = { wait: 'แยกยอดไว้ ไม่นับใน Forecast รวม', lost: 'ไม่นับใน Forecast รวม' };
/** The word before a group's sum on a phone, where that line has no room. */
export const sumWord = (g: StGroup) => (g.st === 'wait' ? 'แยกยอดไว้' : g.st === 'lost' ? 'ไม่นับ' : 'Forecast');

/** How many customers each status has and their Forecast: the four that make Forecast รวม in one card, the two that stand
 *  apart in another. A press leaves that status alone in the table, another press brings all back. `base`: the open jobs
 *  the filters leave, whatever is picked here, so the figures stand still. `money` false: no sums (an account that may
 *  not see them, and the lens "เงินเข้าตามปี", whose sums are the year's). */
export function StatusBoxes({ S, base, today, attr, money, pick, onPick }: { S: SalesState; base: Deal[]; today: string; attr: boolean; money: boolean; pick?: CustSt; onPick: (st: CustSt | undefined) => void }) {
  const by = statusSums(S, base, today, attr), m = (n: number) => fmtMoney(Math.round(n));
  const cell = (k: CustSt) => (
    <button key={k} type="button" className={'cst-c' + (by[k].n ? '' : ' nil')} aria-pressed={pick === k} onClick={() => onPick(pick === k ? undefined : k)} title={pick === k ? 'กดอีกครั้งเพื่อดูทุกสถานะ' : ST_DESC[k]}>
      <Status kind={ST_KIND[k]}>{ST_WORD[k]}</Status>
      <span className="cst-v">
        <span className="cst-n">{fmtN(by[k].n)}<small>ราย</small></span>
        {money && <span className="cst-m">{by[k].fc ? m(by[k].fc) : '—'}</span>}
      </span>
    </button>
  );
  return (
    <div className="cst" role="group" aria-label="สถานะลูกค้า">
      <div className="cst-boxes">
        <div className="card cst-box">
          <div className="cst-h"><span>{money ? 'งานเปิดที่นับใน Forecast รวม' : 'งานที่กำลังทำ'}</span>{money && <b>{m(countedFc(by))}</b>}</div>
          <div className="cst-cells c4">{CUST_STS.filter((k) => !ST_APART.includes(k)).map(cell)}</div>
        </div>
        <div className="card cst-box">
          <div className="cst-h"><span>{money ? APART_WORD.wait : 'แยกไว้ต่างหาก'}</span></div>
          <div className="cst-cells c2">{ST_APART.map(cell)}</div>
        </div>
      </div>
    </div>
  );
}

/** A group's name, a status's with its mark. */
export const GroupName = ({ g }: { g: StGroup }) => <>{g.st && <i className={'st cst-mark ' + ST_KIND[g.st]} aria-hidden="true" />}{g.name}</>;
/** What a reader is told a group is. */
export const groupWord = (g: StGroup) => (g.st ? 'สถานะ ' : 'หมวด ') + g.name;

/** A group's counts: "4 ราย", then in words what is to be done: "ถึงวันติดต่อ 3" and "ค้าง 1" (red), "ยังไม่ใส่วันติดต่อ 12",
 *  "พร้อมปิด 1" (green); a status that stands apart says so (`money`: its sum is there to be read). `ro`: whoever only
 *  reads is not told what to press. */
export function GroupMeta({ g, sum, money, ro }: { g: StGroup; sum: { n: number; late: number; day: number; noDay: number; rd: number }; money: boolean; ro: boolean }) {
  return (
    <>
      <span className="sl-s-n">{fmtN(sum.n)} ราย</span>
      {sum.day > 0 && <span className="sl-s-od" title="ลูกค้า Waiting ที่ถึงวันที่ตั้งไว้ว่าจะติดต่อใหม่แล้ว">ถึงวันติดต่อ {fmtN(sum.day)}</span>}
      {sum.late > 0 && <span className="sl-s-od" title="ไม่ได้ติดต่อเกิน 14 วัน">ค้าง {fmtN(sum.late)}</span>}
      {sum.noDay > 0 && <span className="sl-s-n cst-nd" title={ro ? undefined : 'กดที่สถานะของลูกค้าเพื่อใส่วันที่จะติดต่อใหม่'}>ยังไม่ใส่วันติดต่อ {fmtN(sum.noDay)}</span>}
      {sum.rd > 0 && <span className="sl-s-rd" title="งานที่พร้อมปิด">พร้อมปิด {fmtN(sum.rd)}</span>}
      {g.st && money && <span className="cst-note">{APART_WORD[g.st]}</span>}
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
