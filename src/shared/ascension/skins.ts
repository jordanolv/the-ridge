export type Headwear = 'helmet' | 'beanie' | 'hood' | 'cap';
export type Accessory = 'goggles' | 'scarf' | 'beard' | 'none';
export type Outfit = 'iron-man' | 'astronaute';

export interface ClimberLook {
  jacket: string;
  jacketShade: string;
  pants: string;
  boots: string;
  pack: string;
  headwear: Headwear;
  headColor: string;
  rope: string;
  skin: string;
  hair: string;
  accessory: Accessory;
  accent: string;
  outfit?: Outfit;
}

export interface AscensionCharacter {
  id: string;
  name: string;
  motto: string;
  look: ClimberLook;
}

export const DEFAULT_CHARACTER_ID = 'aube';
export interface AscensionSkin extends AscensionCharacter {
  price: number | null;
  offerId: string;
  emoji: string;
}

export const IRON_MAN_SKIN: AscensionSkin = {
  id: 'iron-man',
  name: 'Iron Man',
  price: 750,
  offerId: 'ascension-skin',
  emoji: '🧗',
  motto: 'Armure Mark VII. Paré pour le sommet.',
  look: { jacket: '#c81d28', jacketShade: '#760c14', pants: '#24181e', boots: '#c81d28', pack: '#f2be42', headwear: 'helmet', headColor: '#f2be42', rope: '#46f3ff', skin: '#f2be42', hair: '#760c14', accessory: 'none', accent: '#46f3ff', outfit: 'iron-man' },
};

export const ASTRONAUT_SKIN: AscensionSkin = {
  id: 'astronaute',
  name: 'Astronaute',
  price: 500,
  offerId: 'ascension-skin-astronaute',
  emoji: '🚀',
  motto: 'Combinaison EVA, visière dorée. L’altitude, c’est son métier.',
  look: { jacket: '#f1f5fa', jacketShade: '#c8d3e2', pants: '#8d9cb2', boots: '#c8d3e2', pack: '#2563eb', headwear: 'helmet', headColor: '#f59e0b', rope: '#2563eb', skin: '#c8d3e2', hair: '#364152', accessory: 'none', accent: '#ea580c', outfit: 'astronaute' },
};

export const SKINS: readonly AscensionSkin[] = [IRON_MAN_SKIN, ASTRONAUT_SKIN];

export interface SkinOffer {
  id: string;
  label: string;
  description: string;
  price: number;
  soon: boolean;
}

export function skinOffer(skin: AscensionSkin): SkinOffer {
  const price = skin.price ?? 0;
  return {
    id: skin.offerId,
    label: `Skin Ascension · ${skin.name}`,
    description: 'Équipe ce skin dans Ascension → Personnage.',
    price,
    soon: !Number.isSafeInteger(skin.price) || price <= 0,
  };
}
