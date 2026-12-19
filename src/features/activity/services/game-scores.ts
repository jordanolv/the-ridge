import type { GameScore } from '../activity.types';
import type { DailyGameId } from '../games.types';

interface Score {
  wins?: number;
  losses?: number;
  attempts?: number;
}

type ArcadeScores = Partial<Record<string, Score>>;

interface GameLabel<T extends string> {
  id: T;
  label: string;
  emoji: string;
}

const DUEL_GAMES: GameLabel<string>[] = [
  { id: 'shifumi', label: 'Shifumi', emoji: '✊' },
  { id: 'puissance4', label: 'Puissance 4', emoji: '🔴' },
  { id: 'morpion', label: 'Morpion', emoji: '⭕' },
  { id: 'battle', label: 'Battle', emoji: '⚔️' },
];

export const SERVER_GAMES: GameLabel<DailyGameId>[] = [
  { id: 'bingo', label: 'Bingo', emoji: '🎯' },
  { id: 'justePrix', label: 'Juste Prix', emoji: '💰' },
  { id: 'avalanche', label: 'Avalanche', emoji: '🏔️' },
  { id: 'enigme', label: 'Énigme', emoji: '🧩' },
];

export function gameScores(arcade: object | undefined): GameScore[] {
  const scores = arcade as ArcadeScores | undefined;
  const duels = DUEL_GAMES.map(game => {
    const score = scores?.[game.id];
    return { ...game, wins: score?.wins ?? 0, played: (score?.wins ?? 0) + (score?.losses ?? 0) };
  });
  const servers = SERVER_GAMES.map(game => {
    const score = scores?.[game.id];
    return { ...game, wins: score?.wins ?? 0, played: score?.attempts ?? 0 };
  });
  return [...duels, ...servers];
}
