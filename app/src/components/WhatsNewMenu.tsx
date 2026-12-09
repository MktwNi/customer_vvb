import { useRef, useState } from 'react';
import { useApp } from '../state';
import { SYSTEMS_ON } from '../lib/uat';
import { newsFor, recentNews, wnTitle } from '../lib/whatsNew';
import { isoTh } from '../lib/format';
import { Pop } from './Pop';
import { menuKeys } from './usePopover';
import { pageOk } from './Sidebar';
import { Icon } from './icons';

/**
 * หน้าแรก's มีอะไรใหม่ (owner, Dec 2569: a small drop-down like Notion's what's new): a short time line of the
 * newest lines (lib/whatsNew.ts), the newest marked ใหม่, each opening its page, and ดูทั้งหมด for the full page.
 * On a phone it is a bottom sheet (Pop).
 */
export function WhatsNewMenu() {
  const { engine: e, go } = useApp();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const items = recentNews(newsFor(SYSTEMS_ON), 4);
  const pick = (to: Parameters<typeof go>[0]) => {
    setOpen(false);
    go(to);
  };
  return (
    <>
      <button ref={btn} type="button" className="lnk" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? 'wn-menu' : undefined} onClick={() => setOpen((o) => !o)}>
        มีอะไรใหม่
      </button>
      {open && (
        <Pop id="wn-menu" anchor={btn} onClose={() => setOpen(false)} label="มีอะไรใหม่?" kind="list" role="none" width={340} className="wnm">
          <div className="wnm-h" aria-hidden="true">มีอะไรใหม่?</div>
          <div role="menu" aria-label="มีอะไรใหม่" className="wnm-list" onKeyDown={menuKeys}>
            {items.map((x, i) => {
              const to = x.to && x.to !== 'news' && pageOk(e, x.to) ? x.to : 'news';
              return (
                <button key={i} role="menuitem" type="button" className={'wnm-it' + (i === 0 ? ' first' : '')} title={x.text} onClick={() => pick(to)}>
                  <span className="wnm-dot" aria-hidden="true" />
                  <span className="wnm-tx">
                    <span className="wnm-t">
                      {i === 0 && <span className="wnm-new">ใหม่</span>}
                      <span className="wnm-tt">{wnTitle(x)}</span>
                    </span>
                    <small>{x.area} · {isoTh(x.date)}</small>
                  </span>
                </button>
              );
            })}
            <button role="menuitem" type="button" className="wnm-it wnm-all" onClick={() => pick('news')}>
              <span className="wnm-ic" aria-hidden="true"><Icon name="spark" size={16} /></span>
              <span className="wnm-tx"><span className="wnm-t">ดูทั้งหมด</span></span>
            </button>
          </div>
        </Pop>
      )}
    </>
  );
}
