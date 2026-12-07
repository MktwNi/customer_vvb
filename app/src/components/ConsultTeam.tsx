import { useState } from 'react';
import { TEAM_ROLES, TEAM_ROLE_MAX, ownerOf, type Team } from '../lib/consult';
import { Icon } from './icons';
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
    <div className="tm-pick">
      {rows.map((k, i) => {
        const n = tasks?.(k) ?? 0;
        const who = value[k] || [];
        const rest = names.filter((x) => !who.includes(x));
        return (
          <div className="tm-row" key={k}>
            <span className="tm-role">
              {n ? (
                <b>{ownerOf(k).name}</b>
              ) : (
                <select className="tm-sel" value={k} onChange={(ev) => setRole(i, ev.target.value)} aria-label="ตำแหน่ง">
                  {[k, ...free].map((x) => <option key={x} value={x}>{ownerOf(x).name}</option>)}
                </select>
              )}
              <small>{n ? `${fmtN(n)} งาน` : 'เพิ่มเอง'}</small>
            </span>
            <span className="tm-who" role="group" aria-label={`ใครเป็น${ownerOf(k).name}`}>
              {who.map((x, j) => (
                <span className="tm-p" key={x}>
                  {x}
                  {j === 0 && who.length > 1 && <small>หลัก</small>}
                  <button type="button" className="tm-x" onClick={() => toggle(k, x)} aria-label={`เอา ${x} ออกจาก${ownerOf(k).name}`}><Icon name="close" size={12} /></button>
                </span>
              ))}
              {rest.length > 0 && (
                <select className="tm-sel tm-addp" value="" onChange={(ev) => ev.target.value && toggle(k, ev.target.value)} aria-label={`เพิ่มคนใน${ownerOf(k).name}`}>
                  <option value="">{who.length ? 'เพิ่มคน' : 'เลือกคน'}</option>
                  {rest.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              )}
            </span>
            {!n && <button type="button" className="lnk tm-drop" onClick={() => drop(i)}>เอาออก</button>}
          </div>
        );
      })}
      {free.length > 0 && (
        <button type="button" className="lnk tm-add" onClick={() => setRows([...rows, free[0]])}><Icon name="plus" size={14} /> เพิ่มตำแหน่ง</button>
      )}
    </div>
  );
}
