/** How a stop on an opened job's line is drawn: a tick on the line's own colour (done), a green tick or a red cross (the
 *  result), a ring with a dot (the job is here; red when it is late), a blue ring (booked ahead), a quiet ring (still to
 *  come, passed over or not needed). The words beside it say the same (colour is never the only sign). */
export type StopLook = 'done' | 'yes' | 'no' | 'now' | 'late' | 'book' | 'todo';
const TICK = 'M5.4 9.3 7.9 11.8 12.7 6.6', CROSS = 'M6.3 6.3 11.7 11.7M11.7 6.3 6.3 11.7';

export function StopMark({ look, size = 20, shade = 'var(--brand)' }: { look: StopLook; size?: number; shade?: string }) {
  const here = look === 'late' ? 'var(--bad)' : 'var(--brand)';
  return (
    <svg className="oj-mk" viewBox="0 0 18 18" width={size} height={size} aria-hidden="true" focusable="false">
      {look === 'now' || look === 'late' ? (
        <>
          <circle cx="9" cy="9" r="7.6" fill="#fff" stroke={here} strokeWidth="2" />
          <circle cx="9" cy="9" r="3.4" fill={here} />
        </>
      ) : look === 'book' ? (
        <circle cx="9" cy="9" r="6" fill="#fff" stroke="var(--brand)" strokeWidth="2" />
      ) : look === 'todo' ? (
        <circle cx="9" cy="9" r="5.2" fill="#fff" stroke="#B4BCD0" strokeWidth="1.6" />
      ) : (
        <>
          <circle cx="9" cy="9" r="8.6" fill={look === 'yes' ? 'var(--mark-yes)' : look === 'no' ? 'var(--mark-no)' : shade} />
          <path d={look === 'no' ? CROSS : TICK} fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

const LEGEND: [StopLook, string][] = [
  ['done', 'ทำแล้ว'],
  ['now', 'ขั้นถัดไป'],
  ['late', 'ขั้นถัดไปที่ช้าแล้ว'],
  ['book', 'นัดไว้'],
  ['yes', 'ได้งาน'],
  ['no', 'ไม่ได้งาน'],
  ['todo', 'ยังไม่ถึง'],
];
/** What each mark means, under the table. */
export const StopLegend = () => (
  <>
    {LEGEND.map(([look, words]) => <span key={look}><StopMark look={look} size={16} />{words}</span>)}
  </>
);
