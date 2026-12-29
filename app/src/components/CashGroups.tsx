import type { ReactNode } from 'react';
import { fmtMoney } from '../lib/sales';
import { SubBits } from './Bits';
import { Icon, type IconName } from './icons';

/**
 * A list of Cashflow told in groups: the lines of ตรวจรับเงิน (MonthCheck.tsx) and of ตรวจเงินออก (ExpCash.tsx), one kind of
 * money after the other in a month, one month after the other in a year. Each group is a white card of its own, as on the
 * Sales Tracker (.sl-group), never a band of colour in one long table (owner, 29 Dec 2569: "ไม่ชอบที่คั่นด้วยสีแบบนี้เลย"). On
 * top of the card stand its name, how many lines it has and their sum; on a computer the columns' names stand once over
 * all the cards, for the eye, and each card's table names them for a reader. `phone`: the lines one under another, on a
 * phone and wherever the columns have no room (tabs/SalesCash.tsx).
 */
const m0 = (n: number) => fmtMoney(Math.round(n * 100) / 100) || '0';

/** The kinds of money, each with the round sign that stands before its name, as on the cards at the top of the page. */
const SIGNS = { in: 'download', out: 'upload', late: 'alert', wait: 'clock', off: 'close', date: 'plan' } satisfies Record<string, IconName>;
export interface CashGroup {
  key: string;
  name: string;
  /** a month has none */
  sign?: keyof typeof SIGNS;
  /** how many it holds, in words */
  count: string;
  sum: number;
  /** what is to be known with the sum: beside it, on a phone under the name */
  right?: string;
  rows: ReactNode;
}
/** A column of the list: its width's class (paycheck.css), its name, its cells' class; `see`: what stands over it for the eye
 *  in place of its name (the box that ticks every line). */
export interface ListCol { k: string; w: string; cls?: string; see?: ReactNode }

/** The words of the box that ticks every line. */
export const TICK_ALL = 'เลือกทุกรายการที่รอตรวจ';

/** `all`: that box, where no names of columns stand over the cards to hold it. */
export function CashGroups({ cols, groups, phone, all, cls = '' }: { cols: ListCol[]; groups: CashGroup[]; phone: boolean; all?: ReactNode; cls?: string }) {
  if (!groups.length) return null;
  const table = 'cf-list mc-list' + cls;
  const colgroup = <colgroup>{cols.map((c) => <col key={c.k} className={c.k} />)}</colgroup>;
  return (
    <div className={'cg' + cls}>
      {phone ? all && <div className="cg-all">{all}<span aria-hidden="true">{TICK_ALL}</span></div> : (
        <div className="cg-names">
          <table className={table} role="presentation">
            {colgroup}
            <thead><tr>{cols.map((c) => <td key={c.k} className={c.cls}>{c.see ?? c.w}</td>)}</tr></thead>
          </table>
        </div>
      )}
      {groups.map((g) => {
        const id = 'cg-' + g.key;
        return (
          <section key={g.key} className="cf-card cg-card" aria-labelledby={id}>
            <div className="cg-h">
              {g.sign && <span className={'cg-sign ' + g.sign} aria-hidden="true"><Icon name={SIGNS[g.sign]} /></span>}
              <div className="cg-n"><h4 className="sl-sec-name" id={id}>{g.name}</h4><span className="sl-s-n">{g.count}</span></div>
              <span className="sl-s-sum"><span className="sr-only">รวม </span>{m0(g.sum)}<span className="sr-only"> บาท</span></span>
              {g.right && <span className="cf-bs"><SubBits w={[g.right]} /></span>}
            </div>
            {phone ? g.rows : (
              <table className={table} aria-labelledby={id}>
                {colgroup}
                <thead className="cg-th"><tr>{cols.map((c) => (c.w ? <th key={c.k} scope="col"><span className="sr-only">{c.w}</span></th> : <td key={c.k} />))}</tr></thead>
                <tbody>{g.rows}</tbody>
              </table>
            )}
          </section>
        );
      })}
    </div>
  );
}
