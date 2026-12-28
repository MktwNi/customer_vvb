/**
 * วิดีโอสอน in คู่มือการใช้งาน (owner, Dec 2569: "เอาไปไว้ในระบบเลย เพื่อใช้ในการเรียนรู้"): one player and the clips by
 * system; nothing loads until a clip is played; a person sees the clips of the systems they can open.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HelpVideos } from './HelpVideos';
import { Help } from './Help';
import { clipOk } from '../tabs/Help';
import { TUTORIALS } from '../lib/tutorials';

const count = (html: string, s: string) => html.split(s).length - 1;

describe('วิดีโอสอน', () => {
  it('one player that loads nothing until played, on the first clip, with its title and the next one', () => {
    // (the test build is the real site's, which has the systems too: lib/uat.ts SYSTEMS_ON, so every clip)
    const html = renderToStaticMarkup(<HelpVideos />);
    expect(count(html, '<video')).toBe(1);
    expect(html).toContain('preload="metadata"');
    expect(html).toMatch(/src="[^"]*tutorials\/01\.mp4"/);
    expect(html).toMatch(/poster="[^"]*tutorials\/01\.jpg"/);
    expect(html).toContain('aria-label="บทที่ 1 เริ่มต้นใช้งาน"');
    expect(html).toContain('title="บทที่ 2 เข้าสู่ระบบและบัญชีของฉัน">บทถัดไป</button>');
    expect(html).not.toContain('บทก่อนหน้า');
    expect(html).toContain('16 บท · ราว 24 นาที');
    expect(html).toContain('ดูแล้ว 0/16');
  });

  it('lists the clips by system, the one playing marked', () => {
    const html = renderToStaticMarkup(<HelpVideos />);
    expect(count(html, 'class="hpv-row hv')).toBe(16);
    expect(count(html, 'aria-current="true"')).toBe(1);
    expect(count(html, '<h3 class="hpv-gh">')).toBe(7);
    expect(html).toContain('<h3 class="hpv-gh">เริ่มต้น</h3>');
    expect(html).toContain('<h3 class="hpv-gh">ฐานลูกค้าและงานขาย</h3>');
    expect(html).toContain('<h3 class="hpv-gh">งานที่ปรึกษา</h3>');
    expect(html).toContain('<h3 class="hpv-gh">คอร์สอบรม &amp; Event</h3>');
    expect(html).toContain('<h3 class="hpv-gh">สำหรับผู้ดูแลระบบ</h3>');
  });

  it('only the clips this person may see', () => {
    const html = renderToStaticMarkup(<HelpVideos ok={(t) => t.sys !== 'admin'} />);
    expect(count(html, 'class="hpv-row hv')).toBe(15);
    expect(html).not.toContain('สำหรับผู้ดูแลระบบ');
    expect(renderToStaticMarkup(<HelpVideos ok={() => false} />)).toBe('');
  });

  it('คู่มือ opens on the text, with วิดีโอสอน and its count beside อ่านวิธีทำ', () => {
    const html = renderToStaticMarkup(<Help />);
    expect(html).toContain('aria-label="รูปแบบคู่มือ"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>อ่านวิธีทำ/);
    expect(html).toMatch(/วิดีโอสอน<span class="n">16<\/span>/);
    expect(html).toContain('สารบัญ');
    expect(html).not.toContain('<video');
    expect(renderToStaticMarkup(<Help videoOk={() => false} />)).not.toContain('รูปแบบคู่มือ');
  });
});

describe('the clips of an account', () => {
  const as = (caps: string[]) => ({ can: (c: string) => caps.includes(c) });
  const of = (caps: string[]) => TUTORIALS.filter((t) => clipOk(as(caps) as never, t)).map((t) => t.n);
  it('เริ่มต้น and the Sales Tracker for everyone; a system\'s clips with the system; the admin\'s to who manages the team', () => {
    expect(of([])).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(of(['cs.view'])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(of(['ev.view', 'mp.view'])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 12, 13, 14, 15]);
    expect(of(['view.money', 'set.users'])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 11, 16]);
  });
});
