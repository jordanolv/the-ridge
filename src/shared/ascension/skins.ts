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

export const DEFAULT_CHARACTER_ID = 'aube';
export const SKIN_ITEM = {
  id: 'ascension-skin',
  label: 'Skin Ascension',
  price: 40,
  durationDays: 30,
  description: 'Un seul skin à la fois. Changer de skin conserve le temps restant.',
};

export const SKINS: readonly (AscensionCharacter & { emoji: string })[] = [
  {
    id: 'glacier',
    name: 'Glacier',
    emoji: '🧊',
    motto: 'À la poursuite de la glace bleue.',
    look: { jacket: '#54dfff', jacketShade: '#1685bf', pants: '#172a55', boots: '#112538', pack: '#f7faff', headwear: 'hood', headColor: '#bdf6ff', rope: '#ffbb39', skin: '#976244', hair: '#241e31', accessory: 'goggles', accent: '#e4ffff' },
  },
  {
    id: 'volcan',
    name: 'Volcan',
    emoji: '🌋',
    motto: 'La lave aux talons.',
    look: { jacket: '#ff4329', jacketShade: '#a31828', pants: '#332333', boots: '#27191c', pack: '#ff9b16', headwear: 'beanie', headColor: '#342634', rope: '#ffe265', skin: '#c77f52', hair: '#421a13', accessory: 'beard', accent: '#ffca42' },
  },
  {
    id: 'edelweiss',
    name: 'Edelweiss',
    emoji: '🌼',
    motto: 'Une fleur au bord du vide.',
    look: { jacket: '#fffbe3', jacketShade: '#b7cdb5', pants: '#165849', boots: '#29372b', pack: '#e4b830', headwear: 'cap', headColor: '#208561', rope: '#ff8046', skin: '#815036', hair: '#201315', accessory: 'scarf', accent: '#ffe972' },
  },
  {
    id: 'nebuleuse',
    name: 'Nébuleuse',
    emoji: '🌌',
    motto: 'La tête entre les étoiles.',
    look: { jacket: '#b05cff', jacketShade: '#6030ac', pants: '#211945', boots: '#180e31', pack: '#30f1de', headwear: 'helmet', headColor: '#302069', rope: '#fe71d5', skin: '#dca57d', hair: '#231944', accessory: 'goggles', accent: '#7df9ff' },
  },
  {
    id: 'cuivre',
    name: 'Cuivre',
    emoji: '⚙️',
    motto: 'Le bruit des mousquetons pour musique.',
    look: { jacket: '#c77943', jacketShade: '#894527', pants: '#254448', boots: '#462b25', pack: '#6dd8bf', headwear: 'cap', headColor: '#115d59', rope: '#fcd482', skin: '#e7b992', hair: '#733b21', accessory: 'beard', accent: '#ffe5aa' },
  },
  {
    id: 'cerisier',
    name: 'Cerisier',
    emoji: '🌸',
    motto: 'Au sommet avant la fin du printemps.',
    look: { jacket: '#ff8bb3', jacketShade: '#c44775', pants: '#552844', boots: '#311a33', pack: '#8dd6a7', headwear: 'beanie', headColor: '#ffe1ea', rope: '#a4ffbd', skin: '#f2c8a9', hair: '#42213a', accessory: 'scarf', accent: '#fff4fa' },
  },
];
