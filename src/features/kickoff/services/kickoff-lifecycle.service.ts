import { drawBracket, placements, resolveRound } from '../bracket/bracket';
import { parisDayAt, roundSchedule } from '../bracket/schedule';
import { ENGINE_VERSION } from '../engine/match-engine';
import type {
  KickoffAnnouncement,
  KickoffAnnouncer,
  KickoffAward,
  KickoffEditionRecord,
  KickoffEditionStore,
  KickoffPlacement,
  KickoffPrizeGranter,
  KickoffSettingsStore,
} from '../kickoff.ports';
import { roundCount } from '../kickoff.rules';
import type { KickoffLaunchInput } from '../kickoff.types';

export interface KickoffLifecycleDeps {
  editions: KickoffEditionStore;
  settings: KickoffSettingsStore;
  prizes: readonly KickoffPrizeGranter[];
  announcer: KickoffAnnouncer;
  now: () => Date;
  onError: (message: string, error: unknown) => Promise<void> | void;
}

export type LifecycleStep = 'draw' | 'round' | 'awards' | 'cancelled' | 'idle';

export class KickoffEditionConflictError extends Error {}

export class KickoffLifecycleService {
  constructor(private readonly deps: KickoffLifecycleDeps) {}

  async launch(input: KickoffLaunchInput): Promise<KickoffEditionRecord> {
    if (await this.deps.editions.active()) throw new KickoffEditionConflictError('Une édition est déjà en cours.');
    const settings = await this.deps.settings.get();
    await this.deps.settings.save({ ...settings, defaults: input });
    const edition = await this.deps.editions.create({
      status: 'registration',
      startsAt: new Date(input.startsAt),
      roundHour: input.roundHour,
      bracketSize: input.bracketSize,
      rewards: input.rewards,
      registrations: [],
      entrants: [],
      matches: [],
      rounds: [],
      awardsAt: null,
      rewardsPaidAt: null,
      finishedAt: null,
      createdAt: this.deps.now(),
      engineVersion: ENGINE_VERSION,
    });
    await this.announce('open', edition);
    return edition;
  }

  async tick(): Promise<LifecycleStep[]> {
    const steps: LifecycleStep[] = [];
    for (let guard = 0; guard < 8; guard++) {
      const step = await this.advance(false);
      if (step === 'idle') break;
      steps.push(step);
    }
    return steps;
  }

  async forceNext(): Promise<LifecycleStep> {
    return this.advance(true);
  }

  async cancel(): Promise<KickoffEditionRecord | null> {
    const edition = await this.deps.editions.active();
    if (!edition) return null;
    const cancelled: KickoffEditionRecord = { ...edition, status: 'cancelled', finishedAt: this.deps.now() };
    if (!(await this.deps.editions.save(cancelled))) throw new KickoffEditionConflictError('L’édition vient de changer, réessaie.');
    await this.announce('cancelled', cancelled);
    return cancelled;
  }

  private async advance(force: boolean): Promise<LifecycleStep> {
    const edition = await this.deps.editions.active();
    if (!edition) return 'idle';
    const now = this.deps.now();

    if (edition.status === 'registration') {
      if (!force && now < edition.startsAt) return 'idle';
      return this.draw(edition, now);
    }
    if (edition.status === 'running') {
      const round = edition.rounds.find(candidate => !candidate.resolved);
      if (!round || (!force && now < round.resolvesAt)) return 'idle';
      return this.playRound(edition, round.index);
    }
    if (edition.status === 'awards') {
      if (!force && edition.awardsAt && now < edition.awardsAt) return 'idle';
      return this.award(edition, now);
    }
    return 'idle';
  }

  private async draw(edition: KickoffEditionRecord, now: Date): Promise<LifecycleStep> {
    if (edition.registrations.length === 0) {
      const cancelled: KickoffEditionRecord = { ...edition, status: 'cancelled', finishedAt: now };
      if (await this.deps.editions.save(cancelled)) await this.announce('cancelled', cancelled);
      return 'cancelled';
    }
    const bracket = drawBracket(edition.id, edition.registrations, edition.bracketSize);
    const closesAt = now < edition.startsAt ? now : edition.startsAt;
    const schedule = roundSchedule(closesAt, edition.roundHour, roundCount(edition.bracketSize));
    const drawn: KickoffEditionRecord = {
      ...edition,
      status: 'running',
      startsAt: closesAt,
      entrants: bracket.entrants,
      matches: bracket.matches,
      rounds: schedule.rounds.map((resolvesAt, index) => ({ index, resolvesAt, resolved: false })),
      awardsAt: schedule.awardsAt,
    };
    if (await this.deps.editions.save(drawn)) await this.announce('draw', drawn);
    return 'draw';
  }

  private async playRound(edition: KickoffEditionRecord, index: number): Promise<LifecycleStep> {
    const { bracket, played } = resolveRound(edition.id, { entrants: edition.entrants, matches: edition.matches }, index);
    await this.deps.editions.saveGames(edition.id, played);
    const last = index === edition.rounds.length - 1;
    const next: KickoffEditionRecord = {
      ...edition,
      status: last ? 'awards' : 'running',
      matches: bracket.matches,
      rounds: edition.rounds.map(round => (round.index === index ? { ...round, resolved: true } : round)),
    };
    if (await this.deps.editions.save(next)) await this.announce('round', next);
    return 'round';
  }

  private async award(edition: KickoffEditionRecord, now: Date): Promise<LifecycleStep> {
    if (!edition.rewardsPaidAt) {
      for (const award of awardsOf(edition)) {
        for (const prize of this.deps.prizes) await prize.grant(award);
      }
    }
    const finished: KickoffEditionRecord = { ...edition, status: 'finished', rewardsPaidAt: edition.rewardsPaidAt ?? now, finishedAt: now };
    if (!(await this.deps.editions.save(finished))) return 'awards';
    await this.announce('awards', finished);
    await this.scheduleRecurrence(now);
    return 'awards';
  }

  private async scheduleRecurrence(now: Date): Promise<void> {
    const { recurrence, defaults } = await this.deps.settings.get();
    if (!recurrence.enabled) return;
    const startsAt = parisDayAt(now, recurrence.registrationDays, defaults.roundHour);
    await this.launch({ ...defaults, startsAt: startsAt.toISOString() }).catch(error => this.deps.onError('Récurrence de la Kickoff non relancée', error));
  }

  private async announce(kind: KickoffAnnouncement, edition: KickoffEditionRecord): Promise<void> {
    try {
      await this.deps.announcer.announce(kind, edition, await this.deps.settings.get());
    } catch (error) {
      await this.deps.onError(`Annonce Kickoff « ${kind} » non publiée`, error);
    }
  }
}

export function awardsOf(edition: KickoffEditionRecord): KickoffAward[] {
  const result = placements(edition.matches);
  const entrants = new Map(edition.entrants.map(entrant => [entrant.id, entrant]));
  const ranked: [KickoffPlacement, string | null][] = [
    ['champion', result.champion],
    ['finalist', result.finalist],
    ...result.semifinalists.map((id): [KickoffPlacement, string] => ['semifinalist', id]),
  ];
  return ranked.flatMap(([placement, id]) => {
    const entrant = id ? entrants.get(id) : undefined;
    if (!entrant || entrant.isBot) return [];
    return [
      {
        editionId: edition.id,
        editionNumber: edition.number,
        userId: entrant.id,
        name: entrant.name,
        placement,
        money: edition.rewards[placement],
        receipt: `kickoff:${edition.id}:${placement}:${entrant.id}`,
      },
    ];
  });
}
