import { useMemo, useState } from 'react';
import { useApp, useEngineVersion } from '../state';
import { Icon } from '../components/icons';
import { VVB_URL } from '../components/Systems';
import { ProjTimeline, SpanPick, TaskRow, type GanttSpan } from './ConsultPages';
import { dashTodo, sampleProjects } from '../lib/consult';
import { fmtN, isoTh, todayISO } from '../lib/format';

/** The systems whose work Master Plan shows, by the names their tiles carry (components/Systems.tsx). */
export const MP_CS = 'งานที่ปรึกษา';
export const MP_VV = 'งานทวนสอบ';
export const MP_NOTE = 'หน้านี้ดูอย่างเดียว แผนของแต่ละงานกรอกและแก้ที่ระบบของงานนั้น';
export const MP_VV_NOTE = 'เคสทวนสอบยังไม่แสดงในหน้านี้ ดูได้ที่เมนู Master Plan ของระบบงาน VVB GCC';

/**
 * Master Plan: the work of every system in one place (owner, Dec 2569: "หลักการของ Master plan คือ ผมต้องการเก็บงานของ
 * ที่ปรึกษา ระบบงานไปด้วยเลยทั้งหมด เพื่อให้เห็นว่าตอนนี้แผนงานต้องทำอะไรอยู่บ้าง", pick "ดูรวม 2 ระบบ"). It only shows:
 * a plan is made and changed where its work is, a consulting project's in งานที่ปรึกษา (cproj/, its template), a
 * verification case's in ระบบงาน VVB GCC (every case there has its own Master Plan since 10/11/2569, and a page with every
 * case on one time line), so nothing is typed twice. It replaces the CFO plan form that had moved in from gcc-master-plan
 * (its plans stay in the team's master_plan tab, and that site still opens them).
 *
 * Step 1 (this page): the consulting work, what is late and due this week and every project on one time line, and the
 * way to the VVB system for the verification work. Step 2: the cases themselves, once the VVB system gives a summary
 * this site may read (it has its own accounts and database).
 */
export function MasterPlan() {
  const { engine: e, go } = useApp();
  const ver = useEngineVersion();
  const today = todayISO();
  const csOk = e.can('cs.view');
  const recs = csOk ? e.projects() : [];
  const real = recs.length > 0;
  // as งานที่ปรึกษา shows them: the team's projects, or its samples while it has none (and says so)
  const projects = useMemo(() => (!csOk ? [] : real ? recs.map((r) => e.projectOf(r)) : sampleProjects(today)), [ver, today, csOk, real]); // eslint-disable-line react-hooks/exhaustive-deps
  const [span, setSpan] = useState<GanttSpan>('6');
  const [all, setAll] = useState(false);
  const { late, week } = dashTodo(projects, today);
  const todo = [...late, ...week];
  const going = projects.filter((p) => p.status === 'going').length;
  const openP = (id: string) => go('consult', { csPage: 'list', csProj: id });
  const noCs = 'บัญชีนี้ยังไม่มีสิทธิ์ ดูงานที่ปรึกษา งานที่ปรึกษาจึงไม่แสดงในหน้านี้';

  return (
    <div className="cs mpv">
      <div className="cs-h">
        <div>
          <h1 id="page-title">Master Plan</h1>
          <p>{isoTh(today)} · งานที่ต้องทำของทุกระบบในที่เดียว {MP_NOTE}</p>
        </div>
        <SpanPick value={span} onChange={setSpan} />
      </div>
      {csOk && !real && (
        <div className="cs-sample" role="note">
          <span><b>ข้อมูลตัวอย่าง</b> ทีมยังไม่มีโครงการที่ปรึกษาจริง งานที่ปรึกษาในหน้านี้จึงเป็นโครงการตัวอย่าง</span>
        </div>
      )}
      <section className="cs-kpis" aria-label="ภาพรวม">
        <div className="cs-kpi hero"><span>{MP_CS} กำลังทำ</span><b>{csOk ? fmtN(going) : '–'}</b><small>โครงการ</small></div>
        <div className={'cs-kpi' + (late.length ? ' late' : '')}><span>งานเลยกำหนด</span><b>{fmtN(late.length)}</b><small>งาน</small></div>
        <div className="cs-kpi"><span>ถึงกำหนดสัปดาห์นี้</span><b>{fmtN(week.length)}</b><small>งาน ถึงวันอาทิตย์</small></div>
      </section>
      <div className="cs-grid">
        <div className="csx-col">
          <section className="card cs-card" aria-labelledby="mpv-todo-t">
            <div className="cs-sec"><h2 id="mpv-todo-t">ต้องทำตอนนี้</h2></div>
            <p className="cs-note">งานที่เลยกำหนดและถึงกำหนดภายในวันอาทิตย์นี้ กดงานเพื่อเปิดในระบบของงานนั้น</p>
            {!csOk ? (
              <p className="cs-empty">{noCs}</p>
            ) : todo.length ? (
              (all ? todo : todo.slice(0, 8)).map((x) => <TaskRow key={x.p.id + x.t.wbs} x={x} today={today} openP={openP} sys={MP_CS} />)
            ) : (
              <p className="cs-empty">งานที่ปรึกษาไม่มีงานเลยกำหนดหรือถึงกำหนดสัปดาห์นี้</p>
            )}
            {todo.length > 8 && <button type="button" className="lnk csx-more" onClick={() => setAll(!all)}>{all ? 'แสดงน้อยลง' : `แสดงทั้งหมด ${fmtN(todo.length)} งาน`}</button>}
            <a className="csx-task mpv-out" href={VVB_URL} target="_blank" rel="noopener noreferrer">
              <i className="csx-dot vv" aria-hidden="true" />
              <span className="csx-tt"><b>งานทวนสอบที่ต้องทำ</b><small>{MP_VV} · ดูในระบบงาน VVB GCC (เข้าด้วยบัญชีของระบบนั้น)</small></span>
              <Icon name="link" />
            </a>
          </section>
          <ProjTimeline
            projects={projects}
            today={today}
            openP={openP}
            span={span}
            heading="เส้นเวลา"
            group={MP_CS}
            empty={csOk ? 'ไม่มีโครงการที่ปรึกษาในช่วงนี้' : noCs}
            after={
              <>
                <div className="csx-g-grp vv" role="row"><span role="rowheader">{MP_VV}</span></div>
                <div className="csx-g-row mpv-g-vv" role="row">
                  <span className="csx-g-name" role="rowheader">
                    <a className="lnk csx-link" href={VVB_URL} target="_blank" rel="noopener noreferrer">ระบบงาน VVB GCC</a>
                    <small>Master Plan ของทุกเคส</small>
                  </span>
                  <span className="csx-g-track mpv-g-note" role="cell">{MP_VV_NOTE}</span>
                </div>
              </>
            }
          />
        </div>
        <aside className="cs-side">
          <section className="card cs-card mpv-src" aria-labelledby="mpv-src-t">
            <h2 id="mpv-src-t">กรอกแผนที่ไหน</h2>
            <div className="mpv-sys">
              <b>{MP_CS}</b>
              <p className="cs-note">โครงการและแผนของแต่ละโครงการ สร้างจากแม่แบบ แล้วบันทึกความคืบหน้าทีละงาน</p>
              {csOk && <button type="button" className="btn" onClick={() => go('consult', { csPage: 'dash' })}>เปิดงานที่ปรึกษา</button>}
            </div>
            <div className="mpv-sys vv">
              <b>{MP_VV}</b>
              <p className="cs-note">แผนการทวนสอบของแต่ละเคสอยู่ในระบบงาน VVB GCC เมนู Master Plan ของระบบนั้นมีทุกเคสบนเส้นเวลาเดียว</p>
              <a className="btn" href={VVB_URL} target="_blank" rel="noopener noreferrer">เปิดระบบงาน VVB GCC</a>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
