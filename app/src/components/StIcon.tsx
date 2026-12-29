import type { ReactNode } from 'react';
import type { CustSt } from '../lib/custStatus';

/**
 * The marks of the six customer statuses: small flat ones, alone at the end of a row (owner, 29 Dec 2569: "ไม่ต้องมีคำพูด
 * ใช้แค่ icon", no two alike) and before the word in the boxes over the table and wherever a status is read or picked. What
 * is still under way is a ring: empty, half full, with the hands of a clock for who waits. What was handed over or decided
 * is solid: the page of a quotation, a tick, a cross. Each takes its colour from its status (status.css).
 */
const RING = <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.6" />, DISC = <circle cx="8" cy="8" r="7" fill="currentColor" />;
const MARK: Record<CustSt, ReactNode> = {
  new: RING,
  talk: <>{RING}<path d="M8 4.1A3.9 3.9 0 0 1 8 11.9Z" fill="currentColor" /></>,
  quoted: (
    <>
      <path d="M9.5 1H4.5A1.9 1.9 0 0 0 2.6 2.9V13.1A1.9 1.9 0 0 0 4.5 15H11.5A1.9 1.9 0 0 0 13.4 13.1V4.9Z" fill="currentColor" />
      <path d="M5.5 7.7H10.5M5.5 11H10.5" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  won: <>{DISC}<path d="M4.9 8.3 7.1 10.4 11.2 5.9" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></>,
  wait: <>{RING}<path d="M8 4.7V8.2L10.3 9.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></>,
  lost: <>{DISC}<path d="M5.7 5.7 10.3 10.3M10.3 5.7 5.7 10.3" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" /></>,
};

/** For the eye alone: what holds it says the word to whoever listens. */
export const StIcon = ({ st, size = 17 }: { st: CustSt; size?: number }) => <svg className={'st-i ' + st} width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false">{MARK[st]}</svg>;
/** The mark with its word; without `st` the word alone (a job closed without a result has none of the six). */
export const StWord = ({ st, children }: { st?: CustSt; children: ReactNode }) => <span className="st-w">{st && <StIcon st={st} />}<span>{children}</span></span>;
