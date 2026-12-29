import { useEffect, useId, useRef, useState } from 'react';
import { useApp } from '../state';
import { isoTh, todayISO } from '../lib/format';
import { HOW_TH, dealMoney, dealResult, fmtMoney, planOf, type Deal, type LineView, type PayHow } from '../lib/sales';
import { HAND, MORE, handParts, type HandRecv } from '../lib/receipts';
import { HOWS, asShown, fixOpen, isListed, planPays, recvNow, sameRecv, type RecvTyped } from '../lib/planPays';
import { chipOf, docWord, previewOf, type ChkRow } from '../lib/payCheck';
import type { AttachEntry } from '../lib/attachPlan';
import { Bits } from './Bits';
import { DateChip } from './DateChip';
import { openDocFile } from './DocAttach';
import { PayNote, askPay } from './PayChk';
import { useSalesActs } from './SalesToast';
import { SelField } from './Select';
import { labelCol } from './ui';

type Attach = (entry: AttachEntry) => void;

/** The payments of an installment paid more than once, or in part, under its row on the plan card: each on the day it came in,
 *  with its document or the way it came, and accounting's check. `form`: the form open at this installment, null none (''
 *  new money, else the payment put right). `acts`: this account may change them. */
export function PlanPays({ d, l, rows, form, acts, attach }: { d: Deal; l: LineView; rows: ChkRow[]; form: string | null; acts: boolean; attach: Attach }) {
  const { engine: e, set } = useApp();
  const pays = planPays(l, rows);
  if (!pays.length) return null;
  // (a document's day is on the document, and on its step)
  const docDays = e.can('docs.up') && e.canDeal('edit.deal', d);
  return (
    <div className="c-pays" role="cell">
      <ul className="sl-pays" aria-label={'เงินที่รับของ ' + l.code}>
        {pays.map((x) => {
          const doc = x.doc, c = x.chk && chipOf(x.chk), of = `${fmtMoney(x.amt)} บาท รับ ${isoTh(x.d)}`;
          return (
            <li key={x.id}>
              <b className="p-amt">{fmtMoney(x.amt)}</b>
              <span className="p-day">รับ {isoTh(x.d)}</span>
              <Bits className="p-by">
                {doc ? <button type="button" className="lnk" title="เปิดไฟล์" onClick={() => openDocFile(e, doc)}>{docWord(doc)}</button> : x.hand?.how ? HOW_TH[x.hand.how] : 'บันทึกเอง'}
                {/* (sent back, or changed since: the note under it says who and when) */}
                {c && c.word + (x.chk!.state === 'ok' ? ' ' + c.meta : '')}
              </Bits>
              {acts && form == null && (!doc || x.hand || docDays) && (
                <span className="p-acts">
                  {!doc && e.can('docs.up') && <button type="button" className="lnk" aria-label={'แนบใบเสร็จของ ' + of} onClick={() => attach({ at: 'pay', stage: l.stage, hand: x.id })}>แนบใบเสร็จ</button>}
                  <button type="button" className="lnk" aria-label={(doc ? 'แก้วันรับของ ' : 'แก้ไข ') + of} onClick={() => set({ dpPlan: fixOpen(l.stage, x.id) })}>{doc ? 'แก้วันรับ' : 'แก้ไข'}</button>
                </span>
              )}
              {x.end && <PayNote r={x.chk} />}
              {form === x.id && <RecvForm key={doc ? 'day' : 'fix'} d={d} l={l} of={x.id} attach={attach} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Money received at an installment, recorded by hand: the first (as planned unless typed otherwise), one more beside what came
 * in before, or one of them put right (`of`: its id); of a payment with its document only the day. What the installment then
 * lacks is counted complete (pre-chosen when it matches withholding tax) or stays owed.
 */
export function RecvForm({ d, l, of, attach }: { d: Deal; l: LineView; of: string; attach: Attach }) {
  const { engine: e, set } = useApp();
  const acts = useSalesActs();
  const S = e.sales, k = `${d.id}/${l.stage}`, today = todayISO();
  const [t, setT] = useState<RecvTyped>({});
  const f = recvNow(l, of, t, dealMoney(S, d), today), x = f.of, dayOnly = f.kind === 'day';
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>(dayOnly ? '.sl-datechip' : 'input.num')?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [name, about] =
    dayOnly ? ['แก้วันรับ', `${docWord(x!.doc!)} | ${fmtMoney(x!.amt)} บาท`]
    : f.kind === 'first' ? ['บันทึกรับเงิน', `แผน ${fmtMoney(l.amt)} บาท${l.due ? ' | ครบกำหนด ' + isoTh(l.due) : ''}`]
    : [x ? 'แก้เงินที่รับ' : 'รับเงินเพิ่ม', `รับแล้ว ${fmtMoney(l.got)}${l.amt > 0 ? ' จาก ' + fmtMoney(l.amt) : ''} บาท`];
  const title = `${name} ${l.code}`;
  /** The form goes, and with it the keyboard's place: that is then on the buttons that come back there. */
  const close = () => {
    const it = box.current?.closest('li'), row = box.current?.closest('[role=row]');
    set({ dpPlan: '' });
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const b = (it?.isConnected && it.querySelector<HTMLElement>('.p-acts button:last-child')) || row?.querySelector<HTMLElement>('.sl-pk-b button') || row?.querySelector<HTMLElement>('.p-acts button');
      b?.focus();
    });
  };
  const ids = () => handParts(e.sales.pays[k] || null).map((p) => p.id);
  /** The installment as it is at this moment: a question may have come since the button was pressed, and the team works on. */
  const lineNow = () => (dealResult(e.sales, d) === 'YES' ? planOf(e.sales, d, today)?.lines.find((y) => y.stage === l.stage && y.status !== 'off') : undefined);
  /** Whether the form still shows what is saved; else nothing is written, and it says why. */
  const still = () => {
    const now = lineNow();
    if (!now) return close(), acts.say(`${l.code} เพิ่งมีคนแก้ จึงไม่ได้บันทึก`), false;
    if (x && !now.receipts.some((y) => y.id === x.id)) return close(), acts.say('เงินก้อนนี้ถูกลบไปแล้ว จึงไม่ได้แก้'), false;
    if (sameRecv(recvNow(now, of, t, dealMoney(e.sales, d), today), f)) return true;
    return acts.say(`${l.code} เพิ่งมีคนแก้ ตรวจยอดแล้วบันทึกอีกครั้ง`, { ms: 6000 }), false;
  };
  // `thenAttach`: the money typed here is saved first, then its receipt is picked; the dialog finds it is the receipt of that
  // money (lib/attachPlan: in its place, nothing counts twice)
  const save = (thenAttach = false) => {
    if (!f.ok) return;
    if (dayOnly)
      return askPay(e, { d, after: previewOf.day(S, d.id, l.stage, of, f.date, today), kind: 'edit', title, verb: 'แก้วันรับ', run: () => {
        if (!still()) return;
        if (!e.setPaidDay(d.id, l.stage, of, f.date)) return acts.unsaved();
        close();
        acts.say(`${title} แล้ว`);
      } });
    const r: HandRecv = { date: f.date, amount: f.sum, how: f.how, of: x ? x.id : MORE };
    // a payment accounting checked, or money landing in a closed month: asked first
    askPay(e, { d, after: previewOf.pay(S, d.id, l.stage, r, today), kind: 'edit', title, verb: x ? 'บันทึก' : 'บันทึกรับเงิน', run: () => {
      if (!still()) return;
      const was = e.sales.pays[k], had = ids();
      const ready = e.markPaid(d.id, l.stage, { ...r, full: f.full });
      if (e.sales.pays[k] === was) return acts.unsaved();
      close();
      if (thenAttach) return attach({ at: 'pay', stage: l.stage, hand: x?.id ?? ids().find((id) => !had.includes(id)) ?? HAND });
      if (ready) acts.prompt(d, 'payment');
      else acts.say(x ? `${title} แล้ว` : `บันทึกรับเงิน ${l.code} ${fmtMoney(f.sum)} บาทแล้ว`);
    } });
  };
  const drop = () =>
    askPay(e, {
      d, after: previewOf.unpay(S, d.id, l.stage, of, today), kind: 'delete', title: `ลบเงินที่รับ ${l.code}`, verb: 'ลบ',
      plain: `ลบเงิน ${fmtMoney(x!.amt)} บาท ที่รับ ${isoTh(x!.d)} ออกจาก ${l.code}?${f.others ? ` ยอดที่รับแล้วจะเหลือ ${fmtMoney(f.others)} บาท` : ''}`,
      run: () => {
        const other = asShown(lineNow(), x!), was = e.sales.pays[k];
        if (other) return close(), acts.say(other);
        e.unmarkPaid(d.id, l.stage, of);
        if (e.sales.pays[k] === was) return acts.unsaved();
        close();
        acts.say(`ลบเงิน ${fmtMoney(x!.amt)} บาท ออกจาก ${l.code} แล้ว`);
      },
    });
  // (what is said of the amount: more than one of them may show at once)
  const id = useId(), says = [f.bad && 'bad', f.over && 'over', f.short > 0 && 'short'].filter(Boolean).map((x) => id + x).join(' ');
  const choose = (on: boolean) => () => setT((y) => ({ ...y, full: { on, short: f.short } }));
  return (
    <div className="sl-rf" role="group" aria-label={title} ref={box} onKeyDown={(ev) => ev.key === 'Escape' && (ev.stopPropagation(), close())}>
      <div className="sl-rf-h"><b>{title}</b><span>{about}</span></div>
      <div className="sl-rf-g">
        <span style={labelCol}>วันที่รับ<DateChip value={f.date} onChange={(date) => setT((y) => ({ ...y, date }))} label="วันที่รับ" /></span>
        {!dayOnly && (
          <>
            <label style={labelCol}>{f.kind === 'more' ? 'ยอดที่รับเพิ่ม (บาท)' : 'ยอดที่รับ (บาท)'}<input className="fld num" value={f.text} inputMode="decimal" onChange={(ev) => setT((y) => ({ ...y, amt: ev.target.value }))} aria-invalid={!!f.bad} aria-describedby={says || undefined} /></label>
            <SelField style={labelCol} text="วิธีชำระ" value={f.how} onChange={(v) => setT((y) => ({ ...y, how: v as PayHow }))} options={HOWS.map((w) => ({ v: w, label: HOW_TH[w] }))} />
          </>
        )}
      </div>
      {f.bad && <span className="t-bad" role="alert" id={id + 'bad'} style={{ fontSize: 12 }}>{f.bad}</span>}
      {f.late && <span className="t-bad" role="alert" style={{ fontSize: 12 }}>วันที่รับต้องไม่เกินวันนี้</span>}
      {f.over && <span className="t-warn" role="status" id={id + 'over'} style={{ fontSize: 12 }}>{f.over}</span>}
      {f.short > 0 && (
        <div className="sl-rf-short">
          <p role="status" id={id + 'short'}>{f.others ? 'รวมแล้วยังขาด' : 'รับน้อยกว่าแผน'} {fmtMoney(f.short)} บาท{f.wht ? ` | เท่ากับหัก ณ ที่จ่าย ${f.wht}% ของ ${fmtMoney(Math.round(l.amt / 1.07))} (ก่อน VAT)` : ''}</p>
          <label className="hv-tx"><input type="radio" name={'rs-' + l.stage} checked={f.full} onChange={choose(true)} /> ถือว่ารับครบงวดนี้</label>
          <label className="hv-tx"><input type="radio" name={'rs-' + l.stage} checked={!f.full} onChange={choose(false)} /> ยังค้าง {fmtMoney(f.short)} บาท</label>
        </div>
      )}
      <div className="sl-rf-a">
        {/* (the only payment of an installment is cancelled from its row) */}
        {x && !dayOnly && isListed(l) ? (
          <button type="button" className="quiet sl-rf-del" onClick={drop}>ลบเงินก้อนนี้</button>
        ) : !dayOnly && e.can('docs.up') && (
          <span className="sl-rf-tip">
            มีใบเสร็จ? <button type="button" className="lnk" disabled={!f.ok} onClick={() => save(true)}>บันทึกแล้วแนบใบเสร็จ</button>
          </span>
        )}
        <button type="button" className="quiet" onClick={close}>ยกเลิก</button>
        <button type="button" className="btn pri" disabled={!f.ok} onClick={() => save()}>{x ? 'บันทึก' : 'บันทึกรับเงิน'}</button>
      </div>
    </div>
  );
}
