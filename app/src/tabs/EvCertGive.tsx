import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { Icon } from '../components/icons';
import { Status } from '../components/ui';
import { QrCode } from '../components/QrCode';
import { fmtN, stampTh } from '../lib/format';
import { CONFIG } from '../lib/constants';
import { runPeople } from '../lib/evCheckin';
import { certDocs, type AttendRow } from '../lib/evCert';
import { certLink, givePlan, giveStale, type GivePlan } from '../lib/evCertGive';
import { givenOf, seenOf, type CertGive, type RunRec } from '../lib/evStore';
import type { Order, Run } from '../lib/event';
import { Sec, usePanel } from './EventEdit';

/**
 * ให้ผู้เรียนโหลดใบประกาศเอง (owner, Dec 10 2569: "เราจะให้คนที่มาอบรมเข้ามาดาวน์โหลดได้ยังไง", then ลิงก์โหลดเอง;
 * lib/evCertGive.ts), on หลังอบรม:
 *
 *   GiveBody   (the card's body, tabs/Event.tsx) once the run is over: open the link (GivePanel), then the link itself, its QR and a message to paste
 *              into an e-mail or LINE, how many have looked at theirs, and อัปเดต when what it hands out has changed
 *              since (a name corrected, someone now passing, new signers, another attached file).
 *   GivePanel  three steps: 1 which certificate the attendees get (the system's, or the attached file's page), 2 who
 *              can get theirs this way (a phone or e-mail to be found by), 3 open the link (the team script must know
 *              ci_cert: it is asked afresh, with how to update it).
 */
export const GIVE_GUIDE = `${CONFIG.teamGuideUrl}#อัปเดตสคริปต์-ใบประกาศให้ผู้เรียนโหลดเอง`;
const SRC_TH: Record<CertGive['src'], string> = { sys: 'ใบที่ระบบทำ', file: 'ไฟล์ที่แนบ' };

/** The plan for the current attendance (async: the contacts are hashed), again whenever it may have changed. */
function usePlan(r: Run, rec: RunRec, ok: AttendRow[], os: Order[], src: CertGive['src'] | null) {
  const [plan, setPlan] = useState<GivePlan | null>(null);
  const sign = rec.sign || [];
  const sig = JSON.stringify([src, ok.map((x) => [x.k, x.cert, x.hours]), sign, rec.cf?.id, rec.cf?.map, r.name, r.venue, r.start, r.end]);
  useEffect(() => {
    if (!src) return void setPlan(null);
    let on = true;
    const docs = certDocs(r, ok, sign);
    void givePlan(rec, ok, docs, runPeople(os, r.id), sign, src, rec.cf).then((p) => on && setPlan(p), () => on && setPlan(null));
    return () => void (on = false);
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  return plan;
}

export const GIVE_SUB = 'ส่งลิงก์เดียวให้ทุกคน ผู้เรียนใส่เบอร์หรืออีเมลที่ลงทะเบียน แล้วได้ใบประกาศของตัวเอง';
export function GiveBody({ r, rec, ok, os, over, onSign }: { r: Run; rec: RunRec; ok: AttendRow[]; os: Order[]; over: boolean; onSign: () => void }) {
  const { engine: e } = useApp();
  const cg = rec.cg;
  const live = !!cg?.on;
  const [panel, setPanel] = useState(false);
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState<'' | 'link' | 'msg'>('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [ready, setReady] = useState<boolean | null | 'ask'>('ask');
  const plan = usePlan(r, rec, ok, os, live ? cg!.src : null);
  const canEdit = e.can('ev.edit');
  useEffect(() => {
    let on = true;
    void certLink(typeof location === 'undefined' ? '' : location.href, rec).then((l) => on && setLink(l));
    return () => void (on = false);
  }, [rec.id, rec.ck]); // eslint-disable-line react-hooks/exhaustive-deps
  // an open link whose script can't answer it: say so where the link is
  useEffect(() => {
    if (!live || !e.teamCfg) return;
    let on = true;
    void e.certScriptReady().then((x) => on && setReady(x));
    return () => void (on = false);
  }, [live, e]);
  const had = givenOf(e.ev, r.id);
  const seen = seenOf(e.ev, r.id);
  const n = Object.keys(had).length;
  const looked = Object.keys(had).filter((k) => seen[k]).length;
  const stale = !!plan && giveStale(plan, had, cg, rec.cf);
  const msg = `เรียน ผู้เข้าอบรมหลักสูตร ${cg?.doc.course || r.name}${cg?.doc.batch ? ' ' + cg.doc.batch : ''}\nใบประกาศนียบัตรพร้อมให้ดาวน์โหลดแล้ว เปิดลิงก์นี้ แล้วใส่เบอร์มือถือหรืออีเมลที่ใช้ลงทะเบียน\n${link}\nขอบคุณที่เข้าร่วมอบรมกับ GCC`;
  const copy = (what: 'link' | 'msg') => void navigator.clipboard?.writeText(what === 'link' ? link : msg).then(() => setCopied(what), () => setCopied(''));
  const update = async () => {
    if (!plan) return;
    setErr('');
    setBusy('กำลังอัปเดต…');
    try {
      await e.openCertGive(r.id, plan, (d, of) => setBusy(`กำลังส่งใบประกาศขึ้น Drive ${fmtN(d)}/${fmtN(of)}…`));
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy('');
    }
  };
  const close = () => window.confirm('ปิดลิงก์โหลดใบประกาศ? ผู้เรียนจะเปิดลิงก์ไม่ได้จนกว่าจะเปิดอีกครั้ง') && e.closeCertGive(r.id);
  return (
    <>
      {!live ? (
        <div className="evg-off">
          <ol className="evm-steps">
            <li>เลือกใบที่ผู้เรียนจะได้: ใบที่ระบบทำ หรือไฟล์ที่แนบ</li>
            <li>เปิดลิงก์ แล้วส่งลิงก์หรือ QR ทางอีเมลหรือ LINE</li>
            <li>ดูได้ที่นี่ว่าใครเปิดดูใบของตัวเองแล้ว</li>
          </ol>
          {cg && <p className="ev-t2">ปิดลิงก์แล้ว {stampTh(cg.at)} · เปิดอีกครั้งได้ ลิงก์เดิมกลับมาใช้ได้</p>}
          <div className="ev-acts">
            <button type="button" className="btn sm" onClick={() => setPanel(true)} disabled={!over || !ok.length || !canEdit || !e.teamCfg}>
              <Icon name="link" size={18} />{cg ? 'เปิดลิงก์อีกครั้ง' : 'เปิดลิงก์ให้ผู้เรียนโหลด'}
            </button>
          </div>
          {!over ? (
            <small className="ev-t2">เปิดได้หลังจบอบรม เมื่อรู้ว่าใครได้ใบประกาศ</small>
          ) : !canEdit ? (
            <small className="ev-t2">เปิดลิงก์ได้เมื่อมีสิทธิ์ แก้ไขคอร์สอบรม</small>
          ) : (
            !e.teamCfg && <small className="ev-t2">เชื่อมต่อทีมก่อน (แท็บอัปเดตข้อมูล) ผู้เรียนโหลดใบประกาศผ่านสคริปต์ของทีม</small>
          )}
        </div>
      ) : (
        <div className="evg-on">
          <p className="evg-st">
            <Status kind="done">เปิดอยู่</Status>
            <span>{SRC_TH[cg!.src]} · {fmtN(n)} ใบ · เปิดเมื่อ {stampTh(cg!.at)}</span>
          </p>
          {ready === false && (
            <p className="ev-need" role="alert">
              สคริปต์ทีมยังไม่รองรับการโหลดใบประกาศ ผู้เรียนจะเปิดลิงก์ไม่ได้จนกว่าจะอัปเดตสคริปต์ ·{' '}
              <a className="lnk" href={GIVE_GUIDE} target="_blank" rel="noopener noreferrer">ดูวิธีอัปเดต</a> ·{' '}
              <button type="button" className="lnk" onClick={() => (setReady('ask'), void e.certScriptReady().then(setReady))}>ตรวจอีกครั้ง</button>
            </p>
          )}
          {stale && (
            <p className="ev-note evg-stale" role="status">
              ข้อมูลบนใบประกาศเปลี่ยนหลังเปิดลิงก์ (ชื่อ ผู้ได้ใบประกาศ ผู้ลงนาม หรือไฟล์ที่แนบ) กดอัปเดตให้ผู้เรียนได้ใบล่าสุด
              {canEdit && <button type="button" className="btn sm" onClick={() => void update()} disabled={!!busy}>{busy || 'อัปเดตใบประกาศ'}</button>}
            </p>
          )}
          {err && <p className="ev-need" role="alert">{err}</p>}
          <div className="evg-link">
            {link ? <QrCode text={link} size={132} label={`QR โหลดใบประกาศ ${r.name}`} className="evg-qr" /> : <span className="evg-qr ev-qr-wait">กำลังสร้าง QR</span>}
            <div className="evg-lw">
              <span className="evg-seen"><b>{fmtN(looked)}</b> จาก {fmtN(n)} คน เปิดดูใบประกาศแล้ว</span>
              <input className="fld evg-url" value={link} readOnly aria-label="ลิงก์โหลดใบประกาศ" onFocus={(ev) => ev.currentTarget.select()} />
              <div className="ev-acts">
                <button type="button" className="btn sm" disabled={!link} onClick={() => copy('msg')}><Icon name={copied === 'msg' ? 'check' : 'copy'} size={18} />{copied === 'msg' ? 'คัดลอกแล้ว' : 'คัดลอกข้อความส่งผู้เรียน'}</button>
                <button type="button" className="btn sm" disabled={!link} onClick={() => copy('link')}><Icon name={copied === 'link' ? 'check' : 'copy'} size={18} />{copied === 'link' ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}</button>
                {link && <a className="btn sm" href={link} target="_blank" rel="noopener noreferrer"><Icon name="link" size={18} />เปิดหน้าผู้เรียน</a>}
                {canEdit && <button type="button" className="quiet ev-del" onClick={close}>ปิดลิงก์</button>}
              </div>
            </div>
          </div>
        </div>
      )}
      {panel && <GivePanel r={r} rec={rec} ok={ok} os={os} onSign={() => (setPanel(false), onSign())} onClose={() => setPanel(false)} />}
    </>
  );
}

function GivePanel({ r, rec, ok, os, onSign, onClose }: { r: Run; rec: RunRec; ok: AttendRow[]; os: Order[]; onSign: () => void; onClose: () => void }) {
  const { engine: e } = useApp();
  const ref = usePanel(onClose);
  const fileOk = !!rec.cf?.id && !e.certFileWhy().up;
  const [src, setSrc] = useState<CertGive['src']>(rec.cg?.src === 'file' && fileOk ? 'file' : rec.cg?.src === 'sys' ? 'sys' : fileOk ? 'file' : 'sys');
  const plan = usePlan(r, rec, ok, os, src);
  const [ready, setReady] = useState<boolean | null | 'ask'>('ask');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const ask = () => (setReady('ask'), void e.certScriptReady().then(setReady));
  useEffect(ask, []); // eslint-disable-line react-hooks/exhaustive-deps
  const signers = rec.sign || [];
  const needSign = src === 'sys' && !signers.length;
  const can = !!plan && plan.list.length > 0 && ready === true && !needSign && !busy;
  const open = async () => {
    if (!plan) return;
    setErr('');
    setBusy('กำลังเปิดลิงก์…');
    try {
      await e.openCertGive(r.id, plan, (d, of) => setBusy(`กำลังส่งใบประกาศขึ้น Drive ${fmtN(d)}/${fmtN(of)}…`));
      onClose();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
      setBusy('');
    }
  };
  const left = plan ? [...plan.noContact.map((n) => [n, 'ไม่มีเบอร์และอีเมล']), ...plan.noPage.map((n) => [n, 'ไม่มีหน้าในไฟล์ที่แนบ'])] : [];
  return (
    <>
      <div className="dlg-back" onClick={onClose} />
      <aside ref={ref} className="cn-panel ev-pn evg-pn" role="dialog" aria-modal="true" aria-labelledby="evg-t" tabIndex={-1}>
        <div className="cn-ph">
          <h2 id="evg-t">เปิดลิงก์ให้ผู้เรียนโหลดใบประกาศ</h2>
          <button type="button" className="quiet" onClick={onClose}>ปิด</button>
        </div>
        <Sec n={1} id="evg-s1" title="ใบที่ผู้เรียนจะได้">
          <div className="evg-ch" role="radiogroup" aria-label="ใบที่ผู้เรียนจะได้">
            <label className={'evg-opt' + (src === 'sys' ? ' on' : '')}>
              <input type="radio" name="evg-src" checked={src === 'sys'} onChange={() => setSrc('sys')} />
              <span>
                <b>ก. ใบที่ระบบทำ</b>
                <small>แบบเดียวกับพิมพ์จากระบบ ผู้เรียนบันทึกเป็น PDF เองจากมือถือหรือคอมพิวเตอร์</small>
                <small>ผู้ลงนาม: {signers.length ? signers.map((s) => s.name).join(', ') : 'ยังไม่ได้ตั้ง'}</small>
              </span>
            </label>
            <label className={'evg-opt' + (src === 'file' ? ' on' : '') + (fileOk ? '' : ' off')}>
              <input type="radio" name="evg-src" checked={src === 'file'} onChange={() => setSrc('file')} disabled={!fileOk} />
              <span>
                <b>ข. ไฟล์ที่แนบ</b>
                <small>{rec.cf ? `${rec.cf.name} · ผู้เรียนดาวน์โหลดหน้าของตัวเองเป็น PDF` : 'ยังไม่ได้แนบไฟล์ (การ์ดทำใบประกาศ ทาง ข.)'}</small>
                {rec.cf && <small>ระบบแยกไฟล์เป็นรายคนแล้วส่งขึ้น Drive ของทีมทีละใบ ใช้เวลาสักครู่</small>}
                {rec.cf && !rec.cf.id && <small>ไฟล์นี้ยังอยู่ในเครื่องของคนที่แนบ ยังไม่ได้อยู่ใน Drive ของทีม</small>}
              </span>
            </label>
          </div>
          {needSign && (
            <p className="ev-need" role="alert">
              ยังไม่ได้ตั้งผู้ลงนาม ใบประกาศจะไม่มีชื่อผู้ลงนาม ·{' '}
              <button type="button" className="lnk" onClick={onSign}>ตั้งผู้ลงนาม</button>
            </p>
          )}
        </Sec>
        <Sec n={2} id="evg-s2" title="ตรวจรายชื่อ" hint="ผู้เรียนค้นหาด้วยเบอร์หรืออีเมลที่ลงทะเบียน หรืออีเมลที่ยืนยันตอนเช็กอิน">
          {!plan ? (
            <p className="ev-t2" role="status">กำลังตรวจรายชื่อ…</p>
          ) : (
            <>
              <p className="evg-n"><b>{fmtN(plan.list.length)}</b> จาก {fmtN(ok.length)} คนที่ได้ใบประกาศ โหลดเองได้</p>
              {left.length > 0 && (
                <div className="evg-left">
                  <span className="ev-t2">โหลดเองไม่ได้ ทีมส่งให้เอง ({fmtN(left.length)} คน)</span>
                  <ul>
                    {left.map(([n, why]) => <li key={n}>{n} <small className="ev-t2">· {why}</small></li>)}
                  </ul>
                </div>
              )}
            </>
          )}
        </Sec>
        <Sec n={3} id="evg-s3" title="เปิดลิงก์">
          {ready === 'ask' ? (
            <p className="ev-t2" role="status">กำลังตรวจสคริปต์ของทีม…</p>
          ) : ready === true ? (
            <p className="ev-sf-hint">เปิดแล้วจะได้ลิงก์และ QR สำหรับส่งผู้เรียน ปิดลิงก์ได้ทุกเมื่อ</p>
          ) : (
            <p className="ev-need" role="alert">
              {ready === false ? 'สคริปต์ทีมยังไม่รองรับการโหลดใบประกาศ ต้องอัปเดตสคริปต์ก่อน' : 'ติดต่อสคริปต์ของทีมไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง'} ·{' '}
              {ready === false && <><a className="lnk" href={GIVE_GUIDE} target="_blank" rel="noopener noreferrer">ดูวิธีอัปเดต</a> · </>}
              <button type="button" className="lnk" onClick={ask}>ตรวจอีกครั้ง</button>
            </p>
          )}
        </Sec>
        {err && <p className="ev-need" role="alert">{err}</p>}
        <div className="cn-foot">
          {busy && <span className="ev-t2" role="status">{busy}</span>}
          <span className="ev-grow" />
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn pri" disabled={!can} onClick={() => void open()}>{busy ? 'กำลังเปิด…' : 'เปิดลิงก์'}</button>
        </div>
      </aside>
    </>
  );
}
