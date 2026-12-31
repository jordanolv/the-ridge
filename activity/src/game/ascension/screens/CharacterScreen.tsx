import { Check, LockKeyhole } from 'lucide-react';
import type { AscensionMenu } from '../../../../../src/features/ascension/ascension.types';
import { CHARACTERS, DEFAULT_CHARACTER_ID, SKIN_ITEM, characterById } from '../../../../../src/features/ascension/characters';
import { ClimberPreview } from '../render/ClimberPreview';
import { ScreenFrame } from './ui';

interface CharacterScreenProps {
  selected: string;
  activeSkin: AscensionMenu['activeSkin'];
  onShop: () => void;
  avatar: HTMLImageElement | null;
  playerName: string;
  saving: boolean;
  onPick: (characterId: string) => void;
  onBack: () => void;
}

export function CharacterScreen({ selected, activeSkin, onShop, avatar, playerName, saving, onPick, onBack }: CharacterScreenProps) {
  const current = characterById(selected) ?? CHARACTERS[0];
  return (
    <ScreenFrame title="Personnage" onBack={onBack} testId="ascension-character">
      <div className="flex flex-col gap-4 md:flex-row">
        <div className="glass-blur flex shrink-0 flex-col items-center p-4 md:w-64">
          <div className="relative">
            <ClimberPreview look={current.look} size={190} />
            <span className="absolute right-2 top-4 grid size-12 place-items-center overflow-hidden rounded-full border-[3px] bg-night-900" style={{ borderColor: current.look.jacket }}>
              {avatar ? <img src={avatar.src} alt="" className="size-full object-cover" /> : <span className="font-black">{playerName[0]}</span>}
            </span>
          </div>
          <p className="text-2xl font-black uppercase tracking-widest">{current.name}</p>
          <p className="mt-1 text-center text-sm text-white/65">{current.motto}</p>
          <p className="mt-3 text-center text-[11px] text-white/45">{saving ? 'Enregistrement…' : 'Ton choix est gardé sur le serveur. Purement cosmétique : le classement reste équitable.'}</p>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-2.5 sm:grid-cols-3">
          {CHARACTERS.map(character => {
            const active = character.id === selected;
            const free = character.id === DEFAULT_CHARACTER_ID;
            const rental = activeSkin?.id === character.id ? activeSkin : null;
            const locked = !free && !rental;
            return (
              <button
                key={character.id}
                data-testid={`character-${character.id}`}
                aria-pressed={active}
                disabled={saving || active}
                onClick={locked ? onShop : () => onPick(character.id)}
                className={`glass-blur relative flex flex-col items-center p-2 transition hover:-translate-y-0.5 ${active ? 'border-glow-cyan/70 bg-glow-cyan/10' : 'hover:border-white/30'}`}
              >
                {active && (
                  <span className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-glow-cyan text-night-950">
                    <Check size={13} strokeWidth={3} />
                  </span>
                )}
                <ClimberPreview look={character.look} size={96} />
                <span className="text-sm font-black uppercase tracking-wider">{character.name}</span>
                <span className="text-center text-xs text-white/75">
                  {locked && <LockKeyhole className="mr-1 inline" size={12} aria-hidden />}
                  {locked ? `Boutique · ${SKIN_ITEM.price} RC / ${SKIN_ITEM.durationDays} j` : active ? 'Équipé' : 'Débloqué'}
                  {free && ' · Gratuit'}
                  {rental && <span className="block">Jusqu’au {new Date(rental.expiresAt).toLocaleDateString('fr-FR')}</span>}
                </span>
                <span className="mt-1 flex gap-1">
                  {[character.look.jacket, character.look.headColor, character.look.pack].map((color, i) => (
                    <span key={i} className="size-2.5 rounded-full border border-white/20" style={{ background: color }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </ScreenFrame>
  );
}
