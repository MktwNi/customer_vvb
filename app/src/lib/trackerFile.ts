/**
 * A file for "นำเข้างานขายจากไฟล์", read to the rows the import takes (lib/sales.ts TrackerData), each job with its
 * installments: the amount planned, the day it is due, and what has come in.
 *
 * What it may be:
 *   json   the old tracker's backup ("สำรองข้อมูล (JSON)"): every row, each with its paymentSchedule. It says no year.
 *   sheet  the old tracker's Google Sheet downloaded as CSV / Excel (columns client, progress …), a year on each row.
 *   table  a table with words for its header: the old tracker's own CSV, the form below, one made by hand.
 * In a sheet and a table an installment is a few columns named by its number (payColumn): "งวด 1 ยอดตามแผน",
 * "งวด 1 ครบกำหนด", "งวด 1 ยอดที่รับแล้ว", "งวด 1 วันที่รับ", up to 12; the old tracker's own "PAY1" holds what came
 * in ("[2026-02-10] 25,000 บาท") and says nothing of what was planned.
 *
 * What becomes of them (withPays) decides nothing for the owner: money is received only with a day it came in on (owner,
 * 29 Dec 2569: what is not sure goes in, not as received yet), anything else waits, unless the one who imports says
 * it counts (Undated); what cannot be read stays empty and is named (TrackerClient.look); installments that say only what
 * came in become the plan when they cover the Forecast, else the job keeps no plan and shows its rest as owed, as every
 * job without one.
 */
import { joinAm } from './core';
import { isoTh, todayISO } from './format';
import { sheetGrid, sheetNames } from './registryXlsx';
import {
  DEAL_STAGE, DEFAULT_SERVICES, DEFAULT_SOURCES, PLAN_MAX, beYear, csvGrid, dateOf, decodeTrackerText, fmtMoney, importKey, monthFirstOf, parseAmount, parseTrackerJson, parseTrackerSheet, svcKey,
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
  /** jobs with money said to be received that nothing dates, and how much of it: `wait` = read as not received yet */
  undated: { jobs: number; sum: number; wait: boolean };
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
/** The kind of an installment's column by the words beside its number. */
function payKind(t: string): PayKind | null {
  if (/เหลือ|ค้าง|หมายเหตุ|สถานะ|วิธี|ช่องทาง|เลขที่|ใบ|note|remark|status|balance|method/.test(t)) return null;
  const plan = /ต้อง|แผน|กำหนด|ครบ|จะ|คาด|นัด|plan|due|expect/.test(t);
  // ("กำหนดจ่าย" is a day; "ยอดครบกำหนด", "amount due" an amount)
  if (/วัน|เมื่อ|date/.test(t) || (/กำหนด|ครบ|due/.test(t) && !/ยอด|จำนวน|บาท|amount/.test(t))) return !plan && /รับ|จ่าย|ชำระ|โอน|จริง|แล้ว|received|paid|actual/.test(t) ? 'rcv' : 'due';
  if (!plan && /รับ|จริง|แล้ว|received|paid|actual/.test(t)) return 'got';
  return /ยอด|จำนวน|เงิน|บาท|แผน|มูลค่า|amount|plan|thb/.test(t) ? 'amt' : null;
}
/** The installment a header names and what of it the column holds, or null. A bare "PAY1" is the old tracker's cell of
 *  what came in; a bare "งวด 1" the amount planned. */
export function payColumn(h: string): { n: number; k: PayKind } | null {
  const t = headText(h), m = /(pay(?:ment)?|งวด(?:ที่)?|instal?lment)\s*(?:no\.?\s*|#\s*)?(\d{1,2})(?!\d)/.exec(t);
  if (!m || !+m[2] || +m[2] > PLAN_MAX) return null;
  const rest = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/^[\s():/|._-]+|[\s():/|._-]+$/g, '');
  const k = rest ? payKind(rest) : m[1].startsWith('pay') ? 'cell' : 'amt';
  return k && { n: +m[2], k };
}

type Field = 'no' | 'year' | 'section' | 'client' | 'contact' | 'phone' | 'email' | 'resp' | 'referral' | 'contactDate' | 'jobStatus' | 'closedDate' | 'source' | 'service' | 'forecast' | 'actual' | 'result' | 'resultDate';
/** A table's columns by their headers: the old tracker's, this app's, and the plain words for them. */
const FIELDS: [Field, RegExp][] = [
  ['no', /^(no\.?|ลำดับ(ที่)?|ที่|#)$/],
  ['year', /^(ปี(งาน|ของงาน)?( ?พ\.?ศ\.?)?|year)$/],
  ['section', /^(หมวด(หมู่)?|section)$/],
  ['client', /^((potential )?client( name)?|customer( name)?|(ชื่อ)?(ลูกค้า|บริษัท(ลูกค้า)?|หน่วยงาน|องค์กร))$/],
  ['contact', /^(contact( person| name)?|(ชื่อ)?ผู้ติดต่อ|ผู้ประสานงาน)$/],
  ['phone', /^(phone|tel\.?|mobile|เบอร์(โทร)?(ศัพท์)?(ติดต่อ)?|เบอร์มือถือ|โทร(ศัพท์)?|มือถือ)$/],
  ['email', /^(e-?mail|อีเมล์?)$/],
  ['resp', /^(responsible|resp|ผู้รับผิดชอบ|ผู้ดูแล(หลัก)?)$/],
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
const fieldOf = (h: string) => {
  const t = headText(h).replace(/ ?\((บาท|thb)\)/, '').replace(/[ :*]+$/, '');
  return FIELDS.find(([, re]) => re.test(t))?.[0];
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
  const c: Cols = { f: {}, pay: [], stage: [], tick: [] };
  const srcs = [...cfg.sources, ...DEFAULT_SOURCES], svcs = [...cfg.services, ...DEFAULT_SERVICES];
  head.forEach((h, i) => {
    if (!h.trim()) return;
    const p = payColumn(h), f = fieldOf(h);
    if (p) return void (c.pay.some((x) => x.n === p.n && x.k === p.k) || c.pay.push({ i, ...p }));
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
/** Open a file and say what it is. Throws, in words for the person who picked it, when it cannot be imported. */
export async function openTrackerFile(f: File): Promise<TrackerFile> {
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
    let grids: string[][][];
    if (low.endsWith('.csv')) grids = [csvGrid(decodeTrackerText(await f.arrayBuffer()).text)];
    else if (low.endsWith('.xlsx')) grids = await Promise.all((await sheetNames(f)).map(async (s) => (await sheetGrid(f, s)).map((r) => r.cells)));
    else if (low.endsWith('.xls')) throw new Error('ไฟล์ .xls รุ่นเก่า: เปิดใน Excel แล้วบันทึกเป็น .xlsx ก่อน');
    else throw new Error('รองรับไฟล์ .json (สำรองข้อมูลจาก Sales Tracker เดิม) .csv และ .xlsx');
    // (a workbook: the first sheet with a client column)
    const grid = grids.find((g) => headRow(g) >= 0);
    if (!grid) throw new Error('ไม่พบคอลัมน์ชื่อลูกค้าในไฟล์นี้ ใช้ไฟล์จาก Sales Tracker เดิม หรือแบบฟอร์มของหน้านี้');
    const at = headRow(grid);
    t.head = grid[at].map((h) => clean(h));
    t.rows = grid.slice(at + 1).filter((r) => r.some((x) => x.trim()));
    if (t.head.includes('client')) t.kind = 'sheet';
    if (t.head.includes('รหัสบริษัท') && t.head.includes('แผนชำระ')) throw new Error('ไฟล์นี้เป็นไฟล์ที่ส่งออกจากระบบนี้ ทำไว้เปิดดูใน Excel นำเข้ากลับไม่ได้');
    if (t.head.some((h) => /^(งวด(ที่)?|installment)$/.test(headText(h))) && !t.head.some(payColumn) && t.head.some((h) => payKind(headText(h))))
      throw new Error('ไฟล์นี้ใส่งวดละ 1 แถว แต่ระบบอ่านงานละ 1 แถว ให้ใส่แต่ละงวดเป็นคอลัมน์ เช่น "งวด 1 ยอดตามแผน" "งวด 1 ครบกำหนด" "งวด 2 ยอดตามแผน"');
    const y = yearCol(t);
    t.needsYear = y < 0 || t.rows.some((r) => !yearOf(r[y]) && r.filter((x) => x.trim()).length > 1);
  }
  if (!readTracker(t, beYear(), { sources: [], services: [], stages: [] }, todayISO()).data.some((x) => x.clients.length)) throw new Error(NO_ROWS);
  return t;
}
const yearCol = (t: TrackerFile) => t.head.findIndex((h) => fieldOf(h) === 'year');
/** A row's year as Buddhist-era text: "2570", "2027", "พ.ศ. 2570"; '' when it is none. */
const yearOf = (v: string | undefined) => {
  const m = /(20|25)\d\d/.exec(headText(v || ''));
  return !m ? '' : m[1] === '20' ? String(+m[0] + 543) : m[0];
};

// ------------------------------------------------------------------ reading it

/** An installment as the file has it: texts, as typed. `kept`: what came in is also the note of its PAY step. */
interface RawPay { n: number; amt: string; due: string; got: string; rcv: string; kept?: boolean }
const noPay = (n: number): RawPay => ({ n, amt: '', due: '', got: '', rcv: '' });
/** What a row carries beside the tracker's own columns, for withPays. */
interface RowMore { pays: RawPay[]; raw: { client: string; contactName: string }; no?: string; warn: string[] }

/** The rows of a file, by year (`year` where it says none), with each job's installments as its payment plan. `undated`
 *  not said: money without a day waits in a file that dates other money; it counts in one that dates none, where an
 *  Actual is all there is. */
export function readTracker(t: TrackerFile, year: string, cfg: Lists, today: string, undated?: Undated): TrackerRead {
  const out: TrackerRead = { data: [], plans: false, unread: [], notes: [], undated: { jobs: 0, sum: 0, wait: undated === 'wait' } };
  // one order for the days of the whole file (Excel saves them all one way)
  let mf = false;
  const more = new Map<unknown, RowMore>();
  if (t.kind === 'json') {
    const rows = t.json!.rows as Record<string, unknown>[];
    const isRow = (r: unknown): r is Record<string, unknown> => !!r && typeof r === 'object' && (r as Record<string, unknown>).type !== 'section';
    const pays = new Map(rows.filter(isRow).map((r) => [r, scheduleOf(r)]));
    mf = monthFirstOf(rows.filter(isRow).flatMap((r) => [r.contactDate, r.closedDate, ...pays.get(r)!.flatMap((p) => [p.due, p.rcv])]));
    out.plans = rows.some((r) => isRow(r) && !!r.paymentSchedule);
    out.data = [parseTrackerJson({ ...t.json, rows: rows.map((r) => (isRow(r) ? tidy(r, pays.get(r)!) : r)) }, year)];
  } else {
    const c = t.kind === 'sheet' ? sheetCols(t.head) : columnsOf(t.head, cfg);
    const F = t.kind === 'sheet' ? ['contactDate', 'closedDate'].map((x) => t.head.indexOf(x)) : [c.f.contactDate, c.f.closedDate, c.f.resultDate];
    mf = monthFirstOf(t.rows.flatMap((r) => [...F, ...c.pay.filter((p) => p.k === 'due' || p.k === 'rcv').map((p) => p.i)].map((i) => (i != null && i >= 0 ? r[i] : ''))));
    out.plans = c.pay.some((p) => p.k === 'amt' || p.k === 'due') || t.head.includes('paymentSchedule');
    const rows = t.kind === 'sheet' ? t.rows.map((r) => sheetRow(t.head, r, c.pay)) : tableRows(t, c, cfg, out);
    rows.forEach((r) => (r.year = yearOf(String(r.year ?? '')) || year));
    out.data = parseTrackerSheet(rows);
    out.unread = unreadOf(t, c);
  }
  if (!undated) out.undated.wait = [...more.values()].some((x) => x.pays.some((p) => dayOf(p.rcv, mf)));
  out.data.forEach((d) => (d.clients = d.clients.map(withPays)));
  return out;

  /** A row of the tracker with its text tidied, and what withPays needs beside it. */
  function tidy(r: Record<string, unknown>, pays: RawPay[], x: Partial<RowMore> = {}): Record<string, unknown> {
    const text = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'string' && k !== 'progress' && k !== 'paymentSchedule' && k !== 'config' ? clean(v) : v]));
    const row = { ...text, client: clean(r.client).replace(/\s+/g, ' '), contactDate: dateOf(clean(r.contactDate), mf), closedDate: dateOf(clean(r.closedDate), mf) };
    more.set(row, { pays, raw: { client: String(r.client ?? '').trim(), contactName: String(r.contactName ?? '').trim() }, warn: [], ...x });
    return row;
  }
  function sheetRow(head: string[], r: string[], cols: Cols['pay']) {
    const o: Record<string, unknown> = Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']));
    return tidy(o, merged(scheduleOf(o), cellsOf(r, cols)));
  }
  function tableRows(tf: TrackerFile, c: Cols, lists: Lists, into: TrackerRead) {
    const rows: Record<string, unknown>[] = [], cell = (r: string[], i?: number) => (i == null ? '' : clean(r[i]));
    const svcs = [...lists.services, ...DEFAULT_SERVICES], srcs = [...lists.sources, ...DEFAULT_SOURCES];
    const items = (v: string, all: string[]) => v.split(/[,;|\n]/).map((x) => x.trim()).filter(Boolean).map((x) => named(all, x) || x);
    let section = '', broken = 0;
    for (const r of tf.rows) {
      const filled = r.map((_, i) => i).filter((i) => clean(r[i]));
      // a row of one cell, not the client's, is the heading of the rows under it: "=== Retention ==="
      const lone = filled.length === 1 && (filled[0] !== c.f.client || /^=+.*=+$/.test(cell(r, filled[0]))) ? cell(r, filled[0]) : '';
      if (/^#[A-Z/]+[?!]?$/.test(lone)) {
        section = '';
        broken++;
        continue;
      }
      if (lone && /[^\d\s.]/.test(lone)) {
        section = lone.replace(/^=+\s*|\s*=+$/g, '');
        continue;
      }
      const v = (f: Field) => cell(r, c.f[f]), warn: string[] = [];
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
      // ("เปิด" holds "ปิด" too)
      const closed = /^(ปิด|closed)/i.test(v('jobStatus')) || !!v('closedDate');
      const closedOn = day('closedDate') || dateOf(v('jobStatus').replace(/^(ปิดงาน|ปิด|closed)( ?เมื่อ)?\s*/i, ''), mf);
      rows.push(
        tidy(
          {
            year: v('year'), section: v('section') || section, client: c.f.client == null ? '' : r[c.f.client] ?? '', contactName: one.name, phone: one.phone, email: one.email, resp: v('resp'), referral: v('referral'),
            contactDate: day('contactDate'), jobStatus: closed ? 'closed' : 'open', closedDate: closedOn, forecast: v('forecast'), actual: v('actual'),
            source: [...new Set([...items(v('source'), srcs), ...ticks('source')])], service: [...new Set([...items(v('service'), svcs), ...ticks('service')])], progress,
          },
          cellsOf(r, c.pay),
          { no: v('no'), warn },
        ),
      );
    }
    if (broken) into.notes.push(`หัวข้อหมวด ${broken} แถวเสียตอนบันทึกจาก Excel (#NAME?) งานใต้หัวข้อนั้นจึงยังไม่มีหมวด`);
    return rows;
  }
  /** The job with its installments: its plan, its Actual, and what to look at. */
  function withPays(c: TrackerClient): TrackerClient {
    const x = more.get(c.src);
    if (!x) return c;
    const key = importKey({ ...c, ...x.raw }), was = x.raw.client || x.raw.contactName ? key : importKey(c);
    const r = readPays(x.pays, { forecast: c.forecast, actual: c.actual, actualText: c.actualText, day: (s) => dayOf(s, mf), today, wait: out.undated.wait });
    const progress = Object.fromEntries(
      Object.entries({ ...c.progress, ...r.steps }).filter(([p, s]) => s && !(/^PAY\d+$/.test(p) && !s.d && /^0*(\.0*)?$/.test(s.n.trim()))),
    ) as TrackerClient['progress'];
    if (r.undated) (out.undated.jobs++, (out.undated.sum = sat(out.undated.sum + r.undated)));
    const wrote = (h: string, v: string, n: number | null) => `${h} เขียนว่า "${v}" ${n == null ? 'อ่านเป็นตัวเลขไม่ได้ เว้นว่างไว้' : `ใช้ ${fmtMoney(n)}`} เก็บข้อความเดิมไว้ในประวัติของงาน`;
    const look = [
      ...x.warn, ...(c.forecastText ? [wrote('FORECAST', c.forecastText, c.forecast)] : []), ...(c.actualText && r.actual === c.actual ? [wrote('ACTUAL', c.actualText, c.actual)] : []), ...r.look,
    ];
    return {
      ...c, progress, actual: r.actual, actualText: r.actualText, ...(was !== importKey(c) ? { was } : {}), ...(x.no ? { no: x.no } : {}),
      ...(r.pays ? { pays: r.pays } : {}), ...(r.old.length ? { old: r.old } : {}), ...(look.length ? { look } : {}),
    };
  }
}
/** A day typed for an installment as yyyy-mm-dd; '' when it is none, or not of this century (a slip of the keyboard). */
const dayOf = (s: string, monthFirst: boolean) => {
  const d = none(s) ? '' : dateOf(clean(s), monthFirst);
  return d > '2000' && d < '2100' ? d : '';
};

/** The installments of a row of the old tracker: its paymentSchedule, and what came in from the notes of PAY1 …
 *  (a row from before installments; both hold the same where both are there). */
function scheduleOf(r: Record<string, unknown>): RawPay[] {
  const obj = (v: unknown) => {
    try {
      return ((typeof v === 'string' ? JSON.parse(v || '{}') : v) || {}) as Record<string, unknown>;
    } catch {
      return {};
    }
  };
  const by = new Map<number, RawPay>(), no = (k: string) => +(/^pay\s*(\d{1,2})$/i.exec(k)?.[1] || 0), s = (v: unknown) => (v == null ? '' : clean(v));
  Object.entries(obj(r.paymentSchedule)).forEach(([k, v]) => {
    const x = (v || {}) as Record<string, unknown>, n = no(k);
    if (n && n <= PLAN_MAX) by.set(n, { n, amt: s(x.plannedAmount), due: s(x.dueDate), got: s(x.actualAmount), rcv: s(x.paidDate), kept: true });
  });
  Object.entries(obj(r.progress)).forEach(([k, v]) => {
    const n = no(k), x = by.get(n) || noPay(n), st = typeof v === 'string' ? { d: '', n: v } : ((v || {}) as DealStep);
    if (n && n <= PLAN_MAX && !x.got && !x.rcv) by.set(n, { ...x, got: s(st.n), rcv: s(st.d), kept: true });
  });
  return [...by.values()].sort((a, b) => a.n - b.n);
}
/** The installments a sheet's or a table's columns give a row. */
function cellsOf(r: string[], cols: Cols['pay']): RawPay[] {
  const by = new Map<number, RawPay>();
  // (the old tracker's own cell last: columns that say it apart win)
  [...cols].sort((a, b) => +(a.k === 'cell') - +(b.k === 'cell')).forEach(({ i, n, k }) => {
    const v = clean(r[i]), x = by.get(n) || by.set(n, noPay(n)).get(n)!;
    if (k !== 'cell') x[k] = v;
    else if (!x.got && !x.rcv) {
      const s = stepOfCell(v);
      Object.assign(x, { got: s.n, rcv: s.d, kept: true });
    }
  });
  return [...by.values()].sort((a, b) => a.n - b.n);
}
/** Two readings of the same installments: what the first leaves empty comes from the second. */
const merged = (a: RawPay[], b: RawPay[]): RawPay[] =>
  [...new Set([...a, ...b].map((x) => x.n))].sort((x, y) => x - y).map((n) => {
    const p = a.find((x) => x.n === n) || noPay(n), q = b.find((x) => x.n === n) || noPay(n), hand = p.got || p.rcv ? p : q;
    return { n, amt: p.amt || q.amt, due: p.due || q.due, got: hand.got, rcv: hand.rcv, kept: hand.kept };
  });
/** The Google Sheet's own columns are read by parseTrackerSheet; beside them only installments. */
const sheetCols = (head: string[]): Cols => ({ f: {}, stage: [], tick: [], pay: head.flatMap((h, i) => (payColumn(h) ? [{ i, ...payColumn(h)! }] : [])) });
const SHEET_COLS = ['year', 'section', 'client', 'contact', 'contactName', 'phone', 'email', 'resp', 'referral', 'contactDate', 'jobStatus', 'closedDate', 'statusJob', 'statusDeal', 'statusOverall', 'forecast', 'actual', 'source', 'service', 'progress', 'paymentSchedule', 'syncId', 'config', 'id', 'no', 'order', 'updatedAt'];
/** The columns that hold something and are not read. */
function unreadOf(t: TrackerFile, c: Cols): string[] {
  const read = new Set([...Object.values(c.f), ...c.pay.map((x) => x.i), ...c.stage.map((x) => x.i), ...c.tick.map((x) => x.i)]);
  const width = Math.max(t.head.length, ...t.rows.map((r) => r.length));
  return Array.from({ length: width }, (_, i) => i)
    .filter((i) => !read.has(i) && !(t.kind === 'sheet' && SHEET_COLS.includes(t.head[i])) && t.rows.some((r) => r.filter((x) => x.trim()).length > 1 && clean(r[i])))
    .map((i) => t.head[i] || `คอลัมน์ ${colName(i)} (ไม่มีหัวคอลัมน์)`);
}

/** A cell of the old tracker's table: "[2026-01-05] โทรแล้ว" → the day and the note. */
function stepOfCell(v: string): DealStep {
  const m = /^\[?(\d{4}-\d\d-\d\d)\]?\s*/.exec(v);
  return m ? { d: m[1], n: v.slice(m[0].length).trim() } : { d: '', n: v };
}

const MAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const TEL = /\+?\d[\d-]{6,}\d(?:\s*(?:ต่อ|ext\.?|#)\s*\d+)?/;
/** The one cell the old tracker joins its three contact fields in, "name / phone / e-mail", taken apart again, the ways
 *  people filled those fields: a number and an e-mail with nothing between, the same text in two of them, a name in the
 *  phone's, a phone or an e-mail in the name's. */
function contactOf(cell: string): { name: string; phone: string; email: string } {
  const parts = cell.split(' / ').map((x) => x.trim()), name: string[] = [], phone: string[] = [], mail: string[] = [];
  parts.forEach((p, i) => {
    if (!p || parts.indexOf(p) < i) return;
    const g = /^(0\d{1,2}-?\d{3}-?\d{3,4})([A-Za-z].*)$/.exec(p);
    if (g && MAIL.exec(g[2])?.[0] === g[2]) return void (phone.push(g[1]), mail.push(g[2]));
    if (MAIL.exec(p)?.[0] === p) return void mail.push(p);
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
  take(MAIL, mail);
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
/** The rules at the head of this file, for one job. */
function readPays(raw: RawPay[], x: PayCtx): PaysRead {
  const look: string[] = [], keep = { actual: x.actual, actualText: x.actualText, look, steps: {} as PaysRead['steps'], old: [] as string[], undated: 0 };
  /** A day typed: '' = none; undefined = words that are no day. */
  const day = (s: string) => (none(s) ? '' : x.day(s) || undefined);
  const L = raw
    .map((p) => ({ ...p, a: amountOf(p.amt), d: day(p.due), g: amountOf(p.got), r: day(p.rcv) }))
    // words at the old PAY1 with nothing planned there are its step's note, not an installment; nor is a 0
    .filter((p) => p.a !== null || p.d !== '' || p.g != null || ((p.r !== '' || p.g !== null) && !p.kept));
  type Line = (typeof L)[number];
  const sum = (ps: Line[]) => sat(ps.reduce((s, p) => s + (p.g || 0), 0)), typed = x.actualText || fmtMoney(x.actual);
  const NOT_YET = 'จึงยังไม่นับเป็นเงินที่รับแล้ว เก็บตัวเลขเดิมไว้ในประวัติของงาน';
  /** Received on a day that has come. */
  const isIn = (p: Line) => !!p.r && p.r <= x.today && p.g !== undefined;
  /** What is wrong with the day of one that is not. */
  const unsure = (p: Line) => (p.r === '' ? `มียอดรับ ${fmtMoney(p.g!)} แต่ไม่มีวันที่รับ` : p.r === undefined ? `อ่านวันที่รับไม่ได้ ("${p.rcv}")` : `วันที่รับ ${isoTh(p.r)} ยังมาไม่ถึง`);
  /** Without a plan. The app then has one Actual, on the day of the last PAY step that came in. */
  const plain = (): PaysRead => {
    const ins = L.filter((p) => isIn(p) && p.g), off = L.filter((p) => !isIn(p) && p.g), dated = sum(ins), all = sum([...ins, ...off]);
    ins.filter((p) => !p.kept).forEach((p) => (keep.steps['PAY' + p.n] = { d: p.r!, n: fmtMoney(p.g!) }));
    const hasDay = !!ins.length || raw.some((p) => p.kept && (day(p.rcv) || '9') <= x.today);
    keep.undated = x.actual && !hasDay ? x.actual : sum(off);
    if (x.wait) {
      // (its words out of the step: a PAY step with words is a paid one)
      off.filter((p) => p.kept).forEach((p) => {
        keep.steps['PAY' + p.n] = null;
        keep.old.push(`PAY${p.n} เดิม "${p.rcv ? `[${p.rcv}] ` : ''}${p.got}"`);
      });
      if (x.actual && !hasDay) return { ...keep, actual: null, actualText: typed, look: [...look, `ACTUAL ${typed} ไม่มีวันที่รับ ${NOT_YET}`] };
      off.forEach((p) => look.push(`งวด ${p.n} ${unsure(p)} ${NOT_YET}`));
    }
    let actual = x.actual, text = x.actualText;
    const came = x.wait ? dated : all;
    if (!x.actual && came) {
      actual = came;
      look.push(`ACTUAL ในไฟล์เป็น 0 หรือว่าง ใช้ยอดรับตามงวดรวม ${fmtMoney(came)}`);
    } else if (x.actual && dated && Math.abs(came - x.actual) >= 1) {
      const part = x.wait && !!off.length;
      look.push(`ACTUAL ${typed} ไม่เท่ากับยอดรับตามงวด ${fmtMoney(came)} ${part ? 'ใช้ยอดตามงวด' : 'ใช้ ACTUAL ตามไฟล์'}`);
      if (part) [actual, text] = [came, typed];
    }
    if (actual && !hasDay) look.push(`ACTUAL ${x.actual ? typed : fmtMoney(actual)} ไม่มีวันที่รับ นับเป็นรับแล้ว แต่ไม่อยู่ในเดือนไหนของ Cashflow`);
    const days = [...new Set(ins.map((p) => p.r!))].sort();
    if (days.length > 1) look.push(`รับเงินคนละวัน ${days.length} ครั้ง แต่ไม่มียอดตามแผน Cashflow จึงนับรวมที่วันล่าสุด ${isoTh(days[days.length - 1])}`);
    return { ...keep, actual, actualText: text };
  };
  if (!L.length) return plain();
  if (!L.some((p) => p.a != null || p.g != null)) {
    L.forEach((p) => {
      if (p.a === undefined) look.push(`งวด ${p.n} อ่านยอดตามแผนไม่ได้ ("${p.amt}")`);
      if (p.g === undefined && !p.kept) look.push(`งวด ${p.n} อ่านยอดที่รับไม่ได้ ("${p.got}")`);
    });
    look.push('ไม่มียอดของงวดไหนเลย จึงยังไม่ตั้งแผนชำระ');
    return plain();
  }
  if (!L.some((p) => p.a !== null || p.d !== '')) {
    const off = L.filter((p) => !isIn(p));
    // only what came in, less than the Forecast: a plan of it would say nothing more is owed
    if ((x.forecast && sum(L) < x.forecast - 1) || (off.length && !x.wait)) return plain();
    keep.undated = sum(off);
  }
  let got = 0, any = false;
  const pays = L.map((p): TrackerPay => {
    const amt = p.a === undefined ? null : (p.a ?? p.g ?? null), line: TrackerPay = { n: p.n, amt, due: p.d || '', rcv: '', got: null, note: '' };
    const say = (s: string) => look.push(`งวด ${p.n} ${s}`);
    if (p.a === undefined) say(`อ่านยอดตามแผนไม่ได้ ("${p.amt}") ใส่งวดไว้โดยยังไม่มียอด`);
    if (p.d === undefined) say(`อ่านวันครบกำหนดไม่ได้ ("${p.due}") ใส่งวดไว้โดยยังไม่มีวัน`);
    if (p.a === null && p.g == null) say(p.d ? 'มีวันครบกำหนดแต่ไม่มียอด' : 'มีวันที่รับแต่ไม่มียอด');
    if (isIn(p) && (amt != null || p.g != null)) {
      any = true;
      got = sat(got + (p.g ?? amt!));
      if (p.g != null && amt != null && sat(amt - p.g) > 0) say(`รับ ${fmtMoney(p.g)} จากแผน ${fmtMoney(amt)} ยังนับค้างรับ ${fmtMoney(sat(amt - p.g))}`);
      return { ...line, rcv: p.r!, got: p.g ?? null };
    }
    // said to be received, but not surely: it waits, with what the file says as its note
    if (p.g !== null || p.r !== '') {
      const how = p.g === undefined ? `ยอดรับเขียนว่า "${p.got}"${none(p.rcv) ? '' : ` วันที่ ${p.rcv}`}` : [p.g != null ? `มียอดรับ ${fmtMoney(p.g)}` : '', p.r === '' ? 'แต่ไม่มีวันที่รับ' : `วันที่รับเขียนว่า "${p.rcv}"`].filter(Boolean).join(' ');
      line.note = 'ในไฟล์ที่นำเข้า' + how;
      if (p.kept && p.g != null) keep.steps['PAY' + p.n] = null; // (the note has it: a PAY step with words is a paid one)
      if (p.g === undefined) say(`อ่านยอดที่รับไม่ได้ ("${p.got}") ใส่ไว้เป็นรอรับ`);
      else if (!isIn(p)) say(`${unsure(p)} ใส่ไว้เป็นรอรับ`);
    }
    return line;
  });
  const total = sat(pays.reduce((s, p) => s + (p.amt || 0), 0));
  if (x.forecast != null && Math.abs(total - x.forecast) >= 1) look.push(`รวมทุกงวด ${fmtMoney(total)} ไม่เท่ากับ FORECAST ${fmtMoney(x.forecast)} ค้างรับคิดจากงวด`);
  if (!x.actual) return { ...keep, pays };
  // nothing in the plan dates the typed Actual: not received either
  if (!any) return { ...keep, pays, actual: null, actualText: typed, look: [...look, `ACTUAL ${typed} ไม่มีวันที่รับ ${NOT_YET}`] };
  if (Math.abs(got - x.actual) >= 1) look.push(`ACTUAL ${typed} ไม่เท่ากับยอดรับตามงวด ${fmtMoney(got)} ใช้ยอดตามงวด`);
  return { ...keep, pays };
}

// ------------------------------------------------------------------ the files to fill in

export const FORM_NAME = 'แบบฟอร์มนำเข้างานขาย.xlsx';
const PAY_HEADS = ['ยอดตามแผน', 'ครบกำหนด', 'ยอดที่รับแล้ว', 'วันที่รับ'];
const FORM_HEAD = ['หมวด', 'ลูกค้า', 'ผู้ติดต่อ', 'เบอร์โทร', 'อีเมล', 'ผู้รับผิดชอบ', 'SOURCE', 'บริการ', 'วันที่ติดต่อ', 'FORECAST', 'ผล', 'วันที่ทราบผล'];
const PAY_HELP: XCell[][] = [
  ['งวด 1 ยอดตามแผน', 'ยอดที่ลูกค้าต้องจ่ายในงวดนั้น เช่น 50,000', 'ถ้าแบ่งงวด'],
  ['งวด 1 ครบกำหนด', 'วันที่ต้องจ่าย เช่น 31/1/2570 ใช้ปี พ.ศ. หรือ ค.ศ. ก็ได้', 'ถ้ารู้วัน'],
  ['งวด 1 ยอดที่รับแล้ว', 'เงินที่เข้าจริง เว้นว่างถ้ารับเท่ายอดตามแผน', 'ถ้ารับแล้ว'],
  ['งวด 1 วันที่รับ', 'วันที่เงินเข้า ถ้าเว้นว่างไว้ งวดนั้นจะยังนับเป็นรอรับ', 'ถ้ารับแล้ว'],
  ['งวด 4 เป็นต้นไป', 'เพิ่มคอลัมน์เองได้ถึงงวด 12 ตั้งหัวแบบเดียวกัน เช่น "งวด 4 ยอดตามแผน" "งวด 4 ครบกำหนด"', ''],
];
/** The form: the jobs on the first sheet, one a row, and what each column takes on the second, with an example. */
export function formSheets(): XSheet[] {
  const pays = [1, 2, 3].flatMap((n) => PAY_HEADS.map((h) => `งวด ${n} ${h}`));
  return [
    { name: 'งานขาย', head: [...FORM_HEAD, ...pays], rows: [], widths: [16, 34, 20, 16, 26, 16, 16, 16, 14, 14, 10, 14, ...pays.map((h) => Math.max(14, h.length + 2))] },
    {
      name: 'คำอธิบาย', head: ['คอลัมน์', 'ใส่อะไร', 'จำเป็นไหม'], widths: [26, 78, 16],
      rows: [
        ['ลูกค้า', 'ชื่อบริษัทลูกค้า งานละ 1 แถว', 'จำเป็น'],
        ['บริการ', 'เช่น CFO หลายบริการคั่นด้วยเครื่องหมาย , เช่น CFO, CFP', ''],
        ['FORECAST', 'มูลค่างานทั้งหมด เช่น 100,000', ''],
        ['ผล', 'YES = ได้งาน | NO = ไม่ได้งาน | เว้นว่าง = ยังไม่ทราบผล งวดจะนับเป็นค้างรับเมื่อผลเป็น YES', 'ถ้ามีงวดเงิน'],
        ...PAY_HELP,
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
  const last = Math.max(3, ...has.map((p) => p?.n || 0)), old = has.some((p) => p?.k === 'cell');
  const add = (n: number) => {
    done.add(n);
    (['amt', 'due'] as const).forEach((k, j) => has.some((p) => p?.n === n && p.k === k) || cols.push({ h: `${old ? 'PAY' : 'งวด '}${n} ${PAY_HEADS[j]}`, i: null }));
  };
  t.head.forEach((h, i) => {
    const p = has[i];
    if (p?.k === 'cell' && !done.has(p.n)) add(p.n);
    cols.push({ h, i });
  });
  for (let n = 1; n <= last; n++) if (!done.has(n)) add(n);
  return [
    { name: 'งานขาย', head: cols.map((c) => c.h), rows: t.rows.map((r) => cols.map((c) => (c.i == null ? null : r[c.i] ?? ''))), widths: cols.map((c) => (c.i == null ? 18 : Math.min(34, Math.max(10, c.h.length + 2)))) },
    { name: 'คำอธิบาย', head: ['คอลัมน์', 'ใส่อะไร', 'จำเป็นไหม'], widths: [26, 78, 16], rows: PAY_HELP.map(([h, ...x]) => [old ? String(h).replace('งวด ', 'PAY') : h, ...x]).filter((_, i) => i < 2 || i === 4) },
  ];
}
