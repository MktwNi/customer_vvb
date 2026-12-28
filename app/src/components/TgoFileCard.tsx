import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApp, useEngineVersion } from '../state';
import { dtTh, fmtN, isoTh } from '../lib/format';
import { inTurn } from '../lib/inTurn';
import { SHEET_FILE, workbookKind } from '../lib/registryXlsx';
import { nothingText, readTgoFile, type FilePlan, type FileRow, type TgoFile } from '../lib/tgoFile';
import { certName, type TgoFileRec } from '../lib/tgoSync';
import { Notice } from './ui';
import { UpdSection } from './UpdSection';

const FIELDS = [['phone', 'เบอร์โทร'], ['email', 'อีเมล'], ['web', 'เว็บไซต์'], ['line', 'LINE'], ['fb', 'Facebook']] as const;
/** Each part on one line of its own width: a wrapped line never parts a label from its number. */
const nb = (s: string) => s.replace(/ /g, '\u00a0');

/** A list of the preview, folded, in a box that scrolls. */
function Fold({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <details className="upd-more">
      <summary className="lnk">{title}</summary>
      {note && <p className="t-meta" style={{ margin: '8px 0 0' }}>{note}</p>}
      <div role="list" aria-label={title} tabIndex={0} className="upd-list">{children}</div>
    </details>
  );
}
const CertRows = ({ rows }: { rows: FileRow[] }) =>
  rows.map(({ rowNo, it }) => (
    <div role="listitem" key={rowNo + it.id}>
      <span>{it.org}</span>
      <span className="t-meta">{`${certName(it)} · ${it.ap ? 'อนุมัติ ' + isoTh(it.ap) : 'ไม่มีวันที่อนุมัติ'}`}</span>
    </div>
  ));

/** The numbers and addresses a file has on companies that have nothing to do with each other: in no company, for a person to look at. */
const LeftOut = ({ doubt }: { doubt: FilePlan['doubt'] }) => (
  <Fold title={`ดูเบอร์และอีเมลที่ไม่ใส่ ${fmtN(doubt.length)} รายการ`} note="เบอร์หรืออีเมลเดียวกันไปอยู่กับบริษัทที่ชื่อไม่เกี่ยวกัน น่าจะจับคู่ผิดบริษัท จึงไม่ใส่ให้บริษัทไหนเลย">
    {doubt.map((x) => (
      <div role="listitem" key={x.kind + x.v}>
        <span>{x.v}</span>
        <span className="t-meta">{x.names.join(' · ')}</span>
      </div>
    ))}
  </Fold>
);

/** What saving a daily TGO file will do, before it is saved: the counts, and every certificate, company and left-out number
 *  under them, folded. */
export function TgoFilePreview({ plan }: { plan: FilePlan }) {
  const { accept, wait, contacts, doubt } = plan;
  const part = (label: string, v: string) => <span key={label}><span className="t-muted">{label}</span> {nb(v)}</span>;
  const kinds = FIELDS.map(([f, label]) => [label, contacts.filter((x) => x.f.includes(f)).length] as const).filter(([, n]) => n);
  const news = accept.length + wait.length + contacts.length > 0;
  return (
    <>
      {news ? (
        <div className="upd-sum" role="status">
          <span>ใบรับรอง</span>
          <div className="upd-line">
            {part('เข้าทะเบียนเลย', `${fmtN(accept.length)} ใบ`)}
            {part('รอตรวจ', `${fmtN(wait.length)} ใบ`)}
            {part('มีในระบบแล้ว', `${fmtN(plan.known)} ใบ`)}
          </div>
          {contacts.length > 0 && (
            <>
              <span>ข้อมูลติดต่อ</span>
              <div className="upd-line">
                {part('เพิ่มให้', `${fmtN(contacts.length)} บริษัท`)}
                {kinds.map(([label, n]) => part(label, fmtN(n)))}
              </div>
            </>
          )}
        </div>
      ) : (
        <Notice kind="info" role="status">{nothingText(plan)}</Notice>
      )}
      {(news || doubt.length > 0) && (
        <div className="upd-folds">
          {accept.length > 0 && <Fold title="ดูใบที่เข้าทะเบียนเลย"><CertRows rows={accept.map((x) => x.row)} /></Fold>}
          {wait.length > 0 && <Fold title="ดูใบที่รอตรวจ"><CertRows rows={wait} /></Fold>}
          {contacts.length > 0 && (
            <Fold title="ดูข้อมูลติดต่อที่จะเพิ่ม">
              {contacts.map((x) => (
                <div role="listitem" key={x.co}>
                  <span>{x.name}</span>
                  {FIELDS.filter(([f]) => x.f.includes(f)).map(([f, label]) => <span key={f} className="t-meta">{`${label}: ${x.from[f] && `เดิม ${x.from[f]} เป็น `}${x.to[f]}`}</span>)}
                </div>
              ))}
            </Fold>
          )}
          {doubt.length > 0 && <LeftOut doubt={doubt} />}
        </div>
      )}
    </>
  );
}

/** The last file saved, in the card's grey line. */
function LastFile({ r }: { r: TgoFileRec | null }) {
  if (!r) return 'ยังไม่เคยบันทึกไฟล์';
  const did = [r.a && `เข้าทะเบียน ${fmtN(r.a)} ใบ`, r.p && `รอตรวจ ${fmtN(r.p)} ใบ`, r.c && `ข้อมูลติดต่อ ${fmtN(r.c)} บริษัท`].filter(Boolean).join(' · ');
  return (
    <>
      <span className="upd-line">
        <span><span className="t-muted">ไฟล์ล่าสุด ข้อมูลวันที่</span> {nb(isoTh(r.d))}</span>
        <span><span className="t-muted">บันทึกเมื่อ</span> {nb(dtTh(r.at))}{r.by && ` โดย ${r.by}`}</span>
      </span>
      <span>{did || 'ไม่มีอะไรใหม่'}</span>
    </>
  );
}

/**
 * The team lead's daily TGO file (lib/tgoFile.ts): what the last one saved did, and picking one here, which is read and shown
 * first and saved only by its button. A workbook says by its sheets which of the page's two cards it belongs to: `given` is a
 * daily file picked at the other card, `onSheetFile` takes a file picked here that is the other's.
 */
export function TgoFileCard({ given, onSheetFile }: { given?: { f: File } | null; onSheetFile?: (f: File) => void }) {
  const { engine: e } = useApp();
  const v = useEngineVersion();
  const [pick, setPick] = useState<{ name: string; file: TgoFile } | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // (planned again when the engine's data changes: a teammate may have added the same thing meanwhile)
  const plan = useMemo(() => (pick ? e.tgoFilePlan(pick.file.rows) : null), [e, pick, v]);
  const news = !!plan && plan.accept.length + plan.wait.length + plan.contacts.length > 0;
  const wait = pick ? e.tgoFileWait() : '';

  // reading and saving go one at a time, in the order asked for: a file picked meanwhile (here, or at the page's other Excel
  // block) waits its turn, and what is shown is the last one asked for
  const [turn] = useState(inTurn);
  function run(label: string, job: () => Promise<void>, failed = '') {
    setBusy(label);
    void turn(async () => {
      setMsg(null);
      setBusy(label);
      try {
        await job();
      } catch (x) {
        setMsg({ ok: false, t: failed + ((x as Error)?.message || String(x)) });
      }
      setBusy('');
    });
  }
  const open = (f: File) =>
    run('กำลังอ่านไฟล์…', async () => {
      setPick(null);
      const { kind, names } = await workbookKind(f);
      if ((kind === 'template' || kind === 'full') && onSheetFile) return onSheetFile(f);
      if (kind !== 'tgo') throw new Error(`ไฟล์นี้ไม่ใช่รายชื่อองค์กร CFO ของ อบก. (ไม่มีชีต ${SHEET_FILE} พบชีต ${names.join(', ')})`);
      const file = await readTgoFile(f);
      if (!file.rows.length) throw new Error(`ชีต ${SHEET_FILE} ในไฟล์นี้ไม่มีใบรับรอง`);
      setPick({ name: f.name, file });
    });
  const save = (file: TgoFile) =>
    run('กำลังบันทึก…', async () => {
      const r = await e.applyTgoFile(file);
      if (r.ok) setPick(null); // (not saved: the file stays, to try again)
      setMsg({ ok: r.ok, t: r.msg });
    }, 'บันทึกไม่สำเร็จ ');
  useEffect(() => {
    if (!given) return;
    document.getElementById('tgo-file')?.focus();
    open(given.f);
  }, [given]);

  return (
    <UpdSection
      id="tgo-file"
      title="รายชื่อ อบก. จากไฟล์ประจำวัน"
      when="ใช้ทุกครั้งที่มีไฟล์รายชื่อใหม่จากเว็บ อบก. ที่เก็บไว้ใน OneDrive ระบบเพิ่มใบรับรองใหม่ เบอร์โทร และอีเมลให้ทั้งทีม"
      status={<LastFile r={e.tgoFile} />}
      action={
        <>
          <button type="button" className="btn pri" style={{ flex: 'none' }} disabled={!!busy} onClick={() => input.current?.click()}>เลือกไฟล์ประจำวัน</button>
          <input ref={input} type="file" accept=".xlsx" hidden onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) open(f); }} />
        </>
      }
      more={
        <>
          <span>{`ใช้กับไฟล์รายชื่อองค์กร CFO (ไฟล์ .xlsx ที่มีชีต “${SHEET_FILE}”) เลือกไฟล์แล้วดูก่อนได้ ยังไม่มีอะไรเข้าระบบจนกว่าจะกดบันทึก เลือกไฟล์เดิมซ้ำก็ไม่เพิ่มซ้ำ`}</span>
          <span>ใบรับรองใหม่ของบริษัทที่มีในทะเบียนอยู่แล้วเข้าทะเบียนเลย ส่วนบริษัทที่ยังไม่มีในทะเบียน ชื่อที่ตรงกับหลายบริษัท และใบที่เลขที่หรือวันที่ไม่ครบ ไปรอที่กล่อง “รอตรวจก่อนเข้าระบบ”</span>
          <span>เบอร์โทร อีเมล เว็บไซต์ LINE และ Facebook ใส่ในช่องที่ว่างหรือต่อท้ายของเดิม ไม่ทับสิ่งที่ทีมพิมพ์ไว้ และค่าที่ทีมลบออกแล้วจะไม่กลับมา เห็นเฉพาะคนที่เข้าสู่ระบบ</span>
        </>
      }
    >
      {busy && <span className="t-link" style={{ fontSize: 14 }} role="status">{busy}</span>}
      {msg && <Notice kind={msg.ok ? 'ok' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.t}</Notice>}
      {pick && plan && (
        <div className="upd-pick">
          <span className="t-name">{`${pick.name} · ข้อมูลวันที่ ${isoTh(pick.file.pulled)} · ${fmtN(plan.read)} ใบ`}</span>
          <TgoFilePreview plan={plan} />
          {pick.file.skipped > 0 && <span className="t-meta">{`ข้าม ${fmtN(pick.file.skipped)} แถวที่ไม่มีชื่อองค์กร`}</span>}
          {news && wait && <span className="t-meta">{wait}</span>}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {news && <button type="button" onClick={() => save(pick.file)} disabled={!!wait || !!busy} className="btn pri sm">บันทึกเข้าระบบ</button>}
            <button type="button" onClick={() => setPick(null)} disabled={!!busy} className="quiet">{news ? 'ยกเลิก' : 'ปิด'}</button>
          </div>
        </div>
      )}
    </UpdSection>
  );
}
