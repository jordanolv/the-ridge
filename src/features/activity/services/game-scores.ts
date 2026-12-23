import type { GameScore } from '../activity.types';

interface Score {
  wins?: number;
  losses?: number;
  attempts?: number;
}

type ArcadeScores = Partial<Record<string, Score>>;

interface GameLabel {
  id: string;
  label: string;
  emoji: string;
}

const DUEL_GAMES: GameLabel[] = [
  { id: 'shifumi', label: 'Shifumi', emoji: '✊' },
  { id: 'puissance4', label: 'Puissance 4', emoji: '🔴' },
  { id: 'morpion', label: 'Morpion', emoji: '⭕' },
  { id: 'battle', label: 'Battle', emoji: '⚔️' },
];

const SERVER_GAMES: GameLabel[] = [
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
