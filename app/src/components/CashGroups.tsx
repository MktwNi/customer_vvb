import type { ReactNode } from 'react';
import { fmtMoney } from '../lib/sales';
import { canConfirm, canReturn, canUndo, chipOf, isSelf, type ChkRow } from '../lib/payCheck';
import { Bits, SubBits } from './Bits';
import { Th } from './Th';

/**
 * A list of Cashflow told in groups: the lines of ตรวจรับเงิน (MonthCheck.tsx) and of ตรวจเงินออก (ExpCash.tsx), one kind of
 * money after the other in a month, one month after the other in a year. It is one plain register on the card of the
 * figures, as a printed ledger: the columns named once, over each group a dark line, its name and its sum, then a line of
 * words a row. No band of colour (owner, 29 Dec 2569: "ไม่ชอบที่คั่นด้วยสีแบบนี้เลย") and nothing of the kit that looks
 * generated ("ไม่เอาเหมือน ai มาๆเลยครับ"): no card a group, no letter circles, tags, pills or grey boxes in a row. What a row
 * leaves out it says when pointed at, and the job's own page has it in words. `phone`: the same lines one under another, on
 * a phone and wherever the columns have no room (tabs/SalesCash.tsx).
 */
const m0 = (n: number) => fmtMoney(Math.round(n * 100) / 100) || '0';

/** Words of a row, and what they say more of when pointed at. */
export interface Say { w: string; tip?: string }
export interface CashRow {
  key: string;
  /** its box to tick */
  tick?: ReactNode;
  /** whose it is (the tip: the whole name, หมวด), what opens the job (a job that is gone has nothing to open) */
  name: Say; open?: () => void;
  /** after the name, small: the job's services, and its quotation's number where there is room for it */
  svc?: string; no?: string;
  /** under the name, only what is out of the ordinary */
  under?: string[];
  /** the installment ("งวด 1/2"), or what the money was spent on, with the note of its bill */
  what: Say & { sub?: string };
  /** `tip`: what the amount is (รวม VAT, บันทึกเอง) */
  amt: number; amtTip?: string;
  day: Say;
  /** who recorded it or looks after its job; `is`: which of the two, for a reader where no column says it */
  who?: Say & { is: string };
  file?: ReactNode;
  /** how it stands, and what this account may do with it */
  state: Say & { k?: 'ok' | 'warn' | 'bad' | 'mute' };
  acts?: ReactNode;
  note?: ReactNode;
}
export interface CashGroup {
  key: string;
  name: string;
  /** how many it holds, in words */
  count: string;
  sum: number;
  /** what is to be known with the sum */
  right?: string;
  rows: CashRow[];
}

/** The words of the box that ticks every line. */
export const TICK_ALL = 'เลือกทุกรายการที่รอตรวจ';

const Name = ({ r, side }: { r: CashRow; side: (string | undefined)[] }) => (
  <>
    {r.open ? <button type="button" className="cg-b hv-tx co-name dense" onClick={r.open} title={r.name.tip}>{r.name.w}</button> : <span className="cg-b co-name dense">{r.name.w}</span>}
    {side.some(Boolean) && <span className="cg-sv"><SubBits w={side} /></span>}
  </>
);
const State = ({ r }: { r: CashRow }) => (
  <span className="cg-st">
    {r.state.w && <span className={'cg-w' + (r.state.k ? ' ' + r.state.k : '')} title={r.state.tip}>{r.state.w}</span>}
    {r.acts && <span className="cg-a">{r.acts}</span>}
  </span>
);
const Sum = ({ n }: { n: number }) => <span className="sl-s-sum"><span className="sr-only">รวม </span>{m0(n)}<span className="sr-only"> บาท</span></span>;

/** `names`: the columns that are not the same for both sides. `by`: the id of the card's title. `all`: the box that ticks
 *  every line. */
export function CashGroups({ names, groups, phone, all, by, cls = '' }: { names: { what: string; who: string; file: string }; groups: CashGroup[]; phone: boolean; all?: ReactNode; by: string; cls?: string }) {
  if (!groups.length) return null;
  if (phone) return (
    <div className="cg cg-ph">
      {all && <div className="cg-all">{all}<span aria-hidden="true">{TICK_ALL}</span></div>}
      {groups.map((g) => (
        <section key={g.key} className="cg-g" aria-labelledby={'cg-' + g.key}>
          <div className="cg-h">
            <h4 className="sl-sec-name" id={'cg-' + g.key}>{g.name}</h4>
            <Sum n={g.sum} />
            <span className="cg-hw"><SubBits w={[g.count, g.right]} /></span>
          </div>
          {g.rows.map((r) => (
            <div key={r.key} className="cg-m">
              <div className="cg-m1"><span className="cg-nm"><Name r={r} side={[r.svc]} /></span><span className="cf-amt">{m0(r.amt)}</span></div>
              <div className="cg-m2">
                <Bits>
                  <Th>{r.what.w}</Th>
                  {r.what.sub && <Th>{r.what.sub}</Th>}
                  {r.day.w}
                  {r.who && <span><span className="sr-only">{r.who.is} </span><Th>{r.who.w}</Th></span>}
                  {r.file}
                </Bits>
              </div>
              {!!r.under?.length && <div className="cg-m2"><SubBits w={r.under} /></div>}
              {r.note}
              <div className="cg-m3">{r.tick}<State r={r} /></div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
  return (
    <table className={'cg' + cls} aria-labelledby={by}>
      <colgroup>{['cb', 'nm', 'what', 'amt', 'day', 'who', 'file', 'st'].map((c) => <col key={c} className={'c-' + c} />)}</colgroup>
      <thead>
        <tr>
          <td>{all}</td>
          <th scope="col">ลูกค้า</th><th scope="col">{names.what}</th><th scope="col" className="r">ยอด (บาท)</th><th scope="col">วันที่</th><th scope="col">{names.who}</th><th scope="col">{names.file}</th><th scope="col">สถานะ</th>
        </tr>
      </thead>
      {groups.map((g) => (
        <tbody key={g.key} aria-labelledby={'cg-' + g.key}>
          <tr className="cg-h">
            <td colSpan={3}><h4 className="sl-sec-name" id={'cg-' + g.key}>{g.name}</h4> <span className="sl-s-n">{g.count}</span></td>
            <td className="r"><Sum n={g.sum} /></td>
            <td colSpan={4}>{g.right && <SubBits w={[g.right]} />}</td>
          </tr>
          {g.rows.map((r) => [
            <tr key={r.key} className="cg-r">
              <td>{r.tick}</td>
              <td className="cg-nm"><Name r={r} side={[r.svc, r.no]} />{!!r.under?.length && <span className="cg-u"><SubBits w={r.under} /></span>}</td>
              <td className="cg-2" title={r.what.tip}><Th>{r.what.w.replace(/^งวด /, '')}</Th>{r.what.sub && <span className="cg-u"><Th>{r.what.sub}</Th></span>}</td>
              <td className="r cf-amt" title={r.amtTip}>{m0(r.amt)}</td>
              <td title={r.day.tip}>{r.day.w}</td>
              <td className="cg-2" title={r.who?.tip}>{r.who && <Th>{r.who.w}</Th>}</td>
              <td>{r.file}</td>
              <td><State r={r} /></td>
            </tr>,
            r.note && <tr key={r.key + '-n'} className="cg-x"><td /><td colSpan={7}>{r.note}</td></tr>,
          ])}
        </tbody>
      ))}
    </table>
  );
}

// ------------------------------------------------------------------ what both sides say of a check

/** How a checked line stands, in plain words of their colour; who checked it and when in the tip. `since`: the first month
 *  that is checked. */
export function checkState(r: ChkRow, since: string): CashRow['state'] {
  const c = chipOf(r);
  if (!c) return { w: 'ก่อนเริ่มตรวจ', k: 'mute', tip: `เงินก่อน ${since} ไม่ต้องตรวจ` };
  if (r.kind === 'orphan') return { w: c.word, tip: c.meta && 'ตรวจโดย ' + c.meta };
  if (r.state === 'ok') return { w: c.word, k: 'ok', tip: c.meta && 'ตรวจโดย ' + c.meta };
  if (r.state === 'back') return { w: c.word, k: 'warn', tip: c.meta && 'ส่งกลับโดย ' + c.meta };
  return { w: c.word, tip: c.meta };
}

/** What an account that checks may do with a line: confirm it, send it back, undo its own check, acknowledge one that was
 *  cancelled; a line of its own is another person's to check. */
export function checkActs(r: ChkRow, me: string, on: { check: () => void; back: () => void; undo: () => void; ack: () => void }): ReactNode {
  if (r.kind === 'orphan') return <button type="button" className="btn xs" onClick={on.ack}>รับทราบ</button>;
  if (r.kind !== 'got' || r.state === 'none') return null;
  if (r.state !== 'ok' && isSelf(r, me)) return <span className="cg-w mute" title="คุณบันทึกรายการนี้เอง">ให้คนอื่นตรวจ</span>;
  const ok = canConfirm(r, me), back = canReturn(r, me), undo = r.state === 'ok' && canUndo(r.rec, me, Date.now());
  return ok || back || undo ? (
    <>
      {ok && <button type="button" className="btn xs" onClick={on.check}>ตรวจแล้ว</button>}
      {back && <button type="button" className="lnk" onClick={on.back}>ส่งกลับแก้ไข</button>}
      {undo && <button type="button" className="lnk" onClick={on.undo}>เลิกทำ</button>}
    </>
  ) : null;
}

/** The note under a line (lib/payCheck noteOf, lib/expenseMoney expNoteOf) as a line of text. What is to be fixed, as the
 *  accountant wrote it (from whom and to whom in the tip, `fix` opens the job for whoever fixes it); what changed after a
 *  check; who had checked a line that is cancelled (its status says that it is). */
export function cashNote(r: ChkRow, note: { head: string; body: string } | null, fix?: () => void): ReactNode {
  if (!note) return null;
  const [head, ...rest] = note.head.split(' | ');
  if (r.kind === 'got' && r.state === 'back') return (
    <p className="cg-note" title={note.head}>
      <span className="cg-w">{head.replace(/ จาก .*/, '')}</span> <q>{note.body}</q>
      {fix && <> <button type="button" className="lnk" onClick={fix}>เปิดงานเพื่อแก้ไข</button></>}
    </p>
  );
  return (
    <p className="cg-note">
      {r.kind !== 'orphan' && <><span className="cg-w">{head}</span> </>}
      <SubBits w={[...rest, note.body]} />
    </p>
  );
}
