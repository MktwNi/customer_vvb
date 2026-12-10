/**
 * ใบประกาศ made outside the system (owner, Dec 10 2569: "ใบประกาศขอให้มีการทำด้านนอกแล้วแนบเข้าไปได้", then "แนบไฟล์ PDF"):
 * the team makes the certificates in Canva (Bulk create) or Word (Mail merge) from the list it downloads (lib/evCert.ts
 * certCsv: one row a person who passed, numbered), saves them as one PDF of a page a person, and attaches it to the run.
 * Which page is whose comes from the pages themselves where they can be read: each person's name found on one page
 * (any order); else the list's order, page 1 the list's first. What could not be checked from the words is shown as a
 * picture of the page to check by eye before the file is kept (tabs/EvCertFile.tsx).
 */
import { repairThaiText } from './docExtract';
import { certName, type AttendRow } from './evCert';

/** The words of a page as compared: Thai repaired as the attached documents' are, no spaces, lower case. */
export const squash = (s: string) => repairThaiText(s || '').replace(/[\s​-‍﻿]+/g, '').toLowerCase();

/** How a person of the list stands against the file: their name found on their page, not found there (another's
 *  name may be), a page whose words can't be read (check the picture), or no page of theirs in the file. */
export type PageSeen = 'yes' | 'no' | 'look' | 'none';
export interface PageRow { k: string; no: number; name: string; page: number | null; seen: PageSeen }
export interface CertMatch {
  rows: PageRow[];
  how: 'name' | 'order';
  /** the file can be attached (after it is checked by eye where `check`) */
  ok: boolean;
  /** some pages are to be checked by eye before attaching */
  check: boolean;
  /** why it can't be attached, or what to look at */
  say: string;
  /** the pages that are nobody's (a certificate of someone who did not pass, a cover page) */
  spare: number[];
}

/**
 * Whose page is which, for `rows` (those who passed, in the downloaded list's order) and the words of each page of the
 * file (`pages`, page 1 first). A person is found by their name on the certificate, or their English name.
 */
export function matchCertPages(rows: Pick<AttendRow, 'k' | 'cert'>[], pages: string[]): CertMatch {
  const texts = pages.map(squash);
  const needles = rows.map((x) => [squash(x.cert.name), squash(x.cert.en)].filter((s) => s.length >= 3));
  const hits = needles.map((ns) => texts.map((t, j) => (ns.some((n) => t.includes(n)) ? j + 1 : 0)).filter((j) => j > 0));
  const found = hits.filter((h) => h.length === 1).length;
  const taken = hits.flatMap((h) => (h.length === 1 ? h : []));
  // the names read cleanly: none on two pages, no page with two of them
  const clean = found > 0 && hits.every((h) => h.length <= 1) && new Set(taken).size === taken.length;
  const base = (i: number) => ({ k: rows[i].k, no: i + 1, name: certName(rows[i].cert.pre, rows[i].cert.name) });
  const spareOf = (used: number[]) => pages.map((_, j) => j + 1).filter((j) => !used.includes(j));
  const n = rows.length, p = pages.length;

  if (clean && found === n) {
    const out = rows.map((_, i) => ({ ...base(i), page: hits[i][0], seen: 'yes' as const }));
    const spare = spareOf(taken);
    return { rows: out, how: 'name', ok: true, check: false, spare, say: spare.length ? `หน้า ${spare.join(', ')} ไม่ตรงกับใครในรายชื่อ จะไม่ถูกใช้` : '' };
  }
  if (p === n) {
    // a file whose words name nobody of the list (a picture, or words the PDF keeps in its own code): by eye
    const read = found > 0;
    const out = rows.map((_, i) => ({ ...base(i), page: i + 1, seen: (!read ? 'look' : hits[i].includes(i + 1) ? 'yes' : 'no') as PageSeen }));
    const bad = out.filter((x) => x.seen === 'no').map((x) => x.page);
    return {
      rows: out, how: 'order', ok: true, check: out.some((x) => x.seen !== 'yes'), spare: [],
      say: !read ? 'อ่านชื่อจากตัวอักษรในไฟล์นี้ไม่ได้ ตรวจจากภาพของแต่ละหน้าว่าตรงกับชื่อ' : bad.length ? `หน้า ${bad.join(', ')} ไม่พบชื่อของคนในลำดับนั้น ตรวจจากภาพก่อนแนบ` : '',
    };
  }
  if (clean) {
    // fewer certificates than people (or extra pages): each found one is kept, the rest are named
    const out = rows.map((_, i) => ({ ...base(i), page: hits[i][0] ?? null, seen: (hits[i].length ? 'yes' : 'none') as PageSeen }));
    const missing = out.filter((x) => x.seen === 'none').length;
    return { rows: out, how: 'name', ok: true, check: true, spare: spareOf(taken), say: `ไม่พบใบของ ${missing} คนในไฟล์ แนบได้ แต่คนที่ไม่พบจะยังไม่มีใบประกาศ` };
  }
  return {
    rows: rows.map((_, i) => ({ ...base(i), page: null, seen: 'none' as const })), how: 'order', ok: false, check: false, spare: [],
    say: `ไฟล์มี ${p} หน้า แต่มีคนได้ใบประกาศ ${n} คน ทำใหม่ให้ 1 คน 1 หน้า เรียงตามไฟล์รายชื่อ แล้วเลือกไฟล์อีกครั้ง`,
  };
}

/** The pages to keep: a person to their page (those with none left out). */
export const pageMap = (m: CertMatch): Record<string, number> => Object.fromEntries(m.rows.filter((x) => x.page).map((x) => [x.k, x.page!]));
