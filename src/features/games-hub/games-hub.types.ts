export interface GamesHubSettings {
  channelId: string | null;
  midnightCleanupEnabled: boolean;
  dynamicNameEnabled: boolean;
  idleName: string;
  nameTemplate: string;
}

export interface GamesHubPanelState {
  channelId: string | null;
  messageId: string | null;
  signature: string | null;
}

export interface GamesHubNameState {
  channelId: string | null;
  originalName: string | null;
}

export interface GamesHubConfig {
  guildId: string;
  settings: GamesHubSettings;
  panel: GamesHubPanelState;
  names: GamesHubNameState;
}

export const DEFAULT_GAMES_HUB_SETTINGS: GamesHubSettings = {
  channelId: null,
  midnightCleanupEnabled: true,
  dynamicNameEnabled: true,
  idleName: '',
  nameTemplate: '🕹️・{jeu}-{progression}',
};

export const EMPTY_GAMES_HUB_PANEL: GamesHubPanelState = { channelId: null, messageId: null, signature: null };

export const EMPTY_GAMES_HUB_NAMES: GamesHubNameState = { channelId: null, originalName: null };

export type HubGame = 'bingo' | 'justePrix' | 'avalanche' | 'enigme';

export const HUB_GAME_LABELS: Record<HubGame, string> = {
  bingo: '🎯 Bingo',
  justePrix: '💰 Juste Prix',
  avalanche: "🏔️ L'Avalanche",
  enigme: '🧩 Énigme',
};

export const NOTIF_GAMES = ['quiz', 'bingo', 'justePrix', 'avalanche', 'enigme'] as const;
export type NotifGame = (typeof NOTIF_GAMES)[number];

export const NOTIF_GAME_LABELS: Record<NotifGame, string> = {
  quiz: '❓ Quiz du jour',
  bingo: '🎯 Bingo',
  justePrix: '💰 Juste Prix',
  avalanche: "🏔️ L'Avalanche",
  enigme: '🧩 Énigme',
};

export type NotificationRoles = Record<NotifGame, string | null>;

export interface HubResult {
  game: HubGame;
  userId: string;
  rank: number;
  at: Date;
}

export interface ActiveHubGame {
  game: HubGame;
  startedAt: Date | null;
}

export interface RevealedQuizQuestion {
  id: string;
  question: string;
  choices: string[];
  answer: number;
  explanation: string | null;
  theme?: string;
  subtheme?: string;
}

export interface RevealedQuiz {
  revealedAt: Date;
  questions: RevealedQuizQuestion[];
  /** questionId → premier à avoir bien répondu. */
  firstCorrect: Record<string, string>;
  /** Session du quiz : sans elle, pas de bouton de signalement. */
  sessionId?: string | null;
}

export interface HubQuizState {
  enabled: boolean;
  /** Vrai tant que le quiz du jour attend sa révélation. */
  running: boolean;
  postHour: number;
  revealHour: number;
  lastRevealed: RevealedQuiz | null;
}

export type HubLiveGame =
  | { game: 'bingo'; played: number; total: number }
  | { game: 'avalanche'; phase: 'registration'; players: number }
  | { game: 'avalanche'; phase: 'elimination'; survivors: number; players: number }
  | { game: 'justePrix'; players: number }
  | { game: 'enigme'; solvers: number };

export interface HubUpcomingGame {
  game: HubGame;
  at: Date;
}

export interface HubActivity {
  live: HubLiveGame[];
  upcoming: HubUpcomingGame[];
}
