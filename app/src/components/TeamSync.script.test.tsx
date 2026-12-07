/**
 * The team card on หน้าอัปเดตข้อมูล says when the team script is too old for a system (owner, Dec 2569: "ทำแล้วไม่หาย"
 * after updating the script, the tiles stayed locked): which systems, and the sheet's code that Apps Script's
 * Manage deployments must end with, so the update is checked against the link this site calls. UAT only, where
 * the systems are; for an admin only, as the systems grid's own rule (Systems.tsx OLD_SCRIPT).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/uat', async (orig) => ({ ...(await orig<typeof import('../lib/uat')>()), UAT: true }));

import { AppProvider } from '../state';
import { GccEngine } from '../lib/engine';
import { memoryStore } from '../lib/storage';
import { CAP_IDS, type CapSet } from '../lib/caps';
import type { Session } from '../lib/teamSync';
import { TeamSyncCard } from './TeamSync';
import { scriptGuide } from './Systems';

const URL = 'https://script.google.com/macros/s/AKfycbwIS4lg5romIZU58D1fQMhvrhOJxUAaurY20fWiSt1cFwTc4d9leHyuviAO7ciF2xC6pg/exec';
const all = (ids: string[]) => Object.fromEntries(ids.map((k) => [k, 'all'])) as CapSet;
// a script from after Master Plan but before งานที่ปรึกษา and คอร์สอบรม (the owner's UAT script, Dec 2569)
const old = all(CAP_IDS.filter((k) => !['cs.view', 'cs.edit', 'ev.view', 'ev.edit'].includes(k)));

function card(role: 'admin' | 'sales', caps: CapSet) {
  const e = new GccEngine();
  e.store = memoryStore();
  e.loading = false;
  e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'u1' };
  e.session = { url: URL, u: 'u1', name: 'ทดสอบ', role, tok: 't', exp: Date.now() + 3600e3, rm: false, rid: role, caps } as Session;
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
    const html = card('admin', all(CAP_IDS));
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
