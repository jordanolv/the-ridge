export interface OverlayMember {
  name: string;
  avatar: string | null;
}

export interface VoicePresenceChannel {
  name: string;
  members: OverlayMember[];
}

export interface VoicePresence {
  total: number;
  channels: VoicePresenceChannel[];
  updatedAt: string;
}

export type VoiceCount = Pick<VoicePresence, 'total' | 'updatedAt'>;

export interface LeaderboardEntry extends OverlayMember {
  rank: number;
  points: number;
}

export interface LeaderboardCard {
  period: string;
  entries: LeaderboardEntry[];
}

export interface RocketLeagueRow extends OverlayMember {
  rank: string;
  mmr: number;
}

export interface RocketLeaguePlaylist {
  label: string;
  rows: RocketLeagueRow[];
}

export interface RocketLeagueTournament {
  name: string;
  format: string;
  when: string;
  open: boolean;
  status: string;
  estimated: boolean;
  registeredCount: number;
  registered: OverlayMember[];
  secondChance: string | null;
}

export interface RocketLeagueCard {
  linkedCount: number;
  playlists: RocketLeaguePlaylist[];
  updated: string | null;
  tournaments: RocketLeagueTournament[] | null;
}

export interface NextParty {
  name: string;
  game: string;
  when: string;
  live: boolean;
  slotsLeft: number | null;
  participantCount: number;
  participants: OverlayMember[];
}

export interface NextPartyCard {
  party: NextParty | null;
}

export interface ChallengeSummary {
  title: string;
  goal: string;
  streak: number;
  doneToday: boolean;
  completed: boolean;
  nextMilestone: string | null;
}

export interface ChallengesCard {
  challenges: ChallengeSummary[];
}

export type GameState = 'live' | 'upcoming' | 'idle';

export interface GameStatus {
  name: string;
  state: GameState;
  detail: string | null;
}

export interface GamesCard {
  games: GameStatus[];
}

export type CardSection<T> = { status: 'ok'; data: T } | { status: 'disabled' } | { status: 'error' };

export interface OverlayCards {
  leaderboard: CardSection<LeaderboardCard>;
  rocketLeague: CardSection<RocketLeagueCard>;
  nextParty: CardSection<NextPartyCard>;
  challenges: CardSection<ChallengesCard>;
  games: CardSection<GamesCard>;
  updatedAt: string;
}
