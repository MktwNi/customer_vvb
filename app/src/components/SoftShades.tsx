import type { SoftLine } from '../lib/softLine';

/**
 * The shades of the soft line of the contacts' chart (Rhythm.tsx, lib/softLine.ts), for the <defs> of its drawing. They are
 * measured on the drawing: a level line has no height of its own, and a shade measured on it is not painted.
 */
const along = (s: SoftLine, to: number) => ({ gradientUnits: 'userSpaceOnUse', x1: s.points[0].x, y1: 0, x2: s.points[to].x, y2: 0 });

/** `{id}l`, for the line: light to deep, from its first point to the point `to`. */
export function LineShade({ id, s, to }: { id: string; s: SoftLine; to: number }) {
  return (
    <linearGradient id={`${id}l`} {...along(s, to)}>
      <stop offset="0" stopColor="#A9C0F3" /><stop offset=".5" stopColor="#6E93E8" /><stop offset="1" stopColor="#1F5BD8" />
    </linearGradient>
  );
}

/** For what lies under the line: `{id}d`, which fades to the floor, and the mask `{id}m`, which fades it at both ends. */
export function VeilShade({ id, s }: { id: string; s: SoftLine }) {
  const last = s.points.length - 1, box = { width: s.width, height: 100 };
  return (
    <>
      <linearGradient id={`${id}d`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
        <stop offset="0" stopColor="#6E93E8" stopOpacity=".24" /><stop offset=".95" stopColor="#6E93E8" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${id}s`} {...along(s, last)}>
        <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset={0.5 / last} stopColor="#fff" /><stop offset={1 - 0.8 / last} stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
      <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" {...box}><rect {...box} fill={`url(#${id}s)`} /></mask>
    </>
  );
}
