import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useApp, useEngineVersion } from '../state';
import { norm } from '../lib/core';
import { dmTh, fmtN, isoTh, todayISO } from '../lib/format';
import {
  DEAL_STAGE, QUOTE_STAGE, closeReady, dealMoney, dealResult, fmtMoney, jointOf, jointSplit, parseAmount, payState, dealSteps, stepOf,
  type Deal, type DealDoc, type JointGroup, type SalesState,
} from '../lib/sales';
import { JOINT_PAID, nextStepView, shortName, statusView } from '../lib/salesUi';
import { jointCloseCount } from '../lib/workUi';
import {
  OWN_TH, bandPart, closeSummary, closedJoint, closedWord, jointHead, jointLine, jointNo, jointShort, memberLine, memberShares, outWord, ownJob, parseShare, payerShort, pickLine, pickParts, resultsWord, sentDay, shareOf, sharesCheck,
  sharesWord,
  type JRow, type JointPick, type RowFate,
} from '../lib/joint';
import { qtView } from '../lib/quotes';
import type { DocFacts } from '../lib/docExtract';
import type { CashLens } from '../lib/cashUi';
import { DOC_ACCEPT, DOC_MAX_BYTES, docMime } from '../lib/teamFiles';
import { Modal, DialogActions } from './Dialog';
// ค่าใช้จ่ายของงาน: the band's ⋯ menu records one on the joint quotation; cancelling it names the header's
import { cancelExpWords, openExp } from './ExpCard';
import { CoAvatar } from './CoAvatar';
import { DateField, Notice } from './ui';
import { SelField } from './Select';
import { Icon } from './icons';
import { Chevron } from './StageTrack';
import { QtCard } from './QtCard';
import { StatusHead, StatusMark } from './StatusPick';
import { StWord } from './StIcon';
import { QT_WORD, checkedLine, waitShort, type QtStatus } from '../lib/notify';
import { useSalesActs } from './SalesToast';
import { AgainSwitch, useAgain } from './AgainSwitch';
import { KeptDate } from './KeptDate';
import { AGAIN_HINT_JOINT, CYCLE_LABEL, keptLine, nextYear, recontactOf } from '../lib/recontact';
import { LensCells, LensMoney } from '../tabs/SalesCash';
import type { AttachEntry } from '../lib/attachPlan';
import { DealSvcRow } from './DealSvc';
import { Bits, SubBits } from './Bits';
import { OwnerLink, OwnerNames, ownersBits } from './OwnerPick';
import { Th } from './Th';
import { Scroller } from './Scroller';
import { ownersLine, ownersOf, ownersShort } from '../lib/owners';
import { SvcWords, svcBit } from './SvcChips';
import { svcText } from '../lib/jobs';
import { jobServices } from '../lib/sales';
import { ST_WORD } from '../lib/custStatus';

/**
 * The joint quotation (ใบเสนอราคาร่วม, package quotes item 7) on screen: making one ("สร้างใบเสนอราคาร่วม",
 * or "รวมเป็นใบเสนอราคาร่วม" from a deal's quotation), changing its companies, closing it, its band and
 * member rows in the table, its card on a phone, its rows in ปิดงาน, its panel, and the line a member's own
 * panel opens with. The rules are lib/sales.ts (money once, on the header) and lib/joint.ts.
 */

const m0 = (n: number | null | undefined) => (n == null ? '—' : fmtMoney(n) || '0');

// ------------------------------------------------------------------ dialogs (mounted once, in App)

/** The dialog ui.jqDlg asks for. */
export function JointDialogs() {
  const { ui, set } = useApp();
  useEngineVersion();
  const q = ui.jqDlg;
  if (!q) return null;
  const close = () => set({ jqDlg: null });
  if (q.k === 'close') return <JointClose hid={q.hid} onClose={close} />;
  return <JointEdit key={q.k === 'new' ? 'n' + (q.from || '') : 'm' + q.hid} from={q.k === 'new' ? q.from : undefined} section={q.k === 'new' ? q.section : undefined} hid={q.k === 'members' ? q.hid : undefined} onClose={close} />;
}

/** One company in the dialog's list: what joining does to it (`sub`), and the part typed (`typed`);
 *  `lock`: a member whose row this account may not edit (it stays: no "เอาออก"). */
interface Row { key: string; pick: Omit<JointPick, 'share' | 'pct'>; name: string; sub: string; typed: string; lock?: boolean }
/** A search result: a row of the year, a registry company not in the table, or a name typed. */
interface Hit { key: string; name: string; sub: string; act: string; pick?: Omit<JointPick, 'share' | 'pct'>; off?: boolean }

/** "321,000" / "25%" / '' from a stored part. */
const typedOf = (m: { share: number | null; pct: number | null }) => (m.share != null ? fmtMoney(m.share) : m.pct != null ? m.pct + '%' : '');

/**
 * "สร้างใบเสนอราคาร่วม" (screen 10): the quotation's header on the left (its file, read for the number, date
 * and total; the job's name; the payer, from the registry or typed; services, owner, หมวด) and its companies
 * on the right (a search over this year's rows and the registry, each result saying what joining does:
 * "ใช้แถวเดิม" / "เพิ่มแถวใหม่"; a part each in baht or %, or an equal split; the sum against the total).
 * `from`: "รวมเป็นใบเสนอราคาร่วม" (that deal's quotation becomes the header's, the deal its first company);
 * `hid`: "แก้ไขรายชื่อ" of a joint quotation (its companies only).
 */
function JointEdit({ from, section, hid, onClose }: { from?: string; section?: string; hid?: string; onClose: () => void }) {
  const { engine: e, ui, set } = useApp();
  const acts = useSalesActs();
  const S = e.sales, C = S.cfg;
  const g = hid ? jointOf(S, { id: hid }) : null;
  const src = from ? S.deals[from] : undefined;
  const srcQt = src ? qtView(S, src).head?.doc : undefined;
  const year = g?.head.year || src?.year || ui.slYear;
  const money = e.can('view.money');
  const [file, setFile] = useState<File | null>(null);
  const [facts, setFacts] = useState<DocFacts | null>(null);
  const [reading, setReading] = useState('');
  const [docNo, setDocNo] = useState(srcQt?.docNo || '');
  const [docDate, setDocDate] = useState(srcQt?.docDate || '');
  const [title, setTitle] = useState('');
  const [payer, setPayer] = useState<{ name: string; gid: number | null }>({ name: '', gid: null });
  const [payerQ, setPayerQ] = useState(false);
  const [total, setTotal] = useState(srcQt?.amount != null ? fmtMoney(srcQt.amount) : '');
  const [service, setService] = useState(src?.service[0] || '');
  const [resp, setResp] = useState(src?.resp || e.me());
  const [sec, setSec] = useState(src?.section ?? section ?? (C.sections.includes('อื่นๆ') ? 'อื่นๆ' : C.sections[0] || ''));
  const [rows, setRows] = useState<Row[]>(() => {
    if (g) return g.members.map((x) => ({ key: x.deal.id, pick: { deal: x.deal.id }, name: x.deal.client, sub: rowSub(S, x.deal, 'reuse'), typed: typedOf(x.m), lock: !e.canDeal('edit.deal', x.deal) }));
    if (src) return [{ key: src.id, pick: { deal: src.id }, name: src.client, sub: `ใช้แถวเดิม | ใบเสนอราคา${srcQt?.docNo ? ' ' + srcQt.docNo : ''} ย้ายมาเป็นของใบเสนอราคาร่วม`, typed: '' }];
    return [];
  });
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const abort = useRef<AbortController | null>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const qIn = useRef<HTMLInputElement>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const totalN = g ? dealMoney(S, g.head).forecast : parseAmount(total) ?? null;
  const shares = rows.map((r) => parseShare(r.typed));
  const picks = shares.map((x) => x || { share: null, pct: null });
  // the parts as the panel will show them (a company of this joint quotation that withdrew gets none)
  const out = rows.map((r) => !!g && !!r.pick.deal && g.members.some((x) => x.deal.id === r.pick.deal) && dealResult(S, S.deals[r.pick.deal]) === 'NO');
  const parts = pickParts(picks, totalN, out);
  const sum = sharesCheck(out.every(Boolean) ? picks : picks.filter((_, i) => !out[i]), totalN);
  const autoTitle = [service, payer.name].filter(Boolean).join(' ');

  /** Read the quotation's file: its number, date and total fill what is empty; the customer on it is the payer. */
  const pick = async (f: File) => {
    abort.current?.abort();
    setErr('');
    const bad = f.size > DOC_MAX_BYTES ? 'ไฟล์ใหญ่เกิน 10 MB' : !docMime(f) ? 'รองรับเฉพาะ PDF หรือรูปภาพ (PNG, JPG, WEBP, HEIC)' : '';
    if (bad) return setErr(`${bad} — เลือกไฟล์อื่น (${f.name})`);
    setFile(f);
    setFacts(null);
    const ctl = new AbortController();
    abort.current = ctl;
    setReading('กำลังอ่านไฟล์');
    try {
      const [{ readDocText }, { analyzeDocText, factsScore }] = await Promise.all([import('../lib/docText'), import('../lib/docExtract')]);
      const t = await readDocText(f, { signal: ctl.signal, onProgress: (msg) => setReading(msg), judge: (x) => factsScore(analyzeDocText(x)) });
      if (ctl.signal.aborted) return;
      const fx = analyzeDocText(t.text);
      setFacts(fx);
      if (fx.docNo) setDocNo(fx.docNo);
      if (fx.docDate) setDocDate(fx.docDate);
      const v = fx.total ?? fx.candidates[0]?.value ?? null;
      if (v != null) setTotal(fmtMoney(v));
      if (fx.party && !payer.name) {
        const c = e.B.companies.find((x) => norm(x.name) === norm(fx.party));
        setPayer({ name: c?.name || fx.party, gid: c?.id ?? null });
      }
    } catch {
      // nothing read: the fields are typed by hand
    } finally {
      if (!ctl.signal.aborted) setReading('');
    }
  };

  // the companies to add: this year's rows (not headers, not in another joint quotation), registry companies
  // not in the table, and the name typed
  const hits = useMemo<Hit[]>(() => {
    const k = norm(q);
    if (k.length < 2) return [];
    const inList = new Set(rows.map((r) => r.pick.deal).filter(Boolean));
    const gidsIn = new Set(rows.map((r) => r.pick.gid).filter((x) => x != null));
    const out: Hit[] = [];
    const yearDeals = Object.values(S.deals).filter((d) => d.year === year && d.id !== hid && !inList.has(d.id) && norm(d.client).includes(k));
    yearDeals.slice(0, 6).forEach((d) => {
      const fate = e.jointFate(d, hid || '');
      if (fate === 'taken' && S.jqt?.[d.id]) return; // a joint quotation's header is not a company to add
      out.push({
        key: 'd' + d.id, name: d.client, sub: rowSub(S, d, fate),
        act: fate === 'reuse' ? 'ใช้แถวเดิม' : fate === 'new' ? 'เพิ่มแถวใหม่' : '', off: fate === 'taken' || fate === 'locked',
        pick: fate === 'reuse' ? { deal: d.id } : { deal: d.id, like: d.id },
      });
    });
    const tracked = new Set(Object.values(S.deals).filter((d) => d.year === year && d.gid != null).map((d) => e.canonical(d.gid!)));
    e.B.companies
      .filter((c) => !tracked.has(c.id) && !gidsIn.has(c.id) && norm(c.name).includes(k))
      .slice(0, Math.max(0, 7 - out.length))
      .forEach((c) => out.push({ key: 'c' + c.id, name: c.name, sub: 'ในทะเบียน | ยังไม่อยู่ในตาราง', act: 'เพิ่มแถวใหม่', pick: { gid: c.id } }));
    const typed = q.trim();
    if (typed && !out.some((h) => norm(h.name) === k)) out.push({ key: 't' + typed, name: typed, sub: 'ไม่มีในทะเบียน | เพิ่มเป็นลูกค้าใหม่', act: 'เพิ่มแถวใหม่', pick: { name: typed } });
    return out;
  }, [q, rows, S, e, year, hid]);
  const add = (h: Hit) => {
    if (h.off || !h.pick) return;
    setRows([...rows, { key: h.key, pick: h.pick, name: h.name, sub: h.sub.startsWith('ในทะเบียน') || h.sub.startsWith('ไม่มีในทะเบียน') ? 'เพิ่มแถวใหม่ | ' + h.sub : (h.act === 'ใช้แถวเดิม' ? 'ใช้แถวเดิม | ' : 'เพิ่มแถวใหม่ | ') + h.sub, typed: '' }]);
    setQ('');
    qIn.current?.focus();
  };
  // the payer: registry companies by name (the name typed stays a free-text payer)
  const payerHits = useMemo(() => {
    const k = norm(payer.name);
    if (!payerQ || k.length < 2) return [];
    return e.B.companies.filter((c) => norm(c.name).includes(k)).slice(0, 6);
  }, [payer.name, payerQ, e]);

  const save = async () => {
    setErr('');
    const bad = rows.findIndex((_, i) => !shares[i]);
    if (bad >= 0) return setErr(`ส่วนแบ่งของ ${shortName(rows[bad].name)} อ่านไม่ได้ พิมพ์ยอด เช่น 321,000 หรือ 25%`);
    const members: JointPick[] = rows.map((r, i) => ({ ...r.pick, ...shares[i]! }));
    if (g) {
      e.setJointMembers(g.head.id, members);
      onClose();
      acts.say(`บันทึกรายชื่อบริษัทของใบเสนอราคาร่วมแล้ว | ${rows.length} บริษัท`);
      return;
    }
    if (!payer.name.trim()) return setErr('ใส่ผู้จ่าย (ผู้ที่ใบเสนอราคาส่งถึง)');
    if (!rows.length) return setErr('เพิ่มบริษัทในใบเสนอราคานี้อย่างน้อย 1 บริษัท');
    const tn = parseAmount(total);
    if (tn === undefined) return setErr('อ่านยอดรวมไม่ได้ พิมพ์ตัวเลขเดียว เช่น 1,284,000');
    const basis: DealDoc['basis'] = facts && tn != null ? (tn === facts.total ? 'total' : tn === facts.subtotal ? 'subtotal' : tn === facts.netPay ? 'netPay' : 'manual') : 'manual';
    setBusy('กำลังสร้าง');
    try {
      const r = await e.createJoint({
        title: title.trim() || autoTitle, payer: payer.name, payerGid: payer.gid, year, section: sec, resp, service: service ? [service] : [],
        total: tn, docNo: docNo.trim(), docDate, file: file || undefined, basis, detected: basis === 'manual' ? tn : tn, from, members,
      });
      onClose();
      set({ deal: r.hid });
      acts.say(r.attachErr ? `สร้างใบเสนอราคาร่วมแล้ว แต่แนบไฟล์ไม่สำเร็จ: ${r.attachErr} | แนบใหม่ได้ที่การ์ดใบเสนอราคา` : `สร้างใบเสนอราคาร่วมแล้ว | ${rows.length} บริษัท${tn != null ? ' | นับยอด ' + fmtMoney(tn) + ' บาทครั้งเดียว' : ''}`, { ms: r.attachErr ? 0 : 6000 });
    } catch (x) {
      setBusy('');
      setErr('สร้างไม่สำเร็จ: ' + ((x as Error)?.message || x));
    }
  };

  const team = [...new Set([...e.staff, resp, e.me()].filter(Boolean))];
  /** who a new row of a registry company, or of a name typed, is followed up by (engine.addDeal) */
  const newResp = (p: Row['pick']) => (p.gid != null && e.crm.owners[e.company(p.gid)?.id ?? p.gid]) || e.me();
  const head = !g && (
    <div className="jc-sec">
      <div className="jc-h"><b>หัวใบเสนอราคา</b></div>
      {src ? (
        <div className="jc-lab">
          <span>ไฟล์ใบเสนอราคา</span>
          <span className="jc-file"><span className="t-sec">{srcQt ? `${srcQt.docNo || srcQt.name} ของ ${shortName(src.client)} | ย้ายมาพร้อมทุกฉบับ` : 'ไม่มีใบเสนอราคา'}</span></span>
        </div>
      ) : (
        <div className="jc-lab">
          <span>ไฟล์ใบเสนอราคา | ระบบอ่านเลขที่ วันที่ และยอดให้</span>
          <span className="jc-file">
            <button type="button" className="btn sm" onClick={() => fileIn.current?.click()}>{file ? 'เลือกไฟล์อื่น' : 'เลือกไฟล์'}</button>
            <span className="t-sec" title={file?.name}>{reading || file?.name || 'ยังไม่ได้เลือก | แนบทีหลังได้ที่การ์ดใบเสนอราคา'}</span>
            <input ref={fileIn} type="file" accept={DOC_ACCEPT} hidden onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void pick(f); }} />
          </span>
        </div>
      )}
      <div className="jc-g2">
        <label className="jc-lab">เลขที่ใบเสนอราคา<input className="fld" value={docNo} maxLength={60} disabled={!!src} onChange={(ev) => setDocNo(ev.target.value)} placeholder="เช่น QT-2569-052" /></label>
        <span className="jc-lab">ลงวันที่<DateField value={docDate} onChange={setDocDate} label="ลงวันที่" placeholder="ไม่ระบุ" /></span>
      </div>
      <label className="jc-lab">ชื่องาน<input className="fld" value={title} maxLength={200} placeholder={autoTitle || 'เช่น CFP มหาวิทยาลัย…'} onChange={(ev) => setTitle(ev.target.value)} /></label>
      <div className="jc-lab jc-payer">
        <span id="jc-payer-l">ผู้จ่าย / ส่งใบเสนอราคาถึง</span>
        <input
          className="fld"
          aria-labelledby="jc-payer-l"
          value={payer.name}
          placeholder="พิมพ์ชื่อเพื่อค้นในทะเบียน หรือพิมพ์เอง"
          onChange={(ev) => (setPayer({ name: ev.target.value, gid: null }), setPayerQ(true))}
          onBlur={() => setTimeout(() => setPayerQ(false), 150)}
        />
        {payer.gid != null && <small className="t-meta">ในทะเบียน | {e.company(payer.gid)?.code || ''}</small>}
        {payerHits.length > 0 && (
          <div className="menu jc-res" role="listbox" aria-label="บริษัทในทะเบียน">
            {payerHits.map((c) => (
              <button key={c.id} type="button" role="option" aria-selected={false} className="menu-i" onMouseDown={(ev) => ev.preventDefault()} onClick={() => (setPayer({ name: c.name, gid: c.id }), setPayerQ(false))}>
                <span>{c.name}<small>{c.code}</small></span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="jc-g2">
        <label className="jc-lab">ยอดรวม (บาท) | รวม VAT<input className="fld jc-tot" value={total} inputMode="decimal" disabled={!!src} onChange={(ev) => setTotal(ev.target.value)} placeholder="เช่น 1,284,000" aria-invalid={parseAmount(total) === undefined} /></label>
        <SelField className="jc-lab" text="Services" value={service} onChange={setService} options={[{ v: '', label: 'ไม่ระบุ' }, ...C.services.map((x) => ({ v: x, label: x }))]} />
      </div>
      <div className="jc-g2">
        <SelField className="jc-lab" text="ผู้รับผิดชอบ" value={resp} onChange={setResp} options={team.map((x) => ({ v: x, label: x }))} />
        <SelField className="jc-lab" text="หมวด" value={sec} onChange={setSec} options={[...new Set([...C.sections, sec])].map((x) => ({ v: x, label: x || 'ไม่ระบุหมวด' }))} />
      </div>
    </div>
  );
  const list = (
    <div className="jc-sec">
      <div className="jc-h">
        <b>บริษัทในใบเสนอราคานี้ | {fmtN(rows.length)} บริษัท</b>
        {rows.length > 1 && <button type="button" className="lnk" onClick={() => setRows(rows.map((r) => ({ ...r, typed: '' })))}>แบ่งเท่ากัน</button>}
      </div>
      <div className="jc-add">
        <label className="jc-q">
          <Icon name="search" size={16} />
          <input ref={qIn} value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="ค้นหาบริษัทเพื่อเพิ่ม (ปีนี้ หรือในทะเบียน)" aria-label="ค้นหาบริษัทเพื่อเพิ่ม" onKeyDown={(ev) => ev.key === 'Enter' && hits[0] && (ev.preventDefault(), add(hits.find((h) => !h.off) || hits[0]))} />
        </label>
        {hits.length > 0 && (
          <div className="menu jc-res" role="listbox" aria-label="ผลการค้นหา">
            {hits.map((h) => (
              <button key={h.key} type="button" role="option" aria-selected={false} aria-disabled={h.off} className={'menu-i' + (h.off ? ' off' : '')} onClick={() => add(h)}>
                <span>{h.name}<small>{h.sub}</small></span>
                {h.act && <em>{h.act}</em>}
              </button>
            ))}
          </div>
        )}
      </div>
      {rows.length > 0 ? (
        <div className={'jc-list' + (money ? '' : ' nomoney')} role="table" aria-label="บริษัทในใบเสนอราคานี้">
          <div className="jc-r ph" role="row"><span role="columnheader">บริษัท | แถวใน Sales Tracker</span>{money && <><span role="columnheader" className="r">ส่วนแบ่ง (บาท)</span><span role="columnheader" className="r">%</span></>}<span /></div>
          {rows.map((r, i) => (
            <div key={r.key} className="jc-r" role="row">
              <span className="jc-nm" role="cell"><b className="co-name dense" title={r.name}>{shortName(r.name)}</b><small title={r.sub}>{pickLine(S, r.pick, g ? g.head.section : sec, newResp(r.pick))}</small></span>
              {money && (
                <>
                  <input className="fld" role="cell" value={r.typed} inputMode="decimal" placeholder={out[i] ? 'ถอนตัว' : parts.amt ? fmtMoney(parts.amt[i]) || '0' : 'เท่ากัน'} aria-label={'ส่วนแบ่ง ' + r.name} aria-invalid={!shares[i]} onChange={(ev) => setRows(rows.map((x, j) => (j === i ? { ...x, typed: ev.target.value } : x)))} />
                  <span className="jc-pct" role="cell">{out[i] && !out.every(Boolean) ? '—' : parts.pct[i] + '%'}</span>
                </>
              )}
              <button type="button" className="quiet" role="cell" disabled={r.lock} title={r.lock ? 'แถวของคนอื่น บัญชีของคุณเอาออกไม่ได้' : undefined} onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={'เอาออก ' + r.name}>เอาออก</button>
            </div>
          ))}
        </div>
      ) : (
        <span className="empty-box">ยังไม่มีบริษัท ค้นหาแล้วเลือก บริษัทที่มีแถวปีนี้อยู่แล้วใช้แถวเดิมได้ ถ้าแถวนั้นมีงานของตัวเองแล้ว (ใบเสนอราคา ยอดรับเงิน แผนชำระ หรือปิดงานแล้ว) ระบบเพิ่มแถวใหม่ให้ ยอดเดิมไม่หาย</span>
      )}
      {money && rows.length > 0 && (
        <div className="jc-sum">
          <span>ส่วนแบ่งไม่บังคับ ช่องว่างแบ่งเท่ากัน ใช้แบ่งยอดตามคนและหน่วยงาน</span>
          <span className={sum.warn ? 't-warn' : ''}>{sum.text}</span>
        </div>
      )}
    </div>
  );
  return (
    <Modal title={g ? 'แก้ไขรายชื่อบริษัท' : 'สร้างใบเสนอราคาร่วม'} onClose={onClose} width={g ? 640 : 1040}>
      <span className="sl-dlg-sub">{g ? `${jointLine(S, g, true)} | ยอดนับครั้งเดียวที่ใบเสนอราคาร่วม แต่ละบริษัทยังมีแถวติดตามของตัวเอง` : 'ใบเสนอราคาใบเดียวที่ครอบคลุมหลายบริษัท ยอดนับครั้งเดียว แต่ละบริษัทยังมีแถวติดตามของตัวเอง'}</span>
      <div className={g ? 'jc-one' : 'jc-cols'}>
        {head}
        {list}
      </div>
      {err && <Notice kind="error" role="alert">{err}</Notice>}
      <DialogActions>
        <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
        <button type="button" className="btn pri" disabled={!!busy || !!reading} onClick={() => void save()}>{busy || (g ? 'บันทึกรายชื่อ' : 'สร้างใบเสนอราคาร่วม')}</button>
      </DialogActions>
    </Modal>
  );
}
/** What joining does to a row of the year, in the picker and the dialog's list. */
function rowSub(S: SalesState, d: Deal, fate: RowFate) {
  // (the row's services first: a company's CFO job and its CFP job are told apart)
  const where = [svcText(jobServices(S, d)) || 'ยังไม่ระบุบริการ', d.section || 'ไม่ระบุหมวด', ownersShort(d)].filter(Boolean).join(' | ');
  if (fate === 'taken') return 'อยู่ในใบเสนอราคาร่วมอื่นแล้ว';
  if (fate === 'locked') return `งานของ ${d.resp || 'คนอื่น'} | บัญชีของคุณแก้ไขแถวนี้ไม่ได้ ให้ผู้รับผิดชอบหรือหัวหน้าเพิ่ม`;
  const why = ownJob(S, d);
  return fate === 'new' && why ? `${OWN_TH[why]} | แถวเดิมและยอดเดิมยังอยู่ | ${where}` : `อยู่ในตารางปีนี้แล้ว | ${stepOf(S, d.id, QUOTE_STAGE).n.trim() ? 'ยังไม่มีใบเสนอราคาของตัวเอง' : 'ยังไม่มีใบเสนอราคา'} | ${where}`;
}

/**
 * "ปิดงานใบเสนอราคาร่วม?" (screen 13): it closes the header and every company at once, so it always asks. Every
 * company with its result and part, the total counted once, where the payer's payment stands. One that was won can be
 * reminded of its next round, as a single job can (CloseJob.tsx): once for all of it, at the payer. More companies than a
 * phone has room for scroll in a box of their own (joint.css .jx-list), so that what is asked and the button stay in sight.
 */
export function JointClose({ hid, onClose }: { hid: string; onClose: () => void }) {
  const { engine: e, set } = useApp(), acts = useSalesActs();
  const S = e.sales, today = todayISO();
  const g = jointOf(S, { id: hid }), won = !!g && g.head.jobStatus === 'open' && dealResult(S, g.head) === 'YES';
  const again = useAgain(won, won ? e.cycleTaken(g.head, nextYear(today)) : '', today);
  if (!g) return null;
  const sum = closeSummary(S, g, today), v = qtView(S, g.head).head, money = e.can('view.money');
  // it closes as one: a company this account may not edit stops it (named, with its owner)
  const block = e.jointCloseBlock(hid);
  // what it then counts (mockup m3): 1 job, and its companies won as the ปิดงาน tab will count them (the
  // engine's workTally over the tracker as closing leaves it: the payer's result recorded for those without one)
  const A = closedJoint(S, g, today);
  const count = jointCloseCount({
    worked: e.workTally(g.members.map((x) => A.deals[x.deal.id]), { s: A }).worked,
    fill: sum.fill,
    filled: sum.rows.filter((x) => x.by).length,
    waiting: sum.rows.filter((x) => !/^(YES|NO)$/.test(x.after)).length,
    payer: payerShort(g),
  });
  const go = () => {
    const n = e.closeJoint(hid, again.day), kept = recontactOf(S, S.deals[hid]), rows = [g.head, ...g.members.map((x) => x.deal)];
    // nothing closed though something is open: what stands in the way by now (a company somebody else has taken over, a day
    // that has passed) is said here once the dialog is drawn again
    if (!n && rows.some((d) => S.deals[d.id]?.jobStatus === 'open')) return set({});
    onClose();
    if (!n) return acts.say(`${jointLine(S, g, true)} ถูกปิดไปแล้ว`, { ms: 6000 });
    set((s) => ({
      deal: rows.some((d) => d.id === s.deal) ? null : s.deal,
      slToast: { text: `ย้าย ${jointLine(S, g, true)} และ ${fmtN(sum.open)}\u00a0บริษัทไปแท็บปิดงานแล้ว` + (kept ? ` | ${keptLine(kept)}` : ''), ms: 8000, n: (s.slToast?.n || 0) + 1, acts: [{ label: 'ดูแท็บปิดงาน', act: 'closedTab', primary: true }, { label: 'เลิกทำ', act: 'jqUndo', deal: hid }] },
    }));
  };
  const list = 'บริษัทในใบเสนอราคานี้', cls = 'jx-list' + (money ? '' : ' nomoney'), cos = (
    <>
      <div className="jx-r ph" role="row"><span role="columnheader">บริษัท</span><span role="columnheader">ผล</span>{money && <span role="columnheader" className="r">ส่วนแบ่ง (บาท)</span>}</div>
      {sum.rows.map((x) => (
        <div key={x.deal.id} className="jx-r" role="row">
          <span role="cell"><Bits>{[<span key="n" className="co-name dense" title={x.deal.client}><Th>{shortName(x.deal.client)}</Th></span>, x.closed && <small key="c" className="t-meta">ปิดแล้ว</small>]}</Bits></span>
          {/* a company without a result shows the one closing records for it: the payer's */}
          <span role="cell" className="jx-res"><ResultWord r={x.after} />{x.by && <small className="jx-by">ตามผู้จ่าย</small>}</span>
          {money && <span role="cell" className="r">{x.share != null && x.after !== 'NO' ? fmtMoney(x.share) : <span className="none">—</span>}</span>}
        </div>
      ))}
      {money && <div className="jx-r sum" role="row"><span role="cell" aria-colspan={2}>รวม นับครั้งเดียว</span><span role="cell" className="r">{m0(sum.total)}</span></div>}
    </>
  );
  return (
    <Modal title="ปิดงานใบเสนอราคาร่วม?" onClose={onClose} width={620} focus="dialog">
      {/* a form, so Enter in its date or on its switch confirms (display: contents keeps the dialog's layout) */}
      <form className="cl" onSubmit={(ev) => { ev.preventDefault(); if (!block && !again.err) go(); }}>
        {/* the organisation that hires and pays on top, the quotation under it (lib/joint jointHead) */}
        <p className="jx-p">
          <span className="co-name">{g.head.client}</span>
          <small><SubBits w={[jointHead(S, g).sub, v && `ฉบับที่ ${v.n}`]} /></small>
        </p>
        {sum.rows.length > 3 ? <Scroller cls={cls} still role="table" aria-label={list}>{cos}</Scroller> : <div className={cls} role="table" aria-label={list}>{cos}</div>}
        <p className="jx-n">
          {money && <SubBits w={[sum.pay]} />}
          <SubBits w={[...count.count.split(' | ').map((x) => <b key={x}><Th>{x}</Th></b>), ...count.more]} />
        </p>
        <AgainSwitch a={again} hint={AGAIN_HINT_JOINT} />
        {block && <Notice kind="error" role="alert">{block}</Notice>}
        <DialogActions>
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn pri" disabled={!!block || !!again.err}>{sum.open ? `ปิดงานทั้ง ${fmtN(sum.open)}\u00a0บริษัท` : 'ปิดงานใบเสนอราคาร่วม'}</button>
        </DialogActions>
      </form>
    </Modal>
  );
}
/** A member's result: its mark and word; without one, in words alone. */
const resultWord = (r: string) => (r === 'YES' ? ST_WORD.won : r === 'NO' ? ST_WORD.lost : r === 'WAIT' ? 'รอผล' : 'ยังไม่มีผล');
function ResultWord({ r }: { r: string }) {
  return r === 'YES' || r === 'NO' ? <StWord st={r === 'YES' ? 'won' : 'lost'}>{resultWord(r)}</StWord> : <span className="t-sec">{resultWord(r)}</span>;
}

// ------------------------------------------------------------------ the table (screen 11)

/** A member's figure in the table, grey and never summed: its part of the quotation ("321,000 | ส่วนแบ่ง
 *  25%") under Forecast, its part of what the payer paid under Actual; a company that withdrew: "ถอนตัว".
 *  `bare` (the closed jobs, whose rows stand under their payer's): the amount alone, the words in its tip. */
export function JointShare({ S, d, col, bare }: { S: SalesState; d: Deal; col: 'fc' | 'ac'; bare?: boolean }) {
  const v = shareOf(S, d);
  if (!v) return <span className="sl-mn"><b className="none">—</b></span>;
  if (v.out) return <span className="sl-mn jq-sh" title={bare ? outWord(S, d) : undefined}><b className="none">—</b>{col === 'fc' && !bare && <small>{outWord(S, d)}</small>}</span>;
  const title = `ส่วนแบ่ง ${v.pct}% ใน ${jointNo(S, v.g) || 'ใบเสนอราคาร่วม'} | นับยอดครั้งเดียวที่ใบเสนอราคาร่วม ไม่นับซ้ำในยอดรวม`;
  if (col === 'fc') return <span className="sl-mn jq-sh" title={title}><b className="share">{v.amt != null ? fmtMoney(v.amt) : v.pct + '%'}</b>{!bare && <small>ส่วนแบ่ง {v.pct}%</small>}</span>;
  const ac = dealMoney(S, v.g.head).actual;
  const i = v.g.members.findIndex((x) => x.deal.id === d.id);
  const part = ac ? jointSplit(S, v.g, ac)[i] : 0;
  return part ? <span className="sl-mn jq-sh" title={title}><b className="share">{fmtMoney(part)}</b>{!bare && <small>ส่วนแบ่ง</small>}</span> : <span className="sl-mn"><b className="none">—</b></span>;
}

/** The band's ⋯ menu: words only, Escape or a click elsewhere closes it, arrows move through it. */
function JMenu({ label, items }: { label: string; items: { label: string; sub?: string; act: () => void; sep?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) ref.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
  }, [open]);
  const close = () => {
    setOpen(false);
    btn.current?.focus();
  };
  return (
    <span
      ref={ref}
      className="sl-actw jq-mw"
      onBlur={(ev) => open && !ev.currentTarget.contains(ev.relatedTarget as Node) && setOpen(false)}
      onKeyDown={(ev) => {
        if (!open) return;
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          close();
        } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          const all = [...(ref.current?.querySelectorAll<HTMLElement>('[role=menuitem]') || [])];
          const i = all.indexOf(document.activeElement as HTMLElement);
          all[(i + (ev.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
          ev.preventDefault();
        }
      }}
    >
      <button ref={btn} type="button" className="sl-more hv" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="more" size={18} />
      </button>
      {open && (
        <span role="menu" className="menu sl-menu sl-rowmenu" aria-label={label}>
          {items.map((x) => (
            <Fragment key={x.label}>
              {x.sep && <hr />}
              <button role="menuitem" type="button" className="menu-i" onClick={() => (close(), x.act())}>
                {x.label}
                {x.sub && <small>{x.sub}</small>}
              </button>
            </Fragment>
          ))}
        </span>
      )}
    </span>
  );
}

/** The quotation's check (package notify) for the band and the card, when it has one: how it stands, and who checked it and
 *  when; while it waits, who the team script told (as this browser heard it), else since when. */
function useHeadCheck(S: SalesState, g: JointGroup) {
  const { engine: e } = useApp();
  const doc = qtView(S, g.head).head?.doc, v = doc ? e.qtCheckFor(doc) : null;
  return doc && v ? { st: v.status, meta: v.rec ? checkedLine(v.rec) : waitShort(e.qtSentFor(doc), doc, e.qtSentCtx(), !!v.stale) } : null;
}
/** The check in the table's column เอกสาร, which holds one short word: the whole of it is its title. */
const CHECK_SHORT: Record<QtStatus, string> = { ...QT_WORD, back: 'ต้องแก้' };

type BandPart = ReturnType<typeof bandPart>;
const PART_T = 'ตัวกรองผู้รับผิดชอบ / SOURCE / แหล่งที่มา นับเฉพาะส่วนแบ่งของบริษัทที่แสดง';
const ONCE_T = 'ยอดของใบเสนอราคาร่วมนับครั้งเดียวที่นี่ ส่วนแบ่งของแต่ละบริษัทไม่นับซ้ำ';
const NONE_T = 'ใบเสนอราคาร่วมนี้ไม่อยู่ในรายการตามตัวกรอง (แสดงเพราะมีบริษัทในใบนี้) ยอดจึงไม่นับในยอดของหมวดและ KPI';
/**
 * A band's figure as the view counts it beside the section's sum (lib/joint bandPart): the whole, once (with
 * `note`, e.g. "นับครั้งเดียว"); the part of the companies shown, "จาก" the whole; or, when the view counts none
 * of it, the whole muted with "ไม่นับในมุมมองนี้".
 */
function BandFig({ v, bp, note, title, children }: { v: number | null; bp: BandPart; note?: ReactNode; title?: string; children?: ReactNode }) {
  if (v == null) return <span className="sl-mn"><b className="none">—</b>{bp.whole && note}</span>;
  if (bp.none) return <span className="sl-mn" title={NONE_T}><b className="none">{m0(v)}</b><small>ไม่นับในมุมมองนี้</small></span>;
  if (!bp.whole) return <span className="sl-mn" title={PART_T}><b>{m0(bp.part(v))}</b><small>จาก {m0(v)}</small></span>;
  return <span className="sl-mn" title={title}><b>{m0(v)}</b>{note}{children}</span>;
}

/**
 * A joint quotation in the table: the band (the payer on top as a company's name is, "ใบเสนอราคาร่วม QT-… | CFP
 * มจพ | 4 บริษัท | หมิว" under it: lib/joint jointHead; the day it was sent, the Forecast counted once, the
 * Actual, the check, ⋯), then its members' rows (`children`, drawn by the table with their left edge), then a
 * small gap. Its caret folds the members away. `onRevise`:
 * "แนบใบเสนอราคาฉบับแก้ไข" opens the attach dialog for that version (the table hosts it).
 */
export function JointBand({ b, folded, onFold, ro, cash, attr, onOpen, onRevise, children }: { b: Extract<JRow, { k: 'band' }>; folded: boolean; onFold: () => void; ro: boolean; cash: CashLens | null; attr?: boolean; onOpen: (id: string, plan?: '' | 'edit') => void; onRevise?: (docId: string) => void; children: ReactNode }) {
  const { engine: e, set } = useApp();
  const acts = useSalesActs();
  const S = e.sales, g = b.g, h = g.head, today = todayISO();
  const money = e.can('view.money');
  const m = dealMoney(S, h), P = dealResult(S, h) === 'YES' ? payState(S, h, today).plan : null;
  // what of its money the view counts, as the section's sum does: the whole, the parts of the companies shown
  // (a ผู้รับผิดชอบ / SOURCE / REFERRAL filter), or none (its header filtered out)
  const bp = bandPart(S, b, !!attr), pt = bp.part;
  const sent = sentDay(S, g), jh = jointHead(S, g), title = jointLine(S, g, true), part = closedWord(g);
  // its status is its payer's (its companies follow it); nothing left but closing it, all of it together: offered where a
  // row's next step stands
  const sv = statusView(S, h, today), ck = useHeadCheck(S, g), closes = sv.ready && !ro;
  const qv = qtView(S, h).head;
  const canEdit = !ro && e.canJoint();
  const items = [
    { label: 'เปิดรายละเอียด', act: () => onOpen(h.id) },
    ...(canEdit ? [{ label: 'แก้ไขรายชื่อบริษัท', sub: `${g.members.length} บริษัท`, act: () => set({ jqDlg: { k: 'members', hid: h.id } }) }] : []),
    ...(!ro && qv && onRevise ? [{ label: 'แนบใบเสนอราคาฉบับแก้ไข', sub: `${qv.doc.docNo || 'ใบเสนอราคา'} | ตอนนี้ฉบับที่ ${qv.n}`, act: () => onRevise(qv.doc.id) }] : []),
    ...(!ro && money ? [{ label: 'แผนการชำระเงิน', sub: P ? 'แก้ไขแผนของผู้จ่าย' : 'ตั้งแผนของผู้จ่าย', act: () => onOpen(h.id, 'edit') }] : []),
    ...(e.canExp(h) ? [{ label: 'บันทึกค่าใช้จ่าย', sub: 'ค่าใช้จ่ายของใบเสนอราคาร่วม', act: () => openExp(h.id) }] : []),
    ...(!ro && h.jobStatus === 'open' ? [{ label: 'ปิดงาน', sub: `ปิดทั้งใบเสนอราคาและ ${g.members.length} บริษัท (ถามยืนยัน)`, act: () => acts.close(h.id), sep: true }] : []),
  ];
  return (
    <>
      <tr className={'jq-band' + (folded ? ' folded' : '')} data-jqt={h.id}>
        <td className="k-chev">
          <button type="button" className="sl-caret hv2" aria-expanded={!folded} aria-label={`${folded ? 'แสดง' : 'ย่อ'}บริษัทใน ${title}`} onClick={onFold}><Chevron /></button>
        </td>
        <th scope="rowgroup" colSpan={closes ? 3 : 4} className="k-name">
          <span className="jq-in">
            {/* the payer, then the quotation's services (its companies are sold under them: lib/sales jobServices) */}
            <span className="jq-l1">
              <button type="button" className="jq-nm hv-tx co-name dense" onClick={() => onOpen(h.id)} title={`${h.client} เปิดรายละเอียด`}>{shortName(h.client)}</button>
              <SvcWords svc={jobServices(S, h)} />
            </span>
            <span className="jq-sub" title={jh.sub}><SubBits w={[jh.sub, part]} /></span>
          </span>
        </th>
        {closes && <td className="k-stage"><button type="button" className="lnk sl-closeb" aria-label={'ปิดงาน ' + title} title={`ปิดทั้งใบเสนอราคาและ ${g.members.length} บริษัท (ถามยืนยัน)`} onClick={() => acts.close(h.id)}>ปิดงาน</button></td>}
        <td className="k-last"><span className="jq-kdate">{sent ? isoTh(sent) : '—'}<small>{sent ? 'ส่งใบเสนอราคา' : 'ยังไม่ได้ส่ง'}</small></span></td>
        <td className="k-fc">
          {money && (cash ? <LensMoney L={cash} d={h} col="fc" won={dealResult(S, h) === 'YES'} /> : (
            <BandFig v={m.forecast} bp={bp} note={<small title={ONCE_T}>นับครั้งเดียว</small>}>
              {m.actual != null && <span className="sl-ac2">Actual <b>{fmtMoney(m.actual)}</b></span>}
            </BandFig>
          ))}
        </td>
        <td className="k-ac">
          {money && (cash ? <LensMoney L={cash} d={h} col="ac" won={dealResult(S, h) === 'YES'} /> : bp.none ? (
            <span className="sl-mn" title={NONE_T}><b className="none">—</b></span>
          ) : (
            <span className="sl-mn">
              <b className={P ? (P.got ? '' : 'none') : m.actual == null ? 'none' : ''}>{P ? (P.got ? fmtMoney(pt(P.got)) || '0' : '—') : m.actual == null ? '—' : m0(pt(m.actual))}</b>
              {P && (P.left ? <small className={P.late.length ? 'bad' : ''}>ค้าง {fmtMoney(pt(P.left)) || '0'}</small> : <small className="ok">รับครบ</small>)}
            </span>
          ))}
        </td>
        <td className="k-st"><span className="cst-two"><StatusMark d={h} ro={ro} sv={sv} />{ck && <small className="jq-ck" title={`${QT_WORD[ck.st]} | ${ck.meta}`}>{CHECK_SHORT[ck.st]}</small>}</span></td>
        <td className="k-act"><JMenu label={'เพิ่มเติม ' + title} items={items} /></td>
      </tr>
      {children}
    </>
  );
}

/**
 * A joint quotation on a phone (screen 15): one entry of its section: the quotation, its status's mark at the
 * corner, the Forecast counted once (as the view counts it: `attr`, lib/joint bandPart; in the lens "เงินเข้าตามปี",
 * `cash`, what of it falls in the year), its quotation's check (else how far it is), and its companies (a tap opens
 * that company's row, where its steps are recorded); "รายละเอียด" opens the joint quotation. The members are not
 * repeated as cards of their own.
 */
export function JointCard({ b, cash, attr, onOpen }: { b: Extract<JRow, { k: 'band' }>; cash: CashLens | null; attr?: boolean; onOpen: (id: string) => void }) {
  const { engine: e } = useApp();
  const S = e.sales, g = b.g, h = g.head, today = todayISO(), money = e.can('view.money');
  const m = dealMoney(S, h), sent = sentDay(S, g), jh = jointHead(S, g);
  const shares = memberShares(S, g);
  const bp = bandPart(S, b, !!attr);
  const list = b.shown.length ? b.shown : [];
  const sv = statusView(S, h, today), ck = useHeadCheck(S, g);
  return (
    <article className="jm" aria-label={jointLine(S, g)} data-jqt={h.id}>
      <div className="jm-h">
        <div className="jm-ht">
          <button type="button" className="jm-nm hv-tx co-name dense" onClick={() => onOpen(h.id)} title={h.client}>{shortName(h.client)}</button>
          <span className="jm-s"><SubBits w={[svcBit(jobServices(S, h)), jh.sub, sent ? 'ส่ง ' + dmTh(sent) : 'ยังไม่ได้ส่ง', closedWord(g)]} /></span>
        </div>
        <div className="sl-mc-st"><StatusMark d={h} ro={!e.canDeal('edit.deal', h)} sv={sv} look="card" /></div>
      </div>
      <div className="jm-money">
        {!money ? null : cash ? <LensCells L={cash} d={h} won={dealResult(S, h) === 'YES'} /> : <div className="sl-mc-m"><span>Forecast</span><BandFig v={m.forecast} bp={bp} note={<small>นับครั้งเดียว</small>} /></div>}
        {ck ? <div className="sl-mc-m"><span>ใบเสนอราคา</span><b>{QT_WORD[ck.st]}</b><small>{ck.meta}</small></div> : sv.sub && <div className="sl-mc-m"><span>ความคืบหน้า</span><b>{sv.sub}</b></div>}
      </div>
      <div className="jm-list">
        {list.map((d, k) => {
          const i = g.members.findIndex((x) => x.deal.id === d.id), sh = shares[i];
          const nx = nextStepView(S, d, today);
          return (
            <button key={d.id} type="button" className={'jm-r hv tie' + (k === list.length - 1 ? ' end' : '')} onClick={() => onOpen(d.id)} aria-label={`${d.client} เปิดแถวติดตาม`}>
              <span className="jm-t"><b className="co-name dense" title={d.client}>{shortName(d.client)}</b><small><SubBits w={[ownersShort(d), nx.code ? 'ถัดไป ' + nx.code : nx.hint]} /></small></span>
              {money && sh && <span className="jm-a">{sh.out ? <><span>—</span><small>ถอนตัว</small></> : <><span>{sh.amt != null ? fmtMoney(sh.amt) : sh.pct + '%'}</span><small>ส่วนแบ่ง {sh.pct}%</small></>}</span>}
            </button>
          );
        })}
      </div>
      <div className="jm-f"><span>แตะชื่อบริษัทเพื่อบันทึกขั้นตอนของบริษัทนั้น</span><button type="button" className="lnk" onClick={() => onOpen(h.id)}>รายละเอียด</button></div>
    </article>
  );
}

// ------------------------------------------------------------------ ปิดงาน (screen 14)

/**
 * A joint quotation in the ปิดงาน list, seen as one case (owner, 29 Dec 2569: "ทำให้เป็นเหมือนเส้นข้างหน้าให้รู้หน่อยได้มั้ยครับ
 * ว่านี้คือเคสรวมกัน"): its payer's row, with the cells any closed job has (the Forecast and Actual once, as the list's sum
 * counts them: `attr`, lib/joint bandPart), and under it its closed companies on a line from the payer's name (index.css
 * .tie), their parts grey. What is the same for all of them (หมวด, ผู้รับผิดชอบ, ผล, ปิดเมื่อ) stands once, on the payer's row;
 * where one of them differs, each has its own. "ใบเสนอราคาร่วม 11 บริษัท" folds them away. The day it is kept until, its next
 * round and its reopening are the whole quotation's, on its payer's row (`onReopen`, engine.reopenJoint; none for an account
 * that may not change it): a company has no reopen of its own here (owner text, mockups m1 / m2); its panel's "เปิดใบเสนอราคาร่วม
 * อีกครั้ง" is the same.
 */
export function JointClosedRows({ b, attr, folded, onFold, onReopen }: { b: Extract<JRow, { k: 'band' }>; attr?: boolean; folded: boolean; onFold: () => void; onReopen?: () => void }) {
  const { engine: e, set } = useApp();
  const S = e.sales, g = b.g, h = g.head, money = e.can('view.money');
  const m = dealMoney(S, h), P = payState(S, h, todayISO()).plan, v = qtView(S, h), jh = jointHead(S, g), bp = bandPart(S, b, !!attr);
  const res = dealResult(S, h), won = g.members.filter((x) => dealResult(S, x.deal) === 'YES').length, kept = recontactOf(S, h);
  const sec = (d: Deal) => d.section || 'ไม่ระบุหมวด', who = (d: Deal) => ownersOf(d).join(', ') || '—';
  const day = (d: Deal) => (d.jobStatus !== 'closed' ? 'ยังเปิดอยู่' : d.closedDate ? isoTh(d.closedDate) : '—');
  const own = { sec: b.shown.some((d) => sec(d) !== sec(h)), who: b.shown.some((d) => who(d) !== who(h)), res: b.shown.some((d) => dealResult(S, d) !== res), day: b.shown.some((d) => day(d) !== day(h)) };
  // (nothing to fold where a search found the payer alone)
  const some = b.shown.length > 0, open = some && !folded, count = `ใบเสนอราคาร่วม ${g.members.length} บริษัท`;
  return (
    <>
      <tr className={'jq-cband' + (open ? '' : ' folded')} data-jqt={h.id}>
        <td>
          <span className="sl-cl-nm">
            <button type="button" className="sl-nm-b hv-tx co-name" onClick={() => set({ deal: h.id })} title={h.client}>{shortName(h.client)}</button>
            <span className="jq-sub">
              <SubBits w={[
                some ? <button type="button" className="jq-fold hv-tx" aria-expanded={open} title={open ? 'ย่อบริษัทในเคสนี้' : 'แสดงบริษัทในเคสนี้'} onClick={onFold}>{count}<Chevron /></button> : count,
                jointNo(S, g), jh.label, v.cur && v.versions.length > 1 ? `ฉบับที่ ${v.cur.n}` : '', closedWord(g),
              ]} />
            </span>
          </span>
          {kept && <span className="t-meta sl-kept">{keptLine(kept)}</span>}
        </td>
        <td className="c-opt t-sec">{sec(h)}</td>
        <td className="c-opt" title={ownersLine(h) || undefined}><OwnerNames d={h} none="—" /></td>
        <td><ResultWord r={res} />{!open && own.res && <small className="jq-res">{res === 'YES' ? `${won} จาก ${g.members.length} บริษัท` : resultsWord(S, g)}</small>}</td>
        <td className="r">{money && <BandFig v={m.forecast} bp={bp} title={(m.fcDoc ? 'จากเอกสาร | ' : '') + ONCE_T} />}</td>
        <td className="r c-opt">{money && <BandFig v={m.actual} bp={bp} title={P && !P.left ? `รับครบ ${P.n} งวด` : undefined} note={!!P?.left && <small>ค้าง {fmtMoney(bp.part(P.left))}</small>} />}</td>
        <td className="c-opt t-sec">{day(h)}</td>
        <td className="r">
          {onReopen && h.jobStatus === 'closed' && <button type="button" className="lnk sl-cycle" title={CYCLE_TIP} onClick={() => set({ cycleDlg: h.id })}>{CYCLE_LABEL}</button>}
          {onReopen && (h.jobStatus === 'closed' || b.shown.some((d) => d.jobStatus === 'closed')) && <button type="button" className="lnk sl-reopen" onClick={onReopen} title="เปิดกลับทั้งใบเสนอราคาและทุกบริษัท">เปิดงานอีกครั้ง</button>}
        </td>
      </tr>
      {open && b.shown.map((d, i) => (
        <tr key={d.id} className={'jq-cm' + (i === b.shown.length - 1 ? ' end' : '')}>
          <td className={'tie' + (i === b.shown.length - 1 ? ' end' : '')}><button type="button" className="jq-cn hv-tx" onClick={() => set({ deal: d.id })} title={d.client} aria-label={`${d.client} ในใบเสนอราคาร่วมของ ${h.client}`}>{shortName(d.client)}</button></td>
          <td className="c-opt t-sec"><OwnCell own={own.sec} same={sec(d)}>{sec(d)}</OwnCell></td>
          <td className="c-opt" title={ownersLine(d) || undefined}><OwnCell own={own.who} same={who(d)}><OwnerNames d={d} none="—" /></OwnCell></td>
          <td><OwnCell own={own.res} same={resultWord(dealResult(S, d))}><ResultWord r={dealResult(S, d)} /></OwnCell></td>
          <td className="r">{money && <JointShare S={S} d={d} col="fc" bare />}</td>
          <td className="r c-opt">{money && <JointShare S={S} d={d} col="ac" bare />}</td>
          <td className="c-opt t-sec"><OwnCell own={own.day} same={day(d)}>{day(d)}</OwnCell></td>
          <td />
        </tr>
      ))}
    </>
  );
}
/** What เปิดรอบใหม่ makes of a joint quotation (CycleDialog). */
const CYCLE_TIP = 'เปิดใบเสนอราคาร่วมใบใหม่กับบริษัทในใบนี้ สำหรับปีที่เลือก';
/** What a company says for itself when one of its case differs from the payer's row; `same` as that row, only for who listens. */
const OwnCell = ({ own, same, children }: { own: boolean; same: string; children: ReactNode }) => (own ? <>{children}</> : <span className="sr-only">{same}</span>);

// ------------------------------------------------------------------ the panels (screens 12, 12b)

/** The joint quotation's own name in the panel's second line (lib/joint jointLabel, `shown`), edited in place:
 *  the words turn into a field holding the whole name, saved on leaving it or Enter (empty keeps the old one;
 *  Escape too). Without a name of its own (`shown` ''), a link "ตั้งชื่องาน" after the line's data, never words
 *  among them that read as the job's name (review). */
function TitleBox({ value, shown, onSave }: { value: string; shown: string; onSave: (v: string) => void }) {
  const [ed, setEd] = useState(false);
  if (!ed && !shown) return <button type="button" className="lnk jp-tt-add" onClick={() => setEd(true)} title="ตั้งชื่อของใบเสนอราคาร่วมนี้ ขึ้นใต้ชื่อผู้จ่าย">ตั้งชื่องาน</button>;
  if (!ed) return <button type="button" className="jp-tt hv-tx" onClick={() => setEd(true)} title={`${value} | แก้ไขชื่องาน`}>{shown}</button>;
  return (
    <input
      autoFocus
      defaultValue={value}
      aria-label="ชื่องาน"
      className="fld jp-tti"
      onKeyDown={(ev) => {
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          ev.currentTarget.value = value;
        }
        if (ev.key === 'Enter' || ev.key === 'Escape') ev.currentTarget.blur();
      }}
      onBlur={(ev) => {
        const v = ev.currentTarget.value.trim();
        if (v && v !== value) onSave(v);
        setEd(false);
      }}
    />
  );
}

type Attach = (entry: AttachEntry, file?: File) => void;
/**
 * The joint quotation's panel (the header deal's): its name, number, payer, owner and companies; สถานะ /
 * Forecast / Actual / ค้างรับ; the companies with their parts, next steps and states ("แก้ไขรายชื่อ"); the
 * quotation (QtCard: revisions, check); the payer's decision (CLOSED DEAL of the header: the plan's due
 * dates count from it); the payer's payment plan; the quotation's details; its history; "ยกเลิกใบเสนอราคาร่วม".
 * The deal panel hosts it (its keyboard, Escape, the attach dialog) and passes its own cards in.
 */
export function JointPanel({ d, panelRef, close, attach, plan, info, history }: { d: Deal; panelRef: RefObject<HTMLElement | null>; close: () => void; attach: Attach; plan: ReactNode; info: ReactNode; history: ReactNode }) {
  const { engine: e, set } = useApp();
  const acts = useSalesActs();
  const S = e.sales, today = todayISO();
  const g = jointOf(S, d);
  if (!g) return null;
  const hid = d.id, ro = !e.canDeal('edit.deal', d), canJ = !ro && e.canJoint(), money = e.can('view.money');
  const m = dealMoney(S, d), r = dealResult(S, d), ps = payState(S, d, today), P = ps.plan, won = r === 'YES';
  const no = jointNo(S, g), payer = payerShort(g), title = g.qt.title || jointShort(g), jh = jointHead(S, g);
  const res = resultsWord(S, g);
  const closed = d.jobStatus === 'closed', kept = recontactOf(S, d);
  const shares = memberShares(S, g);
  const sumParts = shares.reduce((a, x) => a + (x.amt || 0), 0);
  const live = g.members.filter((_, i) => !shares[i].out);
  const check = sharesCheck((live.length ? live : g.members).map((x) => x.m), m.forecast);
  const pick = (v: 'YES' | 'NO' | 'WAIT') => {
    const cur = stepOf(S, hid, DEAL_STAGE);
    if (r === v) return;
    const was = closeReady(S, d, today);
    const filled = e.setStep(hid, DEAL_STAGE, { d: cur.d || today, n: v === 'WAIT' ? 'รอผล' : v });
    if (v === 'WAIT') acts.say(`บันทึกผลจาก ${payer} เป็น รอผล แล้ว`);
    // closed already: the companies without a result got the payer's (engine.setStep)
    else if (d.jobStatus === 'closed') acts.say(`บันทึกผลจาก ${payer} แล้ว${filled ? ` | ${fmtN(filled)} บริษัทที่ยังไม่มีผลได้ผล “${v === 'YES' ? 'ได้งาน' : 'ไม่ได้งาน'}” ตามผู้จ่าย` : ''}`);
    else acts.afterResult(d, was);
  };
  return (
    <>
      <div onClick={close} className="dp-back" />
      <aside ref={panelRef} className="panel dp jp" tabIndex={-1} role="dialog" aria-modal="true" aria-label={jointLine(S, g)}>
        <div className="dp-head">
          <div className="dp-top">
            <span className="dp-crumb">Sales Tracker | ปี {d.year} | {d.section || 'ไม่ระบุหมวด'} | ใบเสนอราคาร่วม</span>
            <span className="dp-acts">
              {closed && <button type="button" className="btn xs" disabled={ro} aria-describedby={ro ? 'dp-cycle-why' : undefined} title={CYCLE_TIP} onClick={() => set({ cycleDlg: hid })}>{CYCLE_LABEL}</button>}
              {!ro && (closed ? (
                <button type="button" className="btn xs" onClick={() => acts.say(e.reopenJoint(hid) ? 'เปิดใบเสนอราคาร่วมอีกครั้งแล้ว' : e.teamNote || 'ไม่มีรายการให้เปิดอีกครั้ง', { ms: 6000 })}>เปิดงานอีกครั้ง</button>
              ) : (
                <button type="button" className="btn xs" onClick={() => set({ jqDlg: { k: 'close', hid } })} title="ปิดทั้งใบเสนอราคาและทุกบริษัท (ถามยืนยัน)">ปิดงาน</button>
              ))}
              <button type="button" onClick={close} aria-label="ปิด" className="dlg-x"><Icon name="close" size={18} /></button>
            </span>
          </div>
          {/* the organisation that hires and pays on top, as a company's panel is headed; the quotation under it:
              its number, its own name (edited here), its companies, its owner (lib/joint jointHead) */}
          <h3 className="dp-name ro co-name title">{d.client}</h3>
          {/* the quotation's services: its companies are sold under them */}
          <DealSvcRow d={d} />
          <div className="dp-who">
            <Bits className="dp-meta">
              <Th>{jh.qt}</Th>
              {jh.label && (canJ ? <TitleBox value={title} shown={jh.label} onSave={(v) => e.setJointTitle(hid, v)} /> : jh.label)}
              {`${g.members.length} บริษัท`}
              {ownersBits(e, d)}
            </Bits>
            {/* no name of its own yet: a link to give it one, after the data */}
            {canJ && !jh.label && <TitleBox value={title} shown="" onSave={(v) => e.setJointTitle(hid, v)} />}
            <OwnerLink d={d} />
          </div>
          <div className="dp-strip">
            <div>
              <span>สถานะ</span>
              <StatusHead d={d} ro={ro} keep rest={closed ? <small>ปิดงานแล้ว{d.closedDate ? ' ' + isoTh(d.closedDate) : ''}{kept && <><br />{keptLine(kept)}</>}</small> : <small>{`${g.members.length} บริษัท | ${res || 'ยังไม่มีผลการขาย'}`}</small>} />
            </div>
            {money && (
              <>
                <div>
                  <span>Forecast</span>
                  <b className={m.forecast == null ? 'none' : ''}>{m0(m.forecast)}</b>
                  {m.fcDoc ? <small className="ok" title={m.fcDoc.docNo}>จากเอกสาร {m.fcDoc.docNo}</small> : <small>{m.forecast != null ? 'พิมพ์เอง | แนบใบเสนอราคาได้ด้านล่าง' : 'ยังไม่มีใบเสนอราคา'}</small>}
                </div>
                <div>
                  <span>Actual</span>
                  <b className={m.actual == null ? 'none' : ''}>{m0(m.actual)}</b>
                  <small>จากแผนชำระของ {payer}</small>
                </div>
                <div>
                  <span>ค้างรับ</span>
                  <b className={won && P?.left ? (P.late.length ? 'bad' : 'warn') : 'none'}>{won && P?.left ? fmtMoney(P.left) : '—'}</b>
                  <small>{P ? `แผน ${P.n} งวด | ${fmtMoney(P.total)}` : won ? 'ยังไม่มีแผนชำระ' : 'ยังไม่มีผลจากผู้จ่าย'}</small>
                </div>
              </>
            )}
          </div>
        </div>
        <div className="dp-body">
          <section className="dp-card" aria-labelledby="jp-m">
            <div className="dp-h">
              <h3 id="jp-m">บริษัทในใบเสนอราคานี้</h3>
              <span className="dp-h-r">
                <span>{fmtN(g.members.length)} บริษัท{money && g.members.length > 1 ? ' | ' + sharesWord(g) : ''}</span>
                {canJ && <button type="button" className="btn xs" onClick={() => set({ jqDlg: { k: 'members', hid } })}>แก้ไขรายชื่อ</button>}
              </span>
            </div>
            {g.members.length ? (
              <div className={'jp-list' + (money ? '' : ' nomoney')} role="table" aria-label="บริษัทในใบเสนอราคานี้">
                <div className="jp-r ph" role="row"><span role="columnheader">บริษัท</span>{money && <span role="columnheader" className="r">ส่วนแบ่ง (บาท)</span>}<span role="columnheader">ขั้นตอน</span><span role="columnheader">สถานะ</span></div>
                {g.members.map((x, i) => {
                  const c = x.deal.gid != null ? e.company(x.deal.gid) : undefined;
                  const t = dealSteps(S, x.deal, today), nx = nextStepView(S, x.deal, today), sv = statusView(S, x.deal, today), sh = shares[i];
                  return (
                    <div key={x.deal.id} className="jp-r" role="row">
                      <span className="jp-co" role="cell">
                        <CoAvatar name={c?.name || x.deal.client} web={c?.web} set={c?.set} size={32} />
                        <span className="jp-nm">
                          <button type="button" className="hv-tx co-name dense" onClick={() => set({ deal: x.deal.id })} title={`เปิดแถวติดตามของ ${x.deal.client}`}>{shortName(x.deal.client)}</button>
                          <small>ผู้รับผิดชอบ {ownersShort(x.deal) || 'ยังไม่ระบุ'}</small>
                        </span>
                      </span>
                      {money && <span className="jp-sh" role="cell">{sh.out ? <><span className="t-muted">—</span><small>{outWord(S, x.deal)}</small></> : <><span>{sh.amt != null ? fmtMoney(sh.amt) : '—'}</span><small>{sh.pct}%</small></>}</span>}
                      {/* (paid in full by the payer, a company has nothing left but ปิดงาน: "ครบทุกขั้น" beside
                          "ทำแล้ว 2 จาก 6 ขั้น" would contradict itself when it skipped stages) */}
                      <span className="jp-nx" role="cell"><span>{nx.kind === 'done' ? (x.deal.jobStatus === 'closed' ? 'ปิดงานแล้ว' : 'พร้อมปิดงาน') : nx.code ? 'ถัดไป ' + nx.code : nx.hint}</span><small>ทำแล้ว {t.done} จาก {t.total} ขั้น</small></span>
                      <span role="cell" className="jp-st"><Bits>{[<StWord key="s" st={sv.mark}>{sv.word}</StWord>, x.deal.jobStatus === 'closed' && <small key="c" className="t-meta">ปิดแล้ว</small>]}</Bits></span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <span className="empty">ยังไม่มีบริษัทในใบเสนอราคานี้{canJ ? ' กด “แก้ไขรายชื่อ” เพื่อเพิ่ม' : ''}</span>
            )}
            <div className="jp-f">
              <span>กดชื่อบริษัทเพื่อเปิดแถวติดตามของบริษัทนั้น</span>
              {money && g.members.length > 0 && (check.warn || m.forecast == null ? <span className={check.warn ? 't-warn' : ''}>{check.text}</span> : <span>รวมส่วนแบ่ง <b>{fmtMoney(sumParts) || '0'}</b> | เท่ากับยอดใบเสนอราคา</span>)}
            </div>
          </section>
          <section className="dp-card" aria-labelledby="jp-q">
            <div className="dp-h"><h3 id="jp-q">ใบเสนอราคา</h3><span>ใบเดียวสำหรับทั้ง {fmtN(g.members.length)} บริษัท</span></div>
            {qtView(S, d).head ? (
              <QtCard d={d} onRevise={(id) => attach({ at: 'quote', revise: id })} />
            ) : (
              <div className="sl-pc-empty">
                <span>ยังไม่มีไฟล์ใบเสนอราคา แนบแล้วยอดในใบจะเป็น Forecast ของใบเสนอราคาร่วม (นับครั้งเดียว)</span>
                {e.canQuote(d) && <button type="button" className="btn xs" onClick={() => attach({ at: 'quote' })}>แนบใบเสนอราคา</button>}
              </div>
            )}
          </section>
          <section className="dp-card jp-res" aria-labelledby="jp-r">
            <div className="dp-h"><h3 id="jp-r">ผลจาก {payer}</h3><span>{stepOf(S, hid, DEAL_STAGE).d && r ? 'บันทึก ' + isoTh(stepOf(S, hid, DEAL_STAGE).d) : 'ผู้จ่ายตอบรับหรือยัง'}</span></div>
            {ro ? (
              <ResultWord r={r} />
            ) : (
              <span className="sl-yn lg" role="group" aria-label={'ผลจาก ' + payer}>
                <button type="button" className="yes" aria-pressed={r === 'YES'} onClick={() => pick('YES')}>ได้งาน (YES)</button>
                <button type="button" className="no" aria-pressed={r === 'NO'} onClick={() => pick('NO')}>ไม่ได้งาน (NO)</button>
                <button type="button" className="wait" aria-pressed={r === 'WAIT'} onClick={() => pick('WAIT')}>รอผล</button>
              </span>
            )}
            <span className="sl-capt">ผลของใบเสนอราคาร่วม วันครบกำหนดแบบ “หลังได้งาน” ในแผนชำระนับจากวันที่บันทึก YES | ผลของแต่ละบริษัทบันทึกที่แถวของบริษัทนั้น</span>
            {/* closed: the day to be reminded of its next round, one for all its companies; the reason the button above is off */}
            {closed && !ro && (kept || won) && <KeptDate d={d} />}
            {closed && ro && <p id="dp-cycle-why" className="t-meta">บัญชีนี้แก้งานนี้ไม่ได้ จึงเปิดรอบใหม่ไม่ได้</p>}
          </section>
          {money && plan}
          {money && <p className="jp-cf">Cashflow นับเป็นรายการเดียวของ {payer} ({fmtN(g.members.length)} บริษัท) | ยอดไม่นับซ้ำที่แถวของแต่ละบริษัท</p>}
          {info}
          {history}
          {e.can('del.rec') && (
            <button type="button" className="quiet dp-del" onClick={() => window.confirm(`ยกเลิกใบเสนอราคาร่วม ${no || title}? ใบเสนอราคา แผนชำระของผู้จ่าย และไฟล์ใบเสนอราคาจะถูกลบ (ไฟล์ไปถังขยะของ Drive ทีม) บริษัททั้ง ${g.members.length} รายยังอยู่ในตารางตามเดิม${cancelExpWords(e, hid)}`) && (e.cancelJoint(hid), close())}>
              ยกเลิกใบเสนอราคาร่วม | บริษัทยังอยู่ในตารางตามเดิม
            </button>
          )}
        </div>
      </aside>
    </>
  );
}

/** A member's deal panel opens with where it belongs: "อยู่ในใบเสนอราคาร่วม QT-… (มจพ) | ร่วมกับอีก 3 บริษัท |
 *  ส่วนแบ่ง 321,000 (25%) | เปิดใบเสนอราคาร่วม". */
export function MemberBanner({ d }: { d: Deal }) {
  const { engine: e, set } = useApp();
  const S = e.sales;
  const v = shareOf(S, d);
  if (!v) return null;
  return (
    <p className="jq-mb">
      <span>{memberLine(S, d, e.can('view.money'))}</span>
      <button type="button" className="lnk" onClick={() => set({ deal: v.g.head.id })}>เปิดใบเสนอราคาร่วม</button>
    </p>
  );
}
/** A member's Forecast in its panel's strip: its part, grey, "ส่วนแบ่งใน QT ร่วม" (never summed). */
export function MemberStrip({ d }: { d: Deal }) {
  const { engine: e } = useApp();
  const v = shareOf(e.sales, d);
  if (!v) return null;
  return (
    <>
      <b className="share">{v.out ? '—' : v.amt != null ? fmtMoney(v.amt) : v.pct + '%'}</b>
      <small>{v.out ? outWord(e.sales, d) : `ส่วนแบ่งใน QT ร่วม | ${v.pct}%`}</small>
    </>
  );
}
/** A member's QUOTATION and PAY stages in its panel: the joint quotation does them ("ใบเสนอราคาร่วม QT-… |
 *  เปิดใบเสนอราคาร่วม", "ชำระผ่านใบเสนอราคาร่วม"); null for any other stage or deal. */
export function MemberStage({ d, stage, pay }: { d: Deal; stage: string; pay: boolean }) {
  const { engine: e, set } = useApp();
  const v = shareOf(e.sales, d);
  if (!v || (stage !== QUOTE_STAGE && !pay)) return null;
  if (pay) return <p className="sl-tl-plan">{JOINT_PAID} | ผู้จ่าย {payerShort(v.g)}</p>;
  const no = jointNo(e.sales, v.g);
  return (
    <p className="sl-tl-plan jq-ms">
      ใบเสนอราคาร่วม{no ? ' ' + no : ''} | ส่งถึง {payerShort(v.g)} | <button type="button" className="lnk" onClick={() => set({ deal: v.g.head.id })}>เปิดใบเสนอราคาร่วม</button>
    </p>
  );
}
