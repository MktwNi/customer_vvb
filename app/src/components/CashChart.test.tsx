/**
 * Cashflow's chart with the soft line of the contacts card laid over its bars (owner, 29 Dec 2569: "แคชโฟเอามาใช้ควบคู่กันได้มั้ย
 * แบบวางทับๆกัน", and the pick แบบ A: the line follows each month's sum). What must hold: the line is of the same figures as
 * the bars, whole through the months that are over and dotted from there on, and the bars stay the buttons they were.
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
import { CashChart, CashKey, type OutSum } from './CashChart';

const sum = (got = 0, late = 0, wait = 0): CashSum => ({ got, late, wait, n: [got, late, wait].filter(Boolean).length });
/** A made-up year: February received; May the most, part of it late; August received and to come; November to come. */
const YEAR = Array.from({ length: 12 }, () => sum());
YEAR[1] = sum(120000);
YEAR[4] = sum(300000, 100000);
YEAR[7] = sum(80000, 0, 60000);
YEAR[10] = sum(0, 0, 200000);
const QUARTERS = [sum(120000), sum(300000, 100000), sum(80000, 0, 60000), sum(0, 0, 200000)];
const AUG = '2026-08-20';
const draw = (p: Partial<ComponentProps<typeof CashChart>> = {}) =>
  renderToStaticMarkup(<CashChart data={YEAR} mode="m" year="2569" today={AUG} pick={null} onPick={() => {}} phone={false} {...p} />);

/** Every point the two parts of the line run through, in the drawing's units (100 a month, 100 from the floor to the axis' end). */
const through = (html: string) => {
  const of = (cls: string) => {
    const d = html.match(new RegExp(`<path class="${cls}" d="([^"]+)"`))?.[1] ?? '';
    return [...d.matchAll(/(?:M|C\S+ \S+ )(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  };
  return { whole: of('ex-ln'), dotted: of('ex-ln dots') };
};
/** The first and the last of them. */
const ends = (html: string) => {
  const p = through(html), two = (l: number[][]) => (l.length ? [l[0], l[l.length - 1]] : []);
  return { whole: two(p.whole), dotted: two(p.dotted) };
};
/** How long each bar is: px on a desktop, the rule of its row on a phone. */
const bars = (html: string) => [...html.matchAll(/<span class="(?:cf-stack|trk)" aria-hidden="true" style="(?:height|width):([^"]+)"/g)].map((m) => m[1]);
/** Each dot: its class, and where it stands, in % of the drawing. */
const dots = (html: string) => [...html.matchAll(/<i class="cf-dot([^"]*)" style="left:([\d.]+)%;top:([\d.]+)%"/g)].map((m) => [m[1].trim(), Math.round(+m[2]), Math.round(+m[3])]);
const count = (html: string, s: string) => html.split(s).length - 1;
/** The chart's styles, and those of its rules that hold on every screen, in their order: selectors, declarations. */
const CSS = ['cashflow.css', 'expense-money.css'].map((f) => readFileSync(join(__dirname, '..', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
const RULES = [...CSS.replace(/@[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ on: m[1].split(',').map((x) => x.trim()), css: m[2] }));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe("the line over Cashflow's bars", () => {
  it('runs through the sums, whole to the last month that is over and dotted from there on', () => {
    // January has none and is on the floor; July is the last month over; December has none
    expect(through(draw())).toEqual({
      whole: [[50, 100], [150, 70], [250, 100], [350, 100], [450, 0], [550, 100], [650, 100]],
      dotted: [[650, 100], [750, 65], [850, 100], [950, 100], [1050, 50], [1150, 100]],
    });
    // the quarters: the first two are over, the second is the most
    expect(ends(draw({ data: QUARTERS, mode: 'q' }))).toEqual({ whole: [[50, 70], [150, 0]], dotted: [[150, 0], [350, 50]] });
  });

  it('a past year is whole to its end; a year to come is dotted from its start', () => {
    expect(ends(draw({ today: '2027-02-01' }))).toEqual({ whole: [[50, 100], [1150, 100]], dotted: [] });
    expect(ends(draw({ today: '2025-12-30' }))).toEqual({ whole: [], dotted: [[50, 100], [1150, 100]] });
  });

  it('a dot stands on every month with money, at its sum, and a full one on the month today is in', () => {
    expect(dots(draw())).toEqual([['', 13, 70], ['', 38, 0], ['now', 63, 65], ['next', 88, 50]]);
    // today's month has its dot on the floor when it has no money
    expect(dots(draw({ today: '2026-06-10' })).find((d) => d[0] === 'now')).toEqual(['now', 46, 100]);
    expect(dots(draw({ today: '2027-02-01' })).map((d) => d[0])).toEqual(['', '', '', '']);
  });

  it('a year with no money has bars, line and dots of nothing', () => {
    const none = draw({ data: YEAR.map(() => sum()) });
    expect(none).not.toMatch(/<svg|cf-dot|cf-stack|NaN|Infinity/);
    expect(count(none, '<button')).toBe(12);
    expect(draw({ data: YEAR.map(() => sum()), phone: true })).not.toMatch(/<svg|cf-dot|NaN|Infinity/);
  });

  it('the month today is in says it is not over; no other does, and no month of another year', () => {
    expect(count(draw(), '<small>ยังไม่จบ</small>')).toBe(1);
    expect(draw()).toMatch(/<b>ส\.ค\.<\/b><small>ยังไม่จบ<\/small>/);
    expect(draw({ today: '2027-02-01' })).not.toContain('ยังไม่จบ');
    // a quarter keeps its months there
    expect(text(draw({ data: QUARTERS, mode: 'q' }))).toContain('ไตรมาส 3 ก.ค.–ก.ย.');
    // the names are a picture to a screen reader: the button says it, on a phone too
    for (const phone of [false, true]) {
      expect(draw({ phone })).toContain('aria-label="สิงหาคม 2569 (ยังไม่จบ): รวม 140,000 บาท | รับแล้ว 80,000 | รอรับ 60,000"');
      expect(count(draw({ phone, today: '2027-02-01' }), 'ยังไม่จบ')).toBe(0);
    }
    expect(draw({ data: QUARTERS, mode: 'q' })).toContain('aria-label="ไตรมาส 3 | ก.ค.–ก.ย. 2569 (ยังไม่จบ): รวม 140,000 บาท');
  });

  it('on a phone it says so under its name, as on a computer (owner, 29 Dec 2569)', () => {
    for (const out of [null, YEAR.map((c) => ({ paid: c.got / 2, unpaid: 0 }))]) {
      const h = draw({ phone: true, out });
      expect(h).toContain('<span>ส.ค.<small>ยังไม่จบ</small></span>');
      expect(count(h, '<small>')).toBe(1);
      expect(draw({ phone: true, out, today: '2027-02-01' })).not.toContain('<small>');
      // the quarters say it nowhere on a computer: nor here
      expect(draw({ phone: true, data: QUARTERS, mode: 'q', out: out && QUARTERS.map((c) => ({ paid: c.got / 2, unpaid: 0 })) })).not.toContain('<small>');
    }
  });

  it('the month picked has a thin line around it, on a phone too; the ring of the keyboard goes over it (owner, 29 Dec 2569)', () => {
    const ring = (on: string) => RULES.flatMap((r, i) => (r.on.includes(on) && r.css.includes('box-shadow') ? [{ i, css: r.css }] : []));
    for (const on of ['.cf-col.pick::before', '.cf-hr.pick::before']) expect(ring(on).map((r) => r.css)).toEqual(['box-shadow:inset 0 0 0 1.5px #5B84E4']);
    // both are one class or state on the same box: the later one is the one seen
    expect(ring('.cf-col:focus-visible::before')[0].i).toBeGreaterThan(ring('.cf-col.pick::before')[0].i);
    // forced colours show no shadow: an outline there, the keyboard's after it
    const forced = CSS.match(/@media \(forced-colors:active\)\{[^}]*\.pick\{[^}]*\}[^}]*\}\}/)?.[0] ?? '';
    expect([...forced.matchAll(/(\.pick|:focus-visible)\{outline:/g)].map((m) => m[1])).toEqual(['.pick', ':focus-visible']);
  });

  it('that line goes round the figure of its month: a chart turns to the short form before the line would cut one', () => {
    // the widest figure of each class as a browser draws it, in px (this month's weight): 888,888 | 8,888,888 | 8,888,888.88
    for (const [cls, fig] of [['f7', 46.7], ['f9', 57.4], ['f12', 75.3]] as const) {
      const around = fig + 2 * (1.5 + 2); // the line and 2px inside it, at both sides
      const px = (re: string) => +(CSS.match(new RegExp(re))?.[1] ?? 0);
      const month = (px(`@container \\(max-width:(\\d+)px\\)\\{\\.${cls} `) + 1 - 56) / 12; // the narrowest with its whole figure, right of the axis' 56px
      expect(month - 2).toBeGreaterThanOrEqual(around); // 1px of it stays free at both sides, whatever the width
      expect(px(`\\.${cls} \\.cf-col\\{--fig:(\\d+)px\\}`)).toBeGreaterThanOrEqual(around);
    }
  });

  it('every month stays a button that says its money, with its figure once over the plot', () => {
    const h = draw({ pick: 4 });
    expect(count(h, '<button')).toBe(12);
    expect(h).toContain('aria-label="พฤษภาคม 2569: รวม 400,000 บาท | รับแล้ว 300,000 | เลยกำหนด 100,000"');
    expect(h).toContain('aria-label="มกราคม 2569: ไม่มีเงินเข้า"');
    expect([count(h, 'aria-pressed="true"'), count(h, 'aria-current="date"')]).toEqual([1, 1]);
    expect(count(h, 'class="cf-val')).toBe(4);
    // what is drawn over the buttons is a picture of them: nothing a screen reader stops at
    expect(h.match(/<div class="cf-(?:line|veil)[^>]*>/g)?.every((d) => d.includes('aria-hidden="true"'))).toBe(true);
  });

  it('a figure has a short form for a chart too narrow for twelve of them, by the longest of the row', () => {
    const at = (n: number) => draw({ data: YEAR.map((c, i) => (i === 1 ? sum(n) : c)) }).match(/<div class="cf-plot([^"]*)"/)?.[1].trim();
    expect([at(98500), at(1234567), at(12345678)]).toEqual(['f7', 'f9', 'f12']);
    expect(draw({ data: YEAR.map((c, i) => (i === 1 ? sum(1234567) : c)) })).toMatch(/<span>1,234,567<\/span><small>1\.23M<\/small>/);
    // four quarters always have the room
    expect(draw({ data: QUARTERS, mode: 'q' })).toContain('<div class="cf-plot"');
  });

  it('the box of a month pointed at opens under the row of figures: its edge cuts through none of the other months', () => {
    // the figures are in the first 22px of the plot (6px, then 12px letters at 1.2 a line); the line's highest point is at 34
    expect([...CSS.matchAll(/\.cf-tip\{[^}]*?(?<![-\w])top:([^;}]+)/g)].map((m) => m[1])).toEqual(['28px']);
  });

  it('a bar ends where the line has its sum, however small one of its parts is', () => {
    // 172px for 400,000: each bar 2px under its point of the line. The parts share its length by their money: two that are
    // too thin to see take their room from the bar, not past its end
    expect(bars(draw())).toEqual(['50px', '170px', '58px', '84px']);
    const h = draw({ data: YEAR.map((c, i) => (i === 4 ? sum(399800, 100, 100) : c)) });
    expect(bars(h)).toEqual(['50px', '170px', '58px', '84px']);
    expect(h).toContain('<i class="got" style="flex-grow:399800"></i><i class="late" style="flex-grow:100"></i><i class="wait" style="flex-grow:100"></i>');
    expect(bars(draw({ phone: true }))).toEqual(['max(3px, 30% - 2px)', 'max(3px, 100% - 2px)', 'max(3px, 35% - 2px)', 'max(3px, 50% - 2px)']);
    // next to nothing is still a bar
    expect(bars(draw({ data: YEAR.map((c, i) => (i === 1 ? sum(20, 10, 10) : c)) }))[0]).toBe('3px');
  });

  it('on a phone it runs down through the ends of the rows, each row with its figure', () => {
    const h = draw({ phone: true });
    expect(ends(h)).toEqual({ whole: [[0, 50], [0, 650]], dotted: [[0, 650], [0, 1150]] });
    expect(dots(h)).toEqual([['', 30, 13], ['', 100, 38], ['now', 35, 63], ['next', 50, 88]]);
    expect(count(h, '<button')).toBe(12);
    expect(text(h)).toContain('พ.ค. 400,000');
  });
});

describe('with money out', () => {
  const OUT: OutSum[] = YEAR.map((_, i) => (i === 4 ? { paid: 500000, unpaid: 0 } : i === 5 ? { paid: 0, unpaid: 20000 } : { paid: 0, unpaid: 0 }));

  it('the line is of the money in: its height is the money in, however much goes out', () => {
    expect(ends(draw({ out: OUT }))).toEqual({ whole: [[50, 100], [650, 100]], dotted: [[650, 100], [1150, 100]] });
    expect(dots(draw({ out: OUT }))).toEqual([['', 13, 70], ['', 38, 0], ['now', 63, 65], ['next', 88, 50]]);
    // a phone's row has one scale for both bars: 400,000 in beside 500,000 out
    expect(dots(draw({ out: OUT, phone: true }))).toEqual([['', 24, 13], ['', 80, 38], ['now', 28, 63], ['next', 40, 88]]);
  });

  it('the bars of both sides are as long as their sums, and share the scale', () => {
    // 282px (172 and the 110 more) for 400,000 in and 500,000 out
    const h = draw({ out: OUT });
    expect(bars(h)).toEqual(['36px', '123px', '42px', '61px']);
    expect(h).toMatch(/<div class="cf-line"[^>]*height:125px"/);
    expect([...h.matchAll(/<span class="cf-ostack" style="height:([^"]+)"/g)].map((m) => m[1])).toEqual(['155px', '4px']);
  });

  it('money out a thousand times the money in leaves the line, low as it is', () => {
    const h = draw({ data: YEAR.map((_, i) => (i === 1 ? sum(1000) : sum())), out: YEAR.map((_, i) => ({ paid: i === 4 ? 1000000 : 0, unpaid: 0 })) });
    expect(h).toMatch(/<div class="cf-line"[^>]*height:5px"/);
    expect(bars(h)).toEqual(['3px']);
  });

  it('money out alone has no line', () => {
    for (const phone of [false, true]) {
      const h = draw({ data: YEAR.map(() => sum()), out: OUT, phone });
      expect(h).not.toMatch(/<svg|NaN|Infinity/);
      expect(count(h, '<button')).toBe(12);
    }
  });
});

describe('the legend', () => {
  const words = (h: string) => [...h.matchAll(/<\/(?:i|svg)>([^<]+)<\/span>/g)].map((m) => m[1]);
  it('names the line first: the sum of a bar, or of the money in when money out is there too', () => {
    expect(words(renderToStaticMarkup(<CashKey />))).toEqual(['ยอดรวม', 'รับแล้ว', 'เลยกำหนด', 'รอรับ']);
    expect(words(renderToStaticMarkup(<CashKey out />))).toEqual(['เงินเข้ารวม', 'รับแล้ว', 'เลยกำหนด', 'รอรับ', 'เงินออก จ่ายแล้ว', 'ค้างจ่าย']);
  });
});

describe('on the page', () => {
  /** Cashflow of `year`, seen on `today`, with one made-up job paid in March 2569. */
  const page = (year: string, today: string) => {
    const e = new GccEngine(), S = emptySales();
    e.store = memoryStore();
    e.loading = false;
    S.deals.d1 = newDeal({ id: 'd1', client: 'Company A', year: '2569', section: 'Retention', order: 0, jobStatus: 'closed', closedDate: '2026-03-10', forecast: 100000, actual: 100000 }, 'เอก', '2026-03-10T03:00:00.000Z');
    S.steps['d1/CLOSED DEAL'] = { d: '2026-03-02', n: 'YES' };
    S.steps['d1/PAY1'] = { d: '2026-03-10', n: '' };
    e.sales = S;
    return renderToStaticMarkup(<AppProvider engine={e}><CashView S={S} today={today} year={year} /></AppProvider>);
  };
  const DOTTED = 'เส้นประคือช่วงที่ยังไม่จบ';

  it('the words under the chart say what is dotted, in a year that has it', () => {
    const now = page('2569', '2026-08-20');
    expect(ends(now).dotted).toEqual([[650, 100], [1150, 100]]);
    expect(count(now, DOTTED)).toBe(1);
    // the year is over, or has no money: nothing is dotted
    expect(ends(page('2569', '2027-02-01')).whole).toEqual([[50, 100], [1150, 100]]);
    expect(page('2569', '2027-02-01')).not.toContain(DOTTED);
    expect(page('2570', '2026-08-20')).not.toContain(DOTTED);
  });
});
