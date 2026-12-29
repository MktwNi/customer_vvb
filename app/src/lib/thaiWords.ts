/**
 * Where a line of Thai text may end. A browser finds the words of Thai with a dictionary, which cuts some of them in the
 * middle: "ของบริษัทฯ" as ขอ|งบ|ริ|ษัทฯ, "รายละเอียด" as ราย|ละเอียด. Here a word with ฯ is found as if the ฯ were not
 * there, and the words of the sales notes and of company names that the dictionary cuts stay whole. components/Th.tsx draws
 * them.
 */
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
/** (letters and their marks: ฿ and the Thai digits are not words) */
const THAI = /[\u0E01-\u0E3A\u0E40-\u0E4E]/;
const WHOLE = new Set(
  ('รายละเอียด สิ้นเดือน ใบสั่งซื้อ ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ ใบกำกับภาษี ต้องเตรียม ชำระเงิน เซ็นสัญญา ฟุตพริ้นท์ ที่ปรึกษา เจ้าหน้าที่ ' +
    'ผู้จัดการ งบประมาณ เพิ่มเติม เปรียบเทียบ วันที่ เลขที่ ทวนสอบ ตรวจสอบ วางบิล นัดหมาย ข้อเสนอ ประสานงาน สิ่งแวดล้อม ' +
    'ผู้ดูแลหลัก ผู้ดูแลรอง ผู้รับผิดชอบ มอบหมาย ' +
    // of company names: those it cuts that the register has most often
    'สำนักงานใหญ่ คอมพานี ไทยแลนด์ อินเตอร์เนชั่นแนล เอ็นจิเนียริ่ง เอ็นจิเนียริง แมนูแฟคเจอริ่ง คอนสตรัคชั่น โฮลดิ้ง โฮลดิ้งส์ เทรดดิ้ง ' +
    'อินเตอร์เทรด อินเตอร์กรุ๊ป เอ็นเตอร์ไพรส์ เอ็นเตอร์ไพร์ส ดีเวลลอปเม้นท์ มาร์เก็ตติ้ง โลจิสติกส์ เซอร์วิสเซส โซลูชั่นส์ ซิสเต็มส์ อินโนเวชั่น ' +
    'อินดัสทรี อินดัสทรีส์ อินดัสตรี อินดัสตรี้ อินดัสตรีส์ อินดัสเตรียล อินดัสเทรียล โปรดักส์ โปรดักท์ บรรจุภัณฑ์ แพคเกจจิ้ง แพ็คเกจจิ้ง พริ้นติ้ง เพลทติ้ง ' +
    'พรีซิชั่น แมชชีนเนอรี่ แมททีเรียล เมทัล อลูมิเนียม รับเบอร์ เคมีคอล เท็กซ์ไทล์ การ์เม้นท์ จิวเวลรี่ พาราวู้ด สตาร์ช ฟูดส์ อะโกร มารีน ออยล์ ทูลส์ พาร์ท ' +
    'เพาเวอร์ พาวเวอร์ เอ็นเนอร์ยี่ โซลาร์ โซล่า วอเตอร์ ออโต้ ออโตโมบิล ออโตโมทีฟ โตโยต้า สมาร์ท สตาร์ แกรนด์ เบสท์ ยูเนี่ยน ดับบลิว อิมปอร์ต เอ็กซ์ปอร์ต').split(' '),
);
/** the most pieces the dictionary cuts one of them into */
const MOST = 5;
const OPENS = /^[([{“‘"']+$/, NO_WORD = /^[^\p{L}\p{N}\s]+$/u;
/** (a word written as its first letters, "ธ.ค.", "(พ.ร.บ.": so far, and the next of them) */
const DOTTED = /^[([{“‘"']*(?:[ก-ฮ]{1,2}\.)+$/, LETTERS = /^[ก-ฮ]{1,2}$/;
/** (letters that are not said, "ท์", "กส์": the end of the word before them, never a word) */
const SILENT = /^[ก-ฮ]{1,2}์/;

/** The text in pieces a line may end between, spaces as pieces of their own; joined they are the text. Null: leave it to
 *  the browser (no Thai in it, or a browser that cannot tell words apart). */
export function thaiWords(text: string): string[] | null {
  if (!seg || !THAI.test(text)) return null;
  // the text without its ฯ, and where each letter of it stands in the text
  let bare = '';
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) if (text[i] !== 'ฯ') (bare += text[i]), at.push(i);
  const raw = [...seg.segment(bare)].map((x) => x.segment), found: string[] = [];
  let from = 0, k = 0;
  for (let i = 0; i < raw.length; i++) {
    let w = raw[i];
    for (let n = Math.min(MOST, raw.length - i); n > 1; n--) {
      const j = raw.slice(i, i + n).join('');
      if (!WHOLE.has(j)) continue;
      w = j;
      i += n - 1;
      break;
    }
    k += w.length;
    // a ฯ after a word is the word's; one after a space opens the next
    const to = k < at.length ? (w.trim() ? at[k] : at[k - 1] + 1) : w.trim() ? text.length : at[k - 1] + 1;
    found.push(text.slice(from, to));
    from = to;
  }
  if (from < text.length) found.push(text.slice(from));
  // brackets and marks stay with their word, letters and digits typed as one stay one, and so does a word in its first letters
  const out: string[] = [];
  let open = false;
  for (const [i, w] of found.entries()) {
    const last = out[out.length - 1];
    const initials = DOTTED.test(last) && LETTERS.test(w) && !!found[i + 1]?.startsWith('.');
    const joins = !!last?.trim() && !!w.trim() && (open || initials || SILENT.test(w) || (NO_WORD.test(w) && !OPENS.test(w)) || (!THAI.test(last) && !THAI.test(w)));
    if (joins) out[out.length - 1] = last + w;
    else out.push(w);
    open = OPENS.test(w);
  }
  return out;
}
