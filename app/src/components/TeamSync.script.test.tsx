/**
 * The team card on หน้าอัปเดตข้อมูล says when the team script is too old for a system (owner, Dec 2569: "ทำแล้วไม่หาย"
 * after updating the script, the tiles stayed locked): which systems, and the sheet's code that Apps Script's
 * Manage deployments must end with, so the update is checked against the link this site calls. UAT only, where
 * the systems are; for an admin only, as the systems grid's own rule (Systems.tsx OLD_SCRIPT).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/uat', async (orig) => ({ ...(await orig<typeof import('../lib/uat')>()), UAT: true }));

import { AppProvider } from '../state';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { CAP_IDS, type CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';
import { TeamSyncCard } from './TeamSync';
import { CO_GUIDE, EXP_GUIDE, scriptGuide } from './Systems';
import { newDeal } from '../lib/sales';

const URL = 'https://script.google.com/macros/s/AKfycbwIS4lg5romIZU58D1fQMhvrhOJxUAaurY20fWiSt1cFwTc4d9leHyuviAO7ciF2xC6pg/exec';
const all = (ids: string[]) => Object.fromEntries(ids.map((k) => [k, 'all'])) as CapSet;
// a script from after Master Plan but before งานที่ปรึกษา and คอร์สอบรม (the owner's UAT script, Dec 2569)
const old = all(CAP_IDS.filter((k) => !['cs.view', 'cs.edit', 'ev.view', 'ev.edit'].includes(k)));

/** `xq`: what the script's hello said about job expenses (true = only for whoever checks quotations); left out = not asked yet.
 *  `co`: a job of the team has a ผู้ดูแลรอง, and whether the script knows them. */
function card(role: 'admin' | 'sales', caps: CapSet, xq?: boolean, co?: boolean) {
  const e = new GccEngine();
  e.store = memoryStore();
  e.loading = false;
  e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
  e.session = { url: URL, u: 'u1', name: 'ทดสอบ', role, tok: 't', exp: Date.now() + 3600e3, rm: false, rid: role, caps } as Session;
  if (xq !== undefined) e.caps = { v: 3, mode: 'accounts', url: URL, ...(xq ? { xq } : {}), ...(co ? { co } : {}) };
  if (co !== undefined) e.sales.deals.d = newDeal({ id: 'd', client: 'Company A', year: '2569', resp: 'สมชาย', co: ['มาลี'] }, 'ทดสอบ');
  return renderToStaticMarkup(
    <AppProvider engine={e}>
      <TeamSyncCard />
    </AppProvider>,
  );
}
const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');

describe('the team card: a script too old for some systems', () => {
  it('an admin sees which systems, the code to check in Manage deployments, and the guide; the card opens', () => {
    const html = card('admin', old);
    const t = text(html);
    expect(t).toContain('สคริปต์ของชีตนี้ยังเป็นรุ่นเก่า จึงยังเปิด งานที่ปรึกษา และ คอร์สอบรม & Event ไม่ได้');
    expect(t).not.toContain('Master Plan ไม่ได้');
    expect(html).toContain('<code>7ciF2xC6pg/exec</code>');
    expect(t).toContain('เลือก Version เป็น New version แล้วกด Deploy');
    expect(t).toContain('กลับมากด ซิงก์ตอนนี้');
    expect(html).toContain(`href="${scriptGuide('consult')}"`);
    expect(html).toMatch(/<details id="team-sync"[^>]* open=""/);
    expect(t).not.toContain('รู้จักทุกระบบแล้ว');
  });
  it('three systems read as a list', () => {
    const t = text(card('admin', all(CAP_IDS.filter((k) => !['cs.view', 'cs.edit', 'ev.view', 'ev.edit', 'mp.view', 'mp.edit'].includes(k)))));
    expect(t).toContain('จึงยังเปิด งานที่ปรึกษา, Master Plan และ คอร์สอบรม & Event ไม่ได้');
  });
  it('an admin whose script knows every system: one line that says so, the card stays folded', () => {
    const html = card('admin', all(CAP_IDS), true);
    expect(text(html)).toContain('สคริปต์ของทีม รู้จักทุกระบบแล้ว');
    expect(html).not.toContain('sc-lack');
    expect(html).not.toMatch(/<details id="team-sync"[^>]* open=""/);
  });
  it('another account: neither (its locked systems are only its own to ask for)', () => {
    const html = card('sales', all(CAP_IDS.filter((k) => !['set.users', 'cs.view', 'cs.edit', 'ev.view', 'ev.edit'].includes(k))));
    expect(html).not.toContain('sc-lack');
    expect(text(html)).not.toContain('รู้จักทุกระบบ');
  });
});

/**
 * Job expenses are for the admins and whoever checks quotations (owner, 28 Dec 2569). This site shows them to nobody else,
 * but a script from before that still sends them to the browsers of others: its admin is told on the same card.
 */
describe('the team card: a script that may still send job expenses to others', () => {
  const HEAD = 'จึงอาจยังส่งค่าใช้จ่ายของงานไปที่เครื่องของคนที่ไม่มีสิทธิ์';

  it('an admin reads it with the steps to update and the guide; the card opens', () => {
    const html = card('admin', all(CAP_IDS), false);
    const t = text(html);
    expect(t).toContain(HEAD);
    expect(t).toContain('หน้าเว็บไม่แสดงให้เห็นแล้ว');
    expect(html).toContain('<code>7ciF2xC6pg/exec</code>');
    expect(html).toContain(`href="${EXP_GUIDE}"`);
    expect(html).toMatch(/<details id="team-sync"[^>]* open=""/);
    expect(t).not.toContain('รู้จักทุกระบบแล้ว');
    expect(t).not.toContain('จึงยังเปิด');
  });
  it('a script too old for some systems as well: both are said once, over one set of steps', () => {
    const t = text(card('admin', old, false));
    expect(t).toContain('จึงยังเปิด งานที่ปรึกษา และ คอร์สอบรม & Event ไม่ได้');
    expect(t).toContain('ส่งค่าใช้จ่ายของงานไปที่เครื่องของคนที่ไม่มีสิทธิ์');
    expect(t.split('สคริปต์ของชีตนี้ยังเป็นรุ่นเก่า').length - 1).toBe(1);
    expect(t.split('Manage deployments').length - 1).toBe(1);
  });
  it('the script updated: nothing about it, and it knows everything', () => {
    const html = card('admin', all(CAP_IDS), true);
    expect(html).not.toContain('sc-lack');
    expect(text(html)).toContain('สคริปต์ของทีม รู้จักทุกระบบแล้ว');
  });
  it('not asked yet, or it gave no answer: nothing is said about the script, neither old nor up to date', () => {
    const html = card('admin', all(CAP_IDS));
    expect(html).not.toContain('sc-lack');
    expect(text(html)).not.toContain('รู้จักทุกระบบแล้ว');
  });
  it('another account is not told', () => {
    expect(text(card('sales', all(CAP_IDS.filter((k) => k !== 'set.users')), false))).not.toContain('ค่าใช้จ่ายของงาน');
  });
  it('the guide has the section the link goes to', () => {
    const md = readFileSync(join(__dirname, '..', '..', '..', 'team-sync', 'README.md'), 'utf8');
    const ids = [...md.matchAll(/^#+ (.+)$/gm)].map((m) => m[1].toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/ /g, '-'));
    expect(ids).toContain(decodeURIComponent(EXP_GUIDE.split('#')[1]));
  });
});

/**
 * ผู้ดูแลรอง (owner, 29 Dec 2569): the script gives them their rights and their e-mails, so one from before them is told to its
 * admin on the same card, once a job has any.
 */
describe('the team card: a script from before ผู้ดูแลรอง', () => {
  const HEAD = 'ผู้ดูแลรองจึงยังไม่ได้อีเมลสรุปของงาน และบัญชีที่แก้ได้เฉพาะงานของตัวเองยังแก้งานที่เป็นผู้ดูแลรองไม่ได้';
  it('an admin reads what is missing, the steps and the guide; the card opens', () => {
    const html = card('admin', all(CAP_IDS), true, false), t = text(html);
    expect(t).toContain('สคริปต์ของชีตนี้ยังเป็นรุ่นเก่า ' + HEAD);
    expect(html).toContain(`href="${CO_GUIDE}"`);
    expect(html).toMatch(/<details id="team-sync"[^>]* open=""/);
    expect(t).not.toContain('รู้จักทุกระบบแล้ว');
  });
  it('with the expenses of a script older still: both once, over one set of steps', () => {
    const t = text(card('admin', all(CAP_IDS), false, false));
    expect(t).toContain('ส่งค่าใช้จ่ายของงานไปที่เครื่องของคนที่ไม่มีสิทธิ์');
    expect(t).toContain(HEAD);
    expect(t.split('สคริปต์ของชีตนี้ยังเป็นรุ่นเก่า').length - 1).toBe(1);
    expect(t.split('Manage deployments').length - 1).toBe(1);
  });
  it('the script knows them, no job has any, or another account: nothing about it', () => {
    expect(card('admin', all(CAP_IDS), true, true)).not.toContain('sc-lack');
    expect(card('admin', all(CAP_IDS), true)).not.toContain('sc-lack');
    expect(text(card('sales', all(CAP_IDS.filter((k) => k !== 'set.users')), true, false))).not.toContain('ผู้ดูแลรอง');
  });
  it('the guide has the section the link goes to', () => {
    const md = readFileSync(join(__dirname, '..', '..', '..', 'team-sync', 'README.md'), 'utf8');
    const ids = [...md.matchAll(/^#+ (.+)$/gm)].map((m) => m[1].toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/ /g, '-'));
    expect(ids).toContain(decodeURIComponent(CO_GUIDE.split('#')[1]));
  });
});
