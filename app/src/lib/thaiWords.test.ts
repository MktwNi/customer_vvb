/** Thai text cut only between its words (lib/thaiWords.ts). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { thaiWords } from './thaiWords';

const cut = (t: string) => (thaiWords(t) || ['(as it is)']).join('/');

describe('the words of a Thai text', () => {
  it('keeps a word with ฯ whole, which the dictionary cuts in four', () => {
    expect(cut('ฝ่ายจัดซื้อของบริษัทฯ แล้ว')).toBe('ฝ่าย/จัด/ซื้อ/ของ/บริษัทฯ/ /แล้ว');
    expect(cut('บริษัทฯ')).toBe('บริษัทฯ');
    expect(cut('ฯลฯ')).toBe('ฯลฯ');
  });
  it('keeps the words of the sales notes whole that the dictionary cuts in two', () => {
    expect(cut('ขอรายละเอียดขอบเขตงาน')).toBe('ขอ/รายละเอียด/ขอบเขต/งาน');
    expect(cut('ต้องเตรียมใบเสนอราคาภายในสิ้นเดือน')).toBe('ต้องเตรียม/ใบเสนอราคา/ภายใน/สิ้นเดือน');
    expect(cut('ชำระเงินงวดที่ 1 เมื่อเซ็นสัญญา')).toBe('ชำระเงิน/งวด/ที่/ /1/ /เมื่อ/เซ็นสัญญา');
    expect(cut('คาร์บอนฟุตพริ้นท์องค์กร')).toBe('คาร์บอน/ฟุตพริ้นท์/องค์กร'); // (the dictionary: พริ้|นท์)
  });
  it('keeps the words for who looks after a job whole (the dictionary: ผู้, ดูแล, หลัก)', () => {
    expect(cut('ผู้ดูแลหลัก สมชาย')).toBe('ผู้ดูแลหลัก/ /สมชาย');
    expect(cut('ผู้ดูแลรอง มาลี')).toBe('ผู้ดูแลรอง/ /มาลี');
    expect(cut('ยังไม่มอบหมายผู้รับผิดชอบ')).toBe('ยัง/ไม่/มอบหมาย/ผู้รับผิดชอบ');
  });
  it('keeps the words of company names whole that the dictionary cuts (คอม|พา|นี, โฮ|ลดิ้ง, แมนู|แฟค|เจ|อริ่|ง)', () => {
    expect(cut('ตัวอย่าง คอมพานี (สำนักงานใหญ่)')).toBe('ตัวอย่าง/ /คอมพานี/ /(สำนักงานใหญ่)');
    for (const w of 'โฮลดิ้ง โฮลดิ้งส์ เอ็นจิเนียริ่ง อินเตอร์เนชั่นแนล เทรดดิ้ง แมนูแฟคเจอริ่ง อินดัสเตรียล คอนสตรัคชั่น โลจิสติกส์ เซอร์วิสเซส บรรจุภัณฑ์'.split(' ')) expect(cut(`ตัวอย่าง ${w} (ไทยแลนด์)`)).toBe(`ตัวอย่าง/ /${w}/ /(ไทยแลนด์)`);
  });
  it('keeps a bracket, a comma and a full stop with the word they belong to', () => {
    expect(cut('คุยแล้ว (ฝ่ายผลิต), โทรใหม่')).toBe('คุย/แล้ว/ /(ฝ่าย/ผลิต),/ /โทร/ใหม่');
    expect(cut('ลูกค้ารอผล...')).toBe('ลูกค้า/รอ/ผล...');
  });
  it('never begins a line with letters that are not said (the dictionary: เม้น|ท์, สติ|กส์)', () => {
    expect(cut('แมเนจเม้นท์')).toBe('แมเนจ/เม้นท์');
    expect(cut('บอลลิสติกส์')).toBe('บอล/ลิ/สติกส์');
    expect(cut('พระสงฆ์')).toBe('พระ/สงฆ์'); // (said: a word of its own)
  });
  it('leaves a run of Latin letters and digits in one piece', () => {
    expect(cut('ส่ง QT-2569/0012 แล้ว')).toBe('ส่ง/ /QT-2569/0012/ /แล้ว');
    expect(thaiWords('ดูที่ https://example.com/a-b?c=1 นะ')).toContain('https://example.com/a-b?c=1');
  });
  it('loses nothing of the text, whatever is in it', () => {
    for (const t of ['คุยกับคุณสมหญิง (จัดซื้อ) เรื่อง CFO ปี 2569 | ขอ TOR\nภายใน 15 ธ.ค.', 'ฯพณฯ มาเยี่ยมบริษัทฯ  และโรงงานฯ', 'ก😀ข', ' นำหน้าด้วยช่องว่าง ', 'ราย ละเอียด']) {
      expect(thaiWords(t)!.join('')).toBe(t);
    }
  });
  it('leaves a text without Thai letters to the browser', () => {
    for (const t of ['', 'QT-2569-0012', 'CFO scope 1-3', '฿1,000']) expect(thaiWords(t)).toBeNull();
  });
  describe('in a browser that gives a word written as its first letters in pieces', () => {
    afterEach(() => void (vi.unstubAllGlobals(), vi.resetModules()));
    /** (as Chromium's: it parts "ธ.ค." at each full stop; Node's own keeps it whole) */
    const pieces = (t: string) => t.match(/\(|\)|\.|\s+|[^\s().]+/g)!;
    const cutIn = async (t: string) => {
      let at = 0;
      const segments = pieces(t).map((segment) => ({ segment, index: (at += segment.length) - segment.length, isWordLike: /[ก-๙a-z\d]/i.test(segment) }));
      vi.stubGlobal('Intl', { ...Intl, Segmenter: class { segment = () => segments; } });
      vi.resetModules();
      return (await import('./thaiWords')).thaiWords(t)!;
    };
    it('keeps it whole, with its bracket and its last full stop', async () => {
      expect(await cutIn('ข้อมูล (ม.ค. ถึง ธ.ค. 69)')).toEqual(['ข้อมูล', ' ', '(ม.ค.', ' ', 'ถึง', ' ', 'ธ.ค.', ' ', '69)']);
      expect(await cutIn('ตาม พ.ร.บ. ใหม่')).toEqual(['ตาม', ' ', 'พ.ร.บ.', ' ', 'ใหม่']);
    });
    it('and no more than it: a sentence that ends, and what comes after it, stay two', async () => {
      expect(await cutIn('ส่งแล้ว. รอผล')).toEqual(['ส่งแล้ว.', ' ', 'รอผล']);
      expect((await cutIn('อบก. พิจารณา')).join('/')).toBe('อบก./ /พิจารณา');
    });
  });
  describe('in a browser that cannot tell words apart', () => {
    afterEach(() => void (vi.unstubAllGlobals(), vi.resetModules()));
    it('leaves the text as it is', async () => {
      vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
      vi.resetModules();
      const m = await import('./thaiWords');
      expect(m.thaiWords('ของบริษัทฯ')).toBeNull();
    });
  });
});
