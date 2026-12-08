import { useApp } from '../state';
import { SYSTEMS_ON } from '../lib/uat';
import { newsFor } from '../lib/whatsNew';
import { fmtN, isoTh } from '../lib/format';
import { pageOk } from '../components/Sidebar';

/** มีอะไรใหม่ (lib/whatsNew.ts): every round, newest first, each line with a way to its page. */
export function News() {
  const { engine: e, go } = useApp();
  const rounds = newsFor(SYSTEMS_ON);
  return (
    <div className="wn-page">
      <header className="wn-head">
        <h1 id="page-title">มีอะไรใหม่</h1>
        <p>การเปลี่ยนแปลงในแต่ละรอบการแก้ไข ใหม่สุดอยู่บน</p>
      </header>
      {rounds.map((r, i) => (
        <section key={r.id} className="card wn-round" aria-labelledby={'wn-' + r.id}>
          <div className="wn-rh">
            <h2 id={'wn-' + r.id}>{isoTh(r.date)}</h2>
            {i === 0 && <span className="chip info">ล่าสุด</span>}
            <span className="wn-n">{fmtN(r.items.length)} เรื่อง</span>
          </div>
          <ul className="wn-list">
            {r.items.map((x, j) => (
              <li key={j}>
                <span className="wn-area">{x.area}</span>
                <span className="wn-tx">{x.text}</span>
                {x.to && x.to !== 'news' && pageOk(e, x.to) && (
                  <button type="button" className="lnk wn-go" onClick={() => go(x.to!)} aria-label={`ไปดู ${x.area}`}>
                    ไปดู
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
