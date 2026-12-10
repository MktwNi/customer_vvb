import { describe, expect, it } from 'vitest';
import { WHATS_NEW, latestNews, newsFor, recentNews, wnTitle } from './whatsNew';
import { NAV } from '../components/Sidebar';

const pages = new Set(NAV.flatMap((g) => g.items.map((i) => i.key)));

describe('มีอะไรใหม่', () => {
  it('rounds run newest first, each with its own id and at least one line', () => {
    const ids = WHATS_NEW.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort().reverse()).toEqual(ids);
    expect(WHATS_NEW.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.items.length > 0)).toBe(true);
  });
  it('every line says where and what, and its ไปดู opens a page of the menu', () => {
    for (const r of WHATS_NEW)
      for (const x of r.items) {
        expect(x.area.trim()).not.toBe('');
        expect(x.text.trim()).not.toBe('');
        if (x.to) expect(pages.has(x.to) || ['home', 'consult', 'event', 'mp', 'money'].includes(x.to)).toBe(true); // the UAT copy's own pages
      }
  });
  it('the real site leaves out what is on UAT only, and a round left with nothing', () => {
    const live = newsFor(false);
    expect(live.flatMap((r) => r.items).some((x) => x.uat)).toBe(false);
    expect(live.some((r) => r.id === '2026-11-21')).toBe(false); // that round was the UAT site and หน้าแรก only
    expect(live.find((r) => r.id === '2026-12-02')?.items.map((x) => x.area)).toEqual(['ติดตาม', 'บันทึกการติดต่อ']);
    expect(newsFor(true)).toEqual(WHATS_NEW);
  });
  it('the menu says ใหม่ for the newest round of the copy it is on', () => {
    expect(latestNews(newsFor(true))).toBe(WHATS_NEW[0].id);
    expect(latestNews([])).toBe('');
  });
  it("หน้าแรก's short list: the newest lines across rounds, each a few words on one line", () => {
    const r = recentNews(newsFor(true), 4);
    expect(r).toHaveLength(4);
    expect(r[0].latest).toBe(true);
    expect(r[0].date).toBe(WHATS_NEW[0].date);
    // its own title, else the words before ":", else the line
    expect(wnTitle({ area: 'a', text: 'แก้ไขโครงการ: ในหน้าโครงการ', title: 'สั้น' })).toBe('สั้น');
    expect(wnTitle({ area: 'a', text: 'วิดีโอสอน: เปิดคู่มือ' })).toBe('วิดีโอสอน');
    expect(wnTitle({ area: 'a', text: 'ไม่มีโคลอน' })).toBe('ไม่มีโคลอน');
    // the newest rounds name each line in a few words (owner: headings, not sentences)
    for (const x of WHATS_NEW.slice(0, 3).flatMap((w) => w.items)) expect(x.title && x.title.length <= 28).toBe(true);
  });
});
