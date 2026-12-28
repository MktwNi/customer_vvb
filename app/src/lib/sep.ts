/**
 * What parts the items of a line is a bar, " | ", everywhere people read it: on the screen, in the exports, in the
 * mails (owner, 28 Dec 2569: "ไม่เอาเป็น . แบบนี้ใช้ | แบบนี้ในการกั้น … ขอแบบนี้ทั้งเวปเลย"). It is written as it is in the
 * words; design.guard.test.ts refuses a middle dot in the source.
 *
 * The texts the app SAVES keep the middle dot they were always written with: a deal's history, the note a document
 * fills in at its step, a person's log, the mark an import leaves. The team's script finds the amounts to hide by it
 * (Code.gs unmoneyLog_), and the app knows a note of its own from a typed one by comparing the two. The screen shows
 * them through shown(), old and new alike.
 */
export const SAVED_SEP = ' \u00b7 ';

/** A saved text as people read it. */
export const shown = (s: string) => s.split(SAVED_SEP).join(' | ');

/** What an editor saves: the text it showed and nobody changed is the saved one again, not the shown one. */
export const savedOf = (typed: string, was: string) => (typed === shown(was) ? was : typed);
