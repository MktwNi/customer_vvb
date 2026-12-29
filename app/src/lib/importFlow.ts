/**
 * The steps of the window "นำเข้างานจากไฟล์" (components/ImportJobs.tsx): pick a file, see what it brings, what came in,
 * what was taken back. Pure, so that what goes wrong is tested as well as what goes right: a file that cannot be read never
 * leaves another one ready to be imported, one thing runs at a time, and nothing it was given changes meanwhile.
 */
import type { ImportResult, ImportUndone } from './engine';
import { fmtN } from './format';
import type { ImportView } from './importJobs';
import type { TrackerFile, Undated } from './trackerFile';

export interface ImpFlow {
  step: { at: 'pick' } | { at: 'see'; file: TrackerFile } | { at: 'done'; r: ImportResult; look: ImportView['look'] } | { at: 'undone'; r: ImportUndone };
  /** the year the window was opened on */
  own: string;
  /** what the person decides before importing: the year of a file that names none, what money without a day is
   *  (undefined: as the file has it), and whether jobs that are here get its installments */
  year: string; undated: Undated | undefined; fill: boolean;
  /** what it is doing, in words; '' nothing */
  busy: string;
  /** what went wrong last, in words; '' nothing */
  err: string;
}
export type ImpAct =
  | { do: 'busy'; say: string }
  | { do: 'opened'; file: TrackerFile }
  /** a file that could not be read */
  | { do: 'unread'; name: string; err: string }
  /** anything else that did not work: the step stays */
  | { do: 'failed'; err: string }
  | ({ do: 'set' } & Partial<Pick<ImpFlow, 'year' | 'undated' | 'fill'>>)
  | { do: 'did'; r: ImportResult; look: ImportView['look'] }
  | { do: 'undid'; r: ImportUndone }
  /** done, with nothing to show for it (a download) */
  | { do: 'over' };

export const start = (year: string): ImpFlow => ({ step: { at: 'pick' }, own: year, year, undated: undefined, fill: true, busy: '', err: '' });

export function flow(s: ImpFlow, a: ImpAct): ImpFlow {
  switch (a.do) {
    case 'busy': return { ...s, busy: a.say, err: '' };
    case 'opened': return { ...start(s.own), year: a.file.yearHint || s.own, step: { at: 'see', file: a.file } };
    // (whatever was there goes: the file before it is not to be taken for this one, nor an undo's result for its answer)
    case 'unread': return { ...start(s.own), err: `${a.name} | ${a.err}` };
    case 'failed': return { ...s, busy: '', err: a.err };
    case 'set': {
      const { do: _, ...x } = a;
      return s.busy ? s : { ...s, ...x };
    }
    case 'did': return { ...s, busy: '', step: { at: 'done', r: a.r, look: a.look } };
    case 'undid': return { ...s, busy: '', step: { at: 'undone', r: a.r } };
    case 'over': return { ...s, busy: '' };
  }
}

/** Runs one job at a time (`say`: what it is doing); another asked for meanwhile is not started. A failure the app has
 *  words for is said in them, any other as `other`. */
export function runner(act: (a: ImpAct) => void) {
  let on = false;
  return async (say: string, job: () => ImpAct | Promise<ImpAct>, wrong: (err: string) => ImpAct, other = 'ทำไม่สำเร็จ ลองอีกครั้ง') => {
    if (on) return;
    on = true;
    act({ do: 'busy', say });
    try {
      act(await job());
    } catch (x) {
      const err = x instanceof Error ? x.message : '';
      act(wrong(/[ก-๙]/.test(err) ? err : other));
    } finally {
      on = false;
    }
  };
}

/** What an import brought, in words; '' nothing. */
export const didWords = (r: ImportResult) =>
  [r.deals && `เพิ่ม ${fmtN(r.deals)} งาน`, r.plans && `ตั้งแผนชำระ ${fmtN(r.plans)} งาน`, r.filled && `เติมงวดให้งานเดิม ${fmtN(r.filled)} งาน`].filter(Boolean).join(' | ');

/** What an undo took back, in words; `ok`: all of it. */
export function undoneWords(r: ImportUndone): { ok: boolean; text: string } {
  const did = [r.deals && `ลบ ${fmtN(r.deals)} งาน`, r.filled && `เอางวดที่เติมออก ${fmtN(r.filled)} งาน`].filter(Boolean);
  if (!did.length && !r.kept) return { ok: true, text: 'ไม่มีอะไรให้ยกเลิก งานจากการนำเข้านี้ถูกลบไปก่อนแล้ว' };
  const kept = r.kept ? [`${did.length ? 'อีก ' : ''}${fmtN(r.kept)} งานยังมีงวดที่เติมไว้ เพราะมีการเปลี่ยนแปลงหลังนำเข้า`] : [];
  return { ok: !r.kept, text: [did.length ? 'ยกเลิกการนำเข้าแล้ว' : 'ไม่ได้เอางวดออก', ...did, ...kept].join(' | ') };
}
