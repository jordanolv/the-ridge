import { revealKey } from '../../../../../../src/features/arena/arena.ports';
import { DEFAULT_MATCH_HOURS, DEFAULT_REWARDS } from '../../../../../../src/features/arena/arena.rules';
import type { ArenaEntrant } from '../../../../../../src/features/arena/discipline';
import type { FormatConfig } from '../../../../../../src/features/arena/formats/format.types';
import { plannedStepCount, planFormat } from '../../../../../../src/features/arena/formats/phases';
import { drawFormat } from '../../../../../../src/features/arena/formats/tournament';
import { ENGINE_VERSION } from '../../../../../../src/features/arena/modules/rocket-league/engine/match-engine';
import { rocketLeague } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.module';
import { ARCHETYPES, DEFAULT_SETTINGS } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.rules';
import type { KickoffCar, KickoffProfile, KickoffSettings } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import { ArenaPlayerService } from '../../../../../../src/features/arena/services/arena-player.service';
import { drawEntrants, playEditionStep } from '../../../../../../src/features/arena/services/arena-simulation';
import { runYielding } from '../../../../../../src/features/arena/stepwise';
import { MemoryEditionStore, MemoryProfileStore, MemoryViewerStore } from '../../../../../../src/features/arena/testing/arena-memory-stores';
import type { ArenaPreviewVariant } from '../../../../lib/arena-preview';
import { SAMPLE_HOME } from '../../../../lib/sample';

const DAY = 24 * 3600_000;
const SWISS_AND_TWO_PLAYOFF_STEPS = 7;
const FIVE_LEAGUE_DAYS = 5;
const LEAGUE_SIZE = 8;
const LEAGUE_FORMAT: FormatConfig = {
  phases: [
    { kind: 'league', legs: 1, qualifiers: 4, bestOf: 1 },
    { kind: 'double-elimination', bestOf: 1, grandFinalReset: true },
  ],
  tiebreaks: ['head-to-head', 'game-diff'],
};
const ALL_STEPS = Number.POSITIVE_INFINITY;
const PAST_EDITION_ENGINE = 2;

const SAMPLE_MEMBERS: { id: string; name: string; archetype: number; car: KickoffCar }[] = [
  { id: '1', name: 'Lucas', archetype: 0, car: { body: 'octane', primary: '#fb923c', accent: '#1e293b', decal: 'stripes' } },
  { id: '2', name: 'Emma', archetype: 1, car: { body: 'plank', primary: '#c084fc', accent: '#f8fafc', decal: 'none' } },
  { id: '3', name: 'Inès', archetype: 3, car: { body: 'merc', primary: '#34d399', accent: '#1e293b', decal: 'checker' } },
  { id: '4', name: 'Hugo', archetype: 2, car: { body: 'dominus', primary: '#f87171', accent: '#facc15', decal: 'flames' } },
  { id: '5', name: 'Léa', archetype: 4, car: { body: 'breakout', primary: '#facc15', accent: '#1e293b', decal: 'wave' } },
  { id: '6', name: 'Noah', archetype: 0, car: { body: 'hybrid', primary: '#818cf8', accent: '#22d3ee', decal: 'number' } },
];

const ME = SAMPLE_HOME.user;
const MY_PROFILE: KickoffProfile = { stats: ARCHETYPES[0].stats, car: { body: 'fennec', primary: '#22d3ee', accent: '#f8fafc', decal: 'flames' } };

type Store = MemoryEditionStore<KickoffSettings, KickoffProfile>;

function sampleEntrants(): ArenaEntrant<KickoffProfile>[] {
  return [
    { id: ME.id, name: ME.displayName, isBot: false, profile: MY_PROFILE },
    ...SAMPLE_MEMBERS.map(member => ({ id: member.id, name: member.name, isBot: false, profile: { stats: ARCHETYPES[member.archetype].stats, car: member.car } })),
  ];
}

interface EditionShape {
  size: number;
  format: FormatConfig;
}

async function runEdition(
  editions: Store,
  startsAt: Date,
  registrations: ArenaEntrant<KickoffProfile>[],
  played: number,
  now: Date,
  engineVersion = ENGINE_VERSION,
  { size, format }: EditionShape = rocketLeague.defaults,
): Promise<string> {
  const created = await editions.create({
    discipline: rocketLeague.id,
    status: 'registration',
    startsAt,
    size,
    fillBots: true,
    matchHours: DEFAULT_MATCH_HOURS,
    format,
    settings: DEFAULT_SETTINGS,
    rewards: DEFAULT_REWARDS,
    registrations,
    entrants: [],
    matches: [],
    rounds: [],
    awardsAt: null,
    rewardsPaidAt: null,
    finishedAt: null,
    createdAt: new Date(startsAt.getTime() - 3 * DAY),
    engineVersion,
  });
  if (played === 0) return created.id;

  const entrants = drawEntrants(created, rocketLeague);
  const steps = plannedStepCount(planFormat(format, size));
  const perDay = DEFAULT_MATCH_HOURS.length;
  const rounds = Array.from({ length: steps }, (_, index) => {
    const resolvesAt = new Date(startsAt.getTime() + (1 + Math.floor(index / perDay)) * DAY);
    resolvesAt.setHours(DEFAULT_MATCH_HOURS[index % perDay], 0, 0, 0);
    return { index, resolvesAt, resolved: false };
  });
  let edition = { ...created, status: 'running' as const, entrants, matches: drawFormat(format, entrants.map(entrant => entrant.id)), rounds };
  const count = Math.min(played, steps);
  for (let step = 0; step < count; step++) {
    const result = await runYielding(playEditionStep(edition, rocketLeague, step));
    await editions.saveGames(created.id, result.played);
    edition = { ...edition, matches: result.matches, rounds: edition.rounds.map(round => (round.index === step ? { ...round, resolved: true } : round)) };
  }
  const finished = count === steps;
  const endsAt = new Date(rounds[steps - 1].resolvesAt.getTime() + DAY);
  await editions.save({
    ...edition,
    status: finished ? 'finished' : 'running',
    awardsAt: endsAt,
    rewardsPaidAt: finished ? now : null,
    finishedAt: finished ? endsAt : null,
  });
  return created.id;
}

export async function createRocketLeaguePreview(variant: ArenaPreviewVariant, now = new Date()): Promise<ArenaPlayerService<KickoffProfile, KickoffSettings>> {
  const editions: Store = new MemoryEditionStore();
  const profiles = new MemoryProfileStore<KickoffProfile>();
  const viewers = new MemoryViewerStore();
  const registrations = sampleEntrants();

  await profiles.save(ME.id, { name: ME.displayName, profile: MY_PROFILE, updatedAt: now.toISOString() });

  if (variant !== 'en-cours') await runEdition(editions, new Date(now.getTime() - 11 * DAY), registrations, ALL_STEPS, now, PAST_EDITION_ENGINE);

  if (variant === 'inscriptions') {
    await runEdition(editions, new Date(now.getTime() + 2 * DAY), registrations.slice(1), 0, now);
  } else if (variant === 'ligue') {
    await runEdition(editions, new Date(now.getTime() - 3.4 * DAY), registrations, FIVE_LEAGUE_DAYS, now, ENGINE_VERSION, { size: LEAGUE_SIZE, format: LEAGUE_FORMAT });
  } else {
    const played = variant === 'terminee' ? ALL_STEPS : SWISS_AND_TWO_PLAYOFF_STEPS;
    const editionId = await runEdition(editions, new Date(now.getTime() - 2.4 * DAY), registrations, played, now);
    const firstRound = (await editions.byId(editionId))!.matches.filter(match => match.stage === 'swiss' && match.round === 0);
    await viewers.reveal(ME.id, firstRound.slice(0, 3).map(match => revealKey(editionId, match.id)));
  }
  return new ArenaPlayerService({ discipline: rocketLeague, editions, profiles, viewers, now: () => now });
}
