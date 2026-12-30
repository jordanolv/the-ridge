import { DoorOpen, Play, RotateCcw } from 'lucide-react';
import { MenuButton } from '../screens/ui';

export function PauseMenu({ onResume, onRestart, onQuit }: { onResume: () => void; onRestart: () => void; onQuit: () => void }) {
  return (
    <div data-testid="ascension-pause" className="absolute inset-0 z-30 grid place-items-center bg-night-950/60 p-6 backdrop-blur-sm">
      <div className="animate-rise flex w-full max-w-xs flex-col gap-3">
        <p className="mb-2 text-center text-3xl font-black uppercase tracking-[0.2em]">Pause</p>
        <MenuButton primary autoFocus icon={<Play size={18} />} onClick={onResume}>
          Reprendre
        </MenuButton>
        <MenuButton icon={<RotateCcw size={18} />} onClick={onRestart}>
          Recommencer
        </MenuButton>
        <MenuButton icon={<DoorOpen size={18} />} onClick={onQuit}>
          Abandonner
        </MenuButton>
        <p className="mt-1 text-center text-xs text-white/50">Le chrono est arrêté pendant la pause.</p>
      </div>
    </div>
  );
}
