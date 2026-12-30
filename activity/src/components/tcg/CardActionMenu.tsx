import { ArrowLeftRight, CheckSquare, Maximize2, Recycle } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { plural } from '../../lib/format';
import { isOutside, placeBeside, type Box, type MenuPlacement } from '../../lib/menu-placement';
import { visibleArea } from '../../lib/visible-area';

export interface CardActions {
  onInspect: () => void;
  onSelect: () => void;
  onRecycle?: () => void;
  onTrade?: () => void;
}

const ITEM = 'flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition enabled:hover:bg-white/10 disabled:opacity-35';

export function CardActionMenu({
  title,
  spare,
  tradeable,
  tradeLabel,
  selected,
  actions,
  trigger,
  onClose,
}: {
  title: string;
  spare: number | null;
  tradeable: number;
  tradeLabel: string;
  selected: boolean;
  actions: CardActions;
  trigger: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  const area = useRef<Box | null>(null);
  const items = () => [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [])];
  const closeToTrigger = () => {
    onClose();
    trigger.current?.focus();
  };

  const place = useCallback(() => {
    const anchor = trigger.current?.getBoundingClientRect();
    const menu = root.current?.getBoundingClientRect();
    if (!anchor || !menu) return;
    area.current ??= visibleArea();
    if (isOutside(anchor, area.current)) {
      onClose();
      return;
    }
    setPlacement(placeBeside(anchor, menu, area.current));
  }, [trigger, onClose]);

  useLayoutEffect(place, [place]);

  const placed = placement !== null;
  useEffect(() => {
    if (placed) items()[0]?.focus({ preventScroll: true });
  }, [placed]);

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) onClose();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      onClose();
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    const resized = () => {
      area.current = null;
      place();
    };
    window.addEventListener('scroll', place, { capture: true, passive: true });
    window.addEventListener('resize', resized);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', place, { capture: true });
      window.removeEventListener('resize', resized);
    };
  }, [onClose, trigger, place]);

  const navigate = (event: ReactKeyboardEvent) => {
    const list = items();
    const current = list.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'ArrowDown' ? (current + 1) % list.length
      : event.key === 'ArrowUp' ? (current - 1 + list.length) % list.length
      : event.key === 'Home' ? 0
      : event.key === 'End' ? list.length - 1
      : null;
    if (next === null) {
      if (event.key === 'Tab') closeToTrigger();
      return;
    }
    event.preventDefault();
    list[next]?.focus();
  };

  const run = (action: () => void) => () => {
    closeToTrigger();
    action();
  };

  return createPortal(
    <div
      ref={root}
      role="menu"
      onKeyDown={navigate}
      onContextMenu={event => event.preventDefault()}
      aria-label={`Actions pour ${title}`}
      data-side={placement?.side}
      style={placement ? { left: placement.left, top: placement.top } : { left: 0, top: 0, visibility: 'hidden' }}
      className="fixed z-40 flex w-48 flex-col gap-0.5 rounded-2xl border border-white/15 bg-night-900/95 p-1.5 shadow-[0_16px_48px_rgba(0,0,0,0.6)] backdrop-blur-xl"
    >
      <button type="button" role="menuitem" onClick={run(actions.onInspect)} className={ITEM}>
        <Maximize2 size={15} /> Inspecter
      </button>
      {spare !== null && actions.onRecycle && (
        <button type="button" role="menuitem" disabled={spare === 0} onClick={run(actions.onRecycle)} className={ITEM}>
          <Recycle size={15} />
          <span className="min-w-0 flex-1">Recycler</span>
          <span className="text-xs font-normal text-white/50">{spare > 0 ? plural(spare, 'double') : 'aucun double'}</span>
        </button>
      )}
      {actions.onTrade && (
        <button type="button" role="menuitem" disabled={tradeable === 0} onClick={run(actions.onTrade)} className={ITEM}>
          <ArrowLeftRight size={15} /> {tradeLabel}
        </button>
      )}
      <button type="button" role="menuitem" onClick={run(actions.onSelect)} className={ITEM}>
        <CheckSquare size={15} /> {selected ? 'Retirer de la sélection' : 'Sélectionner'}
      </button>
    </div>,
    document.body,
  );
}
