import { useId, useState, type ReactNode } from 'react';
import { fmtN } from '../lib/format';
import { wholeBaht as m0, type CashLine, type CashYear, type PayF } from '../lib/sales';
import { shortName } from '../lib/salesUi';
import { PAY_TH, Q_TH, payIn } from '../lib/cashUi';
import type { Range } from '../lib/dateRange';
import type { FField, FVal } from './FilterBar';
import { Chevron } from './StageTrack';
import { SectionHead } from './ui';

/**
 * The money of สรุปผู้บริหาร › ภาพรวมธุรกิจ (it was the Sales Tracker's Dashboard's): the การรับเงิน filter, the strip
 * "เงินเข้ารายไตรมาส", and the row that opens (Fold) of the commission and the expenses. All of it from sales.ts
 * cashLines: received on the day it came in, owed on its due date, the deals of every year whose money falls in the
 * year, undated money apart.
 */

/** การรับเงิน as a field of the filter row (in "เพิ่มตัวกรอง"): one choice, each with its money and how many
 *  installments in the range; the money without a date said apart (`noDay`: received, on a day nobody wrote down); the footer
 *  the draft's deals and money. */
export function payField(lines: CashLine[], r: Range, rangeWords: string, undated: { amt: number; deals: number; noDay: number }, count: (p: PayF) => number): FField {
  const opt = (p: Exclude<PayF, ''>) => {
    const x = payIn(lines, p, r);
    return { v: p, label: PAY_TH[p].label, desc: PAY_TH[p].desc, meta: <><b className={p === 'late' && x.amt ? 'bad' : undefined}>{m0(x.amt)}</b><small>{fmtN(x.n)} งวด</small></> };
  };
  const none = [undated.amt > 0 && `ยังไม่กำหนดวันรับ ${m0(undated.amt)} บาท (${fmtN(undated.deals)} งาน)`, undated.noDay > 0 && `รับแล้วแต่ไม่มีวันที่ ${m0(undated.noDay)} บาท`].filter(Boolean);
  return {
    key: 'pay', label: 'การรับเงิน', kind: 'single', all: 'ทั้งหมด', allDesc: 'ไม่กรองตามการรับเงิน',
    options: [opt('got'), opt('owed'), opt('late')],
    lead: `นับเงินตามวันที่ของแต่ละงวด ในช่วงเวลาที่เลือก (${rangeWords}) รวมงานจากปีอื่นที่มีงวดในปีนี้`,
    note: none.length ? `${none.join(' | ')} แยกไว้ ไม่นับในช่วงใด` : undefined,
    sum: (d: FVal | null) => {
      const p = (d?.v[0] || '') as PayF;
      return <>เหลือ <b>{fmtN(count(p))}</b> ราย{p ? <> | <b>{m0(payIn(lines, p, r).amt)}</b> บาท</> : null}</>;
    },
  };
}

/**
 * "เงินเข้ารายไตรมาส": the four calendar quarters and the year as one strip, as the sales steps are shown: what came in, and
 * where any is planned to come (แผนรับเงิน: dated, late included), how much, the late part in red. A quarter picked in ช่วงเวลา,
 * else the one we are in, is named in words. Under it what the year's jobs still owe with no date yet (with it the year's
 * ค้างรับ, the card's at the top of the page), with "ตั้งแผนชำระ", and apart from it what
 * came in on a day nobody wrote down; then the rows that open (`children`: the commission, the expenses).
 */
export function QuarterStrip({ Y, year, now, pick, onCashTab, onPlan, canPlan, children }: { Y: CashYear; year: string; now: number; pick: number; onCashTab?: () => void; onPlan: (dealId: string | null) => void; canPlan: boolean; children?: ReactNode }) {
  const und = Y.undated;
  const undAmt = und.reduce((a, l) => a + l.amt, 0), noDay = Y.gotNoDay.reduce((a, l) => a + l.amt, 0), undDeals = [...new Set(und.map((l) => l.deal.id))];
  const cell = (key: string, months: string, label: string, q: { got: number; late: number; wait: number }, mark = '') => {
    const plan = q.late + q.wait;
    return (
      // (a phone shows the months of the quarter with a mark alone: `on`)
      <div key={key} className={mark ? 'on' : undefined}>
        <span className="t-meta">{months}{mark}</span>
        <span className="bz-st-l">{label}</span>
        <b className={'num' + (q.got ? '' : ' z')}>{q.got ? m0(q.got) : '—'}</b>
        {plan > 0 && <span className="num t-sec">แผนรับเงิน {m0(plan)}</span>}
        {q.late > 0 && <span className="num t-sec t-bad">เลยกำหนด {m0(q.late)}</span>}
      </div>
    );
  };
  return (
    <section className="card bz-money" aria-labelledby="bz-q-h">
      <div className="ex-card">
        <SectionHead as="h3" id="bz-q-h" title="เงินเข้ารายไตรมาส" sub="บาท เงินเข้านับตามวันที่รับ แผนรับเงินตามวันครบกำหนด รวมงวดในปีนี้ของงานปีอื่น"
          link={onCashTab && <button type="button" className="lnk" onClick={onCashTab}>ดูรายงวดใน Cashflow</button>} />
        <div className="bz-st" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
          {Y.quarters.map((q, i) => cell(String(i), Q_TH[i], `ไตรมาส ${i + 1}`, q, pick === i ? ' (ช่วงที่เลือก)' : pick < 0 && now === i ? ' (ตอนนี้)' : ''))}
          {cell('y', 'รวมสี่ไตรมาส', `ทั้งปี ${year}`, Y.totals)}
        </div>
        {undAmt > 0 && (
          <p className="bz-und">
            <span>ยังไม่กำหนดวันรับ <b className="num">{m0(undAmt)}</b> บาท</span>
            <span className="t-sec">{undDeals.length === 1 ? shortName(und[0].deal.client) : `${fmtN(undDeals.length)} งาน`} ได้งานแล้วแต่{und.every((l) => l.src === 'rest') ? 'ยังไม่ตั้งแผนชำระ' : 'ยังไม่กำหนดวันรับ'}</span>
            {canPlan && <button type="button" className="lnk" onClick={() => onPlan(undDeals.length === 1 || !onCashTab ? undDeals[0] : null)}>ตั้งแผนชำระ</button>}
          </p>
        )}
        {noDay > 0 && <p className="bz-und"><span>รับแล้วแต่ไม่มีวันที่ <b className="num">{m0(noDay)}</b> บาท</span></p>}
      </div>
      {children}
    </section>
  );
}

/** A row that opens: its title and a line under it, its headline figure at the end (none: only the words), the rest once
 *  opened. */
export function Fold({ title, sub, label, value, children }: { title: string; sub: string; label: string; value?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section className={'bz-fold' + (open ? ' open' : '')} aria-labelledby={id + 't'}>
      <h3>
        <button type="button" className="bz-fold-h hv" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
          <span className="bz-fold-t"><span id={id + 't'}>{title}</span><span className="t-sec">{sub}</span></span>
          <span className="bz-fold-v">{value && <b className="num">{value}</b>}<span className="t-sec">{label}</span></span>
          <span className="bz-fold-c" aria-hidden="true"><Chevron size={16} /></span>
        </button>
      </h3>
      {open && <div className="bz-fold-b" id={id}>{children}</div>}
    </section>
  );
}
