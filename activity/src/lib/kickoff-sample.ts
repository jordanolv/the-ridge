import type { KickoffEntrant } from '../../../src/features/kickoff/bracket/bracket';
import { drawTournament, resolvingStep, stepCount } from '../../../src/features/kickoff/bracket/tournament';
import { runYielding } from '../../../src/features/kickoff/engine/stepwise';
import { ENGINE_VERSION } from '../../../src/features/kickoff/engine/match-engine';
import { revealKey } from '../../../src/features/kickoff/kickoff.ports';
import { ARCHETYPES, DEFAULT_FORMAT, DEFAULT_REWARDS } from '../../../src/features/kickoff/kickoff.rules';
import type { KickoffCar } from '../../../src/features/kickoff/kickoff.types';
import { KickoffPlayerService } from '../../../src/features/kickoff/services/kickoff-player.service';
import { MemoryEditionStore, MemoryPlayerStore, MemoryViewerStore } from '../../../src/features/kickoff/testing/kickoff-memory-stores';
import { SAMPLE_HOME } from './sample';

export type KickoffPreviewVariant = 'inscriptions' | 'en-cours' | 'terminee';

const DAY = 24 * 3600_000;
const SWISS_AND_TWO_PLAYOFF_STEPS = 7;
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
const MY_CAR: KickoffCar = { body: 'fennec', primary: '#22d3ee', accent: '#f8fafc', decal: 'flames' };

export function parsePreviewVariant(raw: string | undefined): KickoffPreviewVariant {
  return raw === 'inscriptions' || raw === 'terminee' ? raw : 'en-cours';
}

function sampleEntrants(): KickoffEntrant[] {
  return [
    { id: ME.id, name: ME.displayName, isBot: false, stats: ARCHETYPES[0].stats, car: MY_CAR },
    ...SAMPLE_MEMBERS.map(member => ({ id: member.id, name: member.name, isBot: false, stats: ARCHETYPES[member.archetype].stats, car: member.car })),
  ];
}

async function runEdition(editions: MemoryEditionStore, startsAt: Date, registrations: KickoffEntrant[], played: number, now: Date, engineVersion = ENGINE_VERSION): Promise<string> {
  const config = DEFAULT_FORMAT;
  const created = await editions.create({
    status: 'registration',
    startsAt,
    format: 'swiss',
    config,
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

  let tournament = drawTournament(created.id, registrations, config);
  const steps = stepCount(tournament.matches);
  const count = Math.min(played, steps);
  for (let step = 0; step < count; step++) {
    const result = await runYielding(resolvingStep(created.id, tournament, step, engineVersion, config.gameSeconds));
    tournament = result.tournament;
    await editions.saveGames(created.id, result.played);
  }
  const perDay = config.matchHours.length;
  const rounds = Array.from({ length: steps }, (_, index) => {
    const resolvesAt = new Date(startsAt.getTime() + (1 + Math.floor(index / perDay)) * DAY);
    resolvesAt.setHours(config.matchHours[index % perDay], 0, 0, 0);
    return { index, resolvesAt, resolved: index < count };
  });
  const finished = count === steps;
  await editions.save({
    ...created,
    status: finished ? 'finished' : 'running',
    entrants: tournament.entrants,
    matches: tournament.matches,
    rounds,
    awardsAt: new Date(rounds[steps - 1].resolvesAt.getTime() + DAY),
    rewardsPaidAt: finished ? now : null,
    finishedAt: finished ? new Date(rounds[steps - 1].resolvesAt.getTime() + DAY) : null,
  });
  return created.id;
}

export async function createKickoffPreview(variant: KickoffPreviewVariant, now = new Date()): Promise<KickoffPlayerService> {
  const editions = new MemoryEditionStore();
  const players = new MemoryPlayerStore();
  const viewers = new MemoryViewerStore();
  const registrations = sampleEntrants();

  await players.save(ME.id, { name: ME.displayName, stats: ARCHETYPES[0].stats, car: MY_CAR, updatedAt: now.toISOString() });

  if (variant !== 'en-cours') await runEdition(editions, new Date(now.getTime() - 11 * DAY), registrations, ALL_STEPS, now, PAST_EDITION_ENGINE);

  if (variant === 'inscriptions') {
    await runEdition(editions, new Date(now.getTime() + 2 * DAY), registrations.slice(1), 0, now);
  } else {
    const played = variant === 'terminee' ? ALL_STEPS : SWISS_AND_TWO_PLAYOFF_STEPS;
    const editionId = await runEdition(editions, new Date(now.getTime() - 2.4 * DAY), registrations, played, now);
    const firstRound = (await editions.byId(editionId))!.matches.filter(match => match.stage === 'swiss' && match.round === 0);
    await viewers.reveal(ME.id, firstRound.slice(0, 3).map(match => revealKey(editionId, match.id)));
  }
  return new KickoffPlayerService({ editions, players, viewers, now: () => now });
}
