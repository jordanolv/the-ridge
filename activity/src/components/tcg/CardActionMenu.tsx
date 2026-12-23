import { ArrowLeftRight, Maximize2, Recycle } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { plural } from '../../lib/format';

export interface CardActions {
  onInspect: () => void;
  onRecycle?: () => void;
  onTrade?: () => void;
}

const ITEM = 'flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition enabled:hover:bg-white/10 disabled:opacity-35';

export function CardActionMenu({
  title,
  spare,
  tradeable,
  tradeLabel,
  actions,
  trigger,
  onClose,
}: {
  title: string;
  spare: number | null;
  tradeable: number;
  tradeLabel: string;
  actions: CardActions;
  trigger: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const items = () => [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [])];
  const closeToTrigger = () => {
    onClose();
    trigger.current?.focus();
  };

  useEffect(() => {
    items()[0]?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.parentElement?.contains(event.target as Node)) onClose();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      onClose();
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape);
    };
  }, [onClose, trigger]);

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

  return (
    <div
      ref={root}
      role="menu"
      onKeyDown={navigate}
      aria-label={`Actions pour ${title}`}
      className="absolute left-1/2 top-1/2 z-30 flex w-48 -translate-x-1/2 -translate-y-1/2 flex-col gap-0.5 rounded-2xl border border-white/15 bg-night-900/95 p-1.5 shadow-[0_16px_48px_rgba(0,0,0,0.6)] backdrop-blur-xl"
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
    </div>
  );
}
