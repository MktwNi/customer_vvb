import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Tab } from '../state';
import { HELP_FAQ, HELP_GROUPS, HELP_TOPICS, QUICK_STARTS, searchHelp, type HelpFaq, type HelpTopic } from '../lib/helpContent';
import { CONFIG } from '../lib/constants';
import { PageHead, SectionHead, Segmented } from './ui';
import { HelpVideos } from './HelpVideos';
import { siteTutorials, type Tutorial } from '../lib/tutorials';
import { Icon } from './icons';
import { isTopDialog, useDialog } from './useDialog';

const GROUP_NAME: Record<string, string> = Object.fromEntries(HELP_GROUPS.map((g) => [g.id, g.name]));
const SUB = 'ในเว็บนี้ทำอะไรได้บ้าง และทำอย่างไร';

export interface HelpProps {
  /** Inside the app: "ไปที่หน้านี้" on a topic switches to its page. Left out (before signing in), no such buttons. */
  onGo?: (tab: Tab) => void;
  /** Whether this person can open that page (ผู้ใช้และสิทธิ์ is for admins). */
  canGo?: (tab: Tab) => boolean;
  /** The page's name, for the button's accessible name. */
  tabName?: (tab: Tab) => string;
  /** Over the sign-in screen: the overlay's bar holds the title. */
  overlay?: boolean;
  /** Show the one-time team setup quick start: before signing in, and to whoever can manage the team. */
  setup?: boolean;
  /** Whether this person sees a วิดีโอสอน clip (the systems they can open); left out, every clip of this site. */
  videoOk?: (t: Tutorial) => boolean;
}

/** คู่มือ (to read) or วิดีโอสอน (clips). */
type HelpView = 'read' | 'video';

/** Where the reader was: kept while they visit another page ("ไปที่หน้านี้" or the menu) and come back,
 *  so they land on the topic they left, as they left it (in the app and over the sign-in screen apart).
 *  `at`: the topic ("t:id") or question ("f:id") opened or used last. */
const saved: Record<'page' | 'ov', { q: string; open: Record<string, true>; at: string; view: HelpView }> = {
  page: { q: '', open: {}, at: '', view: 'read' },
  ov: { q: '', open: {}, at: '', view: 'read' },
};

/**
 * The help center (คู่มือการใช้งาน): a search, the table of contents (one card per group, its topics as
 * links; on phones the groups only), the quick starts, the topics by group, the FAQ and who to contact.
 * Topics and questions open one by one (closed at first: title and summary); what is open stays open
 * while searching, and while the reader is on another page. Needs no data, so it also works before
 * signing in (HelpOverlay). A switch above it all shows วิดีโอสอน instead (components/HelpVideos.tsx), the clips this
 * person may see; typing a search goes back to the text.
 */
export function Help({ onGo, canGo, tabName, overlay, setup, videoOk }: HelpProps) {
  const pfx = 'hp' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const tId = (id: string) => `${pfx}-t-${id}`;
  const fId = (id: string) => `${pfx}-f-${id}`;
  const gId = (id: string) => `${pfx}-g-${id}`;
  /** The row of "t:id" / "f:id". */
  const rowId = (k: string) => (k.startsWith('f:') ? fId : tId)(k.slice(2));
  const keep = saved[overlay ? 'ov' : 'page'];
  const [q, setQ] = useState(keep.q);
  const [view, setView] = useState<HelpView>(keep.view);
  const nVideo = useMemo(() => siteTutorials().filter((t) => !videoOk || videoOk(t)).length, [videoOk]);
  const [open, setOpen] = useState<Record<string, true>>(keep.open);
  // where to go after the next render: scroll to it and give its button the keyboard (back from another
  // page: straight to the topic left, without the smooth scroll)
  const [jump, setJump] = useState<{ id: string; focus?: string; n: number; back?: boolean } | null>(() =>
    keep.at ? { id: rowId(keep.at), focus: rowId(keep.at) + '-btn', n: 1, back: true } : null,
  );
  const res = useMemo(() => searchHelp(q), [q]);
  const searching = q.trim() !== '';
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    keep.q = q;
    keep.open = open;
    keep.view = view;
  }, [keep, q, open, view]);

  useEffect(() => {
    if (!jump) return;
    const to = () => {
      const el = document.getElementById(jump.id);
      if (!el) return;
      const still = jump.back || (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      el.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
      document.getElementById(jump.focus || jump.id)?.focus({ preventScroll: true });
    };
    if (!jump.back) return to();
    // (after the page switch, which scrolls to the top and gives the page the keyboard in the next frame)
    const f = requestAnimationFrame(to);
    return () => cancelAnimationFrame(f);
  }, [jump]);

  const toggle = (k: string) => {
    if (!open[k]) keep.at = k;
    setOpen((o) => {
      const n = { ...o };
      if (n[k]) delete n[k];
      else n[k] = true;
      return n;
    });
  };
  /** Open a topic and bring it into view (from the contents, a quick start, or Enter in the search). */
  const goTopic = (id: string) => {
    keep.at = 't:' + id;
    setOpen((o) => ({ ...o, ['t:' + id]: true }));
    setJump({ id: tId(id), focus: tId(id) + '-btn', n: Date.now() });
  };
  const goFaq = (id: string) => {
    keep.at = 'f:' + id;
    setOpen((o) => ({ ...o, ['f:' + id]: true }));
    setJump({ id: fId(id), focus: fId(id) + '-btn', n: Date.now() });
  };
  const clear = () => {
    setQ('');
    // the button goes with the search: the keyboard stays in the search field
    inputRef.current?.focus();
  };
  // (a section takes the keyboard itself: tabIndex -1, no ring, see .hp-sec in index.css)
  const goGroup = (id: string) => setJump({ id: gId(id), n: Date.now() });
  const toToc = () => setJump({ id: `${pfx}-toc`, n: Date.now() });

  const onSearchKey = (ev: ReactKeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (!searching) return;
      if (res.topics[0]) goTopic(res.topics[0].id);
      else if (res.faq[0]) goFaq(res.faq[0].id);
    } else if (ev.key === 'Escape' && q) {
      // clears the search first; a second Escape is for whatever holds the page (the overlay closes)
      ev.preventDefault();
      ev.stopPropagation();
      setQ('');
    }
  };

  const topicRow = (t: HelpTopic, meta?: boolean) => {
    const on = !!open['t:' + t.id];
    const id = tId(t.id);
    const goable = !!(onGo && t.tab && (!canGo || canGo(t.tab)));
    const page = t.tab && tabName ? tabName(t.tab) : '';
    return (
      <div key={t.id} className="hp-t" id={id}>
        <h3 className="hp-th">
          {/* (named by its title, not by everything in it; the summary is its description) */}
          <button
            type="button"
            id={id + '-btn'}
            className="hp-tg hv"
            aria-expanded={on}
            aria-controls={id + '-body'}
            aria-labelledby={(meta ? id + '-gm ' : '') + id + '-tt'}
            aria-describedby={id + '-sum'}
            onClick={() => toggle('t:' + t.id)}
          >
            <span className="hp-tg-tx">
              {meta && <span className="hp-tg-meta" id={id + '-gm'}>{GROUP_NAME[t.group]}</span>}
              <span className="hp-tg-t" id={id + '-tt'}>{t.title}</span>
              <span className="hp-tg-s" id={id + '-sum'}>{t.summary}</span>
            </span>
            <span className="hp-tg-w" aria-hidden="true">{on ? 'ซ่อน' : 'วิธีทำ'}</span>
          </button>
        </h3>
        <div className="hp-body" id={id + '-body'} hidden={!on}>
          <ol className="hp-steps">
            {t.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          {t.tips.length > 0 && (
            <div className="hp-tips">
              <h4 className="hp-lbl">ควรรู้</h4>
              <ul>
                {t.tips.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="hp-tfoot">
            <span className="hp-role">ใครทำได้: {t.roles}</span>
            {goable && (
              <button
                type="button"
                className="lnk"
                aria-label={page ? `ไปที่หน้านี้ (${page})` : undefined}
                title={page ? `ไปที่หน้า ${page}` : undefined}
                onClick={() => {
                  keep.at = 't:' + t.id;
                  onGo!(t.tab!);
                }}
              >
                ไปที่หน้านี้
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const faqRow = (f: HelpFaq) => {
    const on = !!open['f:' + f.id];
    const id = fId(f.id);
    return (
      <div key={f.id} className="hp-t" id={id}>
        <h3 className="hp-th">
          <button type="button" id={id + '-btn'} className="hp-tg hv" aria-expanded={on} aria-controls={id + '-body'} onClick={() => toggle('f:' + f.id)}>
            <span className="hp-tg-tx">
              <span className="hp-tg-t">{f.q}</span>
            </span>
            <span className="hp-tg-w" aria-hidden="true">{on ? 'ซ่อน' : 'ดูคำตอบ'}</span>
          </button>
        </h3>
        <p className="hp-ans" id={id + '-body'} hidden={!on}>
          {f.a}
        </p>
      </div>
    );
  };

  const search = (
    <label className="hp-search">
      <Icon name="search" />
      <input
        ref={inputRef}
        type="search"
        className="fld"
        value={q}
        onChange={(ev) => {
          setQ(ev.target.value);
          // (a search is in the text: from วิดีโอสอน it shows the topics found)
          if (ev.target.value.trim()) setView('read');
        }}
        onKeyDown={onSearchKey}
        placeholder="ค้นหาในคู่มือ เช่น แผนชำระ โทร"
        aria-label="ค้นหาในคู่มือ"
        aria-describedby={`${pfx}-count`}
        enterKeyHint="search"
        autoComplete="off"
      />
    </label>
  );
  const n = res.topics.length + res.faq.length;
  const found = [res.topics.length && `${res.topics.length} หัวข้อ`, res.faq.length && `${res.faq.length} คำถาม`].filter(Boolean).join(' และ ');

  const reading = view === 'read' || nVideo === 0;

  return (
    <div className={'hp' + (overlay ? ' in-ov' : '')}>
      {/* (over the sign-in screen the overlay's bar says the title and the line under it) */}
      <div className="pg-row hp-head">
        {!overlay && <PageHead title="คู่มือการใช้งาน" sub={SUB} />}
        {search}
      </div>

      {nVideo > 0 && (
        <Segmented<HelpView>
          label="รูปแบบคู่มือ"
          value={reading ? 'read' : 'video'}
          onChange={setView}
          options={[
            { v: 'read', label: 'อ่านวิธีทำ' },
            { v: 'video', label: 'วิดีโอสอน', n: nVideo },
          ]}
        />
      )}

      {reading ? (
        <>
          {/* (always there, so a screen reader hears the count change; out of sight until there is a search) */}
          <div className={'hp-count' + (searching ? '' : ' sr-only')}>
            <span id={`${pfx}-count`} role="status">
              {searching ? (n ? `พบ ${found}` : `ไม่พบหัวข้อที่ตรงกับ “${q.trim()}”`) : ''}
            </span>
            {searching && (
              <button type="button" className="quiet" onClick={clear}>
                ล้างคำค้น
              </button>
            )}
          </div>

          {searching ? (
            <>
              {res.topics.length > 0 && (
                <section className="hp-sec" aria-labelledby={`${pfx}-res-h`}>
                  <SectionHead id={`${pfx}-res-h`} title="หัวข้อที่พบ" />
                  <div className="card hp-list">{res.topics.map((t) => topicRow(t, true))}</div>
                </section>
              )}
              {res.faq.length > 0 && (
                <section className="hp-sec" aria-labelledby={`${pfx}-faq-h`}>
                  <SectionHead id={`${pfx}-faq-h`} title="คำถามที่พบบ่อย" />
                  <div className="card hp-list">{res.faq.map(faqRow)}</div>
                </section>
              )}
              {!n && <p className="hp-none">ลองคำที่สั้นลง เช่น แผนชำระ โทร รหัสผ่าน หรือกด “ล้างคำค้น” เพื่อกลับไปดูสารบัญ</p>}
            </>
          ) : (
            <>
              <section className="hp-sec" id={`${pfx}-toc`} tabIndex={-1} aria-labelledby={`${pfx}-toc-h`}>
                {/* (phones: each group is one card that goes to its section, which lists its topics; the
                    topics' links are for wider screens, see .hp-gc in index.css) */}
                <SectionHead
                  id={`${pfx}-toc-h`}
                  title="สารบัญ"
                  sub={
                    <>
                      <span className="hp-wide">กดชื่อหัวข้อเพื่ออ่านวิธีทำ</span>
                      <span className="hp-narrow">กดหมวดเพื่อดูหัวข้อในหมวดนั้น</span>
                    </>
                  }
                />
                <div className="hp-toc">
                  {HELP_GROUPS.map((g) => {
                    const list = HELP_TOPICS.filter((t) => t.group === g.id);
                    return (
                      <div key={g.id} className="card hp-gc">
                        <h3 className="hp-gc-h">
                          <button type="button" className="hv-tx" onClick={() => goGroup(g.id)}>
                            {g.name}
                          </button>
                        </h3>
                        <p className="hp-gc-d">{g.desc}</p>
                        <span className="hp-gc-n">{list.length} หัวข้อ</span>
                        <ul className="hp-gc-l">
                          {list.map((t) => (
                            <li key={t.id}>
                              <button type="button" className="lnk" onClick={() => goTopic(t.id)}>
                                {t.title}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="hp-sec" aria-labelledby={`${pfx}-qs-h`}>
                <SectionHead id={`${pfx}-qs-h`} title="เริ่มต้นใช้งาน" sub="กดแต่ละขั้นเพื่ออ่านวิธีทำ" />
                <div className="hp-qs">
                  {QUICK_STARTS.filter((s) => !s.setup || setup).map((s) => (
                    <div key={s.id} className="card hp-qc">
                      <h3 className="card-t">{s.title}</h3>
                      <p className="hp-qc-who">{s.who}</p>
                      <ol className="hp-qsteps">
                        {s.steps.map((st, i) => (
                          <li key={i}>
                            <button type="button" className="hp-qstep hv" onClick={() => goTopic(st.topic)}>
                              <span className="hp-n" aria-hidden="true">{i + 1}.</span>
                              <span>{st.text}</span>
                            </button>
                          </li>
                        ))}
                      </ol>
                      {s.setup && (
                        <p className="hp-dev">
                          <a className="lnk" href={CONFIG.teamGuideUrl} target="_blank" rel="noopener noreferrer">
                            คู่มือตั้งค่าสำหรับผู้พัฒนา
                          </a>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              {HELP_GROUPS.map((g) => (
                <section key={g.id} className="hp-sec" id={gId(g.id)} tabIndex={-1} aria-labelledby={gId(g.id) + '-h'}>
                  <SectionHead
                    id={gId(g.id) + '-h'}
                    title={g.name}
                    sub={g.desc}
                    link={
                      <button type="button" className="quiet" onClick={toToc}>
                        กลับไปสารบัญ
                      </button>
                    }
                  />
                  <div className="card hp-list">{HELP_TOPICS.filter((t) => t.group === g.id).map((t) => topicRow(t))}</div>
                </section>
              ))}

              <section className="hp-sec" aria-labelledby={`${pfx}-faq-h`}>
                <SectionHead id={`${pfx}-faq-h`} title="คำถามที่พบบ่อย" />
                <div className="card hp-list">{HELP_FAQ.map(faqRow)}</div>
              </section>
            </>
          )}
        </>
      ) : (
        <HelpVideos ok={videoOk} overlay={overlay} />
      )}

      <p className="hp-end">ใช้งานไม่ได้ หรือไม่เจอคำตอบที่ต้องการ ติดต่อผู้ดูแลระบบของทีม</p>
    </div>
  );
}

/** The help center over the sign-in screens (no app shell, no data): a bar with the title and "ปิด". */
export function HelpOverlay({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, { focus: 'dialog' });
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const kd = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !isTopDialog(ref.current)) return;
      ev.stopPropagation();
      closeRef.current();
    };
    document.addEventListener('keydown', kd);
    // the sign-in screen under it stays where it was
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', kd);
      html.style.overflow = prev;
    };
  }, []);
  return createPortal(
    <div ref={ref} className="hp-ov" role="dialog" aria-modal="true" aria-labelledby="hp-ov-t" tabIndex={-1}>
      <header className="hp-ov-bar">
        <div className="pg-h">
          <h1 id="hp-ov-t">คู่มือการใช้งาน</h1>
          <span className="pg-h-sub hp-ov-sub">{SUB}</span>
        </div>
        <button type="button" className="btn sm" onClick={onClose}>
          ปิด
        </button>
      </header>
      <div className="hp-ov-main">
        <Help overlay setup />
      </div>
    </div>,
    document.body,
  );
}
