import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from '../components/icons';
import { dmTh, isoTh, todayISO } from '../lib/format';
import { sampleOrders, sampleRuns, type Run } from '../lib/event';
import {
  CLOSE_AT, OPEN_AT, addCheck, findByContact, hhmm, loadChecks, partAt, passState, phoneTh, runDays, runPeople, twoParts,
  type CheckRec, type Pass, type Seat,
} from '../lib/evCheckin';

/**
 * What an attendee sees after scanning the day's QR at the door with their own phone (lib/evCheckin.ts): the run and
 * the day, one field (the phone number or e-mail they registered with), their name to confirm, then checked in with
 * their table. Not on the list: register at the door (a walk-in, to pay at the desk). Opened from #checkin=… with no
 * sign-in and none of the app around it (main.tsx), phone first.
 *
 * Phase 1 (UAT): the sample runs, and the check-in is kept in this browser (the team's page in another tab sees it).
 */
type Step =
  | { k: 'ask'; miss?: string }
  | { k: 'confirm'; p: Seat }
  | { k: 'walk' }
  | { k: 'done'; name: string; rec: CheckRec; p?: Seat; again?: boolean };

export function SelfCheckIn({ pass, now = new Date() }: { pass: Pass; now?: Date }) {
  const today = todayISO();
  const r = useMemo(() => sampleRuns(today).find((x) => x.id === pass.run), [today, pass.run]);
  const ppl = useMemo(() => (r ? runPeople(sampleOrders(), r.id) : []), [r]);
  const state = passState(r, pass, today, hhmm(now));
  const [step, setStep] = useState<Step>({ k: 'ask' });
  const [typed, setTyped] = useState('');
  const [byMail, setByMail] = useState(false);
  const [walk, setWalk] = useState({ name: '', co: '', phone: '' });

  if (!r || state === 'bad')
    return (
      <Shell>
        <div className="evs-card">
          <span className="evs-ic bad" aria-hidden="true"><Icon name="alert" size={28} /></span>
          <h1 className="evs-h">QR นี้ใช้เช็กอินไม่ได้</h1>
          <p className="evs-p">กรุณาสแกน QR ที่หน้าห้องอบรมของวันนี้อีกครั้ง หรือแจ้งเจ้าหน้าที่ที่โต๊ะลงทะเบียน</p>
        </div>
      </Shell>
    );

  const date = runDays(r)[pass.day - 1];
  const part = partAt(hhmm(now));
  const check = (name: string, extra: Partial<CheckRec> = {}) => {
    const before = loadChecks(r.id, pass.day).find((x) => x.name === name && x.part === part);
    if (before) return { rec: before, again: true };
    const rec: CheckRec = { name, at: hhmm(now), part, by: 'self', ...extra };
    addCheck(r.id, pass.day, rec);
    return { rec, again: false };
  };
  const find = (ev: FormEvent) => {
    ev.preventDefault();
    const p = findByContact(ppl, typed);
    setStep(p ? { k: 'confirm', p } : { k: 'ask', miss: typed.trim() });
  };
  const confirm = (p: Seat) => setStep({ k: 'done', name: p.name, p, ...check(p.name) });
  const sendWalk = (ev: FormEvent) => {
    ev.preventDefault();
    const name = walk.name.trim();
    if (!name || walk.phone.replace(/\D/g, '').length < 9) return;
    setStep({ k: 'done', name, ...check(name, { walkIn: { co: walk.co.trim(), phone: walk.phone.replace(/\D/g, '') } }) });
  };
  const closed = state !== 'ok';

  return (
    <Shell r={r} day={pass.day} date={date}>
      {closed && (
        <p className="evs-note" role="note">
          {state === 'early'
            ? `QR นี้เปิดให้เช็กอินวันที่ ${dmTh(date)} ตั้งแต่ ${OPEN_AT} น.`
            : `QR นี้ใช้ได้ถึงวันที่ ${dmTh(date)} ${CLOSE_AT} น.`}{' '}
          ตอนนี้เป็นรุ่นตัวอย่าง จึงลองเช็กอินได้ทุกเวลา
        </p>
      )}
      {step.k === 'ask' && (
        <form className="evs-card" onSubmit={find}>
          <h1 className="evs-h">เช็กอินเข้าอบรม</h1>
          <label className="evs-f">
            <span>{byMail ? 'อีเมลที่ใช้สมัคร' : 'เบอร์มือถือที่ใช้สมัคร'}</span>
            <input
              key={byMail ? 'mail' : 'tel'}
              value={typed}
              onChange={(ev) => setTyped(ev.target.value)}
              type={byMail ? 'email' : 'tel'}
              inputMode={byMail ? 'email' : 'tel'}
              autoComplete={byMail ? 'email' : 'tel'}
              placeholder={byMail ? 'name@company.com' : 'เช่น 081-234-5678'}
              aria-describedby="evs-try"
              autoFocus
            />
          </label>
          <button type="button" className="evs-link sm" onClick={() => (setByMail(!byMail), setTyped(''))}>{byMail ? 'ใช้เบอร์มือถือแทน' : 'ใช้อีเมลแทน'}</button>
          {step.miss && (
            <p className="evs-miss" role="alert">ไม่พบ {step.miss} ในรายชื่อรุ่นนี้ ลองเบอร์อื่นหรืออีเมลที่ใช้สมัคร หรือสมัครหน้างานด้านล่าง</p>
          )}
          <button type="submit" className="btn pri evs-go" disabled={!typed.trim()}>ถัดไป</button>
          <p className="evs-t2" id="evs-try">รุ่นตัวอย่าง: ลองใส่ {phoneTh(ppl[0]?.phone)}</p>
          <button type="button" className="evs-link" onClick={() => setStep({ k: 'walk' })}>ยังไม่ได้สมัคร สมัครหน้างาน</button>
        </form>
      )}
      {step.k === 'confirm' && (
        <div className="evs-card">
          <h1 className="evs-h">ใช่คุณไหม</h1>
          <div className="evs-who">
            <span className="evs-ava" aria-hidden="true">{step.p.name.replace('คุณ', '').trim().slice(0, 1)}</span>
            <span>
              <b>{step.p.name}</b>
              <small>{step.p.o.payer}</small>
            </span>
          </div>
          <button type="button" className="btn pri evs-go" onClick={() => confirm(step.p)} autoFocus>ใช่ เช็กอินเลย</button>
          <button type="button" className="btn evs-go" onClick={() => setStep({ k: 'ask' })}>ไม่ใช่ ใส่ใหม่</button>
        </div>
      )}
      {step.k === 'walk' && (
        <form className="evs-card" onSubmit={sendWalk}>
          <h1 className="evs-h">สมัครหน้างาน</h1>
          <p className="evs-p">กรอกแล้วเช็กอินได้เลย ชำระค่าอบรมที่โต๊ะลงทะเบียน</p>
          <label className="evs-f">
            <span>ชื่อ-นามสกุล</span>
            <input value={walk.name} onChange={(ev) => setWalk({ ...walk, name: ev.target.value })} autoComplete="name" required autoFocus />
          </label>
          <label className="evs-f">
            <span>บริษัท (ถ้ามี)</span>
            <input value={walk.co} onChange={(ev) => setWalk({ ...walk, co: ev.target.value })} autoComplete="organization" />
          </label>
          <label className="evs-f">
            <span>เบอร์มือถือ</span>
            <input value={walk.phone} onChange={(ev) => setWalk({ ...walk, phone: ev.target.value })} inputMode="tel" autoComplete="tel" required />
          </label>
          <button type="submit" className="btn pri evs-go" disabled={!walk.name.trim() || walk.phone.replace(/\D/g, '').length < 9}>ส่งและเช็กอิน</button>
          <button type="button" className="evs-link" onClick={() => setStep({ k: 'ask' })}>สมัครไว้แล้ว กลับไปใส่เบอร์</button>
        </form>
      )}
      {step.k === 'done' && <Done r={r} step={step} />}
    </Shell>
  );
}

function Done({ r, step }: { r: Run; step: Extract<Step, { k: 'done' }> }) {
  const { rec, p } = step;
  const due = !!rec.walkIn || (p && p.o.pay !== 'paid');
  return (
    <div className="evs-card evs-done" role="status">
      <span className="evs-ic" aria-hidden="true"><Icon name="check" size={32} /></span>
      <h1 className="evs-h">{step.again ? 'เช็กอินไว้แล้ว' : 'เช็กอินแล้ว'}</h1>
      <p className="evs-big">{step.name}</p>
      <p className="evs-p">
        {twoParts(r) ? (rec.part ? 'ช่วงบ่าย ' : 'ช่วงเช้า ') : ''}เวลา {rec.at} น.{step.again ? ' ไม่ต้องสแกนซ้ำ' : ''}
      </p>
      <dl className="evs-dl">
        <div><dt>ที่นั่ง</dt><dd>{p?.table ? `โต๊ะ ${p.table}` : 'รับที่นั่งที่โต๊ะลงทะเบียน'}</dd></div>
        <div><dt>เอกสาร</dt><dd>รับที่โต๊ะลงทะเบียน สไลด์ส่งทางอีเมลหลังอบรม</dd></div>
      </dl>
      {due && <p className="evs-miss">{rec.walkIn ? 'กรุณาชำระค่าอบรมที่โต๊ะลงทะเบียน' : 'ยังมียอดค้างชำระ กรุณาแวะโต๊ะลงทะเบียน'}</p>}
      {twoParts(r) && rec.part === 0 && <p className="evs-t2">หลังพักเที่ยง สแกน QR เดิมอีกครั้งเพื่อเช็กอินช่วงบ่าย</p>}
    </div>
  );
}

function Shell({ r, day, date, children }: { r?: Run; day?: number; date?: string; children: ReactNode }) {
  return (
    <main className="evs">
      <header className="evs-top">
        <span className="evs-k">GCC · คอร์สอบรม</span>
        {r && (
          <>
            <b className="evs-run">{r.name}</b>
            <span className="evs-d">วันที่ {day} · {isoTh(date)} · {r.venue}</span>
          </>
        )}
      </header>
      {children}
    </main>
  );
}
