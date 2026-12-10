import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/icons';
import { downloadBlob } from '../lib/format';
import type { CertDoc } from '../lib/evCert';
import type { CcCert, CcErr, CcFound, CcRes, CcRun, CertDesk } from '../lib/evCertGive';
import { CertPage } from './EvCert';

/**
 * What an attendee sees from the link the team sends after the run (lib/evCertGive.ts), one step at a time (owner, Dec
 * 2569: "เป็นขั้นตอน ไม่รวบรัด เข้าใจง่าย ไม่รก"):
 *
 *   1 ค้นหาชื่อ      the phone number or e-mail they registered with
 *   2 รับใบประกาศ    their certificate as it prints: บันทึกเป็น PDF (made on this page, then the browser's own save as
 *                    PDF), or ดาวน์โหลด PDF (the team's own file, made outside). A coordinator who registered a company's
 *                    people with one e-mail gets each of theirs.
 *
 * Opened from #cert=… with no sign-in and none of the app around it (main.tsx), phone first, as the check-in page.
 */
const ERR_TH: Record<CcErr, string> = {
  bad_pass: 'ลิงก์นี้ใช้ไม่ได้',
  closed: 'ยังไม่เปิดให้ดาวน์โหลดใบประกาศ',
  not_found: 'ไม่พบใบประกาศ',
  not_ready: 'ไฟล์ใบประกาศนี้ยังไม่พร้อม กรุณาติดต่อทีม GCC',
  busy: 'มีผู้ใช้พร้อมกันจำนวนมาก รอสักครู่แล้วกดอีกครั้ง',
  offline: 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง',
};

type View = { k: 'ask'; miss?: string } | { k: 'got'; c: string; f: CcFound };

export function SelfCert({ desk }: { desk: CertDesk }) {
  const [run, setRun] = useState<CcRes<CcRun> | null>(null);
  const [view, setView] = useState<View>({ k: 'ask' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const top = useRef<HTMLElement>(null);
  const open = () => {
    setRun(null);
    void desk.open().then(setRun, () => setRun({ ok: false, error: 'offline' }));
  };
  useEffect(open, [desk]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    top.current?.scrollIntoView?.({ block: 'start' });
  }, [view.k]);

  if (!run)
    return (
      <Shell>
        <div className="evs-card" role="status"><p className="evs-p">กำลังเปิดหน้าใบประกาศ…</p></div>
      </Shell>
    );
  if (!run.ok) {
    const R = run.run;
    return (
      <Shell r={R}>
        <div className="evs-card">
          <span className="evs-ic bad" aria-hidden="true"><Icon name="alert" size={28} /></span>
          <h1 className="evs-h">{run.error === 'offline' || run.error === 'busy' ? 'เปิดหน้าใบประกาศไม่ได้' : ERR_TH[run.error]}</h1>
          <p className="evs-p">
            {run.error === 'closed'
              ? 'ทีม GCC จะแจ้งทางอีเมลหรือข้อความเมื่อใบประกาศพร้อมให้ดาวน์โหลด ถ้ารอนานแล้ว ติดต่อทีมได้เลย'
              : run.error === 'offline' || run.error === 'busy'
                ? ERR_TH[run.error]
                : 'กรุณาเปิดลิงก์ล่าสุดจากอีเมลหรือข้อความของทีม GCC'}
          </p>
          {(run.error === 'offline' || run.error === 'busy') && <button type="button" className="btn pri evs-go" onClick={open}>ลองอีกครั้ง</button>}
        </div>
      </Shell>
    );
  }

  const R = run.v;
  const find = async (c: string) => {
    setBusy(true);
    setErr('');
    try {
      const res = await desk.find(c);
      if (res.ok) setView({ k: 'got', c, f: res.v });
      else if (res.error === 'not_found') setView({ k: 'ask', miss: c });
      else setErr(ERR_TH[res.error]);
    } catch {
      setErr(ERR_TH.offline);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell r={R} topRef={top}>
      <ol className="evs-steps two" aria-label={`ขั้นที่ ${view.k === 'ask' ? 1 : 2} จาก 2`}>
        {['ค้นหาชื่อ', 'รับใบประกาศ'].map((n, i) => {
          const at = view.k === 'ask' ? 1 : 2;
          return (
            <li key={n} className={i + 1 < at ? 'done' : i + 1 === at ? 'now' : undefined} aria-current={i + 1 === at ? 'step' : undefined}>
              <span className="evs-sn" aria-hidden="true">{i + 1 < at ? <Icon name="check" size={14} /> : i + 1}</span>
              <span>{n}</span>
            </li>
          );
        })}
      </ol>
      {err && <p className="evs-miss" role="alert">{err}</p>}
      {view.k === 'ask' ? (
        <Ask miss={view.miss} busy={busy} onFind={find} />
      ) : (
        <Got desk={desk} c={view.c} f={view.f} src={R.src} onBack={() => (setErr(''), setView({ k: 'ask' }))} />
      )}
    </Shell>
  );
}

export function Ask({ miss, busy, onFind }: { miss?: string; busy: boolean; onFind: (c: string) => void }) {
  const [typed, setTyped] = useState(miss || '');
  const [byMail, setByMail] = useState(!!miss?.includes('@'));
  const send = (ev: FormEvent) => {
    ev.preventDefault();
    if (typed.trim() && !busy) onFind(typed.trim());
  };
  return (
    <form className="evs-card" onSubmit={send}>
      <h1 className="evs-h">ดาวน์โหลดใบประกาศ</h1>
      <p className="evs-p">ใส่เบอร์มือถือหรืออีเมลที่ใช้ลงทะเบียนอบรม</p>
      <div className="evs-seg" role="group" aria-label="ค้นหาด้วย">
        <button type="button" aria-pressed={!byMail} onClick={() => (setByMail(false), setTyped(''))}>เบอร์มือถือ</button>
        <button type="button" aria-pressed={byMail} onClick={() => (setByMail(true), setTyped(''))}>อีเมล</button>
      </div>
      <label className="evs-f">
        <span>{byMail ? 'อีเมลที่ใช้ลงทะเบียน' : 'เบอร์มือถือที่ใช้ลงทะเบียน'}</span>
        <input
          key={byMail ? 'mail' : 'tel'}
          value={typed}
          onChange={(ev) => setTyped(ev.target.value)}
          type={byMail ? 'email' : 'tel'}
          inputMode={byMail ? 'email' : 'tel'}
          autoComplete={byMail ? 'email' : 'tel'}
          placeholder={byMail ? 'name@company.com' : 'เช่น 081-234-5678'}
          aria-invalid={miss ? true : undefined}
          autoFocus
        />
      </label>
      {miss && (
        <p className="evs-miss" role="alert">ไม่พบใบประกาศของ {miss} ในรุ่นนี้ ลองเบอร์หรืออีเมลอื่นที่ใช้ลงทะเบียน ถ้ายังไม่พบ กรุณาติดต่อทีม GCC</p>
      )}
      <button type="submit" className="btn pri evs-go" disabled={!typed.trim() || busy}>{busy ? 'กำลังค้นหา…' : 'ค้นหาใบประกาศ'}</button>
      <p className="evs-t2">ใบประกาศให้เฉพาะผู้ที่เข้าอบรมครบตามเกณฑ์ของหลักสูตร</p>
    </form>
  );
}

/** The certificates the contact found: one, or each of a coordinator's people. */
export function Got({ desk, c, f, src, onBack }: { desk: CertDesk; c: string; f: CcFound; src: CcRun['src']; onBack: () => void }) {
  // the certificate to print stays in the document (hidden on the screen): a phone's print sheet may read the page after
  // print() returns
  const [print, setPrint] = useState<{ d: CertDoc; n: number } | null>(null);
  useEffect(() => {
    if (!print) return;
    const t = setTimeout(() => window.print(), 50);
    return () => clearTimeout(t);
  }, [print]);
  const many = f.certs.length > 1;
  return (
    <>
      <div className="evs-card evs-done" role="status">
        <span className="evs-ic" aria-hidden="true"><Icon name="check" size={32} /></span>
        <h1 className="evs-h">{many ? `พบใบประกาศ ${f.certs.length} ใบ` : 'พบใบประกาศของคุณ'}</h1>
        <p className="evs-p">{many ? 'เบอร์หรืออีเมลนี้ใช้ลงทะเบียนให้หลายคน ดาวน์โหลดของแต่ละคนได้ด้านล่าง' : src === 'file' ? 'ดาวน์โหลดเป็นไฟล์ PDF เก็บไว้ หรือส่งต่อได้เลย' : 'บันทึกเป็นไฟล์ PDF เก็บไว้ หรือพิมพ์ได้เลย'}</p>
      </div>
      {f.certs.map((x) => (
        <One key={x.k} desk={desk} c={c} x={x} doc={docOf(x, f)} src={src} onPrint={(d) => setPrint((p) => ({ d, n: (p?.n || 0) + 1 }))} />
      ))}
      <button type="button" className="evs-link" onClick={onBack}>ค้นหาด้วยเบอร์หรืออีเมลอื่น</button>
      {print && createPortal(<div className="evsc-print"><CertPage d={print.d} /></div>, document.body)}
    </>
  );
}

const docOf = (x: CcCert, f: CcFound): CertDoc => ({ ...f.doc, k: x.k, name: x.name, en: x.en, hours: x.hours, no: x.no });

/** One certificate: what it looks like, and the button that keeps it. */
function One({ desk, c, x, doc, src, onPrint }: { desk: CertDesk; c: string; x: CcCert; doc: CertDoc; src: CcRun['src']; onPrint: (d: CertDoc) => void }) {
  const file = src === 'file' && x.file;
  const [got, setGot] = useState<{ blob: Blob; name: string; pic: string } | { err: string } | null>(null);
  const load = useMemo(
    () => async () => {
      setGot(null);
      const r = await desk.file(c, x.k).catch(() => ({ ok: false as const, error: 'offline' as const }));
      if (!r.ok) return setGot({ err: ERR_TH[r.error] });
      let pic = '';
      try {
        const pdf = await (await import('../lib/evCertPdf')).openCertPdf(r.v.blob);
        pic = await pdf.picture(1, 900);
        pdf.close();
      } catch {
        /* the download still works without a picture of it */
      }
      setGot({ blob: r.v.blob, name: r.v.name, pic });
    },
    [desk, c, x.k],
  );
  useEffect(() => {
    if (file) void load();
  }, [file, load]);
  return (
    <section className="evs-card evsc-one" aria-label={`ใบประกาศ ${x.name}`}>
      <div className="evsc-who">
        <b>{x.name}</b>
        <small>เลขที่ {x.no}{x.hours ? ` · ${x.hours}` : ''}</small>
      </div>
      <div className="evsc-pic">
        {!file ? (
          <CertPage d={doc} />
        ) : got && 'pic' in got && got.pic ? (
          <img src={got.pic} alt={`ใบประกาศ ${x.name}`} />
        ) : (
          <span className="evsc-wait" role="status">{got && 'err' in got ? got.err : got ? 'ดูตัวอย่างไม่ได้ แต่ดาวน์โหลดได้' : 'กำลังโหลดใบประกาศ…'}</span>
        )}
      </div>
      {!file ? (
        <>
          <button type="button" className="btn pri evs-go" onClick={() => onPrint(doc)}><Icon name="download" size={20} />บันทึกเป็น PDF</button>
          <p className="evs-t2">หน้าพิมพ์จะเปิดขึ้น เลือกเครื่องพิมพ์เป็น “บันทึกเป็น PDF” แล้วกดบันทึก</p>
        </>
      ) : got && 'err' in got ? (
        <button type="button" className="btn evs-go" onClick={() => void load()}>ลองอีกครั้ง</button>
      ) : (
        <button type="button" className="btn pri evs-go" disabled={!got} onClick={() => got && 'blob' in got && downloadBlob(got.blob, got.name)}><Icon name="download" size={20} />ดาวน์โหลด PDF</button>
      )}
    </section>
  );
}

function Shell({ r, topRef, children }: { r?: CcRun; topRef?: Ref<HTMLElement>; children: ReactNode }) {
  return (
    <main className="evs">
      <header className="evs-top" ref={topRef}>
        <span className="evs-k">GCC · ใบประกาศนียบัตร</span>
        {r && (
          <>
            <b className="evs-run">{r.course || r.name}</b>
            {r.when && <span className="evs-d">{r.when}</span>}
          </>
        )}
      </header>
      {children}
    </main>
  );
}
