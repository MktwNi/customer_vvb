/**
 * ใครดูแลงาน: a job of the Sales Tracker has one ผู้ดูแลหลัก (`Deal.resp`, one name) and up to ten
 * ผู้ดูแลรอง (`Deal.co`), "ผู้รับผิดชอบ" being the word for both (owner, 29 Dec 2569: "ผู้ดูแลหลักกับผู้ดูแลรอง").
 *
 * - The job is in "ของฉัน", the person filter, the search, the bell and the e-mails of everyone on it.
 * - Its money, its place in a ranking, its unit and its commission count once, for the main one.
 * - While anyone is on the job there is a main one, and the main one is not one of the others.
 *
 * Before ผู้ดูแลรอง the table held one text, and jobs shared by several people had their names typed into it
 * ("สมชาย, มาลี"): such a text is read here as its names, the first one the main one (toDeal, newDeal), and the job
 * is saved in the new shape at its next edit. The team script reads a stored text the same way (Code.gs dealPeople_;
 * a test compares the two).
 */
import { nameNorm, sameName } from './caps';

/** Who looks after a job, as a deal holds it. */
export interface People { resp: string; co?: readonly string[] }
export interface Owners { resp: string; co: string[] }

/** The most ผู้ดูแลรอง to pick, and the most a job keeps: more, so that two people who each add one at the same time (or a
 *  text with many names) lose nobody. The longest name: what the table's names are cut to. */
export const CO_MAX = 10, CO_KEEP = 30;
const NAME_MAX = 100;

const LIST = /[,;\r\n]/;
/** A dot typed for a comma, as in one of the team's jobs ("name.name,name"): between two Thai words long enough to be names
 *  ("ดร.", "น.ส." and name.surname in Latin letters stay whole), and only in a text that is a list already (LIST). */
const DOT = /([\u0E00-\u0E7F]{4})\.(?=[\u0E00-\u0E7F]{4})/g;
/** Whether a text holds more than one name's worth: worth taking apart. */
export const isNameList = (s: unknown): s is string => typeof s === 'string' && LIST.test(s);

const once = (names: string[]) => {
  const seen = new Set<string>();
  return names.filter((n) => {
    const k = nameNorm(n);
    return !!k && !seen.has(k) && !!seen.add(k);
  });
};
/** The names of a text, each once, in its order: "สมชาย, มาลี" is two people; "ฝ่ายขาย/การตลาด" is one name. */
export function splitNames(text: string): string[] {
  const s = LIST.test(text) ? text.replace(DOT, '$1,') : text;
  return once(s.split(LIST).map((x) => x.trim().slice(0, NAME_MAX)));
}
/** The names of several texts, each once. */
export const namesOf = (texts: readonly string[]) => once(texts.flatMap(splitNames));

/** The people of a job from what a record or a form holds: the first name is the main one, the rest of that text and
 *  `co` the others. */
export function ownersFrom(resp: string, co: readonly string[] = []): Owners {
  const [main = '', ...rest] = namesOf([resp, ...co]);
  return { resp: main, co: rest.slice(0, CO_KEEP) };
}
/** The people of a record from elsewhere (the team's sheet, a file, what this browser kept): what is no name is left out. */
export const readPeople = (o: { resp?: unknown; co?: unknown }): Owners =>
  ownersFrom(typeof o.resp === 'string' ? o.resp : '', Array.isArray(o.co) ? o.co.filter((x): x is string => typeof x === 'string') : []);
/** `d` with these people on it; `co` is left out when there is none. */
export function putPeople<T extends object>(d: T, o: Owners): T {
  const { co: _co, ...rest } = d as T & { co?: unknown };
  return { ...rest, resp: o.resp, ...(o.co.length ? { co: o.co } : {}) } as T;
}
/** A deal with its people as they should be (ownersFrom). */
export const tidyPeople = <T extends People>(d: T): T => putPeople(d, ownersFrom(d.resp, d.co));

/** Everyone on a job, the main one first. */
export const ownersOf = (d: People | null | undefined): string[] => (d ? [d.resp, ...(d.co || [])].filter(Boolean) : []);
/** Is this person on the job, as the main one or one of the others? */
export const isOwner = (d: People | null | undefined, name: string) => ownersOf(d).some((x) => sameName(x, name));

/** The job's people with `name` as its ผู้ดูแลหลัก: one of the others changes places with the old main one, anyone else
 *  takes the old one's place, and with nobody ('') the first of the others steps up. */
export function withMain(d: People, name: string): Owners {
  const co = [...(d.co || [])], i = co.findIndex((x) => sameName(x, name));
  if (i < 0) return ownersFrom(name, co);
  const main = co[i];
  if (d.resp) co[i] = d.resp;
  else co.splice(i, 1);
  return { resp: main, co };
}
/** The job's people with `name` added to its ผู้ดูแลรอง (up to CO_MAX), or taken off them. */
export function withCo(d: People, name: string): Owners {
  const co = [...(d.co || [])], on = co.some((x) => sameName(x, name));
  if (sameName(name, d.resp) || (!on && co.length >= CO_MAX)) return { resp: d.resp, co };
  return ownersFrom(d.resp, on ? co.filter((x) => !sameName(x, name)) : [...co, name]);
}

/** The names to pick from: the team in its order, then whoever else a job names (an import brings people who are not in the
 *  team's list), by name; a person once. */
export function peopleNames(team: readonly string[], jobs: readonly People[]): string[] {
  const names = once(team.map((x) => x.trim()));
  return once([...names, ...once(jobs.flatMap(ownersOf)).sort((a, b) => a.localeCompare(b, 'th'))]);
}
/** What a change of the main one did to the others too: two people changed places ("มาลี เป็นผู้ดูแลหลัก | สมชาย เป็น
 *  ผู้ดูแลรองแทน"), or one of the others stepped up for a main one taken off; '' for any other change. */
export function swapWords(was: People, now: People): string {
  if (!was.resp || sameName(was.resp, now.resp) || !isOwner({ resp: '', co: was.co }, now.resp)) return '';
  return isOwner(now, was.resp) ? `${now.resp} เป็นผู้ดูแลหลัก | ${was.resp} เป็นผู้ดูแลรองแทน` : `${now.resp} เป็นผู้ดูแลหลักแทน ${was.resp}`;
}

/** The same people, the same one the main one? */
export const samePeople = (a: People, b: People) => ownersText(a) === ownersText(b);
/** Whom this browser's own change made the main one (`add`: two of its tabs may each have picked one), and whom it took off
 *  the job or out of their place (`rm`). */
export interface OwnerMoves { add: readonly string[]; rm: readonly string[] }
/** The people of a job two browsers changed before they heard of each other: `v`, the team's (`theirs`) with this
 *  browser's change put on it (teamSync withFields). When both picked a new main one the later pick stands, and the other
 *  one's stays on the job as a ผู้ดูแลรอง, unless this browser saw them there and took them off (`moves`): nobody whom one
 *  of the two put on the job is lost. A change kept by a build that did not say so leaves what it had on it (`mine`). */
export function mergedPeople(theirs: Owners, mine: Owners, v: Owners, moves?: OwnerMoves): Owners {
  const stays = (x: string) => (moves ? !moves.rm.some((r) => sameName(r, x)) : isOwner({ resp: '', co: mine.co }, x));
  return ownersFrom(v.resp, [...v.co, ...[theirs.resp, ...(moves?.add || [])].filter(stays)]);
}

/** Why someone on a job cannot sign in to see it (engine noAcct): no account yet, or one that is switched off; '' = they can. */
export type NoAcct = '' | 'none' | 'off';
export const NO_ACCT: Record<Exclude<NoAcct, ''>, string> = { none: 'ยังไม่มีบัญชี', off: 'ปิดบัญชีแล้ว' };
/** The words for it under a name in a list. */
export const noAcctWord = (w: NoAcct | undefined) => (w ? NO_ACCT[w] : undefined);
/** What a job's line says of it, as items: "ยังไม่มีบัญชี", "ยังไม่มีบัญชีทั้ง 2 คน", or which of them: "มาลี ยังไม่มีบัญชี". */
export function noAcctItems(d: People, why: (name: string) => NoAcct): string[] {
  const all = ownersOf(d);
  return (['none', 'off'] as const).flatMap((w) => {
    const who = all.filter((x) => why(x) === w);
    return !who.length ? [] : who.length < all.length ? [`${who.join(', ')} ${NO_ACCT[w]}`] : [NO_ACCT[w] + (all.length > 1 ? `ทั้ง ${all.length} คน` : '')];
  });
}

/** "สมชาย, มาลี": every name, the main one first ('' for nobody). */
export const ownersText = (d: People | null | undefined) => ownersOf(d).join(', ');
/** "สมชาย +1": the main one and how many others, where there is no room for the names (the two stay on one line). */
export const ownersShort = (d: People) => d.resp + (d.co?.length ? `\u00a0+${d.co.length}` : '');
/** "ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี"; one person alone is "ผู้รับผิดชอบ สมชาย", nobody ''. */
export const ownersLine = (d: People) => ownersItems(d).join(' | ');
/** The same as items of a line that is drawn with others (components/Bits). */
export const ownersItems = (d: People): string[] =>
  d.co?.length ? ['ผู้ดูแลหลัก ' + d.resp, 'ผู้ดูแลรอง ' + d.co.join(', ')] : d.resp ? ['ผู้รับผิดชอบ ' + d.resp] : [];
