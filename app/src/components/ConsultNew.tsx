import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { commitFocus, isTopDialog, useDialog } from './useDialog';
import { DateField } from './ui';
import { newPlan, ownerOf, planSpan, teamRoles, templateList, templateOf, type TemplateId } from '../lib/consult';
import { dealMoney, dealResult, jobServices, type Deal, type SalesState } from '../lib/sales';
import { shortName } from '../lib/salesUi';
import type { GccEngine } from '../lib/engine';
import { addDays, dmTh, fmtN, isoTh, todayISO } from '../lib/format';

/** The Monday after `iso` (a project starts on a working week). */
const nextMonday = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z').getUTCDay();
  return addDays(iso, (8 - d) % 7 || 7);
};

/** Jobs won in the Sales Tracker (YES), still open and not made into a project yet: a project starts from one. A
 *  verification (VVB) or a training (Course Training only) is no consulting job (lib/money.ts KIND_RULE); one with no
 *  service yet may be. */
const consultable = (s: SalesState, d: Deal) => {
  const sv = jobServices(s, d).map((x) => x.trim().toUpperCase()).filter(Boolean);
  return !sv.includes('VVB') && !(sv.length && sv.every((x) => x === 'COURSE TRAINING'));
};
export function wonWaiting(e: GccEngine): Deal[] {
  const used = new Set(e.projects().map((p) => p.deal).filter(Boolean));
  return Object.values(e.sales.deals)
    .filter((d) => dealResult(e.sales, d) === 'YES' && d.jobStatus !== 'closed' && !used.has(d.id) && consultable(e.sales, d))
    .sort((a, b) => a.client.localeCompare(b.client, 'th'));
}

/**
 * เพิ่มโครงการ (owner's pick B, Dec 2569): a panel on the right. It starts from a job won in the Sales Tracker (its
 * client, ผู้รับผิดชอบ and value filled in) or typed in; a template (CFO or CF-Event) and a start day draw the plan
 * that will be made, phase by phase, before it is. Saved as the team's project (engine.addProject, cproj/).
 */
export function NewProject({ deal = '', onClose, onMade }: { deal?: string; onClose: () => void; onMade: (id: string) => void }) {
  const { engine: e } = useApp();
  const today = todayISO();
  const ref = useRef<HTMLElement>(null);
  useDialog(ref);
  // Escape closes the panel (as every dialog of the site)
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const kd = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !isTopDialog(ref.current)) return;
      ev.stopPropagation();
      commitFocus();
      closeRef.current();
    };
    document.addEventListener('keydown', kd, true);
    return () => document.removeEventListener('keydown', kd, true);
  }, []);
  // jobs won, still open, not made into a project yet; the one it was opened from (ภาพรวม's รอเริ่มโครงการ) first
  const won = useMemo(() => {
    const w = wonWaiting(e);
    const i = w.findIndex((d) => d.id === deal);
    return i > 0 ? [w[i], ...w.slice(0, i), ...w.slice(i + 1)] : w;
  }, [e, deal]);
  const team = e.crm.team.length ? e.crm.team : [e.me()].filter(Boolean);
  const [from, setFrom] = useState('');
  const [tpl, setTpl] = useState<TemplateId>('cfo');
  const [client, setClient] = useState('');
  const [gid, setGid] = useState<number | null>(null);
  const [owner, setOwner] = useState(e.me() || team[0] || '');
  const [start, setStart] = useState(nextMonday(today));
  const [budget, setBudget] = useState('');
  const [crew, setCrew] = useState<Record<string, string>>({}); // ทีมโครงการ: role to person
  const pick = (id: string) => {
    setFrom(id);
    const d: Deal | undefined = id ? e.sales.deals[id] : undefined;
    if (!d) return;
    const m = dealMoney(e.sales, d);
    setClient(d.client);
    setGid(d.gid ?? null);
    if (d.resp) setOwner(d.resp);
    const v = m.actual ?? m.forecast;
    setBudget(v != null ? String(Math.round(v)) : '');
  };
  // opened from a job: that job filled in
  const first = useRef(true);
  useEffect(() => {
    if (first.current && deal && e.sales.deals[deal]) pick(deal);
    first.current = false;
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const t = templateOf(tpl);
  const plan = newPlan(tpl, start, owner);
  const roles = teamRoles(plan);
  const { from: s0, to: s1 } = planSpan(plan);
  const days = Math.max(1, (Date.parse(s1) - Date.parse(s0)) / 864e5 + 1);
  const at = (iso: string) => `${((Date.parse(iso) - Date.parse(s0)) / 864e5 / days) * 100}%`;
  const name = client.trim() ? `${shortName(client.trim())} · ${t.code}` : '';
  const make = () => {
    const rec = e.addProject({ name, client, gid, deal: from, owner, tpl, start, budget: Number(budget) || 0, team: Object.fromEntries(roles.map((k) => [k, crew[k] || ''])) });
    if (rec) onMade(rec.id);
  };
  return (
    <>
      <div className="dlg-back" onClick={onClose} />
      <aside ref={ref} className="cn-panel" role="dialog" aria-modal="true" aria-labelledby="cn-t" tabIndex={-1}>
        <div className="cn-ph">
          <h2 id="cn-t">เพิ่มโครงการ</h2>
          <button type="button" className="quiet" onClick={onClose}>ปิด</button>
        </div>
        {won.length > 0 && (
          <div className="cn-f">
            <span className="cn-l" id="cn-won">เริ่มจากงานที่ได้ใน Sales Tracker</span>
            <div className="cn-won" role="group" aria-labelledby="cn-won">
              {won.slice(0, 8).map((d) => (
                <button key={d.id} type="button" className={'cn-chip' + (from === d.id ? ' on' : '')} aria-pressed={from === d.id} onClick={() => pick(d.id)} title={d.client}>
                  {shortName(d.client)}
                </button>
              ))}
              <button type="button" className={'cn-chip' + (from ? '' : ' on')} aria-pressed={!from} onClick={() => setFrom('')}>กรอกเอง</button>
            </div>
          </div>
        )}
        <div className="cn-f">
          <span className="cn-l" id="cn-tpl">แม่แบบแผนงาน</span>
          <div className="cn-tpl" role="radiogroup" aria-labelledby="cn-tpl">
            {templateList().map((x) => (
              <label key={x.id} className={'cn-card' + (tpl === x.id ? ' on' : '')}>
                <input type="radio" name="cn-tpl" checked={tpl === x.id} onChange={() => setTpl(x.id)} />
                <b>{x.code}</b>
                <span>{fmtN(x.phases)} ช่วง · {fmtN(x.tasks)} งาน</span>
                <small>{x.flow}</small>
              </label>
            ))}
          </div>
        </div>
        <label className="cn-f">
          <span className="cn-l">ลูกค้า</span>
          <input className="fld" value={client} maxLength={200} onChange={(ev) => (setClient(ev.target.value), setGid(null), setFrom(''))} placeholder="ชื่อบริษัทหรือหน่วยงาน" />
        </label>
        <div className="cn-row">
          <label className="cn-f">
            <span className="cn-l">ที่ปรึกษาผู้รับผิดชอบ</span>
            {team.length ? (
              <select className="fld" value={owner} onChange={(ev) => setOwner(ev.target.value)}>
                {[...new Set([owner, ...team].filter(Boolean))].map((x) => <option key={x}>{x}</option>)}
              </select>
            ) : (
              <input className="fld" value={owner} onChange={(ev) => setOwner(ev.target.value)} />
            )}
          </label>
          <div className="cn-f">
            <span className="cn-l">วันเริ่มงาน</span>
            <DateField value={start} onChange={(v) => v && setStart(v)} label="วันเริ่มงาน" />
          </div>
          <label className="cn-f">
            <span className="cn-l">มูลค่างาน (บาท)</span>
            <input className="fld" inputMode="numeric" value={budget} onChange={(ev) => setBudget(ev.target.value.replace(/[^\d]/g, '').slice(0, 12))} placeholder="0" />
          </label>
        </div>
        {roles.length > 0 && (
          <div className="cn-f">
            <span className="cn-l" id="cn-team">ทีมโครงการ <small>ใครทำงานของแต่ละตำแหน่งในแม่แบบ เลือกภายหลังได้</small></span>
            <div className="cn-team" role="group" aria-labelledby="cn-team">
              {roles.map((k) => (
                <label key={k} className="cn-tm">
                  <span>{ownerOf(k).name} <small>{fmtN(plan.flatMap((ph) => ph.tasks).filter((x) => x.owner === k).length)} งาน</small></span>
                  <select className="fld" value={crew[k] || ''} onChange={(ev) => setCrew({ ...crew, [k]: ev.target.value })}>
                    <option value="">ยังไม่ระบุ</option>
                    {team.map((x) => <option key={x}>{x}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="cn-prev" aria-label="แผนที่จะสร้าง">
          <div className="cn-prev-h">
            <b>แผนที่จะสร้าง</b>
            <span>{isoTh(s0)} ถึง {isoTh(s1)}</span>
          </div>
          {plan.map((ph) => {
            const a = ph.tasks.map((x) => x.start).sort()[0], b = ph.tasks.map((x) => x.end).sort().pop()!;
            return (
              <div key={ph.no} className="cn-ph-row">
                <span className="cn-ph-n">{ph.no}. {ph.short}</span>
                <span className="cn-ph-bar" aria-hidden="true"><i style={{ left: at(a), width: `max(4px, calc(${at(b)} - ${at(a)}))` }} /></span>
                <span className="cn-ph-d">{dmTh(a)} ถึง {dmTh(b)}</span>
              </div>
            );
          })}
          <small>{fmtN(t.tasks)} งานตามแม่แบบ ปรับวันของแต่ละงานได้ในหน้าแผนโครงการหลังสร้าง</small>
        </div>
        <div className="cn-foot">
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn pri" disabled={!name} onClick={make}>{name ? `สร้างโครงการ “${name}”` : 'ใส่ชื่อลูกค้า'}</button>
        </div>
      </aside>
    </>
  );
}
