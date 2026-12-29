import { Fragment, useId, useRef, useState, type ReactNode } from 'react';
import { CO_MAX, isOwner, noAcctItems, noAcctWord, ownersItems, ownersOf, peopleNames, swapWords, withCo, withMain, type NoAcct, type Owners, type People } from '../lib/owners';
import { sameName } from '../lib/caps';
import { fmtN } from '../lib/format';
import type { Deal } from '../lib/sales';
import type { GccEngine } from '../lib/engine';
import { useApp } from '../state';
import { useSalesActs } from './SalesToast';
import { Av, Check, Pop, useHL } from './Pop';
import { SelList, typedHit } from './Select';
import { Chevron } from './StageTrack';
import { Th } from './Th';

/** Which of the two a list picks: the ผู้ดูแลหลัก, or the ผู้ดูแลรอง. */
export type OwnerTab = 'main' | 'co';

export interface OwnerBoxProps {
  id: string;
  value: People;
  /** the names offered, in this order (lib/owners peopleNames); whoever is on the job is offered whatever this says */
  names: readonly string[];
  tab: OwnerTab;
  /** left out: this one list, without the two tabs */
  onTab?: (t: OwnerTab) => void;
  /** what "nobody" is called in the list of the ผู้ดูแลหลัก */
  none: string;
  onPick: (o: Owners) => void;
  onClose: () => void;
  /** the letter typed on the closed button: the list opens at the first name of it */
  seed?: string;
  /** who cannot sign in (engine noAcct): said under the name */
  why?: (name: string) => NoAcct;
  /** a line under the list */
  foot?: ReactNode;
}

/** A person's name whose line, where it has to break, breaks between its parts (name, surname): each stays whole
 *  (filters.css .own-p). `end`: what stands right after it. */
const NameText = ({ x, end = '' }: { x: string; end?: string }) =>
  x.split(/\s+/).map((w, i, all) => <Fragment key={i}>{i > 0 && ' '}<span className="own-p">{w + (i === all.length - 1 ? end : '')}</span></Fragment>);

/**
 * Who looks after a job (owner, 29 Dec 2569: "ผู้ดูแลหลักกับผู้ดูแลรอง"), inside its popover: two tabs over one list of people.
 * ผู้ดูแลหลัก: one click picks and closes, as the table's list always did. ผู้ดูแลรอง: a tick each, saved at once, and the list
 * stays open for the next one. One of the others picked as the main one changes places with the old one.
 */
export function OwnerBox({ id, value, names, tab, onTab, none, onPick, onClose, seed = '', why, foot }: OwnerBoxProps) {
  const co = value.co || [], all = peopleNames(names, [value]);
  const main = all.find((x) => sameName(x, value.resp)) ?? '';
  return (
    <div className="own-box">
      {onTab && (
        <div className="seg own-tabs" role="group" aria-label="เลือกผู้ดูแลหลัก หรือผู้ดูแลรอง">
          <button type="button" aria-pressed={tab === 'main'} onClick={() => onTab('main')}>ผู้ดูแลหลัก</button>
          <button type="button" aria-pressed={tab === 'co'} onClick={() => onTab('co')}>ผู้ดูแลรอง{co.length > 0 && <span className="n">{fmtN(co.length)}</span>}</button>
        </div>
      )}
      {tab === 'main' ? (
        <SelList
          id={id}
          value={main}
          label="ผู้ดูแลหลัก"
          search={false}
          seed={seed}
          onPick={(v) => {
            if (v !== main) onPick(withMain(value, v));
            onClose();
          }}
          options={[
            ...all.map((x) => ({ v: x, label: x, show: <NameText x={x} />, sub: noAcctWord(why?.(x)), lead: <Av name={x} />, n: x !== main && isOwner(value, x) ? 'ผู้ดูแลรอง' : undefined })),
            // (a job with others always has a main one: lib/owners.ts)
            { v: '', label: none, lead: <Av name="" />, n: undefined, disabled: co.length > 0, sub: co.length ? 'มีผู้ดูแลรองอยู่ เอาออกก่อน' : undefined },
          ]}
        />
      ) : main ? (
        <CoList value={value} names={all} seed={seed} why={why} onToggle={(x) => onPick(withCo(value, x))} />
      ) : (
        <p className="own-note"><Th>เลือกผู้ดูแลหลักก่อน แล้วจึงเพิ่มผู้ดูแลรอง</Th></p>
      )}
      {foot}
    </div>
  );
}

/** The ผู้ดูแลรอง as ticks. The ผู้ดูแลหลัก stands in the list too, said to be it: everyone keeps the same place in both tabs. */
export function CoList({ value, names, seed = '', why, onToggle }: { value: People; names: readonly string[]; seed?: string; why?: OwnerBoxProps['why']; onToggle: (name: string) => void }) {
  const hl = useHL(), nid = useId();
  const co = value.co || [], full = co.length >= CO_MAX;
  const rows = names.map((x) => {
    const main = sameName(x, value.resp), on = !main && isOwner({ resp: '', co }, x);
    return { x, main, on, off: main || (full && !on) };
  });
  // the letter typed on the closed button: the first focus (components/Pop) goes to that name's tick
  const [at] = useState(() => (seed ? rows.find((r) => !r.off && typedHit(r.x, seed))?.x : undefined));
  return (
    <>
      <div className="hl-list fval-list" role="group" aria-label="ผู้ดูแลรอง" aria-describedby={full ? nid : undefined} {...hl.bind}>
        <i className="hl" aria-hidden="true" />
        {rows.map(({ x, main, on, off }) => {
          const sub = noAcctWord(why?.(x));
          return (
            <label key={x} data-hl={off ? undefined : ''} className={'fck' + (on ? ' on' : '') + (off ? ' off' : '')}>
              <input type="checkbox" className="sr-only" checked={on} disabled={off} onChange={() => onToggle(x)} data-autofocus={x === at ? '' : undefined} />
              <Check on={on} />
              <Av name={x} />
              <span className="fck-l"><NameText x={x} />{sub && <small className="fck-d">{sub}</small>}</span>
              {main && <span className="fck-n">ผู้ดูแลหลัก</span>}
            </label>
          );
        })}
      </div>
      {/* (there before the note: a screen reader says what appears inside it) */}
      <div role="status">{full && <p id={nid} className="own-note"><Th>{`เลือกได้ไม่เกิน ${CO_MAX} คน`}</Th></p>}</div>
    </>
  );
}

/** Saves who looks after a job, and says it when the change did more than the click did (lib/owners swapWords). */
export function saveOwners(e: GccEngine, say: (text: string) => void, d: Deal, o: Owners) {
  const more = swapWords(d, o);
  e.updateDeal(d.id, { resp: o.resp, co: o.co });
  if (more) say(more);
}
/** Whom a job's people are picked from (`first`: before them all): whoever work can be given to (engine staff), then the people
 *  the job has already. Where nobody signs in there are no accounts to go by: everyone a job names, too. */
export const jobPeople = (e: GccEngine, d: People, first: readonly string[] = []) => peopleNames([...first, ...e.staff], e.session ? [d] : Object.values(e.sales.deals));
/** Who looks after a job in one line, and who of them has no account: for its tooltip. */
export const ownersTitle = (e: GccEngine, d: People) => [...ownersItems(d), ...noAcctItems(d, (x) => e.noAcct(x))].join(' | ');

/** Under the names, once it is known who has an account: whom the list offers, and how someone else gets into it. `leave`: the
 *  link may leave the page (not from a form being filled in). */
export function WhoNote({ leave = true }: { leave?: boolean }) {
  const { engine: e, go } = useApp();
  if (!e.session || !e.crm.acc) return null;
  const admin = e.can('set.users');
  return (
    <p className="own-note">
      <Th>เลือกได้เฉพาะคนที่มีบัญชี</Th>{!admin && <> <span className="own-w">ผู้ดูแลระบบเพิ่มให้ได้</span></>}
      {admin && leave && <> <button type="button" className="lnk" onClick={() => go('users', { usersSec: 'acc', deal: null })}>เพิ่มบัญชี</button></>}
    </p>
  );
}

/** The names in a narrow cell: the ผู้ดูแลหลัก, and under it a ผู้ดูแลรอง and how many more ("มาลี +1"). One alone: the name. */
export function OwnerNames({ d, none }: { d: People; none: string }) {
  const [first, ...more] = d.co || [];
  if (!first) return d.resp || none;
  return (
    <span className="own-n">
      <span className="own-n1">{d.resp}</span>
      <small className="own-n2"><span>{first}</span>{more.length > 0 && <span className="own-nx">+{fmtN(more.length)}</span>}</small>
    </span>
  );
}

/**
 * The button of that popover. `cell`: a table cell that reads as text; `field`: a form field; `link`: words that say what it does
 * (`shown`), beside the names; `only`: one of the two lists alone (the job panel's fields). The names are put together when the
 * list opens (a long table costs nothing) and stay while it is open: someone taken off by mistake can be ticked again.
 */
export function OwnerPick({ value, first, onPick, shown, none = 'ไม่ระบุ', label, labelledBy, title, variant = 'field', only, id, disabled, className = '', form }: {
  value: People;
  /** offered before everyone else (me, in the form of a new job) */
  first?: readonly string[];
  onPick: (o: Owners) => void;
  /** the button's own content; left out, the names in one line */
  shown?: ReactNode;
  none?: string;
  /** accessible name; the sheet's title */
  label: string;
  /** id of a visible label: the button is named "{that label} {its own text}" */
  labelledBy?: string;
  title?: string;
  variant?: 'field' | 'cell' | 'link';
  only?: OwnerTab;
  id?: string; disabled?: boolean; className?: string;
  /** inside a form being filled in: nothing in the list leaves it */
  form?: boolean;
}) {
  const { engine: e } = useApp();
  const [open, setOpen] = useState<{ tab: OwnerTab; seed: string; names: readonly string[] } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const uid = useId(), bid = id || uid + '-b', pid = uid + '-p';
  const show = (seed = '') => setOpen({ tab: only ?? 'main', seed, names: jobPeople(e, value, first) });
  const people = only === 'co' ? value.co || [] : only ? [value.resp].filter(Boolean) : ownersOf(value), link = variant === 'link';
  const close = () => {
    setOpen(null);
    btn.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <button
        ref={btn}
        id={bid}
        type="button"
        className={link ? 'lnk' : `sel-btn ${variant} ${className}`}
        disabled={disabled}
        title={title}
        aria-haspopup="dialog"
        aria-expanded={!!open}
        aria-controls={open ? pid : undefined}
        aria-label={labelledBy ? undefined : link ? label : `${label}: ${people.join(', ') || none}`}
        aria-labelledby={labelledBy ? `${labelledBy} ${bid}` : undefined}
        onClick={() => (open ? setOpen(null) : show())}
        onKeyDown={(ev) => {
          if (open || link) return;
          const letter = ev.key.length === 1 && /\S/.test(ev.key) && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
          if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp' && !letter) return;
          ev.preventDefault();
          show(letter ? ev.key : '');
        }}
      >
        {link ? shown : (
          <>
            {/* (a line of names breaks between two of them: filters.css .own-k) */}
            <span className={'sel-v' + (people.length ? '' : ' ph')}>{shown ?? (people.length ? people.map((x, i) => <Fragment key={x}>{i > 0 && ' '}<span className="own-k"><NameText x={x} end={i < people.length - 1 ? ',' : ''} /></span></Fragment>) : none)}</span>
            <Chevron size={14} />
          </>
        )}
      </button>
      {open && (
        <Pop id={pid} anchor={btn} onClose={() => setOpen(null)} label={label} kind="dialog" className="sel" width={Math.max(variant === 'field' ? btn.current?.offsetWidth || 0 : 0, 264)}>
          <OwnerBox
            id={uid + '-l'} value={value} names={open.names} none={none} seed={open.seed}
            tab={open.tab} onTab={only ? undefined : (tab) => setOpen({ ...open, tab, seed: '' })}
            onPick={onPick} onClose={close} why={(x) => e.noAcct(x)} foot={<WhoNote leave={!form} />}
          />
        </Pop>
      )}
    </>
  );
}

/** Who looks after a job and who of them has no account, for the line in the head of its panel (the items of a components/Bits;
 *  no word is cut in two). */
export const ownersBits = (e: GccEngine, d: People) =>
  (d.resp ? [...ownersItems(d), ...noAcctItems(d, (x) => e.noAcct(x))] : ['ยังไม่มอบหมายผู้รับผิดชอบ']).map((x) => <Th key={x}>{x}</Th>);

/** "เปลี่ยนผู้รับผิดชอบ" beside the names in the head of a job's panel (a joint quotation's too), for whoever may change them:
 *  on a phone the table's cell is not there, and this is the short way. */
export function OwnerLink({ d }: { d: Deal }) {
  const { engine: e } = useApp();
  const acts = useSalesActs();
  if (!e.canOwners(d)) return null;
  return (
    <OwnerPick
      variant="link" id="dp-who" value={d} label={(d.resp ? 'เปลี่ยน' : 'มอบหมาย') + 'ผู้รับผิดชอบ'}
      shown={d.resp ? 'เปลี่ยนผู้รับผิดชอบ' : 'มอบหมาย'} onPick={(o) => saveOwners(e, acts.say, d, o)}
    />
  );
}
