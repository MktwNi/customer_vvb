import { fmtN, isoTh } from '../lib/format';
import { fmtMoney, wholeBaht, type CashLine } from '../lib/sales';
import { lateClosed, type DueRow } from '../lib/owed';
import { shortName } from '../lib/salesUi';
import { useApp } from '../state';
import { Bits, SubBits } from '../components/Bits';

/**
 * A job may be closed before all of its money came in, and owes it still (owner, 29 Dec 2569: "ทำไมยอดค้างรับไม่เท่ากันอ่ะครับ"): where
 * the Sales Tracker shows it. The table has open jobs alone, so its list of late installments says it beside the rows; the tab
 * ปิดงาน says it under the job's name.
 */

/** So many of them by name over the list, then how many more. */
const NAMED = 3;
/** Over the list of late installments ("เฉพาะงวดเลยกำหนด"), or in its place when no open job is late (`more` false): what is late on
 *  closed jobs, and whose it is. With the rows it makes the sum that was pressed. `lines`: the money the cards count. */
export function LateClosed({ lines, more }: { lines: CashLine[]; more: boolean }) {
  const { set } = useApp();
  const rows = lateClosed(lines), rest = rows.length - NAMED;
  if (!rows.length) return null;
  return (
    <p className="sl-wsign">
      <Bits>
        <span>งานที่ปิดแล้วมียอดเลยกำหนด{more && 'อีก'} <b>{wholeBaht(rows.reduce((a, r) => a + r.amt, 0))}</b> บาท</span>
        {rows.slice(0, NAMED).map((r) => <button key={r.deal.id} type="button" className="lnk" title={r.deal.client} onClick={() => set({ deal: r.deal.id, dpPlan: '' })}>{shortName(r.deal.client)}</button>)}
        {rest > 0 && <button type="button" className="lnk" onClick={() => set({ slView: 'closed' })}>อีก {fmtN(rest)} งานในแท็บปิดงาน</button>}
      </Bits>
    </p>
  );
}

/** Under the name of a closed job that is not paid in full: how much is left, and since when it is late, when it is due, or that
 *  no day is set. */
export function OwesLine({ r }: { r: DueRow }) {
  const l = r.lines[0], late = l.status === 'late'; // (the first due first: the longest late)
  return (
    <span className={'sl-owes t-meta' + (late ? ' t-bad' : '')}>
      <SubBits w={[`ค้างรับ ${fmtMoney(r.owed)}`, late ? `เลยกำหนด ${fmtN(l.lateDays)}\u00a0วัน` : l.due ? `ครบกำหนด ${isoTh(l.due)}` : 'ยังไม่กำหนดวันรับ']} />
    </span>
  );
}
