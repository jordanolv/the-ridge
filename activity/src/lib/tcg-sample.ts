import type { TcgCardView, TcgRarity, TcgSetView, TcgTransitionPreview, TcgTransitionResult } from '../../../src/features/tcg/tcg.types';
import { defaultFullArt } from '../../../src/features/tcg/tcg.types';

interface ArtPalette {
  sky: [string, string, string];
  glow: string;
  ridges: [string, string, string];
  accent: string;
}

const PALETTES: Record<TcgRarity, ArtPalette> = {
  common: { sky: ['#1e293b', '#475569', '#cbd5e1'], glow: '#f8fafc', ridges: ['#334155', '#1e293b', '#0f172a'], accent: '#94a3b8' },
  uncommon: { sky: ['#052e16', '#166534', '#86efac'], glow: '#f0fdf4', ridges: ['#15803d', '#14532d', '#052e16'], accent: '#4ade80' },
  rare: { sky: ['#020617', '#0c4a6e', '#38bdf8'], glow: '#e0f2fe', ridges: ['#075985', '#0c2a4a', '#020617'], accent: '#7dd3fc' },
  holo: { sky: ['#042f2e', '#0e7490', '#a5f3fc'], glow: '#ecfeff', ridges: ['#0e7490', '#164e63', '#042f2e'], accent: '#67e8f9' },
  epic: { sky: ['#12002b', '#581c87', '#f0abfc'], glow: '#f5d0fe', ridges: ['#6b21a8', '#3b0764', '#12002b'], accent: '#22d3ee' },
  illustration: { sky: ['#2a0418', '#9d174d', '#fbcfe8'], glow: '#fdf2f8', ridges: ['#9d174d', '#500724', '#1f0210'], accent: '#f472b6' },
  legendary: { sky: ['#1c0a00', '#9a3412', '#fdba74'], glow: '#fff7ed', ridges: ['#7c2d12', '#431407', '#140600'], accent: '#fb923c' },
  secret: { sky: ['#1c0a00', '#a16207', '#fcd34d'], glow: '#fff7d6', ridges: ['#78350f', '#431407', '#140600'], accent: '#f5c451' },
};

function stars(seed: number, count: number): string {
  let value = seed;
  const random = () => (value = (value * 9301 + 49297) % 233280) / 233280;
  return Array.from({ length: count }, () => `<circle cx="${(random() * 500).toFixed(0)}" cy="${(random() * 330).toFixed(0)}" r="${(random() * 1.8 + 0.4).toFixed(1)}" fill="#fff" opacity="${(random() * 0.6 + 0.25).toFixed(2)}"/>`).join('');
}

export function sampleArt(rarity: TcgRarity, seed = 7): string {
  const p = PALETTES[rarity];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 700" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset=".55" stop-color="${p.sky[1]}"/><stop offset="1" stop-color="${p.sky[2]}"/></linearGradient>
<radialGradient id="g" cx=".68" cy=".36" r=".42"><stop offset="0" stop-color="${p.glow}" stop-opacity=".95"/><stop offset=".25" stop-color="${p.glow}" stop-opacity=".35"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/></radialGradient>
<linearGradient id="a" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.accent}" stop-opacity="0"/><stop offset=".5" stop-color="${p.accent}" stop-opacity=".55"/><stop offset="1" stop-color="${p.accent}" stop-opacity="0"/></linearGradient></defs>
<rect width="500" height="700" fill="url(#s)"/>${stars(seed, 70)}
<path d="M-20 150C120 90 260 210 520 120" stroke="url(#a)" stroke-width="26" fill="none" opacity=".7"/>
<path d="M-20 205C150 150 300 250 520 175" stroke="url(#a)" stroke-width="12" fill="none" opacity=".5"/>
<rect width="500" height="700" fill="url(#g)"/><circle cx="340" cy="250" r="46" fill="${p.glow}" opacity=".9"/>
<path d="M0 470L70 380 120 420 200 300 255 360 330 250 410 350 455 320 500 370V700H0Z" fill="${p.ridges[0]}"/>
<path d="M200 300 230 334 214 352 246 348 255 360 274 340 300 296 330 250 316 292 288 318Z" fill="#fff" opacity=".55"/>
<path d="M0 540L90 450 160 500 240 420 320 490 390 430 500 500V700H0Z" fill="${p.ridges[1]}"/>
<path d="M0 620L110 545 200 600 300 530 380 585 500 545V700H0Z" fill="${p.ridges[2]}"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const SET_ID = '64b000000000000000000001';
const now = '2026-12-21T12:00:00.000Z';

export const SAMPLE_TCG_SET: TcgSetView = {
  id: SET_ID,
  code: 'TRG',
  name: 'Première ascension',
  description: 'La série de lancement : les membres, les refs et les moments du serveur.',
  icon: '⛰️',
  accentColor: '#F5C451',
  boosterPrice: null,
  status: 'draft',
  sortOrder: 0,
  overlays: [],
  cardCount: 8,
  printedTotal: 7,
  createdAt: now,
  updatedAt: now,
};

const card = (id: number, rarity: TcgRarity, fields: Partial<TcgCardView>): TcgCardView => ({
  id: `64c${String(id).padStart(21, '0')}`,
  setId: SET_ID,
  number: id,
  title: '',
  subtitle: null,
  categoryLabel: 'PORTRAIT',
  rarity,
  fullArt: defaultFullArt(rarity),
  flavorText: '',
  quote: null,
  accentColor: null,
  artistCredit: null,
  imageAssetId: null,
  imageUrl: sampleArt(rarity, id * 13),
  imageFocusY: 20,
  customOverlayAssetId: null,
  customOverlayHidesText: false,
  createdAt: now,
  updatedAt: now,
  ...fields,
});

export const SAMPLE_TCG_CARDS: TcgCardView[] = [
  card(1, 'common', {
    title: 'Le Feu de camp',
    subtitle: 'Point de ralliement',
    categoryLabel: 'REF',
    flavorText: 'Là où chaque soirée commence et où personne ne se souvient comment elle a fini.',
    quote: 'Encore une petite partie ?',
  }),
  card(2, 'rare', {
    title: 'Le Guetteur',
    subtitle: 'Toujours en vocal',
    flavorText: 'Il connaît chaque salon, chaque écho et chaque silence du serveur.',
    quote: 'J’étais là avant vous.',
    artistCredit: 'Atelier Ridge',
  }),
  card(3, 'epic', {
    title: 'Nuit des aurores',
    subtitle: 'Moment',
    categoryLabel: 'MOMENT',
    flavorText: 'La soirée où tout le serveur est resté connecté jusqu’au lever du jour.',
    quote: 'On voit le soleil, là ?',
  }),
  card(4, 'legendary', {
    title: 'Le Sommet',
    subtitle: 'Fondateur',
    categoryLabel: 'LÉGENDE',
    flavorText: 'Celui qui a planté le premier drapeau tout en haut de la crête.',
    quote: 'La vue en valait la peine.',
    artistCredit: 'Atelier Ridge',
  }),
  card(5, 'uncommon', {
    title: 'La Pause café',
    subtitle: 'Rituel',
    flavorText: 'Cinq minutes, qu’ils disaient.',
  }),
  card(6, 'holo', {
    title: 'L’Écho du salon',
    subtitle: 'Vocal',
    flavorText: 'Une voix qui porte jusqu’au bout de la nuit.',
  }),
  card(7, 'illustration', {
    title: 'Le Belvédère',
    categoryLabel: 'SCÈNE',
    flavorText: 'Tout le serveur, réuni le temps d’une photo.',
  }),
  card(61, 'secret', {
    title: 'La Couronne',
    categoryLabel: 'SECRÈTE',
    flavorText: 'Personne ne sait vraiment qui l’a vue en premier.',
    artistCredit: 'Atelier Ridge',
  }),
];

export const SAMPLE_TCG_TRANSITION: TcgTransitionPreview = {
  enabled: false,
  transitionDoneAt: null,
  rates: { packs: { sentier: 15, falaise: 25, sommet: 45 }, tickets: { sentier: 5, falaise: 5, sommet: 25 }, cardValue: 5, fragmentsPerCard: 20 },
  membersWithStock: 23,
  packs: { sentier: { count: 31, money: 465 }, falaise: { count: 12, money: 300 }, sommet: { count: 5, money: 225 } },
  tickets: { sentier: { count: 64, money: 320 }, falaise: { count: 18, money: 90 }, sommet: { count: 7, money: 175 } },
  fragments: { count: 412, money: 98 },
  totalMoney: 1673,
  transitionBoosters: 41,
  prerequisites: { activeSets: 0, playableCards: 0, freeChoiceBoosters: 0, ready: false },
};

export const SAMPLE_TCG_TRANSITION_RESULT: TcgTransitionResult = { enabled: true, processed: 44, moneyMinted: 1673, boostersCredited: 41, failures: [] };
