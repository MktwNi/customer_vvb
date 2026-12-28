import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StopLegend, StopMark, type StopLook } from './StopMark';

/** What each kind of mark is drawn like, so that two of them never look the same. */
const drawn = (look: StopLook) => renderToStaticMarkup(<StopMark look={look} size={16} />);

describe('the marks of an opened job', () => {
  it('each kind of stop has a drawing of its own', () => {
    const looks: StopLook[] = ['done', 'yes', 'no', 'now', 'late', 'book', 'todo'];
    expect(new Set(looks.map(drawn)).size).toBe(looks.length);
  });
  it('the legend under the table explains every one of them, with the very marks the line has', () => {
    const html = renderToStaticMarkup(<StopLegend />);
    const said: [StopLook, string][] = [['done', 'ทำแล้ว'], ['now', 'ขั้นถัดไป'], ['late', 'ขั้นถัดไปที่ช้าแล้ว'], ['book', 'นัดไว้'], ['yes', 'ได้งาน'], ['no', 'ไม่ได้งาน'], ['todo', 'ยังไม่ถึง']];
    for (const [look, words] of said) expect(html).toContain(`<span>${drawn(look)}${words}</span>`);
  });
});
