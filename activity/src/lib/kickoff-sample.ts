import { drawBracket, resolveRound, type KickoffEntrant } from '../../../src/features/kickoff/bracket/bracket';
import { ENGINE_VERSION } from '../../../src/features/kickoff/engine/match-engine';
import { revealKey } from '../../../src/features/kickoff/kickoff.ports';
import { ARCHETYPES, DEFAULT_REWARDS, roundCount } from '../../../src/features/kickoff/kickoff.rules';
import type { KickoffCar, KickoffEditionStatus } from '../../../src/features/kickoff/kickoff.types';
import { KickoffPlayerService } from '../../../src/features/kickoff/services/kickoff-player.service';
import { MemoryEditionStore, MemoryPlayerStore, MemoryViewerStore } from '../../../src/features/kickoff/testing/kickoff-memory-stores';
import { SAMPLE_HOME } from './sample';

export type KickoffPreviewVariant = 'inscriptions' | 'en-cours' | 'terminee';

const DAY = 24 * 3600_000;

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

export async function createKickoffPreview(variant: KickoffPreviewVariant, now = new Date()): Promise<KickoffPlayerService> {
  const editions = new MemoryEditionStore();
  const players = new MemoryPlayerStore();
  const viewers = new MemoryViewerStore();
  const service = new KickoffPlayerService({ editions, players, viewers, now: () => now });
  const registrations = sampleEntrants();
  const size = 16;
  const rounds = roundCount(size);
  const startsAt = new Date(now.getTime() + (variant === 'inscriptions' ? 2 * DAY : -2.4 * DAY));
  const status: KickoffEditionStatus = variant === 'inscriptions' ? 'registration' : variant === 'terminee' ? 'finished' : 'running';

  await players.save(ME.id, { name: ME.displayName, stats: ARCHETYPES[0].stats, car: MY_CAR, updatedAt: now.toISOString() });

  if (variant !== 'en-cours') {
    const past = await editions.create(editionShell('finished', new Date(now.getTime() - 9 * DAY), registrations, size, now));
    await playRounds(editions, past.id, rounds, true);
  }

  const edition = await editions.create(editionShell(status, startsAt, variant === 'inscriptions' ? registrations.slice(1) : registrations, size, now));
  if (variant !== 'inscriptions') {
    await playRounds(editions, edition.id, variant === 'terminee' ? rounds : 2, variant === 'terminee');
    const firstRound = (await editions.byId(edition.id))!.matches.filter(match => match.round === 0);
    await viewers.reveal(ME.id, firstRound.slice(0, 3).map(match => revealKey(edition.id, match.id)));
  }
  return service;
}

function editionShell(status: KickoffEditionStatus, startsAt: Date, registrations: KickoffEntrant[], size: 16, now: Date) {
  const rounds = roundCount(size);
  return {
    status,
    startsAt,
    roundHour: 21,
    bracketSize: size,
    rewards: DEFAULT_REWARDS,
    registrations,
    entrants: [],
    matches: [],
    rounds: status === 'registration' ? [] : Array.from({ length: rounds }, (_, index) => ({ index, resolvesAt: new Date(startsAt.getTime() + (index + 1) * DAY), resolved: false })),
    awardsAt: status === 'registration' ? null : new Date(startsAt.getTime() + (rounds + 1) * DAY),
    rewardsPaidAt: null,
    finishedAt: status === 'finished' ? new Date(now.getTime() - 2 * DAY) : null,
    createdAt: now,
    engineVersion: ENGINE_VERSION,
  };
}

async function playRounds(editions: MemoryEditionStore, editionId: string, count: number, finished: boolean): Promise<void> {
  const record = (await editions.byId(editionId))!;
  let bracket = drawBracket(editionId, record.registrations, record.bracketSize);
  for (let round = 0; round < count; round++) {
    const result = resolveRound(editionId, bracket, round);
    bracket = result.bracket;
    await editions.saveGames(editionId, result.played);
  }
  await editions.save({
    ...record,
    status: finished ? 'finished' : count >= record.rounds.length ? 'awards' : 'running',
    entrants: bracket.entrants,
    matches: bracket.matches,
    rounds: record.rounds.map(round => ({ ...round, resolved: round.index < count })),
  });
}
