import { useState } from 'react';
import { useApp, useEngineVersion } from '../state';
import { todayISO } from '../lib/format';
import { CYCLE_LABEL, cycleBlock, cycleDefault, cycleYears, nextYear } from '../lib/recontact';
import { jobName, shortName } from '../lib/salesUi';
import type { JointCycle } from '../lib/joint';
import { jointOf, jointRole, type Deal } from '../lib/sales';
import { Bits } from './Bits';
import { DialogActions, Modal } from './Dialog';

/** The companies of a joint quotation that do not simply go along into its next round of `year` (lib/joint.ts jointCycle), in words. */
const notPlain = (c: JointCycle, year: string): { says: string; who: Deal[] }[] => {
  const used = c.go.filter((x) => x.row).map((x) => x.from);
  return [
    { says: `ไม่รวมในใบใหม่ ${c.out.length} บริษัท เพราะถอนตัวจากใบเดิมแล้ว`, who: c.out },
    { says: `ไม่รวมในใบใหม่ ${c.own.length} บริษัท เพราะมีงานปี ${year} ของตัวเองแล้ว เพิ่มเองได้ที่ “แก้ไขรายชื่อ” ของใบใหม่`, who: c.own },
    { says: `ใช้แถวเดิมในปี ${year} ${used.length} บริษัท เพราะมีแถวอยู่แล้ว`, who: used },
  ].filter((x) => x.who.length);
};

/**
 * เปิดรอบใหม่ (lib/recontact.ts): a new job of a closed job's company, or a new joint quotation of a closed one's payer and
 * companies, for a later year the person picks (the tracker's years and the next one; the next one by default). What it
 * copies, what stays, and which companies do not go along are said in the dialog. A year that has it already is shown,
 * marked, and not taken (engine.cycleTaken). An account that may not start it sees the button off with the reason.
 */
export function CycleDialog({ id }: { id: string }) {
  const { engine: e, ui, set } = useApp();
  useEngineVersion();
  const d = e.sales.deals[id];
  const today = todayISO();
  const next = nextYear(today);
  const years = d ? cycleYears(Object.values(e.sales.deals), d.year, next) : [];
  const taken = new Map(years.map((y) => [y, d ? e.cycleTaken(d, y) : '']));
  const free = years.filter((y) => !taken.get(y));
  const [picked, setPicked] = useState('');
  const sel = free.includes(picked) ? picked : cycleDefault(free, next);
  const close = () => set({ cycleDlg: null, cycleMet: null });
  const g = d && jointRole(e.sales, d) === 'header' ? jointOf(e.sales, d) : null, co = g && sel ? e.jointNext(g, sel) : null;
  const reason = !d
    ? 'ไม่พบงานนี้'
    : !e.canDeal('edit.deal', d)
      ? 'บัญชีนี้แก้งานนี้ไม่ได้ จึงเปิดรอบใหม่ไม่ได้'
      : cycleBlock(e.sales, d) || (!years.length ? 'ไม่มีปีที่ต่อจากปีของงานนี้' : free.length ? '' : g ? 'ไม่มีปีที่เปิดรอบใหม่ได้' : 'บริษัทนี้มีงานในทุกปีที่เปิดรอบใหม่ได้แล้ว');
  // (of the year picked: another one may still be picked)
  const deny = d && sel && !reason ? e.cycleDeny(d, sel) : '', why = reason || deny;
  const go = () => {
    if (!d || why || !sel) return;
    const n = e.newCycle(d.id, sel, ui.cycleMet || undefined);
    if (!n) {
      set((s) => ({ cycleDlg: null, cycleMet: null, slToast: { text: e.teamNote || 'เปิดรอบใหม่ไม่ได้', ms: 6000, n: (s.slToast?.n || 0) + 1 } }));
      return;
    }
    set((s) => ({
      cycleDlg: null, cycleMet: null, deal: n.id, slYear: sel,
      slToast: { text: `เปิดรอบใหม่ปี ${sel} แล้ว ${co ? `${co.go.length} บริษัท ใบเดิม` : 'งานเดิม'}ยังอยู่ที่เดิม${s.cycleMet ? ' พร้อมบันทึกการติดต่อวันนี้' : ''}`, ms: 5000, n: (s.slToast?.n || 0) + 1 },
    }));
  };
  // a form, so Enter on the choice confirms (as on the closing dialog); display: contents keeps the dialog's layout
  return (
    <Modal title={CYCLE_LABEL} onClose={close} focus="dialog">
      <form style={{ display: 'contents' }} onSubmit={(ev) => { ev.preventDefault(); go(); }}>
        {d && (
          <>
            <p style={{ margin: 0, lineHeight: 1.6 }}>{g ? `เปิดใบเสนอราคาร่วมใบใหม่ของ “${shortName(d.client)}” ${co ? `กับ ${co.go.length} บริษัท ` : ''}สำหรับปีที่เลือก ใบเดิมยังอยู่ที่เดิม` : `เปิดงานใหม่ของ “${jobName(d)}” สำหรับปีที่เลือก งานเดิมยังอยู่ที่เดิม`}</p>
            {years.length > 0 && (
              <fieldset className="cl-how">
                <legend>ปีของรอบใหม่</legend>
                {years.map((y) => (
                  <label key={y} className="cl-opt">
                    <input type="radio" name="cycle-year" checked={sel === y} disabled={!!reason || !!taken.get(y)} onChange={() => setPicked(y)} />
                    <span>
                      <b>{`ปี ${y}`}</b>
                      {y === next && <small>ปีถัดไป</small>}
                      {taken.get(y) && <small>{g ? taken.get(y) : 'มีงานของบริษัทนี้แล้ว'}</small>}
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            {co && notPlain(co, sel).map((x) => (
              <div key={x.says} className="cy-but"><p>{x.says}</p><Bits className="t-meta">{x.who.map((c) => shortName(c.client))}</Bits></div>
            ))}
            <p className="t-meta" style={{ margin: 0, lineHeight: 1.6 }}>
              คัดลอกมาให้: {g ? 'ผู้จ่าย บริษัท ผู้ติดต่อ เบอร์ อีเมล ผู้รับผิดชอบ ที่มา หมวด บริการ และสัดส่วนของแต่ละบริษัท' : 'บริษัท ผู้ติดต่อ เบอร์ อีเมล ผู้รับผิดชอบ ที่มา หมวด และบริการ'} ไม่คัดลอก: ขั้นตอน เอกสาร ใบเสนอราคา การชำระ แผน ค่าใช้จ่ายของงาน ยอดคาดการณ์ หรือผลการขาย
            </p>
            {why && <p role="alert" className="t-warn" style={{ margin: 0 }}>{why}</p>}
          </>
        )}
        <DialogActions>
          <button type="button" className="quiet" onClick={close}>ยกเลิก</button>
          <button type="submit" className="btn pri" disabled={!!why || !sel}>{CYCLE_LABEL}</button>
        </DialogActions>
      </form>
    </Modal>
  );
}
