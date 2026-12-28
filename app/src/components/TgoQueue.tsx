import { useMemo, useState, type ReactNode } from 'react';
import { useApp, useEngineVersion } from '../state';
import { fmtN, gccCode, isoTh, todayISO } from '../lib/format';
import { certFaults, certName, provName } from '../lib/tgoSync';
import { asksFirst, askWords, decidedText, findIn, midText, nextInQueue, pickedIn, queueGroups, ready, tickOf, type Kind, type QCo, type QGroup, type QRow } from '../lib/tgoQueueView';
import { DialogActions, Modal } from './Dialog';
import { TickBox } from './MonthCheck';
import { useSalesActs } from './SalesToast';
import { Select } from './Select';
import { Icon } from './icons';
import { Pager } from './ui';
import { UpdSection } from './UpdSection';

/** Companies on a page of an open list. */
const PAGE = 20;
/** With up to this many companies waiting in all, the lists are open from the start; with more, there is a field to search them. */
const FEW = 10;
const GROUPS: Record<Kind, { name: string; sub: string }> = {
  have: { name: 'มีบริษัทในทะเบียนแล้ว', sub: 'รับแล้วใบเข้าไปอยู่กับบริษัทเดิม' },
  new: { name: 'บริษัทใหม่', sub: 'ยังไม่มีในทะเบียน รับแล้วระบบสร้างบริษัทให้ทั้งทีม' },
  look: { name: 'ต้องดูก่อนรับ', sub: 'ข้อมูลในใบไม่ครบ หรือชื่อตรงกับหลายบริษัท' },
};
/** A date on the queue's rows stays on one line with its label: no break before the day, the month or the year. */
const nbDate = (label: string, iso: string) => `${label} ${iso ? isoTh(iso) : 'ไม่ระบุ'}`.replace(/ /g, '\u00a0');

/** Runs a decision on a waiting list (`list`: its part of the page; its rows carry their id in data-q) and then gives the keyboard the
 *  next row itself, not a button of it: a second Enter, or one held down, decides nothing. With none left it goes to the part;
 *  where the button pressed is still there, it stays. */
export async function thenNext(list: string, btn: HTMLElement, run: () => void | Promise<void>) {
  const rows = () => Array.from(document.getElementById(list)?.querySelectorAll<HTMLElement>('[data-q]') ?? []);
  const id = (el: HTMLElement) => el.dataset.q!;
  const before = rows().map(id);
  await run();
  requestAnimationFrame(() => {
    if (btn.isConnected) return;
    const now = rows(), after = now.map(id);
    const to = nextInQueue(before, before.filter((x) => !after.includes(x)), after);
    (now.find((el) => id(el) === to) ?? document.getElementById(list))?.focus();
  });
}

/** A list's page turned: it is read from its top, and the keyboard is there. */
export function fromTop(id: string) {
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ block: 'start' });
    el?.focus({ preventScroll: true });
  });
}

/** A decision on `rids`, certificates of `cos`; `name`: what they are called when they are one, or one company's. `btn`: what asked. */
interface Act { kind: 'a' | 'r'; cos: QCo[]; rids: string[]; name: string; btn: HTMLElement }

/** The TGO review queue (lib/tgoSync.ts): what the files brought that waits for a person. However many thousand wait it is a plain row for
 *  each kind of company, by what accepting them does (lib/tgoQueueView.ts), with their counts; a group is accepted whole there, or
 *  its companies are opened, found, ticked and decided together. A viewer reads it and gets nothing that changes it. */
export function TgoQueue({ canEdit }: { canEdit: boolean }) {
  const { engine: e } = useApp();
  const ver = useEngineVersion();
  const { say } = useSalesActs();
  const all = useMemo(() => queueGroups(e.tgoRows('p')), [e, ver]);
  const count = useMemo(() => e.tgoCount(), [e, ver]);
  const cos = all.reduce((n, g) => n + g.cos.length, 0);
  const [find, setFind] = useState(cos > FEW);
  if (!find && cos > FEW) setFind(true); // (it stays while the last of many are decided)
  const [q, setQ] = useState('');
  // the lists open; null: nobody has touched them, so they are when few wait. From then on none opens or closes by itself
  const [open, setOpen] = useState<ReadonlySet<Kind> | null>(null);
  const [page, setPage] = useState<Partial<Record<Kind, number>>>({});
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [more, setMore] = useState<ReadonlySet<string>>(new Set()); // the companies opened, by key
  const [to, setTo] = useState<ReadonlyMap<string, number>>(new Map()); // the company chosen for a name several have, by key
  const [ask, setAsk] = useState<{ act: Act; title: string; body: string[]; ok: string; busy?: true } | null>(null);

  const finding = !!q.trim();
  const shown = useMemo(() => findIn(all, q), [all, q]);
  const opened = open ?? new Set<Kind>(cos <= FEW ? ['have', 'new', 'look'] : []);
  const touch = () => setOpen(opened);
  const flip = <T,>(set: ReadonlySet<T>, ids: T[], on: boolean) => {
    const s = new Set(set);
    ids.forEach((id) => (on ? s.add(id) : s.delete(id)));
    return s;
  };
  const pick = (of: QCo[], on: boolean) => {
    touch();
    setPicked(flip(picked, of.flatMap((c) => c.rows.map((r) => r.rid)), on));
  };

  const decide = (act: Act) =>
    void thenNext('tgo-queue', act.btn, () => {
      const ids = new Set(act.rids);
      const of = (cs: QCo[]) => cs.flatMap((c) => c.rows.map((r) => r.rid).filter((id) => ids.has(id)));
      const { go, unset, lost } = act.kind === 'a' ? ready(act.cos, to) : { go: act.cos, unset: [], lost: [] };
      const waits = (id: string) => e.tgo[id]?.st === 'p';
      const asked = of(go).filter(waits), had = Object.keys(e.custom).length;
      if (asked.length) {
        if (act.kind === 'r') e.rejectTgo(asked);
        else e.approveTgo(asked, new Map(go.flatMap((c) => (to.has(c.key) ? c.rows.map((r): [string, number] => [r.rid, to.get(c.key)!]) : []))));
      }
      const done = new Set(asked.filter((id) => !waits(id)));
      touch();
      setPicked(new Set([...picked].filter(waits)));
      say(
        decidedText({
          kind: act.kind, n: done.size, of: act.rids.length, cos: go.filter((c) => c.rows.some((r) => done.has(r.rid))).length, made: Object.keys(e.custom).length - had,
          stuck: of(lost).length, unset: of(unset).length + asked.length - done.size, name: act.name, left: e.tgoCount().p,
        }),
        { ms: 8000 },
      );
    });
  /** `seen`: the companies in front of the person (asksFirst) */
  const start = (act: Act, seen: ReadonlySet<string>) => {
    const { go, unset, lost } = act.kind === 'a' ? ready(act.cos, to) : { go: act.cos, unset: [], lost: [] };
    const ids = new Set(act.rids), rows = go.flatMap((c) => c.rows.filter((r) => ids.has(r.rid)));
    if (!rows.length || !asksFirst(act.kind, go, rows.length, seen)) return decide(act);
    const mine = go.filter((c) => c.gid != null || to.has(c.key)).length;
    const w = act.kind === 'r'
      ? askWords('r', { n: rows.length, cos: go.length })
      : askWords('a', { n: rows.length, have: mine, fresh: go.length - mine, unset: unset.length, lost: lost.length, bad: rows.filter((r) => certFaults(r.rec).length).length });
    setAsk({ act, ...w });
  };
  // thousands take a moment: the button says so first, on a frame of its own
  const yes = () => {
    if (!ask || ask.busy) return;
    setAsk({ ...ask, busy: true });
    requestAnimationFrame(() => setTimeout(() => (setAsk(null), decide(ask.act))));
  };
  const turn = (kind: Kind, p: number) => {
    touch();
    setPage({ ...page, [kind]: p });
    fromTop('tq-' + kind);
  };

  const group = (g: QGroup) => {
    const { name, sub } = GROUPS[g.kind], id = 'tq-' + g.kind;
    const isOpen = finding || opened.has(g.kind);
    const whole = all.find((x) => x.kind === g.kind)!; // (what is picked stays so while the search shows others)
    const p = pickedIn(whole, picked), called = (cs: QCo[]) => (cs.length === 1 ? cs[0].org : '');
    const pages = Math.ceil(g.cos.length / PAGE), at = Math.min(page[g.kind] ?? 0, pages - 1);
    const list = g.cos.slice(at * PAGE, (at + 1) * PAGE), seen = new Set(list.map((c) => c.key));
    const every = g.cos.every((c) => tickOf(c, picked) === true);
    const acts = (kind: 'a' | 'r') => (btn: HTMLElement) => start({ kind, ...p, name: called(p.cos), btn }, seen);
    return (
      <div key={g.kind} className="tq-g">
        <div className="tq-gh" data-q={'g:' + g.kind} role="group" tabIndex={-1} aria-label={name}>
          <span className="tq-gt">
            <h4 className="tq-gn">{name}</h4>
            <span className="tq-gd">{sub}</span>
          </span>
          <span className="tq-num">{fmtN(g.cos.length)} <small>บริษัท</small></span>
          <span className="tq-num">{fmtN(g.n)} <small>ใบ</small></span>
          {!finding && (
            <span className="tq-ga">
              <button type="button" className="lnk tgo-act" aria-expanded={isOpen} aria-controls={isOpen ? id : undefined} aria-label={`${isOpen ? 'ซ่อน' : 'ดู'}รายชื่อ ${name}`} onClick={() => setOpen(flip(opened, [g.kind], !isOpen))}>
                {isOpen ? 'ซ่อนรายชื่อ' : 'ดูรายชื่อ'}
              </button>
              {canEdit && g.kind !== 'look' && !(isOpen && p.rids.length > 0) && (
                <button type="button" className="btn sm" aria-label={`รับทั้งหมด ${name}`} onClick={(ev) => start({ kind: 'a', cos: g.cos, rids: g.cos.flatMap((c) => c.rows.map((r) => r.rid)), name: called(g.cos), btn: ev.currentTarget }, new Set())}>
                  รับทั้งหมด
                </button>
              )}
            </span>
          )}
        </div>
        {isOpen && (
          <div id={id} className={'tq-l' + (canEdit ? '' : ' ro')} role="group" tabIndex={-1} aria-label={`รายชื่อ ${name}${pages > 1 ? ` หน้า ${fmtN(at + 1)} จาก ${fmtN(pages)}` : ''}`}>
            {canEdit && <PickBar name={name} total={g.cos.length} cos={p.cos.length} rids={p.rids.length} all={every} onAll={() => pick(g.cos, !every)} onTake={acts('a')} onTurn={acts('r')} onClear={() => pick(whole.cos, false)} />}
            {list.map((c) => (
              <CoLine
                key={c.key} co={c} canEdit={canEdit} tick={tickOf(c, picked)} open={more.has(c.key)} to={to.get(c.key)}
                onTick={() => pick([c], tickOf(c, picked) !== true)}
                onOpen={() => (touch(), setMore(flip(more, [c.key], !more.has(c.key))))}
                onTo={(x) => setTo(new Map(to).set(c.key, x))}
                onDecide={(kind, r, btn) => start({ kind, cos: [c], rids: [r.rid], name: certName(r.rec), btn }, seen)}
              />
            ))}
            {pages > 1 && <div className="tq-pg"><Pager page={at} pages={pages} onPrev={() => turn(g.kind, at - 1)} onNext={() => turn(g.kind, at + 1)} wrap /></div>}
          </div>
        )}
      </div>
    );
  };

  const found = shown.reduce((n, g) => n + g.cos.length, 0);
  return (
    <UpdSection
      id="tgo-queue"
      title="รอตรวจก่อนเข้าระบบ"
      status={
        <span className="upd-line">
          <span>{count.p ? <><span className="t-muted">รอตรวจ</span> {fmtN(count.p)} ใบ จาก {fmtN(cos)} บริษัท</> : 'ไม่มีใบที่รอตรวจ'}</span>
          <span><span className="t-muted">รับแล้ว</span> {fmtN(count.a)} ใบ</span>
          <span><span className="t-muted">ไม่รับ</span> {fmtN(count.r)} ใบ</span>
        </span>
      }
      action={find && (count.p > 0 || finding) && (
        <input type="search" className="fld tq-find" value={q} onChange={(ev) => (setQ(ev.target.value), setPage({}))} placeholder="ค้นหาชื่อบริษัท เลขที่ใบ จังหวัด" aria-label="ค้นหาในรายการรอตรวจ" />
      )}
      more={
        <>
          <span>ใบรับรองใหม่จากไฟล์ที่ระบบตัดสินเองไม่ได้มารอที่นี่ ทั้งทีมเห็นรายการเดียวกัน และยังไม่เข้าทะเบียนจนกว่าจะกดรับ บริษัทหนึ่งอยู่กลุ่มเดียว ตามสิ่งที่จะเกิดขึ้นเมื่อรับ</span>
          <span>กลุ่ม ต้องดูก่อนรับ คือใบที่ไม่มีเลขที่หรือวันที่ไม่ครบ และใบที่ชื่อตรงกับหลายบริษัทในทะเบียน ถ้าชื่อตรงกับหลายบริษัท กดลูกศรท้ายแถว แล้วเลือกก่อนว่าใบนี้เข้าบริษัทไหน</span>
          <span>ใบที่ไม่รับจะไม่เข้าทะเบียน และไม่กลับมาอีกแม้อยู่ในไฟล์ใหม่</span>
        </>
      }
    >
      <div role="status" aria-live="polite" className="t-meta upd-live">{finding ? (found ? `พบ ${fmtN(found)} บริษัท (${fmtN(shown.reduce((n, g) => n + g.n, 0))} ใบ)` : 'ไม่พบบริษัทหรือใบที่ตรงกับคำที่ค้นหา') : ''}</div>
      {!canEdit && count.p > 0 && <span className="t-meta">บัญชีของคุณดูรายการนี้ได้อย่างเดียว การรับหรือไม่รับทำได้เฉพาะผู้ที่แก้ข้อมูลลูกค้าได้</span>}
      {shown.length > 0 && <div>{shown.map(group)}</div>}
      {ask && (
        <Modal title={ask.title} onClose={() => setAsk(null)} focus="dialog" width={480}>
          {ask.body.map((t) => <p key={t} style={{ margin: 0, lineHeight: 1.6 }}>{t}</p>)}
          <DialogActions>
            <button type="button" className="quiet" onClick={() => setAsk(null)}>ยกเลิก</button>
            <button type="button" className="btn pri" aria-disabled={ask.busy} onClick={yes}>{!ask.busy ? ask.ok : ask.act.kind === 'a' ? 'กำลังรับ…' : 'กำลังบันทึก…'}</button>
          </DialogActions>
        </Modal>
      )}
    </UpdSection>
  );
}

/** The first line of an open list: a tick for all of it (every page), then how many companies are ticked and what to do with them. `name`:
 *  the group's. It stays under the top of the page while some are ticked, and is as high before the first tick as after. */
export function PickBar({ name, total, cos, rids, all, onAll, onTake, onTurn, onClear }: {
  name: string; total: number; cos: number; rids: number; all: boolean; onAll: () => void; onTake: (btn: HTMLElement) => void; onTurn: (btn: HTMLElement) => void; onClear: () => void;
}) {
  const every = `เลือกทั้งหมด ${fmtN(total)} บริษัท`;
  return (
    <div className={'tq-lh' + (cos ? ' on' : '')}>
      <TickBox checkbox on={all} mixed={cos > 0 && !all} label={`${every} ${name}`} onClick={onAll} />
      <span aria-live="polite">{cos ? `เลือก ${fmtN(cos)} บริษัท (${fmtN(rids)} ใบ)` : every}</span>
      <span className="tq-ga">
        {cos ? (
          <>
            <button type="button" className="btn pri sm" aria-label={`รับที่เลือก ${name}`} onClick={(ev) => onTake(ev.currentTarget)}>รับที่เลือก</button>
            <button type="button" className="btn sm" aria-label={`ไม่รับที่เลือก ${name}`} onClick={(ev) => onTurn(ev.currentTarget)}>ไม่รับที่เลือก</button>
            <button type="button" className="quiet tgo-act" aria-label={`ล้างที่เลือก ${name}`} onClick={onClear}>ล้างที่เลือก</button>
          </>
        ) : (
          <span className="t-meta">ติ๊กบริษัทที่ต้องการ แล้วรับหรือไม่รับพร้อมกันได้</span>
        )}
      </span>
    </div>
  );
}

/** A company of an open list: one line, and its certificates under it once opened. `to`: the company chosen for a name several have. */
export function CoLine({ co, canEdit, tick, open, to, onTick, onOpen, onTo, onDecide }: {
  co: QCo; canEdit: boolean; tick: boolean | 'mixed'; open: boolean; to: number | undefined;
  onTick: () => void; onOpen: () => void; onTo: (id: number) => void; onDecide: (kind: 'a' | 'r', r: QRow, btn: HTMLElement) => void;
}) {
  const n = `${fmtN(co.rows.length)} ใบ`;
  return (
    <div className={'tq-r' + (tick ? ' on' : '')} data-q={'c:' + co.key} role="group" tabIndex={-1} aria-label={co.org}>
      {canEdit && <TickBox checkbox on={tick === true} mixed={tick === 'mixed'} label={`เลือก ${co.org}`} onClick={onTick} />}
      <span className="co-name dense">{co.org}</span>
      <span className="tq-m"><span className="tq-mn">{n} | </span>{midText(co, to)}</span>
      <span className="tq-c">{n}</span>
      <button type="button" className={'tq-x hv' + (open ? ' up' : '')} aria-expanded={open} aria-label={`ใบของ ${co.org}`} onClick={onOpen}><Icon name="down" size={18} /></button>
      {open && (
        <div className="tq-cs">
          {co.same.length > 0 && <SameName co={co} to={to} onTo={canEdit ? onTo : null} />}
          {co.rows.map((r) => <CertLine key={r.rid} co={co} r={r}>{canEdit && (
            <span className="tq-ga">
              <button type="button" className="lnk tgo-act" aria-label={`รับใบ ${certName(r.rec)}`} onClick={(ev) => onDecide('a', r, ev.currentTarget)}>รับ</button>
              <button type="button" className="quiet tgo-act" aria-label={`ไม่รับใบ ${certName(r.rec)}`} onClick={(ev) => onDecide('r', r, ev.currentTarget)}>ไม่รับ</button>
            </span>
          )}</CertLine>)}
        </div>
      )}
    </div>
  );
}

/** One certificate: its number, what the line above does not say of it (a name written its own way, its province among several), what
 *  it is for and its dates, and its buttons. */
function CertLine({ co, r, children }: { co: QCo; r: QRow; children: ReactNode }) {
  const { org, act, ap, ex, prov, changwat } = r.rec, name = certName(r.rec);
  const says = [
    org !== co.org && org, co.provs.length > 1 && (provName(changwat || prov) || 'ไม่ระบุจังหวัด'), act || 'ไม่ระบุกิจกรรม',
    nbDate('อนุมัติ', ap), nbDate(ex && ex < todayISO() ? 'หมดอายุแล้ว' : 'ถึง', ex),
  ];
  return (
    <div className="tq-c1" data-q={'r:' + r.rid} role="group" tabIndex={-1} aria-label={name}>
      <span className="t-sec">{name}</span>
      <span className="tq-m">{says.filter(Boolean).join(' | ')}</span>
      {children}
    </div>
  );
}

/** A name several companies of the registry have: the address on the certificate, and which of them it goes to. */
function SameName({ co, to, onTo }: { co: QCo; to: number | undefined; onTo: ((id: number) => void) | null }) {
  const { engine: e } = useApp();
  const addr = co.rows.find((r) => r.rec.addr)?.rec.addr;
  const options = co.same.flatMap((id) => {
    const c = e.B.byId.get(id);
    if (!c) return [];
    const sub = [c.name !== co.org && c.name, c.jur && `เลขนิติบุคคล ${c.jur}`, !!c.cfoN && `มีใบรับรอง CFO ${fmtN(c.cfoN)} ใบ`, c.addr];
    return [{ v: String(id), label: [gccCode(id), e.base.dicts.prov[c.prov]].filter(Boolean).join(' | '), sub: sub.filter(Boolean).join(' | ') }];
  });
  return (
    <div className="tq-to">
      {addr && <span className="tq-m">{`ที่อยู่ในใบ ${addr}`}</span>}
      {onTo && (
        <span className="tq-tos">
          <span className="t-sec">เข้าบริษัท</span>
          <Select label={`เลือกบริษัทให้ใบของ ${co.org}`} value={to != null ? String(to) : undefined} placeholder="เลือกบริษัท" options={options} onChange={(v) => onTo(Number(v))} variant="tool" width={420} />
        </span>
      )}
    </div>
  );
}
