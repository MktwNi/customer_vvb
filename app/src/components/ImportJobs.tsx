import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useApp, useEngineVersion } from '../state';
import type { ImportResult, ImportUndone } from '../lib/engine';
import { downloadBlob, fmtN, todayISO } from '../lib/format';
import { didWords, flow, runner, start, undoneWords, type ImpFlow } from '../lib/importFlow';
import { importLabel, previewOf, type ImpPlan, type ImportView } from '../lib/importJobs';
import { beYear, fmtMoney } from '../lib/sales';
import { yearOptions } from '../lib/salesUi';
import { FORM_NAME, formSheets, openTrackerFile, readTracker, sheetsWithPays, type TrackerFile } from '../lib/trackerFile';
import { xlsxBlob, type XSheet } from '../lib/xlsx';
import { DialogActions, Modal } from './Dialog';
import { Fold } from './Fold';
import { Select } from './Select';
import { Notice } from './ui';

/** Each part on one line of its own width: a wrapped line never parts a label from its number. */
const nb = (s: string) => s.replace(/ /g, '\u00a0');
const part = (label: string, v: string) => <span key={label}><span className="t-muted">{label}</span> {nb(v)}</span>;
const baht = (n: number) => fmtMoney(n) + ' บาท';

/** Something the person importing may decide, with what it is about under it. */
const Tick = ({ on, set, off, label, sub }: { on: boolean; set: (on: boolean) => void; off: boolean; label: string; sub: string }) => (
  <label className="upd-check ij-tick">
    <input type="checkbox" checked={on} disabled={off} onChange={(ev) => set(ev.target.checked)} />
    <span>{label}<small className="t-meta">{sub}</small></span>
  </label>
);

/** What it is doing, near what was pressed. */
const Busy = ({ say }: { say: string }) => say && <span className="t-sec" role="status">{say}</span>;

/** The rows somebody should look at, each with why (`years`: the file has several). */
const LookList = ({ look, years }: { look: ImportView['look']; years: boolean }) =>
  look.length > 0 && (
    <Fold title={`ดูงานที่ควรตรวจ ${fmtN(look.length)} งาน`}>
      {look.map((x, i) => (
        <div role="listitem" key={i}>
          <span>{[years && `ปี ${x.year} |`, x.no && `NO. ${x.no}`, x.client].filter(Boolean).join(' ')}</span>
          {x.text.map((s) => <span key={s} className="t-meta">{s}</span>)}
        </div>
      ))}
    </Fold>
  );

/** What can be done in the window. */
export interface ImportOn {
  pick: () => void; form: () => void; columns: () => void; set: (x: Partial<Pick<ImpFlow, 'year' | 'undated' | 'fill'>>) => void;
  go: () => void; undo: () => void; table: (year: string) => void; cash: () => void; close: () => void;
}

const EXAMPLE = [['งวด 1', 'ยอดตามแผน', '50,000'], ['งวด 1', 'ครบกำหนด', '31/1/2570'], ['งวด 2', 'ยอดตามแผน', '50,000'], ['งวด 2', 'ครบกำหนด', '28/2/2570']];
/** Picking a file: the kinds there are, what each has of the installments, and the form to fill in. `last`: the import
 *  before this one, which can still be undone. */
function ImportPick({ s: { busy }, last, on }: { s: ImpFlow; last: ImportResult | null; on: ImportOn }) {
  return (
    <>
      <div className="upd-acts">
        <button type="button" className="btn pri" disabled={!!busy} onClick={on.pick}>เลือกไฟล์</button>
        <button type="button" className="lnk" disabled={!!busy} onClick={on.form}>ดาวน์โหลดแบบฟอร์ม Excel</button>
      </div>
      <Busy say={busy} />
      <span className="t-sec">ดูผลก่อนได้ ยังไม่บันทึกอะไรจนกว่าจะกดนำเข้า</span>
      {last && (
        <div className="note">
          <span>{`นำเข้าล่าสุด ${didWords(last)}`}</span>
          <button type="button" className="lnk" disabled={!!busy} onClick={on.undo}>ยกเลิกการนำเข้านี้</button>
        </div>
      )}
      <div className="upd-sum ij-kinds">
        <span>สำรองข้อมูล (JSON)</span>
        <span className="t-sec">จากเมนูเพิ่มเติมของ Sales Tracker เดิม มียอดตามแผนกับวันครบกำหนดของแต่ละงวดอยู่แล้ว ไม่ต้องเติม</span>
        <span>CSV หรือ Excel (.xlsx)</span>
        <span className="t-sec">จาก Sales Tracker เดิม บอกเฉพาะเงินที่รับแล้ว เลือกไฟล์แล้วดาวน์โหลดกลับไปเติมงวดเงินได้ ตารางที่ทำเองก็ใช้ได้ ถ้ามีคอลัมน์ชื่อลูกค้า</span>
        <span>แบบฟอร์ม Excel</span>
        <span className="t-sec">สำหรับพิมพ์งานเอง มีช่องยอดและวันของแต่ละงวด</span>
      </div>
      <details className="upd-more">
        <summary className="lnk">ดูตัวอย่าง งาน 100,000 แบ่ง 2 งวด</summary>
        <div className="upd-more-b">
          <table className="qt ij-eg">
            <thead><tr>{EXAMPLE.map(([n, h]) => <th key={n + h}><span>{n}</span> <span>{h}</span></th>)}</tr></thead>
            <tbody><tr>{EXAMPLE.map(([n, h, v]) => <td key={n + h}>{v}</td>)}</tr></tbody>
          </table>
          <span>งานละ 1 แถว ใส่ได้ถึงงวด 12 ถ้าผลเป็น YES หลังนำเข้า ค้างรับขึ้น 100,000 และ Cashflow ขึ้น ม.ค. 50,000 กับ ก.พ. 50,000</span>
        </div>
      </details>
    </>
  );
}

/** What importing this file will do, before anything is saved. The money is counted as Cashflow counts it. */
function ImportPreview({ s: { year, fill, busy }, file, years, plan, on }: { s: ImpFlow; file: TrackerFile; years: string[]; plan: ImpPlan; on: ImportOn }) {
  const { read, view: v, can } = plan, go = importLabel(plan, fill), ys = read.data.map((d) => d.year), un = read.unread;
  const money = v.add > 0 && v.got + v.owed + v.notWon.sum > 0;
  return (
    <>
      <div className="ij-file">
        <span className="t-name">{file.name}</span>
        <button type="button" className="lnk" disabled={!!busy} onClick={on.pick}>เลือกไฟล์อื่น</button>
      </div>
      {file.needsYear && (
        <div className="ij-year">
          <span id="ij-year-l">ไฟล์นี้ไม่ได้บอกปี งานในไฟล์เป็นของปี</span>
          <Select value={year} onChange={(y) => on.set({ year: y })} options={years.map((y) => ({ v: y, label: y }))} label="ปี พ.ศ. ของงานในไฟล์" labelledBy="ij-year-l" search={false} disabled={!!busy} />
        </div>
      )}
      <div className="upd-sum" role="status">
        <span className="sr-only">{`ไฟล์ ${file.name}`}</span>
        <span>งาน</span>
        <div className="upd-line">
          {part('เพิ่มใหม่', `${fmtN(v.add)} งาน`)}
          {v.here > 0 && part('มีอยู่แล้ว', `${fmtN(v.here)} งาน`)}
          {v.gone > 0 && part('ทีมเคยลบ', `${fmtN(v.gone)} งาน`)}
          {(!file.needsYear || ys.length > 1) && part('ปี', ys.join(' | '))}
        </div>
        {v.shared > 0 && (
          <>
            <span>ผู้ดูแลรอง</span>
            <div className="upd-line">{part('ใส่ให้', `${fmtN(v.shared)} งาน`)}</div>
          </>
        )}
        {v.plans > 0 && (
          <>
            <span>แผนชำระ</span>
            <div className="upd-line">
              {part('ตั้งให้', `${fmtN(v.plans)} งาน`)}
              {part('รวม', `${fmtN(v.lines)} งวด`)}
              {!read.plans && <span className="t-muted">จากเงินที่รับแล้วในไฟล์</span>}
            </div>
          </>
        )}
        {money && (
          <>
            <span>รับแล้ว</span>
            <div className="upd-line"><span>{nb(baht(v.got))}</span></div>
            <span>ค้างรับ</span>
            <div className="upd-line">
              <span>{nb(baht(v.owed))}</span>
              {v.late > 0 && part('เลยกำหนด', fmtMoney(v.late))}
              {v.undated > 0 && part('ยังไม่มีวันครบกำหนด', fmtMoney(v.undated))}
            </div>
          </>
        )}
        {money && v.notWon.sum > 0 && (
          <>
            <span>รอผลการขาย</span>
            <div className="upd-line">
              <span>{nb(baht(v.notWon.sum))}</span>
              {part('จาก', `${fmtN(v.notWon.jobs)} งาน`)}
            </div>
          </>
        )}
      </div>
      {money && (
        <span className="t-meta ij-how">
          <span>รับแล้วและค้างรับนับเฉพาะงานที่เพิ่มใหม่และผลเป็น YES แบบเดียวกับหน้า Cashflow</span>
          {v.notWon.sum > 0 && <span>งวดของงานที่รอผลจะนับเป็นค้างรับเมื่อผลเป็น YES</span>}
        </span>
      )}
      {!read.plans && v.add + can.jobs > 0 && (
        <div className="note">
          <span>{`ไฟล์นี้ไม่มียอดตามแผนกับวันครบกำหนด ค้างรับจึงเป็นยอดรวมที่ยังไม่มีวัน ${file.kind === 'json' ? 'ตั้งแผนชำระในแต่ละงานได้หลังนำเข้า' : 'ถ้าจะแยกเป็นงวด ดาวน์โหลดไฟล์นี้ไปเติมใน Excel แล้วเลือกไฟล์ที่เติมแล้ว'}`}</span>
          {file.kind !== 'json' && <button type="button" className="lnk" disabled={!!busy} onClick={on.columns}>ดาวน์โหลดไฟล์นี้พร้อมช่องงวดเงิน</button>}
        </div>
      )}
      {v.noPay > 0 && <Notice kind="warn">{`บัญชีนี้ตั้งแผนชำระไม่ได้ ${fmtN(v.noPay)} งานจะเข้าโดยไม่มีงวดเงิน ให้คนที่มีสิทธิ์ แผนชำระเงินและการรับเงิน นำเข้าแทน`}</Notice>}
      {v.noDay.jobs > 0 && (
        <Tick
          on={read.wait} set={(w) => on.set({ undated: w ? 'wait' : 'got' })} off={!!busy} label="เงินที่ไม่มีวันที่รับ ใส่ไว้ก่อน ยังไม่นับว่ารับแล้ว"
          sub={`${fmtN(v.noDay.jobs)} งาน รวม ${baht(v.noDay.sum)} ${read.wait ? 'ตัวเลขเดิมเก็บไว้ในประวัติของงาน' : 'นับเป็นรับแล้ว แต่ไม่อยู่ในเดือนไหนของ Cashflow'}`}
        />
      )}
      {can.jobs > 0 && (
        <Tick
          on={fill} set={(x) => on.set({ fill: x })} off={!!busy} label={`เติมงวดให้งานที่มีอยู่แล้ว ${fmtN(can.jobs)} งาน`}
          sub={`รวม ${fmtN(can.lines)} งวด เฉพาะงานที่ยังไม่มีแผนชำระ และมูลค่างานกับยอดที่รับแล้วตรงกับไฟล์`}
        />
      )}
      {!go && !can.jobs && (
        <Notice kind="info">
          {v.gone > 0 ? 'ไม่มีงานใหม่ในไฟล์นี้ งานที่ทีมเคยลบ ระบบไม่นำกลับเข้ามา ถ้ายังต้องใช้ให้เพิ่มเอง' : 'งานในไฟล์นี้มีอยู่ในระบบครบแล้ว ไม่มีอะไรต้องนำเข้า'}
        </Notice>
      )}
      <LookList look={v.look} years={ys.length > 1} />
      {read.notes.map((n) => <span key={n} className="t-meta">{n}</span>)}
      {un.length > 0 && <span className="t-meta">{`คอลัมน์ที่ไม่ได้อ่าน: ${un.slice(0, 6).join(' | ')}${un.length > 6 ? ` และอีก ${fmtN(un.length - 6)} คอลัมน์` : ''}`}</span>}
      <Busy say={busy} />
      <DialogActions>
        <button type="button" className="quiet" disabled={!!busy} onClick={on.close}>{go ? 'ยกเลิก' : 'ปิด'}</button>
        {go && <button type="button" className="btn pri" disabled={!!busy} onClick={on.go}>{go}</button>}
      </DialogActions>
    </>
  );
}

/** What came in, where to see it, and the way back. */
function ImportDone({ s: { busy }, r, look, cash, on }: { s: ImpFlow; r: ImportResult; look: ImportView['look']; cash: boolean; on: ImportOn }) {
  const did = didWords(r), left = r.skipped - r.filled - r.gone;
  const more = [left > 0 && `ข้าม ${fmtN(left)} งานที่มีอยู่แล้ว`, r.gone && `ข้าม ${fmtN(r.gone)} งานที่ทีมเคยลบ`, r.linked && `เชื่อมกับบริษัทในทะเบียน ${fmtN(r.linked)} งาน`].filter(Boolean).join(' | ');
  return (
    <>
      <Notice kind={did ? 'ok' : 'info'} role="status">{did || 'ไม่มีงานใหม่ในไฟล์นี้'}</Notice>
      {more && <span className="t-sec">{more}</span>}
      {r.ambiguous > 0 && <span className="t-sec">{`${fmtN(r.ambiguous)} งานมีบริษัทชื่อเดียวกันหลายแห่งในทะเบียน ยังไม่ได้เชื่อม เปิดงานแล้วเลือกบริษัทเอง`}</span>}
      <LookList look={look} years={r.years.length > 1} />
      {did && <span className="t-meta">ไปดูผลก่อนได้ ถ้าไม่ถูกต้อง เปิดหน้านี้อีกครั้งแล้วยกเลิกการนำเข้า ทำได้จนกว่าจะรีเฟรชหรือปิดเว็บ</span>}
      <Busy say={busy} />
      <DialogActions>
        {did && <button type="button" className="quiet ij-undo" disabled={!!busy} onClick={on.undo}>ยกเลิกการนำเข้านี้</button>}
        {cash && <button type="button" className="btn" disabled={!!busy} onClick={on.cash}>ดู Cashflow</button>}
        {r.years.map((y) => <button key={y} type="button" disabled={!!busy} className={r.years.length > 1 ? 'btn' : 'btn pri'} onClick={() => on.table(y)}>{`ดูตารางปี ${y}`}</button>)}
      </DialogActions>
    </>
  );
}

/** What an undo took back, and what it left. */
function ImportTakenBack({ s: { busy }, r, on }: { s: ImpFlow; r: ImportUndone; on: ImportOn }) {
  const { ok, text } = undoneWords(r);
  return (
    <>
      <Notice kind={ok ? 'ok' : 'warn'} role="status">{text}</Notice>
      <Busy say={busy} />
      <DialogActions>
        <button type="button" className="quiet" disabled={!!busy} onClick={on.close}>ปิด</button>
        <button type="button" className="btn pri" disabled={!!busy} onClick={on.pick}>เลือกไฟล์อื่น</button>
      </DialogActions>
    </>
  );
}

/** The step the window is at, with what went wrong over it. */
export function ImportSteps({ s, plan, years, cash, last, on }: { s: ImpFlow; plan: ImpPlan | null; years: string[]; cash: boolean; last: ImportResult | null; on: ImportOn }) {
  const { step } = s;
  return (
    <>
      {s.err && <Notice kind="error" role="alert">{s.err}</Notice>}
      {step.at === 'undone' ? <ImportTakenBack s={s} r={step.r} on={on} />
        : step.at === 'done' ? <ImportDone s={s} r={step.r} look={step.look} cash={cash} on={on} />
        : step.at === 'see' && plan ? <ImportPreview s={s} file={step.file} years={years} plan={plan} on={on} />
        : <ImportPick s={s} last={last} on={on} />}
    </>
  );
}

/**
 * นำเข้างานจากไฟล์ (the Sales Tracker's ⋯ menu): pick a file, see what comes of it, then save it. The old tracker's backup,
 * its table, or the form (lib/trackerFile.ts); each job's installments become its payment plan, so ค้างรับ and Cashflow
 * follow by themselves. What is shown before saving is worked out by the import's own rules (lib/importJobs.ts); the steps
 * are lib/importFlow.ts.
 */
export function ImportJobs({ year, onClose }: { year: string; onClose: () => void }) {
  const { engine: e, set } = useApp();
  const ver = useEngineVersion();
  const [s, act] = useReducer(flow, year, start), [run] = useState(() => runner(act));
  const { step, year: yr, undated, fill } = s, file = step.at === 'see' ? step.file : null;
  const input = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  // (worked out again when the engine's data changes: a teammate may have added the same job meanwhile)
  const plan = useMemo(() => file && previewOf(readTracker(file, yr, e.sales.cfg, todayISO(), undated), (d, x) => e.importView(d, x), fill), [e, ver, file, yr, undated, fill]);
  // what had the keyboard is gone with its step: the dialog takes it
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    box.current?.closest<HTMLElement>('[role="dialog"]')?.focus();
  }, [step.at]);

  const failed = (err: string) => ({ do: 'failed', err }) as const;
  const open = (f: File) => run('กำลังอ่านไฟล์…', async () => ({ do: 'opened', file: await openTrackerFile(f) }), (err) => ({ do: 'unread', name: f.name, err }));
  const go = () => {
    if (!file || !plan) return;
    const { look } = plan.view;
    void run('กำลังนำเข้า…', async () => ({ do: 'did', r: await e.importTracker(file, yr, { fill, undated }), look }), failed, 'นำเข้าไม่สำเร็จ ลองอีกครั้ง');
  };
  const last = e.lastImport();
  const undo = () => {
    const r0 = step.at === 'done' ? step.r : last;
    if (!r0) return;
    const { filled, batch } = r0, deals = e.importedBy(batch).length;
    const what = [deals && `${fmtN(deals)} งานที่เพิ่งนำเข้าจะถูกลบออกจาก Sales Tracker ของทั้งทีม พร้อมสิ่งที่แก้ไว้ในงานเหล่านั้น`, filled && `งวดที่เติมให้งานเดิม ${fmtN(filled)} งานจะถูกเอาออก`].filter(Boolean).join(' และ');
    if (!window.confirm(`ยกเลิกการนำเข้านี้? ${what} (นำเข้าไฟล์ใหม่ได้ภายหลัง)`)) return;
    void run(
      'กำลังยกเลิก…',
      () => {
        const r = e.undoImport(batch); // (null: this account may not, which the engine says itself)
        return r ? { do: 'undid', r } : { do: 'over' };
      },
      failed, 'ยกเลิกไม่สำเร็จ ลองอีกครั้ง',
    );
  };
  const save = (name: string, sheets: () => XSheet[]) =>
    void run('กำลังสร้างไฟล์…', async () => (downloadBlob(await xlsxBlob(sheets()), name), { do: 'over' }), failed, 'สร้างไฟล์ไม่สำเร็จ ลองอีกครั้ง');
  // Cashflow counts the calendar year money comes in: this year's when the file has it, else the file's last
  const cashYear = step.at === 'done' && (step.r.years.includes(beYear()) ? beYear() : step.r.years[step.r.years.length - 1]);
  // (a backup may be of a year from before this system: the last ten can be picked)
  const now = +beYear(), years = yearOptions(Object.values(e.sales.deals), yr, String(now), Array.from({ length: 9 }, (_, i) => String(now - i))).reverse();

  return (
    <Modal title="นำเข้างานจากไฟล์" onClose={onClose} width={620}>
      <div ref={box} className="ij">
        <ImportSteps
          s={s} plan={plan} years={years} cash={e.can('view.cash')} last={last}
          on={{
            pick: () => input.current?.click(), set: (x) => act({ do: 'set', ...x }), go, undo, close: onClose,
            form: () => save(FORM_NAME, formSheets),
            columns: () => file && save(file.name.replace(/\.\w+$/, '') + ' (ช่องงวดเงิน).xlsx', () => sheetsWithPays(file)),
            table: (y) => { set({ slYear: y, slView: 'table' }); onClose(); },
            cash: () => { set({ slYear: cashYear as string, slView: 'cash' }); onClose(); },
          }}
        />
        <input ref={input} type="file" accept=".json,.csv,.xlsx" hidden onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void open(f); }} />
      </div>
    </Modal>
  );
}
