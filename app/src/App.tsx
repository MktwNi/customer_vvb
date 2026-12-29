import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp, useEngineVersion } from './state';
import { isTeamUrl } from './lib/teamSync';
import { Banners, TopBar } from './components/Header';
import { MOBILE_NAV, Sidebar, WIDE_NAV, docTitle, pageOk, useMedia } from './components/Sidebar';
import { noMenu } from './lib/systems';
import { SYSTEMS_ON } from './lib/uat';
import { PREF, prefs } from './lib/storage';
import { CompanyDrawer } from './components/CompanyDrawer';
import { ScheduleModal } from './components/ScheduleModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Overview } from './tabs/Overview';
import { Home } from './tabs/Home';
import { Consult } from './tabs/Consult';
import { Event } from './tabs/Event';
import { Money } from './tabs/Money';
import { Search } from './tabs/Search';
import { Track } from './tabs/Track';
import { Plan } from './tabs/Plan';
import { MapTab } from './tabs/MapTab';
import { Dedup } from './tabs/Dedup';
import { Update } from './tabs/Update';
import { Notes } from './tabs/Notes';
import { Sales } from './tabs/Sales';
import { Summary } from './tabs/Summary';
import { DealPanel } from './components/DealPanel';
import { SalesMessages } from './components/SalesToast';
import { PayGuardHost } from './components/PayChk';
import { AttachHost } from './components/AttachProvider';
import { AddCustomer, SendToTracker } from './components/AddCustomer';
import { AddPerson, People } from './tabs/People';
import { Users } from './tabs/Users';
import { News } from './tabs/News';
import { MasterPlan } from './tabs/MasterPlan';
import { HelpPage } from './tabs/Help';
import { AuthScreen, ChangePasswordDialog, LogoutDialog, ReLogin } from './components/Login';
import { MyPerms } from './components/MyPerms';
import { PhotoDialog } from './components/PhotoDialog';
import { Welcome } from './components/Welcome';
import { RequestDialog } from './components/RequestDialog';
import { NotifySettings } from './components/NotifySettings';
import { QtCheckSheet } from './components/QtCheckSheet';
import { JointDialogs } from './components/JointQt';
import { ExpDialogHost } from './components/ExpCard';
import { commitFocus } from './components/useDialog';
import { isChkF } from './lib/payCheck';
import { docById, parseGo } from './lib/notify';
import { planDayLink } from './lib/planCal';
import { ns } from './lib/uat';
import { BottomBar, SectionTabs } from './components/Sections';
import { SysSplash, modOf } from './components/SysSplash';

/** A link from an e-mail (#go=…) waiting to be opened: kept through signing in, in this tab only. */
const GO_KEY = ns('gcc-go');
const goRead = (): (ReturnType<typeof parseGo> & { t: number }) | null => {
  try {
    return JSON.parse(sessionStorage.getItem(GO_KEY) || 'null');
  } catch {
    return null;
  }
};
const goDone = () => {
  try {
    sessionStorage.removeItem(GO_KEY);
  } catch {
    /* ignore */
  }
};

function Loading({ msg }: { msg: string }) {
  const sk = { height: 120, borderRadius: 'var(--r-card)', background: '#E9EDF6' };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }} aria-busy="true">
      <span style={{ fontSize: 14, color: 'var(--ink-2)' }}>{msg}</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 16 }}>
        <div style={{ ...sk, background: 'var(--hero)', opacity: 0.25 }} /><div style={sk} /><div style={sk} /><div style={sk} />
      </div>
      <div style={{ height: 320, borderRadius: 'var(--r-card)', background: '#E9EDF6' }} />
    </div>
  );
}

export default function App() {
  const { engine: e, ui, set, go } = useApp();
  const version = useEngineVersion();
  const mobile = useMedia(MOBILE_NAV);
  const wide = useMedia(WIDE_NAV);
  // wide screens keep the full menu docked unless folded to the icon rail (remembered per browser)
  const [pinned, setPinned] = useState(() => prefs.getRaw(PREF.nav) !== 'rail');
  const docked = !mobile && wide && pinned;
  const [navOpen, setNavOpen] = useState(false); // full menu slid out (over the icon rail; phones: drawer)
  const open = navOpen && !docked;
  // a slid-out menu doesn't survive a change of layout (it would reappear when coming back)
  useEffect(() => setNavOpen(false), [mobile, wide]);
  const closeNav = useCallback(() => setNavOpen(false), []);
  // the greeting is owed once for each sign-in on this page (engine.ts hellos; components/Welcome.tsx)
  const [greeted, setGreeted] = useState(0);
  const toggleNav = useCallback(() => {
    if (!wide || mobile) return setNavOpen((o) => !o);
    setNavOpen(false);
    setPinned((p) => {
      prefs.set(PREF.nav, p ? 'rail' : 'dock');
      return !p;
    });
  }, [wide, mobile]);

  useEffect(() => {
    e.load(); // (already started by main.tsx, so a gate is there from the first frame)
    // a team that signs in: the sign-in screen shows while this browser's data loads behind it
    if (e.auth) e.emit();
    return () => e.dispose();
  }, [e]);

  // invite link: #team=<web-app url> → a team with accounts shows its sign-in (or first-admin setup);
  // a team-code team prefills the team-sync card on the update tab, as before.
  // Only Apps Script web-app URLs are accepted, so a forged link can't collect the team code; a site
  // with a home team takes only that team's link (it belongs to one team).
  const [invited, setInvited] = useState(false);
  useEffect(() => {
    const onHash = () => {
      const m = /^#team=(.+)$/.exec(window.location.hash);
      if (!m) return;
      let url = '';
      try {
        url = decodeURIComponent(m[1]).trim();
      } catch {
        /* ignore */
      }
      history.replaceState(null, '', window.location.pathname + window.location.search);
      if (!isTeamUrl(url) || e.foreign(url)) return;
      setInvited(true);
      e.teamOpen(url).then((m) => {
        // the team's part of that page: its team-code form or, on a team already, why the link failed
        if (m === 'legacy' || m === '') set({ tab: 'update', sel: null, updAt: 'team-sync' });
      });
    };
    onHash();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [e, set]);

  // links in the notification e-mails: #go=qt&doc=…&s=… (a quotation to check), #go=deal&id=…, #go=plan&d=…,
  // #go=notify, #go=reqs (an admin's waiting permission requests), #go=cash&m=… (lib/notify.ts parseGo). The link is kept through signing in (this tab's
  // sessionStorage), then opened once its record is here (or a sync round found nothing); the hash is cleared.
  // It carries no authority: the check itself needs a signed-in checker.
  const [goN, setGoN] = useState(0);
  useEffect(() => {
    const onHash = () => {
      const g = parseGo(window.location.hash);
      if (!g) return;
      history.replaceState(null, '', window.location.pathname + window.location.search);
      try {
        sessionStorage.setItem(GO_KEY, JSON.stringify({ ...g, t: Date.now() }));
      } catch {
        /* ignore: opened only now */
      }
      setGoN((n) => n + 1);
    };
    onHash();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    if (!e.ready || e.auth) return; // signed out, expired, setting a password: the link waits
    const g = goRead();
    if (!g) return;
    // a sync round ended after the link came: what is not here by now is not on the team either
    const synced = !e.teamCfg || (!!e.team.last && Date.parse(e.team.last) > g.t);
    const say = (text: string) => set((s) => ({ slToast: { text, ms: 6000, n: (s.slToast?.n || 0) + 1 } }));
    if (g.go === 'qt' || g.go === 'deal') {
      const doc = g.go === 'qt' ? docById(e.sales, g.doc) : undefined;
      const deal = g.go === 'qt' ? doc?.deal : g.id;
      if (deal && e.sales.deals[deal]) {
        goDone();
        set({ deal: e.can('view.sales') ? deal : null, ...(doc ? { qtCheck: doc.id, qtSig: g.go === 'qt' ? g.s : '' } : {}) });
      } else if (synced) {
        goDone();
        say(g.go === 'qt' ? 'ไม่พบใบเสนอราคาจากลิงก์ในอีเมล อาจถูกลบหรือแนบฉบับใหม่แล้ว' : 'ไม่พบงานจากลิงก์ในอีเมล อาจถูกลบไปแล้ว');
      }
      return;
    }
    goDone();
    // a day from an e-mail opens with every customer and type shown (no legend filter left from before)
    if (g.go === 'plan') go('plan', g.d ? planDayLink(g.d) : {});
    else if (g.go === 'notify') e.session && set({ acctDlg: 'notify' });
    else if (g.go === 'reqs') e.can('set.users') && go('users', { usersSec: 'req' });
    // a month of the accounting check (#go=cash&m=2026-10&f=wait): its year, the month open, the filter
    else if (g.go === 'cash') go('sales', { slView: 'cash', ...(g.m ? { slYear: String(+g.m.slice(0, 4) + 543), slChkM: +g.m.slice(5, 7) - 1, slCashShow: '' } : {}), ...(isChkF(g.f) ? { slChkF: g.f } : {}) });
  }, [e, version, goN, set, go]);

  // Escape closes the top layer only. The field being typed in is blurred first: the deal panel's
  // fields save when they lose focus, and closing without a blur would drop what was typed.
  const uiRef = useRef(ui);
  uiRef.current = ui;
  useEffect(() => {
    const kd = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      const s = uiRef.current;
      const p = s.sched ? { sched: null } : s.addCust ? { addCust: null } : s.addPerson ? { addPerson: null } : s.sendIds ? { sendIds: null } : s.sel != null ? { sel: null } : s.deal ? { deal: null } : null;
      if (!p) return;
      commitFocus();
      set(p);
    };
    document.addEventListener('keydown', kd);
    return () => document.removeEventListener('keydown', kd);
  }, [set]);

  // the home team uses the team code and this browser has not joined it: its code form, on the update tab
  const joinHome = !!e.homeTeam && e.teamJoinUrl === e.homeTeam && !e.teamCfg && !e.auth;
  useEffect(() => {
    if (joinHome) set({ tab: 'update', sel: null });
  }, [joinHome, set]);

  const ready = e.ready;
  const auth = e.auth;
  const gate = auth === 'connect' || auth === 'login' || auth === 'setup' || auth === 'change' || auth === 'disabled';
  // once loaded, Page Down / Space scroll the page straight away (on desktop the content scrolls inside
  // the window, so it must hold the focus rather than the document)
  useEffect(() => {
    if (ready && !gate && !mobile && document.activeElement === document.body) document.getElementById('scroller')?.focus({ preventScroll: true });
  }, [ready, mobile, gate]);
  // a page this account may not open (ผู้ใช้และสิทธิ์ without managing users, Sales Tracker without ดู Sales
  // Tracker, …: lib/caps.ts) gives way to the overview, which every account has
  const allowed = pageOk(e, ui.tab);
  useEffect(() => {
    if (ready && !auth && !allowed) set({ tab: 'overview' });
  }, [ready, auth, allowed, set]);
  // account dialogs belong to the session they were opened in; the expired sign-in comes back for a new expiry
  useEffect(() => {
    if (auth && auth !== 'expired' && ui.acctDlg) set({ acctDlg: '' });
    if (auth !== 'expired' && ui.hideRelogin) set({ hideRelogin: false });
  }, [auth, ui.acctDlg, ui.hideRelogin, set]);

  // checking the home team, signed out, first-admin setup, a password to set, account disabled: a
  // screen instead of the app (the data keeps loading behind it, so the app is there right after signing in)
  // the system open (lib/systems.ts, lib/uat.ts SYSTEMS_ON): its menu beside the page (หน้าแรก and Master Plan have none), its colour
  // (the canvas behind the window too: on the root)
  const sys = SYSTEMS_ON ? ui.sys : 'sales';
  const side = !noMenu(sys);
  // (as it renders, so a change of system cross-fades with its colours: components/motion.ts crossFade)
  useLayoutEffect(() => {
    if (!SYSTEMS_ON) return;
    document.documentElement.dataset.sys = sys;
  }, [sys]);
  // the browser tab names the module open (components/Sidebar.tsx docTitle); the sign-in screens, the company's systems
  useEffect(() => {
    document.title = docTitle(sys, ui.tab, gate);
  }, [sys, ui.tab, gate]);

  // phones: the menu at the foot of the screen (components/Sections.tsx); the portal's only where the systems are (lib/uat.ts)
  const bar = mobile && (side || SYSTEMS_ON);
  if (gate) return <AuthScreen invited={invited} />;
  return (
    <div className={'shell' + (docked && side ? ' docked' : '') + (side ? '' : ' noside') + (bar ? ' has-bar' : '')}>
      <div className="frame">
        <TopBar navOpen={open} docked={docked} onMenu={() => setNavOpen(true)} onToggle={toggleNav} sys={sys} burger={!bar} />
        <div className="frame-body">
          {side && <Sidebar open={open} docked={docked} mobile={mobile} onClose={closeNav} sys={sys} />}
          <div className="content" id="scroller" tabIndex={-1} role="region" aria-labelledby="page-title">
            <Banners />
            {ready && sys === 'sales' && <SectionTabs />}
            {/* a new page fades in (keyed by the tab, so each switch plays it once); the help center needs
                no data, so it shows (and stays, with what is open in it) while the data loads */}
            <main className="main page-in" key={ready || ui.tab === 'help' || ui.tab === 'news' ? ui.tab : 'loading'}>
              {!ready && ui.tab !== 'help' && ui.tab !== 'news' && <Loading msg={e.loadMsg} />}
              <ErrorBoundary resetKey={ui.tab}>
                {ready && allowed && ui.tab === 'home' && <Home />}
                {ready && allowed && ui.tab === 'consult' && <Consult />}
                {ready && allowed && ui.tab === 'event' && <Event />}
                {ready && allowed && ui.tab === 'money' && <Money />}
                {ready && (ui.tab === 'overview' || !allowed) && <Overview />}
                {ready && allowed && ui.tab === 'exec' && <Summary />}
                {ready && allowed && ui.tab === 'sales' && <Sales />}
                {ready && allowed && ui.tab === 'people' && <People />}
                {ready && ui.tab === 'search' && <Search />}
                {ready && ui.tab === 'track' && <Track />}
                {ready && allowed && ui.tab === 'plan' && <Plan />}
                {ready && ui.tab === 'map' && <MapTab />}
                {ready && ui.tab === 'dedup' && <Dedup />}
                {ready && ui.tab === 'update' && <Update />}
                {ready && ui.tab === 'notes' && <Notes />}
                {ready && allowed && ui.tab === 'users' && <Users />}
                {ready && allowed && ui.tab === 'mp' && <MasterPlan />}
                {ui.tab === 'news' && <News />}
                {ui.tab === 'help' && <HelpPage />}
              </ErrorBoundary>
            </main>
          </div>
        </div>
        {bar && <BottomBar sys={sys} menuOpen={open} onMenu={() => setNavOpen(true)} />}
      </div>
      {/* the GCC mark for a moment when the window moves to another system (components/SysSplash.tsx) */}
      {SYSTEMS_ON && <SysSplash mod={modOf(ui.tab, sys)} />}
      {ready && ui.deal && e.can('view.sales') && (
        <ErrorBoundary resetKey={ui.deal}>
          <DealPanel />
        </ErrorBoundary>
      )}
      {/* the Sales Tracker's messages and its closing question, over the table and the deal panel alike */}
      {ready && <SalesMessages />}
      {/* one file picker and the attach dialog for every attach button (components/AttachProvider) */}
      {ready && <AttachHost />}
      {/* the question before money accounting checked is changed (the panel, the table, the editors); after the attach
          dialog, which asks it on saving: it stands over that dialog */}
      {ready && <PayGuardHost />}
      {ready && ui.sel != null && (
        <ErrorBoundary resetKey={String(ui.sel)}>
          <CompanyDrawer />
        </ErrorBoundary>
      )}
      {ready && ui.addCust && (
        <ErrorBoundary resetKey="addCust">
          <AddCustomer />
        </ErrorBoundary>
      )}
      {ready && ui.addPerson && (
        <ErrorBoundary resetKey="addPerson">
          <AddPerson />
        </ErrorBoundary>
      )}
      {ready && ui.sendIds && (
        <ErrorBoundary resetKey="send">
          <SendToTracker />
        </ErrorBoundary>
      )}
      {ready && ui.sched && (
        <ErrorBoundary resetKey="sched">
          <ScheduleModal />
        </ErrorBoundary>
      )}
      {e.session && ui.acctDlg === 'passwd' && <ChangePasswordDialog onClose={() => set({ acctDlg: '' })} />}
      {e.session && ui.acctDlg === 'logout' && <LogoutDialog onClose={() => set({ acctDlg: '' })} />}
      {e.session && ui.acctDlg === 'photo' && <PhotoDialog onClose={() => set({ acctDlg: '' })} />}
      {e.session && ui.acctDlg === 'perms' && <MyPerms onClose={() => set({ acctDlg: '' })} />}
      {e.session && ui.acctDlg === 'request' && <RequestDialog key={ui.reqInit?.k || ''} onClose={() => set({ acctDlg: '', reqInit: null })} />}
      {e.session && ui.acctDlg === 'notify' && <NotifySettings onClose={() => set({ acctDlg: '' })} />}
      {/* the quotation check, over the deal panel (from its card, the bell or an e-mail link) */}
      {ready && ui.qtCheck && (
        <ErrorBoundary resetKey={'qt' + ui.qtCheck}>
          <QtCheckSheet />
        </ErrorBoundary>
      )}
      {/* a joint quotation's dialogs: make one, change its companies, close it (over the table and the panel) */}
      {ready && ui.jqDlg && (
        <ErrorBoundary resetKey="jq">
          <JointDialogs />
        </ErrorBoundary>
      )}
      {/* ค่าใช้จ่ายของงาน: the dialog that records one (the panel, the table's menu, the phone card) */}
      {ready && e.can('view.exp') && (
        <ErrorBoundary resetKey="exp">
          <ExpDialogHost />
        </ErrorBoundary>
      )}
      {/* just signed in: the greeting, typed over the page while it gets ready underneath */}
      {ready && !auth && e.hellos > greeted && <Welcome key={e.hellos} name={e.me()} photo={e.photo} busy={() => !!goRead()} onDone={() => setGreeted(e.hellos)} />}
      {/* the session ended: sign in again over the app (open panels and typed text stay) */}
      {auth === 'expired' && !ui.hideRelogin && <ReLogin onClose={() => set({ hideRelogin: true })} />}
    </div>
  );
}
