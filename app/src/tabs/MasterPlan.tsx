import { useEffect, useRef } from 'react';
import { useApp, useEngineVersion } from '../state';

/**
 * Master Plan (CFO) inside the app (owner, Dec 2569: "อยากย้ายมาใส่ไว้ด้วยกัน ทั้งหมดเลย"): the Master Plan page,
 * once its own site (MktwNi/gcc-master-plan), is app/public/master-plan/ of this site, shown here with ?embed=1.
 * Same accounts and the same data (the master_plan tab of the team's sheet, team-sync/Code.gs mpSave_): the page
 * gets this app's team link and sign-in by postMessage, on its "ready" and whenever they change, so there is no
 * second sign-in; its own sign-in form and menu are hidden. Same origin only, both ways.
 */
export function MasterPlan() {
  const { engine: e } = useApp();
  const v = useEngineVersion();
  const frame = useRef<HTMLIFrameElement>(null);
  const s = e.session;
  const msg = s ? { type: 'gcc-mp-session', url: s.url, tok: s.tok, exp: s.exp, u: s.u, me: { u: s.u, name: s.name, role: s.role, caps: s.caps } } : { type: 'gcc-mp-session', url: '', tok: '' };
  const key = JSON.stringify(msg);
  const send = () => frame.current?.contentWindow?.postMessage(JSON.parse(key), location.origin);

  // the page asks when it starts (and when its copy of the sign-in has run out): it gets this app's
  useEffect(() => {
    const on = (ev: MessageEvent) => {
      if (ev.origin !== location.origin || ev.source !== frame.current?.contentWindow) return;
      const t = (ev.data as { type?: string } | null)?.type;
      if (t === 'gcc-mp-ready' || t === 'gcc-mp-auth') send();
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // a sign-in that changed (renewed, another account, signed out) goes to the page as it is
  useEffect(() => {
    send();
  }, [key, v]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mp-wrap">
      <h1 id="page-title" className="sr-only">Master Plan (CFO)</h1>
      <iframe ref={frame} className="mp-frame" src="./master-plan/?embed=1" title="Master Plan (CFO) แผนการทวนสอบ" />
    </div>
  );
}
