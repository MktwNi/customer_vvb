import type { ReactNode } from 'react';

/** A list under a preview, folded, in a box that scrolls. */
export function Fold({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <details className="upd-more">
      <summary className="lnk">{title}</summary>
      {note && <p className="t-meta" style={{ margin: '8px 0 0' }}>{note}</p>}
      <div role="list" aria-label={title} tabIndex={0} className="upd-list">{children}</div>
    </details>
  );
}
