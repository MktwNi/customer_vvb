import { useState } from 'react';
import { useApp, useEngineVersion, type UIState } from '../state';
import { todayISO } from '../lib/format';
import { CYCLE_LABEL, cycleBlock, cycleDefault, cycleYears, nextYear, recontactOf } from '../lib/recontact';
import { jobName, shortName } from '../lib/salesUi';
import type { JointCycle } from '../lib/joint';
import { jointOf, jointRole, type Deal } from '../lib/sales';
import { Bits } from './Bits';
import { DialogActions, Modal } from './Dialog';
import { Phrases, Th } from './Th';

/** (a number and what it counts stay on one line, a year and its number too) */
const cos = (n: number) => `${n}\u00a0บริษัท`;
/** The companies of a joint quotation that do not simply go along into its next round of `year` (lib/joint.ts jointCycle), in words. */
const notPlain = (c: JointCycle, year: string): { says: string; who: Deal[] }[] => {
  const used = c.go.filter((x) => x.row).map((x) => x.from);
  return [
    { says: `ไม่รวมในใบใหม่ ${cos(c.out.length)} เพราะถอนตัวจากใบเดิมแล้ว`, who: c.out },
    { says: `ไม่รวมในใบใหม่ ${cos(c.own.length)} เพราะมีงานปี\u00a0${year} ของตัวเองแล้ว`, who: c.own },
    { says: `ใช้แถวเดิม ${cos(used.length)} เพราะมีแถวของปี\u00a0${year} อยู่แล้ว`, who: used },
  ].filter((x) => x.who.length);
};

/** Where the new one leads: its page, in its year. The closed jobs do not have it, the table does; from the tab Waiting, the
 *  names there wait to be gone on with. */
export const cycleLands = (view: UIState['slView'], id: string, year: string) => ({ deal: id, slYear: year, slView: view === 'closed' ? ('table' as const) : view });

/**
 * เปิดรอบใหม่ (lib/recontact.ts): a new job of a closed job's company, or a new joint quotation of a closed one's payer and
 * companies, for a later year the person picks (the tracker's years and the next one; the next one by default). What it
 * copies, what stays, and which companies do not go along are said in the dialog. A year that has it already is shown,
 * marked, and not taken (engine.cycleTaken); the one picked stays picked until the person picks another, also when the team's
 * work takes it meanwhile. An account that may not start it sees the button off with the reason.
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
  const [year, setYear] = useState('');
  if (!year && free.length) setYear(cycleDefault(free, next));
  const sel = free.includes(year) ? year : '';
  const close = () => set({ cycleDlg: null, cycleMet: null });
  const g = d && jointRole(e.sales, d) === 'header' ? jointOf(e.sales, d) : null, co = g && sel ? e.jointNext(g, sel) : null;
  const reason = !d
    ? 'ไม่พบงานนี้'
    : !e.canDeal('edit.deal', d)
      ? 'บัญชีนี้แก้งานนี้ไม่ได้ จึงเปิดรอบใหม่ไม่ได้'
      : cycleBlock(e.sales, d) || (!years.length ? 'ไม่มีปีที่ต่อจากปีของงานนี้' : free.length ? '' : g ? 'ไม่มีปีที่เปิดรอบใหม่ได้' : 'บริษัทนี้มีงานในทุกปีที่เปิดรอบใหม่ได้แล้ว');
  // (of the year picked: another one may still be picked)
  const gone = year && !sel && !reason ? [taken.get(year), 'เลือกปีอื่น'].filter(Boolean).join(' ') : '';
  const deny = d && sel && !reason ? e.cycleDeny(d, sel) : '', why = reason || gone || deny;
  const go = () => {
    if (!d || why || !sel) return;
    const n = e.newCycle(d.id, sel, ui.cycleMet || undefined);
    if (!n) {
      set((s) => ({ cycleDlg: null, cycleMet: null, slToast: { text: e.teamNote || 'เปิดรอบใหม่ไม่ได้', ms: 6000, n: (s.slToast?.n || 0) + 1 } }));
      return;
    }
    set((s) => ({
      cycleDlg: null, cycleMet: null, ...cycleLands(s.slView, n.id, sel),
      slToast: { text: `เปิดรอบใหม่ปี ${sel} แล้ว ${co ? `${cos(co.go.length)} ใบเดิม` : 'งานเดิม'}ยังอยู่ที่เดิม${s.cycleMet ? ' พร้อมบันทึกการติดต่อวันนี้' : ''}`, ms: 5000, n: (s.slToast?.n || 0) + 1 },
    }));
  };
  // a form, so Enter on the choice confirms (as on the closing dialog); display: contents keeps the dialog's layout
  return (
    <Modal title={CYCLE_LABEL} onClose={close} focus="dialog">
      <form style={{ display: 'contents' }} onSubmit={(ev) => { ev.preventDefault(); go(); }}>
        {d && (
          <>
            <p style={{ margin: 0, lineHeight: 1.6 }}><Phrases>{(g ? `เปิดใบเสนอราคาร่วมใบใหม่ของ “${shortName(d.client)}” ${co ? `กับ ${cos(co.go.length)} ` : ''}สำหรับปีที่เลือก ใบเดิม` : `เปิดงานใหม่ของ “${jobName(d)}” สำหรับปีที่เลือก งานเดิม`) + 'ยังอยู่ที่เดิม' + (recontactOf(e.sales, d) && ' และจะไม่เตือนอีก')}</Phrases></p>
            {years.length > 0 && (
              <fieldset className="cl-how">
                <legend>ปีของรอบใหม่</legend>
                {years.map((y) => (
                  <label key={y} className="cl-opt">
                    <input type="radio" name="cycle-year" checked={sel === y} disabled={!!reason || !!taken.get(y)} onChange={() => setYear(y)} />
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
              <div key={x.says} className="cy-but"><p><Phrases>{x.says}</Phrases></p><Bits className="t-meta">{x.who.map((c) => <Th key={c.id}>{shortName(c.client)}</Th>)}</Bits></div>
            ))}
            <p className="t-meta" style={{ margin: 0, lineHeight: 1.6 }}>
              <Phrases>{`คัดลอกมาให้: ${g ? 'ผู้จ่าย บริษัท ผู้ติดต่อ เบอร์ อีเมล ผู้รับผิดชอบ ที่มา หมวด บริการ และสัดส่วนของแต่ละบริษัท' : 'บริษัท ผู้ติดต่อ เบอร์ อีเมล ผู้รับผิดชอบ ที่มา หมวด และบริการ'} ไม่คัดลอก: ขั้นตอน เอกสาร ใบเสนอราคา การชำระ แผน ค่าใช้จ่ายของงาน ยอดคาดการณ์ หรือผลการขาย`}</Phrases>
            </p>
          </>
        )}
        {why && <p role="alert" className="t-warn" style={{ margin: 0 }}>{why}</p>}
        <DialogActions>
          <button type="button" className="quiet" onClick={close}>ยกเลิก</button>
          <button type="submit" className="btn pri" disabled={!!why || !sel}>{CYCLE_LABEL}</button>
        </DialogActions>
      </form>
    </Modal>
  );
}
