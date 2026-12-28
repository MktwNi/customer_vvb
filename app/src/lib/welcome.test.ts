import { describe, expect, it } from 'vitest';
import { PACE, bareName, greetOf, khun, letters, longDate, typePlan, typedAt } from './welcome';

describe('the words of the greeting', () => {
  it('เช้า before noon, บ่าย until five, เย็น after', () => {
    expect([0, 11].map(greetOf)).toEqual(['สวัสดีตอนเช้า', 'สวัสดีตอนเช้า']);
    expect([12, 16].map(greetOf)).toEqual(['สวัสดีตอนบ่าย', 'สวัสดีตอนบ่าย']);
    expect([17, 23].map(greetOf)).toEqual(['สวัสดีตอนเย็น', 'สวัสดีตอนเย็น']);
  });
  it('the long date, in the Thai year', () => {
    expect(longDate('2026-12-28')).toBe('จันทร์ 28 ธันวาคม 2569');
    expect(longDate('2027-01-03')).toBe('อาทิตย์ 3 มกราคม 2570');
  });
  it('คุณ once, whatever the account is called', () => {
    expect(khun('สมชาย ใจดี')).toBe('คุณสมชาย ใจดี');
    expect(khun('คุณสมชาย ใจดี')).toBe('คุณสมชาย ใจดี');
    expect(khun(' คุณ  มาลี ')).toBe('คุณมาลี');
    // a name that only starts with the same letters keeps them
    expect(khun('คุณากร พัฒนา')).toBe('คุณคุณากร พัฒนา');
    // Latin letters stand apart from the Thai word
    expect(khun('Makorntawat N.')).toBe('คุณ Makorntawat N.');
    expect(khun('คุณ Makorntawat')).toBe('คุณ Makorntawat');
    expect(khun('คุณMakorntawat')).toBe('คุณ Makorntawat');
    // typed twice into the account
    expect(khun('คุณ คุณสมชาย ใจดี')).toBe('คุณสมชาย ใจดี');
    expect(khun('คุณคุณากร')).toBe('คุณคุณากร');
    expect(khun('  ')).toBe('');
  });
  it('the name without its คุณ', () => {
    expect(bareName('คุณ สมชาย')).toBe('สมชาย');
    expect(bareName('คุณากร')).toBe('คุณากร');
    expect(bareName('คุณ')).toBe('คุณ'); // nothing else to call them
  });
});

describe('typed letter by letter', () => {
  it('a letter comes with its vowel and tone marks, never a mark alone', () => {
    expect(letters('สวัสดีตอนเย็น')).toEqual(['ส', 'วั', 'ส', 'ดี', 'ต', 'อ', 'น', 'เ', 'ย็', 'น']);
    expect(letters('น้ำผึ้ง')).toEqual(['น้ำ', 'ผึ้', 'ง']);
    expect(letters('กำธร')).toEqual(['กำ', 'ธ', 'ร']);
    expect(letters('คุณ José')).toEqual(['คุ', 'ณ', ' ', 'J', 'o', 's', 'é']);
    expect(letters('é')).toEqual(['é']);
  });
  it('gives back the text whole, whatever is in it', () => {
    for (const t of ['คุณสมชาย ใจดี', 'คุณ Makorntawat Nithiwaritworakun', '่ก', '', '𝒜b ก็']) expect(letters(t).join('')).toBe(t);
  });
});

describe('the pace', () => {
  const run = (name: string) => {
    const hi = letters('สวัสดีตอนเย็น').length, n = letters(khun(name)).length;
    return { p: typePlan(hi, n), hi, n };
  };
  const gaps = (a: number[]) => a.slice(1).map((x, i) => x - a[i]);

  it('the greeting first, then the picture, then the name; the date and the way out after it', () => {
    const { p, hi, n } = run('สมชาย ใจดี');
    expect(p.hi).toHaveLength(hi);
    expect(p.name).toHaveLength(n);
    const order = [0, ...p.hi, p.ava, ...p.name, p.sub, p.out, p.end];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });
  it('the name slowly, so each letter is seen; not like a machine: the steps differ a little', () => {
    const { p } = run('สมชาย ใจดี');
    const g = gaps(p.name);
    expect(Math.min(...g)).toBeGreaterThan(60);
    expect(Math.max(...g)).toBeLessThan(140);
    expect(new Set(g).size).toBeGreaterThan(3);
    // the greeting's own letters go faster than the name's
    expect(Math.max(...gaps(p.hi))).toBeLessThan(75);
  });
  it('a long name is typed faster, so nobody waits for it', () => {
    const long = run('Makorntawat Nithiwaritworakun'), short = run('มาลี');
    const typing = (p: { name: number[] }) => p.name[p.name.length - 1] - p.name[0];
    expect(typing(long.p)).toBeLessThanOrEqual(PACE.nameMax);
    expect(long.p.end).toBeLessThan(5000);
    expect(short.p.end).toBeGreaterThan(2800); // long enough to be read
    expect(run('ก'.repeat(80)).p.end).toBeLessThan(5000);
  });
  it('what is typed at a moment', () => {
    const { p, hi, n } = run('มาลี');
    expect(typedAt(p, 0)).toEqual({ hi: 0, name: 0 });
    expect(typedAt(p, p.hi[0])).toEqual({ hi: 1, name: 0 });
    expect(typedAt(p, p.hi[2] + 1)).toEqual({ hi: 3, name: 0 });
    expect(typedAt(p, p.name[1])).toEqual({ hi, name: 2 });
    expect(typedAt(p, 1e6)).toEqual({ hi, name: n });
  });
});
