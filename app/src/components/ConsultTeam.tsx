import { useEffect, useRef, useState } from 'react';
import { TEAM_ROLES, TEAM_ROLE_MAX, ownerOf, type Team } from '../lib/consult';
import { Icon } from './icons';
import { avatarFill } from './CoAvatar';
import { nameLetter } from './Login';
import { fmtN } from '../lib/format';

/**
 * ทีมโครงการ picked role by role (owner, Dec 2569: "เลือกก่อนว่าตำแหน่งอะไร แล้วเลือกอีกครั้งว่าใครบ้าง"): each row a role
 * (ตำแหน่ง), then who is in it (one or more, the first leading the role's tasks). The template's roles come as rows;
 * เพิ่มตำแหน่ง adds one it does not have. Used by เพิ่มโครงการ and แก้ทีม.
 */
export function TeamPicker({ value, onChange, roles, names, tasks }: { value: Team; onChange: (t: Team) => void; roles: string[]; names: string[]; tasks?: (k: string) => number }) {
  // the rows shown: the template's roles, then the roles the team has, then those added here
  const [rows, setRows] = useState<string[]>(() => [...new Set([...roles, ...TEAM_ROLES.filter((k) => value[k]?.length)])]);
  const free = TEAM_ROLES.filter((k) => !rows.includes(k));
  const setRole = (i: number, k: string) => {
    const was = rows[i];
    setRows(rows.map((x, j) => (j === i ? k : x)));
    const next = { ...value, [k]: value[was] || [] };
    delete next[was];
    onChange(next);
  };
  const toggle = (k: string, n: string) => {
    const cur = value[k] || [];
    onChange({ ...value, [k]: cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n].slice(0, TEAM_ROLE_MAX) });
  };
  const drop = (i: number) => {
    const k = rows[i];
    setRows(rows.filter((_, j) => j !== i));
    const next = { ...value };
    delete next[k];
    onChange(next);
  };
  return (
    <div className="tm-pick" role="table" aria-label="ทีมโครงการ">
      <div className="tm-hd" role="row"><span role="columnheader">ตำแหน่ง</span><span role="columnheader">สมาชิก</span></div>
      {rows.map((k, i) => {
        const n = tasks?.(k) ?? 0;
        const who = value[k] || [];
        return (
          <div className="tm-row" role="row" key={k}>
            <span className="tm-role" role="cell">
              {n ? (
                <b>{ownerOf(k).name}</b>
              ) : (
                <select className="tm-rsel" value={k} onChange={(ev) => setRole(i, ev.target.value)} aria-label="ตำแหน่ง">
                  {[k, ...free].map((x) => <option key={x} value={x}>{ownerOf(x).name}</option>)}
                </select>
              )}
              <small>{n ? `${fmtN(n)} งานในแผน` : 'ตำแหน่งที่เพิ่มเอง'}</small>
            </span>
            <span className="tm-who" role="cell">
              {who.map((x, j) => (
                <span className="tm-p" key={x}>
                  <Ava name={x} />
                  <span className="tm-pn">{x}</span>
                  {j === 0 && who.length > 1 && <span className="tm-lead">หลัก</span>}
                  <button type="button" className="tm-x" onClick={() => toggle(k, x)} aria-label={`เอา ${x} ออกจาก${ownerOf(k).name}`}><Icon name="close" size={12} /></button>
                </span>
              ))}
              <PeopleMenu label={ownerOf(k).name} names={names} on={who} toggle={(x) => toggle(k, x)} empty={!who.length} />
            </span>
            {!n && <button type="button" className="tm-drop" onClick={() => drop(i)} aria-label={`เอาตำแหน่ง${ownerOf(k).name}ออก`}><Icon name="trash" size={15} /></button>}
          </div>
        );
      })}
      {free.length > 0 && (
        <button type="button" className="tm-add" onClick={() => setRows([...rows, free[0]])}><Icon name="plus" size={14} /> เพิ่มตำแหน่ง</button>
      )}
    </div>
  );
}

/** A person's round initial, in their colour. */
export function Ava({ name }: { name: string }) {
  const { bg, fg } = avatarFill(name, true);
  return <span className="tm-av" style={{ background: bg, color: fg }} aria-hidden="true">{nameLetter(name)}</span>;
}

/** เพิ่มคน: a small menu of the team's people, ticked when in the role; it stays open to pick several. */
function PeopleMenu({ label, names, on, toggle, empty }: { label: string; names: string[]; on: string[]; toggle: (n: string) => void; empty: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (ev: MouseEvent) => ref.current && !ref.current.contains(ev.target as Node) && setOpen(false);
    // Escape closes the menu only, not the panel it is in
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('mousedown', out);
    window.addEventListener('keydown', esc, true); // window: before the panel's own Escape on document
    return () => (document.removeEventListener('mousedown', out), window.removeEventListener('keydown', esc, true));
  }, [open]);
  return (
    <span className="tm-mw" ref={ref}>
      <button type="button" className={'tm-addp' + (empty ? ' empty' : '')} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`เพิ่มคนใน${label}`}>
        <Icon name="plus" size={14} />{empty && <span>เลือกคน</span>}
      </button>
      {open && (
        <span className="tm-menu" role="group" aria-label={`ใครเป็น${label}`}>
          {names.map((x) => {
            const sel = on.includes(x);
            return (
              <button key={x} type="button" className={'tm-mi' + (sel ? ' on' : '')} role="menuitemcheckbox" aria-checked={sel} onClick={() => toggle(x)}>
                <Ava name={x} />
                <span>{x}</span>
                {sel && <Icon name="check" size={14} />}
              </button>
            );
          })}
        </span>
      )}
    </span>
  );
}
