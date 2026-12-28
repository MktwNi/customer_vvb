import { useEffect, useRef, useState } from 'react';
import { useApp, useEngineVersion } from '../state';
import { downloadBlob, fmtN, isoTh, todayISO } from '../lib/format';
import { cardJobs } from '../lib/inTurn';
import { Notice } from './ui';
import { UpdSection } from './UpdSection';
import { xlsxBlob } from '../lib/xlsx';
import { ACTION_TH, countLog, exportSheets, readCertSheetFull, templateSheets, workbookKind, wrongFileText, type CertLine, type CertLogEntry, type EmailAction } from '../lib/registryXlsx';

const EMAIL_TH: Record<EmailAction, string> = {
  none: '',
  filled: 'เพิ่มอีเมล',
  kept: 'มีอยู่แล้ว ไม่เพิ่ม',
  skipped: 'ไม่นำอีเมลไปใช้ เพราะแถวนี้ไม่ได้บันทึก',
};
/** A row's e-mail decision as the report writes it (R8, v3): filled shows the company's e-mail before and after, kept shows the
 *  address it keeps, and a skipped row shows the sheet's addresses it did not use. */
const emailLine = (r: CertLogEntry): string => {
  const a = r.email;
  if (a.action === 'none') return '';
  if (a.action === 'filled') return `${EMAIL_TH.filled}: เดิม ${a.from || 'ว่าง'} เป็น ${a.to}`;
  if (a.action === 'kept') return `${EMAIL_TH.kept}: ${a.from}`;
  return `${EMAIL_TH.skipped} | ในชีต ${a.to}`;
};

/** One row of the change report: its number and action, the company (GCC code and name), the certificate, what changed
 *  (old and new), the reason of a row that was not applied, and the e-mail decision. */
function ChangeRowLine({ r }: { r: CertLogEntry }) {
  const who = [r.gcc, r.company].filter(Boolean).join(' | ');
  const mail = emailLine(r);
  return (
    <div role="listitem" style={{ borderTop: '1px solid var(--divider)', padding: '8px 0', display: 'flex', flexDirection: 'column', gap: 2, overflowWrap: 'anywhere' }}>
      <span>{`แถว ${r.row} | ${ACTION_TH[r.action]}`}</span>
      <span className="t-meta">{[who, r.cert && `เลขที่ใบรับรอง ${r.cert}`].filter(Boolean).join(' | ')}</span>
      {r.changes.map((c) => (
        <span key={c.field} className="t-meta">{`${c.field}: เดิม ${c.from || 'ว่าง'} เป็น ${c.to || 'ว่าง'}`}</span>
      ))}
      {r.msg && <span className="t-meta">{r.msg}</span>}
      {mail && <span className="t-meta">{mail}</span>}
    </div>
  );
}

/**
 * The change report of a sheet save (R10, R14, R19), shown before the save (the preview) and after it (the saved result,
 * the list the import record keeps). The counts are the report's own log list counted (countLog); the list has every row,
 * not a part of them, in a box that scrolls. Unknown headers are named above the counts, never left out.
 */
export function ChangeReport({ log, warnings }: { log: CertLogEntry[]; warnings: string[] }) {
  const c = countLog(log);
  const count = (label: string, n: number) => (
    <span><span className="t-muted">{label}</span> {fmtN(n)}</span>
  );
  const reasons = Object.entries(c.reasons).map(([why, n]) => `${why} ${fmtN(n)} แถว`);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {warnings.length > 0 && (
        <Notice kind="warn">{`คอลัมน์ที่ไม่รู้จัก ${warnings.map((h) => `“${h}”`).join(', ')} | ระบบไม่อ่านคอลัมน์เหล่านี้`}</Notice>
      )}
      <div className="upd-line" role="status">
        {count('รอตรวจก่อนเข้าระบบ', c.queued)}
        {count('อัปเดตใบรับรอง', c.updated)}
        {count('ไม่เปลี่ยน', c.attached + c.unchanged)}
        {count('อยู่ในรายการรอตรวจก่อนเข้าระบบแล้ว', c['already queued'])}
        {count('ถูกปฏิเสธไว้แล้ว', c['declined before'])}
        {count('แก้จากไฟล์นี้ไม่ได้', c.refused)}
        {count('รอตรวจสอบจากไฟล์ชีต', c.review)}
        {count('อยู่ในรายการรอตรวจสอบจากไฟล์ชีตแล้ว', c['already in review'])}
        {count('แถวที่ข้าม', c.error + c.rejected)}
        <span><span className="t-muted">อีเมลบริษัท</span> {`เพิ่ม ${fmtN(c.emailFilled)} | มีอยู่แล้ว ${fmtN(c.emailKept)}`}</span>
        <span>ไม่สร้างบริษัทใหม่</span>
      </div>
      {reasons.length > 0 && <span className="t-meta">{`รอตรวจสอบจากไฟล์ชีต ${fmtN(c.review)} แถว | ${reasons.join(' | ')}`}</span>}
      {log.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="t-muted" style={{ fontSize: 14 }}>{`ทุกแถวของชีต ${fmtN(log.length)} แถว`}</span>
          <div role="list" aria-label="รายการทุกแถว" tabIndex={0} style={{ display: 'flex', flexDirection: 'column', maxHeight: 360, overflow: 'auto' }}>
            {log.map((r, i) => <ChangeRowLine key={`${r.row}-${i}`} r={r} />)}
          </div>
        </div>
      )}
    </div>
  );
}

/** The question before going back to the site's own files (window.confirm): what goes, from whose list, and what stays. `own`: this
 *  browser uses an imported set; `waiting`: how many certificates its sheet saves queued still wait. */
export function revertQuestion({ own, waiting, team }: { own: boolean; waiting: number; team: boolean }): string {
  return [
    'กลับไปใช้ไฟล์ข้อมูลต้นฉบับของเว็บ?',
    '',
    own && 'ข้อมูลในเครื่องนี้ รวมใบรับรองที่แก้ด้วยไฟล์ Excel จะกลับไปเป็นตามเว็บ',
    waiting > 0 && `ใบที่ยังรอตรวจ ${fmtN(waiting)} ใบ ที่เครื่องนี้นำเข้าจากไฟล์ Excel จะถูกลบออกจากรายการรอตรวจ${team ? 'ของทั้งทีม' : ''} ส่วนใบที่รับหรือไม่รับไปแล้วยังอยู่`,
  ].filter((x) => x !== false).join('\n');
}

/**
 * Editing or adding many certificates by sheet: the export of what the app holds, edited in Excel, or the blank template
 * (ใบรับรอง CFO), read by header name. The sheet is read and planned here; nothing is saved until the confirm button. The old
 * full workbook (a ทะเบียนบริษัท sheet) goes to the engine's own upload, with its own preview, as before. `given`: such a file
 * picked at the page's other card; `onTgoFile` takes a daily TGO file picked here.
 */
export function RegistryXlsx({ given, onTgoFile }: { given?: { f: File } | null; onTgoFile?: (f: File) => void }) {
  const { engine: e } = useApp();
  useEngineVersion();
  const [pick, setPick] = useState<{ name: string; sheet: string; lines: CertLine[]; unknown: string[] } | null>(null);
  const [err, setErr] = useState('');
  const [result, setResult] = useState<{ name: string; msg: string; log: CertLogEntry[]; warnings: string[] } | null>(null);
  const [busy, setBusy] = useState('');
  const fileIn = useRef<HTMLInputElement>(null);
  // reading a file, saving it and going back run one at a time, in the order they reach this card: none starts on what the one
  // before it has not finished, and what is shown is the last one's
  const [run] = useState(() => cardJobs({ busy: setBusy, start: () => setErr(''), failed: setErr }));
  const u = e.up;
  // (the engine names its own steps of reading an old full workbook)
  const doing = (u.status === 'busy' && u.msg) || busy;
  // a file whose data this browser uses in place of the site's own (a save that changed certificates, or an old full workbook)
  const own = e.base.source === 'upload';
  const waiting = e.revertWaiting().length;
  const plan = pick ? e.certPlan(pick.lines, pick.unknown) : null;
  const canSet = e.can('set.data');
  // a save writes queue rows for the team too, so it also needs the queue's right (edit.cust)
  const canSave = canSet && e.can('edit.cust');
  // what a save writes: the queue rows, the changed rows, the review records and the e-mails it fills
  const toSave = plan ? plan.news.length + plan.changed.length + plan.reviews.length + plan.emails.filter((x) => x.action === 'filled').length : 0;

  const open = (f: File) =>
    run('กำลังอ่านไฟล์…', async () => {
      // the card shows one file: what is left of the one before it (its preview, its result) goes first
      setPick(null);
      setResult(null);
      if (e.up.status) e.cancelUpload();
      const k = await workbookKind(f);
      if (k.kind === 'tgo' && onTgoFile) return onTgoFile(f);
      if (k.kind === 'none' || k.kind === 'tgo') throw new Error(wrongFileText(k.names));
      if (k.kind === 'full') return e.onFile(f);
      const read = await readCertSheetFull(f, k.sheet);
      setPick({ name: f.name, sheet: k.sheet, lines: read.lines, unknown: read.unknown });
    });
  useEffect(() => {
    if (!given) return;
    document.getElementById('cert-sheet')?.focus();
    void open(given.f);
  }, [given]);
  const save = (p: NonNullable<typeof pick>) =>
    run('กำลังบันทึก…', async () => {
      const saved = await e.applyCertRowsReport(p.lines, p.name, p.unknown);
      if (!saved.ok) return setErr(saved.msg); // (not saved: the file stays, to try again)
      setPick(null);
      // the result is the engine's own log list of this save, not a count made here
      setResult({ name: p.name, msg: saved.msg, log: saved.log, warnings: p.unknown });
    }, 'บันทึกไม่สำเร็จ ');
  const applyFull = () => run('กำลังบันทึก…', () => e.applyUpload(), 'บันทึกไม่สำเร็จ ');
  function back() {
    if (!window.confirm(revertQuestion({ own, waiting, team: !!e.teamCfg }))) return;
    void run('กำลังกลับไปใช้ข้อมูลของเว็บ…', async () => {
      setResult(null);
      if (e.up.status) e.cancelUpload();
      await e.revertUpload();
    }, 'กลับไปใช้ข้อมูลของเว็บไม่สำเร็จ ');
  }
  const download = async (name: string, sheets: ReturnType<typeof templateSheets>) => downloadBlob(await xlsxBlob(sheets), name);
  const exportNow = () => {
    const today = todayISO();
    void download(`ใบรับรอง_CFO_ส่งออก_${today}.xlsx`, exportSheets(e.certExportRows(), today));
  };

  return (
    <UpdSection
      id="cert-sheet"
      title="แก้หรือเพิ่มใบรับรอง CFO ด้วยไฟล์ Excel"
      when="ใช้เมื่อต้องแก้หรือเพิ่มหลายใบพร้อมกัน ส่งออกข้อมูลปัจจุบันไปแก้ใน Excel แล้วนำไฟล์นั้นกลับเข้ามา"
      more={
        <>
          <span>ถ้าจะเพิ่มใบใหม่อย่างเดียว ใช้แม่แบบเปล่าได้ แม่แบบมีชีต “คำอธิบาย” บอกว่าแต่ละช่องกรอกอย่างไร ระบบอ่านจากชื่อหัวคอลัมน์ในแถวแรก ลำดับคอลัมน์ไม่สำคัญ คอลัมน์ที่ไม่รู้จักจะขึ้นเตือนก่อนบันทึก</span>
          <span>ก่อนบันทึกจะเห็นทุกแถวของชีต พร้อมค่าเดิม ค่าใหม่ และเหตุผลของแถวที่ข้าม ช่องที่ว่างในชีตไม่ทำให้ค่าเดิมหาย บันทึกแถวเดิมซ้ำก็ไม่เพิ่มซ้ำ</span>
          <span>ใบใหม่ไปรอที่กล่อง “รอตรวจก่อนเข้าระบบ” ส่วนแถวที่หาบริษัทไม่พบหรือรหัส GCC ไม่ตรงจะมีกล่อง “รอตรวจสอบจากไฟล์ชีต” ขึ้นในหน้านี้ ระบบไม่สร้างบริษัทใหม่จากไฟล์นี้ และใบที่รับเข้าจากรายการของ อบก. แล้วแก้จากไฟล์นี้ไม่ได้</span>
          <span>{`ไฟล์ฐานข้อมูลลูกค้าแบบเดิม (มีชีต ทะเบียนบริษัท) ยังใช้ได้ที่ปุ่มเดียวกัน ข้อมูลตั้งต้นที่ใช้อยู่เป็นของวันที่ ${isoTh(e.base.asOf)}`}</span>
        </>
      }
    >
      <div className="upd-acts">
        <button type="button" onClick={exportNow} className="btn">ส่งออกข้อมูลปัจจุบัน</button>
        <button type="button" className="btn" disabled={!!doing} onClick={() => fileIn.current?.click()}>นำเข้าไฟล์ที่แก้แล้ว</button>
        <input ref={fileIn} type="file" accept=".xlsx" hidden onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void open(f); }} />
        <button type="button" onClick={() => void download('แม่แบบใบรับรอง_CFO.xlsx', templateSheets())} className="lnk">ดาวน์โหลดแม่แบบเปล่า</button>
      </div>
      <span className="upd-status">ใบใหม่ไปรอตรวจก่อน ทั้งทีมเห็น ส่วนการแก้ใบที่มีอยู่แล้วเก็บไว้ในเบราว์เซอร์เครื่องนี้ คนอื่นในทีมไม่เห็น</span>

      {doing && <span className="t-link" style={{ fontSize: 14 }} role="status">{doing}</span>}
      {err && <Notice kind="error" role="alert">{err}</Notice>}
      {u.status === 'error' && <Notice kind="error" role="alert">{u.msg}</Notice>}
      {u.status === 'done' && <Notice kind="ok" role="status">{u.msg}</Notice>}

      {u.status === 'preview' && (
        <div style={{ borderTop: '1px solid var(--divider)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <span className="t-name">{u.head}</span>
          <div className="upd-line">
            {(u.preview || []).map((b) => (
              <span key={b.k}><span className="t-muted">{b.k}</span> {b.v}</span>
            ))}
          </div>
          {!canSet && <span className="t-meta">บัญชีนี้นำเข้าข้อมูลไม่ได้ ดูตัวอย่างได้เท่านั้น</span>}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => void applyFull()} disabled={!canSet || !!doing} className="btn pri sm">ใช้ข้อมูลชุดนี้</button>
            <button type="button" onClick={() => e.cancelUpload()} disabled={!!doing} className="quiet">ยกเลิก</button>
          </div>
        </div>
      )}

      {pick && plan && (
        <div style={{ borderTop: '1px solid var(--divider)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <span className="t-name">{`${pick.name} | ชีต ${pick.sheet} | อ่านได้ ${fmtN(plan.read)} แถว`}</span>
          <ChangeReport log={plan.log} warnings={plan.warnings} />
          {!canSave && <span className="t-meta">บัญชีนี้นำเข้าข้อมูลไม่ได้ ดูตัวอย่างได้เท่านั้น</span>}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => void save(pick)} disabled={!canSave || !toSave || !!doing} className="btn pri sm">บันทึกเข้าระบบ</button>
            <button type="button" onClick={() => setPick(null)} disabled={!!doing} className="quiet">ยกเลิก</button>
          </div>
        </div>
      )}

      {result && (
        <div style={{ borderTop: '1px solid var(--divider)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Notice kind={result.msg.startsWith('บันทึกแล้ว') ? 'ok' : 'info'} role="status">{result.msg}</Notice>
          {result.log.length > 0 && (
            <>
              <span className="t-name">{`${result.name} | ผลการบันทึก`}</span>
              <ChangeReport log={result.log} warnings={result.warnings} />
            </>
          )}
          <button type="button" onClick={() => setResult(null)} className="quiet" style={{ alignSelf: 'flex-start' }}>ซ่อนผลการบันทึก</button>
        </div>
      )}

      {/* a save of new certificates only leaves the base as it was, but the ones still waiting are undone here too */}
      {(own || (waiting > 0 && e.canRevert())) && (
        <span className="note">
          {own && <span>{`เครื่องนี้ใช้ข้อมูลจากไฟล์ ${e.base.fileName || 'ที่นำเข้า'}`}</span>}
          {e.canRevert() && <button type="button" onClick={back} disabled={!!doing} className="lnk">กลับไปใช้ไฟล์ข้อมูลต้นฉบับของเว็บ</button>}
        </span>
      )}
    </UpdSection>
  );
}
