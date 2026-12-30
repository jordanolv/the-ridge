import { Home, RotateCcw } from 'lucide-react';
import { MenuButton } from '../screens/ui';

export function StartFailure({ onRetry, onMenu }: { onRetry: () => void; onMenu: () => void }) {
  return (
    <div data-testid="ascension-start-failure" className="absolute inset-0 z-30 grid place-items-center bg-night-950/60 p-6">
      <div className="glass-blur animate-rise flex w-full max-w-xs flex-col gap-3 p-6 text-center">
        <p className="text-xl font-black">Départ impossible</p>
        <p className="text-sm text-white/65">Le serveur n’a pas pu ouvrir la course. Vérifie ta connexion puis réessaie.</p>
        <MenuButton primary autoFocus icon={<RotateCcw size={18} />} onClick={onRetry}>
          Réessayer
        </MenuButton>
        <MenuButton icon={<Home size={18} />} onClick={onMenu}>
          Menu
        </MenuButton>
      </div>
    </div>
  );
}
