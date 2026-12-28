import type { CSSProperties } from 'react';

/**
 * How far a thing has come, as one line in one colour: short and light when little is done, longer and deeper the
 * closer it is to the end (owner, 28 Dec 2569: "ไม่เอาแบบนี้ … ที่เป็นขีด ๆ ใช้เป็นแถบสีเดียวเหมือนของระบบงาน GCC … ยิ่งน้อยยิ่งอ่อน
 * ยิ่งใกล้เสร็จยิ่งเข้ม"). Never cut into its steps, and never red or amber: what is late is said in the words beside it.
 *
 * `p` is 0 to 1. With a `label` the line is an image of those words; without one the words beside it say it already
 * and a screen reader passes it by. The look is .pg in index.css (a module may give it its own colour).
 */
export function ProgressLine({ p, label, title }: { p: number; label?: string; title?: string }) {
  const v = Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0;
  return (
    <span className="pg" title={title} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      {v > 0 && <i style={{ '--p': Math.round(v * 1000) / 1000 } as CSSProperties} />}
    </span>
  );
}
