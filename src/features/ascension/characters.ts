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
}

export interface AscensionCharacter {
  id: string;
  name: string;
  motto: string;
  look: ClimberLook;
}

/** Purement cosmétiques : le personnage ne change rien à la grimpe, le classement reste équitable. */
export const CHARACTERS: readonly AscensionCharacter[] = [
  {
    id: 'aube',
    name: 'Aube',
    motto: 'Toujours partie avant le lever du jour.',
    look: { jacket: '#f2843a', jacketShade: '#c0601f', pants: '#2b3350', boots: '#3a2a20', pack: '#24305e', headwear: 'helmet', headColor: '#f4f1ea', rope: '#67e8f9', skin: '#f1c7a1', hair: '#6b3b1f', accessory: 'none', accent: '#ffd27a' },
  },
  {
    id: 'givre',
    name: 'Givre',
    motto: 'Le froid, elle le collectionne.',
    look: { jacket: '#5fd4ec', jacketShade: '#2f9fb8', pants: '#1d2440', boots: '#202030', pack: '#f4f1ea', headwear: 'beanie', headColor: '#a78bfa', rope: '#f472b6', skin: '#e9b58f', hair: '#f1e3c4', accessory: 'goggles', accent: '#e0fbff' },
  },
  {
    id: 'lichen',
    name: 'Lichen',
    motto: 'Lent, sûr, et jamais perdu.',
    look: { jacket: '#3f8a52', jacketShade: '#2a6038', pants: '#4a3a2a', boots: '#2a1d14', pack: '#c98a3a', headwear: 'helmet', headColor: '#f2c94c', rope: '#f2843a', skin: '#c98d63', hair: '#3a2a1c', accessory: 'beard', accent: '#b6e3a1' },
  },
  {
    id: 'braise',
    name: 'Braise',
    motto: 'Une dalle, un sprint.',
    look: { jacket: '#e0473f', jacketShade: '#a52c27', pants: '#262633', boots: '#111118', pack: '#3a3a48', headwear: 'helmet', headColor: '#1d1d26', rope: '#f2c94c', skin: '#8d5a3b', hair: '#1a1210', accessory: 'scarf', accent: '#ffb199' },
  },
  {
    id: 'orage',
    name: 'Orage',
    motto: 'Grimpe mieux quand le vent forcit.',
    look: { jacket: '#8b6cf0', jacketShade: '#5d43b8', pants: '#1b1e36', boots: '#151726', pack: '#f472b6', headwear: 'hood', headColor: '#8b6cf0', rope: '#67e8f9', skin: '#f3d2b8', hair: '#2b1d3a', accessory: 'none', accent: '#d9ccff' },
  },
  {
    id: 'silex',
    name: 'Silex',
    motto: 'Connaît chaque prise par son prénom.',
    look: { jacket: '#9aa3b5', jacketShade: '#6c7487', pants: '#f2c94c', boots: '#2b2b2b', pack: '#e0473f', headwear: 'cap', headColor: '#f2843a', rope: '#3f8a52', skin: '#dca37f', hair: '#4a4a4a', accessory: 'goggles', accent: '#fff1b8' },
  },
];

export const DEFAULT_CHARACTER_ID = CHARACTERS[0].id;

export const characterById = (id: unknown) => CHARACTERS.find(character => character.id === id) ?? null;
