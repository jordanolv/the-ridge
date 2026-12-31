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
  outfit?: 'iron-man';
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

export const IRON_MAN_SKIN: AscensionSkin = {
  id: 'iron-man',
  name: 'Iron Man',
  price: null,
  motto: 'Armure Mark VII. Paré pour le sommet.',
  look: { jacket: '#c81d28', jacketShade: '#760c14', pants: '#24181e', boots: '#c81d28', pack: '#f2be42', headwear: 'helmet', headColor: '#f2be42', rope: '#46f3ff', skin: '#f2be42', hair: '#760c14', accessory: 'none', accent: '#46f3ff', outfit: 'iron-man' },
};

export const SKINS: readonly AscensionSkin[] = [IRON_MAN_SKIN];

export const SKIN_OFFER = {
  id: 'ascension-skin',
  label: `Skin Ascension · ${IRON_MAN_SKIN.name}`,
  description: 'À toi pour toujours. Équipe ce skin dans Ascension → Personnage.',
  price: IRON_MAN_SKIN.price ?? 0,
  soon: !Number.isSafeInteger(IRON_MAN_SKIN.price) || (IRON_MAN_SKIN.price ?? 0) <= 0,
};
