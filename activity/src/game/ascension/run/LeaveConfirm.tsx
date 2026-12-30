import { DoorOpen, Mountain } from 'lucide-react';
import { MenuButton } from '../screens/ui';

export function LeaveConfirm({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  return (
    <div data-testid="ascension-leave-confirm" role="alertdialog" aria-modal="true" className="absolute inset-0 z-40 grid place-items-center bg-night-950/70 p-6 backdrop-blur-sm">
      <div className="glass-blur animate-rise flex w-full max-w-xs flex-col gap-3 p-6 text-center">
        <p className="text-xl font-black">Quitter la course ?</p>
        <p className="text-sm text-white/65">Un bouton de Discord demande d’ouvrir une autre page de l’Activity. Ta course en cours sera perdue.</p>
        <MenuButton primary autoFocus icon={<Mountain size={18} />} onClick={onStay}>
          Rester
        </MenuButton>
        <MenuButton icon={<DoorOpen size={18} />} onClick={onLeave}>
          Quitter
        </MenuButton>
      </div>
    </div>
  );
}
