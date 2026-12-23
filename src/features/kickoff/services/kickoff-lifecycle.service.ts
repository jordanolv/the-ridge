import { placements } from '../bracket/bracket';
import { parisDayAt, stepSchedule } from '../bracket/schedule';
import { drawEdition, resolvingStep, stepCount } from '../bracket/tournament';
import { runYielding } from '../engine/stepwise';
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
import { rewardsTotal } from '../kickoff.rules';
import type { KickoffLaunchInput } from '../kickoff.types';

export interface KickoffLifecycleDeps {
  editions: KickoffEditionStore;
  settings: KickoffSettingsStore;
  prizes: readonly KickoffPrizeGranter[];
  announcer: KickoffAnnouncer;
  now: () => Date;
  onError: (message: string, error: unknown) => Promise<void> | void;
}

export type LifecycleStep = 'draw' | 'round' | 'awards' | 'cancelled' | 'recurrence' | 'idle';

export class KickoffEditionConflictError extends Error {}

export class KickoffWeeklyLimitError extends KickoffEditionConflictError {
  constructor(readonly availableAt: Date) {
    super(`Une édition récompensée par semaine au plus : prochaine possible le ${availableAt.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' })}, ou lance-la sans récompense.`);
  }
}

export const KICKOFF_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const FINAL_WATCH_DELAY_MS = 24 * 60 * 60 * 1000;

export class KickoffLifecycleService {
  constructor(private readonly deps: KickoffLifecycleDeps) {}

  async launch(input: KickoffLaunchInput): Promise<KickoffEditionRecord> {
    if (await this.deps.editions.active()) throw new KickoffEditionConflictError('Une édition est déjà en cours.');
    if (rewardsTotal(input.rewards) > 0) {
      const availableAt = await this.rewardedLaunchAvailableAt();
      if (availableAt) throw new KickoffWeeklyLimitError(availableAt);
    }
    const settings = await this.deps.settings.get();
    await this.deps.settings.save({ ...settings, defaults: input });
    const { startsAt, rewards, ...config } = input;
    const edition = await this.deps.editions.create({
      status: 'registration',
      startsAt: new Date(startsAt),
      format: 'swiss',
      config,
      rewards,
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
    for (let guard = 0; guard < 24; guard++) {
      const step = await this.advance(false);
      if (step === 'idle') break;
      steps.push(step);
    }
    if (await this.recur()) steps.push('recurrence');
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
      return this.playStep(edition, round.index, now);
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
    const tournament = drawEdition(edition.id, edition.registrations, edition.format, edition.config);
    const closesAt = now < edition.startsAt ? now : edition.startsAt;
    const schedule = stepSchedule(closesAt, edition.config.matchHours, stepCount(tournament.matches));
    const drawn: KickoffEditionRecord = {
      ...edition,
      status: 'running',
      startsAt: closesAt,
      entrants: tournament.entrants,
      matches: tournament.matches,
      rounds: schedule.steps.map((resolvesAt, index) => ({ index, resolvesAt, resolved: false })),
      awardsAt: schedule.awardsAt,
    };
    if (await this.deps.editions.save(drawn)) await this.announce('draw', drawn);
    return 'draw';
  }

  private async playStep(edition: KickoffEditionRecord, index: number, now: Date): Promise<LifecycleStep> {
    const { tournament, played } = await runYielding(resolvingStep(edition.id, { entrants: edition.entrants, matches: edition.matches }, index, edition.engineVersion, edition.config.gameSeconds));
    await this.deps.editions.saveGames(edition.id, played);
    const last = index === edition.rounds.length - 1;
    const next: KickoffEditionRecord = {
      ...edition,
      status: last ? 'awards' : 'running',
      awardsAt: last ? laterOf(edition.awardsAt, new Date(now.getTime() + FINAL_WATCH_DELAY_MS)) : edition.awardsAt,
      matches: tournament.matches,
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
    return 'awards';
  }

  async nextRecurrenceAt(): Promise<Date | null> {
    const { recurrence } = await this.deps.settings.get();
    if (!recurrence.enabled) return null;
    const last = await this.deps.editions.latest();
    return last ? new Date(last.createdAt.getTime() + KICKOFF_WEEK_MS) : null;
  }

  private async recur(): Promise<boolean> {
    const due = await this.nextRecurrenceAt();
    const now = this.deps.now();
    if (!due || now < due || (await this.deps.editions.active())) return false;
    const { recurrence, defaults } = await this.deps.settings.get();
    const startsAt = parisDayAt(now, recurrence.registrationDays, defaults.matchHours[0]);
    try {
      await this.launch({ ...defaults, startsAt: startsAt.toISOString() });
      return true;
    } catch (error) {
      await this.deps.onError('Récurrence de la Kickoff non relancée', error);
      return false;
    }
  }

  private async rewardedLaunchAvailableAt(): Promise<Date | null> {
    const now = this.deps.now();
    const recent = (await this.deps.editions.launchedAfter(new Date(now.getTime() - KICKOFF_WEEK_MS))).filter(edition => rewardsTotal(edition.rewards) > 0);
    if (recent.length === 0) return null;
    const last = Math.max(...recent.map(edition => edition.createdAt.getTime()));
    return new Date(last + KICKOFF_WEEK_MS);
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

function laterOf(current: Date | null, candidate: Date): Date {
  return current && current > candidate ? current : candidate;
}
