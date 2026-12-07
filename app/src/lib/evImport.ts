/**
 * คอร์สอบรม · นำเข้าผู้สมัครจาก Excel (owner, Dec 2569: "รายชื่อเข้าระบบ อยากให้แนบ excel ได้ด้วย แนบเข้าไปแล้วขึ้นในระบบเลย").
 *
 * A list made elsewhere (the registration Google Form's responses, a sheet the team keeps): one attendee a row, the
 * first row with something like each column's name. Step by step, as the panel shows it:
 *
 *   1. the file:        .xlsx (any sheet) or .csv, read to rows of text (lib/registryXlsx.ts sheetGrid, lib/sales.ts csvGrid)
 *   2. the columns:     which column is the name, the phone, the e-mail, the company… guessed from the header (guessMap),
 *                       each one changeable
 *   3. the check:       each row read (readRows) and judged against the run's attendees and the rows above it (checkRows):
 *                       ready, already in the run, twice in the file, or missing what check-in needs
 *   4. the registrations: the ready rows as orders (planOrders): one per company (its people together), one per person
 *                       who pays alone; status สมัครแล้ว, the amount at the normal price, to complete one by one later
 */
import { PAYER_MAX, PEOPLE_MAX } from './evStore';
import { bareName, normContact, okEmail, okPhone } from './evCheckin';
import type { Order } from './event';

export type ImpField = 'name' | 'first' | 'last' | 'pre' | 'phone' | 'email' | 'company' | 'role' | 'en';
/** The columns an import reads, in the order the panel lists them. */
export const IMP_FIELDS: { k: ImpField; label: string }[] = [
  { k: 'name', label: 'ชื่อ - นามสกุล' },
  { k: 'first', label: 'ชื่อ' },
  { k: 'last', label: 'นามสกุล' },
  { k: 'pre', label: 'คำนำหน้า' },
  { k: 'phone', label: 'เบอร์มือถือ' },
  { k: 'email', label: 'อีเมล' },
  { k: 'company', label: 'บริษัท (ผู้จ่ายเงิน)' },
  { k: 'role', label: 'ตำแหน่ง' },
  { k: 'en', label: 'ชื่อภาษาอังกฤษ (ใบประกาศ)' },
];
/** Which column (0-based) each field is read from; a field left out is not read. */
export type ImpMap = Partial<Record<ImpField, number>>;
/** At most this many rows a file: a run's room, many times over. */
export const IMP_MAX = 500;

// a header's field: tried in this order, so "อีเมลบริษัท" is the e-mail and "ชื่อบริษัท" the company, not the name
const EMAIL = /e-?mail|อีเมล|^เมล/i;
const RULES: [ImpField, RegExp][] = [
  ['en', /อังกฤษ|english|\(en\)|\ben\b/i],
  ['pre', /คำนำหน้า|^prefix$|^title$/i],
  ['phone', /เบอร์|โทร|มือถือ|phone|mobile|^tel/i],
  ['company', /บริษัท|องค์กร|หน่วยงาน|ห้างหุ้นส่วน|นิติบุคคล|ผู้จ่าย|company|organi[sz]ation|^org/i],
  ['role', /ตำแหน่ง|position|job|^role$/i],
  ['name', /ชื่อ\s*[-–]?\s*(นาม)?สกุล|ชื่อและนามสกุล|full\s*name|^name$|^ชื่อผู้(เข้า|เรียน|อบรม|สมัคร)/i],
  ['last', /^นามสกุล$|^สกุล$|last\s*name|surname/i],
  ['first', /^ชื่อ$|^ชื่อจริง$|first\s*name/i],
];
// a column about something else that only names one of them: the company's address, its tax id or code
const NOT = /ที่อยู่|address|เลข(ประจำตัว)?ผู้เสียภาษี|tax|รหัส|ประทับเวลา|timestamp/i;
const headText = (h: string) => h.replace(/\s+/g, ' ').trim();

/** The field a header names, or null. */
export function fieldOf(h: string): ImpField | null {
  const t = headText(h);
  if (!t) return null;
  // an e-mail column first: Google Forms calls it "ที่อยู่อีเมล" / "Email Address"
  if (EMAIL.test(t) && !/อังกฤษ|english/i.test(t)) return 'email';
  if (NOT.test(t)) return null;
  return RULES.find(([, re]) => re.test(t))?.[0] ?? null;
}

/** The header row among the first rows (a title or a blank line may come before it): the one naming most fields. */
export function headerRow(grid: string[][]): number {
  let best = 0, most = 0;
  grid.slice(0, 10).forEach((r, i) => {
    const n = new Set(r.map(fieldOf).filter(Boolean)).size;
    if (n > most) {
      best = i;
      most = n;
    }
  });
  return best;
}

/** Each field's column, from the header: the first column naming it. ชื่อ and นามสกุล apart only without a whole-name column. */
export function guessMap(head: string[]): ImpMap {
  const m: ImpMap = {};
  head.forEach((h, i) => {
    const f = fieldOf(h);
    if (f && m[f] === undefined) m[f] = i;
  });
  if (m.name !== undefined) {
    delete m.first;
    delete m.last;
  }
  return m;
}

/** What a mapping still needs before rows can be read. */
export function mapMiss(m: ImpMap): string[] {
  const out: string[] = [];
  if (m.name === undefined && m.first === undefined) out.push('คอลัมน์ชื่อ - นามสกุล');
  if (m.phone === undefined && m.email === undefined) out.push('คอลัมน์เบอร์มือถือหรืออีเมล');
  return out;
}

/** One row of the file, as it will be registered. */
export interface ImpRow {
  /** the row's number in the sheet, as Excel shows it */
  line: number;
  pre: string; name: string; phone: string; email: string; company: string; role: string; en: string;
  /** ok: to register · dup: in the run already · twice: an earlier row of the file has the phone or e-mail · bad: cannot be */
  st: 'ok' | 'dup' | 'twice' | 'bad';
  /** why, for anything but a plain ok (an ok row may say what was left out) */
  why: string;
}

const clip = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);
// a prefix written into the name: split off before a space; นาย and นางสาว also when the name follows at once
const PRE_SPACE = /^(นางสาว|น\.ส\.|นาย|นาง|ดร\.|mrs\.?|mr\.?|ms\.?|miss)\s+(.+)$/i;
const PRE_JOINED = /^(นางสาว|น\.ส\.|นาย)([ก-ฮ].*)$/;
const preOf = (p: string) => (p === 'น.ส.' ? 'นางสาว' : p);
/** A "no company" a form takes instead of an empty answer. */
const NONE = /^(-+|ไม่มี|ไม่ระบุ|บุคคลธรรมดา|ส่วนตัว|n\/?a|none)$/i;

/** The phone a cell holds: the first number in it, digits only, the 0 Excel drops from a number cell put back. */
export function phoneOf(cell: string): string {
  const t = cell.trim();
  if (!t) return '';
  const sci = /^\d+(\.\d+)?e\+?\d+$/i.test(t) ? Number(t).toFixed(0) : '';
  const part = sci || t.split(/[,;/\n]|หรือ/).find((x) => x.replace(/\D/g, '').length >= 9) || t;
  let d = normContact(part);
  if (d.includes('@')) return '';
  if (d.length === 9 && /^[689]/.test(d)) d = '0' + d;
  return d;
}
/** The e-mail a cell holds: the first address in it, in lower case. */
export const emailOf = (cell: string) => (cell.split(/[\s,;]+/).find((x) => x.includes('@')) || cell).trim().toLowerCase();

/** The file's rows below the header, read through the mapping; rows with nothing mapped in them left out. */
export function readRows(grid: { rowNo: number; cells: string[] }[], head: number, m: ImpMap): Omit<ImpRow, 'st' | 'why'>[] {
  const at = (r: string[], f: ImpField) => (m[f] === undefined ? '' : String(r[m[f]!] ?? ''));
  return grid.slice(head + 1).flatMap(({ rowNo, cells }) => {
    let name = m.name !== undefined ? at(cells, 'name') : [at(cells, 'first'), at(cells, 'last')].join(' ');
    let pre = clip(at(cells, 'pre'), 30);
    name = bareName(name);
    const sp = PRE_SPACE.exec(name) || PRE_JOINED.exec(name);
    if (sp) {
      if (!pre) pre = sp[1];
      name = sp[2].trim();
    }
    const company = clip(at(cells, 'company'), PAYER_MAX);
    const row = {
      line: rowNo, pre: preOf(pre), name: clip(name, 120), phone: phoneOf(at(cells, 'phone')), email: emailOf(at(cells, 'email')),
      company: NONE.test(company) ? '' : company, role: clip(at(cells, 'role'), 120), en: clip(at(cells, 'en'), 120),
    };
    const raw = at(cells, 'phone').trim() || at(cells, 'email').trim();
    return row.name || raw ? [row] : [];
  });
}

const ph9 = (s: string) => s.replace(/\D/g, '').slice(-9);

/**
 * Each row judged: what check-in needs (a name; a phone or an e-mail that reads), then whether the run has the person
 * already (its orders, by the phone's last 9 digits or the e-mail) or an earlier row of the file does. A phone or an
 * e-mail that does not read is left out when the other one does (said in `why`); without either the row cannot be.
 */
export function checkRows(rows: Omit<ImpRow, 'st' | 'why'>[], orders: Order[]): ImpRow[] {
  const seen = new Map<string, number>(); // 'p:<9 digits>' or 'e:<email>' → the row's line
  const inRun = new Map<string, string>();
  for (const o of orders) for (const p of o.people) {
    if (p.phone) inRun.set('p:' + ph9(p.phone), `${p.name} (${o.payer})`);
    if (p.email) inRun.set('e:' + p.email.trim().toLowerCase(), `${p.name} (${o.payer})`);
  }
  return rows.map((r0) => {
    const r = { ...r0 };
    const notes: string[] = [];
    const phOk = !!r.phone && okPhone(r.phone), emOk = !!r.email && okEmail(r.email);
    if (r.phone && !phOk && emOk) {
      notes.push('ไม่ใส่เบอร์ (อ่านไม่ได้)');
      r.phone = '';
    }
    if (r.email && !emOk && phOk) {
      notes.push('ไม่ใส่อีเมล (รูปแบบไม่ถูก)');
      r.email = '';
    }
    const miss: string[] = [];
    if (!r.name) miss.push('ชื่อ');
    if (!phOk && !emOk) miss.push(r.phone || r.email ? 'เบอร์หรืออีเมลที่อ่านได้' : 'เบอร์หรืออีเมล');
    if (miss.length) return { ...r, st: 'bad', why: 'ยังขาด ' + miss.join(' และ ') };
    const keys = [phOk && 'p:' + ph9(r.phone), emOk && 'e:' + r.email].filter((x): x is string => !!x);
    const had = keys.map((k) => inRun.get(k)).find(Boolean);
    if (had) return { ...r, st: 'dup', why: `มีในรุ่นแล้ว: ${had}` };
    const before = keys.map((k) => seen.get(k)).find((x) => x !== undefined);
    if (before !== undefined) return { ...r, st: 'twice', why: `ซ้ำกับแถว ${before}` };
    keys.forEach((k) => seen.set(k, r.line));
    return { ...r, st: 'ok', why: notes.join(' · ') };
  });
}

/** A registration the ready rows make (as engine.saveOrders takes it). */
export interface ImpOrder {
  payer: string; juristic: boolean; amount: number;
  people: { pre?: string; name: string; phone?: string; email?: string; role: string; en: string; table: null }[];
}
const coKey = (s: string) => s.toLowerCase().replace(/\s+/g, '');

/** The ready rows as registrations: a company's people together (PEOPLE_MAX at most to one), anyone else paying alone. */
export function planOrders(rows: ImpRow[], price: number): ImpOrder[] {
  const out: ImpOrder[] = [];
  const byCo = new Map<string, ImpOrder>();
  for (const r of rows) {
    if (r.st !== 'ok') continue;
    const p: ImpOrder['people'][number] = { name: r.name, role: r.role, en: r.en, table: null };
    if (r.pre) p.pre = r.pre;
    if (r.phone) p.phone = r.phone;
    if (r.email) p.email = r.email;
    if (!r.company) {
      out.push({ payer: r.name, juristic: false, amount: price, people: [p] });
      continue;
    }
    let o = byCo.get(coKey(r.company));
    if (!o || o.people.length >= PEOPLE_MAX) {
      o = { payer: r.company, juristic: true, amount: 0, people: [] };
      byCo.set(coKey(r.company), o);
      out.push(o);
    }
    o.people.push(p);
    o.amount = price * o.people.length;
  }
  return out;
}

/** A count of the checked rows by what becomes of them. */
export const rowCounts = (rows: ImpRow[]) => ({
  ok: rows.filter((r) => r.st === 'ok').length,
  dup: rows.filter((r) => r.st === 'dup').length,
  twice: rows.filter((r) => r.st === 'twice').length,
  bad: rows.filter((r) => r.st === 'bad').length,
});

/** The template a team can fill in: its columns, in the order the import reads them best. */
export const IMP_TEMPLATE_HEAD = ['คำนำหน้า', 'ชื่อ - นามสกุล', 'เบอร์มือถือ', 'อีเมล', 'บริษัท (ชื่อตามใบกำกับภาษี)', 'ตำแหน่ง', 'ชื่อภาษาอังกฤษ (ใบประกาศ)'];
export const IMP_TEMPLATE_HELP: [string, string, string][] = [
  ['คำนำหน้า', 'นาย / นาง / นางสาว หรืออื่นๆ', 'ไม่บังคับ'],
  ['ชื่อ - นามสกุล', 'ชื่อที่จะพิมพ์บนใบประกาศ', 'ต้องมี'],
  ['เบอร์มือถือ', 'ผู้เรียนใช้ค้นหาชื่อตอนสแกน QR หน้าห้อง เช่น 081-234-5678', 'ต้องมีเบอร์หรืออีเมล'],
  ['อีเมล', 'ใช้ค้นหาชื่อตอนสแกน QR และส่งใบประกาศ', 'ต้องมีเบอร์หรืออีเมล'],
  ['บริษัท (ชื่อตามใบกำกับภาษี)', 'คนบริษัทเดียวกันรวมเป็นรายการผู้จ่ายเงินเดียว ว่างไว้ = จ่ายเอง', 'ไม่บังคับ'],
  ['ตำแหน่ง', '', 'ไม่บังคับ'],
  ['ชื่อภาษาอังกฤษ (ใบประกาศ)', '', 'ไม่บังคับ'],
];
