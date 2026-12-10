import { useMemo, useState, type CSSProperties } from 'react';
import { useApp, useEngineVersion } from '../state';
import { CST, EV_LBL, FEEDS } from '../lib/constants';
import { TH_M, addMonths, dtTh, fmtN, isoTh, pad, ymTh } from '../lib/format';
import type { Cert } from '../lib/types';
import { feedMeta } from '../lib/feeds';
import type { Company, Dicts, FeedKey } from '../lib/types';
import { SectionHead, card, tabular } from '../components/ui';
import { FollowList } from './TrackFollow';

/** A feed row's grey context (lib/feeds.ts words it). */
export const feedLine = (D: Dicts, k: FeedKey, c: Company) => feedMeta(D, k, c);

const AMB = 'var(--bar-warn)', NORM = 'var(--bar)';
const panel: CSSProperties = { ...card, padding: 22, height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 14 };
const panelT: CSSProperties = { margin: 0, fontSize: 16, fontWeight: 500 };
const pairGrid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,400px),1fr))', gap: 16, alignItems: 'stretch' };

export function Track() {
  const { engine: e, ui, set, setF, open } = useApp();
  const v = useEngineVersion();
  const { oInd, oProv, oExpM, oFy, oSt } = ui;
  const CD = e.B.CD, D = e.B.D, W = e.W;

  const ob = useMemo(() => {
    const certs = e.B.certs;
    const m = (ct: Cert, skip?: string) =>
      (skip === 'ind' || oInd === '' || String(ct.ind) === oInd) &&
      (skip === 'prov' || !oProv || ct.provName === oProv) &&
      (skip === 'expM' || !oExpM || ct.exM === oExpM) &&
      (skip === 'fy' || !oFy || ct.yr === oFy) &&
      (skip === 'st' || !oSt || ct.st === oSt);
    // each chart ignores its own filter so the other options stay visible (dimmed)
    const fx = (skip?: string) => certs.filter((ct) => m(ct, skip));
    const f = fx();
    const group = (get: (ct: Cert) => string, key: 'ind' | 'prov', sel: string) => {
      const mm: Record<string, { t: number; a: number }> = {};
      fx(key).forEach((ct) => {
        const k = get(ct);
        if (k == null || k === '') return;
        const g = mm[k] || (mm[k] = { t: 0, a: 0 });
        g.t++;
        if (ct.st === 'active' || ct.st === 'soon') g.a++;
      });
      const arr = Object.entries(mm).map(([i, g]) => ({ i, total: g.t, active: g.a })).sort((a, b) => b.total - a.total).slice(0, 12);
      if (sel && !arr.some((a) => a.i === sel) && mm[sel]) arr.push({ i: sel, total: mm[sel].t, active: mm[sel].a });
      const mx = Math.max(1, ...arr.map((a) => a.total));
      return arr.map((a) => {
        const on = sel === a.i, dim = !!sel && !on;
        return { key: a.i, label: key === 'ind' ? CD.ind[+a.i] || '(ไม่ระบุ)' : a.i, total: a.total, active: a.active, w: (a.total / mx) * 100, wa: (a.active / mx) * 100, ca: dim ? '#B9C8F5' : 'var(--bar)', ct: dim ? 'var(--bar-track)' : '#C9D7F6', fw: on ? 500 : 400, on };
      });
    };
    const indBars = group((ct) => String(ct.ind), 'ind', oInd);
    const provBars = group((ct) => ct.provName, 'prov', oProv);
    const fyM: Record<string, number> = {};
    fx('fy').forEach((ct) => {
      if (/^\d{4}$/.test(ct.yr) && +ct.yr >= 2555 && +ct.yr <= 2575) fyM[ct.yr] = (fyM[ct.yr] || 0) + 1;
    });
    const fyA = Object.entries(fyM).sort((a, b) => a[0].localeCompare(b[0]));
    const fmx = Math.max(1, ...fyA.map((x) => x[1]));
    const fyCols = fyA.map(([l, c]) => ({ label: l, count: c, h: (c / fmx) * 84, color: oFy && oFy !== l ? '#C9D7F6' : 'var(--bar)' }));

    const [ry, rm] = e.ref.split('-').map(Number);
    const endISO = addMonths(e.ref, 12);
    const endT = Date.parse(endISO);
    const months: { y: number; m: number; count: number; soon: number }[] = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(Date.UTC(ry, rm - 1 + i, 1));
      months.push({ y: d.getUTCFullYear(), m: d.getUTCMonth(), count: 0, soon: 0 });
    }
    let expTotal = 0, expSoon = 0;
    fx('expM').forEach((ct) => {
      if (ct.days == null || ct.days < 0 || Date.parse(ct.ex) >= endT) return;
      const [y, mo] = ct.ex.split('-').map(Number);
      const x = months.find((z) => z.y === y && z.m === mo - 1);
      if (x) {
        x.count++;
        expTotal++;
        if (ct.st === 'soon') {
          x.soon++;
          expSoon++;
        }
      }
    });
    const mmx = Math.max(1, ...months.map((x) => x.count));
    const expMonths = months.map((x) => {
      const key = `${x.y}-${pad(x.m + 1)}`;
      return { key, label: `${TH_M[x.m]} ${String((x.y + 543) % 100).padStart(2, '0')}`, count: x.count, h: (x.count / mmx) * 80, color: x.soon ? AMB : NORM, op: oExpM && oExpM !== key ? 0.35 : 1, ol: oExpM === key ? '2px solid var(--ink)' : 'none' };
    });

    const sc = f.filter((ct) => ct.hasScope);
    const avg = (k: 's1' | 's2' | 's3') => (sc.length ? (sc.reduce((a, ct) => a + (ct[k] || 0), 0) / sc.length) * 100 : 0);
    const a1 = avg('s1'), a2 = avg('s2'), a3 = avg('s3'), t = a1 + a2 + a3 || 1;
    const pct = (x: number) => (sc.length ? x.toFixed(1) + '%' : '—');
    const fs = fx('st');
    const tt = fs.length || 1;
    const statusMix = ([['อยู่ในอายุ', 'active', 'var(--bar)'], ['ใกล้หมดอายุ', 'soon', AMB], ['หมดอายุ', 'expired', '#A9B4CC'], ['ไม่ระบุ', 'unknown', '#DDE2EC']] as const)
      .map(([label, k, color]) => ({ label, k, color, n: fs.filter((ct) => ct.st === k).length }))
      .filter((x) => x.n)
      .map((x) => ({ ...x, w: (x.n / tt) * 100, on: oSt === x.k }));
    const from = e.T - 30 * 864e5;
    const rec = f.filter((ct) => ct.apT <= e.T && ct.apT > from).sort((a, b) => b.apT - a.apT);
    const soonL = f.filter((ct) => ct.st === 'soon').sort((a, b) => a.days! - b.days!);
    const last = f.filter((ct) => ct.apT && ct.apT <= e.T).sort((a, b) => b.apT - a.apT)[0];
    const lastApText = last ? `อนุมัติล่าสุด ${isoTh(last.ap)} (${fmtN(f.filter((ct) => ct.ap === last.ap).length)} ใบ)` : '';
    return { count: f.length, indBars, provBars, fyCols, expMonths, expTotal, expSoon, endISO, scope: { n: sc.length, w1: (a1 / t) * 100, w2: (a2 / t) * 100, w3: (a3 / t) * 100, t1: pct(a1), t2: pct(a2), t3: pct(a3) }, statusMix, nextUp: soonL.slice(0, 7), soonN: soonL.length, recent: rec.slice(0, 6), recentN: rec.length, lastApText };
  }, [e, v, oInd, oProv, oExpM, oFy, oSt, CD]);

  const chips: { label: string; p: Partial<typeof ui> }[] = [];
  if (oExpM) {
    const [y, mo] = oExpM.split('-').map(Number);
    chips.push({ label: `หมดอายุ ${TH_M[mo - 1]} ${y + 543}`, p: { oExpM: '' } });
  }
  if (oSt) chips.push({ label: 'สถานะ: ' + CST[oSt as keyof typeof CST][0], p: { oSt: '' } });
  if (oInd !== '') chips.push({ label: CD.ind[+oInd] || '(ไม่ระบุ)', p: { oInd: '' } });
  if (oProv) chips.push({ label: oProv, p: { oProv: '' } });
  if (oFy) chips.push({ label: 'ปีที่ยื่น ' + oFy, p: { oFy: '' } });

  const goTable = () => setF({ view: 'cert', tgt: '', cfo: oSt, expM: oExpM, cInd: oInd, cFy: oFy, cProv: oProv, sort: oExpM || oSt === 'soon' ? 'exp' : 'ap' });
  const goSoon = () => setF({ view: 'cert', tgt: '', cfo: 'soon', expM: '', cInd: oInd, cFy: oFy, cProv: oProv, sort: 'exp' });

  // ---- company-level feeds from the registry (the companies followed have their own list, on top:
  // tabs/TrackFollow.tsx, so the watch feed is not one of these cards)
  const feeds = useMemo(
    () => FEEDS.filter(([k]) => k !== 'watch').map(([k, label, , desc]) => ({ k, label, desc, all: e.feedItems(k) })),
    [e, v],
  );
  const mon = e.monCfg();
  // what a registry card's ดูทั้งหมด leads to: the list in ค้นหา, where the select-all bar follows its companies
  // or sends them to the tracker (lib/bulk.ts bulkActs: the same capabilities), which puts them in แผนติดต่อ
  const pickActs = [e.can('edit.cust') && 'ติดตาม', e.can('edit.deal') && e.can('view.sales') && 'ส่งเข้า Sales Tracker'].filter(Boolean).join(' หรือ ');
  const pickHint = pickActs ? `เปิดรายชื่อในหน้าค้นหา กด เลือกทั้งหมด หรือติ๊กบางบริษัท แล้วกด ${pickActs} ที่แถบเหนือรายการ จึงจะขึ้นในแผนติดต่อ` : undefined;

  return (
    <>
      {/* the companies the team follows first, in full; then the CFO overview; the registry's lists last */}
      <FollowList />
      {/* the CFO overview in one block: its filter line stays under the top only while the overview is in view */}
      <section className="tr-ov" aria-label="ใบรับรอง CFO ที่ต้องติดตาม">
      <div className="tr-ovh">
        <SectionHead title="ใบรับรอง CFO ที่ต้องติดตาม" sub={`${fmtN(ob.count)} ใบรับรอง · สถานะ ณ ${isoTh(e.ref)}`} />
      </div>
      <div className="tr-bar">
        {chips.map((c) => (
          <button key={c.label} onClick={() => set(c.p)} className="ftag">{c.label} ×</button>
        ))}
        {!chips.length && <span className="t-meta" style={{ fontSize: 13 }}>คลิกแท่งกราฟ สถานะ หรือเดือน เพื่อกรองภาพรวมใบรับรอง</span>}
        {chips.length > 0 && <button onClick={() => set({ oInd: '', oProv: '', oExpM: '', oFy: '', oSt: '' })} className="quiet">ล้างทั้งหมด</button>}
        <span style={{ flex: 1 }} />
        <button onClick={goTable} className="btn sm">ดูรายชื่อ {fmtN(ob.count)} รายการในตาราง</button>
      </div>

      <div style={{ ...card, padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 500 }}>หมดอายุใน 12 เดือนข้างหน้า</h2>
            <span className="t-meta" style={{ fontSize: 13 }} title="คลิกที่เดือนเพื่อกรองภาพรวมใบรับรอง">{`${isoTh(e.ref)} ถึง ${isoTh(ob.endISO)} · สีเหลือง = ภายใน ${W} วัน`}</span>
          </div>
          <div style={{ display: 'flex', gap: 28 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-end' }}>
              <span className="t-sec">รวม 12 เดือน</span>
              <span style={{ fontSize: 28, fontWeight: 500, lineHeight: 1.2, ...tabular }}>{fmtN(ob.expTotal)}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-end' }}>
              <span className="t-sec">ภายใน {W} วัน</span>
              <span style={{ fontSize: 28, fontWeight: 500, lineHeight: 1.2, color: 'var(--warn)', ...tabular }}>{fmtN(ob.expSoon)}</span>
            </div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12,minmax(0,1fr))', gap: 8, alignItems: 'end', height: 200 }}>
          {ob.expMonths.map((m) => (
            <button key={m.key} onClick={() => set({ oExpM: oExpM === m.key ? '' : m.key })} aria-label={`${m.label}: ${m.count}`} aria-pressed={oExpM === m.key} className="hv" style={{ cursor: 'pointer', border: 0, borderRadius: 10, padding: 0, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 6, height: '100%' }}>
              <span style={{ fontSize: 13, color: 'var(--ink)', visibility: m.count ? undefined : 'hidden', ...tabular }}>{m.count}</span>
              <span style={{ width: '100%', height: `${m.h}%`, minHeight: m.count ? 3 : 0, background: m.color, opacity: m.op, outline: m.ol, outlineOffset: 2, borderRadius: '8px 8px 3px 3px' }} />
            </button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12,minmax(0,1fr))', gap: 8, marginTop: -8, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
          {ob.expMonths.map((m) => <span key={m.key} style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', lineHeight: 1.25 }}>{m.label}</span>)}
        </div>
      </div>

      <section style={pairGrid}>
        <div style={panel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={panelT}>ใกล้หมดอายุที่สุด</h3>
            {ob.soonN > 0 && <button onClick={goSoon} className="lnk" style={{ whiteSpace: 'nowrap' }}>ดูทั้งหมด {fmtN(ob.soonN)} รายการ</button>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {ob.nextUp.map((ct) => (
              <CertRow key={ct.cid} ct={ct} onOpen={() => open(ct.gid)} badge={<span style={{ color: 'var(--warn)', fontSize: 14, ...tabular }}>{ct.days} วัน</span>} sub={`${ct.cert || '—'} · ${ct.provName}`} right={isoTh(ct.ex)} />
            ))}
            {!ob.soonN && <span className="empty" style={{ padding: '6px 0' }}>ไม่มีรายการที่จะหมดอายุภายใน {W} วัน</span>}
          </div>
        </div>
        <div style={panel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={panelT}>อนุมัติใหม่ใน 30 วันล่าสุด</h3>
            <span className="t-sec">{fmtN(ob.recentN)} รายการ</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
            {ob.recent.map((ct) => (
              <CertRow key={ct.cid} ct={ct} onOpen={() => open(ct.gid)} badge={<span className="t-ok" style={{ fontSize: 13 }}>ใหม่</span>} sub={`${ct.cert || '—'} · ${ct.indName}`} right={isoTh(ct.ap)} />
            ))}
            {!ob.recentN && <span className="empty" style={{ padding: '6px 0' }}>ไม่มีใบที่อนุมัติใน 30 วันล่าสุด{ob.lastApText ? ` · ${ob.lastApText}` : ''}</span>}
          </div>
        </div>
      </section>

      <section style={pairGrid}>
        <div style={{ ...panel, gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <h3 style={panelT}>สัดส่วนคาร์บอนฟุตพริ้นท์เฉลี่ย</h3>
            <span className="t-meta" style={{ fontSize: 13 }} title="ค่าเฉลี่ยร้อยละ จากรายการที่มีข้อมูลสัดส่วน (เว็บไม่แสดงปริมาณ tCO2e)">{`ร้อยละเฉลี่ย จาก ${fmtN(ob.scope.n)} รายการ`}</span>
          </div>
          <div style={{ display: 'flex', height: 28, borderRadius: 10, overflow: 'hidden', gap: 2 }}>
            <span style={{ width: `${ob.scope.w1}%`, background: 'var(--brand-deep)' }} />
            <span style={{ width: `${ob.scope.w2}%`, background: '#5F86E0' }} />
            <span style={{ width: `${ob.scope.w3}%`, background: '#B9C8F5' }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10 }}>
            {([['ประเภทที่ 1', 'var(--brand-deep)', ob.scope.t1], ['ประเภทที่ 2', '#5F86E0', ob.scope.t2], ['ประเภทที่ 3', '#B9C8F5', ob.scope.t3]] as const).map(([l, c, t]) => (
              <div key={l} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 13, color: 'var(--ink-2)', display: 'flex', gap: 6, alignItems: 'center' }}><span style={{ width: 10, height: 10, borderRadius: 3, background: c }} />{l}</span>
                <span style={{ fontSize: 18, fontWeight: 500, ...tabular }}>{t}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 14, borderTop: '1px solid var(--divider)' }}>
            <span className="t-sec">สถานะ ณ {isoTh(e.ref)}</span>
            <div style={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2 }}>
              {ob.statusMix.map((x) => <span key={x.k} style={{ width: `${x.w}%`, background: x.color, opacity: oSt && !x.on ? 0.35 : 1 }} />)}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {ob.statusMix.map((x) => (
                <button key={x.k} onClick={() => set({ oSt: x.on ? '' : x.k })} aria-pressed={x.on} className="hv" style={{ cursor: 'pointer', fontSize: 13, color: 'var(--ink-2)', display: 'flex', gap: 6, alignItems: 'center', height: 30, padding: '0 10px', borderRadius: 999, border: `1px solid ${x.on ? 'var(--brand)' : 'transparent'}`, ...(x.on ? { '--bg': 'var(--tint)', '--hv': 'var(--tint-2)' } : {}) }}>
                  <span style={{ width: 9, height: 9, borderRadius: '50%', background: x.color }} />
                  {x.label} {fmtN(x.n)}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div style={panel}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <h3 style={panelT}>องค์กรที่ยื่นขอการรับรองในแต่ละปี</h3>
            <span className="t-meta" style={{ fontSize: 13 }} title="ปี พ.ศ. ที่ยื่นขอการรับรอง (ปีงบประมาณ อบก.) จากเลขที่ใบรับรอง หรือจากวันที่อนุมัติเมื่อไม่มีเลข FY">ปีงบประมาณ อบก. ที่ยื่น</span>
          </div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 220, flex: 1 }}>
            {ob.fyCols.map((c) => (
              <button key={c.label} onClick={() => set({ oFy: oFy === c.label ? '' : c.label })} aria-pressed={oFy === c.label} className="hv" style={{ cursor: 'pointer', border: 0, borderRadius: 8, padding: 0, flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 4, height: '100%' }}>
                <span style={{ fontSize: 12, color: 'var(--ink-2)', whiteSpace: 'nowrap', ...tabular }}>{fmtN(c.count)}</span>
                <span style={{ width: '100%', height: `${c.h}%`, minHeight: 3, background: c.color, borderRadius: '6px 6px 2px 2px' }} />
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>{c.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section style={pairGrid}>
        <div style={panel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={panelT}>จำนวนตามอุตสาหกรรม</h3>
            <span style={{ display: 'flex', gap: 12, fontSize: 12, color: 'var(--muted)' }}>
              <span style={{ display: 'flex', gap: 5, alignItems: 'center' }}><span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--bar)' }} />อยู่ในอายุ</span>
              <span style={{ display: 'flex', gap: 5, alignItems: 'center' }}><span style={{ width: 10, height: 10, borderRadius: 3, background: '#C9D7F6' }} />ทั้งหมด</span>
            </span>
          </div>
          <Bars bars={ob.indBars} labelW={170} ellipsis onPick={(k, on) => set({ oInd: on ? '' : k })} />
        </div>
        <div style={panel}>
          <h3 style={panelT}>จังหวัดที่มีรายการมากที่สุด</h3>
          <Bars bars={ob.provBars} labelW={130} onPick={(k, on) => set({ oProv: on ? '' : k })} />
        </div>
      </section>
      </section>

      {/* secondary: lists worked out from public data, quieter than the companies followed */}
      <div className="tr-regh">
        <h2>เฝ้าดูจากทะเบียน (ข้อมูลสาธารณะ)</h2>
        <span className="t-meta" style={{ fontSize: 13 }}>{`บริษัทที่เข้าเงื่อนไขในข้อมูล อบก. GI กรอ. และ SET · ใกล้หมดอายุ = ${W} วัน · นับหลังตัดข้อมูลซ้ำ`}</span>
      </div>
      {RGV !== 'old' ? <RegKinds variant={RGV} feeds={feeds} W={W} D={D} setF={setF} open={open} pickHint={pickHint} /> : (
      <section className="tr-reg" aria-label="เฝ้าดูจากทะเบียน">
        {feeds.map(({ k, label, desc, all }) => {
          const months = k === 'newFac' ? Object.entries(all.reduce<Record<string, number>>((m, c) => ((m[c.newYm] = (m[c.newYm] || 0) + 1), m), {})).sort((a, b) => b[0].localeCompare(a[0])) : [];
          return (
            <div key={k} className="tr-feed">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                  <h3 className="tr-feed-t">{label}</h3>
                  <span className="t-meta" style={{ textWrap: 'pretty' }}>{k === 'cfoSoon' ? `ใบล่าสุดจะหมดอายุภายใน ${W} วัน` : desc}</span>
                </div>
                <span className={'tr-feed-n' + (all.length ? '' : ' zero')}>{fmtN(all.length)}</span>
              </div>
              {months.length > 0 && (
                <div className="no-scrollbar" style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
                  {months.map(([ym, n]) => (
                    <button key={ym} onClick={() => setF({ ym, feed: '', tgt: '', view: 'co', sort: 'invest' })} className="btn xs" style={{ flex: 'none' }}>{ymTh(ym)} · {fmtN(n)}</button>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                {all.slice(0, 3).map((c) => (
                  <button key={c.id} className="hv tr-feed-r" onClick={() => open(c.id)} title={c.name}>
                    <span className="co-name dense">{c.name}</span>
                    <span className="t-meta">{feedLine(D, k, c)}</span>
                  </button>
                ))}
                {!all.length && <span className="empty" style={{ borderTop: '1px solid var(--divider)', paddingTop: 9 }}>{k === 'setNew' ? 'จะเริ่มนับเมื่ออัปโหลดข้อมูลชุดถัดไป' : 'ไม่มีรายการ'}</span>}
              </div>
              {all.length > 0 && (
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 4 }}>
                  {/* แผนติดต่อ lists only what the team works on: the followed companies go there; a registry list is
                      opened in ค้นหา (one link), where เลือกทั้งหมด or a few ticks, then ติดตาม or ส่งเข้า Sales Tracker on the
                      bar over the list, put its companies there */}
                  <button onClick={() => setF({ feed: k, tgt: '', view: 'co', sort: k === 'cfoSoon' || k === 'cfoExp' ? 'exp' : k === 'newFac' ? 'invest' : 'default' })} className="lnk" title={pickHint}>ดูทั้งหมด {fmtN(all.length)}</button>
                </div>
              )}
            </div>
          );
        })}
      </section>
      )}

      {/* the automatic status check: folded (its settings are on อัปเดตข้อมูล) */}
      <details className="card tr-mon">
        <summary className="hv">
          <span className="card-t">เหตุการณ์จากการตรวจสถานะอัตโนมัติ</span>
          <span className="t-meta" style={{ fontSize: 13 }}>{mon.last ? `${fmtN((mon.events || []).length)} รายการ · ตรวจล่าสุด ${dtTh(mon.last)}` : 'ยังไม่เคยตรวจ'}</span>
        </summary>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '0 22px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="t-sec">{e.monMsg || 'ตรวจเองทุก 10 นาทีที่เปิดเว็บค้างไว้ และเมื่อขึ้นวันใหม่'}</span>
            <button onClick={() => e.checkMonitor(true)} className="btn sm">ตรวจเดี๋ยวนี้</button>
          </div>
          {!(mon.events || []).length && <span className="empty">ยังไม่มีเหตุการณ์ · จะบันทึกเมื่อสถานะบริษัทเปลี่ยน</span>}
          <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 360, overflow: 'auto' }}>
            {(mon.events || []).slice(0, 60).map((x, i) => {
              const c = e.company(x.id);
              const [tag] = EV_LBL[x.t] || ['เหตุการณ์'];
              return (
                <button key={i} onClick={() => c && open(c.id)} className="hv" style={{ cursor: 'pointer', textAlign: 'left', border: 0, borderTop: '1px solid var(--divider)', padding: '9px 8px', display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <span className="co-name dense">{c ? c.name : String(x.id)}</span>
                  <span className="t-meta">{`${tag} · ${c && c.cfoEx ? 'CFO หมดอายุ ' + isoTh(c.cfoEx) + ' · ' : ''}บันทึก ${dtTh(x.at)}`}</span>
                </button>
              );
            })}
          </div>
        </div>
      </details>
    </>
  );
}

function CertRow({ ct, onOpen, badge, sub, right }: { ct: Cert; onOpen: () => void; badge: React.ReactNode; sub: string; right: string }) {
  return (
    <button onClick={onOpen} className="hv tr-cert" title={ct.org}>
      {badge}
      <span className="tr-cert-t">
        <span className="co-name dense">{ct.org}</span>
        <span className="t-sec">{sub}</span>
      </span>
      <span className="tr-cert-d">{right}</span>
    </button>
  );
}

interface BarItem { key: string; label: string; total: number; active: number; w: number; wa: number; ca: string; ct: string; fw: number; on: boolean }
function Bars({ bars, labelW, ellipsis, onPick }: { bars: BarItem[]; labelW: number; ellipsis?: boolean; onPick: (k: string, on: boolean) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {bars.map((b) => (
        <button key={b.key} onClick={() => onPick(b.key, b.on)} aria-pressed={b.on} className="hv-tx" style={{ cursor: 'pointer', border: 0, borderRadius: 8, padding: 0, display: 'grid', gridTemplateColumns: `${labelW}px minmax(0,1fr) 76px`, gap: 10, alignItems: 'center', fontSize: 13, textAlign: 'left', color: 'var(--ink)' }}>
          <span style={{ fontWeight: b.fw, ...(ellipsis ? { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } : {}) }}>{b.label}</span>
          <span style={{ position: 'relative', height: 12, background: 'var(--bar-track)', borderRadius: 6 }}>
            <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${b.w}%`, background: b.ct, borderRadius: 6 }} />
            <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${b.wa}%`, background: b.ca, borderRadius: 6 }} />
          </span>
          <span style={{ fontSize: 12, color: 'var(--ink-2)', textAlign: 'right', ...tabular }}>{fmtN(b.active)}/{fmtN(b.total)}</span>
        </button>
      ))}
    </div>
  );
}

// PREVIEW ONLY: which design of เฝ้าดูจากทะเบียน to show
const RGV = (typeof localStorage !== 'undefined' && localStorage.getItem('gcc-tgt-variant')) || 'old';
/** The registry's lists in four kinds. */
const REG_KINDS: { h: string; ks: FeedKey[] }[] = [
  { h: 'ใบรับรอง CFO', ks: ['cfoSoon', 'cfoExp'] },
  { h: 'อุตสาหกรรมสีเขียว (GI)', ks: ['giSoon', 'giDown'] },
  { h: 'รายใหม่', ks: ['newFac', 'setNew'] },
  { h: 'ข้อมูลที่ต้องเติม', ks: ['noContact'] },
];
const REG_SHORT: Partial<Record<FeedKey, string>> = { cfoSoon: 'ใกล้หมดอายุ', cfoExp: 'หมดอายุแล้ว ยังไม่ต่อ', giSoon: 'ใกล้หมดอายุ', giDown: 'ถูกลดระดับ / หมดอายุ', newFac: 'โรงงานใหม่ กรอ.', setNew: 'เพิ่งเข้า SET', noContact: 'ยังไม่มีเบอร์โทร' };
type Feed = { k: FeedKey; label: string; desc: string; all: Company[] };
function RegKinds({ variant, feeds, W, D, setF, open, pickHint }: { variant: string; feeds: Feed[]; W: number; D: Dicts; setF: (p: Record<string, string>) => void; open: (id: number) => void; pickHint?: string }) {
  const [openK, setOpenK] = useState<FeedKey | ''>('');
  const by = (k: FeedKey) => feeds.find((f) => f.k === k)!;
  const descOf = (f: Feed) => (f.k === 'cfoSoon' ? `ใบล่าสุดจะหมดอายุภายใน ${W} วัน` : f.desc);
  const seeAll = (f: Feed) => setF({ feed: f.k, tgt: '', view: 'co', sort: f.k === 'cfoSoon' || f.k === 'cfoExp' ? 'exp' : f.k === 'newFac' ? 'invest' : 'default' });
  const names = (f: Feed, n: number) => (
    <div className="rk-names">
      {f.all.slice(0, n).map((c) => (
        <button key={c.id} className="hv rk-name" onClick={() => open(c.id)} title={c.name}>
          <span className="co-name dense">{c.name}</span>
          <span className="t-meta">{feedLine(D, f.k, c)}</span>
        </button>
      ))}
    </div>
  );
  const months = (f: Feed) => f.k !== 'newFac' ? null : (
    <div className="no-scrollbar rk-months">
      {Object.entries(f.all.reduce<Record<string, number>>((m, c) => ((m[c.newYm] = (m[c.newYm] || 0) + 1), m), {})).sort((a, b) => b[0].localeCompare(a[0])).map(([ym, n]) => (
        <button key={ym} onClick={() => setF({ ym, feed: '', tgt: '', view: 'co', sort: 'invest' })} className="btn xs" style={{ flex: 'none' }}>{ymTh(ym)} · {fmtN(n)}</button>
      ))}
    </div>
  );
  const KC = ['#1F5BD8', '#0B6E66', '#6B4FD8', '#5E6680'];
  const first = feeds.find((f) => f.all.length)?.k || 'cfoExp';
  const cur = by((openK || first) as FeedKey);
  if (variant === 'c') {
    return (
      <section className="rk rk-c" aria-label="เฝ้าดูจากทะเบียน">
        <div className="rkc-kinds">
          {REG_KINDS.map((g, gi) => (
            <div key={g.h} className="rkc-kind" style={{ '--k': KC[gi] } as CSSProperties}>
              <span className="rkc-kt">{g.h}</span>
              <div className="rkc-tiles">
                {g.ks.map(by).map((f) => (
                  <button key={f.k} className={'rkc-t' + (f.all.length ? '' : ' zero')} aria-pressed={cur.k === f.k} onClick={() => setOpenK(f.k)}>
                    <span className="rkc-n">{fmtN(f.all.length)}</span>
                    <span className="rkc-l">{REG_SHORT[f.k]}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="rkc-detail" style={{ '--k': KC[REG_KINDS.findIndex((g) => g.ks.includes(cur.k))] } as CSSProperties}>
          <div className="rkc-dh">
            <div className="rkc-dt">
              <h3>{cur.label}</h3>
              <span className="t-meta">{descOf(cur)}</span>
            </div>
            {cur.all.length > 0 && <button className="btn sm" onClick={() => seeAll(cur)} title={pickHint}>ดูทั้งหมด {fmtN(cur.all.length)} บริษัท</button>}
          </div>
          {months(cur)}
          {cur.all.length ? <div className="rkc-grid">{names(cur, 6)}</div> : <span className="empty">{cur.k === 'setNew' ? 'จะเริ่มนับเมื่ออัปโหลดข้อมูลชุดถัดไป' : 'ไม่มีรายการตอนนี้'}</span>}
        </div>
      </section>
    );
  }
  const kIdx = Math.max(0, REG_KINDS.findIndex((g) => g.ks.includes((openK || first) as FeedKey)));
  const kind = REG_KINDS[kIdx];
  return (
    <section className="rk rk-d" aria-label="เฝ้าดูจากทะเบียน">
      <div className="rkd-tabs" role="tablist">
        {REG_KINDS.map((g, gi) => {
          const n = g.ks.reduce((a, k) => a + by(k).all.length, 0);
          return (
            <button key={g.h} role="tab" aria-selected={gi === kIdx} className="rkd-tab" style={{ '--k': KC[gi] } as CSSProperties} onClick={() => setOpenK(g.ks.find((k) => by(k).all.length) || g.ks[0])}>
              <span className="rkd-tl">{g.h}</span>
              <span className="rkd-tn">{fmtN(n)}</span>
            </button>
          );
        })}
      </div>
      <div className="rkd-panel" style={{ '--k': KC[kIdx] } as CSSProperties}>
        {kind.ks.map(by).map((f) => (
          <div key={f.k} className={'rkd-col' + (f.all.length ? '' : ' zero')}>
            <div className="rkd-h">
              <span className="rkd-n">{fmtN(f.all.length)}</span>
              <span className="rkd-ht">
                <span className="rk-l">{REG_SHORT[f.k]}</span>
                <span className="t-meta">{descOf(f)}</span>
              </span>
            </div>
            {months(f)}
            {f.all.length ? names(f, 4) : <span className="empty">{f.k === 'setNew' ? 'จะเริ่มนับเมื่ออัปโหลดข้อมูลชุดถัดไป' : 'ไม่มีรายการตอนนี้'}</span>}
            {f.all.length > 0 && <button className="lnk rk-more" onClick={() => seeAll(f)} title={pickHint}>ดูทั้งหมด {fmtN(f.all.length)} บริษัท</button>}
          </div>
        ))}
      </div>
    </section>
  );
}
