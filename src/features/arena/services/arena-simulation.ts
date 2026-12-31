import type { ArenaEditionRecord, PlayedGame } from '../arena.ports';
import type { ArenaDiscipline, ArenaEntrant } from '../discipline';
import type { ArenaMatch } from '../formats/format.types';
import { resolvingStep, type PlaySeries } from '../formats/tournament';
import { createRng, hashSeed, shuffled } from '../rng';
import type { Stepwise } from '../stepwise';
import { tournamentOf } from './arena-view';

export function drawEntrants<Profile>(edition: Pick<ArenaEditionRecord<unknown, Profile>, 'id' | 'size' | 'fillBots' | 'registrations'>, discipline: Pick<ArenaDiscipline<Profile>, 'makeBots'>): ArenaEntrant<Profile>[] {
  if (edition.registrations.length > edition.size) throw new Error(`${edition.registrations.length} inscrits pour un tournoi de ${edition.size}`);
  const rng = createRng(hashSeed(edition.id, 'draw'));
  const humans = shuffled(edition.registrations, rng);
  if (edition.fillBots === false) return humans;
  return [...humans, ...discipline.makeBots(edition.size - edition.registrations.length, rng)];
}

function seriesPlayer<Profile, Settings>(edition: ArenaEditionRecord<Settings, Profile>, discipline: ArenaDiscipline<Profile, Settings>): PlaySeries<PlayedGame['replay']> {
  const entrants = new Map(edition.entrants.map(entrant => [entrant.id, entrant]));
  return function* (match) {
    const context = { bestOf: match.bestOf, version: edition.engineVersion, settings: edition.settings };
    const series = yield* discipline.simulateMatch(hashSeed(edition.id, match.id), [entrants.get(match.a!)!, entrants.get(match.b!)!], context);
    return {
      wins: series.wins,
      winner: series.winner,
      games: series.games.map(game => ({ index: game.index, score: game.score, overtime: game.overtime })),
      replays: series.games,
    };
  };
}

export function playEditionStep<Profile, Settings>(
  edition: ArenaEditionRecord<Settings, Profile>,
  discipline: ArenaDiscipline<Profile, Settings>,
  step: number,
): Stepwise<{ matches: ArenaMatch[]; played: PlayedGame[] }> {
  return resolvingStep(tournamentOf(edition), step, seriesPlayer(edition, discipline));
}
