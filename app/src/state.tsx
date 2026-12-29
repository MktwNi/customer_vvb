import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { GccEngine } from './lib/engine';
import type { FeedKey, StageKey } from './lib/types';
import type { PlanSrc } from './lib/planList';
import type { RecvUndo } from './lib/attachPlan';
import type { PlanOpen } from './lib/planPays';
import type { StUndo, WaitUndo } from './lib/custStatus';
import { groupKeyOf } from './lib/statusGroups';
import { todayISO } from './lib/format';
import { EMPTY_FILTERS, type Filters } from './lib/search';
import { prefs, PREF } from './lib/storage';
import { beYear, type ActType, type SalesFilter } from './lib/sales';
import type { OwedKind } from './lib/owed';
import { withoutDate } from './lib/salesUi';
import { SYSTEMS_ON } from './lib/uat';
import { CS_PAGES, EV_PAGES, sysOf, type CsPage, type EvPage, type EvTab, type SysKey } from './lib/systems';

export type Tab = 'home' | 'consult' | 'event' | 'money' | 'overview' | 'exec' | 'sales' | 'people' | 'search' | 'track' | 'plan' | 'map' | 'dedup' | 'update' | 'notes' | 'users' | 'mp' | 'news' | 'help';
export type DetailTab = 'info' | 'cfo' | 'src' | 'crm';
/** `pid`: made from a person's page (the appointment is with them). `stay`: made from the search page's
 *  selection: saving stays on that page and says what was made (with a link to แผนติดต่อ). */
export interface SchedReq { ids: number[]; taskId?: string; pid?: string; stay?: boolean }

export interface UIState {
  tab: Tab;
  /** The system open (lib/systems.ts; lib/uat.ts SYSTEMS_ON): where มีอะไรใหม่ and คู่มือ open, which menu is beside the page. */
  sys: SysKey;
  /** งานที่ปรึกษา: its page, the project open on โครงการ, and เพิ่มโครงการ open ('' typed in, else the Sales Tracker
   *  job it starts from). */
  csPage: CsPage; csProj: string | null; csAdd: string | null;
  /** คอร์สอบรม & Event: its page, the course run open on รุ่นอบรม, that run's tab, and สร้างรุ่นใหม่ open. */
  evPage: EvPage; evBatch: string | null; evTab: EvTab; evAdd: boolean;
  /** The job whose YES this user just recorded and that lacks documents (components/WonDocs.tsx WonDialog). */
  wonDlg: string | null;
  f: Filters;
  page: number;
  sel: number | null;
  dTab: DetailTab;
  sched: SchedReq | null;
  // CFO dashboard cross-filter (Track tab)
  oInd: string; oProv: string; oExpM: string; oFy: string; oSt: string;
  // Plan tab
  /** `plFeed`: where "รายชื่อที่ต้องติดต่อ" comes from (lib/planList.ts planSrc reads it; a registry feed key
   *  left from before is read as the default). */
  calM: string; calDay: string; plFeed: PlanSrc | FeedKey; plStage: StageKey | ''; plOwner: string; perDay: number; picked: Record<number, 1>; plLim: number;
  /** The one customer the calendar shows (its ckey, lib/custColor.ts), pressed in "ลูกค้าในเดือนนี้"; '' = all. */
  plCust: string;
  /** "แยกสีตาม": the calendar's colours by customer (as always) or by service type (lib/svcType.ts); kept in
   *  this browser with the tab. `plOnlyT`: the one type the calendar shows, pressed in "ประเภทบริการในเดือนนี้"
   *  ('' = all); `plTypes`: the contact list's ประเภทบริการ filter (type ids; none = every row). */
  plColor: 'cust' | 'type'; plOnlyT: string; plTypes: string[];
  // Dedup tab
  ddF: 'pending' | 'auto' | 'decided' | 'all'; ddPage: number;
  // Sales Tracker
  /** การเงินรวม's tab (tabs/Money.tsx): the summary, or Cashflow (moved here from the Sales Tracker, owner Dec 2569). */
  mnTab: 'sum' | 'cash';
  slView: 'table' | 'wait' | 'cash' | 'closed' | 'log'; slYear: string; slF: Omit<SalesFilter, 'year'>; slCollapsed: Record<string, 1>;
  /** The tab Waiting (tabs/SalesWait.tsx): the place of its wave that was pressed (lib/waitList.ts: 'due', "2027-01", 'later',
   *  'none'; '' none yet), and whom it lists: everyone, those Waiting, the finished jobs to ask again. `slWaitAt`: the
   *  customer it is being opened for, to be in sight there. */
  slWait: string; slWaitKind: '' | 'wait' | 'again'; slWaitAt: string;
  /** How the table counts money ("นับยอด"): by the deal's year (as always) or "เงินเข้าตามปี" (each
   *  installment in the year it is received or due). The Cashflow tab: months or quarters, the bar picked
   *  (its month or quarter; null = the whole year), the card picked (the list shows only that money), and
   *  its own filter row. This browser only, never synced. */
  slLens: 'deal' | 'cash'; slCashMode: 'm' | 'q'; slCashPick: number | null; slCashShow: '' | 'got' | 'owed' | 'late' | 'undated' | 'noday'; slCashF: Omit<SalesFilter, 'year'>;
  /** What of slYear ค้างรับรายลูกค้า shows (components/OwedPanel.tsx): what is due in one month ("2027-02"), one kind of it
   *  (lib/owed.ts OwedKind), '' all of it; and the job open in it, '' its first one (on a phone none). */
  slOwedM: string;
  slOwedTab: OwedKind | '';
  slOwedJob: string;
  /** The Cashflow CSV dialog is open (from its list or the ⋯ menu). */
  slCashCsv: boolean;
  /** The month check under the Cashflow chart (lib/payCheck.ts): the month open (0–11 of the shown year),
   *  'y' the whole year, null = the default (this month in this year, else the first month with money);
   *  and its filter chip. This browser only. */
  slChkM: number | 'y' | null; slChkF: 'all' | 'wait' | 'ok' | 'back' | 'owed' | 'late';
  /** The month check's side for those who see job expenses: money in (เงินเข้า) or money out (เงินออก,
   *  lib/expenseMoney.ts), and the out side's filter chip. This browser only. */
  slChkSide: 'in' | 'out'; slXchkF: 'all' | 'wait' | 'ok' | 'back' | 'owed';
  /** Deals whose stages are open under their row; deals whose done stages are unfolded ("แสดง"); the
   *  one stage editor open in the table. This browser only, never synced. */
  slOpen: Record<string, 1>; slShowAll: Record<string, 1>;
  /** The joint cases folded among the closed jobs: "what is searched for|its header's id", so a new search shows what it finds in them. */
  slCaseFold: Record<string, 1>;
  /** The editor open in the table / phone card: a stage's date and note, or (`act`) a new contact record at that stage. */
  slEdit: { id: string; stage: string; act?: 1 } | null;
  /** The one message at the bottom of the screen (saved, "ปิดงานเลยไหม?", moved to ปิดงาน). */
  slToast: SalesToast | null;
  /** The deal the closing prompt is about (its panel's closing card asks too); the deal asked about
   *  before closing it unfinished. */
  slPrompt: string | null; slConfirm: string | null;
  /** Open deal panel (deal id). */
  deal: string | null;
  /** The deal panel opened at its payment plan: the editor, or the form for the money of one installment. */
  dpPlan: PlanOpen;
  /** "Add a customer by hand" dialog: open, and whether to also start a deal in the tracker. */
  addCust: { deal: boolean; section?: string; name?: string; link?: string; edit?: number } | null;
  /** "Send to Sales Tracker" dialog for these company ids. */
  sendIds: number[] | null;
  /** That dialog was opened from the search page's selection: sending stays there and says what was sent
   *  (with a link to the table) instead of opening the Sales Tracker. Set together with sendIds only. */
  sendStay: boolean;
  /** That dialog holds the first TRACKER_MAX of the followed companies (lib/bulk.ts followedBatch): how many
   *  more are left for the next send (0: none). Set together with sendIds only. */
  sendMore: number;
  /** That dialog was opened from a person's page (ผู้ติดต่อ): the deal it makes has that person as its contact.
   *  Set together with sendIds only. */
  sendPid: string;
  /** One-line result shown at the top of the Sales Tracker (e.g. after sending companies to it). */
  slNote: string;
  /** People (ผู้ติดต่อ): the person whose page is open, list search / view / page. */
  person: string | null; pQ: string; pView: 'all' | 'mine' | 'left'; pPage: number;
  /** "Add a person" dialog (at this company when `gid` is set; `company`: a name, for a client not linked to
   *  one). `deal`: opened from a deal's contact card, the new person becomes that deal's contact (its main one in
   *  place of the one it has, with `main`). */
  addPerson: { gid?: number; company?: string; deal?: string; main?: boolean } | null;
  /** The record being worked on: open, or opened last (marked in its list so you keep your place). */
  last: { deal?: string; person?: string };
  /** Account dialog open over the app (team accounts): change password, sign out, รูปโปรไฟล์, สิทธิ์ของฉัน, or
   *  ขอเปลี่ยนสิทธิ์ (`reqInit`: what it opens with — the pending request to look at, or a new one). */
  acctDlg: '' | 'passwd' | 'logout' | 'photo' | 'perms' | 'request' | 'notify';
  reqInit: { k: 'role' | 'caps' } | null;
  /** ผู้ใช้และสิทธิ์: the section open (บัญชีผู้ใช้, บทบาทและสิทธิ์, คำขอสิทธิ์, การแจ้งเตือน). */
  usersSec: 'acc' | 'roles' | 'req' | 'notify';
  /** อัปเดตข้อมูล: the part of the page to land on, opened (a link about it was pressed); '' once it has (tabs/Update.tsx). */
  updAt: '' | 'team-sync' | 'team-names';
  /** The "session expired" sign-in was put aside (the team chip brings it back). */
  hideRelogin: boolean;
  /** The bell's list is open (top bar). */
  bell: boolean;
  /** The quotation check sheet open over the deal panel (the document's id); `qtSig` the signature of the
   *  e-mail link it was opened from (passed on to the script, '' = opened in the app). */
  qtCheck: string | null;
  qtSig: string;
  /** A joint quotation's dialog (components/JointQt.tsx): make one (`from`: "รวมเป็นใบเสนอราคาร่วม" from that
   *  deal's quotation; `section`: the หมวด it starts in), change its companies, or close it. */
  jqDlg: { k: 'new'; from?: string; section?: string } | { k: 'members'; hid: string } | { k: 'close'; hid: string } | null;
  /** The new-cycle dialog (components/CycleDialog.tsx) for this closed job (its id; a joint quotation's: its payer's), or null; the contact it came of,
   *  made just now ("ติดต่อแล้ว" in the tab Waiting), saved with it. */
  cycleDlg: string | null;
  cycleMet: { type: ActType; note: string; pid?: string } | null;
}

/** A button of the bottom message: what it does is named, the handler lives with the message's host
 *  (components/SalesToast.tsx). */
export interface ToastAct {
  label: string;
  act: 'close' | 'dismiss' | 'closedTab' | 'undo' | 'plan' | 'qtUndo' | 'jqUndo' | 'payUndo' | 'expUndo' | 'notify' | 'goTrack' | 'goSales' | 'goPlan' | 'sendUndo' | 'recvEdit' | 'recvUndo' | 'refollow' | 'stUndo' | 'waitUndo' | 'goWait';
  deal?: string; primary?: boolean; /** qtUndo: the document (`deal/docId`); sendUndo: the send (engine.lastSent.k); recvEdit / recvUndo: the installment */ k?: string;
  /** recvUndo: what the one tap changed, put back as it was (lib/attachPlan undoReceive); recvEdit: whose money is to be put right */
  recv?: RecvUndo;
  /** stUndo: what a status pick wrote, put back as it was (engine undoCustStatus) */
  st?: StUndo;
  /** waitUndo: what the tab Waiting wrote, for one customer or several, put back as it was (engine undoWait) */
  wait?: WaitUndo;
  /** goSales: the table's year; goPlan: the day the calendar opens at; goWait: the day the tab Waiting opens at */
  year?: string; day?: string;
  /** refollow: the companies a bulk unfollow took off (their ids), put back by เลิกทำ */
  ids?: number[];
}
export interface SalesToast { text: string; acts?: ToastAct[]; /** gone after this long; 0 = until acted on */ ms: number; /** a new message restarts its timer */ n: number }

// 'users' is kept too: App shows the overview instead when this browser isn't signed in as an admin
// 'home' (หน้าแรก, tabs/Home.tsx) and 'consult' (งานที่ปรึกษา, tabs/Consult.tsx) are there only with the systems on (lib/uat.ts SYSTEMS_ON)
const TAB_KEYS: Tab[] = [...(SYSTEMS_ON ? (['home', 'consult', 'event', 'mp', 'money'] as Tab[]) : []), 'overview', 'exec', 'sales', 'people', 'search', 'track', 'plan', 'map', 'dedup', 'update', 'notes', 'users', 'news', 'help'];

const initial = (): UIState => {
  const s = prefs.get<{ tab?: unknown; view?: unknown; plColor?: unknown; sys?: unknown; csPage?: unknown; evPage?: unknown } | null>(PREF.ui, {}) || {};
  const tab = TAB_KEYS.includes(s.tab as Tab) ? (s.tab as Tab) : SYSTEMS_ON ? 'home' : 'overview';
  const sys0: SysKey = s.sys === 'consult' || s.sys === 'portal' || s.sys === 'event' ? s.sys : 'sales';
  const view = s.view === 'cert' ? 'cert' : 'co';
  return {
    tab,
    sys: sysOf(tab, sys0),
    csPage: CS_PAGES.includes(s.csPage as CsPage) ? (s.csPage as CsPage) : 'dash', csProj: null, csAdd: null, wonDlg: null,
    evPage: EV_PAGES.includes(s.evPage as EvPage) ? (s.evPage as EvPage) : 'dash', evBatch: null, evTab: 'ov', evAdd: false,
    f: { ...EMPTY_FILTERS, view, sort: view === 'cert' ? 'ap' : 'default' },
    page: 0, sel: null, dTab: 'info', sched: null,
    oInd: '', oProv: '', oExpM: '', oFy: '', oSt: '',
    calM: '', calDay: '', plFeed: 'all', plStage: '', plOwner: '', perDay: 5, picked: {}, plLim: 60, plCust: '',
    plColor: s.plColor === 'type' ? 'type' : 'cust', plOnlyT: '', plTypes: [],
    ddF: 'pending', ddPage: 0,
    mnTab: 'sum', slView: 'table', slYear: beYear(), slF: {}, slWait: '', slWaitKind: '', slWaitAt: '', slCollapsed: {}, slOpen: {}, slShowAll: {}, slCaseFold: {}, slEdit: null, slToast: null, slPrompt: null, slConfirm: null,
    slLens: 'deal', slCashMode: 'm', slCashPick: null, slCashShow: '', slCashF: {}, slOwedM: '', slOwedTab: '', slOwedJob: '', slCashCsv: false, slChkM: null, slChkF: 'all', slChkSide: 'in', slXchkF: 'all',
    deal: null, dpPlan: '', addCust: null, sendIds: null, sendStay: false, sendMore: 0, sendPid: '', slNote: '',
    person: null, pQ: '', pView: 'all', pPage: 0, addPerson: null, last: {}, acctDlg: '', reqInit: null, usersSec: 'acc', updAt: '', hideRelogin: false,
    bell: false, qtCheck: null, qtSig: '', jqDlg: null, cycleDlg: null, cycleMet: null,
  };
};

interface Ctx {
  engine: GccEngine;
  ui: UIState;
  set: (p: Partial<UIState> | ((s: UIState) => Partial<UIState>)) => void;
  /** Switch tab (scrolls to top). */
  go: (tab: Tab, p?: Partial<UIState>) => void;
  /** Apply search filters and jump to the search tab (page reset). */
  setF: (p: Partial<Filters>) => void;
  open: (id: number) => void;
  openSched: (o: SchedReq) => void;
  /** Change the reference date / soon window (recalculates everything, back to page 1). */
  setRef: (ref?: string | null, win?: number | null) => void;
}
const AppCtx = createContext<Ctx | null>(null);

/** Back to the top of the page: the content scrolls inside the app window on desktop, with the page on phones. */
export function scrollTop() {
  window.scrollTo(0, 0);
  document.getElementById('scroller')?.scrollTo(0, 0);
}

export function AppProvider({ engine, children }: { engine: GccEngine; children: ReactNode }) {
  const [ui, setUi] = useState(initial);
  const set = useCallback<Ctx['set']>(
    (p) =>
      setUi((s) => {
        const patch = typeof p === 'function' ? p(s) : p;
        const n = { ...s, ...patch };
        // another page: the system it is in (มีอะไรใหม่ and คู่มือ stay in the one open)
        if (n.tab !== s.tab && !('sys' in patch)) n.sys = sysOf(n.tab, s.sys);
        // เพิ่มโครงการ is a panel of งานที่ปรึกษา: another page closes it
        if (n.tab !== s.tab && !('csAdd' in patch)) n.csAdd = null;
        // and สร้างรุ่นใหม่ of คอร์สอบรม
        if (n.tab !== s.tab && !('evAdd' in patch)) n.evAdd = false;
        // another deal (or none): its panel opens at the top, not at the plan editor of the last one
        if (n.deal !== s.deal && !('dpPlan' in patch)) n.dpPlan = '';
        // opening a deal or a person makes it the one marked in its list
        if (n.deal && n.deal !== s.deal) {
          n.last = { ...n.last, deal: n.deal };
          // from anywhere (dashboard, a person's or company's page): its folded group of the table unfolds
          const d = engine.sales.deals[n.deal], sec = d && groupKeyOf(engine.sales, d, todayISO());
          if (sec != null && n.slCollapsed[sec]) {
            n.slCollapsed = { ...n.slCollapsed };
            delete n.slCollapsed[sec];
          }
        }
        if (n.person && n.person !== s.person) n.last = { ...n.last, person: n.person };
        // the send dialog stays on the search page only when opened from there (sendStay with sendIds)
        if ('sendIds' in patch && !('sendStay' in patch)) n.sendStay = false;
        // …and says how many followed companies wait for the next send only when opened with that count
        if ('sendIds' in patch && !('sendMore' in patch)) n.sendMore = 0;
        // …and makes the deal's contact a person only when opened from that person's page
        if ('sendIds' in patch && !('sendPid' in patch)) n.sendPid = '';
        // another year of the tracker (the year picker, ส่งเข้า Sales Tracker, an import's "ดูตารางปี"): a date
        // range goes back to the whole year, the other filters stay (filters spec §7.6)
        if (n.slYear !== s.slYear) n.slF = withoutDate(n.slF);
        // a picked month or quarter of Cashflow is about the old year (owner, 29 Dec 2569, of the table of what is owed:
        // "เลือกปี 2572 แต่ข้อมูลยังเป็น 2570")
        if (n.slYear !== s.slYear && !('slCashPick' in patch)) n.slCashPick = null;
        if (n.slYear !== s.slYear && !('slChkM' in patch)) n.slChkM = null;
        if (n.slYear !== s.slYear) for (const k of ['slOwedM', 'slOwedTab', 'slOwedJob'] as const) if (!(k in patch)) n[k] = '';
        return n;
      }),
    [engine],
  );
  useEffect(() => prefs.set(PREF.ui, { tab: ui.tab, view: ui.f.view, plColor: ui.plColor, sys: ui.sys, csPage: ui.csPage, evPage: ui.evPage }), [ui.tab, ui.f.view, ui.plColor, ui.sys, ui.csPage, ui.evPage]);
  const value = useMemo<Ctx>(() => ({
    engine, ui, set,
    go: (tab, p) => {
      set({ tab, ...(p || {}) });
      scrollTop();
      // the new page takes the keyboard: Page Down / Space scroll it (on desktop only the content scrolls)
      requestAnimationFrame(() => document.getElementById('scroller')?.focus({ preventScroll: true }));
    },
    setF: (p) => {
      set((s) => ({ f: { ...s.f, ...p }, page: 0, tab: 'search' }));
      scrollTop();
    },
    open: (id) => {
      const c = engine.company(id);
      if (c) set({ sel: c.id, dTab: 'info' });
    },
    openSched: (o) => set({ sched: o }),
    setRef: (ref, win) => {
      engine.setRef(ref, win);
      set({ page: 0 });
    },
  }), [engine, ui, set]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside AppProvider');
  return c;
}
/** Re-render on any engine change; returns the engine version (use it as a memo key). */
export function useEngineVersion() {
  const { engine } = useApp();
  // (the server snapshot too: a page rendered to markup in a test reads the same version)
  return useSyncExternalStore(engine.subscribe, engine.getVersion, engine.getVersion);
}
export function useNarrow(px = 760) {
  const [n, setN] = useState(() => typeof window !== 'undefined' && window.innerWidth < px);
  useEffect(() => {
    const f = () => setN(window.innerWidth < px);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, [px]);
  return n;
}
