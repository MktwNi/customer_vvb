import { fmtN } from './format';

/**
 * The review queue's page (tabs/Update.tsx TgoQueue), the parts that need no screen: the certificate the keyboard goes to after a
 * decision, and the line that says what the decision did.
 */

/** The next certificate down the list that is there now, else the one before; null with none left. `before`: the page's list as it
 *  was, `gone`: what was decided, `after`: the page's list now (what comes up from the next page, or came in meanwhile, is in it). */
export function nextInQueue(before: string[], gone: string[], after: string[]): string | null {
  const from = before.findIndex((id) => gone.includes(id));
  for (let i = from - 1; i >= 0; i--) {
    const at = after.indexOf(before[i]);
    if (at >= 0) return after[at + 1] ?? after[at];
  }
  // none above it: the first; a page left empty shows the page before it, so its last
  return (before.some((id) => after.includes(id)) ? after[0] : after[after.length - 1]) ?? null;
}

/** What a decision did: the certificate named (or its company, for several at once) and what is left, so two in a row never read
 *  the same. `n` of the `of` asked for were decided; `stuck` still wait, as no company of the registry was found for them. */
export function decidedText(d: { kind: 'a' | 'r'; n: number; of: number; stuck: number; name: string; left: number }): string {
  const what = (n: number) => (d.of > 1 ? `${fmtN(n)} ใบของ ${d.name}` : d.name);
  const why = 'เพราะไม่พบบริษัทของใบในทะเบียน';
  const did = !d.n
    ? d.stuck ? [`รับ ${what(d.stuck)} ไม่ได้ ${why}`] : [`${what(d.of)} มีคนตัดสินไปแล้ว`]
    : [`${d.kind === 'a' ? 'รับแล้ว' : 'ไม่รับแล้ว'} ${what(d.n)}`, ...(d.stuck ? [`อีก ${fmtN(d.stuck)} ใบรับไม่ได้ ${why}`] : [])];
  return [...did, d.left ? `เหลือรอตรวจ ${fmtN(d.left)} ใบ` : 'ไม่มีใบที่รอตรวจแล้ว'].join(' · ');
}
