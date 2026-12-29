/**
 * Cashflow's chart as one soft wave (owner, 29 Dec 2569, of the slim bars with a line laid over them: "ไม่สวยเลยอ่ะครับ …
 * เหมือนแท่งๆอะไรไม่รู้", and the pick of three: แบบ A คลื่นนุ่ม, no bars). What must hold: the wave is of the same sums as the
 * figures under it, a dot stands on every month with money and says its kind, and every month stays a button.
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
const line = (html: string) => {
  const d = html.match(/<path class="cf-wl" d="([^"]+)"/)?.[1] ?? '';
  let y = 0;
  return [...d.matchAll(/(?:M|C\S+ \S+ )(-?[\d.]+),(-?[\d.]+)|H([\d.]+)/g)].map((m) => (m[3] ? [+m[3], y] : [+m[1], (y = +m[2])]));
};
/** The shades of the line along the year: how much of it shows (0 or 1) at both ends and at every month between. */
const shows = (html: string) => [...(html.match(/<linearGradient id="[^"]*l"[\s\S]*?<\/linearGradient>/)?.[0] ?? '').matchAll(/stop-opacity="(\d)"/g)].map((m) => +m[1]);
/** Each dot: its kind, and where it stands, in % of the drawing. */
const dots = (html: string) => [...html.matchAll(/<i class="cf-dot ([^"]*)" style="left:([\d.]+)%;top:([\d.]+)%"/g)].map((m) => [m[1], Math.round(+m[2]), Math.round(+m[3])]);
/** What a month's button shows under the wave, by its place. */
const under = (html: string, i: number) => text(html.split('<button').slice(1)[i].split('</button>')[0].replace(/^[^>]*>/, '').replace(/<small class="sh">[^<]*<\/small>/g, ''));
/** The chart's styles, and those of its rules that hold on every screen, in their order: selectors, declarations. */
const CSS = ['cashflow.css', 'expense-money.css'].map((f) => readFileSync(join(__dirname, '..', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
const RULES = [...CSS.replace(/@[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ on: m[1].split(/,(?![^(]*\))/).map((x) => x.trim()), css: m[2] }));

describe('the wave of the money in', () => {
  it('is one line through the sum of every month, level from edge to edge', () => {
    // January has none and is on the floor; May is the most; December has none
    expect(line(draw())).toEqual([[0, 100], [50, 100], [150, 70], [250, 100], [350, 100], [450, 0], [550, 100], [650, 100], [750, 65], [850, 100], [950, 100], [1050, 50], [1150, 100], [1200, 100]]);
    expect(line(draw({ data: QUARTERS, mode: 'q' }))).toEqual([[0, 70], [50, 70], [150, 0], [250, 65], [350, 50], [400, 50]]);
  });

  it('fades out where a month has nothing, and at both ends', () => {
    expect(shows(draw())).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
    expect(shows(draw({ data: QUARTERS, mode: 'q' }))).toEqual([0, 1, 1, 1, 1, 0]);
  });

  it('has no bars, no axis and nothing dotted, in this year, a past one and one to come', () => {
    for (const today of [AUG, '2027-02-01', '2025-12-30'])
      for (const phone of [false, true]) expect(draw({ today, phone })).not.toMatch(/dots|cf-stack|cf-grid|cf-yl|class="trk|stroke-dasharray/);
    expect(CSS).not.toMatch(/\.cf-(stack|ostack|grid|yl|veil|line)\b|\.trk\b/);
  });

  it('a dot stands on every month with money, at its sum, and tells the kind: late before still to come before received', () => {
    expect(dots(draw())).toEqual([['got', 13, 70], ['late', 38, 0], ['wait', 63, 65], ['wait', 88, 50]]);
    const all = YEAR.map((c, i) => (i === 2 ? sum(10, 10, 10) : c));
    expect(dots(draw({ data: all }))[1][0]).toBe('late');
    expect(dots(draw({ data: QUARTERS, mode: 'q' }))).toEqual([['got', 13, 70], ['late', 38, 0], ['wait', 63, 65], ['wait', 88, 50]]);
    // the one picked is lit
    expect(dots(draw({ pick: 4 })).map((d) => d[0])).toEqual(['got', 'late on', 'wait', 'wait']);
  });

  it('a year with no money says so in place of the wave, and its months stay', () => {
    for (const phone of [false, true]) {
      const h = draw({ data: NONE, phone });
      expect(h).not.toMatch(/<svg|cf-dot (got|late|wait)|NaN|Infinity/);
      expect(text(h)).toContain('ยังไม่มีเงินเข้าในปีนี้');
    }
    expect(count(draw({ data: NONE }), '<button')).toBe(12);
  });
});

describe('under the wave', () => {
  it('every month has its name and its sum in whole baht; what of it is late or still to come is said in words', () => {
    const h = draw();
    expect(count(h, '<button')).toBe(12);
    expect(under(h, 0)).toBe('ม.ค.');
    expect(under(h, 1)).toBe('ก.พ. 120,000');
    expect(under(h, 4)).toBe('พ.ค. 400,000 เลยกำหนด 100,000');
    expect(under(h, 7)).toBe('ส.ค. 140,000 รอรับ 60,000 ยังไม่จบ');
    // the whole of it waits: its dot and the sum say it, once
    expect(under(h, 10)).toBe('พ.ย. 200,000');
    // the whole of it is late: the word, not the sum a second time
    expect(under(draw({ data: YEAR.map((c, i) => (i === 1 ? sum(0, 48600) : c)) }), 1)).toBe('ก.พ. 48,600 เลยกำหนด');
    expect(under(draw({ data: YEAR.map((c, i) => (i === 1 ? sum(0, 20000, 5000) : c)) }), 1)).toBe('ก.พ. 25,000 เลยกำหนด 20,000 รอรับ 5,000');
  });

  it('the month today is in says it is not over, and so does the quarter; no other does, nor any of another year', () => {
    expect(under(draw({ today: '2026-06-10' }), 5)).toBe('มิ.ย. ยังไม่จบ');
    const q = draw({ data: QUARTERS, mode: 'q' });
    expect([0, 1, 2, 3].map((i) => under(q, i))).toEqual(['ไตรมาส 1 ม.ค.–มี.ค. 120,000', 'ไตรมาส 2 เม.ย.–มิ.ย. 400,000 เลยกำหนด 100,000', 'ไตรมาส 3 ก.ค.–ก.ย. 140,000 รอรับ 60,000 ยังไม่จบ', 'ไตรมาส 4 ต.ค.–ธ.ค. 200,000']);
    for (const today of ['2027-02-01', '2025-12-30']) for (const phone of [false, true]) expect(draw({ today, phone })).not.toContain('ยังไม่จบ');
  });

  it('every month stays a button that says its money to the satang, to a screen reader too', () => {
    const h = draw({ pick: 4 });
    expect(h).toContain('aria-label="กุมภาพันธ์ 2569: รวม 120,000.4 บาท | รับแล้ว 120,000.4"');
    expect(h).toContain('aria-label="พฤษภาคม 2569: รวม 400,000 บาท | รับแล้ว 300,000 | เลยกำหนด 100,000"');
    expect(h).toContain('aria-label="สิงหาคม 2569 (ยังไม่จบ): รวม 140,000 บาท | รับแล้ว 80,000 | รอรับ 60,000"');
    expect(h).toContain('aria-label="มกราคม 2569: ไม่มีเงินเข้า"');
    expect([count(h, 'aria-pressed="true"'), count(h, 'aria-current="date"')]).toEqual([1, 1]);
    expect(draw({ data: QUARTERS, mode: 'q' })).toContain('aria-label="ไตรมาส 3 | ก.ค.–ก.ย. 2569 (ยังไม่จบ): รวม 140,000 บาท');
    // the wave is a picture of them: nothing a screen reader stops at
    expect(waves(h).every((w) => /^[^>]*aria-hidden="true"/.test(w))).toBe(true);
  });

  it('a figure has a short form for a chart too narrow for twelve of them, by the longest of the year', () => {
    const at = (n: number) => draw({ data: YEAR.map((c, i) => (i === 1 ? sum(n) : c)) }).match(/<div class="cf-plot([^"]*)"/)?.[1].trim();
    expect([at(98500.55), at(1234567.89), at(12345678)]).toEqual(['f7', 'f9', 'f10']);
    expect(draw({ data: YEAR.map((c, i) => (i === 1 ? sum(1234567.89) : c)) })).toMatch(/<span>1,234,568<\/span><small class="sh">1\.23M<\/small>/);
    // four quarters always have the room
    expect(draw({ data: QUARTERS, mode: 'q' })).toContain('<div class="cf-plot"');
    // the widest sum of each class as a browser draws it, in px (14px, the weight of the sums): 888,888 | 8,888,888 | 88,888,888.
    // Between the lines of the box of a month picked, with 2px free at both sides, it needs its room, or all twelve turn short
    for (const [cls, fig] of [['f7', 54.5], ['f9', 67], ['f10', 75.3]] as const) {
      const month = (+(CSS.match(new RegExp(`@container \\(max-width:(\\d+)px\\)\\{\\.${cls} `))?.[1] ?? 0) + 1) / 12;
      expect(month - 2 * 1).toBeGreaterThanOrEqual(fig + 2 * (1.5 + 2));
    }
  });

  it('the month picked has a thin line around its name and sum; the ring of the keyboard goes over it (owner, 29 Dec 2569)', () => {
    const ring = (on: string) => RULES.flatMap((r, i) => (r.on.includes(on) && r.css.includes('box-shadow') ? [{ i, css: r.css }] : []));
    for (const on of ['.cf-col.pick::before', '.cf-hr.pick::before']) expect(ring(on).map((r) => r.css)).toEqual(['box-shadow:inset 0 0 0 1.5px #5B84E4']);
    // both are one class or state on the same box: the later one is the one seen
    expect(ring('.cf-col:focus-visible::before')[0].i).toBeGreaterThan(ring('.cf-col.pick::before')[0].i);
    // forced colours show no shadow: an outline there, the keyboard's after it
    const forced = CSS.match(/@media \(forced-colors:active\)\{[^}]*\.pick\{[^}]*\}[^}]*\}\}/)?.[0] ?? '';
    expect([...forced.matchAll(/(\.pick|:focus-visible)\{outline:/g)].map((m) => m[1])).toEqual(['.pick', ':focus-visible']);
  });

  it('the box of a month pointed at ends at the floor of the wave: it covers no name and no sum', () => {
    expect([...CSS.matchAll(/\.cf-tip\{[^}]*\}/g)].map((m) => m[0].match(/(?<![-\w])(?:top|bottom):[^;}]+(?:\([^)]*\)\))?/)?.[0])).toEqual(['bottom:calc(100% - var(--h))']);
  });
});

describe('on a phone', () => {
  it('a small wave, and under it a row for every month with money, this month and the one picked', () => {
    const h = draw({ phone: true, today: '2026-06-10' });
    expect(line(h).length).toBe(14);
    expect([0, 1, 2, 3, 4].map((i) => under(h, i))).toEqual(['ก.พ. 120,000', 'พ.ค. 400,000 เลยกำหนด 100,000', 'มิ.ย. ยังไม่จบ —', 'ส.ค. 140,000 รอรับ 60,000', 'พ.ย. 200,000']);
    expect(count(h, '<button')).toBe(5);
    expect(count(draw({ phone: true, pick: 2, today: '2027-02-01' }), '<button')).toBe(5);
    // the quarters are four, with money or without
    expect(count(draw({ phone: true, data: QUARTERS.map((c, i) => (i ? c : sum())), mode: 'q' }), '<button')).toBe(4);
  });

  it('a row says the same as on a computer, to a screen reader too, and calls back with its month', () => {
    const h = draw({ phone: true, pick: 7 });
    expect(h).toContain('aria-label="สิงหาคม 2569 (ยังไม่จบ): รวม 140,000 บาท | รับแล้ว 80,000 | รอรับ 60,000"');
    expect([count(h, 'aria-pressed="true"'), count(h, 'aria-current="date"')]).toEqual([1, 1]);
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
    expect(dots(up)).toEqual([['got', 13, 70], ['late', 38, 0], ['wait', 63, 65], ['wait', 88, 50]]);
    expect(dots(down)).toEqual([['xpaid', 38, 0], ['xdue', 46, 96]]);
    // 400,000 in over 500,000 out
    const [a, b] = high(h);
    expect(Math.abs(a / 400000 - b / 500000)).toBeLessThan(0.000003);
    // the money in keeps its height while the money out is small
    expect(high(draw({ out: OUT.map((o) => ({ paid: o.paid / 100, unpaid: 0 })) }))[0]).toBe(high(draw())[0]);
  });

  it('a month says what goes out under what comes in, and the screen reader hears both', () => {
    const h = draw({ out: OUT });
    expect(under(h, 4)).toBe('พ.ค. 400,000 เลยกำหนด 100,000 ออก 500,000');
    expect(under(h, 5)).toBe('มิ.ย. ออก 20,000');
    expect(h).toContain('aria-label="พฤษภาคม 2569: เงินเข้า 400,000 บาท | รับแล้ว 300,000 | เลยกำหนด 100,000 | เงินออก 500,000 บาท | เงินออก จ่ายแล้ว 500,000"');
    expect(h).toContain('aria-label="มิถุนายน 2569: ไม่มีเงินเข้า | เงินออก 20,000 บาท | ค้างจ่าย 20,000"');
    const m = draw({ out: OUT, phone: true });
    expect(under(m, 1)).toBe('พ.ค. 400,000 เลยกำหนด 100,000 ออก 500,000');
    expect(under(m, 2)).toBe('มิ.ย. — ออก 20,000');
  });

  it('money out a thousand times the money in still leaves the money in its line; money out alone has one wave', () => {
    const h = draw({ data: YEAR.map((_, i) => (i === 1 ? sum(1000) : sum())), out: YEAR.map((_, i) => ({ paid: i === 4 ? 1000000 : 0, unpaid: 0 })) });
    expect(Math.min(...high(h))).toBeGreaterThanOrEqual(5);
    for (const phone of [false, true]) {
      const only = draw({ data: NONE, out: OUT, phone });
      expect(waves(only)).toHaveLength(1);
      expect(only).not.toMatch(/NaN|Infinity|ยังไม่มีเงินเข้า/);
    }
    // none goes out: the chart of the money in alone
    expect(draw({ out: YEAR.map(() => ({ paid: 0, unpaid: 0 })) })).toBe(draw());
  });
});

describe('the legend', () => {
  const words = (h: string) => [...h.matchAll(/<\/i>([^<]+)<\/span>/g)].map((m) => m[1]);
  it('names the dots the year has, and no other', () => {
    const key = (data: CashSum[], out?: OutSum[]) => renderToStaticMarkup(<CashKey data={data} out={out} />);
    expect(words(key(YEAR))).toEqual(['รับแล้ว', 'เลยกำหนด', 'รอรับ']);
    expect(words(key(YEAR.map((c) => sum(c.got))))).toEqual(['รับแล้ว']);
    expect(words(key(YEAR, YEAR.map((c) => ({ paid: c.got, unpaid: 0 }))))).toEqual(['รับแล้ว', 'เลยกำหนด', 'รอรับ', 'เงินออก จ่ายแล้ว']);
    expect(words(key(NONE, YEAR.map(() => ({ paid: 1, unpaid: 1 }))))).toEqual(['เงินออก จ่ายแล้ว', 'ค้างจ่าย']);
    expect(key(NONE)).toBe('');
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

  it('the words under the chart speak of months, not of bars or dots of a line', () => {
    const html = page('2026-03-20');
    const chart = html.slice(html.indexOf('aria-labelledby="cf-chart-t"')); // (the owed table over it has a foot of its own)
    const foot = text(chart.match(/<div class="cf-foot">([\s\S]*?)<\/div>/)![1]);
    expect(foot).toBe('นับเฉพาะงานที่ได้งานแล้ว (YES) รวมงานที่ปิดแล้ว | ยอดตามเอกสาร รวม VAT | กดเดือนเพื่อเปิดเดือนนั้นในส่วนตรวจรับเงินด้านล่าง');
    expect(text(html)).toContain('เท่ากับยอด มี.ค. ในกราฟ');
    expect(text(html)).not.toMatch(/เส้นประ|แท่ง/);
  });
});
