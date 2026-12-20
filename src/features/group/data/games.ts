export interface GameMode {
  id: string;
  label: string;
  slots: number;
}

export interface GameTypeOption {
  label: string;
  value: string;
  slots?: number;
  requiresMode?: boolean;
  requiresRank?: boolean;
}

export interface Game {
  id: string;
  name: string;
  emoji: string;
  color: number;
  banner?: string;
  roleId: string;
  modes: GameMode[] | null;
  typeOptions: GameTypeOption[];
  rankOptions: { label: string; value: string }[] | null;
}

const envValue = (key: string): string => process.env[key]?.trim() ?? '';
const optionalEnvValue = (key: string): string | undefined => process.env[key]?.trim() || undefined;

export const GAMES: Game[] = [
  {
    id: 'lol',
    name: 'League of Legends',
    emoji: '⚔️',
    color: 0xc79b3b,
    get banner() { return optionalEnvValue('GROUP_BANNER_LOL'); },
    get roleId() { return envValue('GROUP_ROLE_LOL'); },
    modes: [
      { id: 'duoq', label: 'DuoQ', slots: 2 },
      { id: 'trioq', label: 'TrioQ', slots: 3 },
      { id: 'fivestack', label: 'Five Stack', slots: 5 },
    ],
    typeOptions: [
      { label: 'Casual', value: 'Casual', requiresMode: true },
      { label: 'ARAM', value: 'Aram', slots: 5 },
      { label: 'Ranked', value: 'Ranked', requiresMode: true, requiresRank: true },
      { label: 'Privé', value: 'Privé', slots: 10 },
    ],
    rankOptions: [
      { label: 'Fer', value: 'Fer' },
      { label: 'Bronze', value: 'Bronze' },
      { label: 'Argent', value: 'Argent' },
      { label: 'Or', value: 'Or' },
      { label: 'Platine', value: 'Platine' },
      { label: 'Diamant', value: 'Diamant' },
      { label: 'Maître', value: 'Maître' },
      { label: 'Grand Maître', value: 'Grand Maître' },
      { label: 'Challenger', value: 'Challenger' },
    ],
  },
  {
    id: 'rl',
    name: 'Rocket League',
    emoji: '🚗',
    color: 0x088dce,
    get banner() { return optionalEnvValue('GROUP_BANNER_RL'); },
    get roleId() { return envValue('GROUP_ROLE_RL'); },
    modes: [
      { id: '2v2', label: '2v2', slots: 2 },
      { id: '3v3', label: '3v3', slots: 3 },
    ],
    typeOptions: [
      { label: 'Casual', value: 'Casual', requiresMode: true },
      { label: 'Ranked', value: 'Ranked', requiresMode: true, requiresRank: true },
      { label: 'Privé', value: 'Privé', slots: 10 },
    ],
    rankOptions: [
      { label: 'Bronze', value: 'Bronze' },
      { label: 'Argent', value: 'Argent' },
      { label: 'Or', value: 'Or' },
      { label: 'Platine', value: 'Platine' },
      { label: 'Diamant', value: 'Diamant' },
      { label: 'Champion', value: 'Champion' },
      { label: 'Grand Champion', value: 'Grand Champion' },
      { label: 'SSL', value: 'SSL' },
    ],
  },
  {
    id: 'valorant',
    name: 'Valorant',
    emoji: '🎯',
    color: 0xff4655,
    get roleId() { return envValue('GROUP_ROLE_VALORANT'); },
    modes: [
      { id: 'duoq', label: 'DuoQ', slots: 2 },
      { id: 'trioq', label: 'TrioQ', slots: 3 },
      { id: 'fivestack', label: 'Five Stack', slots: 5 },
    ],
    typeOptions: [
      { label: 'Casual', value: 'Casual', requiresMode: true },
      { label: 'Ranked', value: 'Ranked', requiresMode: true, requiresRank: true },
      { label: 'Autres', value: 'Autres' },
      { label: 'Privé', value: 'Privé', slots: 10 },
    ],
    rankOptions: [
      { label: 'Fer', value: 'Fer' },
      { label: 'Bronze', value: 'Bronze' },
      { label: 'Argent', value: 'Argent' },
      { label: 'Or', value: 'Or' },
      { label: 'Platine', value: 'Platine' },
      { label: 'Diamant', value: 'Diamant' },
      { label: 'Ascendant', value: 'Ascendant' },
      { label: 'Immortel', value: 'Immortel' },
      { label: 'Radiant', value: 'Radiant' },
    ],
  },
  {
    id: 'cs2',
    name: 'Counter-Strike 2',
    emoji: '🔫',
    color: 0xf7941d,
    get roleId() { return envValue('GROUP_ROLE_CS2'); },
    modes: [
      { id: 'duoq', label: 'DuoQ', slots: 2 },
      { id: 'trioq', label: 'TrioQ', slots: 3 },
      { id: 'fivestack', label: 'Five Stack', slots: 5 },
    ],
    typeOptions: [
      { label: 'Casual', value: 'Casual', requiresMode: true },
      { label: 'Ranked', value: 'Ranked', requiresMode: true, requiresRank: true },
      { label: 'Privé', value: 'Privé', slots: 10 },
    ],
    rankOptions: [
      { label: 'Argent', value: 'Argent' },
      { label: 'Nova', value: 'Nova' },
      { label: 'AK', value: 'AK' },
      { label: 'Aigle', value: 'Aigle' },
      { label: 'Suprême', value: 'Suprême' },
      { label: 'Global', value: 'Global' },
    ],
  },
  {
    id: 'tft',
    name: 'Teamfight Tactics',
    emoji: '♟️',
    color: 0xa73ce4,
    get banner() { return optionalEnvValue('GROUP_BANNER_TFT'); },
    get roleId() { return envValue('GROUP_ROLE_TFT'); },
    modes: null,
    typeOptions: [
      { label: 'Casual', value: 'Casual' },
      { label: 'Ranked', value: 'Ranked', requiresRank: true },
    ],
    rankOptions: [
      { label: 'Fer', value: 'Fer' },
      { label: 'Bronze', value: 'Bronze' },
      { label: 'Argent', value: 'Argent' },
      { label: 'Or', value: 'Or' },
      { label: 'Platine', value: 'Platine' },
      { label: 'Diamant', value: 'Diamant' },
      { label: 'Maître', value: 'Maître' },
      { label: 'Grand Maître', value: 'Grand Maître' },
      { label: 'Challenger', value: 'Challenger' },
    ],
  },
];

export function getGame(id: string): Game | undefined {
  return GAMES.find((g) => g.id === id);
}

export const NONE = '-';
