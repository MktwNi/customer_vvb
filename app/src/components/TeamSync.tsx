import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { usePopover } from './usePopover';
import { useApp, useEngineVersion } from '../state';
import { CONFIG } from '../lib/constants';
import { dtTh, fmtN } from '../lib/format';
import { deploymentId, type TeamStatus } from '../lib/teamSync';
import { SYSTEMS_ON } from '../lib/uat';
import { EXP_GUIDE, scriptGuide, scriptLacks } from './Systems';
import { Notice, labelCol } from './ui';

/** [label, dot colour on white, dot colour on the dark header] */
export const TEAM_ST: Record<TeamStatus, [string, string, string]> = {
  off: ['ยังไม่เชื่อมต่อ', '#7F88A3', '#A8B0C8'],
  connecting: ['กำลังเชื่อมต่อ…', '#B7791F', '#F2B84B'],
  syncing: ['กำลังซิงก์…', '#B7791F', '#F2B84B'],
  ok: ['ซิงก์แล้ว', '#14833F', '#34D1C4'],
  error: ['ซิงก์ไม่สำเร็จ', '#C4501A', '#FF9E8A'],
  offline: ['ออฟไลน์', '#7F88A3', '#C9D4FF'],
};
/** "ก, ข และ ค" */
const andList = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} และ ${a[a.length - 1]}` : a[0] || '');
const hhmm = (iso: string) => (iso ? dtTh(iso).split(' ').slice(-2).join(' ') : '');

/** The link that brings a teammate to `url`'s team: the site itself for its home team (`home`). */
export function inviteLink(url: string, home = '') {
  if (url && url === home) return location.origin + location.pathname;
  return `${location.origin}${location.pathname}#team=${encodeURIComponent(url)}`;
}

export function TeamSyncCard() {
  const { engine: e, set } = useApp();
  useEngineVersion();
  const [copied, setCopied] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [busy, setBusy] = useState<'' | 'key' | 'leave' | 'open'>('');
  // the site's own team: no link to paste, and no leaving it
  const home = e.homeTeam;
  const [url, setUrl] = useState(home || e.teamJoinUrl);
  const [joinSeen, setJoinSeen] = useState(e.teamJoinUrl);
  // an invite link opened while this page is showing fills the link in
  if (e.teamJoinUrl !== joinSeen) {
    setJoinSeen(e.teamJoinUrl);
    if (e.teamJoinUrl) setUrl(e.teamJoinUrl);
  }
  const cfg = e.teamCfg, t = e.team;
  const acct = cfg?.mode === 'accounts' && e.session ? e.session : null;
  const [label] = TEAM_ST[t.status];
  // step 2 of connecting (the team code) once the link turned out to be a team-code team; the home
  // team's form starts there
  const keyStep = !!home || (!!e.teamJoinUrl && url.trim() === e.teamJoinUrl);

  const next = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (keyStep) {
      await e.teamConnect(home || url, String(new FormData(ev.currentTarget).get('key') || ''));
      return;
    }
    // ask the script what it is: team code (the code field appears), sign-in, or first-admin setup
    setBusy('open');
    try {
      await e.teamOpen(url);
    } finally {
      setBusy('');
    }
  };
  const copy = async () => {
    if (!cfg) return;
    try {
      await navigator.clipboard.writeText(inviteLink(cfg.url, home));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('คัดลอกลิงก์นี้ส่งให้ทีม', inviteLink(cfg.url, home));
    }
  };
  const setKey = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setBusy('key');
    try {
      if (await e.teamSetKey(newKey)) setNewKey('');
    } finally {
      setBusy('');
    }
  };
  const disconnect = async () => {
    // queued edits belong to this sheet's link: try to send them before leaving it
    if (e.teamPendingN && navigator.onLine !== false) {
      setBusy('leave');
      try {
        await e.teamSyncNow();
      } finally {
        setBusy('');
      }
    }
    if (!e.teamCfg) return;
    const n = e.teamPendingN;
    const warn = n
      ? `\n\nยังมี ${fmtN(n)} รายการที่ส่งขึ้นชีตไม่ได้ จะเก็บไว้ในเครื่องนี้ และส่งให้ชีตที่คุณเชื่อมต่อครั้งถัดไป`
      : '';
    if (window.confirm('ยกเลิกการเชื่อมต่อกับชีตของทีม? ข้อมูลในเครื่องนี้ยังอยู่ แต่จะไม่ซิงก์กับทีมแล้ว' + warn)) e.teamDisconnect();
  };
  // a team-code team whose script can now do accounts: the lead turns them on from here
  const caps = cfg && !acct && e.caps?.url === cfg.url ? e.caps : null;
  const enableAccounts = () => e.teamBeginSetup();
  // an account whose role sends nothing now (ดูอย่างเดียว) with edits still queued: they can't be sent;
  // offer to drop them
  const stuck = !!acct && !e.canWrite() && e.teamPendingN > 0;
  const dropUnsent = async () => {
    if (!window.confirm(`ทิ้งรายการที่ส่งไม่ได้ ${fmtN(e.teamPendingN)} รายการ? ข้อมูลในเครื่องนี้จะกลับไปเป็นค่าของทีม`)) return;
    setBusy('leave');
    try {
      await e.teamDropUnsent();
    } finally {
      setBusy('');
    }
  };

  const status = !cfg ? TEAM_ST.off[0] : e.auth === 'expired' ? 'ต้องเข้าสู่ระบบ' : label + (!e.auth && t.status === 'ok' && t.last ? ` ${hhmm(t.last)}` : '');
  const bad = !!cfg && (e.auth === 'expired' || t.status === 'error' || t.status === 'offline');
  const chip = <span className={'chip' + (bad ? ' bad' : '')} style={{ flex: 'none' }}>{status}</span>;
  const title = 'แชร์ข้อมูลทีม (ทุกเครื่องเห็นเหมือนกัน)';
  const more = (x: ReactNode) => (
    <details className="upd-more">
      <summary className="lnk">รายละเอียด</summary>
      <div className="upd-more-b">{x}</div>
    </details>
  );
  const about = 'เชื่อมกับ Google Sheet ของทีม แล้ว ติดตาม สถานะการขาย ผู้รับผิดชอบ นัด บันทึกการติดต่อ เบอร์ที่แก้ รายชื่อทีม และผลตรวจข้อมูลซ้ำ จะซิงก์ระหว่างทุกเครื่องอัตโนมัติ ทันทีที่แก้ไข และดึงของคนอื่นทุก 30 วินาที';

  // not connected yet: the form, open; connected: one folded line that opens to the details
  if (!cfg)
    return (
      <section id="team-sync" className="card upd-sec">
        <div className="upd-head">
          <div className="upd-t">
            <h3 className="card-t">{title}</h3>
            <span className="upd-status">{home ? 'ใส่รหัสทีมที่ได้จากหัวหน้าทีม แล้วกด เชื่อมต่อ' : 'วางลิงก์ที่หัวหน้าทีมส่งให้ แล้วกด ถัดไป'}</span>
          </div>
          {chip}
        </div>
        <form onSubmit={next} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {e.teamJoinUrl && !home && (
            <Notice kind="ok">
              คุณได้รับลิงก์เชิญเข้าทีม (ชีตรหัส …{deploymentId(e.teamJoinUrl)}) ตรวจกับหัวหน้าทีมว่าตรงกัน แล้วใส่รหัสทีมและกด เชื่อมต่อ
            </Notice>
          )}
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            {!home && (
              <label style={{ ...labelCol, flex: '1 1 320px', minWidth: 0, maxWidth: keyStep ? undefined : 640 }}>
                ลิงก์ Web app ของ Google Apps Script
                <input name="url" value={url} onChange={(ev) => setUrl(ev.target.value)} placeholder="https://script.google.com/macros/s/…/exec" className="fld" autoComplete="off" spellCheck={false} />
              </label>
            )}
            {keyStep && (
              <label style={{ ...labelCol, flex: '1 1 240px', minWidth: 0, maxWidth: home ? 420 : undefined }}>
                รหัสทีม
                <input name="key" type="password" placeholder="รหัสที่ตั้งไว้ในสคริปต์ (TEAM_KEY)" className="fld" autoComplete="off" autoFocus />
              </label>
            )}
            {keyStep ? (
              <button type="submit" disabled={t.status === 'connecting'} className="btn pri">{t.status === 'connecting' ? 'กำลังเชื่อมต่อ…' : 'เชื่อมต่อ'}</button>
            ) : (
              // the next step shows once there is a link to check
              url.trim() && <button type="submit" disabled={busy === 'open'} className="btn pri">{busy === 'open' ? 'กำลังตรวจสอบ…' : 'ถัดไป'}</button>
            )}
          </div>
          <a href={CONFIG.teamGuideUrl} target="_blank" rel="noopener noreferrer" className="hv-tx" style={{ fontSize: 14, alignSelf: 'flex-start' }}>วิธีตั้งค่า Google Sheet ของทีม (ทำครั้งเดียว ประมาณ 5 นาที)</a>
          {more(
            <>
              <span>{about}</span>
              <span>
                {keyStep
                  ? 'ตอนเชื่อมต่อครั้งแรก ข้อมูลที่บันทึกในเครื่องนี้และยังไม่มีในชีตจะถูกส่งขึ้นไปด้วย ส่วนรายการที่ชีตมีอยู่แล้วจะใช้ค่าจากชีต'
                  : 'ถ้าทีมใช้บัญชีผู้ใช้ จะไปหน้าเข้าสู่ระบบ ถ้าใช้รหัสทีม จะให้ใส่รหัสทีม'}
              </span>
            </>,
          )}
        </form>
        {t.status === 'error' && t.msg && <Notice kind="error" role="alert">{t.msg}</Notice>}
      </section>
    );

  // the systems (lib/uat.ts SYSTEMS_ON) this sheet's script is too old for, as its admin sees them; the sheet's code lets them check the
  // script they updated is the one at this link (Manage deployments' Web app URL ends with it)
  const lacks = SYSTEMS_ON && acct ? scriptLacks(e) : [];
  const expOld = !!acct && e.expScriptOld; // the same script may still send job expenses to others
  const sheetId = deploymentId(cfg.url);
  // up to date: only once the script has said so (not while it is being asked, nor when it gave no answer)
  const scriptOk = SYSTEMS_ON && !!acct && e.can('set.users') && !lacks.length && e.caps?.url === cfg.url && !!e.caps.xq;

  return (
    // a problem keeps it open (it needs the person's attention)
    <details id="team-sync" className="card upd-fold" open={bad || !!e.teamNeedKey || stuck || lacks.length > 0 || expOld || undefined}>
      <summary className="hv">
        <span className="upd-head" style={{ padding: '18px 22px' }}>
          <span className="upd-t">
            <span className="card-t">{title}</span>
            <span className="upd-status">{acct ? `เข้าสู่ระบบในชื่อ ${acct.name} (${e.roleName()}) · ` : ''}ซิงก์ล่าสุด {t.last ? dtTh(t.last) : '—'} · รอส่ง {fmtN(e.teamPendingN)} รายการ</span>
          </span>
          {chip}
        </span>
      </summary>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '0 22px 20px' }}>
        <span className="upd-line">
          <span><span className="t-muted">ซิงก์ล่าสุด</span> {t.last ? dtTh(t.last) : '—'}</span>
          <span><span className="t-muted">รอส่งขึ้นชีต</span> {fmtN(e.teamPendingN)} รายการ</span>
          <span title={cfg.url}><span className="t-muted">รหัสชีตของทีม</span> …{sheetId}</span>
          {scriptOk && <span><span className="t-muted">สคริปต์ของทีม</span> รู้จักทุกระบบแล้ว</span>}
        </span>
        {(lacks.length > 0 || expOld) && (
          <div className="sc-lack" role="status">
            {lacks.length > 0 && <span className="sc-lack-h">สคริปต์ของชีตนี้ยังเป็นรุ่นเก่า จึงยังเปิด {andList(lacks.map((s) => s.name))} ไม่ได้</span>}
            {expOld && <span className="sc-lack-h">{lacks.length ? 'และ' : 'สคริปต์ของชีตนี้ยังเป็นรุ่นเก่า จึง'}อาจยังส่งค่าใช้จ่ายของงานไปที่เครื่องของคนที่ไม่มีสิทธิ์ (หน้าเว็บไม่แสดงให้เห็นแล้ว)</span>}
            <span>1. ตรวจว่าแก้ถูกสคริปต์: ใน Apps Script กด Deploy แล้วเลือก Manage deployments ลิงก์ Web app ต้องลงท้ายด้วย <code>{sheetId}/exec</code></span>
            <span>2. วางโค้ดใหม่แล้วกดบันทึก จากนั้นกดรูปดินสอ (Edit) ที่รายการนั้น เลือก Version เป็น New version แล้วกด Deploy</span>
            <span>3. กลับมากด ซิงก์ตอนนี้ ข้อความนี้จะหายไปเมื่อสคริปต์อัปเดตแล้ว</span>
            <a href={lacks.length ? scriptGuide(lacks[0].key) : EXP_GUIDE} target="_blank" rel="noopener noreferrer" className="hv-tx">ดูวิธีอัปเดตทีละขั้น</a>
          </div>
        )}
        {e.teamJoinUrl && e.teamJoinUrl !== cfg.url && !home && (
          <Notice kind="error" role="alert">
            ลิงก์เชิญที่เปิดมาชี้ไปชีตอื่น (…{deploymentId(e.teamJoinUrl)}) ไม่ใช่ชีตที่เชื่อมอยู่ (…{deploymentId(cfg.url)}) ถ้าหัวหน้าทีมย้ายชีตจริง ให้กด ยกเลิกการเชื่อมต่อ แล้วเชื่อมใหม่ด้วยลิงก์เชิญ (รายการที่ยังค้างส่งจะตามไปที่ลิงก์ใหม่)
          </Notice>
        )}
        {e.teamNote && !stuck && (
          <span className="note" role="status">
            <span>{e.teamNote}</span>
            <button
              onClick={() => {
                e.teamNote = '';
                e.emit();
              }}
              className="quiet"
            >
              ซ่อน
            </button>
          </span>
        )}
        {stuck && (
          <span className="note">
            <span className="t-warn">บัญชีดูอย่างเดียวส่งการแก้ไขไม่ได้ · รอส่ง {fmtN(e.teamPendingN)} รายการ</span>
            <button onClick={dropUnsent} disabled={!!busy} className="btn sm">ทิ้งรายการที่ส่งไม่ได้</button>
          </span>
        )}
        {t.status !== 'ok' && t.msg && (
          <Notice kind="error" role="alert">
            {t.msg} · ข้อมูลที่แก้ไว้ยังอยู่ในเครื่อง{e.teamNeedKey ? ' ใส่รหัสทีมใหม่ด้านล่างเพื่อส่งต่อ' : ' และจะส่งให้เองเมื่อเชื่อมต่อได้'}
            {e.auth === 'expired' && (
              <>
                {' '}
                <button onClick={() => set({ hideRelogin: false })} className="lnk" style={{ color: 'inherit', fontSize: 'inherit', fontWeight: 500 }}>
                  เข้าสู่ระบบ
                </button>
              </>
            )}
          </Notice>
        )}
        {e.teamNeedKey && !acct && (
          <form onSubmit={setKey} style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label style={labelCol}>
              รหัสทีมใหม่ (หัวหน้าทีมเปลี่ยนรหัสแล้ว)
              <input type="password" value={newKey} onChange={(ev) => setNewKey(ev.target.value)} className="fld" autoComplete="off" />
            </label>
            <button type="submit" disabled={!!busy} className="btn pri">{busy === 'key' ? 'กำลังตรวจรหัส…' : 'ใช้รหัสใหม่'}</button>
          </form>
        )}
        {caps && caps.v === 3 && caps.mode === 'legacy' && (
          <span className="note">
            <span>สคริปต์รองรับบัญชีผู้ใช้แล้ว</span>
            <button onClick={enableAccounts} className="btn sm">เปิดใช้บัญชีผู้ใช้ (หัวหน้าทีม)</button>
          </span>
        )}
        {caps && caps.v === 2 && (
          <span className="t-meta" style={{ lineHeight: 1.6 }}>
            หัวหน้าทีม: อัปเดต Code.gs เพื่อเปิดระบบเข้าสู่ระบบด้วยรหัสผ่าน (<a href={CONFIG.teamGuideUrl} target="_blank" rel="noopener noreferrer" className="hv-tx">ดูคู่มือ</a>)
          </span>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button onClick={() => (e.teamSync(), expOld && e.askScript())} disabled={t.status === 'syncing' || !!busy || !!e.auth} className="btn sm">{t.status === 'syncing' ? 'กำลังซิงก์…' : 'ซิงก์ตอนนี้'}</button>
          {(!acct || e.can('set.users')) && <button onClick={copy} className="btn sm">{copied ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์เชิญทีม'}</button>}
          {acct ? (
            <button onClick={() => set({ acctDlg: 'logout' })} className="quiet">ออกจากระบบ</button>
          ) : (
            !home && (
              <button onClick={disconnect} disabled={!!busy} className="quiet">
                {busy === 'leave' ? 'กำลังส่งรายการที่ค้าง…' : 'ยกเลิกการเชื่อมต่อ'}
              </button>
            )
          )}
        </div>
        {more(
          <>
            <span>{about}</span>
            <span>
              {acct
                ? (e.can('set.users')
                    ? (home ? 'ลิงก์เชิญคือที่อยู่ของเว็บนี้ เปิดแล้วจะเจอหน้าเข้าสู่ระบบของทีม' : 'ลิงก์เชิญจะพาเพื่อนไปหน้าเข้าสู่ระบบของทีมนี้') +
                      ' ส่งชื่อผู้ใช้และรหัสผ่านชั่วคราวให้แต่ละคนแยกกันทางแชตส่วนตัว (สร้างได้ที่ ผู้ใช้และสิทธิ์) · '
                    : '') + 'ถ้าสองคนแก้คนละช่องของรายการเดียวกัน จะเก็บไว้ทั้งสองค่า ถ้าแก้ช่องเดียวกัน จะใช้ค่าที่บันทึกถึงชีตทีหลัง'
                : (home ? 'ลิงก์เชิญคือที่อยู่ของเว็บนี้ ส่งรหัสทีมให้แยกต่างหาก' : 'ลิงก์เชิญจะพาเพื่อนมาที่หน้านี้พร้อมลิงก์ชีตใส่ไว้ให้ ส่งรหัสทีมให้แยกต่างหาก และบอก รหัสชีตของทีม ให้เพื่อนตรวจว่าลิงก์ถูกต้อง') +
                  ' · ถ้าสองคนแก้คนละช่องของรายการเดียวกัน จะเก็บไว้ทั้งสองค่า ถ้าแก้ช่องเดียวกัน จะใช้ค่าที่บันทึกถึงชีตทีหลัง รวมถึงค่าที่แก้ตอนออฟไลน์ ซึ่งจะส่งเมื่อกลับมาออนไลน์'}
            </span>
          </>,
        )}
      </div>
    </details>
  );
}

type CloudSt = 'ok' | 'sync' | 'bad' | 'off';
/** The small glyph inside the cloud: a tick, an up arrow (sending), "!" or a slash (offline). */
const GLYPH: Record<CloudSt, ReactNode> = {
  ok: <path d="M9.6 14.2l1.8 1.8 3.2-3.3" />,
  sync: <path className="tb-sync-up" d="M12 16.4v-4.6M10 13.6l2-2 2 2" />,
  bad: <path d="M12 11.4v2.7M12 16.4h.01" />,
  off: <path d="M3.5 4.5l17 15" />,
};
function CloudIcon({ st }: { st: CloudSt }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M7.2 19h10.3a4.2 4.2 0 0 0 .7-8.35 6.2 6.2 0 0 0-11.9 1.6A3.7 3.7 0 0 0 7.2 19z" />
      {GLYPH[st]}
    </svg>
  );
}

/**
 * The team sync in the top bar: a small cloud whose glyph says the state (owner, Dec 2569: the pill
 * "● ทีม ซิงก์แล้ว 13:52 น." was too big). A press opens a small card with the time, what waits to be
 * sent, ซิงก์ตอนนี้ and the way to the full settings (`onClick`). Nothing until a team sheet is connected.
 */
export function TeamChip({ onClick }: { onClick: () => void }) {
  const { engine: e, set } = useApp();
  useEngineVersion();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  usePopover(open, () => setOpen(false), btn, pop);
  if (!e.teamCfg) return null;
  const n = e.teamPendingN;
  const t = e.team;
  const expired = e.auth === 'expired';
  const st: CloudSt = expired || t.status === 'error' ? 'bad' : t.status === 'offline' ? 'off' : t.status === 'ok' ? 'ok' : 'sync';
  const [label0, dot0] = TEAM_ST[t.status];
  const label = expired ? 'ต้องเข้าสู่ระบบ' : label0 + (t.status === 'ok' && t.last ? ' ' + hhmm(t.last) : '');
  const dot = expired ? TEAM_ST.error[1] : dot0;
  // edits not reaching the team: say how many, on the cloud and in its name
  const warn = (st === 'bad' || st === 'off') && n > 0;
  const name = 'ข้อมูลทีม: ' + label + (warn ? ` · ${fmtN(n)} รายการยังไม่ถึงทีม` : '');
  const close = () => {
    setOpen(false);
    btn.current?.focus();
  };
  return (
    <div className="tb-sync-w">
      <button
        ref={btn}
        type="button"
        className={'tb-round tb-sync is-' + st}
        onClick={() => setOpen(!open)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={name}
        title={t.msg || name}
      >
        <CloudIcon st={st} />
        {(st === 'bad' || warn) && <span className="tb-sync-n" aria-hidden="true">{warn ? (n > 99 ? '99+' : n) : ''}</span>}
      </button>
      {open && (
        <div ref={pop} role="dialog" aria-label="ข้อมูลทีม" className="menu tb-sync-pop">
          <div className="tb-sync-h">
            <span className="tb-sync-dot" style={{ background: dot }} aria-hidden="true" />
            <span>{label}</span>
          </div>
          <span className="t-meta">
            ซิงก์ล่าสุด {t.last ? dtTh(t.last) : '—'} · รอส่ง {fmtN(n)} รายการ
          </span>
          {!expired && t.status !== 'ok' && t.msg && <span className="tb-sync-msg">{t.msg}</span>}
          <div className="tb-sync-act">
            {expired ? (
              <button type="button" className="btn sm pri" onClick={() => (close(), set({ hideRelogin: false }))}>เข้าสู่ระบบ</button>
            ) : (
              <button type="button" className="btn sm" onClick={() => e.teamSync()} disabled={t.status === 'syncing' || !!e.auth}>
                {t.status === 'syncing' ? 'กำลังซิงก์…' : 'ซิงก์ตอนนี้'}
              </button>
            )}
            <button type="button" className="lnk" onClick={() => (setOpen(false), onClick())}>ตั้งค่าการซิงก์</button>
          </div>
        </div>
      )}
    </div>
  );
}
