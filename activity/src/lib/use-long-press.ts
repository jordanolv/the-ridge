import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

const MOVE_TOLERANCE = 10;

export function useLongPress(onLongPress: () => void, delay = 450) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const origin = useRef<{ x: number; y: number } | null>(null);

  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  useEffect(() => clear, []);

  return {
    consumeLongPress: () => {
      const wasLong = fired.current;
      fired.current = false;
      return wasLong;
    },
    handlers: {
      onPointerDown: (event: PointerEvent) => {
        if (event.button !== 0) return;
        fired.current = false;
        origin.current = { x: event.clientX, y: event.clientY };
        clear();
        timer.current = window.setTimeout(() => {
          fired.current = true;
          onLongPress();
        }, delay);
      },
      onPointerMove: (event: PointerEvent) => {
        if (origin.current && Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > MOVE_TOLERANCE) clear();
      },
      onPointerUp: clear,
      onPointerLeave: clear,
      onPointerCancel: clear,
      onContextMenu: (event: MouseEvent) => event.preventDefault(),
    },
  };
}
