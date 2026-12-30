import { hashSeed } from '../rng';
import { runToEnd } from '../stepwise';
import type { ArenaMatch, FormatConfig, Side } from './format.types';
import { drawFormat, resolvingStep, stepCount, type PlaySeries, type SeriesResult } from './tournament';

export const entrantIds = (count: number) => Array.from({ length: count }, (_, index) => `p${index + 1}`);

const strength = (id: string) => -Number(id.slice(1));

function series(match: ArenaMatch, winner: Side, margin: number): SeriesResult<string> {
  const needed = Math.ceil(match.bestOf / 2);
  const loserWins = Math.min(needed - 1, margin);
  const wins: [number, number] = winner === 'a' ? [needed, loserWins] : [loserWins, needed];
  const games = Array.from({ length: needed + loserWins }, (_, index) => ({ index, score: [1, 0] as [number, number], overtime: false }));
  return { wins, winner, games, replays: [`${match.id}:${match.a}-${match.b}`] };
}

export const randomPlay =
  (salt: string): PlaySeries<string> =>
  function* (match) {
    const hash = hashSeed(salt, match.id, match.a, match.b);
    return series(match, hash % 2 === 0 ? 'a' : 'b', hash % 3);
  };

export const favouritePlay: PlaySeries<string> = function* (match) {
  return series(match, strength(match.a) > strength(match.b) ? 'a' : 'b', 1);
};

export interface PlayedTournament {
  matches: ArenaMatch[];
  stepsPlayed: number;
  history: ArenaMatch[][];
}

export function playTournament(format: FormatConfig, entrants: readonly string[], play: PlaySeries<string>): PlayedTournament {
  let matches = drawFormat(format, entrants);
  const steps = stepCount({ format, entrants });
  const history: ArenaMatch[][] = [];
  for (let step = 0; step < steps; step++) {
    matches = runToEnd(resolvingStep({ format, entrants, matches }, step, play)).matches;
    history.push(matches);
  }
  return { matches, stepsPlayed: steps, history };
}
