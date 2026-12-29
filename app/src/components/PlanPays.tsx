import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state';
import { isoTh, todayISO } from '../lib/format';
import { HOW_TH, dealMoney, fmtMoney, parseAmount, type Deal, type LineView, type PayHow } from '../lib/sales';
import { HAND, MORE, handParts, type HandRecv } from '../lib/receipts';
import { HOWS, fixOpen, isListed, planPays, recvAfter, recvForm } from '../lib/planPays';
import { chipOf, docWord, previewOf, type ChkRow } from '../lib/payCheck';
import { overWords, type AttachEntry } from '../lib/attachPlan';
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
                  {!doc && <button type="button" className="lnk" aria-label={'แนบใบเสร็จของ ' + of} onClick={() => attach({ at: 'pay', stage: l.stage, hand: x.id })}>แนบใบเสร็จ</button>}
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
  const f = recvForm(l, of, today), x = f.of, dayOnly = f.kind === 'day';
  const [date, setDate] = useState(f.d);
  const [amt, setAmt] = useState(fmtMoney(f.amt));
  const [how, setHow] = useState<PayHow>(f.how);
  const [full, setFull] = useState<boolean | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>(dayOnly ? '.sl-datechip' : 'input.num')?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // (nothing typed: as planned, while no other money is there)
  const typed = dayOnly ? f.amt : parseAmount(amt), sum = typed ?? (typed === null && !f.others ? l.amt : 0);
  const late = date > today, ok = sum > 0 && !late;
  const after = recvAfter(l, f, sum), short = sum > 0 && !dayOnly ? after.short : 0;
  const fullOn = short > 0 && (full ?? (after.wht != null || (f.kind === 'fix' && l.line.full)));
  // Actual once saved, against the Forecast: well past it (a plan line set while a receipt counted twice), said
  // before saving (the one tap refuses it and opens this form: lib/attachPlan recvPlan)
  const mn = dealMoney(S, d), fc = mn.forecast;
  const acAfter = Math.round(((mn.acDocs || mn.hand ? mn.actual ?? 0 : 0) - (x?.amt ?? 0) + sum) * 100) / 100;
  const over = !ok || dayOnly ? ''
    : f.others && after.over ? `รวมแล้วรับ ${fmtMoney(after.got)} บาท เกินแผน ${fmtMoney(after.over)} บาท`
    : fc != null && fc > 0 && acAfter > fc * 1.05 ? `${overWords(acAfter, fc, 'Forecast')} | ตรวจยอดก่อนบันทึก ถ้ายอดแผนผิด แก้ที่ “แก้ไขแผน”`
    : '';
  const [name, about] =
    dayOnly ? ['แก้วันรับ', `${docWord(x!.doc!)} | ${fmtMoney(x!.amt)} บาท`]
    : f.kind === 'first' ? ['บันทึกรับเงิน', `แผน ${fmtMoney(l.amt)} บาท${l.due ? ' | ครบกำหนด ' + isoTh(l.due) : ''}`]
    : [x ? 'แก้เงินที่รับ' : 'รับเงินเพิ่ม', `รับแล้ว ${fmtMoney(l.got)}${l.amt > 0 ? ' จาก ' + fmtMoney(l.amt) : ''} บาท`];
  const title = `${name} ${l.code}`;
  const close = () => set({ dpPlan: '' });
  const ids = () => handParts(e.sales.pays[k] || null).map((p) => p.id);
  // `thenAttach`: the money typed here is saved first, then its receipt is picked; the dialog finds it is the receipt of that
  // money (lib/attachPlan: in its place, nothing counts twice)
  const save = (thenAttach = false) => {
    if (!ok) return;
    if (dayOnly)
      return askPay(e, { d, after: previewOf.day(S, d.id, l.stage, of, date, today), kind: 'edit', title, verb: 'แก้วันรับ', run: () => {
        if (!e.setPaidDay(d.id, l.stage, of, date)) return;
        close();
        acts.say(`${title} แล้ว`);
      } });
    const r: HandRecv = { date, amount: x ? sum : typed ?? null, how, of: x ? x.id : MORE };
    // a payment accounting checked, or money landing in a closed month: asked first
    askPay(e, { d, after: previewOf.pay(S, d.id, l.stage, r, today), kind: 'edit', title, verb: x ? 'บันทึก' : 'บันทึกรับเงิน', run: () => {
      const was = ids();
      if (x && !was.includes(x.id)) return close(), acts.say('เงินก้อนนี้ถูกลบไปแล้ว จึงไม่ได้แก้');
      const ready = e.markPaid(d.id, l.stage, { ...r, full: fullOn });
      close();
      if (thenAttach) return attach({ at: 'pay', stage: l.stage, hand: x?.id ?? ids().find((id) => !was.includes(id)) ?? HAND });
      if (ready) acts.prompt(d, 'payment');
      else acts.say(x ? `${title} แล้ว` : `บันทึกรับเงิน ${l.code} ${fmtMoney(sum)} บาทแล้ว`);
    } });
  };
  const drop = () =>
    askPay(e, {
      d, after: previewOf.unpay(S, d.id, l.stage, of, today), kind: 'delete', title: `ลบเงินที่รับ ${l.code}`, verb: 'ลบ',
      plain: `ลบเงิน ${fmtMoney(x!.amt)} บาท ที่รับ ${isoTh(x!.d)} ออกจาก ${l.code}?${f.others ? ` ยอดที่รับแล้วจะเหลือ ${fmtMoney(f.others)} บาท` : ''}`,
      run: () => {
        e.unmarkPaid(d.id, l.stage, of);
        close();
        acts.say(`ลบเงิน ${fmtMoney(x!.amt)} บาท ออกจาก ${l.code} แล้ว`);
      },
    });
  return (
    <div className="sl-rf" role="group" aria-label={title} ref={box} onKeyDown={(ev) => ev.key === 'Escape' && (ev.stopPropagation(), close())}>
      <div className="sl-rf-h"><b>{title}</b><span>{about}</span></div>
      <div className="sl-rf-g">
        <span style={labelCol}>วันที่รับ<DateChip value={date} onChange={setDate} label="วันที่รับ" /></span>
        {!dayOnly && (
          <>
            <label style={labelCol}>{f.kind === 'more' ? 'ยอดที่รับเพิ่ม (บาท)' : 'ยอดที่รับ (บาท)'}<input className="fld num" value={amt} inputMode="decimal" onChange={(ev) => setAmt(ev.target.value)} aria-invalid={!(sum > 0)} /></label>
            <SelField style={labelCol} text="วิธีชำระ" value={how} onChange={(v) => setHow(v as PayHow)} options={HOWS.map((w) => ({ v: w, label: HOW_TH[w] }))} />
          </>
        )}
      </div>
      {typed === undefined && <span className="t-bad" role="alert" style={{ fontSize: 12 }}>อ่านยอดไม่ได้ พิมพ์ตัวเลขเดียว เช่น 53,500</span>}
      {late && <span className="t-bad" role="alert" style={{ fontSize: 12 }}>วันที่รับต้องไม่เกินวันนี้</span>}
      {over && <span className="t-warn" role="status" style={{ fontSize: 12 }}>{over}</span>}
      {short > 0 && (
        <div className="sl-rf-short">
          <p>{f.others ? 'รวมแล้วยังขาด' : 'รับน้อยกว่าแผน'} {fmtMoney(short)} บาท{after.wht ? ` | เท่ากับหัก ณ ที่จ่าย ${after.wht}% ของ ${fmtMoney(Math.round(l.amt / 1.07))} (ก่อน VAT)` : ''}</p>
          <label className="hv-tx"><input type="radio" name={'rs-' + l.stage} checked={fullOn} onChange={() => setFull(true)} /> ถือว่ารับครบงวดนี้</label>
          <label className="hv-tx"><input type="radio" name={'rs-' + l.stage} checked={!fullOn} onChange={() => setFull(false)} /> ยังค้าง {fmtMoney(short)} บาท</label>
        </div>
      )}
      <div className="sl-rf-a">
        {/* (the only payment of an installment is cancelled from its row) */}
        {x && !dayOnly && isListed(l) ? (
          <button type="button" className="quiet sl-rf-del" onClick={drop}>ลบเงินก้อนนี้</button>
        ) : !dayOnly && (
          <span className="sl-rf-tip">
            มีใบเสร็จ? <button type="button" className="lnk" disabled={!ok} onClick={() => save(true)}>บันทึกแล้วแนบใบเสร็จ</button>
          </span>
        )}
        <button type="button" className="quiet" onClick={close}>ยกเลิก</button>
        <button type="button" className="btn pri" disabled={!ok} onClick={() => save()}>{x ? 'บันทึก' : 'บันทึกรับเงิน'}</button>
      </div>
    </div>
  );
}
