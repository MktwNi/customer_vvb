import type { SoftLine } from '../lib/softLine';

/**
 * The shades of a soft line (lib/softLine.ts), for the <defs> of its drawing: the contacts' chart of สรุปผู้บริหาร and Cashflow's.
 * They are measured on the drawing: a level line has no height of its own, and a shade measured on it is not painted.
 * `rows`: the drawing is turned, its columns run down a phone.
 */
const along = (s: SoftLine, to: number, rows?: boolean) => {
  const a = s.points[0], b = s.points[to];
  return { gradientUnits: 'userSpaceOnUse', ...(rows ? { x1: 0, y1: a.y, x2: 0, y2: b.y } : { x1: a.x, y1: 0, x2: b.x, y2: 0 }) };
};

/** `{id}l`, for the line: light to deep, from its first point to the point `to`. */
export function LineShade({ id, s, to, rows }: { id: string; s: SoftLine; to: number; rows?: boolean }) {
  return (
    <linearGradient id={`${id}l`} {...along(s, to, rows)}>
      <stop offset="0" stopColor="#A9C0F3" /><stop offset=".5" stopColor="#6E93E8" /><stop offset="1" stopColor="#1F5BD8" />
    </linearGradient>
  );
}

/** For what lies under the line: `{id}d`, which fades to the floor, and the mask `{id}m`, which fades it at both ends. */
export function VeilShade({ id, s, rows }: { id: string; s: SoftLine; rows?: boolean }) {
  const last = s.points.length - 1;
  const box = rows ? { width: 100, height: s.width } : { width: s.width, height: 100 };
  return (
    <>
      <linearGradient id={`${id}d`} gradientUnits="userSpaceOnUse" x1={rows ? 100 : 0} y1="0" x2="0" y2={rows ? 0 : 100}>
        <stop offset="0" stopColor="#6E93E8" stopOpacity=".24" /><stop offset=".95" stopColor="#6E93E8" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${id}s`} {...along(s, last, rows)}>
        <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset={0.5 / last} stopColor="#fff" /><stop offset={1 - 0.8 / last} stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
      <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" {...box}><rect {...box} fill={`url(#${id}s)`} /></mask>
    </>
  );
}
