import type { Cert, Company, FeedKey } from './types';
import type { GccEngine } from './engine';

/** Search-tab filters. '' = no filter. Selects hold dictionary indices as strings. The filters in MULTI hold one
 *  value, or several comma-joined (see joinVals). */
export interface Filters {
  view: 'co' | 'cert';
  q: string; tgt: string; src: string; ind: string; prov: string; type: string; cfo: string; gi: string; ph: string; inv: string;
  feed: FeedKey | ''; ym: string; rnd: string; stage: string; owner: string; sort: string;
  /** อีเมล: '1' a company the team has sent an e-mail (an e-mail contact is recorded, เสนอบริการ included), '0' none yet. */
  mail: string;
  // certificate-level filters set from the CFO dashboard
  expM: string; cInd: string; cFy: string; cProv: string;
}
/** The filters that take several values (ticks on the page): the rounds, the provinces and the industries. A row
 *  stays when its own is any of them. */
export const MULTI: ReadonlySet<keyof Filters> = new Set<keyof Filters>(['rnd', 'prov', 'ind']);
/** Their values are kept in one string, comma-joined: "6/2569,1/2570". One value is that value alone, which is how
 *  the other pages set a single round, province or industry. Neither round keys nor indices contain a comma. */
export const VAL_SEP = ',';
/** The values a filter string holds, spaces trimmed, empty ones dropped; '' holds none (no filter). */
export const splitVals = (s: string): readonly string[] => s.split(VAL_SEP).map((x) => x.trim()).filter(Boolean);
export const joinVals = (v: readonly string[]) => v.join(VAL_SEP);
export const EMPTY_FILTERS: Filters = {
  view: 'co', q: '', tgt: '', src: '', ind: '', prov: '', type: '', cfo: '', gi: '', ph: '', inv: '', feed: '', ym: '', rnd: '', stage: '', owner: '', mail: '', sort: 'default',
  expM: '', cInd: '', cFy: '', cProv: '',
};
/** Everything except view/sort — used by "ล้างตัวกรอง". */
export const CLEAR_FILTERS: Partial<Filters> = {
  expM: '', cInd: '', cFy: '', cProv: '', q: '', tgt: '', src: '', ind: '', prov: '', type: '', cfo: '', gi: '', ph: '', inv: '', feed: '', ym: '', rnd: '', stage: '', owner: '', mail: '',
};

/** The type a contact by e-mail is recorded in (บันทึกการติดต่อ, and เสนอบริการผ่านอีเมล: lib/offer.ts). */
const MAIL_TYPE = 'email';
/**
 * The companies the team has sent an e-mail: any e-mail contact recorded on them (merged rows read as the company
 * they were merged into). People's own logs ('p-…') are not companies'.
 */
export function mailedIds(e: GccEngine): Set<number> {
  const out = new Set<number>();
  for (const [k, logs] of Object.entries(e.crm.log || {})) {
    if (k.startsWith('p-') || !(logs || []).some((l) => l.type === MAIL_TYPE)) continue;
    const id = Number(k);
    if (Number.isFinite(id)) out.add(e.canonical(id));
  }
  return out;
}

/** What the filters ask for, read once per search and not once per company (55,000 of them): the values of the
 *  several-value filters and the companies e-mailed; null = no filter. */
interface Asked { rnd: ReadonlySet<string> | null; prov: ReadonlySet<number> | null; ind: ReadonlySet<number> | null; mailed: ReadonlySet<number> | null }
function askedBy(e: GccEngine, s: Filters): Asked {
  const rnd = splitVals(s.rnd), prov = splitVals(s.prov), ind = splitVals(s.ind);
  return {
    rnd: rnd.length ? new Set(rnd) : null,
    prov: prov.length ? new Set(prov.map(Number)) : null,
    ind: ind.length ? new Set(ind.map(Number)) : null,
    mailed: s.mail === '1' || s.mail === '0' ? mailedIds(e) : null,
  };
}

function matchCo(e: GccEngine, c: Company, s: Filters, a: Asked, q: string[] | null, skipTgt: boolean, skipCfo = false) {
  const C = e.crm;
  if (!skipTgt && s.tgt !== '' && c.tgt !== +s.tgt) return false;
  if (s.src !== '' && !(c.src & (1 << +s.src))) return false;
  if (a.ind && !a.ind.has(c.ind)) return false;
  if (a.prov && !a.prov.has(c.prov)) return false;
  if (s.type !== '' && c.type !== +s.type) return false;
  if (!skipCfo && s.cfo && c.cfoSt !== s.cfo) return false;
  if (s.gi) {
    if (s.gi === '35') {
      if (!((c.giLive || 0) >= 3)) return false;
    } else if (s.gi === 'none') {
      if (c.giMax) return false;
    } else if (c.giLive !== +s.gi) return false;
  }
  if (s.ph === '1' && !c.hasPh) return false;
  if (s.ph === '0' && c.hasPh) return false;
  if (s.inv && !((c.invest || 0) >= +s.inv)) return false;
  if (s.feed && !c.fl[s.feed]) return false;
  if (s.ym && c.newYm !== s.ym) return false;
  if (a.rnd && !a.rnd.has(c.rndKey)) return false;
  if (s.stage && (C.stages[c.id] || 'none') !== s.stage) return false;
  if (s.owner && (s.owner === '-' ? !!C.owners[c.id] : C.owners[c.id] !== s.owner)) return false;
  if (a.mailed && (s.mail === '1') !== a.mailed.has(e.canonical(c.id))) return false;
  if (q) for (const w of q) if (!c.hay.includes(w)) return false;
  return true;
}

export interface FilterResult { out: (Company | Cert)[]; tc: number[]; ph: number }

/**
 * Applies the filters. `tc` counts matches per target group ignoring the target-group
 * filter itself (for the chips). In certificate view, company filters apply to the
 * certificate's owner and query words may match either the certificate or the company.
 * `o.sort: false`: the matches unsorted (a count only: the filter popovers' "เหลือ N", where a Thai
 * name sort of 55,000 rows would cost half a second a key).
 */
export function filterAll(e: GccEngine, s: Filters, o: { sort?: boolean } = {}): FilterResult {
  const sorted = o.sort !== false;
  const q = s.q.toLowerCase().split(/\s+/).filter(Boolean);
  const tc = Array(9).fill(0);
  const asked = askedBy(e, s);
  if (s.view === 'cert') {
    const certs: Cert[] = [];
    e.B.certs.forEach((ct) => {
      const c = ct.co;
      if (!c) return;
      if (s.cfo && ct.st !== s.cfo) return;
      if (s.expM && ct.exM !== s.expM) return;
      if (s.cInd !== '' && String(ct.ind) !== s.cInd) return;
      if (s.cFy && ct.yr !== s.cFy) return;
      if (s.cProv && ct.provName !== s.cProv) return;
      const qq = q.filter((w) => !ct.hay.includes(w));
      if (!matchCo(e, c, s, asked, qq.length ? qq : null, true, true)) return;
      tc[c.tgt]++;
      if (s.tgt === '' || c.tgt === +s.tgt) certs.push(ct);
    });
    const S: Record<string, (a: Cert, b: Cert) => number> = {
      exp: (a, b) => (a.days ?? 1e9) - (b.days ?? 1e9),
      ap: (a, b) => (b.ap || '').localeCompare(a.ap || ''),
      name: (a, b) => a.org.localeCompare(b.org, 'th'),
    };
    if (sorted) certs.sort(S[s.sort] || S.ap);
    return { out: certs, tc, ph: 0 };
  }
  const cos: Company[] = [];
  e.B.companies.forEach((c) => {
    if (s.expM && (c.cfoEx || '').slice(0, 7) !== s.expM) return;
    if (!matchCo(e, c, s, asked, q, true)) return;
    tc[c.tgt]++;
    if (s.tgt === '' || c.tgt === +s.tgt) cos.push(c);
  });
  const S: Record<string, (a: Company, b: Company) => number> = {
    default: (a, b) => a.tgt - b.tgt || (a.days ?? 1e9) - (b.days ?? 1e9),
    exp: (a, b) => (a.days ?? 1e9) - (b.days ?? 1e9),
    invest: (a, b) => (b.invest || 0) - (a.invest || 0),
    gi: (a, b) => (b.giLive || 0) - (a.giLive || 0) || (b.giMax || 0) - (a.giMax || 0),
    fac: (a, b) => (b.fac || 0) - (a.fac || 0),
    name: (a, b) => a.name.localeCompare(b.name, 'th'),
  };
  if (sorted && S[s.sort]) cos.sort(S[s.sort]);
  return { out: cos, tc, ph: cos.reduce((n, c) => n + (c.hasPh ? 1 : 0), 0) };
}
