import type { ReactNode } from 'react';
import { Icon } from './icons';

/** One block of the Update page (design §8): title, when it is for (`when`), one grey status line, the one action at the
 *  right; the long explanation folds under "รายละเอียด". */
export function UpdSection({ title, when, status, action, more, children, id }: { title: string; when?: ReactNode; status?: ReactNode; action?: ReactNode; more?: ReactNode; children?: ReactNode; id?: string }) {
  return (
    <section id={id} className="card upd-sec" tabIndex={id ? -1 : undefined}>
      <div className="upd-head">
        <div className="upd-t">
          <h3 className="card-t">{title}</h3>
          {when && <span className="upd-when">{when}</span>}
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

/** One row of the page's last card (what the system does by itself): title and one grey status line, folded; it opens to its
 *  settings. `open`: it needs the person's attention, so it is open from the start. */
export function UpdFold({ title, status, chip, open, children, id }: { title: string; status?: ReactNode; chip?: ReactNode; open?: boolean; children: ReactNode; id?: string }) {
  return (
    <details id={id} className="upd-fold" open={open || undefined}>
      <summary className="hv">
        <span className="upd-t">
          <span className="card-t">{title}</span>
          {status != null && status !== '' && <span className="upd-status">{status}</span>}
        </span>
        {chip}
        <span className="mn-chev" aria-hidden="true"><Icon name="down" /></span>
      </summary>
      <div className="upd-fold-b">{children}</div>
    </details>
  );
}
