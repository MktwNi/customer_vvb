import { useMemo } from 'react';
import { useApp, useEngineVersion } from '../state';
import { Icon } from '../components/icons';
import { MoneyCards } from '../components/MoneyCards';
import { MoneyFollow } from '../components/MoneyFollow';
import { MoneyKinds } from '../components/MoneyKinds';
import { Select } from '../components/Select';
import { isoTh, todayISO } from '../lib/format';
import { cashYearOpts, lastWon, moneyYear, OWN_SVC, type JobKind } from '../lib/money';
import { beYear } from '../lib/sales';
import { CashView } from './SalesCash';

/**
 * การเงินรวม (owner, Dec 2569: "ยอดเงินหรืออะไรอ่ะครับเอามารวมกัน แต่ตอนทำงานให้ทำแยกกัน", layout 1 of two, "แบบ 1 ครับ"): every
 * job's money in one page above the systems, counted once (lib/money.ts). Its tab ภาพรวม, in the look of Cashflow since 29 Dec
 * 2569: the year in cards, the money in by quarter and kind of job, and what to chase. For the accounts that see amounts
 * (ดูยอดเงิน); the jobs' expenses for those who see them too (ดูค่าใช้จ่าย). Where the systems are on (lib/uat.ts SYSTEMS_ON).
 */
export function Money() {
  const { engine: e, ui, set, go } = useApp();
  const ver = useEngineVersion();
  const today = todayISO(), now = beYear(), be = ui.slYear;
  const seeExp = e.can('view.exp'), csOk = e.can('cs.view'), salesOk = e.can('view.sales');
  // Cashflow is a tab of this page (owner, Dec 2569: "ย้าย Cashflow ไปไว้การเงิน จะได้อยู่ที่เดียวกัน"), for an account
  // that may see it (ดู Cashflow)
  const cashOk = e.can('view.cash');
  const tab = cashOk ? ui.mnTab : 'sum';
  const toCash = () => go('money', { mnTab: 'cash' });
  const projects = useMemo(() => (csOk ? e.projects() : []), [ver, csOk]); // eslint-disable-line react-hooks/exhaustive-deps
  // one year for both tabs, the Sales Tracker's (the links to Cashflow set it), out of the years with a job and those money is
  // due in (an installment of 2570 before 2570 has a job), in a list behind one button; on Cashflow the list says what its
  // filter leaves of each
  const filter = tab === 'cash' ? ui.slCashF : undefined;
  const years = useMemo(() => cashYearOpts(e.sales, now, today, { shown: be, exp: seeExp, filter, projects }), [ver, now, today, be, seeExp, filter, projects]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = useMemo(() => {
    if (tab === 'cash') return null;
    const Y = moneyYear(e.sales, projects, be, today, seeExp);
    return { Y, before: Y.total.value ? null : lastWon(e.sales, projects, be) };
  }, [ver, tab, be, today, seeExp, projects]); // eslint-disable-line react-hooks/exhaustive-deps
  /** From a kind of job on to where its money is worked on, as far as the account may go. */
  const way = (k: JobKind) =>
    k === 'cs' && csOk ? { word: 'ไปหน้าวางบิลของงานที่ปรึกษา', go: () => go('consult', { csPage: 'bill', csProj: null }) }
    : cashOk ? { word: 'ดูใน Cashflow', go: toCash }
    : salesOk ? { word: 'ดูใน Sales Tracker', go: () => go('sales') }
    : null;

  return (
    <div className={'mn cfp' + (sum ? ' mo' : '')}>
      <div className="cs-h">
        <div>
          <h1 id="page-title">{sum ? 'การเงินรวม' : 'Cashflow'} ปี {be}</h1>
          <p>
            {sum
              ? 'มูลค่านับตามปีของงาน | เงินเข้านับตามวันที่รับ'
              : 'เงินเข้านับเฉพาะเงินที่รับแล้ว | เงินที่ยังไม่รับแยกไว้เป็นแผนรับเงิน'}
          </p>
        </div>
        <div className="mn-h-r">
          {years.length > 1 && <Select variant="head" value={be} shown={`ปี ${be}`} label="ปี (พ.ศ.)" ariaLabel={`ปี ${be} (พ.ศ.)`} width={290} search={false} options={years} onChange={(y) => set({ slYear: y })} />}
          {!sum && (
            <button type="button" className="btn" onClick={() => set({ slCashCsv: true })}>
              ส่งออก CSV
            </button>
          )}
        </div>
      </div>
      {cashOk && (
        <div role="tablist" aria-label="การเงิน" className="utabs mn-tabs">
          <button role="tab" aria-selected={tab === 'sum'} onClick={() => set({ mnTab: 'sum' })}>
            <span>ภาพรวม</span>
          </button>
          <button role="tab" aria-selected={tab === 'cash'} onClick={() => set({ mnTab: 'cash' })} title="เงินเข้าและแผนรับเงินของแต่ละปี">
            <span>Cashflow</span>
          </button>
        </div>
      )}
      {sum ? (
        <>
          <MoneyCards Y={sum.Y} before={sum.before} today={today} exp={seeExp} goYear={(y) => set({ slYear: y })} />
          <div className="mo-w">
            <div className="mo-two">
              <MoneyKinds Y={sum.Y} way={way} />
              <MoneyFollow Y={sum.Y} today={today} onCash={cashOk ? toCash : undefined} onJob={salesOk ? (d) => set({ deal: d.id, dpPlan: '' }) : undefined} />
            </div>
          </div>
        </>
      ) : (
        <CashView S={e.sales} today={today} year={be} />
      )}
      <p className="mn-foot"><Icon name="info" /> ตัวเลขจาก Sales Tracker{sum && sum.Y.ownN > 0 ? ` และ${OWN_SVC}` : ''} ณ {isoTh(today)}</p>
    </div>
  );
}
