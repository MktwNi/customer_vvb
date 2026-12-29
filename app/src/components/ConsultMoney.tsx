import { useApp } from '../state';
import { SubBits } from './Bits';
import { Icon } from './icons';
import { Status, type StatusKind } from './ui';
import { csLabel } from './Sidebar';
import { wonWaiting } from './ConsultNew';
import { dmTh, fmtN, isoTh } from '../lib/format';
import { PAY_STATUS_TH, type LineView, type PayStatus } from '../lib/sales';
import { expLines } from '../lib/expenseMoney';
import { projMoney, type ProjMoney } from '../lib/money';
import { rcvWords } from '../lib/receipts';
import type { Project, ProjRec } from '../lib/consult';

/**
 * งานที่ปรึกษา's money on the job it comes from (lib/money.ts; owner, Dec 2569: "ยอดเงินเอามารวมกัน แต่ตอนทำงานให้ทำแยกกัน"):
 * a project made from a job won in the Sales Tracker bills and receives on that job's installments, opened in the job's
 * panel (the same form as the Sales Tracker's), so the Sales Tracker and การเงินรวม see it at once and nothing is typed
 * twice. A project typed in is linked to its job here, or counts its value only.
 */

const m = (n: number) => fmtN(Math.round(n));
const ST_KIND: Record<PayStatus, StatusKind> = { paid: 'ok', part: 'warn', late: 'bad', due: 'warn', wait: 'neutral', draft: 'neutral', off: 'neutral' };

/** The job a project's money comes from: the jobs won still free, and the one it has. */
export function LinkDeal({ rec, compact }: { rec: ProjRec; compact?: boolean }) {
  const { engine: e } = useApp();
  if (!e.can('cs.edit') || !e.can('view.sales')) return null;
  const won = wonWaiting(e);
  const cur = rec.deal && e.sales.deals[rec.deal];
  const opts = cur && !won.some((d) => d.id === cur.id) ? [cur, ...won] : won;
  if (!opts.length) return compact ? null : <p className="cs-note">ยังไม่มีงานที่ได้ (YES) ใน Sales Tracker ให้ผูก</p>;
  return (
    <label className="csm-link">
      <span>{cur ? 'งานใน Sales Tracker' : 'งาน'}</span>
      <select className="fld" value={cur ? cur.id : ''} onChange={(ev) => e.updateProject(rec.id, { deal: ev.target.value })}>
        <option value="">{cur ? 'ไม่ผูกกับงานใด' : 'เลือกงานที่ได้ (YES)'}</option>
        {opts.map((d) => <option key={d.id} value={d.id}>{d.client} | ปี {d.year}{d.service.length ? ' | ' + d.service.join(' ') : ''}</option>)}
      </select>
    </label>
  );
}

/** One installment: what it is, when, how much, where it stands, and receiving it in the job's panel. */
function InstRow({ l, deal }: { l: LineView; deal: string }) {
  const { engine: e, set } = useApp();
  const open = e.can('view.sales');
  const late = l.status === 'late';
  return (
    <div className="csm-inst">
      <span className="csm-n">{l.code}</span>
      <span className="csm-when">
        {l.line.note || (l.n ? `งวดที่ ${fmtN(l.n)}` : 'งวดเดียว')}
        <small>{l.status === 'paid' || l.status === 'part' ? `รับ ${rcvWords(l, dmTh)}` : l.due ? `ครบกำหนด ${dmTh(l.due)}${late ? ` | เลยมา ${fmtN(l.lateDays)} วัน` : ''}` : 'ยังไม่กำหนดวัน'}</small>
      </span>
      <b className="csm-amt">{m(l.status === 'part' ? l.got : l.amt)}{l.status === 'part' && <small> จาก {m(l.amt)}</small>}</b>
      <span className="csm-st"><Status kind={ST_KIND[l.status]} chip>{PAY_STATUS_TH[l.status]}</Status></span>
      <span className="csm-act">
        {open && l.left > 0 && <button type="button" className={'btn csx-sm' + (late || l.status === 'due' ? ' pri' : '')} onClick={() => set({ deal, dpPlan: `recv:${l.stage}` })}>บันทึกรับเงิน</button>}
      </span>
    </div>
  );
}

/** A project's money in one block (วางบิล and the project page). */
export function ProjMoneyBlock({ rec, p, x, openP }: { rec: ProjRec | null; p: Project; x: ProjMoney; openP?: (id: string) => void }) {
  const { engine: e, set } = useApp();
  const open = e.can('view.sales');
  const d = x.deal;
  return (
    <div className="csm-proj">
      <div className="csm-head">
        <span className="csx-tt">
          {openP ? <button type="button" className="lnk csx-link csm-name" onClick={() => openP(p.id)}>{p.name}</button> : <b>การเงินของโครงการ</b>}
          <small>มูลค่า {m(x.value)} บาท{d ? '' : ' | ตามที่กรอกตอนเพิ่มโครงการ'}</small>
        </span>
        {d ? (
          open ? (
            <button type="button" className="csm-src" onClick={() => set({ deal: d.id, dpPlan: '' })} title="เปิดงานนี้ใน Sales Tracker"><Icon name="link" />จาก Sales Tracker | ปี {d.year}</button>
          ) : (
            <span className="csm-src"><Icon name="link" />จาก Sales Tracker | ปี {d.year}</span>
          )
        ) : (
          <span className="csm-src none">ยังไม่ผูกกับงานใน Sales Tracker</span>
        )}
      </div>
      {d && x.lines && x.lines.map((l) => <InstRow key={l.stage} l={l} deal={d.id} />)}
      {d && !x.lines && (
        <div className="csm-empty">
          <span>งานนี้ยังไม่ได้แบ่งงวดชำระ{x.got ? ` | รับแล้ว ${m(x.got)} บาท` : ''}</span>
          {open && e.canDeal('edit.pay', d) && <button type="button" className="btn csx-sm" onClick={() => set({ deal: d.id, dpPlan: 'edit' })}>ตั้งงวดชำระ</button>}
        </div>
      )}
      {!d && rec && (
        <div className="csm-empty">
          <span>ผูกกับงานที่ได้ใน Sales Tracker เพื่อวางงวดชำระและบันทึกรับเงิน</span>
          <LinkDeal rec={rec} compact />
        </div>
      )}
    </div>
  );
}

/**
 * วางบิลและค่าใช้จ่าย with the team's projects: the installments of each project's job, what came in and what is owed;
 * the jobs' expenses for the accounts that see them (ดูค่าใช้จ่าย), for the others วางบิล alone.
 */
export function CsBill({ recs, projects, today, openP }: { recs: ProjRec[]; projects: Project[]; today: string; openP: (id: string) => void }) {
  const { engine: e } = useApp();
  const rows = recs.map((r) => ({ r, p: projects.find((x) => x.id === r.id)!, x: projMoney(e.sales, r, today) })).filter((y) => y.p);
  const sum = (f: (y: (typeof rows)[number]) => number) => rows.reduce((a, y) => a + f(y), 0);
  const value = sum((y) => y.x.value), got = sum((y) => y.x.got), left = sum((y) => y.x.left), late = sum((y) => y.x.late);
  const soon = rows.flatMap((y) => y.x.dueSoon.filter((l) => l.status === 'due'));
  const unplanned = rows.filter((y) => !y.x.lines).length;
  const seeExp = e.can('view.exp');
  const deals = rows.map((y) => y.x.deal).filter(Boolean) as NonNullable<ProjMoney['deal']>[];
  const exps = seeExp && deals.length ? expLines(e.sales, deals) : [];
  const nameOf = new Map(rows.filter((y) => y.x.deal).map((y) => [y.x.deal!.id, y.p.name]));
  const paidExp = exps.filter((x) => x.kind === 'paid').reduce((a, x) => a + x.amt, 0);
  // the projects with money to chase first, then the others as listed
  const order = [...rows].sort((a, b) => b.x.late - a.x.late || b.x.dueSoon.length - a.x.dueSoon.length || (a.x.deal ? 0 : 1) - (b.x.deal ? 0 : 1));
  return (
    <>
      <div className="cs-h">
        <div>
          <h1 id="page-title">{csLabel('bill', e)}</h1>
          <p><SubBits w={['งวดเงินของแต่ละโครงการ จากแผนชำระของงานใน Sales Tracker', 'หน่วยเป็นบาท']} /></p>
        </div>
      </div>
      <div className="csm-note" role="note">
        <Icon name="link" />
        <span><b>งวดเงินชุดเดียวกับ Sales Tracker</b> บันทึกรับเงินหรือแก้งวดที่นี่ Sales Tracker และการเงินรวมเห็นทันที ไม่ต้องกรอกซ้ำ</span>
      </div>
      <section className="cs-kpis five" aria-label="ยอดรวม">
        <div className="cs-kpi hero"><span>มูลค่าโครงการรวม</span><b>{m(value)}</b><small>{fmtN(rows.length)} โครงการ</small></div>
        <div className="cs-kpi"><span>รับเงินแล้ว</span><b>{m(got)}</b><small>{value ? `${Math.round((got / value) * 100)}% ของมูลค่า` : 'บาท'}</small></div>
        <div className={'cs-kpi' + (late ? ' late' : '')}><span>ค้างรับ</span><b>{m(left)}</b><small>{late ? `เลยกำหนด ${m(late)}` : 'ยังไม่มีที่เลยกำหนด'}</small></div>
        <div className="cs-kpi"><span>ถึงกำหนดใน 7 วัน</span><b>{m(soon.reduce((a, l) => a + l.left, 0))}</b><small>{fmtN(soon.length)} งวด</small></div>
        {seeExp ? (
          <div className="cs-kpi"><span>ค่าใช้จ่ายที่จ่ายแล้ว</span><b>{m(paidExp)}</b><small>คงเหลือ {m(got - paidExp)}</small></div>
        ) : (
          <div className="cs-kpi"><span>ยังไม่มีงวดชำระ</span><b>{fmtN(unplanned)}</b><small>โครงการ</small></div>
        )}
      </section>
      <div className={seeExp ? 'cs-grid' : ''}>
        <section className="card cs-card" aria-labelledby="csm-t">
          <h2 id="csm-t">งวดเงินรายโครงการ</h2>
          {order.map((y) => <ProjMoneyBlock key={y.r.id} rec={y.r} p={y.p} x={y.x} openP={openP} />)}
        </section>
        {seeExp && (
          <aside className="cs-side">
            <section className="card cs-card" aria-labelledby="csm-x-t">
              <div className="cs-sec"><h2 id="csm-x-t">ค่าใช้จ่าย</h2><span className="cs-note">{m(paidExp)} บาท</span></div>
              <p className="cs-note">ค่าใช้จ่ายของงานใน Sales Tracker เพิ่มได้ที่หน้างาน (กดป้าย จาก Sales Tracker)</p>
              {exps.length ? exps.slice(0, 12).map((x) => (
                <div className="cs-li" key={x.id}>
                  <span><b>{x.c || x.n || 'ค่าใช้จ่าย'}</b><small>{nameOf.get(x.deal.id) || x.deal.client}{x.date ? ` | ${isoTh(x.date)}` : ''}{x.kind === 'unpaid' ? ' | ยังไม่จ่าย' : ''}</small></span>
                  <span className="num"><b>{m(x.amt)}</b></span>
                </div>
              )) : <p className="cs-empty">ยังไม่มีค่าใช้จ่าย</p>}
            </section>
          </aside>
        )}
      </div>
    </>
  );
}
