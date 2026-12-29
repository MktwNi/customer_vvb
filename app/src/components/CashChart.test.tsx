/**
 * Cashflow's chart as one soft wave (owner, 29 Dec 2569, of the slim bars with a line laid over them: "ไม่สวยเลยอ่ะครับ …
 * เหมือนแท่งๆอะไรไม่รู้", and the pick of three: แบบ A คลื่นนุ่ม, no bars). What must hold: the wave is of the same sums as the
 * figures under it, a dot stands on every month with money and says its kind, every month stays a button, and money that has
 * not come in is never part of what has ("มันไม่ควรเป็นเงินเข้ามั้ยอ่ะครับเพราะมันยังไม่ได้ … เป็นแค่แผนในการรับ"): a paler line behind, its own word.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ComponentProps } from 'react';
import { GccEngine } from '../lib/engine';
import { emptySales, newDeal, type CashSum } from '../lib/sales';
import { memoryStore } from '../lib/storage';
import { AppProvider } from '../state';
import { CashView } from '../tabs/SalesCash';
import { CashChart, CashKey, boxAt, boxTo, chartTitle, type BoxAt, type OutSum } from './CashChart';

const sum = (got = 0, late = 0, wait = 0): CashSum => ({ got, late, wait, n: [got, late, wait].filter(Boolean).length });
/** A made-up year: February received; May the most, part of it late; August received and to come; November to come. */
const YEAR = Array.from({ length: 12 }, () => sum());
YEAR[1] = sum(120000.4);
YEAR[4] = sum(300000, 100000);
YEAR[7] = sum(80000, 0, 60000);
YEAR[10] = sum(0, 0, 200000);
const QUARTERS = [sum(120000.4), sum(300000, 100000), sum(80000, 0, 60000), sum(0, 0, 200000)];
const NONE = YEAR.map(() => sum());
const AUG = '2026-08-20';
type P = Partial<ComponentProps<typeof CashChart>>;
const draw = (p: P = {}) => renderToStaticMarkup(<CashChart data={YEAR} mode="m" year="2569" today={AUG} pick={null} onPick={() => {}} phone={false} {...p} />);
const count = (html: string, s: string) => html.split(s).length - 1;
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
/** The waves of a drawing (money in, then money out): their html, each with its dots. */
const waves = (html: string) => html.split('<div class="cf-wv').slice(1);
/** Every point the wave's line runs through, in the drawing's units (100 a month, 100 from the floor to the largest sum). */
const line = (html: string, plan = '') => {
  const d = html.match(new RegExp(`<path class="cf-wl${plan && ' plan'}" d="([^"]+)"`))?.[1] ?? '';
  let y = 0;
  return [...d.matchAll(/(?:M|C\S+ \S+ )(-?[\d.]+),(-?[\d.]+)|H([\d.]+)/g)].map((m) => (m[3] ? [+m[3], y] : [+m[1], (y = +m[2])]));
};
/** The shades of the line along the year: how much of it shows (0 or 1) at both ends and at every month between. */
const shows = (html: string, key = 'l') => [...(html.match(new RegExp(`<linearGradient id="[^"]*${key}"[\\s\\S]*?</linearGradient>`))?.[0] ?? '').matchAll(/stop-opacity="(\d)"/g)].map((m) => +m[1]);
/** Each dot: its kind, and where it stands, in % of the drawing. */
const dots = (html: string) => [...html.matchAll(/<i class="cf-dot ([^"]*)" style="left:([\d.]+)%;top:([\d.]+)%"/g)].map((m) => [m[1], Math.round(+m[2]), Math.round(+m[3])]);
/** What a month's button shows under the wave, by its place. */
const under = (html: string, i: number) => text(html.split('<button').slice(1)[i].split('</button>')[0].replace(/^[^>]*>/, '').replace(/<small class="sh">[^<]*<\/small>/g, ''));
/** The chart's styles, and those of its rules that hold on every screen, in their order: selectors, declarations. */
const CSS = ['cashflow.css', 'expense-money.css'].map((f) => readFileSync(join(__dirname, '..', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
const RULES = [...CSS.replace(/@[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ on: m[1].split(/,(?![^(]*\))/).map((x) => x.trim()), css: m[2] }));

describe('the wave of the money in', () => {
  it('is one line through what came in in every month, level from edge to edge', () => {
    // January has none and is on the floor; of May's 400,000, the most of the year, 300,000 is in; November has only a plan
    expect(line(draw())).toEqual([[0, 100], [50, 100], [150, 70], [250, 100], [350, 100], [450, 25], [550, 100], [650, 100], [750, 80], [850, 100], [950, 100], [1050, 100], [1150, 100], [1200, 100]]);
    expect(line(draw({ data: QUARTERS, mode: 'q' }))).toEqual([[0, 70], [50, 70], [150, 25], [250, 80], [350, 100], [400, 100]]);
  });

  it('behind it, on the same scale, a paler one of what the months come to once the plan is in', () => {
    expect(line(draw(), 'plan')).toEqual([[0, 100], [50, 100], [150, 70], [250, 100], [350, 100], [450, 0], [550, 100], [650, 100], [750, 65], [850, 100], [950, 100], [1050, 50], [1150, 100], [1200, 100]]);
    const h = draw();
    expect(h.indexOf('cf-wl plan')).toBeLessThan(h.indexOf('class="cf-wl"')); // (drawn first: the money that is in lies over it)
    // all of it in: that line alone; none of it: the plan's alone
    const all = draw({ data: YEAR.map((c) => sum(c.got)) }), none = draw({ data: YEAR.map((c) => sum(0, 0, c.got)) });
    expect([line(all).length, line(all, 'plan').length]).toEqual([14, 0]);
    expect([line(none).length, line(none, 'plan').length]).toEqual([0, 14]);
  });

  it('fades out where a month has nothing, and at both ends', () => {
    expect(shows(draw())).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0]);
    expect(shows(draw(), 'p')).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
    expect(shows(draw({ data: QUARTERS, mode: 'q' }))).toEqual([0, 1, 1, 1, 0, 0]);
  });

  it('has no bars, no axis and nothing dotted, in this year, a past one and one to come', () => {
    for (const today of [AUG, '2027-02-01', '2025-12-30'])
      for (const phone of [false, true]) expect(draw({ today, phone })).not.toMatch(/dots|cf-stack|cf-grid|cf-yl|class="trk|stroke-dasharray/);
    expect(CSS).not.toMatch(/\.cf-(stack|ostack|grid|yl|veil|line)\b|\.trk\b/);
  });

  it('a dot stands on what came in in a month, and one on its plan, which tells the kind: late before still to come', () => {
    expect(dots(draw())).toEqual([['got', 13, 70], ['got', 38, 25], ['late', 38, 0], ['got', 63, 80], ['wait', 63, 65], ['wait', 88, 50]]);
    const all = YEAR.map((c, i) => (i === 2 ? sum(0, 10, 10) : c));
    expect(dots(draw({ data: all }))[1][0]).toBe('late');
    // the month picked is lit, both of them
    expect(dots(draw({ pick: 4 })).map((d) => d[0])).toEqual(['got', 'got on', 'late on', 'got', 'wait', 'wait']);
  });

  it('too near each other for two, one dot says both: what is in, where it stands, and round it a ring in the colour of what is not', () => {
    const near = (late: number, wait: number) => dots(draw({ data: YEAR.map((_, i) => (i === 1 ? sum(100000, late, wait) : sum())) }));
    expect(near(0, 5000)).toEqual([['got ring-wait', 13, 5]]);
    expect(near(2000, 3000)).toEqual([['got ring-late', 13, 5]]); // (late before still to come, as every dot)
    // in the colours of the two dots it stands for
    const css = (on: string) => RULES.filter((r) => r.on.includes(on)).map((r) => r.css).join(';');
    expect([css('.cf-dot.ring-late'), css('.cf-dot.ring-wait')]).toEqual(['--ring:var(--mark-no)', '--ring:#5B84E4']);
  });

  it('is never as pale as the plan behind it, and can be made out on white all along the year', () => {
    const lum = (c: number[]) => c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const onWhite = (h: string, key: string) => [...(h.match(new RegExp(`<linearGradient id="[^"]*${key}"[\\s\\S]*?</linearGradient>`))?.[0] ?? '').matchAll(/stop-color="rgb\((\d+) (\d+) (\d+)\)"/g)].map((m) => 1.05 / (lum(m.slice(1).map(Number)) + 0.05));
    const h = draw(), got = onWhite(h, 'l'), plan = onWhite(h, 'p');
    expect([got.length, plan.length]).toEqual([14, 14]);
    expect(Math.min(...got)).toBeGreaterThanOrEqual(2.995);
    expect(Math.min(...got)).toBeGreaterThan(Math.max(...plan) + 0.5);
    // light to deep
    expect([...got].sort((a, b) => a - b)).toEqual(got);
  });

  it('a year with no money says so in place of the wave, and its months stay', () => {
    for (const phone of [false, true]) {
      const h = draw({ data: NONE, phone });
      expect(h).not.toMatch(/<svg|cf-dot (got|late|wait)|NaN|Infinity/);
      expect(text(h)).toContain('ยังไม่มีเงินเข้าและแผนรับเงินในปีนี้');
    }
    expect(count(draw({ data: NONE }), '<button')).toBe(12);
    // the words lie over the columns, which are pressed all the same
    expect(RULES.find((r) => r.on.includes('.cf-plot .cf-none'))!.css).toContain('pointer-events:none');
  });
});

describe('under the wave', () => {
  it('every month has its name and what came in in it, in whole baht; what is late or still to come is said apart, in words', () => {
    const h = draw();
    expect(count(h, '<button')).toBe(12);
    expect(under(h, 0)).toBe('ม.ค.');
    expect(under(h, 1)).toBe('ก.พ. 120,000');
    expect(under(h, 4)).toBe('พ.ค. 300,000 เลยกำหนด 100,000');
    expect(under(h, 7)).toBe('ส.ค. 80,000 รอรับ 60,000 ยังไม่จบ');
    // nothing of it is in: the sum with its word, not a second time
    expect(under(h, 10)).toBe('พ.ย. 200,000 รอรับ');
    expect(under(draw({ data: YEAR.map((c, i) => (i === 1 ? sum(0, 48600) : c)) }), 1)).toBe('ก.พ. 48,600 เลยกำหนด');
    expect(under(draw({ data: YEAR.map((c, i) => (i === 1 ? sum(0, 20000, 5000) : c)) }), 1)).toBe('ก.พ. 25,000 เลยกำหนด 20,000 รอรับ 5,000');
  });

  it('the bold figure is money that is in, on a computer and on a phone: a plan never is one', () => {
    const bold = (h: string) => [...h.matchAll(/<b>([\s\S]*?)<\/b>/g)].map((m) => text(m[1].replace(/<small[\s\S]*?<\/small>/g, '')));
    for (const phone of [false, true]) {
      expect(bold(draw({ phone })).filter((x) => x !== '—')).toEqual(['120,000', '300,000', '80,000']);
      expect([...draw({ phone }).matchAll(/class="cf-pl( late)?">/g)].map((m) => m[1] ?? '')).toEqual(['']);
      expect(draw({ phone, data: YEAR.map((_, i) => (i === 1 ? sum(0, 48600) : sum())) })).toContain('class="cf-pl late"');
    }
  });

  it('the month today is in says it is not over, and so does the quarter; no other does, nor any of another year', () => {
    expect(under(draw({ today: '2026-06-10' }), 5)).toBe('มิ.ย. ยังไม่จบ');
    const q = draw({ data: QUARTERS, mode: 'q' });
    expect([0, 1, 2, 3].map((i) => under(q, i))).toEqual(['ไตรมาส 1 ม.ค.–มี.ค. 120,000', 'ไตรมาส 2 เม.ย.–มิ.ย. 300,000 เลยกำหนด 100,000', 'ไตรมาส 3 ก.ค.–ก.ย. 80,000 รอรับ 60,000 ยังไม่จบ', 'ไตรมาส 4 ต.ค.–ธ.ค. 200,000 รอรับ']);
    for (const today of ['2027-02-01', '2025-12-30']) for (const phone of [false, true]) expect(draw({ today, phone })).not.toContain('ยังไม่จบ');
  });

  it('every month stays a button that says its money to the satang, to a screen reader too', () => {
    const h = draw({ pick: 4 });
    expect(h).toContain('aria-label="กุมภาพันธ์ 2569: รับแล้ว 120,000.4 บาท"');
    expect(h).toContain('aria-label="พฤษภาคม 2569: รับแล้ว 300,000 บาท | เลยกำหนด 100,000 | รวมถ้ารับครบ 400,000"');
    expect(h).toContain('aria-label="สิงหาคม 2569 (ยังไม่จบ): รับแล้ว 80,000 บาท | รอรับ 60,000 | รวมถ้ารับครบ 140,000"');
    expect(h).toContain('aria-label="พฤศจิกายน 2569: ยังไม่มีเงินเข้า | รอรับ 200,000"');
    expect(h).toContain('aria-label="มกราคม 2569: ไม่มีเงินเข้า"');
    expect([count(h, 'aria-pressed="true"'), count(h, 'aria-current="date"')]).toEqual([1, 1]);
    expect(draw({ data: QUARTERS, mode: 'q' })).toContain('aria-label="ไตรมาส 3 | ก.ค.–ก.ย. 2569 (ยังไม่จบ): รับแล้ว 80,000 บาท');
    // the wave is a picture of them: nothing a screen reader stops at
    expect(waves(h).every((w) => /^[^>]*aria-hidden="true"/.test(w))).toBe(true);
  });

  it('a figure has a short form for a chart too narrow for twelve of them, by the longest of the year', () => {
    const at = (n: number) => draw({ data: YEAR.map((c, i) => (i === 1 ? sum(n) : c)) }).match(/<div class="cf-plot([^"]*)"/)?.[1].trim();
    expect([at(98500.55), at(1234567.89), at(12345678), at(123456789)]).toEqual(['f7', 'f9', 'f10', 'f11']);
    expect(draw({ data: YEAR.map((c, i) => (i === 1 ? sum(1234567.89) : c)) })).toMatch(/<span>1,234,568<\/span><small class="sh">1\.23M<\/small>/);
    // four quarters always have the room
    expect(draw({ data: QUARTERS, mode: 'q' })).toContain('<div class="cf-plot"');
    // the widest sum of each class as a browser draws it, in px (14px, the weight of the sums): 888,888 | 8,888,888 | 88,888,888 | 888,888,888.
    // Between the lines of the box of a month picked, with 2px free at both sides, it needs its room, or all twelve turn short
    for (const [cls, fig] of [['f7', 54.5], ['f9', 67], ['f10', 75.3], ['f11', 83.8]] as const) {
      const month = (+(CSS.match(new RegExp(`@container \\(max-width:(\\d+)px\\)\\{\\.cf-plot\\.${cls} `))?.[1] ?? 0) + 1) / 12;
      expect(month - 2 * 1).toBeGreaterThanOrEqual(fig + 2 * (1.5 + 2));
    }
  });

  it('the month picked has its name in the blue of a switch, on a computer and on a phone; nothing is drawn round a month (owner, 29 Dec 2569, of the pale box with a line: "กรอบสีฟ้าๆข้างล่างไม่สวยเลย")', () => {
    const of = (on: string) => RULES.filter((r) => r.on.includes(on)).map((r) => r.css).join(';'), blue = (css: string) => /background:(linear-gradient\([^;]*\));color:#fff/.exec(css)?.[1];
    const seg = readFileSync(join(__dirname, '..', 'cash-cards.css'), 'utf8').match(/\.cfp \.seg>button\[aria-pressed=true\]\{([^}]*)\}/)![1];
    expect(blue(seg)).toBeTruthy();
    for (const on of ['.cf-col.pick .cf-n', '.cf-hr.pick .cf-n']) expect(blue(of(on)), on).toBe(blue(seg));
    // …which goes over the pale one of the month today is in: as strong a rule, and a later one
    const at = (on: string) => RULES.findIndex((r) => r.on.includes(on) && r.css.includes('background'));
    expect(at('.cf-col.pick .cf-n')).toBeGreaterThan(at('.cf-col.now .cf-n'));
    // no box in any state: also the one pointed at and the one the keyboard is on have it on their name
    expect(CSS).not.toMatch(/\.cf-(col|hr)[^{}]*::before/);
    expect(CSS).toMatch(/\.cf-col:hover \.cf-n\{background:/);
    expect(of('.cf-col:focus-visible .cf-n')).toMatch(/outline:2px solid/);
    // forced colours show no ground: an outline there, the keyboard's after it
    const forced = CSS.match(/@media \(forced-colors:active\)\{[^}]*\.pick\{[^}]*\}[^}]*\}\}/)?.[0] ?? '';
    expect([...forced.matchAll(/(\.pick|:focus-visible)\{outline:/g)].map((m) => m[1])).toEqual(['.pick', ':focus-visible']);
    // …and both after the rule that leaves the ring to the name: it is as strong, so the later one is seen
    expect(CSS.indexOf('.cf-col:focus-visible{outline:none}')).toBeGreaterThan(-1);
    expect(CSS.indexOf(forced)).toBeGreaterThan(CSS.indexOf('.cf-col:focus-visible{outline:none}'));
  });

  it('the box of a month: of the one pointed at, else of the one the keyboard is on; Esc shuts it until either goes to another', () => {
    const none: BoxAt = { over: null, kept: null, shut: false };
    const go = (...steps: Partial<BoxAt>[]) => steps.reduce<BoxAt>((t, p) => boxTo(t, p), none);
    expect(boxAt(none)).toBeNull();
    expect(boxAt(go({ over: 3 }))).toBe(3);
    // the pointer leaves the chart, or was never on it: the month the keyboard is on keeps its box
    expect(boxAt(go({ kept: 5 }, { over: 3 }))).toBe(3);
    expect(boxAt(go({ kept: 5 }, { over: 3 }, { over: null }))).toBe(5);
    // Esc: shut, and still shut when the pointer only leaves; the next month opens its own
    expect(boxAt(go({ over: 3 }, { shut: true }))).toBeNull();
    expect(boxAt(go({ kept: 5 }, { over: 3 }, { shut: true }, { over: null }))).toBeNull();
    expect(boxAt(go({ over: 3 }, { shut: true }, { over: 4 }))).toBe(4);
    expect(boxAt(go({ kept: 5 }, { shut: true }, { kept: null }, { kept: 6 }))).toBe(6);
  });

  it('the box of a month pointed at ends at the floor of the wave: it covers no name and no sum', () => {
    expect([...CSS.matchAll(/\.cf-tip\{[^}]*\}/g)].map((m) => m[0].match(/(?<![-\w])(?:top|bottom):[^;}]+(?:\([^)]*\)\))?/)?.[0])).toEqual(['bottom:calc(100% - var(--h))']);
  });
});

describe('on a phone', () => {
  it('a small wave, and under it a row for every month with money, this month and the one picked', () => {
    const h = draw({ phone: true, today: '2026-06-10' });
    expect(line(h).length).toBe(14);
    expect([0, 1, 2, 3, 4].map((i) => under(h, i))).toEqual(['ก.พ. 120,000', 'พ.ค. 300,000 เลยกำหนด 100,000', 'มิ.ย. ยังไม่จบ —', 'ส.ค. 80,000 รอรับ 60,000', 'พ.ย. 200,000 รอรับ']);
    expect(count(h, '<button')).toBe(5);
    expect(count(draw({ phone: true, pick: 2, today: '2027-02-01' }), '<button')).toBe(5);
    // the quarters are four, with money or without
    expect(count(draw({ phone: true, data: QUARTERS.map((c, i) => (i ? c : sum())), mode: 'q' }), '<button')).toBe(4);
  });

  it('a row says the same as on a computer, to a screen reader too, and calls back with its month', () => {
    const h = draw({ phone: true, pick: 7 });
    expect(h).toContain('aria-label="สิงหาคม 2569 (ยังไม่จบ): รับแล้ว 80,000 บาท | รอรับ 60,000 | รวมถ้ารับครบ 140,000"');
    expect([count(h, 'aria-pressed="true"'), count(h, 'aria-current="date"')]).toEqual([1, 1]);
    // (what the word says stands beside the name, not in the pill of the one picked)
    expect(h).toContain('<span class="cf-n">ส.ค.</span> <small>ยังไม่จบ</small>');
    // each row has the dot of its month in the wave
    expect([...h.matchAll(/<i class="cf-dot ([a-z]+)"><\/i>/g)].map((m) => m[1])).toEqual(['got', 'late', 'wait', 'wait']);
  });
});

describe('with money out', () => {
  const OUT: OutSum[] = YEAR.map((_, i) => (i === 4 ? { paid: 500000, unpaid: 0 } : i === 5 ? { paid: 0, unpaid: 20000 } : { paid: 0, unpaid: 0 }));
  const high = (html: string) => waves(html).map((w) => +(w.match(/height:(\d+)px/)?.[1] ?? NaN));

  it('its own wave runs under the floor, on the scale of the money in', () => {
    const h = draw({ out: OUT }), [up, down] = waves(h);
    expect(waves(h)).toHaveLength(2);
    expect(dots(up)).toEqual(dots(draw()));
    expect(dots(down)).toEqual([['xpaid', 38, 0], ['xdue', 46, 96]]);
    // 400,000 in over 500,000 out
    const [a, b] = high(h);
    expect(Math.abs(a / 400000 - b / 500000)).toBeLessThan(0.000003);
    // the money in keeps its height while the money out is small
    expect(high(draw({ out: OUT.map((o) => ({ paid: o.paid / 100, unpaid: 0 })) }))[0]).toBe(high(draw())[0]);
  });

  it('neither side is ever drawn taller than its money, however little it is next to the other', () => {
    for (const phone of [false, true])
      for (const part of [2, 0.5, 0.1, 0.01, 0.001]) {
        const [a, b] = high(draw({ phone, out: YEAR.map((_, i) => ({ paid: i === 4 ? 400000 * part : 0, unpaid: 0 })) }));
        expect(Math.abs(b - Math.max(1, a * part)), `${phone} ${part}`).toBeLessThanOrEqual(1);
      }
  });

  it('a dot has its room beside the floor on both sides: one of the money out never lies on one of the money in', () => {
    const h = draw({ out: OUT }), [a, b] = high(h), all = (x: string) => +x.match(/--h:(\d+)px/)![1];
    // (10px across, with a white line of 2.5px round it)
    expect(h).toContain('<div class="cf-draw" style="--gap:15px">');
    expect(all(h) - a - b).toBe(all(draw()) - high(draw())[0] + 15);
    expect(draw({ out: OUT, phone: true })).toContain('<div class="cf-draw" style="--gap:15px">');
    expect(RULES.find((r) => r.on.includes('.cf-wv+.cf-wv'))!.css).toContain('margin-top:var(--gap)');
  });

  it('a month says what goes out under what comes in, and the screen reader hears both', () => {
    const h = draw({ out: OUT });
    expect(under(h, 4)).toBe('พ.ค. 300,000 เลยกำหนด 100,000 ออก 500,000');
    expect(under(h, 5)).toBe('มิ.ย. ออก 20,000');
    expect(h).toContain('aria-label="พฤษภาคม 2569: รับแล้ว 300,000 บาท | เลยกำหนด 100,000 | รวมถ้ารับครบ 400,000 | เงินออก 500,000 บาท | เงินออก จ่ายแล้ว 500,000 | คงเหลือสุทธิ -200,000"');
    expect(h).toContain('aria-label="มิถุนายน 2569: ไม่มีเงินเข้า | เงินออก 20,000 บาท | ค้างจ่าย 20,000"');
    // what is left, as the box of the month says it: of what is in and paid, so not where neither is
    expect(draw({ out: OUT.map(() => ({ paid: 20000.5, unpaid: 0 })) })).toContain('aria-label="กุมภาพันธ์ 2569: รับแล้ว 120,000.4 บาท | เงินออก 20,000.5 บาท | เงินออก จ่ายแล้ว 20,000.5 | คงเหลือสุทธิ 99,999.9"');
    expect(draw()).not.toContain('คงเหลือสุทธิ');
    const m = draw({ out: OUT, phone: true });
    expect(under(m, 1)).toBe('พ.ค. 300,000 เลยกำหนด 100,000 ออก 500,000');
    expect(under(m, 2)).toBe('มิ.ย. — ออก 20,000');
  });

  it('a side so low that its line would be a row of flat dashes has its dots alone', () => {
    const little = waves(draw({ out: OUT.map((o) => ({ paid: o.paid / 100, unpaid: o.unpaid / 100 })) }))[1];
    expect([little.includes('<path'), dots(little).map((d) => d[0])]).toEqual([false, ['xpaid', 'xdue']]);
    for (const phone of [false, true]) expect(waves(draw({ out: OUT, phone })).every((w) => w.includes('class="cf-wl"'))).toBe(true);
  });

  it('money out a thousand times the money in still leaves the money in its dot; money out alone has one wave', () => {
    const h = draw({ data: YEAR.map((_, i) => (i === 1 ? sum(1000) : sum())), out: YEAR.map((_, i) => ({ paid: i === 4 ? 1000000 : 0, unpaid: 0 })) });
    expect([high(h)[0], dots(waves(h)[0])]).toEqual([1, [['got', 13, 0]]]);
    for (const phone of [false, true]) {
      const only = draw({ data: NONE, out: OUT, phone });
      expect(waves(only)).toHaveLength(1);
      expect(only).toContain('<div class="cf-draw">');
      expect(only).not.toMatch(/NaN|Infinity|ยังไม่มีเงินเข้า/);
    }
    // none goes out: the chart of the money in alone
    expect(draw({ out: YEAR.map(() => ({ paid: 0, unpaid: 0 })) })).toBe(draw());
  });
});

describe('the legend', () => {
  const words = (h: string) => [...h.matchAll(/<\/i>([^<]+)<\/span>/g)].map((m) => m[1]);
  it('names the lines and the dots the year has, and no other', () => {
    const key = (data: CashSum[], out?: OutSum[]) => renderToStaticMarkup(<CashKey data={data} out={out} />);
    // (over money that is in, the pale line is what both come to; a plan alone is its own)
    expect(words(key(YEAR))).toEqual(['รับแล้ว', 'รวมถ้ารับครบ', 'เลยกำหนด', 'รอรับ']);
    expect(words(key(YEAR.map((c) => sum(c.got))))).toEqual(['รับแล้ว']);
    expect(words(key(YEAR.map((c) => sum(0, 0, c.got))))).toEqual(['แผนรับเงิน', 'รอรับ']);
    expect(words(key(YEAR, YEAR.map((c) => ({ paid: c.got, unpaid: 0 }))))).toEqual(['รับแล้ว', 'รวมถ้ารับครบ', 'เลยกำหนด', 'รอรับ', 'เงินออก จ่ายแล้ว']);
    expect(words(key(NONE, YEAR.map(() => ({ paid: 1, unpaid: 1 }))))).toEqual(['เงินออก จ่ายแล้ว', 'ค้างจ่าย']);
    expect(key(NONE)).toBe('');
  });
});

describe('what the chart is called', () => {
  it('by the money the year has: a year with only a plan is not called money in', () => {
    const got = YEAR.map((c) => sum(c.got)), plan = YEAR.map((c) => sum(0, 0, c.got)), out = YEAR.map(() => ({ paid: 1, unpaid: 0 }));
    expect(chartTitle(got, null, 'm')).toBe('เงินเข้ารายเดือน');
    expect(chartTitle(YEAR, null, 'm')).toBe('เงินเข้าและแผนรับเงินรายเดือน');
    expect(chartTitle(plan, null, 'q')).toBe('แผนรับเงินรายไตรมาส');
    expect(chartTitle(got, out, 'm')).toBe('เงินเข้าและเงินออกรายเดือน');
    expect(chartTitle(YEAR, out, 'm')).toBe('เงินเข้า แผนรับเงิน และเงินออกรายเดือน');
    expect(chartTitle(NONE, null, 'm')).toBe('เงินเข้ารายเดือน');
  });
});

describe('on the page', () => {
  /** Cashflow of 2569, seen on `today`, with one made-up job paid in March. */
  const page = (today: string) => {
    const e = new GccEngine(), S = emptySales();
    e.store = memoryStore();
    e.loading = false;
    S.deals.d1 = newDeal({ id: 'd1', client: 'Company A', year: '2569', section: 'Retention', order: 0, jobStatus: 'closed', closedDate: '2026-03-10', forecast: 100000, actual: 100000 }, 'เอก', '2026-03-10T03:00:00.000Z');
    S.steps['d1/CLOSED DEAL'] = { d: '2026-03-02', n: 'YES' };
    S.steps['d1/PAY1'] = { d: '2026-03-10', n: '' };
    e.sales = S;
    return renderToStaticMarkup(<AppProvider engine={e}><CashView S={S} today={today} year="2569" /></AppProvider>);
  };

  it('the words under the chart speak of months, not of bars or dots of a line, and claim nothing of VAT (owner, 29 Dec 2569: the sums are typed after tax withheld)', () => {
    const html = page('2026-03-20');
    const chart = html.slice(html.indexOf('aria-labelledby="cf-chart-t"')); // (the owed table over it has a foot of its own)
    const foot = text(chart.match(/<div class="cf-foot">([\s\S]*?)<\/div>/)![1]);
    expect(foot).toBe('นับเฉพาะงานที่ได้งานแล้ว (YES) รวมงานที่ปิดแล้ว | กดเดือนเพื่อเปิดเดือนนั้นในส่วนตรวจรับเงินด้านล่าง');
    expect(text(html)).toContain('ยอดตรงกับ มี.ค. ในกราฟ');
    expect(text(html)).not.toMatch(/เส้นประ|แท่ง/);
  });
});
