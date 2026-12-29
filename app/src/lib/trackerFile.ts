/**
 * A file for "นำเข้างานขายจากไฟล์", read to the rows the import takes (lib/sales.ts TrackerData), each job with its
 * installments: the amount planned, the day it is due, and what has come in.
 *
 * What it may be:
 *   json   the old tracker's backup ("สำรองข้อมูล (JSON)"): every row, each with its paymentSchedule. It says no year.
 *   sheet  the old tracker's Google Sheet downloaded as CSV / Excel (columns client, progress, syncId …), a year on each
 *          row.
 *   table  a table with words for its header: the old tracker's own CSV, the form below, one made by hand.
 * In a sheet and a table an installment is a few columns named by its number (payColumn): "งวด 1 ยอดตามแผน",
 * "งวด 1 ครบกำหนด", "งวด 1 ยอดที่รับแล้ว", "งวด 1 วันที่รับ", up to 12; the old tracker's own "PAY1" holds what came
 * in ("[2026-02-10] 25,000 บาท") and says nothing of what was planned.
 *
 * What becomes of them (readPays) decides nothing for the owner:
 *   - Money is received only with a day it came in on (the owner's rule: what is not sure goes in, but not as received).
 *     What has no day waits, unless the one who imports says it counts (Undated); a day nobody can read, or one that has
 *     not come yet, never counts.
 *   - A job gets a plan from amounts planned; without them from what came in, where that is all of the Forecast, or where
 *     it came in several times (each in its own month, and the rest one installment more). Due dates alone make none.
 *   - A job without a plan has one Actual. The app dates it by its last PAY step, and takes two filled ones for a job paid
 *     in full: so while some is owed one stays.
 *   - What cannot be read stays empty and is named (TrackerClient.look); what the job does not take over goes to its
 *     history (TrackerClient.old).
 */
import { joinAm } from './core';
import { isoTh, todayISO } from './format';
import { sheetGrid, sheetNames } from './registryXlsx';
import {
  DEAL_STAGE, DEFAULT_SERVICES, DEFAULT_SOURCES, MAIL_IN, NO_NAME, PLAN_MAX, csvGrid, dateOf, decodeTrackerText, fmtMoney, importKey, monthFirstOf, parseAmount, parseTrackerJson, parseTrackerSheet, svcKey, whtRate,
  type DealStep, type SalesCfg, type TrackerClient, type TrackerData, type TrackerPay,
} from './sales';
import { colName, type XCell, type XSheet } from './xlsx';

export interface TrackerFile {
  name: string;
  kind: 'json' | 'sheet' | 'table';
  /** the file does not say which year its jobs are of */
  needsYear: boolean;
  /** the Buddhist-era year its name says (a number of its own: not the "2512" of "20251201"), '' none */
  yearHint: string;
  json?: { rows: unknown[] };
  /** a sheet's or a table's header and the rows under it */
  head: string[];
  rows: string[][];
}
export interface TrackerRead {
  data: TrackerData[];
  /** the file has a place for planned amounts and due dates (the backup, or columns of them) */
  plans: boolean;
  /** columns that hold something and are not read, by their headers */
  unread: string[];
  /** what to know of the file as a whole */
  notes: string[];
  /** money said to be received that nothing dates (TrackerClient.noDay) was read as not received yet */
  wait: boolean;
}
/** What money without a day is, where no installment is planned: 'wait' not received yet; 'got' received, as typed. */
export type Undated = 'wait' | 'got';
type Lists = Pick<SalesCfg, 'sources' | 'services' | 'stages'>;

/** Text as it was meant: invisible characters out (but the joiner inside an emoji), no-break spaces as spaces, "อำ"
 *  typed as two letters as one. */
const clean = (v: unknown) => joinAm(String(v ?? '').replace(/[\u00ad\u200b\u200c\u2060\ufeff]|\u200d(?![\u2190-\u2bff\ud83c-\ud83e])/g, '').replace(/\u00a0/g, ' ')).trim();
/** A header to compare: one space, lower case, Arabic digits. */
const headText = (h: string) => clean(h).replace(/[๐-๙]/g, (c) => String(c.charCodeAt(0) - 0x0e50)).replace(/\s+/g, ' ').toLowerCase();

// ------------------------------------------------------------------ the columns

/** What a column says of an installment: planned amount, due date, amount received, day received, or the old
 *  tracker's one cell of what came in ("[2026-02-10] 25,000"). */
export type PayKind = 'amt' | 'due' | 'got' | 'rcv' | 'cell';
/** Words that make a column something else, however much like an installment's money the rest of it reads. */
const NOT_PAY =
  /เหลือ|ค้าง|รอ\s*(?:รับ|จ่าย|ชำระ|เก็บ|โอน|เงิน)|ยังไม่|ไม่ได้|เกินกำหนด|เลยกำหนด|หมายเหตุ|สถานะ|วิธี|ช่องทาง|เลขที่|ใบ|บิล|ผู้|เครดิต|บัญชี|ธนาคาร|หัก|ภาษี|สัดส่วน|ร้อยละ|%|note|remark|status|balance|outstanding|remaining|pending|overdue|unpaid|\bnot\b|method|percent|credit|bank|account|invoice|receipt|bill|vat|\btax/;
/** What an amount says of its tax ("รวม VAT 7%", "ก่อนหัก ณ ที่จ่าย"): nothing on what the column is. */
const OF_TAX =
  /(?:ยัง)?(?:ไม่)?(?:รวม|ก่อน|หลัง)\s*(?:หัก)?\s*(?:ภาษี(?:มูลค่าเพิ่ม)?|vat)?\s*(?:ณ ?ที่ ?จ่าย)?(?:\s*\d+(?:\.\d+)?\s*%)?|(?:incl|excl|before|after|\+)[a-z.]*\s*(?:of\s*)?(?:vat|tax|wht)(?:\s*\d+(?:\.\d+)?\s*%)?/g;
/** The kind of an installment's column by the words beside its number. null: none that is read (it is named, unread). */
function payKind(t: string): PayKind | null {
  if (NOT_PAY.test(t)) return null;
  const plan = /ต้อง|แผน|กำหนด|ครบ|จะ|คาด|นัด|plan|due|expect/.test(t);
  // ("กำหนดจ่าย" is a day; "ยอดครบกำหนด", "amount due" an amount)
  if (/วัน|เมื่อ|date/.test(t) || (/กำหนด|ครบ|due/.test(t) && !/ยอด|จำนวน|บาท|amount/.test(t))) {
    if (plan) return 'due';
    if (/รับ|จ่าย|ชำระ|โอน|เข้า|จริง|แล้ว|received|paid|actual/.test(t)) return 'rcv';
    // a day of something else ("วันที่ส่งมอบ") is not when it is due
    return /^(?:วัน(?:ที่)?|เมื่อ|date)$/.test(t.replace(/\(.*?\)|[\s:]/g, '')) ? 'due' : null;
  }
  if (!plan && /รับ|เข้า|จริง|แล้ว|received|paid|actual/.test(t)) return 'got';
  return /ยอด|จำนวน(?!วัน|ครั้ง)|เงิน|บาท|แผน|มูลค่า|amount|plan|thb/.test(t) ? 'amt' : null;
}
/** The installment a header names and what of it the column holds, or null. A bare "PAY1" is the old tracker's cell of
 *  what came in; a bare "งวด 1" the amount planned. */
export function payColumn(h: string): { n: number; k: PayKind } | null {
  const t = headText(h), m = /(pay(?:ment)?|งวด(?:ที่)?|instal?lment)\s*(?:no\.?\s*|#\s*)?(\d{1,2})(?!\d)/.exec(t);
  if (!m || !+m[2] || +m[2] > PLAN_MAX) return null;
  const rest = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(OF_TAX, ' ').replace(/(เข้า|โอน)\s*บัญชี/, '$1').replace(/^[\s():/|._-]+|[\s():/|._-]+$/g, '');
  const k = rest ? payKind(rest) : m[1].startsWith('pay') ? 'cell' : 'amt';
  return k && { n: +m[2], k };
}
/** A file's columns of installments: of two that say the same the first (the other is named, unread). */
const payColumns = (head: string[]) =>
  head.flatMap((h, i) => (payColumn(h) ? [{ i, ...payColumn(h)! }] : [])).filter((p, j, all) => all.findIndex((x) => x.n === p.n && x.k === p.k) === j);

type Field = 'no' | 'year' | 'section' | 'client' | 'contact' | 'phone' | 'email' | 'resp' | 'co' | 'referral' | 'contactDate' | 'jobStatus' | 'closedDate' | 'source' | 'service' | 'forecast' | 'actual' | 'result' | 'resultDate';
/** A table's columns by their headers: the old tracker's, this app's, and the plain words for them. */
const FIELDS: [Field, RegExp][] = [
  ['no', /^(no\.?|ลำดับ(ที่)?|ที่|#)$/],
  ['year', /^(ปี(งาน|ของงาน)?( ?พ\.?ศ\.?)?|year)$/],
  ['section', /^(หมวด(หมู่)?|section)$/],
  ['client', /^((potential )?client( name)?|customer( name)?|(ชื่อ)?(ลูกค้า|บริษัท(ลูกค้า)?|หน่วยงาน|องค์กร))$/],
  ['contact', /^(contact( person| name)?|(ชื่อ)?ผู้ติดต่อ|ผู้ประสานงาน)$/],
  ['phone', /^(phone|tel\.?|mobile|เบอร์(โทร)?(ศัพท์)?(ติดต่อ)?|เบอร์มือถือ|โทร(ศัพท์)?|มือถือ)$/],
  ['email', /^(e-?mail|อีเมล์?)$/],
  ['resp', /^(responsible|resp|ผู้(รับผิดชอบ|ดูแล)( ?\(?หลัก\)?)?)$/],
  ['co', /^(ผู้(รับผิดชอบ|ดูแล) ?\(?(รอง|ร่วม)\)?|co[ -]?owners?)$/],
  ['referral', /^(referral|ผู้แนะนำ)$/],
  ['contactDate', /^(วันที่ติดต่อ|contact date)$/],
  ['jobStatus', /^(สถานะงาน|job status)$/],
  ['closedDate', /^(วันที่ปิดงาน|closed date)$/],
  ['source', /^sources?$/],
  ['service', /^(services?|บริการ)$/],
  ['forecast', /^(forecast( revenue)?|มูลค่างาน)$/],
  ['actual', /^actual( revenue)?$/],
  ['result', /^(ผล(การขาย|งาน)?|result|(การติดตาม ?\/ ?)?follow status|closed deal)$/],
  ['resultDate', /^(วันที่(ได้งาน|ทราบผล)|won date)$/],
];
const DATE_TH: Partial<Record<Field, string>> = { contactDate: 'วันที่ติดต่อ', closedDate: 'วันที่ปิดงาน', resultDate: 'วันที่ทราบผล' };
const BAHT = / ?\((บาท|thb)\)/;
const fieldOf = (h: string) => {
  const t = headText(h), word = t.replace(BAHT, '').replace(/[ :*]+$/, ''), f = FIELDS.find(([, re]) => re.test(word))?.[0];
  // ("(บาท)" says it is money, so none of the others)
  return BAHT.test(t) && f !== 'forecast' && f !== 'actual' ? undefined : f;
};
/** What each column of a table is read as. */
interface Cols {
  f: Partial<Record<Field, number>>;
  pay: { i: number; n: number; k: PayKind }[];
  /** the dated steps (CALL1 …, a step of the team's own) */
  stage: { i: number; name: string }[];
  /** a column ticked for a SOURCE or a service */
  tick: { i: number; k: 'source' | 'service'; name: string }[];
}
const named = (list: string[], h: string) => list.find((x) => svcKey(joinAm(x)) === svcKey(clean(h)));
function columnsOf(head: string[], cfg: Lists): Cols {
  const c: Cols = { f: {}, pay: payColumns(head), stage: [], tick: [] };
  const srcs = [...cfg.sources, ...DEFAULT_SOURCES], svcs = [...cfg.services, ...DEFAULT_SERVICES];
  head.forEach((h, i) => {
    if (!h.trim() || payColumn(h)) return;
    const f = fieldOf(h);
    if (f) return void (c.f[f] ?? (c.f[f] = i));
    const st = /^(call|follow) ?(\d)$/.exec(headText(h)), own = named(cfg.stages, h);
    if (st || own || headText(h) === 'quotation') return void c.stage.push({ i, name: st ? st[1].toUpperCase() + st[2] : own || 'QUOTATION' });
    // a name of both lists (the old tracker's "Course Training"): its SOURCE column comes first
    const s = named(srcs, h), v = named(svcs, h), k = s && !(v && c.tick.some((x) => x.k === 'source' && x.name === s)) ? 'source' : 'service';
    if (s || v) c.tick.push({ i, k, name: (k === 'source' ? s : v)! });
  });
  return c;
}
/** Where a table's header is: the first of its top rows that has a column for the client. -1: none. */
const headRow = (grid: string[][]) => grid.slice(0, 15).findIndex((r) => r.some((h) => fieldOf(h) === 'client'));

// ------------------------------------------------------------------ opening a file

const NO_ROWS = 'ยังไม่มีรายการลูกค้าในไฟล์นี้';
const BROKEN = 'เปิดไฟล์นี้ไม่ได้ ไฟล์อาจเสียหรือดาวน์โหลดมาไม่ครบ ลองบันทึกใหม่แล้วเลือกอีกครั้ง';
/** Columns only the old tracker's Google Sheet has: one of them beside "client" tells it from a table with English
 *  headers. */
const SHEET_ONLY = ['contactName', 'contactDate', 'jobStatus', 'closedDate', 'statusJob', 'statusDeal', 'statusOverall', 'progress', 'paymentSchedule', 'syncId', 'config'];
/** Open a file and say what it is. Throws, in words for the person who picked it, when it cannot be imported. */
export async function openTrackerFile(f: File): Promise<TrackerFile> {
  try {
    return await opened(f);
  } catch (e) {
    // (what nobody thought of comes in English)
    throw /[ก-๙]/.test(e instanceof Error ? e.message : '') ? e : new Error(BROKEN);
  }
}
async function opened(f: File): Promise<TrackerFile> {
  const low = (f.name || '').toLowerCase();
  const t: TrackerFile = { name: f.name || '', kind: 'table', needsYear: true, yearHint: /(?:^|\D)(25[4-9]\d)(?!\d)/.exec(low)?.[1] || '', head: [], rows: [] };
  if (low.endsWith('.json')) {
    let o: unknown;
    try {
      o = JSON.parse((await f.text()).replace(/^\ufeff/, ''));
    } catch {
      throw new Error('ไฟล์ JSON นี้อ่านไม่ได้ อาจดาวน์โหลดมาไม่ครบ ลองสำรองข้อมูลจาก Sales Tracker เดิมใหม่');
    }
    parseTrackerJson(o, ''); // (says so when it is some other JSON)
    Object.assign(t, { kind: 'json', json: o });
  } else {
    let grids: string[][][] = [];
    if (low.endsWith('.csv')) {
      const text = decodeTrackerText(await f.arrayBuffer()).text;
      // the separator is the first line's, then (a title stands over the table) any that gives a header
      for (const by of ['', ',', ';', '\t']) if (!grids.some((g) => headRow(g) >= 0)) grids = [csvGrid(text, by, noEnd)];
    } else if (low.endsWith('.xlsx')) grids = await Promise.all((await sheetNames(f)).map(async (s) => (await sheetGrid(f, s)).map((r) => r.cells)));
    else if (low.endsWith('.xls')) throw new Error('ไฟล์ .xls รุ่นเก่า: เปิดใน Excel แล้วบันทึกเป็น .xlsx ก่อน');
    else throw new Error('รองรับไฟล์ .json (สำรองข้อมูลจาก Sales Tracker เดิม) .csv และ .xlsx');
    // (a workbook: the first sheet with a client column)
    const grid = grids.find((g) => headRow(g) >= 0);
    if (!grid) throw new Error('ไม่พบคอลัมน์ชื่อลูกค้าในไฟล์นี้ ใช้ไฟล์จาก Sales Tracker เดิม หรือแบบฟอร์มของหน้านี้');
    const at = headRow(grid);
    t.head = grid[at].map((h) => clean(h));
    t.rows = grid.slice(at + 1).filter((r) => r.some((x) => x.trim()));
    if (t.head.includes('client') && t.head.some((h) => SHEET_ONLY.includes(h))) t.kind = 'sheet';
    if (t.head.includes('รหัสบริษัท') && t.head.includes('แผนชำระ')) throw new Error('ไฟล์นี้เป็นไฟล์ที่ส่งออกจากระบบนี้ ทำไว้เปิดดูใน Excel นำเข้ากลับไม่ได้');
    if (t.head.some((h) => /^(งวด(ที่)?|installment)$/.test(headText(h))) && !t.head.some(payColumn) && t.head.some((h) => payKind(headText(h))))
      throw new Error('ไฟล์นี้ใส่งวดละ 1 แถว แต่ระบบอ่านงานละ 1 แถว ให้ใส่แต่ละงวดเป็นคอลัมน์ เช่น "งวด 1 ยอดตามแผน" "งวด 1 ครบกำหนด" "งวด 2 ยอดตามแผน"');
  }
  // read once with no year to give: the jobs that need one are under NO_YEAR
  const { data } = readTracker(t, NO_YEAR, { sources: [], services: [], stages: [] }, todayISO());
  if (!data.some((x) => x.clients.length)) throw new Error(NO_ROWS);
  t.needsYear = data.some((x) => x.year === NO_YEAR && x.clients.length);
  return t;
}
const NO_YEAR = '?';
const noEnd = (line: number) => {
  throw new Error(`ไฟล์ CSV นี้มีเครื่องหมายคำพูด (") เปิดไว้แต่ไม่ปิด เริ่มที่บรรทัด ${line} แถวหลังจากนั้นจึงอ่านไม่ได้ ลองเปิดใน Excel แล้วบันทึกเป็น .xlsx`);
};
/** A row's year as Buddhist-era text: "2570", "2027", "พ.ศ. 2570", "2569 (2026)"; '' when it is none, or two of them. */
const yearOf = (v: string) => {
  const all = [...headText(v).matchAll(/(?:^|\D)((?:20|25)\d\d)(?!\d)/g)].map((m) => (+m[1] < 2400 ? +m[1] + 543 : +m[1]));
  return new Set(all).size === 1 ? String(all[0]) : '';
};

// ------------------------------------------------------------------ reading it

/** An installment as the file has it: texts, as typed. `step`: the PAY step the row has for it (the old tracker writes
 *  what came in there too). */
interface RawPay { n: number; amt: string; due: string; got: string; rcv: string; step?: DealStep }
const noPay = (n: number): RawPay => ({ n, amt: '', due: '', got: '', rcv: '' });
/** What a row carries beside the tracker's own columns, for withPays. `dates`: a row of the old tracker that has a place
 *  for the days its money came in. */
interface RowMore { pays: RawPay[]; raw: { client: string; contactName: string }; no?: string; warn: string[]; dates?: boolean }

/** The rows of a file, by year (`year` where it says none), with each job's installments as its payment plan. `undated`
 *  not said: money without a day waits in a file with a place for its days; it counts in one without, where an Actual is
 *  all there is. */
export function readTracker(t: TrackerFile, year: string, cfg: Lists, today: string, undated?: Undated): TrackerRead {
  const out: TrackerRead = { data: [], plans: false, unread: [], notes: [], wait: undated === 'wait' };
  // one order for the days of the whole file (Excel saves them all one way)
  let mf = false, dayCols = false;
  const more = new Map<unknown, RowMore>(), stray: string[] = [];
  if (t.kind === 'json') {
    const rows = t.json!.rows as Record<string, unknown>[];
    const isRow = (r: unknown): r is Record<string, unknown> => !!r && typeof r === 'object' && (r as Record<string, unknown>).type !== 'section';
    const own = new Map(rows.filter(isRow).map((r) => [r, scheduleOf(r)]));
    mf = monthFirstOf(rows.filter(isRow).flatMap((r) => [r.contactDate, r.closedDate, ...own.get(r)!.pays.flatMap((p) => [p.due, p.rcv])]));
    out.plans = rows.some((r) => isRow(r) && !!r.paymentSchedule);
    out.data = [parseTrackerJson({ ...t.json, rows: rows.map((r) => (isRow(r) ? tidy(r, own.get(r)!.pays, own.get(r)) : r)) }, year)];
  } else {
    const c = t.kind === 'sheet' ? sheetCols(t.head) : columnsOf(t.head, cfg);
    const F = t.kind === 'sheet' ? ['contactDate', 'closedDate'].map((x) => t.head.indexOf(x)) : [c.f.contactDate, c.f.closedDate, c.f.resultDate];
    mf = monthFirstOf(t.rows.flatMap((r) => [...F, ...c.pay.filter((p) => p.k === 'due' || p.k === 'rcv').map((p) => p.i)].map((i) => (i != null && i >= 0 ? r[i] : ''))));
    out.plans = c.pay.some((p) => p.k === 'amt' || p.k === 'due') || t.head.includes('paymentSchedule');
    dayCols = c.pay.some((p) => p.k === 'rcv' || p.k === 'cell');
    const rows = t.kind === 'sheet' ? sheetRows(c) : tableRows(c);
    if (stray.length) out.notes.push(`ชื่อในคอลัมน์ผู้ดูแลรอง ${stray.length} แถวไม่ได้อยู่ใต้งานใด จึงไม่ได้นำเข้า (${stray.join(' | ')})`);
    rows.forEach((r) => {
      const typed = clean(r.year), y = yearOf(typed);
      if (typed && !y) more.get(r)!.warn.push(`ปีเขียนว่า "${typed}" ใส่ไว้ที่ปี ${year}`);
      r.year = y || year;
    });
    out.data = parseTrackerSheet(rows);
    out.unread = unreadOf(t, c);
  }
  if (!undated) out.wait = dayCols || out.data.some((d) => d.clients.some((c) => more.get(c.src)?.dates));
  out.data.forEach((d) => (d.clients = d.clients.map(withPays)));
  return out;

  /** A row of the tracker with its text tidied, and what withPays needs beside it. */
  function tidy(r: Record<string, unknown>, pays: RawPay[], x: Partial<RowMore> = {}): Record<string, unknown> {
    const text = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'string' && k !== 'progress' && k !== 'paymentSchedule' && k !== 'config' ? clean(v) : v]));
    const row = { ...text, client: clean(r.client).replace(/\s+/g, ' '), resp: peopleOf(r.resp), co: peopleOf(r.co), contactDate: dateOf(clean(r.contactDate), mf), closedDate: dateOf(clean(r.closedDate), mf) };
    more.set(row, { warn: [], ...x, pays, raw: { client: String(r.client ?? '').trim(), contactName: String(r.contactName ?? '').trim() } });
    return row;
  }
  /** What a CSV row has beyond the header: one of its cells may be two (an amount with a comma and no quotes). */
  function wide(r: string[]): string[] {
    const over = /\.csv$/i.test(t.name) ? r.slice(t.head.length).map(clean).filter(Boolean) : [];
    return over.length ? [`แถวนี้มีช่องเกินหัวตาราง (${over.map((x) => `"${x}"`).join(' ')}) ตัวเลขอาจเลื่อนช่อง`] : [];
  }
  /** A row that holds nothing but names in the column of the ผู้ดูแลรอง (people give each a row of its own): they are more of
   *  the job right over it (`job`); under a heading or a total, or before any job, of none, and that is said. */
  function moreCo(r: string[], filled: number[], c: Cols, job?: Record<string, unknown>): boolean {
    if (filled.length !== 1 || filled[0] !== c.f.co) return false;
    const who = peopleOf(r[filled[0]]);
    if (job) job.co = [job.co, who].filter(Boolean).join(', ');
    else if (who) stray.push(who);
    return true;
  }
  function sheetRows(c: Cols) {
    let job: Record<string, unknown> | undefined;
    return t.rows.flatMap((r) => {
      if (moreCo(r, filledOf(r), c, job)) return [];
      // (of a column that comes twice the first)
      const o: Record<string, unknown> = Object.fromEntries(t.head.map((h, i) => [h, r[i] ?? '']).reverse()), own = scheduleOf(o);
      const row = tidy({ ...o, resp: r[c.f.resp ?? -1], co: r[c.f.co ?? -1] }, merged(own.pays, cellsOf(r, c.pay)), { dates: own.dates, warn: [...wide(r), ...own.warn] });
      job = row.section === '__CONFIG__' ? undefined : row;
      return [row];
    });
  }
  function tableRows(c: Cols) {
    const rows: Record<string, unknown>[] = [], cell = (r: string[], i?: number) => (i == null ? '' : clean(r[i]));
    const svcs = [...cfg.services, ...DEFAULT_SERVICES], srcs = [...cfg.sources, ...DEFAULT_SOURCES];
    const items = (v: string, all: string[]) => v.split(/[,;|\n]/).map((x) => x.trim()).filter(Boolean).map((x) => named(all, x) || x);
    const money = new Set([c.f.forecast, c.f.actual, ...c.pay.map((x) => x.i)]);
    let section = '', broken = 0, job: Record<string, unknown> | undefined;
    // the Forecasts so far, of the table and of its section: a row that is their sum is no job
    const sums = { all: { n: 0, sum: 0 }, part: { n: 0, sum: 0 } }, totals: string[] = [];
    for (const r of t.rows) {
      const filled = filledOf(r), v = (f: Field) => cell(r, c.f[f]), name = v('client'), fc = parseAmount(v('forecast')) || 0;
      const isSum = fc > 0 && [sums.all, sums.part].some((x) => x.n > 1 && sat(x.sum) === sat(fc));
      const word = (name ? [name] : filled.filter((i) => !money.has(i)).map((i) => cell(r, i))).find((x) => SUM.test(x));
      if (word || (isSum && (name ? SUM_OF.test(name) : !v('contact')))) {
        totals.push(word || name || v('forecast'));
        sums.part = { n: 0, sum: 0 };
        job = undefined;
        continue;
      }
      if (moreCo(r, filled, c, job)) continue;
      // a row of one cell, neither the client's nor an amount, is the heading of the rows under it: "=== Retention ==="
      const lone = filled.length === 1 && !money.has(filled[0]) && (filled[0] !== c.f.client || /^=+.*=+$/.test(name)) ? cell(r, filled[0]) : '', lost = /^#[A-Z/]+[?!]?$/.test(lone);
      if (lost || (/[A-Za-zก-ฮ]/.test(lone) && !NOBODY.test(lone))) {
        section = lost ? '' : lone.replace(/^=+\s*|\s*=+$/g, '');
        if (lost) broken++;
        sums.part = { n: 0, sum: 0 };
        job = undefined;
        continue;
      }
      if (fc) [sums.all, sums.part].forEach((x) => (x.n++, (x.sum += fc)));
      const warn = wide(r);
      const day = (f: Field) => {
        const d = dateOf(v(f), mf);
        if (v(f) && !d) warn.push(`อ่าน${DATE_TH[f]}ไม่ได้ ("${v(f)}")`);
        return d;
      };
      const ticks = (k: 'source' | 'service') => c.tick.filter((x) => x.k === k && /[^\s0-]/.test(cell(r, x.i)) && !/^(no|false|ไม่)$/i.test(cell(r, x.i))).map((x) => x.name);
      const one = c.f.phone == null && c.f.email == null ? contactOf(v('contact')) : { name: v('contact'), phone: v('phone'), email: v('email') };
      const progress: Record<string, DealStep> = {};
      c.stage.forEach((x) => (progress[x.name] = stepOfCell(cell(r, x.i))));
      const res = stepOfCell(v('result')), won = day('resultDate');
      progress[DEAL_STAGE] = { d: won || res.d, n: /^(yes|ได้(งาน)?)$/i.test(res.n) ? 'YES' : /^(no|ไม่ได้(งาน)?)$/i.test(res.n) ? 'NO' : res.n };
      c.pay.filter((x) => x.k === 'cell').forEach((x) => (progress['PAY' + x.n] = stepOfCell(cell(r, x.i))));
      // closed by its status ("เปิด" holds "ปิด" too), or by a closing date where the status does not say it is open
      const st = v('jobStatus'), ended = day('closedDate') || dateOf(st.replace(/^(ปิดงาน|ปิด|closed)( ?เมื่อ)?\s*/i, ''), mf);
      const closed = /^(ปิด|closed)/i.test(st) || (!!ended && !/^(เปิด|open|ยังไม่)/i.test(st));
      if (ended && !closed) warn.push(`สถานะงานเขียนว่า "${st}" จึงไม่ได้ใช้วันที่ปิดงาน ${isoTh(ended)}`);
      // a row with nothing but installments is a job too (what the tracker's own columns hold is seen to by its parser)
      const bare = !name && !one.name && c.pay.some((x) => /[^\s0.–—-]/.test(cell(r, x.i)));
      job = tidy(
        {
          year: v('year'), section: v('section') || section, client: bare ? NO_NAME : c.f.client == null ? '' : r[c.f.client] ?? '', contactName: one.name, phone: one.phone, email: one.email, resp: v('resp'), co: v('co'), referral: v('referral'),
          contactDate: day('contactDate'), jobStatus: closed ? 'closed' : 'open', closedDate: closed ? ended : '', forecast: v('forecast'), actual: v('actual'),
          source: [...new Set([...items(v('source'), srcs), ...ticks('source')])], service: [...new Set([...items(v('service'), svcs), ...ticks('service')])], progress,
        },
        cellsOf(r, c.pay),
        { no: v('no'), warn },
      );
      rows.push(job);
    }
    if (broken) out.notes.push(`หัวข้อหมวด ${broken} แถวเสียตอนบันทึกจาก Excel (#NAME?) งานใต้หัวข้อนั้นจึงยังไม่มีหมวด`);
    if (totals.length) out.notes.push(`ไม่ได้นำแถวผลรวมเข้ามา ${totals.length} แถว (${totals.join(' | ')})`);
    return rows;
  }
  /** The job with its installments: its plan, its Actual, and what to look at. */
  function withPays(c: TrackerClient): TrackerClient {
    const x = more.get(c.src);
    if (!x) return c;
    const key = importKey({ ...c, ...x.raw }), was = x.raw.client || x.raw.contactName ? key : importKey(c);
    const r = readPays(x.pays, { forecast: c.forecast, actual: c.actual, actualText: c.actualText, day: (s) => dayOf(s, mf), today, wait: out.wait });
    // (a step keeps its own words, as the tracker's parser has them)
    const steps = Object.entries(r.steps).map(([p, s]) => [p, s && { d: s.d, n: c.progress[p]?.n || s.n }] as const);
    const progress = Object.fromEntries(
      Object.entries({ ...c.progress, ...Object.fromEntries(steps) }).filter(([p, s]) => s && !(/^PAY\d+$/.test(p) && !s.d && /^0*(\.0*)?$/.test(s.n.trim()))),
    ) as TrackerClient['progress'];
    const wrote = (h: string, v: string, n: number | null) => `${h} เขียนว่า "${v}" ${n == null ? 'อ่านเป็นตัวเลขไม่ได้ เว้นว่างไว้' : `ใช้ ${fmtMoney(n)}`} เก็บข้อความเดิมไว้ในประวัติของงาน`;
    const look = [
      ...(c.client === NO_NAME ? ['แถวนี้ไม่มีชื่อลูกค้า'] : []), ...x.warn, ...(c.forecastText ? [wrote('FORECAST', c.forecastText, c.forecast)] : []),
      ...(c.actualText && r.actual === c.actual ? [wrote('ACTUAL', c.actualText, c.actual)] : []), ...r.look,
    ];
    return {
      ...c, progress, actual: r.actual, actualText: r.actualText, ...(was !== importKey(c) ? { was } : {}), ...(x.no ? { no: x.no } : {}), ...(r.undated ? { noDay: r.undated } : {}),
      ...(r.pays ? { pays: r.pays } : {}), ...(r.old.length ? { old: r.old } : {}), ...(look.length ? { look } : {}),
    };
  }
}
/** The words of a row that sums up the ones over it; and how such a row may begin ("รวม TGO"), which only its amount tells
 *  from a client's name. */
const SUM = /^(?:(?:ยอด|ผล)?รวม(?:ทั้งหมด|ทั้งสิ้น|เงิน|ยอด|สุทธิ)?|(?:grand |sub ?)?total|sum)\s*:?$/i, SUM_OF = /^(?:(?:ยอด|ผล)?รวม|(?:grand |sub ?)?total|sum)/i;
/** The columns of a row that hold something. */
const filledOf = (r: string[]) => r.flatMap((x, i) => (clean(x) ? [i] : []));
/** What stands for nobody in a cell of people. */
const NOBODY = /^(?:[-–—]*|ไม่มี)$/;
/** A cell of people as lib/owners.ts takes it apart, without what is nobody: "|" parts two names as "," does. (a backup may
 *  hold a list, and what is no text in it is no name) */
const peopleOf = (v: unknown) =>
  clean([v].flat().filter((x) => typeof x === 'string').join(',')).split(/[,;|\r\n]/).map((x) => x.trim()).filter((x) => !NOBODY.test(x)).join(', ');
/** A day typed for an installment as yyyy-mm-dd; '' when it is none, or not of this century (a slip of the keyboard). */
const dayOf = (s: string, monthFirst: boolean) => {
  const d = none(s) ? '' : dateOf(clean(s), monthFirst);
  return d > '2000' && d < '2100' ? d : '';
};

/** A cell of JSON as the object it holds, {} for none; undefined: it is broken, or something else. */
const jsonOf = (v: unknown): Record<string, unknown> | undefined => {
  try {
    const o: unknown = (typeof v === 'string' ? JSON.parse(v || '{}') : v) ?? {};
    return typeof o === 'object' && (!Array.isArray(o) || !o.length) ? (o as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
};
/** The installments of a row of the old tracker: its paymentSchedule, and what came in once more in the PAY steps of its
 *  progress (all a row from before installments has). */
function scheduleOf(r: Record<string, unknown>): { pays: RawPay[]; warn: string[]; dates: boolean } {
  const by = new Map<number, RawPay>(), s = (v: unknown) => (v == null ? '' : clean(v)), plan = jsonOf(r.paymentSchedule), steps = jsonOf(r.progress);
  const each = (o: Record<string, unknown> | undefined, put: (n: number, v: unknown) => RawPay) =>
    Object.entries(o || {}).forEach(([k, v]) => {
      const n = +(/^pay\s*(\d{1,2})$/i.exec(k)?.[1] || 0);
      if (n && n <= PLAN_MAX) by.set(n, put(n, v));
    });
  each(plan, (n, v) => {
    const x = (v || {}) as Record<string, unknown>;
    return { n, amt: s(x.plannedAmount), due: s(x.dueDate), got: s(x.actualAmount), rcv: s(x.paidDate) };
  });
  each(steps, (n, v) => {
    const st = (typeof v === 'string' ? { d: '', n: v } : v || {}) as DealStep;
    return { ...(by.get(n) || noPay(n)), step: { d: s(st.d), n: s(st.n) } };
  });
  return {
    pays: [...by.values()].sort((a, b) => a.n - b.n), dates: by.size > 0,
    warn: [...(plan ? [] : ['อ่านงวดเงินของแถวนี้ไม่ได้ ข้อมูลงวดในไฟล์เสีย (paymentSchedule)']), ...(steps ? [] : ['อ่านขั้นตอนของแถวนี้ไม่ได้ ข้อมูลในไฟล์เสีย (progress)'])],
  };
}
/** The installments a sheet's or a table's columns give a row. */
function cellsOf(r: string[], cols: Cols['pay']): RawPay[] {
  const by = new Map<number, RawPay>();
  cols.forEach(({ i, n, k }) => {
    const v = clean(r[i]), x = by.get(n) || by.set(n, noPay(n)).get(n)!;
    if (k === 'cell') x.step = stepOfCell(v);
    else x[k] = v;
  });
  return [...by.values()].sort((a, b) => a.n - b.n);
}
/** A sheet's schedule and its own columns: what the schedule leaves empty comes from the columns (a day only with the same
 *  amount). */
const merged = (a: RawPay[], b: RawPay[]): RawPay[] =>
  [...new Set([...a, ...b].map((x) => x.n))].sort((x, y) => x - y).map((n) => {
    const p = a.find((x) => x.n === n) || noPay(n), q = b.find((x) => x.n === n) || noPay(n), other = !!p.got && !!q.got && amountOf(p.got) !== amountOf(q.got);
    return { n, amt: p.amt || q.amt, due: p.due || q.due, got: p.got || q.got, rcv: p.rcv || (other ? '' : q.rcv), step: p.step || q.step };
  });
/** The Google Sheet's own columns are read by parseTrackerSheet; beside them only installments and who looks after the job. */
function sheetCols(head: string[]): Cols {
  const at = (...is: ((h: string) => boolean)[]) => is.map((f) => head.findIndex(f)).find((i) => i >= 0);
  return { f: { resp: at((h) => h === 'resp', (h) => fieldOf(h) === 'resp'), co: at((h) => fieldOf(h) === 'co') }, stage: [], tick: [], pay: payColumns(head) };
}
const SHEET_COLS = [...SHEET_ONLY, 'year', 'section', 'client', 'contact', 'phone', 'email', 'resp', 'referral', 'forecast', 'actual', 'source', 'service', 'id', 'no', 'order', 'updatedAt'];
/** The columns that hold something and are not read (of two with one name the second). */
function unreadOf(t: TrackerFile, c: Cols): string[] {
  const read = new Set([...Object.values(c.f), ...c.pay.map((x) => x.i), ...c.stage.map((x) => x.i), ...c.tick.map((x) => x.i)]);
  if (t.kind === 'sheet') SHEET_COLS.forEach((h) => read.add(t.head.indexOf(h)));
  const width = t.rows.reduce((w, r) => Math.max(w, r.length), t.head.length);
  return Array.from({ length: width }, (_, i) => i)
    .filter((i) => !read.has(i) && t.rows.some((r) => clean(r[i]) && r.filter((x) => x.trim()).length > 1))
    .map((i) => t.head[i] || `คอลัมน์ ${colName(i)} (ไม่มีหัวคอลัมน์)`);
}

/** A cell of the old tracker's table: "[2026-01-05] โทรแล้ว" → the day and the note. */
function stepOfCell(v: string): DealStep {
  const m = /^\[?(\d{4}-\d\d-\d\d)\]?\s*/.exec(v);
  return m ? { d: m[1], n: v.slice(m[0].length).trim() } : { d: '', n: v };
}

const TEL = /\+?\d[\d-]{6,}\d(?:\s*(?:ต่อ|ext\.?|#)\s*\d+)?/;
/** The one cell the old tracker joins its three contact fields in, "name / phone / e-mail", taken apart again, the ways
 *  people filled those fields: a number and an e-mail with nothing between, the same text in two of them, a name in the
 *  phone's, a phone or an e-mail in the name's. */
function contactOf(cell: string): { name: string; phone: string; email: string } {
  const parts = cell.split(' / ').map((x) => x.trim()), name: string[] = [], phone: string[] = [], mail: string[] = [];
  parts.forEach((p, i) => {
    if (!p || parts.indexOf(p) < i) return;
    const g = /^(0\d{1,2}-?\d{3}-?\d{3,4})([A-Za-z].*)$/.exec(p);
    if (g && MAIL_IN.exec(g[2])?.[0] === g[2]) return void (phone.push(g[1]), mail.push(g[2]));
    if (MAIL_IN.exec(p)?.[0] === p) return void mail.push(p);
    if (i && /^[+\d\-\s,()#]*(?:ต่อ\s*\d+)?$/.test(p) && /\d{4}/.test(p)) return void phone.push(p.replace(/\s*,\s*/g, ', '));
    const tel = i ? TEL.exec(p)?.[0] : '';
    if (tel) phone.push(tel.trim());
    name.push(tel ? p.replace(tel, ' ').trim() : p);
  });
  let text = name.filter(Boolean).join(', ');
  // one still missing: the first of its kind in the name's text
  const take = (re: RegExp, to: string[]) => {
    const m = !to.length && re.exec(text)?.[0];
    if (m) (to.push(m.trim()), (text = text.replace(m, '')));
  };
  take(MAIL_IN, mail);
  take(TEL, phone);
  return { name: text.replace(/\s+/g, ' ').replace(/\s*,(\s*,)+/g, ',').replace(/^[ ,]+|[ ,]+$/g, ''), phone: phone.join(', '), email: mail.join(', ') };
}

// ------------------------------------------------------------------ the installments of a job

interface PayCtx { forecast: number | null; actual: number | null; actualText: string; day: (s: string) => string; today: string; wait: boolean }
interface PaysRead {
  pays?: TrackerPay[]; actual: number | null; actualText: string; look: string[];
  /** PAY steps the row gets from its installments; null: one it had, taken out, its words kept in the installment's note
   *  or, without a plan, in `old` for the job's history */
  steps: Record<string, DealStep | null>; old: string[];
  /** money that nothing dates, where nothing is planned: what PayCtx.wait decides on */
  undated: number;
}
const none = (s: string) => !s || /^[-–—]+$/.test(s);
/** An amount typed: null = none ("", "-", 0); undefined = not one clear amount (words, a range, "50%", which Excel
 *  saves as 0.5). */
const amountOf = (s: string) => {
  const n = none(s) ? null : parseAmount(s);
  return n === 0 ? null : n != null && n < 1 ? undefined : n;
};
const sat = (n: number) => Math.round(n * 100) / 100;
const NOT_YET = 'จึงยังไม่นับเป็นเงินที่รับแล้ว เก็บตัวเลขเดิมไว้ในประวัติของงาน';

/** An installment with its texts read: planned `a`, due `d`, received `g`, on the day `r`. null and '' = nothing typed,
 *  undefined = something nobody can read. */
interface Line extends RawPay {
  a: number | null | undefined; d: string | undefined; g: number | null | undefined; r: string | undefined;
  /** 0 is typed for what came in */
  zero: boolean;
  /** what the file says came in, word for word: its own columns, then its PAY step */
  said: string[];
}
/** What an installment's own words leave empty comes from its PAY step (but words are no amount to one that has the day,
 *  and another amount's day is not this one's). Where the two disagree its own count, and `look` says so. */
function lineOf(p: RawPay, x: PayCtx, look: string[]): Line {
  const day = (s: string) => (none(s) ? '' : x.day(s) || undefined), text = (d: string, n: string) => [none(d) ? '' : `[${d}]`, none(n) ? '' : n].filter(Boolean).join(' ');
  const s = p.step || { d: '', n: '' }, own = amountOf(p.got), its = amountOf(s.n), d1 = day(p.rcv), d2 = day(s.d), two = !!own && !!its && own !== its;
  if (two) look.push(`งวด ${p.n} ในไฟล์มียอดรับสองค่า ${fmtMoney(own)} กับ ${fmtMoney(its)} ใช้ ${fmtMoney(own)}`);
  if (d1 && d2 && d1 !== d2) look.push(`งวด ${p.n} ในไฟล์มีวันที่รับสองวัน ${isoTh(d1)} กับ ${isoTh(d2)} ใช้ ${isoTh(d1)}`);
  const got = own === null && !none(s.n) && (its || none(p.rcv)) ? s.n : p.got, rcv = none(p.rcv) && !two ? s.d : p.rcv, g = amountOf(got);
  return {
    ...p, got, rcv, step: text(s.d, s.n) ? s : undefined, a: amountOf(p.amt), d: day(p.due), g, r: day(rcv), zero: g === null && !none(got),
    said: [...new Set([text(p.rcv, p.got), text(s.d, s.n)])].filter(Boolean),
  };
}

/** The rules at the head of this file, for one job. */
function readPays(raw: RawPay[], x: PayCtx): PaysRead {
  const look: string[] = [], old: string[] = [], steps: PaysRead['steps'] = {}, lines = raw.map((p) => lineOf(p, x, look));
  const come = (r: string | undefined) => !!r && r <= x.today, sum = (ps: Line[]) => sat(ps.reduce((s, p) => s + (p.g || 0), 0));
  /** Came in on a day that has come (nothing typed for how much: as planned). */
  const isIn = (p: Line) => come(p.r) && p.g !== undefined && !p.zero;
  /** What is wrong with the day of one that did not. */
  const unsure = (p: Line) => (p.r === '' ? `มียอดรับ ${fmtMoney(p.g!)} แต่ไม่มีวันที่รับ` : p.r === undefined ? `อ่านวันที่รับไม่ได้ ("${p.rcv}")` : `วันที่รับ ${isoTh(p.r)} ยังมาไม่ถึง`);
  const last = (ps: Line[]) => ps.reduce<Line | undefined>((a, p) => (a && a.r! > p.r! ? a : p), undefined);

  // What the file says came in: on a day; on none (`bare`); on one that is no day, or has not come yet (`lost`). `noted`:
  // a day that has come, with words or nothing for the amount: the typed Actual's, where there is one.
  const ins = lines.filter((p) => p.g && isIn(p)), bare = lines.filter((p) => p.g && p.r === ''), lost = lines.filter((p) => p.g && p.r !== '' && !isIn(p));
  const noted = lines.filter((p) => come(p.r) && !p.g && !p.zero), dated = sum(ins), typed = x.actualText || fmtMoney(x.actual), actual = x.actual || 0;
  // The Actual with a day to it, and with what has none: the typed one, as far as the installments bear it out.
  const upTo = (most: number) => (actual && (actual <= most || (most && actual - most < 1)) ? actual : most);
  const byNote = !lost.length && !!noted.length && actual - dated >= 1, sure = byNote ? actual : upTo(dated);
  const said = sat(dated + sum(bare)), all = lost.length ? upTo(said) : actual || said, undated = sat(all - sure), value = x.wait ? sure : all;

  // (words at the old PAY1 with nothing planned there are its step's note, not an installment; nor is a 0)
  const L = lines.filter((p) => p.a !== null || p.d !== '' || p.g || (!p.step && (p.g === undefined || p.r !== '')));
  // Nothing planned: what came in is the plan where nothing of the Forecast is left out, or where it came in several times
  // and one more installment can hold the rest; not where the Actual counts money that has no day.
  const forecast = x.forecast || 0, paid = sum(L), rest = sat(forecast - paid), end = Math.max(0, ...L.map((p) => p.n)), planned = L.some((p) => p.a), known = x.wait || !undated;
  const more = !planned && known && rest > 0 && ins.length > 1 && Math.abs(sure - dated) < 1 && end < PLAN_MAX && !whtRate(forecast, paid);
  return planned || more || (known && paid > 0 && rest <= 0) ? plan() : plain();

  function plan(): PaysRead {
    let got = 0, any = false;
    const pays = L.map((p): TrackerPay => {
      const amt = p.a ?? p.g ?? null, line: TrackerPay = { n: p.n, amt, due: p.d || '', rcv: '', got: null, note: '' }, say = (s: string) => look.push(`งวด ${p.n} ${s}`);
      if (p.a === undefined) say(`อ่านยอดตามแผนไม่ได้ ("${p.amt}") ${p.g ? `ใช้ยอดที่รับ ${fmtMoney(p.g)}` : 'ใส่งวดไว้โดยยังไม่มียอด'}`);
      if (p.d === undefined) say(`อ่านวันครบกำหนดไม่ได้ ("${p.due}") ใส่งวดไว้โดยยังไม่มีวัน`);
      if (p.a === null && p.g == null) say(p.d ? 'มีวันครบกำหนดแต่ไม่มียอด' : 'มีวันที่รับแต่ไม่มียอด');
      if (isIn(p) && amt != null) {
        any = true;
        got = sat(got + (p.g ?? amt));
        const left = p.g ? sat(amt - p.g) : 0;
        if (left) say(`รับ ${fmtMoney(p.g)} ${left > 0 ? `จากแผน ${fmtMoney(amt)} ยังนับค้างรับ ${fmtMoney(left)}` : `มากกว่าแผน ${fmtMoney(amt)}`}`);
        return { ...line, rcv: p.r!, got: p.g ?? null };
      }
      // said to be received, but not surely: it waits, with what the file says as its note
      if (p.g !== null || p.r !== '') {
        const words = p.g === undefined || p.zero;
        line.note = 'ในไฟล์ที่นำเข้า' + (words ? `ยอดรับเขียนว่า "${p.got}"${none(p.rcv) ? '' : ` วันที่ ${p.rcv}`}` : [p.g ? `มียอดรับ ${fmtMoney(p.g)}` : '', p.r === '' ? 'แต่ไม่มีวันที่รับ' : `วันที่รับเขียนว่า "${p.rcv}"`].filter(Boolean).join(' '));
        if (p.step && p.g) steps['PAY' + p.n] = null; // (the note has it: a PAY step with words is a paid one)
        if (p.g === undefined) say(`อ่านยอดที่รับไม่ได้ ("${p.got}") ใส่ไว้เป็นรอรับ`);
        else if (p.zero && come(p.r)) say(`ยอดที่รับเป็น 0 แต่มีวันที่รับ ${isoTh(p.r!)} ใส่ไว้เป็นรอรับ`);
        else if (!isIn(p)) say(`${unsure(p)} ใส่ไว้เป็นรอรับ`);
      }
      return line;
    });
    if (more) {
      pays.push({ n: end + 1, amt: rest, due: '', rcv: '', got: null, note: 'ส่วนที่เหลือจาก FORECAST ไฟล์ที่นำเข้าไม่มียอดตามแผนของงวดนี้' });
      look.push(`รับแล้ว ${fmtMoney(dated)} จาก FORECAST ${fmtMoney(forecast)} ใส่ส่วนที่เหลือ ${fmtMoney(rest)} เป็นงวด ${end + 1} ที่ยังไม่มีวันครบกำหนด`);
    }
    const total = sat(pays.reduce((s, p) => s + (p.amt || 0), 0)), of = { pays, look, old, steps, undated: planned ? 0 : undated };
    if (x.forecast != null && Math.abs(total - x.forecast) >= 1) look.push(`รวมทุกงวด ${fmtMoney(total)} ไม่เท่ากับ FORECAST ${fmtMoney(x.forecast)} ค้างรับคิดจากงวด`);
    // nothing in the plan dates the typed Actual: not received either
    if (actual && !any) {
      look.push(`ACTUAL ${typed} ไม่มีวันที่รับ ${NOT_YET}`);
      return { ...of, actual: null, actualText: typed };
    }
    // (with a plan the app counts what came in with its installments, whatever the Actual typed)
    if (actual && Math.abs(got - actual) >= 1) look.push(`ACTUAL ${typed} ไม่เท่ากับยอดรับตามงวด ${fmtMoney(got)} ใช้ยอดตามงวด`);
    return { ...of, actual: x.actual, actualText: x.actualText };
  }

  function plain(): PaysRead {
    const of = (p: Line) => 'PAY' + p.n, say = (p: Line, s: string) => look.push(`งวด ${p.n} ${s}`);
    lines.forEach((p) => {
      if (p.a === undefined) say(p, `อ่านยอดตามแผนไม่ได้ ("${p.amt}")`);
      if (p.d === undefined) say(p, `อ่านวันครบกำหนดไม่ได้ ("${p.due}")`);
      if (p.d) say(p, `มีวันครบกำหนด ${isoTh(p.d)} แต่ไม่มียอดตามแผน`);
      if (p.g === undefined && !p.step) say(p, `อ่านยอดที่รับไม่ได้ ("${p.got}")`);
    });
    if (lines.some((p) => p.a === undefined || p.d !== '')) look.push('ไม่มียอดตามแผนที่อ่านได้ จึงยังไม่ตั้งแผนชำระ');

    // The PAY steps: what came in gets its day; what waits leaves them, for one with words is a paid one to the app.
    const on = byNote ? last([...noted, ...ins]) : last(ins), waits = x.wait ? [...bare, ...lost] : lost;
    const toOld = (p: Line) => {
      steps[of(p)] = null;
      old.push(`${of(p)} เดิม ${p.said.map((t) => `"${t}"`).join(' กับ ')}`);
    };
    ins.forEach((p) => (steps[of(p)] = { d: p.r!, n: p.step?.n || fmtMoney(p.g!) }));
    if (!x.wait) bare.forEach((p) => p.step || (steps[of(p)] = { d: '', n: fmtMoney(p.g!) }));
    if (byNote) steps[of(on!)] = { d: on!.r!, n: on!.step?.n || (on!.g ? fmtMoney(on!.g) : '') };
    lines.filter((p) => waits.includes(p) || (!p.step && p !== on && (p.g === undefined || noted.includes(p)))).forEach(toOld);
    noted.filter((p) => !p.step && p !== on && p.g === null).forEach((p) => say(p, `มีวันที่รับ ${isoTh(p.r!)} แต่ไม่มียอด`));

    // The Actual, and what is said of it.
    const told = (ps: Line[]) => ps.forEach((p) => say(p, `${unsure(p)} ${NOT_YET}`));
    let text = x.actualText;
    if (actual && actual - value >= 1) {
      text = typed;
      // (the installments that wait say it all where they are what it has more)
      const same = waits.length > 0 && Math.abs(actual - value - sum(waits)) < 1;
      told(same || value ? waits : lost);
      if (!same) look.push(`ACTUAL ${typed} ${value ? `ไม่เท่ากับยอดรับตามงวด ${fmtMoney(value)} ใช้ยอดตามงวด เก็บตัวเลขเดิมไว้ในประวัติของงาน` : `ไม่มีวันที่รับ ${NOT_YET}`}`);
    } else {
      const counted = x.wait ? dated : said, day = on && isoTh(on.r!);
      told(waits);
      if (!actual && value) look.push(text ? `ACTUAL เขียนว่า "${text}" ใช้ยอดรับตามงวดรวม ${fmtMoney(value)} เก็บข้อความเดิมไว้ในประวัติของงาน` : `ACTUAL ในไฟล์เป็น 0 หรือว่าง ใช้ยอดรับตามงวดรวม ${fmtMoney(value)}`);
      if (byNote) look.push(`ACTUAL ${typed} นับเป็นรับแล้วในวันที่ของ ${of(on!)} ${day}${on!.step?.n ? ` ("${on!.step.n}")` : ''}`);
      else if (actual && dated && Math.abs(actual - counted) >= 1) look.push(`ACTUAL ${typed} ไม่เท่ากับยอดรับตามงวด ${fmtMoney(counted)} ใช้ ACTUAL ตามไฟล์`);
      if (value && !on) look.push(`ACTUAL ${actual ? typed : fmtMoney(value)} ไม่มีวันที่รับ นับเป็นรับแล้ว แต่ไม่อยู่ในเดือนไหนของ Cashflow`);
      else if (!x.wait) bare.forEach((p) => say(p, `${unsure(p)} นับเป็นรับแล้ว Cashflow จึงนับรวมที่วันล่าสุด ${day}`));
    }
    const days = new Set(ins.map((p) => p.r)).size;
    if (days > 1 && !byNote) look.push(`รับเงินคนละวัน ${days} ครั้ง แต่ไม่มียอดตามแผน Cashflow จึงนับรวมที่วันล่าสุด ${isoTh(on!.r!)}`);

    // One PAY step while some is owed, and none after the day the money came in: the app dates the Actual by the last.
    const step = (p: Line) => (steps[of(p)] === undefined ? p.step : steps[of(p)]), owed = sat(forecast - value), short = owed > 0 && !whtRate(forecast, value);
    const full = lines.filter((p) => /[^0.\s]/.test(step(p)?.n || '') || come(x.day(step(p)?.d || ''))), stay = on || full.find((p) => come(p.r)) || full[0];
    full.filter((p) => p !== stay && (short || (on && x.day(step(p)!.d) > on.r!))).forEach((p) => {
      const s = step(p)!;
      toOld(p);
      look.push(`${of(p)} ("${s.n || isoTh(x.day(s.d))}") ย้ายไปไว้ในประวัติของงาน เพราะ${short ? `ยังค้างรับ ${fmtMoney(owed)}` : `เงินเข้าวันที่ ${isoTh(on!.r!)}`}`);
    });
    return { actual: value || null, actualText: text, look, old, steps, undated };
  }
}

// ------------------------------------------------------------------ the files to fill in

export const FORM_NAME = 'แบบฟอร์มนำเข้างานขาย.xlsx';
const PAY_HEADS = ['ยอดตามแผน', 'ครบกำหนด', 'ยอดที่รับแล้ว', 'วันที่รับ'];
const FORM_HEAD = ['หมวด', 'ลูกค้า', 'ผู้ติดต่อ', 'เบอร์โทร', 'อีเมล', 'ผู้ดูแลหลัก', 'ผู้ดูแลรอง', 'SOURCE', 'บริการ', 'วันที่ติดต่อ', 'FORECAST', 'ผล', 'วันที่ทราบผล'];
/** What the columns of an installment take. `p`: what stands before its number in this file's columns ("งวด ", "PAY"),
 *  `next`: the first one it has no columns of, `got`: it has those of what came in. */
const payHelp = (p: string, next: number, got: boolean): XCell[][] => [
  [`${p}1 ยอดตามแผน`, 'ยอดที่ลูกค้าต้องจ่ายในงวดนั้น เช่น 50,000', 'ถ้าแบ่งงวด'],
  [`${p}1 ครบกำหนด`, 'วันที่ต้องจ่าย เช่น 31/1/2570 ใช้ปี พ.ศ. หรือ ค.ศ. ก็ได้', 'ถ้ารู้วัน'],
  ...(got ? [
    [`${p}1 ยอดที่รับแล้ว`, 'เงินที่เข้าจริง เว้นว่างถ้ารับเท่ายอดตามแผน', 'ถ้ารับแล้ว'],
    [`${p}1 วันที่รับ`, 'วันที่เงินเข้า ถ้าเว้นว่างไว้ งวดนั้นจะยังนับเป็นรอรับ', 'ถ้ารับแล้ว'],
  ] : []),
  ...(next <= PLAN_MAX ? [[`${p}${next} เป็นต้นไป`, `เพิ่มคอลัมน์เองได้ถึงงวด ${PLAN_MAX} ตั้งหัวแบบเดียวกัน เช่น "${p}${next} ยอดตามแผน" "${p}${next} ครบกำหนด"`, '']] : []),
];
/** The form: the jobs on the first sheet, one a row, and what each column takes on the second, with an example. */
export function formSheets(): XSheet[] {
  const pays = [1, 2, 3].flatMap((n) => PAY_HEADS.map((h) => `งวด ${n} ${h}`));
  return [
    { name: 'งานขาย', head: [...FORM_HEAD, ...pays], rows: [], widths: [16, 34, 20, 16, 26, 16, 22, 16, 16, 14, 14, 10, 14, ...pays.map((h) => Math.max(14, h.length + 2))] },
    {
      name: 'คำอธิบาย', head: ['คอลัมน์', 'ใส่อะไร', 'จำเป็นไหม'], widths: [26, 78, 16],
      rows: [
        ['ลูกค้า', 'ชื่อบริษัทลูกค้า งานละ 1 แถว', 'จำเป็น'],
        ['ผู้ดูแลหลัก', 'ชื่อคนที่ดูแลงานนี้ 1 คน เขียนให้ตรงกับชื่อบัญชีในระบบ งานจะได้ขึ้นใน "ของฉัน" ของคนนั้น', ''],
        ['ผู้ดูแลรอง', 'คนที่ช่วยดูแล ถ้ามีหลายคนคั่นด้วยเครื่องหมาย , เช่น มาลี, วิชัย ถ้าเว้นช่องผู้ดูแลหลักไว้ คนแรกในช่องนี้จะเป็นผู้ดูแลหลัก', ''],
        ['บริการ', 'เช่น CFO หลายบริการคั่นด้วยเครื่องหมาย , เช่น CFO, CFP', ''],
        ['FORECAST', 'มูลค่างานทั้งหมด เช่น 100,000', ''],
        ['ผล', 'YES = ได้งาน | NO = ไม่ได้งาน | เว้นว่าง = ยังไม่ทราบผล งวดจะนับเป็นค้างรับเมื่อผลเป็น YES', 'ถ้ามีงวดเงิน'],
        ...payHelp('งวด ', 4, true),
        [],
        ['ตัวอย่าง', 'งาน 100,000 แบ่ง 2 งวด: FORECAST 100,000 | ผล YES | งวด 1 ยอดตามแผน 50,000 | งวด 1 ครบกำหนด 31/1/2570 | งวด 2 ยอดตามแผน 50,000 | งวด 2 ครบกำหนด 28/2/2570', ''],
        ['', 'หลังนำเข้า ค้างรับจะขึ้น 100,000 และ Cashflow จะขึ้นเดือน ม.ค. 50,000 กับ ก.พ. 50,000', ''],
      ],
    },
  ];
}
/** A sheet or a table given back with columns for each installment's planned amount and due date, before the column that
 *  says what came in ("PAY1"), or at the end: the same rows, ready to fill in and import. */
export function sheetsWithPays(t: TrackerFile): XSheet[] {
  const has = t.head.map(payColumn), cols: { h: string; i: number | null }[] = [], done = new Set<number>();
  const last = Math.max(3, ...has.map((p) => p?.n || 0)), name = has.some((p) => p?.k === 'cell') ? 'PAY' : 'งวด ';
  const add = (n: number) => {
    done.add(n);
    (['amt', 'due'] as const).forEach((k, j) => has.some((p) => p?.n === n && p.k === k) || cols.push({ h: `${name}${n} ${PAY_HEADS[j]}`, i: null }));
  };
  t.head.forEach((h, i) => {
    const p = has[i];
    if (p?.k === 'cell' && !done.has(p.n)) add(p.n);
    cols.push({ h, i });
  });
  for (let n = 1; n <= last; n++) if (!done.has(n)) add(n);
  return [
    { name: 'งานขาย', head: cols.map((c) => c.h), rows: t.rows.map((r) => cols.map((c) => (c.i == null ? null : r[c.i] ?? ''))), widths: cols.map((c) => (c.i == null ? 18 : Math.min(34, Math.max(10, c.h.length + 2)))) },
    { name: 'คำอธิบาย', head: ['คอลัมน์', 'ใส่อะไร', 'จำเป็นไหม'], widths: [26, 78, 16], rows: payHelp(name, last + 1, false) },
  ];
}
