import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ArenaGameStatsRow } from './arena.ports';
import type { ArenaEditionView, ArenaEntrantView, ArenaHallEntry, ArenaLeaderboards, ArenaMatchView, ArenaSlotView } from './arena.types';
import { findDiscipline, storedIds } from './disciplines';
import { toEditionRecord, type StoredEdition } from './legacy';
import { rocketLeague } from './modules/rocket-league/rocket-league.module';
import type { KickoffProfile } from './modules/rocket-league/rocket-league.types';
import { awardsOf } from './services/arena-lifecycle.service';
import { editionView, hallEntry, leaderboards, matchTitle, scheduleView, type Viewer } from './services/arena-view';
import { disciplineHarness } from './testing/arena-fakes';
import fixtures from './testing/fixtures/legacy-editions.json';

interface Fixture {
  key: string;
  doc: StoredEdition;
  continued: Record<string, unknown>[] | null;
  gameStats: ArenaGameStatsRow[];
  expected: {
    viewers: Record<string, { revealed: string[]; edition: unknown; leaderboards: unknown; hall: unknown }>;
    schedule: unknown;
    titles: Record<string, string>;
    awards: Record<string, unknown>[];
  };
}

const FIXTURES = fixtures as unknown as Fixture[];
const ME = '100000000000000001';

type Entrant = ArenaEntrantView<KickoffProfile>;
const who = (entrant: Entrant | null) => (entrant ? `${entrant.id}${entrant.isMe ? '*' : ''}` : null);
const slot = (value: ArenaSlotView<KickoffProfile>) => (value.kind === 'entrant' ? `entrant:${who(value.entrant)}` : `${value.kind}:${value.from}`);
const projectMatch = ({ phase: _phase, bye: _bye, ...match }: ArenaMatchView<KickoffProfile>) => ({ ...match, a: slot(match.a), b: slot(match.b) });

function projectEdition(view: ArenaEditionView<KickoffProfile>) {
  const sections = view.phases.flatMap(phase => phase.sections);
  return {
    id: view.id,
    number: view.number,
    status: view.status,
    startsAt: view.startsAt,
    rewards: view.rewards,
    entrants: view.entrants.map(entrant => [entrant.id, entrant.name, entrant.isBot, entrant.isMe, entrant.profile.car.body, entrant.profile.car.decal, entrant.profile.stats]),
    schedule: view.schedule,
    nextEventAt: view.nextEventAt,
    awardsAt: view.awardsAt,
    rounds: sections.flatMap(section => section.rounds).map(round => ({ ...round, matches: round.matches.map(projectMatch) })),
    standings: sections.flatMap(section => section.standings ?? []).map(standing => [who(standing.entrant), standing.wins, standing.losses, standing.status, standing.behind]),
  };
}

function projectBoards(boards: ArenaLeaderboards<KickoffProfile>) {
  const rows = (key: string) => boards.boards.find(board => board.key === key)!.rows.map(row => [who(row.entrant), row.value]);
  return {
    scope: boards.scope,
    podium: Object.fromEntries(Object.entries(boards.podium).map(([place, entrant]) => [place, who(entrant)])),
    goals: rows('goals'),
    demos: rows('demos'),
    saves: rows('saves'),
  };
}

const projectHall = (entry: ArenaHallEntry<KickoffProfile> | null) => (entry ? { ...entry, champion: who(entry.champion), finalist: who(entry.finalist) } : null);
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value));

for (const fixture of FIXTURES) {
  test(`édition d’avant l’Arène relue à l’identique : ${fixture.key}`, () => {
    const record = toEditionRecord(fixture.doc, rocketLeague);
    assert.equal(record.fillBots, true);
    assert.equal(record.discipline, 'rocket-league');
    for (const [name, expected] of Object.entries(fixture.expected.viewers)) {
      const viewer: Viewer = { userId: ME, antiSpoiler: name !== 'off', revealed: new Set(expected.revealed) };
      assert.deepEqual(json(projectEdition(editionView(record, rocketLeague, viewer))), expected.edition, `vue ${name}`);
      assert.deepEqual(json(projectBoards(leaderboards(record, rocketLeague, fixture.gameStats, viewer))), expected.leaderboards, `classements ${name}`);
      assert.deepEqual(json(projectHall(hallEntry(record, viewer))), expected.hall, `Hall of Fame ${name}`);
    }
    assert.deepEqual(json(scheduleView(record)), fixture.expected.schedule);
    assert.deepEqual(Object.fromEntries(record.matches.map(match => [match.id, matchTitle(record, match)])), fixture.expected.titles);
    const awards = fixture.doc.status === 'registration' ? [] : awardsOf(record, rocketLeague).map(({ discipline: _id, disciplineName: _name, ...award }) => award);
    assert.deepEqual(awards, fixture.expected.awards);
  });
}

test('une édition en cours d’avant l’Arène se termine exactement comme avec l’ancien moteur', async () => {
  const fixture = FIXTURES.find(candidate => candidate.continued)!;
  const harness = disciplineHarness({ discipline: rocketLeague, start: new Date('2026-11-20T00:00:00Z') });
  harness.editions.editions.push(toEditionRecord(fixture.doc, rocketLeague));
  for (let i = 0; i < 12 && (await harness.editions.active())?.status === 'running'; i++) await harness.lifecycle.forceNext();
  const finished = (await harness.editions.byId(String(fixture.doc._id)))!;
  assert.equal(finished.status, 'awards');
  assert.equal(finished.matches.length, fixture.continued!.length);
  for (const old of fixture.continued!) {
    const match = finished.matches.find(candidate => candidate.id === old.id) as unknown as Record<string, unknown>;
    assert.deepEqual(json(Object.fromEntries(Object.keys(old).map(key => [key, match[key]]))), old, `match ${String(old.id)}`);
  }
});

test('l’ancien id de discipline et l’absence d’id désignent Rocket League', () => {
  assert.equal(findDiscipline('kickoff'), rocketLeague);
  assert.equal(findDiscipline(null), rocketLeague);
  assert.equal(findDiscipline('rocket-league'), rocketLeague);
  assert.equal(findDiscipline('mma'), null);
  assert.deepEqual(storedIds(rocketLeague), ['rocket-league', 'kickoff', null]);
});
