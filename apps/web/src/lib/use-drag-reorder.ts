import {
  useEffect,
  useEffectEvent,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

/** The attributes an item of a reorderable group carries, so a drag can find its siblings. */
export const REORDER_GROUP_ATTR = 'data-reorder-group';
export const REORDER_ID_ATTR = 'data-reorder-id';

/** Near the top or bottom of the window a drag scrolls the page by this much per move. */
const EDGE = 72;
const STEP = 12;

interface Drag {
  id: string;
  group: string;
  pointerId: number;
}

/**
 * Drag to reorder by a handle (UX_PLAN U15, SPEC §6.2): pointer events (touch, pen and mouse).
 * While the pointer moves, the item takes the place among its siblings (the elements under
 * `container` with the same `data-reorder-group`) given by how many of their midpoints lie above
 * it; `onMove(id, index)` applies it at once, so the list reorders under the finger. The moves
 * are followed on the window, not by capturing the pointer on the handle: React may move the
 * dragged row's element, which would drop a capture. No animation, so nothing to reduce.
 * ↑ and ↓ do the same by keyboard.
 */
export function useDragReorder({
  container,
  onMove,
  onEnd,
}: {
  container: RefObject<HTMLElement | null>;
  onMove: (id: string, index: number) => void;
  onEnd?: (id: string) => void;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);

  const move = useEffectEvent((e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    if (e.clientY < EDGE) window.scrollBy(0, -STEP);
    else if (e.clientY > window.innerHeight - EDGE) window.scrollBy(0, STEP);
    const root = container.current;
    if (!root) return;
    const items = Array.from(
      root.querySelectorAll<HTMLElement>(`[${REORDER_GROUP_ATTR}="${CSS.escape(drag.group)}"]`),
    );
    const from = items.findIndex((el) => el.getAttribute(REORDER_ID_ATTR) === drag.id);
    if (from === -1) return;
    const to = items.filter((el, i) => {
      if (i === from) return false;
      const box = el.getBoundingClientRect();
      return box.top + box.height / 2 < e.clientY;
    }).length;
    if (to !== from) onMove(drag.id, to);
  });

  const stop = useEffectEvent((e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    setDrag(null);
    onEnd?.(drag.id);
  });

  const active = drag !== null;
  useEffect(() => {
    if (!active) return;
    const onMovePointer = (e: PointerEvent) => move(e);
    const onStop = (e: PointerEvent) => stop(e);
    window.addEventListener('pointermove', onMovePointer, { passive: false });
    window.addEventListener('pointerup', onStop);
    window.addEventListener('pointercancel', onStop);
    return () => {
      window.removeEventListener('pointermove', onMovePointer);
      window.removeEventListener('pointerup', onStop);
      window.removeEventListener('pointercancel', onStop);
    };
  }, [active]);

  function handleProps(id: string, group: string) {
    return {
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        setDrag({ id, group, pointerId: e.pointerId });
      },
    };
  }

  return { dragging: drag?.id ?? null, handleProps };
}
