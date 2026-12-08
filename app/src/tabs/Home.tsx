import { Fragment, useState } from 'react';
import { useApp, useEngineVersion } from '../state';
import { Icon } from '../components/icons';
import { OLD_SCRIPT, SYSTEMS, VVB_URL, scriptGuide, sysState, useOpenSystem, type SysId } from '../components/Systems';
import { TT } from '../lib/constants';
import { TH_M, addDays, dmTh, dow, fmtN, isoTh, todayISO } from '../lib/format';
import type { Task } from '../lib/types';
import { planDayLink } from '../lib/planCal';
import { dayItems, tgoDaySet, type KeptJob } from '../lib/homeDay';
import { recontactOf } from '../lib/recontact';
import { overdueDays } from '../lib/sales';
import { dashTodo, dueWords, tasksOf } from '../lib/consult';
import { beYear } from '../lib/sales';
import { KINDS, moneyYear, owedOf } from '../lib/money';

const WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const byTime = (a: Task, b: Task) => (a.time || '99').localeCompare(b.time || '99');
const byWhen = (a: Task, b: Task) => a.date.localeCompare(b.date) || byTime(a, b);
/** A card's words, each phrase between spaces kept whole when it fits a line: Thai has no spaces between words, so the browser
 *  otherwise breaks inside a word it doesn't know (เช็ | กอิน). A phrase longer than the line still wraps inside itself. */
const phrases = (t: string) => t.split(' ').map((w, i) => <Fragment key={i}>{i > 0 && ' '}<span className="hm-ph">{w}</span></Fragment>);

/**
 * หน้าแรก (owner, Nov 2569: "หลัง Login ผมอยากให้ขึ้นมาเป็นหน้าแบบนี้"), above the systems since the owner's pick B (Dec 2569,
 * lib/systems.ts): no system menu, the company's systems as tiles — each opens only for the accounts allowed to use it, and
 * says where it stands (ค้างติดตาม, งานเลยกำหนด) — then today and tomorrow across them: appointments, TGO round dates, jobs to
 * contact again, and this account's consulting tasks due. The side column is this month's calendar (owner's pick A, "มันดู
 * โล่งๆ" with one card there): a day picked on it (today at first) lists its appointments and TGO round dates under it (owner's
 * pick A, Nov 2569: "เมื่อกดแล้วอยากให้มีกำหนดการหรืออะไรให้ดูคร่าวๆ ด้านล่าง"); แผนติดต่อ is one more tap.
 * Where the systems are on (lib/uat.ts SYSTEMS_ON).
 */
export function Home() {
  const { engine: e, go, set } = useApp();
  useEngineVersion();
  const today = todayISO();
  const me = e.me();
  const s = e.session;
  const { open: openSys, canAsk, admin } = useOpenSystem();

  const plan = e.can('view.plan');
  const tasks: Task[] = plan ? e.crm.tasks : [];
  const todays = tasks.filter((t) => t.date === today).sort(byTime);
  const upcoming = tasks.filter((t) => !t.done && t.date >= today).sort(byWhen).slice(0, 5);
  const who = (t: Task) => e.company(t.gid)?.name || t.title;
  const kind = (t: Task) => TT.find((x) => x[0] === t.type)?.[1] || '';
  const [sel, setSel] = useState(today);
  // jobs kept for a follow-up (ปิดแต่เก็บไว้ติดตาม): their date to contact again, a third dot, for those who see the
  // Sales Tracker (owner, Dec 2569: "อยากให้ขึ้นเตือนด้วย")
  const kept: KeptJob[] = e.can('view.sales')
    ? Object.values(e.sales.deals).flatMap((d) => {
        const date = recontactOf(e.sales, d);
        return date ? [{ id: d.id, name: (d.gid != null && e.company(d.gid)?.name) || d.client, year: d.year, date }] : [];
      })
    : [];
  const keptDays = new Set(kept.map((x) => x.date));
  const selItems = dayItems(sel, tasks, e.R, who, kind, kept);

  // this month, weeks from Sunday as on แผนติดต่อ (tabs/Plan.tsx): a dot on each day with an appointment
  const month = today.slice(0, 7);
  const [yy, mm] = month.split('-').map(Number);
  const first = `${month}-01`;
  const start = addDays(first, -dow(first));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i)).filter((_, i) => i < 35 || addDays(start, 35).slice(0, 7) === month);
  const perDay = new Map<string, number>();
  tasks.forEach((t) => perDay.set(t.date, (perDay.get(t.date) || 0) + 1));
  const tgoDays = tgoDaySet(e.R);
  const monthN = tasks.filter((t) => t.date.slice(0, 7) === month).length;

  // where each system stands, on its tile
  const csOn = e.can('cs.view');
  const projects = csOn ? e.projects().map((r) => e.projectOf(r)) : [];
  const csLate = dashTodo(projects, today).late.length;
  const csGoing = projects.filter((p) => p.status === 'going').length;
  const owed = e.can('view.sales') ? Object.values(e.sales.deals).filter((d) => d.year === String(+today.slice(0, 4) + 543) && overdueDays(e.sales, d, today) != null).length : 0;
  // คอร์สอบรม: the team's runs still to come (no made-up runs, owner Dec 8 2569)
  const evRuns = e.can('ev.view') ? e.evRuns().filter((r) => r.status !== 'cancel') : [];
  const evComing = evRuns.filter((r) => (r.end || r.start) >= today).length;
  const evNext = evRuns.length ? `รุ่นที่กำลังจะถึง ${fmtN(evComing)} รุ่น` : 'ยังไม่มีรุ่นอบรมของทีม';
  const live: Partial<Record<SysId, string>> = {
    sales: [e.can('view.sales') ? `ค้างติดตาม ${fmtN(owed)} ราย` : 'ทะเบียนบริษัท ค้นหา ติดตาม', plan ? `นัดวันนี้ ${fmtN(todays.length)}` : ''].filter(Boolean).join(' · '),
    consult: projects.length ? `กำลังทำ ${fmtN(csGoing)} · เลยกำหนด ${fmtN(csLate)} งาน` : 'ยังไม่มีโครงการของทีม',
    mp: 'งานที่ต้องทำของทุกระบบในที่เดียว',
    event: evNext,
  };
  // การเงินรวม of this year, for the accounts that see amounts (tabs/Money.tsx)
  const be = beYear();
  const M = e.can('view.money') ? moneyYear(e.sales, csOn ? e.projects() : [], be, today) : null;
  if (M) live.money = `ค้างรับ ${fmtN(Math.round(owedOf(M.total)))} บาท` + (M.total.late ? ` · เลยกำหนด ${fmtN(Math.round(M.total.late))}` : '');

  // today and tomorrow across the systems: the calendar's items, then this account's consulting tasks late or due by tomorrow
  const tmr = addDays(today, 1);
  const mineCs = me && projects.length ? tasksOf(projects, me, today) : null;
  const csItems = mineCs ? [...mineCs.late, ...mineCs.week, ...mineCs.next].filter((x) => x.t.end <= tmr) : [];
  const days = [today, tmr].map((d) => ({ d, items: dayItems(d, tasks, e.R, who, kind, kept) }));
  // money due today or tomorrow, and how much is late (การเงินรวม has the rest)
  const payDue = M ? M.follow.filter((x) => x.due === today || x.due === tmr) : [];
  const payLate = M ? M.follow.filter((x) => x.status === 'late') : [];
  const nItems = csItems.length + payDue.length + (payLate.length ? 1 : 0) + days.reduce((n, x) => n + x.items.length, 0);

  return (
    <div className="hm hm-portal">
      <header className="hm-hello">
        <div>
          <h1 id="page-title">{me ? `สวัสดี คุณ${me}` : 'สวัสดี'}</h1>
          <span className="hm-bar" aria-hidden="true" />
          <p>{isoTh(today)} · วันนี้จะทำงานส่วนไหน เลือกระบบงานได้เลย</p>
        </div>
        <span className="hm-links">
          <button type="button" className="lnk" onClick={() => go('news')}>มีอะไรใหม่</button>
          <button type="button" className="lnk" onClick={() => go('help')}>คู่มือการใช้งาน</button>
        </span>
      </header>

      <section className="hm-sys" aria-label="ระบบงาน">
        {SYSTEMS.map((x) => {
          const st = sysState(e, x.key);
          const body = (
            <>
              <span className="hm-ic"><Icon name={st === 'locked' ? 'lock' : x.icon} /></span>
              <b>{x.name}</b>
              <span className="hm-sub">{phrases(x.sub)}</span>
              <span className="hm-live">
                {phrases(st === 'soon' ? 'กำลังพัฒนา' : st === 'locked' ? (admin ? OLD_SCRIPT : canAsk ? 'ยังไม่มีสิทธิ์ · กดเพื่อขอสิทธิ์' : 'ยังไม่มีสิทธิ์ใช้ระบบนี้') : st === 'link' ? 'เปิดในแท็บใหม่ · เข้าด้วยบัญชีที่ได้รับเชิญ' : live[x.key] || 'เปิดระบบ')}
              </span>
            </>
          );
          if (st === 'open') return <button key={x.key} type="button" className={'hm-tile ' + x.key} onClick={() => openSys(x)}>{body}</button>;
          if (st === 'link') return <a key={x.key} className={'hm-tile ' + x.key} href={VVB_URL} target="_blank" rel="noopener">{body}</a>;
          if (st === 'locked' && admin) return <a key={x.key} className="hm-tile locked" href={scriptGuide(x.key)} target="_blank" rel="noopener noreferrer">{body}</a>;
          if (st === 'locked' && canAsk) return <button key={x.key} type="button" className="hm-tile locked" onClick={() => openSys(x)}>{body}</button>;
          return <div key={x.key} className={'hm-tile ' + (st === 'locked' ? 'locked' : 'soon')}>{body}</div>;
        })}
      </section>

      <div className="hm-main">
        <section className="card hm-card" aria-labelledby="hm-day2-t">
          <div className="hm-sec">
            <h2 id="hm-day2-t">วันนี้และพรุ่งนี้</h2>
            <span className="hm-note">{nItems ? `${fmtN(nItems)} รายการ จากทุกระบบ` : 'รวมจากทุกระบบ'}</span>
          </div>
          {csItems.length > 0 && (
            <div className="hm-grp">
              <h3>งานที่ปรึกษาของฉัน</h3>
              {csItems.map((x) => {
                const late = x.t.end < today && x.p.status !== 'hold';
                return (
                  <button key={x.p.id + x.t.wbs} type="button" className="hm-x cs" onClick={() => go('consult', { csPage: 'mine' })}>
                    <span className="hm-x-t"><b>{x.t.wbs} {x.t.name}</b><small>{x.p.name}</small></span>
                    <span className="hm-tag cs">ที่ปรึกษา</span>
                    <span className={'hm-x-due' + (late ? ' late' : '')}>{dueWords(x.t.end, today)}</span>
                  </button>
                );
              })}
            </div>
          )}
          {(payDue.length > 0 || payLate.length > 0) && (
            <div className="hm-grp">
              <h3>รับเงิน</h3>
              {payLate.length > 0 && (
                <button type="button" className="hm-x money" onClick={() => go('money')}>
                  <span className="hm-x-t"><b>เลยกำหนดรับ {fmtN(payLate.length)} งวด</b><small>รวม {fmtN(Math.round(payLate.reduce((a, x) => a + x.amt, 0)))} บาท · ดูได้ที่การเงินรวม</small></span>
                  <span className="hm-tag money">การเงิน</span>
                  <span className="hm-x-due late">เลยกำหนด</span>
                </button>
              )}
              {payDue.map((x) => (
                <button key={x.id} type="button" className="hm-x money" onClick={() => (e.can('view.sales') ? set({ deal: x.deal.id, dpPlan: '' }) : go('money'))}>
                  <span className="hm-x-t"><b>{x.deal.client}</b><small>{x.code || 'ค้างรับ'} · {fmtN(Math.round(x.amt))} บาท</small></span>
                  <span className="hm-tag money">การเงิน</span>
                  <span className="hm-x-due">ครบกำหนด{x.due === today ? 'วันนี้' : 'พรุ่งนี้'}</span>
                </button>
              ))}
            </div>
          )}
          {days.map(({ d, items }) => (
            <div className="hm-grp" key={d}>
              <h3>{d === today ? 'วันนี้' : 'พรุ่งนี้'} · {WD[dow(d)]} {dmTh(d)}</h3>
              {items.length ? items.map((x) => {
                const tag = x.tgo ? <span className="hm-tag tgo">TGO</span> : <span className="hm-tag sales">งานขาย</span>;
                const t = (
                  <>
                    <span className="hm-x-t"><b>{x.t}</b><small>{x.sub}</small></span>
                    {tag}
                    <span className="hm-x-due">{x.tm}</span>
                  </>
                );
                if (x.tgo) return <div key={x.k} className="hm-x tgo">{t}</div>;
                if (x.deal) return <button key={x.k} type="button" className="hm-x sales" onClick={() => set({ deal: x.deal })}>{t}</button>;
                return <button key={x.k} type="button" className="hm-x sales" onClick={() => go('plan', planDayLink(d))}>{t}</button>;
              }) : <p className="hm-empty">{plan ? 'ไม่มีนัดหรือกำหนดการ' : 'ไม่มีกำหนดการ TGO'}</p>}
            </div>
          ))}
        </section>
      </div>

      <aside className="hm-side">
        {s && e.can('set.users') && (s.rq || 0) > 0 && (
          <section className="card hm-card" aria-labelledby="hm-rq-t">
            <h2 id="hm-rq-t">รอคุณอนุมัติ</h2>
            <button type="button" className="hm-req" onClick={() => go('users', { usersSec: 'req' })}>
              <b>คำขอสิทธิ์ {fmtN(s.rq || 0)} รายการ</b>
              <span>เปิดผู้ใช้และสิทธิ์</span>
            </button>
          </section>
        )}

        {M && (
          <section className="card hm-card" aria-labelledby="hm-money-t">
            <div className="hm-sec">
              <h2 id="hm-money-t">การเงินรวม ปี {be}</h2>
              <button type="button" className="lnk" onClick={() => go('money')}>เปิด</button>
            </div>
            <div className="hm-mini"><span>มูลค่างานที่ได้</span><b>{fmtN(Math.round(M.total.value))}</b></div>
            <span className="mn-split" aria-hidden="true">
              {KINDS.map((k) => (M.total.value && M.kinds[k.k].value > 0 ? <i key={k.k} style={{ width: `${(M.kinds[k.k].value / M.total.value) * 100}%`, background: k.color }} /> : null))}
            </span>
            <div className="hm-key" aria-hidden="true">{KINDS.map((k) => <span key={k.k}><i style={{ background: k.color }} />{k.name}</span>)}</div>
            <div className="hm-mini"><span>รับเงินแล้ว</span><b>{fmtN(Math.round(M.total.got))}</b></div>
            <div className={'hm-mini' + (M.total.late ? ' late' : '')}><span>ค้างรับ{M.total.late ? ` · เลยกำหนด ${fmtN(Math.round(M.total.late))}` : ''}</span><b>{fmtN(Math.round(owedOf(M.total)))}</b></div>
          </section>
        )}

        {plan && (
          <section className="card hm-card" aria-labelledby="hm-cal-t">
            <div className="hm-sec">
              <h2 id="hm-cal-t">{TH_M[mm - 1]} {yy + 543}</h2>
              <span className="hm-note">{monthN ? `นัดเดือนนี้ ${fmtN(monthN)}` : 'เดือนนี้ยังไม่มีนัด'}</span>
            </div>
            <div className="hm-cal">
              {WD.map((d) => <span key={d} className="hm-cal-h" aria-hidden="true">{d}</span>)}
              {cells.map((d) => {
                const n = perDay.get(d) || 0;
                const tgo = tgoDays.has(d), rc = keptDays.has(d);
                const cls = 'hm-cal-d' + (d.slice(0, 7) !== month ? ' out' : '') + (d === today ? ' today' : '') + (d === sel ? ' sel' : '');
                return (
                  <button key={d} type="button" className={cls} onClick={() => setSel(d)} aria-pressed={d === sel} aria-label={isoTh(d) + (n ? ` นัด ${fmtN(n)} รายการ` : '') + (tgo ? ' มีกำหนดการ TGO' : '') + (rc ? ' มีงานที่ถึงวันติดต่อใหม่' : '')} aria-current={d === today ? 'date' : undefined}>
                    {Number(d.slice(8))}
                    {(n > 0 || tgo || rc) && <span className="hm-dots" aria-hidden="true">{n > 0 && <i />}{tgo && <i className="tgo" />}{rc && <i className="rc" />}</span>}
                  </button>
                );
              })}
            </div>
            <div className="hm-legend" aria-hidden="true"><span><i />นัด</span><span><i className="tgo" />กำหนดการ TGO</span>{kept.length > 0 && <span><i className="rc" />ติดต่อใหม่</span>}</div>
            <div className="hm-day" aria-live="polite">
              <div className="hm-sec">
                <h3>{sel === today ? 'วันนี้ · ' : ''}{WD[dow(sel)]} {dmTh(sel)}</h3>
                <span className="hm-note">{selItems.length ? `${fmtN(selItems.length)} รายการ` : 'ไม่มีกำหนดการ'}</span>
              </div>
              {selItems.map((x) => {
                const body = (
                  <>
                    <span className="hm-tm">{x.tm}</span>
                    <span className="hm-ap-t">
                      <span className="co-name dense">{x.t}</span>
                      <span className="hm-ap-sub">{x.sub}</span>
                    </span>
                  </>
                );
                // a TGO date has no page of its own here; a kept job opens the job (เปิดรอบใหม่ is there); an
                // appointment opens its day on แผนติดต่อ
                if (x.tgo) return <div key={x.k} className="hm-ap tgo">{body}</div>;
                if (x.deal) return <button key={x.k} type="button" className="hm-ap rc" onClick={() => set({ deal: x.deal })}>{body}</button>;
                return <button key={x.k} type="button" className="hm-ap" onClick={() => go('plan', planDayLink(sel))}>{body}</button>;
              })}
              <button type="button" className="lnk" onClick={() => go('plan', planDayLink(sel))}>{selItems.some((x) => !x.tgo && !x.deal) ? 'เปิดในแผนติดต่อ' : 'เพิ่มนัดในแผนติดต่อ'}</button>
            </div>
          </section>
        )}

        {plan && (
          <section className="card hm-card" aria-labelledby="hm-up-t">
            <div className="hm-sec">
              <h2 id="hm-up-t">นัดถัดไป</h2>
              <button type="button" className="lnk" onClick={() => go('plan')}>ดูทั้งหมด</button>
            </div>
            {upcoming.length ? (
              upcoming.map((t) => (
                <button key={t.id} type="button" className="hm-ap" onClick={() => go('plan', planDayLink(t.date))}>
                  <span className="hm-tm">{t.date === today ? t.time || 'วันนี้' : dmTh(t.date)}</span>
                  <span className="hm-ap-t">
                    <span className="co-name dense">{who(t)}</span>
                    <span className="hm-ap-sub">{kind(t)}{t.date !== today && t.time ? ` · ${t.time} น.` : ''}</span>
                  </span>
                </button>
              ))
            ) : (
              <p className="hm-empty">ยังไม่มีนัดที่จะถึง</p>
            )}
          </section>
        )}
      </aside>
    </div>
  );
}
