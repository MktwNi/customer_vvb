import { useState } from 'react';
import { useApp } from '../state';
import { todayISO } from '../lib/format';
import { AGAIN_DAY, AGAIN_WORD, recontactErr } from '../lib/recontact';
import { jobName } from '../lib/salesUi';
import { remindSays } from '../lib/statusPick';
import type { Deal } from '../lib/sales';
import { useSalesActs } from './SalesToast';
import { DateField } from './ui';

/**
 * The day to be reminded of a closed job's next one (lib/recontact.ts), on its page (a joint quotation's, on its payer's):
 * changed here or taken away (then a plain ปิดงาน). It is saved as it is chosen, says so and can be taken back. A date that is
 * not one, or already past, is not saved (said under the field); an empty field while the date is typed does not take it
 * away (only ไม่ต้องเตือน does).
 */
export function KeptDate({ d }: { d: Deal }) {
  const { engine: e } = useApp();
  const acts = useSalesActs();
  const today = todayISO();
  const [err, setErr] = useState('');
  const save = (day: string) => {
    const u = e.setAgain(d.id, day);
    if (u) acts.say(remindSays(jobName(d), day, today, false), { ms: 9000, acts: [{ label: 'เลิกทำ', act: 'waitUndo', wait: u }] });
    else acts.unsaved();
  };
  return (
    <div className="kept-date" tabIndex={-1}>
      <span>{AGAIN_WORD}</span>
      <DateField
        value={d.recontact || ''}
        label={AGAIN_DAY}
        placeholder="เลือกวัน"
        min={today}
        onChange={(v) => {
          if (!v) return;
          const m = recontactErr(v, today);
          setErr(m);
          if (!m && v !== d.recontact) save(v);
        }}
      />
      {/* it goes with the day it takes away: the focus stays in this row */}
      {d.recontact && <button type="button" className="quiet xs" onClick={(ev) => (ev.currentTarget.parentElement?.focus(), setErr(''), save(''))}>ไม่ต้องเตือน</button>}
      {err && <small role="alert" className="t-warn">{err}</small>}
    </div>
  );
}
