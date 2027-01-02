import { Check } from 'lucide-react';
import { CHARACTERS, DEFAULT_CHARACTER_ID, SKINS, skinOffer } from '../../../../../src/features/ascension/characters';
import { ClimberPreview } from '../render/ClimberPreview';
import { ScreenFrame } from './ui';

interface CharacterScreenProps {
  selected: string;
  ownedSkinIds: string[];
  onShop: () => void;
  saving: boolean;
  onPick: (characterId: string) => void;
  onBack: () => void;
}

export function CharacterScreen({ selected, ownedSkinIds, onShop, saving, onPick, onBack }: CharacterScreenProps) {
  return (
    <ScreenFrame title="Personnage" onBack={onBack} testId="ascension-character">
      <div className="grid grid-cols-2 gap-3">
        {CHARACTERS.map(character => {
          const active = character.id === selected;
          const free = character.id === DEFAULT_CHARACTER_ID;
          const locked = !free && !ownedSkinIds.includes(character.id);
          const skin = SKINS.find(entry => entry.id === character.id);
          const offer = skin && skinOffer(skin);
          return (
            <button
              key={character.id}
              data-testid={`character-${character.id}`}
              aria-pressed={active}
              disabled={saving || active}
              onClick={locked ? onShop : () => onPick(character.id)}
              className={`glass-blur relative flex flex-col items-center justify-center p-3 transition hover:-translate-y-0.5 ${active ? 'border-glow-cyan/70 bg-glow-cyan/10' : 'hover:border-white/30'}`}
            >
              {active && (
                <span className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-glow-cyan text-night-950">
                  <Check size={13} strokeWidth={3} />
                </span>
              )}
              <ClimberPreview look={character.look} size={152} className="max-w-full object-contain" />
              <span className="text-sm font-black uppercase tracking-wider">{character.name}</span>
              <span className="mt-1 text-center text-xs text-white/75">
                {locked ? !offer || offer.soon ? 'Bientôt · Boutique' : `Boutique · ${offer.price} RC` : active ? 'Équipé' : 'Débloqué'}
                {free && ' · Gratuit'}
              </span>
              <span className="mt-2 flex gap-1">
                {[character.look.jacket, character.look.headColor, character.look.pack].map((color, i) => (
                  <span key={i} className="size-2.5 rounded-full border border-white/20" style={{ background: color }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-[11px] text-white/45" aria-live="polite">{saving ? 'Enregistrement…' : 'Ton choix est gardé sur le serveur. Purement cosmétique : le classement reste équitable.'}</p>
    </ScreenFrame>
  );
}
