import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Drift guard for the design system (simple-design/final/design-system.md §10.4): two font weights
 * (600 only on a group's head, its name and its sums, and on the company name, 700 only on the Montserrat wordmark), eight
 * font sizes, and no decorative glyphs (arrows, ticks, stars, emoji) in the UI code. New code that drifts
 * fails here.
 *
 * The company name (owner, Oct 2569: "ชื่อบริษัทมันเท่ากับส่วนอื่นๆไปหมดเลย"): where a company's name is the
 * title of a row, a card or a panel it carries the one shared class .co-name (index.css): 600, the darkest
 * ink, 16px (.dense 14px in tables, .title 24px heading a panel); the line under it is .t-sec (13px dark
 * grey), details .t-meta (12px light grey). Its 600 lives only in those index.css rules, never inline
 * and never in a component's own rule.
 */
const SRC = fileURLToPath(new URL('.', import.meta.url));
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.(tsx|css)$/.test(f) || f === 'feeds.ts' ? [p] : [];
  });
const FILES = walk(SRC).map((p) => ({ rel: relative(SRC, p).replace(/\\/g, '/'), src: readFileSync(p, 'utf8') }));

/** Files not on the system yet (none left: the Sales Tracker, the deal panel and the feeds' text are on
 *  it). An entry needs a reason and the list must end empty. */
const PENDING: Record<string, string> = {};

// blank out comments but keep line numbers
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/^(\s*)\/\/.*$/gm, '$1');
// every number in a value (13.5px counts as 13.5, not 13)
const nums = (g: string) => [...g.matchAll(/(?<![\w.-])\d+(?:\.\d+)?/g)].map((m) => +m[0]);

const SCALE = new Set([12, 13, 14, 16, 18, 20, 24, 28, 40]);
// CSS rules allowed off-system: a group's head, its name and its sums (600), and the Montserrat wordmark (700, 19–22px)…
const BAND = /^(\.sl-msec\s+)?\.sl-sec-name$|^\.sl-s-sum$|^\.sl-s-tot b$|^\.ev-grp$/;
const WORDMARK = /^(\.brand-word|\.tb-brand-text b|\.auth-logo b)$/;
// …and the company name: a rule of .co-name alone (or with its own modifiers), in index.css only
const CO_NAME = /^\.co-name(\.[\w-]+)*$/;
const GLYPH = /[→←↑↓↗‹›▾▴⏰📎📅✓✔✕☆★⬇⬆⚙✎📞✉💬⟲฿]/u;
// a "+" in front of a button's words ("+ เพิ่มนัด"): labelled buttons carry no plus (§6.1 #8)
const PLUS_LABEL = /(^|[>'"`{])\s*\+ [฀-๿]/;

/**
 * A stylesheet's rules, those inside an @media too: each selector with its declarations and where they
 * start. The checks below read a rule's own selector, so a rule sharing a line with an allowed one is
 * still checked (review: `.co-name.x{…}.tag{font-weight:600}` on one line passed a line-based check).
 */
function cssRules(css: string) {
  const out: { sel: string; body: string; at: number }[] = [];
  const open: string[] = [];
  let mark = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') {
      // the selector: after the last statement (`@import …;`) before it
      open.push(css.slice(mark, i).split(';').pop()!.trim());
      mark = i + 1;
    } else if (css[i] === '}') {
      const sel = open.pop();
      if (sel != null && css.slice(mark, i).trim()) out.push({ sel, body: css.slice(mark, i), at: mark });
      mark = i + 1;
    }
  }
  return out;
}
const lineAt = (s: string, i: number) => s.slice(0, i).split('\n').length;
/** Every part of a selector list is one of these (`.co-name,.tag` is not the company name). */
const all = (sel: string, re: RegExp) => sel.split(',').every((x) => re.test(x.trim()));
/** The weight tokens (`--fw-band:600` on :root): `var(--fw-band)` is a 600 as much as `600` is. */
const tokensOf = (files: { src: string }[]) =>
  Object.fromEntries(files.flatMap(({ src }) => [...noComments(src).matchAll(/(--fw-[\w-]+)\s*:\s*(\d+)/g)].map((m) => [m[1], +m[2]] as const)));
/** The weights a font-weight value names: numbers (also `on ? 600 : 400`) and weight tokens. */
const weightsIn = (v: string, fw: Record<string, number>) => [
  ...nums(v).filter((n) => n >= 100 && n <= 900 && n % 100 === 0),
  ...[...v.matchAll(/var\(\s*(--fw-[\w-]+)/g)].map((m) => fw[m[1]] ?? 0),
];
/** 400 and 500 anywhere; 600 on the band name and (index.css) the company name; 700 on the wordmark. */
const weightOk = (rel: string, sel: string, w: number) =>
  w === 400 || w === 500 || (w === 600 && (all(sel, BAND) || (rel === 'index.css' && all(sel, CO_NAME)))) || (w === 700 && all(sel, WORDMARK));

/** Weights off the system in a stylesheet, rule by rule. */
function cssWeightDrift(rel: string, css: string, fw: Record<string, number>) {
  const code = noComments(css);
  return cssRules(code).flatMap(({ sel, body, at }) =>
    [...body.matchAll(/font-weight\s*:([^;]*)/g)].flatMap((m) =>
      weightsIn(m[1], fw).filter((w) => !weightOk(rel, sel, w)).map((w) => `${rel}:${lineAt(code, at + m.index!)} ${sel} weight ${w}`)));
}
/** Weights off the system in a component (inline styles: never a 600, which lives in index.css). */
function codeWeightDrift(rel: string, src: string, fw: Record<string, number>) {
  return noComments(src).split('\n').flatMap((l, i) =>
    [...l.matchAll(/font(?:Weight|-weight)\s*:([^,;}]*)/g)]
      .flatMap((m) => weightsIn(m[1], fw).filter((w) => w !== 400 && w !== 500))
      .map((w) => `${rel}:${i + 1} weight ${w}`));
}
/** Off the scale on purpose, one rule and one value each: the money of the year on Cashflow, fitted to its card (owner, 29 Dec
 *  2569: "อยากให้ตรงนี้เด่นๆกว่านี้ได้มั้ยครับ เพราะเป็นสิ่งที่ต้องการแสดงที่สุด"), and how far a consulting project has come, on its page. */
const SIZE_KEPT: Record<string, string> = { '.big .cfk-v': 'min(92px,calc((100cqi - 62px)/var(--em)))', '.pj-big .pj-v': 'min(clamp(72px,9cqi,92px),20cqi)' };
/** Sizes off the scale in a stylesheet, rule by rule (the wordmark and SIZE_KEPT kept). */
function cssSizeDrift(rel: string, css: string) {
  const code = noComments(css);
  return cssRules(code).flatMap(({ sel, body, at }) =>
    all(sel, WORDMARK)
      ? []
      : [...body.matchAll(/font-size\s*:([^;]*)/g)].filter((m) => m[1].trim() !== SIZE_KEPT[sel]).flatMap((m) =>
          nums(m[1]).filter((n) => n >= 6 && n <= 120 && !SCALE.has(n)).map((n) => `${rel}:${lineAt(code, at + m.index!)} ${sel} size ${n}`)));
}
const FW = tokensOf(FILES);

/**
 * A coloured edge down one side of a box or a row (owner, Dec 2569, on the grey rounded band with a blue left
 * edge that headed every group of a list: "ไม่เอากรอบแบบนี้ที่มีสีน้ำเงินอะไรแบบนี้มันดูเป็น ai เกินไป"): none. A group's
 * head is a flat band of colour with its words and its sum on the list's own columns. An edge is drawn three ways, each read
 * here: an inset shadow with only a sideways offset, a side border of 2px or more, a full-height ::before stripe.
 * Kept: grey rails and dividers, and these, where the line is the content itself.
 */
const EDGE_KEPT: Record<string, string> = {
  '.ev-g-line': 'the line of today across the plan of a training run',
  '.pl-ev::before': "the customer's own colour (lib/custColor), on the calendar",
  '.pl-task.cc::before': "the customer's own colour (lib/custColor), on a day's task",
};
const RAIL = /var\(--(line|divider|rail|field)\)/;
const absPx = (v: string) => Math.abs(parseFloat(v));
/** The layers of a box-shadow: split at the commas outside brackets. */
const layers = (v: string) => v.split(/,(?![^(]*\))/).map((x) => x.trim());
const insetEdge = (v: string) =>
  layers(v).some((l) => {
    if (!/(^|\s)inset(\s|$)/.test(l)) return false;
    const [x = '0', y = '0', blur = '0'] = l.replace(/\([^)]*\)/g, '').match(/(?<![\w#.-])-?\d*\.?\d+(?:px)?(?![\w%])/g) ?? [];
    return absPx(x) >= 2 && absPx(y) === 0 && absPx(blur) === 0;
  });
function sideEdges(rel: string, css: string) {
  const code = noComments(css);
  return cssRules(code).flatMap(({ sel, body, at }) => {
    if (sel.split(',').every((x) => EDGE_KEPT[x.trim()])) return [];
    const hits = [...body.matchAll(/(?<![\w-])(box-shadow|border-(?:left|right|inline-start|inline-end)(?:-width)?)\s*:([^;]*)/g)]
      .filter((m) => (m[1] === 'box-shadow' ? insetEdge(m[2]) : !RAIL.test(m[2]) && (m[2].match(/\d*\.?\d+px/g) ?? []).some((w) => absPx(w) >= 2)))
      .map((m) => at + m.index!);
    const w = body.match(/(?<![\w-])width\s*:\s*([\d.]+)px/);
    if (/::(before|after)$/.test(sel) && w && absPx(w[1]) >= 2 && absPx(w[1]) <= 8 && /(left|right):0/.test(body) && /top:0/.test(body) && /bottom:0/.test(body) && !RAIL.test(body)) hits.push(at + w.index!);
    return hits.map((i) => `${rel}:${lineAt(code, i)} ${sel}`);
  });
}
/** The same drawn inline in a component. */
const codeSideEdges = (rel: string, src: string) =>
  noComments(src).split('\n').flatMap((l, i) =>
    /border(?:Left|Right|InlineStart|InlineEnd)(?:Width)?\s*:\s*['"`]?\s*[2-9]/.test(l) || [...l.matchAll(/boxShadow\s*:\s*(['"`])(.*?)\1/g)].some((m) => insetEdge(m[2])) ? [`${rel}:${i + 1}`] : []);

/**
 * Between the items of a line stands a bar, " | ", never the middle dot (owner, 28 Dec 2569: "ไม่เอาเป็น . แบบนี้ใช้ |
 * แบบนี้ในการกั้น … ขอแบบนี้ทั้งเวปเลย"). Read in all of the web's own source, comments and lib/ too, however the dot is
 * written; not in tests, whose saved texts keep it (lib/sep.ts: what the team's sheet already holds is not rewritten,
 * it is shown through shown()).
 */
const everySrc = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? everySrc(p) : /\.(tsx?|css)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : []; });
const DOT = /\u00b7|\\u00b7|\\u\{b7\}|\\xb7|\\0{0,4}b7(?![0-9a-f])|&middot;|&#(?:183|xb7);/gi;
/** Where the dot is the thing itself: what is saved already is told by it. */
const DOT_KEPT: Record<string, string> = {
  'lib/sep.ts': 'the dot of the saved texts, turned into a bar when shown',
};
const dotsIn = (rel: string, src: string) => src.split('\n').flatMap((l, i) => (l.match(DOT) ? [`${rel}:${i + 1} ${l.trim().slice(0, 70)}`] : []));

/** What drew progress as a row of dashes: none of it comes back (owner, 28 Dec 2569: "ไม่เอาแบบนี้แล้ว … ที่เป็นขีด ๆ"). */
const DASHES = /(?<![\w-])(sl-tick|sl-rail|sl-mt|sl-pb|cs-dots|pe-mini|oa-bar|mc-pb|ev-meter)(?![\w-])/;

describe('design system guard', () => {
  for (const { rel, src } of FILES) {
    if (PENDING[rel]) continue;
    const code = noComments(src);
    const lines = code.split('\n');
    it(`${rel}: weights 400/500 only (600 = a group's head, company name; 700 = wordmark)`, () => {
      expect(rel.endsWith('.css') ? cssWeightDrift(rel, src, FW) : codeWeightDrift(rel, src, FW)).toEqual([]);
    });
    it(`${rel}: sizes on the scale`, () => {
      const bad = rel.endsWith('.css')
        ? cssSizeDrift(rel, src)
        : lines.flatMap((l, i) =>
            [...l.matchAll(/font(?:Size|-size)\s*:([^,;}]*)/g)]
              .flatMap((m) => nums(m[1]).filter((n) => n >= 6 && n <= 120))
              .filter((n) => !SCALE.has(n))
              .map((n) => `${rel}:${i + 1} size ${n}`));
      expect(bad).toEqual([]);
    });
    if (/\.(tsx|ts)$/.test(rel))
      it(`${rel}: no decorative glyphs, no "+" on a labelled button`, () => {
        const bad = lines.flatMap((l, i) => (GLYPH.test(l) || PLUS_LABEL.test(l) ? [`${rel}:${i + 1} ${l.trim().slice(0, 70)}`] : []));
        expect(bad).toEqual([]);
      });
  }
  it('the company name: one shared class, used by แผนติดต่อ, ค้นหา, บริษัทที่ติดตาม and the Sales Tracker table', () => {
    const css = noComments(FILES.find((f) => f.rel === 'index.css')!.src);
    const rule = (sel: string) => css.match(new RegExp('^\\s*' + sel.replace(/\./g, '\\.') + '\\{([^}]*)\\}', 'm'))?.[1] ?? '';
    // 600, the darkest ink, a size up from the row's text; a dense table keeps 14px
    expect(rule('.co-name')).toMatch(/font-weight:600/);
    expect(rule('.co-name')).toMatch(/color:var\(--ink\)/);
    expect(rule('.co-name')).toMatch(/font-size:var\(--fs-card\)/);
    expect(rule('.co-name.dense')).toMatch(/font-size:var\(--fs-body\)/);
    expect(rule('.co-name.dense')).not.toMatch(/font-weight/);
    const src = (rel: string) => noComments(FILES.find((f) => f.rel === rel)!.src);
    const uses = (rel: string, re: RegExp) => expect(src(rel), rel).toMatch(re);
    uses('tabs/Plan.tsx', /className="hv-tx pl-who-n co-name"/); // the contact list
    uses('tabs/Plan.tsx', /className="hv-tx pl-task-n co-name"/); // the day's appointments
    uses('tabs/Search.tsx', /className="co-name dense">\{c\.name\}/); // the results table
    uses('tabs/Search.tsx', /className="co-name">\{c\.name\}/); // the phone cards
    uses('tabs/TrackFollow.tsx', /className="co-name">\{r\.c\.name\}/);
    // the Sales Tracker table's customer cell (DealRow), dense so its rows keep their height
    const row = src('tabs/Sales.tsx').match(/function DealRow\([\s\S]*?\n}\n/)?.[0] ?? '';
    expect(row).toMatch(/className="sl-nm-b hv-tx co-name dense"/);
    // the phone cards under the 16px/600 section bands keep 14px, as Cashflow's (review: band and name read alike)
    const card = src('tabs/Sales.tsx').match(/function DealCard\([\s\S]*?\n}\n/)?.[0] ?? '';
    expect(card).toMatch(/className="sl-nm-b hv-tx co-name dense"/);
    // the company's identity line under its name is .t-sec on ค้นหา (table and phone cards) and บริษัทที่ติดตาม
    uses('tabs/Search.tsx', /className="co-name">\{c\.name\}<\/span>\s*<span className="t-sec">/);
    uses('tabs/Search.tsx', /className="co-name dense">\{c\.name\}<\/span>\s*<span className="t-sec sxr-sub">/);
    uses('tabs/TrackFollow.tsx', /className="co-name">\{r\.c\.name\}<\/span>\s*<span className="t-sec"/);
    // a heading over names stays a size up from them (review: 14/500 and 16/500 headings over 14/600 and 16/600 names)
    const px: Record<string, number> = { '--fs-meta': 12, '--fs-sec': 13, '--fs-body': 14, '--fs-card': 16, '--fs-section': 18 };
    const size = (body: string) => px[body.match(/font-size:var\((--fs-[\w-]+)\)/)?.[1] ?? ''] ?? 0;
    const track = cssRules(noComments(FILES.find((f) => f.rel === 'track.css')!.src));
    const feedT = track.find((r) => r.sel === '.tr-feed-t')!.body;
    expect(size(feedT)).toBeGreaterThan(size(rule('.co-name.dense')));
    // …and the registry's own heading a size up from those card titles
    expect(size(track.find((r) => r.sel === '.tr-regh h2')!.body)).toBeGreaterThan(size(feedT));
    expect(size(rule('.pl-day-t b'))).toBeGreaterThan(size(rule('.co-name')));
    // one date column in งานที่กำลังจะถึง: an installment's date as the appointments' (.pl-up-when), a late one red
    expect(rule('.pl-pay.up>small')).toBe(rule('.pl-up-when').replace(/;white-space:nowrap$/, ''));
    expect(css.indexOf('.pl-pay.late>small{color:var(--bad)}')).toBeGreaterThan(css.indexOf('.pl-pay.up>small{'));
    // nowhere else does 600 appear (a component's own rule or an inline style would drift from it), also
    // as a weight token
    const w600 = FILES.flatMap(({ rel, src: s }) =>
      (rel.endsWith('.css') ? cssWeightDrift(rel, s, FW) : codeWeightDrift(rel, s, FW)).filter((x) => / weight 600$/.test(x)));
    expect(w600).toEqual([]);
    expect(FW['--fw-band']).toBe(600);
  });
  it('no coloured edge down the side of a box or a row (owner, Dec 2569: "มันดูเป็น ai เกินไป")', () => {
    expect(FILES.flatMap(({ rel, src }) => (rel.endsWith('.css') ? sideEdges(rel, src) : codeSideEdges(rel, src)))).toEqual([]);
    // the reader sees each way of drawing one, also beside another shadow and inside an @media
    const css = (s: string) => sideEdges('a.css', s);
    expect(css('.a{box-shadow:inset 4px 0 0 var(--brand)}')).toEqual(['a.css:1 .a']);
    expect(css('.a{box-shadow:0 1px 2px rgba(16,40,120,.04), inset 3px 0 0 var(--tint-line)}')).toEqual(['a.css:1 .a']);
    expect(css('.a{box-shadow:var(--brand) 3px 0 0 0 inset}')).toEqual(['a.css:1 .a']);
    expect(css('@media (max-width:760px){\n.a{border-left:4px solid var(--brand)}}')).toEqual(['a.css:2 .a']);
    expect(css(".a::before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--brand)}")).toEqual(['a.css:1 .a::before']);
    expect(codeSideEdges('x.tsx', "<div style={{ borderLeft: '3px solid #1F5BD8' }}>")).toEqual(['x.tsx:1']);
    expect(codeSideEdges('x.tsx', "<div style={{ boxShadow: 'inset 3px 0 0 #1F5BD8' }}>")).toEqual(['x.tsx:1']);
    // a ring, a drop, a hairline and a grey rail are none
    expect(css('.a{box-shadow:inset 0 0 0 2px var(--brand),0 8px 24px -18px rgba(16,40,120,.2)}.b{border-left:1px solid var(--divider)}.c{border-left:2px solid var(--line)}')).toEqual([]);
    // what is kept is still there
    const sels = new Set(FILES.filter((f) => f.rel.endsWith('.css')).flatMap((f) => cssRules(noComments(f.src)).map((r) => r.sel)));
    expect(Object.keys(EDGE_KEPT).filter((k) => !sels.has(k))).toEqual([]);
  });
  it('a bar between the items of a line, never the middle dot (owner, 28 Dec 2569)', () => {
    const all = everySrc(SRC).map((p) => ({ rel: relative(SRC, p).replace(/\\/g, '/'), src: readFileSync(p, 'utf8') }));
    expect(all.filter((f) => !DOT_KEPT[f.rel]).flatMap((f) => dotsIn(f.rel, f.src))).toEqual([]);
    // the reader sees the dot however it is written
    for (const x of ["'a \u00b7 b'", "' \\u00b7 '", "'\\xB7'", "content:'\\00B7'", 'a &middot; b', 'a &#183; b']) expect(dotsIn('x', x), x).toHaveLength(1);
    expect(dotsIn('x', "'a | b' 0xb70 #1fb7a0 \\u00b2")).toEqual([]);
    // the list names files that are there and still need it
    for (const k of Object.keys(DOT_KEPT)) expect(all.some((f) => f.rel === k), k).toBe(true);
    for (const k of Object.keys(DOT_KEPT)) expect(dotsIn(k, all.find((f) => f.rel === k)!.src).length, k).toBeGreaterThan(0);
    // a status has a mark of its own (a dot, a tick): no bar before it, which would hang at the end of a line on a phone
    expect(FILES.flatMap(({ rel, src }) => src.split('\n').flatMap((l, i) => (/\|\s*<(?:Status|StatusMark)\b/.test(l) ? [`${rel}:${i + 1} ${l.trim().slice(0, 70)}`] : [])))).toEqual([]);
  });
  it('a line of several items in whole Thai words is drawn item by item (components/Bits SubBits): as one text it leaves a bar at a line\'s end', () => {
    const ONE = /<Th>\{[^\n]*' \| '[^\n]*\}<\/Th>/;
    expect(FILES.flatMap(({ rel, src }) => src.split('\n').flatMap((l, i) => (ONE.test(l) ? [`${rel}:${i + 1} ${l.trim().slice(0, 70)}`] : [])))).toEqual([]);
    expect(ONE.test("<small><Th>{[a, b].join(' | ')}</Th></small>")).toBe(true);
    expect(ONE.test('<Bits>{w.map((x, i) => <Th key={i}>{x}</Th>)}</Bits>')).toBe(false);
    // so is a small line that names a job's people, who may be long names (a table's one-line cell, csx-tt, ends in "…" instead)
    const PEOPLE = /<small[^>]*>\{\[[^\n]*\bowners(?:Short|Line)\([^\n]*\.join\(' \| '\)\}<\/small>/;
    expect(FILES.flatMap(({ rel, src }) => src.split('\n').flatMap((l, i) => (PEOPLE.test(l) && !l.includes('csx-tt') ? [`${rel}:${i + 1} ${l.trim().slice(0, 70)}`] : [])))).toEqual([]);
    expect(PEOPLE.test("<small>{[ownersShort(d), nx.hint].filter(Boolean).join(' | ')}</small>")).toBe(true);
  });
  it('the rows of a small chart (.ev-bar) are drawn on a phone too: a separator once took their class and hid them (28 Dec 2569)', () => {
    const own = cssRules(noComments(FILES.find((f) => f.rel === 'event.css')!.src)).filter((r) => r.sel === '.ev-bar');
    expect(own.length).toBeGreaterThan(0);
    expect(own.filter((r) => /height:0|white-space:pre-wrap/.test(r.body))).toEqual([]);
  });
  it('progress is one line in one colour, light to deep, never a row of dashes (owner, 28 Dec 2569)', () => {
    expect(FILES.flatMap(({ rel, src }) => noComments(src).split('\n').flatMap((l, i) => (DASHES.test(l) ? [`${rel}:${i + 1} ${l.trim().slice(0, 70)}`] : [])))).toEqual([]);
    const rules = cssRules(noComments(FILES.find((f) => f.rel === 'index.css')!.src)), fill = rules.find((r) => r.sel === '.pg i')!.body;
    // as long as what is done, and deeper with it; the module's own blue at both ends, no amber and no red
    expect(fill).toMatch(/width:calc\(var\(--p\)\*100%\)/);
    expect(fill).toMatch(/opacity:calc\(\.\d+ \+ \.\d+\*var\(--p\)\)/);
    expect([...new Set([...fill.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]))].sort()).toEqual(['--brand', '--brand-deep', '--p']);
  });
  it('the groups of a list are parted by a dark line, space and a large name: no band of colour, no card of their own (owner, 29 Dec 2569: "ไม่ชอบที่คั่นด้วยสีแบบนี้เลย", "ไม่เอาเหมือน ai มาๆเลยครับ")', () => {
    const rules = FILES.filter((f) => f.rel.endsWith('.css')).flatMap((f) => cssRules(noComments(f.src)).map((r) => ({ ...r, rel: f.rel })));
    const of = (sel: string) => rules.filter((r) => r.sel.split(',').some((x) => x.trim() === sel)).map((r) => r.body).join(';');
    // the line over each group, the same in every list: Cashflow's table and its lines on a phone, the Sales Tracker's (on the
    // head, which stays in sight while its rows go by), a checklist's, a phase's in the plan of a consulting project
    const OVER = ['.cg-h>td', '.cg-g', '.sl-sec', '.sl-msec-bar', '.ev-part', '.pjt-h'];
    for (const sel of OVER) expect(of(sel), sel).toMatch(/border-top:2px solid var\(--ink\)/);
    // a group and its head are the sheet they stand on: white at most, no edge at a side, no round corner, no shadow
    const GROUP = /(?:^|[\s>])(?:tr)?\.(?:sl-group|sl-mgroup|sl-sec|sl-msec|sl-msec-bar|ev-part|ev-grp|cg-g|cg-h|pjt-ph|pjt-h)(?:\.[\w-]+)*(?:>\*|[\s>]t[dh])?$/;
    const PLAIN = new Set(['#fff', 'var(--card)', 'none', 'transparent']);
    const mine = rules.flatMap((r) => r.sel.split(',').filter((x) => GROUP.test(x.trim())).map((x) => ({ name: `${r.rel} ${x.trim()}`, body: r.body })));
    const drift = (re: RegExp, ok = (_: string) => false) => mine.flatMap(({ name, body }) => [...body.matchAll(re)].filter((m) => !ok(m[1].trim())).map((m) => `${name} ${m[0]}`));
    expect(drift(/(?<![\w-])background(?:-color)?:([^;}]+)/g, (v) => PLAIN.has(v))).toEqual([]);
    expect(drift(/(?<![\w-])border(?:-left|-right)?:([^;}]+)/g, (v) => /^(?:0|none)$/.test(v))).toEqual([]);
    expect(drift(/(?<![\w-])border-radius:([^;}]+)/g, (v) => v === '0')).toEqual([]);
    expect(drift(/(?<![\w-])box-shadow:([^;}]+)/g, (v) => v === 'none')).toEqual([]);
    // and so is a row: no card, no box of colour round a figure or a word in it
    for (const sel of ['.cg-r>td', '.cg-m', '.sl-mc', '.sl-mc-m', '.sl-nx b', '.jm']) {
      const own = of(sel);
      expect(own, sel).not.toBe('');
      expect([...own.matchAll(/(?<![\w-])(?:background(?:-color)?|border|border-radius|box-shadow):([^;}]+)/g)].filter((m) => !/^(?:0|none|#fff|transparent)$/.test(m[1].trim())).map((m) => `${sel} ${m[0]}`)).toEqual([]);
    }
    // the name: one size over everything else in a list, in the darkest ink, not in a colour; its sum a size under it
    expect(of(':root')).toMatch(/--fs-group:20px/);
    expect(of('.pjt-h h3')).toMatch(/font-size:var\(--fs-group\)/);
    expect(of('.pjt-h .pjt-p')).toMatch(/font-size:var\(--fs-section\)/);
    for (const sel of ['.sl-sec-name', '.ev-grp']) { expect(of(sel), sel).toMatch(/font-size:var\(--fs-group\)/); expect(of(sel), sel).toMatch(/(?<![\w-])color:var\(--ink\)/); }
    for (const sel of ['.sl-s-sum', '.sl-s-tot b']) expect(of(sel), sel).toMatch(/font-size:var\(--fs-section\)/);
    // the bands that were, and their colour, are nowhere any more
    expect(FILES.flatMap(({ rel, src }) => [...noComments(src).matchAll(/--group(?![\w-])|(?<![\w-])cf-m?band(?![\w-])/g)].map((m) => `${rel} ${m[0]}`))).toEqual([]);
  });
  it('the first words of all the cells of a Sales Tracker row stand on one line, whatever takes a second one (owner, 29 Dec 2569, of another table: "ไม่เท่ากัน ช่องค้างรับมันตกลงมา")', () => {
    const rules = cssRules(noComments(FILES.find((f) => f.rel === 'index.css')!.src)), of = (sel: string) => rules.filter((r) => r.sel === sel).map((r) => r.body).join(';');
    expect(of('.sl-table .sl-row>*')).toMatch(/vertical-align:baseline/);
    // what follows a name turns over whole, under it, where the sheet is narrow: nothing cuts it or leaves it out
    expect(of('.sl-table .sl-nm.one')).toMatch(/flex-wrap:wrap/);
    const after = rules.filter((r) => /sl-nm-in/.test(r.sel)).map((r) => r.body).join(';');
    expect(after).not.toBe('');
    expect(after).not.toMatch(/text-overflow|overflow:hidden|visibility:hidden|container/);
    // a head's name on the line of its first sum, where the second stands under it
    expect(of('.sl-sec:has(.k2-ac:not(.none))')).toMatch(/align-items:baseline/);
  });
  it('and so do those of the closed jobs; its columns stand over a dark line, as those of the table and of Waiting beside it do', () => {
    const rules = cssRules(FILES.filter((f) => ['index.css', 'waiting.css', 'status.css'].includes(f.rel)).map((f) => noComments(f.src)).join('\n')), of = (sel: string) => rules.filter((r) => r.sel === sel).map((r) => r.body).join(';');
    expect(of('.sl-ltable td')).toMatch(/vertical-align:baseline/);
    for (const sel of ['.sl-ltable th', '.wt-r.hd']) expect(of(sel), sel).toMatch(/border-bottom:2px solid var\(--ink\)/);
    // (the mark of a result before its word: the line is the word's)
    expect(of('.st-w>span')).toMatch(/align-self:baseline/);
  });
  it('the companies of a joint quotation hang on one thin grey line from the payer\'s name, wherever they are listed (owner, 29 Dec 2569: "ทำให้เป็นเหมือนเส้นข้างหน้าให้รู้หน่อยได้มั้ยครับว่านี้คือเคสรวมกัน")', () => {
    const rules = FILES.filter((f) => f.rel.endsWith('.css')).flatMap((f) => cssRules(noComments(f.src))), of = (sel: string) => rules.filter((r) => r.sel.split(',').some((x) => x.trim() === sel)).map((r) => r.body).join(';');
    // from the row above down to each name, and on past every company but the last: no gap between two of them
    expect(of('.tie::before')).toMatch(/top:0;[^}]*border-width:0 0 1\.5px 1\.5px/);
    expect(of('.tie:not(.end)::after')).toMatch(/top:var\(--tie-y\);bottom:0;border-left:1\.5px solid var\(--tie\)/);
    // grey, not a colour of the brand or of a status, and dark enough to be seen (3 to 1 on white)
    const [r, g, b] = /--tie:#(\w\w)(\w\w)(\w\w)/.exec(of(':root'))!.slice(1).map((x) => parseInt(x, 16) / 255);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.12);
    const lin = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    expect(1.05 / (0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) + 0.05)).toBeGreaterThan(3);
    // where a company is opened in the table, straight down past its frame
    expect(of('.tie.on::before')).toMatch(/height:100%;border-width:0 0 0 1\.5px/);
    expect(of('.tie.on::after')).toMatch(/display:none/);
    // nothing else parts the rows of one case: among the closed jobs, on a computer (cells) and on a phone (rows); in the table; on its card
    for (const x of ['tr.jq-cband:not(.folded)', 'tr.jq-cm:not(.end)']) for (const sel of [`.sl-ltable ${x} td`, `.sl-ltable tbody ${x}`]) expect(of(sel), sel).toMatch(/border-bottom:0/);
    expect(of('.sl-row.jq-m:not(.og)>*')).toMatch(/border-top:0/);
    for (const sel of ['.jm-list', '.jm-r']) expect(of(sel), sel).not.toMatch(/border-(?:top|bottom):1px/);
  });
  it('an amount beside a name in a list keeps its width: on the narrowest phone the name turns over, never the figure ("43,68" over "0")', () => {
    const rules = cssRules(noComments(FILES.find((f) => f.rel === 'cash-groups.css')!.src)), own = rules.filter((r) => r.sel === '.cg-m1>.cf-amt').map((r) => r.body).join(';');
    expect(own).toMatch(/flex:none/);
    expect(own).toMatch(/white-space:nowrap/);
  });
  it('the amounts of a job’s installments in ค้างรับรายลูกค้า stand on one level (owner, 29 Dec 2569, of the table it was: "ไม่เท่ากัน ช่องค้างรับมันตกลงมา")', () => {
    const rules = cssRules(noComments(FILES.find((f) => f.rel === 'owed.css')!.src)), of = (sel: string) => rules.filter((r) => r.sel === sel).map((r) => r.body);
    // the words over an amount, and the day under it, keep to one line each, whatever the installment is called…
    expect(of('.owp-i li>span')[0]).toMatch(/white-space:nowrap/);
    // …and a long amount is set smaller in a line as high as the others: on a computer, and on a phone
    const PX: Record<string, number> = { title: 24, card: 16 }, high = (b: string) => +(PX[/font-size:var\(--fs-(\w+)\)/.exec(b)![1]] * +/line-height:([\d.]+)/.exec(b)![1]).toFixed(2);
    expect(high(of('.owp-i b.long')[0])).toBe(high(of('.owp-i b')[0]));
    expect(of('.owp-i b,.owp-i b.long')).toHaveLength(1);
  });
  it('ค้างรับรายลูกค้า: the job picked on the left, the list right of it, and both in the dark blue of the big card of การเงินรวม › ภาพรวม (owner, 29 Dec 2569: "เอาองค์กรไปไว้ฝั่งขวาแล้วกรอบน้ำเงินมาไว้ซ้าย", and of that card: "ขอเป็นสีนี้")', () => {
    const of = (rel: string, sel: string) => cssRules(noComments(FILES.find((f) => f.rel === rel)!.src)).filter((r) => r.sel === sel).map((r) => r.body)[0];
    // (the list stays first for the keyboard and on paper: it says which job is open; on a phone the job is in the list, under its line)
    expect(of('owed.css', '.owp-b>.owp-d')).toMatch(/(^|;)order:-1/);
    expect(of('owed.css', '.owp-d')).not.toMatch(/(^|;)order:/);
    const [, left, right] = /grid-template-columns:minmax\(0,([\d.]+)fr\) minmax\(0,([\d.]+)fr\)/.exec(of('owed.css', '.owp-b'))!;
    expect(+left).toBeGreaterThan(+right);
    for (const [rel, sel] of [['money.css', '.mo .cfk-c.big'], ['owed.css', '.owp-d'], ['owed.css', '.owp-r:is([aria-selected=true],[aria-expanded=true])']]) expect(of(rel, sel), sel).toMatch(/background:var\(--deep\)/);
    // (the help says where it opens)
    const help = readFileSync(join(SRC, 'lib/helpContent.ts'), 'utf8');
    expect(help).toMatch(/“ค้างรับรายลูกค้า” ใต้การ์ด [^']*กดชื่อลูกค้าเพื่อดูรายละเอียดด้านซ้าย/);
  });
  it('the place pressed on the wave of Waiting has its name in the blue of a switch, as a month of Cashflow has; nothing is drawn round a place (owner, 29 Dec 2569, of the pale box there: "กรอบสีฟ้าๆข้างล่างไม่สวยเลย")', () => {
    const css = (rel: string) => cssRules(noComments(FILES.find((f) => f.rel === rel)!.src)), rules = css('waiting.css');
    const blue = (body = '') => /background:(linear-gradient\([^;]*\))/.exec(body)?.[1], of = (sel: string) => rules.filter((r) => r.sel === sel).map((r) => r.body).join(';');
    expect(of('.wt-s[aria-pressed=true] .nm')).toMatch(/color:#fff/);
    expect(blue(of('.wt-s[aria-pressed=true] .nm'))).toBe(blue(css('cashflow.css').find((r) => r.sel.includes('.cf-col.pick .cf-n'))!.body));
    // no ground and no line round a place in any state, also the two that are no month, on a phone too: what is lit is its name
    const round = rules.filter((r) => r.sel.replace(/\([^()]*\)/g, '').split(',').some((x) => /\.wt-s(?![\w-])[^ ]*$/.test(x.trim()))).map((r) => r.body).join(';');
    expect([...round.matchAll(/(?:^|;)(?:background|box-shadow|outline|border):([^;]*)/g)].map((m) => m[1]).filter((x) => !/^(none|0|transparent)$|Highlight/.test(x))).toEqual([]); // (forced colours show no ground: an outline there)
    expect(of('.wt-s:not(:disabled,[aria-pressed=true]):hover .nm')).toMatch(/background:var\(--tint\)/);
    expect(of('.wt-s:focus-visible .nm')).toMatch(/outline:2px solid/);
  });
  it('the bar of a box that scrolls stands out from its track: 3 to 1 at least, also while it is held', () => {
    const css = (rel: string) => noComments(FILES.find((f) => f.rel === rel)!.src), line = /--line:(#[0-9A-F]{6})/i.exec(css('index.css'))![1];
    const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const boxes = ['owed.css', 'cash-cards.css', 'money.css', 'waiting.css', 'proj.css'].flatMap((rel) => [...css(rel).matchAll(/([^{}]+)\{[^{}]*--track:([^;]+);--thumb:([^;]+);--thumb-on:([^;}]+)/g)].map(([, sel, track, ...on]) => ({ sel: sel.trim(), track: track === 'var(--line)' ? line : track, on })));
    expect(boxes.map((b) => b.sel)).toEqual(['.owp', '.asm-l', '.cfk-us', '.mo-f', '.wt-list', '.pj-rows.scr']);
    for (const b of boxes) for (const c of b.on) expect((lum(b.track) + 0.05) / (lum(c) + 0.05), `${b.sel} ${c} on ${b.track}`).toBeGreaterThanOrEqual(3);
  });
  it('on a phone each installment has room for its whole date and for how it stands ("30 เม.ย. 25…" at 390px)', () => {
    const css = noComments(FILES.find((f) => f.rel === 'owed.css')!.src), px = (re: RegExp) => +re.exec(css)![1];
    // the panel, less its sides, the list's bar, the job's sides and the gaps, by n in a row, less the sides of one
    const sides = 2 * px(/\.owp-b\{display:block;padding:0 (\d+)px/) + px(/\.scr\[data-long\] \.scr-x>div\{padding-right:(\d+)px/) + 2 * px(/\n {2}\.owp-d\{padding:(\d+)px/);
    const gap = px(/\n {2}\.owp-i\{[^}]*gap:(\d+)px/), own = 2 * px(/\n {2}\.owp-i li\{min-height:0;padding:\d+px (\d+)px/);
    const room = (panel: number, n: number) => (panel - sides - gap * (n - 1)) / n - own;
    const two = px(/@container owp \(max-width:([\d.]+)px\)\{\s*\.owp-i\{grid-template-columns:repeat\(2/);
    // "อีก 1,095 วัน" with its ground is 82px wide, the longest date 74px
    expect(room(two, 3)).toBeGreaterThanOrEqual(82);
    expect(room(320 - 2 * 16, 2)).toBeGreaterThanOrEqual(82);
  });
  it('the guard reads each rule on its own, and weight tokens too (review: two ways a 600 slipped past it)', () => {
    const css = (rel: string, s: string) => cssWeightDrift(rel, s, FW).map((x) => x.replace(/^[^ ]+ /, ''));
    // allowed: the company name in index.css, the band name, the wordmark
    expect(css('index.css', '.co-name{font-size:var(--fs-card);font-weight:600}\n.co-name.dense{font-size:var(--fs-body)}')).toEqual([]);
    expect(css('index.css', '.sl-sec-name{font-weight:600}.sl-msec .sl-sec-name{font-weight:var(--fw-band)}')).toEqual([]);
    expect(css('index.css', '@media (max-width:640px){.auth-logo b{font-weight:700}}.brand-word{font-weight:700!important}')).toEqual([]);
    // caught before too: another rule's 600, a .co-name 600 outside index.css, a descendant .co-name
    expect(css('track.css', '.x{font-weight:600}')).toEqual(['.x weight 600']);
    expect(css('track.css', '.co-name{font-weight:600}')).toEqual(['.co-name weight 600']);
    expect(css('index.css', '.fw-name .co-name{font-weight:600}')).toEqual(['.fw-name .co-name weight 600']);
    // a rule sharing a line with an allowed one, a selector list, a rule inside @media
    expect(css('index.css', '.co-name.x{font-size:var(--fs-body)}.tag{font-weight:600}')).toEqual(['.tag weight 600']);
    expect(css('index.css', '.co-name,.tag{font-weight:600}')).toEqual(['.co-name,.tag weight 600']);
    expect(css('index.css', '@media (max-width:560px){.co-name.title{font-size:18px}.tag{font-weight:600}}')).toEqual(['.tag weight 600']);
    // a weight token that is a 600
    expect(css('index.css', '.other{font-weight:var(--fw-band)}')).toEqual(['.other weight 600']);
    expect(css('index.css', '.other{font-weight:var(--fw-name)}')).toEqual([]);
    // inline, in a component: a number, a choice, a token
    expect(codeWeightDrift('x.tsx', "<b style={{ fontWeight: 600 }}>", FW)).toEqual(['x.tsx:1 weight 600']);
    expect(codeWeightDrift('x.tsx', "style={{ fontWeight: on ? 600 : 400 }}", FW)).toEqual(['x.tsx:1 weight 600']);
    expect(codeWeightDrift('x.tsx', "style={{ fontWeight: 'var(--fw-band)' }}", FW)).toEqual(['x.tsx:1 weight 600']);
    // the line a finding names is the declaration's
    expect(cssWeightDrift('a.css', '.a{color:red}\n\n.b{\n  font-weight:600}', FW)).toEqual(['a.css:4 .b weight 600']);
    // sizes are read rule by rule too: the wordmark's own size stays its own only
    expect(cssSizeDrift('index.css', '.brand-word{font-size:19px}')).toEqual([]);
    // what is kept is that one rule with that one value, and it is still there
    for (const [sel, v] of Object.entries(SIZE_KEPT)) {
      expect(cssSizeDrift('a.css', `${sel}{font-size:${v}}`)).toEqual([]);
      expect(cssSizeDrift('a.css', `${sel}{font-size:91px}.b{font-size:${v}}`).length).toBeGreaterThan(1);
      expect(FILES.some((f) => cssRules(noComments(f.src)).some((r) => r.sel === sel && r.body.includes(v))), sel).toBe(true);
    }
    expect(cssSizeDrift('index.css', '.brand-word{font-size:19px}.other{font-size:15px}')).toEqual(['index.css:1 .other size 15']);
    expect(cssSizeDrift('index.css', '.brand-word,.other{font-size:19px}')).toEqual(['index.css:1 .brand-word,.other size 19']);
  });
  it('lists what is still pending (shrink to nothing)', () => {
    expect(Object.keys(PENDING).every((k) => FILES.some((f) => f.rel === k))).toBe(true);
    expect(Object.keys(PENDING)).toEqual([]);
  });
});
