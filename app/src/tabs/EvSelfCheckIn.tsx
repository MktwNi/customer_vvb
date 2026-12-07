import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { Icon, type IconName } from '../components/icons';
import { dmTh, isoTh } from '../lib/format';
import { MAT_KIND_TH, sampleOrders, type MatKind } from '../lib/event';
import {
  CLOSE_AT, OPEN_AT, PREFIXES, PRE_MAX, formMiss, partAt, partTh, phoneTh, sampleDesk, withPre, hhmm,
  type CiDone, type CiErr, type CiForm, type CiRes, type CiRun, type CiWho, type Desk, type Pass,
} from '../lib/evCheckin';

/**
 * What an attendee sees after scanning the day's QR at the door with their own phone (lib/evCheckin.ts), one step at a
 * time (owner, Dec 2569: "เป็นขั้นตอน ไม่รวบรัด เข้าใจง่าย ไม่รก"):
 *
 *   1 ค้นหาชื่อ    the phone number or e-mail they registered with (or: not registered, register at the door)
 *   2 ตรวจข้อมูล   what the team's day-of form asked: คำนำหน้า, the name and e-mail for the certificate, the company,
 *                  the session (from the time), and รับทราบ for the photos and videos; a walk-in fills them in
 *   3 รับเอกสาร    checked in: the seat, then เอกสารประกอบการบรรยาย to open there and then (and those sent later)
 *
 * Scanning again the same session skips step 2: the page goes straight to the documents. Opened from #checkin=… with
 * no sign-in and none of the app around it (main.tsx), phone first.
 */
type View = { k: 'ask'; miss?: string } | { k: 'confirm'; c: string; who: CiWho } | { k: 'walk' } | { k: 'done'; d: CiDone };

const ERR_TH: Record<CiErr, string> = {
  bad_pass: 'QR นี้ใช้เช็กอินไม่ได้',
  closed: 'ตอนนี้ QR นี้ยังไม่เปิดหรือปิดเช็กอินแล้ว',
  not_found: 'ไม่พบในรายชื่อรุ่นนี้',
  need_ok: 'กรุณากดรับทราบเรื่องการบันทึกภาพและวีดีโอก่อน',
  bad_email: 'อีเมลไม่ถูกต้อง ตรวจแล้วลองอีกครั้ง',
  bad_walk: 'กรอกชื่อ เบอร์โทรศัพท์ และอีเมลให้ครบ',
  busy: 'มีผู้เช็กอินพร้อมกันจำนวนมาก รอสักครู่แล้วกดอีกครั้ง',
  offline: 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง',
};

export function SelfCheckIn({ pass, now, desk }: { pass: Pass; now?: Date; desk?: Desk }) {
  const d = useMemo(() => desk || sampleDesk(pass, now ? () => now : undefined), [desk, pass, now]);
  const [run, setRun] = useState<CiRes<CiRun> | null>(d.first);
  const [view, setView] = useState<View>({ k: 'ask' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const top = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!run) void d.open().then(setRun, () => setRun({ ok: false, error: 'offline' }));
  }, [d, run]);
  // each step starts at the top of the page (a phone scrolled down to the button would open the next step half-way)
  useEffect(() => {
    top.current?.scrollIntoView?.({ block: 'start' });
  }, [view.k]);

  if (!run)
    return (
      <Shell>
        <div className="evs-card" role="status"><p className="evs-p">กำลังเปิดหน้าเช็กอิน…</p></div>
      </Shell>
    );
  if (!run.ok)
    return (
      <Shell>
        <div className="evs-card">
          <span className="evs-ic bad" aria-hidden="true"><Icon name="alert" size={28} /></span>
          <h1 className="evs-h">{run.error === 'offline' ? 'เปิดหน้าเช็กอินไม่ได้' : 'QR นี้ใช้เช็กอินไม่ได้'}</h1>
          <p className="evs-p">{run.error === 'offline' ? ERR_TH.offline : 'กรุณาสแกน QR ที่หน้าห้องอบรมของวันนี้อีกครั้ง หรือแจ้งเจ้าหน้าที่ที่โต๊ะลงทะเบียน'}</p>
        </div>
      </Shell>
    );

  const R = run.v;
  const part = !R.two ? 0 : R.part ?? partAt(hhmm(now || new Date()));
  const session = partTh(R.two, part, R.time);
  // a real run's QR outside its day and hours: nothing to fill in (a sample's can still be tried)
  const shut = R.st !== 'ok' && !R.sample;
  const go = async <T,>(p: Promise<CiRes<T>>, then: (v: T) => void, miss?: (e: CiErr) => boolean) => {
    setBusy(true);
    setErr('');
    try {
      const res = await p;
      if (res.ok) then(res.v);
      else if (!miss?.(res.error)) setErr(ERR_TH[res.error]);
    } catch {
      setErr(ERR_TH.offline);
    } finally {
      setBusy(false);
    }
  };
  const step = view.k === 'ask' ? 1 : view.k === 'done' ? 3 : 2;

  return (
    <Shell r={R} session={shut ? undefined : session} topRef={top}>
      {R.st !== 'ok' && (
        <p className="evs-note" role="note">
          {R.st === 'early' ? `QR นี้เปิดให้เช็กอินวันที่ ${dmTh(R.date)} ตั้งแต่ ${OPEN_AT} น.` : `QR นี้ใช้ได้ถึงวันที่ ${dmTh(R.date)} ${CLOSE_AT} น.`}
          {R.sample ? ' ตอนนี้เป็นรุ่นตัวอย่าง จึงลองเช็กอินได้ทุกเวลา' : ' กรุณาสแกน QR ของวันนี้ที่หน้าห้องอบรม'}
        </p>
      )}
      {!shut && <Steps at={step} walk={view.k === 'walk'} />}
      {err && <p className="evs-miss" role="alert">{err}</p>}
      {!shut && view.k === 'ask' && (
        <Ask
          miss={view.miss}
          busy={busy}
          sample={R.sample}
          onFind={(c) => go(d.find(c), (v) => setView('done' in v ? { k: 'done', d: v.done } : { k: 'confirm', c, who: v.who }), (e) => e === 'not_found' && (setView({ k: 'ask', miss: c }), true))}
          onWalk={() => (setErr(''), setView({ k: 'walk' }))}
        />
      )}
      {view.k === 'confirm' && (
        <Confirm
          who={view.who}
          session={session}
          busy={busy}
          onSend={(f) => go(d.check(view.c, f), (v) => setView({ k: 'done', d: v }))}
          onBack={() => (setErr(''), setView({ k: 'ask' }))}
        />
      )}
      {view.k === 'walk' && (
        <Walk
          session={session}
          busy={busy}
          onSend={(f) => go(d.walk(f), (v) => setView({ k: 'done', d: v }))}
          onBack={() => (setErr(''), setView({ k: 'ask' }))}
        />
      )}
      {view.k === 'done' && <Done d={view.d} two={R.two} time={R.time} />}
    </Shell>
  );
}

/** Where the attendee is: three steps, the current one marked. */
function Steps({ at, walk }: { at: number; walk: boolean }) {
  const names = ['ค้นหาชื่อ', walk ? 'กรอกข้อมูล' : 'ตรวจข้อมูล', 'รับเอกสาร'];
  return (
    <ol className="evs-steps" aria-label={`ขั้นที่ ${at} จาก 3`}>
      {names.map((n, i) => (
        <li key={n} className={i + 1 < at ? 'done' : i + 1 === at ? 'now' : undefined} aria-current={i + 1 === at ? 'step' : undefined}>
          <span className="evs-sn" aria-hidden="true">{i + 1 < at ? <Icon name="check" size={14} /> : i + 1}</span>
          <span>{n}</span>
        </li>
      ))}
    </ol>
  );
}

function Ask({ miss, busy, sample, onFind, onWalk }: { miss?: string; busy: boolean; sample?: boolean; onFind: (c: string) => void; onWalk: () => void }) {
  const [typed, setTyped] = useState(miss || '');
  const [byMail, setByMail] = useState(!!miss?.includes('@'));
  const send = (ev: FormEvent) => {
    ev.preventDefault();
    if (typed.trim() && !busy) onFind(typed.trim());
  };
  const tryNo = sample ? phoneTh(sampleOrders()[0]?.people[0]?.phone) : '';
  return (
    <form className="evs-card" onSubmit={send}>
      <h1 className="evs-h">เช็กอินเข้าอบรม</h1>
      <p className="evs-p">ใส่เบอร์มือถือหรืออีเมลที่ใช้ลงทะเบียน</p>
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
          aria-describedby={tryNo ? 'evs-try' : undefined}
          aria-invalid={miss ? true : undefined}
          autoFocus
        />
      </label>
      {miss && (
        <p className="evs-miss" role="alert">ไม่พบ {miss} ในรายชื่อรุ่นนี้ ลองเบอร์อื่นหรืออีเมลที่ใช้ลงทะเบียน หรือลงทะเบียนหน้างานด้านล่าง</p>
      )}
      <button type="submit" className="btn pri evs-go" disabled={!typed.trim() || busy}>{busy ? 'กำลังค้นหา…' : 'ถัดไป'}</button>
      {tryNo && <p className="evs-t2" id="evs-try">รุ่นตัวอย่าง: ลองใส่ {tryNo}</p>}
      <div className="evs-or">
        <span className="evs-t2">ยังไม่ได้ลงทะเบียน</span>
        <button type="button" className="btn evs-go" onClick={onWalk}>ลงทะเบียนหน้างาน</button>
      </div>
    </form>
  );
}

/** คำนำหน้าชื่อ: the form's three, or another typed. */
function Prefix({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const known = (PREFIXES as readonly string[]).includes(value);
  const [other, setOther] = useState(!!value && !known);
  return (
    <fieldset className="evs-f evs-fs">
      <legend>คำนำหน้าชื่อ</legend>
      <div className="evs-chips">
        {PREFIXES.map((p) => (
          <label key={p} className="evs-chip">
            <input type="radio" name="evs-pre" checked={!other && value === p} onChange={() => (setOther(false), onChange(p))} />
            <span>{p}</span>
          </label>
        ))}
        <label className="evs-chip">
          <input type="radio" name="evs-pre" checked={other} onChange={() => (setOther(true), onChange(''))} />
          <span>อื่นๆ</span>
        </label>
      </div>
      {other && <input value={value} onChange={(ev) => onChange(ev.target.value.slice(0, PRE_MAX))} placeholder="เช่น ดร. หรือ ผศ." aria-label="คำนำหน้าชื่อ อื่นๆ" autoFocus />}
    </fieldset>
  );
}

/** The photos and videos notice, as on the form: to be acknowledged. */
function Consent({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <label className={'evs-ok' + (on ? ' on' : '')}>
      <input type="checkbox" checked={on} onChange={(ev) => set(ev.target.checked)} />
      <span>
        <b>รับทราบ</b>
        มีการบันทึกและเผยแพร่รูปภาพและวีดีโอของผู้เข้าร่วมอบรม ขณะเข้ารับการอบรม
      </span>
    </label>
  );
}

/** A value the attendee does not type: the company of the registration, the session from the time of the scan. */
function Fixed({ label, children, note }: { label: string; children: ReactNode; note?: string }) {
  return (
    <div className="evs-ro">
      <span>{label}</span>
      <b>{children}</b>
      {note && <small>{note}</small>}
    </div>
  );
}

function SendBar({ miss, busy, label, onBack, back }: { miss: string; busy: boolean; label: string; onBack: () => void; back: string }) {
  return (
    <>
      <button type="submit" className="btn pri evs-go" disabled={!!miss || busy} aria-describedby={miss ? 'evs-need' : undefined}>{busy ? 'กำลังเช็กอิน…' : label}</button>
      {miss && <p className="evs-t2 evs-need" id="evs-need">ยังขาด: {miss}</p>}
      <button type="button" className="evs-link" onClick={onBack}>{back}</button>
    </>
  );
}

export function Confirm({ who, session, busy, onSend, onBack }: { who: CiWho; session: string; busy: boolean; onSend: (f: CiForm) => void; onBack: () => void }) {
  const [f, setF] = useState<CiForm>({ pre: who.pre, name: who.name, email: '', ok: false });
  const [newMail, setNewMail] = useState(!who.em);
  const miss = formMiss(f, { needEmail: !who.em });
  const send = (ev: FormEvent) => {
    ev.preventDefault();
    if (!miss && !busy) onSend(f);
  };
  return (
    <form className="evs-card" onSubmit={send}>
      <h1 className="evs-h">ตรวจข้อมูลก่อนเช็กอิน</h1>
      <p className="evs-p">ชื่อนี้ใช้พิมพ์ใบประกาศและบันทึกชั่วโมงอบรม แก้ได้ถ้าไม่ตรง</p>
      <Prefix value={f.pre} onChange={(pre) => setF({ ...f, pre })} />
      <label className="evs-f">
        <span>ชื่อ - นามสกุล</span>
        <input value={f.name} onChange={(ev) => setF({ ...f, name: ev.target.value })} autoComplete="name" />
      </label>
      {newMail ? (
        <label className="evs-f">
          <span>อีเมลผู้เข้าร่วมอบรม</span>
          <input value={f.email} onChange={(ev) => setF({ ...f, email: ev.target.value })} type="email" inputMode="email" autoComplete="email" placeholder="name@company.com" />
          {who.em && <button type="button" className="evs-link sm" onClick={() => (setNewMail(false), setF({ ...f, email: '' }))}>ใช้อีเมลเดิม {who.em}</button>}
        </label>
      ) : (
        <div className="evs-ro">
          <span>อีเมลผู้เข้าร่วมอบรม</span>
          <b>{who.em}</b>
          <button type="button" className="evs-link sm" onClick={() => setNewMail(true)}>ใช้อีเมลอื่น</button>
        </div>
      )}
      {who.co && <Fixed label="บริษัท / องค์กร">{who.co}</Fixed>}
      <Fixed label="รอบเวลาเข้าร่วมอบรม" note="ตามเวลาที่สแกน">{session}</Fixed>
      <Consent on={f.ok} set={(ok) => setF({ ...f, ok })} />
      <SendBar miss={miss} busy={busy} label="ยืนยันและเช็กอิน" onBack={onBack} back="ไม่ใช่ฉัน กลับไปค้นหาใหม่" />
    </form>
  );
}

export function Walk({ session, busy, onSend, onBack }: { session: string; busy: boolean; onSend: (f: CiForm & { phone: string; co: string }) => void; onBack: () => void }) {
  const [f, setF] = useState({ pre: '', name: '', phone: '', email: '', co: '', ok: false });
  const miss = formMiss(f, { needEmail: true, phone: f.phone });
  const send = (ev: FormEvent) => {
    ev.preventDefault();
    if (!miss && !busy) onSend(f);
  };
  return (
    <form className="evs-card" onSubmit={send}>
      <h1 className="evs-h">ลงทะเบียนหน้างาน</h1>
      <p className="evs-p">กรอกครั้งเดียวแล้วเช็กอินได้ทันที ชำระค่าอบรมที่โต๊ะลงทะเบียน</p>
      <Prefix value={f.pre} onChange={(pre) => setF({ ...f, pre })} />
      <label className="evs-f">
        <span>ชื่อ - นามสกุล</span>
        <input value={f.name} onChange={(ev) => setF({ ...f, name: ev.target.value })} autoComplete="name" />
      </label>
      <label className="evs-f">
        <span>เบอร์โทรศัพท์</span>
        <input value={f.phone} onChange={(ev) => setF({ ...f, phone: ev.target.value })} type="tel" inputMode="tel" autoComplete="tel" placeholder="เช่น 081-234-5678" />
      </label>
      <label className="evs-f">
        <span>อีเมลผู้เข้าร่วมอบรม</span>
        <input value={f.email} onChange={(ev) => setF({ ...f, email: ev.target.value })} type="email" inputMode="email" autoComplete="email" placeholder="name@company.com" />
      </label>
      <label className="evs-f">
        <span>ชื่อสถานที่ทำงาน / บริษัท / องค์กร</span>
        <input value={f.co} onChange={(ev) => setF({ ...f, co: ev.target.value })} autoComplete="organization" />
      </label>
      <Fixed label="รอบเวลาเข้าร่วมอบรม" note="ตามเวลาที่สแกน">{session}</Fixed>
      <Consent on={f.ok} set={(ok) => setF({ ...f, ok })} />
      <SendBar miss={miss} busy={busy} label="ส่งข้อมูลและเช็กอิน" onBack={onBack} back="ลงทะเบียนไว้แล้ว กลับไปค้นหาชื่อ" />
    </form>
  );
}

const KIND_ICON: Record<MatKind, IconName> = { slide: 'overview', doc: 'notes', sheet: 'summary', form: 'audit', link: 'link' };

export function Done({ d, two, time }: { d: CiDone; two: boolean; time: string }) {
  return (
    <>
      <div className="evs-card evs-done" role="status">
        <span className="evs-ic" aria-hidden="true"><Icon name="check" size={32} /></span>
        <h1 className="evs-h">{d.again ? 'เช็กอินไว้แล้ว' : 'เช็กอินแล้ว'}</h1>
        <p className="evs-big">{withPre(d.pre, d.name)}</p>
        <p className="evs-p">
          {partTh(two, d.part, time)} · เวลา {d.at} น.{d.again ? ' ไม่ต้องกรอกซ้ำ' : ''}
        </p>
        <dl className="evs-dl">
          <div><dt>ที่นั่ง</dt><dd>{d.table ? `โต๊ะ ${d.table}` : 'รับที่นั่งที่โต๊ะลงทะเบียน'}</dd></div>
          {d.em && <div><dt>ใบประกาศส่งไปที่</dt><dd>{d.em}</dd></div>}
        </dl>
        {d.due && <p className="evs-miss">{d.walk ? 'กรุณาชำระค่าอบรมที่โต๊ะลงทะเบียน' : 'ยังมียอดค้างชำระ กรุณาแวะโต๊ะลงทะเบียน'}</p>}
        {two && d.part === 0 && <p className="evs-t2">หลังพักเที่ยง สแกน QR เดิมอีกครั้งเพื่อเช็กอินรอบบ่าย</p>}
      </div>
      {(d.mats.length > 0 || d.later.length > 0) && (
        <section className="evs-card evs-docs" aria-labelledby="evs-docs-h">
          <h2 className="evs-h2" id="evs-docs-h">เอกสารประกอบการบรรยาย</h2>
          {d.mats.length > 0 && (
            <ul className="evs-mats">
              {d.mats.map((m) => (
                <li key={m.t}>
                  <a className="evs-mat" href={m.url} target="_blank" rel="noopener noreferrer">
                    <span className="evs-mi" aria-hidden="true"><Icon name={KIND_ICON[m.kind]} size={20} /></span>
                    <span className="evs-mt"><b>{m.t}</b><small>{MAT_KIND_TH[m.kind]}</small></span>
                    <span className="evs-mo">เปิด</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          {d.later.length > 0 && (
            <div className="evs-later">
              <span className="evs-t2">ส่งทางอีเมลหลังจบอบรม</span>
              <ul>
                {d.later.map((m) => <li key={m.t}>{m.t}</li>)}
              </ul>
            </div>
          )}
          <p className="evs-t2">เปิดเอกสารอีกครั้งได้ตลอดวันนี้: สแกน QR เดิม แล้วใส่เบอร์หรืออีเมลเดิม</p>
        </section>
      )}
    </>
  );
}

function Shell({ r, session, topRef, children }: { r?: CiRun; session?: string; topRef?: Ref<HTMLElement>; children: ReactNode }) {
  return (
    <main className="evs">
      <header className="evs-top" ref={topRef}>
        <span className="evs-k">GCC · คอร์สอบรม</span>
        {r && (
          <>
            <b className="evs-run">{r.name}</b>
            <span className="evs-d">วันที่ {r.day} · {isoTh(r.date)} · {r.venue}</span>
            {session && <span className="evs-sess">{session}</span>}
          </>
        )}
      </header>
      {children}
    </main>
  );
}
