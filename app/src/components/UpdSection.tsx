import type { ReactNode } from 'react';

/** One block of the Update page (design §8): title, one grey status line, the one action at the right; the long
 *  explanation folds under "รายละเอียด". */
export function UpdSection({ title, status, action, more, children, id }: { title: string; status?: ReactNode; action?: ReactNode; more?: ReactNode; children?: ReactNode; id?: string }) {
  return (
    <section id={id} className="card upd-sec" tabIndex={id ? -1 : undefined}>
      <div className="upd-head">
        <div className="upd-t">
          <h3 className="card-t">{title}</h3>
          {status != null && status !== '' && <span className="upd-status">{status}</span>}
        </div>
        {action}
      </div>
      {children}
      {more && (
        <details className="upd-more">
          <summary className="lnk">รายละเอียด</summary>
          <div className="upd-more-b">{more}</div>
        </details>
      )}
    </section>
  );
}
