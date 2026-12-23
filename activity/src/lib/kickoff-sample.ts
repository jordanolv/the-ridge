import type { KickoffEntrant } from '../../../src/features/kickoff/bracket/bracket';
import type { KickoffEditionStore } from '../../../src/features/kickoff/kickoff.ports';
import { revealKey } from '../../../src/features/kickoff/kickoff.ports';
import { ARCHETYPES, DEFAULT_FORMAT, DEFAULT_REWARDS } from '../../../src/features/kickoff/kickoff.rules';
import type { KickoffCar } from '../../../src/features/kickoff/kickoff.types';
import { KickoffLifecycleService } from '../../../src/features/kickoff/services/kickoff-lifecycle.service';
import { KickoffPlayerService } from '../../../src/features/kickoff/services/kickoff-player.service';
import { MemoryEditionStore, MemoryPlayerStore, MemorySettingsStore, MemoryViewerStore } from '../../../src/features/kickoff/testing/kickoff-memory-stores';
import { SAMPLE_HOME } from './sample';

export type KickoffPreviewVariant = 'inscriptions' | 'en-cours' | 'terminee';

const DAY = 24 * 3600_000;
const DRAW_SWISS_AND_TWO_PLAYOFF_STEPS = 8;
const ALL_STEPS = Number.POSITIVE_INFINITY;

const SAMPLE_MEMBERS: { id: string; name: string; archetype: number; car: KickoffCar }[] = [
  { id: '1', name: 'Lucas', archetype: 0, car: { body: 'fleche', primary: '#fb923c', accent: '#1e293b' } },
  { id: '2', name: 'Emma', archetype: 1, car: { body: 'raie', primary: '#c084fc', accent: '#f8fafc' } },
  { id: '3', name: 'Inès', archetype: 3, car: { body: 'bloc', primary: '#34d399', accent: '#1e293b' } },
  { id: '4', name: 'Hugo', archetype: 2, car: { body: 'chamois', primary: '#f87171', accent: '#facc15' } },
  { id: '5', name: 'Léa', archetype: 4, car: { body: 'fleche', primary: '#facc15', accent: '#1e293b' } },
  { id: '6', name: 'Noah', archetype: 0, car: { body: 'raie', primary: '#818cf8', accent: '#22d3ee' } },
];

const ME = SAMPLE_HOME.user;
const MY_CAR: KickoffCar = { body: 'fleche', primary: '#22d3ee', accent: '#f8fafc' };

export function parsePreviewVariant(raw: string | undefined): KickoffPreviewVariant {
  return raw === 'inscriptions' || raw === 'terminee' ? raw : 'en-cours';
}

function sampleEntrants(): KickoffEntrant[] {
  return [
    { id: ME.id, name: ME.displayName, isBot: false, stats: ARCHETYPES[0].stats, car: MY_CAR },
    ...SAMPLE_MEMBERS.map(member => ({ id: member.id, name: member.name, isBot: false, stats: ARCHETYPES[member.archetype].stats, car: member.car })),
  ];
}

class PreviewClock {
  constructor(public current: Date) {}
  readonly now = () => this.current;
}

async function runEdition(lifecycle: KickoffLifecycleService, editions: KickoffEditionStore, clock: PreviewClock, startsAt: Date, entrants: readonly KickoffEntrant[], forced: number) {
  const edition = await lifecycle.launch({ ...DEFAULT_FORMAT, startsAt: startsAt.toISOString(), rewards: DEFAULT_REWARDS });
  for (const entrant of entrants) await editions.addRegistration(edition.id, entrant, DEFAULT_FORMAT.bracketSize);
  clock.current = startsAt;
  for (let step = 0; step < forced; step++) if ((await lifecycle.forceNext()) === 'idle') break;
  return edition.id;
}

export async function createKickoffPreview(variant: KickoffPreviewVariant, now = new Date()): Promise<KickoffPlayerService> {
  const clock = new PreviewClock(new Date(now.getTime() - 12 * DAY));
  const editions = new MemoryEditionStore();
  const players = new MemoryPlayerStore();
  const viewers = new MemoryViewerStore();
  const lifecycle = new KickoffLifecycleService({ editions, settings: new MemorySettingsStore(), prizes: [], announcer: { announce: async () => undefined }, now: clock.now, onError: () => undefined });
  const registrations = sampleEntrants();

  await players.save(ME.id, { name: ME.displayName, stats: ARCHETYPES[0].stats, car: MY_CAR, updatedAt: now.toISOString() });

  if (variant !== 'en-cours') await runEdition(lifecycle, editions, clock, new Date(now.getTime() - 11 * DAY), registrations, ALL_STEPS);

  clock.current = new Date(now.getTime() - 3 * DAY);
  if (variant === 'inscriptions') {
    await runEdition(lifecycle, editions, clock, new Date(now.getTime() + 2 * DAY), registrations.slice(1), 0);
  } else {
    const steps = variant === 'terminee' ? ALL_STEPS : DRAW_SWISS_AND_TWO_PLAYOFF_STEPS;
    const editionId = await runEdition(lifecycle, editions, clock, new Date(now.getTime() - 2.4 * DAY), registrations, steps);
    const firstRound = (await editions.byId(editionId))!.matches.filter(match => match.stage === 'swiss' && match.round === 0);
    await viewers.reveal(ME.id, firstRound.slice(0, 3).map(match => revealKey(editionId, match.id)));
  }
  return new KickoffPlayerService({ editions, players, viewers, now: () => now });
}
