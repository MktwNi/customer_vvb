import { useState } from 'react';
import { AGAIN_DAY, AGAIN_HINT, AGAIN_LABEL, recontactErr, yearLater } from '../lib/recontact';
import { Phrases } from './Th';
import { DateField } from './ui';

/**
 * What closing a won job asks besides (CloseJob.tsx; a joint quotation's in JointQt.tsx JointClose): to be reminded of its next
 * round (lib/recontact.ts), a year on unless another day is picked. `ask`: there is something to ask it of. `has`: what next
 * year has of it already, in words (engine cycleTaken): nothing to be reminded of then, unless the person says so. Until the
 * person switches it, it goes by what next year has now, also when the team's work changes that meanwhile.
 */
export function useAgain(ask: boolean, has: string, today: string) {
  const [own, setOn] = useState<boolean | null>(null), on = own ?? !has, [date, setDate] = useState(() => yearLater(today));
  return { ask, has, today, on, setOn, date, setDate, /** the day to keep ('' none) */ day: ask && on ? date : '', err: ask && on ? recontactErr(date, today) : '' };
}

export function AgainSwitch({ a, hint = AGAIN_HINT }: { a: ReturnType<typeof useAgain>; hint?: string }) {
  if (!a.ask) return null;
  return (
    <div className="cl-again">
      <label className="cl-sw">
        <span><b>{AGAIN_LABEL}</b><small><Phrases>{a.has || hint}</Phrases></small></span>
        <input type="checkbox" role="switch" checked={a.on} onChange={() => a.setOn(!a.on)} />
      </label>
      {a.on && <DateField value={a.date} onChange={a.setDate} label={AGAIN_DAY} min={a.today} />}
      {a.err && <small role="alert" className="t-warn">{a.err}</small>}
    </div>
  );
}
