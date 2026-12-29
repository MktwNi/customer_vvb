import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useEngineVersion } from '../state';
import type { ImportResult } from '../lib/engine';
import { downloadBlob, fmtN, todayISO } from '../lib/format';
import { importLabel, previewOf, type ImpPlan, type ImportView } from '../lib/importJobs';
import { beYear, fmtMoney } from '../lib/sales';
import { yearOptions } from '../lib/salesUi';
import { FORM_NAME, formSheets, openTrackerFile, readTracker, sheetsWithPays, type TrackerFile, type Undated } from '../lib/trackerFile';
import { xlsxBlob } from '../lib/xlsx';
import { DialogActions, Modal } from './Dialog';
import { Fold } from './Fold';
import { Select } from './Select';
import { Notice } from './ui';

/** Each part on one line of its own width: a wrapped line never parts a label from its number. */
const nb = (s: string) => s.replace(/ /g, '\u00a0');
const part = (label: string, v: string) => <span key={label}><span className="t-muted">{label}</span> {nb(v)}</span>;
const baht = (n: number) => fmtMoney(n) + ' บาท';

/** Something the person importing may decide, with what it is about under it. */
const Tick = ({ on, set, label, sub }: { on: boolean; set: (on: boolean) => void; label: string; sub: string }) => (
  <label className="upd-check ij-tick">
    <input type="checkbox" checked={on} onChange={(ev) => set(ev.target.checked)} />
    <span>{label}<small className="t-meta">{sub}</small></span>
  </label>
);

/** The rows somebody should look at, each with why. */
const LookList = ({ look }: { look: ImportView['look'] }) =>
  look.length > 0 && (
    <Fold title={`ดูงานที่ควรตรวจ ${fmtN(look.length)} งาน`}>
      {look.map((x, i) => (
        <div role="listitem" key={i}>
          <span>{[x.no && `NO. ${x.no}`, x.client].filter(Boolean).join(' ')}</span>
          {x.text.map((s) => <span key={s} className="t-meta">{s}</span>)}
        </div>
      ))}
    </Fold>
  );

const EXAMPLE = [['งวด 1', 'ยอดตามแผน', '50,000'], ['งวด 1', 'ครบกำหนด', '31/1/2570'], ['งวด 2', 'ยอดตามแผน', '50,000'], ['งวด 2', 'ครบกำหนด', '28/2/2570']];
/** Picking a file: the kinds there are, what each has of the installments, and the form to fill in. */
function ImportPick({ busy, err, onPick, onForm }: { busy: string; err: string; onPick: () => void; onForm: () => void }) {
  return (
    <>
      <div className="upd-acts">
        <button type="button" className="btn pri" disabled={!!busy} onClick={onPick}>เลือกไฟล์</button>
        <button type="button" className="lnk" onClick={onForm}>ดาวน์โหลดแบบฟอร์ม Excel</button>
      </div>
      {busy && <span className="t-sec" role="status">{busy}</span>}
      {err && <Notice kind="error" role="alert">{err}</Notice>}
      <span className="t-sec">ดูผลก่อนได้ ยังไม่บันทึกอะไรจนกว่าจะกดนำเข้า</span>
      <div className="upd-sum ij-kinds">
        <span>สำรองข้อมูล (JSON)</span>
        <span className="t-sec">จากเมนูเพิ่มเติมของ Sales Tracker เดิม มียอดตามแผนกับวันครบกำหนดของแต่ละงวดอยู่แล้ว ไม่ต้องเติม</span>
        <span>CSV หรือ Excel</span>
        <span className="t-sec">จาก Sales Tracker เดิม บอกเฉพาะเงินที่รับแล้ว เลือกไฟล์แล้วดาวน์โหลดกลับไปเติมงวดเงินได้</span>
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
export function ImportPreview({ file, year, years, plan, fill, busy, onYear, onWait, onFill, onAgain, onColumns, onGo, onClose }: {
  file: TrackerFile; year: string; years: string[]; plan: ImpPlan; fill: boolean; busy: string;
  onYear: (y: string) => void; onWait: (wait: boolean) => void; onFill: (fill: boolean) => void; onAgain: () => void; onColumns: () => void; onGo: () => void; onClose: () => void;
}) {
  const { read, view: v, can } = plan, go = importLabel(plan, fill), ys = read.data.map((d) => d.year), un = read.unread;
  const money = v.add > 0 && v.got + v.owed + v.notWon.sum > 0;
  return (
    <>
      <div className="ij-file">
        <span className="t-name">{file.name}</span>
        <button type="button" className="lnk" disabled={!!busy} onClick={onAgain}>เลือกไฟล์อื่น</button>
      </div>
      {file.needsYear && (
        <div className="ij-year">
          <span id="ij-year-l">ไฟล์นี้ไม่ได้บอกปี งานในไฟล์เป็นของปี</span>
          <Select value={year} onChange={onYear} options={years.map((y) => ({ v: y, label: y }))} label="ปี พ.ศ. ของงานในไฟล์" labelledBy="ij-year-l" search={false} />
        </div>
      )}
      <div className="upd-sum" role="status">
        <span>งาน</span>
        <div className="upd-line">
          {part('เพิ่มใหม่', `${fmtN(v.add)} งาน`)}
          {v.here > 0 && part('มีอยู่แล้ว', `${fmtN(v.here)} งาน`)}
          {(!file.needsYear || ys.length > 1) && part('ปี', ys.join(', '))}
        </div>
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
          {file.kind !== 'json' && <button type="button" className="lnk" onClick={onColumns}>ดาวน์โหลดไฟล์นี้พร้อมช่องงวดเงิน</button>}
        </div>
      )}
      {v.noPay > 0 && <Notice kind="warn">{`บัญชีนี้ตั้งแผนชำระไม่ได้ ${fmtN(v.noPay)} งานจะเข้าโดยไม่มีงวดเงิน ให้คนที่มีสิทธิ์ แผนชำระเงินและการรับเงิน นำเข้าแทน`}</Notice>}
      {read.undated.jobs > 0 && v.add > 0 && (
        <Tick
          on={read.undated.wait} set={onWait} label="เงินที่ไม่มีวันที่รับ ใส่ไว้ก่อน ยังไม่นับว่ารับแล้ว"
          sub={`${fmtN(read.undated.jobs)} งาน รวม ${baht(read.undated.sum)} ${read.undated.wait ? 'ตัวเลขเดิมเก็บไว้ในประวัติของงาน' : 'นับเป็นรับแล้ว แต่ไม่อยู่ในเดือนไหนของ Cashflow'}`}
        />
      )}
      {can.jobs > 0 && (
        <Tick
          on={fill} set={onFill} label={`เติมงวดให้งานที่มีอยู่แล้ว ${fmtN(can.jobs)} งาน`}
          sub={`รวม ${fmtN(can.lines)} งวด เฉพาะงานที่ยังไม่มีแผนชำระและยอดเงินตรงกับไฟล์`}
        />
      )}
      {!go && !can.jobs && <Notice kind="info">งานในไฟล์นี้มีอยู่ในระบบครบแล้ว ไม่มีอะไรต้องนำเข้า</Notice>}
      <LookList look={v.look} />
      {read.notes.map((n) => <span key={n} className="t-meta">{n}</span>)}
      {un.length > 0 && <span className="t-meta">{`คอลัมน์ที่ไม่ได้อ่าน: ${un.slice(0, 6).join(' | ')}${un.length > 6 ? ` และอีก ${fmtN(un.length - 6)} คอลัมน์` : ''}`}</span>}
      {busy && <span className="t-sec" role="status">{busy}</span>}
      <DialogActions>
        <button type="button" className="quiet" disabled={!!busy} onClick={onClose}>{go ? 'ยกเลิก' : 'ปิด'}</button>
        {go && <button type="button" className="btn pri" disabled={!!busy} onClick={onGo}>{go}</button>}
      </DialogActions>
    </>
  );
}

/** What came in, where to see it, and the way back. */
export function ImportDone({ r, look, cash, onTable, onCash, onUndo }: { r: ImportResult; look: ImportView['look']; cash: boolean; onTable: (y: string) => void; onCash: () => void; onUndo: () => void }) {
  const did = [r.deals && `เพิ่ม ${fmtN(r.deals)} งาน`, r.plans && `ตั้งแผนชำระ ${fmtN(r.plans)} งาน`, r.filled && `เติมงวดให้งานเดิม ${fmtN(r.filled)} งาน`].filter(Boolean).join(' | ');
  const left = r.skipped - r.filled;
  const more = [left > 0 && `ข้าม ${fmtN(left)} งานที่มีอยู่แล้ว`, r.linked && `เชื่อมกับบริษัทในทะเบียน ${fmtN(r.linked)} งาน`].filter(Boolean).join(' | ');
  return (
    <>
      <Notice kind={did ? 'ok' : 'info'} role="status">{did || 'ไม่มีงานใหม่ในไฟล์นี้'}</Notice>
      {more && <span className="t-sec">{more}</span>}
      {r.ambiguous > 0 && <span className="t-sec">{`${fmtN(r.ambiguous)} งานมีบริษัทชื่อเดียวกันหลายแห่งในทะเบียน ยังไม่ได้เชื่อม เปิดงานแล้วเลือกบริษัทเอง`}</span>}
      <LookList look={look} />
      <DialogActions>
        {did && <button type="button" className="quiet ij-undo" onClick={onUndo}>ยกเลิกการนำเข้านี้</button>}
        {cash && <button type="button" className="btn" onClick={onCash}>ดู Cashflow</button>}
        {r.years.map((y) => <button key={y} type="button" className={r.years.length > 1 ? 'btn' : 'btn pri'} onClick={() => onTable(y)}>{`ดูตารางปี ${y}`}</button>)}
      </DialogActions>
    </>
  );
}

/**
 * นำเข้างานจากไฟล์ (the Sales Tracker's ⋯ menu): pick a file, see what comes of it, then save it. The old tracker's backup,
 * its table, or the form (lib/trackerFile.ts); each job's installments become its payment plan, so ค้างรับ and Cashflow
 * follow by themselves. What is shown before saving is worked out by the import's own rules (lib/importJobs.ts).
 */
export function ImportJobs({ year, onClose }: { year: string; onClose: () => void }) {
  const { engine: e, set } = useApp();
  const ver = useEngineVersion();
  const [file, setFile] = useState<TrackerFile | null>(null);
  const [yr, setYr] = useState(year);
  const [undated, setUndated] = useState<Undated>();
  const [fill, setFill] = useState(true);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ r: ImportResult; look: ImportView['look'] } | null>(null);
  const [undone, setUndone] = useState('');
  const input = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  // (worked out again when the engine's data changes: a teammate may have added the same job meanwhile)
  const plan = useMemo(() => file && !done ? previewOf(readTracker(file, yr, e.sales.cfg, todayISO(), undated), (d, x) => e.importView(d, x), fill) : null, [e, ver, file, done, yr, undated, fill]);
  const step = undone ? 'undone' : done ? 'done' : file ? 'see' : 'pick';
  // what had the keyboard is gone with its step: the dialog takes it
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    box.current?.closest<HTMLElement>('[role="dialog"]')?.focus();
  }, [step]);

  const pick = () => input.current?.click();
  const run = async (say: string, job: () => Promise<void>) => {
    setErr('');
    setBusy(say);
    try {
      await job();
    } catch (x) {
      setErr((x as Error)?.message || String(x));
    } finally {
      setBusy('');
    }
  };
  const open = (f: File) =>
    run('กำลังอ่านไฟล์…', async () => {
      const t = await openTrackerFile(f);
      setFile(t);
      setYr(t.yearHint || year);
      setUndated(undefined);
      setFill(true);
      setDone(null);
      setUndone('');
    });
  const go = () =>
    run('กำลังนำเข้า…', async () => {
      if (!file || !plan) return;
      const { look } = plan.view, r = await e.importTracker(file, yr, { fill, undated });
      setDone({ r, look });
    });
  const undo = () => {
    if (!done) return;
    const { deals, filled } = done.r;
    const what = [deals && `${fmtN(deals)} งานที่เพิ่งนำเข้าจะถูกลบออกจาก Sales Tracker ของทั้งทีม`, filled && `งวดที่เติมให้งานเดิม ${fmtN(filled)} งานจะถูกเอาออก`].filter(Boolean).join(' และ');
    if (!window.confirm(`ยกเลิกการนำเข้านี้? ${what} (นำเข้าไฟล์ใหม่ได้ภายหลัง)`)) return;
    const n = e.undoImport(done.r.batch);
    setUndone(['ยกเลิกการนำเข้าแล้ว', n && `ลบ ${fmtN(n)} งาน`, filled && 'เอางวดที่เติมออกแล้ว'].filter(Boolean).join(' | '));
  };
  const save = async (sheets: ReturnType<typeof formSheets>, name: string) => downloadBlob(await xlsxBlob(sheets), name);
  const form = () => void save(formSheets(), FORM_NAME);
  const columns = () => file && void save(sheetsWithPays(file), file.name.replace(/\.\w+$/, '') + ' (ช่องงวดเงิน).xlsx');
  // Cashflow counts the calendar year money comes in: this year's when the file has it, else the file's last
  const cashYear = done && (done.r.years.includes(beYear()) ? beYear() : done.r.years[done.r.years.length - 1]);
  // (a backup may be of a year from before this system: the last ten can be picked)
  const now = +beYear(), years = yearOptions(Object.values(e.sales.deals), yr, String(now), Array.from({ length: 9 }, (_, i) => String(now - i))).reverse();

  return (
    <Modal title="นำเข้างานจากไฟล์" onClose={onClose} width={620}>
      <div ref={box} className="ij">
        {undone ? (
          <>
            <Notice kind="ok" role="status">{undone}</Notice>
            <DialogActions>
              <button type="button" className="quiet" onClick={onClose}>ปิด</button>
              <button type="button" className="btn pri" onClick={pick}>เลือกไฟล์อื่น</button>
            </DialogActions>
          </>
        ) : done ? (
          <ImportDone
            r={done.r} look={done.look} cash={e.can('view.cash')} onUndo={undo}
            onTable={(y) => { set({ slYear: y, slView: 'table' }); onClose(); }} onCash={() => { set({ slYear: cashYear!, slView: 'cash' }); onClose(); }}
          />
        ) : file && plan ? (
          <>
            {err && <Notice kind="error" role="alert">{err}</Notice>}
            <ImportPreview
              file={file} year={yr} years={years} plan={plan} fill={fill} busy={busy} onYear={setYr} onWait={(w) => setUndated(w ? 'wait' : 'got')} onFill={setFill}
              onAgain={pick} onColumns={columns} onGo={() => void go()} onClose={onClose}
            />
          </>
        ) : (
          <ImportPick busy={busy} err={err} onPick={pick} onForm={form} />
        )}
        <input ref={input} type="file" accept=".json,.csv,.xlsx" hidden onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void open(f); }} />
      </div>
    </Modal>
  );
}
