import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';

/** A part's long explanation, folded. A screen reader lists it apart from the part, so its name says whose it is. */
const UpdMore = ({ of, children }: { of: string; children: ReactNode }) => (
  <details className="upd-more">
    <summary className="lnk" aria-label={`รายละเอียด ${of}`}>รายละเอียด</summary>
    <div className="upd-more-b">{children}</div>
  </details>
);

/** One block of the Update page (design §8): title, when it is for (`when`), one grey status line, the one action at the
 *  right; the long explanation folds under "รายละเอียด". With an `id` it can be given the keyboard, and is named by its title. */
export function UpdSection({ title, when, status, action, more, children, id }: { title: string; when?: ReactNode; status?: ReactNode; action?: ReactNode; more?: ReactNode; children?: ReactNode; id?: string }) {
  const head = id && id + '-t';
  return (
    <section id={id} className="card upd-sec" tabIndex={id ? -1 : undefined} aria-labelledby={head}>
      <div className="upd-head">
        <div className="upd-t">
          <h3 id={head} className="card-t">{title}</h3>
          {when && <span className="upd-when">{when}</span>}
          {status != null && status !== '' && <span className="upd-status">{status}</span>}
        </div>
        {action}
      </div>
      {children}
      {more && <UpdMore of={title}>{more}</UpdMore>}
    </section>
  );
}

/** One row of the page's last card (what the system does by itself): title and one grey status line, folded; it opens to its
 *  settings. `attn`: the kinds of thing in it that need the person (null: not known now, as while a sync runs). A kind that was
 *  not there opens the row. Nothing closes it but the person: what they opened, or are typing in, stays. */
export function UpdFold({ title, status, chip, attn = [], more, children, id }: { title: string; status?: ReactNode; chip?: ReactNode; attn?: string[] | null; more?: ReactNode; children: ReactNode; id?: string }) {
  const box = useRef<HTMLDetailsElement>(null);
  const [first] = useState(!!attn?.length);
  const told = useRef<string[]>([]);
  const now = attn?.join(' ');
  useEffect(() => {
    if (now == null) return;
    const kinds = now.split(' ').filter(Boolean);
    if (box.current && kinds.some((k) => !told.current.includes(k))) box.current.open = true;
    told.current = kinds;
  }, [now]);
  return (
    <details ref={box} id={id} className="upd-fold" open={first || undefined}>
      <summary className="hv">
        <span className="upd-t">
          <span className="card-t">{title}</span>
          {status != null && status !== '' && <span className="upd-status">{status}</span>}
        </span>
        {chip}
        <span className="mn-chev" aria-hidden="true"><Icon name="down" /></span>
      </summary>
      <div className="upd-fold-b">
        {children}
        {more && <UpdMore of={title}>{more}</UpdMore>}
      </div>
    </details>
  );
}
