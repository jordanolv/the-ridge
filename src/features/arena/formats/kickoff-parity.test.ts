import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runToEnd } from '../stepwise';
import parity from '../testing/fixtures/kickoff-format-parity.json';
import type { ArenaMatch, FormatConfig, GameSummary, Side } from './format.types';
import { drawFormat, resolvingStep, stepCount, type PlaySeries } from './tournament';

interface LegacyMatch {
  id: string;
  wins: [number, number] | null;
  winner: Side | null;
  games: GameSummary[];
}

interface ParityCase {
  name: string;
  format: FormatConfig;
  entrants: string[];
  steps: number;
  deltas: LegacyMatch[][];
}

const CASES = parity as unknown as ParityCase[];

const withoutArenaFields = (matches: readonly ArenaMatch[]) => matches.map(({ phase: _phase, seeds: _seeds, ...rest }) => JSON.parse(JSON.stringify(rest)));

function legacySnapshots(deltas: readonly LegacyMatch[][]): LegacyMatch[][] {
  let state: LegacyMatch[] = [];
  return deltas.map(changed => {
    state = [...state];
    for (const match of changed) {
      const index = state.findIndex(candidate => candidate.id === match.id);
      if (index === -1) state.push(match);
      else state[index] = match;
    }
    return state;
  });
}

function frozenPlay(final: readonly LegacyMatch[]): PlaySeries<never> {
  const results = new Map(final.map(match => [match.id, match]));
  return function* (match) {
    const played = results.get(match.id);
    if (!played?.wins || !played.winner) throw new Error(`${match.id} n’a pas été joué par l’ancien moteur`);
    return { wins: played.wins, winner: played.winner, games: played.games, replays: [] };
  };
}

for (const parityCase of CASES) {
  test(`parité Kickoff (${parityCase.name}) : le moteur de formats rejoue l’édition figée par l’ancien moteur à l’identique`, () => {
    const { format, entrants } = parityCase;
    const snapshots = legacySnapshots(parityCase.deltas);
    const play = frozenPlay(snapshots[snapshots.length - 1]);
    let matches = drawFormat(format, entrants);
    assert.deepEqual(withoutArenaFields(matches), snapshots[0]);
    assert.equal(stepCount({ format, entrants }), parityCase.steps);
    for (let step = 0; step < parityCase.steps; step++) {
      matches = runToEnd(resolvingStep({ format, entrants, matches }, step, play)).matches;
      assert.deepEqual(withoutArenaFields(matches), snapshots[step + 1], `passage ${step}`);
    }
  });
}
