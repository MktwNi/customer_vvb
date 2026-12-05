import { useState } from 'react';
import { useApp, useEngineVersion } from '../state';
import { DialogActions, Modal } from './Dialog';
import { DateField } from './ui';
import { dmTh, isoTh, todayISO } from '../lib/format';
import { jobName } from '../lib/salesUi';
import { missingN, workDaysAfter, type WonDoc } from '../lib/wonDocs';
import type { AttachEntry } from '../lib/attachPlan';
import type { Deal } from '../lib/sales';

/**
 * งานที่ได้ and what it still lacks (lib/wonDocs.ts; owner, Dec 2569, item 5, pick B + C): the list in the job's panel with a
 * way to add each, "ขาด N" on its row until it has them all (B), and the question asked when its YES is recorded, with an
 * appointment to collect them (C).
 */

/** Add what is missing, where it is added: the quotation, the plan, a contact person. */
function useFix(d: Deal, attach?: (e: AttachEntry) => void) {
  const { engine: e, set } = useApp();
  return (k: WonDoc['k']): (() => void) | null => {
    if (k === 'quote') return attach && e.canQuote(d) ? () => attach({ at: 'quote' }) : null;
    if (k === 'plan') return e.canDeal('edit.pay', d) ? () => set({ deal: d.id, dpPlan: 'edit', wonDlg: null }) : null;
    return e.can('edit.cust') ? () => set({ deal: d.id, addPerson: { ...(d.gid != null ? { gid: d.gid } : { company: d.client }), deal: d.id, main: true }, wonDlg: null }) : null;
  };
}

function DocList({ docs, fix }: { docs: WonDoc[]; fix?: (k: WonDoc['k']) => (() => void) | null }) {
  return (
    <ul className="wd-list">
      {docs.map((x) => {
        const f = !x.ok && fix ? fix(x.k) : null;
        return (
          <li key={x.k} className={x.ok ? 'ok' : 'miss'}>
            <i aria-hidden="true" />
            <span>{x.label}</span>
            <small>{x.ok ? 'มีแล้ว' : 'ยังไม่มี'}</small>
            {f && <button type="button" className="lnk" onClick={f}>{x.fix}</button>}
          </li>
        );
      })}
    </ul>
  );
}

/** The job's panel: what a won job must have, until it has it all. */
export function WonDocsCard({ d, attach }: { d: Deal; attach: (e: AttachEntry) => void }) {
  const { engine: e } = useApp();
  useEngineVersion();
  const docs = e.wonDocsOf(d);
  const n = missingN(docs);
  const fix = useFix(d, attach);
  if (!docs || !n) return null;
  return (
    <section className="card dp-card wd-card" aria-labelledby={'wd-' + d.id}>
      <div className="wd-h">
        <h3 id={'wd-' + d.id}>เอกสารและข้อมูลของงานที่ได้</h3>
        <span className="wd-n">ขาด {n} อย่าง</span>
      </div>
      <DocList docs={docs} fix={fix} />
    </section>
  );
}

/** "ขาด N" on a won job's row (the Sales Tracker), opening its panel. */
export function MissBadge({ d }: { d: Deal }) {
  const { engine: e, set } = useApp();
  const n = missingN(e.wonDocsOf(d));
  if (!n) return null;
  const words = (e.wonDocsOf(d) || []).filter((x) => !x.ok).map((x) => x.label).join(', ');
  return (
    <button type="button" className="wd-badge st urgent em" onClick={() => set({ deal: d.id })} title={`ยังขาด: ${words}`} aria-label={`งานที่ได้ยังขาด ${n} อย่าง: ${words}`}>
      ขาด {n}
    </button>
  );
}

/** Asked when this user records a YES on a job that lacks something (SalesToast afterResult): the list, and an
 *  appointment to collect it in แผนติดต่อ, three working days on. */
export function WonDialog() {
  const { engine: e, ui, set } = useApp();
  useEngineVersion();
  const d = ui.wonDlg ? e.sales.deals[ui.wonDlg] : undefined;
  const docs = d ? e.wonDocsOf(d) : null;
  const today = todayISO();
  const [date, setDate] = useState(() => workDaysAfter(today, 3));
  const canTask = !!d && d.gid != null && e.can('edit.task');
  const [task, setTask] = useState(true);
  const fix = useFix(d || ({} as Deal));
  if (!d || !docs) return null;
  const close = () => set({ wonDlg: null });
  const ok = () => {
    if (canTask && task && missingN(docs) && e.addCollectTask(d, date))
      set((s) => ({ wonDlg: null, slToast: { text: `สร้างนัดเก็บเอกสาร ${jobName(d)} วันที่ ${isoTh(date)} ในแผนติดต่อแล้ว`, ms: 6000, n: (s.slToast?.n || 0) + 1, acts: [{ label: 'เปิดแผนติดต่อ', act: 'goPlan', day: date, primary: true }] } }));
    else close();
  };
  return (
    <Modal title={`ได้งานแล้ว · ${jobName(d)}`} onClose={close} width={540}>
      <div className="wd-dlg">
        {d.gid != null && e.can('edit.cust') && <p className="wd-note">สถานะในแผนติดต่อเปลี่ยนเป็น ได้งาน แล้ว</p>}
        <p className="wd-note">งานที่ได้ต้องมีครบ 3 อย่าง ยังขาด {missingN(docs)} อย่าง:</p>
        <DocList docs={docs} fix={fix} />
        {canTask && missingN(docs) > 0 && (
          <label className="wd-task">
            <input type="checkbox" checked={task} onChange={(ev) => setTask(ev.target.checked)} />
            <span>
              สร้างนัด <b>เก็บเอกสาร</b> ในแผนติดต่อ
              <small>ตั้งไว้ 3 วันทำการจากวันนี้ ({dmTh(workDaysAfter(today, 3))}) เปลี่ยนวันได้ ขึ้นในปฏิทินและการแจ้งเตือน</small>
            </span>
          </label>
        )}
        {canTask && task && missingN(docs) > 0 && (
          <div className="wd-day">
            <span>วันนัด</span>
            <DateField value={date} onChange={(v) => v && setDate(v)} label="วันนัดเก็บเอกสาร" />
          </div>
        )}
        <p className="wd-hint">ป้าย ขาด {missingN(docs)} จะติดอยู่ที่งานนี้ใน Sales Tracker จนกว่าจะครบ</p>
      </div>
      <DialogActions>
        <button type="button" className="quiet" onClick={close}>ไว้ก่อน</button>
        <button type="button" className="btn pri" onClick={ok}>{canTask && task && missingN(docs) ? 'สร้างนัดเก็บเอกสาร' : 'ตกลง'}</button>
      </DialogActions>
    </Modal>
  );
}
