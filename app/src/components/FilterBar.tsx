import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { joinAm } from '../lib/core';
import { fmtN } from '../lib/format';
import { useMedia } from './Sidebar';
import { Chevron } from './StageTrack';
import { Av, Check, Pop, Radio, XMark, useHL, type PopWhy } from './Pop';

/** One choice of a filter: `n` = how many rows have it (with every other filter on); `sub` a grey word
 *  after it ("ฉัน"); `chip` = how the chip says it, when shorter than the label ("ได้งาน"); `desc` a grey
 *  line under it and `meta` what stands at its end in place of the count (การรับเงิน: the money and how many
 *  installments). */
export interface FOpt { v: string; label: string; n?: number; sub?: string; chip?: string; desc?: string; meta?: ReactNode }
/** A filter the row offers: a list (ticks, several values, "คือ / ไม่ใช่") or a single choice (radios). */
export interface FField {
  key: string; label: string;
  /** the field menu's grey line under the name (a few words) */
  hint?: string;
  kind: 'multi' | 'single';
  /** "คือ / ไม่ใช่" (lists only) */
  ops?: boolean;
  /** people's names: an initial before each */
  people?: boolean;
  /** the first choice, meaning no filter ("ทั้งหมด"): a single choice's first radio, or a list's first tick, which
   *  clears the ticks */
  all?: string;
  options: FOpt[];
  /** always shown as a pill (not in the field menu) */
  pinned?: boolean;
  /** what a pinned pill says while unused ("ทุกคน", "ทั้งหมด") */
  rest?: string;
  /** the find field's placeholder (default "ค้นหา{label}") */
  find?: string;
  /** a hairline in the field menu before this one */
  sep?: boolean;
  /** a single choice's first radio: its grey line ("ไม่กรองตามการรับเงิน") */
  allDesc?: string;
  /** the value popover: a grey line under its title, a note under the list, and its footer's words for a
   *  draft (in place of "เหลือ N งาน") */
  lead?: ReactNode; note?: ReactNode; sum?: (draft: FVal | null) => ReactNode;
  /** a tick under the list that reads the field more closely (ผู้รับผิดชอบ: "เฉพาะผู้ดูแลหลัก"): what the filter is then
   *  called, and the counts it has */
  only?: { label: string; tick: string; options: FOpt[] };
}
/** A filter in use; `main`: read as the field's `only`. */
export interface FVal { v: string[]; not?: true; main?: true }

const MAX_SHOWN = 2;
const optOf = (f: FField, v: string) => f.options.find((o) => o.v === v);
const chipWord = (f: FField, v: string) => {
  const o = optOf(f, v);
  return o?.chip ?? (o ? o.label + (o.sub === 'ฉัน' ? ' (ฉัน)' : '') : v === '(ไม่ระบุ)' ? 'ไม่ระบุ' : v);
};
/** How many letters two names may have together and still stand side by side in a chip: a budget that keeps the chip
 *  short, not a measure of its width (a chip longer than its row takes a second line: filters.css .fchip.on). */
const ROOM = 32;
/** Letters that take room: not the vowels and tone marks over and under a Thai letter. */
const letters = (s: string) => s.replace(/\p{M}/gu, '').length;
/** What a chip says of its values: "หมิว", "หมิว, คุณบี", "หมิว, คุณบี" and 2 more. Two names too long to stand side by
 *  side (industries): the first one whole, the second counted with the rest. */
export function chipNames(f: FField, v: string[]): { names: string; more: number } {
  const w = v.map((x) => chipWord(f, x));
  const two = w.slice(0, MAX_SHOWN);
  const shown = letters(two.join(', ')) > ROOM ? w.slice(0, 1) : two;
  return { names: shown.join(', '), more: w.length - shown.length };
}
const opWord = (f: FField, v?: FVal) => (f.kind === 'multi' && v?.not ? 'ไม่ใช่' : 'คือ');
const labelOf = (f: FField, v?: FVal) => (v?.main && f.only?.label) || f.label;
/** The whole sentence of a filter in use: "ผู้รับผิดชอบ คือ หมิว (ฉัน), คุณบี, คุณเอ". */
export const sentence = (f: FField, v: FVal) => `${labelOf(f, v)} ${opWord(f, v)} ${v.v.map((x) => chipWord(f, x)).join(', ')}`;
/** The field's choices in their places, counted as the draft reads them (`main`: as the field's `only`). */
export function optsOf(f: FField, main: boolean): FOpt[] {
  if (!main || !f.only) return f.options;
  const n = new Map(f.only.options.map((o) => [o.v, o.n]));
  return f.options.map((o) => ({ ...o, n: n.get(o.v) ?? 0 }));
}
/** The draft's values after one row is pressed: a single choice takes that one alone, a list toggles it. ""
 *  is the "ทั้งหมด" row, which clears. */
export function flipVal(single: boolean, sel: string[], v: string): string[] {
  if (!v) return [];
  if (single) return [v];
  return sel.includes(v) ? sel.filter((x) => x !== v) : [...sel, v];
}
/** A value list's order: the chosen ones first, then the field's own order with the ones nobody has last. */
export function listOrder(options: FOpt[], chosen: readonly string[]): FOpt[] {
  const rest = options.filter((o) => !chosen.includes(o.v));
  return [...options.filter((o) => chosen.includes(o.v)), ...rest.filter((o) => o.n !== 0), ...rest.filter((o) => o.n === 0)];
}
/** A name as the find field compares it: any case, and สระอำ typed as one letter or pasted as two (copied from a PDF). */
const fold = (s: string) => joinAm(s).trim().toLocaleLowerCase('th');
/** The names that have the word in them, in the list's order; no word = all of them. */
export function foundIn(options: FOpt[], word: string): FOpt[] {
  const w = fold(word);
  return w ? options.filter((o) => fold(o.label).includes(w)) : options;
}
/** What Enter does in the find field. A word stands for one name (the name in full, or the only one that has the word):
 *  that one is ticked, or the filter applies when it is ticked already. A word that several names have, or none, does
 *  nothing: the popup never closes on half a name. No word: the filter applies, when anything is ticked. */
export function findEnter(options: FOpt[], word: string, sel: readonly string[]): FOpt | 'apply' | null {
  const w = fold(word);
  if (!w) return sel.length ? 'apply' : null;
  const has = foundIn(options, word), full = has.filter((o) => fold(o.label) === w);
  const one = full.length === 1 ? full[0] : has.length === 1 ? has[0] : null;
  return one && sel.includes(one.v) ? 'apply' : one;
}

/**
 * The filter row (the reference's pattern, in the brand): the date chip (`lead`), the pinned pills,
 * read-only chips (`extra`), each filter in use as a chip that reads like a sentence ("SOURCE คือ TGO,
 * SET/mai ×": a click edits it, × removes it), "เพิ่มตัวกรอง" → the field menu → that field's value popover
 * beside it, "ล้างทั้งหมด", and "แสดง 5 จาก 32 งาน" at the end. Nothing applies until "ใช้ตัวกรอง".
 * Filters live in view state only: read-only accounts use them too.
 */
export function FilterBar({ fields, value, onChange, lead, extra, search, onClearAll, anySet, count, liveCount, unit = 'งาน', menuTitle = 'เพิ่มตัวกรอง' }: {
  fields: FField[];
  value: Record<string, FVal | undefined>;
  onChange: (key: string, v: FVal | null) => void;
  /** the date chip (always first) */
  lead?: ReactNode;
  /** read-only chips, after the pinned pills */
  extra?: ReactNode;
  /** a search field sharing the row (first) */
  search?: ReactNode;
  onClearAll?: () => void;
  anySet: boolean;
  /** "แสดง 5 จาก 32 งาน" */
  count?: { shown: number; total: number } | null;
  /** rows a value popover's draft would leave ("เหลือ N งาน"); none = no such line */
  liveCount?: (key: string, draft: FVal | null) => number;
  unit?: string;
  menuTitle?: string;
}) {
  const phone = useMedia('(max-width: 900px)');
  const [menu, setMenu] = useState(false);
  const [edit, setEdit] = useState<{ key: string; from: 'menu' | 'chip' } | null>(null);
  const row = useRef<HTMLDivElement>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  const menuBox = useRef<HTMLDivElement | null>(null);
  const chipRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hl = useHL();
  const uid = useId();
  const menuId = uid + '-menu', valId = uid + '-val';
  /** the field menu's type-ahead: the letters typed within 600ms */
  const typed = useRef({ s: '', t: 0 });
  const on = (f: FField) => !!value[f.key]?.v.length;
  const pinned = fields.filter((f) => f.pinned);
  const listed = fields.filter((f) => !f.pinned);
  const used = listed.filter(on);
  const editing = edit && fields.find((f) => f.key === edit.key);
  const fromMenu = edit?.from === 'menu';
  const focusChip = (k: string | null) =>
    requestAnimationFrame(() => ((k && chipRefs.current[k]) || addBtn.current || row.current?.querySelector<HTMLElement>('.fchip-b'))?.focus({ preventScroll: true }));

  const chip = (f: FField) => {
    const v = value[f.key];
    const isOn = !!v?.v.length;
    const open = edit?.key === f.key && edit.from === 'chip';
    const s = isOn ? sentence(f, v!) : `${f.label} ${f.rest ?? 'ทั้งหมด'}`;
    const { names, more } = chipNames(f, v?.v ?? []);
    return (
      <span key={f.key} className={'fchip' + (isOn ? ' on' : '') + (open ? ' open' : '')}>
        <button
          ref={(el) => { chipRefs.current[f.key] = el; }}
          type="button"
          className="fchip-b"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? valId : undefined}
          title={s}
          aria-label={isOn ? `ตัวกรอง ${s} — แก้ไข` : `ตัวกรอง ${s} — เลือก`}
          onClick={() => {
            setMenu(false);
            setEdit(open ? null : { key: f.key, from: 'chip' });
          }}
        >
          <span className="fchip-f">{labelOf(f, v)}</span>
          {isOn ? (
            <>
              <span className="fchip-op">{opWord(f, v)}</span>
              <span className="fchip-v">{names}</span>
              {more > 0 && <span className="fchip-n">และอีก {more}</span>}
            </>
          ) : (
            <>
              <span className="fchip-v">{f.rest ?? 'ทั้งหมด'}</span>
              <Chevron size={14} />
            </>
          )}
        </button>
        {isOn && (
          <button
            type="button"
            className="fchip-x"
            aria-label={`ล้างตัวกรอง ${labelOf(f, v)}`}
            onClick={() => {
              onChange(f.key, null);
              if (f.pinned) return focusChip(f.key);
              // the next chip in use, else เพิ่มตัวกรอง
              const i = used.indexOf(f);
              focusChip(used[i + 1]?.key ?? null);
            }}
          >
            <XMark />
          </button>
        )}
      </span>
    );
  };

  const menuKeys = (ev: KeyboardEvent<HTMLDivElement>) => {
    const items = [...ev.currentTarget.querySelectorAll<HTMLElement>('[role=menuitem]')];
    const i = items.indexOf(document.activeElement as HTMLElement), n = items.length;
    const j = ev.key === 'ArrowDown' ? (i + 1) % n : ev.key === 'ArrowUp' ? (i - 1 + n) % n : ev.key === 'Home' ? 0 : ev.key === 'End' ? n - 1 : -1;
    if (j >= 0) {
      ev.preventDefault();
      items[j].focus();
    } else if (ev.key === 'ArrowRight' && i >= 0) {
      ev.preventDefault();
      items[i].click();
    } else if (ev.key.length === 1 && /\S/.test(ev.key) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      // type-ahead: the next field whose name starts with what was typed (Thai or Latin)
      const b = typed.current, now = Date.now();
      b.s = (now - b.t < 600 ? b.s : '') + ev.key.toLocaleLowerCase('th');
      b.t = now;
      const name = (x: HTMLElement) => (x.querySelector('.fmi-l')?.firstChild?.textContent || x.textContent || '').trim().toLocaleLowerCase('th');
      const order = [...items.slice(i + 1), ...items.slice(0, i + 1)];
      const hit = (b.s.length > 1 ? [items[i], ...order] : order).find((x) => x && name(x).startsWith(b.s));
      if (hit) {
        ev.preventDefault();
        hit.focus();
      }
    }
  };

  return (
    <div className="fb" role="group" aria-label="ตัวกรอง" ref={row}>
      {search}
      <div className="fb-chips">
        {lead}
        {pinned.map(chip)}
        {extra}
        {used.map(chip)}
        {/* เพิ่มตัวกรอง, ล้างทั้งหมด and the count wrap as one piece: none of them is left alone on a line */}
        <span className="fb-tail">
          {used.length < listed.length && (
            <button
              ref={addBtn}
              type="button"
              className={'fb-add' + (menu ? ' open' : '')}
              aria-haspopup="menu"
              aria-expanded={menu}
              aria-controls={menu ? menuId : undefined}
              onClick={() => {
                setEdit(null);
                setMenu(!menu);
              }}
            >
              {menuTitle}
            </button>
          )}
          {anySet && onClearAll && (
            <button
              type="button"
              className="fb-clear quiet"
              onClick={() => {
                onClearAll();
                requestAnimationFrame(() => row.current?.querySelector<HTMLElement>('.fchip-b')?.focus({ preventScroll: true }));
              }}
            >
              ล้างทั้งหมด
            </button>
          )}
          <span className="fb-count" role="status" aria-live="polite">
            {count ? `แสดง ${fmtN(count.shown)} จาก ${fmtN(count.total)} ${unit}` : ''}
          </span>
        </span>
      </div>
      {menu && !(phone && edit) && (
        <Pop
          id={menuId}
          anchor={addBtn}
          boxRef={menuBox}
          onClose={() => {
            setMenu(false);
            setEdit((x) => (x?.from === 'menu' ? null : x));
          }}
          label="เลือกตัวกรอง"
          title={menuTitle}
          kind="list"
          role="none"
          width={240}
          className="menu"
        >
          <div role="menu" aria-label="เลือกตัวกรอง" className="hl-list fmenu" onKeyDown={menuKeys} {...hl.bind}>
            <i className="hl" aria-hidden="true" />
            {listed.map((f) => (
              <FragmentSep key={f.key} sep={f.sep}>
                <button
                  ref={(el) => { itemRefs.current[f.key] = el; }}
                  type="button"
                  role="menuitem"
                  data-hl=""
                  aria-haspopup="dialog"
                  aria-expanded={edit?.key === f.key}
                  aria-controls={edit?.key === f.key ? valId : undefined}
                  className={'fmi' + (edit?.key === f.key ? ' cur' : '')}
                  onClick={() => setEdit({ key: f.key, from: 'menu' })}
                >
                  <span className="fmi-l">
                    {f.label}
                    {f.hint && <span className="fmi-s">{f.hint}</span>}
                  </span>
                  {on(f) && <span className="fmi-on">ใช้อยู่</span>}
                </button>
              </FragmentSep>
            ))}
          </div>
        </Pop>
      )}
      {editing && (
        <ValuePop
          key={editing.key}
          id={valId}
          f={editing}
          init={value[editing.key]}
          anchor={fromMenu && !phone ? menuBox : fromMenu ? addBtn : { current: chipRefs.current[editing.key] ?? null }}
          place={fromMenu && !phone ? 'side' : 'below'}
          back={fromMenu ? itemRefs.current[editing.key] : chipRefs.current[editing.key]}
          unit={unit}
          liveCount={liveCount}
          onBack={phone && fromMenu ? () => setEdit(null) : undefined}
          onClose={(why) => {
            // ยกเลิก from the menu (desktop): back to the menu, on that item
            if (fromMenu && !phone && why !== 'out') {
              setEdit(null);
              requestAnimationFrame(() => itemRefs.current[editing.key]?.focus({ preventScroll: true }));
            } else if (fromMenu && why === 'out') setEdit(null);
            else {
              setEdit(null);
              setMenu(false);
            }
          }}
          onApply={(v) => {
            onChange(editing.key, v);
            setEdit(null);
            setMenu(false);
            focusChip(v || editing.pinned ? editing.key : null);
          }}
        />
      )}
    </div>
  );
}

/** A chip that only removes (a view reached from elsewhere: "เฉพาะงวดเลยกำหนด", a drill-down of ค้นหา):
 *  its words are text, × clears it. */
export function ReadChip({ text, onClear, label }: { text: string; onClear: () => void; label?: string }) {
  return (
    <span className="fchip on ro" title={text}>
      <span className="fchip-t">{text}</span>
      <button type="button" className="fchip-x" aria-label={label ?? `ล้างตัวกรอง ${text}`} onClick={onClear}>
        <XMark />
      </button>
    </span>
  );
}

function FragmentSep({ sep, children }: { sep?: boolean; children: ReactNode }) {
  return (
    <>
      {sep && <span className="fmi-sep" role="separator" />}
      {children}
    </>
  );
}

/** A field's values: "คือ / ไม่ใช่", a find field over a long list, ticks (a list) or radios (a single
 *  choice) with their counts and a person's initial, "เหลือ N งาน" from the draft, ยกเลิก / ใช้ตัวกรอง. */
function ValuePop({ id, f, init, anchor, place, back, unit, liveCount, onClose, onApply, onBack }: {
  id: string;
  f: FField; init?: FVal;
  anchor: { current: HTMLElement | null };
  place: 'side' | 'below';
  back?: HTMLElement | null;
  unit: string;
  liveCount?: (key: string, draft: FVal | null) => number;
  onClose: (why: PopWhy) => void;
  onApply: (v: FVal | null) => void;
  onBack?: () => void;
}) {
  const single = f.kind === 'single';
  const [sel, setSel] = useState<string[]>(init?.v || []);
  const [not, setNot] = useState(!!init?.not);
  const [main, setMain] = useState(!!init?.main);
  const [q, setQ] = useState('');
  // the box the focus rests on: the first chosen tick when it opens (after "ทั้งหมด" when there is one), else "ทั้งหมด"
  const [act, setAct] = useState(() => (f.all != null && sel.length ? 1 : 0));
  const listRef = useRef<HTMLDivElement>(null);
  const findRef = useRef<HTMLInputElement>(null);
  // read out when Enter in the find field ticks a name (the focus stays in the field)
  const [said, setSaid] = useState('');
  const hl = useHL();
  const long = f.options.length > 7;
  // fixed while ticking (no row moves under the pointer); the find field cleared, the list is new: what was ticked is first
  const [order, setOrder] = useState(() => listOrder(f.options, sel));
  const t = q.trim();
  const list = foundIn(order, t);
  // the "ทั้งหมด" row is the first box (not while a find narrows the list): the list's boxes come after it
  const first = f.all != null && !t ? 1 : 0;
  // the roving stop of the ticks: on the list as it is now (the find field narrows it)
  const actI = Math.max(0, Math.min(act, list.length + first - 1));
  const draft: FVal | null = sel.length ? { v: sel, ...(f.ops && not ? { not: true as const } : {}), ...(f.only && main ? { main: true as const } : {}) } : null;
  // "เหลือ N": a pass over every row (55,000 companies on ค้นหา), so once per draft, not on every key
  const dKey = JSON.stringify(draft);
  const left = useMemo(() => liveCount?.(f.key, draft), [dKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // the "ทั้งหมด" row's count: with nothing chosen it is that same one
  const [allN] = useState(() => (f.all == null ? undefined : draft ? liveCount?.(f.key, null) : left));
  const flip = (v: string) => {
    setSaid('');
    setSel(flipVal(single, sel, v));
  };
  const apply = () => onApply(draft);
  const boxes = () => [...(listRef.current?.querySelectorAll<HTMLInputElement>('input') || [])];
  const moveTo = (i: number) => {
    const b = boxes();
    if (!b.length) {
      findRef.current?.focus(); // the find field found nothing: there is no tick to go to
      return;
    }
    const n = Math.max(0, Math.min(b.length - 1, i));
    setAct(n);
    b[n].focus();
  };
  const listKeys = (ev: KeyboardEvent) => {
    if (single) return; // a radio group moves (and chooses) with the arrows natively
    const b = boxes(), i = b.indexOf(document.activeElement as HTMLInputElement);
    const k = ev.key, to = k === 'ArrowDown' ? i + 1 : k === 'ArrowUp' ? i - 1 : k === 'Home' ? 0 : k === 'End' ? b.length - 1 : k === 'PageDown' ? i + 8 : k === 'PageUp' ? i - 8 : null;
    if (to == null || i < 0) return;
    ev.preventDefault();
    moveTo(to);
  };
  const name = 'fv-' + f.key;
  // "ค้นหาชื่อ", "ค้นหาหมวด", "ค้นหา SOURCE" (a space before a Latin name)
  const findWord = f.find ?? (f.people ? 'ค้นหาชื่อ' : 'ค้นหา' + (/^[A-Za-z]/.test(f.label) ? ' ' : '') + f.label);
  const rich = f.options.some((o) => o.desc);
  const counted = new Map(optsOf(f, main).map((o) => [o.v, o.n]));
  const row = (v: string, label: string, n: number | undefined, sub?: string, i = 0, desc?: string, meta?: ReactNode) => {
    const isOn = v ? (single ? sel[0] === v : sel.includes(v)) : !sel.length;
    return (
      <label key={v || '~all'} data-hl="" className={'fck' + (isOn ? ' on' : '') + (n === 0 && meta == null ? ' zero' : '')}>
        <input
          type={single ? 'radio' : 'checkbox'}
          name={name}
          className="sr-only"
          checked={isOn}
          tabIndex={single ? undefined : i === actI ? 0 : -1}
          // a short list opens on its ticks (the first chosen one is first), not on "คือ"
          data-autofocus={!single && !long && i === actI ? '' : undefined}
          // "หมิว (ฉัน), 12 งาน": the name, the grey word and the count apart, with what is counted
          aria-label={`${label}${sub ? ` (${sub})` : ''}${n != null ? `, ${fmtN(n)} ${unit}` : ''}`}
          onChange={() => flip(v)}
          onFocus={() => !single && setAct(i)}
        />
        {single ? <Radio /> : <Check on={isOn} />}
        {f.people && v && <Av name={v} />}
        <span className="fck-l">
          {label}
          {sub && <span className="fck-s">{sub}</span>}
          {desc && <small className="fck-d">{desc}</small>}
        </span>
        {meta != null ? <span className="fck-m">{meta}</span> : n != null && <span className="fck-n">{fmtN(n)}</span>}
      </label>
    );
  };
  const foot = (
    <div className="fval-foot">
      <span className="pop-sum">{f.sum ? f.sum(draft) : left != null && <>เหลือ <b>{fmtN(left)}</b> {unit}</>}</span>
      <button type="button" className="quiet fval-cancel" onClick={() => onClose('cancel')}>ยกเลิก</button>
      <button type="button" className="btn pri sm" onClick={apply}>ใช้ตัวกรอง</button>
    </div>
  );
  return (
    <Pop
      id={id}
      anchor={anchor}
      back={back}
      onClose={onClose}
      place={place}
      label={'ตัวกรอง ' + f.label}
      title={f.label}
      kind="dialog"
      width={rich ? 360 : 320}
      className="val"
    >
      <div
        className="fval"
        onKeyDown={(ev) => {
          // Enter anywhere but on a button applies (the find field has its own)
          if (ev.key === 'Enter' && !(ev.target as HTMLElement).closest('button')) {
            ev.preventDefault();
            apply();
          }
        }}
      >
        <div className="fval-h">
          {onBack && <button type="button" className="lnk fval-back" onClick={onBack}>เลือกตัวกรองอื่น</button>}
          <span className="fval-t">{f.label}</span>
          {f.ops && (
            <div className="seg fval-ops" role="group" aria-label="เงื่อนไข">
              <button type="button" aria-pressed={!not} onClick={() => setNot(false)}>คือ</button>
              <button type="button" aria-pressed={not} onClick={() => setNot(true)}>ไม่ใช่</button>
            </div>
          )}
        </div>
        {f.lead && <p className="fval-lead">{f.lead}</p>}
        {long && (
          <div className="fval-find">
            <input
              ref={findRef}
              value={q}
              // back in the field for the next name: typing replaces the last one
              onFocus={(ev) => ev.currentTarget.select()}
              onChange={(ev) => {
                if (t && !ev.target.value.trim()) setOrder(listOrder(f.options, sel));
                setQ(ev.target.value);
                setAct(0);
                setSaid('');
              }}
              onKeyDown={(ev) => {
                if (ev.key === 'ArrowDown') {
                  ev.preventDefault();
                  moveTo(0);
                } else if (ev.key === 'Enter') {
                  // a typed word comes first here (findEnter), before the popup's own Enter, which applies
                  ev.preventDefault();
                  ev.stopPropagation();
                  const hit = findEnter(order, t, sel);
                  if (hit === 'apply') apply();
                  else if (hit) {
                    flip(hit.v);
                    setSaid(`เลือก ${hit.label} แล้ว` + (single ? '' : ` รวม ${fmtN(sel.length + 1)} รายการ`));
                    ev.currentTarget.select();
                  }
                }
              }}
              placeholder={findWord}
              aria-label={findWord}
              // a sheet opened by touch does not take it (Pop): the phone's keyboard would cover the list
              data-autofocus=""
            />
          </div>
        )}
        {!single && (
          <div className="fval-line">
            {sel.length ? (
              <>
                เลือกแล้ว {fmtN(sel.length)} |{' '}
                <button
                  type="button"
                  className="quiet"
                  onClick={() => {
                    // this button goes once nothing is chosen: the focus moves to the first tick first
                    moveTo(0);
                    setSaid('');
                    setSel([]);
                  }}
                >
                  ล้างที่เลือก
                </button>
              </>
            ) : (
              'เลือกได้หลายรายการ'
            )}
          </div>
        )}
        <div
          ref={(el) => {
            listRef.current = el;
            hl.ref.current = el;
          }}
          className={'hl-list fval-list' + (rich ? ' fval-rich' : '')}
          role={single ? 'radiogroup' : 'group'}
          aria-label={f.label}
          onKeyDown={listKeys}
          onPointerOver={hl.bind.onPointerOver}
          onFocus={hl.bind.onFocus}
          onPointerLeave={hl.bind.onPointerLeave}
          onBlur={hl.bind.onBlur}
        >
          <i className="hl" aria-hidden="true" />
          {f.all != null && !t && row('', f.all, allN, undefined, 0, f.allDesc, f.allDesc && allN != null ? `${fmtN(allN)} ${unit}` : undefined)}
          {list.map((o, i) => row(o.v, o.label, counted.get(o.v), o.sub, i + first, o.desc, o.meta))}
          {!list.length && <div className="pop-empty" aria-hidden="true">ไม่พบ “{t}”</div>}
        </div>
        <span className="sr-only" role="status">{list.length ? said : `ไม่พบ “${t}”`}</span>
        {f.note && <p className="fval-note">{f.note}</p>}
        {f.only ? (
          // (one box: in a phone's sheet the tick stays in sight with the buttons, however long the list)
          <div className="fval-end">
            <label className={'fck fval-only' + (main ? ' on' : '')}>
              <input type="checkbox" className="sr-only" checked={main} onChange={() => setMain(!main)} />
              <Check on={main} />
              <span className="fck-l">{f.only.tick}</span>
            </label>
            {foot}
          </div>
        ) : foot}
      </div>
    </Pop>
  );
}
