import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useEngineVersion } from '../state';
import { dtTh, fmtN, gccCode } from '../lib/format';
import type { Company } from '../lib/types';
import { Notice, PageHead, Pager, SectionHead, labelCol } from '../components/ui';
import { SelField } from '../components/Select';
import { TeamSyncCard } from '../components/TeamSync';
import { RegistryXlsx } from '../components/RegistryXlsx';
import { TgoFileCard } from '../components/TgoFileCard';
import { TgoQueue, fromTop, thenNext } from '../components/TgoQueue';
import { UpdFold, UpdSection } from '../components/UpdSection';
import { Icon } from '../components/icons';
import { canAcceptReview, missingFields, type ReviewRec } from '../lib/sheetReview';
import { isLocalId } from '../lib/teamSync';

/** Rows on a page of the review list of the certificate sheet. */
const REVIEW_PAGE = 10;

/** A search key for a company: lower case, no spaces; the GCC code is matched without its dash too. */
const coKey = (s: string) => s.toLowerCase().replace(/\s+/g, '');

/** One row of the review list (R16): its reason, the certificate, the organisation, the GCC code as the sheet wrote it and
 *  the sheet's values. A reviewer picks an existing company (search by name or GCC code), then "รับ" (needs the company and
 *  the required fields) or "ไม่รับ". A viewer reads the row only. */
function SheetReviewItem({ rec, canEdit, companies, onDone }: { rec: ReviewRec; canEdit: boolean; companies: Company[]; onDone: (msg: string) => void }) {
  const { engine: e } = useApp();
  const [q, setQ] = useState('');
  const [co, setCo] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const picked = co != null ? companies.find((c) => c.id === co) : undefined;
  const k = coKey(q);
  const kd = k.replace(/-/g, '');
  const found = k ? companies.filter((c) => coKey(c.name).includes(k) || coKey(gccCode(c.id)).replace(/-/g, '').includes(kd)).slice(0, 8) : [];
  const missing = missingFields(rec.f);
  const ok = canAcceptReview(rec, co);
  const decide = (btn: HTMLElement, accept: boolean) => {
    if (accept && co == null) return;
    setBusy(true);
    void thenNext('sheet-review', btn, async () => {
      const msg = accept ? await e.acceptReview(rec.id, co as number) : e.rejectReview(rec.id);
      setBusy(false);
      onDone(msg);
    });
  };
  const vals = Object.entries(rec.vals);
  return (
    <div data-q={rec.id} className="sr-i" role="group" tabIndex={-1} aria-label={`${rec.org || 'ไม่ระบุชื่อองค์กร'} ${rec.cert}`}>
      <span className="co-name dense">{rec.org || 'ไม่ระบุชื่อองค์กร'}</span>
      <span className="t-meta">{`เหตุผล ${rec.reason} | เลขที่ใบรับรอง ${rec.cert || 'ไม่ระบุ'} | รหัส GCC ตามชีต ${rec.gcc || 'ไม่ได้กรอก'}`}</span>
      <span className="t-meta">{`จากไฟล์ ${rec.file} | ${dtTh(rec.at)}`}</span>
      <details className="upd-more">
        <summary className="lnk">{`ค่าในชีต (${fmtN(vals.length)} คอลัมน์)`}</summary>
        <div className="upd-more-b">
          {vals.map(([h, v]) => <span key={h}>{`${h}: ${v}`}</span>)}
        </div>
      </details>
      {canEdit && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {picked ? (
            <span style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', minWidth: 0 }}>
              <span className="t-meta">เลือกแล้ว</span>
              <span className="co-name dense">{`${gccCode(picked.id)} | ${picked.name}`}</span>
              <button type="button" className="quiet tgo-act" onClick={() => setCo(null)}>เปลี่ยนบริษัท</button>
            </span>
          ) : (
            <>
              <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="ค้นหาบริษัทจากชื่อหรือรหัส GCC" aria-label={`ค้นหาบริษัทสำหรับใบ ${rec.cert}`} className="fld" style={{ maxWidth: 420 }} />
              {found.map((c) => (
                <button type="button" key={c.id} className="quiet tgo-act" style={{ textAlign: 'left' }} onClick={() => setCo(c.id)} aria-label={`เลือก ${gccCode(c.id)} ${c.name}`}>
                  {`${gccCode(c.id)} | ${c.name}`}
                </button>
              ))}
              {k ? (!found.length && <span className="t-meta">ไม่พบบริษัทนี้ในระบบ</span>) : <span className="t-meta">ยังไม่ได้เลือกบริษัท</span>}
            </>
          )}
          {missing.length > 0 && <span className="t-meta">{missing.join(' | ')}</span>}
          <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" onClick={(ev) => decide(ev.currentTarget, true)} disabled={!ok || busy} className="btn pri sm" aria-label={`รับใบ ${rec.cert}`}>รับ</button>
            <button type="button" onClick={(ev) => decide(ev.currentTarget, false)} disabled={busy} className="quiet tgo-act" aria-label={`ไม่รับใบ ${rec.cert}`}>ไม่รับ</button>
          </span>
        </div>
      )}
    </div>
  );
}

/** The review list of the certificate sheet (R16, lib/sheetReview.ts): the rows a sheet save could not apply, kept for the
 *  whole team, next to the TGO queue. Decided rows leave the list; a viewer reads it and gets no buttons. It is on the page
 *  while rows wait (and until the page is left, after the last one is decided: what that did is said there). */
export function SheetReview({ canEdit }: { canEdit: boolean }) {
  const { engine: e } = useApp();
  useEngineVersion();
  const [msg, setMsg] = useState(''); // what the last decision did, read out by a screen reader
  const [page, setPage] = useState(0);
  const recs = e.reviewRecs();
  const waiting = recs.filter((r) => r.st === 'p');
  // a device-local company (ids from 900000) is not the team's, so a row cannot be attached to it (R16)
  const companies = useMemo(() => e.B.companies.filter((c) => !isLocalId(c.id)), [e.B]);
  const pages = Math.ceil(waiting.length / REVIEW_PAGE), at = Math.max(0, Math.min(page, pages - 1));
  if (at < page) setPage(at); // (a page that is gone is not gone back to when the list grows again)
  if (!waiting.length && !msg) return null;
  const accepted = recs.filter((r) => r.st === 'a').length, rejected = recs.filter((r) => r.st === 'r').length;
  const turn = (p: number) => {
    setPage(p);
    fromTop('sheet-review');
  };
  return (
    <UpdSection
      id="sheet-review"
      title="รอตรวจสอบจากไฟล์ชีต"
      status={
        <span className="upd-line">
          <span><span className="t-muted">รอตรวจ</span> {fmtN(waiting.length)} แถว</span>
          <span><span className="t-muted">รับแล้ว</span> {fmtN(accepted)} แถว</span>
          <span><span className="t-muted">ไม่รับ</span> {fmtN(rejected)} แถว</span>
        </span>
      }
      more="แถวจากไฟล์ใบรับรอง CFO ที่บันทึกเข้าระบบไม่ได้ จะมาอยู่ที่นี่แทนที่จะถูกทิ้ง ได้แก่ หาบริษัทในระบบไม่พบ รหัส GCC ไม่พบหรือไม่ตรงกับชื่อ มีบริษัทชื่อเดียวกันหลายแห่ง หรือรหัส GCC ไม่ตรงกับบริษัทของใบรับรองที่มีอยู่แล้ว ระบบไม่สร้างบริษัทใหม่ให้ เลือกบริษัทที่มีอยู่แล้ว แล้วกด “รับ” ระบบจะบันทึกแถวนั้นให้บริษัทที่เลือก เหมือนแถวปกติของไฟล์ (ใบใหม่ไปรอที่กล่อง “รอตรวจก่อนเข้าระบบ” ใบที่มีอยู่แล้วแก้เฉพาะช่องที่มีค่าในชีต) กด “ไม่รับ” แล้วแถวนั้นจะไม่ถูกเพิ่มซ้ำจากไฟล์ใดอีก"
    >
      <div role="status" aria-live="polite" className="t-meta upd-live">{msg}</div>
      {!canEdit && <span className="t-meta">บัญชีของคุณดูรายการนี้ได้อย่างเดียว การรับหรือไม่รับทำได้เฉพาะผู้ที่แก้ข้อมูลลูกค้าได้</span>}
      {!waiting.length && <span className="empty">ไม่มีแถวที่รอตรวจจากไฟล์ชีต</span>}
      {waiting.slice(at * REVIEW_PAGE, (at + 1) * REVIEW_PAGE).map((r) => (
        <SheetReviewItem key={r.id} rec={r} canEdit={canEdit} companies={companies} onDone={setMsg} />
      ))}
      {pages > 1 && <Pager page={at} pages={pages} onPrev={() => turn(at - 1)} onNext={() => turn(at + 1)} wrap />}
    </UpdSection>
  );
}

/**
 * เบอร์โทรและอีเมลของทะเบียน (owner, Dec 2569, option ก): the public data files are open to anyone with the link, so
 * an admin moves their phone numbers and email addresses into the team's records (lib/privateData.ts); once they are
 * there the files can go without them, and only accounts that sign in see them. Done once per site: then it is not shown.
 */
export function PrivSection() {
  const { engine: e } = useApp();
  useEngineVersion();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  if (!e.teamCfg || !e.can('set.users')) return null;
  const st = e.privState(), t = st.team;
  if (!st.pub && t && t.parts >= t.of) return null;
  const run = async () => {
    setBusy(true);
    setMsg(null);
    const r = await e.importPriv();
    setBusy(false);
    setMsg(r.ok ? { ok: true, t: `ย้ายแล้ว ${fmtN(r.ok.n)} รายการ (${fmtN(r.ok.parts)} ส่วน) ส่งเข้าข้อมูลทีมในการซิงก์รอบนี้` } : { ok: false, t: r.err || 'ย้ายไม่สำเร็จ' });
  };
  return (
    <UpdSection
      title="เบอร์โทรและอีเมลของทะเบียน"
      status={
        <span className="upd-line">
          <span><span className="t-muted">ข้อมูลทีมเก็บไว้</span> {t ? `บริษัท ${fmtN(t.co)} | ใบรับรอง ${fmtN(t.ce)} | โรงงาน ${fmtN(t.fa)} | ${dtTh(t.at)}${t.parts < t.of ? ` | ได้รับ ${t.parts}/${t.of} ส่วน` : ''}` : 'ยังไม่มี'}</span>
          <span><span className="t-muted">ยังอยู่ในไฟล์เว็บสาธารณะ</span> {st.pub ? `บริษัทและใบรับรอง ${fmtN(st.pub)} รายการ` : 'ไม่มีแล้ว'}</span>
        </span>
      }
      action={st.pub > 0 && <button className="btn pri" style={{ flex: 'none' }} disabled={busy} onClick={run}>{busy ? 'กำลังย้าย…' : t ? 'ย้ายอีกครั้ง' : 'ย้ายเข้าข้อมูลทีม'}</button>}
      more={
        <>
          <span>ไฟล์ทะเบียนบนเว็บเปิดให้ทุกคนที่มีลิงก์โหลดได้ เบอร์โทรและอีเมลของบริษัท ใบรับรอง และโรงงาน จึงย้ายมาเก็บในข้อมูลทีม เห็นได้เฉพาะคนที่เข้าสู่ระบบ</span>
          <span>กดย้ายครั้งเดียวในแต่ละเว็บ (UAT และเว็บจริงใช้ข้อมูลทีมคนละชุด) เมื่อย้ายครบแล้วจึงเอาออกจากไฟล์เว็บ หลังจากนั้นปุ่มนี้จะหายไป เพราะไฟล์เว็บไม่มีข้อมูลให้ย้ายแล้ว</span>
        </>
      }
    >
      {msg && <Notice kind={msg.ok ? 'ok' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.t}</Notice>}
    </UpdSection>
  );
}

/** Brings a part of the page into view, unfolds it, and gives it the keyboard; a field of it that took it as it came (the team
 *  code's) keeps it. */
function showPart(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  if (el instanceof HTMLDetailsElement) el.open = true;
  el.scrollIntoView({ block: 'start' });
  if (!el.contains(document.activeElement)) (el.querySelector<HTMLElement>(':scope>summary') ?? el).focus({ preventScroll: true });
}

/**
 * อัปเดตข้อมูล. Two ways in, both by file (owner, 28 Dec 2569: the page had three that looked alike, and the pull from TGO's web
 * went): the daily list, and a sheet to edit many certificates at once. Then what waits for a person; then, folded, what the
 * system does by itself. A part with nothing to do or to read is not shown.
 */
export function Update() {
  const { engine: e, ui, set } = useApp();
  useEngineVersion();
  // a file picked at the card it is not for goes to the other one: its sheets say which it is
  const [daily, setDaily] = useState<{ f: File } | null>(null);
  const [sheet, setSheet] = useState<{ f: File } | null>(null);
  const backup = useRef<HTMLInputElement>(null);
  // a link about one part of the page lands on it (state.tsx updAt), after the page's own move to the top (go); joining or
  // leaving a team moves the team's part between the top and the foot of the page, and the person goes with it
  const at = ui.updAt, joined = !!e.teamCfg;
  const was = useRef(joined);
  useEffect(() => {
    const to = at || (was.current !== joined ? 'team-sync' : '');
    was.current = joined;
    if (!to) return;
    requestAnimationFrame(() => {
      showPart(to);
      if (at) set({ updAt: '' });
    });
  }, [at, joined, set]);
  const C = e.crm;
  // a team that signs in has no use for the team block: who you are is your account, the team list
  // is the users page's (names without an account), and so are an admin's backup files
  const accounts = e.role() != null;
  // deciding the queue is an edit of the registry: a viewer reads it only
  const canEdit = e.can('edit.cust');
  const mon = e.monCfg();
  const me = e.me();
  const ownN: Record<string, number> = {};
  Object.values(C.owners).forEach((v) => (ownN[v] = (ownN[v] || 0) + 1));
  const addTeam = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const f = ev.currentTarget;
    e.addTeam(String(new FormData(f).get('name') || '').trim());
    f.reset();
  };
  const stats: [string, number][] = [
    ['มีผู้รับผิดชอบ', Object.keys(C.owners).length],
    ['มีสถานะการขาย', Object.values(C.stages).filter((v) => v && v !== 'none').length],
    ['นัด', C.tasks.length],
    ['บันทึกการติดต่อ', Object.values(C.log).reduce((n, a) => n + a.length, 0)],
    ['ติดตาม', C.watch.length],
  ];

  return (
    <>
      <PageHead title="อัปเดตข้อมูล" sub={`ในระบบมี ${fmtN(e.B.companies.length)} บริษัท และใบรับรอง CFO ${fmtN(e.B.certs.length)} ใบ`} />
      {!joined && <TeamSyncCard />}
      <TgoFileCard given={daily} onSheetFile={(f) => setSheet({ f })} />
      <RegistryXlsx given={sheet} onTgoFile={(f) => setDaily({ f })} />
      <PrivSection />

      <TgoQueue canEdit={canEdit} />
      <SheetReview canEdit={canEdit} />

      {!accounts && (
        <UpdSection
          id="team-names"
          title="ทีมขายและข้อมูลที่บันทึก"
          status={
            <span className="upd-line">
              {stats.map(([k, v]) => (
                <span key={k}><span className="t-muted">{k}</span> {fmtN(v)}</span>
              ))}
            </span>
          }
          more={e.teamCfg
            ? 'ติดตาม สถานะการขาย ผู้รับผิดชอบ นัด บันทึกการติดต่อ ข้อมูลติดต่อที่แก้ และผลตรวจข้อมูลซ้ำ แชร์กับทีมผ่าน Google Sheet แล้ว ส่วน "ฉันคือ" ตั้งแยกในแต่ละเครื่อง ไฟล์สำรองยังส่งออก/นำเข้าได้ (นำเข้าจะเพิ่มเฉพาะรายการที่ทีมยังไม่มี)'
            : 'ติดตาม สถานะการขาย ผู้รับผิดชอบ นัด บันทึกการติดต่อ ข้อมูลติดต่อที่แก้ และผลตรวจข้อมูลซ้ำ เก็บในเบราว์เซอร์เครื่องนี้ ส่งออกเป็นไฟล์สำรองเพื่อเก็บไว้หรือส่งให้เพื่อนร่วมทีมนำเข้า (รวมกับข้อมูลเดิม ไม่ลบของใคร) หรือเชื่อม Google Sheet ด้านบนเพื่อให้ทุกเครื่องเห็นเหมือนกัน'}
        >
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <SelField style={{ ...labelCol, minWidth: 200 }} text="ฉันคือ" value={me} onChange={(v) => e.setMe(v)} options={[{ v: '', label: 'ยังไม่เลือก' }, ...C.team.map((v) => ({ v, label: v }))]} />
            <form onSubmit={addTeam} style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
              <label style={labelCol}>เพิ่มชื่อในทีม<input name="name" placeholder="เช่น คุณเอ" className="fld" /></label>
              <button type="submit" className="btn">เพิ่ม</button>
            </form>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {C.team.map((name) => (
              <span key={name} className="chip upd-chip">
                {name} | {fmtN(ownN[name] || 0)} บริษัท
                <button onClick={() => e.delTeam(name)} aria-label={`ลบ ${name}`} title={`ลบ ${name}`} className="upd-x"><Icon name="close" size={12} /></button>
              </span>
            ))}
            {!C.team.length && <span className="empty">ยังไม่มีรายชื่อทีม เพิ่มชื่อเพื่อกำหนดผู้รับผิดชอบบริษัท</span>}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button onClick={() => e.exportCrm()} className="btn">ส่งออกไฟล์สำรอง (.json)</button>
            <button type="button" className="btn" onClick={() => backup.current?.click()}>นำเข้าไฟล์สำรอง</button>
            <input ref={backup} type="file" accept=".json" aria-label="เลือกไฟล์สำรองที่จะนำเข้า" onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) e.importCrm(f); }} style={{ display: 'none' }} />
            {e.tmMsg && <span className="t-ok" style={{ fontSize: 14 }}>{e.tmMsg}</span>}
          </div>
        </UpdSection>
      )}

      <section className="upd-auto" aria-labelledby="upd-auto">
        <SectionHead id="upd-auto" title="ระบบทำให้เอง" sub="ปกติไม่ต้องกดอะไร ถ้ามีเรื่องที่ต้องทำ แถวนั้นจะเปิดไว้ให้" />
        <div className="card">
          {joined && <TeamSyncCard />}
          <UpdFold title="ตรวจสถานะหมดอายุอัตโนมัติ" status={mon.last ? `ตรวจล่าสุด ${dtTh(mon.last)} | เหตุการณ์ทั้งหมด ${fmtN((mon.events || []).length)}` : 'ยังไม่เคยตรวจ'}>
            <span className="t-sec">ตรวจทุกบริษัทเทียบกับวันนี้ทุกครั้งที่เปิดเว็บ หลังอัปเดตข้อมูล ทุก 10 นาทีที่เปิดค้าง และเมื่อขึ้นวันใหม่ แล้วบันทึกว่าใครใกล้หมดอายุ หมดอายุ หรือต่ออายุแล้ว (CFO) และใครหมดอายุหรือถูกลดระดับ (GI) ดูรายการได้ที่หน้า บริษัทที่ติดตาม</span>
            <label className="hv upd-check">
              <input type="checkbox" checked={!!mon.notify} onChange={(ev) => e.setNotify(ev.target.checked)} />
              แจ้งเตือนผ่านเบราว์เซอร์เมื่อมีเหตุการณ์ใหม่
            </label>
          </UpdFold>
        </div>
      </section>
    </>
  );
}
