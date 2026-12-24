import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawEdition, resolveStep, stepCount as legacyStepCount } from '../../kickoff/bracket/tournament';
import { playSeries } from '../../kickoff/engine/match-engine';
import { ARCHETYPES, DEFAULT_CAR, DEFAULT_FORMAT } from '../../kickoff/kickoff.rules';
import type { KickoffEntrant } from '../../kickoff/bracket/bracket';
import { hashSeed } from '../rng';
import { runToEnd } from '../stepwise';
import type { ArenaMatch, FormatConfig } from './format.types';
import { drawFormat, resolvingStep, stepCount, type PlaySeries } from './tournament';

const SCRIPTED_ENGINE = 2;
const human = (id: string): KickoffEntrant => ({ id, name: `Joueur ${id}`, isBot: false, stats: ARCHETYPES[Number(id) % ARCHETYPES.length].stats, car: DEFAULT_CAR });

const withoutArenaFields = (matches: readonly ArenaMatch[]) => matches.map(({ phase: _phase, seeds: _seeds, ...rest }) => JSON.parse(JSON.stringify(rest)));
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

function scriptedPlay(editionId: string, entrants: readonly KickoffEntrant[]): PlaySeries<unknown> {
  const byId = new Map(entrants.map(entrant => [entrant.id, entrant]));
  return function* (match) {
    const series = yield* playSeries(hashSeed(editionId, match.id), match.bestOf, byId.get(match.a)!, byId.get(match.b)!, SCRIPTED_ENGINE, 300);
    return { ...series, games: series.games.map(game => ({ index: game.index, score: game.score, overtime: game.overtime })), replays: series.games };
  };
}

for (const [editionId, size, humans, grandFinalReset] of [
  ['edition-16-a', 16, 3, true],
  ['edition-16-b', 16, 9, true],
  ['edition-8-a', 8, 1, true],
  ['edition-8-b', 8, 5, false],
] as const) {
  test(`parité Kickoff (${editionId}) : le moteur de formats rejoue un Swiss + double élimination à l’identique`, () => {
    const config = { ...DEFAULT_FORMAT, bracketSize: size, grandFinalReset, gameSeconds: 300 as const };
    let legacy = drawEdition(editionId, Array.from({ length: humans }, (_, index) => human(String(index + 1))), 'swiss', config);
    const format: FormatConfig = {
      phases: [
        { kind: 'swiss', wins: 3, qualifiers: size / 2, bestOf: config.swissBestOf },
        { kind: 'double-elimination', bestOf: config.bracketBestOf, grandFinalReset },
      ],
      tiebreaks: ['game-diff'],
    };
    const entrants = legacy.entrants.map(entrant => entrant.id);
    const play = scriptedPlay(editionId, legacy.entrants);
    let matches = drawFormat(format, entrants);
    assert.deepEqual(withoutArenaFields(matches), plain(legacy.matches));
    assert.equal(stepCount({ format, entrants }), legacyStepCount(legacy.matches));
    for (let step = 0; step < legacyStepCount(legacy.matches); step++) {
      legacy = resolveStep(editionId, legacy, step, SCRIPTED_ENGINE, 300).tournament;
      matches = runToEnd(resolvingStep({ format, entrants, matches }, step, play)).matches;
      assert.deepEqual(withoutArenaFields(matches), plain(legacy.matches), `passage ${step}`);
    }
  });
}

test('parité Kickoff V1 : l’élimination directe d’avant le Swiss se rejoue à l’identique, 32 compris', () => {
  for (const size of [8, 32] as const) {
    const editionId = `legacy-${size}`;
    const config = { ...DEFAULT_FORMAT, bracketSize: size, gameSeconds: 300 as const };
    let legacy = drawEdition(editionId, Array.from({ length: 5 }, (_, index) => human(String(index + 1))), 'single', config);
    const format: FormatConfig = { phases: [{ kind: 'single-elimination', bestOf: 3, finalBestOf: 5 }], tiebreaks: [] };
    const entrants = legacy.entrants.map(entrant => entrant.id);
    const play = scriptedPlay(editionId, legacy.entrants);
    let matches = drawFormat(format, entrants);
    assert.deepEqual(withoutArenaFields(matches), plain(legacy.matches));
    for (let step = 0; step < legacyStepCount(legacy.matches); step++) {
      legacy = resolveStep(editionId, legacy, step, SCRIPTED_ENGINE, 300).tournament;
      matches = runToEnd(resolvingStep({ format, entrants, matches }, step, play)).matches;
      assert.deepEqual(withoutArenaFields(matches), plain(legacy.matches), `passage ${step}`);
    }
  }
});
