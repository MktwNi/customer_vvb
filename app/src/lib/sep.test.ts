import { describe, expect, it } from 'vitest';
import { SAVED_SEP, savedOf, shown } from './sep';

describe('what parts the items of a line', () => {
  const plan = `2 งวด${SAVED_SEP}53,500 + 53,500`;
  const note = `ใบเสนอราคา QT-1${SAVED_SEP}107,000 บาท`;

  it('a saved text reads with bars, every one of them; the data keeps the middle dot the team script reads', () => {
    expect(SAVED_SEP).toBe(' \u00b7 ');
    expect(shown(plan)).toBe('2 งวด | 53,500 + 53,500');
    expect(shown(`โทร${SAVED_SEP}CONTACT${SAVED_SEP}ขอใบเสนอราคา`)).toBe('โทร | CONTACT | ขอใบเสนอราคา');
    expect(shown('')).toBe('');
    expect(shown('ส่งใบเสนอราคาทางอีเมลแล้ว')).toBe('ส่งใบเสนอราคาทางอีเมลแล้ว');
  });

  it('a dot that parts nothing is left alone (a decimal, a name)', () => {
    expect(shown('ขนาด 2\u00b75 ม.')).toBe('ขนาด 2\u00b75 ม.');
  });

  it('an editor that shows the bar saves the text it was given back, unless somebody typed', () => {
    expect(savedOf(shown(note), note)).toBe(note);
    expect(savedOf('ส่งทางอีเมลแล้ว', note)).toBe('ส่งทางอีเมลแล้ว');
    expect(savedOf('', note)).toBe('');
    expect(savedOf('', '')).toBe('');
  });
});
