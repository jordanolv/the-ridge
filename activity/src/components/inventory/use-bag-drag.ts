import { useCallback, useEffect, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent } from 'react';
import type { DragSpot } from './bag-moves.ts';

const MOUSE_SLOP_PX = 5;
const TOUCH_SLOP_PX = 10;
const LONG_PRESS_MS = 320;

export interface BagDrag {
  source: DragSpot;
  over: DragSpot | null;
  x: number;
  y: number;
  width: number;
  height: number;
  grabX: number;
  grabY: number;
}

interface Press {
  source: DragSpot;
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  element: HTMLElement;
  timer: number | undefined;
}

export const spotAttribute = (spot: DragSpot) => (spot.zone === 'bag' ? `bag:${spot.index}` : 'equipped-theme');

function parseSpot(value: string | undefined): DragSpot | null {
  if (value === 'equipped-theme') return { zone: 'equipped-theme' };
  const index = value?.startsWith('bag:') ? Number(value.slice(4)) : NaN;
  return Number.isInteger(index) && index >= 0 ? { zone: 'bag', index } : null;
}

function spotAt(x: number, y: number): DragSpot | null {
  return parseSpot(document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-bag-spot]')?.dataset.bagSpot);
}

/**
 * Glisser-déposer aux événements pointeur : la souris démarre après quelques pixels, le doigt après un appui long
 * (un glissé immédiat reste un défilement de la page). Un clic sans déplacement ouvre toujours la fiche.
 */
export function useBagDrag({
  enabled,
  canDrag,
  onDrop,
}: {
  enabled: boolean;
  canDrag: (source: DragSpot) => boolean;
  onDrop: (source: DragSpot, target: DragSpot) => void;
}) {
  const [drag, setDrag] = useState<BagDrag | null>(null);
  const [tracking, setTracking] = useState(false);
  const press = useRef<Press | null>(null);
  const active = useRef<BagDrag | null>(null);
  const swallowClick = useRef(false);
  const handlers = useRef({ canDrag, onDrop });
  handlers.current = { canDrag, onDrop };

  const update = useCallback((next: BagDrag | null) => {
    active.current = next;
    setDrag(next);
  }, []);

  const stop = useCallback(() => {
    const current = press.current;
    if (current?.timer !== undefined) window.clearTimeout(current.timer);
    if (current?.element.hasPointerCapture(current.pointerId)) current.element.releasePointerCapture(current.pointerId);
    press.current = null;
    delete document.documentElement.dataset.bagDragging;
    update(null);
    setTracking(false);
  }, [update]);

  const begin = useCallback(
    (current: Press, x: number, y: number) => {
      const box = current.element.getBoundingClientRect();
      current.element.setPointerCapture?.(current.pointerId);
      document.documentElement.dataset.bagDragging = '';
      update({ source: current.source, over: spotAt(x, y), x, y, width: box.width, height: box.height, grabX: x - box.left, grabY: y - box.top });
    },
    [update],
  );

  useEffect(() => {
    if (!tracking) return;

    const onMove = (event: globalThis.PointerEvent) => {
      const current = press.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const moved = Math.hypot(event.clientX - current.startX, event.clientY - current.startY);
      if (!active.current) {
        if (current.touch && moved > TOUCH_SLOP_PX) stop();
        else if (!current.touch && moved > MOUSE_SLOP_PX) begin(current, event.clientX, event.clientY);
        return;
      }
      update({ ...active.current, x: event.clientX, y: event.clientY, over: spotAt(event.clientX, event.clientY) });
    };

    const onUp = (event: globalThis.PointerEvent) => {
      const current = press.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const dragged = active.current;
      stop();
      if (!dragged) return;
      swallowClick.current = true;
      const target = spotAt(event.clientX, event.clientY);
      if (target) handlers.current.onDrop(dragged.source, target);
    };

    const onCancel = (event: globalThis.PointerEvent) => {
      if (press.current && event.pointerId === press.current.pointerId) stop();
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !active.current) return;
      event.preventDefault();
      swallowClick.current = true;
      stop();
    };

    const holdPage = (event: TouchEvent) => {
      if (active.current && event.cancelable) event.preventDefault();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchmove', holdPage, { passive: false });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchmove', holdPage);
    };
  }, [tracking, begin, stop, update]);

  useEffect(() => stop, [stop]);

  useEffect(() => {
    const nextGesture = () => (swallowClick.current = false);
    const nextKey = (event: KeyboardEvent) => event.key !== 'Escape' && nextGesture();
    window.addEventListener('pointerdown', nextGesture, true);
    window.addEventListener('keydown', nextKey, true);
    return () => {
      window.removeEventListener('pointerdown', nextGesture, true);
      window.removeEventListener('keydown', nextKey, true);
    };
  }, []);

  const sourceProps = (source: DragSpot) => ({
    'data-bag-spot': spotAttribute(source),
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!enabled || event.button !== 0 || press.current || !handlers.current.canDrag(source)) return;
      const touch = event.pointerType !== 'mouse';
      const current: Press = {
        source,
        pointerId: event.pointerId,
        touch,
        startX: event.clientX,
        startY: event.clientY,
        element: event.currentTarget,
        timer: undefined,
      };
      if (touch) current.timer = window.setTimeout(() => press.current === current && begin(current, current.startX, current.startY), LONG_PRESS_MS);
      press.current = current;
      setTracking(true);
    },
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
    onContextMenu(event: MouseEvent<HTMLElement>) {
      if (press.current?.touch) event.preventDefault();
    },
    onDragStart(event: DragEvent<HTMLElement>) {
      event.preventDefault();
    },
  });

  const targetProps = (target: DragSpot) => ({ 'data-bag-spot': spotAttribute(target) });

  return { drag, sourceProps, targetProps };
}
