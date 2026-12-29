import { Fragment, useLayoutEffect, useState } from 'react';
import { Bits } from '../components/Bits';
import { WhatsNewMenu } from '../components/WhatsNewMenu';
import { useApp, useEngineVersion } from '../state';
import { Icon } from '../components/icons';
import { OLD_SCRIPT, SYSTEMS, VVB_URL, scriptGuide, sysState, useOpenSystem, type SysId } from '../components/Systems';
import { TT } from '../lib/constants';
import { addDays, dmTh, dow, fmtN, isoTh, todayISO } from '../lib/format';
import { MONTHS, greetOf, khun, longDate } from '../lib/welcome';
import type { Task } from '../lib/types';
import { planDayLink } from '../lib/planCal';
import { dayItems, tgoDaySet, type KeptJob } from '../lib/homeDay';
import { rowN, toCallN, waitDeals, waitLink, waitRows } from '../lib/waitList';
import { dashTodo, dueWords, tasksOf } from '../lib/consult';
import { beYear } from '../lib/sales';
import { moneyYear, owedOf } from '../lib/money';
import { planServices, planTodo } from '../lib/masterPlan';
import { lessMotion } from '../components/motion';
import { PocketAva, pokeLabel } from '../components/PocketAva';

const WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
/** A number that counts up from 0 when the page opens (about 0.7 s, easing out); with less motion, or on the server, it
 *  is the number at once. A later change of the number shows at once. */
function CountUp({ n }: { n: number }) {
  const [v, setV] = useState(n);
  useLayoutEffect(() => {
    if (lessMotion() || !n || typeof requestAnimationFrame !== 'function') return setV(n);
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      setV(Math.round(n * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    setV(0);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [n]);
  return <>{fmtN(v)}</>;
}
const byTime = (a: Task, b: Task) => (a.time || '99').localeCompare(b.time || '99');
const byWhen = (a: Task, b: Task) => a.date.localeCompare(b.date) || byTime(a, b);
/** A card's words, each phrase between spaces kept whole when it fits a line: Thai has no spaces between words, so the browser
 *  otherwise breaks inside a word it doesn't know (เช็ | กอิน). A phrase longer than the line still wraps inside itself. */
const phrase = (t: string) => t.split(' ').map((w, i) => <Fragment key={i}>{i > 0 && ' '}<span className="hm-ph">{w}</span></Fragment>);
/** (items with a bar between them: where the line breaks, the bar goes, components/Bits) */
const phrases = (t: string) => (t.includes(' | ') ? <Bits>{t.split(' | ').map((x, i) => <Fragment key={i}>{phrase(x)}</Fragment>)}</Bits> : phrase(t));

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
  const { engine: e, ui, go, set } = useApp();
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
  // customers Waiting for a day and finished jobs to be reminded of, as the tab Waiting has them: a third dot on that day,
  // for those who see the Sales Tracker (owner, Dec 2569: "อยากให้ขึ้นเตือนด้วย")
  const kept: KeptJob[] = e.can('view.sales')
    ? waitRows(e.sales, waitDeals(e.sales, today), today)
        .filter((r) => r.day)
        .map((r) => ({ id: r.d.id, name: (r.d.gid != null && e.company(r.d.gid)?.name) || r.d.client, year: r.d.year, date: r.day, wait: !r.again, why: r.why, n: rowN(r) }))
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
  const toCall = e.can('view.sales') ? toCallN(e.sales, ui.slYear, today) : 0;
  // คอร์สอบรม: the team's runs still to come (no made-up runs, owner Dec 8 2569)
  const evRuns = e.can('ev.view') ? e.evRuns().filter((r) => r.status !== 'cancel') : [];
  const evComing = evRuns.filter((r) => (r.end || r.start) >= today).length;
  // each card's number and its words under the line; a card without a number keeps its words
  const live: Partial<Record<SysId, { n?: number; w: string }>> = {
    sales: e.can('view.sales') ? { n: toCall, w: 'รายค้างติดตาม' } : { w: 'ทะเบียนบริษัท ค้นหา ติดตาม' },
    consult: projects.length ? { n: csGoing, w: 'โครงการกำลังทำ' } : { w: 'ยังไม่มีโครงการของทีม' },
    mp: { w: 'ยังไม่มีแผนงานของทีม' },
    event: evRuns.length ? { n: evComing, w: 'รุ่นที่กำลังจะถึง' } : { w: 'ยังไม่มีรุ่นอบรมของทีม' },
  };
  // Master Plan: the items of the team's real plans due by Sunday (samples are not counted)
  if (e.can('mp.view')) {
    const real = planServices(e, today).filter((v) => v.source === 'real');
    if (real.some((v) => v.jobs.length)) live.mp = { n: planTodo(real, today).week.length, w: 'งานถึงกำหนดสัปดาห์นี้' };
  }
  // การเงินรวม of this year, for the accounts that see amounts (tabs/Money.tsx)
  const be = beYear();
  const M = e.can('view.money') ? moneyYear(e.sales, csOn ? e.projects() : [], be, today) : null;
  if (M) live.money = { n: Math.round(owedOf(M.total)), w: 'บาทค้างรับ' };

  // today and tomorrow across the systems: the calendar's items, then this account's consulting tasks late or due by tomorrow
  const tmr = addDays(today, 1);
  const mineCs = me && projects.length ? tasksOf(projects.filter((p) => p.status !== 'hold'), me, today) : null; // (those on hold have no day to keep)
  const csMany = !!mineCs && mineCs.late.length > 3; // (more late ones than that are one line, as the late installments are: งานของฉัน has them all)
  const csItems = mineCs ? [...(csMany ? [] : mineCs.late), ...mineCs.week, ...mineCs.next].filter((x) => x.t.end <= tmr) : [];
  const days = [today, tmr].map((d) => ({ d, items: dayItems(d, tasks, e.R, who, kind, kept) }));
  // money due today or tomorrow, and how much is late (การเงินรวม has the rest)
  const payDue = M ? M.follow.filter((x) => x.due === today || x.due === tmr) : [];
  const payLate = M ? M.follow.filter((x) => x.status === 'late') : [];
  const nItems = +csMany + csItems.length + payDue.length + (payLate.length ? 1 : 0) + days.reduce((n, x) => n + x.items.length, 0);

  // beside the greeting (owner, Dec 8 2569, the big tiles): today's numbers in rings, each only for the accounts that see it
  const todayN = +csMany + csItems.filter((x) => x.t.end <= today).length + payDue.filter((x) => x.due === today).length + (payLate.length ? 1 : 0) + days[0].items.length;
  const kpis: { n: number; w: string; late?: boolean }[] = [];
  if (plan) kpis.push({ n: todays.length, w: 'นัดวันนี้' });
  if (e.can('view.sales')) kpis.push({ n: toCall, w: 'ค้างติดตาม' });
  if (csOn && projects.length) kpis.push({ n: csLate, w: 'งานเลยกำหนด', late: csLate > 0 });
  kpis.push({ n: todayN, w: 'เรื่องรอคุณวันนี้' });
  // today and tomorrow side by side, each from every system
  const csRow = (x: (typeof csItems)[number]) => {
    const late = x.t.end < today;
    return (
      <button key={x.p.id + x.t.wbs} type="button" className="hm-it" onClick={() => go('consult', { csPage: 'mine' })}>
        <span className={'hm-it-tm cs' + (late ? ' late' : '')}>{late ? 'เลยกำหนด' : x.t.end === today ? 'วันนี้' : 'พรุ่งนี้'}</span>
        <span className="hm-it-t"><b>{x.t.wbs} {x.t.name}</b><small>{x.p.name} | {dueWords(x.t.end, today)} | ที่ปรึกษา</small></span>
      </button>
    );
  };
  const payRow = (x: (typeof payDue)[number]) => (
    <button key={x.id} type="button" className="hm-it" onClick={() => (e.can('view.sales') ? set({ deal: x.deal.id, dpPlan: '' }) : go('money', { slYear: be }))}>
      <span className="hm-it-tm money">รับเงิน</span>
      <span className="hm-it-t"><b>{x.deal.client}</b><small>{x.code || 'ค้างรับ'} | {fmtN(Math.round(x.amt))} บาท | การเงินรวม</small></span>
    </button>
  );
  const dayRow = (d: string) => (x: (typeof days)[number]['items'][number]) => {
    const t = (
      <>
        <span className={'hm-it-tm' + (x.tgo ? ' tgo' : x.deal || x.wait ? ' rc' : '')}>{x.tm}</span>
        <span className="hm-it-t"><b>{x.t}</b><small>{x.sub}{x.tgo ? '' : ' | งานขาย'}</small></span>
      </>
    );
    if (x.tgo) return <div key={x.k} className="hm-it">{t}</div>;
    if (x.wait) return <button key={x.k} type="button" className="hm-it" onClick={() => go('sales', waitLink(today, d))}>{t}</button>;
    if (x.deal) return <button key={x.k} type="button" className="hm-it" onClick={() => set({ deal: x.deal })}>{t}</button>;
    return <button key={x.k} type="button" className="hm-it" onClick={() => go('plan', planDayLink(d))}>{t}</button>;
  };
  const cols = [
    {
      d: today, h: 'วันนี้',
      rows: [
        ...(csMany ? [
          <button key="cs-late" type="button" className="hm-it" onClick={() => go('consult', { csPage: 'mine' })}>
            <span className="hm-it-tm cs late">เลยกำหนด</span>
            <span className="hm-it-t"><b>งานของคุณ {fmtN(mineCs!.late.length)} งาน</b><small>ใน {fmtN(new Set(mineCs!.late.map((x) => x.p.id)).size)} โครงการ | ที่ปรึกษา</small></span>
          </button>,
        ] : []),
        ...csItems.filter((x) => x.t.end <= today).map(csRow),
        ...(payLate.length ? [
          <button key="pay-late" type="button" className="hm-it" onClick={() => go('money', { slYear: be })}>
            <span className="hm-it-tm money late">เลยกำหนด</span>
            <span className="hm-it-t"><b>เลยกำหนดรับ {fmtN(payLate.length)} งวด</b><small>รวม {fmtN(Math.round(payLate.reduce((a, x) => a + x.amt, 0)))} บาท | การเงินรวม</small></span>
          </button>,
        ] : []),
        ...payDue.filter((x) => x.due === today).map(payRow),
        ...days[0].items.map(dayRow(today)),
      ],
    },
    {
      d: tmr, h: 'พรุ่งนี้',
      rows: [...csItems.filter((x) => x.t.end === tmr).map(csRow), ...payDue.filter((x) => x.due === tmr).map(payRow), ...days[1].items.map(dayRow(tmr))],
    },
  ];

  return (
    <div className="hm hm-portal">
      <header className="hm-hello">
        <div className="hm-me">
          {s && <PocketAva photo={e.photo} name={me} label={pokeLabel()} />}
          <div className="hm-hello-t">
            <span className="hm-date">{longDate(today)}</span>
            <h1 id="page-title">{greetOf(new Date().getHours())}{me && <> <span className="hm-who">{khun(me)}</span></>}</h1>
            <span className="hm-links">
              <WhatsNewMenu />
              <button type="button" className="lnk" onClick={() => go('help')}>คู่มือการใช้งาน</button>
              {s && !e.photo && <button type="button" className="lnk" onClick={() => set({ acctDlg: 'photo' })}>ใส่รูปโปรไฟล์</button>}
            </span>
          </div>
        </div>
        {kpis.length > 0 && (
          <dl className="hm-kpis">
            {kpis.map((k) => (
              <div key={k.w} className={'hm-kpi' + (k.late ? ' late' : '')}>
                <dt>{k.w}</dt>
                <dd><CountUp n={k.n} /></dd>
              </div>
            ))}
          </dl>
        )}
      </header>

      <section className="hm-sys" aria-label="ระบบงาน">
        {SYSTEMS.map((x, i) => {
          const st = sysState(e, x.key);
          const lv = live[x.key];
          const on = st === 'open' || st === 'link';
          const words = st === 'soon' ? 'กำลังพัฒนา' : st === 'locked' ? (admin ? OLD_SCRIPT : canAsk ? 'ยังไม่มีสิทธิ์ | กดเพื่อขอสิทธิ์' : 'ยังไม่มีสิทธิ์ใช้ระบบนี้') : st === 'link' ? 'เปิดในแท็บใหม่ | เข้าด้วยบัญชีที่ได้รับเชิญ' : null;
          const body = (
            <>
              {on && <img className="hm-photo" src={`${import.meta.env.BASE_URL}home/${x.key}.jpg`} alt="" decoding="async" />}
              <b>{x.name}</b>
              <span className="hm-sub">{phrases(x.sub)}</span>
              <span className="hm-live">
                <span className="hm-go"><Icon name={on ? 'go' : 'lock'} /></span>
                <span className="hm-lv">{words != null ? phrases(words) : lv?.n != null ? <><em className="hm-n"><CountUp n={lv.n} /></em>{phrases(lv.w)}</> : phrases(lv?.w || 'เปิดระบบ')}</span>
              </span>
            </>
          );
          const sty = { '--i': i } as React.CSSProperties;
          if (st === 'open') return <button key={x.key} type="button" style={sty} className={'hm-tile ' + x.key} onClick={() => openSys(x)}>{body}</button>;
          if (st === 'link') return <a key={x.key} style={sty} className={'hm-tile ' + x.key} href={VVB_URL} target="_blank" rel="noopener">{body}</a>;
          if (st === 'locked' && admin) return <a key={x.key} style={sty} className={'hm-tile locked ' + x.key} href={scriptGuide(x.key)} target="_blank" rel="noopener noreferrer">{body}</a>;
          if (st === 'locked' && canAsk) return <button key={x.key} type="button" style={sty} className={'hm-tile locked ' + x.key} onClick={() => openSys(x)}>{body}</button>;
          return <div key={x.key} style={sty} className={'hm-tile ' + (st === 'locked' ? 'locked ' : 'soon ') + x.key}>{body}</div>;
        })}
      </section>

      <div className="hm-main">
        <section className="card hm-card hm-agenda" aria-labelledby="hm-day2-t">
          <div className="hm-sec">
            <h2 id="hm-day2-t">วันนี้และพรุ่งนี้</h2>
            <span className="hm-note">{nItems ? `${fmtN(nItems)} รายการ จากทุกระบบ` : 'รวมจากทุกระบบ'}</span>
          </div>
          <div className="hm-cols">
            {cols.map((c) => (
              <div key={c.d} className="hm-col">
                <h3>{c.h}<span>{WD[dow(c.d)]} {dmTh(c.d)}</span></h3>
                {c.rows.length ? c.rows : <p className="hm-empty">{plan ? 'ไม่มีนัดหรือกำหนดการ' : 'ไม่มีกำหนดการ TGO'}</p>}
              </div>
            ))}
          </div>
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
              <button type="button" className="lnk" onClick={() => go('money', { slYear: be })}>เปิด</button>
            </div>
            <dl className="hm-m3">
              <div><dt>มูลค่างานที่ได้</dt><dd>{fmtN(Math.round(M.total.value))}</dd></div>
              <div><dt>รับเงินแล้ว</dt><dd>{fmtN(Math.round(M.total.got))}</dd></div>
              <div className={M.total.late ? 'late' : ''}><dt>ค้างรับ</dt><dd>{fmtN(Math.round(owedOf(M.total)))}</dd></div>
            </dl>
            <span className="hm-got" aria-hidden="true"><i style={{ width: `${M.total.value ? Math.min(100, (M.total.got / M.total.value) * 100) : 0}%` }} /></span>
            <span className="hm-note">
              {M.total.value ? `รับแล้ว ${fmtN(Math.round((M.total.got / M.total.value) * 100))}% ของมูลค่างานปีนี้` : 'ปีนี้ยังไม่มีมูลค่างาน'}
              {M.total.late ? ` | เลยกำหนด ${fmtN(Math.round(M.total.late))} บาท` : ''}
            </span>
          </section>
        )}

        {plan && (
          <section className="card hm-card" aria-labelledby="hm-cal-t">
            <div className="hm-sec">
              <h2 id="hm-cal-t">{MONTHS[mm - 1]} {yy + 543}</h2>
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
                <h3>{sel === today ? 'วันนี้ | ' : ''}{WD[dow(sel)]} {dmTh(sel)}</h3>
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
                // a TGO date has no page of its own here; a customer to contact again opens the job (เปิดรอบใหม่ is there),
                // many of them the tab Waiting at that day; an appointment opens its day on แผนติดต่อ
                if (x.tgo) return <div key={x.k} className="hm-ap tgo">{body}</div>;
                if (x.wait) return <button key={x.k} type="button" className="hm-ap rc" onClick={() => go('sales', waitLink(today, sel))}>{body}</button>;
                if (x.deal) return <button key={x.k} type="button" className="hm-ap rc" onClick={() => set({ deal: x.deal })}>{body}</button>;
                return <button key={x.k} type="button" className="hm-ap" onClick={() => go('plan', planDayLink(sel))}>{body}</button>;
              })}
              <button type="button" className="lnk" onClick={() => go('plan', planDayLink(sel))}>{selItems.some((x) => !x.tgo && !x.deal && !x.wait) ? 'เปิดในแผนติดต่อ' : 'เพิ่มนัดในแผนติดต่อ'}</button>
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
                    <span className="hm-ap-sub">{kind(t)}{t.date !== today && t.time ? ` | ${t.time} น.` : ''}</span>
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
