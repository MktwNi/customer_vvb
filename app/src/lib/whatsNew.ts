import type { Tab } from '../state';

/**
 * มีอะไรใหม่ (owner, Dec 2569: "ช่วยทำเป็น what's new ให้หน่อย ว่ามีอะไรใหม่บ้างในแต่ละรอบการแก้ไข", pick 3B: a page of
 * its own, the menu saying ใหม่ until it is opened). One round per batch of work checked on UAT together, newest
 * first, in the words of the people who use the site. Each PR that changes what they see adds its lines here, so
 * the list travels with the code: the real site lists what its own version has.
 *
 * `to`: the page it is on (a ไปดู link). `uat`: only on the UAT copy for now (หน้าแรก, งานที่ปรึกษา: lib/uat.ts):
 * the real site leaves the line out, and a round with nothing left.
 */
export interface WnItem { area: string; text: string; to?: Tab; uat?: true }
export interface WnRound { id: string; date: string; items: WnItem[] }

export const WHATS_NEW: WnRound[] = [
  {
    id: '2026-12-03',
    date: '2026-12-03',
    items: [
      { area: 'Sales Tracker', text: 'แถวในตารางกระชับขึ้น ตัดคำที่ไม่จำเป็นออก เห็นได้หลายรายขึ้นในหนึ่งจอ', to: 'sales' },
      { area: 'Sales Tracker', text: 'ช่องบันทึกโน้ตของแต่ละขั้นอยู่ในแถบเดียว: โน้ต วันที่ บันทึก และยกเลิก เรียงกันขนาดเท่ากัน', to: 'sales' },
      { area: 'มีอะไรใหม่', text: 'หน้านี้: ดูว่าแต่ละรอบการแก้ไขมีอะไรเปลี่ยน เมนูขึ้นคำว่า ใหม่ จนกว่าจะเปิดดู', to: 'news' },
      { area: 'ทั้งระบบ', text: 'ตัวหนังสือเป็นสีเทาเข้มแบบเดียวกับ Google อ่านสบายตากว่าสีดำเดิม' },
      { area: 'สรุปผู้บริหาร', text: 'มุมมองรายเดือนแบ่งเป็นสัปดาห์ จันทร์ถึงอาทิตย์', to: 'exec' },
      { area: 'ตรวจข้อมูลซ้ำ', text: 'ข้อความบอกสิทธิ์ตรงกับที่ใช้จริง: ตัดสินข้อมูลซ้ำได้เฉพาะบัญชีที่มีสิทธิ์ ตรวจข้อมูลซ้ำ', to: 'dedup' },
      { area: 'แชร์ข้อมูลทีม', text: 'รายการที่ยาวเกินกว่าชีตของทีมเก็บได้ ระบบบอกชื่อรายการนั้น ให้ย่อแล้วบันทึกใหม่' },
      { area: 'การแจ้งเตือน', text: 'งานที่ปิดแต่เก็บไว้ติดตาม ขึ้นเตือนในกระดิ่งเมื่อถึงวันติดต่อใหม่ (เห็นล่วงหน้า 7 วัน) กดแล้วเปิดงานเพื่อเปิดรอบใหม่ได้' },
      { area: 'หน้าแรก', text: 'วันติดต่อใหม่ของงานที่เก็บไว้ติดตาม ขึ้นเป็นจุดสีม่วงในปฏิทิน', to: 'home', uat: true },
      { area: 'Master Plan (CFO)', text: 'ย้ายมาอยู่ในเมนูของระบบนี้ ใช้บัญชีเดียวกัน ไม่ต้องเข้าสู่ระบบแยก แผนเดิมอยู่ครบ', to: 'mp', uat: true },
      { area: 'งานที่ปรึกษา', text: 'เพิ่มโครงการจริงได้: เลือกงานที่ได้จาก Sales Tracker หรือกรอกเอง เลือกแม่แบบ CFO หรือ CF-Event แล้วระบบทำแผนทุกงานให้', to: 'consult', uat: true },
      { area: 'สิทธิ์', text: 'มีสิทธิ์ใหม่ ดูงานที่ปรึกษา และ แก้ไขงานที่ปรึกษา ผู้ดูแลระบบได้อัตโนมัติ บทบาทอื่นให้เพิ่มเองที่หน้าผู้ใช้และสิทธิ์', to: 'users' },
    ],
  },
  {
    id: '2026-12-02',
    date: '2026-12-02',
    items: [
      { area: 'หน้าแรก', text: 'กดวันในปฏิทินแล้วเห็นนัดและกำหนดการ TGO ของวันนั้นใต้ปฏิทิน', to: 'home', uat: true },
      { area: 'ติดตาม', text: 'มีเส้นความคืบหน้าใต้สถานะของแต่ละบริษัท', to: 'track' },
      { area: 'บันทึกการติดต่อ', text: 'เลือกผล "ส่งใบเสนอราคาแล้ว" แล้วติ๊กบันทึกขั้น QUOTATION ไปพร้อมกันได้' },
      { area: 'งานที่ปรึกษา', text: 'หน้ารายการโครงการ แผนโครงการ และวางบิล (ยังเป็นข้อมูลตัวอย่าง)', to: 'consult', uat: true },
      { area: 'หน้าแรก', text: 'การ์ดงานทวนสอบเปิดระบบงาน VVB GCC สำหรับบัญชีที่มีสิทธิ์', to: 'home', uat: true },
      { area: 'เว็บทดสอบ', text: 'เว็บทดสอบมีหน้าเข้าสู่ระบบและบัญชีผู้ใช้ของตัวเอง แยกจากเว็บจริง', uat: true },
    ],
  },
  {
    id: '2026-11-21',
    date: '2026-11-21',
    items: [
      { area: 'เว็บทดสอบ', text: 'มีเว็บทดสอบ (UAT) ไว้ลองของใหม่ก่อนขึ้นเว็บจริง ข้อมูลแยกจากเว็บจริง', uat: true },
      { area: 'หน้าแรก', text: 'หน้าแรกใหม่: ระบบงาน นัดวันนี้ เมนูทั้งหมด และปฏิทินเดือนนี้ในที่เดียว', to: 'home', uat: true },
    ],
  },
  {
    id: '2026-11-14',
    date: '2026-11-14',
    items: [
      { area: 'Sales Tracker', text: 'ขั้นถัดไปเป็นป้ายรหัส และมีเส้นบางบอกความคืบหน้า', to: 'sales' },
      { area: 'Sales Tracker', text: 'หัวหมวดของตารางกระชับขึ้น', to: 'sales' },
      { area: 'แผนติดต่อ', text: 'เลือกทั้งหมดในหัวข้อเสนอบริการได้ในครั้งเดียว', to: 'plan' },
      { area: 'ติดตาม', text: 'ส่งบริษัทเข้า Sales Tracker แล้ว ระบบเลิกติดตามบริษัทนั้นให้เอง', to: 'track' },
    ],
  },
  {
    id: '2026-11-10',
    date: '2026-11-10',
    items: [
      { area: 'แผนติดต่อ', text: 'เสนอบริการงานทวนสอบทางอีเมลได้ บันทึกไว้และมีหัวข้อของตัวเองในแผนติดต่อ', to: 'plan' },
      { area: 'สรุปผู้บริหาร', text: 'นับจำนวนบริษัทที่ส่งเสนอบริการแล้ว', to: 'exec' },
    ],
  },
  {
    id: '2026-11-08',
    date: '2026-11-08',
    items: [{ area: 'แผนติดต่อ', text: 'มีปฏิทินรายเดือน และรายการนัดที่กำลังจะถึง', to: 'plan' }],
  },
  {
    id: '2026-11-01',
    date: '2026-11-01',
    items: [
      { area: 'สรุปผู้บริหาร', text: 'หน้าสรุปการติดต่อสำหรับผู้บริหารในหน้าเดียว', to: 'exec' },
      { area: 'สรุปผู้บริหาร', text: 'เห็นนัดที่เลยกำหนดและนัดวันนี้ และนับจำนวนบริษัทให้ชัดขึ้น', to: 'exec' },
    ],
  },
  {
    id: '2026-10-28',
    date: '2026-10-28',
    items: [
      { area: 'ค้นหา', text: 'เลือกรอบ CFO ได้หลายรอบพร้อมกัน', to: 'search' },
      { area: 'อัปเดตข้อมูล', text: 'นำเข้าชีตใบรับรอง CFO จับคู่บริษัทด้วยรหัส GCC ช่องว่างไม่ไปลบของเดิม และมีรายการให้ตรวจ', to: 'update' },
      { area: 'อัปเดตข้อมูล', text: 'อีเมลบริษัทจากชีตใบรับรอง เพิ่มอีเมลใหม่โดยไม่ทับของเดิม', to: 'update' },
    ],
  },
  {
    id: '2026-10-26',
    date: '2026-10-26',
    items: [
      { area: 'อัปเดตข้อมูล', text: 'ดาวน์โหลดแม่แบบชีตใบรับรอง CFO และดูตัวอย่างก่อนนำเข้า', to: 'update' },
      { area: 'อัปเดตข้อมูล', text: 'ข้อมูลใหม่ที่ดึงจาก TGO รอผู้มีสิทธิ์ตรวจก่อน เลือกรับหรือไม่รับได้', to: 'update' },
      { area: 'ติดตาม', text: 'เห็นสถานะการติดต่อของแต่ละบริษัทในรายการที่ติดตาม', to: 'track' },
    ],
  },
];

/** The rounds this copy of the site shows: on the real site without the lines that are on UAT only. */
export function newsFor(uat: boolean, rounds: WnRound[] = WHATS_NEW): WnRound[] {
  return rounds.map((r) => ({ ...r, items: r.items.filter((x) => uat || !x.uat) })).filter((r) => r.items.length > 0);
}

/** The newest round's id ('' with none): the menu says ใหม่ while the browser has not opened it. */
export const latestNews = (rounds: WnRound[]) => rounds[0]?.id || '';
