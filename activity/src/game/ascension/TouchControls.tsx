import { useState, type PointerEvent } from 'react';
import type { HoldKey } from '../../../../src/features/ascension/game/keys';
import type { PressQueue } from './controls';
import type { KeyLabels } from './keyboard-layout';
import { KeyCap } from './KeyCap';

const CROSS: { key: Exclude<HoldKey, 'Space'>; area: string }[] = [
  { key: 'KeyW', area: 'col-start-2 row-start-1' },
  { key: 'KeyA', area: 'col-start-1 row-start-2' },
  { key: 'KeyS', area: 'col-start-2 row-start-3' },
  { key: 'KeyD', area: 'col-start-3 row-start-2' },
];

/** Pouce droit : la croix des quatre lettres, placées comme sur le clavier. Pouce gauche : le jeté. */
export function TouchControls({ presses, labels }: { presses: PressQueue; labels: KeyLabels }) {
  const [down, setDown] = useState<ReadonlySet<HoldKey>>(new Set());

  const press = (key: HoldKey) => (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    presses.push(key);
    setDown(current => new Set(current).add(key));
  };
  const release = (key: HoldKey) => () =>
    setDown(current => {
      const next = new Set(current);
      next.delete(key);
      return next;
    });

  const button = (key: HoldKey, className: string) => (
    <button
      key={key}
      type="button"
      data-testid={`ascension-touch-${key}`}
      aria-label={key === 'Space' ? 'Jeté' : labels[key]}
      className={`pointer-events-auto grid touch-none select-none place-items-center ${className}`}
      onPointerDown={press(key)}
      onPointerUp={release(key)}
      onPointerCancel={release(key)}
      onPointerLeave={release(key)}
      onContextMenu={event => event.preventDefault()}
    >
      <KeyCap hold={key} labels={labels} size="lg" pressed={down.has(key)} />
    </button>
  );

  return (
    <div data-testid="ascension-touch" className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex select-none items-end justify-between px-5 pb-7">
      <div className="flex flex-col items-center gap-1">
        {button('Space', 'size-24')}
        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-100/70">Jeté</span>
      </div>
      <div className="grid grid-cols-3 grid-rows-3 gap-0.5">{CROSS.map(({ key, area }) => button(key, `size-[4.5rem] ${area}`))}</div>
    </div>
  );
}
