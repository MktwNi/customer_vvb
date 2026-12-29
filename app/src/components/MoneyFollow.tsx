import { useApp } from '../state';
import { dayTh } from '../lib/cashUi';
import { daysBetween, fmtN } from '../lib/format';
import { KINDS, type FollowLine, type MoneyYear } from '../lib/money';
import { baht, sumOf } from '../lib/moneyCards';
import { PAY_SLOT, type Deal } from '../lib/sales';
import { shortName } from '../lib/salesUi';
import { CoAvatar } from './CoAvatar';
import { Scroller } from './Scroller';
import { Th } from './Th';

/** When an amount is due, in the words of Cashflow's list. */
const whenOf = (l: FollowLine, today: string) =>
  l.status === 'late' ? `เลยกำหนด ${fmtN(l.lateDays)} วัน` : !l.due ? 'ยังไม่กำหนดวันรับ' : l.due === today ? 'ครบกำหนดวันนี้' : `อีก ${fmtN(daysBetween(today, l.due))} วัน`;

/** A bracket typed with a space inside, tied to its word: a line would end in "(". */
const tidy = (name: string) => name.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');

/**
 * เงินที่ต้องตาม: every amount owed, of any year, the longest late first, then the soonest, then what has no date; of each no more than
 * who, when and how much (owner, 29 Dec 2569: "ตัวหนังสือมันเยอะไปจนไม่อยากอ่านอ่ะครับ"), the rest in its tip and in its job. The list scrolls in its
 * box, as the owner had Cashflow's. `onJob` opens a line's job, `onCash` the tab Cashflow: each only for who may see it.
 */
export function MoneyFollow({ Y, today, onCash, onJob }: { Y: MoneyYear; today: string; onCash?: () => void; onJob?: (d: Deal) => void }) {
  const { engine: e } = useApp(), all = Y.follow;
  const line = (l: FollowLine) => {
    const d = l.deal, c = d.gid != null ? e.company(d.gid) : undefined;
    const due = l.due ? `ครบกำหนด ${dayTh(l.due)}` : 'ยังไม่กำหนดวันรับ', kind = KINDS.find(({ k }) => k === l.kind)!.name;
    const p = { className: 'mo-fr' + (l.status === 'late' ? ' late' : ''), title: `${d.client} | ${kind} ปี ${d.year} | ${l.code && l.code !== PAY_SLOT.code ? l.code + ' ' : ''}${due}` };
    const said = (
      <>
        <CoAvatar name={c?.name || d.client} web={c?.web} set={c?.set} size={40} />
        <span className="mo-fn"><b><Th>{tidy(shortName(d.client))}</Th></b> <small>{whenOf(l, today)}</small></span>
        <b className="mo-fa">{baht(l.amt)}</b>
      </>
    );
    return onJob ? <button key={l.id} type="button" {...p} onClick={() => onJob(d)}>{said}</button> : <div key={l.id} {...p}>{said}</div>;
  };
  return (
    <section className={'mo-f' + (all.length ? '' : ' none')} aria-labelledby="mo-f-t">
      <div className="mo-h">
        <div>
          <h2 id="mo-f-t">เงินที่ต้องตาม</h2>
          <p>{all.length ? `ค้างรับทุกปี ${baht(sumOf(all))}\u00a0บาท` : 'ไม่มีเงินค้างรับ'}</p>
        </div>
        {onCash && all.length > 0 && <button type="button" className="btn xs" onClick={onCash}>ดูใน Cashflow</button>}
      </div>
      {all.length > 0 && <Scroller cls="mo-l" {...(!onJob && { still: true, 'aria-label': 'เงินที่ต้องตาม' })}>{all.map(line)}</Scroller>}
    </section>
  );
}
