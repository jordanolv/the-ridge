import { DoorOpen, Mountain, Settings2, Trophy, UserRound } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import type { AscensionCharacter } from '../../../../../src/features/ascension/characters';
import { Logo } from '../../../components/Logo';
import { ClimberPreview } from '../render/ClimberPreview';
import { MenuButton } from './ui';

interface TitleScreenProps {
  character: AscensionCharacter;
  avatar: HTMLImageElement | null;
  playerName: string;
  onSolo: () => void;
  onLeaderboard: () => void;
  onCharacter: () => void;
  onOptions: () => void;
  onQuit: () => void;
}

/** Flèches haut/bas d'un bouton à l'autre, comme dans un menu de jeu. */
function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const next = buttons[(index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length];
  next?.focus();
  event.preventDefault();
}

export function TitleScreen({ character, avatar, playerName, onSolo, onLeaderboard, onCharacter, onOptions, onQuit }: TitleScreenProps) {
  return (
    <div data-testid="ascension-title" className="pt-below-overlay-6 absolute inset-0 flex flex-col items-center justify-center gap-6 overflow-y-auto bg-gradient-to-r from-night-950/75 via-night-950/30 to-transparent px-6 pb-8 md:flex-row md:items-center md:justify-between md:px-16">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="animate-rise">
          <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.35em] text-white/80">
            <Logo size={28} />
            The Ridge
          </div>
          <h1 className="mt-1 text-5xl font-black uppercase leading-none tracking-tight drop-shadow-[0_4px_20px_rgba(0,0,0,0.6)] md:text-6xl">
            <span className="text-gradient">Ascension</span>
          </h1>
          <p className="mt-2 text-sm font-semibold text-white/75">Saisis les prises, gère ton souffle, plante le drapeau.</p>
          <button onClick={onCharacter} className="mt-3 flex items-center gap-2 rounded-full border border-white/15 bg-night-950/55 py-0.5 pl-0.5 pr-4 backdrop-blur md:hidden">
            <ClimberPreview look={character.look} size={44} />
            <span className="text-sm font-black uppercase tracking-widest">{character.name}</span>
          </button>
        </div>
        <nav onKeyDown={moveFocus} className="animate-rise flex flex-col gap-2.5" style={{ animationDelay: '80ms' }}>
          <MenuButton primary autoFocus testId="menu-solo" icon={<Mountain size={18} />} onClick={onSolo}>
            Solo
          </MenuButton>
          <MenuButton testId="menu-leaderboard" icon={<Trophy size={18} />} onClick={onLeaderboard}>
            Classement
          </MenuButton>
          <MenuButton testId="menu-character" icon={<UserRound size={18} />} onClick={onCharacter}>
            Personnage
          </MenuButton>
          <MenuButton testId="menu-options" icon={<Settings2 size={18} />} onClick={onOptions}>
            Options
          </MenuButton>
          <MenuButton testId="menu-quit" icon={<DoorOpen size={18} />} onClick={onQuit}>
            Quitter
          </MenuButton>
        </nav>
      </div>
      <button onClick={onCharacter} className="animate-rise group relative hidden flex-col items-center md:flex" style={{ animationDelay: '160ms' }}>
        <ClimberPreview look={character.look} size={260} />
        <span className="absolute right-6 top-10 grid size-14 place-items-center overflow-hidden rounded-full border-[3px] bg-night-900 shadow-lg" style={{ borderColor: character.look.jacket }}>
          {avatar ? <img src={avatar.src} alt="" className="size-full object-cover" /> : <span className="text-lg font-black">{playerName[0]}</span>}
        </span>
        <span className="rounded-full border border-white/15 bg-night-950/60 px-4 py-1 text-sm font-black uppercase tracking-widest backdrop-blur transition group-hover:border-white/40">{character.name}</span>
        <span className="mt-1 text-xs text-white/60">{playerName}</span>
      </button>
    </div>
  );
}
