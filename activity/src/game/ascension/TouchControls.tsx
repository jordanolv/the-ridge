import { useRef, useState, type PointerEvent } from 'react';
import type { PlayerInput } from '../../../../src/features/ascension/game/climber';
import { IDLE_STICK, stickDirection } from './stick';

const KNOB_RANGE = 44;

interface Stick {
  pointerId: number;
  originX: number;
  originY: number;
  dx: number;
  dy: number;
}

/** Pouce gauche : stick qui apparaît là où on pose le doigt. Pouce droit : saut. Chaque côté suit un seul doigt. */
export function TouchControls({ touch }: { touch: PlayerInput }) {
  const [stick, setStick] = useState<Stick | null>(null);
  const [jumping, setJumping] = useState(false);
  const stickRef = useRef<Stick | null>(null);
  const jumpPointer = useRef<number | null>(null);

  const updateStick = (next: Stick | null) => {
    stickRef.current = next;
    setStick(next);
  };

  const startStick = (event: PointerEvent<HTMLDivElement>) => {
    if (stickRef.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateStick({ pointerId: event.pointerId, originX: event.clientX, originY: event.clientY, dx: 0, dy: 0 });
  };

  const moveStick = (event: PointerEvent<HTMLDivElement>) => {
    const current = stickRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const dx = event.clientX - current.originX;
    const dy = event.clientY - current.originY;
    Object.assign(touch, stickDirection(touch, dx, dy));
    updateStick({ ...current, dx, dy });
  };

  const endStick = (event: PointerEvent<HTMLDivElement>) => {
    if (stickRef.current?.pointerId !== event.pointerId) return;
    Object.assign(touch, IDLE_STICK);
    updateStick(null);
  };

  const startJump = (event: PointerEvent<HTMLDivElement>) => {
    if (jumpPointer.current !== null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    jumpPointer.current = event.pointerId;
    touch.jump = true;
    setJumping(true);
  };

  const endJump = (event: PointerEvent<HTMLDivElement>) => {
    if (jumpPointer.current !== event.pointerId) return;
    jumpPointer.current = null;
    touch.jump = false;
    setJumping(false);
  };

  const knob = stick ? { x: Math.max(-KNOB_RANGE, Math.min(KNOB_RANGE, stick.dx)), y: Math.max(-KNOB_RANGE, Math.min(KNOB_RANGE, stick.dy)) } : null;

  return (
    <div data-testid="ascension-touch" className="pointer-events-none absolute inset-x-0 bottom-0 top-16 z-10 flex select-none">
      <div className="pointer-events-auto relative h-full flex-1 touch-none" onPointerDown={startStick} onPointerMove={moveStick} onPointerUp={endStick} onPointerCancel={endStick}>
        {stick && knob ? (
          <div className="absolute size-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/25 bg-white/5" style={{ left: stick.originX, top: stick.originY - 64 }}>
            <div className="absolute left-1/2 top-1/2 size-12 rounded-full bg-white/40" style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }} />
          </div>
        ) : (
          <div className="absolute bottom-10 left-8 grid size-28 place-items-center rounded-full border-2 border-dashed border-white/20 text-xs font-semibold text-white/40">bouger</div>
        )}
      </div>
      <div className="pointer-events-auto relative h-full flex-1 touch-none" onPointerDown={startJump} onPointerUp={endJump} onPointerCancel={endJump}>
        <div className={`absolute bottom-10 right-8 grid size-24 place-items-center rounded-full border-2 text-sm font-black transition ${jumping ? 'scale-95 border-glow-cyan bg-glow-cyan/30 text-white' : 'border-white/25 bg-white/10 text-white/70'}`}>
          SAUT
        </div>
      </div>
    </div>
  );
}
