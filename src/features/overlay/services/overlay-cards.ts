import type {
  ChallengeSummary,
  ChallengesCard,
  GameStatus,
  GamesCard,
  LeaderboardCard,
  NextPartyCard,
  OverlayMember,
  RocketLeagueCard,
  RocketLeagueTournament,
} from '../overlay.types';
import { ago, parisDayKey, parisTime, parisWhen, plural } from './overlay-labels';

export const CARD_ROWS = 5;
const CHALLENGE_ROWS = 3;

export type MemberLookup = (discordId: string, storedName?: string) => OverlayMember;

export interface ActivityScore {
  discordId: string;
  name: string;
  points: number;
}

export function leaderboardCard(scores: ActivityScore[], member: MemberLookup): LeaderboardCard {
  const entries = scores
    .filter(score => score.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, CARD_ROWS)
    .map((score, index) => ({ rank: index + 1, points: Math.floor(score.points), ...member(score.discordId, score.name) }));
  return { period: 'Cette semaine', entries };
}

export interface RankedPlaylistSource {
  label: string;
  rows: { discordId: string; rank: string; mmr: number; takenAtS: number }[];
}

export interface TournamentSource {
  title: string;
  teamSize: number;
  startTime: number;
  secondChanceTime: number | null;
  estimated: boolean;
  participants: string[];
  secondChanceParticipants: string[];
}

export const TOURNAMENTS_SHOWN = 3;

const fromEpoch = (seconds: number) => new Date(seconds * 1000);

export function upcomingTournaments(tournaments: TournamentSource[], now: Date): TournamentSource[] {
  const nowS = now.getTime() / 1000;
  return tournaments
    .filter(tournament => Math.max(tournament.startTime, tournament.secondChanceTime ?? 0) > nowS)
    .sort((a, b) => a.startTime - b.startTime)
    .slice(0, TOURNAMENTS_SHOWN);
}

function tournamentCard(tournament: TournamentSource, member: MemberLookup, now: Date): RocketLeagueTournament {
  const open = tournament.startTime > now.getTime() / 1000;
  const secondChance = tournament.secondChanceTime === null ? null : parisTime(fromEpoch(tournament.secondChanceTime));
  return {
    name: tournament.title,
    format: `${tournament.teamSize}v${tournament.teamSize}`,
    when: parisWhen(fromEpoch(tournament.startTime), now),
    open,
    status: open ? 'Inscriptions ouvertes' : `Commencé · seconde chance à ${secondChance}`,
    estimated: tournament.estimated,
    registeredCount: tournament.participants.length,
    registered: tournament.participants.slice(0, CARD_ROWS).map(id => member(id)),
    secondChance:
      secondChance === null
        ? null
        : `Seconde chance ${secondChance} · ${plural(tournament.secondChanceParticipants.length, 'inscrit', 'inscrits')}`,
  };
}

export function rocketLeagueCard(
  linkedCount: number,
  playlists: RankedPlaylistSource[],
  tournaments: TournamentSource[] | null,
  member: MemberLookup,
  now: Date,
): RocketLeagueCard {
  const shown = playlists.map(playlist => ({ ...playlist, rows: playlist.rows.slice(0, CARD_ROWS) }));
  const oldestS = Math.min(...shown.flatMap(playlist => playlist.rows.map(row => row.takenAtS)));
  return {
    linkedCount,
    playlists: shown.map(playlist => ({
      label: playlist.label,
      rows: playlist.rows.map(row => ({ rank: row.rank, mmr: row.mmr, ...member(row.discordId) })),
    })),
    updated: Number.isFinite(oldestS) ? `Relevé ${ago(oldestS * 1000, now.getTime())}` : null,
    tournaments: tournaments && upcomingTournaments(tournaments, now).map(tournament => tournamentCard(tournament, member, now)),
  };
}

export interface PartySource {
  name: string;
  game: string;
  dateTime: Date;
  maxSlots: number;
  participants: string[];
  status: 'pending' | 'started';
}

const byDate = (a: PartySource, b: PartySource) => a.dateTime.getTime() - b.dateTime.getTime();

export function nextPartyCard(events: PartySource[], member: MemberLookup, now: Date): NextPartyCard {
  const live = events.filter(event => event.status === 'started').sort(byDate);
  const pending = events.filter(event => event.status === 'pending').sort(byDate);
  const event = live[0] ?? pending[0];
  if (!event) return { party: null };
  const isLive = event.status === 'started';
  return {
    party: {
      name: event.name,
      game: event.game,
      when: isLive ? 'En cours' : parisWhen(event.dateTime, now),
      live: isLive,
      slotsLeft: Math.max(0, event.maxSlots - event.participants.length),
      participantCount: event.participants.length,
      participants: event.participants.slice(0, CARD_ROWS).map(id => member(id)),
    },
  };
}

export interface ChallengeSource {
  title: string;
  unit: string;
  status: string;
  currentTarget: number;
  finalTarget: number | null;
  streak: number;
  lastValidatedDay: string | null;
  completedDay: string | null;
  nextMilestone: number | null;
}

function challengeGoal(challenge: ChallengeSource, doneToday: boolean): string {
  if (challenge.completedDay) return `Objectif atteint : ${challenge.finalTarget ?? challenge.currentTarget} ${challenge.unit}`;
  const step = `${doneToday ? 'Demain' : "Aujourd'hui"} : ${challenge.currentTarget} ${challenge.unit}`;
  return challenge.finalTarget === null ? step : `${step} · objectif ${challenge.finalTarget}`;
}

export function challengesCard(challenges: ChallengeSource[], today: string): ChallengesCard {
  const summaries: ChallengeSummary[] = challenges
    .filter(challenge => challenge.status === 'published')
    .slice(0, CHALLENGE_ROWS)
    .map(challenge => ({ challenge, doneToday: challenge.lastValidatedDay === today }))
    .map(({ challenge, doneToday }) => ({
      title: challenge.title,
      goal: challengeGoal(challenge, doneToday),
      streak: challenge.streak,
      doneToday,
      completed: Boolean(challenge.completedDay),
      nextMilestone:
        challenge.nextMilestone === null || challenge.completedDay ? null : `Palier collectif à ${challenge.nextMilestone} ${challenge.unit}`,
    }));
  return { challenges: summaries };
}

export interface QuizSource {
  enabled: boolean;
  activeUntil: Date | null;
  answerCount: number;
}

export type ArcadeGame = 'bingo' | 'justePrix' | 'avalanche' | 'enigme';

export interface ArcadeSource {
  game: ArcadeGame;
  enabled: boolean;
  active: boolean;
  players: number;
  endsAt: Date | null;
  registrationEndsAt: Date | null;
  nextSpawnAt: Date | null;
}

const ARCADE_NAMES: Record<ArcadeGame, string> = {
  bingo: 'Bingo',
  justePrix: 'Juste Prix',
  avalanche: "L'Avalanche",
  enigme: 'Énigme',
};

function quizStatus(quiz: QuizSource, now: Date): GameStatus {
  const live = quiz.activeUntil !== null && quiz.activeUntil.getTime() > now.getTime();
  if (!live) return { name: 'Quiz', state: 'idle', detail: 'Pas de quiz en cours' };
  return { name: 'Quiz', state: 'live', detail: `${plural(quiz.answerCount, 'réponse', 'réponses')} · jusqu'à ${parisTime(quiz.activeUntil!)}` };
}

function liveArcadeDetail(arcade: ArcadeSource, now: Date): string {
  const until = arcade.endsAt ? ` · jusqu'à ${parisTime(arcade.endsAt)}` : '';
  switch (arcade.game) {
    case 'bingo':
      return plural(arcade.players, 'joueur', 'joueurs');
    case 'justePrix':
      return `${plural(arcade.players, 'estimation', 'estimations')}${until}`;
    case 'avalanche':
      return arcade.registrationEndsAt && arcade.registrationEndsAt.getTime() > now.getTime()
        ? `${plural(arcade.players, 'inscrit', 'inscrits')} · inscriptions jusqu'à ${parisTime(arcade.registrationEndsAt)}`
        : `${plural(arcade.players, 'participant', 'participants')} · éliminations en cours`;
    case 'enigme':
      return `${plural(arcade.players, 'a trouvé', 'ont trouvé')}${until}`;
  }
}

function arcadeStatus(arcade: ArcadeSource, now: Date): GameStatus {
  const name = ARCADE_NAMES[arcade.game];
  if (arcade.active) return { name, state: 'live', detail: liveArcadeDetail(arcade, now) };
  const next = arcade.nextSpawnAt;
  if (next && next.getTime() > now.getTime() && parisDayKey(next) === parisDayKey(now)) {
    return { name, state: 'upcoming', detail: `Aujourd'hui à ${parisTime(next)}` };
  }
  return { name, state: 'idle', detail: 'Pas de partie en cours' };
}

export function gamesCard(quiz: QuizSource, arcade: ArcadeSource | null, now: Date): GamesCard {
  const games: GameStatus[] = [];
  if (arcade?.enabled) games.push(arcadeStatus(arcade, now));
  if (quiz.enabled) games.push(quizStatus(quiz, now));
  return { games };
}
