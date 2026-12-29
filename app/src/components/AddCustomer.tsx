import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useApp, useEngineVersion, type ToastAct } from '../state';
import { beYear, jobYearOf } from '../lib/sales';
import type { Company } from '../lib/types';
import { Modal } from './Dialog';
import { Notice, labelCol } from './ui';
import { ReadOnly } from './ReadOnly';
import { SelField, type SelOpt } from './Select';
import { customersOf, jobServices, jointRole, payerDeal, type Deal } from '../lib/sales';
import { fmtN, todayISO } from '../lib/format';
import { BIG, TRACKER_MAX, followedLeftWord, followedMoreWord, movedWord, trackerCapWord, trackerNote, trackerWarn } from '../lib/bulk';
import { followRows } from '../lib/follow';
import { cardYear } from '../lib/similarCard';
import { useSalesActs } from './SalesToast';
import { SECTION_LABEL, SVC_ADD, clashSvc, clashing, jobsShown, named, rowPick, sendLine, sendState, sendTag, svcChoices, svcCommon, svcText, type SendState } from '../lib/jobs';
import { JobSvc, SvcPick } from './SvcChips';
import { OwnerPick, jobPeople } from './OwnerPick';
import { ownersFrom, ownersLine, ownersShort, type Owners } from '../lib/owners';
import { jobWord } from './DealSvc';

/** The บริการ picker's line under it: one job carries what one quotation offers. */
const SVC_HINT = 'เลือกได้หลายบริการ ถ้าเสนอในใบเสนอราคาเดียวกัน ถ้าแยกใบ ส่งทีละบริการ';
const SVC_HINT_ADD = 'เลือกได้หลายบริการ ถ้าเสนอในใบเสนอราคาเดียวกัน';
const SVC_HINT_NONE = 'ยังไม่ได้เลือก บริษัทที่มีงานปีนี้แล้วจะไม่ถูกติ๊กไว้ เพราะยังแยกไม่ได้ว่าเป็นงานใหม่หรือไม่ | เลือกบริการภายหลังได้ที่หน้ารายละเอียดของงาน';
/** The years the dialogs offer: this one, next year, and the one shown. */
const yearOpts = (year: string) => [...new Set([beYear(), String(+beYear() + 1), year])].sort().map((y) => ({ v: y, label: y }));

/** The หมวด choices with how many of the year's customers each has ("4 ราย"): a joint quotation's header is
 *  not one, its members count in the header's หมวด (where the table draws them), as the table counts them. */
function sectionOpts(e: ReturnType<typeof useApp>['engine'], year: string): SelOpt[] {
  const n = new Map<string, number>(), S = e.sales;
  customersOf(S, Object.values(S.deals).filter((d) => d.year === year)).forEach((d) => {
    const sec = payerDeal(S, d).section;
    n.set(sec, (n.get(sec) || 0) + 1);
  });
  return e.sales.cfg.sections.map((x) => ({ v: x, label: x, n: n.get(x) ? `${n.get(x)} ราย` : undefined }));
}

/** What a new job carries besides its company: หมวด, ปี, บริการ and who looks after it (nobody picked: the company's own owner,
 *  engine addDeal). */
export const jobFields = (section: string, year: string, svc: readonly string[], who: Owners): Partial<Deal> => ({
  section,
  year,
  ...(svc.length ? { service: svc.slice() } : {}),
  ...(who.resp ? { resp: who.resp, co: who.co } : {}),
});

const EMPTY = { name: '', jur: '', prov: '', ind: '', biz: '', addr: '', phone: '', email: '', web: '', contact: '', note: '' };
const RO_NOTE = 'บัญชีนี้ดูข้อมูลได้ แต่แก้ไขไม่ได้';

/**
 * Add a customer that is not in the registry (or edit one added by hand). Similar registry companies are
 * suggested first so the team doesn't create duplicates. Opened from the Sales Tracker it also starts a
 * deal; opened from a deal it links that deal to the new customer.
 */
export function AddCustomer() {
  const { engine: e, ui, set } = useApp();
  const ver = useEngineVersion();
  const a = ui.addCust!;
  const edit = a.edit != null ? e.custom[a.edit] : undefined;
  const [f, setF] = useState({ ...EMPTY, ...(edit || {}), name: edit?.name ?? a.name ?? '' });
  // the values the dialog opened with: saving an edit writes only what was changed here, so a
  // teammate's change to another field while it was open is kept
  const [init] = useState(f);
  const [section, setSection] = useState(a.section ?? e.sales.cfg.sections[0] ?? '');
  // the job's year and services (เพิ่มลูกค้า into the Sales Tracker)
  const [year, setYear] = useState(jobYearOf(ui.slYear));
  const [svc, setSvc] = useState<string[]>([]);
  // ฟอร์มแบบ A (owner, Dec 2569): one form adds a job and its customer, or the customer alone (the job part unticked)
  const canJob = !edit && !a.link && e.can('edit.deal');
  const [job, setJob] = useState(!!a.deal && canJob);
  const deal = job && canJob;
  const [who, setWho] = useState<Owners>(() => ownersFrom(e.me()));
  const [err, setErr] = useState('');
  // the four fields needed on day one first; the rest fold (open when editing, or one already has a value)
  const [moreOpen, setMoreOpen] = useState(() => !!edit && (['jur', 'prov', 'ind', 'biz', 'web', 'addr', 'note'] as const).some((k) => !!f[k]));
  const [similar, setSimilar] = useState<Company[]>([]);
  const D = e.B.D;
  const { say } = useSalesActs();
  // an account that may not add customers has no way here; should it get here anyway, nothing can be saved
  const ro = !e.can('edit.cust');
  const provs = useMemo(() => D.prov.filter(Boolean).slice().sort((x, y) => x.localeCompare(y, 'th')), [D]);
  const close = () => set({ addCust: null });
  // teammates' latest first: a customer one of them added a moment ago is then suggested below
  useEffect(() => {
    if (!edit) void e.teamSyncNow();
  }, [e, edit]);
  // the year the card is for (cardYear): the job's year in the Sales Tracker, the linked deal's year from its card; a company
  // whose jobs are all in other years is not offered for it (similarFor)
  const cardY = cardYear(a, year, a.link ? e.sales.deals[a.link]?.year : undefined);
  useEffect(() => {
    if (edit) return;
    const t = setTimeout(() => {
      const sim = e.similarFor(f.name, f.jur, cardY);
      // the registry searched by the name typed too: pick the company there, or go on and add it as new
      const ids = new Set(sim.map((c) => c.id));
      setSimilar([...sim, ...e.findCompanies(f.name).filter((c) => !ids.has(c.id))].slice(0, 6));
    }, 300);
    return () => clearTimeout(t);
  }, [f.name, f.jur, e, edit, ver, cardY]);
  const up = (k: keyof typeof EMPTY) => (ev: { target: { value: string } }) => setF({ ...f, [k]: ev.target.value });

  /** The contact typed here (name, phone, e-mail as typed; '' each when nothing was). */
  const typed = { name: f.contact.trim(), phone: f.phone.trim(), email: f.email.trim() };
  /** The deal's contact from what was typed: the person of its company with that name, else a new one in
   *  ผู้ติดต่อ with the phone and e-mail typed beside it (typed once, linked everywhere). */
  const takeContact = (dealId: string) => {
    const d = e.sales.deals[dealId];
    if (typed.name && d && e.canLink(d)) e.saveTypedContact(dealId, typed);
  };
  /** A suggested company's jobs of the year (a joint quotation's header is the payer's row for that quotation,
   *  not the company's own row) and what the services picked here make of a new one (lib/jobs.ts sendState). */
  const jobsOfCo = (c: Company) => e.dealsOf(c.id).filter((x) => x.year === year && jointRole(e.sales, x) !== 'header');
  const jobOf = () => jobFields(section, year, svc, who);
  /**
   * Use an existing company instead of adding a new one. From the Sales Tracker (`a.deal`): a new job of it, or
   * (`old`, "เปิดงาน … เดิม": the services picked are on that job) its job of the year, said in a message with the
   * picked services that job does not have; never one opened in place of a new one without saying so.
   */
  const useExisting = (c: Company, old?: Deal) => {
    if (a.link) {
      e.updateDeal(a.link, { gid: c.id });
      takeContact(a.link);
    }
    if (deal) {
      // a new row carries what was typed (a tab on an older build reads it there); a contact typed is its contact,
      // else the company's one person on record, if it has one (addDeal: never someone else than what was typed)
      const d =
        old ||
        e.addDeal(
          { gid: c.id, ...jobOf(), ...(typed.name ? { contactName: typed.name } : {}), ...(typed.phone ? { phone: typed.phone } : {}), ...(typed.email ? { email: typed.email } : {}) },
          undefined,
          typed.name ? {} : { contact: '' },
        );
      takeContact(d.id);
      if (old) {
        const has = jobServices(e.sales, old), miss = svc.filter((x) => !svcCommon([x], has).length);
        say(`เปิดงาน${has.length ? ' ' + svcText(has) + ' ' : ''}เดิมของบริษัทนี้ปี ${year} ไม่ได้เพิ่มงานใหม่${miss.length ? ` | ${svcText(miss)} ยังไม่อยู่ในงานนี้ เพิ่มได้ที่ “แก้บริการ”` : ''}`, { ms: 8000 });
      }
      set({ addCust: null, deal: d.id, slYear: year });
    } else if (a.link) set({ addCust: null });
    else set({ addCust: null, sel: c.id, dTab: 'info' });
  };
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (ro) return;
    if (!f.name.trim()) {
      setErr('กรุณาใส่ชื่อบริษัท / ลูกค้า');
      return;
    }
    if (edit) {
      e.updateCustomer(edit.id, Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== init[k as keyof typeof init])));
      close();
      return;
    }
    const id = e.addCustomer(f);
    if (a.link) {
      e.updateDeal(a.link, { gid: id });
      takeContact(a.link);
    }
    if (deal) {
      const d = e.addDeal({ gid: id, ...jobOf() });
      // the contact typed here is a person (ผู้ติดต่อ), with the phone and e-mail typed beside it, and the deal's
      // contact: typed once, linked everywhere
      takeContact(d.id);
      set({ addCust: null, deal: d.id, slYear: year });
    } else if (a.link) set({ addCust: null });
    else set({ addCust: null, sel: id, dTab: 'info' });
  };

  const nContact = deal || canJob ? 3 : 2;
  return (
    <Modal title={edit ? 'แก้ไขข้อมูลลูกค้าที่เพิ่มเอง' : deal ? 'เพิ่มงานขาย' : 'เพิ่มลูกค้า'} onClose={close} width={640}>
      <form onSubmit={submit} className="ac-form">
        {ro && <Notice kind="info">{RO_NOTE}</Notice>}
        <ReadOnly ro={ro}>
          {/* ฟอร์มแบบ A (owner, Dec 2569, GOV.UK's pattern for tools used every day): one page in titled parts */}
          <section className="ac-sec" aria-labelledby="ac-s1">
            <h3 id="ac-s1" className="ac-h"><b aria-hidden="true">1</b>ลูกค้าคือใคร</h3>
            <label style={labelCol}>
              ชื่อบริษัท / ลูกค้า *
              <input value={f.name} onChange={up('name')} autoFocus required maxLength={200} placeholder="พิมพ์ชื่อ ระบบค้นในทะเบียนให้" className="fld" />
            </label>
            {/* right under the name, where it is seen while typing (on a phone the rest of the form is below the fold) */}
            {similar.length > 0 && (
              <div style={{ border: '1px solid var(--line)', borderRadius: 14, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className="t-sec">บริษัทในทะเบียนที่ตรงกับชื่อนี้ เลือกบริษัทเดิมเพื่อไม่ให้ข้อมูลซ้ำ</span>
                {similar.map((c) => {
                  // from the Sales Tracker: the company's jobs this year, and whether the services picked here may
                  // repeat one ("เปิดงาน CFO เดิม" or "เพิ่มเป็นงานใหม่", the person decides) or make a new job
                  const jobs = deal ? jobsOfCo(c) : [];
                  const st = sendState(svc, jobs.map((d) => jobServices(e.sales, d)));
                  const list = jobsShown(e.sales, svc, jobs);
                  // the job to open instead: one with a service picked (or any, nothing picked); beside a new job, one
                  // that lists no service (it may be this one: its service is then picked there)
                  const old = st === 'dup' ? clashing(e.sales, svc, jobs)[0] : jobs.find((d) => !named(jobServices(e.sales, d)));
                  const oldSvc = old ? svcText(jobServices(e.sales, old)) : '';
                  const line =
                    st === 'dup' ? (named(svc) ? `${svcText(clashSvc(e.sales, svc, jobs))} มีอยู่ในงานเดิม เปิดงานเดิม หรือเพิ่มเป็นงานใหม่ถ้าเป็นคนละงาน` : 'ยังไม่ได้เลือกบริการด้านล่าง เปิดงานเดิม หรือเลือกบริการแล้วเพิ่มเป็นงานใหม่')
                    : old ? 'งานเดิมยังไม่ระบุบริการ ถ้าเป็นงานเดียวกัน เปิดงานเดิมแล้วเลือกบริการที่นั่น'
                    : '';
                  return (
                    <div key={c.id} className="ac-sim">
                      <span className="ac-sim-n">
                        <span>
                          {c.name} <span className="t-meta">| {c.code}{c.jur ? ' | ' + c.jur : ''} | {D.prov[c.prov] || 'ไม่ระบุจังหวัด'}</span>
                        </span>
                        {jobs.length > 0 && (
                          <span className="sv-sub">
                            มีงานปี {year}:{' '}
                            {list.slice(0, 2).map((d, i) => (
                              <span key={d.id} className="sv-job">
                                {i > 0 && ' | '}
                                <JobSvc svc={jobServices(e.sales, d)} /> {jobWord(e.sales, d)}
                              </span>
                            ))}
                            {list.length > 2 && ` | อีก ${fmtN(list.length - 2)} งาน`}
                          </span>
                        )}
                        {line && <span className="sv-sub t-sec">{line}</span>}
                      </span>
                      <span className="ac-sim-b">
                        {old && <button type="button" onClick={() => useExisting(c, old)} className="btn xs">{`เปิดงาน${oldSvc ? ' ' + oldSvc + ' ' : ''}เดิม`}</button>}
                        <button type="button" onClick={() => useExisting(c)} className="btn xs">{jobs.length ? 'เพิ่มเป็นงานใหม่' : 'ใช้บริษัทนี้'}</button>
                      </span>
                    </div>
                  );
                })}
                <span className="t-meta">ไม่ใช่บริษัทเหล่านี้ กรอกต่อได้เลย ระบบจะเพิ่มเป็นลูกค้าใหม่</span>
              </div>
            )}
          </section>
          {canJob && (
            <section className="ac-sec" aria-labelledby="ac-s2">
              <h3 id="ac-s2" className="ac-h">
                <b aria-hidden="true">2</b>งานนี้ขายอะไร
                <label className="ac-tog"><input type="checkbox" checked={job} onChange={(ev) => setJob(ev.target.checked)} />สร้างงานใน Sales Tracker</label>
              </h3>
              {job ? (
                <>
                  <div style={labelCol}>
                    <SvcPick compact all={svcChoices(e.sales)} team={e.sales.cfg.services} value={svc} onChange={setSvc} hint={SVC_ADD.hintSave} disabled={ro} />
                    <small className="t-meta">{SVC_HINT_ADD}</small>
                  </div>
                  <div className="ac-row3">
                    <SelField style={{ ...labelCol, minWidth: 0 }} text={SECTION_LABEL} value={section} onChange={setSection} options={sectionOpts(e, year)} width={320} />
                    <SelField style={labelCol} text="ปี (พ.ศ.)" value={year} onChange={setYear} options={yearOpts(year)} />
                    {/* one field for the ผู้ดูแลหลัก and the ผู้ดูแลรอง, as in the table: the first pick is the main one */}
                    <div style={{ ...labelCol, minWidth: 0 }}>
                      <span id="ac-who-l">ผู้รับผิดชอบ</span>
                      <OwnerPick
                        id="ac-who" label="ผู้รับผิดชอบ" labelledBy="ac-who-l" value={who} onPick={setWho} none="ตามผู้ดูแลบริษัท" title={who.co.length ? ownersLine(who) : undefined}
                        names={() => jobPeople(e, [e.me()])} shown={who.resp ? ownersShort(who) : undefined}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <small className="t-meta">เพิ่มเฉพาะลูกค้า ยังไม่สร้างงาน ส่งเข้า Sales Tracker ภายหลังได้จากหน้าบริษัท</small>
              )}
            </section>
          )}
          <section className="ac-sec" aria-labelledby="ac-s3">
            <h3 id="ac-s3" className="ac-h"><b aria-hidden="true">{nContact}</b>ติดต่อใคร</h3>
            <label style={labelCol}>ชื่อผู้ติดต่อ<input value={f.contact} onChange={up('contact')} className="fld" /></label>
            <div className="ac-row2">
              <label style={labelCol}>เบอร์โทร<input value={f.phone} onChange={up('phone')} type="tel" className="fld" /></label>
              <label style={labelCol}>อีเมล<input value={f.email} onChange={up('email')} type="email" className="fld" /></label>
            </div>
            <small className="t-meta">ใส่เบอร์โทรหรืออีเมลอย่างน้อย 1 อย่าง ถ้ามี</small>
          </section>
          <details className="upd-more" open={moreOpen} onToggle={(ev) => setMoreOpen((ev.currentTarget as HTMLDetailsElement).open)}>
            <summary className="lnk">ข้อมูลบริษัท (ไม่บังคับ)</summary>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,250px),1fr))', gap: 10, paddingTop: 10 }}>
              <label style={labelCol}>เลขนิติบุคคล (13 หลัก)<input value={f.jur} onChange={up('jur')} inputMode="numeric" maxLength={20} className="fld" /></label>
              <SelField style={labelCol} text="จังหวัด" value={f.prov} onChange={(v) => setF({ ...f, prov: v })} search options={[{ v: '', label: 'ไม่ระบุ' }, ...provs.map((p) => ({ v: p, label: p }))]} />
              <SelField style={labelCol} text="กลุ่มอุตสาหกรรม" value={f.ind} onChange={(v) => setF({ ...f, ind: v })} search options={[{ v: '', label: 'ไม่ระบุ' }, ...D.ind.filter((x) => x && x !== 'ไม่ระบุ').map((x) => ({ v: x, label: x }))]} />
              <label style={labelCol}>ประกอบกิจการ<input value={f.biz} onChange={up('biz')} className="fld" /></label>
              <label style={labelCol}>เว็บไซต์<input value={f.web} onChange={up('web')} className="fld" /></label>
              <label style={{ ...labelCol, gridColumn: '1 / -1' }}>ที่อยู่<input value={f.addr} onChange={up('addr')} className="fld" /></label>
              <label style={{ ...labelCol, gridColumn: '1 / -1' }}>หมายเหตุ<textarea value={f.note} onChange={up('note')} rows={2} className="fld" style={{ height: 'auto', padding: 10, resize: 'vertical' }} /></label>
            </div>
          </details>
        </ReadOnly>
        {err && <Notice kind="error" role="alert">{err}</Notice>}
        {/* one primary button, at the left where it is not missed, always in view at the foot */}
        <div className="dlg-act ac-act">
          {!ro && <button type="submit" className="btn pri">{edit ? 'บันทึก' : deal ? 'เพิ่มงาน' : 'เพิ่มลูกค้า'}</button>}
          <button type="button" onClick={close} className="quiet">ยกเลิก</button>
          {edit && e.can('del.rec') && (
            <button type="button" onClick={() => { if (window.confirm(`ลบ "${edit.name}" ออกจากรายชื่อลูกค้า?`)) { e.deleteCustomer(edit.id); set({ addCust: null, sel: null }); } }} className="quiet" style={{ marginLeft: 'auto' }}>
              ลบลูกค้านี้
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}


/** How many companies the list shows at first: a selection of thousands (the search page) lists the rest
 *  on request, so the dialog opens at once. */
const LIST_FIRST = 150;

/**
 * Send companies (one from its page, the starred ones, or the search page's selection) to the Sales Tracker: one
 * job each, under the หมวด (the channel the customer came from) and the year, with the services picked (one job
 * quoted together). A company that already has jobs that year is never locked: its jobs are said on its row, and
 * whether this is a new job (no job of it has a service picked: ticked, "เพิ่มเป็นงานใหม่") or may repeat one (not
 * ticked, "อาจซ้ำ"; nothing picked: "มีงานแล้ว"; tick it if it is other work) is the row's own (lib/jobs.ts
 * sendState, sendTag, rowPick). A tick holds while the row reads as when it was made, so what is ticked is sent.
 */
export function SendToTracker() {
  const { engine: e, ui, set } = useApp();
  const ver = useEngineVersion();
  const { say } = useSalesActs();
  // teammates' latest first: a company one of them sent a moment ago shows its job
  useEffect(() => void e.teamSyncNow(), [e]);
  const ro = !e.can('edit.deal');
  const S = e.sales;
  const cos = useMemo(() => (ui.sendIds || []).map((id) => e.company(id)).filter(Boolean) as Company[], [ui.sendIds, e, ver]);
  // opened from a person's page: that person is the deal's contact
  const from = ui.sendPid && e.can('edit.cust') ? e.people[ui.sendPid] : undefined;
  // the person's own ticks, with the row's state when they made them: kept while the row still reads so
  const [mine, setMine] = useState<Record<number, { on: boolean; st: SendState }>>({});
  // several companies: by default each goes to the section of where it was found (TGO, SET/mai…)
  const AUTO = '\u0000auto';
  const [section, setSection] = useState(() => (cos.length > 1 ? AUTO : e.suggestSection(cos[0]) || e.sales.cfg.sections[0] || ''));
  const [year, setYear] = useState(jobYearOf(ui.slYear));
  const [svc, setSvc] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const close = () => set({ sendIds: null });
  // the year's jobs once, not once per company
  const jobsOf = useMemo(() => e.jobsIn(year), [e, year, ver]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(
    () =>
      cos.map((c) => {
        const jobs = jobsOf(c);
        const st = sendState(svc, jobs.map((d) => jobServices(S, d)));
        return { c, jobs, st, ...rowPick(st, mine[c.id]) };
      }),
    [cos, jobsOf, svc, mine, S],
  );
  const chosen = rows.filter((r) => r.on);
  const toAdd = chosen.length;
  const inYear = rows.filter((r) => r.jobs.length).length;
  // not ticked: may repeat a job (a service picked is on one), or nothing picked and it has a job; ticked as a
  // new job beside a job that lists no service (that job may be this one: the row says so)
  const dupOff = rows.filter((r) => r.st === 'dup' && !r.on).length;
  const bare = rows.filter((r) => r.st === 'new' && r.on && r.jobs.some((d) => !named(jobServices(S, d)))).length;
  // one send adds at most TRACKER_MAX rows (the table draws its whole year for every teammate)
  const over = toAdd > TRACKER_MAX;
  const team = !!e.teamCfg;
  const shown = all ? rows : rows.slice(0, LIST_FIRST);
  const one = rows.length === 1 ? rows[0] : null;
  // one company that may repeat a job, not ticked: the button opens that job instead
  const clash = one && one.st === 'dup' ? clashing(S, svc, one.jobs) : [];
  const openJob = (id: string) => set({ sendIds: null, sel: null, deal: id, slYear: year });
  const send = () => {
    if (over) return;
    const r = e.addDealsFromCompanies(chosen.map((x) => x.c.id), {
      ...(section === AUTO ? {} : { section }), year, pid: ui.sendPid, service: svc, force: chosen.filter((x) => x.force).map((x) => x.c.id),
    });
    // (a company skipped: its jobs have a service picked, said by name; nothing picked: that it has a job)
    const note = trackerNote(r.added, r.skipped, year, r.clash) + movedWord(r.unfollowed);
    if (ui.sendStay) {
      // from the search page's selection: stay there, say what was sent, link to the table; an account
      // that may delete deals can take the rows back (เลิกทำ, 10 minutes: engine.undoSent)
      set({ sendIds: null });
      const acts: ToastAct[] = r.added ? [{ label: `ดูตารางปี ${year}`, act: 'goSales', year, primary: true }] : [];
      if (r.added && e.can('del.rec')) acts.push({ label: 'เลิกทำ', act: 'sendUndo', k: r.k });
      say(note, { ms: acts.length > 1 ? 12000 : 8000, acts: acts.length ? acts : undefined });
      return;
    }
    if (cos.length === 1) {
      // the new job; skipped (a teammate's job of this service arrived meanwhile): that job, and why
      const id = r.ids[0] || clashing(S, svc, jobsOf(cos[0]))[0]?.id || null;
      if (!r.added) say(note, { ms: 8000 });
      set({ sendIds: null, sel: null, deal: id, slYear: year });
    } else {
      // a batch of the followed companies (ui.sendMore: opened with more left over): say how many still wait
      const left = ui.sendMore > 0 ? followRows(e, year, todayISO()).filter((x) => !x.deal).length : 0;
      set({ sendIds: null, sel: null, tab: 'sales', slView: 'table', slYear: year, slNote: note + followedLeftWord(left, year) });
    }
  };
  const tick = (id: number, st: SendState, on: boolean) => setMine((m) => ({ ...m, [id]: { on, st } }));
  /** A company's jobs this year under its name, the ones it may repeat first: one company's dialog lists each on
   *  a line of its own with a way to open it, then what its tick does; many companies, two on one line, then
   *  "อีก N งาน". */
  const jobsLine = (r: (typeof rows)[number]) => {
    const list = jobsShown(S, svc, r.jobs);
    if (one) {
      const line = sendLine(S, r.st, svc, r.jobs, r.on);
      return (
        <>
          <span className="sv-sub">{`มีงานปี ${year} แล้ว ${fmtN(r.jobs.length)} งาน`}</span>
          {list.slice(0, 3).map((d) => (
            <span key={d.id} className="sv-sub sv-job1">
              <JobSvc svc={jobServices(S, d)} /> {jobWord(S, d)} |{' '}
              <button type="button" className="lnk" onClick={() => openJob(d.id)}>เปิดงานนี้</button>
            </span>
          ))}
          {list.length > 3 && <span className="sv-sub">{`อีก ${fmtN(list.length - 3)} งาน`}</span>}
          {line && <span className={'sv-sub ' + (r.st === 'dup' && !r.on ? 't-muted' : 't-sec')}>{line}</span>}
        </>
      );
    }
    return (
      <span className="sv-sub">
        มีงานปี {year}:{' '}
        {list.slice(0, 2).map((d, i) => (
          <span key={d.id} className="sv-job">
            {i > 0 && ' | '}
            <JobSvc svc={jobServices(S, d)} /> {jobWord(S, d)}
          </span>
        ))}
        {list.length > 2 && ` | อีก ${fmtN(list.length - 2)} งาน`}
      </span>
    );
  };
  const meta = [
    `${fmtN(cos.length)} บริษัท`,
    inYear ? `มีงานปี ${year} แล้ว ${fmtN(inYear)} บริษัท` : '',
    dupOff ? (named(svc) ? `อาจซ้ำ ${fmtN(dupOff)} บริษัท ไม่ได้ติ๊กไว้ ติ๊กได้ถ้าเป็นคนละงาน` : `${fmtN(dupOff)} บริษัทที่มีงานแล้วไม่ได้ติ๊กไว้ เลือกบริการด้านบนเพื่อเพิ่มเป็นงานใหม่`) : '',
    bare ? `งานเดิมของ ${fmtN(bare)} บริษัทยังไม่ระบุบริการ ติ๊กไว้เป็นงานใหม่ ตรวจก่อนส่ง` : '',
    // the first TRACKER_MAX of the followed companies (บริษัทที่ติดตาม's ส่งเข้า Sales Tracker ทั้งหมด)
    ui.sendMore > 0 ? followedMoreWord(ui.sendMore) : '',
  ].filter(Boolean).join(' | ');
  return (
    <Modal title="ส่งเข้า Sales Tracker" onClose={close} width={560}>
      {ro ? <Notice kind="info">{RO_NOTE}</Notice> : <span className="t-sec">ชื่อบริษัท เบอร์ อีเมล และผู้รับผิดชอบจะถูกกรอกให้อัตโนมัติ | {from ? `ผู้ติดต่อของดีลคือ ${from.name}` : <>บริษัทที่มีผู้ติดต่อในรายชื่อคนเดียว จะใช้คนนั้นเป็นผู้ติดต่อ<span className="dc-nw">ของดีล</span></>}</span>}
      {/* many at once: how many rows the team's table gets, before sending */}
      {!ro && (over ? <Notice kind="warn">{trackerCapWord(toAdd, team)}</Notice> : toAdd > BIG && <Notice kind="warn">{trackerWarn(toAdd, year, team)}</Notice>)}
      <ReadOnly ro={ro} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* (minmax: the long "อัตโนมัติ — …" choice must not widen the column past the dialog) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 120px', gap: 10 }}>
        <SelField
          style={{ ...labelCol, minWidth: 0 }}
          text={SECTION_LABEL}
          value={section}
          onChange={setSection}
          options={[...(cos.length > 1 ? [{ v: AUTO, label: 'อัตโนมัติ', sub: 'ตามแหล่งที่พบ (TGO / SET/mai)' }] : []), ...sectionOpts(e, year)]}
          width={320}
        />
        <SelField style={labelCol} text="ปี (พ.ศ.)" value={year} onChange={setYear} options={yearOpts(year)} />
      </div>
      <div style={labelCol}>
        <SvcPick all={svcChoices(e.sales)} team={e.sales.cfg.services} value={svc} onChange={setSvc} hint={SVC_ADD.hintSave} disabled={ro} />
        <small className="t-meta">{!svc.length && inYear ? SVC_HINT_NONE : SVC_HINT}</small>
      </div>
      {cos.length > 1 && <span className="t-sec">{meta}</span>}
      <div className="sv-rows">
        {shown.map((r) => (
          <label key={r.c.id} className="sv-row hv">
            <input type="checkbox" checked={r.on} onChange={(ev) => tick(r.c.id, r.st, ev.target.checked)} style={{ accentColor: 'var(--brand)' }} />
            <span className="sv-n">
              <span>{r.c.name}</span>
              {r.jobs.length > 0 && jobsLine(r)}
            </span>
            <span className="sv-tag">
              {(() => {
                const tg = sendTag(r.st, svc);
                return tg ? <span className={'chip ' + tg.tone}>{tg.text}</span> : <span className="t-meta">{r.c.phone || 'ยังไม่มีเบอร์'}</span>;
              })()}
            </span>
          </label>
        ))}
        {shown.length < rows.length && (
          <button type="button" className="lnk" style={{ alignSelf: 'flex-start', fontSize: 13, padding: '8px 4px', borderTop: '1px solid var(--divider)' }} onClick={() => setAll(true)}>
            {`แสดงอีก ${fmtN(rows.length - shown.length)} บริษัท`}
          </button>
        )}
      </div>
      </ReadOnly>
      <div className="dlg-act">
        <button onClick={close} className="quiet">ยกเลิก</button>
        {!ro && toAdd > 0 && !over && <button onClick={send} className="btn pri">ส่ง {fmtN(toAdd)} รายการ</button>}
        {!ro && !toAdd && clash.length > 0 && (
          <button onClick={() => openJob(clash[0].id)} className="btn pri">{`เปิดงาน${svcText(jobServices(S, clash[0])) ? ' ' + svcText(jobServices(S, clash[0])) + ' ' : ''}เดิม`}</button>
        )}
      </div>
    </Modal>
  );
}
