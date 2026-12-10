import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state';
import { Icon } from '../components/icons';
import { Status } from '../components/ui';
import { commitFocus, isTopDialog, useDialog } from '../components/useDialog';
import { downloadBlob, fmtN, stampTh } from '../lib/format';
import { matchCertPages, pageMap, type CertMatch, type PageRow } from '../lib/evCertFile';
import { openCertPdf, onePagePdf } from '../lib/evCertPdf';
import { DOC_MAX_BYTES } from '../lib/teamFiles';
import { CERT_FILE_PAGES, type RunRec } from '../lib/evStore';
import type { AttendRow } from '../lib/evCert';
import { Sec, usePanel } from './EventEdit';

/**
 * ใบประกาศ made outside the system and attached (owner, Dec 10 2569: "ใบประกาศขอให้มีการทำด้านนอกแล้วแนบเข้าไปได้", then
 * "แนบไฟล์ PDF"; lib/evCertFile.ts):
 *
 *   CertAttach  แนบไฟล์ใบประกาศ, three steps: 1 the PDF (a page a person, in the downloaded list's order), 2 each person
 *               of the list beside the page found to be theirs, with a picture of it (what could not be checked from
 *               the words is checked by eye, and said so), 3 attach (kept in the team's Drive).
 *   CertView    one person's certificate from the file: its page, to download as a PDF of its own.
 */

const mb = (n: number) => (n / 1048576).toFixed(n < 1048576 ? 2 : 1) + ' MB';
const SEEN: Record<PageRow['seen'], (p: number | null) => [Parameters<typeof Status>[0]['kind'], string]> = {
  yes: (p) => ['done', `พบชื่อในหน้า ${p}`],
  no: (p) => ['urgent', `หน้า ${p} ไม่พบชื่อนี้`],
  look: (p) => ['todo', `หน้า ${p} ตรวจจากภาพ`],
  none: () => ['urgent', 'ไม่มีในไฟล์'],
};

export function CertAttach({ rec, rows, onList, onClose }: { rec: RunRec; rows: AttendRow[]; onList: () => void; onClose: () => void }) {
  const { engine: e } = useApp();
  const ref = usePanel(onClose);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<(Blob & { name: string }) | null>(null);
  const [m, setM] = useState<CertMatch | null>(null);
  const [pages, setPages] = useState(0);
  const [pics, setPics] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [looked, setLooked] = useState(false);
  const [big, setBig] = useState<number | null>(null);
  const run = useRef(0);
  useEffect(() => () => void run.current++, []);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    const my = ++run.current;
    setFile(null), setM(null), setPics({}), setErr(''), setLooked(false), setBig(null);
    if (f.size > DOC_MAX_BYTES) return setErr('ไฟล์ใหญ่เกิน 10 MB ลองบันทึก PDF แบบขนาดเล็กลง (ใน Canva เลือก PDF มาตรฐาน)');
    const head = new TextDecoder().decode(new Uint8Array(await f.slice(0, 1024).arrayBuffer()));
    if (!head.includes('%PDF')) return setErr('ไฟล์นี้ไม่ใช่ PDF บันทึกใบประกาศเป็น PDF ไฟล์เดียวก่อน');
    setBusy('กำลังเปิดไฟล์…');
    let pdf;
    try {
      pdf = await openCertPdf(f);
    } catch (x) {
      if (my === run.current) setBusy(''), setErr((x as Error).message);
      return;
    }
    try {
      if (pdf.pages > CERT_FILE_PAGES) throw new Error(`ไฟล์มี ${fmtN(pdf.pages)} หน้า มากเกินไป`);
      const words: string[] = [];
      for (let n = 1; n <= pdf.pages; n++) {
        if (my !== run.current) return;
        setBusy(`กำลังอ่านหน้า ${n} จาก ${pdf.pages}…`);
        words.push(await pdf.text(n).catch(() => ''));
      }
      const got = matchCertPages(rows, words);
      if (my !== run.current) return;
      setFile(f), setM(got), setPages(pdf.pages), setBusy('');
      // the pictures of the pages that are someone's, one by one as they are drawn
      for (const n of got.rows.map((x) => x.page).filter((x): x is number => !!x)) {
        const src = await pdf.picture(n, 720).catch(() => '');
        if (my !== run.current) return;
        if (src) setPics((cur) => ({ ...cur, [n]: src }));
      }
    } catch (x) {
      if (my === run.current) setBusy(''), setErr((x as Error).message);
    } finally {
      pdf.close();
    }
  };
  const attach = async () => {
    if (!file || !m) return;
    setBusy('กำลังแนบไฟล์…'), setErr('');
    try {
      await e.attachCertFile(rec.id, file, { pages, map: pageMap(m), how: m.how });
      commitFocus();
      onClose();
    } catch (x) {
      setBusy(''), setErr((x as Error).message);
    }
  };
  const found = m ? m.rows.filter((x) => x.seen === 'yes').length : 0;
  const can = !!m?.ok && (!m.check || looked) && !busy;
  return (
    <>
      <div className="dlg-back" onClick={onClose} />
      <aside ref={ref} className="cn-panel ev-pn evf-pn" role="dialog" aria-modal="true" aria-labelledby="evf-t" tabIndex={-1}>
        <div className="cn-ph">
          <h2 id="evf-t">แนบไฟล์ใบประกาศ</h2>
          <button type="button" className="quiet" onClick={onClose}>ปิด</button>
        </div>
        {rec.cf && <p className="ev-note">ไฟล์ใหม่จะใช้แทนไฟล์เดิม ({rec.cf.name})</p>}
        <Sec n={1} id="evf-s1" title="เลือกไฟล์ PDF" hint={<>ทำใน Canva (Bulk create) หรือ Word (Mail merge) จาก <button type="button" className="lnk" onClick={onList}>ไฟล์รายชื่อ</button> 1 คน 1 หน้า เรียงตามรายชื่อ แล้วบันทึกเป็น PDF ไฟล์เดียว</>}>
          <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(ev) => (void pick(ev.target.files?.[0]), (ev.target.value = ''))} />
          <div className="evf-pick">
            <button type="button" className="btn sm" onClick={() => input.current?.click()} disabled={busy === 'กำลังแนบไฟล์…'}>
              <Icon name="upload" size={16} />{file ? 'เลือกไฟล์อื่น' : 'เลือกไฟล์ PDF'}
            </button>
            {file && m && <small className="ev-t2">{file.name} · {fmtN(pages)} หน้า · {mb(file.size)}</small>}
          </div>
          {busy && busy !== 'กำลังแนบไฟล์…' && <p className="ev-t2" role="status">{busy}</p>}
        </Sec>
        <Sec n={2} id="evf-s2" title="ตรวจว่าแต่ละหน้าเป็นของใคร" hint={m ? (m.how === 'name' ? `จับคู่จากชื่อที่อ่านได้ในแต่ละหน้า พบ ${fmtN(found)} จาก ${fmtN(m.rows.length)} คน` : 'จับคู่ตามลำดับ หน้า 1 คือคนแรกในรายชื่อ') : 'เลือกไฟล์ก่อน ระบบจะอ่านชื่อในแต่ละหน้าให้'}>
          {m && (
            <>
              {m.say && <p className={m.ok ? 'ev-note' : 'ev-need'} role="status">{m.say}</p>}
              {m.ok && <p className="ev-sf-hint">กดภาพเพื่อดูหน้านั้นใหญ่ขึ้น</p>}
              {m.ok && (
                <ol className="evf-list">
                  {m.rows.map((x) => {
                    const [kind, words] = SEEN[x.seen](x.page);
                    return (
                      <li key={x.k}>
                        <span className="evf-no">{x.no}</span>
                        {x.page && pics[x.page] ? (
                          <button type="button" className="evf-pic" onClick={() => setBig(big === x.no ? null : x.no)} aria-expanded={big === x.no} aria-label={`ดูหน้า ${x.page} ใหญ่ขึ้น`}>
                            <img src={pics[x.page]} alt="" />
                          </button>
                        ) : (
                          <span className="evf-pic"><i aria-hidden="true" /></span>
                        )}
                        <span className="evf-who"><b>{x.name}</b><Status kind={kind}>{words}</Status></span>
                        {big === x.no && x.page && pics[x.page] && <img className="evf-pic-big" src={pics[x.page]} alt={`หน้า ${x.page} ของไฟล์`} />}
                      </li>
                    );
                  })}
                </ol>
              )}
            </>
          )}
        </Sec>
        <Sec n={3} id="evf-s3" title="แนบไฟล์">
          {m?.ok && m.check && (
            <label className="evf-ok">
              <input type="checkbox" checked={looked} onChange={(ev) => setLooked(ev.target.checked)} />
              <span>ดูภาพแล้ว ชื่อในแต่ละหน้าตรงกับรายชื่อ</span>
            </label>
          )}
          <p className="ev-sf-hint">ไฟล์เก็บใน Google Drive ของทีม เปิดดูและดาวน์โหลดใบของแต่ละคนได้ที่ตารางหลังอบรม</p>
        </Sec>
        {err && <p className="ev-need" role="alert">{err}</p>}
        <div className="cn-foot">
          <span className="ev-grow" />
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn pri" disabled={!can} onClick={attach}>{busy === 'กำลังแนบไฟล์…' ? busy : 'แนบไฟล์ใบประกาศ'}</button>
        </div>
      </aside>
    </>
  );
}

/** One person's certificate from the attached file: its page, and the page as a PDF of its own. */
export function CertView({ rec, row, onClose }: { rec: RunRec; row: { k: string; name: string }; onClose: () => void }) {
  const { engine: e } = useApp();
  const ref = useRef<HTMLElement>(null);
  useDialog(ref, { focus: 'dialog' });
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const kd = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !isTopDialog(ref.current)) return;
      ev.stopPropagation();
      commitFocus();
      close.current();
    };
    document.addEventListener('keydown', kd, true);
    return () => document.removeEventListener('keydown', kd, true);
  }, []);
  const cf = rec.cf!;
  const page = cf.map[row.k];
  const [pic, setPic] = useState('');
  const [err, setErr] = useState('');
  const [blob, setBlob] = useState<Blob | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const b = await e.certFileBlob(rec.id);
        if (!live) return;
        setBlob(b);
        const pdf = await openCertPdf(b);
        try {
          const src = await pdf.picture(page, 1200);
          if (live) setPic(src);
        } finally {
          pdf.close();
        }
      } catch (x) {
        if (live) setErr((x as Error).message);
      }
    })();
    return () => void (live = false);
  }, [e, rec.id, page]);
  const one = async () => {
    if (!blob) return;
    try {
      downloadBlob(await onePagePdf(blob, page), `ใบประกาศ_${row.name}.pdf`);
    } catch (x) {
      setErr((x as Error).message);
    }
  };
  return (
    <>
      <div className="ev-dr-back" onClick={onClose} />
      <aside ref={ref} className="ev-drawer evf-view" role="dialog" aria-modal="true" aria-label={`ใบประกาศ ${row.name}`} tabIndex={-1}>
        <div className="ev-dr-h">
          <div className="ev-grow">
            <b className="ev-dr-t">{row.name}</b>
            <small className="ev-t2">ใบประกาศจากไฟล์ที่แนบ · หน้า {page} จาก {cf.pages}</small>
          </div>
          <button type="button" className="dlg-x" onClick={onClose} aria-label="ปิด"><Icon name="close" size={18} /></button>
        </div>
        <div className="ev-dr-b">
          <div className="evf-big">{pic ? <img src={pic} alt={`ใบประกาศ ${row.name}`} /> : !err && <p className="ev-t2" role="status">กำลังเปิดไฟล์…</p>}</div>
          {err && <p className="ev-need" role="alert">{err}</p>}
          <div className="ev-acts">
            <button type="button" className="btn pri sm" disabled={!blob} onClick={one}><Icon name="download" size={16} />ดาวน์โหลดใบนี้ (PDF)</button>
            <button type="button" className="btn sm" disabled={!blob} onClick={() => blob && downloadBlob(blob, cf.name)}>ดาวน์โหลดทั้งไฟล์</button>
          </div>
          <p className="ev-sf-hint">แนบเมื่อ {stampTh(cf.at)}{cf.by ? ` โดย ${cf.by}` : ''} · {cf.how === 'name' ? 'จับคู่จากชื่อในหน้า' : 'จับคู่ตามลำดับรายชื่อ'}</p>
        </div>
      </aside>
    </>
  );
}
