import { EMPTY_FILTERS, type Filters } from './search';
import { addDays, fmtN, isoTh, nextWork } from './format';
import type { CapId } from './caps';
import type { Cert, Company } from './types';
import type { Deal } from './sales';

/**
 * Many search results at once (the search page's selection and its action bar): which rows are picked,
 * what the account may do with them, and the words said before and after. Pure: the page keeps the
 * picked keys in a Set (lib/bulk.ts createSel), the engine does the writes in one batch (engine.bulk).
 */

/** Acting on more companies than this asks first (and the dialogs warn). */
export const BIG = 200;
/** The most companies one action changes (ติดตาม, Sales Tracker, นัด, ผู้รับผิดชอบ): the whole registry
 *  (55,000) picked by mistake would put that many rows on the team's sheet for every teammate to pull.
 *  More can still be exported. */
export const MAX_BULK = 5000;
/** The most rows one send adds to the Sales Tracker: the table draws every row of its year (a year of a
 *  thousand rows takes seconds to open, for every teammate, on every visit), and rows are deleted one by
 *  one. More: send in parts after narrowing the search, or export. */
export const TRACKER_MAX = 300;
/** Appointments made together keep their เวลา only while a day has at most this many: each timed one
 *  sends a reminder an hour before to everyone who chose reminders (the team's daily mail quota). */
export const TIMED_MAX = 5;
/** How long the toast's เลิกทำ can take back a send to the Sales Tracker (engine.undoSent). */
export const UNDO_SEND_MS = 10 * 60000;
/** A result row: a company (view บริษัท) or a CFO certificate (view ใบรับรอง CFO). */
export type Row = Company | Cert;
const isCert = (r: Row): r is Cert => 'cid' in r;
/** What picks a row: the company's id, or the certificate's (a company can have several certificates). */
export const rowKey = (r: Row) => (isCert(r) ? r.cid : r.id);
/** The company a row is about. */
export const rowCo = (r: Row) => (isCert(r) ? (r.co ? r.co.id : r.gid) : r.id);

/** The filters that decide which rows there are, in a fixed order (the order of sorting and the page do
 *  not change them): when this changes, what was picked is let go. `q`: the query the list was made with
 *  (the page defers typing). */
export function selKey(f: Filters, q = f.q) {
  return (Object.keys(EMPTY_FILTERS) as (keyof Filters)[]).filter((k) => k !== 'sort').map((k) => (k === 'q' ? q : f[k])).join('\u0001');
}

/** The view a selKey was made in (it comes first). */
export const keyView = (key: string): 'co' | 'cert' => (key.split('\u0001')[0] === 'cert' ? 'cert' : 'co');

/** The picked rows among the results, in the results' order, and the state of "เลือกทั้งหมด". */
export function selView(sel: ReadonlySet<number>, rows: readonly Row[]) {
  const keys: number[] = [];
  if (sel.size) for (const r of rows) if (sel.has(rowKey(r))) keys.push(rowKey(r));
  const n = keys.length;
  return { keys, n, all: n > 0 && n === rows.length, mixed: n > 0 && n < rows.length };
}
/** One row picked or let go. */
export function toggleKey(sel: ReadonlySet<number>, key: number) {
  const s = new Set(sel);
  if (s.has(key)) s.delete(key);
  else s.add(key);
  return s;
}
/** "เลือกทั้งหมด": every result (not only the page shown); when all are picked, none. */
export function toggleAll(sel: ReadonlySet<number>, rows: readonly Row[]) {
  return selView(sel, rows).all ? new Set<number>() : new Set(rows.map(rowKey));
}
/** Only the picked keys still among the results (a company that left them, e.g. after เลิกติดตาม with the
 *  ติดตาม filter on); the same Set when nothing went. */
export function pruneSel(sel: ReadonlySet<number>, rows: readonly Row[]) {
  if (!sel.size) return sel;
  const there = new Set(rows.map(rowKey));
  let gone = false;
  for (const k of sel) if (!there.has(k)) gone = true;
  if (!gone) return sel;
  return new Set([...sel].filter((k) => there.has(k)));
}
/** The picked rows themselves (the CSV), in the results' order. */
export function pickedRows<R extends Row>(sel: ReadonlySet<number>, rows: readonly R[]) {
  return rows.filter((r) => sel.has(rowKey(r)));
}
/** The companies of the picked rows, each once, in the results' order. */
export function pickedCos(sel: ReadonlySet<number>, rows: readonly Row[]) {
  const seen = new Set<number>(), out: number[] = [];
  for (const r of rows)
    if (sel.has(rowKey(r))) {
      const id = rowCo(r);
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  return out;
}

/** The actions the bar offers this account (lib/caps.ts): following and ผู้รับผิดชอบ are ลูกค้าและผู้ติดต่อ,
 *  sending is ดีลและขั้นตอน on a Sales Tracker the account sees, planning is นัดหมาย; CSV is everyone's.
 *  `cos`: how many companies are picked (over MAX_BULK: the export only); `followed`: how many of them the
 *  team follows (ติดตาม while some are not, เลิกติดตาม while some are). */
export interface BulkActs { follow: boolean; unfollow: boolean; tracker: boolean; plan: boolean; offer: boolean; owner: boolean; csv: true; /** more picked than one change may take (MAX_BULK) */ tooMany: boolean }
/** เสนอบริการ writes a contact entry on each company (lib/offer.ts), so it is a company change like ติดตาม. */
export function bulkActs(can: (c: CapId) => boolean, followed: number, cos: number): BulkActs {
  const ok = cos <= MAX_BULK, cust = ok && can('edit.cust');
  return { follow: cust && followed < cos, unfollow: cust && followed > 0, tracker: ok && can('edit.deal') && can('view.sales'), plan: ok && can('edit.task'), offer: cust, owner: cust, csv: true, tooMany: !ok };
}
/** Which of the picked companies the team follows already (`watch`: the team's list). */
export function followSplit(ids: readonly number[], watch: ReadonlySet<number>) {
  let on = 0;
  for (const id of ids) if (watch.has(id)) on++;
  return { on, off: ids.length - on };
}
/** Of the picked companies: who has which ผู้รับผิดชอบ now (none: ''). */
export function ownerSplit(ids: readonly number[], owners: Readonly<Record<string | number, string>>, name: string) {
  let same = 0, other = 0, none = 0;
  for (const id of ids) {
    const o = owners[id] || '';
    if (o === name) same++;
    else if (o) other++;
    else none++;
  }
  return { same, other, none };
}

// ------------------------------------------------------------------ words

const unitOf = (view: 'co' | 'cert') => (view === 'cert' ? 'ใบรับรอง' : 'บริษัท');
/** The bar's count: "เลือก 15 บริษัท", "เลือก 12 ใบรับรอง (10 บริษัท)"; `short` leaves the companies out (the
 *  narrow bar, whose menu says them). */
export const selWord = (view: 'co' | 'cert', n: number, cos: number, short = false) =>
  `เลือก ${fmtN(n)} ${unitOf(view)}` + (view === 'cert' && cos !== n && !short ? ` (${fmtN(cos)} บริษัท)` : '');
/**
 * Whether the bar's parts (the count, each action button, ล้างที่เลือก: their widths) fit one row of
 * `width` with `gap` between them. The bar never wraps: a second row would push the list down under the
 * pointer as boxes are ticked; when the buttons do not fit, they go into one "ทำรายการ" menu instead.
 */
export const rowFits = (width: number, parts: readonly number[], gap: number) =>
  parts.reduce((a, b) => a + b, 0) + gap * Math.max(0, parts.length - 1) <= width;
/** "เลือกทั้งหมด 15 บริษัท" */
export const allWord = (view: 'co' | 'cert', n: number) => `เลือกทั้งหมด ${fmtN(n)} ${unitOf(view)}`;
/** What is said when a change of filters let the picked rows go. */
export const clearedWord = (n: number, view: 'co' | 'cert') => `ล้างที่เลือก ${fmtN(n)} ${unitOf(view)}แล้ว เพราะเปลี่ยนคำค้นหรือตัวกรอง`;

export const followNote = (added: number, already: number) =>
  added ? `ติดตามเพิ่ม ${fmtN(added)} บริษัท${already ? ` (ติดตามอยู่แล้ว ${fmtN(already)})` : ''}` : `ติดตามอยู่แล้วทั้ง ${fmtN(already)} บริษัท`;
export const unfollowNote = (removed: number, notOn: number) =>
  removed ? `เลิกติดตาม ${fmtN(removed)} บริษัท${notOn ? ` (ไม่ได้ติดตามอยู่ ${fmtN(notOn)})` : ''}` : 'บริษัทที่เลือกไม่ได้อยู่ใน “บริษัทที่ติดตาม”';
/** After a bulk unfollow on บริษัทที่ติดตาม (and the search page's): how many were taken off, and how many of the
 *  picked were not followed (said, not counted). Its เลิกทำ puts back exactly the ones taken off. */
export const unfollowedWord = (removed: number, notOn: number) =>
  removed ? `เลิกติดตาม ${fmtN(removed)} บริษัทแล้ว${notOn ? ` (ไม่ได้ติดตามอยู่ ${fmtN(notOn)})` : ''}` : unfollowNote(0, notOn);
/** The ids on the watch list (as stored, raw: a row merged into a company keeps its own id there) that stand for
 *  the picked companies, in the list's order: exactly what a bulk unfollow takes off, and what its เลิกทำ puts back.
 *  `canon`: an id to the company it is now (GccEngine.canonical). */
export function followedPicked(cos: readonly number[], watch: readonly number[], canon: (id: number) => number) {
  const want = new Set(cos.map(canon));
  return watch.filter((id) => want.has(canon(id)));
}
/** What refollowIds needs of the engine (GccEngine has all of it). */
export interface WatchSrc {
  crm: { watch: number[] };
  canonical(id: number): number;
  can(c: CapId): boolean;
  toggleWatch(id: number): void;
  bulk(fn: () => void): void;
}
/**
 * เลิกทำ of a bulk unfollow: the ids it took off go back on the watch list as they were (a company followed through
 * a merged row's own id comes back on that id), in one batch. A company someone has followed again since is left as
 * it is (counted in `same`). `changed`: the companies put back. `refused`: this account may not change follows any
 * more (the role changed inside the undo window), so nothing went back.
 */
export function refollowIds(e: WatchSrc, ids: readonly number[]): { changed: number; same: number; refused?: true } {
  if (!e.can('edit.cust')) return { changed: 0, same: 0, refused: true };
  // followed before this, by any id: those stay as they are
  const was = new Set(e.crm.watch.map((id) => e.canonical(id)));
  const back = new Set<number>(), there = new Set<number>();
  e.bulk(() => {
    for (const id of ids) {
      const c = e.canonical(id);
      if (was.has(c)) {
        there.add(c);
        continue;
      }
      back.add(c);
      if (!e.crm.watch.includes(id)) e.toggleWatch(id);
    }
  });
  return { changed: back.size, same: there.size };
}
/** The toast's words for เลิกทำ. A refused one is said as refused (the engine's words for a change it may not make),
 *  never as "already followed". */
export const refollowWord = (r: { changed: number; same: number; refused?: true }) =>
  r.refused ? 'บัญชีของคุณไม่มีสิทธิ์ทำรายการนี้' : r.changed ? `ติดตามต่อ ${fmtN(r.changed)} บริษัทแล้ว` : followNote(0, r.same);
/** บริษัทที่ติดตาม's "เลือกทั้งหมด" box, its name with the count: "เลือกทั้งหมด (116 บริษัท)". */
export const allPickWord = (n: number) => `เลือกทั้งหมด (${fmtN(n)} บริษัท)`;
/** Whether this account may pick companies to act on at all (the boxes and the bar of บริษัทที่ติดตาม): following
 *  is ลูกค้าและผู้ติดต่อ (edit.cust). Without it the list has no boxes, as it has no ติดตาม button for a row. */
export const bulkPickable = (can: (c: CapId) => boolean) => can('edit.cust');
/** After a send: how many went in, and the companies skipped because a job of theirs that year may be the same
 *  work (`svc`: the services sent that those jobs have, engine.addDealsFromCompanies' clash; none when nothing
 *  was picked): "ข้าม 1 บริษัทที่มีงาน CFO ปี 2569 อยู่แล้ว". Nothing is skipped without being said. */
export const trackerNote = (added: number, skipped: number, year: string, svc: string | readonly string[] = '') => {
  const named = (typeof svc === 'string' ? [svc] : [...svc]).filter(Boolean).join(', ');
  const job = `มีงาน${named ? ` ${named} ` : ''}ปี ${year} อยู่แล้ว`;
  return added ? `ส่งเข้า Sales Tracker ${fmtN(added)} ราย${skipped ? ` (ข้าม ${fmtN(skipped)} บริษัทที่${job})` : ''}` : `ไม่ได้ส่ง ทุกบริษัทที่เลือก${job}`;
};
export function ownerNote(name: string, r: { changed: number; same: number; kept: number }) {
  const extra = [r.same ? `เป็นอยู่แล้ว ${fmtN(r.same)}` : '', r.kept ? `ไม่เปลี่ยนคนเดิม ${fmtN(r.kept)}` : ''].filter(Boolean).join(' | ');
  const head = !r.changed ? (name ? `${name} เป็นผู้รับผิดชอบอยู่แล้ว` : 'บริษัทที่เลือกยังไม่มีผู้รับผิดชอบอยู่แล้ว') : name ? `ตั้ง ${name} เป็นผู้รับผิดชอบ ${fmtN(r.changed)} บริษัท` : `ล้างผู้รับผิดชอบ ${fmtN(r.changed)} บริษัท`;
  return head + (r.changed && extra ? ` (${extra})` : '');
}
export const planNote = (n: number, first: string, last: string) =>
  `นัดติดต่อ ${fmtN(n)} บริษัท ` + (first === last ? `วันที่ ${isoTh(first)}` : `${isoTh(first)} ถึง ${isoTh(last)}`);

/** Why the bar offers only the export: too many picked for one change (short: it sits in the bar's one row). */
export const tooManyWord = (n: number) => `เลือกไว้ ${fmtN(n)} บริษัท ทำรายการได้ครั้งละไม่เกิน ${fmtN(MAX_BULK)} บริษัท กรองให้แคบลงก่อน (ส่งออก CSV ได้)`;
/** The bar before anything is picked (it keeps its place, so ticking the first row moves nothing). */
export const hintWord = (view: 'co' | 'cert', csvOnly: boolean) =>
  `ติ๊กเลือกหลาย${view === 'cert' ? 'ใบรับรอง' : 'บริษัท'} แล้ว${csvOnly ? 'ส่งออก CSV ได้ที่แถบนี้' : 'เลือกว่าจะทำอะไรที่แถบนี้'}`;
/**
 * The question before acting on more than BIG companies at once (follow / stop following). `team`: a team
 * is connected (the list is the team's; without one it is this browser's).
 */
export function confirmWords(act: 'follow' | 'unfollow', n: number, skip: number, team: boolean) {
  return act === 'follow'
    ? { title: `ติดตาม ${fmtN(n)} บริษัท?`, body: (team ? 'บริษัทที่เลือกจะขึ้นใน “บริษัทที่ติดตาม” ของทีม ทุกคนในทีมเห็นรายชื่อนี้' : 'บริษัทที่เลือกจะขึ้นใน “บริษัทที่ติดตาม”') + (skip ? ` (ติดตามอยู่แล้ว ${fmtN(skip)} บริษัท จะข้ามไป)` : ''), ok: `ติดตาม ${fmtN(n)} บริษัท` }
    : { title: `เลิกติดตาม ${fmtN(n)} บริษัท?`, body: team ? 'บริษัทที่เลือกจะออกจาก “บริษัทที่ติดตาม” ของทีม ทุกคนในทีมจะไม่เห็นในรายชื่อนี้อีก' : 'บริษัทที่เลือกจะออกจาก “บริษัทที่ติดตาม”', ok: `เลิกติดตาม ${fmtN(n)} บริษัท` };
}
/** The Sales Tracker dialog's warning for many rows: "จะเพิ่ม 250 แถวในตารางปี 2569". */
/** After a send to the Sales Tracker: the companies it took off the follow list (they are in การบริการ now). */
export const movedWord = (n: number) => (n ? ` | เลิกติดตาม ${fmtN(n)} บริษัทที่ส่งเข้าแล้ว` : '');
export const trackerWarn =(n: number, year: string, team: boolean) => `จะเพิ่ม ${fmtN(n)} แถวในตารางปี ${year}${team ? ' ของทั้งทีม' : ''} ตรวจหมวด ปี และบริการให้ถูกก่อนส่ง`;
/** More rows than one send may add (TRACKER_MAX): what to do instead. */
export const trackerCapWord = (n: number, team: boolean) =>
  `ส่งเข้า Sales Tracker ได้ครั้งละไม่เกิน ${fmtN(TRACKER_MAX)} บริษัท ตอนนี้จะเพิ่ม ${fmtN(n)} แถว ตารางที่ยาวมากจะเปิดช้า${team ? 'สำหรับทุกคนในทีม' : ''} ` +
  'ติ๊กออกให้เหลือไม่เกินนี้ หรือกรองในหน้าค้นหาให้แคบลงแล้วส่งทีละชุด (ส่งออก CSV ได้)';
/**
 * "Send every followed company" (บริษัทที่ติดตาม's ส่งเข้า Sales Tracker ทั้งหมด, the Sales Tracker's เพิ่มลูกค้า →
 * ส่งบริษัทที่ติดตามอยู่): `ids` are the followed companies not in the year's table yet, in the list's order
 * (what needs doing first). One send adds at most TRACKER_MAX rows, so past that the button sends the first
 * TRACKER_MAX and the dialog says how many are left (`more`) for the next press. Without it a followed list
 * over the cap (a registry card's ดูทั้งหมด → เลือกทั้งหมด → ติดตาม: 907) opened a dialog with nothing to send
 * and advice to narrow a search the button never came from.
 */
export function followedBatch(ids: number[]) {
  const more = Math.max(0, ids.length - TRACKER_MAX);
  return { ids: more ? ids.slice(0, TRACKER_MAX) : ids, more };
}
/** Its button on บริษัทที่ติดตาม: "ส่งเข้า Sales Tracker ทั้งหมด (166)", past the cap "… 300 บริษัทแรก". */
export const followedSendWord = (n: number) =>
  n > TRACKER_MAX ? `ส่งเข้า Sales Tracker ${fmtN(TRACKER_MAX)} บริษัทแรก` : `ส่งเข้า Sales Tracker ทั้งหมด (${fmtN(n)})`;
/** Its tooltip there, and the second line of the Sales Tracker's menu item. */
export const followedSendTip = (n: number, year: string) =>
  `${fmtN(n)} บริษัทที่ยังไม่อยู่ในตารางปี ${year}` +
  (n > TRACKER_MAX ? ` ส่งได้ครั้งละไม่เกิน ${fmtN(TRACKER_MAX)} บริษัท ตามลำดับในรายการ แล้วกดอีกครั้งเพื่อส่งชุดถัดไป` : '');
/** The Sales Tracker's เพิ่มลูกค้า menu item for them: its words and the line under them (one line in the
 *  menu; the dialog then says the cap and how many are left). */
export const followedMenuWords = (n: number) =>
  n > TRACKER_MAX
    ? { label: `ส่งบริษัทที่ติดตามอยู่ ${fmtN(TRACKER_MAX)} บริษัทแรก`, sub: `จาก ${fmtN(n)} บริษัทที่ยังไม่อยู่ในตารางปีนี้` }
    : { label: `ส่งบริษัทที่ติดตามอยู่ (${fmtN(n)})`, sub: 'ที่ยังไม่อยู่ในตารางปีนี้' };
/** The send dialog's line when it holds a first batch of them. */
export const followedMoreWord = (more: number) =>
  `ส่งได้ครั้งละไม่เกิน ${fmtN(TRACKER_MAX)} บริษัท อีก ${fmtN(more)} บริษัทที่ติดตามส่งได้ในครั้งถัดไป`;
/** After such a batch is sent the dialog lands on the year's table: its note then says how many followed
 *  companies are still not in it (counted after the send, so one unticked in the dialog counts too) and where
 *  the next batch is (เพิ่มลูกค้า → ส่งบริษัทที่ติดตามอยู่). Nothing when none is left. */
export const followedLeftWord = (left: number, year: string) =>
  left > 0 ? ` | อีก ${fmtN(left)} บริษัทที่ติดตามยังไม่อยู่ในตารางปี ${year} กด “เพิ่มลูกค้า” เพื่อส่งชุดถัดไป` : '';
/** The ผู้รับผิดชอบ dialog's line under its title. */
export const ownerSub = (n: number, team: boolean) => `ให้ ${fmtN(n)} บริษัทที่เลือก | ${team ? 'ทั้งทีมเห็นชื่อนี้ในหน้าบริษัท' : 'ชื่อนี้ขึ้นในหน้าบริษัท'} และใช้กรองได้`;
/** The appointment dialog's warning for many: "จะสร้าง 2,228 นัดในแผนติดต่อของทีม". */
export const planWarn = (n: number, team: boolean) => `จะสร้าง ${fmtN(n)} นัดในแผนติดต่อ${team ? 'ของทีม ทุกคนในทีมเห็นนัดเหล่านี้' : ''}`;
/** Whether appointments made together keep a เวลา: at most TIMED_MAX on a day (`perDay` 0 = all on one). */
export const timedOk = (n: number, perDay: number) => (perDay > 0 ? Math.min(perDay, n) : n) <= TIMED_MAX;
/** Why the เวลา field is off for this many a day. */
export const noTimeWord = (team: boolean) =>
  `ใส่เวลาได้เมื่อนัดไม่เกินวันละ ${TIMED_MAX} ราย` + (team ? ' เพราะนัดที่มีเวลาส่งอีเมลเตือนก่อน 1 ชั่วโมงทีละนัด ให้ทุกคนที่เปิดการเตือนไว้' : '');
/** Companies from the TGO website sync have ids of this browser only: their ติดตาม, ผู้รับผิดชอบ and นัด stay
 *  here (lib/teamSync.ts isLocalOnly), which the result says when a team is connected. */
export const localWord = (n: number) => (n ? ` | ${fmtN(n)} บริษัทจากเว็บไซต์ TGO อยู่ในเครื่องนี้เท่านั้น` : '');
/** A tracker row as typed in the table (not who saved it when): a row whose sign differs from the one a
 *  send made has been changed by someone since, and เลิกทำ leaves it. */
export const dealSig = (d: Deal) =>
  JSON.stringify([d.year, d.section, d.gid, d.client, d.contactName, d.phone, d.email, d.resp, d.referral, d.contactDate, d.jobStatus, d.closedDate, d.forecast, d.actual, d.source, d.service, d.order, d.co || []]);
/** What เลิกทำ after a send to the Sales Tracker did: rows someone has changed or added to since stay. */
export function undoSentNote(r: { removed: number; kept: number; late?: boolean }) {
  if (r.late) return 'เลิกทำได้ภายใน 10 นาทีหลังส่ง ลบทีละรายการได้ที่ Sales Tracker';
  const kept = r.kept ? `${fmtN(r.kept)} รายที่มีคนแก้หรือเพิ่มข้อมูลแล้วยังอยู่` : '';
  return r.removed ? `เอาออกจาก Sales Tracker แล้ว ${fmtN(r.removed)} ราย${kept ? ` (${kept})` : ''}` : kept || 'ไม่มีรายการที่ต้องเอาออก';
}

/**
 * The day of each appointment when `n` are made from `start`, `perDay` a working day (0 = all on `start`):
 * the engine's addTasks gives them these days, and the dialog says the last one before saving.
 */
export function taskDates(start: string, n: number, perDay: number) {
  const out: string[] = [];
  let d = start, k = 0;
  for (let i = 0; i < n; i++) {
    if (perDay && k >= perDay) {
      d = nextWork(addDays(d, 1));
      k = 0;
    }
    if (perDay && k === 0) d = nextWork(d);
    k++;
    out.push(d);
  }
  return out;
}
/** First and last day of a spread, and on how many days. */
export function spread(start: string, n: number, perDay: number) {
  const ds = taskDates(start, n, perDay);
  return { first: ds[0] || start, last: ds[ds.length - 1] || start, days: new Set(ds).size };
}

// ------------------------------------------------------------------ the picked keys

/** A Set of picked keys that a page reads with useSyncExternalStore: a click re-renders the page that
 *  shows it, never the whole app; kept while the person goes to another page and back. `key`: the
 *  filters the keys were picked under (selKey). */
export interface SelState { key: string; ids: ReadonlySet<number> }
export function createSel() {
  let s: SelState = { key: '', ids: new Set() };
  const ls = new Set<() => void>();
  return {
    get: () => s,
    set(n: SelState) {
      if (n.key === s.key && n.ids === s.ids) return;
      s = n;
      ls.forEach((f) => f());
    },
    sub(f: () => void) {
      ls.add(f);
      return () => void ls.delete(f);
    },
  };
}
export type SelStore = ReturnType<typeof createSel>;
