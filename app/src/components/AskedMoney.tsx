import { useApp } from '../state';
import { dayTh, jointWords, payerName } from '../lib/cashUi';
import { fmtN } from '../lib/format';
import { inYear, yearsIn, type AskedLine, type AskedRow } from '../lib/owed';
import { fmtMoney, wholeBaht } from '../lib/sales';
import { shortName } from '../lib/salesUi';
import { Bits } from './Bits';
import { Icon } from './icons';
import { Scroller } from './Scroller';
import { Chevron } from './StageTrack';
import { Th } from './Th';

const sumOf = (rows: AskedRow[]) => rows.reduce((a, r) => a + r.owed, 0);

/** When its plan has it paid: the first of its days still to come, or so long after the customer's answer. */
function when(lines: AskedLine[]): string[] {
  const { date, rel } = lines[0], day = date ? dayTh(date) : rel == null ? '' : rel ? `${fmtN(rel)} วันหลังได้งาน` : 'เมื่อได้งาน';
  if (lines.length > 1) return [`${fmtN(lines.length)} งวด`, day ? `เริ่ม${/^\d/.test(day) ? ' ' : ''}${day}` : 'ยังไม่กำหนดวันรับ'];
  return [date ? `กำหนดรับ ${day}` : day || 'ยังไม่กำหนดวันรับ'];
}

/**
 * Under who owes and apart from it: the jobs whose customer has not answered yet that already have installments (owner, 29 Dec
 * 2569, asked if their money is ค้างรับ: yes to "ไม่นับ แต่แสดงเป็นอีกยอดแยกกัน"). One line that opens to whose they are, in a box
 * that scrolls when they are many; no other sum of the page has a part of it. It is of the year picked, as ค้างรับ is: by the
 * day due, without one by the job's year. `rows`: of every year (lib/owed askedRows); a year without any draws nothing.
 */
export function AskedMoney({ rows, year }: { rows: AskedRow[]; year: string }) {
  const { engine: e, set } = useApp();
  const mine = inYear(rows, year), far = yearsIn(rows).filter((y) => y !== year);
  if (!mine.length) return null;
  const row = (r: AskedRow) => {
    // (through a person's filter a joint quotation is here for their companies alone: then the sum is not all of it)
    const said = <><span className="asm-n"><b><Th>{payerName(r.lines[0], shortName)}</Th></b><Bits>{r.joint?.part && `ส่วนของ ${fmtN(r.joint.part)} บริษัท`}{when(r.lines)}</Bits></span> <span className="asm-a">{fmtMoney(r.owed)}</span></>;
    return <div key={r.deal.id} role="listitem">{e.can('view.sales') ? <button type="button" className="asm-r" title={[payerName(r.lines[0]), r.joint && jointWords(r.joint)].filter(Boolean).join(' | ')} onClick={() => set({ deal: r.deal.id })}>{said}</button> : <div className="asm-r">{said}</div>}</div>;
  };
  return (
    <details className="asm">
      <summary className="asm-h">
        <span className="asm-i" aria-hidden="true"><Icon name="clock" /></span>
        <h3>งานที่ยังรอผล</h3>
        <Bits className="asm-s">{`${fmtN(mine.length)} งาน ตั้งงวดเงินไว้แล้ว`}{'ไม่นับในค้างรับ'}{far.length > 0 && `ปี${far.length > 1 ? 'อื่น' : ` ${far[0]} `}อีก ${wholeBaht(sumOf(rows) - sumOf(mine))}`}</Bits>
        <span className="asm-v">{wholeBaht(sumOf(mine))} <small>บาท</small></span>
        <span className="asm-c" aria-hidden="true"><Chevron size={16} /></span>
      </summary>
      <Scroller key={year} cls="asm-l" still={!e.can('view.sales')} role="list" aria-label="งานที่ยังรอผล">{mine.map(row)}</Scroller>
    </details>
  );
}
