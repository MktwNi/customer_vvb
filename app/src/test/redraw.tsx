import { isValidElement, useState, type ReactElement, type ReactNode } from 'react';

/**
 * A component as it lives on in the page, for tests without a DOM (react-dom/server draws a component once). `C` runs as a part
 * of this one, so what it keeps in its state is kept from one drawing to the next, as it is in the app; between two drawings
 * one of `steps` happens: something is pressed in what was drawn (`find`), or the team's data changes.
 */
export function Redraw<P>({ C, p, steps }: { C: (p: P) => ReactNode; p: P; steps: readonly ((drawn: ReactNode) => void)[] }) {
  // (drawn once more before each step: what a component changes of its own state while it is drawn is in place then)
  const [i, next] = useState(0), drawn = C(p);
  if (i < steps.length * 2) {
    if (i % 2) steps[(i - 1) / 2](drawn);
    next(i + 1);
  }
  return drawn;
}

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- the props of whatever element is asked for */
type El = ReactElement<any>;
/** The first element of what was drawn that is `like` the one asked for: its props hold what pressing it does. (What a component
 *  inside it draws is not seen: it has not run yet.) */
export function find(drawn: ReactNode, like: (x: El) => boolean): El {
  const look = (n: ReactNode): El | undefined => {
    if (Array.isArray(n)) {
      for (const x of n) {
        const hit = look(x);
        if (hit) return hit;
      }
    } else if (isValidElement(n)) return like(n as El) ? (n as El) : look((n as El).props.children);
  };
  const hit = look(drawn);
  if (!hit) throw new Error('nothing like that was drawn');
  return hit;
}
/** Sends the form of what was drawn, as Enter in it or its last button does. */
export const send = (drawn: ReactNode) => void find(drawn, (x) => x.type === 'form').props.onSubmit({ preventDefault() {} });
