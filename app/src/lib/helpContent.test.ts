import { describe, expect, it } from 'vitest';
import { CAP, scopeWord } from './caps';
import { CUST_STS, ST_APART, ST_DESC, ST_WORD } from './custStatus';
import { CO_MAX, NO_ACCT } from './owners';
import { HELP_FAQ, HELP_GROUPS, HELP_TOPICS, QUICK_STARTS, normHelp, searchHelp, topicScore, type HelpTopic } from './helpContent';
import { RECON_AHEAD, RECON_ALL, RECON_FEW } from './notify';
import { AGAIN_LABEL, AGAIN_WORD, CYCLE_LABEL } from './recontact';
import { OVERDUE_DAYS, noWaitDay } from './sales';
import { APART_SHOW } from './statusGroups';
import { waitSlots } from './waitList';
import { WHATS_NEW } from './whatsNew';

const ids = (r: { id: string }[]) => r.map((x) => x.id);

describe('help search', () => {
  it('ignores case and spaces (Thai is written without them)', () => {
    expect(normHelp('  Sales  Tracker ')).toBe('salestracker');
    expect(normHelp('แผน ชำระ')).toBe('แผนชำระ');
    expect(normHelp('“ผู้ใช้และสิทธิ์”')).toBe('ผู้ใช้และสิทธิ์');
    expect(ids(searchHelp('แผน ชำระ').topics)).toEqual(ids(searchHelp('แผนชำระ').topics));
    expect(ids(searchHelp('LOGIN').topics)).toEqual(ids(searchHelp('login').topics));
  });

  it('matches title, keywords, summary, then steps and tips, the title first', () => {
    const t: HelpTopic[] = [
      { id: 'steps', group: 'g', title: 'จ', summary: 'ฉ', steps: ['payment plan'], tips: [], roles: '', keywords: [] },
      { id: 'kw', group: 'g', title: 'ก', summary: 'ข', steps: [], tips: [], roles: '', keywords: ['payment plan'] },
      { id: 'sum', group: 'g', title: 'ค', summary: 'มี payment plan ในนี้', steps: [], tips: [], roles: '', keywords: [] },
      { id: 'title', group: 'g', title: 'Payment Plan', summary: 'ง', steps: [], tips: [], roles: '', keywords: [] },
      { id: 'tips', group: 'g', title: 'ช', summary: 'ซ', steps: [], tips: ['ดู payment plan'], roles: '', keywords: [] },
    ];
    expect(ids(searchHelp('paymentplan', t, []).topics)).toEqual(['title', 'kw', 'sum', 'steps', 'tips']);
    expect(topicScore(t[0], 'paymentplan')).toBe(0.5);
    // a keyword counts when it starts with the query, not when the query is somewhere inside it
    expect(topicScore(t[1], 'payment')).toBe(1);
    expect(topicScore(t[1], 'plan')).toBe(0);
    // one step's end and the next one's start don't make a match
    const two: HelpTopic = { ...t[0], steps: ['ไปที่แผน', 'ชำระแล้ว'] };
    expect(topicScore(two, normHelp('แผนชำระ'))).toBe(0);
  });

  it('reads "ำ" typed as two characters as one', () => {
    expect(normHelp('แผนช\u0E4D\u0E32ระ')).toBe(normHelp('แผนชำระ'));
    expect(normHelp('น\u0E49\u0E4D\u0E32')).toBe(normHelp('น้ำ'));
    expect(normHelp('น\u0E4D\u0E49\u0E32')).toBe(normHelp('น้ำ'));
    expect(ids(searchHelp('แผนช\u0E4D\u0E32ระ').topics)).toEqual(ids(searchHelp('แผนชำระ').topics));
  });

  it('finds LINE without the offline topic ("ไลน์" sits inside "ออฟไลน์")', () => {
    const thai = ids(searchHelp('ไลน์').topics);
    expect(thai.slice(0, 3)).toEqual(expect.arrayContaining(['add-person', 'person-page', 'sales-contact']));
    expect(thai).not.toContain('offline-queue');
    expect(ids(searchHelp('line').topics)).not.toContain('offline-queue');
    expect(ids(searchHelp('ออฟไลน์').topics)[0]).toBe('offline-queue');
    expect(ids(searchHelp('ไลน์').faq)).not.toContain('pending');
  });

  it('finds the words sales staff type', () => {
    expect(searchHelp('อีเมล์').topics.length).toBeGreaterThan(0);
    expect(searchHelp('แดชบอร์ด').topics[0].id).toBe('sales-dash');
    expect(searchHelp('เพิ่มพนักงาน').topics[0].id).toBe('add-user');
    expect(searchHelp('เพิ่มคน').topics[0].id).toBe('add-user');
    expect(searchHelp('ลบลูกค้า').topics[0].id).toBe('sales-panel');
    expect(ids(searchHelp('VAT').topics)).toEqual(expect.arrayContaining(['sales-attach', 'sales-partial']));
    expect(searchHelp('Esc').topics.length).toBeGreaterThan(0);
    // who looks after a job (owner, 29 Dec 2569: "ผู้ดูแลหลักกับผู้ดูแลรอง")
    for (const q of ['ผู้ดูแลหลัก', 'ผู้ดูแลรอง', 'ผู้รับผิดชอบหลายคน']) expect(searchHelp(q).topics[0]?.id).toBe('sales-owner');
    // "ถ้าอยากเลือก 2 จังหวัด ทำยังไง ถ้าอยากเลือกหลายอุตสาหกรรมทำยังไง" (owner, Dec 2569)
    for (const q of ['หลายจังหวัด', '2 จังหวัด', 'หลายอุตสาหกรรม', 'เลือกหลายจังหวัด']) expect(ids(searchHelp(q).topics)[0]).toBe('search');
  });

  it('finds how to see one month of what is owed, by the words on the button and those people use', () => {
    // "เดี่ยวต้องมีการตั้งแผนชำระ ดังนั้นเพิ่ม filter เลือกเดือนให้หน่อย" (owner, 29 Dec 2569)
    for (const q of ['เดือนที่ครบกำหนด', 'ค้างรับเดือนไหน', 'ค้างรับรายเดือน']) expect(ids(searchHelp(q).topics)[0], q).toBe('sales-cashflow');
    expect(ids(searchHelp('เดือนที่ครบกำหนด').faq)).toEqual(['who-owes']);
    // a month picked cuts the list alone; and a month or a tab left on is why a job is not in it
    const step = HELP_TOPICS.find((t) => t.id === 'sales-cashflow')!.steps.find((x) => x.startsWith('ดูค้างรับทีละเดือน'))!;
    expect(step).toContain('ส่วนรายละเอียดยังเป็นของทั้งงาน');
    expect(step).toContain('เลือก “ทั้งปี” เพื่อกลับไปดูทั้งหมด');
    expect(HELP_FAQ.find((f) => f.id === 'who-owes')!.a).toContain('ถ้าไม่เห็นงานที่หา ให้ดูปีที่เลือกไว้ ดูว่าปุ่มเดือนเป็น “ทั้งปี” และแท็บเป็น “ทั้งหมด”');
  });

  it('says that who still owes is of the year picked, and where the money of the other years is', () => {
    // "เลือกปี 2572 แต่ข้อมูลยังเป็น 2570" (owner, 29 Dec 2569)
    const steps = HELP_TOPICS.find((t) => t.id === 'sales-cashflow')!.steps, faq = HELP_FAQ.find((f) => f.id === 'who-owes')!.a;
    // (and why a job of another year is in it)
    expect(steps.find((x) => x.startsWith('“ค้างรับรายลูกค้า” เปลี่ยนตามปีที่เลือก'))).toContain('งานของปีอื่นที่มีงวดในปีนั้นมีคำว่า “งานปี 2569”');
    const news = (title: string) => WHATS_NEW.flatMap((r) => r.items).find((i) => i.title === title)!.text, panel = news('ค้างรับรายลูกค้า');
    for (const said of [steps.join(' '), faq, panel]) expect(said).toMatch(/ปีอื่นอีก/);
    for (const said of [steps.join(' '), faq, panel, news('เลือกเดือนที่ครบกำหนดได้')]) expect(said).not.toMatch(/รวมทุกปี|“ทุกเดือน”|ตาราง “?ค้างรับรายลูกค้า/);
    // a job’s own part: every installment of it, each with its day
    for (const said of [steps.join(' '), faq, panel]) expect(said).toMatch(/ทุกงวดของงาน/);
    for (const q of ['ปีอื่นที่ยังค้างรับ', 'ปีอื่นอีก', 'ค้างรับปีหน้า', 'ค้างรับแต่ละปี']) expect(ids(searchHelp(q).topics)[0], q).toBe('sales-cashflow');
  });
  it('says where the card ยังไม่กำหนดวันรับ leads, and what else is on it', () => {
    const steps = HELP_TOPICS.find((t) => t.id === 'sales-cashflow')!.steps, card = steps.find((x) => x.startsWith('การ์ด “ยังไม่กำหนดวันรับ”'))!;
    expect(card).toContain('กด “กำหนดวันรับ” เพื่อดูทุกงานที่ยังไม่มีวันใน “ค้างรับรายลูกค้า”');
    expect(card).toContain('เลื่อนดูในการ์ดได้เลย');
    expect(card).toContain('รับแล้วแต่ไม่มีวันที่');
  });
  it('claims nothing of VAT for the money in: the sums are as typed, most after tax withheld (owner, 29 Dec 2569)', () => {
    const say = (id: string) => ((t) => [...t.steps, ...(t.tips || [])].join(' '))(HELP_TOPICS.find((t) => t.id === id)!);
    for (const id of ['sales-cashflow', 'sales-commission']) expect(say(id), id).not.toMatch(/VAT/);
    // the bills are with it
    for (const id of ['exp-cashflow', 'sales-expense-left']) for (const m of say(id).matchAll(/([^ ]*) ?\(?(?:ยอดตามเอกสาร )?\(?รวม VAT/g)) expect(m[1], id).toMatch(/บิล/);
  });
  it('says how one installment is paid several times: each payment on its own day, and where it is put right (owner, 29 Dec 2569: "แยกตามวันรับ")', () => {
    const say = (id: string) => { const t = HELP_TOPICS.find((x) => x.id === id)!; return [t.summary, ...t.steps, ...t.tips].join(' '); };
    for (const q of ['รับหลายครั้ง', 'จ่ายสองครั้ง', 'รับเงินเพิ่ม', 'แก้วันรับ']) expect(searchHelp(q).topics[0]?.id, q).toBe('sales-partial');
    const part = say('sales-partial');
    expect(part).toMatch(/“รับเงินเพิ่ม”.*วันที่.*ยอดของครั้งนั้น.*นับในเดือนที่รับจริง/);
    expect(part).toMatch(/“แก้ไข”.*“ลบเงินก้อนนี้”.*“แก้วันรับ”/);
    // (the form held one amount and one day for all of it before: never the whole sum typed over it now)
    for (const id of ['sales-partial', 'sales-receive']) expect(say(id), id).not.toMatch(/ใส่ยอดรวมที่ได้รับ/);
    expect(say('sales-receive')).toMatch(/“รับเงินเพิ่ม”.*“รับเงินไม่ครบงวด หรือรับหลายครั้ง”/);
    expect(say('sales-cashflow')).toMatch(/งวดเดียวที่ลูกค้าจ่ายหลายครั้ง/);
    expect(say('pay-month-check')).toMatch(/งวดที่ลูกค้าจ่ายหลายครั้ง.*แยกกันตามวันที่รับ/);
    expect(WHATS_NEW.flatMap((r) => r.items).find((i) => i.title === 'รับเงินหลายครั้งในงวดเดียว')!.text).toMatch(/รับเงินเพิ่ม.*วันที่รับจริง/);
  });
  it('says of the jobs without an answer that already have installments: a sum of its own, not in ค้างรับ until the answer is YES', () => {
    // "ไม่นับ แต่แสดงเป็นอีกยอดแยกกัน": yes (owner, 29 Dec 2569)
    const t = HELP_TOPICS.find((x) => x.id === 'sales-cashflow')!, step = t.steps.find((x) => x.startsWith('“งานที่ยังรอผล”'))!;
    expect(step).toMatch(/ตั้งงวดเงินไว้แล้ว/);
    expect(step).toMatch(/ไม่นับในค้างรับ/);
    expect(step).toMatch(/เมื่อผลเป็น YES .*ค้างรับ/);
    expect(step).toMatch(/Waiting/);
    // where a job is looked for that is not in the list of who owes, and in the news
    expect(HELP_FAQ.find((f) => f.id === 'who-owes')!.a).toMatch(/“งานที่ยังรอผล”/);
    expect(WHATS_NEW.flatMap((r) => r.items).find((i) => i.title === 'ค้างรับรายลูกค้า')!.text).toMatch(/งานที่ยังรอผล.*ไม่นับในค้างรับ/);
    for (const q of ['งานที่ยังรอผล', 'ยังไม่ได้งานแต่ตั้งงวดแล้ว']) expect(ids(searchHelp(q).topics)[0], q).toBe('sales-cashflow');
    // (the word alone is still how the answer is written down)
    expect(ids(searchHelp('รอผล').topics)[0]).toBe('sales-result');
  });
  it('tells money that has come in from money that is only planned, in the words of the page', () => {
    // "มันไม่ควรเป็นเงินเข้ามั้ยอ่ะครับเพราะมันยังไม่ได้ … เป็นแค่แผนในการรับ" (owner, 29 Dec 2569)
    const t = HELP_TOPICS.find((x) => x.id === 'sales-cashflow')!, all = [t.summary, ...t.steps, ...t.tips].join(' ');
    expect(t.steps.find((x) => x.startsWith('การ์ดใหญ่ “เงินเข้าปี …”'))).toMatch(/นับเฉพาะเงินที่รับแล้ว.*การ์ด “แผนรับเงินปี …” คือเงินที่ยังไม่ได้รับ/);
    // one sum wherever the page says ค้างรับ ("ทำไมยอดค้างรับไม่เท่ากันอ่ะครับ")
    expect(t.tips.find((x) => x.startsWith('“ค้างรับ”'))).toContain('แผนรับเงิน บวกเงินที่ยังไม่กำหนดวันรับ');
    const cash = WHATS_NEW.find((r) => r.id === '2026-12-29')!.items.filter((i) => i.area === 'Cashflow').map((i) => i.title + ' ' + i.text).join(' ');
    expect(cash).toMatch(/เงินเข้า.*นับเฉพาะเงินที่รับแล้ว.*แผนรับเงิน/);
    // the cards and the drawings that went away
    const out = HELP_TOPICS.find((x) => x.id === 'exp-cashflow')!;
    for (const said of [all, cash, [out.summary, ...out.steps, ...out.tips].join(' ')]) expect(said).not.toMatch(/เงินเข้าทั้งปี|ค้างรับในปีนี้|แท่ง|ยอดรวมของแต่ละเดือน|สะสม/);
    for (const q of ['แผนรับเงิน', 'เงินที่ยังไม่ได้รับ', 'ค้างรับไม่เท่ากัน']) expect(ids(searchHelp(q).topics)[0], q).toBe('sales-cashflow');
  });

  it('keeps to what the page of Cashflow shows: its words, its buttons, what its file holds, who may see it', () => {
    const t = HELP_TOPICS.find((x) => x.id === 'sales-cashflow')!, step = (start: string) => t.steps.find((x) => x.startsWith(start)) || '', all = [t.summary, ...t.steps, ...t.tips].join(' ');
    // money due on a day to come is รอรับ on the whole page, also on the tab (the plan's own card, in a job, says รอชำระ)
    const news = WHATS_NEW.find((r) => r.id === '2026-12-29')!.items.filter((i) => i.area === 'Cashflow').map((i) => i.text).join(' ');
    for (const said of [all, news]) expect(said).not.toContain('รอชำระ');
    expect(step('แท็บของ “ค้างรับรายลูกค้า”')).toContain('“เลยกำหนด” “รอรับ” และ “ยังไม่กำหนดวัน”');
    expect(step('แท็บของ “ค้างรับรายลูกค้า”')).toContain('“1 ใน 3 งวด”');
    // the year button is not there with a single year; without a date money is in no year but its job's
    expect(step('กดปุ่ม “ปี 2569”')).toContain('ถ้ามีข้อมูลปีเดียวจะไม่มีปุ่มนี้');
    expect(t.tips.find((x) => x.startsWith('งวดที่รับแล้วนับตามวันที่รับจริง'))).toContain('เงินที่ไม่มีวันที่นับในปีของงาน');
    // the chart: a phone lists some of the months; what a dot says of a month with more than one kind; no satang in its box
    expect(step('กราฟแสดงทุกเดือน')).toMatch(/“รวมถ้ารับครบ”.*มือถือ.*เฉพาะเดือนที่มีเงิน เดือนปัจจุบัน และเดือนที่เลือก/);
    expect(step('จุดบนเส้นกราฟ')).toMatch(/สีน้ำเงินคือรับแล้ว.*สีส้มคือมียอดเลยกำหนด.*วงโปร่งคือรอรับ.*เลยกำหนดก่อน.*มีวงรอบ/);
    expect(all).not.toContain('สตางค์');
    // the file: what has no date stands at its end, in a column of its own
    expect(step('กด “ส่งออก CSV”')).toMatch(/ไม่มีวันที่อยู่ท้ายไฟล์.*“ยังไม่กำหนดวันรับ” แยกจากรอรับ/);
    const out = HELP_TOPICS.find((x) => x.id === 'exp-cashflow')!.tips.find((x) => x.startsWith('ส่งออก CSV แบบ'))!;
    for (const row of ['ยังไม่กำหนดวันรับ', 'รับแล้วแต่ไม่มีวันที่', 'ยังไม่ระบุวันที่บิล']) expect(out).toContain(`“${row}”`);
    // on a phone the list of the jobs without a date is a button; and the page is for those who may see it
    expect(news).toMatch(/บนมือถือกดปุ่ม กำหนดวันรับ/);
    for (const id of ['sales-cashflow', 'sales-lens']) expect(HELP_TOPICS.find((x) => x.id === id)!.roles, id).toMatch(/^ทุกคนที่มีสิทธิ์ “ดู Cashflow”/);
  });
  it('says of the table counted by the year money falls in what its cards and columns say: เงินเข้า is what has come in', () => {
    const t = HELP_TOPICS.find((x) => x.id === 'sales-lens')!, all = [t.summary, ...t.steps, ...t.tips].join(' ');
    expect(all).toMatch(/“รวมถ้ารับครบ”.*“รับแล้ว”.*“เงินเข้าปี …” นับเฉพาะเงินที่รับแล้ว.*“แผนรับเงินปี …”.*“ยังไม่กำหนดวันรับ”/);
    expect(all).toContain('“แผนรับเงินในช่วงนี้”');
    expect(all).not.toMatch(/ค้างรับในช่วงนี้|เงินเข้ากี่งวด|งวดที่เงินเข้า|คอลัมน์เงินเปลี่ยนเป็น “เงินเข้า/);
    expect(WHATS_NEW.find((r) => r.id === '2026-12-29')!.items.find((i) => i.area === 'Sales Tracker' && /เงินเข้าตามปี/.test(i.title!))!.text).toMatch(/นับเฉพาะเงินที่รับแล้ว.*แผนรับเงิน.*รวมถ้ารับครบ/);
  });

  it('finds the statuses by the words people use for them, and none of the words that went away', () => {
    // "อาจจะต้องมี filter หรือการแบ่งกลุ่มลูกค้าว่า Waiting หรือ กำลังพูดคุย อะไรแบบนั้น" (owner, 29 Dec 2569)
    // (the long words, too, that the screens say in short since)
    for (const q of ['กำลังพูดคุย', 'กำลังคุย', 'เสนอราคาแล้ว', 'สถานะลูกค้า', 'เปลี่ยนสถานะ', 'แบ่งกลุ่มลูกค้า', 'มีโอกาสซื้อ', 'กำลังติดตาม'])
      expect(ids(searchHelp(q).topics)[0], q).toBe('sales-status');
    for (const q of ['waiting', 'waiting list', 'ถึงวันติดต่อ', 'ติดต่อใหม่', 'ลูกค้าขอรอ', 'ใส่วันติดต่อ', 'เตือนต่องาน', 'ต่องาน']) expect(ids(searchHelp(q).topics)[0], q).toBe('sales-waiting');
    expect(ids(searchHelp('waiting').topics)).toContain('sales-status');
    expect(ids(searchHelp('waiting').faq)).toEqual(expect.arrayContaining(['waiting-money', 'overdue']));
    // each of the six words is explained, in the picker's order
    const tip = HELP_TOPICS.find((t) => t.id === 'sales-status')!.tips[0];
    expect(CUST_STS.map((k) => tip.indexOf(ST_WORD[k] + ' คือ'))).toEqual([...CUST_STS.map((k) => tip.indexOf(ST_WORD[k] + ' คือ'))].sort((a, b) => a - b));
    expect(CUST_STS.every((k) => tip.includes(ST_WORD[k] + ' คือ'))).toBe(true);
    // the two views the boxes took the place of, and the folding buttons' old name
    const all = [...HELP_TOPICS.flatMap((x) => [x.title, x.summary, ...x.steps, ...x.tips]), ...HELP_FAQ.flatMap((f) => [f.q, f.a])].join('\n');
    for (const gone of ['“กำลังติดตาม”', 'ย่อทุกหมวด', 'ขยายทุกหมวด']) expect(all.includes(gone), gone).toBe(false);
  });

  it('finds the profile picture and the greeting by the words people use for them', () => {
    for (const q of ['รูปโปรไฟล์', 'เปลี่ยนรูป', 'avatar', 'ลบพื้นหลัง']) expect(ids(searchHelp(q).topics)[0], q).toBe('profile-photo');
    expect(ids(searchHelp('คำทักทาย').topics)[0]).toBe('sign-in');
  });

  it('puts the payment plan first for "แผนชำระ" and a call for "โทร" (Enter opens the first)', () => {
    const plan = searchHelp('แผนชำระ').topics;
    expect(ids(plan).slice(0, 2)).toEqual(['sales-quickplan', 'sales-plan']);
    const call = searchHelp('โทร').topics;
    expect(call[0].id).toBe('sales-contact');
    expect(ids(call)).toEqual(expect.arrayContaining(['log-contact', 'person-page', 'schedule', 'edit-contact']));
  });

  it('searches the FAQ by question and answer', () => {
    expect(ids(searchHelp('หัก ณ ที่จ่าย').faq)).toContain('wht');
    expect(searchHelp('หัก ณ ที่จ่าย').faq[0].id).toBe('wht');
  });

  it('gives everything for an empty query, nothing for a word that is nowhere', () => {
    expect(searchHelp('   ').topics).toHaveLength(HELP_TOPICS.length);
    expect(searchHelp('').faq).toHaveLength(HELP_FAQ.length);
    expect(searchHelp('zzqqxx')).toEqual({ topics: [], faq: [] });
  });
});

describe('help content', () => {
  it('has unique ids, known groups, and every group in use', () => {
    const t = ids(HELP_TOPICS);
    expect(new Set(t).size).toBe(t.length);
    expect(new Set(ids(HELP_FAQ)).size).toBe(HELP_FAQ.length);
    const groups = new Set(ids(HELP_GROUPS));
    expect(HELP_TOPICS.every((x) => groups.has(x.group))).toBe(true);
    expect(HELP_GROUPS.every((g) => HELP_TOPICS.some((x) => x.group === g.id))).toBe(true);
  });

  it('has steps, a role line and a summary on every topic, and quick starts that point at topics', () => {
    for (const x of HELP_TOPICS) {
      expect(x.steps.length, x.id).toBeGreaterThan(0);
      expect(x.roles.trim(), x.id).not.toBe('');
      expect(x.summary.trim(), x.id).not.toBe('');
    }
    const known = new Set(ids(HELP_TOPICS));
    expect(QUICK_STARTS.flatMap((s) => s.steps).every((s) => known.has(s.topic))).toBe(true);
  });

  it('is words, not glyphs (the drift guard does not read .ts files)', () => {
    const GLYPH = /[→←↑↓↗‹›▾▴⏰📎📅✓✔✕☆★⬇⬆⚙✎📞✉💬⟲฿]/u;
    const all = [
      ...HELP_GROUPS.flatMap((g) => [g.name, g.desc]),
      ...HELP_TOPICS.flatMap((x) => [x.title, x.summary, x.roles, ...x.steps, ...x.tips]),
      ...HELP_FAQ.flatMap((f) => [f.q, f.a]),
      ...QUICK_STARTS.flatMap((s) => [s.title, s.who, ...s.steps.map((x) => x.text)]),
    ];
    expect(all.filter((s) => GLYPH.test(s) || /(^|\s)\+ [฀-๿]/.test(s))).toEqual([]);
  });
});

describe('the customers\' statuses in the help and the news', () => {
  const topic = HELP_TOPICS.find((t) => t.id === 'sales-status')!, said = [...topic.steps, ...topic.tips].join('\n');
  const news = WHATS_NEW.flatMap((r) => r.items), faq = (id: string) => HELP_FAQ.find((f) => f.id === id)!.a;
  it('gives the days and rows the pages go by', () => {
    expect(news.find((x) => x.title === 'แท็บ Waiting')!.text).toContain(`กระดิ่งบอกล่วงหน้า ${RECON_AHEAD} วัน`);
    expect(said).toContain(`แสดง ${APART_SHOW} แถวแรก`);
  });
  it('names the four whose money counts in Forecast รวม, wherever it says so', () => {
    const four = CUST_STS.filter((k) => !ST_APART.includes(k)).map((k) => ST_WORD[k]);
    for (const text of [said, faq('waiting-money'), news.find((x) => x.title === 'Forecast รวมแยก Waiting')!.text]) expect(four.filter((w) => !text.includes(w))).toEqual([]);
  });
  it('says what a pick changes besides the status, and how long it can be taken back', () => {
    expect(said).toMatch(/เอาผล YES หรือ NO เดิมออก/);
    expect(said).toMatch(/บันทึกว่าติดต่อวันนี้/);
    expect(said).toMatch(/บันทึกว่าส่งใบเสนอราคาวันนี้/);
    expect(said).toMatch(/“เลิกทำ” ใช้ได้.*ยังไม่มีใครแก้/);
  });
  it('says that a row shows the mark alone, what each mark is, and where its word stands', () => {
    // "เอาแบบนี้ก้ได้ครับแต่ไม่ตองมีคำพูดใช้แค่ Icon" (owner, 29 Dec 2569)
    const marks = topic.steps.find((x) => x.includes('ใบเอกสาร'))!;
    for (const k of CUST_STS) expect(marks, k).toContain(ST_WORD[k]);
    expect(marks).toMatch(/ไอคอน.*“สถานะ”/);
    expect(news.find((x) => x.title === 'สถานะเป็นไอคอน')!.text).toMatch(/ใบเอกสาร.*“ขาด”|ใบเอกสาร.*ขาด/);
  });
  it('says the statuses by the words the screens have now, everywhere', () => {
    // "คำมันยาวๆ อ่ะครับ ไม่สวยเลย" (owner, of the words at a row's end). The long ones stay as words to search by
    const all = [
      ...HELP_TOPICS.flatMap((x) => [x.title, x.summary, x.roles, ...x.steps, ...x.tips]), ...HELP_FAQ.flatMap((f) => [f.q, f.a]), ...QUICK_STARTS.flatMap((x) => [x.title, x.who, ...x.steps.map((y) => y.text)]),
      ...WHATS_NEW[0].items.flatMap((i) => [i.title || '', i.text]),
    ];
    expect(all.filter((x) => /กำลังพูดคุย|(?<!ใบ)เสนอราคาแล้ว/.test(x))).toEqual([]);
    for (const [k, w] of [['talk', 'กำลังพูดคุย'], ['quoted', 'เสนอราคาแล้ว']] as const) expect(topic.keywords, k).toEqual(expect.arrayContaining([w, ST_WORD[k]]));
  });
});

describe('the tab Waiting and closing in the help and the news (owner, 29 Dec 2569)', () => {
  const T = '2026-12-29', of = (id: string) => HELP_TOPICS.find((t) => t.id === id)!, words = (id: string) => ((t) => [t.title, t.summary, ...t.steps, ...t.tips].join('\n'))(of(id));
  const news = WHATS_NEW[0].items, all = [...HELP_TOPICS.map((t) => words(t.id)), ...HELP_FAQ.flatMap((f) => [f.q, f.a])].join('\n');
  it('has an article of its own in the page\'s words: the places of the wave, whom it shows, what is pressed', () => {
    const t = words('sales-waiting'), w = waitSlots([], T);
    expect(of('sales-waiting').tab).toBe('sales');
    for (const x of [w.due.name, w.none.name, w.months[w.months.length - 1].name, noWaitDay({ state: 'used' }), 'ติดต่อแล้ว', 'ใส่วัน', 'เลือกหลายราย', 'เลิกทำ', 'รออะไรอยู่', AGAIN_WORD, 'แล้วเป็นอย่างไรต่อ', 'ใส่วันใหม่']) expect(t, x).toContain(`“${x}”`);
    expect(t).toContain(`${w.months.length - 1} เดือน`);
    expect(t).toContain(`กระดิ่งบอกล่วงหน้า ${RECON_AHEAD} วัน`);
    expect(t).toContain(`เกิน ${OVERDUE_DAYS} วัน`);
    expect(t).toMatch(/ทุกปี/);
    // whoever has not opened it yet is told that a pick moves the customer there
    expect(ST_DESC.wait).toContain('แท็บ Waiting');
  });
  it('says where a day is given and where it is changed, on a computer and on a phone, and that what they wait for can be changed alone', () => {
    // (the day of a row stands before its rows and is no button: tabs/SalesWait.tsx When, Why)
    const t = words('sales-waiting');
    expect(t).not.toMatch(/กดวันในแถว/);
    expect(t).toMatch(/เปลี่ยนวันหรือเรื่องที่รอ: .*คอลัมน์ “รออะไรอยู่”.*มือถือ.*หน้ารายละเอียด/);
    expect(t).toMatch(/แก้เฉพาะเรื่องที่รอ.*ไม่ต้องเลือกวันใหม่/);
  });
  it('says which place it opens on, whom it reminds of that were kept before, and when a save cannot be taken back', () => {
    const t = words('sales-waiting');
    expect(of('sales-waiting').steps[0]).toMatch(/ถึงวันแล้ว.*ยังไม่ใส่วัน.*เดือนที่ใกล้ที่สุด/);
    expect(t).toMatch(/งานเก่าที่ตั้งวันติดต่อใหม่ไว้ตอนปิด/);
    expect(t).toMatch(/“เลิกทำ”.*ยังไม่มีใครแก้/);
    // the switch of closing is off by itself where the next job is there already (components/CloseJob.tsx)
    expect(words('sales-close')).toMatch(/มีงานปีหน้าแล้ว.*สวิตช์.*ปิดไว้/);
  });
  it('says what a window that was left open tells of a teammate\'s change, and what its button is then', () => {
    expect(words('sales-status')).toMatch(/เพิ่งมีคน.*“บันทึกทับ”/);
  });
  it('says what each file holds: the table\'s those Waiting and the closed ones too, unless a status is picked; the tab\'s its own', () => {
    const t = [...of('sales-more').steps, ...of('sales-more').tips].join('\n');
    expect(t).toMatch(/รวมลูกค้า Waiting และงานที่ปิดแล้ว/);
    expect(t).toMatch(/เลือกสถานะ.*เฉพาะ/);
    expect(t).toContain('“ส่งออก CSV | Waiting”');
    // (the filters under which a joint quotation counts by its companies: lib/statusGroups byCompany)
    expect(t).toMatch(/กรองตามผู้รับผิดชอบ SOURCE แหล่งที่มา หรือสถานะ แถวผู้จ่าย.*เฉพาะส่วนแบ่ง/);
  });
  it('says how a customer\'s name is changed in its job\'s page, and not by a boss', () => {
    expect(all).not.toMatch(/ได้ที่หัวหน้า/);
    expect(of('sales-panel').steps.find((x) => x.includes('แก้ชื่อ'))).toMatch(/กดที่ชื่อลูกค้า/);
  });
  it('counts the tabs as they are, and sends nobody to a group at the table\'s end', () => {
    const tabs = of('sales-overview').steps.find((x) => x.startsWith('ด้านบนมี'))!;
    expect(tabs).toMatch(/^ด้านบนมี 5 แท็บ/);
    for (const x of ['ตารางติดตาม', 'Waiting', 'Cashflow', 'ปิดงาน', 'ประวัติการแก้ไข']) expect(tabs).toContain(`“${x}”`);
    expect(all).not.toMatch(/Waiting และไม่ได้งาน(อยู่ท้ายตาราง|ไม่อยู่ใต้หมวด)|ในกลุ่ม Waiting/);
    expect(words('sales-sections')).toMatch(/แท็บ “Waiting”/);
  });
  it('closes in one way, and says what stands in place of keeping a closed job', () => {
    // "ถ้างั้นการปิดงานก็คือมีแค่ปิดงานอย่างเดียวเลยสิครับ ส่วนรอติดต่อใหม่ก็เอามาจาก Waiting list"
    const t = words('sales-close');
    for (const x of [AGAIN_LABEL, 'เปลี่ยนเป็น Waiting']) expect(t).toContain(`“${x}”`);
    expect(all).not.toMatch(/เก็บไว้ติดตาม/);
    expect(news.find((x) => x.title === 'ปิดงานปุ่มเดียว')!.text).toMatch(new RegExp(`${AGAIN_LABEL}.*Waiting`));
    for (const q of ['เก็บไว้ติดตาม', 'เตือนต่องานปีหน้า']) expect(ids(searchHelp(q).topics), q).toContain('sales-close');
  });
  it('says where the box Waiting leads in the article on the page too, and that money is not for every account', () => {
    expect(of('sales-overview').steps.find((x) => x.includes('กล่องสถานะ'))).toMatch(/ในตาราง.*“Waiting”.*แท็บ “Waiting”/);
    for (const id of ['sales-overview', 'sales-status', 'sales-waiting']) expect(of(id).roles, id).toContain('ยอดเงินเห็นเฉพาะบทบาทที่ดูยอดเงินได้');
  });
  it('says how many the bell lists before it sends the rest to the tab, as the bell does', () => {
    expect(words('bell')).toContain(`มากกว่า ${RECON_ALL} รายการ จะแสดง ${RECON_FEW} รายการแรก`);
  });
  it('says that a joint quotation is reminded of once for all its companies, and starts its next round as one', () => {
    expect(all).not.toMatch(/ยังไม่มีสวิตช์นี้/);
    expect(of('sales-close').steps.find((x) => x.includes(`“${AGAIN_LABEL}”`))).toMatch(/ใบเสนอราคาร่วมเตือนครั้งเดียวทั้งใบ/);
    const j = of('sales-joint-qt').steps;
    expect(j.find((x) => x.includes(`“${AGAIN_LABEL}”`))).toMatch(/ครั้งเดียวทั้งใบ/);
    for (const id of ['sales-close', 'sales-joint-qt']) expect(of(id).steps.find((x) => x.includes(`“${CYCLE_LABEL}”`)), id).toMatch(/ทุกบริษัท|พร้อมผู้จ่าย/);
    for (const q of ['เปิดรอบใหม่', 'งานปีหน้า']) expect(ids(searchHelp(q).topics), q).toEqual(expect.arrayContaining(['sales-close', 'sales-joint-qt']));
    // not every company goes along, and the dialog names those that do not
    for (const id of ['sales-close', 'sales-joint-qt']) expect(of(id).steps.find((x) => x.includes(`“${CYCLE_LABEL}”`)), id).toMatch(/ไม่รวม.*ก่อนกด|ก่อนกด.*ไม่รวม/);
    // taking back a closing is told with the closing: it does not take back a next round
    const at = (w: string) => j.findIndex((x) => x.includes(w));
    expect([at('“ปิดงานทั้ง'), at('ถ้าปิดผิด กด “เลิกทำ”'), at(`“${CYCLE_LABEL}”`)]).toEqual([...[at('“ปิดงานทั้ง'), at('ถ้าปิดผิด กด “เลิกทำ”'), at(`“${CYCLE_LABEL}”`)]].sort((a, b) => a - b));
    expect(at('ถ้าปิดผิด')).toBeGreaterThan(0);
    expect(news.find((x) => x.title === 'ปิดงานปุ่มเดียว')!.text).toMatch(/ใบเสนอราคาร่วมเตือนครั้งเดียวทั้งใบ/);
  });
  it('says of the step QUOTATION of a company in a joint quotation what it follows and what it leaves alone', () => {
    expect(of('sales-joint-qt').tips.find((x) => x.startsWith('ส่งใบเสนอราคาร่วมแล้ว'))).toMatch(/ขั้น QUOTATION.*ยังอยู่ในใบ.*ยังว่าง.*เปลี่ยนตาม.*พิมพ์เอง/);
  });
  it('tells in the news where the box Waiting leads', () => {
    expect(news.find((x) => x.title === 'กล่องสถานะลูกค้า')!.text).toMatch(/กล่อง Waiting พาไปที่แท็บ Waiting/);
  });
  it('tells of the tab in the news, once, as it is now', () => {
    expect(news.filter((x) => x.title === 'แท็บ Waiting')).toHaveLength(1);
    expect(news.map((x) => x.text).join('\n')).not.toMatch(/ถึงวันติดต่อ ในตาราง/);
  });
});

describe('the Update page in the help (owner, 28 Dec 2569: two ways in, both by file; the pull from the web is gone)', () => {
  const words = (id: string) => {
    const x = HELP_TOPICS.find((t) => t.id === id);
    return x ? [x.title, x.summary, ...x.steps, ...x.tips].join(' ') : '';
  };
  it('sends nobody to the pull, nor to a button or a box by its old name', () => {
    const all = [...HELP_TOPICS.map((x) => words(x.id)), ...HELP_FAQ.map((f) => f.q + ' ' + f.a)].join(' ');
    for (const gone of ['ดึงใบรับรอง', 'ดึงข้อมูลล่าสุดตอนนี้', 'รอบอัปเดตอัตโนมัติ', 'ลิงก์ข้อมูล', 'นำเข้าใบรับรอง CFO จากไฟล์ Excel', '“เลือกไฟล์ .xlsx”', 'ครั้งละ 40', 'กดดึงในเครื่อง', 'ป้าย “ทีม”', 'รายการ TGO'])
      expect(all.includes(gone), gone).toBe(false);
  });
  it('has an article for each way in and one for what waits, in the page\'s own names', () => {
    for (const w of ['“รายชื่อ อบก. จากไฟล์ประจำวัน”', '“เลือกไฟล์ประจำวัน”']) expect(words('tgo-file')).toContain(w);
    for (const w of ['“แก้หรือเพิ่มใบรับรอง CFO ด้วยไฟล์ Excel”', '“ส่งออกข้อมูลปัจจุบัน”', '“นำเข้าไฟล์ที่แก้แล้ว”', '“ดาวน์โหลดแม่แบบเปล่า”']) expect(words('cert-sheet')).toContain(w);
    for (const w of ['“รอตรวจก่อนเข้าระบบ”', '“รอตรวจสอบจากไฟล์ชีต”', 'ย้อนกลับไม่ได้']) expect(words('tgo-queue')).toContain(w); // (its groups and buttons: components/TgoQueue.test.tsx)
  });
  it('says what the rest of the team sees of a file, in the FAQ', () => {
    const a = HELP_FAQ.find((f) => f.id === 'local-data')!.a;
    expect(a).toContain('“รายชื่อ อบก. จากไฟล์ประจำวัน”');
    expect(a).toContain('“แก้หรือเพิ่มใบรับรอง CFO ด้วยไฟล์ Excel”');
  });
  it('says who may save by the names the rights have on ผู้ใช้และสิทธิ์, as the cards check them', () => {
    const roles = (id: string) => HELP_TOPICS.find((x) => x.id === id)!.roles;
    const data = `“${CAP['set.data'].label}”`, cust = `“${CAP['edit.cust'].label}”`;
    expect(roles('upload-excel')).toContain(data);
    expect(roles('cert-sheet')).toContain(data);
    for (const id of ['cert-sheet', 'tgo-file', 'tgo-queue']) expect(roles(id), id).toContain(cust);
  });
  it('says that going back to the site\'s own files asks first, and takes the waiting certificates off everyone\'s list', () => {
    for (const id of ['upload-excel', 'cert-sheet']) {
      const t = words(id);
      expect(t, id).toContain('“กลับไปใช้ไฟล์ข้อมูลต้นฉบับของเว็บ”');
      expect(t, id).toContain('ระบบถามก่อน');
      expect(t, id).toMatch(/ใบที่ยังรอตรวจ[^·]*ของทั้งทีม/);
    }
  });
  it('is found by the words people have for it, the old ones too', () => {
    expect(searchHelp('ดึงใบรับรอง').topics[0].id).toBe('tgo-file');
    expect(searchHelp('ไฟล์ประจำวัน').topics[0].id).toBe('tgo-file');
    expect(searchHelp('แก้ใบรับรอง').topics[0].id).toBe('cert-sheet');
    expect(searchHelp('รอตรวจ').topics[0].id).toBe('tgo-queue');
  });
});

describe('ผู้ดูแลหลัก and ผู้ดูแลรอง in the help (owner, 29 Dec 2569)', () => {
  const tips = (id: string) => HELP_TOPICS.find((t) => t.id === id)!;
  const words = (id: string) => [...tips(id).steps, ...tips(id).tips].join(' ');
  it('says how many can be picked, and what stands under a name that cannot sign in, as the picker does', () => {
    expect(words('sales-owner')).toContain(`ไม่เกิน ${CO_MAX} คน`);
    for (const w of Object.values(NO_ACCT)) expect(words('sales-owner'), w).toContain(`“${w}”`);
  });
  it('says when nobody can be picked, that someone new takes the old one\'s place, and what an account must be to be offered', () => {
    for (const w of ['“ไม่ระบุ” เลือกได้เมื่อไม่มีผู้ดูแลรองแล้ว', 'แทนคนเดิม', 'เปิดใช้งานอยู่', 'เปิดบัญชีที่ปิดไว้']) expect(words('sales-owner'), w).toContain(w);
  });
  it('says what waits for the team\'s script: the e-mails to a ผู้ดูแลรอง, and what counts as one\'s own work', () => {
    for (const id of ['sales-owner', 'role-editor']) expect(words(id), id).toContain('สคริปต์ของทีมรุ่นตั้งแต่ 29 ธ.ค. 2569');
    expect(tips('role-editor').tips.find((t) => t.includes('ยกเว้นการเปลี่ยนรายชื่อผู้ดูแล'))).toContain(`สิทธิ์ที่ตั้งเป็น “${scopeWord('edit.deal', 'own')}”`);
  });
  it('does not say that a job with one name nobody has mails no one, nor that every page shows the same sum for a person', () => {
    expect(words('notify-admin')).not.toContain('ไม่มีใครได้อีเมล');
    const t = HELP_TOPICS.flatMap((x) => x.tips).find((x) => x.includes('ส่วนของ … บริษัท'))!;
    expect(t).not.toContain('ตัวเลขจึงตรงกันทุกหน้า');
    expect(t).toContain('ติ๊ก “เฉพาะผู้ดูแลหลัก”');
  });
});
