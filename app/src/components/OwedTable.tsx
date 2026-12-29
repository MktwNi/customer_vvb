import { useRef, useState, type ReactNode } from 'react';
import { useApp } from '../state';
import { fmtN } from '../lib/format';
import { fmtMoney, jobServices, type CashLine, type SalesState } from '../lib/sales';
import { dayTh, instText, payerName } from '../lib/cashUi';
import { shortName } from '../lib/salesUi';
import { UNSET, dueIn, dueOpts, dueWord, inYear, otherYears, owedSum, type OwedRow } from '../lib/owed';
import { Bits } from './Bits';
import { CoAvatar } from './CoAvatar';
import { LineStatus, UndatedAct, subOf, tipOf } from './MonthCheck';
import { Select } from './Select';
import { useMedia } from './Sidebar';
import { JobSvc } from './SvcChips';
import { Th } from './Th';

/**
 * "ค้างรับรายลูกค้า" under the Cashflow cards (owner, 29 Dec 2569: "ยอดที่ค้างรับเป็นของใครบ้าง ทำตารางตรงนั้นให้หน่อย"): one row per job
 * with money to come in the year picked over the page ("เลือกปี 2572 แต่ข้อมูลยังเป็น 2570", the same day): how much in all, how
 * much came in and when, how much is left and when it is due, each unpaid installment on its own line. The first due first,
 * so the longest late stands on top. A row opens its job. lib/owed.ts works it out from the lines the cards count, through
 * the page's own filter. "เดือนที่ครบกำหนด" ("เพิ่ม filter เลือกเดือนให้หน่อย") leaves what is due in one month of that year, or what of
 * its jobs has no due date yet. What is still to come in the other years stands in a line of its own (OtherYears).
 */

const m0 = (n: number) => fmtMoney(Math.round(n * 100) / 100) || '0';
/** Rows before "แสดงทั้งหมด". */
const SHOW = 8;

/** The day a job's money came in: "รับ 8 ธ.ค. 2569", the last of several "ล่าสุด 8 ธ.ค. 2569". */
const gotDay = (r: OwedRow) => (r.lastGot ? `${r.gotN > 1 ? 'ล่าสุด' : 'รับ'} ${dayTh(r.lastGot)}` : '');
/** The plan adds up to something else than the Forecast. */
const fcWord = (r: OwedRow) => (r.forecast != null ? `Forecast ${m0(r.forecast)}` : '');
/** All the job still owes, when that is more than what is due in the year or the month on show. */
const allWord = (r: { owed: number; owedAll: number }) => (r.owedAll > r.owed ? `ค้างทั้งหมด ${m0(r.owedAll)}` : '');
/** Why received and still to come do not add up to the total: an installment counted complete with less, or paid with more. */
const offWord = (r: OwedRow) => (r.off > 0 ? `ถือว่ารับครบ ขาด\u00a0${m0(r.off)}` : r.off < 0 ? `เกินแผน ${m0(-r.off)}` : '');
/** The installment an amount is ("งวด 2/3"), then the amount when the job has more than one to come. */
const instOf = (r: OwedRow, l: CashLine) => [instText(l), r.lines.length > 1 ? m0(l.amt) : ''];
/** An amount over its small print. */
const Amt = ({ children, small = [] }: { children: ReactNode; small?: string[] }) => <span className="cf-cell">{children}{small.filter(Boolean).map((x) => <small key={x}>{x}</small>)}</span>;
/** Received so far; nothing yet stands back, as the cards' 0 does. */
const Got = ({ n }: { n: number }) => <span className={n ? undefined : 'cf-mute'}>{m0(n)}</span>;

/** The years beside the one on show with money still to come, each a way to it, and what of that money is late or has no due
 *  date: picking a year puts none of it out of sight. (A line breaks between its phrases, a figure stays with its words.) */
export const OtherYears = ({ of: { years, late, undated }, onYear }: { of: ReturnType<typeof otherYears>; onYear: (y: string) => void }) => (
  <p className="cf-s ow-oth">
    <Bits>
      {years.map((y, i) => <span key={y.year}>{!i && 'ปีอื่นที่ยังค้างรับ '}<span className="ow-w"><button type="button" className="lnk" onClick={() => onYear(y.year)}>ปี {y.year}</button> <b>{m0(y.amt)}</b></span></span>)}
      {(late > 0 || undated > 0) && (
        <span>
          {late > 0 && <span className="ow-w">ในจำนวนนี้ <span className="t-bad">เลยกำหนด {m0(late)}</span></span>}
          {late > 0 && undated > 0 && ' '}
          {undated > 0 && <span className="ow-w">{late > 0 ? 'และ' : 'ในจำนวนนี้ '}ยังไม่กำหนดวันรับ {m0(undated)}</span>}
        </span>
      )}
    </Bits>
  </p>
);

/** `rows`: of every year (lib/owed ofEveryYear); `year`: the one on show, `onYear` picks another. */
export function OwedTable({ S, rows: every, year, onYear, today }: { S: SalesState; rows: OwedRow[]; year: string; onYear: (y: string) => void; today: string }) {
  const { engine: e, ui, set } = useApp();
  // (six columns need room: a tablet held upright has the cards too)
  const narrow = useMedia('(max-width: 1000px)');
  const [all, setAll] = useState(false);
  const mine = inYear(every, year), other = otherYears(every, year);
  // (nothing owed in any month: nothing to pick; the month picked before is kept, and counts again once something is)
  const month = mine.length ? ui.slOwedM : '', pickMonth = (m: string) => set({ slOwedM: m });
  const card = useRef<HTMLElement>(null);
  // (a button that leads elsewhere goes with what it stood in: the picker takes the focus, for another year the title)
  const focus = (what: string) => card.current?.querySelector<HTMLElement>(what)?.focus({ preventScroll: true });
  const wholeYear = () => (pickMonth(''), focus('.ow-pick'));
  const toYear = (y: string) => (onYear(y), focus('.cf-t'));
  const rows = dueIn(mine, month), K = owedSum(rows), shown = all ? rows : rows.slice(0, SHOW);
  const open = (r: OwedRow) => set({ deal: r.deal.id });
  // the grey line: the quotation and หมวด, then what sets the job apart: closed, or of another year than the one on show (as
  // the Sales Tracker marks them in its เงินเข้าตามปี)
  const sub = (r: OwedRow) => [...subOf(S, r.deal, r.lines[0]), r.deal.jobStatus === 'closed' ? 'ปิดงานแล้ว' : '', r.deal.year === year ? '' : `งานปี ${r.deal.year}`].filter(Boolean);
  const name = (r: OwedRow) => (
    <button type="button" className="cf-nm-b hv-tx co-name dense" onClick={(ev) => (ev.stopPropagation(), open(r))} title={`${tipOf(S, r.deal, r.lines[0])} | เปิดรายละเอียด`}><Th>{payerName(r.lines[0], shortName)}</Th></button>
  );
  const svc = (r: OwedRow) => <JobSvc svc={jobServices(S, r.deal)} none={false} />;
  return (
    <section ref={card} className="cf-card ow" aria-labelledby="ow-t">
      <div className="cf-h">
        <div>
          <h3 className="cf-t" id="ow-t" tabIndex={-1}><Bits>ค้างรับรายลูกค้า{month === UNSET ? `งานปี ${year} ที่ยังไม่กำหนดวันรับ` : month ? dueWord(month) : `ปี ${year}`}</Bits></h3>
          {rows.length > 0 && (
            <span className="cf-s">
              <Bits>
                <span>รวม <b>{m0(K.owed)}</b> บาท จาก {fmtN(K.jobs)} งาน</span>
                {K.late > 0 && <span className="t-bad">เลยกำหนด {m0(K.late)}</span>}
                {!month && K.undated > 0 && `ยังไม่กำหนดวันรับ ${m0(K.undated)}`}
              </Bits>
            </span>
          )}
          {!mine.length && <p className="ow-none">{`ปี ${year} ${every.length ? '' : 'และปีอื่น'}ไม่มียอดค้างรับ`}</p>}
          {other.years.length > 0 && <OtherYears of={other} onYear={toYear} />}
        </div>
        {mine.length > 0 && <Select variant="tool" className={'ow-pick' + (month ? ' on' : '')} prefix="เดือนที่ครบกำหนด" label="เดือนที่ครบกำหนด" value={month} options={dueOpts(mine, month, year)} onChange={pickMonth} search={false} width={300} align="end" />}
      </div>
      {!mine.length ? null : !rows.length ? (
        <p className="ow-none"><Bits>{month === UNSET ? `ไม่มียอดค้างรับของงานปี ${year} ที่ยังไม่กำหนดวันรับ` : `ไม่มียอดค้างรับที่ครบกำหนดใน ${dueWord(month)}`}<button type="button" className="lnk" onClick={wholeYear}>ดูทั้งปี {year}</button></Bits></p>
      ) : narrow ? (
        <div className="mc-phl">
          {shown.map((r) => (
            <div key={r.deal.id} className="mc-mi">
              <div className="cf-mi-1">{name(r)}<span className="cf-amt"><span className="sr-only">ค้างรับ </span>{m0(r.owed)}</span></div>
              <div className="cf-mi-2">{svc(r)}<Bits>{sub(r)}</Bits></div>
              <div className="cf-mi-2"><Bits>{`รับแล้ว\u00a0${m0(r.got)} จาก\u00a0${m0(r.total)}`}{gotDay(r)}</Bits></div>
              {[allWord(r), fcWord(r), offWord(r)].filter(Boolean).map((x) => <div key={x} className="cf-mi-2"><span>{x}</span></div>)}
              {r.lines.map((l) => (
                <div key={l.id} className="cf-mi-2">
                  <Bits>{l.date ? `ครบกำหนด ${dayTh(l.date)}` : 'ยังไม่กำหนดวันรับ'}{instOf(r, l)}</Bits>
                  {l.date ? <LineStatus l={l} today={today} inline /> : <UndatedAct l={l} />}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <table className="cf-list ow-list">
          <colgroup><col /><col className="o-amt" /><col className="o-got" /><col className="o-owed" /><col className="o-due" /><col className="o-st" /></colgroup>
          <thead>
            <tr><th scope="col">ลูกค้า / งาน</th><th scope="col" className="r">ยอดทั้งหมด</th><th scope="col" className="r">รับแล้ว</th><th scope="col" className="r">ค้างรับ</th><th scope="col" className="o-due">วันครบกำหนด</th><th scope="col">สถานะ</th></tr>
          </thead>
          {shown.map((r) => {
            const c = r.deal.gid != null ? e.company(r.deal.gid) : undefined, n = r.lines.length;
            return (
              <tbody key={r.deal.id} data-job={r.deal.id} className={n > 1 ? 'ow-n' : undefined} onClick={() => open(r)}>
                {r.lines.map((l, i) => (
                  <tr key={l.id} className={i ? 'ow-more' : 'cf-row'}>
                    {!i && (
                      <>
                        <th scope={n > 1 ? 'rowgroup' : 'row'} rowSpan={n}>
                          <span className="cf-nmw">
                            <CoAvatar name={c?.name || r.deal.client} web={c?.web} set={c?.set} size={32} />
                            <span className="cf-nm"><span className="cf-nm-l">{name(r)}{svc(r)}</span><span className="cf-nm-s"><Bits>{sub(r)}</Bits></span></span>
                          </span>
                        </th>
                        <td rowSpan={n} className="r"><Amt small={[fcWord(r)]}>{m0(r.total)}</Amt></td>
                        <td rowSpan={n} className="r"><Amt small={[gotDay(r), offWord(r)]}><Got n={r.got} /></Amt></td>
                        <td rowSpan={n} className="r"><Amt small={[allWord(r)]}><b className="cf-amt">{m0(r.owed)}</b></Amt></td>
                      </>
                    )}
                    <td className="o-due"><span className="cf-cell"><span className={l.date ? undefined : 'cf-mute'}>{l.date ? dayTh(l.date) : 'ยังไม่กำหนด'}</span><small><Bits>{instOf(r, l)}</Bits></small></span></td>
                    <td>{l.date ? <LineStatus l={l} today={today} /> : <UndatedAct l={l} />}</td>
                  </tr>
                ))}
              </tbody>
            );
          })}
          {rows.length > 1 && (
            <tfoot>
              <tr><th scope="row">รวม {fmtN(K.jobs)} งาน</th><td className="r">{m0(K.total)}</td><td className="r"><Got n={K.got} /></td><td className="r"><Amt small={[allWord(K)]}><b className="cf-amt">{m0(K.owed)}</b></Amt></td><td colSpan={2} /></tr>
            </tfoot>
          )}
        </table>
      )}
      {rows.length > SHOW && <button type="button" className="lnk csx-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'แสดงน้อยลง' : `แสดงทั้งหมด ${fmtN(rows.length)} งาน`}</button>}
      {/* (what is counted: a job still without its YES owes nothing yet, the first thing looked for when one is missing; and how
           much of it closed jobs owe, which ค้างรับ in the Sales Tracker, of the open jobs alone, leaves out) */}
      <div className="cf-foot">
        <Bits><span>นับเฉพาะงานที่ได้งานแล้ว (YES) <span className="ow-w">{'รวมงานที่ปิดแล้ว' + (K.closed > 0 ? ` ${m0(K.closed)} บาท` : '')}</span></span>{'ยอดตามเอกสาร รวม VAT'}{rows.length > 0 && !narrow && 'กดแถวเพื่อเปิดงาน'}</Bits>
      </div>
    </section>
  );
}
