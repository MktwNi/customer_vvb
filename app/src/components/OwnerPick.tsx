import { Fragment, useId, useRef, useState, type ReactNode } from 'react';
import { CO_MAX, isOwner, ownersItems, ownersOf, peopleNames, swapWords, withCo, withMain, type Owners, type People } from '../lib/owners';
import { sameName } from '../lib/caps';
import { fmtN } from '../lib/format';
import type { Deal } from '../lib/sales';
import type { GccEngine } from '../lib/engine';
import { useApp } from '../state';
import { useSalesActs } from './SalesToast';
import { Av, Check, Pop, useHL } from './Pop';
import { SelList } from './Select';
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
  /** the letter typed on the closed button: the list opens at the match */
  seed?: string;
}

/**
 * Who looks after a job (owner, 29 Dec 2569: "ผู้ดูแลหลักกับผู้ดูแลรอง"), inside its popover: two tabs over one list of people.
 * ผู้ดูแลหลัก: one click picks and closes, as the table's list always did. ผู้ดูแลรอง: a tick each, saved at once, and the list
 * stays open for the next one. One of the others picked as the main one changes places with the old one.
 */
export function OwnerBox({ id, value, names, tab, onTab, none, onPick, onClose, seed = '' }: OwnerBoxProps) {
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
            ...all.map((x) => ({ v: x, label: x, lead: <Av name={x} />, n: x !== main && isOwner(value, x) ? 'ผู้ดูแลรอง' : undefined })),
            // (a job with others always has a main one: lib/owners.ts)
            { v: '', label: none, lead: <Av name="" />, n: undefined, disabled: co.length > 0, sub: co.length ? 'มีผู้ดูแลรองอยู่ เอาออกก่อน' : undefined },
          ]}
        />
      ) : main ? (
        <CoList value={value} names={all} onToggle={(x) => onPick(withCo(value, x))} />
      ) : (
        <p className="own-note">เลือกผู้ดูแลหลักก่อน แล้วจึงเพิ่มผู้ดูแลรอง</p>
      )}
    </div>
  );
}

/** The ผู้ดูแลรอง as ticks. The ผู้ดูแลหลัก stands in the list too, said to be it: everyone keeps the same place in both tabs. */
export function CoList({ value, names, onToggle }: { value: People; names: readonly string[]; onToggle: (name: string) => void }) {
  const hl = useHL();
  const co = value.co || [], full = co.length >= CO_MAX;
  return (
    <>
      <div className="hl-list fval-list" role="group" aria-label="ผู้ดูแลรอง" {...hl.bind}>
        <i className="hl" aria-hidden="true" />
        {names.map((x) => {
          const main = sameName(x, value.resp), on = !main && isOwner({ resp: '', co }, x), off = main || (full && !on);
          return (
            <label key={x} data-hl={off ? undefined : ''} className={'fck' + (on ? ' on' : '') + (off ? ' off' : '')}>
              <input type="checkbox" className="sr-only" checked={on} disabled={off} onChange={() => onToggle(x)} />
              <Check on={on} />
              <Av name={x} />
              <span className="fck-l">{x}</span>
              {main && <span className="fck-n">ผู้ดูแลหลัก</span>}
            </label>
          );
        })}
      </div>
      {full && <p className="own-note">เลือกได้ไม่เกิน {CO_MAX} คน</p>}
    </>
  );
}

/** Saves who looks after a job, and says it when the change did more than the click did (lib/owners swapWords). */
export function saveOwners(e: GccEngine, say: (text: string) => void, d: Deal, o: Owners) {
  const more = swapWords(d, o);
  e.updateDeal(d.id, { resp: o.resp, co: o.co });
  if (more) say(more);
}
/** Whom a job's people are picked from: the team, then whoever another job names (`first`: before them all). */
export const jobPeople = (e: GccEngine, first: readonly string[] = []) => peopleNames([...first, ...e.crm.team], Object.values(e.sales.deals));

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
 * (`shown`), beside the names; `only`: one of the two lists alone (the job panel's ผู้ดูแลรอง). `names` is asked for when the list
 * opens, so a long table costs nothing.
 */
export function OwnerPick({ value, names, onPick, shown, none = 'ไม่ระบุ', label, labelledBy, title, variant = 'field', only, id, disabled, className = '' }: {
  value: People;
  names: () => readonly string[];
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
}) {
  const [open, setOpen] = useState<{ tab: OwnerTab; seed: string; names: readonly string[] } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const uid = useId(), bid = id || uid + '-b', pid = uid + '-p';
  const show = (seed = '') => setOpen({ tab: only ?? 'main', seed, names: names() });
  const people = only === 'co' ? value.co || [] : ownersOf(value), link = variant === 'link';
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
            {/* (a name is never broken: a line of them breaks between two) */}
            <span className={'sel-v' + (people.length ? '' : ' ph')}>{shown ?? (people.length ? people.map((x, i) => <Fragment key={x}>{i > 0 && ' '}<span className="own-w">{x}{i < people.length - 1 && ','}</span></Fragment>) : none)}</span>
            <Chevron size={14} />
          </>
        )}
      </button>
      {open && (
        <Pop id={pid} anchor={btn} onClose={() => setOpen(null)} label={label} kind="dialog" className="sel" width={Math.max(variant === 'field' ? btn.current?.offsetWidth || 0 : 0, only ? 240 : 264)}>
          <OwnerBox
            id={uid + '-l'} value={value} names={open.names} none={none} seed={open.seed}
            tab={open.tab} onTab={only ? undefined : (tab) => setOpen({ ...open, tab, seed: '' })}
            onPick={onPick} onClose={close}
          />
        </Pop>
      )}
    </>
  );
}

/** Who looks after a job, for the line in the head of its panel (the items of a components/Bits; no word is cut in two). */
export const ownersBits = (d: People) => (d.resp ? ownersItems(d) : ['ยังไม่มอบหมายผู้รับผิดชอบ']).map((x) => <Th key={x}>{x}</Th>);

/** "เปลี่ยนผู้รับผิดชอบ" beside the names in the head of a job's panel (a joint quotation's too), for whoever may change them:
 *  on a phone the table's cell is not there, and this is the short way. */
export function OwnerLink({ d }: { d: Deal }) {
  const { engine: e } = useApp();
  const acts = useSalesActs();
  if (!e.canOwners(d)) return null;
  return (
    <OwnerPick
      variant="link" id="dp-who" value={d} names={() => jobPeople(e)} label={(d.resp ? 'เปลี่ยน' : 'มอบหมาย') + 'ผู้รับผิดชอบ'}
      shown={d.resp ? 'เปลี่ยนผู้รับผิดชอบ' : 'มอบหมาย'} onPick={(o) => saveOwners(e, acts.say, d, o)}
    />
  );
}
