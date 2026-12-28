/** What counts here of a pointer event. */
export type Ptr = Pick<PointerEvent, 'pointerId' | 'isPrimary' | 'button' | 'buttons' | 'clientX' | 'clientY'>;

/** A press that moves no further than this, in pixels, is a click. */
const SHAKE = 4;

/**
 * One finger, or the mouse, pulling something (the picture being chosen, components/PhotoDialog.tsx): what its events say.
 * A second finger is not heard, and a button let go where nobody heard it ends the pull at the next move.
 */
export function puller() {
  let at: { id: number; x: number; y: number; far: number } | null = null;
  return {
    /** it went further than a click does: stays so until the next press, for the click that follows it */
    pulled: false,
    down(ev: Ptr, any = true) {
      if (!ev.isPrimary) return;
      this.pulled = false;
      at = any && ev.button === 0 ? { id: ev.pointerId, x: ev.clientX, y: ev.clientY, far: 0 } : null;
    },
    /** how far it went since the last time; null: this is not a pull */
    move(ev: Ptr) {
      if (ev.pointerId !== at?.id) return null;
      if (!ev.buttons) return (at = null);
      const dx = ev.clientX - at.x, dy = ev.clientY - at.y;
      at = { ...at, x: ev.clientX, y: ev.clientY, far: at.far + Math.abs(dx) + Math.abs(dy) };
      if (at.far > SHAKE) this.pulled = true;
      return { dx, dy };
    },
    up(ev: Ptr) {
      if (ev.pointerId === at?.id) at = null;
    },
  };
}
