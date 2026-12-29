import { useEffect, useRef } from 'react';
import { useApp, useEngineVersion, type ToastAct } from '../state';
import { fmtN, todayISO } from '../lib/format';
import { closeReady, custStatus, dealResult, hasPlan, jointOf, jointRole, planOf, type Deal } from '../lib/sales';
import { jointCloseOf, jointLine } from '../lib/joint';
import { closePrompt, jobName } from '../lib/salesUi';
import { errText } from '../lib/teamSync';
import { docById, qtSentView } from '../lib/notify';
import { refollowIds, refollowWord, undoSentNote } from '../lib/bulk';
import { planDayLink } from '../lib/planCal';
import { recvUndoText, undoReceive } from '../lib/attachPlan';
import { lastOpen } from '../lib/planPays';
import { handParts } from '../lib/receipts';
import { keptLine, recontactOf } from '../lib/recontact';
import { CloseJob } from './CloseJob';
import { CycleDialog } from './CycleDialog';
import { WonDialog } from './WonDocs';
import { missingN } from '../lib/wonDocs';
import { ST_WORD } from '../lib/custStatus';
import { movedSays, standingOf, undoneSays, type Standing } from '../lib/statusPick';
import { leftBy, waitLink } from '../lib/waitList';

/**
 * What the Sales Tracker's own actions say, and closing a job (tracker spec §1): the table, the phone
 * cards, the deal panel and the attach dialog all go through these, so a job closes the same way
 * everywhere and the closing prompt follows only this user's own actions (a teammate's change never asks).
 */
export function useSalesActs() {
  const { engine: e, set } = useApp();
  /** One message at the bottom; `ms` 0 = it stays until acted on. */
  const say = (text: string, o: { acts?: ToastAct[]; ms?: number } = {}) => set((s) => ({ slToast: { text, acts: o.acts, ms: o.ms ?? 4000, n: (s.slToast?.n || 0) + 1 } }));
  /** One more button on the message that is up (none up: nothing). */
  const more = (a: ToastAct) => set((s) => (s.slToast ? { slToast: { ...s.slToast, acts: [...(s.slToast.acts || []), a] } } : {}));
  /** Is the customer not as they stood when saving was pressed (`at`)? Accounting's question may come between the two, and
   *  the team works on meanwhile: then it says so, and nothing is to be written. */
  const moved = (id: string, at: Standing) => {
    const today = todayISO(), says = movedSays(at, standingOf(e.sales, id, today), today);
    if (says) say(`ยังไม่ได้บันทึก | ${says}`, { ms: 9000 });
    return !!says;
  };
  /** Nothing was saved (a right taken away since the question was opened): it says so, never nothing. */
  const unsaved = () => say(e.teamNote || 'ยังไม่ได้บันทึก ลองใหม่อีกครั้ง', { ms: 6000 });
  /** "รับชำระครบทุกงวดแล้ว ปิดงาน X เลยไหม?" with ปิดงาน / ไว้ก่อน; the deal's panel asks in its closing card too.
   *  A joint quotation is named by its payer and its quotation, with its companies: they close as one (its ปิดงาน
   *  opens the joint dialog), as the message after closing says. */
  const prompt = (d: Deal, via: 'result' | 'payment') => {
    const g = jointRole(e.sales, d) === 'header' ? jointOf(e.sales, d) : null;
    const open = g ? g.members.filter((x) => x.deal.jobStatus === 'open').length : 0;
    const name = g ? `${jointLine(e.sales, g, true)}${open ? ` และ ${fmtN(open)} บริษัท` : ''}` : jobName(d);
    say(closePrompt(e.sales, d, name, via), { ms: 0, acts: [{ label: 'ปิดงาน', act: 'close', deal: d.id, primary: true }, { label: 'ไว้ก่อน', act: 'dismiss' }] });
    set({ slPrompt: d.id });
  };
  /** After this user's own change: ask to close when it just made the deal ready, else say `done`. A
   *  company of a joint quotation is never asked about on its own: it closes with the whole quotation. */
  const after = (d: Deal, wasReady: boolean, via: 'result' | 'payment', done = '') => {
    if (!wasReady && d.jobStatus === 'open' && jointRole(e.sales, d) !== 'member' && closeReady(e.sales, d, todayISO())) prompt(d, via);
    else if (done) say(done);
  };
  /** The result was just saved: NO (or a won deal with nothing left to receive) asks to close; a win
   *  without a plan offers to set one up; a win with a plan says its due dates now count from today. `keep`: the message
   *  that is up has a way back ("เลิกทำ"), so it stays under the dialog of missing papers, for when that is closed. */
  const afterResult = (d: Deal, wasReady: boolean, keep = false) => {
    const today = todayISO(), r = dealResult(e.sales, d);
    // a company in a joint quotation has no plan of its own (the payer pays the whole quotation), and closes
    // with the whole quotation: never on its own, so it is not asked about
    if (jointRole(e.sales, d) === 'member') return r === 'YES' || r === 'NO' ? say(`${r === 'YES' ? 'ได้งานแล้ว' : 'บันทึกว่าไม่ได้งานแล้ว'} | ปิดงานพร้อมกันทั้งใบเสนอราคาร่วม`) : undefined;
    if (!wasReady && d.jobStatus === 'open' && closeReady(e.sales, d, today)) return prompt(d, 'result');
    if (r !== 'YES') return;
    // a win that lacks a document (lib/wonDocs.ts): what is missing, and an appointment to collect it
    if (missingN(e.wonDocsOf(d))) return set(keep ? { wonDlg: d.id } : { wonDlg: d.id, slToast: null });
    if (!hasPlan(e.sales, d.id)) {
      if (!e.canDeal('edit.pay', d)) return;
      say('ได้งานแล้ว ตั้งแผนชำระเลยไหม? (ผลการขายยังไม่ใช่การปิดงาน)', { ms: 0, acts: [{ label: 'ตั้งแผนชำระ', act: 'plan', deal: d.id, primary: true }, { label: 'ไว้ก่อน', act: 'dismiss' }] });
    } else say(`ได้งานแล้ว | แผนชำระ ${planOf(e.sales, d, today)?.n} งวดเริ่มนับวันครบกำหนดจากวันนี้`);
  };
  /** Close a job (the ปิดงาน action). A joint quotation always asks, from its header or any of its companies: it
   *  closes as one (components/JointQt.tsx JointClose). A single job: components/CloseJob.tsx. */
  const close = (id: string) => {
    const d = e.sales.deals[id];
    if (!d || !e.canDeal('edit.deal', d)) return;
    const hid = jointCloseOf(e.sales, d);
    if (hid) return set({ jqDlg: { k: 'close', hid }, slPrompt: null, slToast: null });
    set({ slConfirm: id, slPrompt: null, slToast: null });
  };
  /** Move the job to the ปิดงาน tab; `keep`: the day to be reminded of its next one ('' none). Nothing is written over what
   *  somebody has done with it while the question was open: put into a joint quotation, it closes with all of it (`close`). */
  const closeNow = (id: string, keep = '') => {
    const d = e.sales.deals[id], was = d?.jobStatus, hid = was === 'open' ? jointCloseOf(e.sales, d) : '';
    if (hid) {
      set({ slConfirm: null, slPrompt: null, jqDlg: { k: 'close', hid } });
      return say(`ยังไม่ได้ปิดงาน | ${jobName(d)} อยู่ในใบเสนอราคาร่วมแล้ว ซึ่งปิดพร้อมกันทั้งใบ`, { ms: 9000 });
    }
    if (was === 'open' && e.canDeal('edit.deal', d)) e.updateDeal(id, keep ? { jobStatus: 'closed', recontact: keep } : { jobStatus: 'closed' });
    if (was !== 'open' || e.sales.deals[id].jobStatus !== 'closed') {
      set({ slConfirm: null, slPrompt: null });
      return say(!d ? 'งานนี้ถูกลบไปแล้ว' : was !== 'open' ? `${jobName(d)} ถูกปิดไปแล้ว` : e.teamNote || 'บัญชีนี้แก้งานนี้ไม่ได้ จึงปิดไม่ได้', { ms: 6000 });
    }
    set((s) => {
      const open = { ...s.slOpen };
      delete open[id];
      return {
        slOpen: open, slPrompt: null, slConfirm: null,
        deal: s.deal === id ? null : s.deal,
        slEdit: s.slEdit?.id === id ? null : s.slEdit,
        slToast: { text: `ย้าย ${jobName(d)} ไปแท็บปิดงานแล้ว` + (keep ? ` | ${keptLine(keep)}` : ''), ms: 8000, n: (s.slToast?.n || 0) + 1, acts: [{ label: 'ดูแท็บปิดงาน', act: 'closedTab', primary: true }, { label: 'เลิกทำ', act: 'undo', deal: id, day: keep }] },
      };
    });
  };
  return { say, more, moved, unsaved, prompt, after, afterResult, close, closeNow };
}

/**
 * The bottom message (a polite live region, so it is read out) and the question asked before closing a
 * job that is not finished. Mounted once, beside the deal panel, so both the table and the panel use it.
 */
export function SalesMessages() {
  const { engine: e, ui, set, go } = useApp();
  useEngineVersion();
  const acts = useSalesActs();
  const t = ui.slToast;
  const box = useRef<HTMLDivElement>(null);
  // what the team script did about a quotation this account just attached or edited: who was mailed, or why
  // nobody was (a question waiting at the bottom keeps its place: the bell has it too)
  const fresh = e.qtFresh;
  useEffect(() => {
    if (!fresh) return;
    const doc = docById(e.sales, fresh.id), o = doc && e.qtSentFor(doc);
    if (!doc || !o || (ui.slToast && !ui.slToast.ms)) return;
    const ctx = e.qtSentCtx(), admin = ctx.admin;
    const w = qtSentView(o, ctx);
    acts.say(`${doc.docNo || 'ใบเสนอราคา'} | ${w.text}`, { ms: 9000, ...(w.fix && admin ? { acts: [{ label: w.fix === 'checker' ? 'ตั้งผู้ตรวจ' : 'ดูการแจ้งเตือน', act: 'notify' as const }, { label: 'ปิด', act: 'dismiss' as const }] } : {}) });
  }, [fresh?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  // a message goes after its time unless the pointer or the keyboard is on it (then when it leaves). Asked
  // of the message itself at each tick: a flag set on mouseenter / focus would stay set when the message is
  // removed under the pointer (its link clicked: ดูบริษัทที่ติดตาม, ดูตารางปี …), and hold every later one.
  // (its time begins once the dialog of missing papers over it is closed: afterResult)
  const under = !!ui.wonDlg;
  useEffect(() => {
    if (!t || !t.ms || under) return;
    const n = t.n;
    const h = setInterval(() => !box.current?.matches(':hover, :focus-within') && set((s) => (s.slToast?.n === n ? { slToast: null } : {})), t.ms);
    return () => clearInterval(h);
  }, [t?.n, under]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (a: ToastAct) => {
    if (a.act === 'close' && a.deal) return acts.close(a.deal);
    if (a.act === 'closedTab') return go('sales', { slView: 'closed', slToast: null });
    // the search page's bulk actions: where the companies went
    // (บริษัทที่ติดตาม, first on the ติดตาม page: tabs/TrackFollow.tsx, id track-watch; a day of แผนติดต่อ with
    // every customer and type shown, lib/planCal.ts planDayLink)
    if (a.act === 'goTrack') {
      go('track', { slToast: null, sel: null });
      return void requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('track-watch')?.scrollIntoView({ block: 'start' })));
    }
    // a bulk unfollow taken back (BulkBar): exactly the ids it took off go back on the list (lib/bulk.ts refollowIds)
    if (a.act === 'refollow' && a.ids) return acts.say(refollowWord(refollowIds(e, a.ids)), { ms: 4000 });
    // a send just made, taken back (engine.undoSent: within 10 minutes, rows nobody has worked on since)
    if (a.act === 'sendUndo' && a.k) return acts.say(undoSentNote(e.undoSent(a.k)), { ms: 6000 });
    if (a.act === 'goWait') {
      const today = todayISO(), id = a.deal || '';
      return go('sales', { ...waitLink(today, a.day), ...(leftBy(e.sales, id, ui.slF, today, e.contactHay) && { slF: ui.slF }), slWaitAt: id, last: { ...ui.last, deal: id }, slToast: null, sel: null, deal: null });
    }
    if (a.act === 'goSales') return go('sales', { slView: 'table', ...(a.year ? { slYear: a.year } : {}), slToast: null, sel: null });
    if (a.act === 'goPlan') return go('plan', { ...(a.day ? planDayLink(a.day) : {}), slToast: null, sel: null });
    if (a.act === 'plan' && a.deal) return set({ deal: a.deal, dpPlan: 'edit', slToast: null });
    // nobody could be told about a quotation: the admin's page says why, and who checks
    if (a.act === 'notify') return go('users', { usersSec: 'notify', slToast: null, deal: null });
    // a quotation check taken back (the script allows it for 10 minutes, for the checker's own latest)
    if (a.act === 'qtUndo' && a.k) {
      const doc = e.sales.docs[a.k];
      set({ slToast: null });
      if (doc)
        e.qtCheck(doc, 'undo').then(
          () => acts.say(`เลิกทำแล้ว ${doc.docNo || 'ใบเสนอราคา'} กลับเป็น “รอตรวจ”`, { ms: 4000 }),
          (x) => acts.say('เลิกทำไม่สำเร็จ: ' + errText(x, 'connect'), { ms: 6000 }),
        );
      return;
    }
    // the joint quotation just closed here: back as it was (the companies' results recorded then too)
    if (a.act === 'jqUndo' && a.deal) {
      const n = e.undoCloseJoint(a.deal);
      return acts.say(n ? 'เปิดใบเสนอราคาร่วมและบริษัทที่ปิดพร้อมกันอีกครั้งแล้ว' : e.teamNote || 'ไม่มีรายการให้เปิดอีกครั้ง', { ms: n ? 3000 : 6000 });
    }
    // the month check: this account's checks just made (engine.lastPayChecks), for 10 minutes
    if (a.act === 'payUndo') {
      const n = e.lastPayChecks ? e.undoPayChecks(e.lastPayChecks.keys) : 0;
      return acts.say(n ? `เลิกทำแล้ว ${n} รายการกลับเป็น “รอตรวจ”` : 'เลิกทำได้ภายใน 10 นาทีหลังตรวจ และเฉพาะรายการที่คุณตรวจเอง', { ms: 4000 });
    }
    // the same for money out (engine.lastExpChecks)
    if (a.act === 'expUndo') {
      const n = e.lastExpChecks ? e.undoExpChecks(e.lastExpChecks.keys) : 0;
      return acts.say(n ? `เลิกทำแล้ว ${n} รายการเงินออกกลับเป็น “รอตรวจ”` : 'เลิกทำได้ภายใน 10 นาทีหลังตรวจ และเฉพาะรายการที่คุณตรวจเอง', { ms: 4000 });
    }
    // "รับเงินแล้ว (ไม่มีไฟล์)" in one tap (lib/attachPlan receiveNow): its amount and date in the plan's form,
    // or taken back as it was before (the plan the tap set up, the amount it asked for) — unless the line
    // was changed since (a teammate's correction synced in): that is never undone over
    if (a.act === 'recvEdit' && a.deal && a.k) {
      const l = planOf(e.sales, e.sales.deals[a.deal], todayISO())?.lines.find((x) => x.stage === a.k);
      return set({ deal: a.deal, dpPlan: lastOpen(l, a.k, handParts(a.recv?.after[a.k] ?? null)[0]), slToast: null });
    }
    if (a.act === 'recvUndo' && a.recv) {
      const u = a.recv, d = e.sales.deals[u.deal];
      if (!d) return set({ slToast: null });
      const r = undoReceive(e, u);
      set({ slPrompt: null });
      if (r.stale.length) return acts.say(recvUndoText(e.sales, d, u, r), { ms: 8000, acts: [{ label: 'แก้ยอด / วันที่', act: 'recvEdit', deal: u.deal, k: u.stage, recv: u }] });
      return acts.say(recvUndoText(e.sales, d, u, r), { ms: 4000 });
    }
    // a status just picked (components/StatusPick.tsx): as it was before, unless somebody has changed it since
    if (a.act === 'stUndo' && a.st) {
      const u = a.st, d = e.sales.deals[u.id], ok = e.undoCustStatus(u);
      set({ slPrompt: null });
      // (as it reads now: a contact noted since has them talked to, whatever they were before)
      return acts.say(ok ? `เลิกทำแล้ว | ${jobName(d)} ${u.from === u.to ? 'กลับเป็นแบบเดิม' : 'กลับเป็น ' + ST_WORD[custStatus(e.sales, d, todayISO())]}` : 'มีการแก้หลังจากนั้นแล้ว จึงไม่ได้ย้อนกลับ', { ms: ok ? 4000 : 6000 });
    }
    // the same of the tab Waiting (tabs/SalesWait.tsx): a contact with what came after it, a day for one customer or several
    if (a.act === 'waitUndo' && a.wait) {
      const u = a.wait, d = e.sales.deals[(u.st[0] || u.kept[0])?.id || u.act?.deal || ''], act = u.act && e.sales.acts?.[`${u.act.deal}/${u.act.id}`];
      const noted = !!act && !e.canDelAct(act), n = e.undoWait(u);
      set({ slPrompt: null });
      return acts.say(undoneSays(u, n, d ? jobName(d) : '', noted), { ms: n && !noted ? 4000 : 6000 });
    }
    // a job closed just now (closeNow): open again, unless somebody has opened it since, or set another day to be reminded on
    if (a.act === 'undo' && a.deal) {
      const d = e.sales.deals[a.deal];
      if (!d || d.jobStatus !== 'closed' || recontactOf(e.sales, d) !== (a.day || '')) return acts.say('มีการแก้หลังจากนั้นแล้ว จึงไม่ได้ย้อนกลับ', { ms: 6000 });
      if (e.canDeal('edit.deal', d)) e.updateDeal(a.deal, { jobStatus: 'open' });
      return e.sales.deals[a.deal].jobStatus === 'open' ? acts.say(`เปิดงาน ${jobName(d)} อีกครั้งแล้ว`, { ms: 3000 }) : acts.unsaved();
    }
    set({ slToast: null, slPrompt: null });
  };
  const ask = ui.slConfirm ? e.sales.deals[ui.slConfirm] : undefined;
  return (
    <>
      {/* (centred in the deal panel while it is open) */}
      <div className={'sl-live' + (ui.deal ? ' in-dp' : '')} role="status" aria-live="polite">
        {t && (
          <div className="sl-toast" key={t.n} ref={box}>
            <span>{t.text}</span>
            {t.acts?.map((a) => (
              <button key={a.label} type="button" className={a.primary ? 'p' : ''} onClick={() => run(a)}>{a.label}</button>
            ))}
            {!t.acts?.length && (
              <button type="button" className="x" aria-label="ปิดข้อความ" onClick={() => set({ slToast: null })}>×</button>
            )}
          </div>
        )}
      </div>
      {ask && <CloseJob key={ask.id} d={ask} onClose={() => set({ slConfirm: null })} />}
      {ui.wonDlg && <WonDialog key={ui.wonDlg} />}
      {ui.cycleDlg && <CycleDialog id={ui.cycleDlg} />}
    </>
  );
}
