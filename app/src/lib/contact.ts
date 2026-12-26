/**
 * A company's contacts as text. A field may hold several numbers or addresses, apart by "|" (or "a, b", "a / b"), with words
 * beside them. Here: the numbers and addresses in such a text, as keys to compare, and edits of it part by part, so that two
 * people who change one company's numbers at the same time both keep theirs, and so do a person and the daily TGO file
 * (lib/tgoFile.ts). teamSync.withFields and engine.saveContact do such an edit on another version of the text.
 */
import type { ListEdit } from './teamSync';

export type ContactField = 'phone' | 'email' | 'web' | 'line' | 'fb';
/** A company's contacts, a text per field. */
export type ContactValues = Record<ContactField, string>;

/* ---------- numbers and addresses ---------- */

/** One whole Thai number and what stands between its digits: 9 digits for a landline (02…, 03…–05…, 07…), 10 for a mobile
 *  (06, 08, 09). A digit right after it makes it another number, or a mistyped one. */
const NUMBER = /^\D*(0\D*[2-57](?:\D*\d){7}|0\D*[689](?:\D*\d){8})(?!\d)/;
/** The numbers in a text, each as its digits however it is written. +66 is 0; an extension and the end of a range
 *  ("0-2000-1234-9") are left off. */
function numbersIn(s: string): string[] {
  const out: string[] = [];
  for (let t = String(s ?? '').split(/ต่อ|ext\.?|#|x(?=\s*\d)/i)[0]; ; ) {
    t = t.replace(/^\D*66\D*0?/, '0');
    const m = NUMBER.exec(t);
    if (!m) return out;
    out.push(m[1].replace(/\D/g, ''));
    t = t.slice(m[0].length);
  }
}
/** A Thai phone number as its digits (the first one of the text); '' when it is not a whole number. */
export const phoneKey = (s: string) => numbersIn(s)[0] ?? '';
/** A phoneKey as it is written on screen: 02-000-1234, 038-000-123, 081-000-1234. */
export const phoneText = (k: string) => k.replace(/^(02|0\d\d)(\d{3})(\d+)$/, '$1-$2-$3');
/** An e-mail address in lower case, to compare; '' when it is not one whole address. */
export function emailKey(s: string): string {
  const t = String(s ?? '').trim();
  return /^[^\s@|,;<>"]+@[^\s@|,;<>"]+\.[^\s@|,;<>".]+$/.test(t) ? t.toLowerCase() : '';
}
/** Every number and address a contact text holds, as keys. */
export const contactKeys = {
  phone: (s: string) => String(s ?? '').split(/[|,/;\n]/).flatMap(numbersIn),
  email: (s: string) => String(s ?? '').split(/[|,/;\s]/).map(emailKey).filter(Boolean),
};

/** The keys of what the contacts hold: each number and address, and "web", "line", "fb" where there is one. */
export const valueKeys = (v: ContactValues) => [...contactKeys.phone(v.phone), ...contactKeys.email(v.email), ...(['web', 'line', 'fb'] as const).filter((f) => v[f].trim())];
/** The keys of what is in `from` and no longer in `to`: what an edit took out. */
export function takenOut(from: ContactValues, to: ContactValues): string[] {
  const left = new Set(valueKeys(to));
  return [...new Set(valueKeys(from))].filter((k) => !left.has(k));
}
/** What people took out of a company's contacts, as its record keeps it (ContactEdit.gone). */
export const goneOf = (x: { gone?: unknown } | undefined): string[] => (Array.isArray(x?.gone) ? x.gone.map(String) : []);

/* ---------- edits, part by part ---------- */

/** What an edit from one text to another put in and took out: parts, each a number or address with the words beside it. */
export function textEdit(from: string, to: string): ListEdit {
  const parts = (s: string) => [...new Set(String(s ?? '').split(/[|,/;\n]/).map((x) => x.trim()).filter(Boolean))];
  const a = parts(from), b = parts(to);
  return { add: b.filter((x) => !a.includes(x)), rm: a.filter((x) => !b.includes(x)) };
}
/** An edit (textEdit) done on another version of the text. What it took out goes, found by its text or else by its number,
 *  however that is written there; what it put in comes in that place, or at the end, unless it is there already. The rest
 *  stays as it is written. */
export function editText(text: string, e: ListEdit, f: 'phone' | 'email'): string {
  const keys = contactKeys[f];
  const bits = String(text ?? '').split(/(\s*[|,/;\n]\s*)/); // part, separator, part, …
  const all = bits.flatMap((t, i) => (i % 2 || !t.trim() ? [] : [{ t: t.trim(), sep: bits[i - 1] ?? '', out: false }]));
  const out = e.rm.flatMap((x) => {
    const ks = keys(x);
    const p = all.find((y) => !y.out && y.t === x) ?? all.find((y) => !y.out && keys(y.t).length > 0 && keys(y.t).every((k) => ks.includes(k)));
    if (!p) return [];
    p.out = true;
    return [p];
  });
  const left = all.filter((y) => !y.out), held = left.flatMap((y) => keys(y.t));
  // a number with words beside it ("ต่อ 5", a name) is more than the number alone
  const bare = (x: string) => keys(x).length > 0 && (f === 'email' ? !!emailKey(x) : !/\p{L}/u.test(x));
  const add = e.add.filter((x) => !left.some((y) => y.t === x) && !(bare(x) && keys(x).every((k) => held.includes(k))));
  if (!out.length && !add.length) return text;
  out.forEach((p) => add.length && Object.assign(p, { t: add.shift(), out: false }));
  return [all.filter((y) => !y.out).map((y, i) => (i ? y.sep : '') + y.t).join(''), ...add].filter(Boolean).join(' | ');
}
/**
 * One field of a company's contacts as a teammate has them (`theirs`), with a queued edit of this browser's done on it.
 * What a TGO file put in (`fill`) stays out where they took it out, and fills a web site, LINE or Facebook only where they
 * have none. `mine`: this browser's own text, kept as it was typed when it comes to the same.
 */
export function editedField(theirs: Record<string, unknown>, f: ContactField, e: ListEdit, mine: unknown): string {
  const now = String(theirs[f] ?? ''), gone = goneOf(theirs);
  const text = f === 'phone' || f === 'email';
  const add = e.add.filter((x) => !e.fill?.includes(x) || !(text ? contactKeys[f](x) : [f]).some((k) => gone.includes(k)));
  if (!text) return now.trim() ? now : add[0] ?? now;
  const t = editText(now, { add, rm: e.rm }, f), own = String(mine ?? ''), d = textEdit(t, own);
  return d.add.length || d.rm.length ? t : own;
}

/* ---------- links ---------- */

export const httpUrl = (s: string) => (/^https?:\/\/[^\s"'<>]+$/i.test(s) && s.length <= 300 ? s : '');
/** The page of a LINE id ("@example") or LINE link; '' for anything else. */
export function lineHref(s: string): string {
  const t = s.trim();
  if (/^@[\w.-]{2,40}$/.test(t)) return 'https://line.me/R/ti/p/' + encodeURIComponent(t);
  return /^https:\/\/(lin\.ee|line\.me|page\.line\.me)\//i.test(t) ? httpUrl(t) : '';
}
/** The secure link of a Facebook or Instagram page, typed with or without https; '' for anything else. */
export function socialHref(s: string): string {
  const t = 'https://' + s.trim().replace(/^https?:\/\//i, '');
  return /^https:\/\/([\w-]+\.)*(facebook\.com|fb\.com|instagram\.com)\/./i.test(t) ? httpUrl(t) : '';
}
