import { parisDays } from '../engine/series';
import type { ActivityData } from './activity.tab';
import type { GamesData } from './games.tab';
import type { InventoryData } from './inventory.tab';
import type { PeakHuntersData } from './peak-hunters.tab';
import type { ProfileData } from './profile.tab';

/**
 * Données d'exemple de chaque onglet, sans base ni Discord : de quoi tester le rendu
 * et prévisualiser un thème (`npm run preview:images`).
 */
const wave = (length: number, scale: number) => Array.from({ length }, (_, i) => Math.max(0, Math.round(scale * (0.55 + 0.45 * Math.sin(i / 2.3)))));

const AVATAR = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#5865F2"/><circle cx="128" cy="105" r="52" fill="#fff"/><ellipse cx="128" cy="225" rx="78" ry="55" fill="#fff"/></svg>',
);

const days14 = parisDays(14);
const days30 = parisDays(30);

const profile: ProfileData = {
  pseudo: 'Pseudo',
  bio: 'Une bio pour voir le rendu',
  avatar: AVATAR,
  ridgecoin: '1 250',
  level: '42',
  messages: '8 431',
  voice: '312h',
  birthday: '21/03/1998',
  joinedAt: '12/09/2023',
  roles: [
    { name: 'Campeur', color: '#e67e22' },
    { name: 'Podium', color: '#f1c40f' },
    { name: 'Membre', color: '#95a5a6' },
  ],
  voiceFortnight: days14.map((date, i) => ({ date, total: wave(14, 5400)[i] })),
  mountains: { unlocked: 142, total: 289 },
  xp: { current: 640, required: 1000, percent: 0.64 },
};

const activity: ActivityData = {
  days: days30,
  messages: wave(30, 90),
  voice: wave(30, 7200),
  totalMessages: 8431,
  totalVoice: 1_123_200,
  streak: 12,
  weeklyPoints: 48300,
  lastWeekPoints: 41200,
  balance: Array.from({ length: 30 }, (_, i) => 900 + i * 12 + (i % 5) * 20),
  players: 214,
  ranks: [
    { label: '💬 Messages', rank: 12 },
    { label: '🔊 Vocal', rank: 4 },
    { label: '🔥 Série', rank: 27 },
    { label: '⚡ Activité de la semaine', rank: 3 },
    { label: '🎉 Soirées', rank: 9, detail: '14 soirées' },
  ],
  salary: { points: 48300, rank: 3, qualified: 40, estimate: 185 },
};

const games: GamesData = {
  duels: {
    shifumi: { wins: 34, losses: 21, attempts: 0 },
    puissance4: { wins: 12, losses: 15, attempts: 0 },
    morpion: { wins: 8, losses: 3, attempts: 0 },
    battle: { wins: 51, losses: 40, attempts: 0 },
  },
  servers: {
    bingo: { wins: 6, losses: 0, attempts: 142, lastWin: new Date('2026-09-20T18:00:00Z') },
    justePrix: { wins: 9, losses: 0, attempts: 40, lastWin: new Date('2026-09-27T18:00:00Z') },
    avalanche: { wins: 2, losses: 0, attempts: 17, lastWin: null },
    enigme: { wins: 4, losses: 0, attempts: 25, lastWin: new Date('2026-09-29T15:00:00Z') },
  },
  quiz: { correct: 312, answered: 420, streak: 5, bestStreak: 23, weekly: 18 },
};

const peakHunters: PeakHuntersData = {
  owned: 142,
  total: 289,
  byRarity: [
    { rarity: 'legendary', owned: 5, total: 18, icon: null },
    { rarity: 'epic', owned: 19, total: 44, icon: null },
    { rarity: 'rare', owned: 41, total: 83, icon: null },
    { rarity: 'common', owned: 77, total: 144, icon: null },
  ],
  showcase: ['Everest', 'K2', 'Lhotse', 'Aconcagua', 'Denali', 'Mont Blanc'].map((label, i) => ({
    photo: null,
    label,
    caption: i < 2 ? 'Légendaire' : 'Épique',
    color: i < 2 ? '#f1c40f' : '#9b59b6',
  })),
  missing: ['Annapurna', 'Kilimandjaro', 'Cervin', 'Puy de Dôme'].map((label, i) => ({
    photo: null,
    label,
    caption: ['Légendaire', 'Épique', 'Rare', 'Commune'][i],
    color: ['#f1c40f', '#9b59b6', '#3498db', '#95a5a6'][i],
    hidden: true,
  })),
  ranking: {
    rank: 3,
    players: 57,
    rows: [
      { rank: 1, name: 'alpiniste_du_dimanche', value: '201', highlighted: false },
      { rank: 2, name: 'sherpa', value: '188', highlighted: false },
      { rank: 3, name: 'Pseudo', value: '142', highlighted: true },
      { rank: 4, name: 'randonneuse', value: '139', highlighted: false },
      { rank: 5, name: 'yeti', value: '120', highlighted: false },
    ],
  },
  tiers: [
    { tier: 'sentier', icon: null, tickets: 3, packs: 1, opened: 61 },
    { tier: 'falaise', icon: null, tickets: 1, packs: 0, opened: 14 },
    { tier: 'sommet', icon: null, tickets: 0, packs: 2, opened: 5 },
  ],
  fragments: 12,
};

const inventory: InventoryData = {
  tiers: [
    { tier: 'sentier', icon: null, packs: 2, tickets: 3 },
    { tier: 'falaise', icon: null, packs: 0, tickets: 1 },
    { tier: 'sommet', icon: null, packs: 1, tickets: 0 },
  ],
  fragments: 12,
  rentals: [
    { emoji: '🎨', label: 'Rôle coloré', variant: '#FF8800 – #9B59B6', swatch: 'linear-gradient(90deg, #FF8800, #9B59B6)', expiresAt: '02/11/2026', daysLeft: 19 },
    { emoji: '🪪', label: 'Design de carte', variant: 'Crépuscule', swatch: null, expiresAt: '28/10/2026', daysLeft: 14 },
  ],
};

export const SAMPLES: Record<string, unknown> = {
  profil: profile,
  activite: activity,
  jeux: games,
  'peak-hunters': peakHunters,
  inventaire: inventory,
};

const LONG_NAME = 'Le_Plus_Long_Pseudo_Du_Refuge_42';
const zeros = (length: number) => Array.from({ length }, () => 0);
const noScore = { wins: 0, losses: 0, attempts: 0 };

/** Tout déborde : pseudo de 32 caractères, bio pleine, rôles en pagaille, gros chiffres. */
const LONG: Record<string, unknown> = {
  profil: {
    ...profile,
    pseudo: LONG_NAME,
    bio: 'Grimpeur du dimanche, vocal tous les soirs, chasseur de sommets légendaires et collectionneur de RidgeCoins depuis la toute première saison',
    ridgecoin: '12 345 678',
    level: '187',
    messages: '1 234 567',
    voice: '12 345h',
    roles: [
      'Podium', 'Campeur', 'Explorateur des cimes', 'Membre', 'Rocket League', 'Notifications Bingo', 'Champion de l’Arène',
      'Veilleur du Refuge', 'Quiz', 'Soirées jeux', 'Ascension', 'Peak Hunter légendaire', 'Booster', 'Anniversaire',
    ].map((name, i) => ({ name, color: ['#e67e22', '#f1c40f', '#4DB2F0', '#95a5a6', '#9b59b6', '#000000'][i % 6] })),
    mountains: { unlocked: 289, total: 289 },
    xp: { current: 98_765, required: 100_000, percent: 0.98 },
  } satisfies ProfileData,
  activite: {
    ...activity,
    messages: wave(30, 1900),
    voice: wave(30, 52_000),
    totalMessages: 1_234_567,
    totalVoice: 44_444_000,
    streak: 1234,
    weeklyPoints: 9_876_543,
    lastWeekPoints: 8_765_432,
    balance: Array.from({ length: 30 }, (_, i) => 12_000_000 + i * 11_111),
    players: 12_345,
    ranks: activity.ranks.map(r => ({ ...r, rank: r.rank * 1000 })),
    salary: { points: 9_876_543, rank: 1, qualified: 4000, estimate: 123_456 },
  } satisfies ActivityData,
  jeux: {
    duels: { shifumi: { wins: 12_345, losses: 6789, attempts: 0 }, puissance4: { wins: 999, losses: 1, attempts: 0 }, morpion: { wins: 0, losses: 0, attempts: 0 }, battle: { wins: 54_321, losses: 98_765, attempts: 0 } },
    servers: Object.fromEntries(Object.entries(games.servers).map(([key, s]) => [key, { ...s, wins: s.wins * 1234, attempts: s.attempts * 1234 }])) as GamesData['servers'],
    quiz: { correct: 123_456, answered: 234_567, streak: 365, bestStreak: 1024, weekly: 777 },
  } satisfies GamesData,
  'peak-hunters': {
    ...peakHunters,
    owned: 289,
    showcase: peakHunters.showcase.map(t => ({ ...t, label: `${t.label} — face nord, voie normale` })),
    ranking: {
      rank: 1,
      players: 4321,
      rows: [
        { rank: 1, name: LONG_NAME, value: '289', highlighted: true },
        { rank: 2, name: 'alpiniste_du_dimanche_et_du_lundi', value: '288', highlighted: false },
        { rank: 3, name: 'sherpa', value: '287', highlighted: false },
      ],
    },
    tiers: peakHunters.tiers.map(t => ({ ...t, tickets: t.tickets * 1111, packs: t.packs * 999, opened: t.opened * 100 })),
    fragments: 19,
  } satisfies PeakHuntersData,
  inventaire: {
    ...inventory,
    tiers: inventory.tiers.map(t => ({ ...t, packs: t.packs * 1234 + 7, tickets: t.tickets * 999 })),
    rentals: [
      ...inventory.rentals,
      { emoji: '🎨', label: 'Rôle coloré dégradé du soir', variant: 'Coucher de soleil sur la Meije et les Écrins', swatch: '#4DB2F0', expiresAt: '31/12/2026', daysLeft: 1 },
      { emoji: '🪪', label: 'Design de carte', variant: 'Aurore boréale', swatch: null, expiresAt: '05/01/2027', daysLeft: 6 },
      { emoji: '🎨', label: 'Rôle coloré', variant: '#123456', swatch: '#123456', expiresAt: '06/01/2027', daysLeft: 7 },
      { emoji: '🎨', label: 'Rôle coloré', variant: '#654321', swatch: '#654321', expiresAt: '07/01/2027', daysLeft: 8 },
    ],
  } satisfies InventoryData,
};

/** Compte tout neuf : rien à afficher, aucune donnée facultative. */
const EMPTY: Record<string, unknown> = {
  profil: {
    ...profile,
    pseudo: 'nouveau',
    bio: 'Aucune bio définie.',
    ridgecoin: '0',
    level: '0',
    messages: '0',
    voice: '0s',
    birthday: '-',
    joinedAt: '-',
    roles: [],
    voiceFortnight: days14.map(date => ({ date, total: 0 })),
    mountains: { unlocked: 0, total: 289 },
    xp: { current: 0, required: 100, percent: 0 },
  } satisfies ProfileData,
  activite: {
    ...activity,
    messages: zeros(30),
    voice: zeros(30),
    totalMessages: 0,
    totalVoice: 0,
    streak: 0,
    weeklyPoints: 0,
    lastWeekPoints: 0,
    balance: zeros(30),
    players: 1,
    ranks: activity.ranks.map(r => ({ ...r, rank: 1, detail: r.detail === undefined ? undefined : '0 soirée' })),
    salary: null,
  } satisfies ActivityData,
  jeux: {
    duels: { shifumi: noScore, puissance4: noScore, morpion: noScore, battle: noScore },
    servers: Object.fromEntries(Object.keys(games.servers).map(key => [key, { ...noScore, lastWin: null }])) as GamesData['servers'],
    quiz: { correct: 0, answered: 0, streak: 0, bestStreak: 0, weekly: 0 },
  } satisfies GamesData,
  'peak-hunters': {
    ...peakHunters,
    owned: 0,
    byRarity: peakHunters.byRarity.map(r => ({ ...r, owned: 0 })),
    showcase: [],
    ranking: { rank: null, players: 57, rows: [] },
    tiers: peakHunters.tiers.map(t => ({ ...t, tickets: 0, packs: 0, opened: 0 })),
    fragments: 0,
  } satisfies PeakHuntersData,
  inventaire: {
    tiers: inventory.tiers.map(t => ({ ...t, packs: 0, tickets: 0 })),
    fragments: 0,
    rentals: [],
  } satisfies InventoryData,
};

export const SAMPLE_SCENARIOS = { standard: SAMPLES, long: LONG, vide: EMPTY } as const;
export type SampleScenario = keyof typeof SAMPLE_SCENARIOS;
