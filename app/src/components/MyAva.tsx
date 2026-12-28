import { useApp, useEngineVersion } from '../state';
import { nameLetter } from './Login';

/** The round badge of whoever is signed in: the picture they chose (components/PhotoDialog.tsx), or the letter of their
 *  name. `className` is the badge's own (the top bar's, the account menu's). */
export function MyAva({ className }: { className: string }) {
  const { engine: e } = useApp();
  useEngineVersion();
  const p = e.photo;
  if (!p) return <span className={className} aria-hidden="true">{nameLetter(e.session?.name || '')}</span>;
  return <span className={`${className} ava-pic`} aria-hidden="true"><img src={p.d} alt="" draggable={false} /></span>;
}
