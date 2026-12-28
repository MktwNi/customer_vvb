/**
 * All persistence goes through this module. Today everything lives in the
 * browser (IndexedDB for large/structured data, localStorage for small settings),
 * exactly like the design prototype. To move to a shared backend, replace the
 * implementations below — callers only use `kv` and `prefs`.
 */

import { ns } from './uat';

export interface KVStore {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  /** Delete every value whose key starts with `prefix`: all of them, or (refused) none. */
  delAll(prefix: string): Promise<void>;
  /** The keys that start with `prefix`. */
  keys(prefix: string): Promise<string[]>;
  /** Read-modify-write in a single transaction (safe across tabs). Returns the stored value. */
  update<T>(key: string, fn: (cur: T | null) => T): Promise<T>;
}

/** IndexedDB database/object-store names are kept identical to the prototype so existing browser data carries over
 *  (the UAT copy of the site has its own database, lib/uat.ts). */
function indexedDbStore(dbName = ns('gcc-registry'), store = 'kv'): KVStore {
  let p: Promise<IDBDatabase> | null = null;
  const db = () =>
    p ||
    (p = new Promise((res, rej) => {
      const r = indexedDB.open(dbName, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(store);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  const tx = <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest | void) =>
    db().then(
      (d) =>
        new Promise<T>((res, rej) => {
          const t = d.transaction(store, mode);
          const q = f(t.objectStore(store));
          t.oncomplete = () => res((q && q.result) as T);
          t.onerror = () => rej(t.error);
          // quota errors and similar abort the transaction without an error event
          t.onabort = () => rej(t.error || new DOMException('Transaction aborted', 'AbortError'));
        }),
    );
  return {
    get: <T>(k: string) => tx<T>('readonly', (s) => s.get(k)).then((v) => (v === undefined ? null : v)).catch(() => null),
    set: (k, v) => tx<void>('readwrite', (s) => s.put(v, k)),
    del: (k) => tx<void>('readwrite', (s) => s.delete(k)),
    delAll: (p) => tx<void>('readwrite', (s) => s.delete(IDBKeyRange.bound(p, p + '\uffff'))),
    keys: (p) => tx<string[]>('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(p, p + '\uffff'))),
    update: <T>(k: string, fn: (cur: T | null) => T) =>
      db().then(
        (d) =>
          new Promise<T>((res, rej) => {
            const t = d.transaction(store, 'readwrite');
            const os = t.objectStore(store);
            let next: T;
            const g = os.get(k);
            g.onsuccess = () => {
              try {
                next = fn(g.result === undefined ? null : (g.result as T));
                os.put(next, k);
              } catch (e) {
                rej(e);
                t.abort();
              }
            };
            t.oncomplete = () => res(next);
            t.onerror = () => rej(t.error);
            t.onabort = () => rej(t.error || new DOMException('Transaction aborted', 'AbortError'));
          }),
      ),
  };
}

/** In-memory store (no IndexedDB / tests — each call is an isolated "browser"). Values are
 *  copied in and out like IndexedDB does, so callers never share objects with the store. */
export function memoryStore(): KVStore {
  const m = new Map<string, unknown>();
  const out = <T>(k: string) => (m.has(k) ? (structuredClone(m.get(k)) as T) : null);
  return {
    get: async <T>(k: string) => out<T>(k),
    set: async (k, v) => void m.set(k, structuredClone(v)),
    del: async (k) => void m.delete(k),
    delAll: async (p) => [...m.keys()].forEach((k) => k.startsWith(p) && m.delete(k)),
    keys: async (p) => [...m.keys()].filter((k) => k.startsWith(p)),
    update: async <T>(k: string, fn: (cur: T | null) => T) => {
      const next = fn(out<T>(k));
      m.set(k, structuredClone(next));
      return next;
    },
  };
}

export const kv: KVStore = typeof indexedDB !== 'undefined' ? indexedDbStore() : memoryStore();

/** Small JSON settings in localStorage; every access is guarded (storage may be blocked). */
export const prefs = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  },
  getRaw(key: string): string {
    try {
      return localStorage.getItem(key) || '';
    } catch {
      return '';
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    } catch {
      /* ignore */
    }
  },
  del(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

/** localStorage keys (same as the prototype; the UAT copy prefixes them, lib/uat.ts). */
export const PREF = {
  ui: ns('gcc-ui'),
  me: ns('gcc-me'),
  monitor: ns('gcc-monitor'),
  sync: ns('gcc-tgo-sync'),
  team: ns('gcc-team-sync'),
  /** Web-app link of the last connected team sheet (its unsent changes move to the next link). */
  teamLast: ns('gcc-team-last'),
  /** The newest round of มีอะไรใหม่ this browser has opened (lib/whatsNew.ts): the menu says ใหม่ until then. */
  news: ns('gcc-news-seen'),
  /** 'rail' when the menu was folded to icons on a wide screen (default: docked open). */
  nav: ns('gcc-nav'),
  /** Contact persons from the Sales Tracker not to suggest again on this browser (ids): chosen "ไม่ต้อง". */
  peopleHide: ns('gcc-people-hide'),
  /** … and those deleted (here or by a teammate). */
  peopleGone: ns('gcc-people-gone'),
  /** Pairs of people said "ไม่ใช่คนเดียวกัน" on this browser (people.ts pairKey): not offered to merge again. */
  peopleNotDup: ns('gcc-people-notdup'),
  /** The account signed in on this browser (team accounts): {url, u, name, role, tok, exp, rm, mc}. */
  session: ns('gcc-team-session'),
  /** The last account that chose "จดจำฉัน" ({u, name}), offered on the login screen. */
  lastUser: ns('gcc-team-last-user'),
  /** Set when a sign-out wiped this browser's team data: other tabs reload. */
  wipe: ns('gcc-team-wipe'),
  /** The team script's notification state as last heard ({url, on, since}), so the quotation check shows
   *  from the first frame; and the bell's scope chosen here while the script has no notifications. */
  notify: ns('gcc-notify-live'),
  bellScope: ns('gcc-bell-scope'),
  /** What the team script said about the quotations this account attached or edited ({key: url|user, m:
   *  {docId: QtSent}}): the bell and the card say who was told, or why nobody was. */
  qtSent: ns('gcc-qt-sent'),
  /** The วิดีโอสอน clips watched on this browser (their numbers, lib/tutorials.ts): a ✓ in คู่มือการใช้งาน. */
  tutSeen: ns('gcc-tut-seen'),
} as const;
