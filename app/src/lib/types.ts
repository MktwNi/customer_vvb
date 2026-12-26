export type CfoStatus = 'active' | 'soon' | 'expired' | 'unknown' | 'none';
export type CertStatus = Exclude<CfoStatus, 'none'>;
export type StageKey = 'none' | 'contacted' | 'interested' | 'proposal' | 'won' | 'lost';
export type TaskType = 'call' | 'email' | 'meet' | 'follow';
export type FeedKey = 'watch' | 'cfoSoon' | 'cfoExp' | 'giSoon' | 'giDown' | 'newFac' | 'setNew' | 'noContact';

export interface Dicts {
  type: string[]; prov: string[]; ind: string[]; tgt: string[]; cfo: string[]; ct: string[]; match: string[];
}
export interface CertDicts { ind: string[]; size: string[]; prov: string[]; fy: string[] }

/** One row of the company register (gcc.json `rows`, positional — see COLS in core.ts). */
export type BaseRow = unknown[];

export interface Dataset {
  asOf: string;
  dicts: Dicts;
  rows: BaseRow[];
  cdicts: CertDicts;
  certs: unknown[];
  source: 'file' | 'upload';
  fileName?: string;
  uploadedAt?: string;
}

/** A raw register row decoded into named fields. */
export interface RawCompany {
  id: number; name: string; jur: string; type: number; prov: number; addr: string; ind: number; biz: string;
  src: number; tgt: number; cfo: number; cfoN: number | null; cfoEx: string;
  giNow: number | null; giMax: number | null; giUntil: string; newYm: string; invest: number | null; fac: number | null;
  set: string; mkt: string; phone: string; email: string; web: string; ct: number; match: number;
  ids: number[];
  merged?: boolean;
}

/** A company's contacts as the team keeps them, over the registry's own. */
export interface ContactEdit {
  phone: string; email: string; web: string; note: string; at: string;
  /** a LINE id ("@…") or link, and a Facebook or Instagram page */
  line?: string; fb?: string;
  /** the last TGO file that added to it (lib/tgoFile.ts): the day its data was pulled, when it was saved, and where each
   *  number and address a file added was found. While no person has changed the record, `at` is that same moment. */
  file?: { d: string; at: string; src: Record<string, string> };
  /** what a person took out (phone and e-mail keys, "web", "line", "fb"): a file does not put it back */
  gone?: string[];
}
export type ContactForm = Pick<ContactEdit, 'phone' | 'email' | 'web' | 'note' | 'line' | 'fb'>;
export type TaskForm = Pick<Task, 'type' | 'date' | 'time' | 'note'>;

/** A customer added by hand (not in the registry files); shared with the team like other records. */
export interface CustomCo {
  id: number; name: string; jur: string; prov: string; ind: string; biz: string; addr: string;
  phone: string; email: string; web: string; contact: string; note: string; at: string; by: string;
}

/** A company after dedup + status calculation. Computed fields are filled by engine.recalc(). */
export interface Company extends RawCompany {
  cEdited?: ContactEdit;
  /** the registry's own phone, e-mail and web, while a contact record (cEdited) stands over them */
  reg?: { phone: string; email: string; web: string };
  // status (GCC.status)
  days: number | null;
  cfoSt: CfoStatus;
  giLive: number | null;
  giDays: number | null;
  hasPh: boolean;
  // engine.recalc
  code: string;
  hay: string;
  fl: Record<FeedKey, boolean>;
  rnd: string;
  rndKey: string;
  rndR: Round | null;
  rndLapse: number;
  rndIdeal: string | null;
}

export interface Cert {
  cid: number; gid: number; gid0: number; cert: string; org: string; branch: string; act: string;
  ind: number; size: number; addr: string; prov: number; provTxt?: string; indTxt?: string; sizeTxt?: string; fyTxt?: string; zip: string;
  ap: string; ex: string; fy: number; s1: number | null; s2: number | null; s3: number | null;
  phone: string; email: string; webId: string; note: string;
  tgo?: boolean;
  // engine.recalc
  days: number | null; st: CertStatus; bad: boolean; co: Company | undefined; isLatest: boolean;
  hay: string; provName: string; indName: string; apT: number; exM: string; yr: string; hasScope: boolean;
}

export interface DupGroup { key: string; ids: number[]; why: 'auto' | 'nojur' | 'diffjur' | 'phone'; state: 'merged' | 'merge' | 'split' | 'pending' }

export interface Built {
  D: Dicts; CD: CertDicts; companies: Company[]; byId: Map<number, Company>; rawById: Map<number, RawCompany>;
  alias: Map<number, number>; groups: DupGroup[]; certs: Cert[];
}

export interface RoundRaw { no: string; m1: string; ann: string; doc: string; docOff?: string; fee: string; dl: string; cer?: string; annNote?: string; feeNote?: string }
export interface Round extends RoundRaw { annT: number; docT: number }

/** `pid`: the person (ผู้ติดต่อ) it is with, when made from that person's page. */
export interface Task { id: string; gid: number; title: string; type: TaskType; date: string; time: string; note: string; done: boolean; pid?: string }
/** `pid`: the person (ผู้ติดต่อ) it is about; such entries without a company are kept under `p-<pid>`. */
export interface LogEntry { id?: string; at: string; by: string; type: string; text?: string; result?: string; pid?: string }
export type PersonRole = '' | 'decision' | 'influencer' | 'coordinator' | 'user';
/** A contact person at a customer company, shared with the team (see people.ts). */
export interface Person {
  id: string; name: string; nick: string; pos: string; dept: string; role: PersonRole;
  /** Company everyone has (registry or added by hand); null = only named in `company`. */
  gid: number | null; company: string;
  phone: string; email: string; line: string; owner: string; status: 'active' | 'left'; note: string;
  at: string; by: string; upAt: string; upBy: string;
  /** When `status` was last written (kept by older builds as a field they don't know): a merge's own ไม่อยู่แล้ว on a
   *  record that turns out not merged is told apart from one a person chose (engine mergeHeal). */
  stAt?: string;
}
export interface Crm {
  stages: Record<string, StageKey>;
  notes: Record<string, { at: string; text: string }[]>;
  tasks: Task[];
  watch: number[];
  owners: Record<string, string>;
  team: string[];
  log: Record<string, LogEntry[]>;
}

/** Per-source detail rows lazily loaded from data/gcc-detail/*.json (positional arrays). */
export interface Detail { t: { src: number; x: unknown[] }[]; g: { src: number; x: unknown[] }[]; f: { src: number; x: unknown[] }[]; s: { src: number; x: unknown[] }[] }

export interface MonEvent { t: string; id: number; at: string }
export interface MonitorCfg { snap: Record<string, string> | null; events: MonEvent[]; last: string | null; seenAt: string | null; notify: boolean }
/** `feed`: the CFO web app's link (Google Sheet feed); empty = read TGO's page through `proxy`. */
export interface SyncCfg { freq: 'open' | 'daily' | 'weekly' | 'off'; proxy: string; feed: string; autoApply: boolean; last?: string; lastMsg?: string; total?: number | null }
export interface SetSnap { syms: string[]; at: string; newSyms: Record<string, string> }
