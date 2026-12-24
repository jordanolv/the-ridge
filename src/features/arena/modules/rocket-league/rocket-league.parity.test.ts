import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_REWARDS } from '../../arena.rules';
import { legacyStructure } from '../../legacy';
import { disciplineHarness } from '../../testing/arena-fakes';
import parity from '../../testing/fixtures/format-parity.json';
import { rocketLeague } from './rocket-league.module';
import type { KickoffProfile, KickoffSettings } from './rocket-league.types';

interface ParitySetup {
  editionId: string;
  format: 'swiss' | 'single';
  config: Record<string, unknown>;
  humans: { id: string; name: string; isBot: boolean; stats: KickoffProfile['stats']; car: KickoffProfile['car'] }[];
  entrants: string[];
  matches: Record<string, unknown>[];
}

const json = <T>(value: T): T => JSON.parse(JSON.stringify(value));

for (const setup of parity as unknown as ParitySetup[]) {
  test(`tirage et matchs identiques à l’ancien moteur Kickoff : ${setup.editionId}`, async () => {
    const harness = disciplineHarness<KickoffProfile, KickoffSettings>({ discipline: rocketLeague, start: new Date('2026-12-24T10:00:00Z') });
    const { size, matchHours, format } = legacyStructure({ format: setup.format, config: setup.config });
    harness.editions.editions.push({
      id: setup.editionId,
      discipline: rocketLeague.id,
      number: 1,
      status: 'registration',
      startsAt: new Date('2026-12-24T09:00:00Z'),
      size,
      matchHours,
      format,
      settings: { gameSeconds: 300 },
      rewards: DEFAULT_REWARDS,
      registrations: setup.humans.map(({ stats, car, ...human }) => ({ ...human, profile: { stats, car } })),
      entrants: [],
      matches: [],
      rounds: [],
      awardsAt: null,
      rewardsPaidAt: null,
      finishedAt: null,
      createdAt: new Date('2026-12-20T10:00:00Z'),
      engineVersion: 2,
      revision: 0,
    });
    for (let i = 0; i < 20 && (await harness.editions.active())?.status !== 'awards'; i++) await harness.lifecycle.forceNext();
    const edition = (await harness.editions.byId(setup.editionId))!;
    assert.deepEqual(
      edition.entrants.map(entrant => entrant.id),
      setup.entrants,
    );
    assert.equal(edition.matches.length, setup.matches.length);
    for (const old of setup.matches) {
      const match = edition.matches.find(candidate => candidate.id === old.id) as unknown as Record<string, unknown>;
      assert.deepEqual(json(Object.fromEntries(Object.keys(old).map(key => [key, match[key]]))), old, `match ${String(old.id)}`);
    }
  });
}
