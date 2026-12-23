import { SYSTEMS_ON } from './uat';

/**
 * วิดีโอสอน (owner, Dec 2569: "ช่วยทำคลิปการสอนหน่อย พร้อมให้เสียงด้วย" then "เอาไปไว้ในระบบเลย เพื่อใช้ในการเรียนรู้"):
 * 16 short clips with a Thai voice-over and captions, recorded on the UAT copy with sample data only (fictional
 * companies, test accounts, @example.com e-mails). The files are public/tutorials/NN.mp4 with a poster NN.jpg (the
 * clip's title card); how they are made and re-recorded: project files tutorials/tools/README.md.
 *
 * `sec`: the clip's length in whole seconds, as the player shows it.
 * `sys`: the system a clip teaches, so a person sees the clips of the systems they can open (components/Help.tsx).
 * `live`: kept on a copy of the site without the other systems (lib/uat.ts SYSTEMS_ON false: the Sales Tracker only),
 * where clip 1 (หน้าแรก and the systems) and 9–15 (the systems themselves) have nothing to show.
 */
export type TutSys = 'start' | 'sales' | 'consult' | 'money' | 'mp' | 'event' | 'admin';
export interface Tutorial { n: number; title: string; covers: string; sys: TutSys; sec: number; live?: true }

export const TUT_GROUPS: { id: TutSys; name: string }[] = [
  { id: 'start', name: 'เริ่มต้น' },
  { id: 'sales', name: 'ฐานลูกค้าและงานขาย' },
  { id: 'consult', name: 'งานที่ปรึกษา' },
  { id: 'money', name: 'การเงินรวม' },
  { id: 'mp', name: 'Master Plan' },
  { id: 'event', name: 'คอร์สอบรม & Event' },
  { id: 'admin', name: 'สำหรับผู้ดูแลระบบ' },
];

export const TUTORIALS: Tutorial[] = [
  { n: 1, sys: 'start', sec: 110, title: 'เริ่มต้นใช้งาน', covers: 'หน้าแรก มีอะไรใหม่ เมนู และการสลับระบบงาน' },
  { n: 2, sys: 'start', sec: 77, live: true, title: 'เข้าสู่ระบบและบัญชีของฉัน', covers: 'จดจำฉัน ลืมรหัสผ่าน เปลี่ยนรหัสผ่าน และออกจากระบบ' },
  { n: 3, sys: 'sales', sec: 117, live: true, title: 'ค้นหาและดูข้อมูลบริษัท', covers: 'กลุ่มเป้าหมาย ตัวกรองอีเมล หน้าข้อมูลบริษัท การติดต่อ และติดตาม' },
  { n: 4, sys: 'sales', sec: 61, live: true, title: 'เพิ่มลูกค้าและงานขาย', covers: 'เพิ่มลูกค้าใหม่ แล้วเปิดงานขายของลูกค้า' },
  { n: 5, sys: 'sales', sec: 100, live: true, title: 'เดินขั้นตอนงานขาย', covers: 'ติดต่อ ใบเสนอราคา ติดตาม จนได้งาน' },
  { n: 6, sys: 'sales', sec: 82, live: true, title: 'แผนชำระเงินและปิดงาน', covers: 'แบ่งงวด บันทึกรับเงิน และปิดงาน' },
  { n: 7, sys: 'sales', sec: 70, live: true, title: 'แผนติดต่อและนัดหมาย', covers: 'ปฏิทิน นัดหมาย เลื่อนนัด และบันทึกการติดต่อ' },
  { n: 8, sys: 'sales', sec: 62, live: true, title: 'จัดการข้อมูล', covers: 'ซิงก์ข้อมูลทีม นำเข้าและดึงใบรับรอง CFO และตรวจข้อมูลซ้ำ' },
  { n: 9, sys: 'consult', sec: 114, title: 'เพิ่มโครงการและแผนโครงการ', covers: 'เริ่มโครงการจากงานที่ได้ เลือกทีมโครงการ และดูแลแผนงาน' },
  { n: 10, sys: 'consult', sec: 106, title: 'งานของฉัน แผนงานรวม และวางบิล', covers: 'งานประจำวัน รายการโครงการ วางบิล และแม่แบบแผนงาน' },
  { n: 11, sys: 'money', sec: 84, title: 'การเงินรวมและ Cashflow', covers: 'ยอดตามประเภทงาน เงินที่ต้องตาม ตรวจรับเงิน และดาวน์โหลด Excel' },
  { n: 12, sys: 'mp', sec: 56, title: 'Master Plan', covers: 'งานที่ต้องทำของทุกระบบในหน้าเดียว' },
  { n: 13, sys: 'event', sec: 105, title: 'สร้างรุ่นอบรมและผู้สมัคร', covers: 'สร้างรุ่น เปิดรับสมัคร และใส่ผู้สมัคร' },
  { n: 14, sys: 'event', sec: 103, title: 'เตรียมวันงานและเช็กอิน', covers: 'เอกสาร ผังที่นั่ง โหมดซ้อม และเช็กอินด้วย QR' },
  { n: 15, sys: 'event', sec: 111, title: 'หลังอบรมและเมนูอื่น', covers: 'ทำใบประกาศ ให้ผู้เรียนโหลดเอง Checklist ปฏิทินอบรม แผนโปรโมต และผู้เรียน' },
  { n: 16, sys: 'admin', sec: 80, live: true, title: 'ผู้ใช้และสิทธิ์', covers: 'เพิ่มผู้ใช้ บทบาท คำขอสิทธิ์ และการแจ้งเตือน' },
];

/** The clips this copy of the site has: all with the systems on (lib/uat.ts), else the Sales Tracker's and the admin's. */
export const siteTutorials = (systems: boolean = SYSTEMS_ON) => TUTORIALS.filter((t) => systems || t.live);

/** "1:27". */
export const tutTime = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/** Total minutes of a list of clips, rounded ("ราว 24 นาที"). */
export const tutMinutes = (list: Tutorial[]) => Math.max(1, Math.round(list.reduce((s, t) => s + t.sec, 0) / 60));

/**
 * URL of the tutorials/ folder. The site is built with base './' (relative to the page): like the ocr/ folder
 * (docText.ts), it is resolved from this chunk, which always sits in <site>/assets/; an absolute base (dev server:
 * '/') is used as it is.
 */
const FROM_CHUNK = '../tutorials/';
export function tutDir(): string {
  const base = import.meta.env?.BASE_URL ?? '/';
  if (/^(\/|[a-z]+:)/i.test(base)) return base + 'tutorials/';
  try {
    return new URL(FROM_CHUNK, import.meta.url).href;
  } catch {
    return 'tutorials/';
  }
}
const nn = (n: number) => String(n).padStart(2, '0');
export const tutVideo = (n: number) => `${tutDir()}${nn(n)}.mp4`;
export const tutPoster = (n: number) => `${tutDir()}${nn(n)}.jpg`;
