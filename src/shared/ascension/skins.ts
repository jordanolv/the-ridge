export type Headwear = 'helmet' | 'beanie' | 'hood' | 'cap';
export type Accessory = 'goggles' | 'scarf' | 'beard' | 'none';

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
  outfit?: 'alpine-armor';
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
}

export const ARMOR_SKIN: AscensionSkin = {
  id: 'armure-rouge',
  name: 'Armure rouge',
  price: null,
  motto: 'Sous la neige, le cœur de la montagne.',
  look: { jacket: '#bd2434', jacketShade: '#74152d', pants: '#38223d', boots: '#90232b', pack: '#e5a436', headwear: 'helmet', headColor: '#f5bc41', rope: '#7df9ff', skin: '#bd805e', hair: '#291c2c', accessory: 'goggles', accent: '#36edff', outfit: 'alpine-armor' },
};

export const SKINS: readonly AscensionSkin[] = [ARMOR_SKIN];

export const SKIN_OFFER = {
  id: 'ascension-skin',
  label: `Skin Ascension · ${ARMOR_SKIN.name}`,
  description: 'À toi pour toujours. Équipe ce skin dans Ascension → Personnage.',
  price: ARMOR_SKIN.price ?? 0,
  soon: !Number.isSafeInteger(ARMOR_SKIN.price) || (ARMOR_SKIN.price ?? 0) <= 0,
};
