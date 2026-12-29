/**
 * The marks of the six customer statuses (StIcon.tsx): small flat ones, told apart at a glance. react-dom/server, no DOM.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StIcon, StWord } from './StIcon';
import { CUST_STS, type CustSt } from '../lib/custStatus';

const mark = (st: CustSt) => renderToStaticMarkup(<StIcon st={st} />);
/** What is drawn, whichever the status is. */
const drawn = (st: CustSt) => mark(st).replace(/^<svg[^>]*>/, '');

describe('the marks of the statuses', () => {
  it('are six, no two alike', () => {
    expect(new Set(CUST_STS.map(drawn)).size).toBe(6);
  });
  it('tell a quotation sent from who is talked to by its form ("ไม่ให้คล้ายๆ กัน"): a page, no ring filled a little more', () => {
    for (const st of ['new', 'talk', 'wait'] as const) expect(drawn(st)).toMatch(/<circle[^>]*stroke="currentColor"/);
    expect(drawn('quoted')).not.toContain('<circle');
  });
  it('are flat, of one colour: no gradient, and each takes its colour from its status (status.css)', () => {
    for (const st of CUST_STS) {
      expect(mark(st)).not.toMatch(/gradient|url\(/i);
      expect([...drawn(st).matchAll(/(?:fill|stroke)="([^"]*)"/g)].map((m) => m[1]).every((c) => ['none', 'currentColor', '#fff'].includes(c))).toBe(true);
      expect(mark(st)).toContain(`class="st-i ${st}"`);
    }
  });
  it('are for the eye: whoever listens is told the word', () => {
    expect(mark('won')).toContain('aria-hidden="true"');
    expect(renderToStaticMarkup(<StWord st="won">ได้งาน</StWord>)).toMatch(/^<span class="st-w"><svg[\s\S]*<\/svg><span>ได้งาน<\/span><\/span>$/);
    // (a job closed without a result has none of the six)
    expect(renderToStaticMarkup(<StWord>ปิดงาน</StWord>)).toBe('<span class="st-w"><span>ปิดงาน</span></span>');
  });
  it('keep the size they are given', () => {
    expect(renderToStaticMarkup(<StIcon st="new" size={24} />)).toMatch(/width="24" height="24"/);
  });
});
